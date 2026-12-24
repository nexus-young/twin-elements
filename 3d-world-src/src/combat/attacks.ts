import type { ElementId, HeroId, Vec3 } from '../core/types';
import type { Combat, Target } from './combat';

export interface Attack {
  /** Fire Boy's forms strike close by and hard. Water Girl's reach far and hold monsters off. */
  style: 'sweep' | 'bolt' | 'chain';
  range: number;
  /** For a sweep: the angle to each side. */
  arc: number;
  damage: number;
  /** Seconds before the next one. */
  rest: number;
  push: number;
  heavy?: boolean;
  /** For a bolt: metres a second. */
  speed?: number;
  /** Flies on through what it hits. */
  pierce?: boolean;
}

export const ATTACKS: Record<ElementId, Attack> = {
  fire: { style: 'sweep', range: 3.6, arc: 0.95, damage: 13, rest: 0.4, push: 2 },
  earth: { style: 'sweep', range: 3.1, arc: 1.3, damage: 21, rest: 0.72, push: 6, heavy: true },
  dendro: { style: 'sweep', range: 5.8, arc: 0.4, damage: 12, rest: 0.46, push: 0 },
  water: { style: 'bolt', range: 13, arc: 0, damage: 10, rest: 0.4, push: 1.5, speed: 18 },
  air: { style: 'bolt', range: 9, arc: 0, damage: 7, rest: 0.42, push: 8, speed: 21, pierce: true },
  cryo: { style: 'bolt', range: 10.5, arc: 0, damage: 9, rest: 0.48, push: 0, speed: 16 },
  electro: { style: 'chain', range: 8, arc: 1.1, damage: 12, rest: 0.4, push: 1 },
};
/** Every third blow in a row is a bigger one, once that is unlocked. */
export const FINISHER = 1.9;

export interface Bolt { id: number; hero: HeroId; element: ElementId; at: Vec3; vx: number; vz: number; left: number; damage: number; hit: Set<Target>; big: boolean }

/** The heroes' attacks: sweeps land at once, bolts fly. */
export class HeroAttacks {
  readonly bolts: Bolt[] = [];
  private next = 1;

  constructor(private combat: Combat, private height: (x: number, z: number) => number, private blocked: (x: number, z: number) => boolean) {}

  /** Makes one attack from the chest of a hero. */
  strike(hero: HeroId, element: ElementId, feet: Vec3, yaw: number, power: number, big: boolean): void {
    const a = ATTACKS[element], from = { x: feet.x, y: feet.y + 0.8, z: feet.z }, damage = a.damage * power * (big ? FINISHER : 1);
    if (a.style === 'bolt') {
      this.bolts.push({ id: this.next++, hero, element, at: { x: from.x + Math.sin(yaw) * 0.5, y: from.y, z: from.z + Math.cos(yaw) * 0.5 }, vx: Math.sin(yaw) * a.speed!, vz: Math.cos(yaw) * a.speed!, left: a.range / a.speed!, damage, hit: new Set(), big });
      return;
    }
    let list = this.combat.ahead(from, yaw, a.range * (big ? 1.2 : 1), a.arc);
    if (a.style === 'chain') list = list.filter((t) => t.aim).slice(0, 3).concat(list.filter((t) => !t.aim));
    if (this.combat.live) for (const t of list) t.onHit({ element, hero, from, strength: 1, damage, push: a.push * (big ? 1.5 : 1), heavy: a.heavy || big });
  }

  step(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!, a = ATTACKS[b.element];
      b.left -= dt; b.at.x += b.vx * dt; b.at.z += b.vz * dt;
      const ground = this.height(b.at.x, b.at.z) + 0.75;
      b.at.y += (Math.max(ground, b.at.y - 1.5 * dt) - b.at.y) * Math.min(1, dt * 12); // rides over bumps
      let gone = b.left <= 0;
      for (const t of this.combat.all) {
        if (b.hit.has(t) || Math.hypot(t.position.x - b.at.x, t.position.z - b.at.z) > t.radius + (b.big ? 0.8 : 0.45) || Math.abs(t.position.y - b.at.y) > t.radius + 1.6) continue;
        b.hit.add(t);
        if (this.combat.live) t.onHit({ element: b.element, hero: b.hero, from: { x: b.at.x - b.vx * 0.05, y: b.at.y, z: b.at.z - b.vz * 0.05 }, strength: 1, damage: b.damage, push: a.push, heavy: b.big });
        if (!a.pierce) { gone = true; break; }
      }
      if (gone || this.blocked(b.at.x, b.at.z)) this.bolts.splice(i, 1);
    }
  }
}
