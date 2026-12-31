import React, { useState } from 'react';
import DashboardSkeletonCards from './DashboardSkeletonCards';
import { REPORT_YEAR_OPTIONS } from './dashboardFormatters';

export default function TopOtDepartmentsPanel({
  year,
  limit,
  data,
  loading,
  onFilterChange
}) {
  const [viewMode, setViewMode] = useState('ranking');

  const factoryAvg =
    data?.factoryTotalStaff > 0
      ? (data.factoryTotalOtHours / data.factoryTotalStaff).toFixed(1)
      : '0.0';
  const topDept = data?.topDepartment;

  return (
    <section className="panel top-ot-panel" aria-labelledby="top-ot-heading">
      <header className="panel-header">
        <hgroup>
          <h2 id="top-ot-heading">Top Phòng Ban Nhiều Giờ Tăng Ca (OT)</h2>
          <p>Xếp hạng các bộ phận có khối lượng làm thêm giờ cao nhất trong năm {year}</p>
        </hgroup>
        <form className="panel-controls-group" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="top-ot-year-select" className="sr-only">
            Năm thống kê OT
          </label>
          <select
            id="top-ot-year-select"
            value={year}
            onChange={(e) => onFilterChange(Number(e.target.value), limit)}
            aria-label="Chọn năm thống kê OT"
          >
            {REPORT_YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>

          <label htmlFor="top-ot-limit-select" className="sr-only">
            Số lượng hiển thị
          </label>
          <select
            id="top-ot-limit-select"
            value={limit}
            onChange={(e) => onFilterChange(year, Number(e.target.value))}
            aria-label="Số lượng phòng ban hiển thị"
          >
            <option value={5}>Top 5 phòng ban</option>
            <option value={8}>Top 8 phòng ban</option>
            <option value={20}>Tất cả phòng ban</option>
          </select>

          <menu className="action-row">
            <li>
              <button
                type="button"
                className={`btn compact-button ${
                  viewMode === 'ranking' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setViewMode('ranking')}
              >
                Xếp hạng
              </button>
            </li>
            <li>
              <button
                type="button"
                className={`btn compact-button ${
                  viewMode === 'table' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setViewMode('table')}
              >
                Bảng chi tiết
              </button>
            </li>
          </menu>
        </form>
      </header>

      <section
        className="monthly-summary-badges"
        aria-label={`Tóm tắt chỉ số làm thêm giờ năm ${year}`}
      >
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Tổng giờ OT nhà máy</strong>
          <data value={data?.factoryTotalOtHours || 0} className="monthly-badge-value">
            {data?.factoryTotalOtHours || 0} <small>giờ</small>
          </data>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Tổng số đơn OT</strong>
          <data value={data?.factoryTotalOtRequests || 0} className="monthly-badge-value">
            {data?.factoryTotalOtRequests || 0}{' '}
            <small>đơn ({data?.factoryApprovedOtRequests || 0} đã duyệt)</small>
          </data>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Bộ phận OT nhiều nhất</strong>
          <data value={topDept ? topDept.name : 'Chưa có'} className="monthly-badge-value">
            {topDept ? `[${topDept.code}] ${topDept.totalOtHours}h` : 'Chưa có'}
          </data>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Trung bình/lao động</strong>
          <data value={factoryAvg} className="monthly-badge-value">
            {factoryAvg} <small>giờ/người</small>
          </data>
        </article>
      </section>

      {loading ? (
        <DashboardSkeletonCards count={3} />
      ) : (data?.departments?.length || 0) === 0 ? (
        <figure className="empty-state" role="status">
          <figcaption>
            <strong className="empty-title">Chưa có dữ liệu làm thêm giờ</strong>
            <p className="muted">
              Không có đơn làm thêm giờ nào được ghi nhận trong năm {year}.
            </p>
          </figcaption>
        </figure>
      ) : viewMode === 'ranking' ? (
        <ol className="top-ot-list" aria-label={`Xếp hạng phòng ban nhiều OT nhất năm ${year}`}>
          {data.departments.map((dept) => {
            const maxVal = data.maxOtHours || 1;
            const pct = maxVal > 0 ? Math.round((dept.totalOtHours / maxVal) * 100) : 0;
            return (
              <li
                key={dept.id}
                className={`top-ot-item ${dept.isMyDepartment ? 'highlight-my-dept' : ''}`}
              >
                <header className="top-ot-item-header">
                  <p className="top-ot-item-title">
                    <data
                      value={dept.rank}
                      className={`top-ot-rank badge ${
                        dept.rank === 1
                          ? 'badge-warning'
                          : dept.rank === 2
                            ? 'badge-accent'
                            : 'badge-subtle'
                      }`}
                    >
                      #{dept.rank}
                    </data>
                    <strong>
                      [{dept.code}] {dept.name}
                    </strong>
                    {dept.isMyDepartment && (
                      <mark className="badge badge-info">Phòng ban của bạn</mark>
                    )}
                  </p>
                  <data value={dept.totalOtHours} className="top-ot-hours-stat">
                    <strong>{dept.totalOtHours}</strong> giờ
                    <small className="muted">
                      {' '}
                      ({dept.totalRequests} đơn · TB {dept.avgOtHoursPerStaff}h/người)
                    </small>
                  </data>
                </header>
                <p className="top-ot-meter-wrapper">
                  <meter
                    min="0"
                    max={maxVal}
                    value={dept.totalOtHours}
                    className="top-ot-meter"
                    aria-label={`${dept.name}: ${dept.totalOtHours} giờ OT (${pct}% so với cao nhất)`}
                  >
                    {pct}%
                  </meter>
                </p>
              </li>
            );
          })}
        </ol>
      ) : (
        <section
          className="table-shell"
          aria-label={`Bảng chi tiết xếp hạng OT các phòng ban năm ${year}`}
        >
          <table className="responsive-table top-ot-table">
            <caption>
              Thống kê chi tiết khối lượng làm thêm giờ (OT) theo từng phòng ban năm {year}
            </caption>
            <thead>
              <tr>
                <th scope="col">Thứ hạng</th>
                <th scope="col">Phòng ban</th>
                <th scope="col">Nhân sự</th>
                <th scope="col">Tổng đơn OT</th>
                <th scope="col">Đã duyệt</th>
                <th scope="col">Chờ duyệt</th>
                <th scope="col">Tổng giờ OT</th>
                <th scope="col">TB/Nhân sự</th>
              </tr>
            </thead>
            <tbody>
              {data.departments.map((dept) => (
                <tr key={dept.id} className={dept.isMyDepartment ? 'highlight-row' : ''}>
                  <td data-label="Thứ hạng">
                    <data
                      value={dept.rank}
                      className={`badge ${
                        dept.rank === 1
                          ? 'badge-warning'
                          : dept.rank === 2
                            ? 'badge-accent'
                            : 'badge-subtle'
                      }`}
                    >
                      #{dept.rank}
                    </data>
                  </td>
                  <td data-label="Phòng ban">
                    <strong>
                      [{dept.code}] {dept.name}
                    </strong>{' '}
                    {dept.isMyDepartment && (
                      <mark className="badge badge-info">Bạn quản lý</mark>
                    )}
                  </td>
                  <td data-label="Nhân sự">{dept.totalStaff} người</td>
                  <td data-label="Tổng đơn OT">
                    <strong>{dept.totalRequests}</strong>
                  </td>
                  <td data-label="Đã duyệt">
                    <mark className="badge badge-success">{dept.approvedCount}</mark>
                  </td>
                  <td data-label="Chờ duyệt">
                    <mark className="badge badge-warning">{dept.pendingCount}</mark>
                  </td>
                  <td data-label="Tổng giờ OT">
                    <strong className="text-warning">{dept.totalOtHours} giờ</strong>
                  </td>
                  <td data-label="TB/Nhân sự">{dept.avgOtHoursPerStaff} giờ/người</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  Tổng cộng
                </th>
                <td>{data.factoryTotalStaff} người</td>
                <td>
                  <strong>{data.factoryTotalOtRequests}</strong>
                </td>
                <td>{data.factoryApprovedOtRequests}</td>
                <td>{data.factoryPendingOtRequests}</td>
                <td>
                  <strong className="text-warning">{data.factoryTotalOtHours} giờ</strong>
                </td>
                <td>{factoryAvg} giờ/người</td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </section>
  );
}
