import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Download,
  Filter,
  RotateCcw,
  Check,
  X,
  Ban,
  History
} from 'lucide-react';
import { departmentsApi } from '../api/departmentsApi';
import { employeesApi } from '../api/employeesApi';
import { leavesApi } from '../api/leavesApi';
import Pagination from '../components/Pagination';
import TableSkeleton, { EmptyState } from '../components/TableSkeleton';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  DAY_SESSION_OPTIONS,
  DAY_SESSION_SHORT_LABELS,
  WORK_SHIFT_OPTIONS,
  WORK_SHIFT_SHORT_LABELS
} from '../utils/shiftConstants';


const leaveLabels = {
  annual: 'Phép năm',
  sick: 'Nghỉ ốm / Khám bệnh',
  unpaid: 'Nghỉ không lương',
  overtime: 'Làm thêm giờ (OT)',
  other: 'Lý do khác'
};

const statusLabels = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy'
};

const initialFilters = {
  status: '',
  request_type: '',
  leave_type: '',
  work_shift: '',
  department_id: '',
  user_id: '',
  search: '',
  date_from: '',
  date_to: ''
};

const buildEmptyFormData = (defaultShift = 'office') => ({
  request_type: 'leave',
  leave_type: 'annual',
  day_session: 'full_day',
  work_shift: defaultShift || 'office',
  start_date: '',
  end_date: '',
  ot_hours: '',
  reason: ''
});

export default function LeaveRequests() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const createDialogRef = useRef(null);
  const actionDialogRef = useRef(null);
  const logDialogRef = useRef(null);

  const [requests, setRequests] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [loading, setLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionTarget, setActionTarget] = useState(null);
  const [managerComment, setManagerComment] = useState('');
  const [selectedLogRequest, setSelectedLogRequest] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [formData, setFormData] = useState(() => buildEmptyFormData(user?.work_shift));

  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'admin' || user?.role === 'manager';

  const syncDialog = (dialogRef, isOpen, onClose) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
    dialog.oncancel = (event) => {
      event.preventDefault();
      onClose();
    };
  };

  useEffect(() => {
    syncDialog(createDialogRef, showCreateModal, () => setShowCreateModal(false));
  }, [showCreateModal]);

  useEffect(() => {
    syncDialog(actionDialogRef, Boolean(actionTarget), () => {
      setActionTarget(null);
      setManagerComment('');
    });
  }, [actionTarget]);

  useEffect(() => {
    syncDialog(logDialogRef, Boolean(selectedLogRequest), () => {
      setSelectedLogRequest(null);
      setLogs([]);
    });
  }, [selectedLogRequest]);

  const handleViewLogs = async (request) => {
    setSelectedLogRequest(request);
    setLoadingLogs(true);
    setLogs([]);
    try {
      const res = await leavesApi.getLogs(request.id);
      setLogs(res.logs || []);
    } catch (err) {
      pushToast(err.message || 'Không thể tải lịch sử phê duyệt.', 'error');
    } finally {
      setLoadingLogs(false);
    }
  };

  const fetchRequests = async (activeFilters = filters, nextPage = page) => {
    setLoading(true);
    try {
      const cleanParams = { page: nextPage, limit: 10 };
      Object.entries(activeFilters).forEach(([key, value]) => {
        if (value) cleanParams[key] = value;
      });
      const res = await leavesApi.list(cleanParams);
      setRequests(res.requests || []);
      setMeta({ total: res.total || 0, totalPages: res.totalPages || 1 });
      setPage(res.page || nextPage);
    } catch (err) {
      pushToast(err.message || 'Không thể tải danh sách đơn nghỉ phép.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests(filters, 1);
  }, []);

  useEffect(() => {
    if (isAdmin) {
      departmentsApi.list()
        .then((res) => setDepartments(res.departments || []))
        .catch((err) => pushToast(err.message || 'Không thể tải danh sách phòng ban.', 'error'));
    }
  }, [isAdmin, pushToast]);

  useEffect(() => {
    if (isManager) {
      const params = { limit: 50 };
      if (!isAdmin && user?.department_id) {
        params.department_id = user.department_id;
      } else if (isAdmin && filters.department_id) {
        params.department_id = filters.department_id;
      }
      employeesApi.list(params)
        .then((res) => setEmployees(res.employees || []))
        .catch(() => setEmployees([]));
    }
  }, [isManager, isAdmin, user?.department_id, filters.department_id]);

  const handleDepartmentChange = (deptId) => {
    setFilters((curr) => ({
      ...curr,
      department_id: deptId,
      user_id: ''
    }));
  };

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    fetchRequests(filters, 1);
  };

  const handleResetFilters = () => {
    setFilters(initialFilters);
    fetchRequests(initialFilters, 1);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const isOvertime = formData.request_type === 'overtime';
    const isHalfDay = !isOvertime && formData.day_session !== 'full_day';
    const parsedOtHours = Number(formData.ot_hours);

    if (
      isOvertime &&
      (String(formData.ot_hours).trim() === '' ||
        !Number.isFinite(parsedOtHours) ||
        parsedOtHours < 0.5 ||
        parsedOtHours > 24)
    ) {
      pushToast('Số giờ tăng ca phải nằm trong khoảng từ 0.5 đến 24 giờ.', 'error');
      return;
    }

    const effectiveEndDate = isHalfDay ? formData.start_date : formData.end_date;

    setSubmitting(true);
    try {
      const payload = {
        request_type: formData.request_type,
        leave_type: isOvertime ? 'overtime' : formData.leave_type,
        start_date: formData.start_date,
        end_date: effectiveEndDate,
        work_shift: formData.work_shift || user?.work_shift || 'office',
        reason: formData.reason,
        ...(isOvertime
          ? { ot_hours: parsedOtHours }
          : { day_session: formData.day_session || 'full_day' })
      };
      await leavesApi.create(payload);
      setShowCreateModal(false);
      setFormData(buildEmptyFormData(user?.work_shift));
      pushToast('Gửi đơn đề xuất thành công.', 'success');
      fetchRequests(filters, 1);
    } catch (err) {
      pushToast(err.message || 'Lỗi khi gửi đơn đề xuất.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async () => {
    if (!actionTarget) return;
    try {
      await leavesApi.updateStatus(actionTarget.id, {
        status: actionTarget.status,
        manager_comment: managerComment.trim() || null
      });
      setActionTarget(null);
      setManagerComment('');
      pushToast(
        actionTarget.status === 'approved' ? 'Đã duyệt đơn thành công.' : 'Đã từ chối đơn thành công.',
        'success'
      );
      fetchRequests(filters, page);
    } catch (err) {
      pushToast(err.message || 'Lỗi xử lý duyệt đơn.', 'error');
    }
  };

  const handleCancel = async (id) => {
    if (!window.confirm('Bạn có chắc muốn hủy đơn này không?')) return;
    try {
      await leavesApi.cancel(id);
      pushToast('Đã hủy đơn thành công.', 'success');
      fetchRequests(filters, page);
    } catch (err) {
      pushToast(err.message || 'Không thể hủy đơn.', 'error');
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const activeFilters = {};
      Object.entries(filters).forEach(([key, value]) => {
        if (value) activeFilters[key] = value;
      });
      const blob = await leavesApi.exportCsv(activeFilters);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `danh-sach-don-phep-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      pushToast('Đã xuất báo cáo CSV thành công.', 'success');
    } catch (err) {
      pushToast(err.message || 'Không thể xuất báo cáo CSV.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section aria-labelledby="leaves-heading">
      <header className="page-header">
        <hgroup>
          <p className="eyebrow">Quy trình nhân sự Fu Sheng</p>
          <h1 id="leaves-heading">Đơn Nghỉ Phép & Làm Thêm Giờ</h1>
          <p>
            Quản lý quy trình đăng ký, tra cứu và phê duyệt đơn nghỉ phép, tăng ca trực tuyến.
          </p>
        </hgroup>

        <menu className="action-row">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="btn btn-primary"
          >
            <Plus size={16} aria-hidden="true" />
            Tạo đơn mới
          </button>
          {isManager && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting}
              className="btn btn-secondary"
            >
              <Download size={16} aria-hidden="true" />
              {isExporting ? 'Đang xuất CSV...' : 'Xuất báo cáo CSV'}
            </button>
          )}
        </menu>
      </header>

      {/* Bộ lọc đơn nghỉ phép & OT */}
      <search aria-label="Bộ lọc tìm kiếm đơn nghỉ phép và tăng ca">
        <form className="panel filter-panel" onSubmit={handleFilterSubmit}>
          <fieldset>
            <legend className="visually-hidden">Tùy chọn lọc đơn nghỉ phép và làm thêm giờ</legend>
            <div className="leave-filter-grid">
              <p className="field-group">
                <label htmlFor="filter-status">Trạng thái</label>
                <select
                  id="filter-status"
                  value={filters.status}
                  onChange={(e) => setFilters((curr) => ({ ...curr, status: e.target.value }))}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="pending">Chờ duyệt</option>
                  <option value="approved">Đã duyệt</option>
                  <option value="rejected">Từ chối</option>
                  <option value="cancelled">Đã hủy</option>
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="filter-req-type">Nhóm yêu cầu</label>
                <select
                  id="filter-req-type"
                  value={filters.request_type}
                  onChange={(e) => setFilters((curr) => ({ ...curr, request_type: e.target.value }))}
                >
                  <option value="">Tất cả nhóm</option>
                  <option value="leave">Nghỉ phép</option>
                  <option value="overtime">Làm thêm giờ (OT)</option>
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="filter-leave-type">Loại đơn chi tiết</label>
                <select
                  id="filter-leave-type"
                  value={filters.leave_type}
                  onChange={(e) => setFilters((curr) => ({ ...curr, leave_type: e.target.value }))}
                >
                  <option value="">Tất cả loại đơn</option>
                  <option value="annual">Phép năm</option>
                  <option value="sick">Nghỉ ốm / Khám bệnh</option>
                  <option value="unpaid">Nghỉ không lương</option>
                  <option value="overtime">Tăng ca (OT)</option>
                  <option value="other">Lý do khác</option>
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="filter-work-shift">Ca làm việc</label>
                <select
                  id="filter-work-shift"
                  value={filters.work_shift}
                  onChange={(e) => setFilters((curr) => ({ ...curr, work_shift: e.target.value }))}
                >
                  <option value="">Tất cả ca làm việc</option>
                  {WORK_SHIFT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="filter-date-from">Từ ngày</label>
                <input
                  id="filter-date-from"
                  type="date"
                  value={filters.date_from}
                  onChange={(e) => setFilters((curr) => ({ ...curr, date_from: e.target.value }))}
                />
              </p>

              <p className="field-group">
                <label htmlFor="filter-date-to">Đến ngày</label>
                <input
                  id="filter-date-to"
                  type="date"
                  value={filters.date_to}
                  onChange={(e) => setFilters((curr) => ({ ...curr, date_to: e.target.value }))}
                />
              </p>

              {isAdmin && (
                <p className="field-group">
                  <label htmlFor="filter-dept">Phòng ban</label>
                  <select
                    id="filter-dept"
                    value={filters.department_id}
                    onChange={(e) => handleDepartmentChange(e.target.value)}
                  >
                    <option value="">Tất cả phòng ban</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name} ({dept.code})
                      </option>
                    ))}
                  </select>
                </p>
              )}

              {isManager && (
                <p className="field-group">
                  <label htmlFor="filter-user">Nhân viên</label>
                  <select
                    id="filter-user"
                    value={filters.user_id}
                    onChange={(e) => setFilters((curr) => ({ ...curr, user_id: e.target.value }))}
                  >
                    <option value="">Tất cả nhân viên</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.employee_code})
                      </option>
                    ))}
                  </select>
                </p>
              )}

              {isManager && (
                <p className="field-group">
                  <label htmlFor="filter-search">Tìm theo tên / mã NV</label>
                  <input
                    id="filter-search"
                    type="search"
                    placeholder="Tên hoặc mã NV..."
                    value={filters.search}
                    onChange={(e) => setFilters((curr) => ({ ...curr, search: e.target.value }))}
                  />
                </p>
              )}
            </div>

            <menu className="filter-actions">
              <li>
                <button type="submit" className="btn btn-primary">
                  <Filter size={15} aria-hidden="true" />
                  Lọc dữ liệu
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="btn btn-secondary"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Đặt lại
                </button>
              </li>
              <li>
                <output
                  htmlFor="filter-status filter-req-type filter-leave-type filter-date-from filter-date-to filter-dept filter-user filter-search"
                  className="shift-stat"
                >
                  Tìm thấy <strong>{meta.total}</strong> đơn
                </output>
              </li>
            </menu>
          </fieldset>
        </form>
      </search>

      {/* Main Table */}
      {loading ? (
        <TableSkeleton
          columns={['Mã đơn', 'Người nộp', 'Phòng ban', 'Phân loại', 'Thời gian', 'Số ngày', 'Lý do', 'Trạng thái', 'Thao tác']}
          rows={5}
          label="Đang tải danh sách đơn nghỉ phép"
        />
      ) : requests.length === 0 ? (
        <EmptyState
          title="Không tìm thấy đơn nào"
          description="Không có bản ghi phù hợp với điều kiện lọc hiện tại. Thử thay đổi điều kiện hoặc tạo đơn mới."
        />
      ) : (
        <section className="table-shell" aria-label="Bảng danh sách đơn nghỉ phép và tăng ca">
          <table className="responsive-table">
            <caption>Lịch sử đơn nghỉ phép và làm thêm giờ</caption>
            <thead>
              <tr>
                <th scope="col">Mã đơn</th>
                <th scope="col">Người nộp</th>
                <th scope="col">Phòng ban</th>
                <th scope="col">Phân loại</th>
                <th scope="col">Thời gian</th>
                <th scope="col">Số ngày</th>
                <th scope="col">Lý do</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id}>
                  <td data-label="Mã đơn">
                    <code>#{request.id}</code>
                  </td>
                  <td data-label="Người nộp">
                    <strong>{request.applicant?.full_name || 'N/A'}</strong>
                    <br />
                    <small className="muted">{request.applicant?.employee_code}</small>
                  </td>
                  <td data-label="Phòng ban">
                    {request.applicant?.department?.name || (
                      <span className="muted">Chưa phân bổ</span>
                    )}
                  </td>
                  <td data-label="Phân loại">
                    <strong>
                      {request.request_type === 'overtime' ? 'Tăng ca' : 'Nghỉ phép'}
                    </strong>
                    <br />
                    <small className="muted">
                      {leaveLabels[request.leave_type] || request.leave_type}
                    </small>
                    {request.work_shift && (
                      <>
                        <br />
                        <mark className="badge badge-subtle">
                          {WORK_SHIFT_SHORT_LABELS[request.work_shift] || request.work_shift}
                        </mark>
                      </>
                    )}
                  </td>
                  <td data-label="Thời gian">
                    <time dateTime={request.start_date}>{request.start_date}</time>
                    <br />
                    <small className="muted">đến</small>{' '}
                    <time dateTime={request.end_date}>{request.end_date}</time>
                  </td>
                  <td data-label="Số ngày">
                    <strong>{Number(request.day_count || 0)}</strong> ngày
                    {request.day_session && request.day_session !== 'full_day' && (
                      <>
                        <br />
                        <mark className="badge badge-accent">
                          {DAY_SESSION_SHORT_LABELS[request.day_session] || request.day_session}
                        </mark>
                      </>
                    )}
                    {request.ot_hours !== null &&
                      request.ot_hours !== undefined &&
                      Number(request.ot_hours) > 0 && (
                        <>
                          <br />
                          <mark className="badge badge-normal">
                            {Number(request.ot_hours)} giờ OT
                          </mark>
                        </>
                      )}
                  </td>
                  <td data-label="Lý do">
                    <p className="table-reason-text">{request.reason}</p>
                    {request.manager_comment && (
                      <small className="manager-note">
                        <strong>QL:</strong> {request.manager_comment}
                      </small>
                    )}
                  </td>
                  <td data-label="Trạng thái">
                    <mark className={`badge badge-${request.status}`}>
                      {statusLabels[request.status] || request.status}
                    </mark>
                  </td>
                  <td data-label="Thao tác">
                    <div className="action-row">
                      <button
                        type="button"
                        onClick={() => handleViewLogs(request)}
                        className="btn btn-secondary compact-button"
                        aria-label={`Xem lịch sử xử lý đơn số ${request.id}`}
                        title="Xem tiến trình phê duyệt"
                      >
                        <History size={14} aria-hidden="true" />
                        Lịch sử
                      </button>

                      {isManager && request.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setActionTarget({ ...request, status: 'approved' })}
                            className="btn btn-primary compact-button"
                            aria-label={`Duyệt đơn số ${request.id} của ${request.applicant?.full_name}`}
                          >
                            <Check size={14} aria-hidden="true" />
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={() => setActionTarget({ ...request, status: 'rejected' })}
                            className="btn btn-secondary compact-button danger-text"
                            aria-label={`Từ chối đơn số ${request.id} của ${request.applicant?.full_name}`}
                          >
                            <X size={14} aria-hidden="true" />
                            Từ chối
                          </button>
                        </>
                      )}

                      {!isManager && request.user_id === user?.id && request.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleCancel(request.id)}
                          className="btn btn-secondary compact-button danger-text"
                          aria-label={`Hủy đơn số ${request.id}`}
                        >
                          <Ban size={14} aria-hidden="true" />
                          Hủy đơn
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Pagination
        page={page}
        totalPages={meta.totalPages}
        total={meta.total}
        limit={10}
        onChange={(nextPage) => fetchRequests(filters, nextPage)}
      />

      {/* Dialog tạo đơn mới */}
      <dialog ref={createDialogRef} className="dialog dialog-wide" aria-labelledby="create-dialog-title">
        <header className="dialog-header">
          <hgroup>
            <h2 id="create-dialog-title">Đăng Ký Đơn Nghỉ Phép / Tăng Ca</h2>
            <p>Điền thông tin chi tiết để gửi cấp quản lý phê duyệt trực tuyến.</p>
          </hgroup>
        </header>
        <form onSubmit={handleCreate}>
          <fieldset disabled={submitting}>
            <legend className="visually-hidden">Biểu mẫu đăng ký đơn mới</legend>

            <div className="form-grid">
              <p className="field-group">
                <label htmlFor="req-type-input">Nhóm yêu cầu</label>
                <select
                  id="req-type-input"
                  value={formData.request_type}
                  onChange={(e) => {
                    const nextRequestType = e.target.value;
                    setFormData({
                      ...formData,
                      request_type: nextRequestType,
                      leave_type: nextRequestType === 'overtime' ? 'overtime' : 'annual',
                      day_session: 'full_day',
                      ot_hours: nextRequestType === 'overtime' ? formData.ot_hours : ''
                    });
                  }}
                >
                  <option value="leave">Nghỉ phép</option>
                  <option value="overtime">Làm thêm giờ (OT)</option>
                </select>
              </p>

              {formData.request_type === 'overtime' ? (
                <p className="field-group">
                  <label htmlFor="ot-hours-input">Số giờ tăng ca (0.5 – 24 giờ)</label>
                  <input
                    id="ot-hours-input"
                    type="number"
                    inputMode="decimal"
                    min="0.5"
                    max="24"
                    step="0.5"
                    required
                    placeholder="VD: 2.5"
                    aria-describedby="ot-hours-hint"
                    value={formData.ot_hours}
                    onChange={(e) => setFormData({ ...formData, ot_hours: e.target.value })}
                  />
                  <small id="ot-hours-hint" className="muted">
                    Nhập từ 0.5 đến 24 giờ (bước nhảy 0.5 giờ).
                  </small>
                </p>
              ) : (
                <p className="field-group">
                  <label htmlFor="leave-type-input">Loại phép</label>
                  <select
                    id="leave-type-input"
                    value={formData.leave_type}
                    onChange={(e) => setFormData({ ...formData, leave_type: e.target.value })}
                  >
                    <option value="annual">Phép năm</option>
                    <option value="sick">Nghỉ ốm / Khám bệnh</option>
                    <option value="unpaid">Nghỉ không lương</option>
                    <option value="other">Lý do khác</option>
                  </select>
                </p>
              )}

              {formData.request_type !== 'overtime' && (
                <p className="field-group">
                  <label htmlFor="day-session-input">Thời lượng nghỉ</label>
                  <select
                    id="day-session-input"
                    value={formData.day_session}
                    onChange={(e) => {
                      const nextSession = e.target.value;
                      setFormData({
                        ...formData,
                        day_session: nextSession,
                        end_date:
                          nextSession !== 'full_day' && formData.start_date
                            ? formData.start_date
                            : formData.end_date
                      });
                    }}
                  >
                    {DAY_SESSION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </p>
              )}

              <p className="field-group">
                <label htmlFor="work-shift-input">Ca làm việc áp dụng</label>
                <select
                  id="work-shift-input"
                  value={formData.work_shift}
                  onChange={(e) => setFormData({ ...formData, work_shift: e.target.value })}
                >
                  {WORK_SHIFT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="start-date-input">Từ ngày</label>
                <input
                  id="start-date-input"
                  type="date"
                  required
                  value={formData.start_date}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    const isHalfDay =
                      formData.request_type !== 'overtime' && formData.day_session !== 'full_day';
                    setFormData({
                      ...formData,
                      start_date: nextStart,
                      end_date: isHalfDay ? nextStart : formData.end_date
                    });
                  }}
                />
              </p>

              <p className="field-group">
                <label htmlFor="end-date-input">Đến ngày</label>
                <input
                  id="end-date-input"
                  type="date"
                  required
                  disabled={
                    formData.request_type !== 'overtime' && formData.day_session !== 'full_day'
                  }
                  min={formData.start_date || undefined}
                  value={
                    formData.request_type !== 'overtime' && formData.day_session !== 'full_day'
                      ? formData.start_date
                      : formData.end_date
                  }
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                />
                {formData.request_type !== 'overtime' && formData.day_session !== 'full_day' && (
                  <small className="muted">Nghỉ nửa buổi áp dụng trong cùng một ngày (0.5 ngày).</small>
                )}
              </p>
            </div>

            <p className="field-group">
              <label htmlFor="reason-input">Lý do cụ thể</label>
              <textarea
                id="reason-input"
                required
                rows={3}
                minLength={10}
                maxLength={1000}
                placeholder="Ghi rõ lý do xin nghỉ phép hoặc nhiệm vụ tăng ca..."
                value={formData.reason}
                onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
              />
            </p>

            <footer className="action-row">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="btn btn-secondary"
              >
                Hủy bỏ
              </button>
              <button type="submit" className="btn btn-primary">
                {submitting ? 'Đang gửi...' : 'Gửi đơn duyệt'}
              </button>
            </footer>
          </fieldset>
        </form>
      </dialog>

      {/* Dialog duyệt / từ chối */}
      <dialog ref={actionDialogRef} className="dialog" aria-labelledby="action-dialog-title">
        <header className="dialog-header">
          <hgroup>
            <h2 id="action-dialog-title">
              {actionTarget?.status === 'approved' ? 'Phê Duyệt Đơn' : 'Từ Chối Đơn'}
            </h2>
            <p>
              Đơn của nhân viên <strong>{actionTarget?.applicant?.full_name}</strong> (#{actionTarget?.id}).
            </p>
          </hgroup>
        </header>

        <p className="field-group">
          <label htmlFor="manager-comment-input">Ghi chú phê duyệt (tùy chọn)</label>
          <textarea
            id="manager-comment-input"
            rows={3}
            maxLength={1000}
            placeholder="Nhập ghi chú hoặc lý do từ chối gửi nhân viên..."
            value={managerComment}
            onChange={(e) => setManagerComment(e.target.value)}
          />
        </p>

        <footer className="action-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setActionTarget(null)}
          >
            Hủy
          </button>
          <button
            type="button"
            className={`btn ${actionTarget?.status === 'approved' ? 'btn-primary' : 'btn-danger'}`}
            onClick={handleAction}
          >
            {actionTarget?.status === 'approved' ? 'Xác nhận duyệt' : 'Xác nhận từ chối'}
          </button>
        </footer>
      </dialog>

      {/* Dialog xem lịch sử phê duyệt */}
      <dialog ref={logDialogRef} className="dialog" aria-labelledby="log-dialog-title">
        <header className="dialog-header">
          <hgroup>
            <h2 id="log-dialog-title">
              Lịch Sử Xử Lý Đơn #{selectedLogRequest?.id}
            </h2>
            <p>
              Người nộp: <strong>{selectedLogRequest?.applicant?.full_name || 'N/A'}</strong> &bull; Loại:{' '}
              <strong>
                {selectedLogRequest?.request_type === 'overtime'
                  ? `Tăng ca${selectedLogRequest?.ot_hours ? ` (${Number(selectedLogRequest.ot_hours)} giờ)` : ''}`
                  : (leaveLabels[selectedLogRequest?.leave_type] || 'Nghỉ phép')}
              </strong>
            </p>
          </hgroup>
        </header>

        {loadingLogs ? (
          <p aria-busy="true" className="muted" style={{ padding: 'var(--space-4) 0' }}>
            Đang tải lịch sử xử lý đơn...
          </p>
        ) : logs.length === 0 ? (
          <p className="muted" style={{ padding: 'var(--space-4) 0' }}>
            Chưa có lịch sử thay đổi trạng thái (đơn vừa được gửi và đang ở trạng thái chờ duyệt).
          </p>
        ) : (
          <ol className="approval-log-timeline" aria-label="Tiến trình xử lý đơn">
            {logs.map((log) => (
              <li key={log.id} className="approval-log-item">
                <header className="log-item-header">
                  <strong>
                    {statusLabels[log.from_status] || log.from_status} &rarr;{' '}
                    <mark className={`badge badge-${log.to_status}`}>
                      {statusLabels[log.to_status] || log.to_status}
                    </mark>
                  </strong>
                  <time dateTime={log.created_at} className="muted">
                    {new Date(log.created_at).toLocaleString('vi-VN')}
                  </time>
                </header>
                <p className="log-item-actor">
                  Người thực hiện:{' '}
                  <strong>{log.actor?.full_name || 'Hệ thống'}</strong>
                  {log.actor?.employee_code && (
                    <small className="muted"> ({log.actor.employee_code} &bull; {log.actor.role})</small>
                  )}
                </p>
                {log.comment && (
                  <blockquote className="log-item-comment">
                    <cite>Ghi chú:</cite> {log.comment}
                  </blockquote>
                )}
              </li>
            ))}
          </ol>
        )}

        <footer className="action-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setSelectedLogRequest(null)}
          >
            Đóng
          </button>
        </footer>
      </dialog>
    </section>
  );
}
