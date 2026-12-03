// Room categories of a property for the Room Checker. King Bedroom and Queen Bedroom are the two standard ones; every other category
// (the VIP ones of Clark Central: "1 Queen VIP", "2 King VIP"...) is shown next to them with a short label.
const db = require('../config/database');

// "1 Queen VIP" -> "QV", "2 King VIP" -> "KV", "Suite" -> "S" (the bed count in the name is left out)
function shortLabel(name) {
  return String(name || '').trim().split(/\s+/).filter((w) => !/^\d+$/.test(w)).map((w) => w.charAt(0).toUpperCase()).join('');
}

// Every bookable category of the property that is NOT the standard King / Queen one: [{ id, name, short }]
async function extraCategories(propertyId, kingTypeId, queenTypeId) {
  const rows = await db.queryDatabasePromise(
    `SELECT rt.IDNo AS id, rt.NAME AS name,
            (SELECT r2.ROOM_BED FROM room r2 WHERE r2.ROOM_TYPE_ID = rt.IDNo AND r2.ACTIVE = 1 LIMIT 1) AS bed
       FROM room_type rt
      WHERE rt.ACTIVE = 1 ${propertyId ? 'AND rt.PROPERTY_ID = ?' : ''}
        AND EXISTS (SELECT 1 FROM room r WHERE r.ROOM_TYPE_ID = rt.IDNo AND r.ACTIVE = 1 AND r.ROOM_STATUS NOT IN (3, 5))
      ORDER BY rt.IDNo`, propertyId ? [propertyId] : []);
  return rows.filter((t) => String(t.id) !== String(kingTypeId) && String(t.id) !== String(queenTypeId))
    .map((t) => ({ id: t.id, name: t.name, short: shortLabel(t.name), bed: Number(t.bed) || 0 }));
}

module.exports = { shortLabel, extraCategories };
