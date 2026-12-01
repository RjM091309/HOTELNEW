// The default Room Rates of Main Stay, Pool Villa and Clark Central, for a database that has none (a new PC): nobody has
// to type them in. Runs from runStartupMigrations (once per database, startup_once).
//
//   Anything that already has rates is left exactly as it is:
//     - a room type with any price keeps its own rates (all of them);
//     - the Pool Villa rate card is filled only when it has no price at all;
//     - a property's Lean / Peak months are set only while they are still the untouched default (all Lean, never saved).
//
//   node database_migrations/seed_room_rates.js export   (dev PC: writes seed_room_rates.json from the local database)
//   node database_migrations/seed_room_rates.js          (fills what is still empty, by hand)
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { pool, queryDatabasePromise: q } = require('../config/database');

const FILE = path.join(__dirname, 'seed_room_rates.json');
const NAME = 'seed_room_rates_v1';
const CODES = ['main', 'pool_villa', 'clark_central'];
const key = (name) => String(name || '').trim().toLowerCase();

async function exportSeed() {
  const seed = { properties: [], poolVillaRates: [] };
  for (const code of CODES) {
    const [property] = await q('SELECT IDNo FROM property WHERE CODE = ?', [code]);
    if (!property) continue;
    const roomTypes = [];
    for (const type of await q('SELECT IDNo, NAME FROM room_type WHERE PROPERTY_ID = ? AND ACTIVE = 1 ORDER BY IDNo', [property.IDNo])) {
      // (the property's own custom categories are numbered per database, so they are not copied)
      const rates = await q(`SELECT SEASON, CATEGORY, DAY_RANGE, BREAKFAST, AMOUNT FROM room_rates
          WHERE ROOM_TYPE_ID = ? AND AMOUNT > 0 AND CATEGORY NOT LIKE 'custom\\_%' ORDER BY SEASON, CATEGORY, DAY_RANGE, BREAKFAST`, [type.IDNo]);
      if (rates.length) roomTypes.push({ name: type.NAME, rates: rates.map((r) => ({ ...r, AMOUNT: Number(r.AMOUNT) })) });
    }
    const months = await q('SELECT MONTH_NO, SEASON, SPLIT_DAY, SPLIT_SEASON FROM room_rate_season_months WHERE PROPERTY_ID = ? ORDER BY MONTH_NO', [property.IDNo]);
    seed.properties.push({ code, roomTypes, months });
  }
  seed.poolVillaRates = (await q('SELECT SEASON, CATEGORY, GUEST_COUNT, AMOUNT FROM pool_villa_rates WHERE AMOUNT > 0 ORDER BY SEASON, CATEGORY, GUEST_COUNT'))
    .map((r) => ({ ...r, AMOUNT: Number(r.AMOUNT) }));
  fs.writeFileSync(FILE, JSON.stringify(seed, null, 1));
  console.log(`Exported: ${seed.properties.map((p) => `${p.code} ${p.roomTypes.reduce((n, t) => n + t.rates.length, 0)} rates`).join(', ')}, Pool Villa card ${seed.poolVillaRates.length} -> ${FILE}`);
}

// fills what is empty; all in one transaction
async function fill(seed) {
  const done = { roomTypes: [], kept: [], missing: [], months: [], poolVilla: 0 };
  const conn = await pool.promise().getConnection();
  const run = async (sql, params) => (await conn.query(sql, params))[0];
  try {
    await conn.beginTransaction();
    for (const entry of seed.properties) {
      const [property] = await run('SELECT IDNo FROM property WHERE CODE = ?', [entry.code]);
      if (!property) { done.missing.push(entry.code); continue; }
      const types = await run('SELECT IDNo, NAME FROM room_type WHERE PROPERTY_ID = ? AND ACTIVE = 1 ORDER BY IDNo', [property.IDNo]);
      for (const wanted of entry.roomTypes) {
        const type = types.find((t) => key(t.NAME) === key(wanted.name));
        if (!type) { done.missing.push(`${entry.code}: ${wanted.name}`); continue; }
        const [has] = await run('SELECT COUNT(*) AS n FROM room_rates WHERE ROOM_TYPE_ID = ? AND AMOUNT > 0', [type.IDNo]);
        if (Number(has.n) > 0) { done.kept.push(`${entry.code}: ${type.NAME}`); continue; }
        await run(`INSERT INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT) VALUES ?
            ON DUPLICATE KEY UPDATE AMOUNT = VALUES(AMOUNT)`,
          [wanted.rates.map((r) => [r.SEASON, r.CATEGORY, r.DAY_RANGE, type.IDNo, r.BREAKFAST, r.AMOUNT])]);
        done.roomTypes.push(`${entry.code}: ${type.NAME}`);
      }
      const current = await run('SELECT SEASON, SPLIT_DAY, UPDATED_BY FROM room_rate_season_months WHERE PROPERTY_ID = ?', [property.IDNo]);
      const untouched = current.every((m) => m.UPDATED_BY == null && m.SPLIT_DAY == null && m.SEASON === 'lean');
      if (untouched && entry.months.length) {
        await run(`INSERT INTO room_rate_season_months (PROPERTY_ID, MONTH_NO, SEASON, SPLIT_DAY, SPLIT_SEASON) VALUES ?
            ON DUPLICATE KEY UPDATE SEASON = VALUES(SEASON), SPLIT_DAY = VALUES(SPLIT_DAY), SPLIT_SEASON = VALUES(SPLIT_SEASON)`,
          [entry.months.map((m) => [property.IDNo, m.MONTH_NO, m.SEASON, m.SPLIT_DAY, m.SPLIT_SEASON])]);
        done.months.push(entry.code);
      }
    }
    const [card] = await run('SELECT COUNT(*) AS n FROM pool_villa_rates WHERE AMOUNT > 0');
    if (Number(card.n) === 0 && seed.poolVillaRates.length) {
      await run('INSERT INTO pool_villa_rates (SEASON, CATEGORY, GUEST_COUNT, AMOUNT) VALUES ? ON DUPLICATE KEY UPDATE AMOUNT = VALUES(AMOUNT)',
        [seed.poolVillaRates.map((r) => [r.SEASON, r.CATEGORY, r.GUEST_COUNT, r.AMOUNT])]);
      done.poolVilla = seed.poolVillaRates.length;
    }
    await conn.commit();
    return done;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

// again = true: look for empty rates even if this already ran (the command above)
async function importSeed({ again = false } = {}) {
  if (!fs.existsSync(FILE)) return null;
  await q(`CREATE TABLE IF NOT EXISTS startup_once (
    NAME VARCHAR(100) NOT NULL PRIMARY KEY,
    RAN_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    NOTE VARCHAR(1000) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  if (!again && (await q('SELECT 1 FROM startup_once WHERE NAME = ?', [NAME])).length) return null;
  const done = await fill(JSON.parse(fs.readFileSync(FILE, 'utf8')));
  const list = (items) => items.join(', ') || '-';
  const note = `filled: ${list(done.roomTypes)} | pool villa card: ${done.poolVilla || '-'} | months set: ${list(done.months)} | already had rates (kept): ${list(done.kept)} | not here: ${list(done.missing)}`;
  await q('REPLACE INTO startup_once (NAME, NOTE) VALUES (?, ?)', [NAME, note.slice(0, 1000)]);
  console.log(`✅ Default room rates - ${note}`);
  return done;
}

module.exports = { importSeed, exportSeed };

if (require.main === module) {
  (process.argv[2] === 'export' ? exportSeed() : importSeed({ again: true }))
    .then(() => setTimeout(() => process.exit(0), 100))
    .catch((e) => { console.error('❌ Default room rates failed:', e.message); setTimeout(() => process.exit(1), 100); });
}
