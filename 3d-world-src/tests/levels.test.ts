import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { MONSTERS } from '../src/monsters/kinds';
import { Land } from '../src/world/land';
import { Bot } from './bot';
import { rig } from './rig';

describe('level data', () => {
  for (const level of LEVELS) it(`${level.name}: everything stands on open ground and every signal exists`, () => {
    const land = new Land(level), dry = (x: number, z: number) => !land.riverAt(x, z), given = new Set<string>(level.encounters.map((e) => e.id));
    for (const p of level.parts) if ('id' in p) given.add(p.id);
    for (const p of level.parts) {
      if (p.kind !== 'bridge' && p.kind !== 'mover') expect(land.edge(p.x, p.z), `${p.kind} at ${p.x},${p.z}`).toBeLessThan(-0.4);
      if (p.kind !== 'bridge' && p.kind !== 'mover' && p.kind !== 'ledge') expect(dry(p.x, p.z), `${p.kind} at ${p.x},${p.z} is dry`).toBe(true);
      if ('needs' in p) for (const n of p.needs ?? []) expect(given, n).toContain(n);
    }
    for (const g of level.gems) expect(land.edge(g.x, g.z), g.id).toBeLessThan(-0.4);
    for (const e of level.encounters) for (const w of e.waves) for (const [kind, x, z] of w) { expect(MONSTERS[kind], kind).toBeTruthy(); expect(land.edge(e.x + x, e.z + z), `${e.id} ${kind}`).toBeLessThan(-0.7); expect(dry(e.x + x, e.z + z), `${e.id} ${kind}`).toBe(true); }
    expect(level.encounters.filter((e) => e.boss)).toHaveLength(1);
    expect(land.edge(level.exit.x, level.exit.z)).toBeLessThan(-2);
    const gaps = level.parts.filter((p) => p.kind === 'door').map((p) => [-land.edge(p.x, p.z) * 2, p.w!] as const);
    for (const [open, w] of gaps) expect(w).toBeGreaterThan(open);
  });
});

const scripts: Record<string, (b: Bot) => void> = {
  forest(b) {
    b.go([0, -14], [0, -21]); b.fight('slimes');
    b.go([0, -30]); b.goOne(0, [-6, -33]); b.goOne(1, [6, -33]); b.wait(1); b.go([0, -36], [0, -48], [0, -60]);
    // The hidden grove behind the vines.
    b.go([-10, -60]); b.be('fire', 'water'); b.goOne(0, [-15.6, -59.8]); b.wait(0.5); b.go([-25, -58.8]); b.fight('grove'); b.go([-35, -57]); b.wait(0.5); b.go([-20, -59], [0, -61]);
    b.be('fire', 'water'); b.goOne(1, [9, -58.5]); b.wait(1.2); b.go([9.5, -62], [25, -62]); b.fight('bank');
    b.go([34, -62]); b.be('fire', 'water');
    b.until(() => b.a.parts.active('stones'), () => { b.attackAt(0, { x: 38.5, z: -55.5 }, 'fire'); b.attackAt(1, { x: 38.5, z: -68.5 }, 'water'); }, 15, 'crystals');
    b.go([25, -62], [9, -62], [0, -70], [0, -84], [0, -90]); b.fight('hollow'); b.go([0, -97]); b.react('Swirl'); b.wait(1);
    b.go([0, -100]); b.go([3, -108], [0, -113], [0, -124]); b.go([0, -130]); b.fight('oak', 260); b.go([0, -148.5]);
  },
  temple(b) {
    b.go([0, -14], [0, -19]); b.fight('hall');
    // Water Girl wades to the plate, and the bridge comes for Fire Boy.
    b.be(null, 'water'); b.goOne(0, [-2, -40]); b.goOne(1, [2.5, -41]); b.goOne(1, [2.5, -50]); b.goOne(1, [3.8, -57]); b.wait(1.2); b.goOne(0, [0, -42]); b.goOne(0, [0, -55]); b.go([0, -58]); b.fight('choir');
    b.go([-12, -67], [-28, -67]); b.fight('west'); b.be('earth', 'cryo');
    b.until(() => b.a.parts.active('west'), () => { b.attackAt(0, { x: -42, z: -61 }, 'earth'); b.attackAt(1, { x: -42, z: -73 }, 'cryo'); }, 15, 'crystals'); b.wait(0.3);
    // The hidden vault behind the permafrost.
    b.go([-37, -72], [-37, -80]); b.react('Melt'); b.wait(1); b.go([-37, -92], [-37, -98.9]); b.wait(0.5); b.go([-37, -80], [-34, -67], [-12, -67], [8, -67]);
    // Over the second channel: Water wades, Fire Boy rides the stone.
    b.be(null, 'water'); b.goOne(1, [15, -64]); b.goOne(1, [29, -64]); b.goOne(0, [13.4, -67]);
    b.ride(0, [16, -67], [24, -67], [28, -67]); b.fight('east');
    b.go([38, -67]); b.react('Electro-Charged'); b.wait(0.5); b.goOne(1, [43.6, -67]); b.wait(0.4); b.go([29, -67]);
    b.be(null, 'water'); b.goOne(1, [26, -64]); b.goOne(1, [12, -64]); b.ride(0, [24, -67], [16, -67], [11, -67]);
    b.go([0, -72], [0, -80], [0, -88.5]); b.be('fire', null); b.goOne(0, [0, -90.8]); b.wait(0.5); b.go([0, -97]); b.fight('shaft');
    b.go([0, -109]); b.be('earth', null); b.goOne(0, [-6, -109]); b.goOne(1, [6, -109]); b.wait(1); b.go([0, -114], [0, -128], [0, -135]); b.fight('prism', 320); b.go([0, -158.5]);
  },
  volcano(b) {
    b.go([0, -14], [0, -22]); b.fight('forge');
    b.go([-11, -33]); b.be(null, 'water'); b.goOne(1, [-15.9, -33]); b.wait(0.4); b.go([-28, -34]); b.fight('ruin'); b.be('earth', 'air');
    b.until(() => b.a.parts.active('runes'), () => { b.attackAt(0, { x: -42, z: -29 }, 'earth'); b.attackAt(1, { x: -42, z: -39 }, 'air'); }, 15, 'runes'); b.wait(0.3);
    b.go([-30, -34], [-10, -33], [0, -40]); b.goOne(0, [-3, -46.8]); b.goOne(1, [0, -47.2]); b.be('fire', null); b.goOne(0, [-3, -61]); b.ride(1, [0, -50], [0, -58], [0, -61.5]);
    b.go([0, -66]); b.fight('landing'); b.go([-8.5, -70]); b.wait(0.4); b.go([7, -72]); b.be('dendro', null); b.goOne(0, [9.6, -71]); b.wait(1.2); b.go([11, -74.1], [28, -74.1]); b.fight('east');
    b.go([38, -76]); b.react('Electro-Charged'); b.wait(0.4); b.go([38, -88]); b.react('Overloaded'); b.wait(1); b.go([38, -99], [38, -106.8]); b.wait(0.4); b.go([38, -88], [30, -74.1], [11, -74.1], [0, -78], [0, -96], [0, -100.5]); b.fight('crater');
    b.go([0, -112]); b.until(() => b.a.parts.active('hearts'), () => { b.attackAt(0, { x: -9, z: -112 }, 'fire'); b.attackAt(1, { x: 9, z: -112 }, 'water'); }, 15, 'hearts');
    b.goOne(0, [-5, -119]); b.goOne(1, [5, -119]); b.wait(1); b.go([0, -122], [0, -136], [0, -143.5]); b.fight('ember', 400); b.go([0, -169]);
  },
};

/** The same for one player, who changes hero now and then and is helped by the follower. */
const alone: Record<string, (b: Bot) => void> = {
  forest(b) {
    b.go([0, -14], [0, -21]); b.fight('slimes'); b.goOne(0, [-6, -33]); b.until(() => b.a.parts.list.some((p) => p.def.kind === 'door' && p.on), () => {}, 8, 'the follower takes the other plate');
    b.go([0, -36], [0, -48], [0, -60]); b.swap(1); b.be(null, 'water'); b.goOne(1, [9, -58.5]); b.wait(1.2); b.go([9.5, -62], [25, -62]); b.fight('bank'); b.go([34, -62]); b.swap(0);
    b.be('fire', null); b.until(() => b.a.parts.active('stones'), () => { b.attackAt(0, { x: 38.5, z: -55.5 }, 'fire'); }, 15, 'crystals');
    b.go([25, -62], [9, -62], [0, -70], [0, -84], [0, -90]); b.fight('hollow'); for (const p of [[-4.4, -95], [4.4, -95], [0, -101.8]] as const) { b.be('fire', null); b.goOne(0, p); b.wait(0.2); }
    b.go([3, -108], [0, -113], [0, -124], [0, -130]); b.fight('oak', 300); b.go([0, -148.5]);
  },
  temple(b) {
    b.go([0, -14], [0, -19]); b.fight('hall'); b.swap(1); b.be(null, 'water'); b.goOne(1, [2.5, -41]); b.goOne(1, [2.5, -50]); b.goOne(1, [3.8, -57]); b.wait(1.2); b.go([0, -59]); b.fight('choir');
    b.swap(0); b.go([-12, -67], [-28, -67]); b.fight('west'); b.be('earth', null); b.until(() => b.a.parts.active('west'), () => { b.attackAt(0, { x: -42, z: -61 }, 'earth'); }, 15, 'crystals');
    b.go([-28, -67], [-12, -67], [8, -67]); b.goOne(0, [13.4, -67]); b.ride(0, [16, -67], [24, -67], [28, -67]); b.fight('east');
    b.go([38, -67]); b.swap(1); b.be(null, 'water'); b.wait(1); b.electro(); b.goOne(1, [38, -60.9]); b.wait(0.2); b.goOne(1, [38, -73.1]); b.until(() => b.a.parts.active('coils'), () => {}, 3, 'coils'); b.swap(0);
    b.go([29, -67]); b.goOne(0, [26.6, -67]); b.ride(0, [24, -67], [16, -67], [11, -67]); b.go([0, -72], [0, -80], [0, -88.5]); b.be('fire', null); b.goOne(0, [0, -90.8]); b.wait(0.5); b.go([0, -97]); b.fight('shaft');
    b.go([0, -109]); b.goOne(0, [6, -109]); b.until(() => b.a.parts.list.filter((p) => p.def.kind === 'door').every((p) => p.on) || b.a.parts.active('heavy'), () => { b.swap(1); b.walk(1, [6, -109]); }, 14, 'the follower takes the heavy plate'); b.wait(0.5);
    b.go([0, -114], [0, -128], [0, -135]); b.fight('prism', 400); b.go([0, -158.5]);
  },
  volcano(b) {
    b.go([0, -14], [0, -22]); b.fight('forge'); b.go([-11, -33]); b.swap(1); b.be(null, 'water'); b.goOne(1, [-15.9, -33]); b.wait(0.4); b.go([-28, -34]); b.fight('ruin');
    b.be(null, 'air'); b.until(() => b.a.parts.active('runes'), () => { b.attackAt(1, { x: -42, z: -39 }, 'air'); }, 15, 'runes'); b.go([-30, -34], [-10, -33], [0, -40]); b.goOne(1, [0, -47.2]); b.ride(1, [0, -50], [0, -58], [0, -61.5]); b.go([0, -66]); b.fight('landing');
    b.swap(0); b.go([7, -72]); b.be('dendro', null); b.goOne(0, [9.6, -71]); b.wait(1.2); b.go([11, -74.1], [28, -74.1]); b.fight('east'); b.swap(1); b.go([38, -76]); b.be(null, 'water'); b.wait(1); b.electro(); b.goOne(1, [38, -68.9]); b.wait(0.2); b.goOne(1, [38, -81.1]); b.until(() => b.a.parts.active('coils'), () => {}, 3, 'coils');
    b.go([30, -74.1], [11, -74.1], [0, -78], [0, -96], [0, -100.5]); b.fight('crater'); b.swap(0); b.go([0, -112]); b.until(() => b.a.parts.active('hearts'), () => { b.attackAt(0, { x: -9, z: -112 }, 'fire'); }, 15, 'hearts');
    b.goOne(0, [-5, -119]); b.until(() => b.a.parts.list.filter((p) => p.def.kind === 'door').every((p) => p.on), () => {}, 8, 'the follower takes the other plate'); b.go([0, -122], [0, -136], [0, -143.5]); b.fight('ember', 500); b.go([0, -169]);
  },
};

describe('levels can be finished with the controls alone', () => {
  for (const level of LEVELS) it(`${level.name}, two players`, async () => {
    const r = await rig(level), b = new Bot(r);
    try { scripts[level.id]!(b); } finally { console.log(level.name, Math.round(b.time), 's', JSON.stringify(b.fights), 'gems', b.a.newGems.size, 'purse', b.a.purse, 'hearts', b.a.hearts); }
    b.until(() => b.a.won, () => {}, 4, 'win');
    expect(r.log.won).toHaveLength(1);
  }, 120000);
  for (const level of LEVELS) it(`${level.name}, one player`, async () => {
    const r = await rig(level, 'solo'), b = new Bot(r, true);
    try { alone[level.id]!(b); } finally { console.log(level.name, 'alone', Math.round(b.time), 's', JSON.stringify(b.fights), 'hearts', b.a.hearts); }
    b.until(() => b.a.won, () => {}, 4, 'win');
  }, 120000);
});
