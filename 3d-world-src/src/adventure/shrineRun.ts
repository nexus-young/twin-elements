import type { Combat, Hit, Target } from '../combat/combat';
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
export const SLIMES: readonly MonsterKind[] = ['leafSlime', 'fireSlime', 'waterSlime', 'frostSlime'];
/** Slimes come up this far from the hero they are after, and give up when both heroes are further away than LEFT. */
const NEAR = 8, REACH = 13, LEFT = 34;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The island as a level without goals: its fights and pillars come from the challenge itself. */
export const arenaOf = (island: IslandDef): Arena => ({
  id: 'island', name: island.name, about: '', theme: 'forest', seed: island.seed, start: { x: 0, z: island.spawns[0].z, yaw: 0 },
  areas: {}, paths: [], rivers: [], parts: [], encounters: [], gems: [], objectives: [], exit: { x: 0, z: 0 }, reward: { id: 'finisher', name: '', about: '' },
});

/** One of the seven pillars. A burst of its own element beside it scores a point and sends it elsewhere. */
export class Pillar implements Target {
  readonly radius = 1.1;
  readonly element: ElementId;
  /** A little above the ground it stands on. */
  readonly position: Vec3;
  /** Where it comes up next. */
  next: { x: number; z: number };
  /** Seconds until it comes up again, or 0 while it stands. */
  away = 0;
  /** How often it was woken. */
  times = 0;
  private solid;

  constructor(def: ShrineDef, private run: ShrineRun, private field: Field, physics: Physics) {
    this.element = def.element; this.next = { x: def.x, z: def.z };
    this.position = { x: 0, y: 0, z: 0 };
    this.solid = [physics.pillar(this.position, 0.18, 1.45), physics.pillar(this.position, 0.85, 0.7)];
    this.rise();
  }

  onHit(hit: Hit): void { if (hit.burst && hit.element === this.element && !this.away) this.run.wake(this); }

  /** Goes down here, to come up at the spot in `next`. */
  sink(): void { this.away = AWAY; for (const c of this.solid) c.setEnabled(false); }
  rise(): void {
    const { x, z } = this.next, y = this.field.height(x, z);
    Object.assign(this.position, { x, y: y + 1, z }); this.away = 0;
    this.solid.forEach((c, i) => { c.setTranslation({ x, y: y + (i ? 0.85 : 0.1), z }); c.setEnabled(true); });
  }
}

/** Three minutes to wake as many pillars as possible, with slimes on the heroes' heels. With two devices the host's counts. */
export class ShrineRun {
  readonly pillars: readonly Pillar[];
  points = 0;
  /** Slimes beaten. */
  slimes = 0;
  left = RUN_TIME;
  over: 'time' | 'hearts' | null = null;
  private rnd: () => number;
  private reach: Set<string> | null = null;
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

  wake(p: Pillar): void {
    if (this.over) return;
    this.points++; p.times++;
    p.next = this.spot(p);
    p.sink();
    this.events.emit('shrine', { element: p.element, points: this.points, at: { ...p.position } });
  }

  end(why: 'time' | 'hearts'): void {
    if (this.over) return;
    this.over = why;
    this.a.monsters.clear(); this.a.dangers.clear();
    this.events.emit('runOver', { points: this.points, why });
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
    if (this.left === 0) this.end('time');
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
  pack(): unknown[] { const r = (n: number) => Math.round(n * 100) / 100; return [this.points, this.slimes, r(this.left), this.over ?? 0, this.pillars.map((p) => [r(p.next.x), r(p.next.z), p.times])]; }

  /** Takes over the host's challenge. Anything malformed is ignored. */
  follow(raw: unknown): void {
    if (!Array.isArray(raw) || !Array.isArray(raw[4]) || raw[4].length !== this.pillars.length) return;
    const [points, slimes, left, over, list] = raw as [unknown, unknown, unknown, unknown, unknown[]], num = (v: unknown, most: number): v is number => typeof v === 'number' && v >= 0 && v <= most;
    if (!num(points, 1e4) || !num(slimes, 1e4) || !num(left, RUN_TIME)) return;
    this.points = points; this.slimes = slimes;
    if (Math.abs(left - this.left) > 0.3) this.left = left;
    this.pillars.forEach((p, i) => {
      const q = list[i];
      if (!Array.isArray(q) || !q.every((v) => typeof v === 'number' && Math.abs(v) < 1e4) || q.length !== 3 || q[2] <= p.times) return;
      p.times = q[2]; p.next = { x: q[0], z: q[1] };
      // On the first news, for example after a reload, it simply stands where it is.
      if (this.met) { p.sink(); this.events.emit('shrine', { element: p.element, points, at: { ...p.position } }); } else p.rise();
    });
    this.met = true;
    if (over === 'time' || over === 'hearts') this.end(over);
  }
}
