import type { ElementId } from '../core/types';

export interface ElementStats {
  name: string;
  color: string;
  /** A second colour for sparks and rings. */
  spark: string;
  /** Walking speed in metres a second. */
  speed: number;
  /** Upwards speed at the start of a jump. */
  jump: number;
  /** Fastest fall while jump is held. Only Air glides. */
  glide?: number;
  /** The pool this form can wade in without being sent back. */
  safeIn?: 'lava' | 'water';
  /** How hard a burst pushes loose objects. */
  push: number;
}

export const ELEMENTS: Record<ElementId, ElementStats> = {
  fire: { name: 'Fire', color: '#ff5a1f', spark: '#ffc23a', speed: 6.4, jump: 9.6, safeIn: 'lava', push: 7 },
  earth: { name: 'Earth', color: '#d99a2b', spark: '#a9713f', speed: 5.6, jump: 8.8, push: 13 },
  dendro: { name: 'Dendro', color: '#46b52e', spark: '#c8f070', speed: 6.4, jump: 10.4, push: 7 },
  electro: { name: 'Electro', color: '#9b4df2', spark: '#ffc4fb', speed: 7.8, jump: 9.6, push: 8 },
  water: { name: 'Water', color: '#1e9ff2', spark: '#a8ecff', speed: 6.4, jump: 9.6, safeIn: 'water', push: 7 },
  air: { name: 'Air', color: '#39bfa2', spark: '#ffffff', speed: 6.6, jump: 9.8, glide: -2.2, push: 10 },
  cryo: { name: 'Cryo', color: '#5cb5ee', spark: '#e6f8ff', speed: 6.4, jump: 9.6, push: 7 },
};
