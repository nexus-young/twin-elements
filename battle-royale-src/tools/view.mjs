import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all(process.argv.slice(2).map(async (q, i) => {
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  p.on('console', (m) => m.type() === 'error' && console.log(m.text())); p.on('pageerror', (e) => console.log(e.message));
  await p.goto('http://localhost:5173/viewer.html?' + q); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
  await p.screenshot({ path: `/home/user/w/v${i}.png` });
}));
await b.close();
