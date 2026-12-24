import { describe, expect, it } from 'vitest';
import { RUN_TIME, SLIMES_FROM, type Pillar } from '../src/adventure/shrineRun';
import { HERO_ELEMENTS, type HeroId } from '../src/core/types';
import { idle } from '../src/controls/intent';
import { STEP } from '../src/world/physics';
import { islandRig, type Rig } from './rig';

const idleAsk = idle();
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const run = (r: Rig) => r.sim.adventure.run!;
/** Puts the right hero beside a pillar in its element and bursts. */
const wake = (r: Rig, p: Pillar): void => {
  const i: HeroId = HERO_ELEMENTS[0].includes(p.element) || p.element === 'electro' ? 0 : 1, h = r.sim.heroes[i];
  r.put(i, p.position.x + 2.2, p.position.z); if (p.element === 'electro') h.become('electro'); else h.setElement(p.element);
  h.cooldown = 0; r.run(STEP, i ? {} : { burst: true }, i ? { burst: true } : {});
};

describe('the pillar challenge', () => {
  it('only a burst of the same element wakes a pillar', async () => {
    const r = await islandRig(), p = run(r).pillars.find((q) => q.element === 'earth')!; r.put(1, 0, 6); r.put(0, p.position.x + 2.2, p.position.z, 'fire');
    r.run(STEP, { burst: true }); expect(run(r).points).toBe(0);
    r.sim.heroes[0].setElement('earth'); r.run(1, { attack: true }); expect(run(r).points).toBe(0);
    wake(r, p); expect(run(r).points).toBe(1); expect(r.log.shrine).toHaveLength(1);
  });
  it('a pillar goes away, cannot be woken meanwhile, and comes up somewhere else', async () => {
    const r = await islandRig(), p = run(r).pillars[0]!, old = { ...p.position };
    wake(r, p); expect(p.away).toBeGreaterThan(0); wake(r, p); expect(run(r).points).toBe(1);
    r.run(1.5); expect(p.away).toBe(0); expect(far(p.position, old)).toBeGreaterThan(15); wake(r, p); expect(run(r).points).toBe(2);
  });
  it('always comes up on free, level ground that can be walked to, clear of the others', async () => {
    const r = await islandRig('split', { seed: 9 }), c = run(r), spots = new Set<string>(); c.left = 9e9; r.sim.adventure.live = false; // no slimes, only pillars
    for (let i = 0; i < 140; i++) {
      const p = c.pillars[i % 7]!; c.wake(p); expect(c.fits(p.next.x, p.next.z)).toBe(true); p.rise(); spots.add(`${Math.round(p.position.x / 4)},${Math.round(p.position.z / 4)}`);
      for (const q of c.pillars) if (q !== p) expect(far(p.position, q.position)).toBeGreaterThan(8.9);
      for (const h of r.sim.heroes) expect(far(p.position, h.position)).toBeGreaterThan(5.9);
    }
    expect(spots.size).toBeGreaterThan(60);
  });
  it('slimes come after 20 seconds, away from the heroes, and go after both', async () => {
    const r = await islandRig(), a = r.sim.adventure; r.put(0, -10, 6); r.put(1, 10, 6);
    r.run(SLIMES_FROM - 0.2); expect(a.monsters.list).toHaveLength(0); const seen = new Map<number, HeroId | null>();
    for (let t = 0; t < 14; t += STEP) { for (const h of r.sim.heroes) h.vitals.safe = 9; r.run(STEP); for (const m of a.monsters.list) if (!seen.has(m.id)) { seen.set(m.id, m.hunts); expect(m.def.look).toBe('slime'); for (const h of r.sim.heroes) expect(far(m.position, h.position)).toBeGreaterThan(6); } }
    expect(new Set(seen.values())).toEqual(new Set([0, 1])); expect(r.log.slimes).toHaveLength(1);
    for (const i of [0, 1] as const) expect(Math.min(...a.monsters.list.filter((m) => m.hunts === i).map((m) => far(m.position, r.sim.heroes[i].position)))).toBeLessThan(5);
  });
  it('slimes hurt, can be beaten, and there are never more than eight', async () => {
    const r = await islandRig(), a = r.sim.adventure; r.put(0, 0, 6, 'earth'); r.put(1, 1.5, 6, 'air'); let most = 0;
    for (let t = 0; t < 175; t += STEP) { r.sim.heroes[1].vitals.safe = 9; if (r.sim.heroes[0].vitals.health < 60) r.sim.heroes[0].vitals.health = 100; r.run(STEP); most = Math.max(most, a.monsters.list.length); }
    expect(r.log.hurt!.length).toBeGreaterThan(3); expect(most).toBeGreaterThan(5); expect(most).toBeLessThanOrEqual(8);
    const before = a.purse; for (const m of [...a.monsters.list]) m.onHit({ element: 'electro', hero: 0, from: m.position, strength: 1, damage: 999 }); expect(a.purse).toBeGreaterThan(before); expect(run(r).slimes).toBeGreaterThan(3);
  }, 30_000);
  it('ends after three minutes, and nothing counts afterwards', async () => {
    const r = await islandRig(), c = run(r); r.put(0, 0, 6); r.put(1, 1.5, 6);
    for (let t = 0; t < RUN_TIME - 0.5; t += STEP) { for (const h of r.sim.heroes) h.vitals.safe = 9; r.run(STEP); } expect(c.over).toBeNull();
    r.run(1); expect(c.over).toBe('time'); expect(r.log.runOver).toEqual([{ points: 0, why: 'time' }]); expect(r.log.tick).toHaveLength(10); expect(r.sim.adventure.monsters.list).toHaveLength(0);
    wake(r, c.pillars[0]!); r.run(3); expect(c.points).toBe(0); expect(r.log.runOver).toHaveLength(1);
  });
  it('is over when the shared hearts run out', async () => {
    const r = await islandRig(), { vitals } = r.sim.heroes[0];
    for (let i = 0; i < 5; i++) { expect(run(r).over).toBeNull(); vitals.rise(); r.run(STEP * 2); vitals.safe = 0; vitals.hurt(999); r.run(STEP * 2); }
    expect(run(r).over).toBe('hearts'); expect(r.log.lost).toBeUndefined(); expect(r.log.runOver).toHaveLength(1);
  });
  it('agrees on two devices, also after one of them reloads', async () => {
    const a = await islandRig('duo', { hero: 0, host: true, seed: 3 }), b = await islandRig('duo', { hero: 1, host: false, seed: 4 }); a.sim.partnerHere = b.sim.partnerHere = true; let n = 0;
    const both = (seconds: number, to = b) => { for (let t = 0; t < seconds; t += STEP) { a.run(STEP); to.run(STEP); if (n++ % 3 === 0 && n % 5) { a.sim.hear(to === b ? 'b' : 'c', JSON.parse(JSON.stringify(to.sim.duo!.pack()))); to.sim.hear('a', JSON.parse(JSON.stringify(a.sim.duo!.pack()))); } } };
    const same = (to: Rig) => { expect(run(to).points).toBe(run(a).points); run(a).pillars.forEach((p, i) => { const q = run(to).pillars[i]!; expect(q.away).toBe(0); expect(far(p.position, q.position)).toBeLessThan(0.02); }); expect(Math.abs(run(to).left - run(a).left)).toBeLessThan(0.5); };
    both(0.5); const p = run(b).pillars.find((q) => q.element === 'water')!; b.put(1, p.position.x - 2.2, p.position.z, 'water'); both(0.4);
    b.run(STEP, {}, {}); b.sim.step([{ ...idleAsk }, { ...idleAsk, burst: true }], [0, 0]); both(2.2);
    expect(run(a).points).toBe(1); expect(b.log.shrine).toHaveLength(1); same(b);
    for (let t = 0; t < 26; t++) { for (const s of [a, b]) for (const h of s.sim.heroes) h.vitals.safe = 9; both(1); } expect(a.sim.adventure.monsters.list.length).toBeGreaterThan(0); expect(b.sim.adventure.monsters.list.map((m) => m.kind)).toEqual(a.sim.adventure.monsters.list.map((m) => m.kind));
    const c = await islandRig('duo', { hero: 1, host: false, seed: 8 }); c.sim.partnerHere = true; both(1, c); same(c); expect(c.log.shrine).toBeUndefined();
    run(a).left = 0.1; both(1, c); expect(run(c).over).toBe('time'); expect(c.log.runOver).toHaveLength(1);
  });
});
