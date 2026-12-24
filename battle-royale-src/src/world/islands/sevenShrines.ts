import type { IslandDef } from './types';

/** The first island: a meadow with a temple to the north and one small land for each element around it. */
export const sevenShrines: IslandDef = {
  name: 'Seven Shrines',
  seed: 7,
  radius: 50,
  seaLevel: -1.5,
  spawns: [{ x: -1.6, y: 0.02, z: 6 }, { x: 1.6, y: 0.02, z: 6 }],
  zones: [
    { biome: 'temple', x: 0, z: -29, flat: 10, reach: 16, height: 1.6 },
    { biome: 'fire', x: -23, z: -23, flat: 8.5, reach: 14, height: 0.4 },
    { biome: 'earth', x: -33, z: 1, flat: 8, reach: 14, height: 1.4 },
    { biome: 'dendro', x: -23, z: 24, flat: 8.5, reach: 14, height: 0.2 },
    { biome: 'electro', x: 0, z: 34, flat: 7.5, reach: 13, height: 1.2 },
    { biome: 'air', x: 23, z: 24, flat: 6.5, reach: 14.5, height: 4.2 },
    { biome: 'water', x: 33, z: 1, flat: 9, reach: 14, height: 0.2 },
    { biome: 'cryo', x: 23, z: -23, flat: 8, reach: 14, height: 1.2 },
  ],
  pools: [
    { kind: 'lava', x: -25, z: -25, radius: 4.6, depth: 0.8 },
    { kind: 'water', x: 35, z: 1, radius: 6.2, depth: 0.8 },
  ],
  shrines: [
    { element: 'fire', x: -18.5, z: -18.5 },
    { element: 'earth', x: -31, z: 1 },
    { element: 'dendro', x: -21, z: 22 },
    { element: 'electro', x: 0, z: 33 },
    { element: 'air', x: 23, z: 24 },
    { element: 'water', x: 27, z: 1 },
    { element: 'cryo', x: 21, z: -21 },
  ],
  loose: [
    { kind: 'ball', x: -6, z: 2 }, { kind: 'ball', x: 7, z: 9 }, { kind: 'ball', x: 5, z: -6 },
    { kind: 'crate', x: 8, z: 1 }, { kind: 'crate', x: 9.4, z: 1.4 }, { kind: 'crate', x: -9, z: 8 },
  ],
  monsters: [],
  gems: [],
};
