#!/usr/bin/env node
/* ============================================================================
   ELITE CLINICS — static site generator
   ----------------------------------------------------------------------------
     node partials/gen.mjs                → build into dist/ at "/"
     BASE=/elite-clinics node partials/gen.mjs   → build for a project Pages URL

   Emits 19 Dutch routes, a full English mirror, a 404, a sitemap and robots.
   No framework: the output is HTML that renders complete with JS disabled.
   ========================================================================= */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const read = (p) => JSON.parse(readFileSync(join(ROOT, 'content', p), 'utf8'));

const site = read('site.json');
const treatments = read('treatments.json');
const prices = read('prices.json');
const faq = read('faq.json');
const pages = read('pages.json');
const IMG = read('images.json');

const BASE = (process.env.BASE || '').replace(/\/$/, '');
const ORIGIN = process.env.ORIGIN || 'https://eliteclinicsbe.com';
const LANGS = ['nl', 'en'];
const PUBLISH_PRICES = process.env.PRICES !== 'off';

/* ── helpers ─────────────────────────────────────────────────────────────── */
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (s = '') => esc(s).replace(/'/g, '&#39;');

/** Absolute in-site path, prefixed with the deploy base. */
const u = (path = '') => {
  const p = String(path).replace(/^\/+/, '');
  return `${BASE}/${p}`.replace(/\/{2,}/g, '/');
};

/* Critical CSS: the part of the stylesheet that paints the first viewport goes
   inline; the remainder is fetched without blocking the render. Split on the
   marker in site.css rather than by a heuristic, so it stays reviewable.

   The @font-face urls are relative to the stylesheet. Inlined into a document at
   /behandelingen/botox/ they would resolve against the page instead and 404, so
   they are rewritten to absolute site paths on the way in. */
const CSS = readFileSync(join(ROOT, 'assets', 'css', 'site.css'), 'utf8');
const CSS_MARK = '/* ===== CRITICAL-END';
if (!CSS.includes(CSS_MARK)) throw new Error('site.css is missing the CRITICAL-END marker');
const CSS_CRITICAL = CSS.slice(0, CSS.indexOf(CSS_MARK))
  .replace(/\/\*[\s\S]*?\*\//g, '')                    // comments carry no weight at runtime
  .replace(/url\(["']?\.\.\/([^"')]+)["']?\)/g, (_, p) => `url("${u('assets/' + p)}")`)
  .replace(/\s*\n\s*/g, '\n').trim();

/** Route for a page key in a language. NL lives at the root, EN under /en. */
function route(key, lang, slug) {
  const seg = site.routes[key]?.[lang] ?? '';
  const parts = [lang === 'en' ? 'en' : null, seg || null, slug || null].filter(Boolean);
  return u(parts.length ? parts.join('/') + '/' : '');
}

const canonical = (path) => ORIGIN.replace(/\/$/, '') + (BASE ? path.slice(BASE.length) : path);

/* ── <picture> ───────────────────────────────────────────────────────────────
   AVIF first, then WebP, JPEG last. Width and height are always declared, so
   the box is reserved before a byte of image arrives — this is most of why CLS
   stays at zero. */
function picture({ id, alt, sizes, className = '', priority = false, ratio }) {
  const m = IMG[id];
  if (!m) throw new Error(`unknown image: ${id}`);
  const set = (ext) => m.widths.map((w) => `${u(`assets/img/${id}-${w}.${ext}`)} ${w}w`).join(', ');
  const fallbackW = m.widths[Math.min(2, m.widths.length - 1)];
  const h = Math.round(fallbackW / (ratio || m.ratio));

  return `<picture class="${className}">
      <source type="image/avif" srcset="${set('avif')}" sizes="${sizes}">
      <source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">
      <img src="${u(`assets/img/${id}-${fallbackW}.jpg`)}" srcset="${set('jpg')}" sizes="${sizes}"
           width="${fallbackW}" height="${h}" alt="${attr(alt)}"
           ${priority ? 'fetchpriority="high" decoding="sync"' : 'loading="lazy" decoding="async"'}>
    </picture>`;
}

/** The frame that the image scale-reveals inside. */
const frame = (opts) =>
  `<div class="frame frame--rv frame--par">${picture({ ...opts, className: '' })}</div>`;

/* ── the brand line ──────────────────────────────────────────────────────────
   One continuous stroke, drawn on entry. It is the only decorative element on
   the site and it appears exactly three times per page at most. */
const STROKES = {
  // a long, shallow signature sweep
  divider: `<svg class="stroke stroke--draw" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 42 C 180 42, 240 12, 420 12 S 700 48, 880 40 S 1080 14, 1200 20"/>
    </svg>`,
  // the closing gesture: a single loop, echoing the hair-loop in the wordmark
  loop: `<svg class="stroke stroke--draw" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 96 C 210 96, 300 24, 470 24 C 604 24, 640 92, 556 96 C 486 99, 494 30, 640 26 C 830 21, 950 74, 1200 58"/>
    </svg>`,
};

/* ── booking ─────────────────────────────────────────────────────────────────
   Single source of truth. Every booking control on the site is this function;
   if Clinicminds ever changes, content/site.json changes and nothing else. */
// width/height are on the element as well as in CSS: an inline SVG with only a
// viewBox falls back to 300×150 anywhere the CSS does not reach it.
const EXT_ICON = `<svg class="ico" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M4 2h6v6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10 2 3 9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M8 10H2V4" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>`;

function booking(lang, variant = 'primary', label) {
  const t = site.ui[lang];
  const cls = variant === 'ghost' ? 'btn btn--ghost' : 'btn btn--primary';
  return `<a class="${cls}" href="${attr(site.booking.url)}" target="_blank" rel="noopener noreferrer"
     data-cta="booking" data-cta-location="${variant}">${esc(label || t.book)}${EXT_ICON}<span class="vh"> — ${esc(t.bookHint)}</span></a>`;
}

/* ── hours ───────────────────────────────────────────────────────────────── */
function hoursList(lang, cls = 'hours') {
  const t = site.ui[lang];
  return `<dl class="${cls}">` + site.hours.map((h) => {
    const val = h.closed ? t.closed : h.byAppointment ? t.byAppointment : `${h.opens}–${h.closes}`;
    return `<div class="hrow${h.closed ? ' hrow--closed' : ''}"><dt>${esc(h[lang])}</dt><dd>${esc(val)}</dd></div>`;
  }).join('') + `</dl>`;
}

/* ── chrome ──────────────────────────────────────────────────────────────── */
function header(lang, current, slugs) {
  const t = site.ui[lang];
  const nav = site.nav[lang];

  const links = nav.map((n) =>
    `<a href="${route(n.key, lang)}"${current === n.key ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`).join('');

  return `<header class="header">
    <div class="wrap header__in">
      <a class="brand" href="${route('home', lang)}" aria-label="Elite Clinics — ${lang === 'nl' ? 'startpagina' : 'home'}">
        <img src="${u('assets/img/wordmark.png')}" width="684" height="60" alt="Elite Clinics" fetchpriority="high">
      </a>
      <nav class="nav" aria-label="${lang === 'nl' ? 'Hoofdmenu' : 'Main menu'}">${links}</nav>
      <div class="header__end">
        <p class="lang">${langLinks(lang, current, slugs)}</p>
        ${booking(lang, 'primary')}
        <button class="burger" type="button" aria-expanded="false" aria-controls="menu">
          <span></span><span></span><span></span>
          <span class="vh">${esc(t.menu)}</span>
        </button>
      </div>
    </div>
    <span class="progress" aria-hidden="true"></span>
  </header>
  ${menuPanel(lang, current, slugs)}`;
}

/** Language switch. Language *names*, never flags — a flag is a country.
    `slugs` carries the per-language slug so the switch lands on the same
    treatment rather than dumping the reader back on the index. */
function langLinks(lang, current, slugs) {
  return LANGS.map((l) =>
    `<a href="${route(current, l, slugs?.[l])}" hreflang="${l === 'nl' ? 'nl-BE' : 'en'}" lang="${l}"
        ${l === lang ? 'aria-current="true"' : ''}>${l === 'nl' ? 'NL' : 'EN'}<span class="vh"> — ${esc(site.ui[l][l === 'nl' ? 'dutch' : 'english'])}</span></a>`)
    .join('<span aria-hidden="true">/</span>');
}

function menuPanel(lang, current, slugs) {
  const t = site.ui[lang];
  const b = site.business;
  const links = site.nav[lang].map((n) =>
    `<a href="${route(n.key, lang)}"${current === n.key ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`).join('');
  return `<div class="menu" id="menu" hidden>
    <nav class="menu__nav" aria-label="${lang === 'nl' ? 'Menu' : 'Menu'}">${links}</nav>
    <div>${booking(lang, 'primary')}</div>
    <div class="menu__foot">
      <p class="lang">${langLinks(lang, current, slugs)}</p>
      <p><a href="${attr(b.phoneHref)}">${esc(b.phone)}</a><br><a href="mailto:${attr(b.email)}">${esc(b.email)}</a></p>
      <p>${esc(b.address.street)}, ${esc(b.address.postal)} ${esc(b.address.city)}</p>
    </div>
  </div>`;
}

function actionBar(lang) {
  const t = site.ui[lang];
  const b = site.business;
  return `<nav class="bar" aria-label="${lang === 'nl' ? 'Snelle acties' : 'Quick actions'}">
    <a href="${attr(site.booking.url)}" target="_blank" rel="noopener noreferrer" data-cta="booking" data-cta-location="bar">${esc(t.book)}${EXT_ICON}</a>
    <a href="${attr(b.phoneHref)}" data-cta="call">${esc(t.call)}</a>
  </nav>`;
}

function footer(lang) {
  const t = site.ui[lang];
  const b = site.business;
  const nav = site.nav[lang].map((n) => `<li><a href="${route(n.key, lang)}">${esc(n.label)}</a></li>`).join('');
  const top = treatments.slice(0, 6).map((tr) =>
    `<li><a href="${route('treatments', lang, tr.slug[lang])}">${esc(tr[lang].name)}</a></li>`).join('');

  return `<footer class="footer">
    <div class="wrap">
      <div class="footer__grid">
        <div class="footer__col">
          <img class="footer__mark" src="${u('assets/img/logo.png')}" width="711" height="338" alt="Elite Clinics" loading="lazy">
          <address class="small">
            ${esc(b.address.street)}<br>${esc(b.address.postal)} ${esc(b.address.city)}<br>${esc(b.address.countryName[lang])}
          </address>
          <p class="small"><a href="${attr(b.phoneHref)}">${esc(b.phone)}</a><br>
             <a href="mailto:${attr(b.email)}">${esc(b.email)}</a></p>
        </div>
        <div class="footer__col">
          <p class="eyebrow">${esc(lang === 'nl' ? 'Pagina’s' : 'Pages')}</p>
          <ul class="small">${nav}</ul>
        </div>
        <div class="footer__col">
          <p class="eyebrow">${esc(lang === 'nl' ? 'Behandelingen' : 'Treatments')}</p>
          <ul class="small">${top}<li><a href="${route('treatments', lang)}">${esc(t.allTreatments)} →</a></li></ul>
        </div>
        <div class="footer__col">
          <p class="eyebrow">${esc(t.hours)}</p>
          ${hoursList(lang, 'hours small')}
          <p>${booking(lang, 'ghost')}</p>
        </div>
      </div>
      <div class="footer__base">
        <p>© ${new Date().getFullYear()} Elite Clinics. ${esc(t.copyright)}</p>
        <p>${esc(t.vatLabel)} ${esc(b.vat)}</p>
        <p><a href="${attr(b.instagram)}" target="_blank" rel="noopener noreferrer">Instagram ${esc(b.instagramHandle)}</a></p>
      </div>
    </div>
  </footer>`;
}

/* ── document ────────────────────────────────────────────────────────────── */
function page({ lang, current, slug, slugs, meta, body, jsonld = [], preload, og = 'og-home' }) {
  const t = site.ui[lang];
  const path = route(current, lang, slug);
  const alt = LANGS.map((l) =>
    `<link rel="alternate" hreflang="${l === 'nl' ? 'nl-BE' : 'en'}" href="${canonical(route(current, l, slugs?.[l] ?? slug))}">`).join('\n  ');

  return `<!doctype html>
<html lang="${lang === 'nl' ? 'nl-BE' : 'en'}" class="no-js">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(meta.title)}</title>
  <meta name="description" content="${attr(meta.description)}">
  <link rel="canonical" href="${canonical(path)}">
  ${alt}
  <link rel="alternate" hreflang="x-default" href="${canonical(route(current, 'nl', slugs?.nl ?? slug))}">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Elite Clinics">
  <meta property="og:locale" content="${lang === 'nl' ? 'nl_BE' : 'en_GB'}">
  <meta property="og:title" content="${attr(meta.title)}">
  <meta property="og:description" content="${attr(meta.description)}">
  <meta property="og:url" content="${canonical(path)}">
  <meta property="og:image" content="${canonical(u(`assets/og/${og}.jpg`))}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${canonical(u(`assets/og/${og}.jpg`))}">

  <meta name="theme-color" content="#FAF7F5">
  <link rel="icon" href="${u('assets/img/favicon.svg')}" type="image/svg+xml">
  <link rel="apple-touch-icon" href="${u('assets/img/apple-touch-icon.png')}">

  <link rel="preconnect" href="${attr(site.booking.origin)}" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="${u('assets/fonts/cormorant-300-latin.woff2')}" crossorigin>
  ${preload ? `<link rel="preload" as="image" href="${preload.href}" imagesrcset="${preload.srcset}" imagesizes="${preload.sizes}" fetchpriority="high" type="image/avif">` : ''}
  <style>${CSS_CRITICAL}</style>
  <link rel="stylesheet" href="${u('assets/css/site.css')}" media="print" onload="this.media='all';this.onload=null">
  <noscript><link rel="stylesheet" href="${u('assets/css/site.css')}"></noscript>
  <script>document.documentElement.className='js';</script>
  ${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n  ')}
</head>
<body>
  <a class="skip" href="#main">${esc(t.skip)}</a>
  ${header(lang, current, slugs)}
  <main id="main">${body}</main>
  ${footer(lang)}
  ${actionBar(lang)}
  <script src="${u('assets/js/motion.js')}" defer></script>
</body>
</html>
`;
}

/* ── structured data ─────────────────────────────────────────────────────── */
function clinicLd(lang) {
  const b = site.business;
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalClinic',
    '@id': ORIGIN + '/#clinic',
    name: b.name,
    url: ORIGIN + '/',
    telephone: b.phone,
    email: b.email,
    vatID: b.vat,
    image: canonical(u('assets/img/hero-doctor-1200.jpg')),
    medicalSpecialty: 'PlasticSurgery',
    address: {
      '@type': 'PostalAddress',
      streetAddress: b.address.street,
      postalCode: b.address.postal,
      addressLocality: b.address.city,
      addressRegion: b.address.region,
      addressCountry: b.address.country,
    },
    geo: { '@type': 'GeoCoordinates', latitude: b.address.lat, longitude: b.address.lon },
    sameAs: [b.instagram],
    openingHoursSpecification: site.hours.filter((h) => h.opens).map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${{ Mo: 'Monday', Tu: 'Tuesday', We: 'Wednesday', Th: 'Thursday', Fr: 'Friday', Sa: 'Saturday', Su: 'Sunday' }[h.code]}`,
      opens: h.opens, closes: h.closes,
    })),
    employee: { '@id': ORIGIN + '/#physician' },
    availableService: treatments.map((t) => ({ '@type': 'MedicalTherapy', name: t[lang].name })),
  };
}

function physicianLd(lang) {
  const d = site.business.doctor;
  return {
    '@context': 'https://schema.org',
    '@type': 'Physician',
    '@id': ORIGIN + '/#physician',
    name: d.name,
    jobTitle: d.title[lang],
    image: canonical(u('assets/img/doctor-portrait-1200.jpg')),
    medicalSpecialty: 'PlasticSurgery',
    alumniOf: { '@type': 'CollegeOrUniversity', name: d.alumniOf },
    worksFor: { '@id': ORIGIN + '/#clinic' },
    address: clinicLd(lang).address,
  };
}

const crumbsLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: canonical(it.path) })),
});

/* ── shared blocks ───────────────────────────────────────────────────────── */
const eyebrow = (s, cls = '') => `<p class="eyebrow ${cls}">${esc(s)}</p>`;

function ctaSection(lang, title, bodyText) {
  const t = site.ui[lang];
  const b = site.business;
  return `<section class="section section--ink">
    <div class="wrap">
      <div class="rv" style="max-width:34ch">
        ${eyebrow(t.bookLong)}
        <h2 class="display" style="margin-top:var(--s-4)">${esc(title)}</h2>
        <p class="lede" style="margin-top:var(--s-5)">${esc(bodyText)}</p>
      </div>
      <div class="rv rv-1" style="display:flex;flex-wrap:wrap;gap:var(--s-3);margin-top:var(--s-7)">
        ${booking(lang, 'primary')}
        <a class="btn btn--ghost" href="${attr(b.phoneHref)}" data-cta="call">${esc(b.phone)}</a>
        <a class="btn btn--ghost" href="${attr(b.whatsapp)}" target="_blank" rel="noopener noreferrer" data-cta="whatsapp">${esc(site.ui[lang].whatsapp)}${EXT_ICON}</a>
      </div>
      <div class="rv rv-2" style="margin-top:var(--s-9)">${STROKES.loop}</div>
    </div>
  </section>`;
}

const GROUPS = {
  botox: { nl: 'Botox', en: 'Botox' },
  fillers: { nl: 'Fillers en contour', en: 'Fillers and contour' },
  skin: { nl: 'Huid en laser', en: 'Skin and laser' },
  regenerative: { nl: 'Regeneratief', en: 'Regenerative' },
};

function treatmentList(lang, { withSub = true } = {}) {
  const t = site.ui[lang];
  let n = 0;
  const order = ['botox', 'fillers', 'skin', 'regenerative'];
  return `<div class="tlist">` + order.map((g) => {
    const items = treatments.filter((x) => x.group === g);
    if (!items.length) return '';
    return `<div class="tlist__group rv">
      ${eyebrow(GROUPS[g][lang], 'tlist__label eyebrow--stone')}
      ${items.map((tr) => {
        n += 1;
        const c = tr[lang];
        return `<a class="trow" href="${route('treatments', lang, tr.slug[lang])}">
          <span class="trow__n" aria-hidden="true">${String(n).padStart(2, '0')}</span>
          <span>
            <span class="trow__name">${esc(c.name)}</span>
            ${withSub ? `<span class="trow__sub">${esc(c.lede)}</span>` : ''}
          </span>
          <span class="trow__meta">${esc(t.from)} €${tr.priceFrom}</span>
        </a>`;
      }).join('')}
    </div>`;
  }).join('') + `</div>`;
}

/* ── pages ───────────────────────────────────────────────────────────────── */
function home(lang) {
  const c = pages.home[lang];
  const t = site.ui[lang];
  const b = site.business;
  const review = pages.reviews.filter((r) => r.publish);

  const heroSizes = '(min-width: 60em) 44vw, 100vw';
  const body = `
  <section class="hero">
    <div class="wrap hero__in">
      <div class="hero__copy">
        <div class="rv">${eyebrow(c.eyebrow)}</div>
        <h1 class="display rv rv-1">${esc(c.h1)}</h1>
        <p class="lede rv rv-2">${esc(c.lede)}</p>
        <div class="hero__actions rv rv-3">
          ${booking(lang, 'primary')}
          <a class="btn btn--ghost" href="${route('treatments', lang)}">${esc(t.allTreatments)}</a>
        </div>
      </div>
      <div class="hero__media">
        <div class="frame">${picture({ id: 'hero-doctor', alt: c.heroAlt, sizes: heroSizes, priority: true })}</div>
      </div>
    </div>
  </section>

  <section class="section section--tight section--warm">
    <div class="wrap">
      <div class="grid grid--split">
        <div class="rv">
          ${eyebrow(c.philosophyEyebrow)}
          <blockquote class="quote" style="margin-top:var(--s-5)">
            <p>${esc(c.philosophyQuote)}</p>
            <footer>${esc(c.philosophyAttrib)}</footer>
          </blockquote>
        </div>
        <div class="prose rv rv-1">${c.philosophyBody.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>
      <div class="rv rv-2" style="margin-top:var(--s-9)">${STROKES.divider}</div>
    </div>
  </section>

  <section class="section" id="behandelingen">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.treatmentsEyebrow)}
        <h2 class="display">${esc(c.treatmentsTitle)}</h2>
        <p class="lede">${esc(c.treatmentsLede)}</p>
      </div>
      <div style="margin-top:var(--s-8)">${treatmentList(lang, { withSub: false })}</div>
      <p style="margin-top:var(--s-6)"><a class="link" href="${route('prices', lang)}">${esc(lang === 'nl' ? 'Bekijk alle tarieven' : 'See all prices')}</a></p>
    </div>
  </section>

  <section class="band">
    ${frame({ id: 'band-precision', alt: c.bandAlt, sizes: '100vw' })}
    <div class="wrap"><p class="band__cap">${esc(c.bandCaption)}</p></div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="grid grid--split">
        <div class="rv">
          <div class="frame frame--rv frame--par" style="aspect-ratio:4/5">
            ${picture({ id: 'doctor-portrait', alt: c.doctorAlt, sizes: '(min-width: 60em) 42vw, 100vw' })}
          </div>
        </div>
        <div class="stack rv rv-1">
          ${eyebrow(c.doctorEyebrow)}
          <h2 class="display">${esc(c.doctorTitle)}</h2>
          <p class="lede">${esc(c.doctorLede)}</p>
          <p><a class="link" href="${route('about', lang)}">${esc(c.doctorLink)}</a></p>
        </div>
      </div>
    </div>
  </section>

  ${review.length ? `<section class="section section--tight section--warm">
    <div class="wrap">
      <div class="head rv">
        ${eyebrow(c.reviewsEyebrow)}
        <h2 class="display">${esc(c.reviewsTitle)}</h2>
      </div>
      <div style="margin-top:var(--s-7);display:grid;gap:var(--s-8)">
        ${review.map((r, i) => `<blockquote class="quote rv rv-${i + 1}">
          <p>“${esc(r[lang])}”</p><footer>${esc(r.name)}</footer>
        </blockquote>`).join('')}
      </div>
    </div>
  </section>` : ''}

  <section class="section">
    <div class="wrap grid grid--split">
      <div class="stack rv">
        ${eyebrow(c.practicalEyebrow)}
        <h2 class="display">${esc(c.practicalTitle)}</h2>
        <p class="lede">${esc(c.practicalBody)}</p>
        <address class="small muted" style="font-style:normal">
          ${esc(b.address.street)}<br>${esc(b.address.postal)} ${esc(b.address.city)}
        </address>
        <p><a class="link" href="${route('contact', lang)}">${esc(lang === 'nl' ? 'Route en contact' : 'Directions and contact')}</a></p>
      </div>
      <div class="rv rv-1">
        ${eyebrow(t.hours, 'eyebrow--stone')}
        <div style="margin-top:var(--s-4)">${hoursList(lang)}</div>
      </div>
    </div>
  </section>

  ${ctaSection(lang, c.ctaTitle, c.ctaBody)}`;

  const m = IMG['hero-doctor'];
  return page({
    lang, current: 'home', meta: c.meta, body, og: 'og-home',
    preload: {
      href: u(`assets/img/hero-doctor-1200.avif`),
      srcset: m.widths.map((w) => `${u(`assets/img/hero-doctor-${w}.avif`)} ${w}w`).join(', '),
      sizes: heroSizes,
    },
    jsonld: [clinicLd(lang), physicianLd(lang), {
      '@context': 'https://schema.org', '@type': 'WebSite', name: 'Elite Clinics',
      url: ORIGIN + '/', inLanguage: lang === 'nl' ? 'nl-BE' : 'en',
    }],
  });
}

function treatmentsIndex(lang) {
  const c = pages.treatmentsIndex[lang];
  const t = site.ui[lang];
  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.h1)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>
    </div>
  </section>
  <section class="band">
    ${frame({ id: 'band-precision', alt: c.bandAlt, sizes: '100vw' })}
  </section>
  <section class="section">
    <div class="wrap">${treatmentList(lang)}</div>
  </section>
  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'treatments', meta: c.meta, body, og: 'og-treatments',
    jsonld: [crumbsLd([
      { name: lang === 'nl' ? 'Home' : 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('treatments', lang) },
    ])],
  });
}

function treatmentPage(tr, lang) {
  const c = tr[lang];
  const t = site.ui[lang];
  const f = tr.facts[lang];
  const others = treatments.filter((x) => x.id !== tr.id && x.group === tr.group).slice(0, 3);
  const fallback = treatments.filter((x) => x.id !== tr.id).slice(0, 3);
  const related = (others.length ? others : fallback);

  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <p class="rv"><a class="link link--quiet small" href="${route('treatments', lang)}">← ${esc(t.backToTreatments)}</a></p>
      <div class="head head--wide rv rv-1" style="margin-top:var(--s-6)">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.name)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>
      <div class="hero__actions rv rv-2" style="margin-top:var(--s-6)">
        ${booking(lang, 'primary')}
        <a class="btn btn--ghost" href="${route('prices', lang)}">${esc(t.from)} €${tr.priceFrom}</a>
      </div>
      <dl class="tfacts rv rv-3" style="margin-top:var(--s-8)">
        <div class="tfact"><dt class="eyebrow eyebrow--stone">${esc(t.duration)}</dt><dd>${esc(f.duration)}</dd></div>
        <div class="tfact"><dt class="eyebrow eyebrow--stone">${esc(t.downtime)}</dt><dd>${esc(f.downtime)}</dd></div>
        <div class="tfact"><dt class="eyebrow eyebrow--stone">${esc(t.result)}</dt><dd>${esc(f.result)}</dd></div>
        <div class="tfact"><dt class="eyebrow eyebrow--stone">${esc(t.priceLabel)}</dt><dd>${tr.priceFrom ? `${esc(t.from)} €${tr.priceFrom}` : '—'}</dd></div>
      </dl>
    </div>
  </section>

  ${tr.image ? `<section class="band">${frame({ id: tr.image, alt: c.name + ' — Elite Clinics', sizes: '100vw', ratio: 2.35 })}</section>` : ''}

  <section class="section${tr.image ? '' : ' section--tight'}">
    <div class="wrap grid grid--split">
      <div class="rv">${eyebrow(lang === 'nl' ? 'De behandeling' : 'The treatment')}</div>
      <div class="stack--lg rv rv-1">
        <div class="prose">${c.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        ${c.bullets?.length ? `<ul class="blist">${c.bullets.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>
  </section>

  <section class="section section--tight section--warm">
    <div class="wrap">
      <div class="head rv">${eyebrow(t.relatedTreatments)}</div>
      <div style="margin-top:var(--s-5)">
        <div class="tlist"><div class="tlist__group">
        ${related.map((r, i) => `<a class="trow" href="${route('treatments', lang, r.slug[lang])}">
            <span class="trow__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
            <span><span class="trow__name">${esc(r[lang].name)}</span></span>
            <span class="trow__meta">${esc(t.from)} €${r.priceFrom}</span>
          </a>`).join('')}
        </div></div>
      </div>
    </div>
  </section>

  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'treatments', slug: tr.slug[lang], slugs: tr.slug, meta: c.meta, body, og: 'og-treatments',
    jsonld: [
      {
        '@context': 'https://schema.org', '@type': 'MedicalTherapy',
        name: c.name, description: c.lede,
        provider: { '@id': ORIGIN + '/#clinic' },
        performerType: site.business.doctor.title[lang],
      },
      crumbsLd([
        { name: 'Home', path: route('home', lang) },
        { name: pages.treatmentsIndex[lang].eyebrow, path: route('treatments', lang) },
        { name: c.name, path: route('treatments', lang, tr.slug[lang]) },
      ]),
    ],
  });
}

function pricesPage(lang) {
  const c = pages.pricesPage[lang];
  const t = site.ui[lang];

  const table = PUBLISH_PRICES ? `
    <div class="prices" style="margin-top:var(--s-8)">
      ${prices.groups.map((g) => `<section class="pgroup rv">
        ${eyebrow(g[lang], 'pgroup__label')}
        <dl>
          ${g.items.map((it) => `<div class="prow">
            <dt>${esc(it[lang])}</dt>
            <dd>${it.from ? `<span class="prow__from">${esc(t.from)}</span>` : ''}<b>€${it.price}</b></dd>
          </div>`).join('')}
        </dl>
      </section>`).join('')}
    </div>
    <p class="small muted pnote rv" style="margin-top:var(--s-8)">${esc(prices.fromNote[lang])}</p>`
    : `<div class="rv" style="margin-top:var(--s-8);max-width:52ch">
        <p class="lede">${esc(lang === 'nl'
          ? 'De tarieven worden tijdens de consultatie besproken. U hoort het exacte bedrag voordat er iets gebeurt.'
          : 'Prices are discussed at the consultation. You are told the exact amount before anything happens.')}</p>
      </div>`;

  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.h1)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>
      ${table}
      <div class="rv" style="margin-top:var(--s-9)">${STROKES.divider}</div>
    </div>
  </section>
  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'prices', meta: c.meta, body, og: 'og-prices',
    jsonld: [crumbsLd([
      { name: 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('prices', lang) },
    ])],
  });
}

function aboutPage(lang) {
  const c = pages.about[lang];
  const body = `
  <section class="section section--tight">
    <div class="wrap hero__in" style="align-items:start">
      <div class="hero__copy" style="max-width:24ch">
        <div class="rv">${eyebrow(c.eyebrow)}</div>
        <h1 class="display rv rv-1">${esc(c.h1)}</h1>
        <p class="lede rv rv-2">${esc(c.lede)}</p>
      </div>
      <div class="rv rv-1">
        <div class="frame frame--rv frame--par" style="aspect-ratio:4/5">
          ${picture({ id: 'doctor-portrait', alt: c.portraitAlt, sizes: '(min-width: 60em) 44vw, 100vw' })}
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      ${c.chapters.map((ch, i) => `<div class="grid grid--split rv" style="${i ? 'margin-top:var(--s-9)' : ''}">
        <div>${eyebrow(ch.eyebrow)}<h2 class="display" style="margin-top:var(--s-4);font-size:var(--t-display-m)">${esc(ch.title)}</h2></div>
        <div class="prose">${ch.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>`).join('')}
      <div class="rv" style="margin-top:var(--s-9)">${STROKES.divider}</div>
    </div>
  </section>

  <section class="section section--tight section--warm">
    <div class="wrap">
      <blockquote class="quote rv" style="max-width:40ch">
        <p>“${esc(c.quote)}”</p>
        <footer>${esc(site.business.doctor.name)}</footer>
      </blockquote>
    </div>
  </section>

  ${ctaSection(lang, c.closingTitle, c.closingBody)}`;

  return page({
    lang, current: 'about', meta: c.meta, body, og: 'og-about',
    jsonld: [physicianLd(lang), crumbsLd([
      { name: 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('about', lang) },
    ])],
  });
}

function clinicPage(lang) {
  const c = pages.clinic[lang];
  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.h1)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>
    </div>
  </section>
  <section class="band">${frame({ id: 'consult', alt: c.bandAlt, sizes: '100vw', ratio: 2.35 })}</section>
  <section class="section">
    <div class="wrap">
      ${c.sections.map((s, i) => `<div class="grid grid--split rv" style="${i ? 'margin-top:var(--s-9)' : ''}">
        <div>${eyebrow(s.eyebrow)}<h2 class="display" style="margin-top:var(--s-4);font-size:var(--t-display-m)">${esc(s.title)}</h2></div>
        <div class="prose">${s.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>`).join('')}
    </div>
  </section>
  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'clinic', meta: c.meta, body, og: 'og-clinic',
    jsonld: [crumbsLd([
      { name: 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('clinic', lang) },
    ])],
  });
}

function faqPage(lang) {
  const c = pages.faqPage[lang];
  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.h1)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>
      <div class="faq rv rv-1" style="margin-top:var(--s-8)">
        ${faq.map((q) => `<details>
          <summary>${esc(q[lang].q)}</summary>
          <div class="faq__a"><p>${esc(q[lang].a)}</p></div>
        </details>`).join('')}
      </div>
    </div>
  </section>
  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'faq', meta: c.meta, body, og: 'og-faq',
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: faq.map((q) => ({
        '@type': 'Question', name: q[lang].q,
        acceptedAnswer: { '@type': 'Answer', text: q[lang].a },
      })),
    }, crumbsLd([
      { name: 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('faq', lang) },
    ])],
  });
}

function contactPage(lang) {
  const c = pages.contact[lang];
  const t = site.ui[lang];
  const b = site.business;

  const body = `
  <section class="section section--tight">
    <div class="wrap">
      <div class="head head--wide rv">
        ${eyebrow(c.eyebrow)}
        <h1 class="display">${esc(c.h1)}</h1>
        <p class="lede">${esc(c.lede)}</p>
      </div>

      <div class="ccards rv rv-1" style="margin-top:var(--s-8)">
        <div class="ccard">
          ${eyebrow(c.addressTitle, 'eyebrow--stone')}
          <address>
            ${esc(b.address.street)}<br>
            ${esc(b.address.postal)} ${esc(b.address.city)}<br>
            ${esc(b.address.countryName[lang])}
          </address>
          <p><a class="link link--quiet small" href="${attr(b.address.mapsUrl)}" target="_blank" rel="noopener noreferrer">${esc(t.openMaps)}</a></p>
        </div>
        <div class="ccard">
          ${eyebrow(c.reachTitle, 'eyebrow--stone')}
          <p>
            <a class="link link--quiet" href="${attr(b.phoneHref)}" data-cta="call">${esc(b.phone)}</a><br>
            <a class="link link--quiet" href="mailto:${attr(b.email)}">${esc(b.email)}</a><br>
            <a class="link link--quiet" href="${attr(b.whatsapp)}" target="_blank" rel="noopener noreferrer" data-cta="whatsapp">WhatsApp</a>
          </p>
          <p><a class="link link--quiet small" href="${attr(b.instagram)}" target="_blank" rel="noopener noreferrer">Instagram ${esc(b.instagramHandle)}</a></p>
        </div>
        <div class="ccard">
          ${eyebrow(c.bookTitle, 'eyebrow--stone')}
          <p class="small muted">${esc(c.bookBody)}</p>
          <p>${booking(lang, 'primary')}</p>
        </div>
      </div>

      <div class="grid grid--split rv" style="margin-top:var(--s-9)">
        <div>
          ${eyebrow(t.hours, 'eyebrow--stone')}
          <div style="margin-top:var(--s-4)">${hoursList(lang)}</div>
        </div>
        <div>
          ${eyebrow(t.findUs, 'eyebrow--stone')}
          <a class="map" style="margin-top:var(--s-4)" href="${attr(b.address.mapsUrl)}" target="_blank" rel="noopener noreferrer">
            <span class="map__pin">
              <svg width="24" height="30" viewBox="0 0 24 30" aria-hidden="true" focusable="false">
                <path d="M12 1c6 0 11 4.7 11 10.5C23 19 12 29 12 29S1 19 1 11.5C1 5.7 6 1 12 1Z" fill="none" stroke="#B7A196" stroke-width="1.2"/>
                <circle cx="12" cy="11.5" r="3.2" fill="none" stroke="#B7A196" stroke-width="1.2"/>
              </svg>
              <span class="small">${esc(b.address.street)}, ${esc(b.address.postal)} ${esc(b.address.city)}</span>
              <span class="eyebrow">${esc(t.openMaps)}</span>
            </span>
          </a>
        </div>
      </div>
    </div>
  </section>
  ${ctaSection(lang, pages.home[lang].ctaTitle, pages.home[lang].ctaBody)}`;

  return page({
    lang, current: 'contact', meta: c.meta, body, og: 'og-contact',
    jsonld: [clinicLd(lang), crumbsLd([
      { name: 'Home', path: route('home', lang) },
      { name: c.eyebrow, path: route('contact', lang) },
    ])],
  });
}

function notFound(lang) {
  const t = site.ui[lang];
  const body = `<section class="section"><div class="wrap nf">
    ${eyebrow('404')}
    <h1 class="display">${esc(t.notFoundTitle)}</h1>
    <p class="lede">${esc(t.notFoundBody)}</p>
    <p style="display:flex;gap:var(--s-3);flex-wrap:wrap">
      <a class="btn btn--ghost" href="${route('home', lang)}">${esc(t.backHome)}</a>
      ${booking(lang, 'primary')}
    </p>
  </div></section>`;
  return page({
    lang, current: 'home',
    meta: { title: `${t.notFoundTitle} — Elite Clinics`, description: t.notFoundBody },
    body, og: 'og-home',
  });
}

/* ── write ───────────────────────────────────────────────────────────────── */
const written = [];
function emit(path, html) {
  const dir = join(DIST, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  written.push(u(path ? path + '/' : ''));
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

for (const lang of LANGS) {
  const p = (seg) => [lang === 'en' ? 'en' : null, seg].filter(Boolean).join('/');

  emit(p(''), home(lang));
  emit(p(site.routes.treatments[lang]), treatmentsIndex(lang));
  for (const tr of treatments) emit(p(`${site.routes.treatments[lang]}/${tr.slug[lang]}`), treatmentPage(tr, lang));
  emit(p(site.routes.prices[lang]), pricesPage(lang));
  emit(p(site.routes.about[lang]), aboutPage(lang));
  emit(p(site.routes.clinic[lang]), clinicPage(lang));
  emit(p(site.routes.faq[lang]), faqPage(lang));
  emit(p(site.routes.contact[lang]), contactPage(lang));
}

writeFileSync(join(DIST, '404.html'), notFound('nl'));

// legacy WordPress routes → the new ones. F-007: /about/ was Contact and
// /about-me/ was the About page, which is why these two look swapped.
const REDIRECTS = {
  'home': route('home', 'nl'),
  'about': route('contact', 'nl'),
  'about-me': route('about', 'nl'),
  'behandelingen-old': route('treatments', 'nl'),
  'prijslijst': route('prices', 'nl'),
};
for (const [from, to] of Object.entries(REDIRECTS)) {
  mkdirSync(join(DIST, from), { recursive: true });
  writeFileSync(join(DIST, from, 'index.html'),
    `<!doctype html><html lang="nl-BE"><head><meta charset="utf-8">
<title>Elite Clinics</title><link rel="canonical" href="${canonical(to)}">
<meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0; url=${to}"></head>
<body><p>Deze pagina is verhuisd naar <a href="${to}">${to}</a>.</p></body></html>\n`);
}

cpSync(join(ROOT, 'assets'), join(DIST, 'assets'), { recursive: true });

// sitemap: canonical URLs only, no redirect stubs
const urls = written.map((path) => `  <url><loc>${canonical(path)}</loc>${LANGS.map((l) => '').join('')}</url>`).join('\n');
writeFileSync(join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);

writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${canonical(u('sitemap.xml'))}\n`);
writeFileSync(join(DIST, '.nojekyll'), '');

console.log(`built ${written.length} pages → dist/`);
console.log(`base "${BASE || '/'}"  origin ${ORIGIN}  prices ${PUBLISH_PRICES ? 'published' : 'on consultation'}`);
