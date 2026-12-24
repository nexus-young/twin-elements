import type { Theme } from '../levels/types';

export interface Look {
  // Sky and light
  top: string; low: string; fog: string; near: number; far: number; sun: string; sunPower: number; above: string; below: string; ambient: number; cloud: [string, string];
  // Ground: grass in two shades, the trodden path, the hillside from foot to top
  grass: [string, string]; path: [string, string]; bank: string; hill: [string, string];
  motes: { color: string; second: string; size: number; rise: number; count: number };
  stone: [string, string];
}

export const LOOKS: Record<Theme, Look> = {
  forest: {
    top: '#3f9fe0', low: '#d9f3e4', fog: '#c4e8d4', near: 34, far: 125, sun: '#fff0cc', sunPower: 2.7, above: '#e6f7ff', below: '#b7cf9c', ambient: 2.15, cloud: ['#d5e8f5', '#ffffff'],
    grass: ['#5fb944', '#8ad257'], path: ['#e6d3a0', '#d6bf86'], bank: '#cfc48e', hill: ['#5b8f43', '#3f8f45'],
    motes: { color: '#fff6a8', second: '#c8ffb0', size: 0.075, rise: 0.12, count: 170 }, stone: ['#8f9a86', '#d5dcc4'],
  },
  temple: {
    top: '#3a6cc8', low: '#dfe6ff', fog: '#c9d8f6', near: 34, far: 130, sun: '#fff3e0', sunPower: 2.4, above: '#e4ecff', below: '#a9b4d8', ambient: 2.25, cloud: ['#cbd8f3', '#ffffff'],
    grass: ['#6fc3a2', '#93dcb6'], path: ['#eee4ce', '#d9ccb4'], bank: '#c9d6d8', hill: ['#7f9cc0', '#8fd0b8'],
    motes: { color: '#bfe9ff', second: '#f0d4ff', size: 0.08, rise: 0.06, count: 170 }, stone: ['#b3a98e', '#f7eed8'],
  },
  volcano: {
    top: '#4a2f5e', low: '#ffb27a', fog: '#c9795c', near: 30, far: 125, sun: '#ffd0a0', sunPower: 2.7, above: '#ffe0d2', below: '#a55a58', ambient: 2.2, cloud: ['#7b4a5c', '#d98f79'],
    grass: ['#8a5a62', '#a8705f'], path: ['#d8a87a', '#c08f68'], bank: '#5a3440', hill: ['#6a3f58', '#8f4f58'],
    motes: { color: '#ffb14a', second: '#ff6a2a', size: 0.075, rise: 0.75, count: 190 }, stone: ['#5d4650', '#b48d7c'],
  },
};
