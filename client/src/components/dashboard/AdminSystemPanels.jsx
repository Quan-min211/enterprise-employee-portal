import React from 'react';
import { Link } from 'react-router-dom';
import DashboardSkeletonCards from './DashboardSkeletonCards';
import {
  formatAuditAction,
  formatAuditDetails,
  formatUptime,
  holidayTypeLabels,
  roleLabels
} from './dashboardFormatters';

export function AdminAuditPanel({ auditData, isLoading }) {
  const logs = auditData?.recentLogs || [];

  return (
    <section className="panel" aria-labelledby="admin-audit-heading">
      <header className="panel-header">
        <h2 id="admin-audit-heading">🛡️ Hoạt Động Kiểm Toán Gần Đây</h2>
        <menu className="action-row">
          <data value={auditData?.todayCount || 0} className="badge badge-info">
            {auditData?.todayCount || 0} hôm nay
          </data>
          <Link to="/audit-logs" className="badge badge-accent">
            Xem tất cả nhật ký →
          </Link>
        </menu>
      </header>

      {isLoading ? (
        <DashboardSkeletonCards count={3} />
      ) : logs.length === 0 ? (
        <figure className="empty-state" role="status">
          <figcaption>
            <strong className="empty-title">Chưa có nhật ký ghi nhận</strong>
            <p className="muted">
              Các hoạt động đăng nhập, duyệt đơn và cấu hình sẽ được lưu lại tại đây.
            </p>
          </figcaption>
        </figure>
      ) : (
        <section className="table-shell" aria-label="Bảng các hoạt động kiểm toán gần nhất">
          <table className="admin-audit-table responsive-table">
            <caption className="visually-hidden">
              Danh sách hoạt động kiểm toán gần nhất
            </caption>
            <thead>
              <tr>
                <th scope="col">Thời gian</th>
                <th scope="col">Người thực hiện</th>
                <th scope="col">Hành động</th>
                <th scope="col">Đối tượng</th>
                <th scope="col">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const act = formatAuditAction(log.action);
                return (
                  <tr key={log.id}>
                    <td data-label="Thời gian">
                      <time dateTime={log.created_at}>
                        {new Date(log.created_at).toLocaleString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: '2-digit'
                        })}
                      </time>
                    </td>
                    <td data-label="Người thực hiện">
                      <strong>{log.actor?.full_name || 'Hệ thống'}</strong>
                      <br />
                      <small className="muted">{log.actor?.employee_code || 'SYSTEM'}</small>
                    </td>
                    <td data-label="Hành động">
                      <mark className={`badge ${act.className}`}>{act.label}</mark>
                    </td>
                    <td data-label="Đối tượng">
                      <small className="muted">{log.entity_type}</small>
                    </td>
                    <td data-label="Chi tiết">
                      <small>{formatAuditDetails(log)}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}

export function AdminAccountsPanel({ accounts, totalEmployees, isLoading }) {
  const total = accounts?.total || totalEmployees || 0;
  const roles = accounts?.roles || { admin: 0, manager: 0, employee: 0 };
  const recentUsers = accounts?.recentUsers || [];

  const adminPct = total > 0 ? Math.round((roles.admin / total) * 100) : 0;
  const mgrPct = total > 0 ? Math.round((roles.manager / total) * 100) : 0;
  const empPct = total > 0 ? Math.round((roles.employee / total) * 100) : 0;

  return (
    <section className="panel" aria-labelledby="admin-accounts-heading">
      <header className="panel-header">
        <h2 id="admin-accounts-heading">👥 Phân Bổ &amp; Trạng Thái Tài Khoản</h2>
        <menu className="action-row">
          <data value={total} className="badge badge-accent">
            {total} tài khoản
          </data>
          <Link to="/employees" className="badge badge-accent">
            Quản trị tài khoản →
          </Link>
        </menu>
      </header>

      {isLoading ? (
        <DashboardSkeletonCards count={2} />
      ) : (
        <>
          <section className="admin-role-bars" aria-label="Tỷ lệ phân bổ vai trò người dùng">
            <article className="chart-row">
              <header>
                <strong>👑 Quản trị viên (Admin)</strong>
                <data value={roles.admin} className="chart-count">
                  {roles.admin} người ({adminPct}%)
                </data>
              </header>
              <meter
                min="0"
                max="100"
                value={adminPct}
                className="danger"
                aria-label={`Quản trị viên: ${roles.admin} người`}
              >
                {adminPct}%
              </meter>
            </article>

            <article className="chart-row">
              <header>
                <strong>💼 Quản lý bộ phận (Manager)</strong>
                <data value={roles.manager} className="chart-count">
                  {roles.manager} người ({mgrPct}%)
                </data>
              </header>
              <meter
                min="0"
                max="100"
                value={mgrPct}
                className="warning"
                aria-label={`Quản lý: ${roles.manager} người`}
              >
                {mgrPct}%
              </meter>
            </article>

            <article className="chart-row">
              <header>
                <strong>👷 Nhân viên (Employee)</strong>
                <data value={roles.employee} className="chart-count">
                  {roles.employee} người ({empPct}%)
                </data>
              </header>
              <meter
                min="0"
                max="100"
                value={empPct}
                className="success"
                aria-label={`Nhân viên: ${roles.employee} người`}
              >
                {empPct}%
              </meter>
            </article>
          </section>

          <header className="panel-header">
            <h3>Tài Khoản Mới Khởi Tạo</h3>
            <data value={accounts?.active ?? 0} className="badge badge-success">
              {accounts?.active ?? 0} đang hoạt động
            </data>
          </header>

          {recentUsers.length === 0 ? (
            <p className="muted">Chưa có người dùng mới được tạo.</p>
          ) : (
            <section className="table-shell" aria-label="Danh sách tài khoản người dùng mới tạo">
              <table className="responsive-table">
                <caption className="visually-hidden">Tài khoản mới tạo</caption>
                <thead>
                  <tr>
                    <th scope="col">Mã NV</th>
                    <th scope="col">Họ và tên</th>
                    <th scope="col">Phòng ban</th>
                    <th scope="col">Vai trò</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {recentUsers.map((u) => (
                    <tr key={u.id}>
                      <td data-label="Mã NV">
                        <mark className="code-text">{u.employee_code}</mark>
                      </td>
                      <td data-label="Họ và tên">
                        <strong>{u.full_name}</strong>
                        <br />
                        <small className="muted">{u.email}</small>
                      </td>
                      <td data-label="Phòng ban">
                        <small>{u.department?.name || 'Nhà máy'}</small>
                      </td>
                      <td data-label="Vai trò">
                        <mark className={`badge badge-${u.role}`}>
                          {roleLabels[u.role] || u.role}
                        </mark>
                      </td>
                      <td data-label="Trạng thái">
                        <mark
                          className={`badge ${
                            u.status === 'active' ? 'badge-success' : 'badge-danger'
                          }`}
                        >
                          {u.status === 'active' ? 'Hoạt động' : 'Tạm khóa'}
                        </mark>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </section>
  );
}

export function AdminConfigPanel({ systemConfig, totalDepartments, isLoading }) {
  const holidays = systemConfig?.upcomingHolidays || [];
  const currentYear = new Date().getFullYear();

  return (
    <section className="panel" aria-labelledby="admin-config-heading">
      <header className="panel-header">
        <h2 id="admin-config-heading">⚙️ Cấu Hình Hệ Thống &amp; Master Data</h2>
        <data value="active" className="badge badge-success">
          Vận hành ổn định
        </data>
      </header>

      {isLoading ? (
        <DashboardSkeletonCards count={2} />
      ) : (
        <section className="admin-config-grid" aria-label="Danh mục cấu hình hệ thống">
          <article className="admin-config-card">
            <header>
              <h3>🏢 Cơ Cấu Phòng Ban</h3>
              <data value={totalDepartments} className="badge badge-accent">
                {totalDepartments} phòng
              </data>
            </header>
            <p>
              Quản lý các bộ phận sản xuất, phân bổ trưởng bộ phận phụ trách duyệt phép và tăng ca.
            </p>
            <footer>
              <Link to="/departments" className="btn btn-primary compact-button">
                Quản trị phòng ban
              </Link>
            </footer>
          </article>

          <article className="admin-config-card">
            <header>
              <h3>📅 Lịch Nghỉ Lễ &amp; Nhà Máy</h3>
              <data value={systemConfig?.totalHolidays || 0} className="badge badge-admin">
                {systemConfig?.totalHolidays || 0} ngày ({currentYear})
              </data>
            </header>
            <p>
              Quy chuẩn ngày nghỉ hưởng lương và căn cứ tự động loại trừ khi duyệt đơn phép/OT.
            </p>
            {holidays.length > 0 ? (
              <ul className="admin-holiday-list" aria-label="Ngày lễ sắp tới">
                {holidays.map((h) => (
                  <li key={h.id} className="admin-holiday-item">
                    <p className="holiday-details">
                      <strong>{h.name}</strong>
                      <br />
                      <small className="muted">{holidayTypeLabels[h.type] || h.type}</small>
                    </p>
                    <time dateTime={h.date}>{h.date}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Không có ngày lễ sắp tới trong danh mục.</p>
            )}
            <footer>
              <Link to="/holidays" className="btn btn-primary compact-button">
                Quản trị lịch nghỉ lễ
              </Link>
            </footer>
          </article>

          <article className="admin-config-card">
            <header>
              <h3>🔒 An Ninh &amp; Xác Thực</h3>
              <mark className="badge badge-success">Bảo mật cao</mark>
            </header>
            <dl className="ops-list">
              <dt>Cơ chế phiên đăng nhập</dt>
              <dd>JWT HttpOnly Cookie (Chống XSS/CSRF)</dd>
              <dt>Mô hình phân quyền</dt>
              <dd>RBAC 3 cấp (Admin, Manager, Employee)</dd>
              <dt>Khóa tài khoản</dt>
              <dd>Chặn đăng nhập ngay lập tức khi inactive</dd>
            </dl>
          </article>

          <article className="admin-config-card">
            <header>
              <h3>🖥️ Môi Trường Kỹ Thuật</h3>
              <mark className="code-text">{systemConfig?.environment || 'development'}</mark>
            </header>
            <dl className="ops-list">
              <dt>Node.js Runtime</dt>
              <dd className="code-text">{systemConfig?.nodeVersion || 'v20'}</dd>
              <dt>Cơ sở dữ liệu</dt>
              <dd>MySQL 8.0 (Sequelize ORM, utf8mb4)</dd>
              <dt>Thời gian hoạt động (Uptime)</dt>
              <dd>{formatUptime(systemConfig?.uptime)}</dd>
            </dl>
          </article>
        </section>
      )}
    </section>
  );
}
