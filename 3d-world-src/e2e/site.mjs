// Serves the whole site the way GitHub Pages does and opens a real Chrome to look at it.
import { chromium } from 'playwright-core';
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/json' };
// Served under /twin-elements/, as on GitHub Pages.
const server = http.createServer((q, r) => {
  let path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (!path.startsWith('/twin-elements/')) { r.statusCode = 404; return r.end(); }
  let file = join(ROOT, path.slice('/twin-elements/'.length));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(r);
});

export async function serve() {
  await new Promise((ok) => server.listen(0, ok));
  const site = `http://localhost:${server.address().port}/twin-elements/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  return { site, browser, close: async () => { await browser.close(); server.close(); } };
}
