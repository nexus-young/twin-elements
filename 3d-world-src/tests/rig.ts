import { boonsOf, freshProgress, type Boons } from '../src/adventure/upgrades';
import { idle, type Intent } from '../src/controls/intent';
import { EventBus, type GameEvents } from '../src/core/events';
import { Sim, type Mode } from '../src/core/sim';
import { HERO_ELEMENTS, type ElementId, type HeroId } from '../src/core/types';
import type { LevelDef } from '../src/levels/types';
import { sevenShrines } from '../src/world/islands/sevenShrines';
import type { IslandDef } from '../src/world/islands/types';
import { createPhysics, STEP } from '../src/world/physics';
import { buildScenery } from '../src/world/scenery';

/** A flat clearing with nothing in it, to try one thing at a time. */
export const field = (extra: Partial<LevelDef> = {}): LevelDef => ({
  id: 'forest', name: 'Field', about: '', theme: 'forest', seed: 1, start: { x: 0, z: 0, yaw: 0 }, areas: { a: { x: 0, z: 0, r: 40, h: 0 } }, paths: [], rivers: [], parts: [], encounters: [], gems: [],
  objectives: [{ text: 'Go', needs: ['never'], at: { x: 0, z: 0 } }], exit: { x: 0, z: 38 }, reward: { id: 'finisher', name: '', about: '' }, ...extra,
});

export interface Rig { sim: Sim; events: EventBus; log: { [K in keyof GameEvents]?: GameEvents[K][] }; run(seconds: number, a?: Partial<Intent>, b?: Partial<Intent>): void; put(hero: HeroId, x: number, z: number, element?: ElementId): void; tapTo(hero: HeroId, element: ElementId): void }

interface More { boons?: Boons; hero?: HeroId; host?: boolean; seed?: number }
/** Scenery paints small pictures. The tests only need its shapes, so painting does nothing here. */
const noPaint = (): void => { const any: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), set: () => true, apply: () => any }); (globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => any }) }; };

/** The island with its real scenery and the pillar challenge. */
export const islandRig = (mode: Mode = 'split', more: More = {}): Promise<Rig> => {
  noPaint();
  return rig({ island: sevenShrines }, mode, more);
};

export async function rig(where: LevelDef | { island: IslandDef }, mode: Mode = 'split', more: More = {}): Promise<Rig> {
  const events = new EventBus(), log: Rig['log'] = {}, emit = events.emit.bind(events);
  events.emit = (name, event) => { ((log[name] ??= []) as unknown[]).push(event); emit(name, event); };
  const physics = await createPhysics(), place = 'island' in where ? where : { level: where };
  if ('island' in place) { buildScenery(place.island, physics); physics.world.step(); }
  const sim = new Sim({ physics, events, mode, place, seed: more.seed ?? 5, boons: more.boons ?? boonsOf(freshProgress()), hero: more.hero, host: more.host });
  const rig: Rig = {
    sim, events, log,
    run(seconds, a = {}, b = {}) { for (let t = 0; t < seconds - 1e-9; t += STEP) sim.step([{ ...idle(), ...a }, { ...idle(), ...b }], [0, 0]); },
    put(hero, x, z, element) { const h = sim.heroes[hero]; h.moveTo({ x, y: sim.adventure.height(x, z), z }); Object.assign(h.safe, h.position); if (element) h.setElement(element); },
    /** Taps the element button until the hero has this form, slowly enough never to be a double tap. */
    tapTo(hero, element) {
      if (!HERO_ELEMENTS[hero].includes(element)) throw new Error(element);
      while (sim.heroes[hero].element !== element) { rig.run(STEP, hero ? {} : { switchElement: true }, hero ? { switchElement: true } : {}); if (sim.heroes[hero].element !== element) rig.run(0.42); }
    },
  };
  return rig;
}
