#!/usr/bin/env node
/**
 * Render the per-page 1200×630 social cards, and the apple-touch icon.
 *
 * Built from the site's own type and photography rather than a generic tile —
 * F-006 on the old site was that every share fell back to a WordPress default.
 * Headless Chrome renders the template, ffmpeg converts the PNG to JPEG.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'og');
const TMP = join(ROOT, '.ogtmp');
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('no Chrome/Edge binary found');

const CARDS = [
  { id: 'og-home',       eyebrow: 'Esthetische geneeskunde — Antwerpen', title: 'Eén arts, en alle tijd\nvoor één gezicht.', img: 'hero-doctor-1200.jpg', pos: '50% 22%' },
  { id: 'og-treatments', eyebrow: 'Behandelingen',      title: 'Twaalf behandelingen,\nvier families.',  img: 'band-precision-1600.jpg', pos: '50% 50%' },
  { id: 'og-prices',     eyebrow: 'Tarieven',           title: 'Wat het kost,\nvoordat er iets gebeurt.', img: null },
  { id: 'og-about',      eyebrow: 'Over mij',           title: 'Dr. Jhossy\nVillanueva',                 img: 'doctor-portrait-1200.jpg', pos: '50% 28%' },
  { id: 'og-clinic',     eyebrow: 'De kliniek',         title: 'Anselmostraat 92,\nAntwerpen',           img: 'consult-1200.jpg', pos: '50% 40%' },
  { id: 'og-faq',        eyebrow: 'Veelgestelde vragen', title: 'Wat u wilt weten\nvoordat u komt.',     img: null },
  { id: 'og-contact',    eyebrow: 'Contact',            title: 'Anselmostraat 92\n2018 Antwerpen',       img: null },
];

const fontUrl = (f) => pathToFileURL(join(ROOT, 'assets', 'fonts', f)).href;
const imgUrl = (f) => pathToFileURL(join(ROOT, 'assets', 'img', f)).href;

const template = (c) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:CG;src:url('${fontUrl('cormorant-300-latin.woff2')}') format('woff2');font-weight:300}
@font-face{font-family:IT;src:url('${fontUrl('intertight-400-latin.woff2')}') format('woff2');font-weight:400}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#FAF7F5;font-family:IT;overflow:hidden;position:relative;display:flex}
.copy{flex:1;padding:76px 64px 64px;display:flex;flex-direction:column;justify-content:space-between;z-index:2}
.eyebrow{font-size:15px;letter-spacing:.34em;text-transform:uppercase;color:#7A6659}
h1{font-family:CG;font-weight:300;font-size:${c.img ? 68 : 82}px;line-height:1.05;color:#2B2523;white-space:pre-line;letter-spacing:-.005em;margin-top:34px}
.foot{display:flex;align-items:flex-end;justify-content:space-between;gap:24px}
.foot p{font-size:17px;color:#6F6560}
.mark{width:250px;opacity:.95}
.media{width:452px;flex:none;position:relative;overflow:hidden}
.media img{width:100%;height:100%;object-fit:cover;object-position:${c.pos || '50% 50%'}}
.rule{position:absolute;left:64px;right:${c.img ? 516 : 64}px;top:410px;height:1px;background:#E6DBD5}
svg.stroke{position:absolute;left:64px;bottom:150px;width:${c.img ? 620 : 1060}px;height:70px;color:#B7A196}
</style></head><body>
<div class="copy">
  <div><div class="eyebrow">${c.eyebrow}</div><h1>${c.title}</h1></div>
  <div class="foot">
    <img class="mark" src="${imgUrl('logo.png')}">
    <p>Anselmostraat 92 · 2018 Antwerpen</p>
  </div>
</div>
${c.img ? `<div class="media"><img src="${imgUrl(c.img)}"></div>` : `<svg class="stroke" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 42 C 180 42, 240 12, 420 12 S 700 48, 880 40 S 1080 14, 1200 20" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>`}
</body></html>`;

for (const c of CARDS) {
  const html = join(TMP, `${c.id}.html`);
  writeFileSync(html, template(c));
  const png = join(TMP, `${c.id}.png`);

  execFileSync(CHROME, [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1200,630', '--default-background-color=FAF7F5',
    `--screenshot=${png}`, '--virtual-time-budget=4000',
    pathToFileURL(html).href,
  ], { stdio: 'ignore' });

  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', png,
    '-map_metadata', '-1', '-c:v', 'mjpeg', '-q:v', '4', '-pix_fmt', 'yuvj420p',
    join(OUT, `${c.id}.jpg`)], { stdio: 'inherit' });

  console.log(`✓ ${c.id}.jpg`);
}

// apple-touch-icon: the favicon mark, rasterised at 180×180
{
  const html = join(TMP, 'icon.html');
  const svg = readFileSync(join(ROOT, 'assets', 'img', 'favicon.svg'), 'utf8');
  writeFileSync(html, `<!doctype html><html><head><style>*{margin:0}body{width:180px;height:180px;background:#FAF7F5}svg{width:180px;height:180px}</style></head><body>${svg}</body></html>`);
  execFileSync(CHROME, ['--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=180,180',
    `--screenshot=${join(ROOT, 'assets', 'img', 'apple-touch-icon.png')}`, '--virtual-time-budget=2000',
    pathToFileURL(html).href], { stdio: 'ignore' });
  console.log('✓ apple-touch-icon.png');
}

rmSync(TMP, { recursive: true, force: true });
