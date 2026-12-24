import { describe, expect, it } from 'vitest';
import { boonsOf, buy, freshProgress, isOpen, readProgress, UPGRADES, earn, expire, GEMS_LAST, purseOf, swapCoins, useUp } from '../src/adventure/upgrades';
import { ATTACKS } from '../src/combat/attacks';
import { Vitals } from '../src/combat/vitals';
import { ALL_ELEMENTS, type ElementId } from '../src/core/types';
import { LEVELS } from '../src/levels';
import type { PartDef } from '../src/levels/types';
import { hurts, MONSTER_KINDS, monsterDef, type MonsterKind } from '../src/monsters/kinds';
import type { Monster } from '../src/monsters/monsters';
import { readNote } from '../src/net/notes';
import { STEP } from '../src/world/physics';
import { field, rig, type Rig } from './rig';

const spawn = (r: Rig, kind: MonsterKind, x = 0, z = -4): Monster => { const m = r.sim.adventure.monsters.spawn(kind, { x, z }, 'test'); m.time = 9; r.run(STEP * 2); return m; };
const struck = (m: Monster, element: ElementId, damage: number, more = {}) => m.onHit({ element, hero: 0, from: { x: 0, y: 0, z: 0 }, strength: 1, damage, ...more });

describe('health', () => {
  it('a blow is followed by a second of safety', () => {
    const v = new Vitals(100);
    expect(v.hurt(30)).toBe('hurt'); expect(v.hurt(30)).toBe('no'); expect(v.health).toBe(70);
    v.step(1.01); expect(v.hurt(200)).toBe('fell'); expect(v.up).toBe(false); expect(v.hurt(10)).toBe('no');
  });
  it('Second wind works once in each life', () => {
    const v = new Vitals(100); v.wind = true;
    expect(v.hurt(500)).toBe('hurt'); expect(v.health).toBe(1); v.safe = 0; expect(v.hurt(500)).toBe('fell');
    v.rise(); v.safe = 0; expect(v.hurt(500)).toBe('hurt');
  });
  it('a fallen hero gets up again, twice as fast beside a friend', async () => {
    const wait = async (x: number) => { const r = await rig(field()); r.put(0, 0, 0); r.put(1, x, 0); r.sim.heroes[0].vitals.hurt(999); let t = 0; while (!r.sim.heroes[0].vitals.up) { r.run(STEP); t += STEP; } return t; };
    expect(await wait(20)).toBeCloseTo(4, 1); expect(await wait(1)).toBeCloseTo(2, 1);
  });
  it('when both fall, the fight starts over and they come back to the camp', async () => {
    const r = await rig(field({ parts: [{ kind: 'camp', x: 0, z: 0 }], encounters: [{ id: 'e', x: 0, z: -20, r: 8, waves: [[['leafSlime', 0, 0]]] }] })), a = r.sim.adventure;
    r.put(0, -1, 1); r.put(1, 1, 1); r.run(0.2); r.put(0, 0, -15); r.put(1, 1, -15); r.run(0.3);
    expect(a.monsters.list).toHaveLength(1); a.monsters.list[0]!.health = 5;
    for (const h of r.sim.heroes) { h.vitals.safe = 0; h.vitals.hurt(999); }
    r.run(0.1); expect(a.monsters.list).toHaveLength(0); r.run(3);
    for (const h of r.sim.heroes) { expect(h.vitals.health).toBe(100); expect(h.position.z).toBeGreaterThan(-4); }
    expect(r.log.regroup).toHaveLength(1); r.put(0, 0, -15); r.run(0.3); expect(a.monsters.list[0]!.health).toBe(a.monsters.list[0]!.max);
  });
});

describe('shared hearts', () => {
  const fell = (r: Rig, i: 0 | 1) => { const v = r.sim.heroes[i].vitals; v.rise(); r.run(STEP * 2); v.safe = v.shield = 0; v.hurt(999); r.run(STEP * 2); };
  it('every knock-out of either hero costs one, and the fifth ends the try', async () => {
    const r = await rig(field()), a = r.sim.adventure; r.put(1, 20, 0);
    [0, 1, 0, 1].forEach((i, n) => { fell(r, i as 0 | 1); expect(a.hearts).toBe(4 - n); expect(a.lost).toBe(false); });
    fell(r, 0); expect(a.hearts).toBe(0); expect(a.lost).toBe(true); r.run(6); expect(r.log.lost).toHaveLength(1); expect(r.log.heart!.map((h) => h.left)).toEqual([4, 3, 2, 1, 0]); expect(r.sim.heroes[0].vitals.up).toBe(false);
  });
  it('one knock-out costs one heart, however long it lasts', async () => { const r = await rig(field()); r.put(1, 20, 0); fell(r, 0); r.run(6); expect(r.sim.adventure.hearts).toBe(4); expect(r.sim.heroes[0].vitals.up).toBe(true); });
  it('the follower of a single player costs none', async () => { const r = await rig(field(), 'solo'); fell(r, 1); expect(r.sim.adventure.hearts).toBe(5); fell(r, 0); expect(r.sim.adventure.hearts).toBe(4); });
});

describe('Water Girl heals', () => {
  it('both heroes, when her attack reaches a monster, and Fire Boy’s does not', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'fire'); r.put(1, 1, 0, 'water'); const m = spawn(r, 'golem', 0, -3), [a, b] = r.sim.heroes.map((h) => h.vitals) as [Vitals, Vitals]; m.daze(99); a.health = b.health = 50;
    r.run(1, { attack: true }); expect([a.health, b.health]).toEqual([50, 50]); expect(m.health).toBeLessThan(m.max);
    r.run(2, {}, { attack: true }); expect(a.health).toBeGreaterThanOrEqual(56); expect(b.health).toBe(a.health); expect(a.health).toBeLessThanOrEqual(68);
  });
  it('not by hitting the air, not above full, and never someone who is down', async () => {
    const r = await rig(field()); r.put(0, 0, 0); r.put(1, 1, 0, 'air'); const [a, b] = r.sim.heroes.map((h) => h.vitals) as [Vitals, Vitals]; b.health = 40; r.run(1.5, {}, { attack: true }); expect(b.health).toBe(40);
    const m = spawn(r, 'golem', 0, -3); m.daze(99); b.health = 99; a.hurt(999); r.run(1, {}, { attack: true }); expect(b.health).toBe(100); expect(a.up).toBe(false);
  });
});

describe('the Crystallize shield', () => {
  it('protects both when it starts on a monster, but not all the time', async () => {
    const r = await rig(field()); r.put(0, 0, 9); r.put(1, 12, 9); const m = spawn(r, 'golem'); struck(m, 'earth', 1); struck(m, 'dendro', 1); struck(m, 'water', 1); struck(m, 'earth', 1);
    m.mark = 'water'; m.markLeft = 5; struck(m, 'earth', 1);
    for (const h of r.sim.heroes) { expect(h.vitals.shield).toBeGreaterThan(4); expect(h.vitals.hurt(50)).toBe('no'); }
    r.run(5); m.mark = 'water'; m.markLeft = 5; struck(m, 'earth', 1); expect(r.sim.heroes[0].vitals.shield).toBe(0);
    r.run(8); m.mark = 'water'; m.markLeft = 5; struck(m, 'earth', 1); expect(r.sim.heroes[0].vitals.shield).toBeGreaterThan(4);
  });
});

describe('attacks', () => {
  for (const element of ALL_ELEMENTS) it(`${element} hurts what is in front, and rests in between`, async () => {
    const r = await rig(field()), hero = (['fire', 'earth', 'dendro', 'electro'].includes(element) ? 0 : 1) as 0 | 1;
    r.put(hero ? 0 : 1, 25, 0); r.put(hero, 0, -1.4);
    if (element === 'electro') r.sim.heroes[0].become('electro'); else r.sim.heroes[hero].setElement(element);
    const m = spawn(r, element === 'earth' ? 'leafSlime' : 'golem'); m.daze(99); const full = m.health;
    const press = { attack: true }; r.run(0.3, hero ? {} : press, hero ? press : {}); const first = full - m.health;
    expect(first).toBeGreaterThan(0); expect(r.log.attack).toHaveLength(1);
    r.run(ATTACKS[element].rest * 3, hero ? {} : press, hero ? press : {}); expect(r.log.attack!.length).toBeGreaterThanOrEqual(3); expect(r.log.attack!.length).toBeLessThanOrEqual(5);
  });
  it('do not reach behind walls of distance: nothing is hurt far away', async () => {
    const r = await rig(field()); r.put(0, 0, 10, 'fire'); r.put(1, 30, 0); const m = spawn(r, 'golem', 0, -8); m.daze(99); r.run(1.5, { attack: true }); expect(m.health).toBe(m.max);
  });
  it('an element does little to its own kind and more to its opposite', () => {
    for (const k of MONSTER_KINDS) { const own = monsterDef(k).element; expect(hurts(own, own)).toBeLessThan(0.6); expect(ALL_ELEMENTS.some((e) => hurts(own, e) >= 1.4)).toBe(true); }
  });
  it('Cryo slows and then freezes, and golems need their armour cracked', async () => {
    const r = await rig(field()); r.put(0, 0, 9); r.put(1, 2, 9); const s = spawn(r, 'fireSlime');
    for (let i = 0; i < 4; i++) struck(s, 'cryo', 1); expect(s.state).toBe('frozen'); r.run(2.4); expect(s.state).not.toBe('frozen');
    const g = spawn(r, 'golem', 4, -4), before = g.health; struck(g, 'dendro', 40); const light = before - g.health; struck(g, 'earth', 40, { heavy: true, burst: true }); const mid = g.health; r.run(1.1); struck(g, 'dendro', 40); expect(g.cracked).toBe(true); expect(mid - g.health).toBeGreaterThan(light * 2);
  });
  it('bursts wait four seconds in a level, and Water’s heals', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'fire'); r.put(1, 1.5, 0, 'water'); r.sim.heroes[0].vitals.health = 50;
    r.run(STEP, {}, { burst: true }); r.run(0.1); expect(r.sim.heroes[0].vitals.health).toBe(68); expect(r.sim.heroes[1].cooldown).toBeCloseTo(3.9, 0);
    r.run(3, {}, { burst: true }); expect(r.log.burst).toHaveLength(1); r.run(1.1, {}, { burst: true }); expect(r.log.burst).toHaveLength(2);
  });
});

describe('monsters', () => {
  it('see heroes, come closer, warn, strike and can be avoided', async () => {
    const r = await rig(field()); r.put(0, 0, 4, 'fire'); r.put(1, 30, 0); const m = spawn(r, 'leafSlime', 0, -6), far = 10;
    r.run(1.5); expect(Math.hypot(m.position.x - r.sim.heroes[0].position.x, m.position.z - 4)).toBeLessThan(far - 1);
    let waited = 0; while (!r.log.danger && waited < 6) { r.run(STEP); waited += STEP; }
    const d = r.log.danger![0]!.danger; expect(d.warn).toBeGreaterThan(0.6); r.run(0.4); expect(r.log.hurt).toBeUndefined();
    r.put(0, d.at.x + d.size + 2.5, d.at.z); r.run(d.warn); expect(r.log.hurt).toBeUndefined();
  });
  it('hurt a hero who stays', async () => {
    const r = await rig(field()); r.put(0, 0, 4, 'fire'); r.put(1, 30, 0); spawn(r, 'leafSlime', 0, 0); r.run(5); expect(r.log.hurt!.length).toBeGreaterThan(0); expect(r.sim.heroes[0].vitals.health).toBeLessThan(100);
  });
  it('sprites and wisps keep their distance', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'earth'); r.put(1, 30, 0); const m = spawn(r, 'leafWisp', 0, -3); r.run(2); expect(Math.hypot(m.position.x, m.position.z)).toBeGreaterThan(5);
  });
  it('go home when nobody is near', async () => {
    const r = await rig(field()); r.put(0, 0, 0); r.put(1, 1, 0); const m = spawn(r, 'leafSlime', 0, -10); r.run(1.4); r.put(0, 0, 36); r.put(1, 1, 36); r.run(8); expect(Math.hypot(m.position.x - m.home.x, m.position.z - m.home.z)).toBeLessThan(1);
  });
  it('are defeated, leave gems and disappear', async () => {
    const r = await rig(field()); r.put(0, 0, 8); r.put(1, 1, 8); const m = spawn(r, 'fireSlime'); struck(m, 'water', 999); expect(m.state).toBe('dead'); expect(r.sim.adventure.purse).toBe(1); r.run(1); expect(r.sim.adventure.monsters.list).toHaveLength(0);
  });
  it('never appear on top of a hero', async () => {
    const r = await rig(field({ encounters: [{ id: 'e', x: 0, z: 0, r: 12, waves: [[['leafSlime', 0, 0], ['mossling', 1, 1]], [['golem', 0, 0]]] }] })), a = r.sim.adventure;
    r.put(0, 0, 0); r.put(1, 1.5, 0); r.run(STEP * 2); const seen = new Set<number>();
    for (let i = 0; i < 400; i++) { r.run(STEP); for (const m of a.monsters.list) { if (seen.has(m.id)) continue; seen.add(m.id); for (const h of r.sim.heroes) expect(Math.hypot(m.position.x - h.position.x, m.position.z - h.position.z)).toBeGreaterThan(3); if (seen.size < 3) struck(Object.assign(m, { state: 'rest' }), 'fire', 999); } }
    expect(seen.size).toBe(3);
  });
});

describe('bosses', () => {
  for (const kind of ['oak', 'prism', 'ember'] as const) {
    it(`${kind}: every blow gives fair warning and can be walked out of or jumped`, () => {
      const all = monsterDef(kind).phases!.flatMap((p) => p.patterns);
      expect(new Set(all.map((p) => p.do)).size).toBeGreaterThanOrEqual(5);
      for (const p of all) { expect(p.warn).toBeGreaterThanOrEqual(0.9); if (p.do === 'slam' || p.do === 'rain' || p.do === 'pools') expect((p.size ?? 0) / p.warn).toBeLessThan(5); if (p.do === 'shots' && (p.fan ?? 0) > 6) expect((6.283 / p.count!) * 5).toBeGreaterThan(2 * (p.size! + 0.36)); }
    });
    it(`${kind}: phases come in order, shields need their reaction, and it can be beaten`, async () => {
      const r = await rig(field()), a = r.sim.adventure; r.put(0, 0, 12); r.put(1, 1, 12); const m = spawn(r, kind, 0, -6), { phases } = m.def;
      for (let i = 1; i < phases!.length; i++) {
        struck(m, 'earth', 99999); expect(m.phase).toBe(i); expect(m.health).toBe(Math.ceil(m.max * phases![i]!.below)); expect(m.shield).toBe(phases![i]!.shield);
        const held = m.health; struck(m, 'earth', 100); expect(held - m.health).toBeLessThan(15);
        const wrong = m.shield === 'Bloom' ? 'Swirl' : 'Bloom'; m.react(wrong, m.position); expect(m.shield).toBe(phases![i]!.shield);
        m.react(m.shield!, m.position); expect(m.shield).toBeNull(); expect(m.state).toBe('dazed');
      }
      struck(m, 'earth', 99999); expect(m.alive).toBe(false); expect(r.log.monsterDefeated).toHaveLength(1); expect(a.purse).toBe(m.def.gems);
    });
    it(`${kind}: its shields can only be broken by two heroes together`, async () => {
      const r = await rig(field()); r.put(0, 0, 1); r.put(1, 1.5, 1); const m = spawn(r, kind, 0, -5); struck(m, 'earth', 99999); m.daze(99); const need = m.shield!;
      const pair: Record<string, [ElementId, ElementId]> = { Swirl: ['fire', 'air'], Melt: ['fire', 'cryo'], Crystallize: ['earth', 'water'], Vaporize: ['fire', 'water'] }, [x, y] = pair[need]!;
      r.sim.heroes[0].setElement(x === 'fire' ? 'dendro' : 'fire'); r.sim.heroes[1].setElement(y); r.tapTo(0, x); r.run(0.6);
      expect(r.log.reaction!.map((e) => e.id)).toContain(need); expect(m.shield).toBeNull();
    });
  }
});

describe('puzzles', () => {
  const on = (r: Rig, kind: PartDef['kind'], n = 0) => r.sim.adventure.parts.list.filter((p) => p.def.kind === kind)[n]!.on;
  it('two plates need two heroes, and the door stays open afterwards', async () => {
    const r = await rig(field({ parts: [{ kind: 'plate', id: 'a', x: -4, z: 0 }, { kind: 'plate', id: 'b', x: 4, z: 0 }, { kind: 'door', x: 0, z: -8, w: 6, needs: ['a', 'b'] }] }));
    r.put(0, -4, 0); r.put(1, 0, 6); r.run(0.6); expect(on(r, 'plate')).toBe(true); expect(on(r, 'door')).toBe(false);
    r.put(1, 4, 0); r.run(0.6); expect(on(r, 'door')).toBe(true); r.put(0, 0, 6); r.run(0.5); expect(on(r, 'plate')).toBe(false); expect(on(r, 'door')).toBe(true);
  });
  it('timed crystals fall asleep again unless both are awake together', async () => {
    const r = await rig(field({ parts: [{ kind: 'crystal', id: 'c', element: 'fire', x: -6, z: 0, hold: 3 }, { kind: 'crystal', id: 'c', element: 'water', x: 6, z: 0, hold: 3 }, { kind: 'door', x: 0, z: -8, w: 6, needs: ['c'] }] }));
    r.put(0, -6, 2.2, 'fire'); r.put(1, 6, 2.2, 'water'); r.run(0.1, { attack: true }); expect(on(r, 'crystal')).toBe(true); r.run(3.2); expect(on(r, 'crystal')).toBe(false); expect(on(r, 'door')).toBe(false);
    r.run(0.6, { attack: true }, { attack: true }); expect(on(r, 'door')).toBe(true); r.run(5); expect(on(r, 'crystal')).toBe(true);
  });
  it('the wrong element does nothing to a crystal', async () => {
    const r = await rig(field({ parts: [{ kind: 'crystal', id: 'c', element: 'water', x: 0, z: 0 }] })); r.put(0, 0, 2.2, 'fire'); r.put(1, 20, 0); r.run(1, { attack: true }); expect(on(r, 'crystal')).toBe(false);
  });
  it('Fire burns vines and melts ice, which freezes again; Water puts out flames', async () => {
    const r = await rig(field({ parts: [{ kind: 'block', what: 'vines', x: -8, z: 0, w: 3 }, { kind: 'block', what: 'ice', x: 0, z: 0, w: 3 }, { kind: 'block', what: 'flames', x: 8, z: 0, w: 3 }] }));
    r.put(1, 8, 0.95, 'water'); r.put(0, -8, 0.95, 'fire'); r.run(0.6); expect(on(r, 'block', 0)).toBe(false); expect(on(r, 'block', 2)).toBe(false);
    r.put(0, 0, 0.95, 'fire'); r.run(0.6); expect(on(r, 'block', 1)).toBe(false); r.put(0, -20, 0); r.run(6); expect(on(r, 'block', 1)).toBe(true); expect(on(r, 'block', 0)).toBe(false);
  });
  it('a heavy plate only sinks under Earth, and Water grows a bridge', async () => {
    const r = await rig(field({ parts: [{ kind: 'plate', id: 'h', heavy: true, x: 0, z: 0 }, { kind: 'sprout', id: 's', element: 'water', x: 8, z: 0 }, { kind: 'bridge', x: 0, z: 20, w: 3, long: 5, needs: ['s'] }] }));
    r.put(1, 20, 20); r.put(0, 0, 0, 'fire'); r.run(0.3); expect(on(r, 'plate')).toBe(false); r.sim.heroes[0].setElement('earth'); r.run(0.3); expect(on(r, 'plate')).toBe(true); expect(on(r, 'bridge')).toBe(false); r.put(1, 8, 1, 'water'); r.run(0.3); expect(on(r, 'bridge')).toBe(true);
  });
  it('a moving stone carries whoever stands on it', async () => {
    const r = await rig(field({ parts: [{ kind: 'mover', x: 0, z: 0, to: { x: 10, z: 0 }, w: 3, seconds: 4 }] })); r.put(1, -20, 0); r.put(0, 0, 0); r.sim.heroes[0].moveTo({ x: 0, y: 0.3, z: 0 }); r.run(3); expect(r.sim.heroes[0].position.x).toBeGreaterThan(5);
  });
  it('starting a level again puts everything back', async () => {
    for (const level of LEVELS) { const one = await rig(level), two = await rig(level); one.sim.adventure.parts.list.forEach((p) => { if (p.def.kind === 'torch') one.sim.adventure.parts.hit(p, 'fire'); }); one.run(0.5); expect(two.sim.adventure.parts.bits).toBe((await rig(level)).sim.adventure.parts.bits); expect(two.sim.adventure.monsters.list).toHaveLength(0); }
  });
});

describe('gems, upgrades and progress', () => {
  it('coloured gems need their form, and count once', async () => {
    const r = await rig(field({ gems: [{ id: 'g', x: 0, z: 5, element: 'earth' }] })), a = r.sim.adventure;
    r.put(1, 20, 0); r.put(0, 0, 5, 'fire'); r.run(0.2); expect(a.gemsLeft.size).toBe(1); r.sim.heroes[0].setElement('earth'); r.run(0.2); expect(a.gemsLeft.size).toBe(0); expect(a.purse).toBe(3); expect([...a.newGems]).toEqual(['g']);
  });
  it('upgrades cost gems, have a limit and do what they say', () => {
    const p = freshProgress(); earn(p, 24); expect(buy(p, 'heart')).toBe(false); earn(p, 976);
    for (const u of UPGRADES) { u.costs.forEach(() => expect(buy(p, u.id)).toBe(true)); expect(buy(p, u.id)).toBe(false); }
    const b = boonsOf(p); expect(b.health).toBe(160); expect(b.might).toBeCloseTo(1.36); expect(b.burstRest).toBeCloseTo(2.2); expect(b.bond).toBeCloseTo(1.6);
  });
  it('gems run out after 24 hours, and the oldest are spent first', () => {
    const p = freshProgress(), hour = 3600e3, t = 1e12; earn(p, 20, t); earn(p, 5, t + 1000); earn(p, 30, t + 5 * hour); expect(p.lots).toEqual([[25, t], [30, t + 5 * hour]]);
    expect(buy(p, 'might')).toBe(true); expect(p.lots).toEqual([[25, t + 5 * hour]]);
    expire(p, t + 5 * hour + GEMS_LAST - 1); expect(purseOf(p)).toBe(25); expire(p, t + 5 * hour + GEMS_LAST); expect(purseOf(p)).toBe(0);
  });
  it('old saves keep their gems for a day, and a clock that was set back gains nothing', () => {
    const t = 1e12; expect(readProgress({ purse: 40 }, LEVELS, t).lots).toEqual([[40, t]]);
    expect(readProgress({ lots: [[7, t + 9e9], [3, t - GEMS_LAST], ['x', 1], 4, [2, t - 5]] }, LEVELS, t).lots).toEqual([[2, t - 5], [7, t]]);
  });
  it('upgrades are gone after the level, and gems, powers and coins stay', () => {
    const p = freshProgress(); earn(p, 30); p.coins = 5; p.powers = ['wind']; buy(p, 'heart'); expect(boonsOf(p).health).toBe(120); useUp(p); expect(boonsOf(p)).toMatchObject({ health: 100, wind: true }); expect([purseOf(p), p.coins]).toEqual([5, 5]);
  });
  it('ten coins make one gem, and the rest stay', () => {
    const p = freshProgress(); p.coins = 9; expect(swapCoins(p)).toBe(0); expect([p.coins, purseOf(p)]).toEqual([9, 0]);
    p.coins = 47; expect(swapCoins(p, 1)).toBe(1); expect([p.coins, purseOf(p)]).toEqual([37, 1]); expect(swapCoins(p)).toBe(3); expect([p.coins, purseOf(p)]).toEqual([7, 4]);
  });
  it('a stronger bond makes reactions hurt more', async () => {
    const loss = async (bond: number) => { const r = await rig(field(), 'split', { boons: { ...boonsOf(freshProgress()), bond } }); r.put(0, 0, 9); r.put(1, 1, 9); const m = spawn(r, 'oak'); struck(m, 'water', 0); const h = m.health; struck(m, 'fire', 0); return h - m.health; };
    expect(await loss(1.6)).toBeGreaterThan((await loss(1)) + 10);
  });
  it('levels open one after another', () => {
    const p = freshProgress(), order = LEVELS.map((l) => l.id); expect(order.map((id) => isOpen(p, order, id))).toEqual([true, false, false]);
    p.levels.forest = { done: true, best: 99, gems: [] }; expect(order.map((id) => isOpen(p, order, id))).toEqual([true, true, false]);
  });
  it('a save comes back the same, and nonsense is dropped', () => {
    const p = freshProgress(); earn(p, 12); p.coins = 34; p.powers = ['wind']; p.upgrades.might = 2; p.levels.temple = { done: true, best: 200, gems: [LEVELS[1]!.gems[0]!.id] };
    expect(readProgress(JSON.parse(JSON.stringify(p)), LEVELS)).toEqual(p);
    expect(readProgress({ purse: -4, coins: 2.5, upgrades: { heart: 77, might: 'x' }, powers: ['nope'], levels: { forest: { done: 'yes', best: null, gems: ['zzz'] }, mars: {} } }, LEVELS)).toEqual({ ...freshProgress(), upgrades: { heart: 3, might: 0, haste: 0, bond: 0 }, levels: { forest: { done: false, best: 0, gems: [] } } });
    for (const bad of [null, 5, 'x', []]) expect(readProgress(bad, LEVELS)).toEqual(freshProgress());
  });
});

describe('a level on two devices', () => {
  /** Two devices whose messages take 60 ms, and every fifth is lost. */
  const two = async (level: Parameters<typeof rig>[0]) => {
    const a = await rig(level, 'duo', { hero: 0, host: true }), b = await rig(level, 'duo', { hero: 1, host: false }), post: { at: number; to: Rig; from: string; m: object }[] = [];
    a.sim.partnerHere = b.sim.partnerHere = true; let n = 0;
    const run = (seconds: number, x = {}, y = {}) => { for (let t = 0; t < seconds; t += STEP) { a.run(STEP, x, x); b.run(STEP, y, y); if (n++ % 3 === 0 && n % 5) for (const [s, to, from] of [[a, b, 'a'], [b, a, 'b']] as const) post.push({ at: n + 4, to, from, m: JSON.parse(JSON.stringify(s.sim.duo!.pack())) }); while (post[0] && post[0].at <= n) { const p = post.shift()!; p.to.sim.hear(p.from, p.m as never); } } };
    run(0.5); return { a, b, run };
  };
  it('the guest sees the host’s monsters, hurts them, and is hurt on their own device', async () => {
    const { a, b, run } = await two(field({ encounters: [{ id: 'e', x: 0, z: -14, r: 9, waves: [[['leafSlime', 0, 0]]] }] }));
    a.put(0, 20, 0); b.put(1, 0, -8, 'air'); run(1.6); const [m] = b.sim.adventure.monsters.list, [real] = a.sim.adventure.monsters.list;
    expect(m!.kind).toBe('leafSlime'); expect(Math.hypot(m!.position.x - real!.position.x, m!.position.z - real!.position.z)).toBeLessThan(1);
    run(5); expect(b.log.hurt!.length).toBeGreaterThan(0); expect(a.sim.heroes[1].vitals.health).toBe(b.sim.heroes[1].vitals.health); expect(a.log.hurt).toBeUndefined();
    b.sim.heroes[1].vitals.safe = 99; for (let i = 0; i < 30 && a.sim.adventure.monsters.list.length; i++) { const q = b.sim.adventure.monsters.list[0]; if (q) b.put(1, q.position.x, q.position.z + 2.5); run(1, {}, { attack: true }); }
    expect(a.log.monsterDefeated).toHaveLength(1); run(0.5); expect(b.log.monsterDefeated).toHaveLength(1); expect(b.sim.adventure.monsters.list).toHaveLength(0); expect(b.sim.adventure.purse).toBe(a.sim.adventure.purse);
  });
  it('a chest gives coins once, on both devices, and no gems', async () => {
    const { a, b, run } = await two(field({ parts: [{ kind: 'chest', x: 0, z: 6, coins: 80 }] })); a.put(0, 0, 7.2); run(1);
    for (const r of [a, b]) expect(r.sim.adventure).toMatchObject({ coins: 80, purse: 0 });
    run(1); expect(b.sim.adventure.coins).toBe(80);
  });
  it('plates, gems, goals and reactions agree on both', async () => {
    const { a, b, run } = await two(field({ parts: [{ kind: 'plate', id: 'a', x: -4, z: 0 }, { kind: 'plate', id: 'b', x: 4, z: 0 }, { kind: 'door', x: 0, z: -12, w: 6, needs: ['a', 'b'] }], gems: [{ id: 'g', x: 4, z: 0 }], objectives: [{ text: 'Open', needs: ['gate:0'], at: { x: 0, z: 0 } }, { text: 'Out', needs: ['exit'], at: { x: 0, z: 20 } }], exit: { x: 0, z: 20 } }));
    a.put(0, -4, 0, 'earth'); b.put(1, 4, 0, 'water'); run(1); expect(b.sim.adventure.parts.bits).toBe('111'); expect(a.sim.adventure.parts.bits).toBe('111'); expect(b.log.found).toHaveLength(1); expect(b.sim.adventure.objective).toBe(1);
    a.put(0, 0, 8, 'earth'); b.put(1, 1.5, 8, 'air'); run(0.8); b.run(0); run(STEP, {}, { switchElement: true }); run(0.5); run(STEP, {}, { switchElement: true }); run(0.8);
    expect(a.log.reaction!.map((e) => e.id)).toEqual(b.log.reaction!.map((e) => e.id)); expect(a.log.reaction!.map((e) => e.id)).toContain('Crystallize'); expect(a.sim.heroes[0].vitals.shield).toBeGreaterThan(0); expect(b.sim.heroes[1].vitals.shield).toBeGreaterThan(0);
    b.put(1, 0, 20); run(0.6); expect(a.sim.adventure.won).toBe(true); expect(b.sim.adventure.won).toBe(true); expect(b.log.won).toHaveLength(1);
  });
  it('a bent message never gets through', () => {
    for (const bad of [null, 5, [], ['d'], ['d', {}], ['r', 'Boom', { x: 0, y: 0, z: 0 }, 1, 'fire', 'water'], ['r', 'Melt', { x: NaN, y: 0, z: 0 }, 1, 'fire', 'cryo'], ['a', 'wood', { x: 0, y: 0, z: 0 }, 0, 1, 0], ['a', 'fire', { x: 0, y: 0, z: 0 }, 0, 1e9, 0]]) expect(readNote(bad)).toBeNull();
  });
});
