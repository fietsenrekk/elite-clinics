#!/usr/bin/env node
/**
 * The gate. Runs against the *running preview*, not the source.
 *
 *   node tools/audit.mjs                 all routes, both languages
 *   node tools/audit.mjs --base=https://…  audit a deployed URL instead
 *
 * Checks, per route:
 *   1. axe-core          — zero violations is the pass mark
 *   2. layout            — no horizontal overflow at 360 / 390 / 768 / 1440 / 2560
 *   3. links             — no href="#", no 404s, no off-domain asset requests
 *   4. reduced motion    — nothing animated, nothing shifted
 *   5. CLS               — measured with a real PerformanceObserver
 *   6. structured data   — every JSON-LD block parses
 *   7. no-JS             — content, prices, address all present without scripts
 */
import puppeteer from 'puppeteer-core';
import { readFileSync, existsSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AXE = readFileSync(join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find((p) => existsSync(p));

const baseArg = process.argv.find((a) => a.startsWith('--base='));
const BASE = (baseArg ? baseArg.slice(7) : 'http://localhost:4213').replace(/\/$/, '');
const ORIGIN = new URL(BASE).origin;

const ROUTES = [
  '/', '/behandelingen/', '/behandelingen/botox/', '/behandelingen/fillers/',
  '/behandelingen/novuma/', '/tarieven/', '/over-mij/', '/de-kliniek/',
  '/veelgestelde-vragen/', '/contact/',
  '/en/', '/en/treatments/', '/en/treatments/hybrid-fillers/', '/en/prices/',
  '/en/about/', '/en/the-clinic/', '/en/faq/', '/en/contact/',
];
const WIDTHS = [360, 390, 768, 1024, 1440, 1920, 2560];

const fails = [];
const note = (route, kind, detail) => fails.push({ route, kind, detail });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--disable-gpu', '--hide-scrollbars', '--no-sandbox'],
});

console.log(`auditing ${BASE}\n`);

for (const route of ROUTES) {
  const page = await browser.newPage();
  const offDomain = [];
  const badStatus = [];

  page.on('request', (r) => {
    const u = new URL(r.url());
    // the Clinicminds preconnect is the one allowed off-domain reference
    if (u.origin !== ORIGIN && !u.origin.includes('clinicminds') && u.protocol !== 'data:') {
      offDomain.push(r.url());
    }
  });
  page.on('response', (r) => { if (r.status() >= 400) badStatus.push(`${r.status()} ${r.url()}`); });

  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE + route, { waitUntil: 'networkidle0', timeout: 45000 });

  // ── 1. axe ───────────────────────────────────────────────────────────────
  await page.evaluate(AXE);
  const axeRes = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help,
      target: v.nodes[0]?.target?.join(' ') }));
  });
  for (const v of axeRes) note(route, 'axe', `${v.id} (${v.impact}, ${v.n}×) ${v.help} → ${v.target}`);

  // ── 2. horizontal overflow at every breakpoint ───────────────────────────
  for (const w of WIDTHS) {
    await page.setViewport({ width: w, height: 900 });
    const over = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      culprits: [...document.querySelectorAll('body *')]
        .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
        .slice(0, 3).map((e) => e.tagName + '.' + (e.className || '').toString().split(' ')[0]),
    }));
    if (over.scrollW > over.clientW + 1) note(route, 'overflow', `${w}px → scrollWidth ${over.scrollW} > ${over.clientW}: ${over.culprits.join(', ')}`);
  }
  await page.setViewport({ width: 1440, height: 900 });

  // ── 3. links ─────────────────────────────────────────────────────────────
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => ({
    href: a.getAttribute('href'), abs: a.href, text: (a.textContent || '').trim().slice(0, 40),
    blank: a.target === '_blank', rel: a.rel,
  })));
  for (const l of links) {
    if (l.href === '#' || l.href === '') note(route, 'link', `empty href on “${l.text}”`);
    if (l.blank && !/noopener/.test(l.rel)) note(route, 'link', `target=_blank without noopener → ${l.abs}`);
  }
  for (const s of badStatus) note(route, 'http', s);
  for (const o of [...new Set(offDomain)]) note(route, 'off-domain', o);

  // internal links must resolve
  const internal = [...new Set(links.filter((l) => l.abs.startsWith(ORIGIN)).map((l) => l.abs.split('#')[0]))];
  for (const href of internal) {
    const r = await page.evaluate(async (u) => (await fetch(u, { method: 'GET' })).status, href);
    if (r >= 400) note(route, 'link-404', `${r} ${href}`);
  }

  // ── 4. structured data ───────────────────────────────────────────────────
  const ld = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
    try { const o = JSON.parse(s.textContent); return { ok: true, type: o['@type'] }; }
    catch (e) { return { ok: false, err: String(e) }; }
  }));
  for (const j of ld) if (!j.ok) note(route, 'jsonld', j.err);
  if (!ld.length && route !== '/404/') note(route, 'jsonld', 'no structured data on this route');

  // ── 5. CLS ───────────────────────────────────────────────────────────────
  const cls = await page.evaluate(() => new Promise((res) => {
    let v = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) v += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
    scrollTo(0, document.body.scrollHeight / 2);
    setTimeout(() => { scrollTo(0, 0); setTimeout(() => res(v), 400); }, 600);
  }));
  if (cls > 0.05) note(route, 'cls', `${cls.toFixed(4)} > 0.05`);

  await page.close();
  process.stdout.write(`· ${route.padEnd(34)} axe ${axeRes.length}  cls ${cls.toFixed(3)}\n`);
}

// ── 6. reduced motion: nothing may be hidden or offset ─────────────────────
{
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.rv, .frame--rv, .stroke--draw')]
    .filter((e) => {
      const c = getComputedStyle(e);
      return parseFloat(c.opacity) < 0.99 || (c.transform !== 'none' && c.transform !== 'matrix(1, 0, 0, 1, 0, 0)');
    }).map((e) => (e.className || '').toString()).slice(0, 5));
  if (hidden.length) note('/', 'reduced-motion', `still transformed/faded: ${hidden.join(' | ')}`);
  await page.close();
  console.log(`· reduced-motion${' '.repeat(20)} ${hidden.length ? 'FAIL' : 'ok'}`);
}

// ── 7. no-JS: the page must still carry its content ────────────────────────
{
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE + '/tarieven/', { waitUntil: 'domcontentloaded' });
  const r = await page.evaluate(() => ({
    prices: document.querySelectorAll('.prow').length,
    h1: !!document.querySelector('h1')?.textContent.trim(),
    phone: !!document.querySelector('a[href^="tel:"]'),
    booking: [...document.querySelectorAll('a')].some((a) => a.href.includes('clinicminds')),
    visible: getComputedStyle(document.querySelector('.rv') || document.body).opacity,
  }));
  if (r.prices !== 25) note('/tarieven/', 'no-js', `expected 25 price rows, found ${r.prices}`);
  if (!r.h1 || !r.phone || !r.booking) note('/tarieven/', 'no-js', `missing: ${JSON.stringify(r)}`);
  if (Number(r.visible) < 0.99) note('/tarieven/', 'no-js', `.rv content is invisible without JS (opacity ${r.visible})`);
  await page.close();
  console.log(`· no-JS /tarieven/${' '.repeat(17)} ${r.prices} prices, booking ${r.booking ? 'ok' : 'MISSING'}`);
}

await browser.close();

// ── weight budget, straight off disk ───────────────────────────────────────
const dist = join(ROOT, 'dist');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const all = walk(dist);
const sum = (re) => all.filter((f) => re.test(f)).reduce((n, f) => n + statSync(f).size, 0);
console.log('\nweights');
console.log(`  js total      ${(sum(/\.js$/) / 1024).toFixed(1)} KB   (budget 140 KB gzip)`);
console.log(`  css total     ${(sum(/\.css$/) / 1024).toFixed(1)} KB`);
console.log(`  fonts (latin) ${(all.filter((f) => /-latin\.woff2$/.test(f)).reduce((n, f) => n + statSync(f).size, 0) / 1024).toFixed(1)} KB`);

console.log(`\n${fails.length ? `${fails.length} FINDINGS` : 'all checks passed'}`);
for (const f of fails) console.log(`  [${f.kind}] ${f.route}  ${f.detail}`);
writeFileSync(join(ROOT, 'docs', 'audit.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), fails }, null, 2));
process.exit(fails.length ? 1 : 0);
