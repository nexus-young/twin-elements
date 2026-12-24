// Plays the built site in real Chrome: npm run build && npm run e2e
// Screenshots go to e2e/shots. Pass a word to run only the groups whose name holds it.
import { devices } from 'playwright-core';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { serve, stale } from './site.mjs';

const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const { site: SITE, browser, close } = await serve();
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
const look = (p) => p.evaluate(() => { game.draw(1 / 60); hud.update(game.mode === 'split', [keyboard.element[0].progress, keyboard.element[1].progress]); });
const heroes = (p) => p.evaluate(() => game.heroes.map((h) => ({ ...h.position, element: h.element, grounded: h.grounded, cooldown: h.cooldown })));
/** From the title into a place: the island of the shrines, or a level. */
const enter = async (p, place = 'island') => { await p.click(`[data-level=${place}]`); await p.waitForFunction((l) => game.state === 'play' && (game.adventure?.level.id ?? 'island') === l && document.querySelector('#loading').hidden, place, { timeout: 60000 }); };
/** Keeps slimes and blows out of checks that are about something else. */
const calm = (p) => p.evaluate(() => { if (game.run) game.run.sendSlimes = () => {}; for (const h of game.heroes) h.vitals.safe = 1e9; });
/** From the front page to the levels. On a computer the checks play with both heroes. */
const begin = async (p) => { await p.click('#play'); if (await p.isVisible('#seat2')) await p.click('#seat2'); };
const play = async (p, place) => { await begin(p); await enter(p, place); };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Checks that every control is on the screen and clear of the others. */
const apart = async (p, name, card) => {
  const boxes = await p.evaluate((c) => ['#home', '#hearts', '#goal', '#boss', '#sign', '#tools', '#wallet', c, '#stick', '#t-jump', '#t-attack', '#t-switch', '#t-burst', '#t-hero', '#t-sprint'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, r.left, r.top, r.right, r.bottom]; }).filter((b) => b[3] > b[1]), card);
  const { width, height } = p.viewportSize(), clash = [];
  boxes.forEach((m, i) => boxes.slice(i + 1).forEach((n) => { if (m[1] < n[3] && n[1] < m[3] && m[2] < n[4] && n[2] < m[4]) clash.push(`${m[0]} ${n[0]}`); }));
  check(`${name}: no control overlaps another`, !clash.length, clash.join(', '));
  check(`${name}: controls are on the screen`, boxes.every((q) => q[1] >= 0 && q[2] >= 0 && q[3] <= width && q[4] <= height));
};

/** A stand-in for the public message relays: passes each message to whoever listens to its topic, a little late. */
const relay = async (context) => {
  await context.addInitScript(() => { window.RELAYS = ['wss://relay.test/mqtt']; window.PEERJS_URL = '/missing.js'; });
  // `line` breaks it: 'cut' closes the lines and lets no new one in, 'mute' leaves them open but nothing gets through, as after a change of network.
  const line = { state: 'ok', open: new Set(), cut() { line.state = 'cut'; for (const w of line.open) w.close(); line.open.clear(); } };
  await context.routeWebSocket('wss://relay.test/mqtt', (ws) => {
    if (line.state === 'cut') return ws.close();
    line.open.add(ws); if (line.state === 'mute') ws.dead = false;
    ws.onMessage((raw) => {
      if (ws.dead) return;
      const b = [...raw]; let k = 1; while (b[k] > 127) k++; k++;
      const type = b[0] >> 4, len = (b[k] << 8) | b[k + 1];
      if (type === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      else if (type === 8) { const n = (b[k + 2] << 8) | b[k + 3]; topics.push([Buffer.from(b.slice(k + 4, k + 4 + n)).toString(), ws]); ws.send(Buffer.from([0x90, 3, 0, 1, 0])); }
      else if (type === 3) { const t = Buffer.from(b.slice(k + 2, k + 2 + len)).toString(); for (const [name, to] of topics) if (name === t && !to.dead) setTimeout(() => { try { to.send(Buffer.from(b)); } catch { /* gone */ } }, 90); }
    });
  });
  return line;
};
const topics = [];

const groups = {
  async '3d: two devices'() {
    const go = async (o, hash) => {
      const { defaultBrowserType: _, ...rest } = o, c = await browser.newContext(rest); await relay(c);
      const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
      await p.goto(`${SITE}3d-world/?test${hash}`); await ready(p); return p;
    };
    // Both worlds run by themselves, without drawing, at the pace of a real clock.
    const run = (p) => p.evaluate(() => { let t = performance.now(), left = 0; setInterval(() => { const now = performance.now(); left += Math.min(0.2, (now - t) / 1000); t = now; if (game.state === 'play') while (left >= 1 / 60) { left -= 1 / 60; game.step(); } else left = 0; share(); }, 50); });
    const a = await go(DESK, ''), at = (p, i) => p.evaluate((n) => ({ ...game.heroes[n].position, el: game.heroes[n].element }), i);
    await a.evaluate(() => game.draw(0.1)); await a.click('#two'); await a.waitForTimeout(600); await shot(a, 'two-host');
    const link = await a.inputValue('#url'), code = await a.innerText('#code');
    check('two devices: a link and a code are given', link.endsWith(`#join-${code.toLowerCase()}`) && code.length === 5, link);
    check('two devices: Start waits for Player 2', await a.isDisabled('#startduo'));
    const b = await go(PHONE, ''); await b.evaluate(() => game.draw(0.1)); await b.tap('#bycode'); await b.fill('#codein', 'ab'); await b.tap('#codego'); check('two devices: a wrong code is explained', (await b.innerText('#codebad')).length > 5); await shot(b, 'two-code');
    await b.fill('#codein', code); await b.tap('#codego');
    check('two devices: a phone joins by code', await a.waitForSelector('#startduo:enabled', { timeout: 9000 }).then(() => true, () => false)); await a.waitForTimeout(400);
    check('two devices: the phone gets the other hero', /Water Girl/.test(await b.innerText('#say')), await b.innerText('#say')); await shot(b, 'two-guest');
    await run(a); await run(b); await a.click('#startduo'); check('two devices: Player 2 waits while Player 1 chooses', /Player 1 chooses/.test(await b.waitForSelector('#levelsay:visible').then(() => b.innerText('#levelsay')))); await enter(a); await b.waitForFunction(() => game.state === 'play', null, { timeout: 9000 }); await calm(a); await calm(b); await a.waitForTimeout(700);
    check('two devices: each plays one hero', await a.evaluate(() => game.active === 0 && game.mode === 'duo') && await b.evaluate(() => game.active === 1 && document.querySelector('#t-hero').hidden));
    const a0 = await at(a, 0), b1 = await at(b, 1);
    await a.keyboard.down('w'); await b.evaluate(() => { const r = document.querySelector('#stick').getBoundingClientRect(), o = { pointerId: 7, bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 - 45 }; document.querySelector('#stick').dispatchEvent(new PointerEvent('pointerdown', o)); });
    await a.waitForTimeout(1000); await a.keyboard.up('w'); await b.evaluate(() => document.querySelector('#stick').dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }))); await a.waitForTimeout(900);
    const [aa, ab, ba, bb] = [await at(a, 0), await at(a, 1), await at(b, 0), await at(b, 1)];
    check('two devices: both move, and both screens agree', far(a0, aa) > 3 && far(b1, bb) > 3 && far(aa, ba) < 0.25 && far(ab, bb) < 0.25, [far(a0, aa), far(b1, bb), far(aa, ba), far(ab, bb)].map((v) => v.toFixed(2)).join(' '));
    // Electro: alone, apart, then together.
    const tapB = () => b.evaluate(async () => { const el = document.querySelector('#t-switch'), o = { pointerId: 9, bubbles: true }; for (let i = 0; i < 2; i++) { el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); await new Promise((ok) => setTimeout(ok, 130)); } });
    const tapA = async () => { for (let i = 0; i < 2; i++) { await a.keyboard.down('e'); await a.waitForTimeout(70); await a.keyboard.up('e'); await a.waitForTimeout(70); } };
    await tapA(); await a.waitForTimeout(1200); check('two devices: one player alone makes no Electro', (await at(a, 0)).el === 'dendro' && (await at(b, 0)).el === 'dendro');
    await a.evaluate(() => game.heroes[0].moveTo({ x: 8, y: 0.2, z: 6 })); await a.waitForTimeout(500); await Promise.all([tapA(), tapB()]); await a.waitForTimeout(600);
    check('two devices: too far apart makes no Electro', (await at(a, 0)).el !== 'electro' && (await at(b, 1)).el !== 'electro');
    const near = await at(b, 1); await a.evaluate((q) => game.heroes[0].moveTo({ x: q.x + 1.5, y: q.y, z: q.z }), near); await a.waitForTimeout(1100); await Promise.all([tapA(), tapB()]); await a.waitForTimeout(700);
    const e = [await at(a, 0), await at(a, 1), await at(b, 0), await at(b, 1)].map((q) => q.el); check('two devices: together makes Electro on both screens', e.every((x) => x === 'electro'), e.join());
    await look(b); await shot(b, 'two-electro');
    // A burst on the guest's device wakes the pillar on both, and it comes up in the same new place.
    await b.evaluate(() => { const q = game.run.pillars.find((o) => o.element === 'water').position; game.heroes[1].moveTo({ x: q.x, y: q.y - 0.8, z: q.z + 2.4 }); game.heroes[1].setElement('water'); }); await a.waitForTimeout(500); await b.evaluate(() => { game.heroes[1].burst(); game.duo.burst(); }); await a.waitForTimeout(2600);
    const pillars = (p) => p.evaluate(() => JSON.stringify([game.run.points, game.run.pillars.map((q) => [Math.round(q.position.x), Math.round(q.position.z), q.away])])), [pa1, pb1] = [await pillars(a), await pillars(b)];
    check('two devices: a pillar counts and moves on both', pa1 === pb1 && pa1.startsWith('[[0,1],'), `${pa1} ${pb1}`);
    // A ball pushed on one device moves on the other.
    await b.evaluate(() => { const t = game.loose.items[0].body.translation(); game.heroes[1].moveTo({ x: t.x + 1.4, y: t.y + 0.2, z: t.z }); }); await a.waitForTimeout(600); await b.evaluate(() => { game.heroes[1].cooldown = 0; game.heroes[1].burst(); game.duo.burst(); }); await a.waitForTimeout(3500);
    const ball = (p) => p.evaluate(() => { const t = game.loose.items[0].body.translation(), h = game.loose.items[0].home; return { x: t.x, y: t.y, z: t.z, gone: Math.hypot(t.x - h.x, t.z - h.z) }; }), [pa, pb] = [await ball(a), await ball(b)];
    check('two devices: a ball ends up in the same place', pb.gone > 1 && far(pa, pb) < 0.8, `${pb.gone.toFixed(1)} ${far(pa, pb).toFixed(2)}`);
    await a.keyboard.press('Escape'); check('two devices: the menu does not stop the world', await a.evaluate(() => game.state === 'play' && document.querySelector('#menu').open)); await a.click('#resume');
    // The guest's page reloads in the middle, and comes back to the same game.
    await b.reload(); await ready(b); await run(b);
    check('two devices: a reload comes back', await b.waitForFunction(() => game.state === 'play' && game.partnerHere && game.active === 1, null, { timeout: 14000 }).then(() => true, () => false));
    await a.waitForTimeout(500); check('two devices: the challenge came back too', await pillars(b) === await pillars(a), await pillars(b));
    const c = await go(DESK, `#join-${code.toLowerCase()}`); await c.waitForTimeout(1500); check('two devices: a third device is told the game is full', /already has two/.test(await c.innerText('#say')), await c.innerText('#say'));
    await c.context().close(); await b.context().close(); await a.waitForTimeout(6800); check('two devices: Player 1 is told when the other goes', await a.evaluate(() => !game.partnerHere && /Waiting for Water Girl/.test(document.querySelector('#toast').textContent)));
    check('two devices: no errors', !a.errors.length && !b.errors.length && !c.errors.length, [...a.errors, ...b.errors, ...c.errors].join()); await a.context().close();
  },
  async 'home: layout'() {
    await Promise.all(Object.entries({ desktop: DESK, wide: { viewport: { width: 1920, height: 1080 } }, tablet: { viewport: { width: 820, height: 1180 } }, small: { viewport: { width: 1024, height: 640 } }, tall: TALL, phone: PHONE, tiny: { viewport: { width: 320, height: 568 } } }).map(async ([n, o]) => {
      const p = await open(o, '');
      await p.waitForTimeout(900);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`home ${n}: no sideways scroll`, over <= 0, over);
      check(`home ${n}: both games are there`, await p.locator('nav a:visible').count() === 2);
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
      check(`${n}: Home comes back`, await p.locator('#world').isVisible());
      await p.click('#world'); await p.waitForURL('**/3d-world/', { waitUntil: 'commit' }); await p.goto(SITE + '3d-world/?test'); await p.click('#home'); await p.waitForURL(SITE);
      check(`${n}: 3D World and back`, await p.locator('#world').isVisible());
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
    check('2D: 8 + 12 + 12 levels', await p.locator('#levels li').count() === 8 && await p.locator('#levels2 li').count() === 12 && await p.locator('#levels3 li').count() === 12);
    check('2D: starts at the levels, with two devices in the top right corner', await p.evaluate(() => { const a = document.querySelector('.other a').getBoundingClientRect(), h = document.querySelector('main h2').getBoundingClientRect(); return innerWidth - a.right < 20 && a.top < 20 && a.bottom < h.top && h.top < 160 && document.documentElement.scrollWidth <= innerWidth; }));
    await p.locator('#levels .card').first().click(); check('2D: Home is hidden during play', !await p.locator('#gohome').isVisible());
    const at = () => p.evaluate(() => G.W.players.map((q) => q.x)), before = await at();
    await p.keyboard.down('d'); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.up('d'); await p.keyboard.up('ArrowRight');
    const after = await at(); check('2D: both players move together', after[0] > before[0] + 5 && after[1] > before[1] + 5);
    await p.keyboard.press('Escape'); check('2D: Home shows on pause', await p.locator('#gohome').isVisible()); await shot(p, '2d-pause');
    await p.evaluate(() => play(20)); await p.waitForTimeout(700); check('2D: Part 3 opens', await p.evaluate(() => G.n === 20 && G.state === 'play' && G.W.def.part3)); await shot(p, '2d-part3');
    // Finish a level through the game's own rules, then check what it saved.
    await p.evaluate(() => { play(2); G.W.time = 600; G.W.won = true; }); await p.waitForTimeout(1300);
    const save = await p.evaluate(() => JSON.parse(localStorage.getItem('twin-elements-v1')));
    check('2D: four stars to earn, and a card to press on each level', await p.locator('#levels li').first().locator('.stars').getAttribute('aria-label') === '3 of 4 stars' && await p.locator('#levels .card').count() === 8);
    check('2D: a new result is saved next to the old ones', save[2]?.stars > 0 && save[2].best > 0 && save[0].stars === 3 && save[4].best === 61.5, JSON.stringify(save));
    await p.goto(SITE + '3d-world/?test'); await ready(p);
    await play(p); await p.evaluate(() => { game.run.wake(game.run.pillars[0], 0); game.run.left = 0.01; game.step(); }); await p.waitForSelector('#results:visible');
    const all = await p.evaluate(() => ({ old: localStorage.getItem('twin-elements-v1'), keys: Object.keys(localStorage).sort() }));
    check('3D progress is saved apart, and the 2D save is untouched', all.old === JSON.stringify(save) && all.keys.join() === 'twin-elements-3d:save-v1,twin-elements-v1', all.keys.join());
    await p.goto(SITE + '3d-world/?test'); await ready(p); await begin(p); check('3D progress is still there after a reload', /Best: 1 pillar$/.test(await p.innerText('[data-level=island]')), await p.innerText('[data-level=island]'));
    check('2D: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async 'levels: forest by keyboard'() {
    const p = await open(DESK, '3d-world/?test'); await ready(p); await begin(p);
    check('levels: only the forest and the island are open at first', await p.evaluate(() => [...document.querySelectorAll('#cards button')].map((b) => +b.disabled).join('') === '0110'));
    await enter(p, 'forest'); await steps(p, 20); await look(p);
    check('levels: goal, health and the sign are shown', /slimes/.test(await p.innerText('#goaltext')) && await p.isVisible('#hero0 .health') && await p.isVisible('#hero1 .health') && await p.isVisible('#sign'));
    // Walk to the first glade and beat its two waves with real keys only.
    for (const k of ['w', 'ArrowUp']) await p.keyboard.down(k); await steps(p, 290); for (const k of ['w', 'ArrowUp']) await p.keyboard.up(k);
    check('levels: monsters come up', await p.evaluate(() => game.adventure.monsters.list.length > 0));
    await p.keyboard.down('f'); await p.keyboard.down(';'); let t = 0, hurt = false;
    for (; t < 90 && !await p.evaluate(() => game.adventure.parts.done.has('slimes')); t++) { await steps(p, 40); hurt ||= await p.evaluate(() => game.heroes.some((h) => h.vitals.health < h.vitals.max)); if (t === 3) { await look(p); await shot(p, 'level-fight'); }
      // Step towards whatever is left, as a player would.
      await p.evaluate(() => game.heroes.forEach((h, i) => { const m = game.adventure.monsters.list.find((q) => q.alive); if (m && h.vitals.up) game.cameras[i].yaw = Math.atan2(h.position.x - m.position.x, h.position.z - m.position.z); })); const goes = await p.evaluate(() => game.heroes.map((h) => { const m = game.adventure.monsters.list.find((q) => q.alive); return !!m && Math.hypot(m.position.x - h.position.x, m.position.z - h.position.z) > 3; }));
      for (const [i, k] of [[0, 'w'], [1, 'ArrowUp']]) if (goes[i]) { await p.keyboard.down(k); await steps(p, 20); await p.keyboard.up(k); } }
    await p.keyboard.up('f'); await p.keyboard.up(';');
    check('levels: two waves beaten with the attack keys', t < 90, `${t} rounds, ${hurt ? 'hurt on the way' : 'unhurt'}`);
    await steps(p, 5); await look(p); check('levels: the next goal follows, and gems are saved', /both plates/.test(await p.innerText('#goaltext')) && await p.evaluate(() => JSON.parse(localStorage.getItem('twin-elements-3d:save-v1')).progress.lots[0][0] > 0));
    await p.keyboard.press('Escape'); await shot(p, 'level-pause'); await p.click('#restart'); await p.waitForFunction(() => game.state === 'play' && game.time < 1); check('levels: starting again puts everything back', await p.evaluate(() => game.adventure.objective === 0 && !game.adventure.parts.done.size && game.heroes.every((h) => h.vitals.health === h.vitals.max)));
    await p.keyboard.press('Escape'); await p.click('#leavelevel'); check('levels: back to the choice of levels', await p.isVisible('#cards')); await shot(p, 'level-choice');
    check('levels by keyboard: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async 'levels: win, upgrade, go on'() {
    const p = await open(DESK, '3d-world/?test'); await ready(p); await play(p, 'forest');
    // The way there is played by the unit tests. Here the boss falls at once, and the heroes walk out.
    const win = async () => { await p.evaluate(() => {
      const a = game.adventure, { exit } = a.level; for (const e of a.level.encounters) a.parts.done.add(e.id); a.objective = a.level.objectives.length - 1;
      game.heroes.forEach((h, i) => { h.moveTo({ x: exit.x + i, y: a.height(exit.x, exit.z), z: exit.z }); }); for (let i = 0; i < 20; i++) game.step();
    }); await p.waitForSelector('#results:visible', { timeout: 9000 }); };
    await win(); await p.evaluate(() => game.draw(0.1)); await shot(p, 'level-won');
    check('levels: the result shows time, gems and the new power', /Third strike/.test(await p.innerText('#resultpower')) && /0:0\d/.test(await p.innerText('#resultlist')));
    await p.click('#next'); await p.waitForFunction(() => game.state === 'play' && game.adventure?.level.id === 'temple'); check('levels: Next opens the Crystal Temple', true);
    await p.evaluate(() => { store.data.progress.lots = [[60, Date.now() - 36e5]]; store.save(); }); await p.keyboard.press('Escape'); await p.click('#leavelevel');
    await p.evaluate(() => { store.data.progress.coins = 47; }); await enter(p, 'temple'); await steps(p, 3); await look(p); check('levels: gems and coins to spend are shown while playing', await p.innerText('#gems b') === '60' && await p.innerText('#coins b') === '47');
    await p.keyboard.press('Escape'); await p.click('#leavelevel'); await shot(p, 'coins-shop'); await p.click('#swap1'); check('levels: ten coins become one gem', await p.innerText('#purse') === '61' && await p.innerText('#purseCoins') === '37');
    await p.click('#swapall'); check('levels: all coins can be swapped, and the rest stay', await p.innerText('#purse') === '64' && await p.innerText('#purseCoins') === '7' && await p.isDisabled('#swap1') && await p.isHidden('#swapall')); await p.evaluate(() => { store.data.progress.lots = [[60, Date.now() - 36e5]]; });
    await p.click('[data-upgrade=heart]'); check('levels: an upgrade is bought with gems', await p.innerText('#purse') === '35'); await p.reload(); await ready(p); await begin(p);
    check('levels: progress, upgrades and powers are there after a reload', await p.evaluate(() => { const g = store.data.progress; return g.upgrades.heart === 1 && g.lots.reduce((n, l) => n + l[0], 0) === 35 && g.powers[0] === 'finisher' && !document.querySelector('[data-level=temple]').disabled && document.querySelector('[data-level=volcano]').disabled && /best/.test(document.querySelector('[data-level=forest]').textContent); }));
    await enter(p, 'temple'); check('levels: more health after the upgrade', await p.evaluate(() => game.heroes[0].vitals.max === 120));
    await p.evaluate(() => { window.first = game; }); await p.keyboard.press('Escape'); await p.click('#restart'); await p.waitForFunction(() => game !== first && game.state === 'play'); check('levels: starting again keeps the upgrade', await p.evaluate(() => game.heroes[0].vitals.max === 120));
    await win(); check('levels: the upgrade is used up after the level', await p.evaluate(() => store.data.progress.upgrades.heart === 0)); await p.click('#next'); await p.waitForFunction(() => game.adventure?.level.id === 'volcano'); await win();
    check('levels: after the last one there is no Next', !await p.isVisible('#next') && /Ember crown/.test(await p.innerText('#resultpower'))); await p.click('#tolevels'); check('levels: all three are done', await p.locator('#cards .done').count() === 3); await shot(p, 'level-all-done');
    check('levels: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async 'home: updates arrive by themselves'() {
    const site = SITE.replace('localhost', '127.0.0.1');
    const now = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'); stale.time = new Date(Date.now() - 3600e3); stale.files[''] = now.replace(/<button id="account"[^]*?<\/dialog>/, '');
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await context.newPage(); await page.goto(site); await page.waitForTimeout(500);
    check('home: the old page had no Log in button', await page.locator('#account').count() === 0); let loads = 0; page.on('load', () => loads++);
    stale.time = new Date(); stale.files = {}; await page.goto('about:blank'); await page.goto(site); await page.locator('#account').waitFor({ timeout: 8000 }); await page.waitForTimeout(1500);
    check('home: a kept old page is replaced by the new one', await page.innerText('#account') === 'Log in' && loads <= 3, `${loads} loads`);
    for (const [file, links] of [['index.html', ['home/account.js', 'home/home.css']], ['home/home-button.js', ['home/account.js']], ['3d-world/index.html', ['home/account.js']]]) for (const l of links) {
      const v = createHash('sha256').update(readFileSync(new URL(`../../${l}`, import.meta.url))).digest('hex').slice(0, 8); check(`home: ${file} asks for this version of ${l}`, readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').includes(`${l}?v=${v}`)); }
    await context.close();
  },
  async 'account: usernames and saved progress'() {
    // SAVES=http://127.0.0.1:9100 plays against Firebase's own emulator. Otherwise a stand-in answers the way Firebase does.
    const db = new Map(), real = process.env.SAVES, etag = (v) => (v ? `e${v.length}-${[...v].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)}` : 'null_etag'); let down = false;
    const device = async (path = '', options = DESK) => {
      const { defaultBrowserType: _, ...rest } = options, context = await browser.newContext(rest);
      await context.addInitScript(([url, q]) => { window.TWIN_DB = url; window.TWIN_DB_QUERY = q; }, real ? [real, real.includes('127.0.0.1') ? '?ns=t' : ''] : ['https://saves.test', '']);
      await context.route(real ? `${real}/**` : 'https://saves.test/**', async (route) => {
        if (down) return route.abort(); if (real) return route.continue();
        const q = route.request(), name = q.url().match(/players\/([^.]+)\.json/)[1], h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'ETag', 'content-type': 'application/json' };
        if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: h });
        const ok = q.method() !== 'PUT' || q.headers()['if-match'] === etag(db.get(name)); if (q.method() === 'PUT' && ok) db.set(name, q.postData());
        return route.fulfill({ status: ok ? 200 : 412, headers: { ...h, etag: etag(db.get(name)) }, body: db.get(name) ?? 'null' });
      });
      const page = await context.newPage(); page.setDefaultTimeout(12000); page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); await page.goto(SITE + path); return page;
    };
    const name = `Ember_${Date.now() % 1e6}`, two = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('twin-elements-v1') ?? '{}')), three = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('twin-elements-3d:save-v1') ?? '{}'));
    const press = async (p, id, text) => { if (!await p.isVisible('#progress')) await p.click('#account'); if (text !== undefined) await p.fill('#username', text); await p.click(id); await p.waitForFunction(() => !/One moment/.test(document.querySelector('#note').textContent)); return p.innerText('#note'); };
    const synced = (p) => p.evaluate(async () => { await TwinAccount.sync(true); return TwinAccount.news(); });

    const a = await device(); await a.evaluate(() => { localStorage.setItem('twin-elements-v1', '{"v":4,"0":{"stars":3,"best":40}}'); localStorage.setItem('twin-elements-3d:save-v1', JSON.stringify({ sound: false, pillars: 6, progress: { levels: { forest: { done: true, best: 200, gems: [] } }, lots: [[33, Date.now()]], coins: 47, upgrades: {}, powers: ['finisher'] } })); });
    await a.click('#account'); await shot(a, 'account-out'); check('account: a bad name is refused', /3 to 20/.test(await press(a, '#create', 'a b')));
    check('account: an unknown name says so', /no username/.test(await press(a, '#login', name))); check('account: a username is made', /Hello/.test(await press(a, '#create', name)) && await a.innerText('#account') === name); await shot(a, 'account-in');
    const b = await device(); check('account: another case is another name', /no username/.test(await press(b, '#login', name.toLowerCase()))); check('account: a taken name is refused', /taken/.test(await press(b, '#create', name)));
    check('account: the same name brings everything to another device', /Hello/.test(await press(b, '#login', name)) && (await two(b))[0].stars === 3 && (await three(b)).progress.coins === 47 && (await three(b)).progress.lots[0][0] === 33 && (await three(b)).pillars === 6);
    await b.goto(SITE + '3d-world/?test'); await ready(b); await b.click('#play'); check('account: 3D World shows the saved gems, coins and levels', await b.innerText('#purse') === '33' && await b.innerText('#purseCoins') === '47' && await b.isEnabled('[data-level=temple]'));
    await b.click('#swap1'); await b.waitForFunction(() => !TwinAccount.news(), null, { timeout: 15000 });
    // Both devices win something before they hear from each other.
    await a.goto(SITE + 'desktop.html'); await a.waitForTimeout(500); check('account: spending on one device reaches the other', (await synced(a)) === false && (await three(a)).progress.coins === 37);
    down = true; await a.evaluate(() => { play(1); G.W.time = 600; G.W.won = true; }); await a.waitForTimeout(1300); await a.evaluate(() => TwinAccount.sync()); check('account: without a line, progress stays in the browser', (await two(a))[1]?.stars > 0 && await a.evaluate(() => TwinAccount.news()));
    down = false; await b.evaluate(() => { store.data.pillars = 11; store.save(); }); await synced(b); await synced(a); await synced(b);
    check('account: progress made apart is added up', (await two(b))[1]?.stars > 0 && (await two(b))[0].stars === 3 && (await three(a)).pillars === 11, JSON.stringify([await two(b), (await three(a)).pillars]));
    await b.evaluate(() => { store.data.progress.coins += 5; store.save(); }); await b.goto('about:blank'); await a.waitForTimeout(600); await a.goto(SITE); await a.waitForFunction(() => JSON.parse(localStorage.getItem('twin-elements-3d:save-v1')).progress.coins === 42, null, { timeout: 9000 }).then(() => check('account: the last coins are sent while the page closes', true), async () => { console.log('note: not sent on closing, so checking the next visit'); await b.goto(SITE); await synced(b); check('account: the last coins are sent on the next visit', !await synced(a) && (await three(a)).progress.coins === 42); });
    // Starting over, on every device.
    await a.goto(SITE); await b.goto(SITE + '3d-world/?test'); await ready(b); await b.click('#play'); await a.click('#account'); await a.click('#restart3'); check('account: restarting asks first', await a.isVisible('#sure') && (await three(a)).progress.coins === 42); await shot(a, 'account-sure');
    await a.click('#no'); check('account: and can be called off', await a.isHidden('#sure') && (await three(a)).progress.coins === 42);
    await a.click('#restart3'); check('account: 3D World is restarted', /beginning/.test(await press(a, '#yes')) && !(await three(a)).progress && (await three(a)).sound === false && (await two(a))[0].stars === 3);
    await synced(b); check('account: on the other device too, while it is open', await b.innerText('#purseCoins') === '0' && await b.isDisabled('[data-level=temple]') && (await two(b))[0].stars === 3);
    await a.click('#restart2'); await press(a, '#yes'); await b.goto(SITE + 'desktop.html'); await b.waitForFunction(() => !document.querySelector('.stars .on'), null, { timeout: 9000 }); check('account: Challenges is restarted everywhere', !(await two(a))[0] && !(await two(b))[0]);
    check('account: logging out leaves nothing behind', /logged out/.test(await press(a, '#logout')) && await a.innerText('#account') === 'Log in' && !(await three(a)).pillars); await b.goto(SITE); await b.evaluate(() => TwinAccount.logout());
    check('account: no errors', !a.errors.length && !b.errors.length, [...a.errors, ...b.errors].join());
    const c = await device('', PHONE); await c.click('#account'); await shot(c, 'account-phone'); const d = await device('', TALL); await shot(d, 'account-tall-home'); await d.click('#account'); await shot(d, 'account-tall'); for (const p of [c, d]) check('account: the window fits on a phone', await p.evaluate(() => { const r = document.querySelector('#progress').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
    for (const p of [a, b, c, d]) await p.context().close();
  },
  async 'single player on a computer'() {
    const p = await open(DESK, '3d-world/?test'); await ready(p); await p.evaluate(() => game.draw(0.1)); await shot(p, 'front');
    check('front page: just the three buttons', await p.evaluate(() => [...document.querySelectorAll('#title button, #title p, #title section')].filter((e) => e.offsetParent).map((e) => e.textContent).join('|')) === 'Single player|Two devices|Join with a code');
    await p.click('#play'); await shot(p, 'seats'); check('single player: chosen from the start', await p.getAttribute('#seat1', 'aria-pressed') === 'true');
    await enter(p, 'forest'); await steps(p, 5); await p.evaluate(() => tick(performance.now())); check('single player: one picture', await p.evaluate(() => game.mode === 'solo') && await p.isHidden('#divider'));
    const at = () => p.evaluate(() => game.heroes.map((h) => ({ ...h.position }))), a = await at(); await p.keyboard.down('w'); await steps(p, 60); await p.keyboard.up('w'); const b = await at(); check('single player: W moves Fire Boy, and Water Girl follows', far(a[0], b[0]) > 2 && far(b[0], b[1]) < 7, far(a[0], b[0]));
    await p.keyboard.press('Tab'); await steps(p, 2); await p.evaluate(() => tick(performance.now())); check('single player: Tab changes hero', await p.evaluate(() => game.active === 1) && await p.isVisible('#hero1') && await p.isHidden('#hero0'));
    await p.keyboard.down('w'); await steps(p, 40); await p.keyboard.up('w'); check('single player: the same keys move Water Girl', far(b[1], (await at())[1]) > 1.5); await p.keyboard.down('e'); await steps(p, 10); await p.evaluate(() => tick(performance.now())); check('single player: E charges her burst', await p.evaluate(() => +document.querySelector('#hero1 circle').style.strokeDashoffset < 0.9)); await p.keyboard.up('e'); await shot(p, 'solo-desk');
    check('single player: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async 'hearts and the challenge'() {
    const p = await open(DESK, '3d-world/?test'); await ready(p); await play(p, 'forest'); await steps(p, 5); await p.evaluate(() => tick(performance.now()));
    check('hearts: five are shown', await p.locator('#hearts svg:not(.gone)').count() === 5);
    await p.evaluate(() => { game.heroes[0].moveTo({ x: 29.5, y: game.adventure.height(29.5, -101.8), z: -101.8 }); }); await steps(p, 10); await p.evaluate(() => tick(performance.now()));
    check('coins: opening a chest adds to the coins in the corner', await p.innerText('#coins b') === '100' && await p.innerText('#gems b') === '0' && await p.evaluate(() => new Promise((ok) => setTimeout(() => ok(JSON.parse(localStorage.getItem('twin-elements-3d:save-v1')).progress.coins), 100))) === 100, await p.innerText('#wallet')); await p.waitForTimeout(250); await shot(p, 'coins-chest');
    await p.evaluate(() => { game.heroes[0].moveTo({ x: -1, y: 0.2, z: 0 }); });
    const fall = (n) => p.evaluate((k) => { for (let i = 0; i < k; i++) { const v = game.heroes[i % 2].vitals; v.rise(); game.step(); game.step(); v.safe = 0; v.hurt(999); game.step(); game.step(); } }, n);
    await fall(2); await p.evaluate(() => tick(performance.now())); check('hearts: two knock-outs leave three', await p.locator('#hearts svg:not(.gone)').count() === 3); await shot(p, 'hearts-3');
    await p.evaluate(() => { window.first = game; }); await fall(3); await p.waitForFunction(() => game !== first && game.state === 'play', null, { timeout: 20000 });
    await steps(p, 3); await p.evaluate(() => tick(performance.now())); check('hearts: at none the level starts again, with five', await p.locator('#hearts svg:not(.gone)').count() === 5 && await p.evaluate(() => game.adventure.level.id === 'forest' && game.adventure.time < 1 && game.heroes.every((h) => h.vitals.health === h.vitals.max)));
    await p.keyboard.press('Escape'); await p.click('#leavelevel'); await p.click('#seat1'); await enter(p, 'island'); await calm(p); await steps(p, 60); await p.evaluate(() => tick(performance.now()));
    check('challenge: the clock runs', /^2:5\d$/.test(await p.innerText('#goaltext')) && /Fire Boy 0\s*0 Water Girl/.test(await p.innerText('#goalmore')) && !await p.isVisible('#hearts'), await p.innerText('#goaltext'));
    await p.evaluate(() => { const q = game.run.pillars.find((o) => o.element === 'fire').position; game.heroes[0].moveTo({ x: q.x + 2.2, y: q.y - 0.8, z: q.z }); }); await steps(p, 10); await p.evaluate(() => tick(performance.now())); await shot(p, 'challenge-pillar');
    await p.keyboard.down('e'); await steps(p, 40); await p.keyboard.up('e'); await p.evaluate(() => tick(performance.now())); check('challenge: holding E beside the fire pillar scores a point', /Fire Boy 1\s*\d+ Water Girl/.test(await p.innerText('#goalmore'))); await shot(p, 'challenge-point'); await steps(p, 90); check('challenge: the pillar stands somewhere else', await p.evaluate(() => { const q = game.run.pillars.find((o) => o.element === 'fire').position; return Math.hypot(q.x + 18.5, q.z + 18.5) > 14; }));
    await p.evaluate(() => { delete game.run.sendSlimes; game.run.left = 160; }); await steps(p, 420); await p.evaluate(() => { for (let i = 0; i < 40; i++) game.draw(0.05); }); await p.evaluate(() => tick(performance.now())); check('challenge: slimes come', await p.evaluate(() => game.adventure.monsters.list.length > 0)); await shot(p, 'challenge-slimes');
    check('challenge: the computer plays for points too', await p.evaluate(() => game.run.points[1] > 0));
    await p.evaluate(() => { game.run.points[1] = 0; game.run.left = 0.05; }); await steps(p, 6); await p.waitForSelector('#results:visible', { timeout: 9000 }); await p.evaluate(() => game.draw(0.1)); await shot(p, 'challenge-result');
    check('challenge: the result shows the winner, both scores and the record', /^You win!$/.test(await p.innerText('#heading')) && /best/i.test(await p.innerText('#resultname')) && /Fire Boy\s*1\s*Water Girl\s*0/i.test(await p.innerText('#resultlist')), await p.innerText('#resultlist'));
    await p.click('#again'); await p.waitForFunction(() => game.state === 'play' && game.run.left > 175 && !game.run.points.some(Boolean));
    await p.keyboard.press('Tab'); check('challenge: a side can be chosen at the start', await p.evaluate(() => game.active === 1)); await fall(6); check('challenge: knock-outs do not end the match', await p.evaluate(() => !game.run.over));
    await p.evaluate(() => { game.run.wake(game.run.pillars[0], 0); }); await p.keyboard.press('Tab'); check('challenge: but not once there is a score', await p.evaluate(() => game.active === 1) && /only change sides/.test(await p.innerText('#toast')));
    await p.evaluate(() => { game.run.left = 0.02; }); await steps(p, 6); await p.waitForSelector('#results:visible', { timeout: 9000 }); check('challenge: a lost match names the winner', /^Fire Boy wins!$/.test(await p.innerText('#heading')), await p.innerText('#heading'));
    await p.click('#tolevels'); check('challenge: the best result is on the card', /against the computer\s*Best: 1 pillar/.test(await p.innerText('[data-level=island]')));
    await p.click('#seat2'); await enter(p, 'island'); await calm(p); await p.evaluate(() => { game.run.wake(game.run.pillars[0], 0); game.run.wake(game.run.pillars[1], 1); }); await steps(p, 5); await look(p); await p.evaluate(() => tick(performance.now())); check('challenge: two on one keyboard see both scores', /Fire Boy 1\s*1 Water Girl/.test(await p.innerText('#goalmore'))); await shot(p, 'challenge-split');
    await p.evaluate(() => { game.run.left = 0.02; }); await steps(p, 6); await p.waitForSelector('#results:visible', { timeout: 9000 }); check('challenge: the same score is a draw', /draw/.test(await p.innerText('#heading')) && /1 pillar each/.test(await p.innerText('#resultname'))); await p.click('#tolevels'); await p.click('#seat1'); await shot(p, 'challenge-card');
    check('hearts and the challenge: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async 'levels: touch'() {
    for (const [name, o] of [['sideways', PHONE], ['upright', TALL]]) {
      const p = await open(o, '3d-world/?test'); await ready(p); await play(p, 'forest');
      const hit = await p.evaluate(async () => { const el = document.querySelector('#t-attack'), at = { pointerId: 3, bubbles: true }; game.heroes[0].moveTo({ x: 0, y: game.adventure.height(0, -24), z: -24 }); for (let i = 0; i < 90; i++) game.step(); let n = 0; events.on('attack', () => n++); el.dispatchEvent(new PointerEvent('pointerdown', at)); for (let i = 0; i < 90; i++) game.step(); el.dispatchEvent(new PointerEvent('pointerup', at)); const held = n; for (let i = 0; i < 60; i++) { game.companion; game.step(); } return held; });
      if (name === 'sideways') {
        const helps = await p.evaluate(() => {
          const el = document.querySelector('#t-switch'), at = { pointerId: 4, bubbles: true }, step = (n) => { for (let i = 0; i < n; i++) game.step(); };
          for (const h of game.heroes) h.moveTo({ x: h.id * 1.5, y: game.adventure.height(0, -6), z: -6 }); step(40);
          for (let i = 0; i < 2; i++) { el.dispatchEvent(new PointerEvent('pointerdown', at)); step(3); el.dispatchEvent(new PointerEvent('pointerup', at)); step(6); }
          const electro = game.heroes.every((h) => h.element === 'electro'); document.querySelector('#t-hero').dispatchEvent(new PointerEvent('pointerdown', at)); const swapped = game.active === 1;
          game.heroes[0].moveTo({ x: 0, y: game.adventure.height(0, -11), z: -11 }); game.heroes[1].moveTo({ x: 0, y: game.adventure.height(0, 0), z: 0 }); step(240); const [a, b] = game.heroes.map((h) => h.position);
          document.querySelector('#t-hero').dispatchEvent(new PointerEvent('pointerdown', at)); return { electro, swapped, gap: Math.hypot(a.x - b.x, a.z - b.z) };
        });
        check('touch levels: the follower joins in for Electro', helps.electro); check('touch levels: the other hero can be played, and is followed', helps.swapped && helps.gap < 6, helps.gap.toFixed(1));
      }
      check(`touch levels ${name}: holding the button keeps attacking`, hit >= 3, hit); await look(p); await apart(p, `touch levels ${name}`, '#hero0'); await shot(p, `level-touch-${name}`);
      await p.evaluate(() => { for (const h of game.heroes) h.moveTo({ x: h.id, y: game.adventure.height(0, -130), z: -130 }); for (let i = 0; i < 80; i++) game.step(); }); await look(p); check(`touch levels ${name}: the boss bar is shown`, await p.isVisible('#boss')); await apart(p, `touch levels ${name}, boss`, '#hero0'); await shot(p, `level-touch-boss-${name}`);
      check(`touch levels ${name}: no errors`, !p.errors.length, p.errors.join()); await p.context().close();
    }
  },
  async 'levels: two devices'() {
    const go = async (o, hash) => { const { defaultBrowserType: _, ...rest } = o, c = await browser.newContext(rest); await relay(c); const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(`${SITE}3d-world/?test${hash}`); await ready(p); return p; };
    const run = (p) => p.evaluate(() => { let t = performance.now(), left = 0; setInterval(() => { const now = performance.now(); left += Math.min(0.2, (now - t) / 1000); t = now; if (game.state === 'play') while (left >= 1 / 60) { left -= 1 / 60; game.step(); } else left = 0; share(); }, 50); });
    const a = await go(DESK, ''); await a.click('#two'); const code = await a.innerText('#code'), b = await go(PHONE, `#join-${code.toLowerCase()}`);
    await a.waitForSelector('#startduo:enabled', { timeout: 9000 }); await run(a); await run(b); await a.click('#startduo'); await enter(a, 'forest');
    check('two devices: Player 2 follows into the level', await b.waitForFunction(() => game.adventure?.level.id === 'forest' && game.state === 'play', null, { timeout: 20000 }).then(() => true, () => false));
    const put = (p, i, x, z) => p.evaluate(([n, x, z]) => { const h = game.heroes[n]; h.moveTo({ x, y: game.adventure.height(x, z), z }); h.vitals.safe = 999; }, [i, x, z]);
    await put(a, 0, 0, -25); await put(b, 1, 2, -25); await a.waitForTimeout(1800);
    const seen = (p) => p.evaluate(() => game.adventure.monsters.list.map((m) => [m.id, m.kind, Math.round(m.position.x), Math.round(m.position.z)])), [ma, mb] = await Promise.all([seen(a), seen(b)]);
    check('two devices: both see the same monsters', ma.length > 0 && ma.length === mb.length && ma.every((m, i) => m[0] === mb[i][0] && m[1] === mb[i][1] && Math.abs(m[2] - mb[i][2]) <= 1 && Math.abs(m[3] - mb[i][3]) <= 1), JSON.stringify([ma, mb]));
    await look(b); await shot(b, 'level-two');
    // Only Player 2 attacks: the first wave has to fall on both screens.
    await b.evaluate(() => { game.heroes[1].setElement('cryo'); window.duel = setInterval(() => { const m = game.adventure.monsters.list.find((q) => q.alive); if (!m) return; game.heroes[1].moveTo({ x: m.position.x, y: m.position.y, z: m.position.z + 3 }); game.adventure.attack(1); }, 120); });
    check('two devices: what Player 2 hits counts on both', await a.waitForFunction(() => game.adventure.parts.done.has('slimes'), null, { timeout: 80000 }).then(() => true, () => false) && await b.waitForFunction(() => game.adventure.parts.done.has('slimes'), null, { timeout: 4000 }).then(() => true, () => false), await Promise.all([a, b].map((p) => p.evaluate(() => JSON.stringify([game.time.toFixed(1), game.partnerHere, game.adventure.fighting?.wave, game.adventure.monsters.list.map((m) => [m.state, m.health]), game.adventure.notes.length])))));
    await b.evaluate(() => clearInterval(duel)); await put(a, 0, -6, -33); await put(b, 1, 6, -33);
    check('two devices: two plates open the gate on both', await b.waitForFunction(() => game.adventure.objective === 2, null, { timeout: 6000 }).then(() => true, () => false) && await a.evaluate(() => game.adventure.objective === 2));
    await b.reload(); await ready(b); await run(b); check('two devices: a reload comes back into the level as it is', await b.waitForFunction(() => game.adventure?.objective === 2 && game.partnerHere, null, { timeout: 20000 }).then(() => true, () => false));
    await b.evaluate(() => { game.heroes[1].vitals.safe = 0; }); const again = a.evaluate(() => new Promise((ok) => { const g = game, t = setInterval(() => { if (game !== g && game.state === 'play') { clearInterval(t); ok(true); } }, 100); setTimeout(() => ok(false), 25000); })), over = await a.evaluate(() => game.adventure.hearts);
    await b.evaluate(() => { game.heroes[1].vitals.hurt(9999); }); check('two devices: a knock-out costs a heart on both', await a.waitForFunction((n) => game.adventure.hearts === n - 1, over, { timeout: 4000 }).then(() => true, () => false) && await b.waitForFunction((n) => game.adventure.hearts === n - 1, over, { timeout: 4000 }).then(() => true, () => false));
    await a.evaluate(() => { game.adventure.hearts = 1; const v = game.heroes[0].vitals; v.safe = 0; v.hurt(9999); }); check('two devices: without hearts both start the level again', await again && await b.waitForFunction(() => game.state === 'play' && game.adventure.hearts === 5 && game.adventure.objective === 0 && game.partnerHere, null, { timeout: 20000 }).then(() => true, () => false));
    await a.keyboard.press('Escape'); await a.click('#leavelevel'); check('two devices: leaving a level takes Player 2 along', await b.waitForFunction(() => /Player 1 chooses/.test(document.querySelector('#levelsay').textContent) && !document.querySelector('#levels').hidden, null, { timeout: 6000 }).then(() => true, () => false));
    await a.evaluate(() => { store.data.progress.levels.forest = { done: true, best: 9, gems: [] }; }); await a.evaluate(() => enter('temple', 77)); check('two devices: and into the next one', await b.waitForFunction(() => game.adventure?.level.id === 'temple' && game.state === 'play', null, { timeout: 20000 }).then(() => true, () => false));
    check('levels on two devices: no errors', !a.errors.length && !b.errors.length, [...a.errors, ...b.errors].join()); await a.context().close(); await b.context().close();
  },
  async '3d: keyboard'() {
    const p = await open(DESK, '3d-world/?test'); await ready(p); await p.evaluate(() => { game.time = 2; game.draw(0.1); }); await shot(p, '3d-title');
    await play(p); await calm(p); await steps(p, 20);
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
    await p.keyboard.up('/'); await steps(p, 5); await steps(p, 60);
    for (let i = 0; i < 2; i++) { await p.keyboard.down('e'); await p.keyboard.down('/'); await steps(p, 4); await p.keyboard.up('e'); await p.keyboard.up('/'); await steps(p, 4); }
    b = await heroes(p); check('both double tapping side by side makes Electro', b[0].element === 'electro' && b[1].element === 'electro'); await look(p); await shot(p, '3d-electro');
    await steps(p, 1180); b = await heroes(p); const still = b[0].element === 'electro'; await steps(p, 40); b = await heroes(p); check('Electro ends after 20 seconds', still && b[0].element === 'earth' && b[1].element === 'water', `${b[0].element} ${b[1].element}`);
    await p.keyboard.down('w'); await steps(p, 40); const walk = await p.evaluate(() => game.heroes[0].speed); await steps(p, 40); const dash = await p.evaluate(() => game.heroes[0].speed); await p.keyboard.up('w'); check('holding forward turns a walk into a sprint', dash > walk * 1.3, `${walk.toFixed(1)} ${dash.toFixed(1)}`); await steps(p, 30);
    check('letting go after a burst changes nothing', (await heroes(p))[1].element === 'water');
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
    const p = await open(DESK, '3d-world/?test'); await ready(p); await play(p); await calm(p);
    // Every shrine can be reached on foot from the start, and wakes for its own element.
    const lit = await p.evaluate(() => {
      const out = [], me = { x: 0, y: 1, look: 0, jumpPressed: false, jumpHeld: false, switchElement: false, burst: false };
      const spots = [['fire', 0, -18.5, -18.5], ['earth', 0, -31, 1], ['dendro', 0, -21, 22], ['electro', 0, 0, 33], ['air', 1, 23, 24], ['water', 1, 27, 1], ['cryo', 1, 21, -21]];
      for (const [e, i, x, z] of spots) {
        const woken = () => game.run.pillars.find((q) => q.element === e).times > 0, h = game.heroes[i]; h.moveTo({ x: 0, y: 0.1, z: 0 }); h.setElement('fire');
        let t = 0;
        for (; t < 900 && Math.hypot(h.position.x - x, h.position.z - z) > 2.6; t++) { h.step(me, Math.atan2(h.position.x - x, h.position.z - z), 1 / 60); physics.world.step(); }
        const reached = Math.hypot(h.position.x - x, h.position.z - z) < 2.7;
        const wrong = e === 'electro' ? (i ? 'water' : 'fire') : 'electro';
        for (const el of e === 'electro' ? [e] : [wrong, e]) { h.setElement(el); h.cooldown = 0; h.step({ ...me, y: 0, burst: true }, 0, 1 / 60); if (el === wrong && e !== 'electro' && woken()) out.push(`${e} woke for ${wrong}`); }
        if (!reached) out.push(`${e} not reached`); if (!woken()) out.push(`${e} not lit`);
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
  async '3d: a match with a bad connection'() {
    const go = async (o, hash) => { const { defaultBrowserType: _, ...rest } = o, c = await browser.newContext(rest), line = await relay(c), p = await c.newPage(); p.line = line; p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(`${SITE}3d-world/?test${hash}`); await ready(p); return p; };
    // The worlds run without drawing, and whoever plays walks about and wakes a pillar every two seconds.
    const run = (p) => p.evaluate(() => { let t = performance.now(), left = 0, n = 0; const mine = [['fire', 'earth', 'dendro'], ['water', 'air', 'cryo']]; setInterval(() => { const now = performance.now(); left += Math.min(0.2, (now - t) / 1000); t = now; if (game.state === 'play') while (left >= 1 / 60) { left -= 1 / 60; game.step(); if (!game.waiting && ++n % 120 === 0 && window.playing) { const me = game.heroes[game.active], q = game.run.pillars.find((o) => !o.away && mine[game.active].includes(o.element)); if (q) { me.moveTo({ x: q.position.x + 2, y: q.position.y - 0.8, z: q.position.z }); me.setElement(q.element); me.burst(); game.duo.burst(); game.run.claim(game.active, q.element); } } } else left = 0; share(); }, 50); window.playing = true; });
    const a = await go(DESK, ''); await a.click('#two'); await a.waitForTimeout(500); const b = await go(PHONE, `#join-${(await a.innerText('#code')).toLowerCase()}`);
    await a.waitForSelector('#startduo:enabled', { timeout: 9000 }); await run(a); await run(b); await a.click('#startduo'); await enter(a); await b.waitForFunction(() => game.state === 'play' && game.run && game.mode === 'duo', null, { timeout: 9000 }); await calm(a); await calm(b); await a.waitForTimeout(5000);
    const state = (p) => p.evaluate(() => ({ points: game.run.points.join(), left: game.run.left, waiting: game.waiting, toast: document.querySelector('#toast').textContent, spots: game.run.pillars.map((q) => [Math.round(q.next.x), Math.round(q.next.z)]).join() }));
    for (const [name, harm, heal, most] of [['the line is cut', () => b.line.cut(), () => { b.line.state = 'ok'; }, 9], ['the line goes silent', () => { for (const w of b.line.open) w.dead = true; }, () => {}, 16]]) {
      harm(); await a.waitForTimeout(4500); const [x, y] = [await state(a), await state(b)]; check(`bad connection, ${name}: both wait`, x.waiting && y.waiting && /Waiting for Water Girl/.test(x.toast) && /Waiting for Fire Boy/.test(y.toast), `${x.toast} ${y.toast}`);
      if (name === 'the line is cut') { await shot(b, 'two-waiting'); await a.waitForTimeout(3000); } const z = await state(a); check(`bad connection, ${name}: the clock stands still`, z.left === x.left && z.points === x.points);
      heal(); const t = Date.now(); const ok = await a.waitForFunction(() => !game.waiting, null, { timeout: most * 1000 }).then(() => true, () => false); check(`bad connection, ${name}: it goes on by itself`, ok, `${((Date.now() - t) / 1000).toFixed(1)} s`);
      await a.waitForTimeout(5000); for (const p of [a, b]) await p.evaluate(() => { window.playing = false; }); await a.waitForTimeout(2200);
      const [p, q] = [await state(a), await state(b)]; check(`bad connection, ${name}: both screens agree again`, p.points === q.points && p.spots === q.spots && Math.abs(p.left - q.left) < 0.6 && p.points !== z.points, `${z.points} ${p.points} ${q.points}`); for (const p of [a, b]) await p.evaluate(() => { window.playing = true; });
    }
    check('bad connection: no errors', !a.errors.length && !b.errors.length, [...a.errors, ...b.errors].join()); await a.context().close(); await b.context().close();
  },
  async '3d: live'() {
    // The real loop, drawing by itself, on a small window.
    const p = await open({ viewport: { width: 480, height: 270 } }, '3d-world/'); await ready(p);
    check('live: the clock and the pause menu work without help', await p.evaluate(async () => {
      document.querySelector('#play').click(); document.querySelector('#seat2').click(); document.querySelector('[data-level=forest]').click();
      for (let i = 0; i < 200 && document.querySelector('#hero0').hidden; i++) await new Promise((ok) => setTimeout(ok, 100));
      await new Promise((ok) => setTimeout(ok, 1500));
      document.querySelector('#pause').click(); return document.querySelector('#menu').open && document.querySelector('#hero0 small').textContent === 'Fire';
    }));
    check('live: no errors', !p.errors.length, p.errors.join()); await p.context().close();
  },
  async '3d: touch'() {
    const p = await open(PHONE, '3d-world/?test'); await ready(p); await p.evaluate(() => game.draw(0.1)); await shot(p, 'touch-title');
    await play(p); await calm(p); await steps(p, 20); await look(p); await shot(p, 'touch-play');
    const cdp = await p.context().newCDPSession(p), mid = async (q) => { const b = await p.locator(q).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const fingers = new Map(), send = (type, points = [...fingers.values()]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const down = async (id, q) => { fingers.set(id, { ...q, id }); await send('touchStart'); }, move = async (id, q) => { fingers.set(id, { ...q, id }); await send('touchMove'); }, up = async (id) => { const gone = fingers.get(id); fingers.delete(id); await send('touchEnd', [gone]); };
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
    const run = await mid('#t-sprint'); await down(1, stick); await move(1, { x: stick.x, y: stick.y + 45 }); await steps(p, 30); const slow = await p.evaluate(() => game.heroes[0].speed); await down(6, run); await up(6); await steps(p, 30); const fast = await p.evaluate(() => game.heroes[0].speed);
    check('the sprint button makes the hero run', fast > slow * 1.3, `${slow.toFixed(1)} ${fast.toFixed(1)}`); await look(p); await shot(p, 'touch-sprint'); await up(1); await steps(p, 60); check('sprinting stops with the stick', await p.evaluate(() => document.querySelector('#t-sprint').ariaPressed === 'false'));
    for (let i = 0; i < 2; i++) { await down(4, sw); await up(4); await steps(p, 6); } check('in the match the other side does not join in for Electro', (await heroes(p)).every((h) => h.element !== 'electro'));
    await down(5, burst); await steps(p, 8); await up(5); await steps(p, 4); check('a short press on burst does nothing', (await heroes(p))[0].cooldown === 0);
    await down(5, burst); await steps(p, 30); await up(5); check('holding burst bursts', (await heroes(p))[0].cooldown > 0);
    await p.tap('#t-hero'); await down(1, stick); await move(1, { x: stick.x + 45, y: stick.y }); const c = await heroes(p); await steps(p, 120); b = await heroes(p); await up(1);
    check('the other side can be played', await p.evaluate(() => game.active === 1) && far(c[1], b[1]) > 5, `${far(c[1], b[1]).toFixed(1)} ${far(b[0], b[1]).toFixed(1)}`);
    await look(p); await shot(p, 'touch-water');
    await apart(p, 'sideways', '#hero1');
    await p.tap('#pause'); await shot(p, 'touch-pause'); await p.tap('#resume'); check('touch: resumes', await p.waitForFunction(() => game.state === 'play', null, { timeout: 5000 }).then(() => true, () => false));
    check('3D touch: no errors', !p.errors.length, p.errors.join()); await p.context().close();
    const t = await open(TALL, '3d-world/?test'); await ready(t); await t.evaluate(() => game.draw(0.1)); await shot(t, 'tall-title'); check('upright: the front page fits', await t.evaluate(() => [...document.querySelectorAll('.sheet, #front button')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }))); await play(t); await steps(t, 30); await look(t); await shot(t, 'tall-play'); await apart(t, 'upright', '#hero0');
    check('upright phone: no errors', !t.errors.length, t.errors.join()); await t.context().close();
  },
};

const only = process.argv[2];
await Promise.all(Object.entries(groups).filter(([n]) => !only || n.includes(only)).map(async ([n, run]) => { try { await run(); } catch (e) { check(n, false, e.message.split('\n').slice(0, 3).join(' ')); } }));
await close();
console.log(failed ? `${failed} failed` : 'All passed');
process.exitCode = failed ? 1 : 0;
