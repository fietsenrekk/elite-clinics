#!/usr/bin/env node
/**
 * Screenshot the running preview at the four review viewports.
 *
 *   node tools/shots.mjs                       home, all widths
 *   node tools/shots.mjs /tarieven/ 1440       one route, one width
 *   node tools/shots.mjs --all                 every route at 390 and 1440
 *
 * Output → docs/shots/. Requires `node tools/serve.mjs` to be running.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'shots');
mkdirSync(OUT, { recursive: true });

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('no Chrome/Edge binary found');

const BASE = process.env.SHOT_BASE || 'http://localhost:4213';
const WIDTHS = [390, 768, 1440, 2560];
const HEIGHT = { 390: 844, 768: 1024, 1440: 900, 2560: 1440 };

const ROUTES = [
  ['home', '/'],
  ['treatments', '/behandelingen/'],
  ['botox', '/behandelingen/botox/'],
  ['prices', '/tarieven/'],
  ['about', '/over-mij/'],
  ['clinic', '/de-kliniek/'],
  ['faq', '/veelgestelde-vragen/'],
  ['contact', '/contact/'],
  ['en-home', '/en/'],
  ['404', '/does-not-exist/'],
];

const args = process.argv.slice(2);
const all = args.includes('--all');
const full = args.includes('--full');
const one = args.find((a) => a.startsWith('/'));
const width = args.find((a) => /^\d+$/.test(a));

const jobs = [];
if (one) {
  for (const w of width ? [Number(width)] : WIDTHS) jobs.push([one.replace(/\W+/g, '_') || 'root', one, w]);
} else if (all) {
  for (const [name, path] of ROUTES) for (const w of [390, 1440]) jobs.push([name, path, w]);
} else {
  for (const w of WIDTHS) jobs.push(['home', '/', w]);
}

for (const [name, path, w] of jobs) {
  const out = join(OUT, `${name}-${w}${full ? '-full' : ''}.png`);
  execFileSync(CHROME, [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none',
    // --screenshot-full-page is not in every Chrome build; a tall window is
    // the portable way to capture a whole page, and it also fires every
    // IntersectionObserver reveal at once.
    `--window-size=${w},${full ? 7200 : HEIGHT[w] || 900}`,
    '--force-device-scale-factor=1',
    '--default-background-color=FAF7F5',
    `--screenshot=${out}`,
    '--virtual-time-budget=6000',
    BASE + path,
  ].filter(Boolean), { stdio: 'ignore' });
  console.log(`✓ ${name} @ ${w}`);
}
