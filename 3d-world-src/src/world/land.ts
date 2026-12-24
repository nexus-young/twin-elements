import type { LevelDef, River } from '../levels/types';
import type { Field, Liquid } from './ground';
import { POOL_DROP, smooth } from './terrain';

export const WALL = 6.5;
const DEPTH = 0.9;

/** The ground of a level: clearings joined by paths, with steep hillside all around. Made from the level's data alone. */
export class Land implements Field {
  readonly floor = -8;
  readonly bounds: { x0: number; x1: number; z0: number; z1: number };
  private strips: { ax: number; az: number; bx: number; bz: number; r: number; ha: number; hb: number }[];

  constructor(readonly def: LevelDef) {
    this.strips = Object.values(def.areas).map((a) => ({ ax: a.x, az: a.z, bx: a.x, bz: a.z, r: a.r, ha: a.h, hb: a.h }));
    for (const p of def.paths) { const a = def.areas[p.from]!, b = def.areas[p.to]!; this.strips.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: p.w / 2, ha: a.h, hb: b.h }); }
    // A river keeps its own valley open, level with the way it crosses.
    const beds = def.rivers.map((r) => { const h = this.level((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2); return { ax: r.x1, az: r.z1, bx: r.x2, bz: r.z2, r: r.w / 2, ha: h, hb: h }; });
    this.strips.push(...beds);
    const xs = this.strips.flatMap((s) => [s.ax - s.r, s.ax + s.r]), zs = this.strips.flatMap((s) => [s.az - s.r, s.az + s.r]);
    this.bounds = { x0: Math.min(...xs) - 16, x1: Math.max(...xs) + 16, z0: Math.min(...zs) - 16, z1: Math.max(...zs) + 16 };
  }

  private near(s: Land['strips'][number], x: number, z: number): { d: number; h: number } {
    const dx = s.bx - s.ax, dz = s.bz - s.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l)) : 0;
    return { d: Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) - s.r, h: s.ha + (s.hb - s.ha) * smooth(0.15, 0.85, t) };
  }

  /** How far outside the walkable ground this spot is. Negative inside. */
  edge(x: number, z: number): number { let d = Infinity; for (const s of this.strips) d = Math.min(d, this.near(s, x, z).d); return d; }

  /** Nobody stays on top of the hills. */
  offLimits(x: number, z: number): boolean { return this.edge(x, z) > 2; }
  clear(x: number, z: number, r: number): boolean { return this.edge(x, z) < -r * 0.7 && !this.riverAt(x, z); }

  /** The floor, before rivers and hills. */
  level(x: number, z: number): number {
    let sum = 0, all = 0, low = Infinity;
    const found = this.strips.map((s) => this.near(s, x, z));
    for (const f of found) low = Math.min(low, f.d);
    for (const f of found) { const w = Math.exp((low - f.d) * 0.9); sum += f.h * w; all += w; }
    return sum / all;
  }

  /** How deep in a river this spot is, 0 on the bank to 1 in the middle. */
  private inRiver(r: River, x: number, z: number): number {
    const dx = r.x2 - r.x1, dz = r.z2 - r.z1, t = Math.max(0, Math.min(1, ((x - r.x1) * dx + (z - r.z1) * dz) / (dx * dx + dz * dz)));
    return 1 - smooth(r.w / 2 - 1.5, r.w / 2 + 0.3, Math.hypot(x - r.x1 - dx * t, z - r.z1 - dz * t));
  }

  surface(r: River): number { return this.level((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2) - POOL_DROP; }

  height(x: number, z: number): number {
    const d = this.edge(x, z);
    let h = this.level(x, z);
    if (d < 0) h += 0.12 * Math.sin(x * 0.5) * Math.cos(z * 0.43) * smooth(0, 2, -d);
    for (const r of this.def.rivers) h -= DEPTH * this.inRiver(r, x, z);
    return h + smooth(0, 2.4, d) * WALL + smooth(2, 14, d) * (2.4 + 1.6 * Math.sin(x * 0.19 + z * 0.13));
  }

  liquidAt(x: number, feet: number, z: number): Liquid | null {
    for (const r of this.def.rivers) if (this.inRiver(r, x, z) > 0.3 && feet < this.surface(r) - 0.1) return r.kind;
    return null;
  }

  /** The river here, wherever the feet are. */
  riverAt(x: number, z: number): River | null { return this.def.rivers.find((r) => this.inRiver(r, x, z) > 0.12) ?? null; }
}
