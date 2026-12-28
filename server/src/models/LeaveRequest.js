import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const DAY_SESSIONS = ['full_day', 'morning', 'afternoon'];
export const LEAVE_WORK_SHIFTS = ['office', 'shift_1', 'shift_2', 'shift_3'];

export const LeaveRequest = sequelize.define('LeaveRequest', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  request_type: {
    type: DataTypes.ENUM('leave', 'overtime'),
    defaultValue: 'leave',
    allowNull: false
  },
  leave_type: {
    type: DataTypes.ENUM('annual', 'sick', 'unpaid', 'overtime', 'other'),
    defaultValue: 'annual',
    allowNull: false
  },
  start_date: {
    type: DataTypes.DATEONLY,
    allowNull: false
  },
  end_date: {
    type: DataTypes.DATEONLY,
    allowNull: false
  },
  day_session: {
    type: DataTypes.ENUM(...DAY_SESSIONS),
    defaultValue: 'full_day',
    allowNull: false
  },
  work_shift: {
    type: DataTypes.ENUM(...LEAVE_WORK_SHIFTS),
    defaultValue: 'office',
    allowNull: false
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  day_count: {
    type: DataTypes.DECIMAL(5, 2),
    defaultValue: 1,
    allowNull: false
  },
  // Só giờ làm thêm — chỉ dùng cho đơn OT (request_type = 'overtime')
  ot_hours: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: true,
    defaultValue: null
  },
  status: {
    // 'cancelled' added in migration 002
    type: DataTypes.ENUM('pending', 'approved', 'rejected', 'cancelled'),
    defaultValue: 'pending',
    allowNull: false
  },
  manager_comment: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'leave_requests',
  paranoid: true,
  deletedAt: 'deleted_at',
  indexes: [
    { fields: ['user_id', 'status'], name: 'idx_leaves_user_status' },
    { fields: ['user_id', 'status', 'start_date'], name: 'idx_leaves_user_status_start_date' },
    { fields: ['work_shift', 'start_date'], name: 'idx_leaves_work_shift_start_date' },
    { fields: ['start_date'], name: 'idx_leaves_start_date' },
    { fields: ['status'], name: 'idx_leaves_status' },
    { fields: ['deleted_at'], name: 'idx_leaves_deleted_at' }
  ]
});

