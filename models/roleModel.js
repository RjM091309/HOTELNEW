const { queryDatabasePromise } = require('../config/database');

// The roles an account can have (user_info.PERMISSIONS). They are kept in pms_roles, which pms-v3 creates and seeds with
// these numbers, and where its Control Panel > Roles adds, renames and retires them. When that table can't be read
// (pms-v3 never ran on this database) the built-in list below is used. 1 = Admin everywhere.
const BUILT_IN = [
  [1, 'Admin'],
  [2, 'Frontdesk'],
  [3, 'Manager'],
  [4, 'Housekeeping'],
  [5, 'GuestRoom'],
  [6, 'GuestApp'],
  [7, 'DriverApp'],
  [8, 'SalesRoom'],
  [9, 'Guest Room Controller'],
];

/** Every role by number: { id, name, active }. */
async function listRoles() {
  try {
    const rows = await queryDatabasePromise('SELECT id, name, is_active FROM pms_roles ORDER BY id');
    if (rows && rows.length) return rows.map((r) => ({ id: Number(r.id), name: String(r.name), active: Number(r.is_active) === 1 }));
  } catch (e) {
    /* no pms_roles here: the built-in list */
  }
  return BUILT_IN.map(([id, name]) => ({ id, name, active: true }));
}

/** { "1": "Admin", ... } for showing a role's name (retired ones too). */
function namesOf(roles) {
  const out = {};
  roles.forEach((r) => { out[String(r.id)] = r.name; });
  return out;
}

/** JSON for a <script> block: "<" escaped so a name can't close the tag. */
function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

module.exports = { listRoles, namesOf, scriptJson, BUILT_IN };
