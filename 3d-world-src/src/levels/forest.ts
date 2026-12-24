import type { LevelDef } from './types';

const ACROSS = Math.PI / 2; // turned to stand across a path that runs east and west

/** Level 1: a gentle start. Movement, attacks, plates, elements on plants and the first reactions. */
export const forest: LevelDef = {
  id: 'forest', name: 'Enchanted Forest', about: 'Learn to fight, wake the old switches and face the forest\'s guardian.', theme: 'forest', seed: 21,
  start: { x: 0, z: 2, yaw: 0 },
  areas: {
    start: { x: 0, z: 0, r: 9, h: 0 }, glade: { x: 0, z: -28, r: 11, h: 0.6 }, cross: { x: 0, z: -62, r: 11, h: 1.2 }, grove: { x: -31, z: -58, r: 8, h: 1 },
    east: { x: 34, z: -62, r: 10.5, h: 1.2 }, hollow: { x: 0, z: -98, r: 12, h: 2 }, nook: { x: 27, z: -103, r: 6, h: 2 }, oak: { x: 0, z: -138, r: 16.5, h: 2.6 },
  },
  paths: [
    { from: 'start', to: 'glade', w: 6 }, { from: 'glade', to: 'cross', w: 6 }, { from: 'cross', to: 'grove', w: 5 }, { from: 'cross', to: 'east', w: 7 },
    { from: 'cross', to: 'hollow', w: 6 }, { from: 'hollow', to: 'nook', w: 5 }, { from: 'hollow', to: 'oak', w: 6 },
  ],
  rivers: [{ kind: 'water', x1: 17, z1: -49, x2: 17, z2: -75, w: 9 }],
  parts: [
    { kind: 'sign', x: -2.4, z: 2, r: 8.5, text: 'Something is wrong in the forest. Follow the path together.' },
    { kind: 'sign', x: 2.4, z: -14, r: 6.5, text: 'Slimes ahead! {attack} attacks. Step off the red marks before they land.' },
    { kind: 'plate', id: 'pa', x: -6, z: -33 }, { kind: 'plate', id: 'pb', x: 6, z: -33 },
    { kind: 'sign', x: -2.4, z: -36, r: 6.5, text: 'Two plates, two heroes. Stand on both at once to open the gate.' },
    { kind: 'door', x: 0, z: -43, w: 9, needs: ['slimes', 'pa', 'pb'] },
    { kind: 'ledge', x: -7.6, z: -22, w: 2.6, up: 3.4 },
    { kind: 'camp', x: -5, z: -66 },
    { kind: 'sign', x: -5, z: -57, r: 4.5, text: 'Fire burns vines. Something is hidden behind these.' },
    { kind: 'sign', x: 8, z: -60, r: 4, text: 'Water makes sprouts grow into a bridge. Cryo can also freeze the stream.' },
    { kind: 'sign', x: 2.4, z: -72, r: 6, text: 'Stand close and change into a pair, like Fire and Water. Vaporize throws you both up!' },
    { kind: 'block', what: 'vines', x: -17, z: -59.8, w: 8, turn: ACROSS },
    { kind: 'chest', x: -36, z: -57, coins: 80, needs: ['grove'] },
    { kind: 'sprout', id: 'lily', element: 'water', x: 9.6, z: -57.6 },
    { kind: 'bridge', x: 17, z: -62, w: 3.4, long: 11, turn: ACROSS, needs: ['lily'], style: 'leaf' },
    { kind: 'ledge', x: 6.4, z: -69, w: 2.6, up: 3.5 },
    { kind: 'crystal', id: 'stones', element: 'fire', x: 38.5, z: -55.5, hold: 12 }, { kind: 'crystal', id: 'stones', element: 'water', x: 38.5, z: -68.5, hold: 12 },
    { kind: 'sign', x: 31, z: -62, r: 5.5, text: 'Hit each crystal with its own element. They fall asleep again, so be quick.' },
    { kind: 'door', x: 0, z: -79, w: 9, needs: ['bank', 'stones'] },
    { kind: 'camp', x: 8, z: -92 },
    { kind: 'torch', id: 'torches', x: -5.4, z: -95 }, { kind: 'torch', id: 'torches', x: 5.4, z: -95 }, { kind: 'torch', id: 'torches', x: 0, z: -103 },
    { kind: 'sign', x: -2.4, z: -90, r: 6, text: 'Fire lights torches. Fire and Air together make Swirl, which lights them all.' },
    { kind: 'block', what: 'rock', x: 16, z: -101, w: 7.5, turn: ACROSS },
    { kind: 'chest', x: 29.5, z: -103, coins: 100 },
    { kind: 'door', x: 0, z: -116, w: 9, needs: ['hollow', 'torches'] },
    { kind: 'sign', x: 2.4, z: -119, r: 5.5, text: 'The guardian hides behind bark. Make the reaction shown above it to break through.' },
    { kind: 'camp', x: -9, z: -103 },
  ],
  encounters: [
    { id: 'slimes', x: 0, z: -29, r: 9, waves: [[['leafSlime', -3, -4], ['leafSlime', 3, -4]], [['mossling', -5, -2], ['leafSlime', 0, -6], ['mossling', 5, -2]]] },
    { id: 'grove', x: -31, z: -58, r: 6.5, waves: [[['mossling', -3, -3], ['mossling', -3, 3], ['leafWisp', -5, 0]]] },
    { id: 'bank', x: 34, z: -62, r: 9, waves: [[['leafSlime', 3, -3], ['leafSlime', 3, 3], ['leafWisp', 6, 0]], [['mossling', 4, -4], ['mossling', 4, 4], ['leafWisp', 7, 0]]] },
    { id: 'hollow', x: 0, z: -98, r: 10, waves: [[['leafWisp', -5, -6], ['leafWisp', 5, -6], ['mossling', 0, -7]], [['leafSlime', -5, -4], ['waterSlime', 0, -7], ['leafSlime', 5, -4], ['mossling', 0, -3]]] },
    { id: 'oak', x: 0, z: -139, r: 12.5, boss: true, waves: [[['oak', 0, -4]]] },
  ],
  gems: [
    { id: 'f1', x: -4.5, z: -3, element: 'fire' }, { id: 'f2', x: 4.5, z: -3, element: 'water' }, { id: 'f3', x: -7.6, z: -22, up: 3.4 }, { id: 'f4', x: 8, z: -25, element: 'earth' },
    { id: 'f5', x: 6.4, z: -69, up: 3.5 }, { id: 'f6', x: -32, z: -63, element: 'dendro' }, { id: 'f7', x: 40.5, z: -62, element: 'air' }, { id: 'f8', x: 17, z: -70, element: 'cryo' },
    { id: 'f9', x: -8.5, z: -92, element: 'earth' }, { id: 'f10', x: 25, z: -106 },
  ],
  objectives: [
    { text: 'Clear the slimes from the glade', needs: ['slimes'], at: { x: 0, z: -29 } },
    { text: 'Stand on both plates', needs: ['gate:0'], at: { x: 0, z: -35 } },
    { text: 'Cross the stream and win the far bank', needs: ['bank'], at: { x: 34, z: -62 } },
    { text: 'Wake the Fire and Water crystals together', needs: ['gate:1'], at: { x: 38, z: -62 } },
    { text: 'Clear the hollow and light its three torches', needs: ['gate:2'], at: { x: 0, z: -98 } },
    { text: 'Defeat Elder Oakheart', needs: ['oak'], at: { x: 0, z: -139 } },
    { text: 'Step into the light', needs: ['exit'], at: { x: 0, z: -149.5 } },
  ],
  exit: { x: 0, z: -149.5 },
  reward: { id: 'finisher', name: 'Third strike', about: 'Every third attack in a row hits almost twice as hard.' },
};
