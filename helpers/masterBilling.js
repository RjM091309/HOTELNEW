// Master Billing (group_booking.BILLING_TYPE = 1): every charge of the group settles on the MAIN booking
// (the first room), so paying the main room pays the whole group. A room's own services stay on its own
// booking (so they can be listed / removed room by room); the main room's bill just includes them.
const { queryDatabasePromise } = require('../config/database');

/**
 * If `bookingId` is the MAIN booking of a Master-Billing group, returns the group's other (not cancelled)
 * rooms: { isMain: true, mates: [{ id, roomNo }] }. Otherwise { isMain: false, mates: [] }.
 * "Main" = group_booking.MAIN_BOOKING_ID (written when the group is made); for a group without it, the lowest booking id.
 */
async function getMasterGroupMates(bookingId) {
  const none = { isMain: false, mates: [] };
  if (!bookingId) return none;
  const rows = await queryDatabasePromise(
    `SELECT b.GROUP_BOOKING_ID AS g, gb.BILLING_TYPE AS bt, gb.MAIN_BOOKING_ID AS mainId
       FROM booking b LEFT JOIN group_booking gb ON gb.IDNo = b.GROUP_BOOKING_ID
      WHERE b.IDNo = ? AND b.ACTIVE = 1 LIMIT 1`,
    [bookingId]
  );
  const g = rows[0];
  if (!g || !g.g || parseInt(g.bt, 10) !== 1) return none;
  const group = await queryDatabasePromise(
    `SELECT b.IDNo AS id, r.ROOM_NUMBER AS roomNo, COALESCE(b.IS_CANCELLED, 0) AS cancelled
       FROM booking b LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.GROUP_BOOKING_ID = ? AND b.ACTIVE = 1 ORDER BY b.IDNo`,
    [g.g]
  );
  if (!group.length) return none;
  const mainRow = group.find((x) => parseInt(x.id, 10) === parseInt(g.mainId, 10)) || group[0];
  const others = group.filter((x) => x !== mainRow);
  const main = { id: mainRow.id, roomNo: mainRow.roomNo };
  const mates = others.filter((x) => !x.cancelled).map((x) => ({ id: x.id, roomNo: x.roomNo }));
  if (parseInt(mainRow.id, 10) !== parseInt(bookingId, 10)) return { isMain: false, mates: [], isMateOfMaster: true, groupId: g.g, main };
  // allMates: cancelled rooms too - money paid on them is still held on the group's bill (less what was refunded)
  const allMates = others.map((x) => ({ id: x.id, roomNo: x.roomNo }));
  return { isMain: true, mates, allMates, groupId: g.g, main };
}

module.exports = { getMasterGroupMates };
