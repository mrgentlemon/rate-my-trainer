# Rate My Trainer

A dark-themed review site for personal trainers, similar in spirit to Rate My Professor. Visitors search for trainers, read structured reviews and post anonymous ratings.

**Stack:** Node.js 22.13+ (24 LTS recommended), Express 5, EJS server-rendered pages, and the SQLite database built into Node (`node:sqlite`). It has no native modules and no build step.

## Run it locally

1. Install Node.js 24 LTS from https://nodejs.org.
2. In this folder, run:
   ```
   npm install
   copy .env.example .env      (macOS/Linux: cp .env.example .env)
   npm start
   ```
3. Open http://localhost:3000.

Use `npm run dev` to restart automatically when files change. The database is created at `data/ratemytrainer.db` the first time the app runs.

## Features

- Search by trainer name, gym, city or specialty, with sorting and pagination
- Trainer profiles showing overall quality, a "would train again" percentage, knowledge, intensity, a rating distribution and top tags
- A review form with 1–5 scales, format, duration, goal, up to 3 tags and a written comment
- Anyone can add a trainer, with a duplicate check on name and city
- Moderation:
  - Links, emails and phone numbers are blocked in reviews
  - Honeypot fields and rate limits stop bots and floods
  - Each visitor can review a given trainer once per 30 days, tracked by a hashed IP
  - Anyone can report a review, and a review with 3 open reports is hidden automatically
  - An admin dashboard at `/admin` (set `ADMIN_PASSWORD`; the username is `admin`)
  - Optional pre-approval of every review (`MODERATE_REVIEWS=true`)
- Four original long-form guides under `/guides`
- About, Contact, Community Guidelines, Privacy Policy and Terms pages
- SEO: canonical URLs, meta descriptions, Open Graph tags, JSON-LD, `/sitemap.xml` and `/robots.txt`

## Monetizing with AdSense

### What the code already handles

| AdSense requirement | How it's handled |
|---|---|
| Privacy policy that discloses Google's ad cookies and opt-out links | `/privacy` |
| About, Contact and Terms pages, with clear navigation | Linked in the header and footer |
| Original content, not just user-generated content | 4 guides in `views/guides/` |
| `ads.txt` | Served at `/ads.txt` once `ADSENSE_CLIENT` is set |
| Site verification | The `google-adsense-account` meta tag and AdSense script are added automatically |
| No ads on pages without content | Ads are off on forms, legal pages, 404s, empty search results and trainer profiles with no reviews |
| Ads clearly labelled | Each ad unit shows an "Advertisement" label |
| Moderation of user-generated content | Guidelines, reporting, auto-hiding, admin tools and content filters |
| Thin pages kept out of Google | Trainer pages with no reviews and search results are `noindex` |
| Mobile-friendly and fast | Responsive layout with server-rendered HTML and little JavaScript |

### What you need to do

1. **Deploy to a real domain with HTTPS.** AdSense won't approve a `localhost` site or a free subdomain. Buy a domain and host the app. Railway, Render, Fly.io and a small VPS all work. The SQLite file must live on a **persistent disk or volume**, or your reviews disappear on each deploy. Set `TRUST_PROXY=true` when the app runs behind the host's proxy.
2. **Fill in `.env`:** `SITE_URL=https://yourdomain.com`, a long random `SECRET`, `ADMIN_PASSWORD` and `CONTACT_EMAIL`.
3. **Add real content before you apply.** This is the most common reason sites get rejected ("low value content"). Get real trainers and real reviews on the site: ask friends, gym members and local trainers' clients. Consider writing a few more guides; copy one of the files in `views/guides/` and register it in `lib/guides.js`. **Don't post made-up reviews.** It breaks Google's policies and consumer-protection laws such as the FTC's rule on fake reviews.
4. **Submit `https://yourdomain.com/sitemap.xml`** in Google Search Console and wait until your pages are indexed.
5. **Apply at https://adsense.google.com.** Put your `ca-pub-…` ID in `ADSENSE_CLIENT` and restart the app. This adds the verification tag and `/ads.txt` for you.
6. **Set up consent for European visitors.** In AdSense, go to *Privacy & messaging* and turn on Google's certified consent message for the EEA, UK and Switzerland. Google requires it for serving ads there. You can then set `COOKIE_NOTICE=false` if you don't want two banners.
7. **After approval,** either turn on *Auto ads* in AdSense, or create display ad units and put their slot IDs in `ADSENSE_SLOT_TOP`, `ADSENSE_SLOT_INLINE` and `ADSENSE_SLOT_SIDEBAR`.

Never click your own ads or ask anyone else to. That gets accounts banned.

### Legal note

The privacy policy and terms are solid starting templates, but they aren't legal advice. A review site about named individuals carries some defamation risk. Have a lawyer look over the legal pages before you launch, and handle removal requests promptly through the admin dashboard.

## Project layout

```
server.js            Routes and app setup
lib/db.js            SQLite schema
lib/constants.js     Specialties, tags, rating labels
lib/helpers.js       Formatting, validation and rate limiting
lib/guides.js        Guide list (bodies are in views/guides/)
views/               EJS templates (partials/ holds shared pieces)
public/              CSS, JS and favicon
```

To change the colours, edit the variables at the top of `public/css/style.css`. The accent colour is `--accent`.
