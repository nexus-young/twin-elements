import { describe, expect, it } from 'vitest';
import { Combat } from '../src/combat/combat';
import { ACTIONS, DEFAULT_BINDINGS, readBindings, rebind } from '../src/controls/actions';
import { Keyboard, SPRINT_AFTER } from '../src/controls/keyboard';
import { HOLD_TIME, TapHold } from '../src/controls/tapHold';
import { DOUBLE_TAP, ElectroPact, TOGETHER } from '../src/combat/electro';
import type { Link, Packet } from '../src/net/link';
import { readCode, Session } from '../src/net/session';
import { EventBus } from '../src/core/events';
import { ALL_ELEMENTS, type HeroId } from '../src/core/types';
import { Gems } from '../src/gems/gems';
import { Monsters } from '../src/monsters/monsters';
import { SAVE_KEY, Store } from '../src/saves/store';
import { ShrineProgress } from '../src/world/shrines';
import { sevenShrines } from '../src/world/islands/sevenShrines';
import { groundHeight, liquidAt } from '../src/world/terrain';

const DT = 1 / 60;
const shelf = (start: Record<string, string> = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('tap and hold', () => {
  const press = (seconds: number) => {
    const t = new TapHold(), out: string[] = [];
    for (let s = 0; s < seconds; s += DT) { const r = t.step(true, DT); if (r) out.push(r); }
    for (let i = 0; i < 5; i++) { const r = t.step(false, DT); if (r) out.push(r); }
    return out;
  };
  it('gives exactly one result for every length of press', () => {
    for (let s = DT; s < 2; s += DT) expect(press(s)).toHaveLength(1);
  });
  it('splits at the hold time', () => {
    expect(press(HOLD_TIME * 0.5)).toEqual(['tap']);
    expect(press(HOLD_TIME * 1.5)).toEqual(['hold']);
  });
  it('gives nothing after being cancelled', () => {
    const t = new TapHold();
    t.step(true, DT); t.cancel();
    expect(t.step(false, DT)).toBeNull();
  });
});

describe('keys', () => {
  it('uses the keys that were asked for', () => {
    const [a, b] = DEFAULT_BINDINGS;
    expect([a.forward, a.left, a.back, a.right, a.jump, a.element].flat()).toEqual(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
    expect([b.forward, b.left, b.back, b.right].flat()).toEqual(['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
    expect(b.jump).toEqual(['PrintScreen', 'ShiftRight']);
    expect(b.element).toEqual(['Slash']);
  });
  it('has no key on two actions', () => {
    const all = DEFAULT_BINDINGS.flatMap((h) => ACTIONS.flatMap((x) => h[x]));
    expect(new Set(all).size).toBe(all.length);
  });
  it('swaps when a key is taken, and refuses reserved keys', () => {
    const next = rebind(DEFAULT_BINDINGS, 0, 'jump', 0, 'Slash');
    expect(next[0].jump).toEqual(['Slash']);
    expect(next[1].element).toEqual(['KeyQ']);
    expect(rebind(DEFAULT_BINDINGS, 0, 'jump', 0, 'Escape')).toEqual(DEFAULT_BINDINGS);
    expect(DEFAULT_BINDINGS[0].jump).toEqual(['KeyQ']);
  });
  it('survives damaged saved keys', () => {
    expect(readBindings('x')).toEqual(DEFAULT_BINDINGS);
    expect(readBindings([{ jump: [] }, { element: [3] }])).toEqual(DEFAULT_BINDINGS);
  });
  it('reads both players at once', () => {
    const k = new Keyboard(DEFAULT_BINDINGS);
    for (const c of ['KeyW', 'KeyD', 'KeyQ', 'ArrowUp', 'ArrowLeft', 'ShiftRight']) k.press(c);
    const [a, b] = k.read(DT);
    expect(a.x).toBeCloseTo(Math.SQRT1_2); expect(a.y).toBeCloseTo(Math.SQRT1_2);
    expect(b.x).toBeCloseTo(-Math.SQRT1_2); expect(b.y).toBeCloseTo(Math.SQRT1_2);
    expect(a.jumpPressed && b.jumpPressed).toBe(true);
    expect(k.read(DT)[0].jumpPressed).toBe(false);
  });
  it('one player tapping does not disturb the other holding', () => {
    const k = new Keyboard(DEFAULT_BINDINGS), seen: string[] = [];
    k.press('KeyE'); k.press('Slash');
    for (let i = 0; i < 40; i++) {
      if (i === 6) k.release('KeyE');
      const r = k.read(DT);
      r.forEach((x, n) => { if (x.switchElement) seen.push(`tap${n}`); if (x.burst) seen.push(`hold${n}`); });
    }
    expect(seen).toEqual(['tap0', 'hold1']);
  });
});

describe('sprint', () => {
  it('starts after forward has been held, and ends when it is let go', () => {
    const k = new Keyboard(DEFAULT_BINDINGS); let t = 0;
    k.press('KeyW'); k.press('ArrowLeft');
    while (!k.read(DT)[0].sprint) t += DT;
    expect(t).toBeCloseTo(SPRINT_AFTER, 1);
    expect(k.read(DT)[1].sprint).toBe(false);
    k.release('KeyW'); expect(k.read(DT)[0].sprint).toBe(false);
  });
});

describe('Electro', () => {
  const double = (p: ElectroPact, hero: HeroId, at: number) => { p.tap(hero, at - 0.2, 'fire'); return p.tap(hero, at, 'earth'); };
  it('needs both players to double tap together', () => {
    const p = new ElectroPact();
    expect(double(p, 0, 5)).toBe(true); expect(p.agreed(5)).toBe(false);
    double(p, 1, 5 + TOGETHER * 0.8); expect(p.agreed(5 + TOGETHER * 0.8)).toBe(true);
    expect(p.from[0]).toBe('fire');
    const late = new ElectroPact(); double(late, 0, 5); double(late, 1, 5 + TOGETHER * 1.2); expect(late.agreed(5 + TOGETHER * 1.2)).toBe(false);
  });
  it('takes two quick taps, not two slow ones', () => {
    const p = new ElectroPact(); p.tap(0, 1, 'fire');
    expect(p.tap(0, 1 + DOUBLE_TAP * 1.1, 'earth')).toBe(false);
  });
});

describe('two devices', () => {
  const pair = () => {
    const states = new Map<string, Packet>(), all: Session[] = [];
    const device = (me: string) => {
      const link: Link = { me, up: true, peers: () => [...states].filter(([id]) => id !== me).map(([id, s]) => ({ id, s })), send: (s) => { states.set(me, structuredClone(s)); }, open: () => {}, wake: () => {}, close: () => {} };
      const s = new Session(link, () => {}); all.push(s); return s;
    };
    return { states, device, settle: () => { for (let i = 0; i < 4; i++) all.forEach((s) => { s.update(); s.send(); }); } };
  };
  it('gives the guest the hero that Player 1 left, and starts both', () => {
    const { device, settle } = pair(), a = device('a'), b = device('b');
    a.sit({ code: 'abcde', host: true, hero: 0, going: false }); a.start(); expect(a.going).toBe(false);
    b.sit({ code: 'abcde', host: false, hero: 1, going: false }); settle();
    expect(b.hero).toBe(1); a.pick(1); settle(); expect(b.hero).toBe(0);
    b.start(); expect(b.going).toBe(false); a.start(); settle(); expect(b.going).toBe(true);
  });
  it('turns a third device away, and lets a new one in when the guest leaves', () => {
    const { device, settle, states } = pair(), a = device('a'), b = device('b'), c = device('c');
    a.sit({ code: 'abcde', host: true, hero: 0, going: false }); b.sit({ code: 'abcde', host: false, hero: 1, going: false }); settle();
    c.sit({ code: 'abcde', host: false, hero: 1, going: false }); settle();
    expect(c.trouble).toBe('full'); expect(c.mate).toBeNull(); expect(b.mate).not.toBeNull();
    b.leave(); states.delete('b'); settle(); expect(c.trouble).toBeNull(); expect(c.mate).not.toBeNull();
  });
  it('reads a code from what people paste', () => {
    expect(readCode(' ABC23 ')).toBe('abc23'); expect(readCode('https://x.y/z/#join-abc23')).toBe('abc23'); expect(readCode('abcd')).toBeNull(); expect(readCode('')).toBeNull();
  });
});

describe('saves', () => {
  it('keeps away from the 2D save', () => {
    const s = shelf({ 'twin-elements-v1': '{"0":{"stars":3}}' }), store = new Store(s);
    store.data.shrines.push('fire'); store.save();
    expect(s.m.get('twin-elements-v1')).toBe('{"0":{"stars":3}}');
    expect([...s.m.keys()]).toEqual(['twin-elements-v1', SAVE_KEY]);
    expect(new Store(s).data.shrines).toEqual(['fire']);
  });
  it('starts afresh from a broken save', () => {
    expect(new Store(shelf({ [SAVE_KEY]: '{oops' })).data.shrines).toEqual([]);
    expect(new Store(shelf({ [SAVE_KEY]: '{"shrines":["fire","nope"]}' })).data.shrines).toEqual(['fire']);
  });
});

describe('shrines and bursts', () => {
  it('only the matching element wakes a shrine, once', () => {
    const events = new EventBus(), p = new ShrineProgress(ALL_ELEMENTS, [], events), at = { x: 0, y: 0, z: 0 };
    let calls = 0; events.on('shrine', () => calls++);
    expect(p.hit('fire', 'water', at)).toBe(false);
    expect(p.hit('fire', 'fire', at)).toBe(true);
    expect(p.hit('fire', 'fire', at)).toBe(false);
    expect(calls).toBe(1);
  });
  it('bursts reach near targets only', () => {
    const c = new Combat(), hits: number[] = [];
    [2, 5, 30].forEach((x) => c.add({ position: { x, y: 0, z: 0 }, radius: 1, onHit: (h) => hits.push(h.strength) }));
    expect(c.burst({ x: 0, y: 0, z: 0 }, 'fire', 0)).toBe(2);
    expect(hits[0]).toBeGreaterThan(hits[1]!);
  });
});

describe('groundwork for monsters and gems', () => {
  const hero = [{ x: 0, y: 0, z: 0 }];
  it('monsters approach, take elemental damage and are beaten', () => {
    const events = new EventBus(), combat = new Combat(), monsters = new Monsters(combat, events, () => hero), beaten: string[] = [];
    events.on('monsterDefeated', (e) => beaten.push(e.kind));
    const m = monsters.spawn({ kind: 'test', element: 'fire', health: 12, radius: 0.5, speed: 2, takes: { water: 2 } }, { x: 6, y: 0, z: 0 });
    for (let i = 0; i < 60; i++) monsters.step(DT);
    expect(m.position.x).toBeCloseTo(4, 1);
    combat.burst(hero[0]!, 'water', 1);
    expect(beaten).toEqual(['test']); expect(monsters.alive.size).toBe(0);
    expect(combat.burst(hero[0]!, 'water', 1)).toBe(0);
  });
  it('bosses change phase as they weaken', () => {
    const monsters = new Monsters(new Combat(), new EventBus(), () => hero);
    const b = monsters.spawn({ kind: 'boss', element: 'earth', health: 100, radius: 2, speed: 1, boss: { phases: [{ below: 1, speed: 1 }, { below: 0.5, speed: 3 }] } }, { x: 5, y: 0, z: 0 });
    expect(b.speed).toBe(1); b.health = 40; expect(b.speed).toBe(3);
  });
  it('gems are found once and stay found', () => {
    const events = new EventBus(), got: HeroId[] = [], defs = [{ id: 'a', at: { x: 0.5, y: 0, z: 0 } }, { id: 'b', at: { x: 0, y: 0, z: 0 } }];
    events.on('gem', (e) => got.push(e.hero));
    const gems = new Gems(defs, new Set(['b']), events, () => hero);
    gems.step(); gems.step();
    expect(got).toEqual([0]);
  });
});

describe('the island', () => {
  it('has solid, dry ground at every spawn and shrine, and all seven shrines', () => {
    expect(new Set(sevenShrines.shrines.map((s) => s.element))).toEqual(new Set(ALL_ELEMENTS));
    for (const p of [...sevenShrines.spawns, ...sevenShrines.shrines]) expect(liquidAt(sevenShrines, p.x, groundHeight(sevenShrines, p.x, p.z), p.z)).toBeNull();
  });
  it('knows its pools and its sea', () => {
    const [lava, lake] = sevenShrines.pools;
    expect(liquidAt(sevenShrines, lava!.x, groundHeight(sevenShrines, lava!.x, lava!.z), lava!.z)).toBe('lava');
    expect(liquidAt(sevenShrines, lake!.x, groundHeight(sevenShrines, lake!.x, lake!.z), lake!.z)).toBe('water');
    expect(liquidAt(sevenShrines, 60, groundHeight(sevenShrines, 60, 0), 0)).toBe('sea');
  });
});
