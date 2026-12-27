import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { leaveBalancesApi } from '../api/leavesApi';
import { useToast } from '../contexts/ToastContext';

const YEAR_OPTIONS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

/**
 * Hộp thoại chuẩn 100% Semantic HTML5 dành cho Admin điều chỉnh Quỹ phép năm (annual_entitlement)
 * và Phép tồn năm trước chuyển sang (carried_over_days) của từng nhân viên theo năm.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {object | null} props.target - { userId, fullName, employeeCode, departmentName, annualEntitlement?, carriedOverDays?, usedDays? }
 * @param {number} [props.initialYear]
 * @param {() => void} props.onClose
 * @param {(updatedBalance: object) => void} [props.onSaved]
 */
export default function LeaveBalanceAdjustDialog({
  open,
  target,
  initialYear,
  onClose,
  onSaved
}) {
  const { pushToast } = useToast();
  const dialogRef = useRef(null);
  const defaultYear = Number(initialYear) || new Date().getFullYear();

  const [year, setYear] = useState(defaultYear);
  const [annualEntitlement, setAnnualEntitlement] = useState('12');
  const [carriedOverDays, setCarriedOverDays] = useState('0');
  const [usedDays, setUsedDays] = useState(0);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const loadBalanceForYear = useCallback(
    async (userId, targetYear) => {
      setLoadingBalance(true);
      try {
        const res = await leaveBalancesApi.list({ year: targetYear, user_id: userId });
        const matched = (res.balances || []).find(
          (entry) => Number(entry.user?.id) === Number(userId)
        );
        if (matched?.balance) {
          setAnnualEntitlement(String(Number(matched.balance.annual_entitlement ?? 12)));
          setCarriedOverDays(String(Number(matched.balance.carried_over_days ?? 0)));
          setUsedDays(Number(matched.balance.used_days ?? 0));
        } else {
          setAnnualEntitlement('12');
          setCarriedOverDays('0');
          setUsedDays(0);
        }
      } catch (error) {
        pushToast(error.message || 'Không thể tải quỹ phép hiện tại của nhân viên.', 'error');
      } finally {
        setLoadingBalance(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    if (!open || !target?.userId) return;

    const resolvedYear = Number(initialYear) || new Date().getFullYear();
    setYear(resolvedYear);

    if (
      target.annualEntitlement !== undefined &&
      target.carriedOverDays !== undefined &&
      target.usedDays !== undefined
    ) {
      setAnnualEntitlement(String(Number(target.annualEntitlement)));
      setCarriedOverDays(String(Number(target.carriedOverDays)));
      setUsedDays(Number(target.usedDays));
    } else {
      loadBalanceForYear(target.userId, resolvedYear);
    }
  }, [open, target, initialYear, loadBalanceForYear]);

  const handleYearChange = (event) => {
    const nextYear = Number(event.target.value);
    setYear(nextYear);
    if (target?.userId) {
      loadBalanceForYear(target.userId, nextYear);
    }
  };

  const parsedEntitlement = Number(annualEntitlement);
  const parsedCarriedOver = Number(carriedOverDays);
  const safeEntitlement = Number.isFinite(parsedEntitlement) ? parsedEntitlement : 0;
  const safeCarriedOver = Number.isFinite(parsedCarriedOver) ? parsedCarriedOver : 0;
  const totalEntitledPreview = Number((safeEntitlement + safeCarriedOver).toFixed(2));
  const remainingPreview = Number((totalEntitledPreview - usedDays).toFixed(2));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!target?.userId) return;

    if (!Number.isFinite(parsedEntitlement) || parsedEntitlement < 0 || parsedEntitlement > 60) {
      pushToast('Định mức phép năm phải nằm trong khoảng từ 0 đến 60 ngày.', 'error');
      return;
    }

    if (!Number.isFinite(parsedCarriedOver) || parsedCarriedOver < 0 || parsedCarriedOver > 30) {
      pushToast('Số ngày phép chuyển tiếp phải nằm trong khoảng từ 0 đến 30 ngày.', 'error');
      return;
    }

    if (totalEntitledPreview < usedDays) {
      pushToast(
        `Tổng quỹ phép (${totalEntitledPreview} ngày) không thể nhỏ hơn số ngày đã sử dụng (${usedDays} ngày).`,
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await leaveBalancesApi.update(target.userId, year, {
        annual_entitlement: Number(parsedEntitlement.toFixed(2)),
        carried_over_days: Number(parsedCarriedOver.toFixed(2))
      });
      pushToast(
        res.message || `Đã cập nhật quỹ phép năm ${year} cho ${target.fullName}.`,
        'success'
      );
      onSaved?.(res.balance);
      onClose();
    } catch (error) {
      pushToast(error.message || 'Không thể cập nhật quỹ phép năm.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-labelledby="leave-balance-adjust-title"
    >
      {target && (
        <>
          <header className="dialog-header">
            <hgroup>
              <h2 id="leave-balance-adjust-title">Điều Chỉnh Quỹ Phép Năm</h2>
              <p>
                Nhân sự: <strong>{target.fullName}</strong>{' '}
                {target.employeeCode && <code>({target.employeeCode})</code>}
                {target.departmentName ? ` · ${target.departmentName}` : ''}
              </p>
            </hgroup>
          </header>

          <form onSubmit={handleSubmit}>
            <fieldset disabled={saving || loadingBalance}>
              <legend className="visually-hidden">
                Biểu mẫu điều chỉnh định mức phép năm và phép chuyển tiếp
              </legend>

              <p className="field-group">
                <label htmlFor="adjust-balance-year">Năm áp dụng</label>
                <select
                  id="adjust-balance-year"
                  value={year}
                  onChange={handleYearChange}
                >
                  {YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      Năm {yr}
                    </option>
                  ))}
                </select>
              </p>

              <section className="form-grid" aria-label="Thông số định mức phép">
                <p className="field-group">
                  <label htmlFor="adjust-annual-entitlement">
                    Định mức phép năm (0 – 60 ngày)
                  </label>
                  <input
                    id="adjust-annual-entitlement"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="60"
                    step="0.5"
                    required
                    value={annualEntitlement}
                    onChange={(event) => setAnnualEntitlement(event.target.value)}
                  />
                  <small className="muted">Chuẩn 12 ngày + cộng thâm niên/độc hại.</small>
                </p>

                <p className="field-group">
                  <label htmlFor="adjust-carried-over">
                    Phép tồn năm trước (0 – 30 ngày)
                  </label>
                  <input
                    id="adjust-carried-over"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="30"
                    step="0.5"
                    required
                    value={carriedOverDays}
                    onChange={(event) => setCarriedOverDays(event.target.value)}
                  />
                  <small className="muted">Số ngày phép năm cũ chuyển tiếp sang.</small>
                </p>
              </section>

              <dl className="personal-balance-metrics" aria-live="polite">
                <dt>Tổng quỹ phép được hưởng</dt>
                <dd>
                  <strong>{totalEntitledPreview} ngày</strong>
                </dd>
                <dt>Đã duyệt sử dụng ({year})</dt>
                <dd className="text-warning">
                  <strong>{usedDays} ngày</strong>
                </dd>
                <dt>Số dư còn lại sau điều chỉnh</dt>
                <dd className={remainingPreview < 0 ? 'text-danger' : 'text-success'}>
                  <output htmlFor="adjust-annual-entitlement adjust-carried-over">
                    <strong>{remainingPreview} ngày</strong>
                  </output>
                </dd>
              </dl>

              <footer className="action-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                >
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary">
                  <Save size={15} aria-hidden="true" />
                  {saving ? 'Đang lưu...' : 'Lưu quỹ phép'}
                </button>
              </footer>
            </fieldset>
          </form>
        </>
      )}
    </dialog>
  );
}
