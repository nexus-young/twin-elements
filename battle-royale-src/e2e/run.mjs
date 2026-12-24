// Plays the built site in real Chrome: npm run build && npm run e2e
// Screenshots go to e2e/shots. Pass a word to run only the groups whose name holds it.
import { chromium, devices } from 'playwright-core';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname, SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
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
await new Promise((ok) => server.listen(0, ok));
const SITE = `http://localhost:${server.address().port}/twin-elements/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` (${detail})` : ''}`); };
const open = async (options, path) => {
  const { defaultBrowserType: _, ...rest } = options, context = await browser.newContext(rest), page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(SITE)) page.errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(SITE + path);
  return page;
};
const DESK = { viewport: { width: 1280, height: 720 } }, PHONE = { ...devices['Pixel 7'], viewport: { width: 860, height: 390 } }, TALL = devices['iPhone 14'];
const shot = (p, name) => p.screenshot({ path: `${SHOTS}${name}.jpg`, type: 'jpeg', quality: 82, timeout: 60000 });
const ready = (p) => p.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 90000 });
/** Steps the 3D world without drawing, so that results don't depend on how fast this computer is. */
const steps = (p, n) => p.evaluate((k) => { for (let i = 0; i < k; i++) { game.step(); game.cameras.forEach((c, j) => { const w = game.intents[j]; if (w?.look) c.look(-w.look * 2.3 / 60, 0); c.update(game.heroes[j].position, w?.x ?? 0, game.heroes[j].speed > 1, 1 / 60); }); } }, n);
const look = (p) => p.evaluate(() => { game.draw(1 / 60); hud.update(!document.body.classList.contains('touch'), [keyboard.element[0].progress, keyboard.element[1].progress]); });
const heroes = (p) => p.evaluate(() => game.heroes.map((h) => ({ ...h.position, element: h.element, grounded: h.grounded, cooldown: h.cooldown })));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Checks that every control is on the screen and clear of the others. */
const apart = async (p, name, card) => {
  const boxes = await p.evaluate((c) => ['#home', '#shrines', '#tools', c, '#stick', '#t-jump', '#t-switch', '#t-burst', '#t-hero'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, r.left, r.top, r.right, r.bottom]; }), card);
  const { width, height } = p.viewportSize(), clash = [];
  boxes.forEach((m, i) => boxes.slice(i + 1).forEach((n) => { if (m[1] < n[3] && n[1] < m[3] && m[2] < n[4] && n[2] < m[4]) clash.push(`${m[0]} ${n[0]}`); }));
  check(`${name}: no control overlaps another`, !clash.length, clash.join(', '));
  check(`${name}: controls are on the screen`, boxes.every((q) => q[1] >= 0 && q[2] >= 0 && q[3] <= width && q[4] <= height));
};

const groups = {
  async 'home: layout'() {
    await Promise.all(Object.entries({ desktop: DESK, wide: { viewport: { width: 1920, height: 1080 } }, tablet: { viewport: { width: 820, height: 1180 } }, small: { viewport: { width: 1024, height: 640 } }, tall: TALL, phone: PHONE, tiny: { viewport: { width: 320, height: 568 } } }).map(async ([n, o]) => {
      const p = await open(o, '');
      await p.waitForTimeout(900);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`home ${n}: no sideways scroll`, over <= 0, over);
      check(`home ${n}: both games are there`, await p.locator('.card:visible .play:visible').count() === 2);
      check(`home ${n}: no errors`, !p.errors.length, p.errors.join());
      await shot(p, `home-${n}`);
      await p.context().close();
    }));
  },
  async 'home: links'() {
    for (const [n, o, file, back] of [['computer', DESK, 'desktop.html'], ['phone', PHONE, 'phones.html']]) {
      const p = await open(o, '');
      await p.click('#challenges'); await p.waitForURL('**/' + file);
      check(`${n}: Challenges opens ${file}`, await p.locator('h1').innerText() === 'Twin Elements');
      await shot(p, `challenges-${n}`);
      await p.click('#gohome'); await p.waitForURL(SITE);
      check(`${n}: Home comes back`, await p.locator('#battle').isVisible());
      await p.click('#battle'); await p.waitForURL('**/battle-royale/', { waitUntil: 'commit' }); await p.goto(SITE + 'battle-royale/?test'); await p.click('#home'); await p.waitForURL(SITE);
      check(`${n}: Battle Royale and back`, await p.locator('#battle').isVisible());
      check(`${n}: no errors`, !p.errors.length, p.errors.join());
      await p.context().close();
    }
    for (const [n, o] of [['computer', DESK], ['phone', PHONE]]) for (const h of ['#join-abcde', '#phones']) {
      const p = await open(o, h); await p.waitForURL('**/phones.html' + h);
      check(`${n}: old ${h} link still opens the phone game`, await p.locator('#swap').count() === 1); await p.context().close();
    }
    const p = await open(PHONE, 'desktop.html'); await p.waitForURL('**/phones.html'); check('phone: desktop.html still sends phones to the phone game', true); await p.context().close();
  },
  async '2d: play and saves'() {
    const p = await open(DESK, 'desktop.html');
    await p.evaluate(() => localStorage.setItem('twin-elements-v1', JSON.stringify({ 0: { stars: 3, free: true }, 4: { stars: 2, best: 61.5 } })));
    await p.reload(); await p.waitForTimeout(600);
    check('2D: an old save still shows', await p.locator('#levels li').first().locator('.stars .on').count() === 3);
    check('2D: 8 + 12 levels', await p.locator('#levels li').count() === 8 && await p.locator('#levels2 li').count() === 12);
    await p.click('#start'); check('2D: Home is hidden during play', !await p.locator('#gohome').isVisible());
    const at = () => p.evaluate(() => G.W.players.map((q) => q.x)), before = await at();
    await p.keyboard.down('d'); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.up('d'); await p.keyboard.up('ArrowRight');
    const after = await at(); check('2D: both players move together', after[0] > before[0] + 5 && after[1] > before[1] + 5);
    await p.keyboard.press('Escape'); check('2D: Home shows on pause', await p.locator('#gohome').isVisible()); await shot(p, '2d-pause');
    // Finish a level through the game's own rules, then check what it saved.
    await p.evaluate(() => { play(2, true); G.W.time = 600; G.W.won = true; }); await p.waitForTimeout(1300);
    const save = await p.evaluate(() => JSON.parse(localStorage.getItem('twin-elements-v1')));
    check('2D: a new result is saved next to the old ones', save[2]?.stars > 0 && save[2].best > 0 && save[0].stars === 3 && save[4].best === 61.5, JSON.stringify(save));
    await p.goto(SITE + 'battle-royale/?test'); await ready(p);
    await p.click('#play'); await p.evaluate(() => game.shrines.hit('fire', 'fire', { x: 0, y: 0, z: 0 }));
    const all = await p.evaluate(() => ({ old: localStorage.getItem('twin-elements-v1'), keys: Object.keys(localStorage).sort() }));
    check('3D progress is saved apart, and the 2D save is untouched', all.old === JSON.stringify(save) && all.keys.join() === 'twin-elements-3d:save-v1,twin-elements-v1', all.keys.join());
    await p.goto(SITE + 'battle-royale/?test'); await ready(p); check('3D progress is still there after a reload', await p.evaluate(() => game.shrines.isLit('fire')));
    check('2D: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async '3d: keyboard'() {
    const p = await open(DESK, 'battle-royale/?test'); await ready(p); await p.evaluate(() => { game.time = 2; game.draw(0.1); }); await shot(p, '3d-title');
    await p.click('#play'); await steps(p, 20);
    let a = await heroes(p);
    for (const k of ['w', 'ArrowUp']) await p.keyboard.down(k);
    await steps(p, 30); let b = await heroes(p);
    check('both walk at the same time', far(a[0], b[0]) > 1.5 && far(a[1], b[1]) > 1.5);
    await p.keyboard.down('q'); await p.keyboard.down('ShiftRight'); await steps(p, 12); b = await heroes(p);
    check('both jump while walking', !b[0].grounded && !b[1].grounded && b[0].y > 0.8 && b[1].y > 0.8, `${b[0].y.toFixed(2)} ${b[1].y.toFixed(2)}`);
    await look(p); await shot(p, '3d-jump');
    for (const k of ['w', 'ArrowUp', 'q', 'ShiftRight']) await p.keyboard.up(k);
    await steps(p, 80);
    // On Windows, PrtSc only reports the key being let go.
    await p.evaluate(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'PrintScreen', key: 'PrintScreen' }))); await steps(p, 10); b = await heroes(p);
    check('PrtSc jumps from its key-up alone', b[1].y > 0.8 && !b[1].grounded && b[0].grounded, b[1].y.toFixed(2)); await steps(p, 80);
    await p.keyboard.down('e'); await p.keyboard.down('/'); await steps(p, 8); await p.keyboard.up('e'); await steps(p, 30); b = await heroes(p);
    check('tap E changes element while / held makes a burst', b[0].element === 'earth' && b[0].cooldown === 0 && b[1].element === 'water' && b[1].cooldown > 0);
    await p.keyboard.up('/'); await steps(p, 5); check('letting go after a burst changes nothing', (await heroes(p))[1].element === 'water');
    await p.evaluate(() => { window.f = game.cameras.map((c) => c.yaw); }); await p.keyboard.down('z'); await steps(p, 30); await p.keyboard.up('z');
    check('Z turns only the left camera', await p.evaluate(() => Math.abs(game.cameras[0].yaw - f[0]) > 0.5 && Math.abs(game.cameras[1].yaw - f[1]) < 0.01));
    await p.evaluate(() => { f = game.cameras.map((c) => c.yaw); }); await p.mouse.move(900, 400); await p.mouse.down(); await p.mouse.move(1000, 400, { steps: 4 }); await p.mouse.up();
    check('dragging the right half turns only the right camera', await p.evaluate(() => Math.abs(game.cameras[1].yaw - f[1]) > 0.3 && game.cameras[0].yaw === f[0]));
    // Keys
    await p.keyboard.press('Escape'); check('Esc pauses', await p.evaluate(() => game.state === 'pause')); await shot(p, '3d-pause');
    await p.click('#controls'); await p.click('[data-key="0/jump/0"]'); await p.keyboard.press('Space'); await shot(p, '3d-keys');
    check('a key can be changed', await p.locator('[data-key="0/jump/0"]').innerText() === 'Space');
    await p.click('[data-key="1/jump/0"]'); await p.keyboard.press('Slash'); check('a taken key swaps', await p.locator('[data-key="1/element/0"]').innerText() === 'PrtSc');
    await p.click('[data-key="1/jump/0"]'); await p.keyboard.press('Escape'); check('Esc cancels a change and keeps the window', await p.evaluate(() => document.querySelector('#binds').open) && await p.locator('[data-key="1/jump/0"]').innerText() === '/');
    await p.click('#bindsdone'); await p.click('#resume'); await p.waitForFunction(() => game.state === 'play'); await p.keyboard.down('Space'); await steps(p, 10); await p.keyboard.up('Space'); check('the new key works', (await heroes(p))[0].y > 0.8);
    await p.reload(); await ready(p); check('changed keys are remembered', await p.evaluate(() => keyboard.bindings[0].jump[0] === 'Space'));
    check('3D keyboard: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async '3d: world'() {
    const p = await open(DESK, 'battle-royale/?test'); await ready(p); await p.click('#play');
    // Every shrine can be reached on foot from the start, and wakes for its own element.
    const lit = await p.evaluate(() => {
      const out = [], me = { x: 0, y: 1, look: 0, jumpPressed: false, jumpHeld: false, switchElement: false, burst: false };
      const spots = [['fire', 0, -18.5, -18.5], ['earth', 0, -31, 1], ['dendro', 0, -21, 22], ['electro', 0, 0, 33], ['air', 1, 23, 24], ['water', 1, 27, 1], ['cryo', 1, 21, -21]];
      for (const [e, i, x, z] of spots) {
        const h = game.heroes[i]; h.moveTo({ x: 0, y: 0.1, z: 0 }); h.setElement('fire');
        let t = 0;
        for (; t < 900 && Math.hypot(h.position.x - x, h.position.z - z) > 2.6; t++) { h.step(me, Math.atan2(h.position.x - x, h.position.z - z), 1 / 60); physics.world.step(); }
        const reached = Math.hypot(h.position.x - x, h.position.z - z) < 2.7;
        const wrong = e === 'electro' ? (i ? 'water' : 'fire') : 'electro';
        for (const el of [wrong, e]) { h.setElement(el); h.cooldown = 0; h.step({ ...me, y: 0, burst: true }, 0, 1 / 60); if (el === wrong && game.shrines.isLit(e)) out.push(`${e} woke for ${wrong}`); }
        if (!reached) out.push(`${e} not reached`); if (!game.shrines.isLit(e)) out.push(`${e} not lit`);
      }
      return out;
    });
    check('all seven shrines can be walked to and woken', !lit.length, lit.join(', '));
    await p.evaluate(() => { game.heroes[0].moveTo({ x: 0, y: 2, z: -12 }); game.heroes[1].moveTo({ x: 2, y: 2, z: -12 }); }); await steps(p, 30); await p.evaluate(() => { for (let i = 0; i < 90; i++) game.draw(i === 89 ? 1 / 60 : 0.05); }).catch(() => {}); await look(p); await shot(p, '3d-awake');
    // Walk about at random for a long time: nobody may leave the world, and no camera may end up in the ground.
    const bad = await p.evaluate(() => {
      const out = []; let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const ask = game.heroes.map(() => ({ x: 0, y: 1 }));
      for (let i = 0; i < 9000; i++) {
        game.heroes.forEach((h, n) => {
          if (i % 50 === n) { const a = rnd() * 6.28; ask[n] = { x: Math.cos(a), y: Math.sin(a) }; }
          h.step({ ...ask[n], look: 0, jumpPressed: rnd() < 0.03, jumpHeld: rnd() < 0.8, switchElement: rnd() < 0.01, burst: rnd() < 0.01 }, game.cameras[n].yaw, 1 / 60);
          const c = game.cameras[n]; c.update(h.position, ask[n].x, true, 1 / 60);
          const q = c.camera.position, down = physics.world.castRay(new physics.RAPIER.Ray({ x: q.x, y: q.y, z: q.z }, { x: 0, y: -1, z: 0 }), 200, false, undefined, 0x00020001);
          if (!down) out.push(`camera ${n} under the ground at ${[q.x, q.y, q.z].map((v) => v.toFixed(1))}`);
          if (h.position.y < -4 || Number.isNaN(h.position.x) || Math.hypot(h.position.x, h.position.z) > 70) out.push(`hero ${n} lost at ${Object.values(h.position)}`);
        });
        physics.world.step();
      }
      return [...new Set(out)].slice(0, 5);
    });
    check('150 seconds of wandering: no hero or camera is lost', !bad.length, bad.join('; '));
    check('3D world: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async '3d: live'() {
    // The real loop, drawing by itself, on a small window.
    const p = await open({ viewport: { width: 480, height: 270 } }, 'battle-royale/'); await ready(p);
    check('live: the clock and the pause menu work without help', await p.evaluate(async () => {
      document.querySelector('#play').click();
      await new Promise((ok) => setTimeout(ok, 2500));
      document.querySelector('#pause').click(); return document.querySelector('#menu').open && document.querySelector('#hero0 small').textContent === 'Fire';
    }));
    check('live: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async '3d: touch'() {
    const p = await open(PHONE, 'battle-royale/?test'); await ready(p); await p.evaluate(() => game.draw(0.1)); await shot(p, 'touch-title');
    await p.tap('#play'); await steps(p, 20); await look(p); await shot(p, 'touch-play');
    const cdp = await p.context().newCDPSession(p), mid = async (q) => { const b = await p.locator(q).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const fingers = new Map(), send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
    const down = async (id, q) => { fingers.set(id, { ...q, id }); await send('touchStart'); }, move = async (id, q) => { fingers.set(id, { ...q, id }); await send('touchMove'); }, up = async (id) => { fingers.delete(id); await send('touchEnd'); };
    const stick = await mid('#stick'), jump = await mid('#t-jump'), burst = await mid('#t-burst'), sw = await mid('#t-switch');
    const a = await heroes(p), yaw = await p.evaluate(() => game.cameras[0].yaw);
    await down(1, stick); await move(1, { x: stick.x, y: stick.y - 45 });
    await down(2, { x: 430, y: 180 }); await move(2, { x: 480, y: 180 });
    await down(3, jump); await steps(p, 12);
    let b = await heroes(p); await look(p);
    const turned = await p.evaluate(() => game.cameras[0].yaw);
    check('three fingers at once: walk, look and jump', far(a[0], b[0]) > 0.4 && b[0].y > 0.8 && Math.abs(turned - yaw) > 0.2, `${far(a[0], b[0]).toFixed(2)} ${b[0].y.toFixed(2)} ${(turned - yaw).toFixed(2)}`);
    await up(3); await up(2); await steps(p, 40); await up(1); await steps(p, 40); const still = await heroes(p); await steps(p, 20); check('the stick lets go', far(still[0], (await heroes(p))[0]) < 0.05);
    await down(4, sw); await up(4); await steps(p, 2); check('switch button changes element', (await heroes(p))[0].element === 'earth');
    await down(5, burst); await steps(p, 8); await up(5); await steps(p, 4); check('a short press on burst does nothing', (await heroes(p))[0].cooldown === 0);
    await down(5, burst); await steps(p, 30); await up(5); check('holding burst bursts', (await heroes(p))[0].cooldown > 0);
    await p.tap('#t-hero'); await down(1, stick); await move(1, { x: stick.x + 45, y: stick.y }); const c = await heroes(p); await steps(p, 120); b = await heroes(p); await up(1);
    check('the other hero can be played, and is followed', await p.evaluate(() => game.active === 1) && far(c[1], b[1]) > 5 && far(b[0], b[1]) < 6, `${far(c[1], b[1]).toFixed(1)} ${far(b[0], b[1]).toFixed(1)}`);
    await look(p); await shot(p, 'touch-water');
    await apart(p, 'sideways', '#hero1');
    await p.tap('#pause'); await shot(p, 'touch-pause'); await p.tap('#resume'); check('touch: resumes', await p.waitForFunction(() => game.state === 'play', null, { timeout: 5000 }).then(() => true, () => false));
    check('3D touch: no errors', !p.errors.length, p.errors.join()); await p.context().close();
    const t = await open(TALL, 'battle-royale/?test'); await ready(t); await t.evaluate(() => game.draw(0.1)); await shot(t, 'tall-title'); await t.tap('#play'); await steps(t, 30); await look(t); await shot(t, 'tall-play'); await apart(t, 'upright', '#hero0');
    check('upright phone: no errors', !t.errors.length, t.errors.join()); await t.context().close();
  },
};

const only = process.argv[2];
await Promise.all(Object.entries(groups).filter(([n]) => !only || n.includes(only)).map(async ([n, run]) => { try { await run(); } catch (e) { check(n, false, e.message.split('\n').slice(0, 3).join(' ')); } }));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'All passed');
process.exitCode = failed ? 1 : 0;
