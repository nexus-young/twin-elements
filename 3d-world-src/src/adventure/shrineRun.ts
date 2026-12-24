import { BURST_RADIUS, type Combat, type Hit, type Target } from '../combat/combat';
import type { EventBus } from '../core/events';
import type { ElementId, HeroId, Vec3 } from '../core/types';
import type { Arena } from '../levels/types';
import type { MonsterKind } from '../monsters/kinds';
import type { Field } from '../world/ground';
import type { IslandDef, ShrineDef } from '../world/islands/types';
import type { Physics } from '../world/physics';
import { random } from '../world/terrain';
import type { Adventure } from './adventure';

/** Seconds of the whole challenge, and when the slimes join it. */
export const RUN_TIME = 180, SLIMES_FROM = 20;
/** Seconds between a pillar sinking and coming up elsewhere. */
export const AWAY = 1.2;
/** How far a pillar moves at least, and how much room it keeps to the others and to heroes. */
const FAR = 16, APART = 9, ROOM = 6;
/** The guest's hero may be this far from a pillar on the host's screen, which runs a little late. */
const TRUST = 14;
export const SLIMES: readonly MonsterKind[] = ['leafSlime', 'fireSlime', 'waterSlime', 'frostSlime'];
/** Slimes come up this far from the hero they are after, and give up when both heroes are further away than LEFT. */
const NEAR = 8, REACH = 13, LEFT = 34;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The island as a level without goals: its fights and pillars come from the challenge itself. */
export const arenaOf = (island: IslandDef): Arena => ({
  id: 'island', name: island.name, about: '', theme: 'forest', seed: island.seed, start: { x: 0, z: island.spawns[0].z, yaw: 0 },
  areas: {}, paths: [], rivers: [], parts: [], encounters: [], gems: [], objectives: [], exit: { x: 0, z: 0 }, reward: { id: 'finisher', name: '', about: '' },
});

/** One of the seven pillars. A burst of its own element beside it scores a point for that hero and sends it elsewhere. */
export class Pillar implements Target {
  readonly radius = 1.1;
  readonly element: ElementId;
  /** A little above the ground it stands on. */
  readonly position: Vec3;
  /** Where it comes up next. */
  next: { x: number; z: number };
  /** Seconds until it comes up again, or 0 while it stands. */
  away = 0;
  /** How often it was woken, and by whom the last time. */
  times = 0;
  by: HeroId = 0;
  private solid;

  constructor(def: ShrineDef, private run: ShrineRun, private field: Field, physics: Physics) {
    this.element = def.element; this.next = { x: def.x, z: def.z };
    this.position = { x: 0, y: 0, z: 0 };
    this.solid = [physics.pillar(this.position, 0.18, 1.45), physics.pillar(this.position, 0.85, 0.7)];
    this.rise();
  }

  onHit(hit: Hit): void { if (hit.burst && !this.away && this.run.wakes(this, hit.element)) this.run.wake(this, hit.hero); }

  /** Goes down here, to come up at the spot in `next`. */
  sink(): void { this.away = AWAY; for (const c of this.solid) c.setEnabled(false); }
  rise(): void {
    const { x, z } = this.next, y = this.field.height(x, z);
    Object.assign(this.position, { x, y: y + 1, z }); this.away = 0;
    this.solid.forEach((c, i) => { c.setTranslation({ x, y: y + (i ? 0.85 : 0.1), z }); c.setEnabled(true); });
  }
}

/** One against one: three minutes in which each hero wakes pillars for themselves, with slimes on the heels of both. With two devices the host's counts. */
export class ShrineRun {
  readonly pillars: readonly Pillar[];
  /** One point for each pillar, by hero. */
  readonly points: [number, number] = [0, 0];
  /** Slimes beaten. */
  slimes = 0;
  left = RUN_TIME;
  over = false;
  private rnd: () => number;
  private reach: Set<string> | null = null;
  private ways = new Map<Pillar, { times: number; far: Map<string, number> }>();
  private wait = 0;
  private after: HeroId = 0;
  private warned = false;
  private met = false;

  constructor(private island: IslandDef, private a: Adventure, private field: Field, physics: Physics, combat: Combat, private events: EventBus, private toughness: number, seed = Math.floor(Math.random() * 1e9)) {
    this.rnd = random(seed);
    this.pillars = island.shrines.map((s) => new Pillar(s, this, field, physics));
    for (const p of this.pillars) combat.add(p);
    events.on('monsterDefeated', () => { this.slimes++; });
  }

  /** Seconds since the start. */
  get passed(): number { return RUN_TIME - this.left; }

  /** Who is ahead, or null while it is a draw. */
  get winner(): HeroId | null { const [a, b] = this.points; return a === b ? null : a > b ? 0 : 1; }

  /** Whether a burst of this hero in this form wakes a pillar. The Electro pillar belongs to nobody, so there any form does. */
  wakes(p: Pillar, form: ElementId): boolean { return p.element === 'electro' || p.element === form; }

  /** The guest's own burst, judged by where their hero stands on their screen. The host hears of it and gives the point. */
  claim(by: HeroId, form: ElementId): void {
    const { position: at } = this.a.hero(by);
    if (this.a.live || this.over) return;
    this.pillars.forEach((p, i) => { if (!p.away && this.wakes(p, form) && Math.hypot(p.position.x - at.x, p.position.y - at.y - 0.8, p.position.z - at.z) - p.radius < BURST_RADIUS) this.a.note(['w', i, p.times]); });
  }

  /** What the guest says they woke. It counts unless somebody was faster, or it can't be. */
  claimed(i: number, times: number, by: HeroId): void {
    const p = this.pillars[i];
    if (p && p.times === times && gap(this.a.hero(by).position, p.position) < TRUST) this.wake(p, by);
  }

  wake(p: Pillar, by: HeroId): void {
    if (this.over) return;
    this.points[by]++; p.times++; p.by = by;
    p.next = this.spot(p);
    p.sink();
    this.events.emit('shrine', { element: p.element, by, at: { ...p.position } });
  }

  end(): void {
    if (this.over) return;
    this.over = true;
    this.a.monsters.clear(); this.a.dangers.clear();
    this.events.emit('runOver', { points: [...this.points], winner: this.winner });
  }

  step(dt: number): void {
    if (this.over) return;
    const before = Math.ceil(this.left);
    this.left = Math.max(0, this.left - dt);
    if (this.left > 0 && this.left <= 10 && Math.ceil(this.left) < before) this.events.emit('tick', { left: before - 1 });
    for (const p of this.pillars) if (p.away && (p.away -= dt) <= 0) { p.rise(); this.events.emit('pillar', { element: p.element, at: { ...p.position } }); }
    if (!this.warned && this.passed >= SLIMES_FROM) { this.warned = true; this.events.emit('slimes', {}); }
    if (!this.a.live) return;
    this.sendSlimes(dt);
    if (this.left === 0) this.end();
  }

  /** One slime at a time, after each hero in turn. More of them, and sooner, as time goes by. */
  private sendSlimes(dt: number): void {
    const { monsters } = this.a, prey = this.a.prey(), late = this.passed - SLIMES_FROM;
    if (late < 0 || !prey.length) return;
    for (const m of [...monsters.list]) if (prey.every((h) => gap(h.position, m.position) > LEFT)) monsters.remove(m);
    this.wait -= dt;
    if (this.wait > 0 || monsters.list.filter((m) => m.alive).length >= Math.min(8, 2 + Math.floor(late / 25))) return;
    const hero = prey.find((h) => h.id === this.after) ?? prey[0]!;
    for (let tries = 0; tries < 20; tries++) {
      const turn = this.rnd() * 6.283, r = NEAR + this.rnd() * (REACH - NEAR), at = { x: hero.position.x + Math.sin(turn) * r, z: hero.position.z + Math.cos(turn) * r };
      if (!this.a.open(at.x, at.z, 0.8) || prey.some((h) => gap(h.position, at) < NEAR - 1)) continue;
      monsters.spawn(SLIMES[Math.floor(this.rnd() * SLIMES.length)]!, at, 'slimes', undefined, this.toughness).hunts = hero.id;
      this.after = this.after ? 0 : 1; this.wait = Math.max(3, 6 - late / 50);
      return;
    }
    this.wait = 0.5;
  }

  /** Every square metre that can be walked to from the start. Found once, when it is first needed. */
  private walkable(): Set<string> {
    if (this.reach) return this.reach;
    const { field } = this, reach = (this.reach = new Set<string>()), from = this.island.spawns[0], todo: [number, number][] = [[Math.round(from.x), Math.round(from.z)]];
    reach.add(todo[0]!.join());
    while (todo.length) {
      const [x, z] = todo.pop()!, y = field.height(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, nz = z + dz, key = `${nx},${nz}`;
        if (reach.has(key) || Math.abs(field.height(nx, nz) - y) > 0.8 || !field.clear(nx, nz, 0.45)) continue;
        reach.add(key); todo.push([nx, nz]);
      }
    }
    return reach;
  }

  /** Where to walk next from here to get beside a pillar, or null if there is no way. */
  way(p: Pillar, from: { x: number; z: number }): { x: number; z: number } | null {
    let w = this.ways.get(p);
    if (w?.times !== p.times) {
      const far = new Map<string, number>(), { x, z } = p.position;
      let edge: [number, number][] = [];
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const q: [number, number] = [Math.round(x) + i, Math.round(z) + j]; if (this.walkable().has(q.join()) && Math.hypot(q[0] - x, q[1] - z) < 2.6) { far.set(q.join(), 0); edge.push(q); } }
      for (let n = 1; edge.length; n++) { const next: [number, number][] = []; for (const [i, j] of edge) for (const q of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as [number, number][]) if (!far.has(q.join()) && this.walkable().has(q.join())) { far.set(q.join(), n); next.push(q); } edge = next; }
      this.ways.set(p, (w = { times: p.times, far }));
    }
    const { far } = w, i = Math.round(from.x), j = Math.round(from.z), on = far.has(`${i},${j}`), reach = on ? 1 : 3;
    let best: { x: number; z: number } | null = null, low = far.get(`${i},${j}`) ?? Infinity;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
      const n = far.get(`${i + a},${j + b}`);
      // Slantwise only where both sides are free, so that corners aren't cut. Off the way, the nearest square will do.
      if (n === undefined || (on ? n >= low || !far.has(`${i + a},${j}`) || !far.has(`${i},${j + b}`) : Math.hypot(a, b) >= low)) continue;
      low = on ? n : Math.hypot(a, b); best = { x: i + a, z: j + b };
    }
    return best;
  }

  /** Whether a pillar could stand here, whoever is around: level, clear of everything, and within reach on foot. */
  fits(x: number, z: number): boolean {
    const h = this.field.height(x, z);
    return this.walkable().has(`${Math.round(x)},${Math.round(z)}`) && ([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]] as const).every(([dx, dz]) => Math.abs(this.field.height(x + dx, z + dz) - h) < 0.5) && this.field.clear(x, z, 1.9);
  }

  private spot(p: Pillar): { x: number; z: number } {
    for (let tries = 0; tries < 400; tries++) {
      const turn = this.rnd() * 6.283, r = Math.sqrt(this.rnd()) * (this.island.radius - 7), x = Math.sin(turn) * r, z = Math.cos(turn) * r, at = { x, z };
      if (gap(at, p.position) < FAR || this.pillars.some((q) => q !== p && (gap(at, q.next) < APART || gap(at, q.position) < APART)) || this.a.prey().some((h) => gap(at, h.position) < ROOM) || !this.fits(x, z)) continue;
      return at;
    }
    return { ...p.next };
  }

  // ---------- Two devices ----------
  pack(): unknown[] { const r = (n: number) => Math.round(n * 100) / 100; return [[...this.points], this.slimes, r(this.left), this.over ? 1 : 0, this.pillars.map((p) => [r(p.next.x), r(p.next.z), p.times, p.by])]; }

  /** Takes over the host's challenge. Anything malformed is ignored. */
  follow(raw: unknown): void {
    if (!Array.isArray(raw) || !Array.isArray(raw[4]) || raw[4].length !== this.pillars.length) return;
    const [points, slimes, left, over, list] = raw as [unknown, unknown, unknown, unknown, unknown[]], num = (v: unknown, most: number): v is number => typeof v === 'number' && v >= 0 && v <= most;
    if (!Array.isArray(points) || points.length !== 2 || !points.every((n) => num(n, 1e4)) || !num(slimes, 1e4) || !num(left, RUN_TIME)) return;
    this.points[0] = points[0]; this.points[1] = points[1]; this.slimes = slimes;
    if (Math.abs(left - this.left) > 0.3) this.left = left;
    this.pillars.forEach((p, i) => {
      const q = list[i];
      if (!Array.isArray(q) || !q.every((v) => typeof v === 'number' && Math.abs(v) < 1e4) || q.length !== 4 || q[2] <= p.times) return;
      p.times = q[2]; p.by = q[3] ? 1 : 0; p.next = { x: q[0], z: q[1] };
      // On the first news, for example after a reload, it simply stands where it is.
      if (this.met) { p.sink(); this.events.emit('shrine', { element: p.element, by: p.by, at: { ...p.position } }); } else p.rise();
    });
    this.met = true;
    if (over === 1) this.end();
  }
}
