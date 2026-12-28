import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { Department, User } from '../models/index.js';
import { writeAuditLog } from '../utils/auditLogger.js';
import { getAuthCookieOptions } from '../config/cookie.js';
import { escapeCsvValue } from '../utils/csv.js';
import { getManagedDepartmentIds } from '../utils/departmentScope.js';
import { validatePasswordPolicy } from '../utils/passwordPolicy.js';
import { buildSafeLikePattern } from '../utils/sqlSearch.js';

const userInclude = [{ model: Department, as: 'department', attributes: ['id', 'name', 'code'] }];

// Public intranet directory fields (safe for all authenticated coworkers; no HR/security internals)
const directoryAttributes = [
  'id',
  'employee_code',
  'full_name',
  'email',
  'phone',
  'position',
  'work_shift',
  'avatar_url',
  'department_id',
  'status'
];

// Detailed HR & account profile fields (Admin, self, or Manager of the employee's department;
// still strictly excludes password, token_version, failed_login_attempts, locked_until, deleted_at)
const detailedAttributes = [
  'id',
  'employee_code',
  'full_name',
  'email',
  'phone',
  'role',
  'position',
  'work_shift',
  'avatar_url',
  'department_id',
  'hire_date',
  'status',
  'must_change_password',
  'created_at',
  'updated_at'
];

export const getEmployees = async (req, res, next) => {
  try {
    const { search, department_id, work_shift, page = 1, limit = 10 } = req.query;
    const pageNumber = Math.max(Number(page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(limit) || 10, 1), 50);
    const where = { status: 'active' };

    const searchPattern = buildSafeLikePattern(search);
    if (searchPattern) {
      where[Op.or] = [
        { full_name: { [Op.like]: searchPattern } },
        { employee_code: { [Op.like]: searchPattern } },
        { email: { [Op.like]: searchPattern } }
      ];
    }

    if (department_id) {
      where.department_id = department_id;
    }

    if (work_shift) {
      where.work_shift = work_shift;
    }

    const attributes = req.user.role === 'admin' ? detailedAttributes : directoryAttributes;

    const { count, rows: employees } = await User.findAndCountAll({
      where,
      attributes,
      include: userInclude,
      limit: pageSize,
      offset: (pageNumber - 1) * pageSize,
      order: [['full_name', 'ASC']]
    });

    res.status(200).json({
      success: true,
      total: count,
      page: pageNumber,
      totalPages: Math.ceil(count / pageSize),
      employees
    });
  } catch (error) {
    next(error);
  }
};

export const getEmployeeById = async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    const isAdmin = req.user.role === 'admin';
    const isSelf = targetId === req.user.id;

    const employee = await User.findByPk(targetId, {
      attributes: detailedAttributes,
      include: userInclude
    });

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Khong tim thay nhan vien.' });
    }

    if (!isAdmin && !isSelf) {
      if (req.user.role === 'manager') {
        const managedDeptIds = await getManagedDepartmentIds(req.user.id);
        if (!employee.department_id || !managedDeptIds.includes(employee.department_id)) {
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN',
            message: 'Ban chi duoc xem ho so chi tiet cua nhan vien thuoc phong ban minh phu trach.'
          });
        }
      } else {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Ban khong co quyen xem ho so chi tiet cua nhan vien khac.'
        });
      }
    }

    res.status(200).json({ success: true, employee });
  } catch (error) {
    next(error);
  }
};

export const createEmployee = async (req, res, next) => {
  try {
    const {
      employee_code,
      full_name,
      email,
      password,
      role = 'employee',
      position,
      work_shift = 'office',
      phone,
      avatar_url,
      department_id,
      hire_date,
      status = 'active',
      must_change_password = true
    } = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);
    const employee = await User.create({
      employee_code,
      full_name,
      email,
      password: hashedPassword,
      role,
      position,
      work_shift: work_shift || 'office',
      phone,
      avatar_url: avatar_url || null,
      department_id: department_id || null,
      hire_date: hire_date || null,
      status,
      must_change_password: must_change_password !== undefined ? Boolean(must_change_password) : true
    });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.create',
      entityType: 'user',
      entityId: employee.id,
      details: { employee_code, email, role, must_change_password: true }
    });

    const safeEmployee = await User.findByPk(employee.id, {
      attributes: detailedAttributes,
      include: userInclude
    });

    res.status(201).json({
      success: true,
      message: 'Tao nhan vien thanh cong.',
      employee: safeEmployee
    });
  } catch (error) {
    next(error);
  }
};

export const updateEmployee = async (req, res, next) => {
  try {
    const employee = await User.findByPk(req.params.id);

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Khong tim thay nhan vien.' });
    }

    const allowedFields = [
      'employee_code',
      'full_name',
      'email',
      'role',
      'position',
      'work_shift',
      'phone',
      'avatar_url',
      'department_id',
      'hire_date',
      'status',
      'must_change_password'
    ];
    const payload = allowedFields.reduce((acc, field) => {
      if (req.body[field] !== undefined) {
        const val = field === 'avatar_url' && req.body[field] === '' ? null : req.body[field];
        acc[field] = val ?? null;
      }
      return acc;
    }, {});

    if (req.body.password) {
      payload.password = await bcrypt.hash(req.body.password, 10);
      payload.must_change_password = true; // Admin reset forces password change
      payload.failed_login_attempts = 0;
      payload.locked_until = null;
    }

    const shouldRevokeSessions =
      Boolean(req.body.password) ||
      payload.status === 'inactive' ||
      (payload.role && payload.role !== employee.role);

    if (shouldRevokeSessions) {
      payload.token_version = (employee.token_version ?? 0) + 1;
    }

    if (req.body.unlock === true) {
      payload.failed_login_attempts = 0;
      payload.locked_until = null;
    }

    await employee.update(payload);

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.update',
      entityType: 'user',
      entityId: employee.id,
      details: Object.keys(payload).filter((field) => field !== 'password')
    });

    const safeEmployee = await User.findByPk(employee.id, {
      attributes: detailedAttributes,
      include: userInclude
    });

    res.status(200).json({
      success: true,
      message: 'Cap nhat nhan vien thanh cong.',
      employee: safeEmployee
    });
  } catch (error) {
    next(error);
  }
};

export const deactivateEmployee = async (req, res, next) => {
  try {
    const employee = await User.findByPk(req.params.id);

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Khong tim thay nhan vien.' });
    }

    if (employee.id === req.user.id) {
      return res.status(400).json({ success: false, message: 'Khong the khoa tai khoan dang dang nhap.' });
    }

    employee.status = 'inactive';
    employee.token_version = (employee.token_version ?? 0) + 1;
    await employee.save();

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.deactivate',
      entityType: 'user',
      entityId: employee.id,
      details: { employee_code: employee.employee_code }
    });

    res.status(200).json({ success: true, message: 'Da khoa tai khoan nhan vien.' });
  } catch (error) {
    next(error);
  }
};

export const updateMyProfile = async (req, res, next) => {
  try {
    const allowedFields = ['full_name', 'phone', 'avatar_url'];
    const payload = allowedFields.reduce((acc, field) => {
      if (req.body[field] !== undefined) {
        acc[field] = field === 'avatar_url' && req.body[field] === '' ? null : req.body[field];
      }
      return acc;
    }, {});

    const user = await User.findByPk(req.user.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'Khong tim thay nguoi dung.' });
    }

    await user.update(payload);
    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.profile.update',
      entityType: 'user',
      entityId: req.user.id,
      details: Object.keys(payload)
    });

    const updatedUser = await User.findByPk(req.user.id, {
      attributes: detailedAttributes,
      include: userInclude
    });

    res.status(200).json({ success: true, message: 'Cap nhat ho so thanh cong.', user: updatedUser });
  } catch (error) {
    next(error);
  }
};

export const changeMyPassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    const user = await User.findByPk(req.user.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'Khong tim thay nguoi dung.' });
    }

    const isMatch = await bcrypt.compare(current_password, user.password);
    if (!isMatch) {
      await writeAuditLog({
        req,
        userId: req.user.id,
        action: 'employee.password.change.failed',
        entityType: 'user',
        entityId: req.user.id,
        details: { reason: 'wrong_current_password' }
      });
      return res.status(400).json({ success: false, message: 'Mat khau hien tai khong chinh xac.' });
    }

    if (current_password === new_password) {
      return res.status(400).json({
        success: false,
        message: 'Mat khau moi khong duoc trung voi mat khau hien tai.'
      });
    }

    const policyCheck = validatePasswordPolicy(new_password);
    if (!policyCheck.isValid) {
      return res.status(400).json({
        success: false,
        message: policyCheck.message
      });
    }

    const wasFirstTime = Boolean(user.must_change_password);
    user.password = await bcrypt.hash(new_password, 10);
    user.must_change_password = false;
    user.token_version = (user.token_version ?? 0) + 1;
    await user.save();

    // Re-issue JWT cookie so the current session reflects must_change_password: false and new token_version
    if (process.env.JWT_SECRET) {
      const token = jwt.sign(
        {
          id: user.id,
          email: user.email,
          role: user.role,
          name: user.full_name,
          must_change_password: false,
          token_version: user.token_version
        },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
      );
      res.cookie('token', token, getAuthCookieOptions());
    }

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.password.change',
      entityType: 'user',
      entityId: req.user.id,
      details: { first_time_change: wasFirstTime }
    });

    res.status(200).json({
      success: true,
      message: 'Đổi mật khẩu thành công.',
      must_change_password: false
    });
  } catch (error) {
    next(error);
  }
};

const employeeCsvHeaders = [
  'Mã nhân viên',
  'Họ và tên',
  'Email công việc',
  'Số điện thoại',
  'Mã phòng ban',
  'Tên phòng ban',
  'Chức vụ',
  'Vai trò hệ thống',
  'Ngày vào làm',
  'Trạng thái',
  'Ngày tạo hồ sơ',
  'Ca làm việc'
];

const workShiftExportMap = {
  office: 'Ca Hành chính (08:00-17:00)',
  shift_1: 'Ca 1 (06:00-14:00)',
  shift_2: 'Ca 2 (14:00-22:00)',
  shift_3: 'Ca 3 (22:00-06:00)'
};

export const exportEmployees = async (req, res, next) => {
  try {
    const { search, department_id, work_shift, status } = req.query;
    const where = {};

    if (status && status !== 'all') {
      where.status = status;
    } else if (!status) {
      where.status = 'active';
    }

    if (work_shift) {
      where.work_shift = work_shift;
    }

    const searchPattern = buildSafeLikePattern(search);
    if (searchPattern) {
      where[Op.or] = [
        { full_name: { [Op.like]: searchPattern } },
        { employee_code: { [Op.like]: searchPattern } },
        { email: { [Op.like]: searchPattern } }
      ];
    }

    // Role-based scoping: Manager only exports their own managed department(s)
    if (req.user.role === 'manager') {
      const deptIds = await getManagedDepartmentIds(req.user.id);
      where.department_id = deptIds.length > 0 ? { [Op.in]: deptIds } : -1;
    } else if (department_id) {
      where.department_id = department_id;
    }

    const employees = await User.findAll({
      where,
      attributes: [
        'id',
        'employee_code',
        'full_name',
        'email',
        'phone',
        'position',
        'work_shift',
        'role',
        'hire_date',
        'status',
        'created_at'
      ],
      include: userInclude,
      order: [['full_name', 'ASC']]
    });

    const roleMap = {
      admin: 'Quản trị viên',
      manager: 'Quản lý',
      employee: 'Nhân viên'
    };

    const statusMap = {
      active: 'Đang làm việc',
      inactive: 'Đã nghỉ việc'
    };

    const rows = employees.map((emp) => [
      emp.employee_code,
      emp.full_name,
      emp.email,
      emp.phone || '',
      emp.department?.code || '',
      emp.department?.name || '',
      emp.position || '',
      roleMap[emp.role] || emp.role,
      emp.hire_date || '',
      statusMap[emp.status] || emp.status,
      emp.created_at ? new Date(emp.created_at).toISOString().slice(0, 10) : '',
      workShiftExportMap[emp.work_shift] || emp.work_shift || workShiftExportMap.office
    ]);

    const csv = [
      employeeCsvHeaders.map(escapeCsvValue).join(','),
      ...rows.map((row) => row.map(escapeCsvValue).join(','))
    ].join('\n');

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'employee.export',
      entityType: 'user',
      details: { total: employees.length, filters: req.query }
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="employees-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.status(200).send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
};
