import { Op } from 'sequelize';
import { sequelize } from '../config/database.js';
import { Department, Holiday, LeaveApprovalLog, LeaveBalance, LeaveRequest, User } from '../models/index.js';
import { ensureBalance } from './leaveBalanceController.js';
import { getManagedDepartmentIds } from '../utils/departmentScope.js';
import { escapeCsvValue } from '../utils/csv.js';
import { writeAuditLog } from '../utils/auditLogger.js';
import { buildSafeLikePattern } from '../utils/sqlSearch.js';
import {
  notifyApplicantOnLeaveDecision,
  notifyManagersOnLeaveSubmitted
} from '../services/notificationService.js';

const csvHeaders = [
  'Ma don', 'Nguoi nop', 'Ma nhan vien', 'Phong ban',
  'Nhom yeu cau', 'Loai', 'Tu ngay', 'Den ngay',
  'So ngay', 'So gio OT', 'Trang thai', 'Nguoi duyet', 'Ghi chu quan ly', 'Ly do',
  'Buoi nghi', 'Ca lam viec'
];

const daySessionCsvLabels = {
  full_day: 'Ca ngay',
  morning: 'Buoi sang (0.5)',
  afternoon: 'Buoi chieu (0.5)'
};

const workShiftCsvLabels = {
  office: 'Ca Hanh chinh',
  shift_1: 'Ca 1 (06:00-14:00)',
  shift_2: 'Ca 2 (14:00-22:00)',
  shift_3: 'Ca 3 (22:00-06:00)'
};

const leaveInclude = [
  {
    model: User,
    as: 'applicant',
    attributes: ['id', 'full_name', 'employee_code', 'position', 'work_shift', 'department_id'],
    include: [{ model: Department, as: 'department', attributes: ['id', 'name', 'code'] }]
  },
  { model: User, as: 'approver', attributes: ['id', 'full_name'] }
];

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parse chuỗi ngày 'YYYY-MM-DD' sang đối tượng Date ở mốc 00:00:00.000Z (chuẩn UTC tuyệt đối).
 * Ngăn lỗi lệch lùi 1 ngày khi gọi toISOString() trên máy chủ đặt múi giờ UTC+7 (Asia/Ho_Chi_Minh)
 * và chặn ngày không tồn tại trên lịch (VD: '2026-02-30' tự tràn sang tháng 3).
 *
 * @param {string} dateStr - YYYY-MM-DD
 * @returns {Date | null}
 */
export const parseIsoDateUtc = (dateStr) => {
  if (typeof dateStr !== 'string') {
    return null;
  }

  const trimmed = dateStr.trim();
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    return null;
  }

  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  if (parsed.toISOString().slice(0, 10) !== trimmed) {
    return null;
  }

  return parsed;
};

/**
 * Tính tổng số ngày lịch (bao gồm cả cuối tuần và ngày lễ) phục vụ đơn đăng ký Tăng ca (OT).
 *
 * @param {string} startDate - YYYY-MM-DD
 * @param {string} endDate   - YYYY-MM-DD
 * @returns {number}
 */
export const calculateCalendarDays = (startDate, endDate) => {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);

  if (!start || !end || start > end) {
    return 0;
  }

  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1;
};

/**
 * Tính số ngày công thực tế giữa 2 ngày theo chuẩn UTC (loại trừ Chủ nhật, tính Thứ 7 = 0.5).
 * Nếu holidayDates được cung cấp, bỏ qua các ngày nghỉ lễ.
 * Trả về chính xác 0 nếu toàn bộ khoảng ngày rơi vào Chủ nhật và/hoặc ngày nghỉ lễ.
 *
 * @param {string} startDate - YYYY-MM-DD
 * @param {string} endDate   - YYYY-MM-DD
 * @param {Set<string> | string[]} [holidayDates] - Set hoặc mảng chuỗi 'YYYY-MM-DD'
 * @returns {number}
 */
export const calculateBusinessDays = (startDate, endDate, holidayDates = new Set()) => {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);

  if (!start || !end || start > end) {
    return 0;
  }

  const normalizedHolidays = holidayDates instanceof Set
    ? holidayDates
    : new Set(Array.isArray(holidayDates) ? holidayDates.map((d) => String(d).trim()) : []);

  let days = 0;
  const cursor = new Date(start.getTime());

  while (cursor <= end) {
    const dayOfWeek = cursor.getUTCDay();
    const dateStr = cursor.toISOString().slice(0, 10);

    if (dayOfWeek !== 0 && !normalizedHolidays.has(dateStr)) {
      // Thứ 7 = nửa ngày (0.5), Thứ 2 -> Thứ 6 = 1 ngày công
      days += dayOfWeek === 6 ? 0.5 : 1;
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return days;
};

/**
 * Lấy Set ngày lễ trong khoảng [startDate, endDate] từ DB.
 */
const fetchHolidayDates = async (startDate, endDate) => {
  const holidays = await Holiday.findAll({
    where: {
      date: { [Op.between]: [startDate, endDate] }
    },
    attributes: ['date']
  });
  return new Set(holidays.map((h) => String(h.date)));
};

const buildLeaveFilters = async (req) => {
  const where = {};
  const applicantWhere = {};

  if (req.user.role === 'employee') {
    where.user_id = req.user.id;
  }

  if (req.user.role === 'manager') {
    const deptIds = await getManagedDepartmentIds(req.user.id);
    applicantWhere.department_id = deptIds.length > 0 ? { [Op.in]: deptIds } : -1;
  }

  if (req.query.department_id && req.user.role === 'admin') {
    applicantWhere.department_id = Number(req.query.department_id);
  }

  if (req.query.user_id && req.user.role !== 'employee') {
    where.user_id = Number(req.query.user_id);
  }

  const searchKeyword = buildSafeLikePattern(req.query.search);
  if (searchKeyword && req.user.role !== 'employee') {
    applicantWhere[Op.or] = [
      { full_name: { [Op.like]: searchKeyword } },
      { employee_code: { [Op.like]: searchKeyword } }
    ];
  }

  if (req.query.status) {
    where.status = req.query.status;
  }

  if (req.query.request_type) {
    where.request_type = req.query.request_type;
  }

  if (req.query.leave_type) {
    where.leave_type = req.query.leave_type;
  }

  if (req.query.work_shift) {
    where.work_shift = req.query.work_shift;
  }

  if (req.query.day_session) {
    where.day_session = req.query.day_session;
  }

  if (req.query.date_from || req.query.date_to) {
    where.start_date = {};
    if (req.query.date_from) where.start_date[Op.gte] = req.query.date_from;
    if (req.query.date_to) where.start_date[Op.lte] = req.query.date_to;
  }

  const include = leaveInclude.map((item) => ({ ...item }));
  if (Object.keys(applicantWhere).length > 0) {
    include[0] = { ...include[0], where: applicantWhere, required: true };
  }

  return { where, include };
};

/**
 * Tạo đối tượng lỗi nghiệp vụ có gắn sẵn HTTP response để tự động rollback Sequelize transaction
 * và trả về JSON chuẩn mà không rơi vào nhánh lỗi 500.
 */
const createHttpAbort = (statusCode, payload) => {
  const err = new Error(payload?.message || 'Business rule violation');
  err.httpResponse = { statusCode, payload };
  return err;
};

/**
 * Kiểm tra 2 buổi nghỉ trong cùng một ngày có xung đột hay không:
 * - 'full_day' xung đột với mọi buổi ('full_day', 'morning', 'afternoon').
 * - 'morning' chỉ xung đột với 'morning' hoặc 'full_day' (KHÔNG xung đột với 'afternoon').
 * - 'afternoon' chỉ xung đột với 'afternoon' hoặc 'full_day' (KHÔNG xung đột với 'morning').
 */
export const doLeaveSessionsOverlap = (sessionA = 'full_day', sessionB = 'full_day') => {
  const normA = sessionA || 'full_day';
  const normB = sessionB || 'full_day';
  if (normA === 'full_day' || normB === 'full_day') {
    return true;
  }
  return normA === normB;
};

/**
 * Tìm đơn nghỉ phép / OT đang hiệu lực (mặc định: pending hoặc approved) của cùng nhân viên
 * bị trùng hoặc giao nhau với khoảng [startDate, endDate] và buổi nghỉ `daySession`.
 * Điều kiện giao nhau của 2 đoạn ngày đóng: existing.start_date <= endDate && existing.end_date >= startDate.
 */
export const findOverlappingLeaveRequest = async ({
  userId,
  requestType = 'leave',
  startDate,
  endDate,
  daySession = 'full_day',
  statuses = ['pending', 'approved'],
  excludeId = null,
  transaction = null
}) => {
  const where = {
    user_id: userId,
    request_type: requestType,
    status: { [Op.in]: statuses },
    start_date: { [Op.lte]: endDate },
    end_date: { [Op.gte]: startDate }
  };

  if (daySession === 'morning' || daySession === 'afternoon') {
    where.day_session = { [Op.in]: ['full_day', daySession] };
  }

  if (excludeId !== null) {
    where.id = { [Op.ne]: excludeId };
  }

  return LeaveRequest.findOne({
    where,
    order: [['start_date', 'ASC'], ['id', 'ASC']],
    ...(transaction ? { transaction } : {})
  });
};

/**
 * Tính tổng số ngày phép năm (leave + annual) đang ở trạng thái chờ duyệt (pending) trong năm của nhân viên
 * để ngăn việc gửi cộng dồn nhiều đơn pending vượt quá remaining_days.
 */
export const calculatePendingAnnualDays = async (
  userId,
  year,
  { excludeId = null, transaction = null } = {}
) => {
  const where = {
    user_id: userId,
    request_type: 'leave',
    leave_type: 'annual',
    status: 'pending',
    start_date: {
      [Op.gte]: `${year}-01-01`,
      [Op.lte]: `${year}-12-31`
    }
  };

  if (excludeId !== null) {
    where.id = { [Op.ne]: excludeId };
  }

  const pendingRequests = await LeaveRequest.findAll({
    where,
    attributes: ['id', 'day_count'],
    ...(transaction ? { transaction } : {})
  });

  const total = pendingRequests.reduce((sum, item) => sum + (Number(item.day_count) || 0), 0);
  return Number(total.toFixed(2));
};

export const createLeaveRequest = async (req, res, next) => {
  try {
    const {
      request_type = 'leave',
      leave_type,
      start_date,
      end_date,
      day_session = 'full_day',
      work_shift,
      reason,
      ot_hours
    } = req.body;
    const normalizedStartDate = String(start_date || '').trim().slice(0, 10);
    const normalizedEndDate = String(end_date || '').trim().slice(0, 10);
    const isOvertime = request_type === 'overtime';
    const effectiveDaySession = isOvertime ? 'full_day' : (day_session || 'full_day');
    const isHalfDay = !isOvertime && effectiveDaySession !== 'full_day';

    if (isHalfDay && normalizedStartDate !== normalizedEndDate) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_HALF_DAY_RANGE',
        message: 'Chế độ nghỉ nửa ngày (Buổi sáng / Buổi chiều) chỉ áp dụng trong cùng một ngày.'
      });
    }

    let dayCount = 0;
    if (isOvertime) {
      // Đơn tăng ca (OT) được phép đăng ký vào cả Chủ nhật và Ngày nghỉ lễ
      dayCount = calculateCalendarDays(normalizedStartDate, normalizedEndDate);
    } else {
      // Đơn nghỉ phép chỉ tính ngày làm việc thực tế (loại trừ Chủ nhật & Ngày nghỉ lễ)
      const holidayDates = await fetchHolidayDates(normalizedStartDate, normalizedEndDate);
      const baseBusinessDays = calculateBusinessDays(
        normalizedStartDate,
        normalizedEndDate,
        holidayDates
      );
      dayCount = baseBusinessDays > 0 ? (isHalfDay ? 0.5 : baseBusinessDays) : 0;
    }

    if (dayCount <= 0) {
      return res.status(400).json({
        success: false,
        message: isOvertime
          ? 'Khoảng thời gian đăng ký tăng ca không hợp lệ.'
          : 'Khoảng thời gian đăng ký nghỉ phép không hợp lệ hoặc trùng hoàn toàn vào Chủ nhật / ngày nghỉ lễ.'
      });
    }

    const effectiveLeaveType = isOvertime ? 'overtime' : (leave_type || 'annual');
    const parsedStart = parseIsoDateUtc(normalizedStartDate);
    const requestYear = parsedStart
      ? parsedStart.getUTCFullYear()
      : (parseInt(normalizedStartDate.slice(0, 4), 10) || new Date().getUTCFullYear());

    const request = await sequelize.transaction(async (t) => {
      // Khóa dòng User của người nộp đơn để tuần tự hóa các request nộp đơn đồng thời & lấy ca mặc định
      const applicantUser = await User.findByPk(req.user.id, {
        attributes: ['id', 'work_shift'],
        transaction: t,
        lock: t.LOCK.UPDATE
      });

      const effectiveWorkShift = work_shift || applicantUser?.work_shift || 'office';

      // 1. Chặn nộp trùng hoặc chồng lấn khoảng ngày / buổi nghỉ với đơn đang chờ duyệt / đã duyệt
      const overlappingRequest = await findOverlappingLeaveRequest({
        userId: req.user.id,
        requestType: request_type,
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        daySession: effectiveDaySession,
        statuses: ['pending', 'approved'],
        transaction: t
      });

      if (overlappingRequest) {
        throw createHttpAbort(409, {
          success: false,
          code: 'LEAVE_DATE_OVERLAP',
          message: isOvertime
            ? `Bạn đã có đơn đăng ký tăng ca (#${overlappingRequest.id}: ${overlappingRequest.start_date} đến ${overlappingRequest.end_date}) trùng với khoảng thời gian này.`
            : `Bạn đã có đơn nghỉ phép (#${overlappingRequest.id}: ${overlappingRequest.start_date} đến ${overlappingRequest.end_date}) đang chờ duyệt hoặc đã duyệt trùng với khoảng thời gian này.`,
          conflict: {
            id: overlappingRequest.id,
            request_type: overlappingRequest.request_type,
            leave_type: overlappingRequest.leave_type,
            start_date: overlappingRequest.start_date,
            end_date: overlappingRequest.end_date,
            status: overlappingRequest.status
          }
        });
      }

      // 2. Kiểm tra quỹ phép năm khả dụng (trừ đi cả số ngày của các đơn annual đang pending)
      if (!isOvertime && effectiveLeaveType === 'annual') {
        const balance = await ensureBalance(req.user.id, requestYear, { transaction: t });
        const pendingDays = await calculatePendingAnnualDays(req.user.id, requestYear, {
          transaction: t
        });
        const remainingDays = Number(balance.remaining_days) || 0;
        const availableDays = Math.max(0, Number((remainingDays - pendingDays).toFixed(2)));
        const totalRequestedWithPending = Number((pendingDays + dayCount).toFixed(2));

        if (totalRequestedWithPending > remainingDays) {
          const message = pendingDays > 0
            ? `Số ngày phép yêu cầu (${dayCount} ngày) cộng với số ngày đang chờ duyệt (${pendingDays} ngày) vượt quá số ngày phép còn lại (${remainingDays} ngày; khả dụng: ${availableDays} ngày).`
            : `Số ngày phép yêu cầu (${dayCount} ngày) vượt quá số ngày phép còn lại (${remainingDays} ngày).`;

          throw createHttpAbort(400, {
            success: false,
            code: 'INSUFFICIENT_LEAVE_BALANCE',
            message,
            balance: {
              year: balance.year,
              annual_entitlement: Number(balance.annual_entitlement),
              used_days: Number(balance.used_days),
              remaining_days: remainingDays,
              pending_days: pendingDays,
              available_days: availableDays
            }
          });
        }
      }

      return LeaveRequest.create(
        {
          user_id: req.user.id,
          request_type,
          leave_type: effectiveLeaveType,
          start_date: normalizedStartDate,
          end_date: normalizedEndDate,
          day_session: effectiveDaySession,
          work_shift: effectiveWorkShift,
          reason,
          day_count: dayCount,
          ot_hours: isOvertime ? (Number(ot_hours) || null) : null,
          status: 'pending'
        },
        { transaction: t }
      );
    });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'leave.create',
      entityType: 'leave_request',
      entityId: request.id,
      details: {
        request_type: request.request_type,
        leave_type: request.leave_type,
        day_session: request.day_session,
        work_shift: request.work_shift,
        day_count: Number(request.day_count),
        ot_hours: request.ot_hours ? Number(request.ot_hours) : null
      }
    });

    await notifyManagersOnLeaveSubmitted({
      request,
      actorId: req.user.id
    });

    res.status(201).json({
      success: true,
      message: 'Gui don thanh cong.',
      request
    });
  } catch (error) {
    if (error?.httpResponse) {
      return res.status(error.httpResponse.statusCode).json(error.httpResponse.payload);
    }
    next(error);
  }
};

export const getLeaveRequests = async (req, res, next) => {
  try {
    const { where, include } = await buildLeaveFilters(req);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
    const { count, rows: requests } = await LeaveRequest.findAndCountAll({
      where,
      include,
      order: [['created_at', 'DESC']],
      limit,
      offset: (page - 1) * limit
    });

    res.status(200).json({ success: true, total: count, page, totalPages: Math.ceil(count / limit), requests });
  } catch (error) {
    next(error);
  }
};

export const exportLeaveRequests = async (req, res, next) => {
  try {
    const { where, include } = await buildLeaveFilters(req);
    const requests = await LeaveRequest.findAll({
      where,
      include,
      order: [['created_at', 'DESC']]
    });

    const rows = requests.map((request) => [
      request.id,
      request.applicant?.full_name,
      request.applicant?.employee_code,
      request.applicant?.department?.name,
      request.request_type,
      request.leave_type,
      request.start_date,
      request.end_date,
      Number(request.day_count || 0),
      request.ot_hours ? Number(request.ot_hours) : '',
      request.status,
      request.approver?.full_name,
      request.manager_comment,
      request.reason,
      daySessionCsvLabels[request.day_session] || request.day_session || 'Ca ngay',
      workShiftCsvLabels[request.work_shift] || request.work_shift || 'Ca Hanh chinh'
    ]);

    const csv = [
      csvHeaders.map(escapeCsvValue).join(','),
      ...rows.map((row) => row.map(escapeCsvValue).join(','))
    ].join('\n');

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'leave.export',
      entityType: 'leave_request',
      details: { total: requests.length, filters: req.query }
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leave-requests-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.status(200).send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
};

export const updateLeaveStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, manager_comment } = req.body;

    const request = await LeaveRequest.findByPk(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Khong tim thay don.' });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Don nay da duoc xu ly truoc do.' });
    }

    // Manager chỉ được duyệt đơn thuộc phòng ban mình phụ trách
    if (req.user.role === 'manager') {
      const deptIds = await getManagedDepartmentIds(req.user.id);
      const applicant = await User.findByPk(request.user_id, { attributes: ['department_id'] });
      if (!applicant?.department_id || !deptIds.includes(applicant.department_id)) {
        return res.status(403).json({ success: false, message: 'Ban khong co quyen duyet don cua phong ban khac.' });
      }
    }

    const fromStatus = request.status;
    let updatedBalance = null;

    await sequelize.transaction(async (t) => {
      if (status === 'approved') {
        // Kiểm tra lại chống duyệt trùng khoảng ngày / buổi nghỉ với một đơn khác đã approved trước đó
        const approvedOverlap = await findOverlappingLeaveRequest({
          userId: request.user_id,
          requestType: request.request_type,
          startDate: String(request.start_date).slice(0, 10),
          endDate: String(request.end_date).slice(0, 10),
          daySession: request.day_session || 'full_day',
          statuses: ['approved'],
          excludeId: request.id,
          transaction: t
        });

        if (approvedOverlap) {
          throw createHttpAbort(409, {
            success: false,
            code: 'LEAVE_DATE_OVERLAP',
            message: `Không thể duyệt đơn: Nhân viên đã có đơn #${approvedOverlap.id} (${approvedOverlap.start_date} đến ${approvedOverlap.end_date}) được duyệt trùng khoảng thời gian này.`,
            conflict: {
              id: approvedOverlap.id,
              request_type: approvedOverlap.request_type,
              leave_type: approvedOverlap.leave_type,
              start_date: approvedOverlap.start_date,
              end_date: approvedOverlap.end_date,
              status: approvedOverlap.status
            }
          });
        }
      }

      // Khi duyệt đơn nghỉ phép năm: khóa dòng LeaveBalance, kiểm tra lại số dư và trừ phép an toàn
      if (status === 'approved' && request.request_type === 'leave' && request.leave_type === 'annual') {
        const parsedReqStart = parseIsoDateUtc(String(request.start_date).slice(0, 10));
        const requestYear = parsedReqStart
          ? parsedReqStart.getUTCFullYear()
          : (parseInt(String(request.start_date).slice(0, 4), 10) || new Date().getUTCFullYear());
        let balance = await LeaveBalance.findOne({
          where: { user_id: request.user_id, year: requestYear },
          transaction: t,
          lock: t.LOCK.UPDATE
        });

        if (!balance) {
          balance = await LeaveBalance.create({
            user_id: request.user_id,
            year: requestYear,
            annual_entitlement: 12,
            used_days: 0,
            remaining_days: 12,
            carried_over_days: 0
          }, { transaction: t });
        }

        const days = Number(request.day_count) || 0;
        const currentUsed = Number(balance.used_days) || 0;
        const currentRemaining = Number(balance.remaining_days) || 0;

        if (currentRemaining < days) {
          throw createHttpAbort(400, {
            success: false,
            code: 'INSUFFICIENT_LEAVE_BALANCE',
            message: `Không thể duyệt đơn: Số ngày phép của đơn (${days} ngày) vượt quá quỹ phép năm còn lại của nhân viên (${currentRemaining} ngày).`,
            balance: {
              year: balance.year,
              annual_entitlement: Number(balance.annual_entitlement),
              used_days: currentUsed,
              remaining_days: currentRemaining
            }
          });
        }

        balance.used_days = Number((currentUsed + days).toFixed(2));
        balance.remaining_days = Number((currentRemaining - days).toFixed(2));
        await balance.save({ transaction: t });
        updatedBalance = balance;
      }

      request.status = status;
      request.approver_id = req.user.id;
      request.manager_comment = manager_comment || null;
      await request.save({ transaction: t });

      // Ghi lịch sử duyệt
      await LeaveApprovalLog.create({
        leave_request_id: request.id,
        actor_id: req.user.id,
        from_status: fromStatus,
        to_status: status,
        comment: manager_comment || null
      }, { transaction: t });
    });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: `leave.${status}`,
      entityType: 'leave_request',
      entityId: request.id,
      details: {
        manager_comment: request.manager_comment,
        balance_updated: updatedBalance ? {
          year: updatedBalance.year,
          used_days: Number(updatedBalance.used_days),
          remaining_days: Number(updatedBalance.remaining_days)
        } : null
      }
    });

    const dispatchResult = await notifyApplicantOnLeaveDecision({
      request,
      status,
      managerComment: request.manager_comment,
      approver: req.user
    });

    res.status(200).json({
      success: true,
      message: status === 'approved' ? 'Da duyet don thanh cong.' : 'Da tu choi don thanh cong.',
      request,
      ...(updatedBalance ? { balance: updatedBalance } : {}),
      emailNotification: {
        sent: Boolean(dispatchResult?.emailResult?.sent),
        skipped: Boolean(dispatchResult?.emailResult?.skipped)
      }
    });
  } catch (error) {
    if (error?.httpResponse) {
      return res.status(error.httpResponse.statusCode).json(error.httpResponse.payload);
    }
    next(error);
  }
};

/**
 * Nhân viên hủy đơn của chính mình khi còn ở trạng thái pending.
 */
export const cancelLeaveRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const request = await LeaveRequest.findByPk(id);

    if (!request) {
      return res.status(404).json({ success: false, message: 'Khong tim thay don.' });
    }

    // Chỉ người tạo đơn mới được hủy
    if (request.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Ban khong co quyen huy don cua nguoi khac.' });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Chi co the huy don dang cho duyet.' });
    }

    const fromStatus = request.status;

    await sequelize.transaction(async (t) => {
      request.status = 'cancelled';
      await request.save({ transaction: t });

      await LeaveApprovalLog.create({
        leave_request_id: request.id,
        actor_id: req.user.id,
        from_status: fromStatus,
        to_status: 'cancelled',
        comment: 'Nguoi nop don tu huy.'
      }, { transaction: t });
    });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'leave.cancelled',
      entityType: 'leave_request',
      entityId: request.id,
      details: {}
    });

    res.status(200).json({ success: true, message: 'Da huy don thanh cong.', request });
  } catch (error) {
    next(error);
  }
};

export const getLeaveStats = async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const where = {
      start_date: {
        [Op.gte]: `${year}-01-01`,
        [Op.lte]: `${year}-12-31`
      }
    };

    if (req.user.role === 'employee') {
      where.user_id = req.user.id;
    }

    const include = [];
    if (req.user.role === 'manager') {
      const deptIds = await getManagedDepartmentIds(req.user.id);
      include.push({
        model: User,
        as: 'applicant',
        attributes: ['id'],
        where: { department_id: deptIds.length > 0 ? { [Op.in]: deptIds } : -1 },
        required: true
      });
    }

    const requests = await LeaveRequest.findAll({ where, include });
    const stats = requests.reduce((acc, request) => {
      acc.byStatus[request.status] = (acc.byStatus[request.status] || 0) + 1;
      acc.totalDays += Number(request.day_count || 0);
      if (request.ot_hours) acc.totalOtHours += Number(request.ot_hours);
      return acc;
    }, {
      year,
      totalRequests: requests.length,
      totalDays: 0,
      totalOtHours: 0,
      byStatus: { pending: 0, approved: 0, rejected: 0, cancelled: 0 }
    });

    res.status(200).json({ success: true, stats });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy lịch sử phê duyệt / xử lý của một đơn xin nghỉ phép/OT (LeaveApprovalLogs).
 * Phân quyền:
 * - Employee: chỉ xem đơn của chính mình.
 * - Manager: chỉ xem đơn của nhân viên thuộc phòng ban mình phụ trách.
 * - Admin: xem được tất cả đơn.
 */
export const getLeaveApprovalLogs = async (req, res, next) => {
  try {
    const { id } = req.params;

    const request = await LeaveRequest.findByPk(id, {
      include: [
        {
          model: User,
          as: 'applicant',
          attributes: ['id', 'department_id', 'full_name', 'employee_code']
        }
      ]
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Khong tim thay don.' });
    }

    if (req.user.role === 'employee' && request.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Ban khong co quyen xem lich su don cua nguoi khac.' });
    }

    if (req.user.role === 'manager') {
      const deptIds = await getManagedDepartmentIds(req.user.id);
      if (!request.applicant?.department_id || !deptIds.includes(request.applicant.department_id)) {
        return res.status(403).json({ success: false, message: 'Ban khong co quyen xem lich su don cua phong ban khac.' });
      }
    }

    const logs = await LeaveApprovalLog.findAll({
      where: { leave_request_id: Number(id) },
      include: [
        {
          model: User,
          as: 'actor',
          attributes: ['id', 'full_name', 'employee_code', 'role', 'position']
        }
      ],
      order: [['created_at', 'ASC'], ['id', 'ASC']]
    });

    res.status(200).json({
      success: true,
      leave_request_id: Number(id),
      total: logs.length,
      logs
    });
  } catch (error) {
    next(error);
  }
};
