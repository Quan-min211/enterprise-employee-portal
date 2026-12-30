import { Op } from 'sequelize';
import { LeaveBalance, User, Department } from '../models/index.js';
import { getManagedDepartmentIds } from '../utils/departmentScope.js';
import { writeAuditLog } from '../utils/auditLogger.js';

const DEFAULT_ANNUAL_DAYS = 12;

/**
 * Đảm bảo bản ghi leave_balance tồn tại cho 1 user + năm.
 * Tạo mới với entitlement mặc định nếu chưa có.
 */
export const ensureBalance = async (userId, year, options = {}) => {
  const [balance] = await LeaveBalance.findOrCreate({
    where: { user_id: userId, year },
    defaults: {
      annual_entitlement: DEFAULT_ANNUAL_DAYS,
      used_days: 0,
      remaining_days: DEFAULT_ANNUAL_DAYS,
      carried_over_days: 0
    },
    ...options
  });
  return balance;
};

/**
 * Khởi tạo và nạp hàng loạt LeaveBalance cho danh sách userIds trong O(1) số câu truy vấn SQL
 * (thay thế hoàn toàn vòng lặp `Promise.all(users.map(ensureBalance))` từng gây burst 220+ queries — IMP-11).
 *
 * @param {number[]} userIds
 * @param {number} year
 * @returns {Promise<Map<number, object>>} Map từ userId -> LeaveBalance instance
 */
export const ensureBalancesForUsers = async (userIds, year) => {
  const normalizedIds = Array.from(
    new Set(userIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );
  const balanceMap = new Map();

  if (normalizedIds.length === 0) {
    return balanceMap;
  }

  // Query #1: Lấy toàn bộ bản ghi đã có của danh sách nhân viên trong 1 câu SELECT duy nhất
  const existingBalances = await LeaveBalance.findAll({
    where: {
      user_id: { [Op.in]: normalizedIds },
      year
    }
  });

  for (const bal of existingBalances) {
    balanceMap.set(Number(bal.user_id), bal);
  }

  const missingUserIds = normalizedIds.filter((uid) => !balanceMap.has(uid));

  if (missingUserIds.length > 0) {
    // Query #2: Chèn gộp tất cả nhân viên chưa có quỹ phép năm bằng 1 câu INSERT IGNORE duy nhất
    await LeaveBalance.bulkCreate(
      missingUserIds.map((uid) => ({
        user_id: uid,
        year,
        annual_entitlement: DEFAULT_ANNUAL_DAYS,
        used_days: 0,
        remaining_days: DEFAULT_ANNUAL_DAYS,
        carried_over_days: 0
      })),
      { ignoreDuplicates: true }
    );

    // Query #3: Đọc lại các bản ghi vừa khởi tạo để trả về đầy đủ id & timestamps chuẩn ORM
    const newlyFetched = await LeaveBalance.findAll({
      where: {
        user_id: { [Op.in]: missingUserIds },
        year
      }
    });

    for (const bal of newlyFetched) {
      balanceMap.set(Number(bal.user_id), bal);
    }
  }

  return balanceMap;
};

// GET /api/leave-balances/me?year=YYYY — nhân viên xem số dư phép của mình
export const getMyBalance = async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const balance = await ensureBalance(req.user.id, year);
    res.status(200).json({ success: true, year, balance });
  } catch (error) {
    next(error);
  }
};

// GET /api/leave-balances?year=YYYY&department_id=&user_id= — manager/admin xem theo phòng ban
export const getBalances = async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const userWhere = { status: 'active' };

    // Manager chỉ thấy phòng ban của mình
    if (req.user.role === 'manager') {
      const deptIds = await getManagedDepartmentIds(req.user.id);
      userWhere.department_id = deptIds.length > 0 ? { [Op.in]: deptIds } : -1;
    } else if (req.query.department_id) {
      userWhere.department_id = Number(req.query.department_id);
    }

    if (req.query.user_id) {
      userWhere.id = Number(req.query.user_id);
    }

    const users = await User.findAll({
      where: userWhere,
      attributes: ['id', 'full_name', 'employee_code', 'department_id'],
      include: [{ model: Department, as: 'department', attributes: ['id', 'name', 'code'] }],
      order: [['full_name', 'ASC']]
    });

    const balanceMap = await ensureBalancesForUsers(
      users.map((u) => u.id),
      year
    );

    const balances = users.map((user) => ({
      user: {
        id: user.id,
        full_name: user.full_name,
        employee_code: user.employee_code,
        department: user.department
      },
      balance: balanceMap.get(Number(user.id)) || {
        user_id: user.id,
        year,
        annual_entitlement: DEFAULT_ANNUAL_DAYS,
        used_days: 0,
        remaining_days: DEFAULT_ANNUAL_DAYS,
        carried_over_days: 0
      }
    }));

    res.status(200).json({ success: true, year, total: balances.length, balances });
  } catch (error) {
    next(error);
  }
};

// PUT /api/leave-balances/:userId/:year — admin điều chỉnh số dư phép
export const updateBalance = async (req, res, next) => {
  try {
    const { userId, year } = req.params;
    const { annual_entitlement, carried_over_days } = req.body;

    const user = await User.findByPk(userId, { attributes: ['id', 'full_name'] });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy nhân viên.' });
    }

    const balance = await ensureBalance(Number(userId), Number(year));

    const nextEntitlement =
      annual_entitlement !== undefined
        ? Number(Number(annual_entitlement).toFixed(2))
        : Number(balance.annual_entitlement);
    const nextCarriedOver =
      carried_over_days !== undefined
        ? Number(Number(carried_over_days).toFixed(2))
        : Number(balance.carried_over_days);
    const currentUsed = Number(balance.used_days) || 0;
    const totalEntitled = Number((nextEntitlement + nextCarriedOver).toFixed(2));

    if (totalEntitled < currentUsed) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_LEAVE_BALANCE',
        message: `Tổng định mức phép năm và phép chuyển tiếp (${totalEntitled} ngày) không thể nhỏ hơn số ngày phép nhân viên đã sử dụng (${currentUsed} ngày).`
      });
    }

    balance.annual_entitlement = nextEntitlement;
    balance.carried_over_days = nextCarriedOver;
    balance.remaining_days = Number((totalEntitled - currentUsed).toFixed(2));
    await balance.save();

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'leave_balance.update',
      entityType: 'leave_balance',
      entityId: balance.id,
      details: { target_user_id: userId, year, annual_entitlement, carried_over_days }
    });

    res.status(200).json({ success: true, message: 'Cập nhật số dư phép thành công.', balance });
  } catch (error) {
    next(error);
  }
};
