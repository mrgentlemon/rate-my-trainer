# Rate My Trainer: Design System

How Rate My Trainer looks and why. Read this before changing styles, and keep new components consistent with it. The tokens live at the top of `public/css/style.css`.

The structure follows the DESIGN.md format used in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md). The principles (oversized condensed display type, flat surfaces, pill controls and photo-led heroes) were inspired by that collection's athletic-brand analysis. The identity is our own: the name, logo, dark canvas and lime accent.

## 1. Visual theme

Dark, athletic, confident. A near-black canvas with a single lime accent. Big uppercase condensed headlines do the shouting, and everything else stays quiet and readable. Surfaces are flat: depth comes from hairline borders and photography, never drop shadows.

## 2. Colour

| Token | Value | Role |
|---|---|---|
| `--bg` | `#0b0d10` | Page canvas |
| `--surface` | `#13161b` | Cards, panels, review cards |
| `--surface-2` | `#1a1e25` | Inputs, secondary buttons, inset stat tiles |
| `--border` | `#262b34` | Default 1px hairline |
| `--border-strong` | `#353b47` | Input and button outlines |
| `--text` | `#e8eaed` | Primary text |
| `--muted` | `#9aa3af` | Secondary text, metadata |
| `--accent` | `#c6f432` | Primary buttons, display highlights, active nav, links |
| `--accent-ink` | `#0b0d10` | Text on accent |
| `--good` / `--ok` / `--bad` | `#3ddc84` / `#f5c542` / `#ff5a5f` | Rating colours (score boxes, positive and negative tags) only |

Rules:
- Lime is the only brand colour. Don't add a second accent.
- Green, yellow and red belong to ratings and tag sentiment. Never use them for buttons or decoration.

## 3. Typography

Two families, loaded from Google Fonts in `views/partials/head.ejs`:

- **Display:** `Anton` (`--font-display`). Always uppercase, weight 400, line-height 0.9–0.95, letter-spacing about 0.
- **Text:** `Inter` (`--font`), weights 400–800.

| Use | Family | Size | Notes |
|---|---|---|---|
| Hero headline | Display | `clamp(3rem, 9vw, 6.5rem)` | Home hero only. Accent the payoff words in lime. |
| Profile name | Display | `clamp(2.75rem, 7vw, 4.5rem)` | |
| Page title (`.page-title`) | Display | `clamp(2.25rem, 5.5vw, 3.5rem)` | |
| Section title (`.section-title`) | Display | `clamp(1.75rem, 3.6vw, 2.5rem)` | |
| Score and stat numerals | Display | 1.6–5.5rem | Big score, score boxes, stat tiles, calculator results |
| Article headline | Inter 800 | `clamp(2rem, 5vw, 2.8rem)` | Long guide titles stay sentence case, for readability |
| Card titles, H3 | Inter 700–800 | 1.1–1.2rem | |
| Body | Inter 400 | 16px / 1.6 | Articles use 1.05rem |
| Eyebrow, labels | Inter 700 | 0.7–0.8rem | Uppercase, letter-spacing 0.06–0.12em |

The look depends on contrast: huge display type, then a clear drop to text sizes. Don't add display type in between at body sizes.

## 4. Components

- **Buttons:** always pill-shaped (`border-radius: 999px`).
  - Default: min-height 44px, padding 10px 22px.
  - `.btn-lg`: 52px, padding 14px 32px.
  - `.btn-sm`: 36px.
  - Primary (`.btn-primary`) is lime with dark text. Secondary is `--surface-2` with a hairline. Ghost is transparent.
  - Pressed state: `scale(0.97)`.
  - **Use one primary button per screen area.** Pair it with secondary or ghost buttons, never with a second lime one.
- **Cards** (trainer, review, guide, panel): `--surface`, 1px `--border`, 12px radius, no shadow. On hover, the border turns lime. No lift or translate.
- **Score box:** solid rating colour, dark numerals in the display font, uppercase micro-label.
- **Tags and chips:** pills with a 1px tinted border and a soft tinted fill, coloured by sentiment.
- **Inputs:** `--surface-2`, 1px `--border-strong`, 8px radius, min-height 46px. On focus: lime border plus a soft lime ring.
- **Navigation:** sticky header with blurred dark glass and an inset bottom hairline. The active link gets a 2px lime underline (`box-shadow: inset 0 -2px 0`).
- **Hero:** full-bleed photo with a dark scrim (left-to-right on desktop, top-to-bottom on mobile). Headline and search sit on the dark side.
- **Callout:** 5% lime tint, 1px lime border at 30% opacity.
- **Shareable business card** (`.bcard`): 7:4 ratio. Sized in `cqw` units relative to `.bcard`, so padding sits on `.bcard-body`. Its PNG export (`public/js/main.js`) mirrors the HTML layout and must be updated with it.

## 5. Layout and spacing

- 8px base unit. Common steps: 4, 8, 12, 16, 24, 32, 48.
- Section rhythm: `--section-gap` is 48px on desktop, 40px at 960px and below, and 32px at 640px and below.
- Container max width is 1140px with 16px side padding. Articles max out at 740px with a 300px sidebar.
- Grids: trainer and guide cards are 1-up, then 2-up at 640–720px, then 3-up at 980px.

## 6. Depth

- Level 0: flat surface.
- Level 1: 1px hairline (`--border`).
- Level 2: sticky bars use an inset bottom hairline.
- `--shadow` is intentionally `none`. Don't add drop shadows to cards or buttons.

## 7. Do's and don'ts

Do:
- Use the display font in uppercase for headlines and big numbers.
- Keep pill shapes for every button and chip.
- Let photography and type create emphasis.
- Use the `hidden` attribute to hide elements. The global `[hidden]` rule guarantees it wins over component `display` values.

Don't:
- Add drop shadows, gradients on cards, or hover lift effects.
- Use rating colours (green, yellow, red) for anything except ratings and tag sentiment.
- Put two lime primary buttons side by side.
- Set long article titles or body copy in the display font.
- Copy another brand's logo, name, colours or typefaces.

## 8. Responsive

- Breakpoints in use: 520, 640, 720, 760, 860, 900, 960, 980 and 1000px.
- Below 640px, the header search drops to its own row.
- Below 900px, the hero scrim runs top-to-bottom.
- Touch targets are at least 44px tall.
