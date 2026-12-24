import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Points, Quaternion, RingGeometry, type ShaderMaterial, ShaderMaterial as Shader, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/types';
import type { LevelDef } from '../levels/types';
import { Batch, type Paint } from './batch';
import { clay } from './clay';
import type { Land } from './land';
import { landTiles, TILE } from './landMesh';
import { liquid } from './liquids';
import { random, smooth } from './terrain';
import { LOOKS } from './themes';

const TAU = Math.PI * 2;
/** The same number for the same place, so that neighbouring tiles agree. */
const speck = (x: number, z: number): number => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const fade = (low: string, high: string, y0 = -1, y1 = 1): Paint => { const a = new Color(low), b = new Color(high); return (_x, y, _z, out) => { out.lerpColors(a, b, smooth(y0, y1, y)); }; };

export interface Landscape { group: Group; update(time: number, dt: number, eye: Vec3, open: boolean, watched: readonly Vec3[]): void }

/** Everything of a level that never changes: the ground, rivers, woods and ruins, all made from its data and theme. */
export function buildLandscape(level: LevelDef, land: Land, phone: boolean): Landscape {
  const group = new Group(), rnd = random(level.seed), look = LOOKS[level.theme], { theme } = level;
  const tiles = new Map<string, { solid: Batch; glow: Batch }>();
  /** Scenery is gathered tile by tile, so that what is out of sight costs nothing. */
  const at = (x: number, z: number) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; let t = tiles.get(k); if (!t) tiles.set(k, (t = { solid: new Batch(), glow: new Batch() })); return t; };
  const h = (x: number, z: number) => land.height(x, z);

  // ---------- Ground ----------
  const ground = clay(0.12, { roughness: 0.95 }), c = new Color(), o = new Color(), roads = level.paths.map((p) => ({ a: level.areas[p.from]!, b: level.areas[p.to]!, w: p.w }));
  const road = (x: number, z: number) => {
    let k = 0;
    for (const { a, b, w } of roads) { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l)), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) + Math.sin(x * 0.7 + z * 0.5) * 0.35; k = Math.max(k, 1 - smooth(w * 0.24, w * 0.4, d)); }
    return k;
  };
  const arena = level.encounters.find((e) => e.boss)!;
  for (const t of landTiles(land)) {
    const g = new BufferGeometry(), n = t.points.length / 3, color = new Float32Array(n * 3), normal = new Float32Array(n * 3), v = new Vector3();
    for (let i = 0; i < n; i++) {
      const x = t.points[i * 3]!, z = t.points[i * 3 + 2]!, e = land.edge(x, z);
      if (e > 18) continue;
      v.set(h(x - 0.6, z) - h(x + 0.6, z), 1.2, h(x, z - 0.6) - h(x, z + 0.6)).normalize().toArray(normal, i * 3);
      const patch = 0.5 + 0.5 * Math.sin(x * 0.33 + Math.sin(z * 0.27) * 2), grain = speck(x, z);
      c.set(look.grass[0]).lerp(o.set(look.grass[1]), patch * 0.75 + grain * 0.18);
      c.lerp(o.set(look.path[grain > 0.6 ? 1 : 0]), road(x, z) * 0.85);
      // The arena is paved in rings.
      const far = Math.hypot(x - arena.x, z - arena.z);
      if (far < 15) c.lerp(o.set(Math.floor(far / 2.2) % 2 ? look.path[0] : look.path[1]), 0.8 * (1 - smooth(12.5, 14.5, far)));
      for (const r of level.rivers) { const river = land.riverAt(x, z); if (river === r) c.lerp(o.set(look.bank), 0.85); }
      const up = smooth(0.1, 1.8, e);
      c.lerp(o.set(look.hill[0]).lerp(new Color(look.hill[1]), smooth(1.6, 4, e)), up);
      c.multiplyScalar(0.96 + grain * 0.08).toArray(color, i * 3);
    }
    g.setAttribute('position', new BufferAttribute(t.points, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setAttribute('color', new BufferAttribute(color, 3)); g.setIndex(new BufferAttribute(t.index, 1));
    const m = new Mesh(g, ground); m.receiveShadow = true; group.add(m);
  }

  // ---------- Rivers, with a fall at each end ----------
  const flows: ShaderMaterial[] = [];
  function falling(lava: boolean): ShaderMaterial {
    const fall = lava ? liquid('#ff5212', '#ffa52e', '#ffe08a', 0.8, 2.2, 9, 1) : liquid('#6ec8f5', '#c8f1ff', '#ffffff', 0.8, 2.4, 9, 0.92);
    // Falls are read from above, so the pattern runs down them.
    fall.vertexShader = fall.vertexShader.replace('vPlace = w.xz;', 'vPlace = vec2(w.x + w.z, w.y * 0.45 + time * 1.4);').replace('varying vec2 vUvs;', 'varying vec2 vUvs; uniform float time;');
    fall.side = DoubleSide; flows.push(fall);
    return fall;
  }
  for (const r of level.rivers) {
    const lava = r.kind === 'lava', surface = lava ? liquid('#ff4a10', '#ffa024', '#ffe58a', 0.55, 0.5, 9, 1) : liquid(theme === 'temple' ? '#3f8df0' : '#29a8e8', theme === 'temple' ? '#86c4ff' : '#5fd0f5', '#e8fdff', 0.6, 0.8, 9, 0.88);
    const long = Math.hypot(r.x2 - r.x1, r.z2 - r.z1) + r.w, turn = Math.atan2(r.x2 - r.x1, r.z2 - r.z1), y = land.surface(r), m = new Mesh(new PlaneGeometry(r.w + 1.6, long).rotateX(-Math.PI / 2), surface);
    m.position.set((r.x1 + r.x2) / 2, y, (r.z1 + r.z2) / 2); m.rotation.y = turn; group.add(m); flows.push(surface);
    const fall = falling(lava);
    for (const [ex, ez, s] of [[r.x1, r.z1, -1], [r.x2, r.z2, 1]] as const) pour(ex + Math.sin(turn) * s * (r.w / 2 + 0.1), y, ez + Math.cos(turn) * s * (r.w / 2 + 0.1), r.w * 0.62, turn + (s > 0 ? Math.PI : 0), fall);
  }
  /** A sheet of water or lava that comes down the hillside. */
  function pour(x: number, y: number, z: number, wide: number, yaw: number, fall: ShaderMaterial): void {
      const sheet = new PlaneGeometry(wide, 9, 10, 10), p = sheet.getAttribute('position');
      for (let i = 0; i < p.count; i++) { const up = (p.getY(i) + 4.5) / 9; p.setZ(i, -(1 - (1 - up) ** 2.2) * 2.6 - Math.abs(p.getX(i) / wide) * 0.8); }
      sheet.computeVertexNormals();
      const f = new Mesh(sheet, fall); f.position.set(x, y + 3.9, z); f.rotation.y = yaw; group.add(f);
  }

  // ---------- Shapes ----------
  const ball = new IcosahedronGeometry(1, 2), small = new IcosahedronGeometry(1, 1), berryShape = new OctahedronGeometry(1, phone ? 0 : 1), trunk = new CylinderGeometry(0.7, 1, 1, phone ? 6 : 8, 1), cone = new ConeGeometry(1, 1, phone ? 8 : 9, phone ? 1 : 2), column = new CylinderGeometry(0.86, 1, 1, 14, 2), gem = new OctahedronGeometry(1, 0), disc = new CylinderGeometry(1, 1, 1, 18, 1);
  for (const g of [ball, small]) smoothen(g);
  const stones = [1, 2.4, 4.1].map((s) => stone(s)), slab = new RoundedBoxGeometry(1, 1, 1, 2, 0.12), hat = new LatheGeometry([[0, 0.62], [0.5, 0.52], [0.88, 0.26], [1, 0], [0.9, -0.1], [0.4, -0.02], [0, 0]].map(([a, b]) => new Vector2(a, b)), 14);
  const [dark, light] = look.stone, rockPaint = fade(dark, light, -0.7, 0.8);
  const rock = (x: number, z: number, r: number, flat = 0.75) => at(x, z).solid.add(stones[Math.floor(rnd() * 3)]!, rockPaint, { at: [x, h(x, z) + r * 0.22, z], turn: [rnd() * 0.4, rnd() * TAU, rnd() * 0.4], size: [r, r * flat, r * 0.92] });
  const crystal = (x: number, z: number, r: number, tall: number, lean: number, low: string, tip: string) => at(x, z).glow.add(gem, fade(low, tip, -0.6, 1), { at: [x, h(x, z) + tall * 0.4, z], turn: [Math.cos(lean) * 0.24, lean, Math.sin(lean) * 0.24], size: [r, tall, r] });
  const cluster = (x: number, z: number, s: number, low: string, tip: string) => { for (let i = 0; i < 4; i++) { const a = i * 1.7 + rnd(), d = i ? 0.55 * s : 0; crystal(x + Math.cos(a) * d, z + Math.sin(a) * d, (i ? 0.26 : 0.4) * s, (i ? 0.9 : 1.7) * s * (0.8 + rnd() * 0.4), a, low, tip); } };
  const tree = (x: number, z: number, s: number, low: string, high: string) => {
    const y = h(x, z), b = at(x, z).solid, leaves = fade(low, high, -0.9, 0.9);
    b.add(trunk, fade('#7a4a2c', '#a5714a', -0.5, 0.5), { at: [x, y + 0.9 * s, z], size: [0.28 * s, 2.2 * s, 0.28 * s] });
    for (const [a, q, d, r] of [[0, 2.75, 0, 1.25], [-0.72, 2.15, 0.3, 0.88], [0.62, 2.2, -0.35, 0.95], [0.1, 2.05, 0.75, 0.75]] as const) b.add(small, leaves, { at: [x + a * s, y + q * s, z + d * s], turn: [0, rnd() * 3, 0], size: [r * s, r * s * 0.88, r * s] });
  };
  const pine = (x: number, z: number, s: number, low: string, high: string) => {
    const y = h(x, z), b = at(x, z).solid;
    b.add(trunk, '#7d5236', { at: [x, y + 0.4 * s, z], size: [0.24 * s, 1.1 * s, 0.24 * s] });
    for (const [r, t, up] of [[1.25, 1.6, 1.35], [1, 1.45, 2.25], [0.68, 1.3, 3.1]] as const) b.add(cone, fade(low, high, -0.5, 0.5), { at: [x, y + up * s, z], turn: [0, rnd() * 3, 0], size: [r * s, t * s, r * s] });
  };
  const mushroom = (x: number, z: number, s: number, cap: string, lit = false) => {
    const y = h(x, z), t = at(x, z);
    t.solid.add(trunk, '#fff3dc', { at: [x, y + 0.5 * s, z], size: [0.24 * s, 1.1 * s, 0.24 * s] });
    (lit ? t.glow : t.solid).add(hat, fade('#fff1e0', cap, -0.1, 0.1), { at: [x, y + s, z], size: s });
    for (let i = 0; i < 5; i++) { const a = i * 1.26, r = i ? 0.58 : 0; t.solid.add(berryShape, '#fffaf0', { at: [x + Math.cos(a) * r * s, y + (1 + (i ? 0.44 : 0.6)) * s, z + Math.sin(a) * r * s], size: [0.12 * s, 0.06 * s, 0.12 * s] }); }
  };
  const bush = (x: number, z: number, s: number, low: string, high: string, berry?: string) => {
    const y = h(x, z), b = at(x, z).solid;
    for (const [a, d, r] of [[0, 0, 0.62], [0.5, 0.15, 0.46], [-0.46, 0.2, 0.48]] as const) b.add(small, fade(low, high, -0.8, 0.8), { at: [x + a * s, y + r * 0.5 * s, z + d * s], size: [r * s, r * 0.85 * s, r * s] });
    if (berry) for (let i = 0; i < 4; i++) { const a = i * 1.6; b.add(berryShape, berry, { at: [x + Math.cos(a) * 0.45 * s, y + (0.45 + 0.15 * Math.sin(i * 2)) * s, z + 0.2 * s + Math.sin(a) * 0.4 * s], size: 0.085 * s }); }
  };
  const pillar = (x: number, z: number, tall: number, r: number, broken: boolean) => {
    const y = h(x, z), b = at(x, z).solid, p = fade(dark, light, -0.6, 0.6);
    b.add(slab, light, { at: [x, y + 0.2, z], size: [r * 2.9, 0.5, r * 2.9] });
    b.add(column, p, { at: [x, y + tall / 2 + 0.3, z], turn: broken ? [0.03, rnd() * 3, 0.04] : [0, 0, 0], size: [r, tall, r] });
    if (!broken) b.add(slab, light, { at: [x, y + tall + 0.4, z], size: [r * 2.7, 0.42, r * 2.7] });
    else b.add(stones[1]!, p, { at: [x, y + tall + 0.25, z], size: [r * 0.95, r * 0.5, r * 0.95] });
  };
  const lantern = (x: number, z: number, glow: string) => {
    const y = h(x, z), t = at(x, z), wood = theme === 'forest' ? '#8a6a4c' : dark;
    t.solid.add(disc, wood, { at: [x, y + 0.85, z], size: [0.09, 1.8, 0.09] }).add(slab, wood, { at: [x, y + 2.12, z], size: [0.62, 0.14, 0.62] });
    t.glow.add(slab, glow, { at: [x, y + 1.84, z], size: 0.42 });
  };
  const dead = (x: number, z: number, s: number) => {
    const y = h(x, z), b = at(x, z);
    b.solid.add(trunk, fade('#2c2027', '#594047', -0.5, 0.5), { at: [x, y + 1.3 * s, z], turn: [0.06, 0, 0.08], size: [0.24 * s, 2.9 * s, 0.24 * s] });
    for (const [a, up, l] of [[0.6, 1.9, 1.3], [2.8, 2.2, 1.1], [4.6, 1.7, 1]] as const) b.solid.add(trunk, '#4a343c', { at: [x + Math.cos(a) * 0.42 * l * s, y + (up + 0.35) * s, z + Math.sin(a) * 0.42 * l * s], turn: [Math.sin(a) * 0.95, 0, -Math.cos(a) * 0.95], size: [0.09 * s, 1.15 * l * s, 0.09 * s] });
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(); b.glow.add(small, i % 2 ? '#ff7a2a' : '#e0452a', { at: [x + Math.cos(a) * 0.75 * s, y + (2.55 + 0.35 * (i % 3)) * s, z + Math.sin(a) * 0.75 * s], size: [0.44 * s, 0.36 * s, 0.44 * s] }); }
  };

  const { x: ax, z: az } = arena;
  // ---------- Woods on the hillsides, and smaller things at the foot ----------
  const { x0, x1, z0, z1 } = land.bounds, area = (x1 - x0) * (z1 - z0), partsAt = level.parts.filter((p) => p.kind !== 'sign').map((p) => [p.x, p.z] as const);
  const free = (x: number, z: number, r: number) => partsAt.every(([a, b]) => Math.hypot(a - x, b - z) > r) && Math.hypot(x - level.exit.x, z - level.exit.z) > 4;
  const woods: [number, number][] = [], greens = [['#2f9e44', '#8fe05a'], ['#2a8f5a', '#7fe08a'], ['#3aa648', '#b4e65a'], ['#e5779c', '#ffd2e0']] as const;
  for (let i = 0; i < area * 0.35; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = land.edge(x, z), gap = (theme === 'forest' ? 2.7 : 3.4) * (phone ? 1.25 : 1);
    if (e < 2 || e > (phone ? 8.5 : 12) || land.riverAt(x, z) || woods.some(([a, b]) => Math.abs(a - x) < gap && Math.hypot(a - x, b - z) < gap)) continue;
    // Behind the start and south of each clearing the cameras look over the trees, so those stay low.
    woods.push([x, z]);
    const s = (0.85 + rnd() * 0.65) * (e < 4 ? 0.85 : 1.12), k = woods.length;
    if (theme === 'forest') { if (k % 7 === 3) mushroom(x, z, 1.7 + rnd() * 1.1, ['#ff6b6b', '#ff9f43', '#b97bff'][k % 3]!); else if (k % 3 === 1) pine(x, z, s * 1.05, '#1f7a4a', '#6fcf73'); else { const g = greens[k % 13 === 0 ? 3 : k % 3]!; tree(x, z, s * 1.1, g[0], g[1]); } }
    else if (theme === 'temple') { if (k % 4 === 0) cluster(x, z, 1.5 + rnd() * 1.2, k % 8 ? '#5a7bea' : '#a267ea', k % 8 ? '#dff2ff' : '#ffe1ff'); else if (k % 5 === 1) pillar(x, z, 2.5 + rnd() * 2.5, 0.55, rnd() < 0.7); else if (k % 5 === 2) rock(x, z, 1.4 + rnd() * 1.2, 1.1); else pine(x, z, s, '#3b8f8e', '#b4f0d8'); }
    else if (k % 4 === 0) rock(x, z, 1.6 + rnd() * 1.6, 1.5); else if (k % 5 === 1) cluster(x, z, 1.3 + rnd(), '#a8261a', '#ffb347'); else if (k % 5 === 2) pillar(x, z, 2 + rnd() * 3, 0.55, true); else dead(x, z, s);
  }
  for (let i = 0; i < area * 0.05; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = land.edge(x, z);
    if (e < -0.75 || e > 1.4 || land.riverAt(x, z) || !free(x, z, 2.6)) continue;
    const k = i % 6;
    if (theme === 'forest') { if (k < 3) bush(x, z, 0.8 + rnd() * 0.6, '#2f9444', '#9be36a', k === 1 ? '#ff5a6e' : undefined); else if (k === 3) mushroom(x, z, 0.4 + rnd() * 0.35, '#ff7a6b'); else rock(x, z, 0.4 + rnd() * 0.6); }
    else if (theme === 'temple') { if (k < 2) cluster(x, z, 0.6 + rnd() * 0.4, '#5a8cf0', '#e4f7ff'); else if (k < 4) bush(x, z, 0.7 + rnd() * 0.5, '#4ca58e', '#c0f5dc', k === 2 ? '#fff0a8' : undefined); else rock(x, z, 0.4 + rnd() * 0.6); }
    else if (k < 2) cluster(x, z, 0.5 + rnd() * 0.4, '#c4331c', '#ffc65a'); else rock(x, z, 0.5 + rnd() * 0.8, 0.9);
  }

  /** Whether the open ground lies towards the camera, so that something tall here hides nobody. */
  const behind = (x: number, z: number) => land.edge(x, z + 2) < land.edge(x, z) - 0.4;
  const tall: [number, number][] = [];
  for (let i = 0; i < area * 0.16; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = land.edge(x, z), k = tall.length;
    if (e < -0.5 || e > 4 || !behind(x, z) || land.riverAt(x, z) || !free(x, z, 3) || Math.hypot(x - ax, z - az) < 16.5 || tall.some(([a, b]) => Math.hypot(a - x, b - z) < 2.6)) continue;
    tall.push([x, z]);
    const s = 0.75 + rnd() * 0.45;
    if (theme === 'forest') { if (k % 6 === 5) pillar(x, z, 1.4 + rnd() * 1.6, 0.45, true); else if (k % 6 === 4) mushroom(x, z, 1.1 + rnd() * 0.7, k % 4 ? '#ff6b6b' : '#b97bff'); else if (k % 2) pine(x, z, s, '#1f7a4a', '#6fcf73'); else { const g = greens[k % 10 === 0 ? 3 : k % 3]!; tree(x, z, s, g[0], g[1]); } }
    else if (theme === 'temple') { if (k % 3 === 0) pillar(x, z, 2 + rnd() * 2.6, 0.5, k % 2 > 0); else if (k % 3 === 1) cluster(x, z, 1 + rnd() * 0.7, k % 2 ? '#5a7bea' : '#a267ea', '#eaf6ff'); else pine(x, z, s, '#3b8f8e', '#b4f0d8'); }
    else if (k % 4 === 0) pillar(x, z, 1.5 + rnd() * 2.4, 0.5, true); else if (k % 4 === 1) cluster(x, z, 0.9 + rnd() * 0.6, '#c4331c', '#ffc65a'); else if (k % 4 === 2) dead(x, z, s); else rock(x, z, 0.9 + rnd() * 0.9, 1.4);
  }
  for (let i = 0; i < area * 0.09; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = land.edge(x, z);
    if (e < 0.6 || e > 5 || land.riverAt(x, z)) continue;
    if (theme === 'forest') { if (i % 4 === 3) rock(x, z, 0.5 + rnd() * 0.7); else bush(x, z, 0.9 + rnd() * 0.8, '#2f9444', '#a6e870', i % 4 ? undefined : '#ffd1e0'); }
    else if (theme === 'temple') { if (i % 3) bush(x, z, 0.8 + rnd() * 0.7, '#4ca58e', '#c0f5dc'); else cluster(x, z, 0.6 + rnd() * 0.5, '#5a8cf0', '#e4f7ff'); }
    else if (i % 3) rock(x, z, 0.5 + rnd() * 0.9, 0.9); else cluster(x, z, 0.5 + rnd() * 0.4, '#c4331c', '#ffc65a');
  }
  // Small falls with a pool at their foot, one or two for each clearing.
  const side = falling(theme === 'volcano'), pool = theme === 'volcano' ? liquid('#ff5212', '#ffa52e', '#ffe08a', 0.8, 0.6, 0.86, 1) : liquid('#29a8e8', '#7fdcf7', '#f2feff', 0.8, 0.9, 0.86, 0.9);
  flows.push(pool);
  for (const q of Object.values(level.areas)) for (let n = 0, made = 0; n < 24 && made < (theme === 'volcano' ? 2 : 1); n++) {
    const a = Math.PI * (0.55 + rnd() * 0.9), x = q.x + Math.sin(a) * q.r, z = q.z + Math.cos(a) * q.r, e = land.edge(x, z);
    if (Math.abs(e) > 0.35 || !behind(x, z) || !free(x, z, 3.4) || Math.hypot(x - ax, z - az) < 17 || land.edge(q.x + Math.sin(a + 0.22) * q.r, q.z + Math.cos(a + 0.22) * q.r) < -0.6 || land.edge(q.x + Math.sin(a - 0.22) * q.r, q.z + Math.cos(a - 0.22) * q.r) < -0.6 || level.rivers.some((r) => land.riverAt(x, z) === r)) continue;
    const y = h(x - Math.sin(a) * 0.6, z - Math.cos(a) * 0.6), m = new Mesh(new CircleGeometry(1.9, 28).rotateX(-Math.PI / 2), pool);
    made++; n += 6;
    m.position.set(x, y + 0.09, z); group.add(m);
    // This one runs down over the ground itself.
    const rows = 16, points: number[] = [], index: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i < 5; i++) { const out = -0.4 + (j / rows) * 6.5, w = (i / 4 - 0.5) * (1.9 - (j / rows) * 0.7), px = x + Math.sin(a) * out + Math.cos(a) * w, pz = z + Math.cos(a) * out - Math.sin(a) * w; points.push(px, h(px, pz) + 0.2 + 0.12 * (1 - Math.abs(i - 2) / 2), pz); if (j && i) { const k = j * 5 + i; index.push(k, k - 1, k - 5, k - 5, k - 1, k - 6); } }
    const sheet = new BufferGeometry(); sheet.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); sheet.setAttribute('uv', new BufferAttribute(new Float32Array((points.length / 3) * 2), 2)); sheet.setIndex(index);
    group.add(new Mesh(sheet, side));
    for (let i = 0; i < 9; i++) { const t = a + Math.PI + (i - 4) * 0.42, u = 1.95; at(x, z).solid.add(stones[i % 3]!, rockPaint, { at: [x + Math.sin(t) * u, y + 0.08, z + Math.cos(t) * u], turn: [0, i, 0], size: 0.36 + 0.12 * (i % 3) }); }
  }

  // ---------- Ruins, lanterns and the arena ----------
  const glowing = { forest: '#ffe08a', temple: '#a8e4ff', volcano: '#ff9a3c' }[theme];
  for (const { a, b, w } of roads) {
    const l = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / l, nz = -(b.x - a.x) / l;
    for (const t of [0.42, 0.58]) { const s = t < 0.5 ? 1 : -1, x = a.x + (b.x - a.x) * t + nx * s * (w / 2 - 0.15), z = a.z + (b.z - a.z) * t + nz * s * (w / 2 - 0.15); if (!land.riverAt(x, z) && free(x, z, 2)) lantern(x, z, glowing); }
  }
  const ringed = 14.2 + (theme === 'forest' ? 0 : 0.8);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.22, x = ax + Math.sin(a) * ringed, z = az + Math.cos(a) * ringed;
    if (Math.abs(Math.sin(a)) * ringed < 4.6) continue; // the way in and the way out
    if (theme === 'forest') { pillar(x, z, 2.2 + (i % 3) * 0.7, 0.62, i % 3 > 0); mushroom(x + 0.9, z + 0.4, 0.5, '#7bd6ff', true); }
    else if (theme === 'temple') { pillar(x, z, 5, 0.6, false); at(x, z).glow.add(gem, fade('#6aa8ff', '#f2fbff'), { at: [x, h(x, z) + 6.5, z], size: [0.4, 0.8, 0.4] }); }
    else { pillar(x, z, 4.2 + (i % 2), 0.66, i % 4 === 1); at(x, z).glow.add(small, '#ff8a2a', { at: [x, h(x, z) + 5.6 + (i % 2), z], size: [0.55, 0.7, 0.55] }); }
  }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; at(ax, az).solid.add(slab, i % 2 ? light : dark, { at: [ax + Math.sin(a) * 4.4, h(ax, az) + 0.0, az + Math.cos(a) * 4.4], turn: [0, a, 0], size: [1.05, 0.14, 0.6] }); }
  // Old arches over the way.
  const arch = (x: number, z: number, wide: number) => { const y = h(x, z); for (const s of [-1, 1]) at(x, z).solid.add(column, fade(dark, light, -0.6, 0.6), { at: [x + s * wide, y + 2.1, z], size: [0.55, 4.6, 0.55] }).add(slab, light, { at: [x + s * wide, y + 4.5, z], size: [1.6, 0.5, 1.6] }); at(x, z).solid.add(slab, fade(dark, light, -0.6, 0.6), { at: [x, y + 5, z], size: [wide * 2 + 1.9, 0.75, 1.15] }).add(stones[0]!, light, { at: [x, y + 5.7, z], size: [0.8, 0.6, 0.6] }); at(x, z).glow.add(gem, glowing, { at: [x, y + 5, z + 0.62], size: [0.28, 0.4, 0.16] }); };
  const first = roads[0]!; arch(first.a.x, first.a.z - Object.values(level.areas)[0]!.r - 0.5, first.w / 2 + 0.25);
  // Something large in the distance that says where this is.
  const far = new Batch(), dx = ax, dz = z0 - 60;
  if (theme === 'volcano') { far.add(new CylinderGeometry(0.16, 1, 1, 24, 8, true), (_x, y, _z, out) => { out.set('#3c2633').lerp(o.set('#ff7a2a'), smooth(0.28, 0.5, y)); }, { at: [dx, 22, dz + 4], size: [58, 60, 58] }); }
  else if (theme === 'temple') { for (const [q, w, t] of [[0, 9, 34], [-14, 6, 24], [14, 6, 24], [-26, 5, 16], [26, 5, 16]] as const) { far.add(column, fade('#8a9cc8', '#f3f0ff', -0.5, 0.5), { at: [dx + q, t / 2, dz + 12], size: [w * 0.62, t, w * 0.62] }); far.add(cone, fade('#5a7bd0', '#bfe4ff', -0.5, 0.5), { at: [dx + q, t + w * 0.75, dz + 12], size: [w * 0.85, w * 1.7, w * 0.85] }); } }
  else { far.add(trunk, fade('#6d4a34', '#a77a55', -0.5, 0.5), { at: [dx, 14, dz + 10], size: [7, 38, 7] }); for (const [a, b, d, r] of [[0, 42, 0, 19], [-15, 33, 4, 13], [15, 34, 2, 14], [5, 31, 10, 11]] as const) far.add(ball, fade('#2c8a55', '#93dc7c', -0.9, 0.9), { at: [dx + a, b, dz + 10 + d], size: [r, r * 0.8, r] }); }
  const landmark = far.mesh(clay(0.25, { fog: true }), false); group.add(landmark);

  const solid = clay(0.14, { roughness: 0.82 }), glow = clay(0.75, { roughness: 0.3, flatShading: false });
  for (const t of tiles.values()) for (const [b, m, s] of [[t.solid, solid, true], [t.glow, glow, false]] as const) { const q = b.mesh(m, s); if (q.geometry.getAttribute('position').count) group.add(q); }

  // ---------- Grass and flowers ----------
  const blade = new Batch(), petals = new Batch(), petal = new SphereGeometry(1, 6, 4);
  for (let i = 0; i < 5; i++) { const a = i * 1.26; blade.add(new ConeGeometry(0.07, 0.5, 4), '#ffffff', { at: [Math.cos(a) * 0.13, 0.2, Math.sin(a) * 0.13], turn: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] }); }
  for (let i = 0; i < 5; i++) { const a = i * 1.257; petals.add(petal, '#ffffff', { at: [Math.cos(a) * 0.12, 0.34, Math.sin(a) * 0.12], size: [0.1, 0.045, 0.1] }); }
  petals.add(petal, '#ffd23f', { at: [0, 0.37, 0], size: [0.075, 0.05, 0.075] }).add(new CylinderGeometry(0.02, 0.025, 0.36, 4), '#4c9a34', { at: [0, 0.17, 0] });
  const leafy = new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide, vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0 });
  const scatter = (b: Batch, colors: readonly string[], each: number, size: number) => {
    // One set for each tile as well, for the same reason as above.
    const g = b.mesh(leafy).geometry, spots = new Map<string, number[][]>();
    for (let i = 0; i < area * each; i++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), e = land.edge(x, z);
      if (e > 3.2 || e < -9 || road(x, z) > 0.25 || land.riverAt(x, z) || !free(x, z, 1.3) || Math.hypot(x - ax, z - az) < 13.4 || (e < -3 && rnd() < 0.6)) continue;
      const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; if (!spots.has(k)) spots.set(k, []); spots.get(k)!.push([x, z]);
    }
    for (const list of spots.values()) {
      const mesh = new InstancedMesh(g, leafy, list.length), m = new Matrix4(), q = new Quaternion();
      list.forEach(([x, z], i) => { const s = size * (0.7 + rnd() * 0.6); mesh.setMatrixAt(i, m.compose(new Vector3(x, h(x!, z!), z), q.setFromEuler(new Euler(0, rnd() * TAU, 0)), new Vector3(s, s, s))); mesh.setColorAt(i, c.set(colors[Math.floor(rnd() * colors.length)]!)); });
      mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
    }
  };
  const lush = phone ? 0.55 : 1;
  if (theme === 'forest') { scatter(blade, ['#4fae3a', '#74c84e', '#9bd860'], 0.34 * lush, 1); scatter(petals, ['#ff8fb3', '#ffffff', '#ffb14d', '#b79bff'], 0.07 * lush, 1); }
  else if (theme === 'temple') { scatter(blade, ['#5cbf9e', '#8ee0bd', '#b7f0d2'], 0.28 * lush, 0.95); scatter(petals, ['#a9c8ff', '#ffffff', '#e2b8ff'], 0.06 * lush, 1); }
  else scatter(blade, ['#a24a35', '#c9663a', '#6d4a49'], 0.16 * lush, 0.8);

  // ---------- The way out ----------
  const gate = new Group(), beam = new MeshBasicMaterial({ color: glowing, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }), ey = h(level.exit.x, level.exit.z);
  const rim = new Mesh(new TorusGeometry(1.9, 0.2, 10, 40).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: light, emissive: glowing, emissiveIntensity: 0, roughness: 0.5 })), light0 = new Mesh(new CylinderGeometry(1.55, 1.75, 14, 28, 1, true).translate(0, 7, 0), beam), spin = new Mesh(new RingGeometry(0.7, 1.7, 6, 1).rotateX(-Math.PI / 2), beam);
  rim.position.y = 0.1; spin.position.y = 0.16; gate.add(rim, light0, spin); gate.position.set(level.exit.x, ey, level.exit.z); group.add(gate);

  // ---------- Things that drift in the air ----------
  const { motes } = look, count = Math.round(motes.count * (phone ? 0.6 : 1)), place = new Float32Array(count * 3), tone = new Float32Array(count * 3), box = 26;
  for (let i = 0; i < count; i++) { place.set([rnd() * box, rnd() * 9, rnd() * box], i * 3); c.set(i % 3 ? motes.color : motes.second).toArray(tone, i * 3); }
  const cloud = new BufferGeometry(); cloud.setAttribute('position', new BufferAttribute(place, 3)); cloud.setAttribute('color', new BufferAttribute(tone, 3));
  const drift = new Shader({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { time: { value: 0 }, eye: { value: new Vector3() }, size: { value: motes.size }, rise: { value: motes.rise }, tall: { value: 700 } },
    vertexShader: `attribute vec3 color; uniform float time, size, rise, tall; uniform vec3 eye; varying vec3 tint; varying float glow;
      void main(){ vec3 p = position; float n = p.x*7.0 + p.z*3.0; p.x += sin(time*0.4+n)*0.8; p.z += cos(time*0.33+n*1.3)*0.8; p.y = mod(p.y + time*rise + sin(time*0.7+n)*0.2, 9.0);
      p.xz = mod(p.xz - eye.xz, ${box}.0) - ${box / 2}.0 + eye.xz; p.y += eye.y - 3.0; vec4 v = viewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(size * tall / max(0.5,-v.z), 1.0, 26.0); tint = color; glow = (0.55 + 0.45*sin(time*2.0+n*5.0)) * smoothstep(0.6, 2.5, -v.z); }`,
    fragmentShader: 'varying vec3 tint; varying float glow; void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(tint, smoothstep(0.5, 0.0, d) * glow); }',
  });
  const air = new Points(cloud, drift); air.frustumCulled = false; group.add(air);

  let shine = 0;
  // What is far away behind the hills and in the haze is left out, sooner on phones.
  const distant = group.children.filter((q): q is Mesh => q instanceof Mesh && q.receiveShadow && q !== landmark).map((mesh) => { mesh.geometry.computeBoundingSphere(); const s = (mesh instanceof InstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere)!; return { mesh, x: s.center.x, z: s.center.z, r: s.radius, near: mesh instanceof InstancedMesh ? (phone ? 34 : 60) : mesh.material === ground ? 400 : phone ? 78 : 110 }; });
  return {
    group,
    update(time, dt, eye, open, watched) {
      for (const q of distant) q.mesh.visible = watched.some((w) => Math.hypot(q.x - w.x, q.z - w.z) - q.r < q.near);
      for (const m of flows) m.uniforms.time!.value = time;
      drift.uniforms.time!.value = time; (drift.uniforms.eye!.value as Vector3).set(eye.x, eye.y, eye.z);
      shine += ((open ? 1 : 0) - shine) * Math.min(1, dt * 2);
      beam.opacity = shine * (0.24 + 0.05 * Math.sin(time * 3)); (rim.material as MeshStandardMaterial).emissiveIntensity = shine; light0.visible = spin.visible = shine > 0.01; spin.rotation.y = time * 0.8;
    },
  };
}

/** Shares the corners of a faceted shape, so that light runs smoothly over it. */
function smoothen(g: BufferGeometry): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
}

/** A rock with an uneven outline. */
function stone(seed: number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, 1).deleteAttribute('uv').deleteAttribute('normal'), 1e-3), p = g.getAttribute('position'), v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.9 + 0.13 * Math.sin(v.x * 3 + seed) * Math.cos(v.y * 2.7 + seed * 2) + 0.07 * Math.sin(v.z * 5 + seed)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}
