import type { Land } from './land';
import type { Physics } from './physics';

/** The ground is cut into square tiles of this many metres, so that only those in view are drawn. */
export const TILE = 24;
/** How far up the hillside the ground goes on. */
export const HILL = 15;

export interface Tile { x: number; z: number; points: Float32Array; index: Uint32Array }

/** The ground of a level as triangles, one metre apart. Used for the physics and for the picture alike. */
export function landTiles(land: Land, reach = HILL): Tile[] {
  const { x0, x1, z0, z1 } = land.bounds, tiles: Tile[] = [];
  for (let tz = Math.floor(z0 / TILE); tz * TILE < z1; tz++) for (let tx = Math.floor(x0 / TILE); tx * TILE < x1; tx++) {
    const n = TILE + 1, x = tx * TILE, z = tz * TILE, points = new Float32Array(n * n * 3), far = new Float32Array(n * n), index: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; points[k * 3] = x + i; points[k * 3 + 2] = z + j; far[k] = land.edge(x + i, z + j); points[k * 3 + 1] = far[k]! < reach + 2 ? land.height(x + i, z + j) : 0; }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (Math.min(far[a]!, far[b]!, far[c]!, far[d]!) > reach) continue;
      // Turn the cut so that ridges run along it, not across.
      if (Math.abs(points[a * 3 + 1]! - points[d * 3 + 1]!) < Math.abs(points[b * 3 + 1]! - points[c * 3 + 1]!)) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
    }
    if (index.length) tiles.push({ x: x + TILE / 2, z: z + TILE / 2, points, index: new Uint32Array(index) });
  }
  return tiles;
}

/** Makes the ground solid as far as a hero can get. */
export function solidLand(land: Land, physics: Physics): void { for (const t of landTiles(land, 7)) physics.ground(t.points, t.index); }
