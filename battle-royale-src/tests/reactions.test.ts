import old from '../../desktop.html?raw';
import { describe, expect, it } from 'vitest';
import { DOUBLE_TAP } from '../src/combat/electro';
import { FLOWER_TIME, NEAR, PX, REACTION_IDS, REACTIONS, reactionOf, REST, STEPS, type ReactionId } from '../src/combat/reactions';
import { ALL_ELEMENTS, type ElementId, type HeroId } from '../src/core/types';
import { hurts } from '../src/monsters/kinds';
import { ICE_BACK, FROZEN } from '../src/puzzles/parts';
import { STEP } from '../src/world/physics';
import { field, rig, type Rig } from './rig';

// The 2D game is the source of truth. These numbers are read from its own code.
const number = (name: string) => Number(new RegExp(`[,\\s]${name}=(\\d+)`).exec(old)![1]);
const pairs = Object.fromEntries([.../'([a-z]+\+[a-z]+)':'([A-Za-z-]+)'/g[Symbol.matchAll](/REACT=\{(.*?)\}/.exec(old)![1]!)].map((m) => [m[1]!, m[2]! as ReactionId]));

describe('reactions are those of the 2D game', () => {
  it('has the same pairs, and no others', () => {
    expect(Object.keys(pairs)).toHaveLength(8);
    for (const a of ALL_ELEMENTS) for (const b of ALL_ELEMENTS) expect(reactionOf(a, b), `${a}+${b}`).toBe(pairs[[a, b].sort().join('+')] ?? null);
    expect(new Set(Object.values(pairs))).toEqual(new Set(REACTION_IDS));
  });
  it('has the same reach and times', () => {
    expect(NEAR * PX).toBeCloseTo(number('NEAR')); expect(REACTIONS.Crystallize.shield! * STEPS).toBeCloseTo(number('SHIELD'));
    expect(REACTIONS.Swirl.radius * PX).toBeCloseTo(number('SWIRL_R')); expect(REACTIONS.Melt.radius * PX).toBeCloseTo(number('MELT_R'));
    expect(REACTIONS.Overloaded.radius * PX).toBeCloseTo(number('BLAST_R')); expect(REACTIONS['Electro-Charged'].radius * PX).toBeCloseTo(number('CHAIN_R'));
    expect(REST * STEPS).toBe(Number(/react\(name,p,q\)\{this\.cool\[name\]=(\d+)/.exec(old)![1]));
    expect(FLOWER_TIME * STEPS).toBe(720); expect(old).toContain('720');
    expect(ICE_BACK * STEPS).toBeCloseTo(330); expect(old).toContain('330'); expect(FROZEN * STEPS).toBeCloseTo(420); expect(old).toContain('420');
  });
  it('monsters are not hurt by their own element, and fear what beat them in 2D', () => {
    for (const e of ALL_ELEMENTS) expect(hurts(e, e)).toBeLessThan(0.2);
    expect(hurts('fire', 'water')).toBeGreaterThan(1.4); expect(hurts('dendro', 'fire')).toBeGreaterThan(1.4); expect(hurts('cryo', 'fire')).toBeGreaterThan(1.4);
  });
});

const names = (r: Rig) => (r.log.reaction ?? []).map((e) => e.id);
/** Puts both heroes in place and lets the first or the second change form last. */
async function meet(a: ElementId, b: ElementId, last: HeroId, gap = 1.6, extra = {}): Promise<Rig> {
  const r = await rig(field(extra)), before = { fire: 'dendro', earth: 'fire', dendro: 'earth', water: 'cryo', air: 'water', cryo: 'air', electro: 'electro' } as const;
  r.put(0, 0, 0, last ? a : before[a]); r.put(1, gap, 0, last ? before[b] : b);
  r.run(0.3);
  r.run(STEP, last ? {} : { switchElement: true }, last ? { switchElement: true } : {});
  return r;
}

describe('heroes react together', () => {
  const made: [ElementId, ElementId, ReactionId][] = [['fire', 'water', 'Vaporize'], ['fire', 'air', 'Swirl'], ['earth', 'water', 'Crystallize'], ['earth', 'cryo', 'Crystallize'], ['fire', 'cryo', 'Melt'], ['dendro', 'water', 'Bloom']];
  for (const [a, b, id] of made) for (const last of [0, 1] as const) it(`${a} and ${b} make ${id} when ${last ? 'Water Girl' : 'Fire Boy'} changes last`, async () => {
    const r = await meet(a, b, last);
    r.run(0.4); expect(names(r)).toEqual([]); // waits a moment, as in 2D
    r.run(3); expect(names(r)).toEqual([id]); // and happens once
    expect(r.log.reaction![0]!.together).toBe(true);
  });
  it('pairs without a reaction do nothing', async () => {
    for (const [a, b] of [['earth', 'air'], ['dendro', 'air'], ['dendro', 'cryo']] as const) { const r = await meet(a, b, 0); r.run(2); expect(names(r)).toEqual([]); }
  });
  it('do nothing out of reach, and at the edge of it the 2D distance counts', async () => {
    let r = await meet('fire', 'water', 0, NEAR + 0.25); r.run(2); expect(names(r)).toEqual([]);
    r = await meet('fire', 'water', 0, NEAR - 0.25); r.run(2); expect(names(r)).toEqual(['Vaporize']);
  });
  it('need a change of form: walking up to each other is not enough', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'fire'); r.put(1, 6, 0, 'water');
    r.run(1.2, {}, { x: -1 }); r.run(2); expect(names(r)).toEqual([]);
  });
  it('need both heroes on their feet', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'dendro'); r.put(1, 1.5, 0, 'water'); r.sim.heroes[1].vitals.hurt(999); r.run(STEP, { switchElement: true }); r.run(1.5); expect(names(r)).toEqual([]);
  });
  it('the same one rests a second, and different ones may follow at once', async () => {
    const r = await meet('fire', 'water', 0); r.run(0.6); expect(names(r)).toEqual(['Vaporize']);
    r.run(STEP, { switchElement: true }); r.run(0.6); expect(names(r)).toEqual(['Vaporize', 'Crystallize']);
  });
  it('Electro with Fire makes Overloaded, and with Water Electro-Charged, by changing back', async () => {
    for (const [i, id] of [[0, 'Overloaded'], [1, 'Electro-Charged']] as const) {
      const r = await rig(field()); r.put(0, 0, 0, 'fire'); r.put(1, 1.6, 0, 'water'); r.run(0.3);
      const both = { switchElement: true };
      r.run(STEP, both, both); r.run(0.15); r.run(STEP, both, both); r.run(1.5);
      expect(r.sim.heroes.map((h) => h.element)).toEqual(['electro', 'electro']); expect(names(r)).toEqual([]);
      r.run(STEP, i ? {} : both, i ? both : {}); r.run(1.5); expect(names(r)).toEqual([id]);
    }
    expect(DOUBLE_TAP).toBeGreaterThan(0.2);
  });
  it('Electro that runs out does not react, as in 2D', async () => {
    const r = await rig(field()); r.put(0, 0, 0, 'fire'); r.put(1, 1.6, 0, 'water'); const h = r.sim.heroes; h[0].setElement('electro'); h[1].setElement('electro'); h[0].charged = 0.2;
    r.run(2); expect(h[0].element).toBe('fire'); expect(names(r)).toEqual([]);
  });
});

describe('what reactions do', () => {
  it('Vaporize throws both up, about 2.3 times a jump', async () => {
    const r = await meet('fire', 'water', 0), top = [0, 0]; let jump = 0;
    for (let i = 0; i < 100; i++) { r.run(STEP); r.sim.heroes.forEach((h, n) => (top[n] = Math.max(top[n]!, h.position.y))); }
    const j = await rig(field()); j.put(0, 0, 0, 'fire'); j.run(0.3); for (let i = 0; i < 60; i++) { j.run(STEP, { jumpPressed: i === 0, jumpHeld: true }); jump = Math.max(jump, j.sim.heroes[0].position.y); }
    for (const t of top) { expect(t / jump).toBeGreaterThan(1.9); expect(t / jump).toBeLessThan(2.7); }
  });
  it('Crystallize shields both for 4.5 seconds', async () => {
    const r = await meet('earth', 'cryo', 1); r.run(0.6);
    for (const h of r.sim.heroes) { expect(h.vitals.shield).toBeGreaterThan(4); expect(h.vitals.hurt(50)).toBe('no'); }
    r.run(4.6); for (const h of r.sim.heroes) expect(h.vitals.hurt(5)).toBe('hurt');
  });
  it('Bloom leaves a flower that bounces, and never more than two', async () => {
    const r = await meet('dendro', 'water', 0); r.run(0.6); const a = r.sim.adventure!, f = a.flowers[0]!; expect(a.flowers).toHaveLength(1);
    r.sim.heroes[0].moveTo({ x: f.at.x, y: f.at.y + 2, z: f.at.z }); let top = 0; for (let i = 0; i < 90; i++) { r.run(STEP); if (i > 25) top = Math.max(top, r.sim.heroes[0].position.y); } expect(top).toBeGreaterThan(3.4);
    for (let i = 0; i < 3; i++) { r.put(0, i * 3, 10); r.put(1, i * 3 + 1, 10); r.tapTo(0, 'fire'); r.run(1.2); r.tapTo(0, 'dendro'); r.run(1.2); } expect(a.flowers.length).toBeLessThanOrEqual(2);
    r.run(12.2); expect(a.flowers).toHaveLength(0);
  });
  it('Swirl lights torches and burns vines, Melt breaks permafrost, only Overloaded breaks metal, Electro-Charged powers coils', async () => {
    const parts = [{ kind: 'torch', id: 't', x: 3, z: 4 }, { kind: 'torch', id: 't', x: -3, z: 4 }, { kind: 'block', what: 'vines', x: 0, z: 5, w: 3 }, { kind: 'block', what: 'permafrost', x: 0, z: -5, w: 3 }, { kind: 'block', what: 'metal', x: 5, z: 0, w: 3 }, { kind: 'coil', id: 'c', x: -6, z: 0 }] as const;
    const works: Record<ReactionId, string> = { Vaporize: '', Crystallize: '', Bloom: '', Swirl: '012', Melt: '3', Overloaded: '4', 'Electro-Charged': '5' };
    for (const id of REACTION_IDS) {
      const r = await rig(field({ parts })), start = r.sim.adventure!.parts.list.map((p) => p.on);
      r.sim.adventure!.parts.react(id, { x: 0, y: 0, z: 0 }); r.run(0.5);
      expect(r.sim.adventure!.parts.list.flatMap((p, i) => (p.on !== start[i] ? [i] : [])).join(''), id).toBe(works[id]);
    }
  });
});

describe('reactions on monsters', () => {
  it('two different elements on one monster react once, and the mark is used up', async () => {
    const r = await rig(field()), a = r.sim.adventure!; r.put(0, 0, 5); r.put(1, 2, 5);
    const m = a.monsters.spawn('golem', { x: 0, z: -3 }); r.run(1.1);
    const hit = (element: ElementId) => m.onHit({ element, hero: 0, from: { x: 0, y: 0, z: 0 }, strength: 1, damage: 5 });
    hit('water'); expect(m.mark).toBe('water'); hit('fire'); expect(names(r)).toEqual(['Vaporize']); expect(m.mark).toBeNull();
    hit('water'); hit('fire'); expect(names(r)).toEqual(['Vaporize']); // still resting
    r.run(1.1); hit('water'); hit('fire'); expect(names(r)).toHaveLength(2);
    expect(r.sim.heroes[0].grounded).toBe(true); // only heroes together are thrown up
  });
  it('a crowd of marked monsters never sets off an endless chain', async () => {
    const r = await rig(field()), a = r.sim.adventure!; r.put(0, 0, 30); r.put(1, 2, 30);
    const all = Array.from({ length: 12 }, (_, i) => a.monsters.spawn('golem', { x: (i % 4) * 2.4 - 4, z: -3 - Math.floor(i / 4) * 2.4 })); r.run(1.1);
    for (const m of all) m.onHit({ element: 'air', hero: 1, from: { x: 0, y: 0, z: 0 }, strength: 1, damage: 1 });
    all[0]!.onHit({ element: 'fire', hero: 0, from: { x: 0, y: 0, z: 0 }, strength: 1, damage: 1 });
    r.run(4); expect(names(r)).toEqual(['Swirl']);
  });
  it('an attack meeting a shot in the air puts it out, and may react', async () => {
    const r = await rig(field()), a = r.sim.adventure!; r.put(0, 20, 20); r.put(1, 0, 0, 'water');
    a.danger({ kind: 'shot', at: { x: 0, y: 1, z: -9 }, yaw: 0, size: 0.4, reach: 17, speed: 8, warn: 0, stay: 0, damage: 10, element: 'fire' });
    r.run(1.2, {}, { attack: true, y: 0.001 });
    expect(names(r)).toEqual(['Vaporize']); expect(r.sim.heroes[1].vitals.health).toBe(100); expect(a.dangers.list).toHaveLength(0);
  });
});
