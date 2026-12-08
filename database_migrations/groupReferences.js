// Group bookings get real references in the database (run at startup, after runStartupMigrations; safe to run again):
//
//   group_booking.MAIN_BOOKING_ID -> booking.IDNo     the MAIN room of the group, written when the group is made. Master
//                                                     Billing keeps the group's room charge and room payments on it.
//                                                     Before this the main was only guessed as "the lowest booking id".
//   booking.GROUP_BOOKING_ID      -> group_booking.IDNo
//
// Both are foreign keys (ON DELETE SET NULL: deleting a booking or a group never fails because of them). A foreign key is
// added only when no row points to something missing; otherwise it is skipped with a warning and the rest still runs.
const { queryDatabasePromise } = require('../config/database');

async function columnExists(table, column) {
  const rows = await queryDatabasePromise(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column]);
  return rows.length > 0;
}

async function constraintExists(table, name) {
  const rows = await queryDatabasePromise(
    `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? LIMIT 1`,
    [table, name]);
  return rows.length > 0;
}

async function indexExists(table, name) {
  const rows = await queryDatabasePromise(
    `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [table, name]);
  return rows.length > 0;
}

async function runGroupReferenceMigration() {
  const tables = await queryDatabasePromise(
    `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('booking', 'group_booking')`);
  if (tables.length < 2) return;

  if (!(await columnExists('group_booking', 'MAIN_BOOKING_ID'))) {
    await queryDatabasePromise(
      `ALTER TABLE group_booking ADD COLUMN MAIN_BOOKING_ID INT(11) NULL DEFAULT NULL
         COMMENT 'the main room (booking.IDNo) of the group' AFTER IDNo`);
    console.log('✅ group_booking.MAIN_BOOKING_ID added');
  }
  if (!(await indexExists('group_booking', 'idx_group_booking_main'))) {
    await queryDatabasePromise('ALTER TABLE group_booking ADD INDEX idx_group_booking_main (MAIN_BOOKING_ID)');
  }

  // groups made before: the main is the lowest booking id of the group (the rule the code used), active rooms first
  const filled = await queryDatabasePromise(`
    UPDATE group_booking g
       SET g.MAIN_BOOKING_ID = COALESCE(
             (SELECT MIN(b.IDNo) FROM booking b WHERE b.GROUP_BOOKING_ID = g.IDNo AND b.ACTIVE = 1),
             (SELECT MIN(b.IDNo) FROM booking b WHERE b.GROUP_BOOKING_ID = g.IDNo))
     WHERE g.MAIN_BOOKING_ID IS NULL`);
  if (filled.affectedRows) console.log(`✅ group_booking.MAIN_BOOKING_ID filled for ${filled.affectedRows} group(s)`);

  // booking.GROUP_BOOKING_ID -> group_booking
  if (!(await constraintExists('booking', 'fk_booking_group_booking'))) {
    const [bad] = await queryDatabasePromise(`
      SELECT COUNT(*) AS n FROM booking b LEFT JOIN group_booking g ON g.IDNo = b.GROUP_BOOKING_ID
       WHERE b.GROUP_BOOKING_ID IS NOT NULL AND g.IDNo IS NULL`);
    if (Number(bad.n) > 0) {
      console.warn(`⚠️ fk_booking_group_booking not added: ${bad.n} booking(s) point to a group that does not exist`);
    } else {
      await queryDatabasePromise(`
        ALTER TABLE booking ADD CONSTRAINT fk_booking_group_booking
          FOREIGN KEY (GROUP_BOOKING_ID) REFERENCES group_booking (IDNo) ON DELETE SET NULL ON UPDATE CASCADE`);
      console.log('✅ fk_booking_group_booking added');
    }
  }

  // group_booking.MAIN_BOOKING_ID -> booking
  if (!(await constraintExists('group_booking', 'fk_group_booking_main'))) {
    const [bad] = await queryDatabasePromise(`
      SELECT COUNT(*) AS n FROM group_booking g LEFT JOIN booking b ON b.IDNo = g.MAIN_BOOKING_ID
       WHERE g.MAIN_BOOKING_ID IS NOT NULL AND (b.IDNo IS NULL OR NOT (b.GROUP_BOOKING_ID <=> g.IDNo))`);
    if (Number(bad.n) > 0) {
      console.warn(`⚠️ fk_group_booking_main not added: ${bad.n} group(s) have a main booking that is missing or in another group`);
    } else {
      await queryDatabasePromise(`
        ALTER TABLE group_booking ADD CONSTRAINT fk_group_booking_main
          FOREIGN KEY (MAIN_BOOKING_ID) REFERENCES booking (IDNo) ON DELETE SET NULL ON UPDATE CASCADE`);
      console.log('✅ fk_group_booking_main added');
    }
  }

  // every Master Billing group's rooms take the group bill's payment status
  await require('../helpers/groupPaymentStatus').syncAllGroups();
}

module.exports = { runGroupReferenceMigration };
