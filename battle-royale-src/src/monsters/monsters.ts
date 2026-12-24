import type { Combat, Hit, Target } from '../combat/combat';
import type { EventBus } from '../core/events';
import type { ElementId, GameSystem, Vec3 } from '../core/types';

// The groundwork for monsters and bosses. The first island has none yet:
// describe one with a MonsterDef and call spawn() to add it.

export interface MonsterDef {
  kind: string;
  element: ElementId;
  health: number;
  radius: number;
  speed: number;
  /** Damage multiplier for each element, 1 when left out. */
  takes?: Partial<Record<ElementId, number>>;
  /** A bigger monster that changes behaviour as its health drops. */
  boss?: { phases: readonly BossPhase[] };
}

export interface BossPhase {
  /** The phase starts when health falls to this share, from 1 down to 0. */
  below: number;
  speed: number;
}

export class Monster implements Target {
  health: number;

  constructor(readonly def: MonsterDef, readonly position: Vec3, private onDefeat: (m: Monster) => void) {
    this.health = def.health;
  }

  get radius(): number { return this.def.radius; }

  get phase(): number {
    const share = this.health / this.def.health;
    return this.def.boss?.phases.findLastIndex((p) => share <= p.below) ?? -1;
  }

  get speed(): number { return this.def.boss?.phases[this.phase]?.speed ?? this.def.speed; }

  onHit(hit: Hit): void {
    if (this.health <= 0) return;
    this.health = Math.max(0, this.health - hit.damage * (this.def.takes?.[hit.element] ?? 1));
    if (this.health === 0) this.onDefeat(this);
  }
}

export class Monsters implements GameSystem {
  readonly alive = new Map<Monster, () => void>();

  constructor(private combat: Combat, private events: EventBus, private heroes: () => readonly Vec3[]) {}

  spawn(def: MonsterDef, at: Vec3): Monster {
    const monster = new Monster(def, { ...at }, (m) => {
      this.alive.get(m)?.();
      this.alive.delete(m);
      this.events.emit('monsterDefeated', { kind: def.kind, at: { ...m.position }, boss: !!def.boss });
    });
    this.alive.set(monster, this.combat.add(monster));
    return monster;
  }

  /** The default behaviour: walk towards the nearest hero. */
  step(dt: number): void {
    if (!this.alive.size) return;
    const heroes = this.heroes();
    for (const m of this.alive.keys()) {
      let best: Vec3 | null = null, gap = Infinity;
      for (const h of heroes) {
        const d = Math.hypot(h.x - m.position.x, h.z - m.position.z);
        if (d < gap) { gap = d; best = h; }
      }
      if (!best || gap < m.radius + 0.6) continue;
      const k = (m.speed * dt) / gap;
      m.position.x += (best.x - m.position.x) * k;
      m.position.z += (best.z - m.position.z) * k;
    }
  }
}
