export const leaveLabels = {
  annual: 'Phép năm',
  sick: 'Nghỉ ốm',
  unpaid: 'Nghỉ không lương',
  overtime: 'Làm thêm giờ (OT)',
  other: 'Khác'
};

export const statusLabels = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy'
};

export const roleLabels = {
  admin: 'Quản trị viên',
  manager: 'Quản lý bộ phận',
  employee: 'Nhân viên'
};

export const priorityLabels = {
  urgent: 'Khẩn cấp',
  important: 'Quan trọng',
  normal: 'Thông thường'
};

export const holidayTypeLabels = {
  national: 'Nghỉ lễ Quốc gia',
  company: 'Lịch Công ty',
  maintenance: 'Bảo trì nhà máy'
};

export const REPORT_YEAR_OPTIONS = [2024, 2025, 2026, 2027];

export const auditActionLabels = {
  'auth.login': { label: 'Đăng nhập', className: 'badge-info' },
  'auth.logout': { label: 'Đăng xuất', className: 'badge-subtle' },
  'leave.create': { label: 'Tạo đơn phép', className: 'badge-accent' },
  'leave.export': { label: 'Xuất CSV phép', className: 'badge-normal' },
  'leave.approved': { label: 'Duyệt đơn phép', className: 'badge-approved' },
  'leave.rejected': { label: 'Từ chối đơn phép', className: 'badge-rejected' },
  'leave.cancelled': { label: 'Hủy đơn phép', className: 'badge-cancelled' },
  'leave_balance.update': { label: 'Chỉnh số dư phép', className: 'badge-warning' },
  'holiday.create': { label: 'Thêm ngày lễ', className: 'badge-success' },
  'holiday.update': { label: 'Sửa ngày lễ', className: 'badge-warning' },
  'holiday.delete': { label: 'Xóa ngày lễ', className: 'badge-danger' },
  'holiday.seed': { label: 'Khởi tạo lễ VN', className: 'badge-info' },
  'employee.create': { label: 'Thêm nhân viên', className: 'badge-success' },
  'employee.update': { label: 'Sửa nhân viên', className: 'badge-warning' },
  'employee.deactivate': { label: 'Khóa tài khoản', className: 'badge-danger' },
  'employee.profile.update': { label: 'Cập nhật hồ sơ', className: 'badge-accent' },
  'employee.password.change': { label: 'Đổi mật khẩu', className: 'badge-warning' },
  'department.create': { label: 'Thêm phòng ban', className: 'badge-success' },
  'department.update': { label: 'Sửa phòng ban', className: 'badge-warning' },
  'department.delete': { label: 'Xóa phòng ban', className: 'badge-danger' },
  'announcement.create': { label: 'Đăng thông báo', className: 'badge-success' },
  'announcement.update': { label: 'Sửa thông báo', className: 'badge-warning' },
  'announcement.delete': { label: 'Xóa thông báo', className: 'badge-danger' }
};

export const sortByPriority = (a, b) => {
  const order = { urgent: 0, important: 1, normal: 2 };
  return (order[a.priority] ?? 9) - (order[b.priority] ?? 9);
};

export const formatAuditAction = (action) =>
  auditActionLabels[action] || { label: action || 'Thao tác', className: 'badge-subtle' };

export const formatAuditDetails = (log) => {
  if (!log?.details) return '-';
  if (typeof log.details === 'string') return log.details;
  if (typeof log.details === 'object') {
    if (log.details.full_name) return log.details.full_name;
    if (log.details.title) return log.details.title;
    if (log.details.name) return log.details.name;
    if (log.details.email) return log.details.email;
    if (log.details.reason) return log.details.reason;
    if (log.details.status) return `Trạng thái: ${log.details.status}`;
    try {
      const entries = Object.entries(log.details);
      if (entries.length > 0) return `${entries[0][0]}: ${entries[0][1]}`;
    } catch {
      return '-';
    }
  }
  return '-';
};

export const formatUptime = (seconds) => {
  if (!seconds || seconds <= 0) return 'Vừa khởi động';
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  return `${m} phút`;
};
