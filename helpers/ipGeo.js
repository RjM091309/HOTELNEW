// Country / city of an IP address, for the Activity Log.
//
// Looked up at ipwho.is (https, no key) only the first time an address is seen; the answer is kept in the
// ip_geo_cache table (and in memory) and asked again after REFRESH_DAYS. Private / local addresses are never sent
// out: they are "Local network". A failed lookup is not an error: the log row just has no country (asked again
// after RETRY_MINUTES).
//
// lookup(ip) never throws and resolves to { country, countryCode, city } or null.

const https = require('https');
const { queryDatabasePromise } = require('../config/database');

const REFRESH_DAYS = 30;
const RETRY_MINUTES = 30;
const TIMEOUT_MS = 3000;
const LOCAL = { country: 'Local network', countryCode: 'LAN', city: null };

const memory = new Map();       // ip -> { geo, at }
const inFlight = new Map();     // ip -> Promise (one request per address at a time)
const failedAt = new Map();     // ip -> ms of the last failed lookup

function isPrivate(ip) {
  const s = String(ip || '').toLowerCase();
  if (!s) return true;
  if (s === '::1' || s.startsWith('fe80:') || s.startsWith('fc') || s.startsWith('fd')) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(s);
  if (!m) return false;
  const a = Number(m[1]); const b = Number(m[2]);
  return a === 10 || a === 127 || a === 0
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 169 && b === 254)
    || (a === 100 && b >= 64 && b <= 127);   // carrier-grade NAT
}

function isIp(ip) {
  const s = String(ip || '');
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || (/^[0-9a-fA-F:]{2,45}$/.test(s) && s.includes(':'));
}

function fetchRemote(ip) {
  return new Promise((resolve) => {
    const req = https.get(
      { host: 'ipwho.is', path: '/' + encodeURIComponent(ip) + '?fields=success,country,country_code,city', timeout: TIMEOUT_MS },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { if (body.length < 20000) body += c; });
        res.on('end', () => {
          try {
            const j = JSON.parse(body);
            if (j && j.success && j.country) {
              resolve({ country: String(j.country).slice(0, 80), countryCode: String(j.country_code || '').slice(0, 8), city: j.city ? String(j.city).slice(0, 120) : null });
            } else resolve(null);
          } catch (e) { resolve(null); }
        });
      }
    );
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function fromDb(ip) {
  try {
    const rows = await queryDatabasePromise(
      'SELECT COUNTRY, COUNTRY_CODE, CITY, LOOKED_UP_AT FROM ip_geo_cache WHERE IP = ? LIMIT 1', [ip]);
    if (!rows || !rows[0]) return null;
    const age = Date.now() - new Date(rows[0].LOOKED_UP_AT).getTime();
    if (!(age < REFRESH_DAYS * 86400000)) return null;
    return { country: rows[0].COUNTRY, countryCode: rows[0].COUNTRY_CODE, city: rows[0].CITY };
  } catch (e) { return null; }   // table not there yet: just ask
}

async function saveDb(ip, geo) {
  try {
    await queryDatabasePromise(
      `INSERT INTO ip_geo_cache (IP, COUNTRY, COUNTRY_CODE, CITY, LOOKED_UP_AT) VALUES (?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE COUNTRY = VALUES(COUNTRY), COUNTRY_CODE = VALUES(COUNTRY_CODE), CITY = VALUES(CITY), LOOKED_UP_AT = NOW()`,
      [ip, geo.country, geo.countryCode, geo.city]);
  } catch (e) { /* kept in memory anyway */ }
}

async function lookup(ip) {
  try {
    if (!ip) return null;
    ip = String(ip).trim();
    if (isPrivate(ip)) return LOCAL;
    if (!isIp(ip)) return null;

    const hit = memory.get(ip);
    if (hit && Date.now() - hit.at < REFRESH_DAYS * 86400000) return hit.geo;
    if (inFlight.has(ip)) return inFlight.get(ip);

    const p = (async () => {
      let geo = await fromDb(ip);
      if (!geo) {
        const last = failedAt.get(ip);
        if (last && Date.now() - last < RETRY_MINUTES * 60000) return null;
        geo = await fetchRemote(ip);
        if (!geo) { failedAt.set(ip, Date.now()); return null; }
        failedAt.delete(ip);
        await saveDb(ip, geo);
      }
      if (memory.size > 5000) memory.clear();
      memory.set(ip, { geo, at: Date.now() });
      return geo;
    })().finally(() => inFlight.delete(ip));

    inFlight.set(ip, p);
    return await p;
  } catch (e) {
    return null;
  }
}

module.exports = { lookup, isPrivate };
