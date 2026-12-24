import type { ElementId, HeroId, Vec3 } from './types';

export interface GameEvents {
  jump: { hero: HeroId; at: Vec3 };
  land: { hero: HeroId; at: Vec3 };
  switch: { hero: HeroId; element: ElementId; at: Vec3 };
  electro: object;
  /** Both double tapped, but stood too far apart. */
  tooFar: object;
  burst: { hero: HeroId; element: ElementId; at: Vec3 };
  fell: { hero: HeroId; into: 'lava' | 'water' | 'sea'; at: Vec3 };
  shrine: { element: ElementId; lit: number; total: number; at: Vec3 };
  gem: { gemId: string; hero: HeroId };
  monsterDefeated: { kind: string; at: Vec3; boss: boolean };
}

type Handler<T> = (event: T) => void;

/** Lets systems react to each other without knowing about each other. */
export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(name: K, handler: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(name);
    if (!set) this.handlers.set(name, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => set.delete(handler as Handler<never>);
  }

  emit<K extends keyof GameEvents>(name: K, event: GameEvents[K]): void {
    this.handlers.get(name)?.forEach((h) => (h as Handler<GameEvents[K]>)(event));
  }
}
