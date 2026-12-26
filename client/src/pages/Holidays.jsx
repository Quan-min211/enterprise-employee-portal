import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2
} from 'lucide-react';
import { holidaysApi } from '../api/leavesApi';
import ConfirmDialog from '../components/ConfirmDialog';
import TableSkeleton, { EmptyState } from '../components/TableSkeleton';
import { useToast } from '../contexts/ToastContext';

const HOLIDAY_COLUMNS = ['Ngày dương lịch', 'Thứ trong tuần', 'Tên ngày nghỉ lễ', 'Phân loại', 'Thao tác'];

const holidayTypeLabels = {
  national: 'Nghỉ lễ Quốc gia',
  company: 'Lịch Công ty',
  maintenance: 'Bảo trì nhà máy'
};

const holidayTypeBadgeClasses = {
  national: 'badge-approved',
  company: 'badge-normal',
  maintenance: 'badge-warning'
};

const weekdayLabelsUtc = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy'
];

const YEAR_OPTIONS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

const getUtcDayMeta = (isoDateStr) => {
  if (!isoDateStr || typeof isoDateStr !== 'string') {
    return { weekday: '-', impactNote: '' };
  }
  const parsed = new Date(`${isoDateStr.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { weekday: '-', impactNote: '' };
  }
  const dayIdx = parsed.getUTCDay();
  const impactNote =
    dayIdx === 0
      ? 'Trùng ngày nghỉ cuối tuần'
      : dayIdx === 6
        ? 'Trừ 0.5 ngày công Thứ Bảy'
        : 'Trừ 1.0 ngày công hành chính';
  return {
    weekday: weekdayLabelsUtc[dayIdx],
    impactNote
  };
};

const formatDisplayDate = (isoDateStr) => {
  if (!isoDateStr || typeof isoDateStr !== 'string') return '-';
  const parts = isoDateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const buildEmptyForm = (selectedYear) => ({
  date: `${selectedYear}-01-01`,
  name: '',
  type: 'national'
});

export default function Holidays() {
  const { pushToast } = useToast();
  const currentYear = new Date().getFullYear();
  const initialYear = YEAR_OPTIONS.includes(currentYear) ? currentYear : 2026;

  const [year, setYear] = useState(initialYear);
  const [typeFilter, setTypeFilter] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [formData, setFormData] = useState(() => buildEmptyForm(initialYear));
  const [deleteTarget, setDeleteTarget] = useState(null);

  const formDialogRef = useRef(null);

  useEffect(() => {
    const dialog = formDialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!dialogOpen && dialog.open) {
      dialog.close();
    }
  }, [dialogOpen]);

  const fetchHolidays = useCallback(
    async (targetYear = year) => {
      setLoading(true);
      try {
        const res = await holidaysApi.list({ year: targetYear });
        setHolidays(res.holidays || []);
      } catch (error) {
        pushToast(error.message || 'Không thể tải danh mục ngày nghỉ lễ.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [year, pushToast]
  );

  useEffect(() => {
    fetchHolidays(year);
  }, [year, fetchHolidays]);

  const filteredHolidays = useMemo(() => {
    const normalizedSearch = searchKeyword.trim().toLowerCase();
    return holidays.filter((item) => {
      if (typeFilter && item.type !== typeFilter) {
        return false;
      }
      if (normalizedSearch) {
        const matchName = String(item.name || '').toLowerCase().includes(normalizedSearch);
        const matchDate = String(item.date || '').includes(normalizedSearch);
        if (!matchName && !matchDate) return false;
      }
      return true;
    });
  }, [holidays, typeFilter, searchKeyword]);

  const summaryCounts = useMemo(() => {
    let national = 0;
    let company = 0;
    let maintenance = 0;
    holidays.forEach((h) => {
      if (h.type === 'national') national += 1;
      else if (h.type === 'company') company += 1;
      else if (h.type === 'maintenance') maintenance += 1;
    });
    return {
      total: holidays.length,
      national,
      internal: company + maintenance
    };
  }, [holidays]);

  const openCreateModal = () => {
    setEditingHoliday(null);
    setFormData(buildEmptyForm(year));
    setDialogOpen(true);
  };

  const openEditModal = (holiday) => {
    setEditingHoliday(holiday);
    setFormData({
      date: String(holiday.date || '').slice(0, 10),
      name: holiday.name || '',
      type: holiday.type || 'national'
    });
    setDialogOpen(true);
  };

  const closeFormModal = () => {
    setDialogOpen(false);
    setEditingHoliday(null);
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      const res = await holidaysApi.seedDefaults({ year });
      pushToast(
        res.message || `Đã khởi tạo lịch nghỉ lễ Việt Nam năm ${year} thành công.`,
        'success'
      );
      await fetchHolidays(year);
    } catch (error) {
      pushToast(error.message || 'Không thể khởi tạo lịch nghỉ lễ mặc định.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = formData.name.trim();
    if (trimmedName.length < 2) {
      pushToast('Tên ngày nghỉ lễ phải có ít nhất 2 ký tự.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (editingHoliday) {
        const res = await holidaysApi.update(editingHoliday.id, {
          name: trimmedName,
          type: formData.type
        });
        pushToast(res.message || 'Cập nhật ngày nghỉ lễ thành công.', 'success');
      } else {
        const res = await holidaysApi.create({
          date: formData.date,
          name: trimmedName,
          type: formData.type
        });
        pushToast(res.message || 'Thêm ngày nghỉ lễ mới thành công.', 'success');

        const createdYear = Number(String(formData.date).slice(0, 4));
        if (YEAR_OPTIONS.includes(createdYear) && createdYear !== year) {
          setYear(createdYear);
          closeFormModal();
          return;
        }
      }

      closeFormModal();
      await fetchHolidays(year);
    } catch (error) {
      pushToast(error.message || 'Không thể lưu thông tin ngày nghỉ lễ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await holidaysApi.remove(deleteTarget.id);
      pushToast(`Đã xóa ngày lễ "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      await fetchHolidays(year);
    } catch (error) {
      pushToast(error.message || 'Không thể xóa ngày nghỉ lễ.', 'error');
    }
  };

  const handleResetFilters = () => {
    setTypeFilter('');
    setSearchKeyword('');
  };

  return (
    <section aria-labelledby="holidays-heading">
      <header className="page-header">
        <hgroup>
          <p className="eyebrow">Master Data / Admin only</p>
          <h1 id="holidays-heading">Quản Trị Lịch Nghỉ Lễ &amp; Nhà Máy</h1>
          <p>
            Thiết lập danh mục ngày nghỉ lễ quốc gia, sự kiện nội bộ và lịch bảo trì dây chuyền Fu
            Sheng để hệ thống tự động loại trừ khi tính ngày phép năm.
          </p>
        </hgroup>

        <menu className="action-row" aria-label="Công cụ quản trị ngày lễ">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={seeding}
            onClick={handleSeedDefaults}
          >
            <Sparkles size={16} aria-hidden="true" />
            {seeding ? 'Đang khởi tạo...' : `Khởi tạo lễ VN (${year})`}
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} aria-hidden="true" />
            Thêm ngày nghỉ lễ
          </button>
        </menu>
      </header>

      <section className="metrics-grid" aria-label="Thống kê lịch nghỉ lễ trong năm">
        <article className="metric-card">
          <h2>Tổng Ngày Nghỉ ({year})</h2>
          <p className="metric-value">{summaryCounts.total}</p>
          <p className="metric-caption">Tự động khấu trừ khi nộp đơn nghỉ phép</p>
        </article>
        <article className="metric-card success">
          <h2>Nghỉ Lễ Quốc Gia</h2>
          <p className="metric-value">{summaryCounts.national}</p>
          <p className="metric-caption">Theo quy định Bộ luật Lao động Việt Nam</p>
        </article>
        <article className="metric-card warning">
          <h2>Lịch Công Ty &amp; Bảo Trì</h2>
          <p className="metric-value">{summaryCounts.internal}</p>
          <p className="metric-caption">Sự kiện nội bộ và lịch bảo dưỡng nhà xưởng</p>
        </article>
      </section>

      <search aria-label="Bộ lọc danh mục ngày nghỉ lễ">
        <form
          className="panel filter-panel"
          onSubmit={(event) => {
            event.preventDefault();
            fetchHolidays(year);
          }}
        >
          <fieldset>
            <legend className="visually-hidden">Bộ lọc năm và loại ngày nghỉ lễ</legend>
            <section className="form-grid audit-filter-grid" aria-label="Tiêu chí lọc">
              <p className="field-group">
                <label htmlFor="holiday-year-filter">Năm áp dụng</label>
                <select
                  id="holiday-year-filter"
                  value={year}
                  onChange={(event) => setYear(Number(event.target.value))}
                >
                  {YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      Năm {yr}
                    </option>
                  ))}
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="holiday-type-filter">Phân loại ngày nghỉ</label>
                <select
                  id="holiday-type-filter"
                  value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value)}
                >
                  <option value="">Tất cả phân loại</option>
                  <option value="national">Nghỉ lễ Quốc gia</option>
                  <option value="company">Lịch Công ty</option>
                  <option value="maintenance">Bảo trì nhà máy</option>
                </select>
              </p>

              <p className="field-group">
                <label htmlFor="holiday-search-filter">Tìm theo tên hoặc ngày</label>
                <input
                  id="holiday-search-filter"
                  type="search"
                  placeholder="VD: Quốc khánh hoặc 09-02"
                  value={searchKeyword}
                  onChange={(event) => setSearchKeyword(event.target.value)}
                />
              </p>
            </section>

            {(typeFilter || searchKeyword) && (
              <footer className="action-row">
                <button
                  type="button"
                  className="btn btn-secondary compact-button"
                  onClick={handleResetFilters}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Đặt lại bộ lọc
                </button>
              </footer>
            )}
          </fieldset>
        </form>
      </search>

      {loading ? (
        <TableSkeleton
          columns={HOLIDAY_COLUMNS}
          rows={6}
          label="Đang tải danh mục lịch nghỉ lễ"
        />
      ) : filteredHolidays.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={
            holidays.length === 0
              ? `Chưa có lịch nghỉ lễ cho năm ${year}`
              : 'Không tìm thấy ngày nghỉ lễ phù hợp'
          }
          description={
            holidays.length === 0
              ? 'Bạn có thể khởi tạo nhanh danh mục ngày lễ Việt Nam mặc định hoặc thêm từng ngày nghỉ của nhà máy.'
              : 'Thử thay đổi bộ lọc phân loại hoặc từ khóa tìm kiếm.'
          }
          action={
            holidays.length === 0 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={seeding}
                onClick={handleSeedDefaults}
              >
                <Sparkles size={16} aria-hidden="true" />
                Khởi tạo lịch lễ Việt Nam ({year})
              </button>
            ) : null
          }
        />
      ) : (
        <section className="table-shell" aria-label={`Bảng lịch nghỉ lễ năm ${year}`}>
          <table className="responsive-table">
            <caption className="visually-hidden">
              Danh sách ngày nghỉ lễ năm {year} ({filteredHolidays.length} ngày)
            </caption>
            <thead>
              <tr>
                <th scope="col">Ngày dương lịch</th>
                <th scope="col">Thứ trong tuần</th>
                <th scope="col">Tên ngày nghỉ lễ</th>
                <th scope="col">Phân loại</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredHolidays.map((holiday) => {
                const { weekday, impactNote } = getUtcDayMeta(holiday.date);
                const badgeClass = holidayTypeBadgeClasses[holiday.type] || 'badge-normal';
                return (
                  <tr key={holiday.id}>
                    <td data-label="Ngày dương lịch">
                      <time dateTime={holiday.date}>
                        <strong>{formatDisplayDate(holiday.date)}</strong>
                      </time>
                      <br />
                      <small className="muted">
                        <code>{holiday.date}</code>
                      </small>
                    </td>
                    <td data-label="Thứ trong tuần">
                      <strong>{weekday}</strong>
                      <br />
                      <small className="muted">{impactNote}</small>
                    </td>
                    <td data-label="Tên ngày nghỉ lễ">
                      <strong>{holiday.name}</strong>
                    </td>
                    <td data-label="Phân loại">
                      <mark className={`badge ${badgeClass}`}>
                        {holidayTypeLabels[holiday.type] || holiday.type}
                      </mark>
                    </td>
                    <td data-label="Thao tác">
                      <menu className="action-row">
                        <button
                          type="button"
                          className="btn btn-secondary compact-button"
                          onClick={() => openEditModal(holiday)}
                          aria-label={`Chỉnh sửa ngày lễ ${holiday.name}`}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary compact-button danger-text"
                          onClick={() => setDeleteTarget(holiday)}
                          aria-label={`Xóa ngày lễ ${holiday.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          Xóa
                        </button>
                      </menu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <dialog
        ref={formDialogRef}
        className="dialog"
        onCancel={(event) => {
          event.preventDefault();
          closeFormModal();
        }}
        aria-labelledby="holiday-dialog-title"
      >
        <header className="dialog-header">
          <hgroup>
            <h2 id="holiday-dialog-title">
              {editingHoliday ? 'Chỉnh Sửa Ngày Nghỉ Lễ' : 'Thêm Ngày Nghỉ Lễ Mới'}
            </h2>
            <p>
              {editingHoliday
                ? 'Cập nhật tên gọi hoặc nhóm phân loại cho ngày nghỉ đã chọn.'
                : 'Ngày được thêm sẽ tự động được trừ khỏi số ngày phép năm của nhân viên.'}
            </p>
          </hgroup>
        </header>

        <form onSubmit={handleFormSubmit}>
          <fieldset disabled={submitting}>
            <legend className="visually-hidden">Thông tin ngày nghỉ lễ</legend>

            <p className="field-group">
              <label htmlFor="holiday-date-input">Ngày nghỉ lễ</label>
              <input
                id="holiday-date-input"
                type="date"
                required
                disabled={Boolean(editingHoliday)}
                value={formData.date}
                onChange={(event) =>
                  setFormData({ ...formData, date: event.target.value })
                }
              />
              {editingHoliday && (
                <small className="muted">
                  Ngày dương lịch cố định. Nếu cần đổi sang ngày khác, hãy xóa mềm và tạo ngày mới.
                </small>
              )}
            </p>

            <p className="field-group">
              <label htmlFor="holiday-name-input">Tên ngày nghỉ lễ / sự kiện</label>
              <input
                id="holiday-name-input"
                type="text"
                required
                minLength={2}
                maxLength={100}
                placeholder="VD: Ngày Quốc khánh hoặc Bảo trì xưởng máy nén khí"
                value={formData.name}
                onChange={(event) =>
                  setFormData({ ...formData, name: event.target.value })
                }
              />
            </p>

            <p className="field-group">
              <label htmlFor="holiday-type-input">Phân loại</label>
              <select
                id="holiday-type-input"
                value={formData.type}
                onChange={(event) =>
                  setFormData({ ...formData, type: event.target.value })
                }
              >
                <option value="national">Nghỉ lễ Quốc gia</option>
                <option value="company">Lịch Công ty</option>
                <option value="maintenance">Bảo trì nhà máy</option>
              </select>
            </p>

            <footer className="action-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeFormModal}
              >
                Hủy bỏ
              </button>
              <button type="submit" className="btn btn-primary">
                {editingHoliday ? (
                  <>
                    <Save size={15} aria-hidden="true" />
                    {submitting ? 'Đang lưu...' : 'Lưu thay đổi'}
                  </>
                ) : (
                  <>
                    <Plus size={15} aria-hidden="true" />
                    {submitting ? 'Đang tạo...' : 'Thêm ngày lễ'}
                  </>
                )}
              </button>
            </footer>
          </fieldset>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa ngày nghỉ lễ?"
        message={
          deleteTarget
            ? `Ngày lễ "${deleteTarget.name}" (${formatDisplayDate(deleteTarget.date)}) sẽ được chuyển sang trạng thái xóa mềm và không còn được trừ tự động khi tính ngày phép.`
            : ''
        }
        confirmLabel="Xóa ngày lễ"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
