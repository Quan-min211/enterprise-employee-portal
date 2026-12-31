import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  Clock,
  Download,
  FilePlus,
  ShieldCheck,
  Users
} from 'lucide-react';
import { dashboardApi } from '../api/dashboardApi';
import { departmentsApi } from '../api/departmentsApi';
import { leaveBalancesApi } from '../api/leavesApi';
import LeaveBalanceAdjustDialog from '../components/LeaveBalanceAdjustDialog';
import {
  AdminAccountsPanel,
  AdminAuditPanel,
  AdminConfigPanel
} from '../components/dashboard/AdminSystemPanels';
import ApprovalRateReportPanel from '../components/dashboard/ApprovalRateReportPanel';
import DashboardSkeletonCards from '../components/dashboard/DashboardSkeletonCards';
import LeaveBalanceReportPanel from '../components/dashboard/LeaveBalanceReportPanel';
import MonthlyRequestsReportPanel from '../components/dashboard/MonthlyRequestsReportPanel';
import PeriodicReportExportDialog from '../components/dashboard/PeriodicReportExportDialog';
import {
  EmployeeLeaveCard,
  ManagerDeptCard,
  UrgentAnnouncementsPanel
} from '../components/dashboard/RoleSummaryWidgets';
import TopOtDepartmentsPanel from '../components/dashboard/TopOtDepartmentsPanel';
import {
  leaveLabels,
  priorityLabels,
  roleLabels,
  statusLabels
} from '../components/dashboard/dashboardFormatters';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

const INITIAL_STATS = {
  totalEmployees: 0,
  totalDepartments: 0,
  leaveStatus: { pending: 0, approved: 0, rejected: 0, cancelled: 0 },
  recentAnnouncements: [],
  recentLeaves: [],
  pendingActionItems: [],
  departmentLoad: [],
  deptEmployeeCount: null,
  deptInfo: null,
  urgentAnnouncements: [],
  adminData: null
};

export default function Dashboard() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const isEmployee = user?.role === 'employee';
  const isPureManager = user?.role === 'manager';
  const isAdmin = user?.role === 'admin';
  const isManager = isAdmin || isPureManager;

  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState(INITIAL_STATS);
  const [leaveBalance, setLeaveBalance] = useState(null);
  const [departmentsList, setDepartmentsList] = useState([]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [adjustBalanceTarget, setAdjustBalanceTarget] = useState(null);

  // Analytics filter states
  const [monthlyStatsYear, setMonthlyStatsYear] = useState(() => new Date().getFullYear());
  const [monthlyData, setMonthlyData] = useState(null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  const [otYear, setOtYear] = useState(() => new Date().getFullYear());
  const [otLimit, setOtLimit] = useState(5);
  const [topOtData, setTopOtData] = useState(null);
  const [otLoading, setOtLoading] = useState(false);

  const [approvalStatsYear, setApprovalStatsYear] = useState(() => new Date().getFullYear());
  const [approvalRequestType, setApprovalRequestType] = useState('all');
  const [approvalDeptId, setApprovalDeptId] = useState('');
  const [approvalData, setApprovalData] = useState(null);
  const [approvalLoading, setApprovalLoading] = useState(false);

  const [balanceStatsYear, setBalanceStatsYear] = useState(() => new Date().getFullYear());
  const [balanceTier, setBalanceTier] = useState('all');
  const [balanceDeptId, setBalanceDeptId] = useState('');
  const [balanceData, setBalanceData] = useState(null);
  const [balanceLoading, setBalanceLoading] = useState(false);

  const handleMonthlyYearChange = async (newYear) => {
    setMonthlyStatsYear(newYear);
    setMonthlyLoading(true);
    try {
      const res = await dashboardApi.getMonthlyRequests({ year: newYear });
      if (res?.data) {
        setMonthlyData(res.data);
      }
    } catch {
      pushToast('Không thể tải dữ liệu thống kê tháng.', 'error');
    } finally {
      setMonthlyLoading(false);
    }
  };

  const handleOtFilterChange = async (newYear, newLimit = otLimit) => {
    setOtYear(newYear);
    setOtLimit(newLimit);
    setOtLoading(true);
    try {
      const res = await dashboardApi.getTopOtDepartments({ year: newYear, limit: newLimit });
      if (res?.data) {
        setTopOtData(res.data);
      }
    } catch {
      pushToast('Không thể tải xếp hạng làm thêm giờ.', 'error');
    } finally {
      setOtLoading(false);
    }
  };

  const handleApprovalFilterChange = async (
    newYear,
    newType = approvalRequestType,
    newDeptId = approvalDeptId
  ) => {
    setApprovalStatsYear(newYear);
    setApprovalRequestType(newType);
    setApprovalDeptId(newDeptId);
    setApprovalLoading(true);
    try {
      const params = { year: newYear };
      if (newType && newType !== 'all') params.request_type = newType;
      if (newDeptId) params.department_id = newDeptId;
      const res = await dashboardApi.getApprovalRate(params);
      if (res?.data) {
        setApprovalData(res.data);
      }
    } catch {
      pushToast('Không thể tải báo cáo tỷ lệ duyệt/từ chối.', 'error');
    } finally {
      setApprovalLoading(false);
    }
  };

  const handleBalanceFilterChange = async (
    newYear,
    newTier = balanceTier,
    newDeptId = balanceDeptId
  ) => {
    setBalanceStatsYear(newYear);
    setBalanceTier(newTier);
    setBalanceDeptId(newDeptId);
    setBalanceLoading(true);
    try {
      const params = { year: newYear };
      if (newTier && newTier !== 'all') params.tier = newTier;
      if (newDeptId) params.department_id = newDeptId;
      const res = await dashboardApi.getLeaveBalances(params);
      if (res?.data) {
        setBalanceData(res.data);
      }
    } catch {
      pushToast('Không thể tải báo cáo số ngày phép đã dùng/còn lại.', 'error');
    } finally {
      setBalanceLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      departmentsApi
        .list()
        .then((res) => setDepartmentsList(res.departments || []))
        .catch(() => setDepartmentsList([]));
    }
  }, [isAdmin]);

  useEffect(() => {
    document.title = 'Tổng quan hệ thống | Fu Sheng Portal';

    const fetchAll = async () => {
      try {
        const [dashRes, balRes] = await Promise.allSettled([
          dashboardApi.getSummary(),
          isEmployee
            ? leaveBalancesApi.getMyBalance({ year: new Date().getFullYear() })
            : Promise.resolve(null)
        ]);

        if (dashRes.status === 'fulfilled' && dashRes.value?.summary) {
          const summary = dashRes.value.summary;
          setStats(summary);
          if (summary.monthlyRequests) setMonthlyData(summary.monthlyRequests);
          if (summary.topOtDepartments) setTopOtData(summary.topOtDepartments);
          if (summary.approvalStats) setApprovalData(summary.approvalStats);
          if (summary.leaveBalanceStats) setBalanceData(summary.leaveBalanceStats);
        }

        if (balRes.status === 'fulfilled' && balRes.value) {
          setLeaveBalance(balRes.value?.balance ?? balRes.value ?? null);
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchAll();
  }, [isEmployee]);

  const totalLeaveRequests = Object.values(stats.leaveStatus).reduce(
    (sum, value) => sum + Number(value || 0),
    0
  );
  const processedLeaveRequests =
    Number(stats.leaveStatus.approved || 0) +
    Number(stats.leaveStatus.rejected || 0) +
    Number(stats.leaveStatus.cancelled || 0);
  const approvalRate =
    totalLeaveRequests > 0 ? Math.round((processedLeaveRequests / totalLeaveRequests) * 100) : 0;

  const chartRows = [
    { key: 'pending', label: 'Chờ duyệt', value: stats.leaveStatus.pending, className: 'warning' },
    { key: 'approved', label: 'Đã duyệt', value: stats.leaveStatus.approved, className: 'success' },
    { key: 'rejected', label: 'Từ chối', value: stats.leaveStatus.rejected, className: 'danger' },
    { key: 'cancelled', label: 'Đã hủy', value: stats.leaveStatus.cancelled || 0, className: '' }
  ];

  const todayFormatted = new Date().toLocaleDateString('vi-VN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  return (
    <section aria-labelledby="dashboard-heading">
      <header className="page-header">
        <hgroup>
          <p className="eyebrow">Cổng thông tin nội bộ Fu Sheng</p>
          <h1 id="dashboard-heading">Tổng Quan Hệ Thống</h1>
          <p>
            Chào mừng trở lại, <strong>{user?.full_name || 'Cán bộ / Nhân viên'}</strong>. Vai
            trò: <mark className="badge badge-accent">{roleLabels[user?.role] || user?.role}</mark>
          </p>
        </hgroup>
        <aside className="shift-brief" aria-label="Tóm tắt ca vận hành">
          <header>
            <strong>Ca hành chính</strong>
            <time dateTime={new Date().toISOString().split('T')[0]}>{todayFormatted}</time>
          </header>
          <data value={approvalRate} className="shift-stat">
            <strong>{approvalRate}%</strong> đơn đã xử lý ({processedLeaveRequests}/
            {totalLeaveRequests})
          </data>
        </aside>
      </header>

      {isAdmin ? (
        <nav className="quick-actions-grid" aria-label="Lối tắt quản trị hệ thống">
          <Link to="/audit-logs" className="quick-action-link highlight">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <ShieldCheck size={18} />
              </mark>
              Nhật Ký Hệ Thống
            </strong>
            <small>
              Tra cứu lịch sử thao tác &amp; kiểm toán ({stats.adminData?.audit?.todayCount || 0}{' '}
              log hôm nay)
            </small>
          </Link>
          <Link to="/employees" className="quick-action-link">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <Users size={18} />
              </mark>
              Quản Lý Tài Khoản
            </strong>
            <small>Thêm nhân sự mới, phân quyền vai trò &amp; mở/khóa tài khoản</small>
          </Link>
          <Link to="/departments" className="quick-action-link">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <Building2 size={18} />
              </mark>
              Quản Trị Phòng Ban
            </strong>
            <small>
              Cơ cấu tổ chức nhà máy &amp; bổ nhiệm trưởng bộ phận ({stats.totalDepartments} PB)
            </small>
          </Link>
          <Link to="/leaves" className="quick-action-link">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <CalendarClock size={18} />
              </mark>
              Giám Sát Đơn Phép &amp; OT
            </strong>
            <small>
              Tổng hợp đối soát đơn nghỉ và tăng ca toàn nhà máy ({stats.leaveStatus.pending} chờ
              duyệt)
            </small>
          </Link>
          <button
            type="button"
            className="quick-action-link quick-action-btn"
            onClick={() => setShowReportModal(true)}
            aria-label="Xuất báo cáo định kỳ theo tháng/năm"
          >
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <Download size={18} />
              </mark>
              Báo Cáo Định Kỳ
            </strong>
            <small>Xuất file CSV tổng hợp nhân sự, phép &amp; OT theo tháng/năm</small>
          </button>
        </nav>
      ) : (
        <nav className="quick-actions-grid" aria-label="Lối tắt thao tác nhanh">
          <Link to="/leaves" className="quick-action-link">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <FilePlus size={18} />
              </mark>
              Đăng Ký Đơn Mới
            </strong>
            <small>Nộp đề xuất nghỉ phép hoặc làm thêm giờ trực tuyến</small>
          </Link>
          <Link to="/employees" className="quick-action-link">
            <strong>
              <mark className="quick-action-icon" aria-hidden="true">
                <Users size={18} />
              </mark>
              Tra Cứu Danh Bạ
            </strong>
            <small>Tìm kiếm danh bạ nhân sự và thông tin liên lạc</small>
          </Link>
          {isPureManager && (
            <>
              <Link to="/leaves" className="quick-action-link highlight">
                <strong>
                  <mark className="quick-action-icon" aria-hidden="true">
                    <Clock size={18} />
                  </mark>
                  Duyệt Đơn Chờ ({stats.leaveStatus.pending})
                </strong>
                <small>Xử lý cấp tốc các yêu cầu nghỉ phép đang chờ phê duyệt</small>
              </Link>
              <button
                type="button"
                className="quick-action-link quick-action-btn"
                onClick={() => setShowReportModal(true)}
                aria-label="Xuất báo cáo định kỳ theo tháng/năm"
              >
                <strong>
                  <mark className="quick-action-icon" aria-hidden="true">
                    <Download size={18} />
                  </mark>
                  Báo Cáo Định Kỳ
                </strong>
                <small>Trích xuất báo cáo nhân sự &amp; nghỉ phép/OT theo tháng/năm</small>
              </button>
            </>
          )}
        </nav>
      )}

      <section className="metrics-grid" aria-label="Thống kê tổng hợp">
        {isEmployee && <EmployeeLeaveCard leaveBalance={leaveBalance} isLoading={isLoading} />}

        {isPureManager && (
          <ManagerDeptCard
            deptInfo={stats.deptInfo}
            deptEmployeeCount={stats.deptEmployeeCount}
            isLoading={isLoading}
          />
        )}

        {isAdmin ? (
          <article className="metric-card admin-accent" aria-label="Tổng tài khoản hệ thống">
            <header>
              <h2>Tổng Tài Khoản</h2>
              <data value="users" className="badge badge-admin">
                Tài khoản
              </data>
            </header>
            {isLoading ? (
              <p className="skeleton skeleton-title" aria-hidden="true" />
            ) : (
              <data
                value={stats.adminData?.accounts?.total || stats.totalEmployees}
                className="metric-value"
              >
                {stats.adminData?.accounts?.total || stats.totalEmployees}
              </data>
            )}
            <p className="metric-caption">
              {stats.adminData?.accounts?.active ?? stats.totalEmployees} hoạt động ·{' '}
              {stats.adminData?.accounts?.inactive ?? 0} tạm khóa
            </p>
          </article>
        ) : (
          <article className="metric-card">
            <header>
              <h2>Tổng Nhân Sự</h2>
              <data value="active" className="badge badge-accent">
                Hoạt động
              </data>
            </header>
            {isLoading ? (
              <p className="skeleton skeleton-title" aria-hidden="true" />
            ) : (
              <data value={stats.totalEmployees} className="metric-value">
                {stats.totalEmployees}
              </data>
            )}
            <p className="metric-caption">Toàn bộ nhà máy</p>
          </article>
        )}

        <article className="metric-card warning">
          <header>
            <h2>{isPureManager ? 'Đơn Chờ Duyệt (BP)' : 'Đơn Chờ Duyệt'}</h2>
            <data value="pending" className="badge badge-warning">
              Cần xử lý
            </data>
          </header>
          {isLoading ? (
            <p className="skeleton skeleton-title" aria-hidden="true" />
          ) : (
            <data value={stats.leaveStatus.pending} className="metric-value">
              {stats.leaveStatus.pending}
            </data>
          )}
          <p className="metric-caption">
            {isEmployee
              ? 'Đơn của tôi đang chờ'
              : isPureManager
                ? 'Trong phòng ban của bạn'
                : 'Toàn bộ nhà máy'}
          </p>
        </article>

        {!isEmployee && (
          <article className="metric-card success">
            <header>
              <h2>Phòng Ban</h2>
              <data value="active" className="badge badge-success">
                Bộ phận
              </data>
            </header>
            {isLoading ? (
              <p className="skeleton skeleton-title" aria-hidden="true" />
            ) : (
              <data value={stats.totalDepartments} className="metric-value">
                {stats.totalDepartments}
              </data>
            )}
            <p className="metric-caption">Cơ cấu tổ chức</p>
          </article>
        )}

        {isAdmin ? (
          <article className="metric-card admin-info" aria-label="Hoạt động kiểm toán hôm nay">
            <header>
              <h2>Audit Hôm Nay</h2>
              <data value="audit" className="badge badge-info">
                Ghi nhận
              </data>
            </header>
            {isLoading ? (
              <p className="skeleton skeleton-title" aria-hidden="true" />
            ) : (
              <data value={stats.adminData?.audit?.todayCount ?? 0} className="metric-value">
                {stats.adminData?.audit?.todayCount ?? 0}
              </data>
            )}
            <p className="metric-caption">
              Tổng {stats.adminData?.audit?.totalCount ?? 0} bản ghi kiểm toán
            </p>
          </article>
        ) : (
          <article className="metric-card">
            <header>
              <h2>Tỷ Lệ Xử Lý</h2>
              <data value={approvalRate} className="badge badge-accent">
                Hiệu suất
              </data>
            </header>
            {isLoading ? (
              <p className="skeleton skeleton-title" aria-hidden="true" />
            ) : (
              <data value={approvalRate} className="metric-value">
                {approvalRate}%
              </data>
            )}
            <p className="metric-caption">
              {processedLeaveRequests}/{totalLeaveRequests} đơn hoàn tất
            </p>
          </article>
        )}
      </section>

      <section className="dashboard-grid" aria-label="Bảng điều hành chi tiết">
        {isAdmin && (
          <AdminAuditPanel auditData={stats.adminData?.audit} isLoading={isLoading} />
        )}
        {isAdmin && (
          <AdminAccountsPanel
            accounts={stats.adminData?.accounts}
            totalEmployees={stats.totalEmployees}
            isLoading={isLoading}
          />
        )}
        {isAdmin && (
          <AdminConfigPanel
            systemConfig={stats.adminData?.systemConfig}
            totalDepartments={stats.totalDepartments}
            isLoading={isLoading}
          />
        )}

        {isPureManager && (
          <UrgentAnnouncementsPanel
            urgentAnnouncements={stats.urgentAnnouncements}
            isLoading={isLoading}
          />
        )}

        {!isAdmin && (
          <section className="panel" aria-labelledby="action-items-heading">
            <header className="panel-header">
              <h2 id="action-items-heading">
                {isPureManager ? 'Đơn Cần Duyệt Gấp' : 'Đơn Của Tôi Đang Chờ'}
              </h2>
              <data
                value={stats.pendingActionItems?.length || 0}
                className="badge badge-warning"
              >
                {stats.pendingActionItems?.length || 0} đơn
              </data>
            </header>
            {isLoading ? (
              <DashboardSkeletonCards />
            ) : (stats.pendingActionItems?.length || 0) === 0 ? (
              <figure className="empty-state" role="status">
                <figcaption>
                  <strong className="empty-title">Không có đơn chờ xử lý</strong>
                  <p className="muted">
                    {isPureManager
                      ? 'Tuyệt vời! Tất cả đơn nghỉ phép và tăng ca đã được giải quyết.'
                      : 'Bạn hiện không có đơn nào đang chờ duyệt.'}
                  </p>
                </figcaption>
              </figure>
            ) : (
              <section className="stack" aria-label="Danh sách đơn cần xử lý">
                {stats.pendingActionItems.map((item) => (
                  <article key={item.id} className="action-item-card">
                    <header>
                      <p className="action-item-applicant">
                        <strong>{item.applicant?.full_name || 'Nhân viên'}</strong>
                        <small className="muted">
                          {' '}
                          ({item.applicant?.employee_code || `#${item.id}`})
                        </small>
                      </p>
                      <mark className="badge badge-pending">Chờ duyệt</mark>
                    </header>
                    <p className="action-item-desc">
                      <strong>
                        {item.request_type === 'overtime'
                          ? 'Tăng ca'
                          : leaveLabels[item.leave_type] || item.leave_type}
                        :
                      </strong>{' '}
                      {item.reason}
                    </p>
                    <footer>
                      <small className="muted">
                        Từ <time dateTime={item.start_date}>{item.start_date}</time> đến{' '}
                        <time dateTime={item.end_date}>{item.end_date}</time> (
                        {Number(item.day_count || 0)} ngày)
                      </small>
                      <Link to="/leaves" className="btn btn-primary compact-button">
                        {isPureManager ? 'Xử lý ngay' : 'Xem chi tiết'}
                      </Link>
                    </footer>
                  </article>
                ))}
              </section>
            )}
          </section>
        )}

        <MonthlyRequestsReportPanel
          isAdmin={isAdmin}
          isPureManager={isPureManager}
          year={monthlyStatsYear}
          data={monthlyData}
          loading={monthlyLoading}
          onYearChange={handleMonthlyYearChange}
        />

        <TopOtDepartmentsPanel
          year={otYear}
          limit={otLimit}
          data={topOtData}
          loading={otLoading}
          onFilterChange={handleOtFilterChange}
        />

        <ApprovalRateReportPanel
          isAdmin={isAdmin}
          isPureManager={isPureManager}
          year={approvalStatsYear}
          requestType={approvalRequestType}
          departmentId={approvalDeptId}
          departmentsList={departmentsList}
          data={approvalData}
          loading={approvalLoading}
          onFilterChange={handleApprovalFilterChange}
        />

        <LeaveBalanceReportPanel
          isAdmin={isAdmin}
          isPureManager={isPureManager}
          isEmployee={isEmployee}
          year={balanceStatsYear}
          tier={balanceTier}
          departmentId={balanceDeptId}
          departmentsList={departmentsList}
          data={balanceData}
          loading={balanceLoading}
          onFilterChange={handleBalanceFilterChange}
          onOpenAdjustModal={setAdjustBalanceTarget}
        />

        <section className="panel" aria-labelledby="leave-chart-heading">
          <header className="panel-header">
            <h2 id="leave-chart-heading">
              {isAdmin
                ? 'Tổng Quan Đơn Phép Toàn Nhà Máy'
                : isPureManager
                  ? 'Trạng Thái Đơn Phép (Phòng Ban)'
                  : 'Trạng Thái Đơn Phép'}
            </h2>
            <data value={totalLeaveRequests} className="badge badge-subtle">
              {totalLeaveRequests} đơn tổng cộng
            </data>
          </header>
          <figure
            className="status-chart"
            role="figure"
            aria-label="Biểu đồ trạng thái đơn nghỉ phép"
          >
            <figcaption className="sr-only">
              Biểu đồ phân bố đơn phép theo trạng thái xử lý
            </figcaption>
            {chartRows.map((row) => {
              const width =
                totalLeaveRequests > 0
                  ? Math.max((row.value / totalLeaveRequests) * 100, row.value > 0 ? 8 : 0)
                  : 0;
              return (
                <article className="chart-row" key={row.key}>
                  <header>
                    <strong>{row.label}</strong>
                    <data value={row.value} className="chart-count">
                      {row.value} đơn (
                      {totalLeaveRequests > 0
                        ? Math.round((row.value / totalLeaveRequests) * 100)
                        : 0}
                      %)
                    </data>
                  </header>
                  <meter
                    min="0"
                    max="100"
                    value={width}
                    className={row.className}
                    aria-label={`${row.label}: ${row.value} đơn`}
                  >
                    {Math.round(width)}%
                  </meter>
                </article>
              );
            })}
          </figure>
        </section>

        <section className="panel" aria-labelledby="recent-leaves-heading">
          <header className="panel-header">
            <h2 id="recent-leaves-heading">
              {isEmployee
                ? 'Đơn Gần Đây Của Tôi'
                : isPureManager
                  ? 'Đơn Gần Đây (Phòng Ban)'
                  : 'Đơn Phép & OT Gần Đây'}
            </h2>
            <Link to="/leaves" className="badge badge-accent">
              Xem tất cả →
            </Link>
          </header>
          {isLoading ? (
            <DashboardSkeletonCards />
          ) : (stats.recentLeaves?.length || 0) === 0 ? (
            <figure className="empty-state" role="status">
              <figcaption>
                <strong className="empty-title">Chưa có đơn nào gần đây</strong>
                <p className="muted">Lịch sử gửi đơn mới sẽ được hiển thị tại đây.</p>
              </figcaption>
            </figure>
          ) : (
            <section className="table-shell" aria-label="Bảng các đơn gần đây">
              <table className="responsive-table">
                <caption className="visually-hidden">Danh sách đơn gần đây</caption>
                <thead>
                  <tr>
                    {!isEmployee && <th scope="col">Người nộp</th>}
                    <th scope="col">Loại</th>
                    <th scope="col">Từ ngày</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentLeaves.map((req) => (
                    <tr key={req.id}>
                      {!isEmployee && (
                        <td data-label="Người nộp">
                          <strong>{req.applicant?.full_name || 'N/A'}</strong>
                          <br />
                          <small className="muted">
                            {req.applicant?.department?.name || 'Nhà máy'}
                          </small>
                        </td>
                      )}
                      <td data-label="Loại">
                        <small>
                          {req.request_type === 'overtime'
                            ? 'Tăng ca'
                            : leaveLabels[req.leave_type] || req.leave_type}
                        </small>
                      </td>
                      <td data-label="Từ ngày">
                        <small>{req.start_date}</small>
                      </td>
                      <td data-label="Trạng thái">
                        <mark className={`badge badge-${req.status}`}>
                          {statusLabels[req.status] || req.status}
                        </mark>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </section>

        <section className="panel" aria-labelledby="announcements-heading">
          <header className="panel-header">
            <h2 id="announcements-heading">Thông Báo Mới Nhất</h2>
            <menu className="action-row">
              <data value={stats.recentAnnouncements.length} className="badge badge-subtle">
                {stats.recentAnnouncements.length} tin
              </data>
              {isManager && (
                <Link to="/announcements" className="badge badge-accent">
                  Quản lý bảng tin →
                </Link>
              )}
            </menu>
          </header>
          {isLoading ? (
            <DashboardSkeletonCards />
          ) : stats.recentAnnouncements.length === 0 ? (
            <figure className="empty-state" role="status">
              <figcaption>
                <strong className="empty-title">Không có thông báo mới</strong>
                <p className="muted">Tất cả thông báo vận hành sẽ được cập nhật tại đây.</p>
              </figcaption>
            </figure>
          ) : (
            <section className="stack" aria-label="Danh sách thông báo mới">
              {stats.recentAnnouncements.map((ann) => {
                const createdAt = ann.created_at || ann.createdAt;
                return (
                  <article key={ann.id} className={`announcement-card ${ann.priority}`}>
                    <header>
                      <hgroup>
                        <h3>{ann.title}</h3>
                        {createdAt && (
                          <time dateTime={createdAt}>
                            {new Date(createdAt).toLocaleDateString('vi-VN')}
                          </time>
                        )}
                      </hgroup>
                      <data value={ann.priority} className={`badge badge-${ann.priority}`}>
                        {priorityLabels[ann.priority] || ann.priority}
                      </data>
                    </header>
                    <p>{ann.content}</p>
                  </article>
                );
              })}
            </section>
          )}
        </section>

        {stats.departmentLoad?.length > 0 && (
          <section className="panel" aria-labelledby="dept-load-heading">
            <header className="panel-header">
              <h2 id="dept-load-heading">Phân Bổ Theo Bộ Phận</h2>
              <data value={stats.departmentLoad.length} className="badge badge-subtle">
                {stats.departmentLoad.length} bộ phận
              </data>
            </header>
            <section className="stack" aria-label="Thống kê khối lượng đơn theo bộ phận">
              {stats.departmentLoad.map((item) => (
                <article key={item.department} className="dept-load-row">
                  <header>
                    <strong>{item.department}</strong>
                    <data value={item.total}>{item.total} đơn</data>
                  </header>
                  <meter
                    min="0"
                    max={Math.max(...stats.departmentLoad.map((d) => d.total), 1)}
                    value={item.total}
                    aria-label={`${item.department}: ${item.total} đơn`}
                  >
                    {item.total}
                  </meter>
                </article>
              ))}
            </section>
          </section>
        )}
      </section>

      {isManager && (
        <PeriodicReportExportDialog
          open={showReportModal}
          isAdmin={isAdmin}
          isPureManager={isPureManager}
          deptInfo={stats.deptInfo}
          departmentsList={departmentsList}
          onClose={() => setShowReportModal(false)}
        />
      )}

      {isAdmin && (
        <LeaveBalanceAdjustDialog
          open={Boolean(adjustBalanceTarget)}
          target={adjustBalanceTarget}
          initialYear={balanceStatsYear}
          onClose={() => setAdjustBalanceTarget(null)}
          onSaved={() =>
            handleBalanceFilterChange(balanceStatsYear, balanceTier, balanceDeptId)
          }
        />
      )}
    </section>
  );
}
