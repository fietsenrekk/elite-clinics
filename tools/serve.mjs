#!/usr/bin/env node
/**
 * Static preview server for dist/ — http://localhost:4213
 *
 *   node tools/serve.mjs [port]
 *
 * Resolves directory indexes the way GitHub Pages does, so what you see here
 * is what the deployed site does.
 */
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { createGzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.argv[2] || process.env.PORT || 4213);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

// GitHub Pages gzips text responses. Without this, every local Lighthouse run
// measures a transfer size the deployed site will never have, and the numbers
// mislead in the direction of "inline everything".
const COMPRESSIBLE = /\.(html|css|js|json|svg|xml|txt)$/i;

const send = (res, code, file, req) => {
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  const gz = COMPRESSIBLE.test(file) && /\bgzip\b/.test(req?.headers['accept-encoding'] || '');

  if (gz) {
    res.writeHead(code, { 'Content-Type': type, 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' });
    createReadStream(file).pipe(createGzip({ level: 6 })).pipe(res);
    return;
  }
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': statSync(file).size, 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
};

createServer((req, res) => {
  try {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    // normalize() collapses any ../ before it can escape ROOT
    let file = join(ROOT, normalize(url).replace(/^([/\\])+/, ''));

    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    else if (!existsSync(file) && !extname(file)) file = join(file, 'index.html');

    if (existsSync(file) && statSync(file).isFile()) return send(res, 200, file, req);

    const nf = join(ROOT, '404.html');
    if (existsSync(nf)) return send(res, 404, nf, req);
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end(String(err));
  }
}).listen(PORT, () => {
  console.log(`Elite Clinics  ->  http://localhost:${PORT}/`);
  console.log(`serving ${ROOT}`);
});
