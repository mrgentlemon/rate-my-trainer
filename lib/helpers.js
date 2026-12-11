'use strict';
const crypto = require('node:crypto');

function slugify(str) {
  return String(str)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function trainerSlug(t) {
  return slugify(`${t.first_name} ${t.last_name} ${t.city}`) || 'trainer';
}

function trainerUrl(t) {
  return `/trainer/${t.id}/${trainerSlug(t)}`;
}

// Colour band for a 1–5 score.
function ratingClass(score) {
  if (score === null || score === undefined) return 'none';
  if (score >= 4) return 'good';
  if (score >= 3) return 'ok';
  return 'bad';
}

function fmtScore(score) {
  if (score === null || score === undefined) return 'N/A';
  return Number(score).toFixed(1);
}

function fmtDate(sqlDate) {
  if (!sqlDate) return '';
  let s = String(sqlDate);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += ' 00:00:00';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function likeParam(s) {
  return '%' + String(s).replace(/[\\%_]/g, (m) => '\\' + m) + '%';
}

function toInt(v, min, max) {
  const n = Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function str(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}

function multiline(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

function asArray(v) {
  if (v === undefined || v === null || v === '') return [];
  return Array.isArray(v) ? v : [v];
}

function hashIp(ip) {
  const secret = process.env.SECRET || 'rate-my-trainer-default-secret';
  return crypto.createHmac('sha256', secret).update(String(ip || '')).digest('hex');
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Simple in-memory sliding-window rate limiter.
function makeLimiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, times] of hits) {
      const kept = times.filter((t) => t > cutoff);
      if (kept.length) hits.set(key, kept);
      else hits.delete(key);
    }
  }, 10 * 60 * 1000).unref();

  return function allow(key) {
    const now = Date.now();
    const times = (hits.get(key) || []).filter((t) => t > now - windowMs);
    if (times.length >= max) {
      hits.set(key, times);
      return false;
    }
    times.push(now);
    hits.set(key, times);
    return true;
  };
}

function xmlEscape(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

module.exports = {
  slugify,
  trainerSlug,
  trainerUrl,
  ratingClass,
  fmtScore,
  fmtDate,
  likeParam,
  toInt,
  str,
  multiline,
  asArray,
  hashIp,
  safeEqual,
  makeLimiter,
  xmlEscape,
};
