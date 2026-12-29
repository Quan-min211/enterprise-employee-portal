/**
 * Mail Service (IMP-10) — Automated HR Transactional Emails via Nodemailer
 *
 * Design guarantees:
 * - Graceful fallback: When `SMTP_HOST` is not configured, returns `{ sent: false, skipped: true }`
 *   without throwing or blocking business transactions.
 * - Fault isolation: Any SMTP network/auth error is caught and reported safely so HTTP APIs never 500.
 * - HTML XSS protection: All user-supplied fields (`full_name`, `reason`, `manager_comment`) are
 *   strictly HTML-escaped before interpolation into email HTML templates.
 */

let cachedTransporter = null;
let cachedConfigSignature = null;
let injectedTestTransporter = null;

export const escapeHtml = (input) =>
  String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const isSmtpConfigured = (env = process.env) =>
  Boolean(env?.SMTP_HOST && String(env.SMTP_HOST).trim().length > 0);

/**
 * Cho phép inject mock transporter trong bộ kiểm thử tự động mà không cần kết nối SMTP thật.
 */
export const setMailTransporterForTests = (transporter) => {
  injectedTestTransporter = transporter;
};

const getOrCreateTransporter = async () => {
  if (injectedTestTransporter) {
    return injectedTestTransporter;
  }

  if (!isSmtpConfigured()) {
    return null;
  }

  const host = String(process.env.SMTP_HOST).trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = process.env.SMTP_USER ? String(process.env.SMTP_USER).trim() : '';
  const pass = process.env.SMTP_PASS ? String(process.env.SMTP_PASS) : '';
  const signature = `${host}:${port}:${secure}:${user}`;

  if (cachedTransporter && cachedConfigSignature === signature) {
    return cachedTransporter;
  }

  const nodemailerModule = await import('nodemailer');
  const nodemailer = nodemailerModule.default || nodemailerModule;

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user ? { auth: { user, pass } } : {})
  });
  cachedConfigSignature = signature;

  return cachedTransporter;
};

const leaveTypeLabels = {
  annual: 'Nghỉ phép năm',
  sick: 'Nghỉ ốm / Khám bệnh',
  unpaid: 'Nghỉ không lương',
  overtime: 'Làm thêm giờ (OT)',
  other: 'Nghỉ lý do khác'
};

/**
 * Tạo tiêu đề, nội dung text thuần và HTML chuẩn doanh nghiệp cho email thông báo kết quả duyệt/từ chối đơn.
 */
export const buildLeaveDecisionEmail = ({
  applicant,
  approverName = 'Ban Quản lý',
  request,
  status,
  managerComment = null,
  portalUrl = process.env.CLIENT_URL || 'http://localhost:5173'
}) => {
  const isApproved = status === 'approved';
  const statusLabel = isApproved ? 'ĐÃ PHÊ DUYỆT' : 'ĐÃ TỪ CHỐI';
  const statusColor = isApproved ? '#059669' : '#DC2626';
  const isOvertime = request?.request_type === 'overtime';
  const categoryLabel = isOvertime
    ? 'Đăng ký Làm thêm giờ (OT)'
    : leaveTypeLabels[request?.leave_type] || 'Đơn nghỉ phép';

  const durationSummary = isOvertime
    ? `${Number(request?.day_count || 1)} ngày${request?.ot_hours ? ` (${Number(request.ot_hours)} giờ OT)` : ''}`
    : `${Number(request?.day_count || 0)} ngày công`;

  const cleanPortalUrl = String(portalUrl).split(',')[0].trim().replace(/\/+$/, '');
  const leavesUrl = `${cleanPortalUrl}/leaves`;

  const subject = `[Fu Sheng Portal] Đơn #${request?.id} (${categoryLabel}) của bạn ${isApproved ? 'đã được phê duyệt' : 'đã bị từ chối'}`;

  const textLines = [
    `Xin chào ${applicant?.full_name || 'Anh/Chị'},`,
    '',
    `Đơn #${request?.id} (${categoryLabel}) của bạn đã được cập nhật trạng thái: ${statusLabel}.`,
    `- Thời gian: ${request?.start_date} đến ${request?.end_date} (${durationSummary})`,
    `- Người xử lý: ${approverName}`,
    ...(managerComment ? [`- Ghi chú từ quản lý: ${managerComment}`] : []),
    '',
    `Xem chi tiết trên Cổng nội bộ Fu Sheng: ${leavesUrl}`
  ];

  const html = `<!DOCTYPE html>
<html lang="vi">
<body style="font-family: Inter, Arial, sans-serif; background-color: #F8FAFC; color: #0F172A; padding: 24px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 580px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; padding: 24px;">
    <tr>
      <td>
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; color: #2563EB; text-transform: uppercase;">Fu Sheng Industrial (Vietnam)</p>
        <h2 style="margin: 0 0 16px; font-size: 18px;">Thông báo kết quả xử lý đơn #${escapeHtml(request?.id)}</h2>
        <p style="margin: 0 0 12px;">Xin chào <strong>${escapeHtml(applicant?.full_name || 'Anh/Chị')}</strong>,</p>
        <p style="margin: 0 0 16px;">Đơn đề xuất của bạn đã được chuyển sang trạng thái <strong style="color: ${statusColor};">${statusLabel}</strong>.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="6" style="background: #F1F5F9; border-radius: 6px; font-size: 14px; margin-bottom: 16px;">
          <tr><td><strong>Phân loại:</strong></td><td>${escapeHtml(categoryLabel)}</td></tr>
          <tr><td><strong>Thời gian:</strong></td><td>${escapeHtml(request?.start_date)} &rarr; ${escapeHtml(request?.end_date)} (${escapeHtml(durationSummary)})</td></tr>
          <tr><td><strong>Người xử lý:</strong></td><td>${escapeHtml(approverName)}</td></tr>
          ${
            managerComment
              ? `<tr><td><strong>Ghi chú quản lý:</strong></td><td>${escapeHtml(managerComment)}</td></tr>`
              : ''
          }
        </table>
        <p style="margin: 0;"><a href="${escapeHtml(leavesUrl)}" style="display: inline-block; padding: 10px 16px; background: #2563EB; color: #FFFFFF; text-decoration: none; border-radius: 6px; font-weight: 600;">Xem chi tiết trên Cổng nội bộ</a></p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    text: textLines.join('\n'),
    html
  };
};

export const sendMailSafe = async ({ to, subject, text, html }) => {
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    return { sent: false, skipped: true, reason: 'invalid_recipient' };
  }

  try {
    const transporter = await getOrCreateTransporter();
    if (!transporter) {
      return { sent: false, skipped: true, reason: 'smtp_not_configured' };
    }

    const from =
      process.env.SMTP_FROM || '"Fu Sheng HR Portal" <no-reply@fusheng.com.vn>';

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html
    });

    return {
      sent: true,
      skipped: false,
      messageId: info?.messageId || null
    };
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[MailService] Failed to send email notification:', error.message);
    }
    return {
      sent: false,
      skipped: false,
      error: error.message
    };
  }
};

export const sendLeaveDecisionEmail = async ({
  applicant,
  approverName,
  request,
  status,
  managerComment
}) => {
  if (!applicant?.email) {
    return { sent: false, skipped: true, reason: 'missing_applicant_email' };
  }

  const { subject, text, html } = buildLeaveDecisionEmail({
    applicant,
    approverName,
    request,
    status,
    managerComment
  });

  return sendMailSafe({
    to: applicant.email,
    subject,
    text,
    html
  });
};
