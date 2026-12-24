import type { ElementId, HeroId, Vec3 } from '../core/types';

export interface Hit {
  element: ElementId;
  hero: HeroId;
  from: Vec3;
  /** 1 at the centre of the burst, 0 at its edge. */
  strength: number;
  damage: number;
}

/** Anything a burst can affect: a shrine now, monsters and bosses later. */
export interface Target {
  readonly position: Vec3;
  readonly radius: number;
  onHit(hit: Hit): void;
}

export const BURST_RADIUS = 5.5;
export const BURST_DAMAGE = 10;
export const BURST_COOLDOWN = 1.4;

export class Combat {
  private targets = new Set<Target>();

  add(target: Target): () => void {
    this.targets.add(target);
    return () => this.targets.delete(target);
  }

  /** Hits every target in range and returns how many there were. */
  burst(from: Vec3, element: ElementId, hero: HeroId, radius = BURST_RADIUS): number {
    let count = 0;
    for (const target of [...this.targets]) {
      const p = target.position;
      const gap = Math.max(0, Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) - target.radius);
      if (gap > radius) continue;
      const strength = 1 - gap / radius;
      target.onHit({ element, hero, from: { ...from }, strength, damage: BURST_DAMAGE * (0.5 + strength / 2) });
      count++;
    }
    return count;
  }
}
