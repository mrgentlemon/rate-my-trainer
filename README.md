# Rate My Trainer

A dark-themed review site for personal trainers, similar in spirit to Rate My Professor. Visitors search for trainers, read structured reviews and post anonymous ratings.

**Stack:** Cloudflare Workers, with [Hono](https://hono.dev) for routing, Cloudflare D1 (SQLite) for the database, and EJS page templates that are precompiled at build time. Static files in `public/` are served from Cloudflare's CDN.

## Run it locally

1. Install Node.js 20 or newer.
2. In this folder, run:
   ```
   npm install
   copy .dev.vars.example .dev.vars      (macOS/Linux: cp .dev.vars.example .dev.vars)
   npm run dev
   ```
3. Open http://localhost:8787.

Local development uses a simulated D1 database stored in `.wrangler/`. The tables are created automatically on the first request.

## Deploy to Cloudflare

### 1. Create the database (one time)

1. In the Cloudflare dashboard, go to **Storage & Databases → D1 SQL Database → Create**.
2. Name it `rate-my-trainer`.
3. That's it. `wrangler.jsonc` refers to the database by name, so no ID needs to be copied. If you skip this step, the first deploy creates the database for you.

You don't need to create any tables. The Worker creates them the first time it runs.

### 2. Connect the GitHub repo (one time)

In **Workers & Pages**, connect this repository. Keep the default build settings: the deploy command is `npx wrangler deploy`. The Worker's name in Cloudflare must match `"name"` in `wrangler.jsonc`, which is `rate-my-trainer`.

Every push to `main` then deploys automatically.

### 3. Add your settings

In **Workers & Pages → rate-my-trainer → Settings → Variables and Secrets**, add:

| Name | Type | Value |
|---|---|---|
| `SECRET` | Secret | A long random string |
| `ADMIN_PASSWORD` | Secret | Password for `/admin` (username `admin`) |
| `CONTACT_EMAIL` | Text | Your public contact email |
| `ADSENSE_CLIENT` | Text | Your AdSense publisher ID, once you have one |
| `MODERATE_REVIEWS` | Text | `true` to approve every review before it goes live |

`keep_vars` is set in `wrangler.jsonc`, so deploys won't overwrite these. See `.dev.vars.example` for every option.

### 4. Domain

The site runs at **https://rate-my-trainer.com**. The domain is registered with Cloudflare. Both `rate-my-trainer.com` and `www.rate-my-trainer.com` are attached to the Worker as Custom Domains, under **Workers & Pages → rate-my-trainer → Settings → Domains & Routes**. Cloudflare creates their DNS records and HTTPS certificates automatically.

`SITE_URL` is set to `https://rate-my-trainer.com` in `wrangler.jsonc`. Canonical links, the sitemap and link previews use it. Visits to `www.rate-my-trainer.com` or the `workers.dev` address are permanently redirected to the main domain, so Google sees a single site.

## Features

- Search by trainer name, gym, city or specialty, with sorting and pagination
- Trainer profiles showing overall quality, a "would train again" percentage, knowledge, intensity, a rating distribution and top tags
- A review form with 1–5 scales, format, duration, goal, up to 3 tags and a written comment
- Anyone can add a trainer, with a duplicate check on name and city
- Shareable profiles:
  - A Share button on every profile (the phone's share sheet, or copy link on desktop)
  - A business-card page at `/card/<id>` with the trainer's rating, top positive tags and a QR code. The QR opens either their reviews or the review form.
  - Downloads: a card image (PNG, 3.5×2 in at 300 dpi), the QR code as PNG or SVG, and a printable sheet of 8 cards
  - Short links for QR codes and bios: `/t/<id>` (profile) and `/t/<id>/rate` (review form)
- Moderation:
  - Links, emails and phone numbers are blocked in reviews
  - Honeypot fields stop bots
  - Per-visitor hourly limits, stored in D1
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
| Mobile-friendly and fast | Responsive layout, server-rendered HTML served from Cloudflare's edge |

### What you need to do

1. **Use a real domain.** AdSense won't approve a `*.workers.dev` address.
2. **Add real content before you apply.** This is the most common reason sites get rejected ("low value content"). Get real trainers and real reviews on the site. To add a guide, create a file in `views/guides/` and register it in `src/guides.js`. **Don't post made-up reviews.** It breaks Google's policies and consumer-protection laws such as the FTC's rule on fake reviews.
3. **Submit `https://yourdomain.com/sitemap.xml`** in Google Search Console.
4. **Apply at https://adsense.google.com.** Then set `ADSENSE_CLIENT` in Cloudflare. This adds the verification tag and `/ads.txt`.
5. **Set up consent for European visitors.** In AdSense, go to *Privacy & messaging* and turn on Google's certified consent message for the EEA, UK and Switzerland. You can then set `COOKIE_NOTICE=false`.
6. **After approval,** either turn on *Auto ads*, or create display ad units and set `ADSENSE_SLOT_TOP`, `ADSENSE_SLOT_INLINE` and `ADSENSE_SLOT_SIDEBAR`.

Never click your own ads.

### Legal note

The privacy policy and terms are starting templates, not legal advice. A review site about named individuals carries some defamation risk. Have a lawyer look over the legal pages before you launch.

## Project layout

```
src/worker.js                Routes and app logic (Hono)
src/schema.js                D1 tables (created automatically)
src/constants.js             Specialties, tags, rating labels
src/helpers.js               Formatting and validation
src/guides.js                Guide list (bodies are in views/guides/)
scripts/build-templates.js   Precompiles views/*.ejs into src/templates.generated.js
views/                       EJS templates (partials/ holds shared pieces)
public/                      CSS, JS and favicon (served as static assets)
wrangler.jsonc               Cloudflare config
```

If a template needs a new variable, add its name to `LOCALS` in `scripts/build-templates.js`.

## Image credits

`public/images/gym-ropes.jpg` is ["two person inside gym exercising"](https://unsplash.com/photos/two-person-inside-gym-exercising-buWcS7G1_28) by [Meghan Holmes](https://unsplash.com/@yellowteapot) on Unsplash. It is used under the [Unsplash License](https://unsplash.com/license): free for commercial use, attribution not required (credited here as good practice). The license does not allow selling the photo unaltered or using it to build a competing photo service.

To change the colours, edit the variables at the top of `public/css/style.css`. The accent colour is `--accent`.
