// Takes the pictures on the level cards from the levels themselves: npm run build && node e2e/pictures.mjs, then build again.
import { serve } from './site.mjs';

const { site, browser, close } = await serve(), page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const VIEWS = {
  forest: { heroes: [[-1.6, 5], [1.2, 4.6]], yaw: 0.05, pitch: 0.3, back: 6.6 },
  temple: { heroes: [[-1.4, -40], [1.6, -40.6]], yaw: -0.1, pitch: 0.34, back: 9.5 },
  volcano: { heroes: [[-1.6, -58], [1.4, -58.4]], yaw: 0.1, pitch: 0.36, back: 9.5 },
};
await page.goto(`${site}battle-royale/?test`);
await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 90000 });
await page.addStyleTag({ content: '#hud,#title,#toast{display:none!important}' });
const save = (name) => page.evaluate(async (n) => {
  const from = document.querySelector('#view'), c = document.createElement('canvas');
  c.width = 480; c.height = 300;
  game.draw(1 / 60); c.getContext('2d').drawImage(from, 0, 0, 480, 300);
  return [n, c.toDataURL('image/webp', 0.86).split(',')[1]];
}, name);
const { writeFileSync } = await import('node:fs'), keep = ([name, data]) => writeFileSync(new URL(`../src/ui/pictures/${name}.webp`, import.meta.url), Buffer.from(data, 'base64'));
const pose = (v) => page.evaluate(({ heroes, yaw, pitch, back }) => {
  game.sim.mode = 'solo';
  const ground = (x, z) => (game.adventure ? game.adventure.height(x, z) : 0.3);
  heroes.forEach(([x, z], i) => { const h = game.heroes[i]; h.moveTo({ x, y: ground(x, z) + 0.05, z }); h.facing = yaw + (i ? 0.35 : -0.35); });
  for (let i = 0; i < 20; i++) game.step();
  const [x, z] = heroes[0], cam = game.cameras[0];
  cam.update = () => { cam.camera.position.set(x + 1.4 + Math.sin(yaw) * back, ground(x, z) + 1.2 + Math.sin(pitch) * back, z + Math.cos(yaw) * back); cam.camera.lookAt(x + 1.4, ground(x, z) + 1.7, z - 2); };
  game.heroes.forEach((h) => { h.vitals.safe = 0; });
  for (let i = 0; i < 6; i++) game.draw(1 / 30);
}, v);
for (const [id, v] of Object.entries(VIEWS)) { await page.evaluate((l) => enter(l, 1), id); await pose(v); keep(await save(id)); }
await page.evaluate(() => enter('island', 1)); await pose({ heroes: [[-1.4, 8], [1.4, 7.6]], yaw: 0.1, pitch: 0.3, back: 9 }); keep(await save('island'));
await close();
