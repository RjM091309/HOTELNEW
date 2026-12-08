// The MAIN room of a group booking, the same everywhere: group_booking.MAIN_BOOKING_ID (written when the group is made,
// database_migrations/groupReferences.js) while that booking is still active; otherwise the lowest active booking id of the
// group (the rule used before the column existed).
const { queryDatabasePromise } = require('../config/database');

// SQL for the main booking id of the group `groupExpr` (a column or expression of the outer query, e.g. 'b.GROUP_BOOKING_ID').
// Its own aliases (gm_, bm_, bx_) do not clash with the outer query's.
function MAIN_OF(groupExpr) {
  return `COALESCE(
    (SELECT gm_.MAIN_BOOKING_ID FROM group_booking gm_ JOIN booking bm_ ON bm_.IDNo = gm_.MAIN_BOOKING_ID AND bm_.ACTIVE = 1
      WHERE gm_.IDNo = ${groupExpr}),
    (SELECT MIN(bx_.IDNo) FROM booking bx_ WHERE bx_.GROUP_BOOKING_ID = ${groupExpr} AND bx_.ACTIVE = 1))`;
}

// ORDER BY that lists the group's main booking first, then by id (for a query on `booking`; `alias` = its alias or name)
function MAIN_FIRST(alias = 'booking') {
  return `(${alias}.IDNo <> COALESCE(${MAIN_OF(`${alias}.GROUP_BOOKING_ID`)}, 0)), ${alias}.IDNo`;
}

// The main booking id of a group, or null. conn: a callback connection inside a transaction (optional).
async function mainBookingIdOf(groupId, conn = null) {
  if (!groupId) return null;
  const rows = await queryDatabasePromise(`SELECT ${MAIN_OF('q_.gid')} AS mainId FROM (SELECT ? AS gid) q_`, [groupId], conn);
  return rows[0] && rows[0].mainId ? Number(rows[0].mainId) : null;
}

module.exports = { MAIN_OF, MAIN_FIRST, mainBookingIdOf };
