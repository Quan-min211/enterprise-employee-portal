import React, { useState } from 'react';
import DashboardSkeletonCards from './DashboardSkeletonCards';
import { REPORT_YEAR_OPTIONS } from './dashboardFormatters';

export default function ApprovalRateReportPanel({
  isAdmin,
  isPureManager,
  year,
  requestType,
  departmentId,
  departmentsList = [],
  data,
  loading,
  onFilterChange
}) {
  const [viewMode, setViewMode] = useState('overview');

  return (
    <section className="panel approval-rate-panel" aria-labelledby="approval-rate-heading">
      <header className="panel-header">
        <hgroup>
          <h2 id="approval-rate-heading">
            {isAdmin
              ? 'Báo Cáo Tỷ Lệ Duyệt / Từ Chối (Toàn Nhà Máy)'
              : isPureManager
                ? 'Báo Cáo Tỷ Lệ Duyệt / Từ Chối (Phòng Ban)'
                : 'Báo Cáo Tỷ Lệ Duyệt / Từ Chối Của Tôi'}
          </h2>
          <p>
            Hiệu suất giải quyết đơn nghỉ phép và tăng ca năm {year}
            {requestType === 'leave'
              ? ' (Chỉ đơn nghỉ phép)'
              : requestType === 'overtime'
                ? ' (Chỉ đơn làm thêm giờ)'
                : ' (Tất cả loại đơn)'}
          </p>
        </hgroup>
        <form className="panel-controls-group" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="approval-year-select" className="sr-only">
            Năm thống kê
          </label>
          <select
            id="approval-year-select"
            value={year}
            onChange={(e) =>
              onFilterChange(Number(e.target.value), requestType, departmentId)
            }
            aria-label="Chọn năm thống kê tỷ lệ duyệt"
          >
            {REPORT_YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>

          <label htmlFor="approval-type-select" className="sr-only">
            Loại đơn
          </label>
          <select
            id="approval-type-select"
            value={requestType}
            onChange={(e) => onFilterChange(year, e.target.value, departmentId)}
            aria-label="Chọn loại đơn thống kê"
          >
            <option value="all">Tất cả loại đơn</option>
            <option value="leave">Chỉ nghỉ phép</option>
            <option value="overtime">Chỉ tăng ca (OT)</option>
          </select>

          {isAdmin && (
            <>
              <label htmlFor="approval-dept-select" className="sr-only">
                Phòng ban
              </label>
              <select
                id="approval-dept-select"
                value={departmentId}
                onChange={(e) => onFilterChange(year, requestType, e.target.value)}
                aria-label="Lọc theo phòng ban"
              >
                <option value="">Toàn bộ nhà máy</option>
                {departmentsList.map((d) => (
                  <option key={d.id} value={d.id}>
                    [{d.code}] {d.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <menu className="action-row">
            <li>
              <button
                type="button"
                className={`btn compact-button ${
                  viewMode === 'overview' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setViewMode('overview')}
              >
                Tổng quan
              </button>
            </li>
            {(isAdmin || isPureManager) && (
              <li>
                <button
                  type="button"
                  className={`btn compact-button ${
                    viewMode === 'departments' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setViewMode('departments')}
                >
                  Phòng ban
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                className={`btn compact-button ${
                  viewMode === 'table' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setViewMode('table')}
              >
                12 tháng
              </button>
            </li>
          </menu>
        </form>
      </header>

      <section
        className="monthly-summary-badges"
        aria-label={`Tóm tắt chỉ số duyệt đơn năm ${year}`}
      >
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Tỷ lệ duyệt (Approval)</strong>
          <data value={data?.approvalRate ?? 0} className="monthly-badge-value text-success">
            {data?.approvalRate ?? 0}%
          </data>
          <small className="muted">
            {data?.approvedCount || 0} / {data?.decidedCount || 0} đơn đã giải quyết
          </small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Tỷ lệ từ chối (Rejection)</strong>
          <data value={data?.rejectionRate ?? 0} className="monthly-badge-value text-danger">
            {data?.rejectionRate ?? 0}%
          </data>
          <small className="muted">{data?.rejectedCount || 0} đơn không được duyệt</small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Đang chờ xử lý (Pending)</strong>
          <data value={data?.pendingCount ?? 0} className="monthly-badge-value text-warning">
            {data?.pendingCount || 0} <small>đơn ({data?.pendingRate ?? 0}%)</small>
          </data>
          <small className="muted">Tổng {data?.totalRequests || 0} đơn phát sinh</small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Thời gian phản hồi TB</strong>
          <data value={data?.avgProcessingHours ?? 0} className="monthly-badge-value">
            {data?.avgProcessingHours && data.avgProcessingHours > 0
              ? `${data.avgProcessingHours}h`
              : '< 1 giờ'}
          </data>
          <small className="muted">Từ khi tạo đến khi duyệt/từ chối</small>
        </article>
      </section>

      {loading ? (
        <DashboardSkeletonCards count={3} />
      ) : !data || data.totalRequests === 0 ? (
        <figure className="empty-state" role="status">
          <figcaption>
            <strong className="empty-title">Chưa có dữ liệu xử lý đơn</strong>
            <p className="muted">
              Không tìm thấy đơn nghỉ phép hoặc tăng ca nào phù hợp với bộ lọc trong năm {year}.
            </p>
          </figcaption>
        </figure>
      ) : viewMode === 'overview' ? (
        <section className="approval-overview-view" aria-label="Phân tích tổng quan và xu hướng">
          {data.byType && (
            <section
              className="approval-type-grid"
              aria-label="Tỷ lệ duyệt theo từng phân loại đơn"
            >
              <article className="approval-type-card">
                <header className="approval-type-header">
                  <h3 className="approval-type-title">📋 Đơn Nghỉ Phép (Leave)</h3>
                  <mark className="badge badge-normal">{data.byType.leave.total} đơn</mark>
                </header>
                <dl className="approval-type-metrics">
                  <dt>Đã duyệt:</dt>
                  <dd>
                    <strong className="text-success">{data.byType.leave.approved}</strong> (
                    {data.byType.leave.totalApprovedDays} ngày công)
                  </dd>
                  <dt>Từ chối:</dt>
                  <dd>
                    <strong className="text-danger">{data.byType.leave.rejected}</strong>
                  </dd>
                  <dt>Đang chờ:</dt>
                  <dd>
                    <strong className="text-warning">{data.byType.leave.pending}</strong>
                  </dd>
                  <dt>Tỷ lệ duyệt:</dt>
                  <dd>
                    <strong className="text-success">{data.byType.leave.approvalRate}%</strong>{' '}
                    <small className="muted">
                      ({data.byType.leave.decided} đơn đã giải quyết)
                    </small>
                  </dd>
                </dl>
                <figure className="approval-meter-container">
                  <meter
                    min="0"
                    max="100"
                    value={data.byType.leave.approvalRate}
                    className="approval-meter-bar"
                    aria-label={`Tỷ lệ duyệt đơn phép: ${data.byType.leave.approvalRate}%`}
                  >
                    {data.byType.leave.approvalRate}%
                  </meter>
                </figure>
              </article>

              <article className="approval-type-card">
                <header className="approval-type-header">
                  <h3 className="approval-type-title">⚡ Đơn Tăng Ca (Overtime)</h3>
                  <mark className="badge badge-warning">{data.byType.overtime.total} đơn</mark>
                </header>
                <dl className="approval-type-metrics">
                  <dt>Đã duyệt:</dt>
                  <dd>
                    <strong className="text-success">{data.byType.overtime.approved}</strong> (
                    {data.byType.overtime.totalApprovedHours} giờ OT)
                  </dd>
                  <dt>Từ chối:</dt>
                  <dd>
                    <strong className="text-danger">{data.byType.overtime.rejected}</strong>
                  </dd>
                  <dt>Đang chờ:</dt>
                  <dd>
                    <strong className="text-warning">{data.byType.overtime.pending}</strong>
                  </dd>
                  <dt>Tỷ lệ duyệt:</dt>
                  <dd>
                    <strong className="text-success">
                      {data.byType.overtime.approvalRate}%
                    </strong>{' '}
                    <small className="muted">
                      ({data.byType.overtime.decided} đơn đã giải quyết)
                    </small>
                  </dd>
                </dl>
                <figure className="approval-meter-container">
                  <meter
                    min="0"
                    max="100"
                    value={data.byType.overtime.approvalRate}
                    className="approval-meter-bar"
                    aria-label={`Tỷ lệ duyệt đơn tăng ca: ${data.byType.overtime.approvalRate}%`}
                  >
                    {data.byType.overtime.approvalRate}%
                  </meter>
                </figure>
              </article>
            </section>
          )}

          {data.monthlyTrend && (
            <section
              className="approval-trend-container"
              aria-label={`Xu hướng tỷ lệ duyệt 12 tháng năm ${year}`}
            >
              <header className="approval-trend-header">
                <h3>📈 Diễn Biến Tỷ Lệ Duyệt / Từ Chối Qua 12 Tháng</h3>
                <small className="muted">
                  Tỷ lệ tính trên số đơn đã giải quyết trong từng tháng
                </small>
              </header>
              <ol className="approval-trend-grid">
                {data.monthlyTrend.map((m) => (
                  <li key={m.month} className="approval-trend-col">
                    <header className="trend-month-header">
                      <strong>{m.label}</strong>
                      <small className="muted">{m.total} đơn</small>
                    </header>
                    <figure className="trend-bar-wrapper">
                      <meter
                        min="0"
                        max="100"
                        value={m.approvalRate}
                        className="trend-meter-vertical"
                        aria-label={`${m.fullLabel}: Tỷ lệ duyệt ${m.approvalRate}%, từ chối ${m.rejectionRate}%`}
                      >
                        {m.approvalRate}%
                      </meter>
                    </figure>
                    <footer className="trend-month-footer">
                      <data
                        value={m.approvalRate}
                        className={`trend-rate-data ${
                          m.decided === 0
                            ? 'muted'
                            : m.approvalRate >= 80
                              ? 'text-success'
                              : 'text-warning'
                        }`}
                      >
                        {m.decided === 0 ? '-' : `${m.approvalRate}%`}
                      </data>
                      {m.rejected > 0 && (
                        <small className="text-danger">({m.rejected} loại)</small>
                      )}
                    </footer>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </section>
      ) : viewMode === 'departments' && data.departmentComparison ? (
        <section
          className="table-shell"
          aria-label={`So sánh tỷ lệ duyệt đơn giữa các phòng ban năm ${year}`}
        >
          <table className="responsive-table approval-dept-table">
            <caption>
              So sánh tỷ lệ phê duyệt và từ chối đơn theo từng phòng ban năm {year}
            </caption>
            <thead>
              <tr>
                <th scope="col">Mã PB</th>
                <th scope="col">Phòng ban</th>
                <th scope="col">Tổng đơn</th>
                <th scope="col">Đã duyệt</th>
                <th scope="col">Từ chối</th>
                <th scope="col">Chờ duyệt</th>
                <th scope="col">Tỷ lệ duyệt</th>
                <th scope="col">Tỷ lệ từ chối</th>
              </tr>
            </thead>
            <tbody>
              {data.departmentComparison.map((d) => (
                <tr key={d.id} className={d.isMyDepartment ? 'highlight-row' : ''}>
                  <th scope="row">
                    <code>{d.code}</code>{' '}
                    {d.isMyDepartment && (
                      <mark className="badge badge-info">Của bạn</mark>
                    )}
                  </th>
                  <td>{d.name}</td>
                  <td>
                    <strong>{d.totalRequests}</strong>
                  </td>
                  <td className="text-success">{d.approvedCount}</td>
                  <td className="text-danger">{d.rejectedCount}</td>
                  <td className="text-warning">{d.pendingCount}</td>
                  <td>
                    <data value={d.approvalRate} className="rate-badge success">
                      {d.decidedCount > 0 ? `${d.approvalRate}%` : 'Chưa có'}
                    </data>
                  </td>
                  <td>
                    <data value={d.rejectionRate} className="rate-badge danger">
                      {d.decidedCount > 0 ? `${d.rejectionRate}%` : '0%'}
                    </data>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <section
          className="table-shell"
          aria-label={`Bảng chi tiết tỷ lệ duyệt 12 tháng năm ${year}`}
        >
          <table className="responsive-table approval-monthly-table">
            <caption>
              Bảng thống kê chi tiết tỷ lệ duyệt và từ chối qua 12 tháng năm {year}
            </caption>
            <thead>
              <tr>
                <th scope="col">Tháng</th>
                <th scope="col">Tổng đơn</th>
                <th scope="col">Đã duyệt</th>
                <th scope="col">Từ chối</th>
                <th scope="col">Chờ xử lý</th>
                <th scope="col">Đã hủy</th>
                <th scope="col">Đã giải quyết</th>
                <th scope="col">Tỷ lệ duyệt</th>
                <th scope="col">Tỷ lệ từ chối</th>
              </tr>
            </thead>
            <tbody>
              {data.monthlyTrend.map((m) => (
                <tr key={m.month}>
                  <th scope="row">
                    <strong>{m.fullLabel}</strong>
                  </th>
                  <td>{m.total}</td>
                  <td className="text-success">{m.approved}</td>
                  <td className="text-danger">{m.rejected}</td>
                  <td className="text-warning">{m.pending}</td>
                  <td>{m.cancelled}</td>
                  <td>{m.decided}</td>
                  <td>
                    <data
                      value={m.approvalRate}
                      className={`rate-badge ${m.decided === 0 ? '' : 'success'}`}
                    >
                      {m.decided > 0 ? `${m.approvalRate}%` : '-'}
                    </data>
                  </td>
                  <td>
                    <data
                      value={m.rejectionRate}
                      className={`rate-badge ${m.rejected > 0 ? 'danger' : ''}`}
                    >
                      {m.decided > 0 ? `${m.rejectionRate}%` : '-'}
                    </data>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Tổng cả năm {year}</th>
                <td>
                  <strong>{data.totalRequests}</strong>
                </td>
                <td className="text-success">
                  <strong>{data.approvedCount}</strong>
                </td>
                <td className="text-danger">
                  <strong>{data.rejectedCount}</strong>
                </td>
                <td className="text-warning">
                  <strong>{data.pendingCount}</strong>
                </td>
                <td>
                  <strong>{data.cancelledCount}</strong>
                </td>
                <td>
                  <strong>{data.decidedCount}</strong>
                </td>
                <td className="text-success">
                  <strong>{data.approvalRate}%</strong>
                </td>
                <td className="text-danger">
                  <strong>{data.rejectionRate}%</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </section>
  );
}
