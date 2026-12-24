import type { ElementId, HeroId } from '../core/types';

/** How long Electro lasts, in seconds. */
export const ELECTRO_TIME = 20;
/** How close the heroes must stand, in metres. */
export const ELECTRO_REACH = 3.5;
/** The longest gap between the two taps of a double tap. */
export const DOUBLE_TAP = 0.4;
/** How far apart the two players' double taps may be. Leaves room for a slow line between two devices. */
export const TOGETHER = 0.8;

/**
 * Electro is shared: both players double tap their element button at the same time while the heroes
 * stand close. This only watches the taps; the game asks it and then charges the heroes.
 */
export class ElectroPact {
  private last = [-9, -9];
  private doubled = [-9, -9];
  /** The form each hero had before the double tap, to go back to afterwards. */
  readonly from: [ElementId, ElementId] = ['fire', 'water'];

  /** Notes one tap, made while the hero had this form. Returns true when it completes a double tap. */
  tap(hero: HeroId, now: number, form: ElementId): boolean {
    if (now - this.last[hero]! <= DOUBLE_TAP) { this.last[hero] = -9; this.note(hero, now); return true; }
    this.last[hero] = now;
    this.from[hero] = form;
    return false;
  }

  note(hero: HeroId, now: number): void { this.doubled[hero] = now; }

  /** True when both have double tapped together. */
  agreed(now: number): boolean { return this.doubled.every((t) => now - t <= TOGETHER); }
  clear(): void { this.doubled = [-9, -9]; }
}
