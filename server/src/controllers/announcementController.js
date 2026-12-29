import { Op } from 'sequelize';
import { Announcement, User } from '../models/index.js';
import { writeAuditLog } from '../utils/auditLogger.js';
import { notifyStaffOnUrgentAnnouncement } from '../services/notificationService.js';

/**
 * Lấy chuỗi ngày hiện tại định dạng 'YYYY-MM-DD' theo múi giờ nghiệp vụ (mặc định: Asia/Ho_Chi_Minh).
 */
export const getCurrentDateString = (
  now = new Date(),
  timeZone = process.env.APP_TIMEZONE || 'Asia/Ho_Chi_Minh'
) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
};

const extractDatePrefix = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const str = String(value).trim();
  return str.length >= 10 ? str.slice(0, 10) : null;
};

/**
 * Kiểm tra thông báo đã hết hạn hay chưa theo quy tắc `expires_at < CURDATE()`
 * (thông báo có ngày hết hạn bằng đúng hôm nay vẫn còn hiệu lực đến hết ngày).
 */
export const isAnnouncementExpired = (
  expiresAt,
  referenceDateStr = getCurrentDateString()
) => {
  const expiresDateStr = extractDatePrefix(expiresAt);
  if (!expiresDateStr) {
    return false;
  }
  return expiresDateStr < referenceDateStr;
};

/**
 * Xây dựng điều kiện Sequelize `where` chỉ lấy thông báo đang phát hành và chưa hết hạn.
 */
export const buildActiveAnnouncementWhere = (
  referenceDateStr = getCurrentDateString()
) => ({
  status: 'published',
  [Op.or]: [
    { expires_at: null },
    { expires_at: { [Op.gte]: new Date(`${referenceDateStr}T00:00:00.000Z`) } }
  ]
});

export const getAnnouncements = async (req, res, next) => {
  try {
    const todayDateStr = getCurrentDateString();
    const isAdmin = req.user?.role === 'admin';
    const includeExpired =
      isAdmin &&
      ['true', '1'].includes(String(req.query.include_expired || '').toLowerCase());

    const where = {};

    if (req.query.priority) {
      where.priority = req.query.priority;
    }

    if (req.query.status && isAdmin) {
      where.status = req.query.status;
    } else if (!includeExpired) {
      where.status = req.query.status || 'published';
    }

    if (!includeExpired) {
      where[Op.or] = [
        { expires_at: null },
        { expires_at: { [Op.gte]: new Date(`${todayDateStr}T00:00:00.000Z`) } }
      ];
    }

    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
    const { count, rows } = await Announcement.findAndCountAll({
      where,
      include: [
        { model: User, as: 'author', attributes: ['id', 'full_name', 'role'] }
      ],
      order: [['created_at', 'DESC']],
      limit,
      offset: (page - 1) * limit
    });

    const announcements = rows.map((item) => {
      const plain = typeof item.toJSON === 'function' ? item.toJSON() : { ...item };
      return {
        ...plain,
        is_expired: isAnnouncementExpired(plain.expires_at, todayDateStr)
      };
    });

    res.status(200).json({
      success: true,
      total: count,
      page,
      totalPages: Math.ceil(count / limit),
      announcements
    });
  } catch (error) {
    next(error);
  }
};

export const createAnnouncement = async (req, res, next) => {
  try {
    const { title, content, priority, expires_at, status } = req.body;

    const announcement = await Announcement.create({
      title,
      content,
      priority: priority || 'normal',
      status: status || 'published',
      expires_at: expires_at || null,
      author_id: req.user.id
    });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'announcement.create',
      entityType: 'announcement',
      entityId: announcement.id,
      details: { priority: announcement.priority, title: announcement.title, status: announcement.status }
    });

    await notifyStaffOnUrgentAnnouncement({
      announcement,
      authorId: req.user.id
    });

    res.status(201).json({
      success: true,
      message: 'Dang thong bao thanh cong.',
      announcement
    });
  } catch (error) {
    next(error);
  }
};

const getEditablePayload = (body) => {
  const allowedFields = ['title', 'content', 'priority', 'expires_at', 'status'];
  return allowedFields.reduce((payload, field) => {
    if (body[field] !== undefined) payload[field] = body[field] || null;
    return payload;
  }, {});
};

export const updateAnnouncement = async (req, res, next) => {
  try {
    const announcement = await Announcement.findByPk(req.params.id);
    if (!announcement) {
      return res.status(404).json({ success: false, message: 'Khong tim thay thong bao.' });
    }

    if (req.user.role !== 'admin' && announcement.author_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Ban chi co the sua thong bao cua minh.' });
    }

    const payload = getEditablePayload(req.body);
    await announcement.update(payload);
    await writeAuditLog({ req, userId: req.user.id, action: 'announcement.update', entityType: 'announcement', entityId: announcement.id, details: { title: announcement.title, status: announcement.status } });
    res.status(200).json({ success: true, message: 'Cap nhat thong bao thanh cong.', announcement });
  } catch (error) {
    next(error);
  }
};

export const deleteAnnouncement = async (req, res, next) => {
  try {
    const announcement = await Announcement.findByPk(req.params.id);
    if (!announcement) {
      return res.status(404).json({ success: false, message: 'Khong tim thay thong bao.' });
    }

    if (req.user.role !== 'admin' && announcement.author_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Ban chi co the xoa thong bao cua minh.' });
    }

    // Soft delete via paranoid model (sets deleted_at = NOW())
    await announcement.destroy();
    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'announcement.delete',
      entityType: 'announcement',
      entityId: announcement.id,
      details: { title: announcement.title, soft_delete: true }
    });
    res.status(200).json({ success: true, message: 'Xoa thong bao thanh cong.' });
  } catch (error) {
    next(error);
  }
};
