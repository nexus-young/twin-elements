import { describe, expect, it } from 'vitest';
import { RUN_TIME, SLIMES_FROM, type Pillar } from '../src/adventure/shrineRun';
import { HERO_ELEMENTS, type HeroId } from '../src/core/types';
import { Rival } from '../src/characters/rival';
import { idle, type Intent } from '../src/controls/intent';
import { random } from '../src/world/terrain';
import { STEP } from '../src/world/physics';
import { islandRig, type Rig } from './rig';

const idleAsk = idle();
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const run = (r: Rig) => r.sim.adventure.run!;
const total = (r: Rig) => run(r).points[0] + run(r).points[1];
/** Puts the right hero beside a pillar in its element and bursts. */
const wake = (r: Rig, p: Pillar): void => {
  const i: HeroId = HERO_ELEMENTS[0].includes(p.element) || p.element === 'electro' ? 0 : 1, h = r.sim.heroes[i];
  r.put(i, p.position.x + 2.2, p.position.z); if (p.element === 'electro') h.become('electro'); else h.setElement(p.element);
  h.cooldown = 0; r.run(STEP, i ? {} : { burst: true }, i ? { burst: true } : {});
};

describe('the pillar challenge', () => {
  it('only a burst of the same element wakes a pillar', async () => {
    const r = await islandRig(), p = run(r).pillars.find((q) => q.element === 'earth')!; r.put(1, 0, 6); r.put(0, p.position.x + 2.2, p.position.z, 'fire');
    r.run(STEP, { burst: true }); expect(total(r)).toBe(0);
    r.sim.heroes[0].setElement('earth'); r.run(1, { attack: true }); expect(total(r)).toBe(0);
    wake(r, p); expect(total(r)).toBe(1); expect(r.log.shrine).toHaveLength(1);
  });
  it('a pillar goes away, cannot be woken meanwhile, and comes up somewhere else', async () => {
    const r = await islandRig(), p = run(r).pillars[0]!, old = { ...p.position };
    wake(r, p); expect(p.away).toBeGreaterThan(0); wake(r, p); expect(total(r)).toBe(1);
    r.run(1.5); expect(p.away).toBe(0); expect(far(p.position, old)).toBeGreaterThan(15); wake(r, p); expect(total(r)).toBe(2);
  });
  it('always comes up on free, level ground that can be walked to, clear of the others', async () => {
    const r = await islandRig('split', { seed: 9 }), c = run(r), spots = new Set<string>(); c.left = 9e9; r.sim.adventure.live = false; // no slimes, only pillars
    for (let i = 0; i < 140; i++) {
      const p = c.pillars[i % 7]!; c.wake(p, 0); expect(c.fits(p.next.x, p.next.z)).toBe(true); p.rise(); spots.add(`${Math.round(p.position.x / 4)},${Math.round(p.position.z / 4)}`);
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
    for (const m of [...a.monsters.list]) m.onHit({ element: 'electro', hero: 0, from: m.position, strength: 1, damage: 999 }); expect(a.purse).toBe(0); expect(run(r).slimes).toBeGreaterThan(3);
  }, 30_000);
  it('ends after three minutes, and nothing counts afterwards', async () => {
    const r = await islandRig(), c = run(r); r.put(0, 0, 6); r.put(1, 1.5, 6);
    for (let t = 0; t < RUN_TIME - 0.5; t += STEP) { for (const h of r.sim.heroes) h.vitals.safe = 9; r.run(STEP); } expect(c.over).toBe(false);
    r.run(1); expect(c.over).toBe(true); expect(r.log.runOver).toEqual([{ points: [0, 0], winner: null }]); expect(r.log.tick).toHaveLength(10); expect(r.sim.adventure.monsters.list).toHaveLength(0);
    wake(r, c.pillars[0]!); r.run(3); expect(c.points).toEqual([0, 0]); expect(r.log.runOver).toHaveLength(1);
  }, 30_000);
  it('gives each point to the hero who woke the pillar, and the one with more wins', async () => {
    const r = await islandRig(), c = run(r), of = (e: string) => c.pillars.find((q) => q.element === e)!;
    wake(r, of('fire')); wake(r, of('water')); expect(c.points).toEqual([1, 1]); expect(c.winner).toBeNull(); wake(r, of('air')); expect(c.points).toEqual([1, 2]); expect(r.log.shrine!.map((e) => e.by)).toEqual([0, 1, 1]);
    c.left = 0.01; r.run(STEP * 2); expect(r.log.runOver).toEqual([{ points: [1, 2], winner: 1 }]);
  });
  it('the Electro pillar is open to both, in any form', async () => {
    for (const [i, e] of [[0, 'earth'], [1, 'cryo']] as const) {
      const r = await islandRig(), c = run(r), p = c.pillars.find((q) => q.element === 'electro')!; r.put(i ? 0 : 1, 0, 6); r.put(i, p.position.x + 2.2, p.position.z, e);
      r.run(STEP, i ? {} : { burst: true }, i ? { burst: true } : {}); expect(c.points).toEqual(i ? [0, 1] : [1, 0]);
    }
  });
  it('a knock-out only costs time, and nobody heals the other', async () => {
    const r = await islandRig(), [a, b] = r.sim.heroes; r.put(0, 0, 6); r.put(1, 1.5, 6, 'water');
    for (let i = 0; i < 7; i++) { a.vitals.rise(); a.vitals.safe = 0; a.vitals.hurt(999); r.run(STEP * 2); } expect(run(r).over).toBe(false); expect(r.log.lost).toBeUndefined(); expect(r.sim.adventure.hearts).toBe(5);
    b.vitals.safe = 0; b.vitals.hurt(999); r.run(3.5); expect(a.vitals.up || b.vitals.up).toBe(false); r.run(1); expect(a.vitals.up && b.vitals.up).toBe(true); expect(far(a.position, { x: 0, z: 6 })).toBeLessThan(1.5); expect(r.log.regroup).toBeUndefined();
    a.vitals.health = b.vitals.health = 50; r.run(STEP, {}, { burst: true }); r.sim.adventure.struck(1); expect(a.vitals.health).toBe(50); expect(b.vitals.health).toBeGreaterThan(60);
  });
  it('alone, the computer plays the other hero and scores fairly, on either side', async () => {
    const scores: number[] = [];
    for (const [hero, seed] of [[0, 3], [0, 11], [1, 5], [1, 21]] as const) {
      const r = await islandRig('solo', { hero, seed }), me = r.sim.heroes[hero]; r.put(hero, 0, 6);
      for (let t = 0; t < RUN_TIME + 1; t += STEP) { me.vitals.safe = 9; r.run(STEP); }
      const [mine, theirs] = [run(r).points[hero], run(r).points[hero ? 0 : 1]]; expect(mine).toBe(0); scores.push(theirs); expect(r.log.electro).toBeUndefined();
    }
    console.log('computer', scores); expect(Math.min(...scores)).toBeGreaterThan(6); expect(Math.max(...scores)).toBeLessThan(19);
  }, 60_000);
  it('agrees on two devices, also after one of them reloads', async () => {
    const a = await islandRig('duo', { hero: 0, host: true, seed: 3 }), b = await islandRig('duo', { hero: 1, host: false, seed: 4 }); a.sim.partnerHere = b.sim.partnerHere = true; let n = 0;
    const both = (seconds: number, to = b) => { for (let t = 0; t < seconds; t += STEP) { a.run(STEP); to.run(STEP); if (n++ % 3 === 0 && n % 5) { a.sim.hear(to === b ? 'b' : 'c', JSON.parse(JSON.stringify(to.sim.duo!.pack()))); to.sim.hear('a', JSON.parse(JSON.stringify(a.sim.duo!.pack()))); } } };
    const same = (to: Rig) => { expect(run(to).points).toEqual(run(a).points); run(a).pillars.forEach((p, i) => { const q = run(to).pillars[i]!; expect(q.away).toBe(0); expect(far(p.position, q.position)).toBeLessThan(0.02); }); expect(Math.abs(run(to).left - run(a).left)).toBeLessThan(0.5); };
    both(0.5); const p = run(b).pillars.find((q) => q.element === 'water')!; b.put(1, p.position.x - 2.2, p.position.z, 'water'); both(0.4);
    b.run(STEP, {}, {}); b.sim.step([{ ...idleAsk }, { ...idleAsk, burst: true }], [0, 0]); both(2.2);
    expect(run(a).points).toEqual([0, 1]); expect(b.log.shrine).toHaveLength(1); same(b);
    for (let t = 0; t < 26; t++) { for (const s of [a, b]) for (const h of s.sim.heroes) h.vitals.safe = 9; both(1); } expect(a.sim.adventure.monsters.list.length).toBeGreaterThan(0); expect(b.sim.adventure.monsters.list.map((m) => m.kind)).toEqual(a.sim.adventure.monsters.list.map((m) => m.kind));
    const c = await islandRig('duo', { hero: 1, host: false, seed: 8 }); c.sim.partnerHere = true; both(1, c); same(c); expect(c.log.shrine).toBeUndefined();
    run(a).left = 0.1; both(1, c); expect(run(c).over).toBe(true); expect(c.log.runOver).toHaveLength(1);
  });
  it.each([['a steady line', 0, 999, 999], ['a line that loses every third message', 0.33, 999, 999], ['a line that breaks for 20 seconds', 0, 40, 60]])('two devices agree in the end over %s', async (_, lossy, from, to) => {
    const rigs = [await islandRig('duo', { hero: 0, host: true, seed: 3 }), await islandRig('duo', { hero: 1, host: false, seed: 4 })] as const, players = [new Rival(random(1)), new Rival(random(2))], rnd = random(9);
    const wire: { at: number; to: 0 | 1; text: string }[] = [], heard = [0, 0], claims = new Set<string>(); let sum = 0, sent = 0, waited = 0;
    for (let n = 0; n < 60 * 110; n++) {
      const t = n * STEP;
      while (wire[0] && wire[0].at <= t) { const m = wire.shift()!; heard[m.to] = t; rigs[m.to].sim.hear(m.to ? 'a' : 'b', JSON.parse(m.text)); }
      for (const i of [0, 1] as const) {
        const { sim } = rigs[i], h = sim.heroes[i], wait = t - heard[i]! > 2.5; sim.partnerHere = !wait; if (wait) waited++; h.vitals.safe = 9;
        if (!wait) { const asks: [Intent, Intent] = [idle(), idle()]; asks[i] = players[i]!.step(h, sim.adventure.run!, sim.adventure, STEP); sim.step(asks, [0, 0]); }
        if (n % 3 === i && !(t > from && t < to) && rnd() >= lossy) { const text = JSON.stringify(sim.duo!.pack()); sum += text.length; sent++; wire.push({ at: t + 0.09, to: i ? 0 : 1, text }); }
      }
      for (const note of rigs[1].sim.adventure.notes) if (note[0] === 'w') claims.add(note.join());
    }
    const [x, y] = [run(rigs[0]), run(rigs[1])]; expect(y.points).toEqual(x.points); expect(y.points[1]).toBeGreaterThanOrEqual(claims.size - 1); expect(x.points[0]).toBeGreaterThan(3); expect(y.points[1]).toBeGreaterThan(3);
    x.pillars.forEach((p, i) => expect(far(p.next, y.pillars[i]!.next)).toBeLessThan(0.02)); expect(Math.abs(x.left - y.left)).toBeLessThan(0.4); rigs[0].sim.heroes.forEach((h, i) => expect(far(h.position, rigs[1].sim.heroes[i]!.position)).toBeLessThan(2.5));
    if (to < 999) expect(waited / 120).toBeGreaterThan(16); console.log('bytes', Math.round(sum / sent), String(x.points), claims.size);
  }, 60_000);
});
