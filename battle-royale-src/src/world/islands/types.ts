import type { GemDef } from '../../gems/gems';
import type { ElementId, Vec3 } from '../../core/types';

export type Biome = 'fire' | 'earth' | 'dendro' | 'electro' | 'water' | 'air' | 'cryo' | 'temple';

export interface Zone {
  biome: Biome;
  x: number;
  z: number;
  /** Flat inside this radius, then easing out to the meadow by `reach`. */
  flat: number;
  reach: number;
  height: number;
}

export interface Pool { kind: 'lava' | 'water'; x: number; z: number; radius: number; depth: number }
export interface ShrineDef { element: ElementId; x: number; z: number }

/** Everything that makes one island different from another. New worlds are new files of this shape. */
export interface IslandDef {
  name: string;
  seed: number;
  radius: number;
  seaLevel: number;
  spawns: readonly [Vec3, Vec3];
  zones: readonly Zone[];
  pools: readonly Pool[];
  shrines: readonly ShrineDef[];
  loose: readonly { kind: 'ball' | 'crate'; x: number; z: number }[];
  gems: readonly GemDef[];
}
