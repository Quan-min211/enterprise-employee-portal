import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import DashboardSkeletonCards from './DashboardSkeletonCards';
import { REPORT_YEAR_OPTIONS } from './dashboardFormatters';

const TIER_LABELS = {
  all: 'Tất cả tiến độ',
  low: 'Dưới 25% (Ít nghỉ phép)',
  medium: '25% - 50% (Tiến độ bình thường)',
  high: '50% - 75% (Tiêu thụ khá)',
  exhausted: 'Trên 75% (Gần hết phép)'
};

export default function LeaveBalanceReportPanel({
  isAdmin,
  isPureManager,
  isEmployee,
  year,
  tier,
  departmentId,
  departmentsList = [],
  data,
  loading,
  onFilterChange,
  onOpenAdjustModal
}) {
  const [viewMode, setViewMode] = useState('overview');

  return (
    <section className="panel leave-balance-panel" aria-labelledby="leave-balance-heading">
      <header className="panel-header">
        <hgroup>
          <h2 id="leave-balance-heading">
            {isAdmin
              ? 'Báo Cáo Tình Hình Sử Dụng & Tồn Phép (Toàn Nhà Máy)'
              : isPureManager
                ? 'Báo Cáo Tình Hình Sử Dụng & Tồn Phép (Phòng Ban)'
                : 'Báo Cáo Tình Hình Sử Dụng Phép Năm Của Tôi'}
          </h2>
          <p>
            Theo dõi định mức ngày phép, số ngày đã sử dụng và quỹ phép còn lại năm {year}
            {tier !== 'all' ? ` · ${TIER_LABELS[tier] || tier}` : ''}
          </p>
        </hgroup>
        <form className="panel-controls-group" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="balance-year-select" className="sr-only">
            Năm thống kê
          </label>
          <select
            id="balance-year-select"
            value={year}
            onChange={(e) => onFilterChange(Number(e.target.value), tier, departmentId)}
            aria-label="Chọn năm thống kê ngày phép"
          >
            {REPORT_YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>

          <label htmlFor="balance-tier-select" className="sr-only">
            Tiến độ tiêu thụ
          </label>
          <select
            id="balance-tier-select"
            value={tier}
            onChange={(e) => onFilterChange(year, e.target.value, departmentId)}
            aria-label="Lọc theo phân nhóm tiến độ"
          >
            <option value="all">Tất cả tiến độ</option>
            <option value="low">Dưới 25% (Ít nghỉ)</option>
            <option value="medium">25% - 50% (Bình thường)</option>
            <option value="high">50% - 75% (Tiêu thụ khá)</option>
            <option value="exhausted">Trên 75% (Gần hết phép)</option>
          </select>

          {isAdmin && (
            <>
              <label htmlFor="balance-dept-select" className="sr-only">
                Phòng ban
              </label>
              <select
                id="balance-dept-select"
                value={departmentId}
                onChange={(e) => onFilterChange(year, tier, e.target.value)}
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
                {isEmployee ? 'Chi tiết của tôi' : 'Chi tiết nhân sự'}
              </button>
            </li>
          </menu>
        </form>
      </header>

      <section
        className="monthly-summary-badges"
        aria-label={`Tóm tắt chỉ số số dư phép năm ${year}`}
      >
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Tổng quỹ phép</strong>
          <data value={data?.totalEntitledDays ?? 0} className="monthly-badge-value">
            {data?.totalEntitledDays ?? 0} <small>ngày</small>
          </data>
          <small className="muted">
            {data?.totalEmployees || 0} nhân sự · TB {data?.avgRemainingPerWorker ?? 0} ngày
            tồn/người
          </small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Ngày phép đã dùng</strong>
          <data value={data?.totalUsedDays ?? 0} className="monthly-badge-value text-warning">
            {data?.totalUsedDays ?? 0} <small>ngày</small>
          </data>
          <small className="muted">
            Đã tiêu thụ {data?.averageUtilizationRate ?? 0}% quỹ phép năm
          </small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Quỹ phép còn tồn</strong>
          <data value={data?.totalRemainingDays ?? 0} className="monthly-badge-value text-success">
            {data?.totalRemainingDays ?? 0} <small>ngày</small>
          </data>
          <small className="muted">
            Còn lại{' '}
            {data?.totalEntitledDays > 0
              ? (100 - (data?.averageUtilizationRate || 0)).toFixed(1)
              : 0}
            % quỹ phép
          </small>
        </article>
        <article className="monthly-badge-item">
          <strong className="monthly-badge-label">Chuyển tiếp từ năm trước</strong>
          <data value={data?.totalCarriedOverDays ?? 0} className="monthly-badge-value">
            {data?.totalCarriedOverDays ?? 0} <small>ngày</small>
          </data>
          <small className="muted">Cộng dồn vào quỹ phép khả dụng</small>
        </article>
      </section>

      {loading ? (
        <DashboardSkeletonCards count={3} />
      ) : !data || data.totalEmployees === 0 ? (
        <figure className="empty-state" role="status">
          <figcaption>
            <strong className="empty-title">Chưa có dữ liệu ngày phép</strong>
            <p className="muted">
              Không tìm thấy dữ liệu ngày phép phù hợp với bộ lọc trong năm {year}.
            </p>
          </figcaption>
        </figure>
      ) : viewMode === 'overview' ? (
        <section className="balance-overview-view" aria-label="Tổng quan tiến độ sử dụng phép">
          {isEmployee && data.employees && data.employees.length > 0 && (
            <article className="personal-balance-card">
              <header className="personal-balance-header">
                <h3>🎯 Tiến Độ Nghỉ Phép Cá Nhân Năm {year}</h3>
                <mark
                  className={`badge ${
                    data.employees[0].utilizationRate >= 75
                      ? 'badge-danger'
                      : data.employees[0].utilizationRate >= 50
                        ? 'badge-warning'
                        : 'badge-normal'
                  }`}
                >
                  Đã dùng {data.employees[0].utilizationRate}%
                </mark>
              </header>
              <dl className="personal-balance-metrics">
                <dt>Định mức năm:</dt>
                <dd>
                  <strong>{data.employees[0].annualEntitlement}</strong> ngày
                </dd>
                <dt>Chuyển từ năm trước:</dt>
                <dd>
                  <strong>{data.employees[0].carriedOverDays}</strong> ngày
                </dd>
                <dt>Tổng quỹ phép khả dụng:</dt>
                <dd>
                  <strong>{data.employees[0].totalEntitledDays}</strong> ngày
                </dd>
                <dt>Đã sử dụng:</dt>
                <dd className="text-warning">
                  <strong>{data.employees[0].usedDays}</strong> ngày
                </dd>
                <dt>Còn lại:</dt>
                <dd className="text-success">
                  <strong>{data.employees[0].remainingDays}</strong> ngày
                </dd>
              </dl>
              <figure className="balance-meter-container">
                <meter
                  min="0"
                  max={data.employees[0].totalEntitledDays || 12}
                  value={data.employees[0].usedDays}
                  className="balance-meter-bar"
                  aria-label={`Tiến độ dùng phép: ${data.employees[0].usedDays} / ${data.employees[0].totalEntitledDays} ngày`}
                >
                  {data.employees[0].utilizationRate}%
                </meter>
              </figure>
              <footer className="personal-balance-footer">
                <small className="muted">
                  💡 Quy định Fu Sheng: Người lao động được phép chuyển tối đa 5 ngày phép chưa sử
                  dụng sang năm tiếp theo trước ngày 31/03.
                </small>
              </footer>
            </article>
          )}

          {(isAdmin || isPureManager) && data.tiers && (
            <section
              className="balance-tiers-section"
              aria-label="Phân bổ tiến độ sử dụng phép của nhân viên"
            >
              <header className="tiers-section-header">
                <h3>📊 Phân Bổ Nhân Lực Theo Mức Tiêu Thụ Phép Năm {year}</h3>
                <small className="muted">
                  Giúp quản đốc và HR phát hiện nguy cơ dồn phép cuối năm hoặc kiệt sức lao động
                </small>
              </header>
              <section className="balance-tier-grid">
                <article className="tier-card tier-low">
                  <header className="tier-card-header">
                    <h4 className="tier-title">Ít nghỉ phép (&lt; 25%)</h4>
                    <mark className="badge badge-normal">{data.tiers.low.count} người</mark>
                  </header>
                  <p className="tier-desc">
                    Còn tồn hầu hết ngày phép trong năm. Cần nhắc nhở sắp xếp lịch nghỉ hợp lý.
                  </p>
                  <figure className="tier-meter-wrapper">
                    <meter
                      min="0"
                      max="100"
                      value={data.tiers.low.percentage}
                      className="tier-meter"
                      aria-label={`Tỷ lệ nhóm ít nghỉ: ${data.tiers.low.percentage}%`}
                    >
                      {data.tiers.low.percentage}%
                    </meter>
                    <data value={data.tiers.low.percentage} className="tier-pct">
                      {data.tiers.low.percentage}% nhân lực
                    </data>
                  </figure>
                </article>

                <article className="tier-card tier-medium">
                  <header className="tier-card-header">
                    <h4 className="tier-title">Bình thường (25% - 50%)</h4>
                    <mark className="badge badge-info">{data.tiers.medium.count} người</mark>
                  </header>
                  <p className="tier-desc">
                    Tiến độ tiêu thụ ngày phép cân đối và ổn định theo kế hoạch quý.
                  </p>
                  <figure className="tier-meter-wrapper">
                    <meter
                      min="0"
                      max="100"
                      value={data.tiers.medium.percentage}
                      className="tier-meter"
                      aria-label={`Tỷ lệ nhóm bình thường: ${data.tiers.medium.percentage}%`}
                    >
                      {data.tiers.medium.percentage}%
                    </meter>
                    <data value={data.tiers.medium.percentage} className="tier-pct">
                      {data.tiers.medium.percentage}% nhân lực
                    </data>
                  </figure>
                </article>

                <article className="tier-card tier-high">
                  <header className="tier-card-header">
                    <h4 className="tier-title">Tiêu thụ khá (50% - 75%)</h4>
                    <mark className="badge badge-warning">{data.tiers.high.count} người</mark>
                  </header>
                  <p className="tier-desc">
                    Đã dùng hơn một nửa định mức phép năm, chủ yếu nghỉ việc riêng gia đình.
                  </p>
                  <figure className="tier-meter-wrapper">
                    <meter
                      min="0"
                      max="100"
                      value={data.tiers.high.percentage}
                      className="tier-meter"
                      aria-label={`Tỷ lệ nhóm dùng khá: ${data.tiers.high.percentage}%`}
                    >
                      {data.tiers.high.percentage}%
                    </meter>
                    <data value={data.tiers.high.percentage} className="tier-pct">
                      {data.tiers.high.percentage}% nhân lực
                    </data>
                  </figure>
                </article>

                <article className="tier-card tier-exhausted">
                  <header className="tier-card-header">
                    <h4 className="tier-title">Gần hết phép (&gt; 75%)</h4>
                    <mark className="badge badge-danger">
                      {data.tiers.exhausted.count} người
                    </mark>
                  </header>
                  <p className="tier-desc">
                    Chỉ còn ≤ 2-3 ngày phép khả dụng. Nếu nghỉ thêm sẽ phải xét nghỉ không hưởng
                    lương.
                  </p>
                  <figure className="tier-meter-wrapper">
                    <meter
                      min="0"
                      max="100"
                      value={data.tiers.exhausted.percentage}
                      className="tier-meter"
                      aria-label={`Tỷ lệ nhóm gần hết phép: ${data.tiers.exhausted.percentage}%`}
                    >
                      {data.tiers.exhausted.percentage}%
                    </meter>
                    <data value={data.tiers.exhausted.percentage} className="tier-pct">
                      {data.tiers.exhausted.percentage}% nhân lực
                    </data>
                  </figure>
                </article>
              </section>

              {data.insights && (
                <section className="balance-insights-box" aria-label="Ghi chú quản trị nhân sự">
                  <header>
                    <h4>📌 Nhận Định Quản Trị Nhân Lực</h4>
                  </header>
                  <ul className="insights-list">
                    {data.insights.topUsedDepartment && (
                      <li>
                        Bộ phận sử dụng phép tích cực nhất:{' '}
                        <strong>
                          [{data.insights.topUsedDepartment.code}]{' '}
                          {data.insights.topUsedDepartment.name}
                        </strong>{' '}
                        (đã tiêu thụ {data.insights.topUsedDepartment.rate}% quỹ phép).
                      </li>
                    )}
                    {data.insights.topRemainingDepartment && (
                      <li>
                        Bộ phận còn tồn nhiều ngày phép nhất:{' '}
                        <strong>
                          [{data.insights.topRemainingDepartment.code}]{' '}
                          {data.insights.topRemainingDepartment.name}
                        </strong>{' '}
                        (còn tồn tổng cộng {data.insights.topRemainingDepartment.remainingDays}{' '}
                        ngày phép).
                      </li>
                    )}
                    <li>
                      Có <strong>{data.insights.untouchedCount}</strong> nhân sự chưa sử dụng ngày
                      phép nào và <strong>{data.insights.exhaustedCount}</strong> nhân sự sắp hết
                      quỹ phép năm {year}.
                    </li>
                  </ul>
                </section>
              )}
            </section>
          )}
        </section>
      ) : viewMode === 'departments' && data.departmentSummary ? (
        <section
          className="table-shell"
          aria-label={`Bảng so sánh số dư phép giữa các phòng ban năm ${year}`}
        >
          <table className="responsive-table balance-dept-table">
            <caption>
              So sánh số ngày phép đã sử dụng và còn tồn theo từng bộ phận năm {year}
            </caption>
            <thead>
              <tr>
                <th scope="col">Mã PB</th>
                <th scope="col">Phòng ban</th>
                <th scope="col">Nhân sự</th>
                <th scope="col">Tổng quỹ phép</th>
                <th scope="col">Đã sử dụng</th>
                <th scope="col">Còn lại</th>
                <th scope="col">TB tồn/người</th>
                <th scope="col">Tỷ lệ sử dụng</th>
              </tr>
            </thead>
            <tbody>
              {data.departmentSummary.map((d) => (
                <tr key={d.id} className={d.isMyDepartment ? 'highlight-row' : ''}>
                  <th scope="row">
                    <code>{d.code}</code>{' '}
                    {d.isMyDepartment && (
                      <mark className="badge badge-info">Của bạn</mark>
                    )}
                  </th>
                  <td>{d.name}</td>
                  <td>{d.staffCount} người</td>
                  <td>
                    <strong>{d.entitledDays}</strong> ngày
                  </td>
                  <td className="text-warning">
                    <strong>{d.usedDays}</strong> ngày
                  </td>
                  <td className="text-success">
                    <strong>{d.remainingDays}</strong> ngày
                  </td>
                  <td>{d.avgRemainingPerWorker} ngày</td>
                  <td>
                    <data
                      value={d.utilizationRate}
                      className={`rate-badge ${
                        d.utilizationRate >= 75
                          ? 'danger'
                          : d.utilizationRate >= 25
                            ? 'success'
                            : ''
                      }`}
                    >
                      {d.utilizationRate}%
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
          aria-label={`Danh sách chi tiết số dư phép nhân viên năm ${year}`}
        >
          <table className="responsive-table balance-employee-table">
            <caption>
              Danh sách chi tiết số ngày phép năm, chuyển tiếp, đã dùng và còn lại của nhân sự năm{' '}
              {year}
            </caption>
            <thead>
              <tr>
                <th scope="col">Mã NV</th>
                <th scope="col">Họ và tên</th>
                <th scope="col">Phòng ban</th>
                <th scope="col">Định mức</th>
                <th scope="col">Chuyển tiếp</th>
                <th scope="col">Đã dùng</th>
                <th scope="col">Còn lại</th>
                <th scope="col">Tiến độ tiêu thụ</th>
                <th scope="col">Trạng thái</th>
                {isAdmin && <th scope="col">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {data.employees.map((e) => (
                <tr key={e.userId}>
                  <th scope="row">
                    <code>{e.employeeCode}</code>
                  </th>
                  <td>
                    <strong>{e.fullName}</strong>
                    <br />
                    <small className="muted">{e.position}</small>
                  </td>
                  <td>{e.department?.name || 'Chưa phân bổ'}</td>
                  <td>{e.annualEntitlement}</td>
                  <td>{e.carriedOverDays > 0 ? `+${e.carriedOverDays}` : '0'}</td>
                  <td className="text-warning">
                    <strong>{e.usedDays}</strong>
                  </td>
                  <td className="text-success">
                    <strong>{e.remainingDays}</strong>
                  </td>
                  <td>
                    <data value={e.utilizationRate} className="rate-badge">
                      {e.utilizationRate}%
                    </data>
                  </td>
                  <td>
                    {e.isNearExhaustion ? (
                      <mark className="badge badge-danger">Sắp hết phép</mark>
                    ) : e.isUntouched ? (
                      <mark className="badge badge-normal">Chưa nghỉ phép</mark>
                    ) : e.tier === 'high' ? (
                      <mark className="badge badge-warning">Đã dùng &gt; 50%</mark>
                    ) : (
                      <mark className="badge badge-success">Bình thường</mark>
                    )}
                  </td>
                  {isAdmin && (
                    <td data-label="Thao tác">
                      <button
                        type="button"
                        className="btn btn-secondary compact-button"
                        onClick={() =>
                          onOpenAdjustModal?.({
                            userId: e.userId,
                            fullName: e.fullName,
                            employeeCode: e.employeeCode,
                            departmentName: e.department?.name || 'Chưa phân bổ',
                            annualEntitlement: e.annualEntitlement,
                            carriedOverDays: e.carriedOverDays,
                            usedDays: e.usedDays
                          })
                        }
                        aria-label={`Điều chỉnh quỹ phép của ${e.fullName}`}
                      >
                        <SlidersHorizontal size={13} aria-hidden="true" />
                        Điều chỉnh
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Tổng hợp ({data.employees.length} nhân sự)
                </th>
                <td>
                  <strong>{data.totalEntitledDays} ngày</strong>
                </td>
                <td>
                  <strong>+{data.totalCarriedOverDays} ngày</strong>
                </td>
                <td className="text-warning">
                  <strong>{data.totalUsedDays} ngày</strong>
                </td>
                <td className="text-success">
                  <strong>{data.totalRemainingDays} ngày</strong>
                </td>
                <td colSpan={isAdmin ? 3 : 2}>
                  <strong className="text-success">
                    Trung bình đã dùng {data.averageUtilizationRate}%
                  </strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </section>
  );
}
