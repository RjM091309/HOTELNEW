// ========================================
// ACTIVITY LOGGER (request-aware helper)
// ========================================
// Thin wrapper around ActivityLogModel that pulls the "who / where / how"
// context out of an Express request (user from JWT, IP, user-agent, endpoint)
// so controllers only have to describe the "what".

const ActivityLogModel = require('../models/activityLogModel');

const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;
const IP_SHAPE = /^[0-9a-fA-F:.]{2,45}$/;

// The address the request really came from. X-Forwarded-For is NOT trusted: its first entry is whatever the client
// wrote (nginx only appends). Behind our nginx (the request reaches the app from this machine) X-Real-IP is nginx's
// own $remote_addr, so it is used then; otherwise the socket's address.
function clientIp(req) {
  if (!req) return null;
  const sock = String((req.socket && req.socket.remoteAddress) || (req.connection && req.connection.remoteAddress) || '');
  let ip = sock;
  const real = String((req.headers && req.headers['x-real-ip']) || '').trim();
  if (LOOPBACK.test(sock) && real && IP_SHAPE.test(real)) ip = real;
  ip = ip.replace(/^::ffff:/, '');
  return ip || null;
}

// Extract audit context from a request. Safe on a missing/partial req.
function getRequestMeta(req) {
  if (!req) return {};

  const user = req.user || {};
  const ip = clientIp(req);

  return {
    userId: user.userId || user.IDNo || null,
    userName: user.FULLNAME || user.USERNAME || null,
    ipAddress: ip,
    userAgent: (req.get && req.get('User-Agent')) || (req.headers && req.headers['user-agent']) || null,
    endpoint: req.originalUrl || req.url || null,
    httpMethod: req.method || null
  };
}

/**
 * Write an audit-trail entry, merging request context with the given entry.
 * Always resolves (never rejects) so it is safe to `await` or fire-and-forget.
 */
async function logActivity(req, entry = {}) {
  // the row belongs to the property the person is working in (a booking's own property still wins, see the model)
  return ActivityLogModel.log({ ...getRequestMeta(req), propertyId: (req && req.propertyId) || null, ...entry });
}

/**
 * Returns a pre-bound logger for a given module so a controller can just call
 * `const audit = moduleLogger(req, 'calendar');  audit({ action, ... })`.
 */
function moduleLogger(req, moduleName) {
  return (entry = {}) => logActivity(req, { module: moduleName, ...entry });
}

module.exports = { logActivity, moduleLogger, getRequestMeta, clientIp };
