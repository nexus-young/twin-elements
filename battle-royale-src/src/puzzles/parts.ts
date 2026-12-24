import type RAPIER from '@dimforge/rapier3d-compat';
import type { Combat, Hit, Target } from '../combat/combat';
import { REACTIONS, type BlockKind, type ReactionId } from '../combat/reactions';
import type { ElementId, Vec3 } from '../core/types';
import type { LevelDef, PartDef } from '../levels/types';
import type { Land } from '../world/land';
import type { Physics } from '../world/physics';

/** What clears each kind of block when a hero touches or hits it, and how long that takes. Both as in the 2D game. */
export const CLEARED_BY: Partial<Record<BlockKind, ElementId>> = { vines: 'fire', ice: 'fire', rock: 'earth', flames: 'water' };
const CLEAR_TIME: Record<BlockKind, number> = { vines: 18 / 60, ice: 18 / 60, permafrost: 14 / 60, rock: 16 / 60, metal: 14 / 60, flames: 6 / 60 };
/** Plain ice freezes again after this long, unless someone stands in it. */
export const ICE_BACK = 330 / 60;
/** How long water frozen by Cryo stays walkable. */
export const FROZEN = 420 / 60;
/** Heroes wake things by touch from this far, besides hitting them. */
const TOUCH = 1.25;
const BLOCK_DEEP = 1.1, BLOCK_TALL = 9;

export interface Worker { id: number; position: Vec3; velocity: Vec3; element: ElementId; grounded: boolean; up: boolean }

/** One thing that can be worked, while it is in use. */
export interface Part {
  readonly index: number;
  readonly def: PartDef;
  /** Its foot on the ground. Lifts and movers keep their current place here. */
  readonly at: Vec3;
  readonly base: Vec3;
  /** Pressed, lit, awake, open, grown or still in the way. */
  on: boolean;
  /** Seconds left before it falls asleep, clears or freezes again. */
  left: number;
  /** 0 to 1, follows `on` smoothly. */
  k: number;
  moved: Vec3;
}
export type { PartDef };

const still = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const solidWhen: Partial<Record<PartDef['kind'], (p: Part) => boolean>> = { door: (p) => p.k < 0.6, bridge: (p) => p.k > 0.7, block: (p) => p.on && (p.def as { what: BlockKind }).what !== 'flames' };

/**
 * The puzzles of a level. Everything works through signals, as in the 2D game: plates, torches, crystals, coils
 * and mills give them, doors, bridges, lifts and chests wait for them.
 */
export class Parts {
  readonly list: Part[];
  /** Ice that Cryo has made on water. */
  readonly floes: { at: Vec3; left: number; collider: RAPIER.Collider }[] = [];
  /** Colliders that Dendro walks through. */
  readonly vines = new Set<number>();
  /** Signals from outside, such as beaten encounters. */
  readonly done = new Set<string>();
  /** Off on a device that follows the partner's world. */
  live = true;
  clock = 0;
  private colliders = new Map<Part, RAPIER.Collider>();
  private away: (() => void)[] = [];

  constructor(level: LevelDef, private land: Land, private physics: Physics, private combat: Combat, private changed: (p: Part) => void, private burn: (hero: number, p: Part) => void) {
    this.list = level.parts.map((def, index) => {
      const base = { x: def.x, y: land.level(def.x, def.z), z: def.z };
      if (def.kind !== 'bridge' && def.kind !== 'mover') base.y = land.height(def.x, def.z);
      if (def.kind === 'chest') base.y += def.up ?? 0;
      const p: Part = { index, def, base, at: { ...base }, on: def.kind === 'block', left: 0, k: def.kind === 'block' ? 1 : 0, moved: still() };
      this.build(p);
      return p;
    });
  }

  // ---------- Setting up ----------
  private build(p: Part): void {
    const { def, base } = p, { physics } = this, turn = 'turn' in def ? def.turn ?? 0 : 0;
    const box = (x: number, y: number, z: number, up = 0) => physics.box({ x: base.x, y: base.y + up, z: base.z }, { x, y, z }, turn);
    if (def.kind === 'door') this.colliders.set(p, box(def.w / 2, 5, 0.45, 4));
    if (def.kind === 'block') {
      const c = box(def.w / 2, BLOCK_TALL / 2, BLOCK_DEEP / 2, BLOCK_TALL / 2 - 1);
      this.colliders.set(p, c);
      if (def.what === 'vines') this.vines.add(c.handle);
      // Wide blocks can be hit anywhere along their length.
      for (let i = 0, n = Math.max(1, Math.round(def.w / 1.8)); i < n; i++) { const off = ((i + 0.5) / n - 0.5) * def.w; this.target(p, { x: base.x + Math.cos(turn) * off, y: base.y + 1, z: base.z - Math.sin(turn) * off }, 0.95); }
    }
    if (def.kind === 'bridge') this.colliders.set(p, box(def.w / 2, 0.15, def.long / 2, -0.13));
    if (def.kind === 'lift') this.colliders.set(p, box(def.w / 2, 0.2, def.w / 2, -0.1));
    if (def.kind === 'mover') this.colliders.set(p, box(def.w / 2, 0.2, def.w / 2, -0.18));
    if (def.kind === 'ledge') { box(def.w / 2, def.up / 2, def.w / 2, def.up / 2); }
    if (def.kind === 'crystal') { physics.pillar({ ...base, y: base.y + 0.6 }, 0.7, 0.5); this.target(p, { ...base, y: base.y + 1.2 }, 0.7); }
    if (def.kind === 'torch') { physics.pillar({ ...base, y: base.y + 0.6 }, 0.7, 0.32); this.target(p, { ...base, y: base.y + 1.2 }, 0.6); }
    if (def.kind === 'coil') { physics.pillar({ ...base, y: base.y + 0.7 }, 0.8, 0.5); this.target(p, { ...base, y: base.y + 1.2 }, 0.7); }
    if (def.kind === 'mill') { physics.pillar({ ...base, y: base.y + 1.2 }, 1.3, 0.35); this.target(p, { ...base, y: base.y + 1.6 }, 1.1); }
    if (def.kind === 'sprout') this.target(p, { ...base, y: base.y + 0.6 }, 0.7);
    if (def.kind === 'chest') physics.box({ ...base, y: base.y + 0.4 }, { x: 0.6, y: 0.4, z: 0.45 });
    if (def.kind === 'camp') physics.pillar({ x: base.x, y: base.y + 1, z: base.z }, 1, 0.2);
    this.solid(p);
  }

  private target(p: Part, position: Vec3, radius: number): void {
    const target: Target = { position, radius, onHit: (hit: Hit) => this.hit(p, hit.element) };
    this.away.push(this.combat.add(target));
  }

  private solid(p: Part): void {
    const want = solidWhen[p.def.kind]?.(p), c = this.colliders.get(p);
    if (want !== undefined && c && c.isEnabled() !== want) c.setEnabled(want);
  }

  // ---------- Signals ----------
  active(id: string): boolean {
    if (this.done.has(id)) return true;
    let every = false;
    for (const p of this.list) {
      if (!('id' in p.def) || p.def.id !== id) continue;
      if (p.def.kind === 'plate' || p.def.kind === 'mill') { if (p.on) return true; }
      else { if (!p.on) return false; every = true; }
    }
    return every;
  }
  ready(needs: readonly string[] = []): boolean { return needs.every((id) => this.active(id)); }

  /** Whether something that stays open already depends on this signal, so that its crystals may stay awake. */
  private kept(id: string): boolean { return this.list.some((p) => p.on && 'needs' in p.def && p.def.needs?.includes(id) && this.stays(p)); }
  private stays(p: Part): boolean { return p.def.kind === 'chest' || p.def.kind === 'bridge' || (p.def.kind === 'door' && p.def.stay !== false); }

  private set(p: Part, on: boolean): void { if (p.on === on) return; p.on = on; this.changed(p); }

  // ---------- Elements ----------
  hit(p: Part, by: ElementId): void {
    const { def } = p;
    if (!this.live) return;
    if (def.kind === 'torch' && by === 'fire') this.set(p, true);
    if (def.kind === 'crystal' && by === def.element) this.wake(p, def.hold ?? 0);
    if (def.kind === 'coil' && by === 'electro') this.wake(p, def.hold ?? 0);
    if (def.kind === 'mill' && by === 'air') this.wake(p, def.hold);
    if (def.kind === 'sprout' && by === def.element) this.set(p, true);
    if (def.kind === 'block' && CLEARED_BY[def.what] === by) this.clear(p, def.what);
  }
  private wake(p: Part, hold: number): void { p.left = hold; this.set(p, true); }
  private clear(p: Part, what: BlockKind): void { if (p.on && !p.left) p.left = CLEAR_TIME[what]; }

  react(id: ReactionId, at: Vec3): void {
    if (!this.live) return;
    const r = REACTIONS[id];
    for (const p of this.list) {
      const wide = 'w' in p.def ? p.def.w / 2 : 0;
      if (Math.max(0, Math.hypot(p.at.x - at.x, p.at.z - at.z) - wide) > r.radius || Math.abs(p.at.y - at.y) > 7) continue;
      if (r.lightsTorches && p.def.kind === 'torch') this.set(p, true);
      if (r.chargesCoils && p.def.kind === 'coil') this.wake(p, p.def.hold ?? 0);
      if (p.def.kind === 'block' && r.clears?.includes(p.def.what)) this.clear(p, p.def.what);
    }
  }

  // ---------- Every step ----------
  step(dt: number, heroes: readonly Worker[]): void {
    this.clock += dt;
    const up = heroes.filter((h) => h.up);
    for (const p of this.list) {
      const { def } = p;
      p.moved = still();
      if (this.live) this.work(p, dt, up);
      const speed = def.kind === 'door' ? 1.6 : def.kind === 'bridge' ? 1.4 : def.kind === 'lift' ? 2.2 / def.rise : 5;
      p.k += Math.max(-speed * dt, Math.min(speed * dt, +p.on - p.k));
      if (def.kind === 'lift') this.move(p, { x: p.base.x, y: p.base.y + def.rise * p.k, z: p.base.z }, -0.1);
      if (def.kind === 'mover') {
        // Waits three quarters of a second at each end, as in the 2D game.
        const full = def.seconds + 0.75, t = this.clock % (full * 2), go = Math.min(1, (t % full) / def.seconds), k = t < full ? go : 1 - go, s = k * k * (3 - 2 * k);
        this.move(p, { x: p.base.x + (def.to.x - def.x) * s, y: p.base.y, z: p.base.z + (def.to.z - def.z) * s }, -0.18);
      }
      if (def.kind === 'block' && def.what === 'flames' && p.on) for (const h of up) if (h.element !== 'fire' && h.element !== 'water' && this.within(p, h.position, 0)) this.burn(h.id, p);
      this.solid(p);
    }
    this.freeze(dt, up);
  }

  private work(p: Part, dt: number, up: readonly Worker[]): void {
    const { def } = p, near = (h: Worker, r: number, tall = 1.6) => Math.hypot(h.position.x - p.at.x, h.position.z - p.at.z) < r && Math.abs(h.position.y - p.at.y) < tall;
    const touched = (el: ElementId, r = TOUCH) => up.some((h) => h.element === el && near(h, r));
    switch (def.kind) {
      case 'plate': this.set(p, up.some((h) => h.grounded && near(h, 1.15, 0.6) && (!def.heavy || h.element === 'earth'))); break;
      case 'torch': if (!p.on && touched('fire')) this.set(p, true); break;
      case 'coil': if (touched('electro', TOUCH + 0.2)) this.wake(p, def.hold ?? 0); this.tire(p, dt, def.id, def.hold); break;
      case 'crystal': this.tire(p, dt, def.id, def.hold); break;
      case 'mill': if (touched('air', TOUCH + 0.2)) this.wake(p, def.hold); this.tire(p, dt, def.id, def.hold); break;
      case 'sprout': if (!p.on && touched(def.element)) this.set(p, true); break;
      case 'door': case 'bridge': if (this.ready(def.needs)) this.set(p, true); else if (!this.stays(p) && p.on && !up.some((h) => this.within(p, h.position, 0.5))) this.set(p, false); break;
      case 'lift': this.set(p, this.ready(def.needs)); break;
      case 'chest': if (!p.on && this.ready(def.needs) && up.some((h) => near(h, 1.7))) this.set(p, true); break;
      case 'camp': if (!p.on && up.some((h) => near(h, 4.5, 3))) this.set(p, true); break;
      case 'block': {
        if (p.on) {
          const by = CLEARED_BY[def.what];
          if (by && !p.left && up.some((h) => h.element === by && this.within(p, h.position, 0.45))) this.clear(p, def.what);
          if (p.left > 0 && (p.left -= dt) <= 0) { p.left = def.what === 'ice' ? ICE_BACK : 0; this.set(p, false); }
        } else if (p.left > 0 && (p.left -= dt) <= 0) {
          if (up.some((h) => this.within(p, h.position, 0.6))) p.left = 0.3;
          else { p.left = 0; this.set(p, true); }
        }
        break;
      }
      default:
    }
  }

  private tire(p: Part, dt: number, id: string, hold?: number): void {
    if (!hold || !p.on || this.kept(id)) return;
    p.left -= dt;
    if (p.left <= 0) this.set(p, false);
  }

  /** Whether a spot is inside a door, a bridge or a block, with some room around it. */
  within(p: Part, at: Vec3, room: number): boolean {
    const d = p.def, turn = 'turn' in d ? d.turn ?? 0 : 0, w = 'w' in d ? d.w / 2 : 0.5, long = d.kind === 'bridge' ? d.long / 2 : d.kind === 'block' ? BLOCK_DEEP / 2 : d.kind === 'door' ? 0.45 : w;
    const dx = at.x - p.at.x, dz = at.z - p.at.z, a = dx * Math.cos(turn) - dz * Math.sin(turn), b = dx * Math.sin(turn) + dz * Math.cos(turn);
    return Math.abs(a) < w + room && Math.abs(b) < long + room && Math.abs(at.y - p.at.y) < 5;
  }

  private move(p: Part, to: Vec3, below: number): void {
    p.moved = { x: to.x - p.at.x, y: to.y - p.at.y, z: to.z - p.at.z };
    Object.assign(p.at, to);
    this.colliders.get(p)?.setTranslation({ x: to.x, y: to.y + below, z: to.z });
  }

  /** How far the platform under these feet has just moved. */
  carry(feet: Vec3): Vec3 | null {
    for (const p of this.list) {
      if (p.def.kind !== 'lift' && p.def.kind !== 'mover') continue;
      const top = p.at.y + (p.def.kind === 'lift' ? 0.1 : 0.02), half = p.def.w / 2 + 0.2;
      if (Math.abs(feet.x - p.at.x) < half && Math.abs(feet.z - p.at.z) < half && Math.abs(feet.y - (top - p.moved.y)) < 0.3) return p.moved;
    }
    return null;
  }

  /** Whether monsters and shots can pass here. */
  open(x: number, z: number, r: number): boolean {
    for (const p of this.list) {
      const k = p.def.kind;
      if (k === 'door' ? p.k < 0.6 : k === 'block' ? p.on : k === 'ledge') { if (this.within(p, { x, y: p.at.y, z }, r)) return false; }
      else if ((k === 'crystal' || k === 'torch' || k === 'coil' || k === 'mill' || k === 'chest') && Math.hypot(p.at.x - x, p.at.z - z) < 0.5 + r) return false;
    }
    return true;
  }

  // ---------- Cryo on water ----------
  private freeze(dt: number, up: readonly Worker[]): void {
    for (const h of up) {
      const x = h.position.x + h.velocity.x * 0.16, z = h.position.z + h.velocity.z * 0.16, river = this.land.riverAt(x, z);
      if (h.element === 'fire') for (const f of this.floes) if (Math.hypot(f.at.x - h.position.x, f.at.z - h.position.z) < 1.6 && Math.abs(f.at.y - h.position.y) < 1) f.left = Math.min(f.left, 18 / 60);
      if (h.element !== 'cryo' || river?.kind !== 'water') continue;
      const y = this.land.surface(river) + 0.04;
      if (Math.abs(h.position.y - y) > 0.9) continue;
      let covered = false;
      for (const f of this.floes) { const d = Math.hypot(f.at.x - x, f.at.z - z); if (d < 1.5) f.left = FROZEN; covered ||= d < 0.7; }
      if (!covered && this.floes.length < 40) this.floes.push({ at: { x, y, z }, left: FROZEN, collider: this.physics.pillar({ x, y: y - 0.16, z }, 0.15, 1.6) });
    }
    for (let i = this.floes.length - 1; i >= 0; i--) { const f = this.floes[i]!; f.left -= dt; if (f.left <= 0) { this.physics.world.removeCollider(f.collider, false); this.floes.splice(i, 1); } }
  }

  /**
   * What a follower can do for its leader: stand on the other plate of a pair, or wake the other crystal.
   * Only once the leader has begun, so that it never plays the puzzle by itself.
   */
  errand(leader: Vec3, forms: readonly ElementId[]): { at: Vec3; near: number; element: ElementId | null; hit: boolean } | null {
    for (const door of this.list) {
      if (door.on || !('needs' in door.def) || !door.def.needs) continue;
      const { needs } = door.def, plates = this.list.filter((q) => q.def.kind === 'plate' && needs.includes(q.def.id));
      const mine = plates.length > 1 && plates.find((q) => Math.hypot(q.at.x - leader.x, q.at.z - leader.z) < 1.6 && Math.abs(q.at.y - leader.y) < 1);
      // The leader stands on one: the follower takes the other, as Earth if it is a heavy one.
      const other = mine && plates.find((q) => q !== mine && (!(q.def as { heavy?: boolean }).heavy || forms.includes('earth')));
      if (other) return { at: other.at, near: 0.35, element: (other.def as { heavy?: boolean }).heavy ? 'earth' : null, hit: false };
      const group = this.list.filter((q) => q.def.kind === 'crystal' && needs.includes(q.def.id));
      if (!group.some((q) => q.on)) continue;
      for (const q of group) if (!q.on && q.def.kind === 'crystal' && forms.includes(q.def.element) && Math.hypot(q.at.x - leader.x, q.at.z - leader.z) < 24) return { at: q.at, near: 2.4, element: q.def.element, hit: true };
    }
    return null;
  }

  // ---------- For the other device ----------
  get bits(): string { return this.list.map((p) => +p.on).join(''); }
  follow(bits: string, clock: number): void {
    if (bits.length !== this.list.length) return;
    this.list.forEach((p, i) => this.set(p, bits[i] === '1'));
    // A platform's place comes from this clock alone.
    if (Math.abs(clock - this.clock) > 0.25) this.clock = clock; else this.clock += (clock - this.clock) * 0.1;
  }

}
