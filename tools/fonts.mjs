#!/usr/bin/env node
/**
 * Fetch and self-host the two typefaces.
 *
 * Nothing on the built site may reference an off-domain asset, so the woff2
 * files are pulled once, committed, and served from /assets/fonts.
 * Both faces are SIL Open Font License.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'fonts');
mkdirSync(OUT, { recursive: true });

// A modern UA is required or the API serves ttf instead of woff2.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const FAMILIES = [
  { css: 'Cormorant+Garamond:wght@300;400', file: 'cormorant' },
  { css: 'Inter+Tight:wght@300;400;500', file: 'intertight' },
];

// Only latin + latin-ext are kept: Dutch needs ë ï é ö, French-Belgian names
// need à ç, and Spanish (Villanueva, Complutense) needs ñ á. Nothing else earns its bytes.
const KEEP = new Set(['latin', 'latin-ext']);

for (const fam of FAMILIES) {
  const url = `https://fonts.googleapis.com/css2?family=${fam.css}&display=swap`;
  const css = await (await fetch(url, { headers: { 'User-Agent': UA } })).text();

  // the API emits `/* latin */` comments before each @font-face block
  const blocks = css.split(/\/\* /).slice(1);
  for (const block of blocks) {
    const subset = block.slice(0, block.indexOf(' */'));
    if (!KEEP.has(subset)) continue;

    const weight = /font-weight:\s*(\d+)/.exec(block)?.[1];
    const style = /font-style:\s*(\w+)/.exec(block)?.[1] ?? 'normal';
    const src = /url\((https:[^)]+\.woff2)\)/.exec(block)?.[1];
    if (!src || !weight || style !== 'normal') continue;

    const name = `${fam.file}-${weight}-${subset}.woff2`;
    const dest = join(OUT, name);
    if (existsSync(dest)) { console.log(`· ${name} (cached)`); continue; }

    const buf = Buffer.from(await (await fetch(src, { headers: { 'User-Agent': UA } })).arrayBuffer());
    writeFileSync(dest, buf);
    console.log(`✓ ${name}  ${(buf.length / 1024).toFixed(1)} KB`);
  }
}
