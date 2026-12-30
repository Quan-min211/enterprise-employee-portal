import { Op, fn, col } from 'sequelize';
import { Department, LeaveRequest, User } from '../models/index.js';
import { getManagedDepartmentIds } from '../utils/departmentScope.js';
import { escapeCsvValue } from '../utils/csv.js';
import { writeAuditLog } from '../utils/auditLogger.js';

const reportCsvHeaders = [
  'Năm',
  'Kỳ báo cáo',
  'Mã phòng ban',
  'Tên phòng ban',
  'Tổng nhân sự',
  'Tổng số đơn',
  'Đơn đã duyệt',
  'Đơn từ chối',
  'Đơn chờ duyệt',
  'Đơn đã hủy',
  'Tổng ngày phép đã duyệt',
  'Tổng giờ OT đã duyệt',
  'Tỷ lệ duyệt (%)'
];

/**
 * Trích xuất và tổng hợp số liệu báo cáo định kỳ theo tháng/năm
 * phục vụ quản lý nhân sự, giám sát nghỉ phép và tăng ca toàn nhà máy.
 *
 * Tối ưu hiệu năng (IMP-11): Sử dụng truy vấn gom nhóm SQL `GROUP BY` cố định O(1) (tối đa 3 câu SQL
 * cho toàn nhà máy bất kể số lượng phòng ban hay hàng chục nghìn đơn), triệt tiêu hoàn toàn lỗi N+1 queries.
 */
export const calculateMonthlySummaryData = async (req) => {
  const year = parseInt(req.query.year, 10) || new Date().getFullYear();
  const rawMonth = req.query.month ? parseInt(req.query.month, 10) : null;
  const month = rawMonth && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : null;

  let startDate;
  let endDate;
  let periodLabel;
  let periodSlug;

  if (month) {
    const paddedMonth = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    startDate = `${year}-${paddedMonth}-01`;
    endDate = `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;
    periodLabel = `Tháng ${paddedMonth}/${year}`;
    periodSlug = `${year}-${paddedMonth}`;
  } else {
    startDate = `${year}-01-01`;
    endDate = `${year}-12-31`;
    periodLabel = `Cả năm ${year}`;
    periodSlug = `${year}`;
  }

  // Phân quyền phạm vi phòng ban (RBAC)
  const deptWhere = {};
  let managerDeptId = null;

  if (req.user.role === 'manager') {
    const deptIds = await getManagedDepartmentIds(req.user.id);
    managerDeptId = deptIds.length > 0 ? deptIds[0] : -1;
    deptWhere.id = deptIds.length > 0 ? { [Op.in]: deptIds } : -1;
  } else if (req.query.department_id) {
    deptWhere.id = parseInt(req.query.department_id, 10);
  }

  // Query #1: Lấy danh sách phòng ban trong phạm vi
  const departments = await Department.findAll({
    where: deptWhere,
    order: [['code', 'ASC']]
  });

  const deptIds = departments.map((d) => d.id);

  const staffCountByDept = new Map();
  const aggByDept = new Map();

  if (deptIds.length > 0) {
    // Query #2 & #3 chạy song song: gom nhóm nhân sự theo department_id + gom nhóm đơn phép/OT theo (department_id, status, request_type)
    const [staffCountRows, requestAggRows] = await Promise.all([
      User.findAll({
        where: {
          department_id: { [Op.in]: deptIds },
          status: 'active'
        },
        attributes: [
          'department_id',
          [fn('COUNT', col('id')), 'staff_count']
        ],
        group: ['department_id'],
        raw: true
      }),
      LeaveRequest.findAll({
        where: {
          start_date: {
            [Op.between]: [startDate, endDate]
          }
        },
        attributes: [
          [col('applicant.department_id'), 'department_id'],
          'status',
          'request_type',
          [fn('COUNT', col('LeaveRequest.id')), 'request_count'],
          [fn('COALESCE', fn('SUM', col('LeaveRequest.day_count')), 0), 'sum_days'],
          [fn('COALESCE', fn('SUM', col('LeaveRequest.ot_hours')), 0), 'sum_ot_hours']
        ],
        include: [
          {
            model: User,
            as: 'applicant',
            attributes: [],
            where: { department_id: { [Op.in]: deptIds } },
            required: true
          }
        ],
        group: ['applicant.department_id', 'LeaveRequest.status', 'LeaveRequest.request_type'],
        raw: true
      })
    ]);

    for (const row of staffCountRows) {
      staffCountByDept.set(Number(row.department_id), Number(row.staff_count || 0));
    }

    for (const row of requestAggRows) {
      const deptId = Number(
        row.department_id ?? row['applicant.department_id'] ?? row.applicant?.department_id
      );
      if (!aggByDept.has(deptId)) {
        aggByDept.set(deptId, {
          totalRequests: 0,
          approvedCount: 0,
          rejectedCount: 0,
          pendingCount: 0,
          cancelledCount: 0,
          approvedLeaveDays: 0,
          approvedOtHours: 0
        });
      }

      const bucket = aggByDept.get(deptId);
      const count = Number(row.request_count || 0);
      bucket.totalRequests += count;

      if (row.status === 'approved') {
        bucket.approvedCount += count;
        if (row.request_type === 'leave') {
          bucket.approvedLeaveDays += Number(row.sum_days || 0);
        } else if (row.request_type === 'overtime') {
          bucket.approvedOtHours += Number(row.sum_ot_hours || 0);
        }
      } else if (row.status === 'rejected') {
        bucket.rejectedCount += count;
      } else if (row.status === 'pending') {
        bucket.pendingCount += count;
      } else if (row.status === 'cancelled') {
        bucket.cancelledCount += count;
      }
    }
  }

  const departmentsData = departments.map((dept) => {
    const totalStaff = staffCountByDept.get(Number(dept.id)) || 0;
    const bucket = aggByDept.get(Number(dept.id)) || {
      totalRequests: 0,
      approvedCount: 0,
      rejectedCount: 0,
      pendingCount: 0,
      cancelledCount: 0,
      approvedLeaveDays: 0,
      approvedOtHours: 0
    };

    const processed = bucket.approvedCount + bucket.rejectedCount;
    const approvalRate =
      processed > 0
        ? `${((bucket.approvedCount / processed) * 100).toFixed(1)}%`
        : bucket.totalRequests === 0
          ? '100.0%'
          : '0.0%';

    return {
      id: dept.id,
      code: dept.code,
      name: dept.name,
      totalStaff,
      totalRequests: bucket.totalRequests,
      approvedCount: bucket.approvedCount,
      rejectedCount: bucket.rejectedCount,
      pendingCount: bucket.pendingCount,
      cancelledCount: bucket.cancelledCount,
      approvedLeaveDays: Number(bucket.approvedLeaveDays.toFixed(2)),
      approvedOtHours: Number(bucket.approvedOtHours.toFixed(2)),
      approvalRate
    };
  });

  // Tổng cộng toàn nhà máy (Grand Total)
  const grandTotalStaff = departmentsData.reduce((sum, d) => sum + d.totalStaff, 0);
  const grandTotalRequests = departmentsData.reduce((sum, d) => sum + d.totalRequests, 0);
  const grandApprovedCount = departmentsData.reduce((sum, d) => sum + d.approvedCount, 0);
  const grandRejectedCount = departmentsData.reduce((sum, d) => sum + d.rejectedCount, 0);
  const grandPendingCount = departmentsData.reduce((sum, d) => sum + d.pendingCount, 0);
  const grandCancelledCount = departmentsData.reduce((sum, d) => sum + d.cancelledCount, 0);
  const grandApprovedLeaveDays = Number(
    departmentsData.reduce((sum, d) => sum + d.approvedLeaveDays, 0).toFixed(2)
  );
  const grandApprovedOtHours = Number(
    departmentsData.reduce((sum, d) => sum + d.approvedOtHours, 0).toFixed(2)
  );

  const grandProcessed = grandApprovedCount + grandRejectedCount;
  const grandApprovalRate =
    grandProcessed > 0
      ? `${((grandApprovedCount / grandProcessed) * 100).toFixed(1)}%`
      : grandTotalRequests === 0
        ? '100.0%'
        : '0.0%';

  const grandTotal = {
    totalStaff: grandTotalStaff,
    totalRequests: grandTotalRequests,
    approvedCount: grandApprovedCount,
    rejectedCount: grandRejectedCount,
    pendingCount: grandPendingCount,
    cancelledCount: grandCancelledCount,
    approvedLeaveDays: grandApprovedLeaveDays,
    approvedOtHours: grandApprovedOtHours,
    approvalRate: grandApprovalRate
  };

  return {
    year,
    month,
    periodLabel,
    periodSlug,
    startDate,
    endDate,
    managerDeptId,
    departmentsData,
    grandTotal
  };
};

/**
 * GET /api/reports/monthly-summary
 * Trả về dữ liệu JSON báo cáo định kỳ phục vụ hiển thị biểu đồ/bảng điều khiển
 */
export const getMonthlySummary = async (req, res, next) => {
  try {
    const data = await calculateMonthlySummaryData(req);
    res.status(200).json({
      success: true,
      period: {
        year: data.year,
        month: data.month,
        label: data.periodLabel,
        slug: data.periodSlug,
        startDate: data.startDate,
        endDate: data.endDate
      },
      summary: data.departmentsData,
      grandTotal: data.grandTotal
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/reports/monthly-summary/export
 * Xuất file CSV báo cáo định kỳ với UTF-8 BOM và ghi nhận Audit Log
 */
export const exportMonthlySummary = async (req, res, next) => {
  try {
    const data = await calculateMonthlySummaryData(req);

    const rows = data.departmentsData.map((d) => [
      data.year,
      data.periodLabel,
      d.code,
      d.name,
      d.totalStaff,
      d.totalRequests,
      d.approvedCount,
      d.rejectedCount,
      d.pendingCount,
      d.cancelledCount,
      d.approvedLeaveDays.toFixed(1),
      d.approvedOtHours.toFixed(1),
      d.approvalRate
    ]);

    // Dòng tổng kết toàn bộ nhà máy
    const totalRow = [
      data.year,
      data.periodLabel,
      'TOÀN NHÀ MÁY',
      'Tổng hợp tất cả bộ phận',
      data.grandTotal.totalStaff,
      data.grandTotal.totalRequests,
      data.grandTotal.approvedCount,
      data.grandTotal.rejectedCount,
      data.grandTotal.pendingCount,
      data.grandTotal.cancelledCount,
      data.grandTotal.approvedLeaveDays.toFixed(1),
      data.grandTotal.approvedOtHours.toFixed(1),
      data.grandTotal.approvalRate
    ];

    const csvContent = [
      reportCsvHeaders.map(escapeCsvValue).join(','),
      ...rows.map((row) => row.map(escapeCsvValue).join(',')),
      totalRow.map(escapeCsvValue).join(',')
    ].join('\n');

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'report.export',
      entityType: 'report',
      details: {
        report: 'monthly_summary',
        year: data.year,
        month: data.month || 'all',
        period: data.periodLabel,
        department_id:
          req.query.department_id || (req.user.role === 'manager' ? data.managerDeptId : 'all'),
        departments_count: data.departmentsData.length,
        total_requests: data.grandTotal.totalRequests
      }
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="bao-cao-dinh-ky-${data.periodSlug}-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.status(200).send(`\uFEFF${csvContent}`);
  } catch (error) {
    next(error);
  }
};
