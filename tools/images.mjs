#!/usr/bin/env node
/**
 * Image pipeline — Elite Clinics
 *
 * Takes the client's own source photography and emits a responsive ladder in
 * AVIF / WebP / JPEG. Everything is ffmpeg; no paid services, no upscaling.
 *
 *   node tools/images.mjs          build everything that is missing
 *   node tools/images.mjs --force  rebuild everything
 *
 * Rules encoded here:
 *  - never scale a source above its native pixel dimensions (no invented detail)
 *  - strip every metadata block, including GPS  (-map_metadata -1)
 *  - the grade is applied once, at crop time, so all three formats agree
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'source-images');
const OUT = join(ROOT, 'assets', 'img');
const TMP = join(ROOT, '.imgtmp');
const FORCE = process.argv.includes('--force');

const LADDER = [480, 768, 1200, 1600, 2048, 2560, 3840];

/**
 * crop: [w, h, x, y] in source pixels.
 * grade: an ffmpeg filter chain appended after the crop. Kept deliberately
 *        gentle — these are a real doctor's real photographs, not a mood board.
 * max:   hard ceiling on output width (never above native crop width).
 */
const ASSETS = [
  {
    id: 'hero-doctor',
    src: 'IMG_6253.jpg',            // 4026 x 6039  black & white, doctor at work
    crop: [4026, 5368, 0, 0],       // 3:4 — keeps her face and both hands
    grade: 'eq=brightness=0.012:contrast=1.045:saturation=1.0',
    quality: 'high',
  },
  {
    id: 'consult',
    src: 'IMG_6222.jpg',            // 4160 x 6240  consultation, face analysis on iPad
    crop: [4160, 5200, 0, 640],     // 4:5
    grade: 'eq=brightness=0.008:contrast=1.03:saturation=0.94',
  },
  {
    id: 'band-precision',
    src: 'IMG_6251.jpg',            // 6240 x 4160  landscape, hands + coat
    crop: [6240, 2660, 0, 750],     // 2.35:1 letterbox for the full-bleed band
    grade: 'eq=brightness=0.010:contrast=1.03:saturation=0.92',
  },
  {
    id: 'detail-lip',
    src: 'IMG_6231.jpg',            // 4160 x 6240  lip filler, close
    crop: [4160, 5200, 0, 520],     // 4:5
    grade: 'eq=brightness=0.006:contrast=1.02:saturation=0.95',
    max: 2048,
  },
  {
    // 1366 x 2048 WhatsApp export. Native ceiling, deliberately: upscaling a
    // recompressed export invents detail and shifts skin tone. See CLIENT_ACTIONS.md.
    id: 'doctor-portrait',
    src: 'WhatsApp-Image-2025-01-20-at-13.04.27.jpeg',
    crop: [1366, 1707, 0, 120],     // 4:5
    grade: 'eq=brightness=0.006:contrast=1.02:saturation=0.97',
    max: 1366,
  },
  {
    id: 'doctor-portrait-alt',
    src: 'WhatsApp-Image-2025-01-20-at-13.04.28.jpeg',
    crop: [1366, 1707, 0, 200],     // 4:5
    grade: 'eq=brightness=0.006:contrast=1.02:saturation=0.97',
    max: 1366,
  },
];

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], { stdio: 'inherit' });

function probe(file) {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file,
  ]).toString().trim();
  const [w, h] = out.split(',').map(Number);
  return { w, h };
}

mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

const manifest = {};

for (const a of ASSETS) {
  const srcPath = join(SRC, a.src);
  if (!existsSync(srcPath)) throw new Error(`missing source: ${a.src}`);

  const nat = probe(srcPath);
  const [cw, ch, cx, cy] = a.crop;
  if (cx + cw > nat.w || cy + ch > nat.h) {
    throw new Error(`${a.id}: crop ${a.crop} exceeds source ${nat.w}x${nat.h}`);
  }

  // 1. crop + grade once, into a lossless intermediate
  const master = join(TMP, `${a.id}.png`);
  if (FORCE || !existsSync(master)) {
    ff(['-i', srcPath, '-vf', `crop=${cw}:${ch}:${cx}:${cy},${a.grade}`, '-map_metadata', '-1', master]);
  }

  const ceiling = Math.min(a.max ?? Infinity, cw);
  const widths = LADDER.filter((w) => w <= ceiling);
  if (widths.at(-1) !== ceiling && ceiling < LADDER.at(-1)) widths.push(ceiling);

  const ratio = ch / cw;
  const entry = { widths: [], ratio: +(cw / ch).toFixed(4), w: ceiling, h: Math.round(ceiling * ratio) };

  for (const w of widths) {
    const h = Math.round(w * ratio / 2) * 2; // even, keeps encoders happy
    const base = `${a.id}-${w}`;
    const scale = `scale=${w}:${h}:flags=lanczos`;

    const targets = [
      { ext: 'avif', args: ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', a.quality === 'high' ? '30' : '33', '-cpu-used', '6', '-pix_fmt', 'yuv420p'] },
      { ext: 'webp', args: ['-c:v', 'libwebp', '-quality', a.quality === 'high' ? '80' : '76', '-preset', 'photo'] },
      { ext: 'jpg', args: ['-c:v', 'mjpeg', '-q:v', a.quality === 'high' ? '4' : '5', '-pix_fmt', 'yuvj420p'] },
    ];

    for (const t of targets) {
      const dest = join(OUT, `${base}.${t.ext}`);
      if (!FORCE && existsSync(dest)) continue;
      ff(['-i', master, '-vf', scale, '-map_metadata', '-1', ...t.args, '-frames:v', '1', dest]);
    }
    entry.widths.push(w);
    process.stdout.write(`  ${base}  ${w}x${h}\n`);
  }

  // report the real byte cost of the largest step, so the budget is not a guess
  const big = entry.widths.at(-1);
  entry.bytes = Object.fromEntries(['avif', 'webp', 'jpg'].map((e) => [e, statSync(join(OUT, `${a.id}-${big}.${e}`)).size]));
  manifest[a.id] = entry;
  console.log(`✓ ${a.id}  native ${nat.w}x${nat.h} → crop ${cw}x${ch} → ceiling ${ceiling}px`);
}

// ── logo ─────────────────────────────────────────────────────────────────────
// Two crops from the one client file, both keyed to transparent.
//
//   logo      the full lockup (ink bbox 711x338) — footer, social cards
//   wordmark  the letters alone (460x51)         — the header, where the lockup
//             would be 71px tall and the single-line face would shrink to an
//             unreadable smudge. The face device lives on in the scroll system
//             and the favicon instead.
//
// colorkey removes the flat white field; the mark is a solid #B7A196 so the
// similarity threshold can stay tight without eating the antialiasing.
{
  const src = join(SRC, 'elite-clinics-6.png');
  const crops = {
    logo: [711, 338, 60, 21],
    wordmark: [684, 60, 57, 263],
  };
  for (const [name, [w, h, x, y]] of Object.entries(crops)) {
    // one file at 2× the intrinsic box: the width/height attributes carry the
    // logical size, so it stays crisp on retina without a srcset for 15 KB.
    const vf = `crop=${w}:${h}:${x}:${y},scale=${w * 2}:${h * 2}:flags=lanczos,format=rgba,colorkey=0xFFFFFF:0.16:0.10`;
    ff(['-i', src, '-vf', vf, '-map_metadata', '-1', join(OUT, `${name}.png`)]);
    manifest[name] = { w, h, ratio: +(w / h).toFixed(4) };
    console.log(`✓ ${name}  ${w}x${h} (cropped to ink, white keyed to transparent)`);
  }
}

writeFileSync(join(ROOT, 'content', 'images.json'), JSON.stringify(manifest, null, 2) + '\n');
rmSync(TMP, { recursive: true, force: true });
console.log('\nmanifest → content/images.json');
