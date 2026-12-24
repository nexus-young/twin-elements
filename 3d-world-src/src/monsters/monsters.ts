import type { Combat, Hit, Target } from '../combat/combat';
import type { DangerDef } from '../combat/dangers';
import { MARK_TIME, REACTIONS, reactionOf, type ReactionId } from '../combat/reactions';
import type { ElementId, GameSystem, HeroId, Vec3 } from '../core/types';
import { random } from '../world/terrain';
import { hurts, MONSTER_KINDS, monsterDef, type MonsterDef, type MonsterKind, type Pattern, type Phase } from './kinds';

export type MonsterState = 'appear' | 'rest' | 'chase' | 'warn' | 'strike' | 'recover' | 'dazed' | 'frozen' | 'dead';
export const MONSTER_STATES: readonly MonsterState[] = ['appear', 'rest', 'chase', 'warn', 'strike', 'recover', 'dazed', 'frozen', 'dead'];

/** What monsters need from the world around them. */
export interface Den {
  height(x: number, z: number): number;
  /** Whether something this wide can stand here. */
  open(x: number, z: number, r: number): boolean;
  /** The heroes that are up and about. */
  prey(): readonly { id: HeroId; position: Vec3 }[];
  danger(d: DangerDef): void;
  /** A hero's attack or burst reached a monster. */
  struck(by: HeroId): void;
  hurtShown(m: Monster, damage: number, element: ElementId, weak: boolean): void;
  /** Two elements met on a monster. */
  reaction(id: ReactionId, at: Vec3, on: Monster): void;
  shieldChanged(m: Monster): void;
  defeated(m: Monster): void;
}

export const APPEAR = 1, DYING = 0.9, FREEZE_TIME = 2.2, SHIELD_REACH = 300 / 28.75;
/** How much more a boss is hurt while it lies dazed after losing its shield. */
const DAZED_BONUS = 1.5, SHIELDED = 0.08;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One monster: what it is, how it feels and what it is doing. It knows nothing about drawing. */
export class Monster implements Target {
  readonly def: MonsterDef;
  readonly position: Vec3;
  health: number;
  facing = 0;
  state: MonsterState = 'appear';
  /** Seconds in this state. */
  time = 0;
  mark: ElementId | null = null;
  markLeft = 0;
  chill = 0;
  cracked = false;
  phase = 0;
  shield: ReactionId | null = null;
  pattern: Pattern | null = null;
  flash = 0;
  /** Set on a device that only shows this monster. */
  puppet = false;
  goal: (Vec3 & { facing: number }) | null = null;
  encounter = '';
  /** A hero it goes after from any distance, unless the other one comes much closer. */
  hunts: HeroId | null = null;
  private rest = 0.8;
  private turnAt = 0;
  private leapFrom: Vec3 | null = null;
  private leapTo: Vec3 | null = null;
  private side = 1;
  private push = { x: 0, z: 0 };
  private left = 0;
  private repeat = 0;

  constructor(readonly id: number, readonly kind: MonsterKind, at: { x: number; z: number }, private den: Den, private rnd: () => number, toughness = 1) {
    this.def = monsterDef(kind);
    this.max = Math.round(this.def.health * toughness);
    this.health = this.max;
    this.home = { x: at.x, z: at.z };
    this.position = { x: at.x, y: den.height(at.x, at.z), z: at.z };
    this.side = rnd() < 0.5 ? -1 : 1;
    this.turnAt = Math.floor(rnd() * 3);
  }

  readonly home: { x: number; z: number };
  readonly max: number;
  get radius(): number { return this.def.radius; }
  get boss(): boolean { return !!this.def.phases; }
  get alive(): boolean { return this.state !== 'dead'; }
  get aim(): boolean { return this.alive && this.state !== 'appear'; }
  private get stage(): Phase | null { return this.def.phases?.[this.phase] ?? null; }
  private get sight(): number { return this.hunts === null ? this.def.sight : Infinity; }
  private get speed(): number { return (this.stage?.speed ?? this.def.speed) * (this.chill > 0 ? 0.55 : 1); }

  private to(state: MonsterState): void { this.state = state; this.time = 0; }

  onHit(hit: Hit): void {
    if (!this.aim) return;
    const { element } = hit;
    this.den.struck(hit.hero);
    this.take(hit.damage, element);
    if (!this.alive) return;
    if (hit.push && !this.def.heavy) this.shove(hit.from, hit.push);
    if (element === 'earth' && hit.heavy && this.def.armour && !this.cracked && hit.burst) this.crack();
    if (hit.heavy && !this.def.heavy && !this.boss) this.daze(0.45);
    if (element === 'cryo' && this.def.element !== 'cryo' && !this.boss) {
      this.chill += 1.2;
      if (this.chill > 4) { this.chill = 0; this.leapFrom = null; this.left = FREEZE_TIME; this.to('frozen'); }
    }
    // Two different elements in a row react, as a pair of heroes does.
    const made = this.mark && this.markLeft > 0 ? reactionOf(this.mark, element) : null;
    if (made) { this.mark = null; this.markLeft = 0; this.den.reaction(made, this.position, this); }
    else if (element !== this.def.element) { this.mark = element; this.markLeft = MARK_TIME; }
  }

  /** What a reaction does to this monster. Never starts another one by itself. */
  react(id: ReactionId, at: Vec3, power = 1): void {
    if (!this.aim) return;
    const r = REACTIONS[id];
    if (r.cracks) this.crack();
    // The 2D king asked for one reaction after another. So do these bosses.
    if (this.shield === id) { this.breakShield(); return; }
    this.take(r.damage * power * (r.bane?.includes(this.def.element) && !this.boss ? 3 : 1), null, r.pairs[0]![0]);
    if (!this.alive) return;
    if (!this.def.heavy) this.shove(at, 5);
    if (!this.boss) this.daze(r.daze);
    if (r.spreads && r.spreads !== this.def.element) { this.mark = r.spreads; this.markLeft = MARK_TIME; }
  }

  private take(damage: number, element: ElementId | null, shown: ElementId = element ?? 'fire'): void {
    const kin = element ? hurts(this.def.element, element) : 1;
    let k = kin;
    if (this.shield) k *= SHIELDED;
    if (this.def.armour && !this.cracked && element !== 'earth') k *= this.def.armour;
    if (this.boss && this.state === 'dazed') k *= DAZED_BONUS;
    const n = Math.max(1, Math.round(damage * k));
    this.health = Math.max(0, this.health - n);
    this.flash = 1;
    this.den.hurtShown(this, n, shown, kin >= 1.4);
    const phases = this.def.phases;
    if (phases) {
      const next = this.phase + 1;
      if (next < phases.length && this.health <= this.max * phases[next]!.below) {
        this.health = Math.ceil(this.max * phases[next]!.below); // no phase can be skipped
        this.phase = next; this.shield = phases[next]!.shield ?? null; this.turnAt = 0; this.leapFrom = null; this.pattern = null; this.rest = 1.2; this.to('chase');
        this.den.shieldChanged(this);
        return;
      }
    }
    if (!this.health) { this.shield = null; this.to('dead'); this.den.defeated(this); }
  }

  /** Takes over what the host says, and shows what changed. */
  follow(health: number, state: MonsterState, time: number, phase: number, shield: ReactionId | null, mark: ElementId | null, cracked: boolean): void {
    const lost = this.health - health, was = this.state;
    this.health = health; this.time = time; this.cracked = cracked; this.phase = phase; this.mark = mark; this.markLeft = mark ? 1 : 0;
    if (this.state !== state) this.state = state;
    if (lost > 0) { this.flash = 1; this.den.hurtShown(this, lost, mark ?? 'fire', false); }
    if (this.shield !== shield) { this.shield = shield; this.den.shieldChanged(this); }
    if (state === 'dead' && was !== 'dead') this.den.defeated(this);
  }

  private crack(): void { if (this.def.armour) this.cracked = true; }

  private breakShield(): void {
    this.shield = null; this.pattern = null; this.leapFrom = null; this.left = 4.5; this.to('dazed');
    this.den.shieldChanged(this);
  }

  daze(seconds: number): void {
    if (this.state === 'frozen' || (this.state === 'dazed' && this.left > seconds)) return;
    this.leapFrom = null; this.pattern = null; this.left = seconds; this.to('dazed');
  }

  private shove(from: Vec3, speed: number): void {
    const dx = this.position.x - from.x, dz = this.position.z - from.z, l = Math.hypot(dx, dz) || 1;
    this.push = { x: (dx / l) * speed, z: (dz / l) * speed };
  }

  private walk(yaw: number, speed: number, dt: number): boolean {
    const p = this.position, r = this.radius;
    // Tries the way ahead first, then a little to each side, so that it slides along walls and trees.
    for (const off of [0, 0.6 * this.side, -0.6 * this.side, 1.3 * this.side, -1.3 * this.side]) {
      const x = p.x + Math.sin(yaw + off) * speed * dt, z = p.z + Math.cos(yaw + off) * speed * dt;
      if (!this.den.open(x, z, r)) continue;
      p.x = x; p.z = z;
      return true;
    }
    this.side = -this.side;
    return false;
  }

  private face(yaw: number, dt: number, rate = 6): void { this.facing += angle(yaw - this.facing) * (1 - Math.exp(-rate * dt)); }

  step(dt: number): void {
    const p = this.position;
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.markLeft = Math.max(0, this.markLeft - dt);
    if (!this.markLeft) this.mark = null;
    this.chill = Math.max(0, this.chill - dt * 0.6);
    if (this.puppet) {
      const g = this.goal, k = 1 - Math.exp(-14 * dt);
      if (g) { p.x += (g.x - p.x) * k; p.y += (g.y - p.y) * k; p.z += (g.z - p.z) * k; this.facing += angle(g.facing - this.facing) * k; }
      return;
    }
    if (this.state === 'dead') return;
    if (this.push.x || this.push.z) {
      const x = p.x + this.push.x * dt, z = p.z + this.push.z * dt, k = Math.exp(-7 * dt);
      if (this.den.open(x, z, this.radius)) { p.x = x; p.z = z; }
      this.push.x *= k; this.push.z *= k;
      if (Math.hypot(this.push.x, this.push.z) < 0.2) this.push = { x: 0, z: 0 };
    }
    let near: { position: Vec3 } | null = null, gap = Infinity, best = Infinity;
    for (const h of this.den.prey()) { const d = Math.hypot(h.position.x - p.x, h.position.z - p.z), wish = h.id === this.hunts ? d - 8 : d; if (wish < best) { best = wish; gap = d; near = h; } }
    const yaw = near ? Math.atan2(near.position.x - p.x, near.position.z - p.z) : this.facing;

    switch (this.state) {
      case 'appear': if (this.time > APPEAR) this.to('rest'); break;
      case 'rest': if (near && gap < this.sight) this.to('chase'); break;
      case 'chase': {
        if (!near || gap > this.sight * 2) { this.goHome(dt); break; }
        this.rest -= dt;
        const keep = this.def.keep ?? this.radius + 1.1;
        if (this.rest <= 0) { const next = this.choose(gap); if (next) { this.begin(next, near.position, yaw); break; } }
        if (gap > keep + 0.8) { this.walk(yaw, this.speed, dt); this.face(yaw, dt); }
        else if (this.def.keep && gap < keep - 1.5 && this.rest > 0) { this.walk(yaw + Math.PI, this.speed * 0.9, dt); this.face(yaw, dt); }
        else if (this.def.keep) { this.walk(yaw + (Math.PI / 2) * this.side, this.speed * 0.45, dt); this.face(yaw, dt); if (this.rnd() < dt * 0.3) this.side = -this.side; }
        else this.face(yaw, dt);
        break;
      }
      case 'warn': {
        const a = this.pattern!;
        if (a.do === 'shots' && this.time < a.warn * 0.75) this.face(yaw, dt, 5);
        if (this.time >= a.warn) this.strike(a);
        break;
      }
      case 'strike': this.carryOn(dt); break;
      case 'recover': if (this.time >= this.left) this.to('chase'); break;
      case 'dazed': case 'frozen': if (this.time >= this.left) { this.rest = Math.max(this.rest, 0.5); this.to('chase'); } break;
    }
    if (!this.leapFrom) p.y = this.den.height(p.x, p.z);
  }

  private goHome(dt: number): void {
    const dx = this.home.x - this.position.x, dz = this.home.z - this.position.z;
    if (Math.hypot(dx, dz) < 0.6) { this.to('rest'); return; }
    this.walk(Math.atan2(dx, dz), this.def.speed, dt); this.face(Math.atan2(dx, dz), dt);
  }

  private choose(gap: number): Pattern | null {
    const all = this.stage?.patterns ?? this.def.patterns;
    for (let i = 0; i < all.length; i++) { const a = all[(this.turnAt + i) % all.length]!; if (gap >= a.from && gap <= a.to) { this.turnAt = (this.turnAt + i + 1) % all.length; return a; } }
    return null;
  }

  private danger(d: Partial<DangerDef> & Pick<DangerDef, 'kind' | 'at'>, a: Pattern): void {
    this.den.danger({ yaw: 0, size: a.size ?? 1, reach: a.reach ?? 0, speed: a.speed ?? 0, warn: a.warn, stay: 0, damage: a.damage, element: this.def.element, ...d });
  }

  /** Turns to the hero, shows where the blow will land and waits for its moment. */
  private begin(a: Pattern, prey: Vec3, yaw: number): void {
    const p = this.position;
    this.pattern = a; this.facing = yaw; this.repeat = 0; this.to('warn');
    if (a.do === 'leap') {
      const far = Math.min(a.to, Math.hypot(prey.x - p.x, prey.z - p.z));
      this.leapTo = this.reachable(yaw, far);
      this.danger({ kind: 'circle', at: this.leapTo, warn: a.warn + 0.38 }, a);
    } else if (a.do === 'dash') {
      this.leapTo = this.reachable(yaw, a.reach!);
      this.danger({ kind: 'line', at: p, yaw, reach: Math.hypot(this.leapTo.x - p.x, this.leapTo.z - p.z) }, a);
    } else if (a.do === 'slam') this.danger({ kind: 'circle', at: p }, a);
    else if (a.do === 'roots') this.fan(a, yaw).forEach((y) => this.danger({ kind: 'line', at: p, yaw: y }, a));
    else if (a.do === 'rain' || a.do === 'pools' || a.do === 'wave') this.drop(a);
  }

  /** Yaws spread over the fan, the middle one straight at the hero. */
  private fan(a: Pattern, yaw: number): number[] {
    const n = a.count ?? 1, all = a.fan ?? 0, full = all > 6;
    return Array.from({ length: n }, (_, i) => yaw + (full ? (i / n) * all : n > 1 ? (i / (n - 1) - 0.5) * all : 0));
  }

  /** How far it can go this way without running into something. */
  private reachable(yaw: number, far: number): Vec3 {
    const p = this.position;
    let d = 0;
    while (d + 0.4 <= far && this.den.open(p.x + Math.sin(yaw) * (d + 0.4), p.z + Math.cos(yaw) * (d + 0.4), this.radius)) d += 0.4;
    const x = p.x + Math.sin(yaw) * d, z = p.z + Math.cos(yaw) * d;
    return { x, y: this.den.height(x, z), z };
  }

  private drop(a: Pattern): void {
    const p = this.position;
    if (a.do === 'wave') { this.danger({ kind: 'ring', at: p }, a); return; }
    const prey = this.den.prey(), kind = a.do === 'pools' ? 'field' : 'circle';
    for (let i = 0; i < (a.count ?? 1); i++) {
      // One under each hero, the rest scattered around, never so close together that there is no way out.
      const h = prey[i % Math.max(1, prey.length)]?.position ?? p, turn = this.rnd() * 6.283, off = i < prey.length ? 0 : (a.size ?? 1) * (2.3 + this.rnd() * 1.6);
      const x = h.x + Math.sin(turn) * off, z = h.z + Math.cos(turn) * off;
      if (!this.den.open(x, z, 0.2)) continue;
      this.danger({ kind, at: { x, y: this.den.height(x, z), z }, stay: kind === 'field' ? 4.5 : 0 }, a);
    }
  }

  private strike(a: Pattern): void {
    const p = this.position;
    this.to('strike');
    if (a.do === 'leap' || a.do === 'dash') { this.leapFrom = { ...p }; return; }
    if (a.do === 'shots') this.fan(a, this.facing).forEach((yaw) => this.danger({ kind: 'shot', at: { x: p.x + Math.sin(yaw) * (this.radius + 0.4), y: p.y + 1, z: p.z + Math.cos(yaw) * (this.radius + 0.4) }, yaw, warn: 0 }, a));
    if (a.do === 'summon') this.summon?.(a.calls!, a.count ?? 1, this);
  }
  summon?: (kind: MonsterKind, count: number, by: Monster) => void;

  private carryOn(dt: number): void {
    const a = this.pattern!, p = this.position;
    if (this.leapFrom && this.leapTo) {
      const from = this.leapFrom, to = this.leapTo, long = Math.hypot(to.x - from.x, to.z - from.z), full = a.do === 'leap' ? 0.38 : Math.max(0.12, long / (a.speed ?? 14)), t = Math.min(1, this.time / full);
      p.x = from.x + (to.x - from.x) * t; p.z = from.z + (to.z - from.z) * t;
      p.y = this.den.height(p.x, p.z) + (a.do === 'leap' ? Math.sin(t * Math.PI) * 1.4 : 0);
      if (t < 1) return;
      this.leapFrom = null;
    }
    if ((a.do === 'rain' || a.do === 'wave') && this.repeat + 1 < (a.times ?? 1)) {
      if (this.time < (a.gap ?? 1)) return;
      this.repeat++; this.time = 0; this.drop(a);
      return;
    }
    void dt;
    this.pattern = null; this.rest = a.rest * (0.8 + this.rnd() * 0.5); this.left = 0.7; this.to('recover');
  }
}

/** All monsters of a level. */
export class Monsters implements GameSystem {
  readonly list: Monster[] = [];
  private away = new Map<Monster, () => void>();
  private rnd = random(11);
  private next = 1;

  constructor(private combat: Combat, private den: Den) {}

  spawn(kind: MonsterKind, at: { x: number; z: number }, encounter = '', id = this.next, toughness = 1): Monster {
    this.next = Math.max(this.next, id) + 1;
    const m = new Monster(id, kind, at, this.den, this.rnd, toughness);
    m.encounter = encounter;
    m.summon = (k, n, by) => this.call(k, n, by);
    this.list.push(m);
    this.away.set(m, this.combat.add(m));
    return m;
  }

  /** Helpers appear beside the one who calls, never on a hero, and never more than four at once. */
  private call(kind: MonsterKind, count: number, by: Monster): void {
    const helpers = this.list.filter((m) => m.alive && m !== by && m.encounter === by.encounter).length;
    for (let i = 0; i < Math.min(count, 4 - helpers); i++) {
      for (let tries = 0; tries < 12; tries++) {
        const a = this.rnd() * 6.283, r = by.radius + 2.5 + this.rnd() * 3, x = by.position.x + Math.sin(a) * r, z = by.position.z + Math.cos(a) * r;
        if (!this.den.open(x, z, 0.8) || this.den.prey().some((h) => Math.hypot(h.position.x - x, h.position.z - z) < 4)) continue;
        this.spawn(kind, { x, z }, by.encounter);
        break;
      }
    }
  }

  /** Shows the host's monsters on a guest's device. */
  follow(raw: unknown[]): void {
    const seen = new Set<number>();
    for (const r of raw.slice(0, 40)) {
      if (!Array.isArray(r) || r.length < 13) continue;
      const [id, kind, x, y, z, facing, health, state, time, phase, shield, mark, cracked] = r as [number, MonsterKind, number, number, number, number, number, MonsterState, number, number, ReactionId | 0, ElementId | 0, number];
      if (![id, x, y, z, facing, health, time, phase].every(Number.isFinite) || !MONSTER_KINDS.includes(kind) || !MONSTER_STATES.includes(state)) continue;
      let m = this.list.find((q) => q.id === id);
      if (m && m.kind !== kind) { this.remove(m); m = undefined; }
      if (!m) { if (state === 'dead') continue; m = this.spawn(kind, { x, z }, '', id); m.puppet = true; m.health = health; m.goal = { x, y, z, facing }; Object.assign(m.position, { x, y, z }); m.facing = facing; }
      seen.add(id);
      m.goal = { x, y, z, facing };
      m.follow(health, state, time, phase, shield && shield in REACTIONS ? shield : null, mark || null, !!cracked);
    }
    for (const m of [...this.list]) if (m.puppet && !seen.has(m.id)) this.remove(m);
  }

  remove(m: Monster): void { this.away.get(m)?.(); this.away.delete(m); const i = this.list.indexOf(m); if (i >= 0) this.list.splice(i, 1); }
  clear(encounter?: string): void { for (const m of [...this.list]) if (encounter === undefined || m.encounter === encounter) this.remove(m); }
  of(encounter: string): Monster[] { return this.list.filter((m) => m.encounter === encounter && m.alive); }

  step(dt: number): void {
    for (const m of [...this.list]) {
      m.step(dt);
      if (m.state === 'dead' && m.time > DYING && !m.puppet) this.remove(m);
    }
    // Nobody stands inside anybody else.
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) {
      const a = this.list[i]!, b = this.list[j]!, dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, d = Math.hypot(dx, dz) || 0.01, over = a.radius + b.radius - d;
      if (over <= 0 || a.puppet || !a.alive || !b.alive) continue;
      const k = (over / d) * Math.min(1, dt * 8), share = a.def.heavy ? 1 : b.def.heavy ? 0 : 0.5;
      const bx = b.position.x + dx * k * share, bz = b.position.z + dz * k * share, ax = a.position.x - dx * k * (1 - share), az = a.position.z - dz * k * (1 - share);
      if (this.den.open(bx, bz, b.radius)) { b.position.x = bx; b.position.z = bz; }
      if (this.den.open(ax, az, a.radius)) { a.position.x = ax; a.position.z = az; }
    }
  }
}
