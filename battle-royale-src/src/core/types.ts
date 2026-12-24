export type ElementId = 'fire' | 'earth' | 'dendro' | 'water' | 'air' | 'cryo' | 'electro';
export type HeroId = 0 | 1; // 0 = Fire Boy, 1 = Water Girl

export interface Vec3 { x: number; y: number; z: number }

/** A part of the game that is updated once per physics step. */
export interface GameSystem { step(dt: number): void }

export const HERO_NAMES = ['Fire Boy', 'Water Girl'] as const;
/** The forms each hero goes through with single taps. Electro is not among them: the two heroes make it together. */
export const HERO_ELEMENTS: readonly [readonly ElementId[], readonly ElementId[]] = [
  ['fire', 'earth', 'dendro'],
  ['water', 'air', 'cryo'],
];
export const ALL_ELEMENTS: readonly ElementId[] = ['fire', 'earth', 'dendro', 'electro', 'water', 'air', 'cryo'];
