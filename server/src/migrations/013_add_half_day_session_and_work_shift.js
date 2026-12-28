/**
 * 013 — Add half-day leave session (`day_session`) and factory work shift (`work_shift`) (IMP-09)
 *
 * Adds:
 * 1. `users.work_shift`: ENUM('office', 'shift_1', 'shift_2', 'shift_3') DEFAULT 'office'
 *    - office  : Ca Hành chính (08:00 - 17:00)
 *    - shift_1 : Ca 1 — Sáng (06:00 - 14:00)
 *    - shift_2 : Ca 2 — Chiều (14:00 - 22:00)
 *    - shift_3 : Ca 3 — Đêm (22:00 - 06:00)
 * 2. `leave_requests.day_session`: ENUM('full_day', 'morning', 'afternoon') DEFAULT 'full_day'
 * 3. `leave_requests.work_shift`: ENUM('office', 'shift_1', 'shift_2', 'shift_3') DEFAULT 'office'
 * 4. Index `idx_leaves_work_shift_start_date` on `leave_requests(work_shift, start_date)`.
 */

async function safeQuery(sequelize, sql) {
  try {
    await sequelize.query(sql);
  } catch (err) {
    const msg = err.message || '';
    if (
      !msg.includes('Duplicate column') &&
      !msg.includes('Duplicate key name') &&
      !msg.includes("Can't DROP") &&
      !msg.includes('check that column/key exists')
    ) {
      throw err;
    }
  }
}

/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
  const { sequelize } = qi;

  await safeQuery(
    sequelize,
    `ALTER TABLE \`users\`
       ADD COLUMN \`work_shift\` ENUM('office', 'shift_1', 'shift_2', 'shift_3')
         NOT NULL DEFAULT 'office'
         COMMENT 'Ca lam viec nha may: office (Hanh chinh), shift_1 (Ca 1), shift_2 (Ca 2), shift_3 (Ca 3)'
         AFTER \`position\`;`
  );

  await safeQuery(
    sequelize,
    `ALTER TABLE \`leave_requests\`
       ADD COLUMN \`day_session\` ENUM('full_day', 'morning', 'afternoon')
         NOT NULL DEFAULT 'full_day'
         COMMENT 'Thoi luong nghi trong ngay: full_day (Ca ngay), morning (Buoi sang 0.5), afternoon (Buoi chieu 0.5)'
         AFTER \`end_date\`;`
  );

  await safeQuery(
    sequelize,
    `ALTER TABLE \`leave_requests\`
       ADD COLUMN \`work_shift\` ENUM('office', 'shift_1', 'shift_2', 'shift_3')
         NOT NULL DEFAULT 'office'
         COMMENT 'Ca lam viec ap dung cho don nghi phep hoac tang ca'
         AFTER \`day_session\`;`
  );

  await safeQuery(
    sequelize,
    'CREATE INDEX `idx_leaves_work_shift_start_date` ON `leave_requests` (`work_shift`, `start_date`);'
  );
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
  const { sequelize } = qi;

  await safeQuery(
    sequelize,
    'DROP INDEX `idx_leaves_work_shift_start_date` ON `leave_requests`;'
  );
  await safeQuery(
    sequelize,
    'ALTER TABLE `leave_requests` DROP COLUMN `work_shift`;'
  );
  await safeQuery(
    sequelize,
    'ALTER TABLE `leave_requests` DROP COLUMN `day_session`;'
  );
  await safeQuery(
    sequelize,
    'ALTER TABLE `users` DROP COLUMN `work_shift`;'
  );
}
