/**
 * Notification Service (IMP-10) — In-App Notification Persistence & Email Dispatch
 *
 * Non-blocking design: Any DB/SMTP error during notification dispatch is safely caught
 * so primary HR operations (submitting/approving leaves, publishing announcements) never fail.
 */
import { Op } from 'sequelize';
import { Department, Notification, User } from '../models/index.js';
import { sendLeaveDecisionEmail } from './mailService.js';

export const createSafeNotification = async (payload) => {
  try {
    if (!payload?.user_id) return null;
    return await Notification.create({
      user_id: payload.user_id,
      actor_id: payload.actor_id ?? null,
      type: payload.type || 'system',
      title: payload.title,
      message: payload.message,
      link: payload.link || '/leaves',
      entity_type: payload.entity_type || null,
      entity_id: payload.entity_id ?? null,
      is_read: false
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[NotificationService] createSafeNotification skipped:', error.message);
    }
    return null;
  }
};

/**
 * Khi nhân viên nộp đơn nghỉ phép / OT mới: gửi thông báo In-App cho Trưởng bộ phận (Manager) phụ trách.
 */
export const notifyManagersOnLeaveSubmitted = async ({ request, actorId }) => {
  try {
    const applicant = await User.findByPk(request.user_id, {
      attributes: ['id', 'full_name', 'employee_code', 'department_id']
    });
    if (!applicant) return [];

    const recipientIds = new Set();

    if (applicant.department_id) {
      const dept = await Department.findByPk(applicant.department_id, {
        attributes: ['id', 'manager_id']
      });
      if (dept?.manager_id && Number(dept.manager_id) !== Number(actorId)) {
        recipientIds.add(Number(dept.manager_id));
      }

      const deptManagers = await User.findAll({
        where: {
          department_id: applicant.department_id,
          role: 'manager',
          status: 'active',
          id: { [Op.ne]: actorId }
        },
        attributes: ['id']
      });
      deptManagers.forEach((mgr) => recipientIds.add(Number(mgr.id)));
    }

    if (recipientIds.size === 0) {
      return [];
    }

    const isOvertime = request.request_type === 'overtime';
    const label = isOvertime ? 'đơn tăng ca (OT)' : 'đơn nghỉ phép';
    const rows = Array.from(recipientIds).map((managerId) => ({
      user_id: managerId,
      actor_id: actorId ?? null,
      type: 'leave_submitted',
      title: 'Đơn mới chờ phê duyệt',
      message: `${applicant.full_name} (${applicant.employee_code || `#${applicant.id}`}) vừa gửi ${label} từ ${request.start_date} đến ${request.end_date}.`,
      link: '/leaves',
      entity_type: 'leave_request',
      entity_id: request.id,
      is_read: false
    }));

    return await Notification.bulkCreate(rows);
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[NotificationService] notifyManagersOnLeaveSubmitted skipped:', error.message);
    }
    return [];
  }
};

/**
 * Khi Manager / Admin duyệt hoặc từ chối đơn:
 * 1. Tạo thông báo In-App cho người nộp đơn.
 * 2. Gửi Email thông báo tự động qua Nodemailer (có fallback an toàn khi chưa cấu hình SMTP).
 */
export const notifyApplicantOnLeaveDecision = async ({
  request,
  status,
  managerComment = null,
  approver
}) => {
  const isApproved = status === 'approved';
  const isOvertime = request.request_type === 'overtime';
  const categoryText = isOvertime ? 'Đơn tăng ca (OT)' : 'Đơn nghỉ phép';
  const approverName = approver?.name || approver?.full_name || 'Cấp quản lý';

  const title = isApproved
    ? `${categoryText} #${request.id} đã được duyệt`
    : `${categoryText} #${request.id} đã bị từ chối`;

  const commentSuffix = managerComment ? ` Ghi chú: "${managerComment}".` : '';
  const message = `${categoryText} từ ${request.start_date} đến ${request.end_date} đã được ${
    isApproved ? 'phê duyệt' : 'từ chối'
  } bởi ${approverName}.${commentSuffix}`;

  const notification = await createSafeNotification({
    user_id: request.user_id,
    actor_id: approver?.id ?? null,
    type: isApproved ? 'leave_approved' : 'leave_rejected',
    title,
    message,
    link: '/leaves',
    entity_type: 'leave_request',
    entity_id: request.id
  });

  let emailResult = { sent: false, skipped: true, reason: 'applicant_not_loaded' };
  try {
    const applicant = await User.findByPk(request.user_id, {
      attributes: ['id', 'full_name', 'email', 'employee_code']
    });
    if (applicant?.email) {
      emailResult = await sendLeaveDecisionEmail({
        applicant,
        approverName,
        request,
        status,
        managerComment
      });
    }
  } catch (error) {
    emailResult = { sent: false, skipped: false, error: error.message };
  }

  return { notification, emailResult };
};

/**
 * Khi Admin / Manager đăng thông báo khẩn cấp (`urgent`): phát thông báo In-App đến toàn bộ nhân sự đang hoạt động.
 */
export const notifyStaffOnUrgentAnnouncement = async ({ announcement, authorId }) => {
  try {
    if (announcement?.priority !== 'urgent' || announcement?.status === 'archived') {
      return [];
    }

    const recipients = await User.findAll({
      where: {
        status: 'active',
        ...(authorId ? { id: { [Op.ne]: authorId } } : {})
      },
      attributes: ['id']
    });

    if (!recipients.length) return [];

    const rows = recipients.map((u) => ({
      user_id: u.id,
      actor_id: authorId ?? null,
      type: 'announcement_urgent',
      title: `Thông báo khẩn: ${announcement.title}`,
      message: String(announcement.content || '').slice(0, 220),
      link: '/announcements',
      entity_type: 'announcement',
      entity_id: announcement.id,
      is_read: false
    }));

    return await Notification.bulkCreate(rows);
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[NotificationService] notifyStaffOnUrgentAnnouncement skipped:', error.message);
    }
    return [];
  }
};
