/**
 * 014 — Create `notifications` table for In-App Notification Center (IMP-10)
 *
 * Stores role-aware HR notifications:
 * - `leave_submitted`     : Manager notified when a department employee submits Leave/OT
 * - `leave_approved`      : Employee notified when Leave/OT is approved
 * - `leave_rejected`      : Employee notified when Leave/OT is rejected
 * - `announcement_urgent` : Staff notified when an urgent company announcement is published
 * - `system`              : General system/account alerts
 */

async function safeQuery(sequelize, sql) {
  try {
    await sequelize.query(sql);
  } catch (err) {
    const msg = err.message || '';
    if (
      !msg.includes('already exists') &&
      !msg.includes('Duplicate') &&
      !msg.includes("Can't DROP") &&
      !msg.includes('Unknown table')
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
    `CREATE TABLE IF NOT EXISTS \`notifications\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`user_id\` INT NOT NULL COMMENT 'Nguoi nhan thong bao',
      \`actor_id\` INT NULL DEFAULT NULL COMMENT 'Nguoi khoi tao su kien',
      \`type\` ENUM('leave_submitted', 'leave_approved', 'leave_rejected', 'announcement_urgent', 'system')
        NOT NULL DEFAULT 'system',
      \`title\` VARCHAR(255) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`link\` VARCHAR(255) NULL DEFAULT '/leaves',
      \`entity_type\` VARCHAR(50) NULL DEFAULT NULL,
      \`entity_id\` INT NULL DEFAULT NULL,
      \`is_read\` TINYINT(1) NOT NULL DEFAULT 0,
      \`read_at\` DATETIME NULL DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_notifications_user_read_created\` (\`user_id\`, \`is_read\`, \`created_at\`),
      CONSTRAINT \`fk_notifications_user\`
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
        ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_notifications_actor\`
        FOREIGN KEY (\`actor_id\`) REFERENCES \`users\` (\`id\`)
        ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`
  );
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
  const { sequelize } = qi;
  await safeQuery(sequelize, 'DROP TABLE IF EXISTS `notifications`;');
}
