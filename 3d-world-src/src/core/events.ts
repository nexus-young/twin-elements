import type { Danger } from '../combat/dangers';
import type { ReactionId } from '../combat/reactions';
import type { LevelGem } from '../levels/types';
import type { MonsterKind } from '../monsters/kinds';
import type { Part } from '../puzzles/parts';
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
  /** A pillar was woken. It sinks here and comes up somewhere else. */
  shrine: { element: ElementId; by: HeroId; at: Vec3 };
  /** A pillar has come up again. */
  pillar: { element: ElementId; at: Vec3 };
  /** Slimes begin to join the pillar challenge. */
  slimes: object;
  /** One of the last seconds of the challenge. */
  tick: { left: number };
  runOver: { points: [number, number]; winner: HeroId | null };
  // ---------- Levels ----------
  attack: { hero: HeroId; element: ElementId; at: Vec3; yaw: number; big: boolean };
  hurt: { hero: HeroId; damage: number; at: Vec3 };
  felled: { hero: HeroId; at: Vec3 };
  rose: { hero: HeroId; at: Vec3 };
  /** A hero was knocked out and it cost a shared heart. */
  heart: { hero: HeroId | null; left: number };
  /** The last heart is gone. */
  lost: object;
  /** A little health from Water Girl's attacks. */
  mended: { hero: HeroId; at: Vec3 };
  healed: { hero: HeroId; at: Vec3 };
  blocked: { hero: HeroId; at: Vec3 };
  danger: { danger: Danger };
  /** `pair` holds the two elements that met. */
  reaction: { id: ReactionId; at: Vec3; pair: readonly [ElementId, ElementId]; together: boolean };
  monsterHurt: { at: Vec3; damage: number; element: ElementId; weak: boolean; boss: boolean };
  monsterDefeated: { kind: MonsterKind; at: Vec3; boss: boolean; element: ElementId; gems: number };
  bossShield: { name: string; needs: ReactionId | null; at: Vec3 };
  part: { part: Part };
  found: { gem: LevelGem; at: Vec3; element: ElementId | null };
  fight: { id: string; wave: number; waves: number; boss: boolean };
  fightWon: { id: string; boss: boolean; at: Vec3 };
  regroup: object;
  objective: { text: string | null };
  won: object;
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

  /** A view of this bus whose listeners can all be taken off at once, for things that last one level. */
  scope(): { events: EventBus; end(): void } {
    const all: (() => void)[] = [], events = new EventBus();
    events.on = (name, handler) => { const off = this.on(name, handler); all.push(off); return off; };
    events.emit = (name, event) => this.emit(name, event);
    return { events, end: () => all.forEach((off) => off()) };
  }

  emit<K extends keyof GameEvents>(name: K, event: GameEvents[K]): void {
    this.handlers.get(name)?.forEach((h) => (h as Handler<GameEvents[K]>)(event));
  }
}
