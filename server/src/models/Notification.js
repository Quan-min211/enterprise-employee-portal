import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const NOTIFICATION_TYPES = [
  'leave_submitted',
  'leave_approved',
  'leave_rejected',
  'announcement_urgent',
  'system'
];

export const Notification = sequelize.define(
  'Notification',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    actor_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    },
    type: {
      type: DataTypes.ENUM(...NOTIFICATION_TYPES),
      defaultValue: 'system',
      allowNull: false
    },
    title: {
      type: DataTypes.STRING(255),
      allowNull: false
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    link: {
      type: DataTypes.STRING(255),
      allowNull: true,
      defaultValue: '/leaves'
    },
    entity_type: {
      type: DataTypes.STRING(50),
      allowNull: true,
      defaultValue: null
    },
    entity_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    },
    is_read: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    },
    read_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    }
  },
  {
    tableName: 'notifications',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['user_id', 'is_read', 'created_at'],
        name: 'idx_notifications_user_read_created'
      }
    ]
  }
);
