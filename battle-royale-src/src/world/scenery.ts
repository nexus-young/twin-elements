import {
  BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4,
  Mesh, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, type Paint } from './batch';
import type { Biome, IslandDef } from './islands/types';
import type { Physics } from './physics';
import { groundHeight, influence, random, smooth } from './terrain';

const TAU = Math.PI * 2;
const fade = (low: string, high: string, y0: number, y1: number): Paint => { const a = new Color(low), b = new Color(high); return (_x, y, _z, out) => { out.lerpColors(a, b, smooth(y0, y1, y)); }; };

const GROUND: Record<Biome, [string, string]> = {
  temple: ['#d9cfa8', '#cfc192'], fire: ['#6a4a48', '#83564b'], earth: ['#c8a468', '#b98f55'], dendro: ['#4fae3f', '#3f9c3a'],
  electro: ['#a184cf', '#8f72c4'], air: ['#8fd88a', '#a6e39a'], water: ['#e6d6a0', '#d9c78e'], cryo: ['#eef6ff', '#d8eafc'],
};

/** Small soft triangles, so the meadow has a drawn look up close. */
function meadowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, n = 256, rnd = random(3);
  canvas.width = canvas.height = n;
  c.fillStyle = '#fff'; c.fillRect(0, 0, n, n);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const x = i * 32 + (j % 2) * 16 + rnd() * 5, y = j * 32 + 6 + rnd() * 5, up = (i + j) % 2 ? 1 : -1;
    c.fillStyle = rnd() > 0.5 ? 'rgba(0,60,0,.045)' : 'rgba(255,255,200,.0)';
    c.beginPath(); c.moveTo(x + 7, y + 8 - 6 * up); c.lineTo(x + 14, y + 8 + 6 * up); c.lineTo(x, y + 8 + 6 * up); c.fill();
  }
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function buildGround(island: IslandDef, physics: Physics): Mesh {
  const size = (island.radius + 12) * 2, n = 150;
  const g = new PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position'), colors = new Float32Array(p.count * 3), uv = g.getAttribute('uv');
  const c = new Color(), other = new Color(), rnd = random(island.seed);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = groundHeight(island, x, z);
    p.setY(i, y);
    uv.setXY(i, x / 6, z / 6);
    const wave = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2);
    c.set('#6cc24a').lerp(other.set('#8ed35c'), wave * 0.7 + rnd() * 0.12);
    // Sandy paths from the middle to every land.
    let path = 1 - smooth(4.2, 5.4, Math.hypot(x, z));
    for (const zone of island.zones) {
      const l = Math.hypot(zone.x, zone.z), along = (x * zone.x + z * zone.z) / l, off = Math.abs((x * zone.z - z * zone.x) / l + Math.sin(along * 0.35) * 0.7);
      if (along > 0 && along < l) path = Math.max(path, 1 - smooth(1.1, 1.9, off));
    }
    c.lerp(other.set('#e9d8a0'), path * 0.9);
    for (const zone of island.zones) { const k = smooth(0.35, 0.75, influence(zone, x, z)); if (k) { const [a, b] = GROUND[zone.biome]; c.lerp(other.set(rnd() > 0.5 ? a : b), k * (zone.biome === 'dendro' || zone.biome === 'air' ? 0.75 : 1)); } }
    for (const pool of island.pools) { const k = 1 - smooth(pool.radius * 0.9, pool.radius + 1.1, Math.hypot(x - pool.x, z - pool.z)); c.lerp(other.set(pool.kind === 'lava' ? '#3c2a2f' : '#c9e3d6'), k); }
    c.lerp(other.set('#f1e2b0'), smooth(island.radius - 5.5, island.radius - 3, Math.hypot(x, z)));
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new (p.constructor as typeof import('three').BufferAttribute)(colors, 3));
  g.computeVertexNormals();
  physics.ground(new Float32Array(p.array), new Uint32Array(g.index!.array));
  const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: meadowTexture() }));
  mesh.receiveShadow = true;
  return mesh;
}

/** A rock with a slightly uneven outline. */
function stone(seed: number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal'), 1e-3), p = g.getAttribute('position'), v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.88 + 0.13 * Math.sin(v.x * 3 + seed) * Math.cos(v.y * 2.7 + seed * 2) + 0.07 * Math.sin(v.z * 5 + seed)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

export interface Scenery {
  group: Group;
  /** Glows as shrines are lit, 0 to 1. */
  setTempleLight(k: number): void;
  update(time: number): void;
}

export function buildScenery(island: IslandDef, physics: Physics): Scenery {
  const group = new Group(), rnd = random(island.seed), solid = new Batch(), glow = new Batch();
  const h = (x: number, z: number) => groundHeight(island, x, z);
  const zone = (b: Biome) => island.zones.find((z) => z.biome === b)!;
  group.add(buildGround(island, physics));

  const sphere = new SphereGeometry(1, 20, 14), trunk = new CylinderGeometry(0.72, 1, 1, 12, 3), stones = [stone(1), stone(2.4), stone(4.1)], gem = new OctahedronGeometry(1, 0);
  gem.computeVertexNormals();
  const rock = (x: number, z: number, r: number, low: string, high: string, flat = 0.75) => {
    solid.add(stones[Math.floor(rnd() * 3)]!, fade(low, high, -0.6, 0.9), { at: [x, h(x, z) + r * 0.25, z], turn: [rnd() * 0.4, rnd() * TAU, rnd() * 0.4], size: [r, r * flat, r * 0.92] });
    if (r > 0.45) physics.ball({ x, y: h(x, z) + r * 0.12, z }, r * 0.84);
  };
  const crystal = (x: number, z: number, r: number, tall: number, lean: number, color: string, tip: string) =>
    glow.add(gem, fade(color, tip, -0.6, 1), { at: [x, h(x, z) + tall * 0.42, z], turn: [Math.cos(lean) * 0.22, lean, Math.sin(lean) * 0.22], size: [r, tall, r] });
  const roundTree = (x: number, z: number, s: number, low: string, high: string) => {
    const y = h(x, z);
    solid.add(trunk, fade('#7a4a2c', '#a5714a', -0.5, 0.5), { at: [x, y + 0.9 * s, z], size: [0.3 * s, 2 * s, 0.3 * s] });
    const leaves = fade(low, high, -0.9, 0.9);
    for (const [a, b, c, r] of [[0, 2.7, 0, 1.25], [-0.75, 2.15, 0.25, 0.85], [0.7, 2.2, -0.3, 0.9], [0.15, 2.05, 0.75, 0.78], [-0.1, 2.1, -0.8, 0.78]] as const) solid.add(sphere, leaves, { at: [x + a * s, y + b * s, z + c * s], size: [r * s, r * s * 0.88, r * s] });
    physics.pillar({ x, y: y + 1 * s, z }, 1.1 * s, 0.34 * s);
    physics.ball({ x, y: y + 2.45 * s, z }, 1.3 * s);
  };
  const pine = (x: number, z: number, s: number, low: string, high: string) => {
    const y = h(x, z), cone = new ConeGeometry(1, 1, 16, 4);
    solid.add(trunk, '#8a5a3a', { at: [x, y + 0.4 * s, z], size: [0.24 * s, 1 * s, 0.24 * s] });
    [[1.25, 1.5, 1.35], [1.0, 1.35, 2.2], [0.7, 1.2, 3.0]].forEach(([r, t, up]) => solid.add(cone, fade(low, high, -0.5, 0.5), { at: [x, y + up! * s, z], size: [r! * s, t! * s, r! * s] }));
    physics.pillar({ x, y: y + 1.6 * s, z }, 1.7 * s, 0.55 * s);
  };
  const mushroom = (x: number, z: number, s: number, cap: string) => {
    const y = h(x, z), hat = new LatheGeometry([[0, 0.62], [0.5, 0.52], [0.88, 0.26], [1, 0], [0.9, -0.1], [0.4, -0.02], [0, 0]].map(([a, b]) => new Vector2(a, b)), 20);
    solid.add(trunk, '#fff3dc', { at: [x, y + 0.5 * s, z], size: [0.26 * s, 1.1 * s, 0.26 * s] });
    solid.add(hat, fade('#fff1e0', cap, -0.1, 0.1), { at: [x, y + 1.0 * s, z], size: s });
    for (let i = 0; i < 6; i++) { const a = i * 1.05, r = i ? 0.58 : 0; solid.add(sphere, '#fffaf0', { at: [x + Math.cos(a) * r * s, y + (1.0 + (i ? 0.44 : 0.6)) * s, z + Math.sin(a) * r * s], size: [0.13 * s, 0.07 * s, 0.13 * s] }); }
    if (s > 0.9) { physics.pillar({ x, y: y + 0.5 * s, z }, 0.5 * s, 0.24 * s); physics.pillar({ x, y: y + 1.25 * s, z }, 0.22 * s, 0.82 * s); }
  };

  /** A random spot in a land, off the path in and away from the shrine. */
  const spot = (q: { x: number; z: number }, near: number, far: number): [number, number] => {
    for (;;) {
      const a = rnd() * TAU, r = near + rnd() * (far - near), x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, l = Math.hypot(q.x, q.z);
      const outside = (x * q.x + z * q.z) / l - l, aside = Math.abs((x * q.z - z * q.x) / l);
      if ((outside > 1.5 || aside > 2.8) && island.shrines.every((s) => Math.hypot(s.x - x, s.z - z) > 3) && island.pools.every((p) => Math.hypot(p.x - x, p.z - z) > p.radius + 1.3)) return [x, z];
    }
  };

  // ---------- The temple ----------
  const T = zone('temple'), ty = T.height, cream = fade('#d8c8a4', '#f6ecd2', -0.5, 0.5), slab = (w: number, t: number, d: number) => new RoundedBoxGeometry(w, t, d, 3, Math.min(t, w, d) * 0.22);
  const block = (x: number, y: number, z: number, w: number, t: number, d: number, paint: Paint = cream) => { solid.add(slab(w, t, d), paint, { at: [T.x + x, ty + y, T.z + z] }); physics.box({ x: T.x + x, y: ty + y, z: T.z + z }, { x: w / 2, y: t / 2, z: d / 2 }); };
  for (let i = 0; i < 4; i++) block(0, 0.05 + i * 0.3, 0.2 - i * 0.05, 15 - i * 1.5, 0.5, 12.4 - i * 1.5);
  const floor = 1.2;
  for (const x of [-4, 4]) for (const z of [-3, 0.2, 3.4]) {
    solid.add(new CylinderGeometry(0.5, 0.6, 3.9, 18), fade('#dccba6', '#fff5dd', -2, 2), { at: [T.x + x, ty + floor + 2, T.z + z] });
    for (const y of [0.2, 3.95]) solid.add(slab(1.5, 0.4, 1.5), '#f3e6c4', { at: [T.x + x, ty + floor + y, T.z + z] });
    physics.pillar({ x: T.x + x, y: ty + floor + 2, z: T.z + z }, 2.1, 0.6);
  }
  block(0, floor + 4.45, 0.2, 10.4, 0.7, 8.8);
  solid.add(new SphereGeometry(1, 40, 14, 0, TAU, 0, Math.PI / 2), fade('#2f9b8e', '#72dcc4', -0.1, 0.9), { at: [T.x, ty + floor + 4.7, T.z + 0.2], size: [3.9, 2.6, 3.6] });
  physics.ball({ x: T.x, y: ty + floor + 3.6, z: T.z + 0.2 }, 3.5);
  solid.add(new TorusGeometry(3.85, 0.22, 10, 40), '#ffd76a', { at: [T.x, ty + floor + 4.85, T.z + 0.2], turn: [Math.PI / 2, 0, 0], size: [1.02, 0.95, 1] });
  solid.add(sphere, '#ffe08a', { at: [T.x, ty + floor + 7.55, T.z + 0.2], size: 0.42 });
  block(0, floor + 2, -3.3, 7, 4, 0.8);
  // The sealed door, which brightens with every shrine.
  const doorPaint = new MeshStandardMaterial({ color: '#2c6f77', emissive: '#7dffe6', emissiveIntensity: 0.12, roughness: 0.4 });
  const arch = new Mesh(new CylinderGeometry(1.5, 1.5, 0.16, 32, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), doorPaint), door = new Mesh(new RoundedBoxGeometry(3, 2.2, 0.16, 2, 0.04), doorPaint);
  arch.position.set(T.x, ty + floor + 2.2, T.z - 2.85); door.position.set(T.x, ty + floor + 1.1, T.z - 2.85);
  group.add(arch, door);

  // ---------- Elemental lands ----------
  const F = zone('fire'), pool = island.pools.find((p) => p.kind === 'lava')!;
  for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU + 0.2, r = pool.radius + 1.4 + rnd() * 0.8; if (Math.cos(a - 0.78) < 0.72) rock(pool.x + Math.cos(a) * r, pool.z + Math.sin(a) * r, 0.7 + rnd() * 0.9, '#33252c', '#6d4a49'); }
  const cone = new CylinderGeometry(0.9, 4, 5, 24, 6, true), vx = F.x - 9, vz = F.z - 9;
  solid.add(cone, (_x, y, _z, out) => { out.set('#4a3238').lerp(new Color('#ff7a2a'), smooth(1.4, 2.6, y)); }, { at: [vx, h(vx, vz) + 1.9, vz] });
  physics.pillar({ x: vx, y: h(vx, vz) + 1.9, z: vz }, 2.4, 2.8);
  glow.add(sphere, '#ff8a2a', { at: [vx, h(vx, vz) + 4.1, vz], size: [1, 0.35, 1] });
  for (let i = 0; i < 7; i++) { const [x, z] = spot(F, 6, 10.5); crystal(x, z, 0.24, 0.9 + rnd() * 0.5, rnd() * TAU, '#e23b16', '#ffc04a'); }

  const E = zone('earth');
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = 7 + rnd() * 2.6; if (Math.abs(Math.sin(a)) > 0.3 || Math.cos(a) < 0) rock(E.x + Math.cos(a) * r, E.z + Math.sin(a) * r, 0.9 + rnd() * 1.1, '#8a5c34', '#d9ab6c', 1.1); }
  for (const [x, z] of [[-4, -5], [-4.5, 4.6]] as const) for (let i = 0; i < 4; i++) rock(E.x + x + rnd() * 0.3, E.z + z + rnd() * 0.3, 1.5 - i * 0.02, '#a8743f', '#e6bd7c', 0.55);
  for (let i = 0; i < 9; i++) { const [x, z] = spot(E, 5, 9); crystal(x, z, 0.3, 1.1 + rnd() * 0.8, rnd() * TAU, '#e0951c', '#ffe58a'); }

  const D = zone('dendro');
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.35, r = 8.4 + rnd() * 2; if (Math.cos(a + 0.8) > -0.86 || i % 2) roundTree(D.x + Math.cos(a) * r, D.z + Math.sin(a) * r, 1.15 + rnd() * 0.55, '#1f8a3c', '#7bd64a'); }
  for (let i = 0; i < 9; i++) { const [x, z] = spot(D, 3.4, 8.4); mushroom(x, z, 0.5 + rnd() * 1.1, ['#ff6b6b', '#ff9f43', '#c86bff'][i % 3]!); }

  const L = zone('electro');
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU, r = 5.6 + rnd() * 2.6; if (Math.sin(a) > -0.75) { crystal(L.x + Math.cos(a) * r, L.z + Math.sin(a) * r, 0.5 + rnd() * 0.3, 1.8 + rnd() * 1.9, rnd() * TAU, '#6a2bd0', '#f0b0ff'); physics.pillar({ x: L.x + Math.cos(a) * r, y: h(L.x, L.z) + 0.9, z: L.z + Math.sin(a) * r }, 1.2, 0.42); } }

  const W = zone('water'), lake = island.pools.find((p) => p.kind === 'water')!;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; if (Math.cos(a) > -0.6) rock(lake.x + Math.cos(a) * (lake.radius + 1.1), lake.z + Math.sin(a) * (lake.radius + 1.1), 0.5 + rnd() * 0.5, '#7d95a0', '#c9dbe0'); }
  for (let i = 0; i < 7; i++) { const a = rnd() * TAU, r = 2 + rnd() * 3; solid.add(new CylinderGeometry(1, 1, 0.08, 20, 1, false, 0.3, TAU - 0.6), '#4fb85a', { at: [lake.x + Math.cos(a) * r, W.height - 0.2, lake.z + Math.sin(a) * r], turn: [0, rnd() * TAU, 0], size: [0.6, 1, 0.6] }); if (i % 2) solid.add(sphere, fade('#ff8fc0', '#ffe3ef', -0.5, 0.8), { at: [lake.x + Math.cos(a) * r, W.height - 0.02, lake.z + Math.sin(a) * r], size: [0.24, 0.18, 0.24] }); }

  const C = zone('cryo');
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU, r = 8.6 + rnd() * 2; if (Math.cos(a - 2.36) < 0.86) pine(C.x + Math.cos(a) * r, C.z + Math.sin(a) * r, 1 + rnd() * 0.5, '#5aa9b8', '#f4fbff'); }
  for (let i = 0; i < 9; i++) { const [x, z] = spot(C, 3.8, 7.4); crystal(x, z, 0.34, 1.1 + rnd() * 1.1, rnd() * TAU, '#5cb5ee', '#f2fdff'); }

  // Floating stones to climb from the windy hill, best with Air's glide.
  const A = zone('air'), cloud = fade('#cfe6f7', '#ffffff', -0.8, 0.5);
  ([[-3.4, 1.0, -6.0], [-7.2, 2.0, -6.6], [-10.8, 3.0, -4.6], [-12.4, 4.0, -0.6]] as const).forEach(([x, y, z]) => {
    const px = A.x + x, py = A.height + y, pz = A.z + z;
    solid.add(new CylinderGeometry(1.5, 1.2, 0.5, 20, 1), fade('#8c7258', '#8edb6d', 0.05, 0.25), { at: [px, py, pz] });
    for (const [a, b, r] of [[-0.9, 0.2, 0.7], [0.8, 0.5, 0.75], [0, -0.7, 0.8], [0.2, 0.3, 0.9]] as const) solid.add(sphere, cloud, { at: [px + a, py - 0.55, pz + b], size: [r, r * 0.6, r] });
    physics.pillar({ x: px, y: py - 0.1, z: pz }, 0.35, 1.45);
  });
  const mills: Group[] = [];
  for (const [x, z] of [[4.6, 3.2], [-0.5, 6.2]] as const) {
    const px = A.x + x, pz = A.z + z, y = h(px, pz);
    solid.add(new CylinderGeometry(0.62, 1.05, 4, 18), fade('#e9dcc3', '#fffaf0', -2, 2), { at: [px, y + 1.9, pz] });
    solid.add(new ConeGeometry(0.95, 1.1, 18), fade('#2c9c8c', '#66d6bd', -0.5, 0.5), { at: [px, y + 4.4, pz] });
    physics.pillar({ x: px, y: y + 2, z: pz }, 2.2, 0.95);
    const sails = new Batch();
    for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4; sails.add(new RoundedBoxGeometry(0.62, 1.9, 0.08, 2, 0.03), '#fff6e2', { at: [-Math.sin(a) * 1.15, Math.cos(a) * 1.15, 0], turn: [0, 0, a] }); }
    sails.add(sphere, '#ffc94d', { at: [0, 0, 0.05], size: 0.22 });
    const wheel = new Group(), dir = Math.atan2(-A.x, -A.z);
    wheel.add(sails.mesh(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
    wheel.position.set(px + Math.sin(dir) * 1.0, y + 3.6, pz + Math.cos(dir) * 1.0); wheel.rotation.order = 'YXZ'; wheel.rotation.y = dir;
    mills.push(wheel); group.add(wheel);
  }

  // ---------- The meadow ----------
  const clear = (x: number, z: number, gap: number) => {
    if (Math.hypot(x, z) < 8 + gap || Math.hypot(x, z) > island.radius - 6) return false;
    return island.zones.every((q) => {
      const l = Math.hypot(q.x, q.z), along = (x * q.x + z * q.z) / l;
      return Math.hypot(x - q.x, z - q.z) > q.flat + 2.6 + gap && (along < 0 || Math.abs((x * q.z - z * q.x) / l) > 2.2 + gap);
    });
  };
  const planted: [number, number][] = [], shades = [['#2f9e44', '#8fe05a'], ['#2a9a6a', '#8ff0b0'], ['#f08cae', '#ffd9e6'], ['#3aa648', '#b4e65a']] as const;
  for (let tries = 0; tries < 900 && planted.length < 34; tries++) {
    const x = (rnd() * 2 - 1) * 45, z = (rnd() * 2 - 1) * 45;
    if (Math.abs(x) < 9 && z > 0 && z < 19) continue; // open ground behind the start, where the cameras first stand
    if (!clear(x, z, 1) || planted.some(([a, b]) => Math.hypot(a - x, b - z) < 4.2)) continue;
    planted.push([x, z]);
    if (planted.length % 5 === 4) rock(x, z, 0.8 + rnd() * 0.7, '#8d9a94', '#cfd8cc');
    else { const [a, b] = shades[planted.length % 4]!; roundTree(x, z, 0.95 + rnd() * 0.5, a, b); }
  }
  // Lanterns beside the paths.
  for (const q of island.zones) {
    const l = Math.hypot(q.x, q.z), x = (q.x / l) * 13.5 + (q.z / l) * 2.3, z = (q.z / l) * 13.5 - (q.x / l) * 2.3, y = h(x, z);
    solid.add(new CylinderGeometry(0.08, 0.12, 1.7, 10), '#8a6a4c', { at: [x, y + 0.8, z] }); solid.add(slab(0.62, 0.14, 0.62), '#5e4632', { at: [x, y + 2.12, z] });
    glow.add(new RoundedBoxGeometry(0.42, 0.42, 0.42, 2, 0.1), '#ffd978', { at: [x, y + 1.84, z] });
    physics.pillar({ x, y: y + 0.9, z }, 1, 0.14);
  }
  // Round paving stones in the middle.
  for (let i = 0; i < 26; i++) { const ring = i < 1 ? 0 : i < 9 ? 1.7 : 3.4, a = i < 9 ? (i / 8) * TAU : ((i - 9) / 17) * TAU; solid.add(new CylinderGeometry(0.58, 0.62, 0.12, 14), i % 3 ? '#efe3c2' : '#dccda4', { at: [Math.cos(a) * ring, h(0, 0) + 0.0, Math.sin(a) * ring], turn: [0, a, 0] }); }

  group.add(solid.mesh(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })));
  const glowing = new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.35 });
  glowing.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;'); };
  group.add(glow.mesh(glowing));

  // Grass and flowers, drawn many at a time.
  const scatter = (g: BufferGeometry, colors: string[], count: number, size: number, ok: (x: number, z: number) => boolean) => {
    const mesh = new InstancedMesh(g, new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide, vertexColors: g.hasAttribute('color') }), count), m = new Matrix4(), c = new Color();
    let n = 0;
    for (let tries = 0; tries < count * 8 && n < count; tries++) {
      const x = (rnd() * 2 - 1) * 46, z = (rnd() * 2 - 1) * 46;
      if (!ok(x, z)) continue;
      const s = size * (0.7 + rnd() * 0.6);
      mesh.setMatrixAt(n, m.compose(new Vector3(x, h(x, z), z), new Quaternion().setFromEuler(new Euler(0, rnd() * TAU, 0)), new Vector3(s, s, s)));
      mesh.setColorAt(n++, c.set(colors[Math.floor(rnd() * colors.length)]!));
    }
    mesh.count = n; mesh.receiveShadow = true; mesh.frustumCulled = false;
    group.add(mesh);
  };
  const blades = new Batch();
  for (let i = 0; i < 5; i++) { const a = i * 1.26; blades.add(new ConeGeometry(0.07, 0.5, 4), '#ffffff', { at: [Math.cos(a) * 0.13, 0.2, Math.sin(a) * 0.13], turn: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] }); }
  const onGrass = (x: number, z: number) => clear(x, z, -1.2) || (Math.hypot(x - D.x, z - D.z) < D.flat && Math.hypot(x - D.x, z - D.z) > 2.5);
  scatter(blades.mesh(glowing).geometry, ['#58b03c', '#7cc850', '#9bd860'], 900, 0.95, onGrass);
  const flower = new Batch(), petal = new SphereGeometry(1, 7, 4);
  for (let i = 0; i < 5; i++) { const a = i * 1.257; flower.add(petal, '#ffffff', { at: [Math.cos(a) * 0.12, 0.36, Math.sin(a) * 0.12], size: [0.1, 0.045, 0.1] }); }
  flower.add(petal, '#ffd23f', { at: [0, 0.39, 0], size: [0.075, 0.05, 0.075] }).add(new CylinderGeometry(0.02, 0.025, 0.36, 5), '#4c9a34', { at: [0, 0.17, 0] });
  scatter(flower.mesh(glowing).geometry, ['#ff8fb3', '#ffffff', '#ffb14d', '#b79bff', '#ff6f6f'], 220, 1, onGrass);

  return {
    group,
    setTempleLight: (k) => { doorPaint.emissiveIntensity = 0.12 + k * 1.5; },
    update: (time) => { mills.forEach((m, i) => { m.rotation.z = time * (0.7 + i * 0.2); }); },
  };
}
