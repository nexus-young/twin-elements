import type { IslandDef, Zone } from './islands/types';

export const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Repeatable random numbers, so the island is the same every time. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** How much a zone owns this spot, 0 to 1. */
export const influence = (zone: Zone, x: number, z: number): number => 1 - smooth(zone.flat, zone.reach, Math.hypot(x - zone.x, z - zone.z));

/** The height of the ground at any spot. The mesh and the physics are both made from this. */
export function groundHeight(island: IslandDef, x: number, z: number): number {
  const from = Math.hypot(x, z), away = smooth(9, 20, from);
  let h = away * (0.45 * Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) + 0.3 * Math.sin(x * 0.07 - z * 0.09));
  for (const zone of island.zones) { const k = influence(zone, x, z); h += (zone.height - h) * k; }
  for (const pool of island.pools) h -= pool.depth * (1 - smooth(pool.radius * 0.72, pool.radius + 0.5, Math.hypot(x - pool.x, z - pool.z)));
  // The beach, with a slightly wavy shore.
  const angle = Math.atan2(z, x), shore = island.radius + Math.sin(angle * 5) * 1.3 + Math.sin(angle * 9 + 2) * 0.7;
  return h - 5 * smooth(shore - 5, shore + 5, from);
}

/** How far a pool's surface lies below the ground around it. */
export const POOL_DROP = 0.24;

export function poolSurface(island: IslandDef, pool: IslandDef['pools'][number]): number {
  const zone = island.zones.find((z) => Math.hypot(z.x - pool.x, z.z - pool.z) < z.flat);
  return (zone?.height ?? 0) - POOL_DROP;
}

/** What a hero standing here is in, if anything. */
export function liquidAt(island: IslandDef, x: number, feet: number, z: number): 'lava' | 'water' | 'sea' | null {
  for (const pool of island.pools) if (Math.hypot(x - pool.x, z - pool.z) < pool.radius + 0.5 && feet < poolSurface(island, pool) - 0.12) return pool.kind;
  return feet < island.seaLevel - 0.25 ? 'sea' : null;
}
