// The Analytics page's data (views/telegram/analytics.ejs): one call per period shown.
//   GET /telegram/analytics/data?from=&to=&prevFrom=&prevTo=[&roomsFrom=&roomsTo=][&all=1]   (yyyy-mm-dd)
// from..to is the period shown, prevFrom..prevTo the one before (the cards compare with it). Sales and expenses cover
// prevFrom..to; bookings cover prevFrom..to (occupancy, ADR and RevPAR against the period before), the next 7 nights and
// roomsFrom..roomsTo when sent, plus every bill still owed; cancellations cover the period.
// All properties: each property comes with its own rooms (its occupancy). roomTypes: the rooms that can be sold of each
// room type (the page also takes it as the sign that this server sends the above).
// &all=1 (Analytics of All properties): the same figures for every property this account may see, put together; each
// room is shown with its property's initials (CC 418) so rooms of different properties never mix.
const analyticsModel = require('../models/analyticsModel');
const PropertyModel = require('../models/propertyModel');
const OverviewModel = require('../models/overviewModel');   // logoOf: a property's logo, as the All properties cards show it

const isDateKey = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(String(v)));
const MAX_DAYS = 800; // a year and the year before, with room to spare

function addDays(key, n) {
  const d = new Date(key + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return analyticsModel.ymd(d);
}

// One property's figures for the period.
async function figuresOf(propertyId, w) {
  const [sales, expenses, booked, cancellations, rooms] = await Promise.all([
    analyticsModel.sales(w.prevFrom, w.to, propertyId),
    analyticsModel.expenses(w.prevFrom, w.to, propertyId),
    analyticsModel.bookings(w.first, w.last, propertyId),
    analyticsModel.cancellations(w.from, w.to, propertyId),
    analyticsModel.rooms(propertyId)
  ]);
  return { sales, expenses, bookings: booked.bookings, unpaid: booked.unpaid, cancellations, rooms: rooms.total, closedRooms: rooms.closed, roomTypes: rooms.types || {} };
}

// A property's initials for its rooms (MAIN STAY HOTEL -> MS, CLARK CENTRAL HOTEL -> CC, POOL VILLA -> PV).
function tagOf(p) {
  const words = String(p.DISPLAY_NAME || p.NAME || '').toUpperCase().split(/[^A-Z0-9]+/).filter((x) => x && x !== 'HOTEL');
  return words.map((x) => x[0]).join('') || String(p.CODE || '').toUpperCase();
}

const AnalyticsController = {
  data: async (req, res) => {
    try {
      const { from, to, prevFrom, prevTo, roomsFrom, roomsTo } = req.query;
      if (![from, to, prevFrom, prevTo].every(isDateKey) || from > to || prevFrom > prevTo || prevFrom > from) {
        return res.status(400).json({ success: false, message: 'Pick a valid period.' });
      }
      const hasRooms = roomsFrom !== undefined || roomsTo !== undefined;
      if (hasRooms && (!isDateKey(roomsFrom) || !isDateKey(roomsTo) || roomsFrom > roomsTo)) {
        return res.status(400).json({ success: false, message: 'Pick a valid period.' });
      }
      const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
      if (days(prevFrom, to) > MAX_DAYS || (hasRooms && days(roomsFrom, roomsTo) > MAX_DAYS)) {
        return res.status(400).json({ success: false, message: 'The period is too long.' });
      }
      const today = analyticsModel.ymd(new Date());
      const ahead = addDays(today, 7);
      const first = [prevFrom, from, today].concat(hasRooms ? [roomsFrom] : []).sort()[0];
      const last = [to, ahead].concat(hasRooms ? [roomsTo] : []).sort().pop();

      const w = { from, to, prevFrom, first, last };

      if (String(req.query.all || '') !== '1') {
        return res.json({ success: true, today, ...(await figuresOf(req.propertyId, w)) });
      }
      // every property of this account (the same list as the All properties page)
      const properties = (await PropertyModel.getAllActive()).filter((p) => !req.allowedPropertyIds || req.allowedPropertyIds.includes(p.IDNo));
      const parts = await Promise.all(properties.map((p) => figuresOf(p.IDNo, w)));
      const out = { success: true, today, sales: [], expenses: [], bookings: [], unpaid: [], cancellations: [], rooms: 0, closedRooms: [], roomTypes: {} };
      parts.forEach((f, i) => {
        const p = properties[i], tag = tagOf(p);
        const mark = (x) => Object.assign(x, { property: p.CODE, room: x.room ? tag + ' ' + x.room : x.room });
        ['sales', 'expenses', 'bookings', 'unpaid', 'cancellations'].forEach((k) => { out[k] = out[k].concat(f[k].map(mark)); });
        out.rooms += f.rooms;
        out.closedRooms = out.closedRooms.concat(f.closedRooms.map((r) => tag + ' ' + r));
        Object.keys(f.roomTypes).forEach((k) => { out.roomTypes[k] = (out.roomTypes[k] || 0) + f.roomTypes[k]; });
      });
      out.unpaid.sort((a, b) => b.balance - a.balance);
      // each property's own rooms (a property picked on the page: its occupancy, ADR and RevPAR alone)
      out.properties = properties.map((p, i) => ({
        code: p.CODE, name: p.DISPLAY_NAME || p.NAME, tag: tagOf(p), color: p.COLOR || '', logo: OverviewModel.logoOf(p.CODE),
        rooms: parts[i].rooms, closedRooms: parts[i].closedRooms.map((r) => tagOf(p) + ' ' + r), roomTypes: parts[i].roomTypes
      }));
      res.json(out);
    } catch (err) {
      console.error('Error loading analytics:', err);
      res.status(500).json({ success: false, message: 'Failed to load the analytics' });
    }
  }
};

module.exports = AnalyticsController;
