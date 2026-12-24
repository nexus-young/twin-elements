import type { Vec3 } from '../core/types';
import { idle, type Intent } from '../controls/intent';
import type { Hero } from './hero';

const NEAR = 2.6, FAR = 26;

/** Walks the other hero after the one being played. */
export class Companion {
  private stuck = 0;
  private last: Vec3 = { x: 0, y: 0, z: 0 };

  /** Returns what the follower should do. Its movement is read against a camera facing north (yaw 0). */
  step(self: Hero, leader: Hero, dt: number): Intent {
    const out = idle(), a = self.position, b = leader.position, dx = b.x - a.x, dz = b.z - a.z, gap = Math.hypot(dx, dz);
    const moved = Math.hypot(a.x - this.last.x, a.z - this.last.z);
    this.last = { ...a };
    if (gap > FAR || this.stuck > 2.2) { this.stuck = 0; self.moveTo(leader.safe); return out; }
    if (gap < NEAR) { this.stuck = 0; return out; }
    const push = Math.min(1, (gap - NEAR) / 1.5 + 0.25);
    out.x = (dx / gap) * push; out.y = (-dz / gap) * push;
    if (moved < self.speed * dt * 0.3 || moved < 0.01) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    out.sprint = gap > NEAR + 2.5;
    out.jumpPressed = self.grounded && this.stuck > 0.25 && this.stuck % 0.7 < dt;
    out.jumpHeld = true;
    return out;
  }
}
