// A tiny sculpting kit: soft shapes described by distance functions, turned into a mesh.
export type P = readonly [number, number, number];
export type Shape = (x: number, y: number, z: number) => number;
export type Paint = (x: number, y: number, z: number) => P; // sRGB, 0 to 1

export const hex = (h: string): P => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as unknown as P;
export const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** An ellipsoid, turned by Euler angles z then y then x. */
export function ball(c: P, r: P | number, rot: P = [0, 0, 0]): Shape {
  const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rot[0]), Math.sin(rot[0]), Math.cos(rot[1]), Math.sin(rot[1]), Math.cos(rot[2]), Math.sin(rot[2])];
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    [y, z] = [y * cx + z * sx, z * cx - y * sx];
    [x, z] = [x * cy - z * sy, z * cy + x * sy];
    [x, y] = [x * cz + y * sz, y * cz - x * sz];
    const k0 = Math.hypot(x / rx, y / ry, z / rz), k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
}

/** A curved stroke whose thickness changes along the way: flames, curls, stems, limbs. */
export function stroke(points: readonly (readonly [number, number, number, number])[], flat?: { axis: P; by: number }): Shape {
  // Smooth the guide points into a finer line first.
  const fine: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
    const n = points.length === 2 ? 1 : 9;
    for (let s = 0; s < n; s++) {
      const t = s / n;
      fine.push([0, 1, 2, 3].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * t * t + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * t * t * t)));
    }
  }
  fine.push([...points[points.length - 1]!]);
  return (x, y, z) => {
    let best = 1e9;
    for (let i = 0; i < fine.length - 1; i++) {
      const a = fine[i]!, b = fine[i + 1]!;
      const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!;
      const t = clamp(((x - a[0]!) * ux + (y - a[1]!) * uy + (z - a[2]!) * uz) / (ux * ux + uy * uy + uz * uz || 1));
      let dx = x - a[0]! - ux * t, dy = y - a[1]! - uy * t, dz = z - a[2]! - uz * t;
      if (flat) {
        const along = dx * flat.axis[0] + dy * flat.axis[1] + dz * flat.axis[2], extra = along * (flat.by - 1);
        dx += flat.axis[0] * extra; dy += flat.axis[1] * extra; dz += flat.axis[2] * extra;
      }
      best = Math.min(best, Math.hypot(dx, dy, dz) - (a[3]! + (b[3]! - a[3]!) * t));
    }
    return best;
  };
}

export interface Part { shape: Shape; paint: Paint; /** How softly it melts into the parts before it. */ blend?: number }

export interface Sculpt { d: Shape; paint: Paint }
export function sculpt(parts: readonly Part[]): Sculpt {
  return {
    d: (x, y, z) => parts.reduce((d, p) => smin(d, p.shape(x, y, z), p.blend ?? 0.03), 1e3),
    paint: (x, y, z) => {
      const ds = parts.map((p) => p.shape(x, y, z)), low = Math.min(...ds);
      let r = 0, g = 0, b = 0, sum = 0;
      ds.forEach((d, i) => {
        const w = Math.exp(-(d - low) / 0.008);
        if (w < 0.004) return;
        const c = parts[i]!.paint(x, y, z);
        r += c[0] * w; g += c[1] * w; b += c[2] * w; sum += w;
      });
      return [r / sum, g / sum, b / sum];
    },
  };
}

export interface MeshData { position: number[]; normal: number[]; color: number[]; index: number[] }

const grad = (d: Shape, x: number, y: number, z: number, e = 0.006): P => {
  const n: P = [d(x + e, y, z) - d(x - e, y, z), d(x, y + e, z) - d(x, y - e, z), d(x, y, z + e) - d(x, y, z - e)];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};

/** Surface nets: one vertex in every cell the surface crosses. */
export function toMesh(s: Sculpt, lo: P, hi: P, cell: number): MeshData {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / cell) + 1) as [number, number, number];
  const at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = s.d(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const id = new Int32Array(v.length).fill(-1), out: MeshData = { position: [], normal: [], color: [], index: [] };
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let px = 0, py = 0, pz = 0, count = 0;
    const c = (a: number, b: number, d: number) => v[at(i + a, j + b, k + d)]!;
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = e & 1, w = (e >> 1) & 1;
      const a: number[] = axis === 0 ? [0, u, w] : axis === 1 ? [u, 0, w] : [u, w, 0], b = [...a];
      b[axis] = 1;
      const va = c(a[0]!, a[1]!, a[2]!), vb = c(b[0]!, b[1]!, b[2]!);
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      px += a[0]! + (b[0]! - a[0]!) * t; py += a[1]! + (b[1]! - a[1]!) * t; pz += a[2]! + (b[2]! - a[2]!) * t;
      count++;
    }
    if (!count) continue;
    let x = lo[0] + (i + px / count) * cell, y = lo[1] + (j + py / count) * cell, z = lo[2] + (k + pz / count) * cell;
    // Pull the vertex onto the true surface, so that a coarse grid still looks smooth.
    for (let q = 0; q < 2; q++) { const g = grad(s.d, x, y, z), d = clamp(s.d(x, y, z), -cell, cell); x -= g[0] * d * 0.9; y -= g[1] * d * 0.9; z -= g[2] * d * 0.9; }
    const g = grad(s.d, x, y, z);
    // Creases between hair and face get darker, as they would in soft light.
    let shade = 0;
    for (const [r, w] of [[0.02, 0.45], [0.05, 0.35], [0.1, 0.2]] as const) shade += w * clamp(1 - s.d(x + g[0] * r, y + g[1] * r, z + g[2] * r) / r);
    const col = s.paint(x, y, z), dark = 1 - 0.5 * clamp(shade * 1.15 - 0.03);
    id[at(i, j, k)] = out.position.length / 3;
    out.position.push(x, y, z);
    out.normal.push(...g);
    out.color.push(clamp(col[0] * dark), clamp(col[1] * dark), clamp(col[2] * (dark * 0.75 + 0.25)));
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; out.index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = v[at(i, j, k)]! < 0;
    if (here !== v[at(i + 1, j, k)]! < 0) quad(id[at(i, j - 1, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i, j, k)]!, id[at(i, j - 1, k)]!, !here);
    if (here !== v[at(i, j + 1, k)]! < 0) quad(id[at(i - 1, j, k - 1)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, id[at(i, j, k - 1)]!, !here);
    if (here !== v[at(i, j, k + 1)]! < 0) quad(id[at(i - 1, j - 1, k)]!, id[at(i, j - 1, k)]!, id[at(i, j, k)]!, id[at(i - 1, j, k)]!, !here);
  }
  return out;
}

/** A patch that lies on the front of a sculpt, for a face or an emblem. Its uv covers the rectangle. */
export function patch(d: Shape, x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, lift = 0.004): MeshData {
  const out: MeshData = { position: [], normal: [], color: [], index: [] };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx, y = y0 + ((y1 - y0) * j) / ny;
    let z = 0.8;
    for (let q = 0; q < 80; q++) { const s = d(x, y, z); z -= Math.max(s * 0.6, 0.0002); if (s < 0.0005 || z < -0.2) break; }
    const g = grad(d, x, y, z);
    out.position.push(x + g[0] * lift, y + g[1] * lift, z + g[2] * lift);
    out.normal.push(...g);
    out.color.push(i / nx, j / ny, 0); // uv, carried in the colour
    if (i < nx && j < ny) { const a = j * (nx + 1) + i; out.index.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
  }
  return out;
}
