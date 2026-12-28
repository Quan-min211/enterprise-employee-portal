import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const WORK_SHIFTS = ['office', 'shift_1', 'shift_2', 'shift_3'];

export const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  employee_code: {
    type: DataTypes.STRING(20),
    allowNull: false,
    unique: true
  },
  full_name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  email: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
    validate: {
      isEmail: true
    }
  },
  password: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  role: {
    type: DataTypes.ENUM('admin', 'manager', 'employee'),
    defaultValue: 'employee',
    allowNull: false
  },
  position: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  work_shift: {
    type: DataTypes.ENUM(...WORK_SHIFTS),
    defaultValue: 'office',
    allowNull: false
  },
  phone: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  avatar_url: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  hire_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  status: {
    type: DataTypes.ENUM('active', 'inactive'),
    defaultValue: 'active'
  },
  must_change_password: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  failed_login_attempts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  locked_until: {
    type: DataTypes.DATE,
    allowNull: true
  },
  token_version: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  department_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  tableName: 'users',
  paranoid: true,
  deletedAt: 'deleted_at',
  indexes: [
    { fields: ['email'], name: 'idx_users_email' },
    { fields: ['employee_code'], name: 'idx_users_employee_code' },
    { fields: ['department_id', 'status'], name: 'idx_users_dept_status' },
    { fields: ['role'], name: 'idx_users_role' },
    { fields: ['status'], name: 'idx_users_status' },
    { fields: ['deleted_at'], name: 'idx_users_deleted_at' }
  ]
});
