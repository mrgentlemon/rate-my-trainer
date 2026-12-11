'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');

const db = require('./lib/db');
const C = require('./lib/constants');
const H = require('./lib/helpers');
const GUIDES = require('./lib/guides');

// ---------- Config ----------
const PORT = Number(process.env.PORT) || 3000;
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const SITE_NAME = process.env.SITE_NAME || 'Rate My Trainer';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || '';
const MODERATE_REVIEWS = process.env.MODERATE_REVIEWS === 'true';
const ADSENSE_CLIENT = /^ca-pub-\d{10,20}$/.test(process.env.ADSENSE_CLIENT || '') ? process.env.ADSENSE_CLIENT : '';
const AD_SLOTS = {
  top: process.env.ADSENSE_SLOT_TOP || '',
  inline: process.env.ADSENSE_SLOT_INLINE || '',
  sidebar: process.env.ADSENSE_SLOT_SIDEBAR || '',
};
const COOKIE_NOTICE = process.env.COOKIE_NOTICE !== 'false';
const ADMIN_CSRF = crypto.randomBytes(24).toString('hex');

if (!process.env.SECRET) {
  console.warn('[warn] SECRET is not set. Set it in .env before going live.');
}
if (/localhost|127\.0\.0\.1/.test(SITE_URL)) {
  console.warn(`[warn] SITE_URL is ${SITE_URL}. Set it to your real domain in .env before going live, or Google will see localhost links.`);
}
if (process.env.ADSENSE_CLIENT && !ADSENSE_CLIENT) {
  console.warn('[warn] ADSENSE_CLIENT should look like ca-pub-1234567890123456. Ads are off.');
}

// ---------- App ----------
const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

Object.assign(app.locals, {
  SITE_NAME,
  SITE_URL,
  CONTACT_EMAIL,
  adsenseClient: ADSENSE_CLIENT,
  adSlots: AD_SLOTS,
  cookieNotice: COOKIE_NOTICE,
  C,
  ratingClass: H.ratingClass,
  fmtScore: H.fmtScore,
  fmtDate: H.fmtDate,
  trainerUrl: H.trainerUrl,
  year: new Date().getFullYear(),
});

app.use((req, res, next) => {
  res.locals.path = req.path;
  res.locals.canonical = SITE_URL + (req.path === '/' ? '/' : req.path.replace(/\/+$/, ''));
  res.locals.noindex = false;
  res.locals.showAds = false; // Only turned on for pages with real content.
  res.locals.headerSearch = true;
  next();
});

// ---------- Queries ----------
const TRAINER_SUMMARY = `
  SELECT t.*,
         COUNT(r.id)                          AS review_count,
         ROUND(AVG(r.overall), 1)             AS avg_overall,
         ROUND(AVG(r.knowledge), 1)           AS avg_knowledge,
         ROUND(AVG(r.intensity), 1)           AS avg_intensity,
         ROUND(100.0 * AVG(r.would_train_again)) AS wta_pct
  FROM trainers t
  LEFT JOIN reviews r ON r.trainer_id = t.id AND r.status = 'visible'
`;

const q = {
  stats: db.prepare(`
    SELECT (SELECT COUNT(*) FROM trainers WHERE status = 'active') AS trainers,
           (SELECT COUNT(*) FROM reviews  WHERE status = 'visible') AS reviews`),
  topRated: db.prepare(`${TRAINER_SUMMARY}
    WHERE t.status = 'active' GROUP BY t.id HAVING review_count >= 1
    ORDER BY avg_overall DESC, review_count DESC LIMIT 6`),
  recentReviews: db.prepare(`
    SELECT r.*, t.first_name, t.last_name, t.city, t.region, t.gym
    FROM reviews r JOIN trainers t ON t.id = r.trainer_id
    WHERE r.status = 'visible' AND t.status = 'active'
    ORDER BY r.id DESC LIMIT 6`),
  trainerById: db.prepare(`${TRAINER_SUMMARY} WHERE t.id = ? AND t.status = 'active' GROUP BY t.id`),
  trainerExists: db.prepare(`
    SELECT id, first_name, last_name, city FROM trainers
    WHERE status = 'active' AND lower(first_name) = lower(?) AND lower(last_name) = lower(?) AND lower(city) = lower(?)`),
  insertTrainer: db.prepare(`
    INSERT INTO trainers (first_name, last_name, gym, city, region, specialty) VALUES (?, ?, ?, ?, ?, ?)`),
  reviewsFor: db.prepare(`SELECT * FROM reviews WHERE trainer_id = ? AND status = 'visible' ORDER BY id DESC LIMIT 200`),
  recentReviewByIp: db.prepare(`
    SELECT id FROM reviews WHERE trainer_id = ? AND ip_hash = ? AND created_at > datetime('now', '-30 days') LIMIT 1`),
  insertReview: db.prepare(`
    INSERT INTO reviews (trainer_id, overall, knowledge, intensity, would_train_again, format, duration, goal, tags, comment, status, ip_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  reviewById: db.prepare(`SELECT * FROM reviews WHERE id = ?`),
  insertReport: db.prepare(`INSERT INTO reports (review_id, reason, details) VALUES (?, ?, ?)`),
  openReportCount: db.prepare(`SELECT COUNT(*) AS n FROM reports WHERE review_id = ? AND resolved = 0`),
  setReviewStatus: db.prepare(`UPDATE reviews SET status = ? WHERE id = ?`),
  insertMessage: db.prepare(`INSERT INTO messages (name, email, topic, body) VALUES (?, ?, ?, ?)`),
  sitemapTrainers: db.prepare(`
    SELECT t.id, t.first_name, t.last_name, t.city, MAX(r.created_at) AS updated
    FROM trainers t JOIN reviews r ON r.trainer_id = t.id AND r.status = 'visible'
    WHERE t.status = 'active' GROUP BY t.id ORDER BY t.id LIMIT 45000`),
};

// ---------- Rate limits ----------
const limitReview = H.makeLimiter(5, 60 * 60 * 1000);
const limitTrainer = H.makeLimiter(5, 60 * 60 * 1000);
const limitReport = H.makeLimiter(10, 60 * 60 * 1000);
const limitContact = H.makeLimiter(3, 60 * 60 * 1000);

// ---------- Content checks ----------
const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|info|biz|xyz)\b)/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /(\+?\d[\s().-]?){9,}/;
const NAME_RE = /^[\p{L}][\p{L}'’. -]{0,39}$/u;

function commentProblems(text) {
  if (text.length < 40) return 'Please write at least 40 characters so your review is useful to others.';
  if (URL_RE.test(text)) return 'Links and website addresses are not allowed in reviews.';
  if (EMAIL_RE.test(text) || PHONE_RE.test(text)) return 'Please remove email addresses and phone numbers. Reviews cannot include contact details.';
  return null;
}

const FLASH_MESSAGES = {
  'review-posted': 'Thanks! Your review is live.',
  'review-pending': 'Thanks! Your review was received and will appear once a moderator approves it.',
  'trainer-added': 'Trainer added. Be the first to rate them below.',
  'trainer-exists': 'That trainer is already listed. You can rate them here.',
  reported: 'Thanks for the report. Our moderators will take a look.',
};
const flash = (key) => (typeof key === 'string' && Object.hasOwn(FLASH_MESSAGES, key) ? FLASH_MESSAGES[key] : '');

// ---------- Pages ----------
app.get('/', (req, res) => {
  res.locals.showAds = true;
  res.locals.headerSearch = false;
  res.render('index', {
    title: `${SITE_NAME}: Honest Reviews of Personal Trainers`,
    description: 'Find and rate personal trainers near you. Read honest, community-written reviews on knowledge, intensity and results before you book a session.',
    stats: q.stats.get(),
    topRated: q.topRated.all(),
    recent: q.recentReviews.all(),
    guides: GUIDES.slice(0, 3),
  });
});

app.get('/search', (req, res) => {
  const term = H.str(req.query.q, 80);
  const city = H.str(req.query.city, 60);
  const specialty = C.SPECIALTIES.includes(req.query.specialty) ? req.query.specialty : '';
  const sort = ['rating', 'reviews', 'newest', 'name'].includes(req.query.sort) ? req.query.sort : 'rating';
  const page = H.toInt(req.query.page, 1, 1000) || 1;
  const perPage = 20;

  const where = [`t.status = 'active'`];
  const params = [];
  if (term) {
    const like = H.likeParam(term);
    where.push(`(t.first_name || ' ' || t.last_name LIKE ? ESCAPE '\\' OR t.gym LIKE ? ESCAPE '\\' OR t.specialty LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  if (city) {
    const like = H.likeParam(city);
    where.push(`(t.city LIKE ? ESCAPE '\\' OR t.region LIKE ? ESCAPE '\\')`);
    params.push(like, like);
  }
  if (specialty) {
    where.push('t.specialty = ?');
    params.push(specialty);
  }
  const order = {
    rating: 'avg_overall IS NULL, avg_overall DESC, review_count DESC',
    reviews: 'review_count DESC, avg_overall DESC',
    newest: 't.id DESC',
    name: 't.last_name COLLATE NOCASE, t.first_name COLLATE NOCASE',
  }[sort];

  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS n FROM trainers t WHERE ${whereSql}`).get(...params).n;
  const results = db
    .prepare(`${TRAINER_SUMMARY} WHERE ${whereSql} GROUP BY t.id ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, perPage, (page - 1) * perPage);

  res.locals.showAds = results.length > 0;
  res.locals.noindex = true; // Search result pages should not be indexed.
  res.render('search', {
    title: term || city ? `Trainers matching "${[term, city].filter(Boolean).join(', ')}"` : 'Browse personal trainers',
    description: 'Search personal trainers by name, gym, city or specialty and read honest reviews.',
    term,
    city,
    specialty,
    sort,
    page,
    total,
    pages: Math.max(1, Math.ceil(total / perPage)),
    results,
  });
});

app.get(['/trainer/:id', '/trainer/:id/:slug'], (req, res, next) => {
  const id = H.toInt(req.params.id, 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && q.trainerById.get(id);
  if (!trainer) return next();
  const canonicalPath = H.trainerUrl(trainer);
  if (req.path !== canonicalPath) {
    const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    return res.redirect(301, canonicalPath + qs);
  }

  let reviews = q.reviewsFor.all(id).map((r) => ({ ...r, tagList: r.tags ? r.tags.split('|') : [] }));
  const sort = ['newest', 'highest', 'lowest'].includes(req.query.sort) ? req.query.sort : 'newest';
  if (sort === 'highest') reviews.sort((a, b) => b.overall - a.overall || b.id - a.id);
  if (sort === 'lowest') reviews.sort((a, b) => a.overall - b.overall || b.id - a.id);

  const dist = [0, 0, 0, 0, 0, 0];
  const tagCounts = new Map();
  for (const r of reviews) {
    dist[r.overall] += 1;
    for (const tag of r.tagList) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  const name = `${trainer.first_name} ${trainer.last_name}`;
  res.locals.showAds = reviews.length > 0;
  res.locals.noindex = reviews.length === 0; // Avoid thin, empty pages in search results.
  res.render('trainer', {
    title: `${name}: Personal Trainer in ${trainer.city}${trainer.region ? ', ' + trainer.region : ''}`,
    description: reviews.length
      ? `${name} is rated ${H.fmtScore(trainer.avg_overall)}/5 by ${reviews.length} client${reviews.length === 1 ? '' : 's'}. Read reviews on knowledge, intensity and results.`
      : `Have you trained with ${name} in ${trainer.city}? Be the first to leave a review.`,
    trainer,
    reviews,
    sort,
    dist,
    topTags,
    flash: flash(req.query.msg),
  });
});

// ----- Add a trainer -----
function trainerForm(res, values = {}, errors = []) {
  res.locals.noindex = true;
  res.render('add-trainer', {
    title: 'Add a personal trainer',
    description: 'Add a personal trainer so clients can rate and review them.',
    values,
    errors,
  });
}

app.get('/add-trainer', (req, res) => trainerForm(res, { first_name: H.str(req.query.name, 40) }));

app.post('/add-trainer', (req, res) => {
  const b = req.body || {};
  const v = {
    first_name: H.str(b.first_name, 40),
    last_name: H.str(b.last_name, 40),
    gym: H.str(b.gym, 80),
    city: H.str(b.city, 60),
    region: H.str(b.region, 40),
    specialty: C.SPECIALTIES.includes(b.specialty) ? b.specialty : '',
  };
  if (b.website) return res.redirect(303, '/'); // Honeypot field filled in: almost certainly a bot.

  const errors = [];
  if (!NAME_RE.test(v.first_name)) errors.push('Enter a valid first name.');
  if (!NAME_RE.test(v.last_name)) errors.push('Enter a valid last name.');
  if (v.city.length < 2) errors.push('Enter the city where they train clients.');
  if (!v.specialty) errors.push('Choose a specialty.');
  if (URL_RE.test(v.gym)) errors.push('The gym name cannot be a web address.');
  if (b.confirm !== 'yes') errors.push('Please confirm this is a real, working personal trainer.');
  if (errors.length) return trainerForm(res.status(400), v, errors);

  const existing = q.trainerExists.get(v.first_name, v.last_name, v.city);
  if (existing) return res.redirect(303, H.trainerUrl(existing) + '?msg=trainer-exists');

  if (!limitTrainer(H.hashIp(req.ip))) {
    return trainerForm(res.status(429), v, ['You have added several trainers recently. Please try again in an hour.']);
  }
  const info = q.insertTrainer.run(v.first_name, v.last_name, v.gym, v.city, v.region, v.specialty);
  res.redirect(303, `/rate/${Number(info.lastInsertRowid)}?msg=trainer-added`);
});

// ----- Rate a trainer -----
function rateForm(res, trainer, values = {}, errors = [], flash = '') {
  res.locals.noindex = true;
  res.render('rate', {
    title: `Rate ${trainer.first_name} ${trainer.last_name}`,
    description: `Write a review of personal trainer ${trainer.first_name} ${trainer.last_name}.`,
    trainer,
    values,
    errors,
    flash,
  });
}

app.get('/rate/:id', (req, res, next) => {
  const id = H.toInt(req.params.id, 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && q.trainerById.get(id);
  if (!trainer) return next();
  rateForm(res, trainer, {}, [], flash(req.query.msg));
});

app.post('/rate/:id', (req, res, next) => {
  const id = H.toInt(req.params.id, 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && q.trainerById.get(id);
  if (!trainer) return next();
  const b = req.body || {};
  if (b.website) return res.redirect(303, H.trainerUrl(trainer));

  const v = {
    overall: H.toInt(b.overall, 1, 5),
    knowledge: H.toInt(b.knowledge, 1, 5),
    intensity: H.toInt(b.intensity, 1, 5),
    would_train_again: b.would_train_again === '1' ? 1 : b.would_train_again === '0' ? 0 : null,
    format: C.FORMATS.includes(b.format) ? b.format : '',
    duration: C.DURATIONS.includes(b.duration) ? b.duration : '',
    goal: C.GOALS.includes(b.goal) ? b.goal : '',
    tags: [...new Set(H.asArray(b.tags).filter((t) => C.TAG_NAMES.includes(t)))],
    comment: H.multiline(b.comment, 1000),
  };

  const errors = [];
  if (!v.overall) errors.push('Choose an overall rating.');
  if (!v.knowledge) errors.push('Rate their knowledge.');
  if (!v.intensity) errors.push('Rate how intense the sessions were.');
  if (v.would_train_again === null) errors.push('Tell us whether you would train with them again.');
  if (!v.format) errors.push('Choose how you trained with them.');
  if (!v.duration) errors.push('Choose how long you trained with them.');
  if (v.tags.length > C.MAX_TAGS) errors.push(`Pick up to ${C.MAX_TAGS} tags.`);
  const problem = commentProblems(v.comment);
  if (problem) errors.push(problem);
  if (b.agree !== 'yes') errors.push('Please confirm your review follows the community guidelines.');
  if (errors.length) return rateForm(res.status(400), trainer, v, errors);

  const ipHash = H.hashIp(req.ip);
  if (q.recentReviewByIp.get(id, ipHash)) {
    return rateForm(res.status(429), trainer, v, ['You already reviewed this trainer in the last 30 days.']);
  }
  if (!limitReview(ipHash)) {
    return rateForm(res.status(429), trainer, v, ['You have posted several reviews recently. Please try again in an hour.']);
  }

  const status = MODERATE_REVIEWS ? 'pending' : 'visible';
  q.insertReview.run(
    id, v.overall, v.knowledge, v.intensity, v.would_train_again,
    v.format, v.duration, v.goal, v.tags.join('|'), v.comment, status, ipHash,
  );
  res.redirect(303, `${H.trainerUrl(trainer)}?msg=${MODERATE_REVIEWS ? 'review-pending' : 'review-posted'}`);
});

// ----- Report a review -----
app.post('/review/:id/report', (req, res, next) => {
  const id = H.toInt(req.params.id, 1, Number.MAX_SAFE_INTEGER);
  const review = id && q.reviewById.get(id);
  if (!review) return next();
  const trainer = q.trainerById.get(review.trainer_id);
  const back = trainer ? H.trainerUrl(trainer) : '/';
  const reason = C.REPORT_REASONS.includes(req.body?.reason) ? req.body.reason : null;
  if (!reason) return res.redirect(303, back);

  if (limitReport(H.hashIp(req.ip))) {
    q.insertReport.run(id, reason, H.str(req.body.details, 500));
    // Hide automatically once several people report the same review; a moderator can restore it.
    if (review.status === 'visible' && q.openReportCount.get(id).n >= 3) q.setReviewStatus.run('flagged', id);
  }
  res.redirect(303, back + '?msg=reported');
});

// ----- Guides -----
app.get('/guides', (req, res) => {
  res.locals.showAds = true;
  res.render('guides', {
    title: 'Guides: Getting the Most from a Personal Trainer',
    description: 'Practical, independent guides on choosing a personal trainer, understanding certifications and spotting red flags.',
    guides: GUIDES,
  });
});

app.get('/guides/:slug', (req, res, next) => {
  const guide = GUIDES.find((g) => g.slug === req.params.slug);
  if (!guide) return next();
  res.locals.showAds = true;
  res.render('guide', {
    title: guide.title,
    description: guide.description,
    guide,
    others: GUIDES.filter((g) => g.slug !== guide.slug),
  });
});

// ----- Static info pages -----
const INFO_PAGES = {
  about: { title: `About ${SITE_NAME}`, description: `Why ${SITE_NAME} exists, how ratings work and how we keep reviews fair.` },
  guidelines: { title: 'Community Guidelines', description: 'The rules every review must follow, and how we moderate content.' },
  privacy: { title: 'Privacy Policy', description: `How ${SITE_NAME} collects, uses and protects information, including cookies and advertising.` },
  terms: { title: 'Terms of Use', description: `The terms that apply when you use ${SITE_NAME}.` },
};
for (const [view, meta] of Object.entries(INFO_PAGES)) {
  app.get(`/${view}`, (req, res) => res.render(view, { ...meta, updated: 'December 11, 2026' }));
}

// ----- Contact -----
function contactPage(res, values = {}, errors = [], sent = false) {
  res.render('contact', {
    title: 'Contact us',
    description: `Get in touch with the ${SITE_NAME} team.`,
    values,
    errors,
    sent,
  });
}
app.get('/contact', (req, res) => contactPage(res, { topic: C.CONTACT_TOPICS.includes(req.query.topic) ? req.query.topic : '' }));
app.post('/contact', (req, res) => {
  const b = req.body || {};
  if (b.website) return contactPage(res, {}, [], true);
  const v = {
    name: H.str(b.name, 80),
    email: H.str(b.email, 120),
    topic: C.CONTACT_TOPICS.includes(b.topic) ? b.topic : '',
    body: H.multiline(b.body, 3000),
  };
  const errors = [];
  if (!v.name) errors.push('Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errors.push('Enter a valid email address.');
  if (!v.topic) errors.push('Choose a topic.');
  if (v.body.length < 10) errors.push('Enter a message.');
  if (errors.length) return contactPage(res.status(400), v, errors);
  if (!limitContact(H.hashIp(req.ip))) {
    return contactPage(res.status(429), v, ['You have sent several messages recently. Please try again later.']);
  }
  q.insertMessage.run(v.name, v.email, v.topic, v.body);
  contactPage(res, {}, [], true);
});

// ----- Crawlers & AdSense -----
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(
    ['User-agent: *', 'Disallow: /admin', 'Disallow: /rate/', 'Disallow: /review/', 'Allow: /', '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n'),
  );
});

app.get('/ads.txt', (req, res) => {
  if (!ADSENSE_CLIENT) return res.type('text/plain').status(404).send('');
  res.type('text/plain').send(`google.com, ${ADSENSE_CLIENT.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const urls = [
    { loc: '/', priority: '1.0' },
    { loc: '/guides', priority: '0.8' },
    ...GUIDES.map((g) => ({ loc: `/guides/${g.slug}`, lastmod: g.date, priority: '0.7' })),
    { loc: '/about', priority: '0.4' },
    { loc: '/guidelines', priority: '0.3' },
    { loc: '/contact', priority: '0.3' },
    { loc: '/privacy', priority: '0.2' },
    { loc: '/terms', priority: '0.2' },
    ...q.sitemapTrainers.all().map((t) => ({
      loc: H.trainerUrl(t),
      lastmod: String(t.updated || '').slice(0, 10),
      priority: '0.6',
    })),
  ];
  const body = urls
    .map((u) => `  <url><loc>${H.xmlEscape(SITE_URL + u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`)
    .join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

// ----- Admin -----
function requireAdmin(req, res, next) {
  if (!ADMIN_PASSWORD) return res.status(404).render('404', { title: 'Page not found', description: '' });
  const [scheme, encoded] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Basic' && encoded) {
    const decoded = Buffer.from(encoded, 'base64').toString();
    const i = decoded.indexOf(':');
    const user = decoded.slice(0, i);
    const pass = decoded.slice(i + 1);
    if (i > 0 && H.safeEqual(user, 'admin') && H.safeEqual(pass, ADMIN_PASSWORD)) {
      res.set('Cache-Control', 'no-store');
      res.locals.noindex = true;
      return next();
    }
  }
  res.set('WWW-Authenticate', 'Basic realm="Admin", charset="UTF-8"');
  res.status(401).send('Authentication required.');
}

app.get('/admin', requireAdmin, (req, res) => {
  res.render('admin', {
    title: 'Admin',
    description: '',
    csrf: ADMIN_CSRF,
    reports: db.prepare(`
      SELECT rp.*, r.comment, r.overall, r.status AS review_status, r.trainer_id,
             t.first_name, t.last_name, t.city
      FROM reports rp JOIN reviews r ON r.id = rp.review_id JOIN trainers t ON t.id = r.trainer_id
      WHERE rp.resolved = 0 ORDER BY rp.id DESC LIMIT 100`).all(),
    held: db.prepare(`
      SELECT r.*, t.first_name, t.last_name, t.city FROM reviews r JOIN trainers t ON t.id = r.trainer_id
      WHERE r.status IN ('pending', 'flagged') ORDER BY r.id DESC LIMIT 100`).all(),
    reviews: db.prepare(`
      SELECT r.*, t.first_name, t.last_name, t.city FROM reviews r JOIN trainers t ON t.id = r.trainer_id
      ORDER BY r.id DESC LIMIT 50`).all(),
    trainers: db.prepare(`SELECT * FROM trainers ORDER BY id DESC LIMIT 50`).all(),
    messages: db.prepare(`SELECT * FROM messages WHERE handled = 0 ORDER BY id DESC LIMIT 100`).all(),
  });
});

app.post('/admin/action', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!H.safeEqual(b._csrf || '', ADMIN_CSRF)) return res.status(403).send('Invalid form token. Reload the admin page and try again.');
  const id = H.toInt(b.id, 1, Number.MAX_SAFE_INTEGER);
  if (!id) return res.redirect(303, '/admin');
  const actions = {
    'review:show': () => {
      db.prepare(`UPDATE reviews SET status = 'visible' WHERE id = ?`).run(id);
      db.prepare(`UPDATE reports SET resolved = 1 WHERE review_id = ?`).run(id);
    },
    'review:hide': () => db.prepare(`UPDATE reviews SET status = 'hidden' WHERE id = ?`).run(id),
    'review:delete': () => db.prepare(`DELETE FROM reviews WHERE id = ?`).run(id),
    'report:resolve': () => db.prepare(`UPDATE reports SET resolved = 1 WHERE id = ?`).run(id),
    'trainer:hide': () => db.prepare(`UPDATE trainers SET status = 'hidden' WHERE id = ?`).run(id),
    'trainer:show': () => db.prepare(`UPDATE trainers SET status = 'active' WHERE id = ?`).run(id),
    'message:handled': () => db.prepare(`UPDATE messages SET handled = 1 WHERE id = ?`).run(id),
  };
  const fn = actions[b.action];
  if (fn) fn();
  res.redirect(303, '/admin');
});

// ----- 404 & errors -----
app.use((req, res) => {
  res.locals.noindex = true;
  res.status(404).render('404', { title: 'Page not found', description: 'The page you were looking for does not exist.' });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.locals.noindex = true;
  res.locals.showAds = false;
  res.status(err.status || 500).render('error', { title: 'Something went wrong', description: '' });
});

app.listen(PORT, () => {
  console.log(`${SITE_NAME} running at http://localhost:${PORT}`);
});
