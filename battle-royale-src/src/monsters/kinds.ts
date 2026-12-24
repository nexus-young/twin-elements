import type { ReactionId } from '../combat/reactions';
import type { ElementId } from '../core/types';

/** One thing a monster can do. Every pattern shows where it will land for `warn` seconds first. */
export interface Pattern {
  /**
   * leap: jumps to where the hero stood. dash: rushes along a strip. slam: hits all around itself.
   * shots: throws bolts in a fan, or in a full circle. rain: circles on and around the heroes. roots: strips towards the heroes.
   * wave: a ring that spreads and must be jumped. pools: burning circles that stay. summon: calls helpers.
   */
  do: 'leap' | 'dash' | 'slam' | 'shots' | 'rain' | 'roots' | 'wave' | 'pools' | 'summon';
  warn: number;
  damage: number;
  /** Used when the nearest hero is this far away. */
  from: number;
  to: number;
  /** Seconds of rest afterwards, the moment to strike back. */
  rest: number;
  size?: number;
  reach?: number;
  speed?: number;
  count?: number;
  /** Repeats, for rain and waves, with this many seconds between them. */
  times?: number;
  gap?: number;
  /** The angle a fan of shots covers. A full circle leaves gaps to slip through. */
  fan?: number;
  calls?: MonsterKind;
}

export interface Phase {
  /** Starts when health falls to this share. */
  below: number;
  speed: number;
  patterns: readonly Pattern[];
  /** A shield that only this reaction breaks. The heroes make it together, near the boss. */
  shield?: ReactionId;
}

export interface MonsterDef {
  name: string;
  element: ElementId;
  health: number;
  radius: number;
  height: number;
  speed: number;
  /** How far it notices heroes. */
  sight: number;
  patterns: readonly Pattern[];
  /** Tries to stay this far from heroes: ranged monsters, and those that back off after a blow. */
  keep?: number;
  /** Share of damage that gets through until its armour cracks. */
  armour?: number;
  /** Too heavy to be pushed or dazed by light blows. */
  heavy?: boolean;
  gems: number;
  look: 'slime' | 'sprite' | 'golem' | 'wisp' | 'oak' | 'prism' | 'ember';
  phases?: readonly Phase[];
}

const slime = (name: string, element: ElementId): MonsterDef => ({
  name, element, health: 78, radius: 0.62, height: 1, speed: 2.6, sight: 13, gems: 1, look: 'slime',
  patterns: [{ do: 'leap', warn: 0.75, damage: 14, from: 0, to: 5.5, rest: 1.3, size: 1.25 }],
});
const sprite = (name: string, element: ElementId): MonsterDef => ({
  name, element, health: 88, radius: 0.55, height: 1.3, speed: 4.6, sight: 15, gems: 1, look: 'sprite', keep: 5.5,
  patterns: [{ do: 'dash', warn: 0.65, damage: 15, from: 0, to: 7, rest: 1.5, size: 0.75, reach: 7, speed: 17 }],
});
const golem = (name: string, element: ElementId): MonsterDef => ({
  name, element, health: 230, radius: 1.1, height: 2.3, speed: 1.6, sight: 14, gems: 3, look: 'golem', armour: 0.35, heavy: true,
  patterns: [
    { do: 'slam', warn: 1.1, damage: 24, from: 0, to: 3.6, rest: 2, size: 3.6 },
    { do: 'roots', warn: 1.1, damage: 18, from: 3.6, to: 9, rest: 1.8, size: 0.8, reach: 9, count: 1 },
  ],
});
const wisp = (name: string, element: ElementId): MonsterDef => ({
  name, element, health: 64, radius: 0.55, height: 1.7, speed: 3, sight: 17, gems: 2, look: 'wisp', keep: 9,
  patterns: [{ do: 'shots', warn: 0.9, damage: 13, from: 0, to: 15, rest: 1.6, size: 0.4, reach: 17, speed: 8.5, count: 1 }],
});

export const MONSTERS = {
  leafSlime: slime('Leaf slime', 'dendro'),
  fireSlime: slime('Fire slime', 'fire'),
  waterSlime: slime('Water slime', 'water'),
  frostSlime: slime('Frost slime', 'cryo'),
  mossling: sprite('Mossling', 'dendro'),
  snowling: sprite('Snowling', 'cryo'),
  cinderling: sprite('Cinderling', 'fire'),
  golem: golem('Crystal golem', 'earth'),
  magmaGolem: golem('Magma golem', 'fire'),
  leafWisp: wisp('Leaf wisp', 'dendro'),
  frostWisp: wisp('Frost wisp', 'cryo'),
  stormWisp: wisp('Storm wisp', 'electro'),
  emberWisp: wisp('Ember wisp', 'fire'),

  oak: {
    name: 'Elder Oakheart', element: 'dendro', health: 1900, radius: 1.9, height: 4.4, speed: 1.4, sight: 40, gems: 12, look: 'oak', heavy: true, patterns: [],
    phases: [
      { below: 1, speed: 1.4, patterns: [
        { do: 'roots', warn: 1.15, damage: 18, from: 0, to: 40, rest: 1.7, size: 0.9, reach: 18, count: 3, fan: 0.9 },
        { do: 'slam', warn: 1.2, damage: 24, from: 0, to: 5, rest: 2, size: 5 },
        { do: 'rain', warn: 1.2, damage: 16, from: 5, to: 40, rest: 1.8, size: 1.9, count: 3, times: 2, gap: 0.8 },
      ] },
      { below: 0.6, speed: 1.8, shield: 'Swirl', patterns: [
        { do: 'wave', warn: 1.1, damage: 18, from: 0, to: 40, rest: 1.8, size: 0.5, reach: 16, speed: 8, times: 1 },
        { do: 'roots', warn: 1, damage: 18, from: 0, to: 40, rest: 1.5, size: 0.9, reach: 18, count: 5, fan: 1.5 },
        { do: 'summon', warn: 1, damage: 0, from: 0, to: 40, rest: 1.6, count: 2, calls: 'leafSlime' },
        { do: 'rain', warn: 1.1, damage: 16, from: 0, to: 40, rest: 1.6, size: 1.9, count: 4, times: 2, gap: 0.8 },
      ] },
      { below: 0.28, speed: 2.1, shield: 'Vaporize', patterns: [
        { do: 'wave', warn: 1, damage: 18, from: 0, to: 40, rest: 1.6, size: 0.5, reach: 16, speed: 8.5, times: 2, gap: 1.3 },
        { do: 'roots', warn: 0.95, damage: 18, from: 0, to: 40, rest: 1.4, size: 0.9, reach: 18, count: 6, fan: 6.28 },
        { do: 'slam', warn: 1.1, damage: 24, from: 0, to: 5.5, rest: 1.6, size: 5.2 },
      ] },
    ],
  },
  prism: {
    name: 'Prisma, the Crystal Golem', element: 'cryo', health: 2400, radius: 2, height: 4.6, speed: 1.5, sight: 40, gems: 16, look: 'prism', heavy: true, patterns: [],
    phases: [
      { below: 1, speed: 1.5, patterns: [
        { do: 'shots', warn: 1, damage: 15, from: 0, to: 40, rest: 1.6, size: 0.5, reach: 24, speed: 8.5, count: 5, fan: 1.3 },
        { do: 'slam', warn: 1.15, damage: 25, from: 0, to: 5.5, rest: 1.9, size: 5.2 },
        { do: 'wave', warn: 1.1, damage: 18, from: 0, to: 40, rest: 1.8, size: 0.5, reach: 17, speed: 8, times: 1 },
      ] },
      { below: 0.66, speed: 1.8, shield: 'Melt', patterns: [
        { do: 'rain', warn: 1.15, damage: 18, from: 0, to: 40, rest: 1.6, size: 2, count: 5, times: 2, gap: 0.9 },
        { do: 'dash', warn: 1.1, damage: 24, from: 4, to: 40, rest: 2.2, size: 1.9, reach: 14, speed: 19 },
        { do: 'shots', warn: 1, damage: 15, from: 0, to: 40, rest: 1.6, size: 0.5, reach: 24, speed: 7.5, count: 12, fan: 6.28 },
        { do: 'summon', warn: 1, damage: 0, from: 0, to: 40, rest: 1.5, count: 2, calls: 'frostSlime' },
      ] },
      { below: 0.33, speed: 2.1, shield: 'Electro-Charged', patterns: [
        { do: 'shots', warn: 0.95, damage: 15, from: 0, to: 40, rest: 1.4, size: 0.5, reach: 24, speed: 8.5, count: 14, fan: 6.28 },
        { do: 'wave', warn: 1, damage: 18, from: 0, to: 40, rest: 1.6, size: 0.5, reach: 17, speed: 8.5, times: 2, gap: 1.2 },
        { do: 'roots', warn: 1, damage: 20, from: 0, to: 40, rest: 1.5, size: 1, reach: 20, count: 6, fan: 6.28 },
      ] },
    ],
  },
  ember: {
    name: 'Ignar, the Ember King', element: 'fire', health: 3000, radius: 2, height: 4.8, speed: 1.9, sight: 44, gems: 24, look: 'ember', heavy: true, patterns: [],
    phases: [
      { below: 1, speed: 1.9, patterns: [
        { do: 'shots', warn: 0.95, damage: 16, from: 0, to: 44, rest: 1.5, size: 0.55, reach: 26, speed: 9, count: 5, fan: 1.2 },
        { do: 'pools', warn: 1.2, damage: 14, from: 0, to: 44, rest: 1.6, size: 2.1, count: 3, times: 1 },
        { do: 'slam', warn: 1.1, damage: 26, from: 0, to: 5.5, rest: 1.8, size: 5.2 },
      ] },
      { below: 0.72, speed: 2.2, shield: 'Crystallize', patterns: [
        { do: 'dash', warn: 1, damage: 25, from: 4, to: 44, rest: 2, size: 1.9, reach: 16, speed: 21 },
        { do: 'wave', warn: 1, damage: 20, from: 0, to: 44, rest: 1.6, size: 0.5, reach: 18, speed: 8.5, times: 2, gap: 1.2 },
        { do: 'summon', warn: 1, damage: 0, from: 0, to: 44, rest: 1.4, count: 2, calls: 'fireSlime' },
        { do: 'rain', warn: 1.1, damage: 18, from: 0, to: 44, rest: 1.5, size: 2, count: 5, times: 2, gap: 0.8 },
      ] },
      { below: 0.44, speed: 2.4, shield: 'Vaporize', patterns: [
        { do: 'shots', warn: 0.95, damage: 16, from: 0, to: 44, rest: 1.4, size: 0.55, reach: 26, speed: 8, count: 14, fan: 6.28 },
        { do: 'pools', warn: 1.15, damage: 14, from: 0, to: 44, rest: 1.4, size: 2.2, count: 4, times: 1 },
        { do: 'roots', warn: 1, damage: 20, from: 0, to: 44, rest: 1.4, size: 1, reach: 20, count: 6, fan: 6.28 },
      ] },
      { below: 0.2, speed: 2.6, shield: 'Overloaded', patterns: [
        { do: 'wave', warn: 0.95, damage: 20, from: 0, to: 44, rest: 1.4, size: 0.5, reach: 18, speed: 9, times: 3, gap: 1.1 },
        { do: 'rain', warn: 1.05, damage: 18, from: 0, to: 44, rest: 1.3, size: 2, count: 6, times: 2, gap: 0.8 },
        { do: 'dash', warn: 0.95, damage: 25, from: 4, to: 44, rest: 1.8, size: 1.9, reach: 16, speed: 22 },
      ] },
    ],
  },
} satisfies Record<string, MonsterDef>;
export type MonsterKind = 'leafSlime' | 'fireSlime' | 'waterSlime' | 'frostSlime' | 'mossling' | 'snowling' | 'cinderling' | 'golem' | 'magmaGolem' | 'leafWisp' | 'frostWisp' | 'stormWisp' | 'emberWisp' | 'oak' | 'prism' | 'ember';
export const MONSTER_KINDS = Object.keys(MONSTERS) as MonsterKind[];
export const monsterDef = (k: MonsterKind): MonsterDef => MONSTERS[k];

/**
 * How much each element hurts a monster of another. From the 2D game: Water beats fire slimes, Fire beats leaf and
 * frost slimes, Electro strikes them all, and nothing hurts its own kind.
 */
const HURTS: Record<ElementId, Partial<Record<ElementId, number>>> = {
  fire: { water: 1.7, electro: 1.25, cryo: 0.8, dendro: 0.6 },
  dendro: { fire: 1.7, electro: 1.25, cryo: 1.2, water: 0.6 },
  cryo: { fire: 1.7, electro: 1.25, earth: 1.2, water: 0.6 },
  water: { electro: 1.7, dendro: 1.3, cryo: 1.2, fire: 0.6 },
  earth: { dendro: 1.5, water: 1.2, electro: 0.7, air: 0.8 },
  electro: { earth: 1.7, dendro: 1.2, water: 0.8 },
  air: { cryo: 1.4, electro: 1.25 },
};
export const OWN_KIND = 0.15;
export const hurts = (monster: ElementId, by: ElementId): number => (monster === by ? OWN_KIND : HURTS[monster][by] ?? 1);
/** The elements a monster fears, strongest first. For the hints and for the follower. */
export const fears = (monster: ElementId): ElementId[] => (Object.entries(HURTS[monster]) as [ElementId, number][]).filter(([, k]) => k >= 1.4).sort((a, b) => b[1] - a[1]).map(([e]) => e);
