import type { ElementId, HeroId, Vec3 } from '../core/types';

export interface Hit {
  element: ElementId;
  hero: HeroId;
  from: Vec3;
  /** 1 at the centre of the burst, 0 at its edge. */
  strength: number;
  damage: number;
  /** How hard it pushes, in metres a second. */
  push?: number;
  /** Makes heavy monsters stumble. */
  heavy?: boolean;
  burst?: boolean;
}

/** Anything an attack or a burst can affect: a shrine, a monster, a crystal, a wall of vines. */
export interface Target {
  readonly position: Vec3;
  readonly radius: number;
  /** Whether heroes turn towards it when they attack. */
  readonly aim?: boolean;
  onHit(hit: Hit): void;
}

export const BURST_RADIUS = 5.5;
export const BURST_DAMAGE = 10;
export const BURST_COOLDOWN = 1.4;

export class Combat {
  /** Off on a device that only follows the partner's world: hits are shown, but the partner's device counts them. */
  live = true;
  /** How much a burst hurts. Levels set it higher than the first island, which has nothing to fight. */
  burstDamage = BURST_DAMAGE;
  private targets = new Set<Target>();

  add(target: Target): () => void {
    this.targets.add(target);
    return () => this.targets.delete(target);
  }

  get all(): Iterable<Target> { return this.targets; }

  /** Hits every target in range and returns how many there were. */
  burst(from: Vec3, element: ElementId, hero: HeroId, radius = BURST_RADIUS, power = 1): number {
    let count = 0;
    for (const target of [...this.targets]) {
      const p = target.position;
      const gap = Math.max(0, Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) - target.radius);
      if (gap > radius) continue;
      const strength = 1 - gap / radius;
      if (this.live) target.onHit({ element, hero, from: { ...from }, strength, damage: this.burstDamage * power * (0.5 + strength / 2), push: 6, heavy: true, burst: true });
      count++;
    }
    return count;
  }

  /** Targets in front, nearest first. `arc` is the angle to each side. */
  ahead(from: Vec3, yaw: number, range: number, arc: number, tall = 2.4): Target[] {
    const found: [number, Target][] = [];
    for (const t of this.targets) {
      const dx = t.position.x - from.x, dz = t.position.z - from.z, far = Math.hypot(dx, dz), gap = far - t.radius;
      if (gap > range || Math.abs(t.position.y - from.y) > tall + t.radius) continue;
      // Something wide is in front as soon as its edge is.
      const wide = far > 0.01 ? Math.asin(Math.min(1, t.radius / far)) : Math.PI;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)));
      if (gap > 0.4 && off - wide > arc) continue;
      found.push([gap, t]);
    }
    return found.sort((a, b) => a[0] - b[0]).map((f) => f[1]);
  }

  /** The way to turn for an attack: towards the closest thing worth hitting, and more so if it is already in front. */
  aim(from: Vec3, yaw: number, range: number): { yaw: number; target: Target } | null {
    let best: { yaw: number; target: Target } | null = null, low = Infinity;
    for (const t of this.targets) {
      if (!t.aim) continue;
      const dx = t.position.x - from.x, dz = t.position.z - from.z, gap = Math.hypot(dx, dz) - t.radius;
      if (gap > range || Math.abs(t.position.y - from.y) > 4) continue;
      const to = Math.atan2(dx, dz), off = Math.abs(Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw))), score = Math.max(0, gap) + off * 3;
      if (score < low) { low = score; best = { yaw: to, target: t }; }
    }
    return best;
  }
}
