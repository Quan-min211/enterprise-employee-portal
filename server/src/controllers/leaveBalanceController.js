import { Op } from 'sequelize';
import { LeaveBalance, User, Department } from '../models/index.js';
import { getManagedDepartmentIds } from '../utils/departmentScope.js';
import { writeAuditLog } from '../utils/auditLogger.js';

const DEFAULT_ANNUAL_DAYS = 12;

/**
 * Đảm bảo bản ghi leave_balance tồn tại cho user + năm.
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

// GET /api/leaves/balances/me?year=YYYY — nhân viên xem số dư phép của mình
export const getMyBalance = async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const balance = await ensureBalance(req.user.id, year);
    res.status(200).json({ success: true, year, balance });
  } catch (error) {
    next(error);
  }
};

// GET /api/leaves/balances?year=YYYY&department_id= — manager/admin xem theo phòng ban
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
      include: [{ model: Department, as: 'department', attributes: ['id', 'name', 'code'] }]
    });

    // Đảm bảo có bản ghi balance cho mỗi user
    const balances = await Promise.all(
      users.map(async (user) => {
        const balance = await ensureBalance(user.id, year);
        return {
          user: {
            id: user.id,
            full_name: user.full_name,
            employee_code: user.employee_code,
            department: user.department
          },
          balance
        };
      })
    );

    res.status(200).json({ success: true, year, total: balances.length, balances });
  } catch (error) {
    next(error);
  }
};

// PUT /api/leaves/balances/:userId/:year — admin điều chỉnh số dư phép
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
