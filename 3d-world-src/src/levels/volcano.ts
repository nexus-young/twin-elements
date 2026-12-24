import type { LevelDef } from './types';

const ACROSS = Math.PI / 2;

/** Level 3: lava, ruins and everything learned so far, put together. */
export const volcano: LevelDef = {
  id: 'volcano', name: 'Volcanic Sanctuary', about: 'Rivers of lava, old ruins and the Ember King at the top.', theme: 'volcano', seed: 55,
  start: { x: 0, z: 2, yaw: 0 },
  areas: {
    foot: { x: 0, z: 0, r: 9, h: 0 }, forge: { x: 0, z: -32, r: 12, h: 1 }, ruin: { x: -36, z: -34, r: 10, h: 2 }, landing: { x: 0, z: -73, r: 12.5, h: 1.6 }, east: { x: 38, z: -75, r: 11, h: 2 },
    cell: { x: 38, z: -105, r: 7, h: 2 }, crater: { x: 0, z: -112, r: 13, h: 2.6 }, crown: { x: 0, z: -156, r: 18, h: 3.2 },
  },
  paths: [
    { from: 'foot', to: 'forge', w: 6 }, { from: 'forge', to: 'ruin', w: 6 }, { from: 'forge', to: 'landing', w: 7 }, { from: 'landing', to: 'east', w: 7 },
    { from: 'east', to: 'cell', w: 5 }, { from: 'landing', to: 'crater', w: 6 }, { from: 'crater', to: 'crown', w: 6 },
  ],
  rivers: [
    { kind: 'lava', x1: -15, z1: -54, x2: 15, z2: -54, w: 10 },
    { kind: 'lava', x1: 20, z1: -62, x2: 20, z2: -88, w: 10 },
  ],
  parts: [
    { kind: 'sign', x: -2.4, z: 1, r: 8.5, text: 'Only Fire can wade through lava. Everyone else needs a way over it.' },
    { kind: 'camp', x: 7, z: -38 },
    { kind: 'block', what: 'flames', x: -17.5, z: -33, w: 8, turn: ACROSS },
    { kind: 'sign', x: -10, z: -32, r: 4, text: 'Water puts flames out. Fire can simply walk through.' },
    { kind: 'crystal', id: 'runes', element: 'earth', x: -42, z: -29, hold: 11 }, { kind: 'crystal', id: 'runes', element: 'air', x: -42, z: -39, hold: 11 },
    { kind: 'ledge', x: -33, z: -41, w: 2.6, up: 3.5 },
    { kind: 'door', x: 0, z: -45.5, w: 9.5, needs: ['ruin', 'runes'] },
    { kind: 'mover', x: 0, z: -50, to: { x: 0, z: -58 }, w: 3, seconds: 2.8 },
    { kind: 'camp', x: -7.5, z: -78 },
    { kind: 'sprout', id: 'vine', element: 'dendro', x: 10, z: -70 },
    { kind: 'bridge', x: 20, z: -74.1, w: 3.4, long: 12, turn: ACROSS, needs: ['vine'], style: 'leaf' },
    { kind: 'sign', x: 8, z: -74, r: 4.5, text: 'Dendro raises a leaf bridge here.' },
    { kind: 'coil', id: 'coils', x: 38, z: -67.5, hold: 14 }, { kind: 'coil', id: 'coils', x: 38, z: -82.5, hold: 14 },
    { kind: 'block', what: 'metal', x: 38, z: -91.5, w: 7.5 },
    { kind: 'sign', x: 38, z: -84.5, r: 3.6, text: 'Only Overloaded breaks metal: Electro together, then Fire Boy changes back to Fire.' },
    { kind: 'chest', x: 38, z: -108.5, coins: 180 },
    { kind: 'chest', x: -10, z: -70, coins: 80, needs: ['landing'] },
    { kind: 'door', x: 0, z: -92, w: 9, needs: ['landing', 'east', 'coils'] },
    { kind: 'camp', x: 9, z: -106 },
    { kind: 'crystal', id: 'hearts', element: 'fire', x: -9, z: -112, hold: 16 }, { kind: 'crystal', id: 'hearts', element: 'water', x: 9, z: -112, hold: 16 },
    { kind: 'plate', id: 'la', x: -5, z: -119 }, { kind: 'plate', id: 'lb', x: 5, z: -119 },
    { kind: 'sign', x: 2.4, z: -109, r: 6.5, text: 'Wake both hearts, then stand on both plates before they fade.' },
    { kind: 'door', x: 0, z: -131, w: 9, needs: ['crater', 'hearts', 'la', 'lb'] },
    { kind: 'camp', x: -9, z: -105 },
  ],
  encounters: [
    { id: 'forge', x: 0, z: -32, r: 10, waves: [[['fireSlime', -4, -4], ['fireSlime', 4, -4], ['cinderling', 0, -6]], [['cinderling', -5, -3], ['cinderling', 5, -3], ['emberWisp', 0, -8]]] },
    { id: 'ruin', x: -37, z: -34, r: 8, waves: [[['magmaGolem', -4, 0], ['fireSlime', -1, -5], ['fireSlime', -1, 5]]] },
    { id: 'landing', x: 0, z: -74, r: 10, waves: [[['emberWisp', -6, -4], ['emberWisp', 6, -4], ['cinderling', 0, -6]], [['magmaGolem', 0, -6], ['fireSlime', -5, 0], ['fireSlime', 5, 0]]] },
    { id: 'east', x: 39, z: -75, r: 8.5, waves: [[['stormWisp', 5, -4], ['stormWisp', 5, 4], ['cinderling', 3, 0]], [['golem', 5, 0], ['emberWisp', 3, -6], ['emberWisp', 3, 6]]] },
    { id: 'crater', x: 0, z: -112, r: 10.5, waves: [[['fireSlime', -5, -4], ['frostSlime', 0, -7], ['fireSlime', 5, -4], ['cinderling', 0, -3]], [['magmaGolem', -4, -5], ['stormWisp', 4, -7], ['emberWisp', 0, -9]], [['magmaGolem', -4, -5], ['golem', 4, -5], ['cinderling', 0, -8]]] },
    { id: 'ember', x: 0, z: -157, r: 14, boss: true, waves: [[['ember', 0, -4]]] },
  ],
  gems: [
    { id: 'v1', x: 5, z: -4, element: 'cryo' }, { id: 'v2', x: -9, z: -26, element: 'dendro' }, { id: 'v3', x: -33, z: -41, up: 3.5 }, { id: 'v4', x: -43.5, z: -34, element: 'water' },
    { id: 'v5', x: 9, z: -54, element: 'fire' }, { id: 'v6', x: 9, z: -80, element: 'earth' }, { id: 'v7', x: 45.5, z: -75, element: 'electro' }, { id: 'v8', x: 20, z: -83, element: 'fire' },
    { id: 'v9', x: 41, z: -102, element: 'air' }, { id: 'v10', x: 0, z: -102, element: 'water' },
  ],
  objectives: [
    { text: 'Clear the forge', needs: ['forge'], at: { x: 0, z: -32 } },
    { text: 'Search the ruin and wake the Earth and Air crystals', needs: ['gate:0'], at: { x: -40, z: -34 } },
    { text: 'Ride the stone across the lava and clear the landing', needs: ['landing'], at: { x: 0, z: -74 } },
    { text: 'East: beat the guards and power both coils', needs: ['gate:1'], at: { x: 38, z: -75 } },
    { text: 'Clear the crater, wake both hearts and press both plates', needs: ['gate:2'], at: { x: 0, z: -114 } },
    { text: 'Defeat Ignar, the Ember King', needs: ['ember'], at: { x: 0, z: -157 } },
    { text: 'Step into the light', needs: ['exit'], at: { x: 0, z: -170 } },
  ],
  exit: { x: 0, z: -170 },
  reward: { id: 'crown', name: 'Ember crown', about: 'A trail of sparks follows your heroes everywhere.' },
};
