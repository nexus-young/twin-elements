import type { River } from '../levels/types';
import type { IslandDef } from './islands/types';
import type { Physics } from './physics';
import { groundHeight, liquidAt } from './terrain';

export type Liquid = 'lava' | 'water' | 'sea';
/** What a hero needs to know about the ground, whether it is an island or a level. */
export interface Ground {
  height(x: number, z: number): number;
  liquidAt(x: number, feet: number, z: number): Liquid | null;
  /** Below this, a hero has fallen out of the world. */
  floor: number;
}
/** What fights and puzzles need to know as well. */
export interface Field extends Ground {
  /** How far outside the open ground this spot is. Negative inside. */
  edge(x: number, z: number): number;
  /** Ground from which a hero is brought back. */
  offLimits(x: number, z: number): boolean;
  /** The floor, before rivers and hills. */
  level(x: number, z: number): number;
  riverAt(x: number, z: number): River | null;
  surface(r: River): number;
  /** Whether something this wide can stand here without touching scenery. */
  clear(x: number, z: number, r: number): boolean;
}
export const islandGround = (island: IslandDef): Ground => ({ height: (x, z) => groundHeight(island, x, z), liquidAt: (x, y, z) => liquidAt(island, x, y, z), floor: island.seaLevel - 1.2 });

/** The beach is this wide. Monsters and pillars stay off it. */
const BEACH = 5;

/** An island as a place to fight in. The scenery itself says where there is room. */
export function islandField(island: IslandDef, physics: Physics): Field {
  const ground = islandGround(island), edge = (x: number, z: number) => Math.hypot(x, z) - (island.radius - BEACH);
  return {
    ...ground, level: ground.height, edge,
    offLimits: () => false, riverAt: () => null, surface: () => 0,
    clear: (x, z, r) => edge(x, z) < -r && island.pools.every((p) => Math.hypot(x - p.x, z - p.z) > p.radius + 0.5 + r) && physics.free({ x, y: ground.height(x, z) + r + 0.35, z }, r),
  };
}
