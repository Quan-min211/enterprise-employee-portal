import { Notification, User } from '../models/index.js';

export const getMyNotifications = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 15, 1), 50);
    const unreadOnly = ['true', '1'].includes(
      String(req.query.unread_only || '').toLowerCase()
    );

    const where = {
      user_id: req.user.id,
      ...(unreadOnly ? { is_read: false } : {})
    };

    const [unreadCount, result] = await Promise.all([
      Notification.count({
        where: { user_id: req.user.id, is_read: false }
      }),
      Notification.findAndCountAll({
        where,
        include: [
          {
            model: User,
            as: 'actor',
            attributes: ['id', 'full_name', 'role']
          }
        ],
        order: [
          ['created_at', 'DESC'],
          ['id', 'DESC']
        ],
        limit
      })
    ]);

    res.status(200).json({
      success: true,
      unreadCount,
      total: result.count,
      notifications: result.rows
    });
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    const notificationId = Number(req.params.id);
    const notification = await Notification.findOne({
      where: {
        id: notificationId,
        user_id: req.user.id
      }
    });

    if (!notification) {
      return res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy thông báo.'
      });
    }

    if (!notification.is_read) {
      notification.is_read = true;
      notification.read_at = new Date();
      await notification.save();
    }

    res.status(200).json({
      success: true,
      message: 'Đã đánh dấu đã đọc.',
      notification
    });
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const [updatedCount] = await Notification.update(
      {
        is_read: true,
        read_at: new Date()
      },
      {
        where: {
          user_id: req.user.id,
          is_read: false
        }
      }
    );

    res.status(200).json({
      success: true,
      message: 'Đã đánh dấu đã đọc toàn bộ thông báo.',
      updatedCount
    });
  } catch (error) {
    next(error);
  }
};
