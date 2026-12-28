/**
 * Hằng số & nhãn hiển thị chuẩn cho Ca làm việc nhà máy Fu Sheng và Thời lượng buổi nghỉ (IMP-09)
 */
export const WORK_SHIFT_OPTIONS = [
  { value: 'office', label: 'Ca Hành chính (08:00 – 17:00)', shortLabel: 'Ca Hành chính' },
  { value: 'shift_1', label: 'Ca 1 — Sáng (06:00 – 14:00)', shortLabel: 'Ca 1 (06h–14h)' },
  { value: 'shift_2', label: 'Ca 2 — Chiều (14:00 – 22:00)', shortLabel: 'Ca 2 (14h–22h)' },
  { value: 'shift_3', label: 'Ca 3 — Đêm (22:00 – 06:00)', shortLabel: 'Ca 3 (22h–06h)' }
];

export const WORK_SHIFT_LABELS = {
  office: 'Ca Hành chính (08:00 – 17:00)',
  shift_1: 'Ca 1 — Sáng (06:00 – 14:00)',
  shift_2: 'Ca 2 — Chiều (14:00 – 22:00)',
  shift_3: 'Ca 3 — Đêm (22:00 – 06:00)'
};

export const WORK_SHIFT_SHORT_LABELS = {
  office: 'Ca Hành chính',
  shift_1: 'Ca 1',
  shift_2: 'Ca 2',
  shift_3: 'Ca 3'
};

export const DAY_SESSION_OPTIONS = [
  { value: 'full_day', label: 'Cả ngày' },
  { value: 'morning', label: 'Nửa ngày — Buổi sáng (0.5 ngày)' },
  { value: 'afternoon', label: 'Nửa ngày — Buổi chiều (0.5 ngày)' }
];

export const DAY_SESSION_SHORT_LABELS = {
  full_day: 'Cả ngày',
  morning: 'Buổi sáng (0.5)',
  afternoon: 'Buổi chiều (0.5)'
};
