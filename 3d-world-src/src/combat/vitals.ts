/** One hero's health. */
export class Vitals {
  health: number;
  /** Seconds during which nothing hurts: just after a hit, or after coming back. */
  safe = 0;
  /** Seconds left of a Crystallize shield. */
  shield = 0;
  /** Seconds until a fallen hero gets up again, or 0. */
  down = 0;
  /** Falls in this level. */
  falls = 0;
  /** An unlocked power: once in each life, a blow that would be the last leaves one point. */
  wind = false;
  private spent = false;

  constructor(public max = 100) { this.health = max; }

  get up(): boolean { return this.down === 0; }

  step(dt: number): void { this.safe = Math.max(0, this.safe - dt); this.shield = Math.max(0, this.shield - dt); }

  /** Returns what happened: nothing got through, it hurt, or the hero fell. */
  hurt(damage: number): 'no' | 'hurt' | 'fell' {
    if (!this.up || this.safe > 0 || this.shield > 0 || damage <= 0) return 'no';
    this.health = Math.max(0, this.health - Math.round(damage));
    if (!this.health && this.wind && !this.spent) { this.spent = true; this.health = 1; this.safe = 2; return 'hurt'; }
    if (this.health) { this.safe = 1; return 'hurt'; }
    this.down = 4; this.falls++; this.shield = 0;
    return 'fell';
  }

  heal(n: number): void { if (this.up) this.health = Math.min(this.max, this.health + n); }
  rise(share = 1): void { this.down = 0; this.safe = 2; this.spent = false; this.health = Math.max(1, Math.round(this.max * share)); }
}
