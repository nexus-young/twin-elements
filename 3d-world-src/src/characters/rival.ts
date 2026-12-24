import type { Adventure } from '../adventure/adventure';
import type { Pillar, ShrineRun } from '../adventure/shrineRun';
import { idle, type Intent } from '../controls/intent';
import { HERO_ELEMENTS, type HeroId, type Vec3 } from '../core/types';
import type { Hero } from './hero';

/** Seconds it stops to look around after each pillar, at least and at most. With this it wakes about one pillar every fourteen seconds. */
const THINK = 5, LONGER = 5;
/** How close it goes before its burst, how hard it pushes the stick, and the least time between two taps, which must never look like a double tap. */
const BESIDE = 2.6, PACE = 0.8, TAP = 0.7;
const flat = (a: Vec3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Plays the other hero in the pillar match for someone who plays alone: walks from pillar to pillar and wakes them for itself. */
export class Rival {
  private goal: Pillar | null = null;
  /** How often the goal had been woken when it was chosen. */
  private times = 0;
  private think = 1.5;
  private tap = 0;
  private stuck = 0;
  private side: HeroId | null = null;
  private last: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private rnd: () => number) {}

  /** Returns what it does. Its movement is read against a camera facing north (yaw 0). */
  step(self: Hero, run: ShrineRun, adventure: Adventure, dt: number): Intent {
    const out = idle(), a = self.position, moved = flat(a, this.last);
    this.last = { ...a }; this.think = Math.max(0, this.think - dt); this.tap = Math.max(0, this.tap - dt);
    if (this.side !== self.id) { this.side = self.id; this.goal = null; } // the player changed sides
    if (!self.vitals.up || run.over) return out;
    out.attack = adventure.monsters.list.some((m) => m.alive && flat(a, m.position) < 3.2);
    if (this.goal && this.goal.times !== this.times) { this.goal = null; this.think = THINK + this.rnd() * LONGER; } // woken, by itself or by the player
    if (this.think) return out;
    if (!this.goal) { this.goal = this.choose(self, run); this.times = this.goal?.times ?? 0; }
    const p = this.goal;
    if (!p) return out;
    if (!run.wakes(p, self.element) && !this.tap) { out.switchElement = true; this.tap = TAP; }
    const far = flat(a, p.position);
    if (far < BESIDE) { this.stuck = 0; out.burst = self.cooldown === 0 && !p.away && run.wakes(p, self.element); return out; }
    const to = far < BESIDE + 1.5 ? p.position : run.way(p, a) ?? p.position, dx = to.x - a.x, dz = to.z - a.z, l = Math.hypot(dx, dz) || 1;
    out.x = (dx / l) * PACE; out.y = (-dz / l) * PACE;
    if (moved < self.speed * dt * 0.3 || moved < 0.01) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    out.jumpPressed = self.grounded && this.stuck > 0.25 && this.stuck % 0.7 < dt; out.jumpHeld = true;
    if (this.stuck > 3) { this.stuck = 0; self.moveTo(self.safe); this.goal = null; }
    return out;
  }

  private choose(self: Hero, run: ShrineRun): Pillar | null {
    const mine = run.pillars.filter((p) => !p.away && (p.element === 'electro' || HERO_ELEMENTS[self.id].includes(p.element)));
    return mine.sort((p, q) => flat(self.position, p.position) - flat(self.position, q.position))[0] ?? null;
  }
}
