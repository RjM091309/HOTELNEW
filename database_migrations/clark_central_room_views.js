// Clark Central: the rooms at the front of the building are Condo View, the rooms at the back Mountain View (the same
// front / back as the Dashboard's building, public/js/dashboard/building3d.js). Runs from runStartupMigrations, so
// git pull + pm2 restart is enough on the server. One time only (startup_once): a view changed later in Rooms stays.
//
//   node database_migrations/clark_central_room_views.js   (sets them again by hand)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { queryDatabasePromise: q } = require('../config/database');

const NAME = 'clark_central_room_views';
const CONDO = 1, MOUNTAIN = 2;   // room.ROOM_VIEW, as in the Rooms menu
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
// floors 4-7: x01-x11 are in front, x12-x22 behind; the 11th floor: 1101-1106 in front, 1107-1117 behind
const FRONT = [4, 5, 6, 7].flatMap((floor) => range(floor * 100 + 1, floor * 100 + 11)).concat(range(1101, 1106));
const BACK = [4, 5, 6, 7].flatMap((floor) => range(floor * 100 + 12, floor * 100 + 22)).concat(range(1107, 1117));

async function alreadyDone() {
  await q(`CREATE TABLE IF NOT EXISTS startup_once (
    NAME VARCHAR(100) NOT NULL PRIMARY KEY,
    RAN_AT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    NOTE VARCHAR(1000) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  return (await q('SELECT 1 FROM startup_once WHERE NAME = ?', [NAME])).length > 0;
}

// again = true: set them even if this already ran (the command above)
async function run({ again = false } = {}) {
  const [property] = await q("SELECT IDNo FROM property WHERE CODE = 'clark_central'");
  if (!property) return null;
  if (await alreadyDone() && !again) return null;
  const rooms = await q('SELECT IDNo, ROOM_NUMBER, ROOM_VIEW FROM room WHERE PROPERTY_ID = ? AND ACTIVE = 1', [property.IDNo]);
  if (!rooms.length) return null;   // no rooms yet: tried again at the next start
  const result = { condo: 0, mountain: 0, unchanged: 0, missing: [] };
  for (const [numbers, view, key] of [[FRONT, CONDO, 'condo'], [BACK, MOUNTAIN, 'mountain']]) {
    const found = rooms.filter((r) => numbers.includes(Number(r.ROOM_NUMBER)));
    const change = found.filter((r) => Number(r.ROOM_VIEW) !== view);
    if (change.length) await q('UPDATE room SET ROOM_VIEW = ?, EDITED_DT = NOW() WHERE IDNo IN (?)', [view, change.map((r) => r.IDNo)]);
    result[key] = change.length;
    result.unchanged += found.length - change.length;
    result.missing.push(...numbers.filter((no) => !found.some((r) => Number(r.ROOM_NUMBER) === no)));
  }
  const note = `Condo View (front): ${result.condo} | Mountain View (back): ${result.mountain} | already right: ${result.unchanged} | not in the room list: ${result.missing.join(', ') || '-'}`;
  await q('REPLACE INTO startup_once (NAME, NOTE) VALUES (?, ?)', [NAME, note.slice(0, 1000)]);
  console.log(`✅ Clark Central room views set - ${note}`);
  return result;
}

module.exports = { run, FRONT, BACK };

if (require.main === module) {
  run({ again: true })
    .then((result) => { if (!result) console.log('Nothing to do: no Clark Central property or rooms in this database.'); setTimeout(() => process.exit(0), 100); })
    .catch((e) => { console.error('❌ Clark Central room views failed:', e.message); setTimeout(() => process.exit(1), 100); });
}
