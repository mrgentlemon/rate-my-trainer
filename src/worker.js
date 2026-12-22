import { Hono } from 'hono';
import { encode as qrEncode } from 'uqr';
import * as C from './constants.js';
import * as H from './helpers.js';
import GUIDES from './guides.js';
import TEMPLATES from './templates.generated.js';
import { SCHEMA } from './schema.js';

const LEGAL_UPDATED = 'December 11, 2026';

// A trainer profile is only indexed, listed in the sitemap, shown as "top rated" and
// eligible for ads once it has this many visible reviews. Profiles with fewer reviews
// are thin pages, which Google treats as low-value content.
const MIN_REVIEWS_TO_INDEX = 3;

// Newest guides first, for the home page and the guides index.
const GUIDES_NEWEST = [...GUIDES].sort((a, b) => b.date.localeCompare(a.date));

// ---------- Config (read from Cloudflare variables & secrets) ----------
function getConfig(env, url) {
  const adsense = /^ca-pub-\d{10,20}$/.test(env.ADSENSE_CLIENT || '') ? env.ADSENSE_CLIENT : '';
  return {
    SITE_URL: (env.SITE_URL || url.origin).replace(/\/+$/, ''),
    SITE_NAME: env.SITE_NAME || 'Rate My Trainer',
    SECRET: env.SECRET || 'rate-my-trainer-default-secret',
    ADMIN_PASSWORD: env.ADMIN_PASSWORD || '',
    CONTACT_EMAIL: env.CONTACT_EMAIL || '',
    MODERATE_REVIEWS: env.MODERATE_REVIEWS === 'true',
    ADSENSE_CLIENT: adsense,
    AD_SLOTS: {
      top: env.ADSENSE_SLOT_TOP || '',
      inline: env.ADSENSE_SLOT_INLINE || '',
      sidebar: env.ADSENSE_SLOT_SIDEBAR || '',
    },
    COOKIE_NOTICE: env.COOKIE_NOTICE !== 'false',
  };
}

// ---------- Templates ----------
function renderTemplate(name, data) {
  const fn = TEMPLATES[name];
  if (!fn) throw new Error(`Missing template: ${name}`);
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '';
  const include = (p, extra) => renderTemplate(dir + p, extra ? { ...data, ...extra } : data);
  return fn(data, H.htmlEscape, include);
}

function page(c, view, data, status = 200) {
  return c.html(renderTemplate(view, { ...c.get('locals'), ...data }), status);
}

// ---------- Database ----------
let schemaReady = null;
function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

function dbHelpers(db) {
  return {
    one: (sql, ...p) => db.prepare(sql).bind(...p).first(),
    all: async (sql, ...p) => (await db.prepare(sql).bind(...p).all()).results,
    run: (sql, ...p) => db.prepare(sql).bind(...p).run(),
  };
}

const TRAINER_SUMMARY = `
  SELECT t.*,
         COUNT(r.id)                             AS review_count,
         ROUND(AVG(r.overall), 1)                AS avg_overall,
         ROUND(AVG(r.knowledge), 1)              AS avg_knowledge,
         ROUND(AVG(r.intensity), 1)              AS avg_intensity,
         ROUND(100.0 * AVG(r.would_train_again)) AS wta_pct
  FROM trainers t
  LEFT JOIN reviews r ON r.trainer_id = t.id AND r.status = 'visible'
`;
const getTrainer = (q, id) => q.one(`${TRAINER_SUMMARY} WHERE t.id = ? AND t.status = 'active' GROUP BY t.id`, id);

// How many rows this visitor created in the last hour (for rate limiting).
const recentCount = async (q, table, ipHash) =>
  (await q.one(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ? AND created_at > datetime('now', '-1 hour')`, ipHash)).n;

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

// ---------- App ----------
const app = new Hono();

// Send visitors on www. or the old workers.dev address to the main domain,
// so search engines and AdSense see a single site.
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  const siteHost = c.env.SITE_URL ? new URL(c.env.SITE_URL).host : '';
  if (siteHost && url.host !== siteHost && (url.host === 'www.' + siteHost || url.hostname.endsWith('.workers.dev'))) {
    const target = c.env.SITE_URL.replace(/\/+$/, '') + url.pathname + url.search;
    return c.redirect(target, ['GET', 'HEAD'].includes(c.req.method) ? 301 : 308);
  }
  await next();
});

app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  const cfg = getConfig(c.env, url);
  c.set('cfg', cfg);
  c.set('q', dbHelpers(c.env.DB));
  c.set('ipHash', H.hmac(cfg.SECRET, c.req.header('cf-connecting-ip') || ''));
  c.set('locals', {
    SITE_NAME: cfg.SITE_NAME,
    SITE_URL: cfg.SITE_URL,
    CONTACT_EMAIL: cfg.CONTACT_EMAIL,
    adsenseClient: cfg.ADSENSE_CLIENT,
    adSlots: cfg.AD_SLOTS,
    cookieNotice: cfg.COOKIE_NOTICE,
    C,
    ratingClass: H.ratingClass,
    fmtScore: H.fmtScore,
    fmtDate: H.fmtDate,
    trainerUrl: H.trainerUrl,
    year: new Date().getFullYear(),
    path: url.pathname,
    canonical: cfg.SITE_URL + (url.pathname === '/' ? '/' : url.pathname.replace(/\/+$/, '')),
    noindex: false,
    showAds: false, // Only turned on for pages with real content.
    headerSearch: true,
    description: '',
  });

  if (c.req.method === 'POST' && Number(c.req.header('content-length') || 0) > 20000) {
    return c.text('Request too large.', 413);
  }
  await ensureSchema(c.env.DB);
  await next();

  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'SAMEORIGIN');
});

const formBody = async (c) => {
  try {
    return await c.req.parseBody({ all: true });
  } catch {
    return {};
  }
};

// ----- Home -----
app.get('/', async (c) => {
  const q = c.get('q');
  const cfg = c.get('cfg');
  const [stats, topRated, recent] = await Promise.all([
    q.one(`SELECT (SELECT COUNT(*) FROM trainers WHERE status = 'active') AS trainers,
                  (SELECT COUNT(*) FROM reviews  WHERE status = 'visible') AS reviews`),
    q.all(`${TRAINER_SUMMARY} WHERE t.status = 'active' GROUP BY t.id HAVING review_count >= ${MIN_REVIEWS_TO_INDEX}
           ORDER BY avg_overall DESC, review_count DESC LIMIT 6`),
    q.all(`SELECT r.*, t.first_name, t.last_name, t.city, t.region, t.gym
           FROM reviews r JOIN trainers t ON t.id = r.trainer_id
           WHERE r.status = 'visible' AND t.status = 'active' ORDER BY r.id DESC LIMIT 6`),
  ]);
  return page(c, 'index', {
    showAds: true,
    headerSearch: false,
    title: `${cfg.SITE_NAME}: Honest Reviews of Personal Trainers`,
    description: 'Find and rate personal trainers near you. Read honest, community-written reviews on knowledge, intensity and results before you book a session.',
    stats,
    topRated,
    recent,
    guides: GUIDES_NEWEST.slice(0, 6),
  });
});

// ----- Search -----
app.get('/search', async (c) => {
  const q = c.get('q');
  const qs = c.req.query();
  const term = H.str(qs.q, 80);
  const city = H.str(qs.city, 60);
  const specialty = C.SPECIALTIES.includes(qs.specialty) ? qs.specialty : '';
  const sort = ['rating', 'reviews', 'newest', 'name'].includes(qs.sort) ? qs.sort : 'rating';
  const pageNum = H.toInt(qs.page, 1, 1000) || 1;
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

  const [countRow, results] = await Promise.all([
    q.one(`SELECT COUNT(*) AS n FROM trainers t WHERE ${whereSql}`, ...params),
    q.all(`${TRAINER_SUMMARY} WHERE ${whereSql} GROUP BY t.id ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, perPage, (pageNum - 1) * perPage),
  ]);
  const total = countRow.n;

  return page(c, 'search', {
    showAds: results.length > 0,
    noindex: true, // Search result pages should not be indexed.
    title: term || city ? `Trainers matching "${[term, city].filter(Boolean).join(', ')}"` : 'Browse personal trainers',
    description: 'Search personal trainers by name, gym, city or specialty and read honest reviews.',
    term,
    city,
    specialty,
    sort,
    page: pageNum,
    total,
    pages: Math.max(1, Math.ceil(total / perPage)),
    results,
  });
});

// ----- Trainer profile -----
app.get('/trainer/:id/:slug?', async (c) => {
  const q = c.get('q');
  const id = H.toInt(c.req.param('id'), 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && (await getTrainer(q, id));
  if (!trainer) return c.notFound();

  const url = new URL(c.req.url);
  const canonicalPath = H.trainerUrl(trainer);
  if (url.pathname !== canonicalPath) return c.redirect(canonicalPath + url.search, 301);

  const reviews = (await q.all(`SELECT * FROM reviews WHERE trainer_id = ? AND status = 'visible' ORDER BY id DESC LIMIT 200`, id))
    .map((r) => ({ ...r, tagList: r.tags ? r.tags.split('|') : [] }));
  const sortParam = c.req.query('sort');
  const sort = ['newest', 'highest', 'lowest'].includes(sortParam) ? sortParam : 'newest';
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
  return page(c, 'trainer', {
    showAds: reviews.length >= MIN_REVIEWS_TO_INDEX,
    noindex: reviews.length < MIN_REVIEWS_TO_INDEX, // Keep thin profiles out of search results.
    title: `${name}: Personal Trainer in ${trainer.city}${trainer.region ? ', ' + trainer.region : ''}`,
    description: reviews.length
      ? `${name} is rated ${H.fmtScore(trainer.avg_overall)}/5 by ${reviews.length} client${reviews.length === 1 ? '' : 's'}. Read reviews on knowledge, intensity and results.`
      : `Have you trained with ${name} in ${trainer.city}? Be the first to leave a review.`,
    trainer,
    reviews,
    sort,
    dist,
    topTags,
    flash: flash(c.req.query('msg')),
  });
});

// ----- Shareable cards & QR codes -----
// Short links keep QR codes small and easy to scan: /t/12 and /t/12/rate.
const loadTrainer = async (c) => {
  const id = H.toInt(c.req.param('id'), 1, Number.MAX_SAFE_INTEGER);
  return id ? getTrainer(c.get('q'), id) : null;
};

app.get('/t/:id', async (c) => {
  const trainer = await loadTrainer(c);
  return trainer ? c.redirect(H.trainerUrl(trainer), 301) : c.notFound();
});

app.get('/t/:id/rate', async (c) => {
  const trainer = await loadTrainer(c);
  return trainer ? c.redirect(`/rate/${trainer.id}`, 301) : c.notFound();
});

// QR matrix (rows of booleans, no quiet zone) for a URL.
const qrMatrix = (text) => qrEncode(text, { ecc: 'M', border: 0 }).data;

// Dark-on-white SVG. Scanners need dark modules on a light background and a quiet zone around them.
function qrSvg(matrix, border = 2) {
  const n = matrix.length + border * 2;
  let d = '';
  matrix.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + border} ${y + border}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#0b0d10"/></svg>`;
}

// Which page the QR code opens. Trainers with no reviews default to the review form.
function cardTarget(c, trainer) {
  const asked = c.req.query('qr');
  const mode = asked === 'rate' || asked === 'profile' ? asked : trainer.review_count ? 'profile' : 'rate';
  const short = `${c.get('cfg').SITE_URL}/t/${trainer.id}`;
  return { mode, short, target: mode === 'rate' ? `${short}/rate` : short };
}

app.get('/card/:id', async (c) => {
  const trainer = await loadTrainer(c);
  if (!trainer) return c.notFound();
  const { mode, short, target } = cardTarget(c, trainer);
  const matrix = qrMatrix(target);

  // The card highlights what clients praise most, so only positive tags are counted.
  const rows = await c.get('q').all(`SELECT tags FROM reviews WHERE trainer_id = ? AND status = 'visible' AND tags != ''`, trainer.id);
  const counts = new Map();
  for (const r of rows) {
    for (const tag of r.tags.split('|')) {
      if (C.TAGS.find((x) => x.name === tag)?.positive) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  const topTags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag);

  const name = `${trainer.first_name} ${trainer.last_name}`;
  return page(c, 'card', {
    noindex: true,
    title: `Share ${name}'s profile`,
    description: `A shareable card and QR code for ${name}'s ${c.get('cfg').SITE_NAME} profile.`,
    trainer,
    topTags,
    qrMode: mode,
    qrTarget: target,
    shortUrl: short,
    qrSvg: qrSvg(matrix),
    qrData: matrix.map((row) => row.map((on) => (on ? 1 : 0)).join('')).join(','),
  });
});

app.get('/card/:id/qr.svg', async (c) => {
  const trainer = await loadTrainer(c);
  if (!trainer) return c.notFound();
  const { mode, target } = cardTarget(c, trainer);
  const file = `${H.trainerUrl(trainer).split('/').pop()}-${mode === 'rate' ? 'review' : 'profile'}-qr.svg`;
  return c.body(qrSvg(qrMatrix(target), 4), 200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Content-Disposition': `attachment; filename="${file}"`,
    'X-Robots-Tag': 'noindex',
  });
});

// ----- Add a trainer -----
const trainerForm = (c, values = {}, errors = [], status = 200) =>
  page(c, 'add-trainer', {
    noindex: true,
    title: 'Add a personal trainer',
    description: 'Add a personal trainer so clients can rate and review them.',
    values,
    errors,
  }, status);

app.get('/add-trainer', (c) => trainerForm(c, { first_name: H.str(c.req.query('name'), 40) }));

app.post('/add-trainer', async (c) => {
  const q = c.get('q');
  const b = await formBody(c);
  if (b.website) return c.redirect('/', 303); // Honeypot field filled in: almost certainly a bot.
  const v = {
    first_name: H.str(b.first_name, 40),
    last_name: H.str(b.last_name, 40),
    gym: H.str(b.gym, 80),
    city: H.str(b.city, 60),
    region: H.str(b.region, 40),
    specialty: C.SPECIALTIES.includes(b.specialty) ? b.specialty : '',
  };

  const errors = [];
  if (!NAME_RE.test(v.first_name)) errors.push('Enter a valid first name.');
  if (!NAME_RE.test(v.last_name)) errors.push('Enter a valid last name.');
  if (v.city.length < 2) errors.push('Enter the city where they train clients.');
  if (!v.specialty) errors.push('Choose a specialty.');
  if (URL_RE.test(v.gym)) errors.push('The gym name cannot be a web address.');
  if (b.confirm !== 'yes') errors.push('Please confirm this is a real, working personal trainer.');
  if (errors.length) return trainerForm(c, v, errors, 400);

  const existing = await q.one(
    `SELECT id, first_name, last_name, city FROM trainers
     WHERE status = 'active' AND lower(first_name) = lower(?) AND lower(last_name) = lower(?) AND lower(city) = lower(?)`,
    v.first_name, v.last_name, v.city,
  );
  if (existing) return c.redirect(H.trainerUrl(existing) + '?msg=trainer-exists', 303);

  const ipHash = c.get('ipHash');
  if ((await recentCount(q, 'trainers', ipHash)) >= 5) {
    return trainerForm(c, v, ['You have added several trainers recently. Please try again in an hour.'], 429);
  }
  const info = await q.run(
    `INSERT INTO trainers (first_name, last_name, gym, city, region, specialty, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    v.first_name, v.last_name, v.gym, v.city, v.region, v.specialty, ipHash,
  );
  return c.redirect(`/rate/${info.meta.last_row_id}?msg=trainer-added`, 303);
});

// ----- Rate a trainer -----
const rateForm = (c, trainer, values = {}, errors = [], flashMsg = '', status = 200) =>
  page(c, 'rate', {
    noindex: true,
    title: `Rate ${trainer.first_name} ${trainer.last_name}`,
    description: `Write a review of personal trainer ${trainer.first_name} ${trainer.last_name}.`,
    trainer,
    values,
    errors,
    flash: flashMsg,
  }, status);

app.get('/rate/:id', async (c) => {
  const id = H.toInt(c.req.param('id'), 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && (await getTrainer(c.get('q'), id));
  if (!trainer) return c.notFound();
  return rateForm(c, trainer, {}, [], flash(c.req.query('msg')));
});

app.post('/rate/:id', async (c) => {
  const q = c.get('q');
  const cfg = c.get('cfg');
  const id = H.toInt(c.req.param('id'), 1, Number.MAX_SAFE_INTEGER);
  const trainer = id && (await getTrainer(q, id));
  if (!trainer) return c.notFound();
  const b = await formBody(c);
  if (b.website) return c.redirect(H.trainerUrl(trainer), 303);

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
  if (errors.length) return rateForm(c, trainer, v, errors, '', 400);

  const ipHash = c.get('ipHash');
  const dupe = await q.one(
    `SELECT id FROM reviews WHERE trainer_id = ? AND ip_hash = ? AND created_at > datetime('now', '-30 days') LIMIT 1`,
    id, ipHash,
  );
  if (dupe) return rateForm(c, trainer, v, ['You already reviewed this trainer in the last 30 days.'], '', 429);
  if ((await recentCount(q, 'reviews', ipHash)) >= 5) {
    return rateForm(c, trainer, v, ['You have posted several reviews recently. Please try again in an hour.'], '', 429);
  }

  await q.run(
    `INSERT INTO reviews (trainer_id, overall, knowledge, intensity, would_train_again, format, duration, goal, tags, comment, status, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, v.overall, v.knowledge, v.intensity, v.would_train_again,
    v.format, v.duration, v.goal, v.tags.join('|'), v.comment, cfg.MODERATE_REVIEWS ? 'pending' : 'visible', ipHash,
  );
  return c.redirect(`${H.trainerUrl(trainer)}?msg=${cfg.MODERATE_REVIEWS ? 'review-pending' : 'review-posted'}`, 303);
});

// ----- Report a review -----
app.post('/review/:id/report', async (c) => {
  const q = c.get('q');
  const id = H.toInt(c.req.param('id'), 1, Number.MAX_SAFE_INTEGER);
  const review = id && (await q.one(`SELECT * FROM reviews WHERE id = ?`, id));
  if (!review) return c.notFound();
  const trainer = await getTrainer(q, review.trainer_id);
  const back = trainer ? H.trainerUrl(trainer) : '/';
  const b = await formBody(c);
  const reason = C.REPORT_REASONS.includes(b.reason) ? b.reason : null;
  if (!reason) return c.redirect(back, 303);

  const ipHash = c.get('ipHash');
  if ((await recentCount(q, 'reports', ipHash)) < 10) {
    await q.run(`INSERT INTO reports (review_id, reason, details, ip_hash) VALUES (?, ?, ?, ?)`, id, reason, H.str(b.details, 500), ipHash);
    // Hide automatically once several people report the same review; a moderator can restore it.
    const open = await q.one(`SELECT COUNT(*) AS n FROM reports WHERE review_id = ? AND resolved = 0`, id);
    if (review.status === 'visible' && open.n >= 3) await q.run(`UPDATE reviews SET status = 'flagged' WHERE id = ?`, id);
  }
  return c.redirect(back + '?msg=reported', 303);
});

// ----- Guides -----
app.get('/guides', (c) =>
  page(c, 'guides', {
    showAds: true,
    title: 'Guides: Getting the Most from a Personal Trainer',
    description: 'Practical, independent guides on choosing a personal trainer, understanding certifications, comparing costs and spotting red flags.',
    guides: GUIDES_NEWEST,
  }),
);

app.get('/guides/:slug', (c) => {
  const guide = GUIDES.find((g) => g.slug === c.req.param('slug'));
  if (!guide) return c.notFound();
  return page(c, 'guide', {
    showAds: true,
    title: guide.title,
    description: guide.description,
    guide,
    others: GUIDES.filter((g) => g.slug !== guide.slug),
  });
});

// ----- Tools -----
const CALCULATOR_RELATED = [
  'how-often-should-you-see-a-personal-trainer',
  'personal-training-packages-and-contracts',
  'online-vs-in-person-personal-training',
  'how-to-choose-a-personal-trainer',
];
app.get('/tools/training-cost-calculator', (c) =>
  page(c, 'cost-calculator', {
    showAds: true,
    title: 'Personal Training Cost Calculator',
    description: 'Work out what personal training costs per week, per month and over a full program, including HST, package discounts and semi-private sessions.',
    guides: CALCULATOR_RELATED.map((slug) => GUIDES.find((g) => g.slug === slug)).filter(Boolean),
  }),
);

// ----- Static info pages -----
const INFO_PAGES = {
  about: (n) => ({ title: `About ${n}`, description: `Why ${n} exists, how ratings work and how we keep reviews fair.` }),
  guidelines: () => ({ title: 'Community Guidelines', description: 'The rules every review must follow, and how we moderate content.' }),
  privacy: (n) => ({ title: 'Privacy Policy', description: `How ${n} collects, uses and protects information, including cookies and advertising.` }),
  terms: (n) => ({ title: 'Terms of Use', description: `The terms that apply when you use ${n}.` }),
};
for (const [view, meta] of Object.entries(INFO_PAGES)) {
  app.get(`/${view}`, (c) => page(c, view, { ...meta(c.get('cfg').SITE_NAME), updated: LEGAL_UPDATED }));
}

// ----- Contact -----
const contactPage = (c, values = {}, errors = [], sent = false, status = 200) =>
  page(c, 'contact', {
    title: 'Contact us',
    description: `Get in touch with the ${c.get('cfg').SITE_NAME} team.`,
    values,
    errors,
    sent,
  }, status);

app.get('/contact', (c) => {
  const topic = c.req.query('topic');
  return contactPage(c, { topic: C.CONTACT_TOPICS.includes(topic) ? topic : '' });
});

app.post('/contact', async (c) => {
  const q = c.get('q');
  const b = await formBody(c);
  if (b.website) return contactPage(c, {}, [], true);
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
  if (errors.length) return contactPage(c, v, errors, false, 400);
  const ipHash = c.get('ipHash');
  if ((await recentCount(q, 'messages', ipHash)) >= 3) {
    return contactPage(c, v, ['You have sent several messages recently. Please try again later.'], false, 429);
  }
  await q.run(`INSERT INTO messages (name, email, topic, body, ip_hash) VALUES (?, ?, ?, ?, ?)`, v.name, v.email, v.topic, v.body, ipHash);
  return contactPage(c, {}, [], true);
});

// ----- Crawlers & AdSense -----
app.get('/robots.txt', (c) => {
  const { SITE_URL } = c.get('cfg');
  return c.text(['User-agent: *', 'Disallow: /admin', 'Disallow: /rate/', 'Disallow: /review/', 'Allow: /', '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n'));
});

app.get('/ads.txt', (c) => {
  const { ADSENSE_CLIENT } = c.get('cfg');
  if (!ADSENSE_CLIENT) return c.text('', 404);
  return c.text(`google.com, ${ADSENSE_CLIENT.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
});

app.get('/sitemap.xml', async (c) => {
  const { SITE_URL } = c.get('cfg');
  const trainers = await c.get('q').all(`
    SELECT t.id, t.first_name, t.last_name, t.city, MAX(r.created_at) AS updated
    FROM trainers t JOIN reviews r ON r.trainer_id = t.id AND r.status = 'visible'
    WHERE t.status = 'active' GROUP BY t.id HAVING COUNT(r.id) >= ${MIN_REVIEWS_TO_INDEX} ORDER BY t.id LIMIT 45000`);
  const urls = [
    { loc: '/', priority: '1.0' },
    { loc: '/guides', priority: '0.8' },
    ...GUIDES.map((g) => ({ loc: `/guides/${g.slug}`, lastmod: g.date, priority: '0.7' })),
    { loc: '/tools/training-cost-calculator', priority: '0.7' },
    { loc: '/about', priority: '0.4' },
    { loc: '/guidelines', priority: '0.3' },
    { loc: '/contact', priority: '0.3' },
    { loc: '/privacy', priority: '0.2' },
    { loc: '/terms', priority: '0.2' },
    ...trainers.map((t) => ({ loc: H.trainerUrl(t), lastmod: String(t.updated || '').slice(0, 10), priority: '0.6' })),
  ];
  const body = urls
    .map((u) => `  <url><loc>${H.xmlEscape(SITE_URL + u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`)
    .join('\n');
  return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`, 200, {
    'Content-Type': 'application/xml; charset=utf-8',
  });
});

// ----- Admin -----
const adminCsrf = (cfg) => H.hmac(cfg.SECRET, 'admin-csrf:' + cfg.ADMIN_PASSWORD);

// Returns a Response if the visitor is NOT allowed in, otherwise null.
function checkAdmin(c) {
  const cfg = c.get('cfg');
  if (!cfg.ADMIN_PASSWORD) return c.notFound();
  const [scheme, encoded] = (c.req.header('authorization') || '').split(' ');
  if (scheme === 'Basic' && encoded) {
    let decoded = '';
    try {
      decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0)));
    } catch {
      decoded = '';
    }
    const i = decoded.indexOf(':');
    if (i > 0 && H.safeEqual(decoded.slice(0, i), 'admin') && H.safeEqual(decoded.slice(i + 1), cfg.ADMIN_PASSWORD)) {
      c.header('Cache-Control', 'no-store');
      return null;
    }
  }
  return c.text('Authentication required.', 401, { 'WWW-Authenticate': 'Basic realm="Admin", charset="UTF-8"' });
}

app.get('/admin', async (c) => {
  const denied = checkAdmin(c);
  if (denied) return denied;
  const q = c.get('q');
  const [reports, held, reviews, trainers, messages] = await Promise.all([
    q.all(`SELECT rp.*, r.comment, r.overall, r.status AS review_status, r.trainer_id, t.first_name, t.last_name, t.city
           FROM reports rp JOIN reviews r ON r.id = rp.review_id JOIN trainers t ON t.id = r.trainer_id
           WHERE rp.resolved = 0 ORDER BY rp.id DESC LIMIT 100`),
    q.all(`SELECT r.*, t.first_name, t.last_name, t.city FROM reviews r JOIN trainers t ON t.id = r.trainer_id
           WHERE r.status IN ('pending', 'flagged') ORDER BY r.id DESC LIMIT 100`),
    q.all(`SELECT r.*, t.first_name, t.last_name, t.city FROM reviews r JOIN trainers t ON t.id = r.trainer_id
           ORDER BY r.id DESC LIMIT 50`),
    q.all(`SELECT * FROM trainers ORDER BY id DESC LIMIT 50`),
    q.all(`SELECT * FROM messages WHERE handled = 0 ORDER BY id DESC LIMIT 100`),
  ]);
  return page(c, 'admin', { title: 'Admin', noindex: true, csrf: adminCsrf(c.get('cfg')), reports, held, reviews, trainers, messages });
});

app.post('/admin/action', async (c) => {
  const denied = checkAdmin(c);
  if (denied) return denied;
  const b = await formBody(c);
  if (!H.safeEqual(b._csrf || '', adminCsrf(c.get('cfg')))) {
    return c.text('Invalid form token. Reload the admin page and try again.', 403);
  }
  const id = H.toInt(b.id, 1, Number.MAX_SAFE_INTEGER);
  if (!id) return c.redirect('/admin', 303);
  const q = c.get('q');
  const actions = {
    'review:show': async () => {
      await q.run(`UPDATE reviews SET status = 'visible' WHERE id = ?`, id);
      await q.run(`UPDATE reports SET resolved = 1 WHERE review_id = ?`, id);
    },
    'review:hide': () => q.run(`UPDATE reviews SET status = 'hidden' WHERE id = ?`, id),
    'review:delete': () => q.run(`DELETE FROM reviews WHERE id = ?`, id),
    'report:resolve': () => q.run(`UPDATE reports SET resolved = 1 WHERE id = ?`, id),
    'trainer:hide': () => q.run(`UPDATE trainers SET status = 'hidden' WHERE id = ?`, id),
    'trainer:show': () => q.run(`UPDATE trainers SET status = 'active' WHERE id = ?`, id),
    'message:handled': () => q.run(`UPDATE messages SET handled = 1 WHERE id = ?`, id),
  };
  const fn = Object.hasOwn(actions, b.action) ? actions[b.action] : null;
  if (fn) await fn();
  return c.redirect('/admin', 303);
});

// ----- 404 & errors -----
app.notFound((c) => {
  if (!c.get('locals')) return c.text('Not found', 404);
  return page(c, '404', { noindex: true, title: 'Page not found', description: 'The page you were looking for does not exist.' }, 404);
});

app.onError((err, c) => {
  console.error(err);
  try {
    if (!c.get('locals')) throw err;
    return page(c, 'error', { noindex: true, showAds: false, title: 'Something went wrong' }, 500);
  } catch {
    return c.text('Something went wrong.', 500);
  }
});

export default app;
