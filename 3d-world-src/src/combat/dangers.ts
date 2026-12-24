import type { ElementId, Vec3 } from '../core/types';

/**
 * Everything monsters do that can hurt: each one is shown on the ground before it lands, so it can be avoided.
 * circle: hurts inside it once. line: a strip from a point. ring: a wave that spreads out and can be jumped.
 * shot: flies along the ground. field: stays for a while.
 */
export interface DangerDef {
  kind: 'circle' | 'line' | 'ring' | 'shot' | 'field';
  at: Vec3;
  /** Which way a line or a shot goes. */
  yaw: number;
  /** Radius of a circle, a field or a shot, or half the width of a line. */
  size: number;
  /** Length of a line, how far a ring spreads, or how far a shot flies. */
  reach: number;
  /** Metres a second, for rings and shots. */
  speed: number;
  /** Seconds of warning. */
  warn: number;
  /** Seconds a field stays. */
  stay: number;
  damage: number;
  element: ElementId;
}
export interface Danger extends DangerDef { id: number; time: number; touched: Set<number> }

/** A hero as the dangers see it. */
export interface Victim { id: number; position: Vec3; element: ElementId; grounded: boolean; up: boolean }

/** How high a hero's feet must be to clear a ring. */
export const CLEAR = 0.45;

export class Dangers {
  readonly list: Danger[] = [];
  private next = 1;

  constructor(private height: (x: number, z: number) => number, private blocked: (x: number, z: number) => boolean) {}

  add(def: DangerDef, late = 0): Danger { const d: Danger = { ...def, at: { ...def.at }, id: this.next++, time: late, touched: new Set() }; this.list.push(d); return d; }
  clear(): void { this.list.length = 0; }

  /** Where a ring has got to. */
  static front(d: Danger): number { return Math.max(0, d.time - d.warn) * d.speed; }

  /** Whether standing here would hurt now, or will within `soon` seconds. For followers that step aside. */
  threat(p: Vec3, soon: number): Danger | null {
    return this.list.find((d) => d.kind !== 'ring' && d.time + soon >= d.warn && this.inside(d, p, 0.6)) ?? null;
  }

  private inside(d: Danger, p: Vec3, room: number): boolean {
    const dx = p.x - d.at.x, dz = p.z - d.at.z, far = Math.hypot(dx, dz);
    if (Math.abs(p.y - d.at.y) > 2.6) return false;
    if (d.kind === 'line') { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), along = dx * s + dz * c, off = Math.abs(dx * c - dz * s); return along > -room && along < d.reach + room && off < d.size + room; }
    return far < d.size + room;
  }

  step(dt: number, heroes: readonly Victim[], hurt: (hero: number, d: Danger) => void): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]!, before = d.time;
      d.time += dt;
      const live = d.time >= d.warn, first = live && before < d.warn;
      if (d.kind === 'shot' && live) {
        d.at.x += Math.sin(d.yaw) * d.speed * dt; d.at.z += Math.cos(d.yaw) * d.speed * dt;
        d.at.y += (this.height(d.at.x, d.at.z) + 0.8 - d.at.y) * Math.min(1, dt * 10);
      }
      let gone = false;
      for (const h of heroes) {
        // An element never hurts its own kind, as in the 2D game.
        if (!live || !h.up || h.element === d.element || d.touched.has(h.id)) continue;
        const p = h.position;
        if (d.kind === 'ring') {
          const far = Math.hypot(p.x - d.at.x, p.z - d.at.z);
          if (Math.abs(far - Dangers.front(d)) > d.size || p.y > d.at.y + CLEAR || p.y < d.at.y - 2) continue;
        } else if (d.kind === 'shot') {
          if (Math.hypot(p.x - d.at.x, p.z - d.at.z) > d.size + 0.36 || Math.abs(p.y + 0.8 - d.at.y) > 1 + d.size) continue;
          gone = true;
        } else if ((d.kind !== 'field' && !first) || !this.inside(d, p, 0.2)) continue;
        if (d.kind !== 'field') d.touched.add(h.id);
        hurt(h.id, d);
      }
      const age = d.time - d.warn;
      if (d.kind === 'shot') gone ||= age * d.speed > d.reach || (live && this.blocked(d.at.x, d.at.z));
      else if (d.kind === 'ring') gone = Dangers.front(d) > d.reach;
      else gone = age > (d.kind === 'field' ? d.stay : 0.35); // a moment to show the blow
      if (gone) this.list.splice(i, 1);
    }
  }
}
