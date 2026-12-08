// Reference (foreign key) columns sit right after each table's id, so a table reads "what it is, what it belongs to, then
// its own data" (booking: IDNo, CUSTOMER_ID, ROOM_ID, GROUP_BOOKING_ID, ..., then the dates). Only the column ORDER changes:
// names, types, defaults and data stay as they are, and the code names its columns (no INSERT relies on their order).
//
// Which columns: every column with a foreign key constraint, and every other column named <something>_ID that points to a
// row of this database (BOOKING_ID, ROOM_ID, PROPERTY_ID, USER_ID, ...). Ids of outside systems are left where they are:
// channel / Channex ids, device ids (IoT), socket and chat ids.
// After them: ENCODED_BY, EDITED_BY, TRANSFERRED_BY, RECEIVED_BY (who made / changed / moved / received the row).
// The <something>_ID columns keep their order among themselves. A table without a single-column primary key is left alone.
//
// Each move is ALGORITHM=INSTANT (MariaDB 10.4+): the table is not copied, so it is quick on a big table too. A table the
// server cannot change in place is skipped with a warning, and startup goes on. Safe to run again: a table already in order
// is not touched.
const { queryDatabasePromise } = require('../config/database');

const WHO = /^(ENCODED|EDITED|TRANSFERRED|RECEIVED)_BY$/i;
// ids of outside systems (Channex / channel, IoT devices, sockets, chats, sessions) and columns kept aside by a cleanup (_old_)
const OUTSIDE_IDS = /^_old_|^CHANNEX|^CHANNEL_|DEVICE|SOCKET|CHAT|SESSION/i;

// the column's definition as the server prints it (SHOW CREATE TABLE), so MODIFY keeps it exactly
function columnDefinitions(createSql) {
  const defs = {};
  for (const line of createSql.split('\n')) {
    const m = /^\s*`([^`]+)`\s+(.*?),?\s*$/.exec(line);
    if (m) defs[m[1]] = line.trim().replace(/,$/, '');
  }
  return defs;
}

async function runReferenceColumnOrder() {
  const cols = await queryDatabasePromise(`
    SELECT c.TABLE_NAME, c.COLUMN_NAME, c.ORDINAL_POSITION, c.COLUMN_KEY
      FROM information_schema.COLUMNS c
      JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
     WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME NOT LIKE '\\_old\\_%'
     ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`);
  const fkRows = await queryDatabasePromise(`
    SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`);
  const hasFk = new Set(fkRows.map((r) => `${r.TABLE_NAME}.${r.COLUMN_NAME}`));

  const tables = new Map();
  for (const c of cols) {
    if (!tables.has(c.TABLE_NAME)) tables.set(c.TABLE_NAME, []);
    tables.get(c.TABLE_NAME).push(c);
  }

  let moved = 0;
  for (const [table, list] of tables) {
    const pk = list.filter((c) => c.COLUMN_KEY === 'PRI');
    if (pk.length !== 1) continue;
    const id = pk[0].COLUMN_NAME;
    const idRefs = list.filter((c) => c.COLUMN_NAME !== id && !WHO.test(c.COLUMN_NAME) && (
      !/^_old_/i.test(c.COLUMN_NAME) && (hasFk.has(`${table}.${c.COLUMN_NAME}`) || (/_ID$/i.test(c.COLUMN_NAME) && !OUTSIDE_IDS.test(c.COLUMN_NAME)))));
    // then who made / changed / moved / received it (RECEIVED_BY is the name typed on a receipt, kept with the others)
    const whoRefs = ['ENCODED_BY', 'EDITED_BY', 'TRANSFERRED_BY', 'RECEIVED_BY']
      .map((name) => list.find((c) => c.COLUMN_NAME.toUpperCase() === name))
      .filter(Boolean);
    const refs = [...idRefs, ...whoRefs];
    if (!refs.length) continue;

    // wanted: id, the references (in their present order), then everything else
    const current = list.map((c) => c.COLUMN_NAME);
    const refNames = refs.map((c) => c.COLUMN_NAME);
    // the id keeps its place (usually first); references follow it
    const idAt = current.indexOf(id);
    const head = current.slice(0, idAt).filter((n) => !refNames.includes(n));
    const target = [...head, id, ...refNames, ...current.filter((n) => n !== id && !refNames.includes(n) && !head.includes(n))];
    if (target.join(',') === current.join(',')) continue;

    const [create] = await queryDatabasePromise(`SHOW CREATE TABLE \`${table}\``);
    const defs = columnDefinitions(create['Create Table']);
    const clauses = [];
    let after = id;
    for (const name of refNames) {
      if (!defs[name]) { clauses.length = 0; break; }
      clauses.push(`MODIFY COLUMN ${defs[name]} AFTER \`${after}\``);
      after = name;
    }
    if (!clauses.length) continue;
    try {
      await queryDatabasePromise(`ALTER TABLE \`${table}\` ${clauses.join(', ')}, ALGORITHM=INSTANT`);
      moved += 1;
      console.log(`✅ ${table}: ${refNames.join(', ')} now right after ${id}`);
    } catch (error) {
      console.warn(`⚠️ ${table}: reference columns not moved (${error.message})`);
    }
  }
  if (moved) console.log(`✅ Reference columns moved after the id in ${moved} table(s)`);
}

module.exports = { runReferenceColumnOrder };
