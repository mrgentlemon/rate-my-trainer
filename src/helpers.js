import crypto from 'node:crypto';

export function slugify(str) {
  return String(str)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function trainerSlug(t) {
  return slugify(`${t.first_name} ${t.last_name} ${t.city}`) || 'trainer';
}

export function trainerUrl(t) {
  return `/trainer/${t.id}/${trainerSlug(t)}`;
}

// Colour band for a 1–5 score.
export function ratingClass(score) {
  if (score === null || score === undefined) return 'none';
  if (score >= 4) return 'good';
  if (score >= 3) return 'ok';
  return 'bad';
}

export function fmtScore(score) {
  if (score === null || score === undefined) return 'N/A';
  return Number(score).toFixed(1);
}

export function fmtDate(sqlDate) {
  if (!sqlDate) return '';
  let s = String(sqlDate);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += ' 00:00:00';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function likeParam(s) {
  return '%' + String(s).replace(/[\\%_]/g, (m) => '\\' + m) + '%';
}

export function toInt(v, min, max) {
  const n = Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function str(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}

export function multiline(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

export function asArray(v) {
  if (v === undefined || v === null || v === '') return [];
  return Array.isArray(v) ? v : [v];
}

export function hmac(secret, value) {
  return crypto.createHmac('sha256', String(secret)).update(String(value)).digest('hex');
}

export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function xmlEscape(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

export function htmlEscape(s) {
  if (s === undefined || s === null) return '';
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;' })[c]);
}
