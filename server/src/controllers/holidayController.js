import { Op } from 'sequelize';
import { Holiday } from '../models/index.js';
import { writeAuditLog } from '../utils/auditLogger.js';

// Ngày lễ Việt Nam mặc định năm 2026 (bao gồm Tết Âm lịch & Giỗ Tổ Hùng Vương 2026)
const vietnamHolidays2026 = [
  { date: '2026-01-01', name: 'Tết Dương lịch', type: 'national' },
  { date: '2026-01-28', name: 'Tết Nguyên Đán (28 Tháng Chạp)', type: 'national' },
  { date: '2026-01-29', name: 'Tết Nguyên Đán (29 Tháng Chạp)', type: 'national' },
  { date: '2026-01-30', name: 'Tết Nguyên Đán (Mùng 1)', type: 'national' },
  { date: '2026-01-31', name: 'Tết Nguyên Đán (Mùng 2)', type: 'national' },
  { date: '2026-02-01', name: 'Tết Nguyên Đán (Mùng 3)', type: 'national' },
  { date: '2026-02-02', name: 'Tết Nguyên Đán (Mùng 4)', type: 'national' },
  { date: '2026-02-03', name: 'Tết Nguyên Đán (Mùng 5)', type: 'national' },
  { date: '2026-04-16', name: 'Giỗ Tổ Hùng Vương (10/3 ÂL)', type: 'national' },
  { date: '2026-04-30', name: 'Ngày Giải phóng miền Nam', type: 'national' },
  { date: '2026-05-01', name: 'Quốc tế Lao động', type: 'national' },
  { date: '2026-09-02', name: 'Ngày Quốc khánh nước CHXHCN Việt Nam', type: 'national' }
];

// Ngày lễ Việt Nam năm 2027 (bao gồm Tết Đinh Mùi & Giỗ Tổ Hùng Vương 2027)
const vietnamHolidays2027 = [
  { date: '2027-01-01', name: 'Tết Dương lịch', type: 'national' },
  { date: '2027-02-05', name: 'Tết Nguyên Đán (29 Tháng Chạp)', type: 'national' },
  { date: '2027-02-06', name: 'Tết Nguyên Đán (Mùng 1)', type: 'national' },
  { date: '2027-02-07', name: 'Tết Nguyên Đán (Mùng 2)', type: 'national' },
  { date: '2027-02-08', name: 'Tết Nguyên Đán (Mùng 3)', type: 'national' },
  { date: '2027-02-09', name: 'Tết Nguyên Đán (Mùng 4)', type: 'national' },
  { date: '2027-04-16', name: 'Giỗ Tổ Hùng Vương (10/3 ÂL)', type: 'national' },
  { date: '2027-04-30', name: 'Ngày Giải phóng miền Nam', type: 'national' },
  { date: '2027-05-01', name: 'Quốc tế Lao động', type: 'national' },
  { date: '2027-09-02', name: 'Ngày Quốc khánh nước CHXHCN Việt Nam', type: 'national' }
];

export const buildVietnamHolidaysForYear = (year = 2026) => {
  const numericYear = Number(year) || 2026;
  if (numericYear === 2026) {
    return vietnamHolidays2026;
  }
  if (numericYear === 2027) {
    return vietnamHolidays2027;
  }
  return [
    { date: `${numericYear}-01-01`, name: 'Tết Dương lịch', type: 'national' },
    { date: `${numericYear}-04-30`, name: 'Ngày Giải phóng miền Nam', type: 'national' },
    { date: `${numericYear}-05-01`, name: 'Quốc tế Lao động', type: 'national' },
    { date: `${numericYear}-09-02`, name: 'Ngày Quốc khánh nước CHXHCN Việt Nam', type: 'national' }
  ];
};

export const getHolidays = async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const holidays = await Holiday.findAll({
      where: {
        date: {
          [Op.between]: [`${year}-01-01`, `${year}-12-31`]
        }
      },
      order: [['date', 'ASC']]
    });

    res.status(200).json({ success: true, year, total: holidays.length, holidays });
  } catch (error) {
    next(error);
  }
};

export const createHoliday = async (req, res, next) => {
  try {
    const { date, name, type } = req.body;
    const normalizedDate = date instanceof Date ? date.toISOString().slice(0, 10) : String(date);

    const existing = await Holiday.findOne({ where: { date: normalizedDate }, paranoid: false });
    if (existing) {
      if (existing.deleted_at) {
        await existing.restore();
        await existing.update({ name, type: type || 'national' });
        await writeAuditLog({
          req,
          userId: req.user.id,
          action: 'holiday.restore',
          entityType: 'holiday',
          entityId: existing.id,
          details: { date: normalizedDate, name, type }
        });
        return res.status(200).json({ success: true, message: 'Khoi phuc ngay le thanh cong.', holiday: existing });
      }

      return res.status(409).json({
        success: false,
        message: `Ngay ${normalizedDate} da ton tai trong danh sach ngay le.`
      });
    }

    const holiday = await Holiday.create({ date: normalizedDate, name, type: type || 'national' });

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'holiday.create',
      entityType: 'holiday',
      entityId: holiday.id,
      details: { date: normalizedDate, name, type }
    });

    res.status(201).json({ success: true, message: 'Tao ngay le thanh cong.', holiday });
  } catch (error) {
    next(error);
  }
};

export const updateHoliday = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, type } = req.body;

    const holiday = await Holiday.findByPk(id);
    if (!holiday) {
      return res.status(404).json({ success: false, message: 'Khong tim thay ngay le.' });
    }

    if (name !== undefined) holiday.name = name;
    if (type !== undefined) holiday.type = type;
    await holiday.save();

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'holiday.update',
      entityType: 'holiday',
      entityId: id,
      details: { name, type }
    });

    res.status(200).json({ success: true, message: 'Cap nhat ngay le thanh cong.', holiday });
  } catch (error) {
    next(error);
  }
};

export const deleteHoliday = async (req, res, next) => {
  try {
    const { id } = req.params;
    const holiday = await Holiday.findByPk(id);

    if (!holiday) {
      return res.status(404).json({ success: false, message: 'Khong tim thay ngay le.' });
    }

    // Soft delete via paranoid model (sets deleted_at = NOW())
    await holiday.destroy();

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'holiday.delete',
      entityType: 'holiday',
      entityId: id,
      details: { date: holiday.date, name: holiday.name, soft_delete: true }
    });

    res.status(200).json({ success: true, message: 'Da xoa ngay le.' });
  } catch (error) {
    next(error);
  }
};

/**
 * Seed ngày lễ mặc định Việt Nam theo năm (mặc định: 2026 hoặc năm truyền vào) — admin only.
 * Gọi nhiều lần hoàn toàn idempotent (bỏ qua ngày đã có, khôi phục ngày đã xóa mềm).
 */
export const seedDefaultHolidays = async (req, res, next) => {
  try {
    const requestedYear = Number(req.body?.year || req.query?.year) || 2026;
    const templates = buildVietnamHolidaysForYear(requestedYear);
    let created = 0;
    let skipped = 0;

    for (const h of templates) {
      const existing = await Holiday.findOne({ where: { date: h.date }, paranoid: false });
      if (existing) {
        if (existing.deleted_at) {
          await existing.restore();
          created++;
        } else {
          skipped++;
        }
      } else {
        await Holiday.create(h);
        created++;
      }
    }

    await writeAuditLog({
      req,
      userId: req.user.id,
      action: 'holiday.seed',
      entityType: 'holiday',
      details: { year: requestedYear, created, skipped }
    });

    res.status(200).json({
      success: true,
      year: requestedYear,
      message: `Đã thêm ${created} ngày lễ năm ${requestedYear}, bỏ qua ${skipped} ngày đã có.`,
      created,
      skipped
    });
  } catch (error) {
    next(error);
  }
};
