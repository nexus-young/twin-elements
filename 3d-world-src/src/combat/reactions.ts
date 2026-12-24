import type { ElementId } from '../core/types';

// The reactions of the 2D game, moved into 3D. Pairs, reach, rest and shield time are the 2D game's own
// numbers (see REACT, NEAR, SHIELD, SWIRL_R and so on in ../../desktop.html); tests/reactions.test.ts reads
// that file and fails if the two ever differ.

/** Pixels of the 2D game in one metre: a hero is 46 pixels tall there and 1.6 metres here. */
export const PX = 46 / 1.6;
/** Steps of the 2D game in one second. */
export const STEPS = 60;

export type ReactionId = 'Vaporize' | 'Swirl' | 'Crystallize' | 'Melt' | 'Bloom' | 'Overloaded' | 'Electro-Charged';
/** Things that stand in the way until something removes them. */
export type BlockKind = 'vines' | 'ice' | 'permafrost' | 'rock' | 'metal' | 'flames';

export interface Reaction {
  /** Every pair of elements that makes it. The order doesn't matter. */
  pairs: readonly (readonly [ElementId, ElementId])[];
  /** How far its effect reaches, in metres. */
  radius: number;
  color: string;
  /** What it says when it happens for the first time. */
  about: string;
  // ---- What it does in the 2D game ----
  /** Throws both heroes up. */
  launch?: boolean;
  /** Seconds that nothing can hurt either hero. */
  shield?: number;
  /** Leaves a flower that bounces heroes up. */
  flower?: boolean;
  lightsTorches?: boolean;
  chargesCoils?: boolean;
  clears?: readonly BlockKind[];
  // ---- What that means for monsters ----
  damage: number;
  /** Monsters of these elements are hurt three times as much. */
  bane?: readonly ElementId[];
  /** Seconds monsters are left dazed. */
  daze: number;
  /** Cracks a golem's armour. */
  cracks?: boolean;
  /** Leaves this element on the monsters it reaches. */
  spreads?: ElementId;
}

export const REACTIONS: Record<ReactionId, Reaction> = {
  Vaporize: { pairs: [['fire', 'water']], radius: 95 / PX, color: '#ffb35c', about: 'Fire and Water: up you go!', launch: true, damage: 34, daze: 1 },
  Swirl: { pairs: [['fire', 'air']], radius: 190 / PX, color: '#8ff0cf', about: 'Fire and Air: flames all around', lightsTorches: true, clears: ['vines', 'ice'], damage: 18, bane: ['dendro'], daze: 0.5, spreads: 'fire' },
  Crystallize: { pairs: [['earth', 'water'], ['earth', 'cryo']], radius: 95 / PX, color: '#ffd84f', about: 'Earth and Water, or Earth and Cryo: a shield for both', shield: 270 / STEPS, damage: 14, daze: 1 },
  Melt: { pairs: [['fire', 'cryo']], radius: 190 / PX, color: '#ffc08a', about: 'Fire and Cryo: breaks permafrost', clears: ['ice', 'permafrost'], damage: 30, bane: ['cryo'], daze: 0.6 },
  Bloom: { pairs: [['dendro', 'water']], radius: 95 / PX, color: '#a8ec5a', about: 'Dendro and Water: a flower to bounce on', flower: true, damage: 16, daze: 2 },
  Overloaded: { pairs: [['fire', 'electro']], radius: 190 / PX, color: '#ff7aa8', about: 'Fire and Electro: blasts metal and armour', clears: ['metal'], damage: 40, daze: 1, cracks: true },
  'Electro-Charged': { pairs: [['water', 'electro']], radius: 270 / PX, color: '#d69bff', about: 'Water and Electro: lightning powers coils from afar', chargesCoils: true, damage: 28, daze: 1.2 },
};
export const REACTION_IDS = Object.keys(REACTIONS) as ReactionId[];

/** How close the heroes must be. */
export const NEAR = 95 / PX;
/** Each reaction rests this long before it can happen again. */
export const REST = 60 / STEPS;
/** The pause after a tap before the pair reacts. As in the 2D game, a little longer than a double tap may take. */
export const SETTLE = 0.45;
/** A Crystallize that starts on a monster shields the heroes too, but only this often, so that nobody is shielded all the time. */
export const SHIELD_REST = 12;
/** How long a flower stays, and how many there can be. */
export const FLOWER_TIME = 720 / STEPS, FLOWERS = 2;
/** The 2D launch is 2.3 times as high as a jump, and so is this one. */
export const LAUNCH = 14.5;
/** How long a monster stays marked by the element that hit it. */
export const MARK_TIME = 6;

const PAIRS = new Map<string, ReactionId>();
for (const id of REACTION_IDS) for (const pair of REACTIONS[id].pairs) PAIRS.set([...pair].sort().join('+'), id);
export const reactionOf = (a: ElementId, b: ElementId): ReactionId | null => PAIRS.get([a, b].sort().join('+')) ?? null;

/** Lets each reaction happen at most once a second, whoever sets it off. A reaction never marks what it hits for another one at once, so there are no endless chains. */
export class ReactionClock {
  private rest = new Map<ReactionId, number>();
  step(dt: number): void { for (const [id, t] of this.rest) if (t <= dt) this.rest.delete(id); else this.rest.set(id, t - dt); }
  ready(id: ReactionId): boolean { return !this.rest.has(id); }
  take(id: ReactionId): boolean { if (this.rest.has(id)) return false; this.rest.set(id, REST); return true; }
}

/** Waits for the heroes to settle after a tap, as in the 2D game, then says that the pair may react. */
export class Settling {
  private at = 0;
  tap(now: number): void { this.at = now + SETTLE; }
  /** A double tap waits until the partner has had time to answer it. */
  doubleTap(now: number, together: number): void { this.at = now + together + 1 / STEPS; }
  cancel(): void { this.at = 0; }
  due(now: number): boolean { if (!this.at || now < this.at) return false; this.at = 0; return true; }
}
