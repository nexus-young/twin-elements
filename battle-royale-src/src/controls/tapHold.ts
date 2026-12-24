/** How long a press must last before it counts as a hold. */
export const HOLD_TIME = 0.38;

/**
 * Tells a tap from a hold. A press gives exactly one result: 'tap' when it is let go
 * early, or 'hold' the moment it has lasted long enough. Letting go after a hold gives nothing.
 */
export class TapHold {
  private time = -1; // -1 while up
  private spent = false;

  /** 0 to 1 while a press is on its way to becoming a hold. */
  get progress(): number { return this.time < 0 || this.spent ? 0 : Math.min(1, this.time / HOLD_TIME); }

  step(down: boolean, dt: number): 'tap' | 'hold' | null {
    if (down) {
      if (this.time < 0) { this.time = 0; this.spent = false; return null; }
      this.time += dt;
      if (!this.spent && this.time >= HOLD_TIME) { this.spent = true; return 'hold'; }
      return null;
    }
    const tapped = this.time >= 0 && !this.spent;
    this.time = -1;
    this.spent = false;
    return tapped ? 'tap' : null;
  }

  cancel(): void { this.time = -1; this.spent = false; }
}
