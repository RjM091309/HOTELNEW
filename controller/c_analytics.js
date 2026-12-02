// The Analytics page's data (views/telegram/analytics.ejs): one call per period shown.
//   GET /telegram/analytics/data?from=&to=&prevFrom=&prevTo=[&roomsFrom=&roomsTo=]   (yyyy-mm-dd)
// from..to is the period shown, prevFrom..prevTo the one before (the cards compare with it). Sales and expenses cover
// prevFrom..to; bookings cover the period, the next 7 nights (tonight, the week ahead) and roomsFrom..roomsTo (the Room
// Revenue card's own week / month / year), plus every bill still owed; cancellations cover the period.
const analyticsModel = require('../models/analyticsModel');

const isDateKey = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(String(v)));
const MAX_DAYS = 800; // a year and the year before, with room to spare

function addDays(key, n) {
  const d = new Date(key + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return analyticsModel.ymd(d);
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
      const propertyId = req.propertyId;
      const today = analyticsModel.ymd(new Date());
      const ahead = addDays(today, 7);
      const first = [from, today].concat(hasRooms ? [roomsFrom] : []).sort()[0];
      const last = [to, ahead].concat(hasRooms ? [roomsTo] : []).sort().pop();

      const [sales, expenses, booked, cancellations, rooms] = await Promise.all([
        analyticsModel.sales(prevFrom, to, propertyId),
        analyticsModel.expenses(prevFrom, to, propertyId),
        analyticsModel.bookings(first, last, propertyId),
        analyticsModel.cancellations(from, to, propertyId),
        analyticsModel.rooms(propertyId)
      ]);
      res.json({
        success: true, today, sales, expenses, bookings: booked.bookings, unpaid: booked.unpaid, cancellations,
        rooms: rooms.total, closedRooms: rooms.closed
      });
    } catch (err) {
      console.error('Error loading analytics:', err);
      res.status(500).json({ success: false, message: 'Failed to load the analytics' });
    }
  }
};

module.exports = AnalyticsController;
