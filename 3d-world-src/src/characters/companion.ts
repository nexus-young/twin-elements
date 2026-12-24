import type { Adventure } from '../adventure/adventure';
import { ATTACKS } from '../combat/attacks';
import { Dangers } from '../combat/dangers';
import { REACTIONS, type ReactionId } from '../combat/reactions';
import { idle, type Intent } from '../controls/intent';
import { HERO_ELEMENTS, type ElementId, type Vec3 } from '../core/types';
import { hurts } from '../monsters/kinds';
import type { Monster } from '../monsters/monsters';
import type { Hero } from './hero';

const NEAR = 2.6, FAR = 26;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Plays the other hero for someone who plays alone: follows, fights, steps aside, and helps with whatever needs two. */
export class Companion {
  private stuck = 0;
  private last: Vec3 = { x: 0, y: 0, z: 0 };
  private rethink = 0;
  private charged = 0;

  /** Returns what the follower should do. Its movement is read against a camera facing north (yaw 0). */
  step(self: Hero, leader: Hero, dt: number, adventure: Adventure | null = null): Intent {
    const out = idle(), a = self.position, b = leader.position, gap = Math.hypot(b.x - a.x, b.z - a.z);
    const moved = Math.hypot(a.x - this.last.x, a.z - this.last.z);
    this.last = { ...a };
    this.rethink = Math.max(0, this.rethink - dt);
    if (gap > FAR || this.stuck > 2.2) { this.stuck = 0; self.moveTo(leader.safe); return out; }
    if (adventure && self.vitals.up) { const done = this.adventure(out, self, leader, adventure, gap); if (done) { this.stuck = 0; return out; } }
    if (gap < NEAR) { this.stuck = 0; return out; }
    this.go(out, a, b, Math.min(1, (gap - NEAR) / 1.5 + 0.25));
    if (moved < self.speed * dt * 0.3 || moved < 0.01) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    out.sprint = gap > NEAR + 2.5;
    out.jumpPressed ||= self.grounded && this.stuck > 0.25 && this.stuck % 0.7 < dt;
    out.jumpHeld = true;
    return out;
  }

  private go(out: Intent, a: Vec3, to: { x: number; z: number }, push = 1): void {
    const dx = to.x - a.x, dz = to.z - a.z, l = Math.hypot(dx, dz) || 1;
    out.x = (dx / l) * push; out.y = (-dz / l) * push;
  }

  /** Changes form, but gives the player time to do the same first. Only its own forms: Electro is the player's to start. */
  private want(out: Intent, self: Hero, e: ElementId, wait = 0.35): void {
    if (self.element === e || self.charged > 0 || this.rethink > 0 || !HERO_ELEMENTS[self.id].includes(e)) return;
    out.switchElement = true; this.rethink = wait;
  }

  /** The reaction that is asked for right now: by a boss, or by something in the way. */
  private needed(adv: Adventure, near: Vec3): ReactionId | null {
    for (const m of adv.monsters.list) if (m.shield) return m.shield;
    for (const p of adv.parts.list) {
      if (p.def.kind === 'block' && p.on && flat(p.at, near) < 6) { if (p.def.what === 'permafrost') return 'Melt'; if (p.def.what === 'metal') return 'Overloaded'; }
    }
    return null;
  }

  /** Returns true when it has something better to do than to follow. */
  private adventure(out: Intent, self: Hero, leader: Hero, adv: Adventure, gap: number): boolean {
    const a = self.position;
    this.charged = self.charged > 0 ? this.charged + 1 / 60 : 0;

    // 1. Out of the way of whatever is about to land.
    const d = adv.dangers.threat(a, 0.65);
    if (d && d.element !== self.element) {
      let x = a.x - d.at.x, z = a.z - d.at.z;
      if (d.kind === 'line' || d.kind === 'shot') { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), side = x * c - z * s >= 0 ? 1 : -1; x = c * side; z = -s * side; }
      if (!x && !z) x = 1;
      const l = Math.hypot(x, z), free = (sign: number) => adv.open(a.x + (x / l) * 2 * sign, a.z + (z / l) * 2 * sign, 0.4), sign = free(1) || !free(-1) ? 1 : -1;
      this.go(out, a, { x: a.x + x * sign, z: a.z + z * sign }); out.sprint = true;
      return true;
    }
    for (const r of adv.dangers.list) if (r.kind === 'ring' && r.time > r.warn && self.grounded) { const to = flat(a, r.at) - Dangers.front(r); if (to > 0 && to < r.speed * 0.28) { out.jumpPressed = true; } }
    if (!self.grounded) out.jumpHeld = true;

    // 2. The element that a reaction needs. For the two with Electro, the hero with the other element changes back.
    const need = this.needed(adv, leader.position);
    if (need) {
      const pair = REACTIONS[need].pairs[0]!, mine = pair.find((e) => HERO_ELEMENTS[self.id].includes(e));
      if (mine) {
        if (self.charged > 0 && !pair.includes('electro')) { if (this.charged > 0.5 && leader.element !== 'electro' && this.rethink <= 0) { out.switchElement = true; this.rethink = 0.5; } }
        else if (self.charged > 0) { if (pair.includes('electro') && leader.element === 'electro' && this.charged > 1.2 && gap < 2.6) out.switchElement = true; }
        else this.want(out, self, mine);
      }
    }

    // 3. The other half of something that takes two.
    const errand = adv.parts.errand(leader.position, HERO_ELEMENTS[self.id]);
    if (errand && !adv.monsters.list.some((m) => m.alive)) {
      if (errand.element) this.want(out, self, errand.element);
      const far = flat(a, errand.at);
      if (far > errand.near) { this.go(out, a, errand.at, Math.min(1, far)); out.sprint = far > 4; }
      else if (errand.hit && self.element === errand.element) { self.facing = Math.atan2(errand.at.x - a.x, errand.at.z - a.z); out.attack = true; }
      return true;
    }

    // 4. Fight, close to the player.
    let foe: Monster | null = null, best = 15;
    for (const m of adv.monsters.list) { if (!m.aim) continue; const f = flat(m.position, a) + flat(m.position, leader.position) * 0.5; if (f < best * 1.5 && flat(m.position, leader.position) < 15 && (!foe || f < best)) { best = f; foe = m; } }
    if (!foe || gap > 13) return false;
    if (!need && hurts(foe.def.element, self.element) < 0.7) { const forms = [...HERO_ELEMENTS[self.id]].sort((p, q) => hurts(foe!.def.element, q) - hurts(foe!.def.element, p)); this.want(out, self, forms[0]!, 1.2); }
    // While a shield is up, or the player is down, staying close matters more than hitting.
    if ((foe.shield || !leader.vitals.up) && gap > 1.8) { this.go(out, a, leader.position, Math.min(1, gap / 2)); return true; }
    const range = ATTACKS[self.element].range, far = flat(foe.position, a) - foe.radius, keep = range * (range > 7 ? 0.65 : 0.75);
    if (far > keep) this.go(out, a, foe.position, 1);
    else if (far < keep * 0.45) this.go(out, a, { x: a.x * 2 - foe.position.x, z: a.z * 2 - foe.position.z }, 0.7);
    if (far < range * 0.95) out.attack = true;
    if (self.cooldown === 0 && far < 4 && foe.health > 30) out.burst = true;
    return true;
  }
}
