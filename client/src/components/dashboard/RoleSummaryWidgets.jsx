import React from 'react';
import DashboardSkeletonCards from './DashboardSkeletonCards';
import { priorityLabels, sortByPriority } from './dashboardFormatters';

export function EmployeeLeaveCard({ leaveBalance, isLoading }) {
  const remaining = leaveBalance?.remaining_days ?? null;
  const entitlement = leaveBalance?.annual_entitlement ?? null;
  const used = leaveBalance?.used_days ?? null;
  const carriedOver = leaveBalance?.carried_over_days ?? 0;
  const pctUsed =
    entitlement > 0 ? Math.min(Math.round(((used ?? 0) / entitlement) * 100), 100) : 0;
  const currentYear = new Date().getFullYear();

  return (
    <article className="metric-card employee-balance-card" aria-label="Ngày phép còn lại của tôi">
      <header>
        <h2>Ngày Phép Còn Lại</h2>
        <data value={currentYear} className="badge badge-accent">
          Năm {currentYear}
        </data>
      </header>

      {isLoading ? (
        <p className="skeleton skeleton-title" aria-hidden="true" />
      ) : remaining !== null ? (
        <>
          <data value={remaining} className="metric-value">
            {remaining}
            <small> ngày</small>
          </data>
          <p className="metric-caption">
            Đã dùng {used ?? 0} / {entitlement ?? 0} ngày
            {carriedOver > 0 ? ` (+ ${carriedOver} ngày chuyển tiếp)` : ''}
          </p>
          <meter
            min="0"
            max="100"
            value={pctUsed}
            className={pctUsed >= 80 ? 'danger' : pctUsed >= 50 ? 'warning' : 'success'}
            aria-label={`Đã sử dụng ${pctUsed}% số ngày phép`}
          >
            {pctUsed}%
          </meter>
        </>
      ) : (
        <p className="muted">Chưa có dữ liệu số dư phép năm.</p>
      )}
    </article>
  );
}

export function ManagerDeptCard({ deptInfo, deptEmployeeCount, isLoading }) {
  const deptName = deptInfo?.name || 'Phòng ban của tôi';

  return (
    <article
      className="metric-card manager-dept-card"
      aria-label={`Nhân sự phòng ban ${deptName}`}
    >
      <header>
        <h2>Nhân Sự Phòng Ban</h2>
        <data value={deptInfo?.code ?? ''} className="badge badge-accent">
          {deptInfo?.code || 'BP'}
        </data>
      </header>

      {isLoading ? (
        <p className="skeleton skeleton-title" aria-hidden="true" />
      ) : deptEmployeeCount !== null ? (
        <>
          <data value={deptEmployeeCount} className="metric-value">
            {deptEmployeeCount}
            <small> nhân viên</small>
          </data>
          <p className="metric-caption">{deptName}</p>
        </>
      ) : (
        <p className="muted">Chưa được phân công phòng ban.</p>
      )}
    </article>
  );
}

export function UrgentAnnouncementsPanel({ urgentAnnouncements, isLoading }) {
  const sorted = [...(urgentAnnouncements ?? [])].sort(sortByPriority);

  return (
    <section className="panel panel-urgent" aria-labelledby="urgent-ann-heading">
      <header className="panel-header">
        <h2 id="urgent-ann-heading">⚠️ Thông Báo Quan Trọng</h2>
        <data
          value={sorted.length}
          className={`badge ${
            sorted.some((a) => a.priority === 'urgent') ? 'badge-danger' : 'badge-warning'
          }`}
        >
          {sorted.length} tin
        </data>
      </header>

      {isLoading ? (
        <DashboardSkeletonCards count={2} />
      ) : sorted.length === 0 ? (
        <figure className="empty-state" role="status">
          <figcaption>
            <strong className="empty-title">Không có thông báo khẩn</strong>
            <p className="muted">Hiện tại không có thông báo quan trọng hoặc khẩn cấp.</p>
          </figcaption>
        </figure>
      ) : (
        <section className="stack" aria-label="Danh sách thông báo quan trọng">
          {sorted.map((ann) => {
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
                {ann.author && (
                  <footer>
                    <small className="muted">Đăng bởi: {ann.author.full_name}</small>
                  </footer>
                )}
              </article>
            );
          })}
        </section>
      )}
    </section>
  );
}
