# Elite Clinics — front end

Static site for Elite Clinics, the aesthetic-medicine practice of Dr. Jhossy Villanueva
at Anselmostraat 92, 2018 Antwerpen.

Nineteen Dutch routes plus a full English mirror, generated from JSON content into plain
HTML. No framework, no CMS, no backend. Booking hands off to the practice's live
Clinicminds scheduler.

## Local

```bash
npm install          # only needed for the audit tooling
npm run build        # content/ + partials/gen.mjs → dist/
npm run serve        # http://localhost:4213
```

The preview server gzips text responses, because GitHub Pages does — without it every
local performance measurement is wrong in the direction of "inline everything".

## Build inputs

| Command | What it does | When to re-run |
|---|---|---|
| `npm run build` | Generates `dist/` from `content/*.json` | Every content or template change |
| `npm run images` | Crops, grades and encodes the responsive ladder | Only when `source-images/` changes |
| `npm run fonts` | Fetches and self-hosts the two typefaces | Once |
| `npm run og` | Renders the seven 1200×630 social cards | When page titles change |
| `npm run audit` | axe, overflow, links, CLS, reduced-motion, no-JS | Before every deploy |
| `npm run shots` | Screenshots every route at 390 and 1440 | For design review |

`images`, `og` and `shots` need `ffmpeg` and Chrome on PATH. Their outputs are committed,
so a plain `npm run build` is enough for a normal change.

## Content

Everything editable lives in `content/`:

- `site.json` — business facts, hours, routes, the booking URL, every UI string in NL and EN
- `treatments.json` — the twelve treatments, both languages, with `signoff` and `confidence` flags
- `prices.json` — the price list
- `faq.json`, `pages.json` — the remaining copy

**The booking URL appears exactly once**, in `site.json`. If Clinicminds ever changes,
that one line changes and all 38 pages follow.

## Deploy

`.github/workflows/pages.yml` builds and publishes on every push to `main`.

The generator takes two environment variables so the same source can serve a project
Pages URL or the real domain:

```bash
BASE=/elite-clinics ORIGIN=https://fietsenrekk.github.io/elite-clinics node partials/gen.mjs
```

For the production domain, drop `BASE` and set `ORIGIN=https://eliteclinicsbe.com`.

## Switching prices off

Belgian rules on advertising aesthetic medicine may affect whether a public price list is
allowed — see `CLIENT_ACTIONS.md`. The page is built so this is a build flag, not a
redesign:

```bash
PRICES=off npm run build
```

`/tarieven/` then keeps its position in the navigation and its layout, and says prices are
discussed at consultation.

## Notes for whoever picks this up

- `assets/css/site.css` contains a `CRITICAL-END` marker. Everything above it is inlined
  into every page's `<head>`; everything below loads asynchronously. Keep at-rules whole
  on either side of that line.
- The reveal states are gated behind a `.js` class set inline in `<head>`. With scripts
  blocked, nothing is hidden. Do not write `.rv { opacity: 0 }` without the `.js` prefix.
- `source-images/` holds the client's original files. They are the input to the pipeline,
  not the served assets.
