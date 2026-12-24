import type { IslandDef } from './islands/types';
import { groundHeight, liquidAt } from './terrain';

export type Liquid = 'lava' | 'water' | 'sea';
/** What a hero needs to know about the ground, whether it is an island or a level. */
export interface Ground {
  height(x: number, z: number): number;
  liquidAt(x: number, feet: number, z: number): Liquid | null;
  /** Below this, a hero has fallen out of the world. */
  floor: number;
}
export const islandGround = (island: IslandDef): Ground => ({ height: (x, z) => groundHeight(island, x, z), liquidAt: (x, y, z) => liquidAt(island, x, y, z), floor: island.seaLevel - 1.2 });
