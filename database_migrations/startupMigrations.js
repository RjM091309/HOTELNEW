require('dotenv').config();

const { queryDatabasePromise, pool } = require('../config/database');

async function tableExists(tableName) {
  const rows = await queryDatabasePromise(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?`,
    [tableName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function columnExists(tableName, columnName) {
  const rows = await queryDatabasePromise(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function ensureTable(tableName, createSql) {
  if (await tableExists(tableName)) {
    return false;
  }

  await queryDatabasePromise(createSql);
  console.log(`✅ Created table: ${tableName}`);
  return true;
}

async function ensureColumn(tableName, columnName, definition, afterColumn = null) {
  if (await columnExists(tableName, columnName)) {
    return false;
  }

  let sql = `ALTER TABLE ${tableName} ADD COLUMN ${definition}`;
  if (afterColumn && await columnExists(tableName, afterColumn)) {
    sql += ` AFTER ${afterColumn}`;
  }

  await queryDatabasePromise(sql);
  console.log(`✅ Added column: ${tableName}.${columnName}`);
  return true;
}

async function runFlightScheduleMigrations() {
  await ensureTable('flight_schedule', `
    CREATE TABLE flight_schedule (
      IDNo INT NOT NULL AUTO_INCREMENT,
      FLIGHT_NUMBER VARCHAR(20) NOT NULL,
      CITY VARCHAR(100) NULL DEFAULT NULL,
      ARRIVAL VARCHAR(100) NOT NULL,
      DEPARTURE VARCHAR(100) NOT NULL,
      ENCODED_BY INT NULL DEFAULT NULL,
      ENCODED_DT DATETIME NULL DEFAULT NULL,
      EDITED_BY INT NULL DEFAULT NULL,
      EDITED_DT DATETIME NULL DEFAULT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await ensureColumn(
    'flight_schedule',
    'CITY',
    `CITY VARCHAR(100) NULL DEFAULT NULL COMMENT 'City the airline flies to/from'`,
    'FLIGHT_NUMBER'
  );
}

async function runPickupDropMigrations() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping pickup/drop column migrations');
    return;
  }

  await ensureColumn(
    'booking',
    'FLIGHT_NUMBER',
    `FLIGHT_NUMBER VARCHAR(20) NULL DEFAULT NULL COMMENT 'Flight number for airport pick-up (arrival)'`,
    'BED_COUNT'
  );

  await ensureColumn(
    'booking',
    'PASSENGER_COUNT',
    `PASSENGER_COUNT INT NULL DEFAULT NULL COMMENT 'Number of passengers for airport pick-up/drop-off'`,
    'FLIGHT_NUMBER'
  );

  await ensureColumn(
    'booking',
    'DROPOFF_FLIGHT_NUMBER',
    `DROPOFF_FLIGHT_NUMBER VARCHAR(20) NULL DEFAULT NULL COMMENT 'Departure flight number for airport drop-off'`,
    'FLIGHT_NUMBER'
  );

  await ensureColumn(
    'booking',
    'PICKUP_DROP_SPECIAL_NOTES',
    `PICKUP_DROP_SPECIAL_NOTES TEXT NULL DEFAULT NULL COMMENT 'Special notes for pick-up and drop-off printouts'`,
    'PASSENGER_COUNT'
  );

  // Superseded by PICKUP_DATE below - a direct date picker is simpler than inferring
  // the date from a time-of-day heuristic.
  if (await columnExists('booking', 'PICKUP_TIME')) {
    await queryDatabasePromise('ALTER TABLE booking DROP COLUMN PICKUP_TIME');
    console.log('✅ Dropped column: booking.PICKUP_TIME');
  }

  await ensureColumn(
    'booking',
    'PICKUP_DATE',
    `PICKUP_DATE DATE NULL DEFAULT NULL COMMENT 'Actual calendar date of airport pick-up, for arrivals after midnight that fall on the day after CHECK_IN_DATE'`,
    'DROPOFF_FLIGHT_NUMBER'
  );
}

async function runReceiptMigrations() {
  await ensureTable('receipt_settings', `
    CREATE TABLE receipt_settings (
      IDNo INT NOT NULL AUTO_INCREMENT,
      HOTEL_NAME VARCHAR(200) NOT NULL DEFAULT 'MAIN STAY HOTEL',
      RECEIPT_TITLE VARCHAR(100) NOT NULL DEFAULT 'Payment Receipt',
      ACKNOWLEDGMENT_TEXT VARCHAR(500) NOT NULL DEFAULT 'This receipt acknowledges that the payment described above has been received.',
      RECEIPT_PREFIX VARCHAR(20) NOT NULL DEFAULT 'RCP',
      SHOW_LOGO TINYINT(1) NOT NULL DEFAULT 1,
      ENCODED_BY INT NULL DEFAULT NULL,
      ENCODED_DT DATETIME NULL DEFAULT NULL,
      EDITED_BY INT NULL DEFAULT NULL,
      EDITED_DT DATETIME NULL DEFAULT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // a new database gets the receipt table as it is now (what is printed; the money is in payments): see
  // runReceiptsIntoPaymentsMigration, which also turns an old one-table payment_receipt into this
  await ensureTable('payment_receipt', PAYMENT_RECEIPT_TABLE);

  await ensureColumn(
    'payment_receipt',
    'ROOM_NO',
    `ROOM_NO VARCHAR(50) NULL DEFAULT NULL COMMENT 'Guest room number for receipt'`,
    'RECEIPT_NO'
  );

  // Optional digital signature (small PNG data URL) attached to the printed receipt.
  await ensureColumn(
    'payment_receipt',
    'SIGNATURE',
    `SIGNATURE MEDIUMTEXT NULL DEFAULT NULL COMMENT 'Uploaded e-signature (PNG data URL) printed on the receipt'`,
    'RECEIVED_BY'
  );
}

async function runLongTermStayMigrations() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping long-term stay column migrations');
    return;
  }

  await ensureColumn(
    'booking',
    'IS_LONG_TERM_STAY',
    `IS_LONG_TERM_STAY TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Long-term stay booking - installment payments allowed'`,
    'REMARKS'
  );

  await ensureColumn(
    'booking',
    'ROOM_CHANGE_NOTE',
    `ROOM_CHANGE_NOTE VARCHAR(500) NULL DEFAULT NULL COMMENT 'Room change condition note for long-term stay (subject to inquiry)'`,
    'IS_LONG_TERM_STAY'
  );
}

async function runContractedRateMigrations() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping contracted rate column migration');
    return;
  }

  await ensureColumn(
    'booking',
    'IS_CONTRACTED_RATE',
    `IS_CONTRACTED_RATE TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Contracted rate applied - room rate reduced by a fixed amount per night'`,
    'ROOM_CHANGE_NOTE'
  );
}

async function indexExists(tableName, indexName) {
  const rows = await queryDatabasePromise(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND INDEX_NAME = ?`,
    [tableName, indexName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function ensureIndex(tableName, indexName, columnsSql) {
  if (await indexExists(tableName, indexName)) {
    return false;
  }

  await queryDatabasePromise(`CREATE INDEX ${indexName} ON ${tableName} (${columnsSql})`);
  console.log(`✅ Created index: ${tableName}.${indexName}`);
  return true;
}

async function runCalendarPerformanceMigrations() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping calendar performance index migrations');
    return;
  }

  await ensureIndex('booking', 'idx_booking_active_dates', 'ACTIVE, CHECK_IN_DATE, CHECK_OUT_DATE');
  await ensureIndex('booking', 'idx_booking_room_active_dates', 'ROOM_ID, ACTIVE, CHECK_IN_DATE, CHECK_OUT_DATE');

  if (await tableExists('payments')) {
    await ensureIndex('payments', 'idx_payments_booking_type', 'BOOKING_ID, PAYMENT_TYPE');
  }
}

async function runUserProfilePhotoMigration() {
  if (!(await tableExists('user_info'))) {
    console.warn('⚠️ user_info table not found, skipping profile photo column migration');
    return;
  }

  await ensureColumn(
    'user_info',
    'PROFILE_PHOTO',
    `PROFILE_PHOTO VARCHAR(255) NULL DEFAULT NULL COMMENT 'Uploaded avatar filename (WebP), relative to public/uploads/avatars/'`,
    'FULLNAME'
  );
}

async function runHoldPendingMigrations() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping hold pending column migration');
    return;
  }

  await ensureColumn(
    'booking',
    'HOLD_PENDING',
    `HOLD_PENDING TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Manually marked as Hold Pending - reserved with dates but no check-in/check-out processing yet'`,
    'CHECK_IN_STATUS'
  );
}

async function runChannexMigrations() {
  if (!(await tableExists('room_type'))) {
    console.warn('⚠️ room_type table not found, skipping Channex column migration');
    return;
  }

  await ensureColumn(
    'room_type',
    'CHANNEX_ROOM_TYPE_ID',
    `CHANNEX_ROOM_TYPE_ID VARCHAR(36) NULL DEFAULT NULL COMMENT 'Linked room_type.id on Channex, set after first sync'`,
    'BASE_PRICE'
  );
}

async function runChannelBookingIdMigrations() {
  if (await tableExists('group_booking')) {
    await ensureColumn(
      'group_booking',
      'CHANNEL_BOOKING_ID',
      `CHANNEL_BOOKING_ID VARCHAR(100) NULL DEFAULT NULL COMMENT 'External OTA / booking-channel reference ID'`,
      'REMARKS'
    );
  } else {
    console.warn('⚠️ group_booking table not found, skipping CHANNEL_BOOKING_ID migration');
  }

  if (await tableExists('booking')) {
    await ensureColumn(
      'booking',
      'CHANNEL_BOOKING_ID',
      `CHANNEL_BOOKING_ID VARCHAR(100) NULL DEFAULT NULL COMMENT 'External OTA / booking-channel reference ID'`,
      'BOOKING_CHANNEL'
    );
  } else {
    console.warn('⚠️ booking table not found, skipping CHANNEL_BOOKING_ID migration');
  }
}

async function runCheckInNotifierMigrations() {
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS check_in_notifier_log (
      IDNo INT NOT NULL AUTO_INCREMENT,
      BOOKING_ID INT NOT NULL,
      NOTIFY_WINDOW VARCHAR(10) NOT NULL COMMENT '1day, 3day, 7day',
      REFERENCE_CHECKIN_DATE DATE NOT NULL,
      ENCODED_BY INT NULL DEFAULT NULL,
      ENCODED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo),
      UNIQUE KEY uq_booking_window_checkin (BOOKING_ID, NOTIFY_WINDOW, REFERENCE_CHECKIN_DATE),
      KEY idx_notifier_checkin_date (REFERENCE_CHECKIN_DATE)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  console.log('✅ Ensured table: check_in_notifier_log');
}

async function runPaymentReferenceNoMigration() {
  // A bank transfer's reference number (the agency bulk payment asks for it), on the payment itself rather than in its remarks.
  await ensureColumn('payments', 'REFERENCE_NO', "REFERENCE_NO VARCHAR(60) NULL DEFAULT NULL COMMENT 'Bank transfer reference no.'", 'REMARKS');
}

async function runPaymentShiftMigrations() {
  // FO-controlled cash-out shifts. Deliberately just start/end timestamps -
  // no FK on individual payment rows (there are 20+ INSERT sites for
  // `payments` across the codebase; stamping every one would be exactly
  // the "complicated" thing being avoided here). A shift's totals are
  // instead computed by filtering existing payments rows (receipts are payments too)
  // by PAYMENT_DATE/RECEIPT_DATE falling within [STARTED_AT, ENDED_AT].
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS payment_shifts (
      IDNo INT NOT NULL AUTO_INCREMENT,
      SHIFT_NUMBER TINYINT NOT NULL,
      BUSINESS_DATE DATE NOT NULL COMMENT 'Hotel day this shift belongs to (6 AM rollover, see bookingModel.js late-check-in logic for the same convention)',
      STARTED_AT DATETIME NOT NULL,
      ENDED_AT DATETIME NULL DEFAULT NULL COMMENT 'NULL while the shift is still open',
      ENDED_BY INT NULL DEFAULT NULL COMMENT 'user.IDNo of the FO who closed this shift',
      PRIMARY KEY (IDNo),
      KEY idx_payment_shifts_business_date (BUSINESS_DATE),
      KEY idx_payment_shifts_ended_at (ENDED_AT)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  console.log('✅ Ensured table: payment_shifts');
}

async function runActivityLogMigrations() {
  // Lean, staff-facing audit trail. Column order: when -> source -> action ->
  // booking -> summary -> amount -> outcome -> who -> before/after JSON.
  // Single source of truth for each column definition (no COMMENT clauses).
  const COLUMNS = {
    IDNo: 'BIGINT NOT NULL AUTO_INCREMENT',
    ENCODED_DT: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    MODULE: 'VARCHAR(50) NOT NULL',
    ACTION: 'VARCHAR(60) NOT NULL',
    BOOKING_ID: 'INT NULL DEFAULT NULL',
    DESCRIPTION: 'VARCHAR(500) NULL DEFAULT NULL',
    AMOUNT: 'DECIMAL(14,2) NULL DEFAULT NULL',
    STATUS: "VARCHAR(20) NOT NULL DEFAULT 'SUCCESS'",
    ERROR_MESSAGE: 'VARCHAR(500) NULL DEFAULT NULL',
    USER_ID: 'INT NULL DEFAULT NULL',
    USER_NAME: 'VARCHAR(150) NULL DEFAULT NULL',
    OLD_DATA: 'LONGTEXT NULL DEFAULT NULL',
    NEW_DATA: 'LONGTEXT NULL DEFAULT NULL',
    // where it was done from (Activity Log filters, Admin only): the client address, its browser / app, and the
    // country / city looked up from the address (helpers/ipGeo.js). Older rows stay empty.
    IP_ADDRESS: 'VARCHAR(45) NULL DEFAULT NULL',
    USER_AGENT: 'VARCHAR(255) NULL DEFAULT NULL',
    COUNTRY: 'VARCHAR(80) NULL DEFAULT NULL',
    CITY: 'VARCHAR(120) NULL DEFAULT NULL'
  };

  const CREATE_SQL = `
    CREATE TABLE activity_log (
      ${Object.entries(COLUMNS).map(([n, d]) => `${n} ${d}`).join(',\n      ')},
      PRIMARY KEY (IDNo),
      KEY idx_activity_dt (ENCODED_DT),
      KEY idx_activity_module (MODULE),
      KEY idx_activity_action (ACTION),
      KEY idx_activity_booking (BOOKING_ID),
      KEY idx_activity_user (USER_ID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `;

  // Create only if it does not exist yet.
  const created = await ensureTable('activity_log', CREATE_SQL);
  if (created) return;

  // ---- Evolve an existing table to the trimmed schema ----

  // Back-add EVERY column we keep (older tables predate STATUS / ERROR_MESSAGE /
  // USER_NAME / OLD_DATA / NEW_DATA, which downstream migrations and the app now
  // depend on). ensureColumn() no-ops when the column already exists; a NOT NULL
  // column with no default gets a safe default so ADD COLUMN can't fail on an
  // already-populated table.
  let prevCol = 'IDNo';
  for (const [name, rawDef] of Object.entries(COLUMNS)) {
    if (name === 'IDNo') continue;
    let def = rawDef;
    if (/\bNOT NULL\b/i.test(def) && !/\bDEFAULT\b/i.test(def)) {
      def += " DEFAULT ''";
    }
    await ensureColumn('activity_log', name, `${name} ${def}`, prevCol);
    prevCol = name;
  }

  // Columns we no longer keep.
  for (const col of ['ENTITY_TYPE', 'ENTITY_ID', 'HTTP_METHOD', 'ENDPOINT']) {
    if (await columnExists('activity_log', col)) {
      await queryDatabasePromise(`ALTER TABLE activity_log DROP COLUMN ${col}`);
      console.log(`✅ Dropped column: activity_log.${col}`);
    }
  }

  if (await indexExists('activity_log', 'idx_activity_entity')) {
    await queryDatabasePromise('DROP INDEX idx_activity_entity ON activity_log');
    console.log('✅ Dropped index: activity_log.idx_activity_entity');
  }
  await ensureIndex('activity_log', 'idx_activity_booking', 'BOOKING_ID');
  await ensureIndex('activity_log', 'idx_activity_user', 'USER_ID');

  // Strip any leftover column comments from earlier versions of this migration.
  const commented = await queryDatabasePromise(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'activity_log'
        AND COLUMN_COMMENT <> ''`
  );
  if (Number(commented[0]?.cnt || 0) > 0) {
    for (const [name, def] of Object.entries(COLUMNS)) {
      if (await columnExists('activity_log', name)) {
        await queryDatabasePromise(`ALTER TABLE activity_log MODIFY COLUMN ${name} ${def}`);
      }
    }
    console.log('✅ Removed column comments from activity_log');
  }
}

// Activity Log viewer (after runPropertyMigrations, which adds activity_log.PROPERTY_ID):
//  - an index for "this property's rows, newest first" (the page reads one page at a time)
//  - indexes for the IP / country filters
//  - ip_geo_cache: the country / city of each address, looked up once (helpers/ipGeo.js)
async function runActivityLogViewerMigrations() {
  if (await tableExists('activity_log')) {
    if (await columnExists('activity_log', 'PROPERTY_ID')) await ensureIndex('activity_log', 'idx_activity_property', 'PROPERTY_ID, IDNo');
    if (await columnExists('activity_log', 'IP_ADDRESS')) await ensureIndex('activity_log', 'idx_activity_ip', 'IP_ADDRESS');
    if (await columnExists('activity_log', 'COUNTRY')) await ensureIndex('activity_log', 'idx_activity_country', 'COUNTRY');
  }
  await ensureTable('ip_geo_cache', `
    CREATE TABLE ip_geo_cache (
      IP VARCHAR(45) NOT NULL,
      COUNTRY VARCHAR(80) NULL DEFAULT NULL,
      COUNTRY_CODE VARCHAR(8) NULL DEFAULT NULL,
      CITY VARCHAR(120) NULL DEFAULT NULL,
      LOOKED_UP_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (IP)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

async function runRoomRatesMigrations() {
  const { seedRows } = require('../config/roomRates');

  // Fresh installs get the final shape directly: keyed by ROOM_TYPE_ID
  // (FK -> room_type.IDNo) and SEASON, no BED_TYPE column.
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS room_rates (
      IDNo INT NOT NULL AUTO_INCREMENT,
      SEASON VARCHAR(10) NOT NULL DEFAULT 'lean',
      CATEGORY VARCHAR(40) NOT NULL,
      DAY_RANGE VARCHAR(10) NOT NULL,
      ROOM_TYPE_ID INT NULL DEFAULT NULL,
      BREAKFAST VARCHAR(10) NOT NULL,
      AMOUNT DECIMAL(12,2) NOT NULL DEFAULT 0,
      UPDATED_BY INT NULL DEFAULT NULL,
      UPDATED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (IDNo),
      UNIQUE KEY uq_room_rate (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Existing installs: add the SEASON column (defaults every current row to
  // 'lean', since that's what today's rates actually represent).
  if (!(await columnExists('room_rates', 'SEASON'))) {
    await ensureColumn('room_rates', 'SEASON', "SEASON VARCHAR(10) NOT NULL DEFAULT 'lean'", 'IDNo');
    console.log('✅ room_rates.SEASON added (existing rows default to lean)');
  }

  // Legacy per-type base price is unused; relax it so room-type INSERTs that
  // omit it don't fail.
  try {
    if (await tableExists('room_type') && await columnExists('room_type', 'BASE_PRICE')) {
      const [col] = await queryDatabasePromise(
        `SHOW COLUMNS FROM room_type WHERE Field = 'BASE_PRICE'`
      );
      if (col && String(col.Null).toUpperCase() === 'NO') {
        await queryDatabasePromise(
          `ALTER TABLE room_type MODIFY BASE_PRICE DECIMAL(10,2) NULL DEFAULT NULL`
        );
        console.log('✅ room_type.BASE_PRICE relaxed to NULL DEFAULT NULL (legacy, unused)');
      }
    }
  } catch (e) {
    console.warn('⚠️ Could not relax room_type.BASE_PRICE:', e.message);
  }

  // ---- Migrate an existing BED_TYPE-keyed table to ROOM_TYPE_ID-keyed ----
  if (!(await columnExists('room_rates', 'ROOM_TYPE_ID'))) {
    await ensureColumn('room_rates', 'ROOM_TYPE_ID', 'ROOM_TYPE_ID INT NULL DEFAULT NULL', 'DAY_RANGE');
  }
  const hasBedType = await columnExists('room_rates', 'BED_TYPE');

  // Resolve which room_type is king / queen (match by name, fall back to the
  // ROOM_BED its rooms carry).
  let kingTypeId = null;
  let queenTypeId = null;
  if (await tableExists('room_type')) {
    const rt = await queryDatabasePromise(`SELECT IDNo, NAME FROM room_type WHERE ACTIVE = 1 ORDER BY IDNo`);
    for (const t of rt) {
      const n = String(t.NAME || '').toLowerCase();
      if (n.includes('queen') && queenTypeId == null) queenTypeId = t.IDNo;
      else if (n.includes('king') && kingTypeId == null) kingTypeId = t.IDNo;
    }
    if ((kingTypeId == null || queenTypeId == null)
        && await tableExists('room') && await columnExists('room', 'ROOM_BED')) {
      const byBed = await queryDatabasePromise(
        `SELECT ROOM_TYPE_ID,
                IF(SUM(ROOM_BED = 2) >= SUM(ROOM_BED = 1), 'queen', 'king') AS bt
           FROM room WHERE ACTIVE = 1 GROUP BY ROOM_TYPE_ID`
      );
      for (const b of byBed) {
        if (b.bt === 'queen' && queenTypeId == null) queenTypeId = b.ROOM_TYPE_ID;
        if (b.bt === 'king' && kingTypeId == null) kingTypeId = b.ROOM_TYPE_ID;
      }
    }
  }
  const slugToType = { king: kingTypeId, queen: queenTypeId };

  // Backfill ROOM_TYPE_ID from the old BED_TYPE values.
  if (hasBedType) {
    if (kingTypeId != null) {
      await queryDatabasePromise(
        `UPDATE room_rates SET ROOM_TYPE_ID = ? WHERE ROOM_TYPE_ID IS NULL AND BED_TYPE = 'king'`,
        [kingTypeId]
      );
    }
    if (queenTypeId != null) {
      await queryDatabasePromise(
        `UPDATE room_rates SET ROOM_TYPE_ID = ? WHERE ROOM_TYPE_ID IS NULL AND BED_TYPE = 'queen'`,
        [queenTypeId]
      );
    }
    // Drop rows that can't be mapped (blank / unknown BED_TYPE with no type) -
    // they are unusable once the table is keyed by ROOM_TYPE_ID.
    const junk = await queryDatabasePromise(
      `DELETE FROM room_rates
        WHERE ROOM_TYPE_ID IS NULL
          AND (BED_TYPE IS NULL OR BED_TYPE = '' OR BED_TYPE NOT IN ('king', 'queen'))`
    );
    if (junk.affectedRows) {
      console.log(`✅ Removed ${junk.affectedRows} unmappable room_rates row(s)`);
    }
  }

  // Seed missing cells from the printed rate sheet (INSERT IGNORE - never
  // overwrites edited amounts). Skipped for a slug with no matching room type.
  // seedRows() tags every row season: 'lean' - this sheet is the Lean season.
  const seed = seedRows().filter((r) => slugToType[r.bedSlug] != null);
  if (seed.length) {
    const values = seed.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const params = [];
    seed.forEach((r) => params.push(r.season, r.category, r.dayRange, slugToType[r.bedSlug], r.breakfast, r.amount));
    await queryDatabasePromise(
      `INSERT IGNORE INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT)
       VALUES ${values}`,
      params
    );
  }
  console.log('✅ Ensured table + seed: room_rates (keyed by ROOM_TYPE_ID)');

  // Custom rate categories a property adds itself (e.g. "Promo"): the amounts live in room_rates under CATEGORY = 'custom_<IDNo>'.
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS rate_category (
      IDNo INT NOT NULL AUTO_INCREMENT,
      PROPERTY_ID INT NOT NULL,
      LABEL VARCHAR(60) NOT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      CREATED_BY INT NULL DEFAULT NULL,
      CREATED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (IDNo),
      KEY idx_rate_category_property (PROPERTY_ID, ACTIVE)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Swap the unique key to include ROOM_TYPE_ID instead of BED_TYPE.
  try {
    // Two previously-distinct BED_TYPE rows (king/queen) can collapse onto the
    // same ROOM_TYPE_ID once backfilled above (e.g. when king/queen couldn't be
    // told apart and both fell back to the same room type), which would violate
    // the new key below. Keep the highest-IDNo row per (CATEGORY, DAY_RANGE,
    // ROOM_TYPE_ID, BREAKFAST) and drop the rest first.
    //
    // NOTE: this used to be a self-join (t1 JOIN t2 ON ... AND t1.IDNo < t2.IDNo)
    // comparing every row against every other row. That's fine at seed-table
    // size, but while uq_room_rate was missing (a prior run's ALTER failed
    // after the DROP INDEX already succeeded, see the warning below) unguarded
    // re-seeding on every restart could balloon this table by thousands of rows,
    // and a self-join over a table that size takes a full-table lock for
    // minutes and starves every other query with "Lock wait timeout exceeded".
    // A GROUP BY (single aggregate pass) + indexed join on the primary key
    // scales to that case instead of blowing up combinatorially.
    const dupes = await queryDatabasePromise(
      `DELETE r FROM room_rates r
       LEFT JOIN (
         SELECT MAX(IDNo) AS keep_id
           FROM room_rates
          GROUP BY SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST
       ) keep ON r.IDNo = keep.keep_id
       WHERE keep.keep_id IS NULL`
    );
    if (dupes.affectedRows) {
      console.log(`✅ Removed ${dupes.affectedRows} duplicate room_rates row(s) merged onto the same room type (kept the most recent rate)`);
    }

    // Target shape includes SEASON now (Lean/Peak season rows share the same
    // CATEGORY/DAY_RANGE/ROOM_TYPE_ID/BREAKFAST cell, so without SEASON in the
    // key a Peak row would collide with its Lean counterpart).
    if (await indexExists('room_rates', 'uq_room_rate')) {
      const idxCols = await queryDatabasePromise(
        `SELECT COLUMN_NAME FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'room_rates' AND INDEX_NAME = 'uq_room_rate'`
      );
      const cols = idxCols.map((c) => c.COLUMN_NAME);
      if (cols.includes('BED_TYPE') || !cols.includes('SEASON')) {
        await queryDatabasePromise(`ALTER TABLE room_rates DROP INDEX uq_room_rate`);
        await queryDatabasePromise(
          `ALTER TABLE room_rates ADD UNIQUE KEY uq_room_rate (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST)`
        );
        console.log('✅ room_rates unique key -> (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST)');
      }
    } else {
      await queryDatabasePromise(
        `ALTER TABLE room_rates ADD UNIQUE KEY uq_room_rate (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST)`
      );
    }
  } catch (e) {
    console.warn('⚠️ room_rates unique key swap:', e.message);
  }

  // Seed Peak season as a visible, easy-to-verify placeholder (Lean + ₱500
  // flat) until an admin sets real Peak pricing on the Room Rates page.
  // INSERT IGNORE against the (SEASON, ...) unique key above - never
  // overwrites a Peak amount that's already been edited, and is safe to
  // re-run on every restart. Every Long Term Stay band (long_term,
  // long_term_15/20/25/30/over30) is excluded here - each is a flat,
  // guest-independent-of-season rate (see the block right below), not a
  // seasonal rate sheet that needs a Peak variant at all.
  try {
    await queryDatabasePromise(
      `INSERT IGNORE INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT)
       SELECT 'peak', CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT + 500
         FROM room_rates WHERE SEASON = 'lean' AND CATEGORY NOT LIKE 'long_term%'`
    );
    console.log('✅ Ensured seed: room_rates peak season (Lean + ₱500 placeholder)');
  } catch (e) {
    console.warn('⚠️ room_rates peak season seed:', e.message);
  }

  // Every Long Term Stay band (10+ nights) is one flat rate regardless of
  // season - Peak gets the exact same amount as Lean (not the +500
  // placeholder every other category gets above), since a long-term guest's
  // rate isn't meant to move with Lean/Peak at all. INSERT IGNORE seeds each
  // band once; the UPDATE right after corrects any Peak rows an earlier
  // version of this migration mistakenly seeded at +500 before these
  // categories were excluded above - harmless once already matching, and
  // never touches Lean.
  try {
    await queryDatabasePromise(
      `INSERT IGNORE INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT)
       SELECT 'peak', CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT
         FROM room_rates WHERE SEASON = 'lean' AND CATEGORY LIKE 'long_term%'`
    );
    const fixed = await queryDatabasePromise(
      `UPDATE room_rates peak
         JOIN room_rates lean
           ON lean.SEASON = 'lean' AND lean.CATEGORY = peak.CATEGORY
          AND lean.CATEGORY LIKE 'long_term%'
          AND lean.DAY_RANGE = peak.DAY_RANGE AND lean.ROOM_TYPE_ID = peak.ROOM_TYPE_ID
          AND lean.BREAKFAST = peak.BREAKFAST
          SET peak.AMOUNT = lean.AMOUNT
        WHERE peak.SEASON = 'peak' AND peak.CATEGORY LIKE 'long_term%'
          AND peak.AMOUNT != lean.AMOUNT`
    );
    if (fixed.affectedRows) {
      console.log(`✅ Corrected ${fixed.affectedRows} Long Term Stay Peak row(s) to match Lean (flat, season-independent rate)`);
    }
  } catch (e) {
    console.warn('⚠️ room_rates long_term peak seed:', e.message);
  }

  // FK room_rates.ROOM_TYPE_ID -> room_type.IDNo.
  try {
    const [fk] = await queryDatabasePromise(
      `SELECT COUNT(*) AS c FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'room_rates'
          AND COLUMN_NAME = 'ROOM_TYPE_ID' AND REFERENCED_TABLE_NAME = 'room_type'`
    );
    if ((!fk || !fk.c) && await tableExists('room_type')) {
      const [orphan] = await queryDatabasePromise(
        `SELECT COUNT(*) AS c FROM room_rates rr
           LEFT JOIN room_type rt ON rt.IDNo = rr.ROOM_TYPE_ID
          WHERE rr.ROOM_TYPE_ID IS NOT NULL AND rt.IDNo IS NULL`
      );
      if (orphan && orphan.c > 0) {
        console.warn(`⚠️ ${orphan.c} room_rates row(s) point at a missing room type - skipping FK`);
      } else {
        await queryDatabasePromise(
          `ALTER TABLE room_rates ADD CONSTRAINT fk_room_rates_room_type
             FOREIGN KEY (ROOM_TYPE_ID) REFERENCES room_type (IDNo)
             ON UPDATE CASCADE ON DELETE RESTRICT`
        );
        console.log('✅ Added FK room_rates.ROOM_TYPE_ID -> room_type.IDNo (fk_room_rates_room_type)');
      }
    }
  } catch (e) {
    console.warn('⚠️ room_rates FK:', e.message);
  }

  // Drop the now-unused BED_TYPE columns once every row is migrated.
  try {
    if (await columnExists('room_rates', 'BED_TYPE')) {
      const [nulls] = await queryDatabasePromise(
        `SELECT COUNT(*) AS c FROM room_rates WHERE ROOM_TYPE_ID IS NULL`
      );
      if (nulls && nulls.c > 0) {
        console.warn(`⚠️ ${nulls.c} room_rates row(s) still have NULL ROOM_TYPE_ID - keeping BED_TYPE`);
      } else {
        await queryDatabasePromise(`ALTER TABLE room_rates DROP COLUMN BED_TYPE`);
        console.log('✅ Dropped room_rates.BED_TYPE');
      }
    }
    if (await tableExists('room_type') && await columnExists('room_type', 'BED_TYPE')) {
      await queryDatabasePromise(`ALTER TABLE room_type DROP COLUMN BED_TYPE`);
      console.log('✅ Dropped room_type.BED_TYPE');
    }
  } catch (e) {
    console.warn('⚠️ dropping BED_TYPE columns:', e.message);
  }
}

// Which of the 12 calendar months is Lean vs Peak season - a fixed, recurring
// (year-agnostic) assignment, not a date range. Every booking's room rate
// resolves its season from this table via the check-in date's month, no
// manual per-booking season picker (see RoomRatesModel.getSeasonMonthMap).
async function runRoomRateSeasonMonthsMigration() {
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS room_rate_season_months (
      MONTH_NO TINYINT NOT NULL,
      SEASON VARCHAR(10) NOT NULL DEFAULT 'lean',
      UPDATED_BY INT NULL DEFAULT NULL,
      UPDATED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (MONTH_NO)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Seed all 12 months as Lean (INSERT IGNORE - never overwrites an admin's
  // existing month assignment). Matches "no Peak season assigned yet".
  // Only while the table is still the old one-set-for-everyone shape; once
  // runPropertyMigrations has added PROPERTY_ID, each property seeds its own rows.
  if (!(await columnExists('room_rate_season_months', 'PROPERTY_ID'))) {
    const values = [];
    const params = [];
    for (let m = 1; m <= 12; m++) {
      values.push('(?, ?)');
      params.push(m, 'lean');
    }
    await queryDatabasePromise(
      `INSERT IGNORE INTO room_rate_season_months (MONTH_NO, SEASON) VALUES ${values.join(', ')}`,
      params
    );
  }
  console.log('✅ Ensured table + seed: room_rate_season_months (12 months, default lean)');

  // Optional mid-month season switch - e.g. a month assigned to Lean/Off
  // season but where Peak actually kicks in partway through (Oct 1-26 Off,
  // Oct 27-31 Peak) rather than exactly on the 1st. NULL SPLIT_DAY (the
  // default) means "no split - the whole month uses SEASON, same as before
  // this column existed."
  if (!(await columnExists('room_rate_season_months', 'SPLIT_DAY'))) {
    await queryDatabasePromise(
      `ALTER TABLE room_rate_season_months ADD COLUMN SPLIT_DAY TINYINT NULL DEFAULT NULL AFTER SEASON`
    );
    console.log('✅ Added room_rate_season_months.SPLIT_DAY');
  }
  if (!(await columnExists('room_rate_season_months', 'SPLIT_SEASON'))) {
    await queryDatabasePromise(
      `ALTER TABLE room_rate_season_months ADD COLUMN SPLIT_SEASON VARCHAR(10) NULL DEFAULT NULL AFTER SPLIT_DAY`
    );
    console.log('✅ Added room_rate_season_months.SPLIT_SEASON');
  }
}

// Pool Villa prices stays completely differently from Main Hotel - by
// season x category (walk_in/agency only) x number of guests, with no
// room-type/weekday-weekend/breakfast axes at all (confirmed against the
// owner's printed rate card: room type never changes the price, and Peak
// season simply has no 3-guest rate - see models/poolVillaRatesModel.js).
// No seed rows; the admin fills this in via Settings > Room Rates while
// Pool Villa is the active property.
async function runPoolVillaRatesMigration() {
  await queryDatabasePromise(`
    CREATE TABLE IF NOT EXISTS pool_villa_rates (
      SEASON VARCHAR(10) NOT NULL,
      CATEGORY VARCHAR(20) NOT NULL,
      GUEST_COUNT TINYINT NOT NULL,
      AMOUNT DECIMAL(10,2) NOT NULL DEFAULT 0,
      UPDATED_BY INT NULL DEFAULT NULL,
      UPDATED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (SEASON, CATEGORY, GUEST_COUNT)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  console.log('✅ Ensured table: pool_villa_rates');
}

// room.ROOM_TYPE_ID has always been a plain int with no constraint. Every row
// already points at a valid room_type (verified: 0 orphans, 0 NULLs), so add the
// missing FK so a room can never reference a deleted/typo'd room type. Room-type
// deletes are soft (ACTIVE = 0), so ON DELETE RESTRICT is safe and just blocks a
// hard delete of a type still in use.
async function runRoomTypeFkMigration() {
  if (!(await tableExists('room')) || !(await tableExists('room_type'))) {
    console.warn('⚠️ room / room_type table not found, skipping room->room_type FK migration');
    return;
  }

  try {
    const [existing] = await queryDatabasePromise(
      `SELECT COUNT(*) AS c
         FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'room'
          AND COLUMN_NAME = 'ROOM_TYPE_ID'
          AND REFERENCED_TABLE_NAME = 'room_type'`
    );
    if (existing && existing.c > 0) {
      return; // FK already in place
    }

    const [orphan] = await queryDatabasePromise(
      `SELECT COUNT(*) AS c
         FROM room r
         LEFT JOIN room_type rt ON rt.IDNo = r.ROOM_TYPE_ID
        WHERE r.ROOM_TYPE_ID IS NULL OR rt.IDNo IS NULL`
    );
    if (orphan && orphan.c > 0) {
      console.warn(`⚠️ ${orphan.c} room row(s) have an invalid ROOM_TYPE_ID - skipping room->room_type FK (fix the data first)`);
      return;
    }

    await queryDatabasePromise(
      `ALTER TABLE room
         ADD CONSTRAINT fk_room_room_type
         FOREIGN KEY (ROOM_TYPE_ID) REFERENCES room_type (IDNo)
         ON UPDATE CASCADE ON DELETE RESTRICT`
    );
    console.log('✅ Added FK room.ROOM_TYPE_ID -> room_type.IDNo (fk_room_room_type)');
  } catch (e) {
    console.warn('⚠️ Could not add room->room_type FK:', e.message);
  }
}

async function runCustomerNationalityMigration() {
  if (!(await tableExists('customer'))) {
    console.warn('⚠️ customer table not found, skipping NATIONALITY column migration');
    return;
  }
  await ensureColumn(
    'customer',
    'NATIONALITY',
    `NATIONALITY VARCHAR(60) NULL DEFAULT NULL`,
    'CONTACTNo'
  );
}

async function runBillingReceiptNoMigration() {
  if (!(await tableExists('billing'))) {
    console.warn('⚠️ billing table not found, skipping RECEIPT_NO column migration');
    return;
  }
  // Manual override of the printed receipt number, set from the Billing Receipt
  // ("Edit receipt no."). Separate from booking.CONFIRMATION_NUMBER, which stays
  // fully auto-generated/regenerated as before.
  await ensureColumn(
    'billing',
    'RECEIPT_NO',
    `RECEIPT_NO VARCHAR(255) NULL DEFAULT NULL`,
    'BOOKING_ID'
  );
}

async function runEarlyCheckInMigration() {
  if (await tableExists('billing')) {
    // Kept for backward compatibility; the fee is now tracked as a
    // booking_service row (SERVICE_ID 70), mirroring Late Check Out (72).
    await ensureColumn(
      'billing',
      'EARLY_CHECK_IN_CHARGE',
      `EARLY_CHECK_IN_CHARGE DECIMAL(10,2) NOT NULL DEFAULT 0.00`,
      'LATE_CHECKOUT_CHARGE'
    );
  }

  // Fixed "EARLY CHECK IN" service row so the fee shows in Extra Services just
  // like Late Check Out. ID 70 sits just before the 72/73 late-checkout pair.
  if (await tableExists('services')) {
    const existing = await queryDatabasePromise('SELECT IDNo FROM services WHERE IDNo = 70');
    if (!existing.length) {
      await queryDatabasePromise(
        `INSERT INTO services (IDNo, SERVICE_CATEGORY, SERVICE_NAME, SERVICE_DESCRIPTION, SERVICE_COST, SERVICE_AVAILABILITY, ENCODED_DT, ACTIVE)
         VALUES (70, '', 'EARLY CHECK IN', 'EARLY CHECK IN', 200.00, 'Available', NOW(), 1)`
      );
      console.log('✅ Seeded services row: EARLY CHECK IN (IDNo 70)');
    }
  }
}

// Breakfast on a booking is saved as a row of the "Breakfast (Adult)" / "Breakfast (Kids)" service (IDs 74 / 75). A database
// without them saved every booking with no breakfast. Only what is missing is added; existing services are never changed.
async function runBreakfastServicesSeed() {
  if (!(await tableExists('services'))) return;
  const wanted = [[74, 'Breakfast (Adult)', '%adult%', 500], [75, 'Breakfast (Kids)', '%kid%', 350]];
  for (const [id, name, like, cost] of wanted) {
    const found = await queryDatabasePromise(
      "SELECT IDNo FROM services WHERE SERVICE_NAME LIKE '%breakfast%' AND SERVICE_NAME LIKE ? AND SERVICE_NAME NOT LIKE 'extra%' LIMIT 1",
      [like]
    );
    if (found.length) continue;
    const taken = await queryDatabasePromise('SELECT IDNo FROM services WHERE IDNo = ?', [id]);
    const result = await queryDatabasePromise(
      `INSERT INTO services (IDNo, SERVICE_CATEGORY, SERVICE_NAME, SERVICE_DESCRIPTION, SERVICE_COST, SERVICE_AVAILABILITY, ENCODED_BY, ENCODED_DT, ACTIVE)
       VALUES (?, 'Food & Beverage', ?, ?, ?, 'Available', 0, NOW(), 1)`,
      [taken.length ? null : id, name, name, cost]
    );
    console.log(`✅ Seeded services row: ${name} (IDNo ${taken.length ? result.insertId : id})`);
  }
}

async function runExpensesRevampMigration() {
  // Create-if-not-exists so a fresh database is fully provisioned.
  await ensureTable('expenses', `
    CREATE TABLE expenses (
      IDNo INT(11) NOT NULL AUTO_INCREMENT,
      EXPENSE_DATE DATE NULL DEFAULT NULL,
      COMPANY_NAME VARCHAR(255) NULL DEFAULT NULL,
      Category VARCHAR(255) NULL DEFAULT NULL,
      Group_Category VARCHAR(255) NULL DEFAULT NULL,
      ReceiptNo VARCHAR(255) NULL DEFAULT NULL,
      Description TEXT NOT NULL,
      Amount DECIMAL(10,2) NOT NULL,
      ENCODED_BY VARCHAR(255) NOT NULL,
      ENCODED_DT TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      EDITED_BY VARCHAR(255) NULL DEFAULT NULL,
      EDITED_DT DATETIME NULL DEFAULT NULL,
      ACTIVE INT(11) NULL DEFAULT 1,
      PRIMARY KEY (IDNo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Add-if-missing for databases that already had the old expenses table.
  // New structure: date of expense + company name (vendor). SI no. reuses the
  // existing ReceiptNo column; details reuse Description.
  await ensureColumn('expenses', 'EXPENSE_DATE', `EXPENSE_DATE DATE NULL DEFAULT NULL`, 'IDNo');
  await ensureColumn('expenses', 'COMPANY_NAME', `COMPANY_NAME VARCHAR(255) NULL DEFAULT NULL`, 'EXPENSE_DATE');

  // Cage-style expenses (same concept as K Grand's Expenses page, no settlement):
  // the category is kept by name (Group_Category = main, Category = sub), plus
  // who is in charge, the vehicle and its ODO for a vehicle category, and the
  // receipt photo (file name under public/uploads/expense_receipts).
  await ensureColumn('expenses', 'IN_CHARGE', `IN_CHARGE VARCHAR(255) NULL DEFAULT NULL`, 'Amount');
  await ensureColumn('expenses', 'VEHICLE_ID', `VEHICLE_ID INT NULL DEFAULT NULL`, 'IN_CHARGE');
  await ensureColumn('expenses', 'ODO', `ODO DECIMAL(12,1) NULL DEFAULT NULL`, 'VEHICLE_ID');
  await ensureColumn('expenses', 'RECEIPT_PHOTO', `RECEIPT_PHOTO VARCHAR(255) NULL DEFAULT NULL`, 'ODO');

  // Main and sub categories (PARENT_ID = the main's IDNo).
  await ensureTable('expense_category', `
    CREATE TABLE expense_category (
      IDNo INT NOT NULL AUTO_INCREMENT,
      CATEGORY VARCHAR(255) NOT NULL,
      PARENT_ID INT NULL DEFAULT NULL,
      ENCODED_BY VARCHAR(255) NULL DEFAULT NULL,
      ENCODED_DT DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
      EDITED_BY VARCHAR(255) NULL DEFAULT NULL,
      EDITED_DT DATETIME NULL DEFAULT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo),
      KEY idx_expense_category_parent (PARENT_ID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Return money: the change ("sukli") given back from cash taken out for
  // expenses; taken off the expenses to give the net.
  await ensureTable('expense_return_money', `
    CREATE TABLE expense_return_money (
      IDNo INT NOT NULL AUTO_INCREMENT,
      RETURN_DATE DATE NULL DEFAULT NULL,
      DESCRIPTION TEXT NULL,
      AMOUNT DECIMAL(12,2) NOT NULL,
      ENCODED_BY VARCHAR(255) NULL DEFAULT NULL,
      ENCODED_DT DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
      EDITED_BY VARCHAR(255) NULL DEFAULT NULL,
      EDITED_DT DATETIME NULL DEFAULT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

async function runLateCheckoutServiceBackfill() {
  if (!(await tableExists('booking')) || !(await tableExists('booking_service'))) return;

  // Every active late check-out (LATE_CHECKOUT = 1) should carry a SERVICE_ID 72
  // line so it appears in Extra Services - including free ones set from the
  // booking form before this was enforced. One-time, idempotent (only fills gaps).
  // ENCODED_BY is an INT NOT NULL: 0 is "the system" (as bookingModel's `encodedBy || 0`); the text 'System' stopped the
  // server under strict SQL mode. One line per booking even when it has several active billing rows (GROUP BY).
  const res = await queryDatabasePromise(`
    INSERT INTO booking_service (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, ENCODED_BY, ENCODED_DT, ACTIVE)
    SELECT b.IDNo, 72, 1,
           COALESCE(MAX(bill.LATE_CHECKOUT_CHARGE), 0),
           CASE WHEN COALESCE(MAX(bill.LATE_CHECKOUT_CHARGE), 0) > 0 THEN 'unpaid' ELSE 'paid' END,
           0, NOW(), 1
    FROM booking b
    LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
    WHERE b.ACTIVE = 1
      AND b.LATE_CHECKOUT = 1
      AND NOT EXISTS (
        SELECT 1 FROM booking_service bs
        WHERE bs.BOOKING_ID = b.IDNo AND bs.SERVICE_ID = 72 AND bs.ACTIVE = 1
      )
    GROUP BY b.IDNo
  `);
  if (res.affectedRows) {
    console.log(`✅ Backfilled ${res.affectedRows} late check-out service line(s)`);
  }
}

async function runHoldPendingStatusBackfill() {
  if (!(await tableExists('booking'))) return;

  // Hold-pending reservations have no meaningful check-in/out status yet.
  // Normalise any that were saved as Late Check-In / Late Check-Out so they
  // stop showing the wrong badge. Idempotent.
  const res = await queryDatabasePromise(`
    UPDATE booking
       SET CHECK_IN_STATUS = 1, LATE_CHECKOUT = 0
     WHERE ACTIVE = 1
       AND HOLD_PENDING = 1
       AND BOOKING_STATUS = 'pending'
       AND (COALESCE(CHECK_IN_STATUS, 1) <> 1 OR COALESCE(LATE_CHECKOUT, 0) <> 0)
  `);
  if (res.affectedRows) {
    console.log(`✅ Normalised ${res.affectedRows} hold-pending booking status(es)`);
  }
}

// Which account moved the guest to another room (shown in Transfer History). Older transfers stay empty.
async function runTransferLogUserMigration() {
  if (!(await tableExists('room_transfer_logs'))) return;
  await ensureColumn('room_transfer_logs', 'TRANSFERRED_BY', `TRANSFERRED_BY INT NULL DEFAULT NULL`, 'TRANSFER_DATE');
  // the price a night before / after the move (helpers/roomTransferCharge.js): a later move back to the first room's type
  // is priced from OLD_PRICE of the first move. Older transfers stay empty.
  await ensureColumn('room_transfer_logs', 'OLD_PRICE', `OLD_PRICE DECIMAL(10,2) NULL DEFAULT NULL COMMENT 'price a night before the move'`, 'TRANSFERRED_BY');
  await ensureColumn('room_transfer_logs', 'NEW_PRICE', `NEW_PRICE DECIMAL(10,2) NULL DEFAULT NULL COMMENT 'price a night after the move'`, 'OLD_PRICE');
}

async function runBookingActualTimesMigration() {
  if (!(await tableExists('booking'))) {
    console.warn('⚠️ booking table not found, skipping actual check-in/out timestamp migration');
    return;
  }

  await ensureColumn(
    'booking',
    'ACTUAL_CHECK_IN_DT',
    `ACTUAL_CHECK_IN_DT DATETIME NULL DEFAULT NULL`,
    'CHECK_IN_DATE'
  );
  await ensureColumn(
    'booking',
    'ACTUAL_CHECK_OUT_DT',
    `ACTUAL_CHECK_OUT_DT DATETIME NULL DEFAULT NULL`,
    'CHECK_OUT_DATE'
  );

  // Best-effort backfill - runs every startup but only touches rows that are
  // still NULL, so it stays cheap and idempotent.

  // Checkout: on checkout the system already overwrites CHECK_OUT_DATE with
  // NOW(), so a non-midnight time there is the real checkout timestamp.
  const outFill = await queryDatabasePromise(
    `UPDATE booking
        SET ACTUAL_CHECK_OUT_DT = CHECK_OUT_DATE
      WHERE BOOKING_STATUS = 'check-Out'
        AND ACTUAL_CHECK_OUT_DT IS NULL
        AND CHECK_OUT_DATE IS NOT NULL
        AND TIME(CHECK_OUT_DATE) <> '00:00:00'`
  );
  if (outFill.affectedRows) {
    console.log(`✅ Backfilled ACTUAL_CHECK_OUT_DT for ${outFill.affectedRows} booking(s)`);
  }

  // Check-in: only source is the audit trail (a real event timestamp).
  if (await tableExists('activity_log')
      && await columnExists('activity_log', 'STATUS')
      && await columnExists('activity_log', 'ACTION')) {
    const inFill = await queryDatabasePromise(
      `UPDATE booking b
          JOIN (
            SELECT BOOKING_ID, MAX(ENCODED_DT) AS dt
              FROM activity_log
             WHERE BOOKING_ID IS NOT NULL
               AND STATUS = 'SUCCESS'
               AND (ACTION LIKE 'CHECK_IN%' OR ACTION = 'MOVE_TO_OCCUPIED')
             GROUP BY BOOKING_ID
          ) al ON al.BOOKING_ID = b.IDNo
          SET b.ACTUAL_CHECK_IN_DT = al.dt
        WHERE b.ACTUAL_CHECK_IN_DT IS NULL`
    );
    if (inFill.affectedRows) {
      console.log(`✅ Backfilled ACTUAL_CHECK_IN_DT for ${inFill.affectedRows} booking(s)`);
    }
  }
}

// Multi-property support (Phase 1: Dashboard, Calendar, Booking, Rooms/Room
// Rates, Payments/Billing/Receipts, Guest profiles). `property` is the new
// root scoping table; PROPERTY_ID is added directly to the tables that can't
// derive their property via a JOIN (room, room_type, booking, customer,
// payment_receipt, payment_shifts, receipt_settings) - everything else
// (billing, payments, room_rates, room_season_price) derives scope via
// BOOKING_ID -> booking.PROPERTY_ID or ROOM_ID/ROOM_TYPE_ID -> room(_type).PROPERTY_ID
// and needs no column of its own. See models/propertyModel.js and
// middleware/m_auth.js for how req.propertyId gets resolved per-request.
// Room requests of the Housekeeping view: "MUR" (make up room) or a custom request for a room, seen by the housekeeping staff until it is done.
// Main Stay's room form is as simple as Clark Central's: the category (King Bedroom = 1 bed, Queen Bedroom = 2 beds) and the Room View (front of the
// building = Condo View, back = Mountain View) say everything, so Max Occupants / Bed Type / Room Size are not asked. Only while nothing was chosen yet.
async function runMainRoomFormMigration() {
  const res = await queryDatabasePromise(
    "UPDATE property SET HIDDEN_ROOM_FIELDS = 'max_occupants,bed_type,room_size' WHERE CODE = 'main' AND (HIDDEN_ROOM_FIELDS IS NULL OR HIDDEN_ROOM_FIELDS = '')");
  if (res && res.affectedRows) console.log('✅ Main Stay: simple room form (category + view only)');
}

// Pool Villa's Dashboard shows its villas (public/js/dashboard/building3d.js, VILLAS) like the other hotels show their building. Switched on once at the
// first start after this update (startup_once), so turning it off later in the property row is respected.
// Pool Villa's three villas (13, 14, 15) are made when the property has NO room at all (a fresh database / another computer), so its Dashboard is not empty.
// A database that already has rooms there (any number) is never touched.
async function runPoolVillaRoomsMigration() {
  const [prop] = await queryDatabasePromise("SELECT IDNo FROM property WHERE CODE = 'pool_villa' LIMIT 1");
  if (!prop) return;
  const [{ n }] = await queryDatabasePromise('SELECT COUNT(*) AS n FROM room WHERE PROPERTY_ID = ?', [prop.IDNo]);
  if (Number(n) > 0) return;
  let [type] = await queryDatabasePromise('SELECT IDNo FROM room_type WHERE PROPERTY_ID = ? AND ACTIVE = 1 ORDER BY IDNo LIMIT 1', [prop.IDNo]);
  const [admin] = await queryDatabasePromise('SELECT IDno AS id FROM user_info ORDER BY PERMISSIONS ASC, IDno ASC LIMIT 1');
  const by = admin ? admin.id : 1;
  if (!type) {
    const r = await queryDatabasePromise(
      "INSERT INTO room_type (NAME, DESCRIPTION, ENCODED_BY, ENCODED_DT, ACTIVE, PROPERTY_ID) VALUES ('villa', 'villa', ?, NOW(), 1, ?)", [by, prop.IDNo]);
    type = { IDNo: r.insertId };
  }
  for (const no of [13, 14, 15]) {
    await queryDatabasePromise(
      `INSERT INTO room (ROOM_TYPE_ID, ROOM_NUMBER, ROOM_STATUS, ROOM_MAX, ROOM_BED, ROOM_SIZE, ROOM_VIEW, ROOM_DESCRIPTION, ENCODED_BY, ENCODED_DT, ACTIVE, PROPERTY_ID)
       VALUES (?, ?, '1', 20, 0, '500', 0, 'villa', ?, NOW(), 1, ?)`, [type.IDNo, no, by, prop.IDNo]);
  }
  console.log('✅ Pool Villa: created villas 13, 14 and 15');
}

async function runPoolVillaViewMigration() {
  await queryDatabasePromise(`CREATE TABLE IF NOT EXISTS startup_once (
    NAME VARCHAR(100) NOT NULL PRIMARY KEY,
    RAN_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    NOTE VARCHAR(1000) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  const done = await queryDatabasePromise("SELECT 1 FROM startup_once WHERE NAME = 'pool_villa_building_view'");
  if (done.length) return;
  const res = await queryDatabasePromise("UPDATE property SET BUILDING_VIEW = 1 WHERE CODE = 'pool_villa'");
  await queryDatabasePromise("INSERT IGNORE INTO startup_once (NAME, NOTE) VALUES ('pool_villa_building_view', 'BUILDING_VIEW = 1')");
  if (res && res.affectedRows) console.log('✅ Pool Villa: dashboard shows the villas');
}

// Paying one room of a group that shares one bill (models/groupRoomPaymentModel.js): a room payment is kept on the main booking and says which room it paid.
async function runRoomPaymentAttributionMigration() {
  const added = await ensureColumn('payments', 'ROOM_BOOKING_ID', 'ROOM_BOOKING_ID INT NULL DEFAULT NULL');
  if (added) { try { await queryDatabasePromise('CREATE INDEX idx_payments_room_booking ON payments (ROOM_BOOKING_ID)'); } catch (e) { /* the index is only a speed-up */ } }
}

async function runRoomRequestMigrations() {
  const created = await ensureTable('room_request', `
    CREATE TABLE IF NOT EXISTS room_request (
      IDNo INT AUTO_INCREMENT PRIMARY KEY,
      PROPERTY_ID INT NOT NULL,
      ROOM_ID INT NOT NULL,
      ROOM_NUMBER VARCHAR(20) NOT NULL,
      REQUEST_TYPE VARCHAR(10) NOT NULL COMMENT 'MUR = make up room, CUSTOM = a typed request',
      REQUEST_TEXT VARCHAR(500) NULL,
      STATUS VARCHAR(12) NOT NULL DEFAULT 'pending' COMMENT 'pending, done or cancelled',
      REQUESTED_BY INT NULL,
      REQUESTED_BY_NAME VARCHAR(120) NULL,
      REQUESTED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      DONE_BY INT NULL,
      DONE_BY_NAME VARCHAR(120) NULL,
      DONE_DT DATETIME NULL,
      KEY idx_room_request_property_status (PROPERTY_ID, STATUS),
      KEY idx_room_request_room (ROOM_ID, STATUS)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  if (created) console.log('✅ Created table: room_request');
  // Housekeeping (as in the Housekeeping app): a staff member takes a request ("accepted" = in progress) before it is done; who took it and when.
  await ensureColumn('room_request', 'ACCEPTED_BY', 'ACCEPTED_BY INT NULL', 'REQUESTED_DT');
  await ensureColumn('room_request', 'ACCEPTED_BY_NAME', 'ACCEPTED_BY_NAME VARCHAR(120) NULL', 'ACCEPTED_BY');
  await ensureColumn('room_request', 'ACCEPTED_DT', 'ACCEPTED_DT DATETIME NULL', 'ACCEPTED_BY_NAME');
}

// Sign-ins of the staff phone apps (the Housekeeping app, /api/staff-app). Kept apart from user_sessions on purpose: signing in on the
// phone must not sign the same account out of the web PMS (a non-admin web login ends the account's other web sessions).
// Only a hash of the token is stored; the session is bound to one property (the one the app signed in to).
async function runStaffAppSessionMigrations() {
  const created = await ensureTable('staff_app_session', `
    CREATE TABLE IF NOT EXISTS staff_app_session (
      IDNo INT AUTO_INCREMENT PRIMARY KEY,
      TOKEN_HASH CHAR(64) NOT NULL,
      USER_ID INT NOT NULL,
      APP VARCHAR(20) NOT NULL,
      PROPERTY_ID INT NOT NULL,
      CREATED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      LAST_SEEN_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      EXPIRES_DT DATETIME NOT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      UNIQUE KEY uq_staff_app_session_token (TOKEN_HASH),
      KEY idx_staff_app_session_user (USER_ID, ACTIVE)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  if (created) console.log('✅ Created table: staff_app_session');
  // One phone per account: signing in on another phone ends the old session; ENDED_REASON says why ('other-device'), so the old phone
  // can say so instead of a plain "please sign in".
  await ensureColumn('staff_app_session', 'ENDED_REASON', 'ENDED_REASON VARCHAR(40) NULL');
  // Who is cleaning a room (accepted in the Housekeeping app) and since when. The room stays ROOM_STATUS 4 (to be cleaned): the front desk
  // sees "Cleaning · who" until it is marked clean. A row of a room that is no longer 4 is stale and removed (StaffAppModel.trackDirty).
  const cleaning = await ensureTable('room_cleaning', `
    CREATE TABLE IF NOT EXISTS room_cleaning (
      ROOM_ID INT NOT NULL PRIMARY KEY,
      PROPERTY_ID INT NOT NULL,
      USER_ID INT NULL,
      NAME VARCHAR(150) NOT NULL,
      STARTED_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_room_cleaning_property (PROPERTY_ID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  if (cleaning) console.log('✅ Created table: room_cleaning');
}

// Room status 5 = Tenant (a room rented out: it exists but is never booked, like Out of order), chosen in the Rooms menu for any property.
// room.ROOM_STATUS is ENUM('1','2','3','4'): '5' is added AT THE END on purpose - the queries compare the status with numbers
// (ROOM_STATUS != 3, IN (3, 4)...), which MySQL does by the ENUM's position, and '1'..'5' must stay at positions 1..5.
async function runRoomStatusTenantMigration() {
  const [col] = await queryDatabasePromise(
    `SELECT COLUMN_TYPE AS t, IS_NULLABLE AS n, COLUMN_DEFAULT AS d FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'room' AND COLUMN_NAME = 'ROOM_STATUS'`);
  if (!col || !/^enum\(/i.test(col.t) || /'5'/.test(col.t)) return;   // not an ENUM (any value fits), or already done
  if (!/^enum\('1','2','3','4'\)$/i.test(col.t)) { console.warn(`⚠️ room.ROOM_STATUS is ${col.t}: Tenant (5) not added - check it by hand`); return; }
  await queryDatabasePromise(`ALTER TABLE room MODIFY ROOM_STATUS ENUM('1','2','3','4','5') ${col.n === 'YES' ? 'NULL' : 'NOT NULL'}${col.d != null ? ` DEFAULT '${col.d}'` : ''}`);
  console.log("✅ room.ROOM_STATUS: '5' (Tenant) added");
}

// booking.NOTIFICATION_READ is NOT NULL with no default on some databases, so (strict mode) an INSERT that leaves it
// out fails with "Field 'NOTIFICATION_READ' doesn't have a default value". New bookings are unread: default 0.
async function runBookingNotificationReadDefault() {
  const [col] = await queryDatabasePromise(
    `SELECT COLUMN_DEFAULT AS d FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking' AND COLUMN_NAME = 'NOTIFICATION_READ'`);
  if (!col || col.d != null) return;   // no such column, or it already has a default
  await queryDatabasePromise('ALTER TABLE booking ALTER COLUMN NOTIFICATION_READ SET DEFAULT 0');
  console.log('✅ booking.NOTIFICATION_READ: default 0');
}

// remarks.EDITDED_BY is NOT NULL with no default on some databases: every INSERT that leaves it out (Out of order /
// Maintenance and several others) fails with "Field 'EDITDED_BY' doesn't have a default value". A new remark is not edited yet: ''.
async function runRemarksEditedByDefault() {
  const [col] = await queryDatabasePromise(
    `SELECT COLUMN_DEFAULT AS d, IS_NULLABLE AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'remarks' AND COLUMN_NAME = 'EDITDED_BY'`);
  if (!col || col.d != null || col.n === 'YES') return;   // no such column, or it already has a default / may be empty
  await queryDatabasePromise("ALTER TABLE remarks ALTER COLUMN EDITDED_BY SET DEFAULT ''");
  console.log("✅ remarks.EDITDED_BY: default ''");
}

// room.ROOM_MAINTENANCE_STATUS is enum('Dirty','Clean','Occupied') on some databases, but Out of order (setBookingMaintenance)
// saves 'Under Maintenance': strict mode stops it with "Data truncated for column 'ROOM_MAINTENANCE_STATUS'". Add the value.
async function runRoomMaintenanceStatusEnum() {
  const [col] = await queryDatabasePromise(
    `SELECT COLUMN_TYPE AS t, IS_NULLABLE AS n, COLUMN_DEFAULT AS d FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'room' AND COLUMN_NAME = 'ROOM_MAINTENANCE_STATUS'`);
  if (!col || !/^enum\(/i.test(col.t) || /'Under Maintenance'/i.test(col.t)) return;   // not an enum, or it has it already
  const values = col.t.slice(5, -1) + ",'Under Maintenance'";
  const def = col.d == null || col.d === 'NULL' ? (col.n === 'YES' ? ' DEFAULT NULL' : '') : ` DEFAULT ${col.d}`;
  // '' is the enum's "invalid value" left by an earlier non-strict save: strict mode would refuse to copy it over
  if (col.n === 'YES') await queryDatabasePromise("UPDATE room SET ROOM_MAINTENANCE_STATUS = NULL WHERE ROOM_MAINTENANCE_STATUS = ''");
  await queryDatabasePromise(`ALTER TABLE room MODIFY COLUMN ROOM_MAINTENANCE_STATUS ENUM(${values}) ${col.n === 'YES' ? 'NULL' : 'NOT NULL'}${def}`);
  console.log("✅ room.ROOM_MAINTENANCE_STATUS: 'Under Maintenance' added");
}

async function runPropertyMigrations() {
  const created = await ensureTable('property', `
    CREATE TABLE property (
      IDNo INT NOT NULL AUTO_INCREMENT,
      CODE VARCHAR(20) NOT NULL COMMENT 'short slug used in the switcher cookie, e.g. "main", "pool_villa"',
      NAME VARCHAR(100) NOT NULL COMMENT 'display name, e.g. "Main Hotel", "Pool Villa"',
      IS_DEFAULT TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'fallback property when the switcher cookie is missing/invalid',
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      ENCODED_BY INT NULL DEFAULT NULL,
      ENCODED_DT DATETIME NULL DEFAULT NULL,
      PRIMARY KEY (IDNo),
      UNIQUE KEY uq_property_code (CODE)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  if (created) {
    await queryDatabasePromise(
      `INSERT INTO property (CODE, NAME, IS_DEFAULT, ACTIVE) VALUES ('main', 'Main Hotel', 1, 1)`
    );
    await queryDatabasePromise(
      `INSERT INTO property (CODE, NAME, IS_DEFAULT, ACTIVE) VALUES ('pool_villa', 'Pool Villa', 0, 1)`
    );
    console.log('✅ Seeded property: Main Hotel (default), Pool Villa');
  }

  // Per-property settings, so a new property is a row of data instead of code:
  // display name (headers/quotation), switcher colour + icon, menus hidden from the
  // sidebar (comma list of keys, see partials/sidebar.ejs) and GUEST_PRICING (rates by
  // number of guests, single room panel, no Room View - the Pool Villa way).
  // Seeded once, when the column is first added; edit the property row afterwards.
  if (await tableExists('property')) {
    const addedDisplay = await ensureColumn('property', 'DISPLAY_NAME', `DISPLAY_NAME VARCHAR(100) NULL DEFAULT NULL`);
    const addedColor = await ensureColumn('property', 'COLOR', `COLOR VARCHAR(9) NULL DEFAULT NULL`);
    const addedIcon = await ensureColumn('property', 'ICON', `ICON VARCHAR(40) NULL DEFAULT NULL`);
    const addedHidden = await ensureColumn('property', 'HIDDEN_MENUS', `HIDDEN_MENUS VARCHAR(500) NULL DEFAULT NULL`);
    const addedGuest = await ensureColumn('property', 'GUEST_PRICING', `GUEST_PRICING TINYINT(1) NOT NULL DEFAULT 0`);
    // HIDDEN_RATE_OPTIONS: Room Rate choices of the booking forms this property does not offer (comma list of the option
    // values: tenant, vip, employee, senior_special, booking-channel, percentage). NULL = all of them are offered.
    // HIDDEN_ROOM_FIELDS: fields of the Rooms menu forms / table this property does not use (comma list: bed_type, room_size,
    // max_occupants). NULL = all of them are used.
    await ensureColumn('property', 'HIDDEN_ROOM_FIELDS', `HIDDEN_ROOM_FIELDS VARCHAR(200) NULL DEFAULT NULL`);
    const addedRateOptions = await ensureColumn('property', 'HIDDEN_RATE_OPTIONS', `HIDDEN_RATE_OPTIONS VARCHAR(200) NULL DEFAULT NULL`);
    if (addedRateOptions) {
      // Main Hotel / Pool Villa use the "Contracted Rate (-P200/night)" checkbox, not a Contracted price list
      await queryDatabasePromise(`UPDATE property SET HIDDEN_RATE_OPTIONS = 'contracted' WHERE CODE IN ('main', 'pool_villa')`);
    }
    // BUILDING_VIEW: 1 = the Dashboard shows this property's rooms as a 3D building (public/js/dashboard/building3d.js).
    const addedBuilding = await ensureColumn('property', 'BUILDING_VIEW', `BUILDING_VIEW TINYINT(1) NOT NULL DEFAULT 0`);
    if (addedBuilding) await queryDatabasePromise(`UPDATE property SET BUILDING_VIEW = 1 WHERE CODE = 'clark_central'`);
    // user_info.PROPERTY_ID: the properties an account may open, as ids separated by commas ("1,2"; NULL = not set). An Admin
    // (PERMISSIONS = 1) always has all of them and stores none. It sits with the other *_ID columns right after IDno
    // (referenceColumnOrder.js). Added once and filled from the user_property table used before (moved aside to
    // _old_user_property by schema_cleanup_3 below), or, without that table, every non-admin account gets every active property
    // so nobody is locked out; edit them in User Info.
    const addedUserPropertyId = await ensureColumn('user_info', 'PROPERTY_ID', `PROPERTY_ID VARCHAR(255) NULL DEFAULT NULL`, 'ROOM_ID');
    if (addedUserPropertyId) {
      if (await tableExists('user_property')) {
        await queryDatabasePromise(
          `UPDATE user_info u
             JOIN (SELECT USER_ID, GROUP_CONCAT(PROPERTY_ID ORDER BY PROPERTY_ID) AS IDS FROM user_property GROUP BY USER_ID) x ON x.USER_ID = u.IDno
              SET u.PROPERTY_ID = x.IDS
            WHERE u.PERMISSIONS <> 1`);
        console.log('✅ Filled user_info.PROPERTY_ID from user_property');
      } else {
        await queryDatabasePromise(
          `UPDATE user_info SET PROPERTY_ID = (SELECT GROUP_CONCAT(IDNo ORDER BY IDNo) FROM property WHERE ACTIVE = 1) WHERE PERMISSIONS <> 1`);
        console.log('✅ Added user_info.PROPERTY_ID (non-admin accounts keep every property)');
      }
    }
    // LOGO: path under /public used on receipts, billing, invoices and vouchers. NULL = no logo.
    const addedLogo = await ensureColumn('property', 'LOGO', `LOGO VARCHAR(255) NULL DEFAULT NULL`);
    if (addedLogo) {
      await queryDatabasePromise(`UPDATE property SET LOGO = '/img/Logo-Black.png' WHERE CODE = 'main'`);
    }
    // receipts / vouchers / billing of Clark Central and Pool Villa print their own logo (only filled while still empty, so a logo set by hand stays)
    await queryDatabasePromise(`UPDATE property SET LOGO = '/img/properties/clark_central_receipt.png' WHERE CODE = 'clark_central' AND (LOGO IS NULL OR LOGO = '')`);
    await queryDatabasePromise(`UPDATE property SET LOGO = '/img/properties/pool_villa.png' WHERE CODE = 'pool_villa' AND (LOGO IS NULL OR LOGO = '')`);
    if (addedDisplay) {
      await queryDatabasePromise(`UPDATE property SET DISPLAY_NAME = 'MAIN STAY HOTEL' WHERE CODE = 'main'`);
      await queryDatabasePromise(`UPDATE property SET DISPLAY_NAME = 'POOL VILLA' WHERE CODE = 'pool_villa'`);
    }
    if (addedColor) {
      await queryDatabasePromise(`UPDATE property SET COLOR = '#4361ee' WHERE CODE = 'main'`);
      await queryDatabasePromise(`UPDATE property SET COLOR = '#0ca678' WHERE CODE = 'pool_villa'`);
    }
    if (addedIcon) {
      await queryDatabasePromise(`UPDATE property SET ICON = 'fa-hotel' WHERE CODE = 'main'`);
      await queryDatabasePromise(`UPDATE property SET ICON = 'fa-water' WHERE CODE = 'pool_villa'`);
    }
    if (addedHidden) {
      await queryDatabasePromise(
        `UPDATE property SET HIDDEN_MENUS = 'check-in-notifier,room-checker,unassigned-rooms,employee,guest,vehicle-monitoring,card-writer,channex,vehicle' WHERE CODE = 'pool_villa'`
      );
    }
    if (addedGuest) {
      await queryDatabasePromise(`UPDATE property SET GUEST_PRICING = 1 WHERE CODE = 'pool_villa'`);
    }
  }

  const [mainProperty] = await queryDatabasePromise(`SELECT IDNo FROM property WHERE CODE = 'main' LIMIT 1`);
  const mainId = mainProperty?.IDNo;
  if (!mainId) {
    console.warn('⚠️ property table has no "main" row - skipping PROPERTY_ID backfill');
    return;
  }

  // Own-column tables. NULL-able first so the ALTER is instant even on a
  // large `booking` table; backfilled below; NOT NULL tightening is a
  // deliberate separate follow-up (ensureColumn only supports ADD COLUMN).
  // (payment_receipt is not here: a receipt's property is on its payments row)
  const ownColumnTables = ['room', 'room_type', 'booking', 'customer', 'payment_shifts', 'receipt_settings', 'expenses', 'expense_return_money', 'agency'];
  for (const table of ownColumnTables) {
    if (!(await tableExists(table))) {
      console.warn(`⚠️ ${table} table not found, skipping PROPERTY_ID migration for it`);
      continue;
    }
    await ensureColumn(table, 'PROPERTY_ID', `PROPERTY_ID INT NULL DEFAULT NULL COMMENT 'FK -> property.IDNo'`);
    await queryDatabasePromise(`UPDATE ${table} SET PROPERTY_ID = ? WHERE PROPERTY_ID IS NULL`, [mainId]);
  }

  // Season-month assignment is per property (Main Hotel and Pool Villa each pick
  // their own Lean/Peak months). Existing rows become Main Hotel's; every other
  // active property gets a copy to start from, so nothing changes until edited.
  if (await tableExists('room_rate_season_months')) {
    if (!(await columnExists('room_rate_season_months', 'PROPERTY_ID'))) {
      await queryDatabasePromise(`ALTER TABLE room_rate_season_months ADD COLUMN PROPERTY_ID INT NULL DEFAULT NULL FIRST`);
      await queryDatabasePromise(`UPDATE room_rate_season_months SET PROPERTY_ID = ? WHERE PROPERTY_ID IS NULL`, [mainId]);
      await queryDatabasePromise(`ALTER TABLE room_rate_season_months MODIFY PROPERTY_ID INT NOT NULL, DROP PRIMARY KEY, ADD PRIMARY KEY (PROPERTY_ID, MONTH_NO)`);
      console.log('✅ room_rate_season_months is now per property');
    }
    await queryDatabasePromise(
      `INSERT IGNORE INTO room_rate_season_months (PROPERTY_ID, MONTH_NO, SEASON, SPLIT_DAY, SPLIT_SEASON)
       SELECT p.IDNo, m.MONTH_NO, m.SEASON, m.SPLIT_DAY, m.SPLIT_SEASON
       FROM property p
       JOIN room_rate_season_months m ON m.PROPERTY_ID = ?
       WHERE p.ACTIVE = 1 AND p.IDNo <> ?`,
      [mainId, mainId]
    );
  }

  // activity_log: PROPERTY_ID is nullable on purpose - rows with no booking and no
  // known property (older system/settings entries) stay NULL = "general" and show
  // under every property. Existing booking-linked rows are backfilled once, when
  // the column is first added.
  if (await tableExists('activity_log')) {
    const added = await ensureColumn('activity_log', 'PROPERTY_ID', `PROPERTY_ID INT NULL DEFAULT NULL COMMENT 'FK -> property.IDNo; NULL = general'`);
    if (added) {
      await queryDatabasePromise(
        `UPDATE activity_log al INNER JOIN booking b ON b.IDNo = al.BOOKING_ID SET al.PROPERTY_ID = b.PROPERTY_ID WHERE al.PROPERTY_ID IS NULL`
      );
    }
  }

  if (await tableExists('booking')) {
    await ensureIndex('booking', 'idx_booking_property_active_dates', 'PROPERTY_ID, ACTIVE, CHECK_IN_DATE, CHECK_OUT_DATE');
  }
  if (await tableExists('room')) {
    await ensureIndex('room', 'idx_room_property_active', 'PROPERTY_ID, ACTIVE');
  }
}

// Services charged per night (extra bed): price of one for one night, the nights charged, and the nights that had
// already passed when it was added. Old lines keep PER_NIGHT_PRICE NULL = one-time charge. See utils/perNightServices.js.
// Price of each night of a stay (weekday / weekend, as booked): JSON { from, prices }
async function runNightRatesMigration() {
  if (!(await tableExists('billing'))) return;
  await ensureColumn('billing', 'NIGHT_RATES', 'NIGHT_RATES TEXT NULL DEFAULT NULL');
}

async function runPerNightServiceMigration() {
  if (!(await tableExists('booking_service'))) return;
  await ensureColumn('booking_service', 'PER_NIGHT_PRICE', 'PER_NIGHT_PRICE DECIMAL(12,2) NULL DEFAULT NULL');
  await ensureColumn('booking_service', 'NIGHTS', 'NIGHTS INT NULL DEFAULT NULL');
  await ensureColumn('booking_service', 'NIGHTS_OFFSET', 'NIGHTS_OFFSET INT NOT NULL DEFAULT 0');
}

// A service whose own payments cover its cost is paid. The "Pay" button of a service row used to save the payment but
// fail to change the status; this puts those lines right (money not yet received - unsettled credit - does not count).
async function runPaidServiceStatusRepair() {
  if (!(await tableExists('booking_service')) || !(await tableExists('payments'))) return;
  const result = await queryDatabasePromise(`
    UPDATE booking_service bs
      JOIN (
        SELECT BOOKING_SERVICE_ID AS id, SUM(AMOUNT_PAID) AS paid
          FROM payments
         WHERE BOOKING_SERVICE_ID IS NOT NULL AND PAYMENT_TYPE = 'service'
           AND NOT (LOWER(COALESCE(PAYMENT_METHOD, '')) IN ('credit', 'marker') AND SETTLED_DATE IS NULL)
         GROUP BY BOOKING_SERVICE_ID
      ) p ON p.id = bs.IDNo
       SET bs.STATUS = 'paid'
     WHERE bs.ACTIVE = 1 AND bs.STATUS <> 'paid' AND bs.TOTAL_COST > 0 AND p.paid >= bs.TOTAL_COST - 0.005`);
  if (result && result.affectedRows) console.log(`✅ Marked ${result.affectedRows} already-paid service line(s) as paid`);
}

// A reopened reservation used to stay flagged as cancelled (and its lines marked cancelled). Put those right.
async function runReopenedBookingRepair() {
  if (!(await tableExists('booking'))) return;
  const rows = await queryDatabasePromise(
    "SELECT IDNo FROM booking WHERE ACTIVE = 1 AND IS_CANCELLED = 1 AND BOOKING_STATUS IN ('pending', 'check-In')");
  const { restoreCancelledBooking } = require('../utils/cancelledRooms');
  for (const row of rows) await restoreCancelledBooking(row.IDNo);
  if (rows.length) console.log(`✅ Repaired ${rows.length} reopened booking(s) still marked as cancelled`);
}

// Receipts (Payment > Receipt): the money is a row of `payments`, so every peso received is in ONE table (as resto-sanwol
// keeps every payment in payment_transactions), and what is printed on the receipt is a row of `payment_receipt` that points
// to it (PAYMENT_ID). payments keeps no receipt-only columns.
//   payments:        PAYMENT_TYPE = 'receipt', BOOKING_ID NULL, PROPERTY_ID (a booking's payments get their property from
//                    the booking), AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_DATE, REMARKS (the purpose), ENCODED_BY
//   payment_receipt: PAYMENT_ID, RECEIPT_NO, ROOM_NO, RECEIVED_FROM, RECEIVED_BY, PAYMENT_METHOD_OTHER, SIGNATURE
// The old payment_receipt (one table with the money and the paper) is renamed _old_payment_receipt and kept as the backup;
// its active rows are moved over one time (startup_once 'receipts_split'). Its deleted rows (ACTIVE = 0) are not moved.
// A database where the earlier version of this ran has the print columns on payments: they are moved, then dropped.
const RECEIPT_PRINT_COLUMNS = ['RECEIPT_NO', 'ROOM_NO', 'RECEIVED_FROM', 'RECEIVED_BY', 'PAYMENT_METHOD_OTHER', 'SIGNATURE'];
const PAYMENT_RECEIPT_TABLE = `
  CREATE TABLE payment_receipt (
    IDNo INT NOT NULL AUTO_INCREMENT,
    PAYMENT_ID INT NOT NULL COMMENT 'FK -> payments.IDNo (PAYMENT_TYPE receipt): the money of this receipt',
    RECEIPT_NO VARCHAR(50) NULL DEFAULT NULL COMMENT 'printed receipt number',
    ROOM_NO VARCHAR(50) NULL DEFAULT NULL COMMENT 'room number as typed',
    RECEIVED_FROM VARCHAR(200) NULL DEFAULT NULL COMMENT 'who paid',
    RECEIVED_BY VARCHAR(200) NULL DEFAULT NULL COMMENT 'who received the money',
    PAYMENT_METHOD_OTHER VARCHAR(100) NULL DEFAULT NULL COMMENT 'the method typed when PAYMENT_METHOD = other',
    SIGNATURE MEDIUMTEXT NULL DEFAULT NULL COMMENT 'e-signature (PNG data URL) printed on the receipt',
    PRIMARY KEY (IDNo),
    UNIQUE KEY uq_payment_receipt_payment (PAYMENT_ID),
    KEY idx_payment_receipt_no (RECEIPT_NO),
    KEY idx_payment_receipt_room (ROOM_NO)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`;

async function runReceiptsIntoPaymentsMigration() {
  if (!(await tableExists('payments'))) return;

  const typeRows = await queryDatabasePromise(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'PAYMENT_TYPE'`
  );
  const columnType = String(typeRows[0]?.COLUMN_TYPE || '');
  if (/^enum\(/i.test(columnType) && !/'receipt'/.test(columnType)) {
    const values = columnType.slice(5, -1); // the existing values, as the database lists them
    await queryDatabasePromise(`ALTER TABLE payments MODIFY PAYMENT_TYPE ENUM(${values}, 'receipt') NULL DEFAULT NULL`);
    console.log("✅ payments.PAYMENT_TYPE: added 'receipt'");
  }

  const remarksRows = await queryDatabasePromise(
    `SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'REMARKS'`
  );
  if (remarksRows.length && Number(remarksRows[0].len) < 1000) {
    await queryDatabasePromise('ALTER TABLE payments MODIFY REMARKS VARCHAR(1000) NULL DEFAULT NULL');
    console.log('✅ payments.REMARKS: VARCHAR(1000) (a receipt keeps its purpose there)');
  }

  await ensureColumn('payments', 'PROPERTY_ID', "PROPERTY_ID INT NULL DEFAULT NULL COMMENT 'Only for a payment without a booking (receipt): FK -> property.IDNo'", 'ROOM_BOOKING_ID');
  await ensureIndex('payments', 'idx_payments_property_type', 'PROPERTY_ID, PAYMENT_TYPE, PAYMENT_DATE');

  // the old one-table payment_receipt becomes the backup; the new payment_receipt holds only what is printed
  if ((await tableExists('payment_receipt')) && (await columnExists('payment_receipt', 'AMOUNT_PAID'))) {
    if (await tableExists('_old_payment_receipt')) {
      console.warn('⚠️ Receipts: both payment_receipt (old layout) and _old_payment_receipt exist - left as they are, check them by hand');
      return;
    }
    await queryDatabasePromise('RENAME TABLE payment_receipt TO _old_payment_receipt');
    console.log('✅ Receipts: old payment_receipt kept as _old_payment_receipt');
  }
  await ensureTable('payment_receipt', PAYMENT_RECEIPT_TABLE);

  await queryDatabasePromise(`CREATE TABLE IF NOT EXISTS startup_once (
    NAME VARCHAR(100) NOT NULL PRIMARY KEY,
    RAN_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    NOTE VARCHAR(1000) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  const printOnPayments = await columnExists('payments', 'RECEIPT_NO');
  const done = await queryDatabasePromise("SELECT 1 FROM startup_once WHERE NAME = 'receipts_split'");
  if (!done.length) {
    // the move and its "done" mark are one transaction: a failure moves nothing, and the next start tries again
    const conn = await pool.promise().getConnection();
    try {
      await conn.beginTransaction();
      let note;
      if (printOnPayments) {
        // receipts already in payments with their print columns: those columns go to payment_receipt
        const [moved] = await conn.query(
          `INSERT INTO payment_receipt (PAYMENT_ID, ${RECEIPT_PRINT_COLUMNS.join(', ')})
           SELECT p.IDNo, ${RECEIPT_PRINT_COLUMNS.map((c) => `p.${c}`).join(', ')}
             FROM payments p
            WHERE p.PAYMENT_TYPE = 'receipt'
              AND NOT EXISTS (SELECT 1 FROM payment_receipt pr WHERE pr.PAYMENT_ID = p.IDNo)
            ORDER BY p.IDNo`
        );
        note = `${moved.affectedRows || 0} receipts: print columns moved from payments to payment_receipt`;
      } else if (await tableExists('_old_payment_receipt')) {
        // receipts only in the old table: each active one becomes a payment and its receipt row
        const [olds] = await conn.query('SELECT * FROM _old_payment_receipt WHERE ACTIVE = 1 ORDER BY IDNo');
        for (const r of olds) {
          const [paid] = await conn.query(
            `INSERT INTO payments (BOOKING_ID, PAYMENT_TYPE, PAYMENT_DATE, AMOUNT_PAID, PAYMENT_METHOD, REMARKS, ENCODED_BY, PROPERTY_ID)
             VALUES (NULL, 'receipt', ?, ?, ?, ?, ?, ?)`,
            [r.RECEIPT_DATE, r.AMOUNT_PAID, r.PAYMENT_METHOD, r.PURPOSE == null ? null : String(r.PURPOSE).slice(0, 1000), r.ENCODED_BY, r.PROPERTY_ID]
          );
          await conn.query(
            `INSERT INTO payment_receipt (PAYMENT_ID, RECEIPT_NO, ROOM_NO, RECEIVED_FROM, RECEIVED_BY, PAYMENT_METHOD_OTHER, SIGNATURE)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [paid.insertId, r.RECEIPT_NO, r.ROOM_NO, r.RECEIVED_FROM, r.RECEIVED_BY, r.PAYMENT_METHOD_OTHER, r.SIGNATURE || null]
          );
        }
        note = `${olds.length} active receipts moved from _old_payment_receipt (kept as backup)`;
      } else {
        note = 'no receipts to move';
      }
      await conn.query("INSERT INTO startup_once (NAME, NOTE) VALUES ('receipts_split', ?)", [note]);
      await conn.commit();
      console.log(`✅ Receipts: ${note}`);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  // the print columns on payments go only when every receipt has its payment_receipt row
  if (printOnPayments) {
    const [{ n }] = await queryDatabasePromise(
      `SELECT COUNT(*) AS n FROM payments p
        WHERE p.PAYMENT_TYPE = 'receipt' AND NOT EXISTS (SELECT 1 FROM payment_receipt pr WHERE pr.PAYMENT_ID = p.IDNo)`
    );
    if (Number(n) > 0) {
      console.warn(`⚠️ Receipts: ${n} receipt payment(s) have no payment_receipt row - payments print columns kept`);
      return;
    }
    for (const column of RECEIPT_PRINT_COLUMNS) {
      if (await columnExists('payments', column)) {
        await queryDatabasePromise(`ALTER TABLE payments DROP COLUMN \`${column}\``);
        console.log(`✅ Dropped column: payments.${column} (now in payment_receipt)`);
      }
    }
  }
}

// What the old one-off scripts in this folder created (add_*.sql, create_*.sql, run_*_migration.js - removed): the tables
// and columns they made, written here as they are in the live database, so a new database still gets them at startup.
// On a database that already has them this does nothing.
async function runLegacyScriptsFold() {
  await ensureColumn('booking', 'AGENCY_PAYER',
    `AGENCY_PAYER VARCHAR(10) NULL DEFAULT NULL COMMENT 'Who pays for agency booking: agency or guest'`, 'AGENCY_ID');
  if (await tableExists('vehicle')) {
    await ensureColumn('vehicle', 'GPS_DEVICE_ID',
      `GPS_DEVICE_ID VARCHAR(50) NULL DEFAULT NULL COMMENT 'GPS Tracker Device ID (IMEI) - Links vehicle to GPS tracker'`, 'REMARKS');
    await ensureIndex('vehicle', 'idx_gps_device_id', 'GPS_DEVICE_ID');
  }
  await ensureTable('gps_locations', `
    CREATE TABLE gps_locations (
      id INT(11) NOT NULL AUTO_INCREMENT,
      device_id VARCHAR(50) NOT NULL COMMENT 'GPS Tracker Device ID (IMEI)',
      latitude DECIMAL(10,8) NOT NULL,
      longitude DECIMAL(11,8) NOT NULL,
      speed DECIMAL(6,2) DEFAULT NULL COMMENT 'Speed in km/h',
      heading DECIMAL(5,2) DEFAULT NULL COMMENT 'Heading/Direction in degrees (0-360)',
      timestamp DATETIME NOT NULL COMMENT 'GPS timestamp from device',
      battery DECIMAL(5,2) DEFAULT NULL COMMENT 'Battery level percentage',
      is_charging TINYINT(1) DEFAULT NULL,
      satellite_count INT(11) DEFAULT NULL,
      gsm_signal INT(11) DEFAULT NULL,
      is_moving TINYINT(1) DEFAULT 0 COMMENT 'speed > 3 km/h AND distance >= 30m',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_device_id (device_id),
      KEY idx_timestamp (timestamp),
      KEY idx_created_at (created_at),
      KEY idx_device_timestamp (device_id, timestamp),
      KEY idx_satellite_count (satellite_count),
      KEY idx_gsm_signal (gsm_signal),
      KEY idx_is_moving (is_moving)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='GPS Tracker Location Data'
  `);
  await ensureTable('user_sessions', `
    CREATE TABLE user_sessions (
      id INT(11) NOT NULL AUTO_INCREMENT,
      user_id INT(11) NOT NULL,
      token TEXT NOT NULL,
      token_hash VARCHAR(255) NOT NULL,
      socket_id VARCHAR(100) DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_activity DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (id),
      UNIQUE KEY unique_token_hash (token_hash),
      KEY idx_user_id (user_id),
      KEY idx_active (active),
      KEY idx_expires_at (expires_at),
      KEY idx_user_active (user_id, active),
      CONSTRAINT user_sessions_ibfk_1 FOREIGN KEY (user_id) REFERENCES user_info (IDno) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Active User Sessions for 1-to-1 Login Restriction'
  `);
  await ensureTable('security_deposits', `
    CREATE TABLE security_deposits (
      IDNo INT(11) NOT NULL AUTO_INCREMENT,
      BOOKING_ID INT(11) NOT NULL,
      AMOUNT DECIMAL(12,2) NOT NULL,
      DEDUCTION_AMOUNT DECIMAL(12,2) DEFAULT NULL,
      CASH_REFUND_AMOUNT DECIMAL(12,2) DEFAULT NULL,
      APPLIED_TO_BALANCE DECIMAL(12,2) DEFAULT NULL,
      PAYMENT_METHOD VARCHAR(50) NOT NULL DEFAULT 'cash',
      STATUS ENUM('held','refunded') NOT NULL DEFAULT 'held',
      REMARKS VARCHAR(255) DEFAULT NULL,
      ENCODED_BY INT(11) DEFAULT NULL,
      COLLECTED_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      REFUNDED_AT DATETIME DEFAULT NULL,
      REFUNDED_BY INT(11) DEFAULT NULL,
      ACTIVE TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (IDNo),
      KEY idx_security_deposits_booking (BOOKING_ID),
      KEY idx_security_deposits_status (STATUS)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

// Schema cleanup (one time, startup_once 'schema_cleanup_1'): tables and columns no code reads or writes any more.
// Nothing with data is lost: an EMPTY table / column is dropped, one that still has rows is only renamed to _old_<name>
// (look at it, then drop it by hand). room_login is kept on purpose.
// Pick-up / drop-off is a booking_service line now (services with SERVICE_CATEGORY 'Pick & Drop'), so booking_pick_drop,
// payments.BOOKING_PICKDROP_ID and the old pick_drop_rates price list go.
const CLEANUP_TABLES = ['drivers', 'viber_bot', 'viber_subscriber', 'room_inventory', 'inventory', 'booking_pick_drop', 'pbx_notifications', 'pick_drop_rates'];
const CLEANUP_COLUMNS = [
  // [table, column, SQL that is true when the column holds something]
  ['payments', 'BOOKING_PICKDROP_ID', 'BOOKING_PICKDROP_ID IS NOT NULL'],
  ['billing', 'DISCOUNT_REMARKS', "DISCOUNT_REMARKS IS NOT NULL AND DISCOUNT_REMARKS <> ''"],
  ['billing', 'DISCOUNT_UPDATED_BY', 'DISCOUNT_UPDATED_BY IS NOT NULL'],
  ['billing', 'DISCOUNT_UPDATED_AT', 'DISCOUNT_UPDATED_AT IS NOT NULL'],
  ['room', 'REQ_CLEANING', 'REQ_CLEANING IS NOT NULL AND REQ_CLEANING <> 0'],
  ['user_info', 'SALT', "SALT IS NOT NULL AND SALT <> ''"],
  ['cleanup_notifications', 'request_timestamp', 'request_timestamp IS NOT NULL'],
  ['cleanup_notifications', 'completed_timestamp', 'completed_timestamp IS NOT NULL'],
  ['vehicle', 'EMPLOYEE_ID', 'EMPLOYEE_ID IS NOT NULL']
];
// second round (its own startup_once name, so a database where the first round already ran still gets it)
const CLEANUP_COLUMNS_2 = [
  // a booking has one billing, so BOOKING_ID already says it; no code reads or writes payments.BILLING_ID any more
  ['payments', 'BILLING_ID', 'BILLING_ID IS NOT NULL']
];

async function runSchemaCleanup(onceName = 'schema_cleanup_1', tables = CLEANUP_TABLES, columns = CLEANUP_COLUMNS) {
  await queryDatabasePromise(`CREATE TABLE IF NOT EXISTS startup_once (
    NAME VARCHAR(100) NOT NULL PRIMARY KEY,
    RAN_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    NOTE VARCHAR(1000) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  const done = await queryDatabasePromise('SELECT 1 FROM startup_once WHERE NAME = ?', [onceName]);
  if (done.length) return;

  const notes = [];
  for (const table of tables) {
    if (!(await tableExists(table))) continue;
    const [{ n }] = await queryDatabasePromise(`SELECT COUNT(*) AS n FROM \`${table}\``);
    if (Number(n) === 0) {
      await queryDatabasePromise(`DROP TABLE \`${table}\``);
      notes.push(`dropped ${table}`);
    } else if (!(await tableExists(`_old_${table}`))) {
      await queryDatabasePromise(`RENAME TABLE \`${table}\` TO \`_old_${table}\``);
      notes.push(`renamed ${table} (${n} rows) to _old_${table}`);
    }
  }
  for (const [table, column, filled] of columns) {
    if (!(await columnExists(table, column))) continue;
    const [{ n }] = await queryDatabasePromise(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${filled}`);
    if (Number(n) === 0) {
      await queryDatabasePromise(`ALTER TABLE \`${table}\` DROP COLUMN \`${column}\``);
      notes.push(`dropped ${table}.${column}`);
    } else if (!(await columnExists(table, `_old_${column}`))) {
      await queryDatabasePromise(`ALTER TABLE \`${table}\` RENAME COLUMN \`${column}\` TO \`_old_${column}\``);
      notes.push(`renamed ${table}.${column} (${n} filled) to _old_${column}`);
    }
  }
  await queryDatabasePromise('INSERT IGNORE INTO startup_once (NAME, NOTE) VALUES (?, ?)', [onceName, notes.join('; ').slice(0, 1000) || 'nothing to clean']);
  if (notes.length) console.log(`✅ Schema cleanup: ${notes.join('; ')}`);
}

async function runStartupMigrations() {
  console.log('🔄 Running startup database migrations...');

  try {
    await runLegacyScriptsFold();
  } catch (error) {
    console.error('⚠️ Legacy tables/columns check failed (app keeps starting):', error.message);
  }

  await runActivityLogMigrations();
  await runCustomerNationalityMigration();
  await runBillingReceiptNoMigration();
  await runEarlyCheckInMigration();
  try {
    await runBreakfastServicesSeed();
  } catch (error) {
    console.error('⚠️ Breakfast services seed failed (app keeps starting):', error.message);
  }
  await runExpensesRevampMigration();
  // A data backfill: if it fails, the app still starts (as the other repairs here).
  try {
    await runLateCheckoutServiceBackfill();
  } catch (error) {
    console.error('⚠️ Late check-out service backfill failed (app keeps starting):', error.message);
  }
  await runHoldPendingStatusBackfill();
  await runBookingActualTimesMigration();
  await runTransferLogUserMigration();
  await runPerNightServiceMigration();
  await runNightRatesMigration();
  try {
    await runPaidServiceStatusRepair();
  } catch (error) {
    console.error('⚠️ Paid service status repair failed (app keeps starting):', error.message);
  }
  try {
    await runReopenedBookingRepair();
  } catch (error) {
    console.error('⚠️ Reopened booking repair failed (app keeps starting):', error.message);
  }
  await runRoomRatesMigrations();
  await runRoomRateSeasonMonthsMigration();
  await runPoolVillaRatesMigration();
  await runRoomTypeFkMigration();
  await runFlightScheduleMigrations();
  await runPickupDropMigrations();
  await runReceiptMigrations();
  await runLongTermStayMigrations();
  await runContractedRateMigrations();
  await runUserProfilePhotoMigration();
  await runHoldPendingMigrations();
  await runChannelBookingIdMigrations();
  await runCalendarPerformanceMigrations();
  await runChannexMigrations();
  await runCheckInNotifierMigrations();
  await runPaymentShiftMigrations();
  await runPaymentReferenceNoMigration();
  await runPropertyMigrations();
  await runActivityLogViewerMigrations();
  await runRoomRequestMigrations();
  await runStaffAppSessionMigrations();
  await runMainRoomFormMigration();
  await runRoomPaymentAttributionMigration();
  await runPoolVillaRoomsMigration();
  await runPoolVillaViewMigration();
  // Clark Central was created by hand on the dev database: create it once from seed_clark_central.json when this database has no such property.
  // Never stops the app from starting (the import is one transaction, so a failure leaves nothing half-made).
  try {
    await require('./seed_clark_central').importSeed();
    await require('./seed_clark_central').ensureFloor11();   // the 11th floor (rooms 1101-1117): only what is missing
  } catch (error) {
    console.error('⚠️ Clark Central seed failed (app keeps starting):', error.message);
  }
  // Clark Central: front rooms are Condo View, back rooms Mountain View. One time only (startup_once).
  try {
    await require('./clark_central_room_views').run();
  } catch (error) {
    console.error('⚠️ Clark Central room views failed (app keeps starting):', error.message);
  }
  await runRoomStatusTenantMigration();
  await runBookingNotificationReadDefault();
  await runRemarksEditedByDefault();
  await runRoomMaintenanceStatusEnum();
  // Receipts kept in payments (one table for every payment). Never stops the app from starting.
  try {
    await runReceiptsIntoPaymentsMigration();
  } catch (error) {
    console.error('⚠️ Receipts into payments migration failed (app keeps starting):', error.message);
  }
  // Main Stay: its room list brought in line with the floor plan (tenant units / numbers that don't exist) and its 3D building turned on.
  // One time only (startup_once); never stops the app from starting.
  try {
    await require('./main_stay_building').run();
  } catch (error) {
    console.error('⚠️ Main Stay building migration failed (app keeps starting):', error.message);
  }
  // Default room rates (Main Stay, Pool Villa, Clark Central) for a database that has none. Existing rates are never
  // touched. One time only (startup_once).
  try {
    await require('./seed_room_rates').importSeed();
  } catch (error) {
    console.error('⚠️ Default room rates failed (app keeps starting):', error.message);
  }
  // Last, after every seed above has run: unused tables / columns (empty ones dropped, ones with data renamed _old_).
  try {
    await runSchemaCleanup();
    await runSchemaCleanup('schema_cleanup_2', [], CLEANUP_COLUMNS_2);
    // user_property: replaced by user_info.PROPERTY_ID (filled from it above); moved aside, its rows kept, once the column is there
    if (await columnExists('user_info', 'PROPERTY_ID')) await runSchemaCleanup('schema_cleanup_3', ['user_property'], []);
  } catch (error) {
    console.error('⚠️ Schema cleanup failed (app keeps starting):', error.message);
  }

  // group bookings: group_booking.MAIN_BOOKING_ID, the booking <-> group_booking foreign keys, every Master Billing room's
  // payment status (groupReferences.js); then every table's reference columns right after its id (referenceColumnOrder.js)
  await require('./groupReferences').runGroupReferenceMigration();
  await require('./referenceColumnOrder').runReferenceColumnOrder();

  console.log('✅ Startup database migrations complete');
}

if (require.main === module) {
  runStartupMigrations()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('❌ Startup migration failed:', error.message);
      process.exit(1);
    });
}

module.exports = {
  runStartupMigrations,
  runBreakfastServicesSeed,
  ensureTable,
  ensureColumn,
  tableExists,
  columnExists
};
