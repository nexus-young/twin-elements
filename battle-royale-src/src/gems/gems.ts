import type { EventBus } from '../core/events';
import type { GameSystem, HeroId, Vec3 } from '../core/types';

// The groundwork for gems. The first island places none yet: list them in the
// island's `gems` and they are picked up, announced and saved.

export interface GemDef { id: string; at: Vec3 }

export class Gems implements GameSystem {
  readonly left = new Map<string, GemDef>();

  constructor(defs: readonly GemDef[], found: ReadonlySet<string>, private events: EventBus, private heroes: () => readonly Vec3[]) {
    for (const def of defs) if (!found.has(def.id)) this.left.set(def.id, def);
  }

  step(): void {
    if (!this.left.size) return;
    this.heroes().forEach((h, i) => {
      for (const gem of this.left.values()) {
        if (Math.hypot(h.x - gem.at.x, h.y - gem.at.y, h.z - gem.at.z) > 1.3) continue;
        this.left.delete(gem.id);
        this.events.emit('gem', { gemId: gem.id, hero: i as HeroId });
      }
    });
  }
}
