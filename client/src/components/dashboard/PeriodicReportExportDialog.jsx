import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { reportsApi } from '../../api/reportsApi';
import { useToast } from '../../contexts/ToastContext';
import { REPORT_YEAR_OPTIONS } from './dashboardFormatters';

export default function PeriodicReportExportDialog({
  open,
  isAdmin,
  isPureManager,
  deptInfo,
  departmentsList = [],
  onClose
}) {
  const { pushToast } = useToast();
  const dialogRef = useRef(null);

  const [reportYear, setReportYear] = useState(() => new Date().getFullYear());
  const [reportMonth, setReportMonth] = useState('');
  const [reportDeptId, setReportDeptId] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleExportMonthlyReport = async (event) => {
    event.preventDefault();
    setIsExporting(true);
    try {
      const params = { year: reportYear };
      if (reportMonth) params.month = Number(reportMonth);
      if (isAdmin && reportDeptId) params.department_id = Number(reportDeptId);

      const blob = await reportsApi.exportMonthlySummary(params);
      const periodSlug = reportMonth
        ? `${reportYear}-${String(reportMonth).padStart(2, '0')}`
        : `${reportYear}`;
      const filename = `bao-cao-dinh-ky-${periodSlug}-${new Date().toISOString().slice(0, 10)}.csv`;

      const url = window.URL.createObjectURL(
        new Blob([blob], { type: 'text/csv;charset=utf-8;' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      onClose();
      pushToast('Đã xuất báo cáo định kỳ CSV thành công.', 'success');
    } catch (err) {
      pushToast(err.message || 'Không thể xuất báo cáo định kỳ.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="report-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
    >
      <header className="dialog-header">
        <hgroup>
          <h2 id="report-dialog-title">Xuất Báo Cáo Định Kỳ (Tháng / Năm)</h2>
          <p>Tổng hợp chỉ số nhân sự, đơn nghỉ phép &amp; tăng ca OT toàn diện.</p>
        </hgroup>
        <button
          type="button"
          className="btn btn-secondary compact-button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
        >
          ✕
        </button>
      </header>

      <form onSubmit={handleExportMonthlyReport}>
        <fieldset disabled={isExporting}>
          <legend className="visually-hidden">Tùy chọn trích xuất báo cáo định kỳ</legend>

          <section className="form-grid" aria-label="Kỳ báo cáo">
            <p className="field-group">
              <label htmlFor="report-year-select">Năm thống kê</label>
              <select
                id="report-year-select"
                value={reportYear}
                onChange={(e) => setReportYear(Number(e.target.value))}
              >
                {REPORT_YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </select>
            </p>

            <p className="field-group">
              <label htmlFor="report-month-select">Kỳ báo cáo</label>
              <select
                id="report-month-select"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
              >
                <option value="">Cả năm {reportYear}</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {m}/{reportYear}
                  </option>
                ))}
              </select>
            </p>
          </section>

          {isAdmin && (
            <p className="field-group">
              <label htmlFor="report-dept-select">Phạm vi phòng ban</label>
              <select
                id="report-dept-select"
                value={reportDeptId}
                onChange={(e) => setReportDeptId(e.target.value)}
              >
                <option value="">Toàn nhà máy (Tất cả phòng ban)</option>
                {departmentsList.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    [{dept.code}] {dept.name}
                  </option>
                ))}
              </select>
            </p>
          )}

          {isPureManager && deptInfo && (
            <p className="field-group">
              <label htmlFor="report-dept-fixed">Phòng ban phụ trách</label>
              <input
                id="report-dept-fixed"
                type="text"
                readOnly
                value={`[${deptInfo.code}] ${deptInfo.name}`}
                disabled
              />
            </p>
          )}

          <p className="muted">
            <small>
              File CSV xuất ra chuẩn UTF-8 BOM, tương thích hiển thị tiếng Việt trên Microsoft
              Excel, bao gồm số liệu nhân sự, tổng số đơn, đơn duyệt, từ chối, số ngày phép và giờ
              OT.
            </small>
          </p>

          <footer className="action-row">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Hủy bỏ
            </button>
            <button type="submit" className="btn btn-primary" disabled={isExporting}>
              <Download size={14} aria-hidden="true" />
              {isExporting ? 'Đang trích xuất CSV...' : 'Tải Báo Cáo CSV'}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
