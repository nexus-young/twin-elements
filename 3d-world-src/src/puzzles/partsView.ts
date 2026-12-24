import {
  AdditiveBlending, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, OctahedronGeometry, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Adventure, Flower } from '../adventure/adventure';
import { ELEMENTS } from '../combat/elements';
import type { ElementId } from '../core/types';
import { elementPlate } from '../monsters/looks';
import { Batch, type Paint } from '../world/batch';
import { clay } from '../world/clay';
import { random, smooth } from '../world/terrain';
import { LOOKS } from '../world/themes';
import type { Part } from './parts';

const fade = (low: string, high: string, y0 = -1, y1 = 1): Paint => { const a = new Color(low), b = new Color(high); return (_x, y, _z, out) => { out.lerpColors(a, b, smooth(y0, y1, y)); }; };
const TAU = Math.PI * 2;
const ball = new SphereGeometry(1, 14, 10), pebble = new IcosahedronGeometry(1, 1), gem = new OctahedronGeometry(1, 0), post = new CylinderGeometry(1, 1, 1, 16), cone = new ConeGeometry(1, 1, 10), slab = new RoundedBoxGeometry(1, 1, 1, 3, 0.1), ring = (r: number, t: number) => new TorusGeometry(r, t, 8, 30).rotateX(Math.PI / 2);

interface View { root: Object3D; update(p: Part, time: number, dt: number): void }

/** Draws the puzzles of a level. Each kind has its own builder, which returns how it moves. */
export class PartsView {
  readonly group = new Group();
  private views: View[];
  private solid = clay(0.18);
  private stone: [string, string];
  private rnd = random(9);
  private floes: InstancedMesh;
  private flowers = new Map<Flower, Group>();

  constructor(private a: Adventure) {
    this.stone = LOOKS[a.level.theme].stone;
    this.views = a.parts.list.map((p) => { const v = this.build(p); v.root.position.set(p.at.x, p.at.y, p.at.z); if ('turn' in p.def) v.root.rotation.y = p.def.turn ?? 0; this.group.add(v.root); return v; });
    this.floes = new InstancedMesh(new CylinderGeometry(1.55, 1.4, 0.22, 9), clay(0.35, { vertexColors: false, color: '#e2f6ff', roughness: 0.25 }), 40); this.floes.count = 0; this.floes.frustumCulled = false; this.group.add(this.floes);
  }

  private bright(power = 0.9): MeshStandardMaterial { return clay(power, { roughness: 0.35 }); }
  private mesh(b: Batch, m: MeshStandardMaterial = this.solid): Mesh { return b.mesh(m); }

  private build(p: Part): View {
    const { def } = p, [dark, light] = this.stone, stone = fade(dark, light, -0.6, 0.6), root = new Group(), still = () => {};
    switch (def.kind) {
      case 'plate': {
        const color = def.heavy ? '#8a5f34' : '#f2c14e', rim = this.mesh(new Batch().add(ring(1.12, 0.16), stone, { at: [0, 0.06, 0] })), top = new Batch().add(post, fade(color, def.heavy ? '#c08a4a' : '#ffe08a', -0.5, 0.5), { at: [0, 0.1, 0], size: [1, 0.2, 1] }), m = this.bright(0.2);
        if (def.heavy) top.add(slab, '#5d3e22', { at: [0, 0.22, 0], turn: [0, Math.PI / 4, 0], size: [0.75, 0.08, 0.75] }); else for (const k of [-1, 1]) top.add(ball, '#fff6dc', { at: [k * 0.24, 0.2, 0], size: [0.15, 0.04, 0.3] });
        const q = this.mesh(top, m); root.add(rim, q); return { root, update: (s) => { q.position.y = -0.14 * s.k; m.emissiveIntensity = 0.2 + 0.8 * s.k; } };
      }
      case 'torch': {
        const b = new Batch().add(slab, light, { at: [0, 0.12, 0], size: [0.95, 0.3, 0.95] }).add(post, stone, { at: [0, 0.68, 0], size: [0.22, 1, 0.22] }).add(new CylinderGeometry(0.5, 0.25, 0.4, 14), fade(dark, '#ffcf6a', -0.2, 0.2), { at: [0, 1.28, 0] }).add(pebble, '#3a2a2a', { at: [0, 1.45, 0], size: [0.38, 0.12, 0.38] });
        root.add(this.mesh(b)); const f = this.flame(1); f.position.y = 1.45; root.add(f); return { root, update: (s, t) => { this.flicker(f, s.k, t + p.index); } };
      }
      case 'crystal': {
        const { color, spark } = ELEMENTS[def.element], base = new Batch().add(post, stone, { at: [0, 0.18, 0], size: [0.72, 0.4, 0.72] }).add(new CylinderGeometry(0.34, 0.56, 0.45, 8), light, { at: [0, 0.55, 0] }), m = this.bright(0.12), stoneM = this.mesh(new Batch().add(gem, fade(color, spark, -0.9, 0.9), { at: [0, 0, 0], size: [0.42, 0.78, 0.42] }).add(gem, fade(color, spark, -0.9, 0.9), { at: [0.3, -0.35, 0.1], turn: [0, 0, -0.5], size: [0.18, 0.4, 0.18] }).add(gem, fade(color, spark, -0.9, 0.9), { at: [-0.28, -0.35, -0.1], turn: [0, 0, 0.5], size: [0.18, 0.42, 0.18] }), m);
        const left = new Mesh(new TorusGeometry(0.85, 0.06, 8, 40), new MeshBasicMaterial({ color: spark })); left.rotation.x = Math.PI / 2; left.position.y = 0.45;
        const mark = this.emblem(def.element, 0.62); mark.position.y = 2.75; root.add(this.mesh(base), stoneM, left, mark);
        return { root, update: (s, t) => { stoneM.position.y = 1.5 + Math.sin(t * 1.8 + p.index) * 0.07 + s.k * 0.12; stoneM.rotation.y = t * (0.4 + s.k * 2); m.emissiveIntensity = 0.12 + s.k * 1.4; const hold = def.hold ?? 0; left.visible = s.on && hold > 0; if (left.visible) { const k = Math.max(0.02, Math.min(1, s.left / hold)); left.scale.set(k, k, 1); } mark.visible = !s.on; } };
      }
      case 'coil': {
        const b = new Batch().add(post, stone, { at: [0, 0.16, 0], size: [0.72, 0.34, 0.72] }).add(post, '#5d5470', { at: [0, 1, 0], size: [0.16, 1.5, 0.16] }), m = this.bright(0.15), top = this.mesh(new Batch().add(ball, fade('#8a4be0', '#f3d4ff', -0.8, 0.8), { at: [0, 2, 0], size: 0.4 }), m); for (let i = 0; i < 4; i++) b.add(ring(0.42 - i * 0.05, 0.075), i % 2 ? '#d9903c' : '#ffc46a', { at: [0, 0.55 + i * 0.3, 0] });
        const arcs = new Mesh(new TorusGeometry(0.62, 0.03, 5, 9), new MeshBasicMaterial({ color: '#e9b8ff', transparent: true, blending: AdditiveBlending, depthWrite: false })), mark = this.emblem('electro', 0.6); arcs.position.y = 2; mark.position.y = 2.95; root.add(this.mesh(b), top, arcs, mark);
        return { root, update: (s, t) => { m.emissiveIntensity = 0.15 + s.k * 1.6; arcs.visible = s.k > 0.1; arcs.rotation.set(Math.sin(t * 13) * 2, t * 17, Math.cos(t * 11) * 2); mark.visible = !s.on; } };
      }
      case 'mill': {
        const b = new Batch().add(new CylinderGeometry(0.42, 0.72, 2.6, 12), fade('#e2d4b8', '#fffaf0', -1.3, 1.3), { at: [0, 1.3, 0] }).add(cone, fade('#2c9c8c', '#7be0c8', -0.5, 0.5), { at: [0, 2.95, 0], size: [0.66, 0.8, 0.66] }), sails = new Batch(); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; sails.add(slab, '#fff6e2', { at: [-Math.sin(a) * 0.85, Math.cos(a) * 0.85, 0], turn: [0, 0, a], size: [0.46, 1.35, 0.07] }); } sails.add(ball, '#ffc94d', { at: [0, 0, 0.06], size: 0.17 });
        const wheel = this.mesh(sails), mark = this.emblem('air', 0.6); wheel.position.set(0, 2.35, 0.7); mark.position.y = 3.9; root.add(this.mesh(b), wheel, mark); let turn = 0; return { root, update: (s, _t, dt) => { turn += dt * (0.25 + s.k * 7); wheel.rotation.z = turn; mark.visible = !s.on; } };
      }
      case 'block': return this.block(p);
      case 'sprout': {
        const small = this.mesh(new Batch().add(ball, fade('#3a9a45', '#a9e86a', -0.8, 0.8), { at: [0.2, 0.32, 0], turn: [0, 0, -0.8], size: [0.13, 0.36, 0.06] }).add(ball, fade('#3a9a45', '#a9e86a', -0.8, 0.8), { at: [-0.2, 0.32, 0], turn: [0, 0, 0.8], size: [0.13, 0.36, 0.06] }).add(ball, '#8a5b35', { at: [0, 0.02, 0], size: [0.55, 0.16, 0.55] })), big = new Batch().add(post, '#4fae45', { at: [0, 0.7, 0], size: [0.12, 1.5, 0.12] }), m = this.bright(0.35); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; big.add(ball, fade('#ff7fb0', '#ffe3ef', -0.8, 0.8), { at: [Math.cos(a) * 0.42, 1.6, Math.sin(a) * 0.42], turn: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], size: [0.34, 0.1, 0.26] }); } big.add(ball, '#ffd84f', { at: [0, 1.62, 0], size: [0.22, 0.16, 0.22] });
        const grown = this.mesh(big, m), mark = this.emblem(def.element, 0.6); mark.position.y = 1.5; root.add(small, grown, mark); return { root, update: (s, t) => { const k = Math.max(0.001, s.k); grown.scale.setScalar(k + Math.sin(k * Math.PI) * 0.2); grown.rotation.z = Math.sin(t * 1.6) * 0.05; small.scale.setScalar(1 + s.k * 0.4); mark.visible = !s.on; mark.position.y = 1.5 + Math.sin(t * 2.2) * 0.06; } };
      }
      case 'door': {
        const w = def.w, frame = new Batch(), leaf = new Batch(); for (const k of [-1, 1]) frame.add(post, stone, { at: [k * (w / 2 - 0.35), 1.6, 0], size: [0.62, 4.6, 0.62] }).add(slab, light, { at: [k * (w / 2 - 0.35), 4, 0], size: [1.55, 0.45, 1.55] }); 
        for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) leaf.add(slab, fade(dark, light, -0.7, 0.7), { at: [x * w * 0.215, 0.85 + y * 1.55, 0], size: [w * 0.42, 1.5, 0.62] }); leaf.add(slab, light, { at: [0, 3.25, 0], size: [w * 0.88, 0.35, 0.8] });
        const n = Math.max(1, def.needs.length); root.add(this.mesh(frame), this.mesh(leaf)); const door = root.children[1]!, lights = def.needs.map((_, i) => { const l = new Mesh(gem, new MeshBasicMaterial({ color: '#6b5a5a' })); l.scale.set(0.24, 0.34, 0.24); l.position.set((i - (n - 1) / 2) * 0.8, 2.35, 0.42); door.add(l); const back = l.clone(); back.position.z = -0.42; door.add(back); return l; });
        // One lamp for each thing the door waits for.
        return { root, update: (s, t) => { door.position.y = -4.3 * smooth(0, 1, s.k); if (s.k > 0 && s.k < 1) door.position.x = Math.sin(t * 60) * 0.03; lights.forEach((l, i) => (l.material as MeshBasicMaterial).color.set(this.a.parts.active(def.needs[i]!) || s.on ? '#ffe066' : '#6b5a66')); door.visible = s.k < 0.99; } };
      }
      case 'bridge': {
        const b = new Batch(), n = Math.round(def.long / 1.3); for (let i = 0; i < n; i++) { const z = ((i + 0.5) / n - 0.5) * def.long; if (def.style === 'leaf') b.add(ball, fade(i % 2 ? '#3f9d43' : '#4bae4a', '#b4ec74', -0.6, 0.8), { at: [0, -0.13, z], size: [def.w / 2 + 0.15, 0.16, 0.86] }); else b.add(slab, fade(dark, light, -0.5, 0.5), { at: [0, -0.13, z], size: [def.w + (i % 2) * 0.25, 0.34, 1.22] }); } if (def.style === 'leaf') b.add(post, '#2f7d3a', { at: [0, -0.2, 0], turn: [Math.PI / 2, 0, 0], size: [0.14, def.long, 0.14] });
        const m = this.mesh(b); root.add(m); return { root, update: (s) => { m.visible = s.k > 0.01; const k = smooth(0, 1, s.k); m.position.y = (1 - k) * -1.6; m.scale.z = Math.max(0.01, def.style === 'leaf' ? k : 1); } };
      }
      case 'lift': case 'mover': {
        const m = this.bright(0.35), w = def.w, b = new Batch().add(slab, fade(dark, light, -0.5, 0.5), { at: [0, -0.12, 0], size: [w, 0.4, w] }).add(slab, light, { at: [0, 0.03, 0], size: [w * 0.82, 0.12, w * 0.82] }), glow = this.mesh(new Batch().add(gem, fade('#6fd6ff', '#ffffff', -1, 1), { at: [0, -0.62, 0], size: [0.42, 0.55, 0.42] }).add(ring(w * 0.3, 0.05), '#a8ecff', { at: [0, 0.1, 0] }), m);
        root.add(this.mesh(b), glow); return { root, update: (s, t) => { root.position.set(s.at.x, s.at.y, s.at.z); m.emissiveIntensity = def.kind === 'mover' || s.on ? 0.9 + 0.2 * Math.sin(t * 4) : 0.15; } };
      }
      case 'ledge': { const { w, up } = def, grass = this.a.level.theme === 'forest' ? '#7fce55' : light, b = new Batch().add(slab, stone, { at: [0, up / 2 - 0.15, 0], size: [w, up, w] }).add(slab, grass, { at: [0, up - 0.08, 0], size: [w * 1.06, 0.26, w * 1.06] }); for (let i = 0; i < 5; i++) b.add(slab, dark, { at: [(this.rnd() - 0.5) * w * 0.7, up * (0.2 + this.rnd() * 0.55), w / 2 + 0.01], size: [0.55, 0.25, 0.08] }); root.add(this.mesh(b)); return { root, update: still }; }
      case 'chest': {
        const b = new Batch().add(slab, fade('#8a4f2b', '#c98548', -0.5, 0.5), { at: [0, 0.36, 0], size: [1.25, 0.7, 0.86] }), lid = new Batch().add(new CylinderGeometry(0.44, 0.44, 1.25, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), '#b56d3a', { at: [0, 0, 0.42], turn: [Math.PI / 2, 0, 0] }), gold = '#ffd257'; for (const x of [-0.45, 0.45]) { b.add(slab, gold, { at: [x, 0.36, 0.02], size: [0.14, 0.74, 0.9] }); lid.add(slab, gold, { at: [x, 0.2, 0.42], size: [0.14, 0.5, 0.9] }); } lid.add(slab, gold, { at: [0, 0, 0.88], size: [0.28, 0.32, 0.12] });
        const top = this.mesh(lid), shine = new Mesh(new CylinderGeometry(0.75, 0.4, 2.2, 18, 1, true).translate(0, 1.1, 0), new MeshBasicMaterial({ color: '#ffe58a', transparent: true, opacity: 0, side: DoubleSide, depthWrite: false, blending: AdditiveBlending })), lock = this.emblemLock(); top.position.set(0, 0.7, -0.42); shine.position.y = 0.5; lock.position.set(0, 1.75, 0); root.add(this.mesh(b), top, shine, lock);
        return { root, update: (s, t) => { top.rotation.x = -1.9 * smooth(0, 1, s.k); (shine.material as MeshBasicMaterial).opacity = Math.sin(Math.min(1, s.k) * Math.PI) * 0.6 + (s.on ? 0.12 : 0); lock.visible = !s.on && !this.a.parts.ready(def.needs); lock.position.y = 1.75 + Math.sin(t * 2) * 0.05; } };
      }
      case 'sign': { const b = new Batch().add(post, '#7d5236', { at: [0, 0.5, 0], size: [0.08, 1.1, 0.08] }).add(slab, '#c08a52', { at: [0, 1.15, 0.02], turn: [-0.1, 0, 0.03], size: [1.05, 0.66, 0.12] }); for (let i = 0; i < 3; i++) b.add(slab, '#6b4326', { at: [-0.06 + (i % 2) * 0.05, 1.3 - i * 0.15, 0.1], turn: [-0.1, 0, 0.03], size: [0.68 - i * 0.12, 0.055, 0.02] }); const m = this.mesh(b), { x, z } = this.beside(p); m.position.set(x - p.at.x, this.a.height(x, z) - p.at.y, z - p.at.z); root.add(m); return { root, update: still }; }
      case 'camp': {
        const b = new Batch(); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; b.add(pebble, stone, { at: [Math.cos(a) * 0.72, 0.1, Math.sin(a) * 0.72], size: [0.24, 0.18, 0.22] }); } for (const a of [0, 2.1, 4.2]) b.add(post, '#7a4a2c', { at: [Math.cos(a) * 0.22, 0.24, Math.sin(a) * 0.22], turn: [Math.sin(a) * 0.95, 0, -Math.cos(a) * 0.95], size: [0.09, 0.95, 0.09] }); b.add(post, '#f0e2c0', { at: [1.25, 1.2, 0], size: [0.06, 2.5, 0.06] });
        const flag = this.mesh(new Batch().add(slab, fade('#ff6a3a', '#ff8f4a', -0.5, 0.5), { at: [0.24, 0.2, 0], size: [0.5, 0.4, 0.05] }).add(slab, fade('#2a9bee', '#5fbcff', -0.5, 0.5), { at: [0.7, 0.2, 0], size: [0.5, 0.4, 0.05] })), f = this.flame(1.15); flag.position.set(1.28, 1.95, 0); f.position.y = 0.28; root.add(this.mesh(b), flag, f);
        return { root, update: (s, t) => { this.flicker(f, 0.0 + s.k, t + p.index); flag.rotation.y = Math.sin(t * 2.4) * 0.22; flag.position.y = 0.6 + 1.35 * s.k; } };
      }
    }
  }

  /** A sign stands beside the way, on the side with room. */
  private beside(p: Part): { x: number; z: number } { let best = { x: p.at.x, z: p.at.z }, high = -Infinity; for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, x = p.at.x + Math.cos(a) * 2.6, z = p.at.z + Math.sin(a) * 2.6, e = this.a.edge(x, z); if (e < -0.7 && e > high && this.a.parts.open(x, z, 0.8)) { high = e; best = { x, z }; } } return best; }

  private emblem(e: ElementId, s: number): Mesh { const m = new Mesh(new PlaneGeometry(s, s), new MeshBasicMaterial({ map: elementPlate(e), transparent: true, side: DoubleSide, depthWrite: false })); m.onBeforeRender = (_r, _s, cam) => { m.quaternion.copy(cam.quaternion); const up = m.parent; if (up) m.quaternion.premultiply(up.getWorldQuaternion(new Quaternion()).invert()); m.updateMatrixWorld(); }; return m; }
  private emblemLock(): Mesh { return this.mesh(new Batch().add(slab, '#ffd257', { at: [0, 0, 0], size: [0.46, 0.4, 0.2] }).add(new TorusGeometry(0.16, 0.05, 8, 18, Math.PI), '#d9a62e', { at: [0, 0.18, 0] }).add(ball, '#6b4326', { at: [0, 0, 0.11], size: [0.06, 0.09, 0.03] })); }

  private flame(s: number): Group { const g = new Group(); for (const [c, w, h] of [['#ff5a1f', 0.36, 1], ['#ffb03a', 0.25, 0.74], ['#fff2a8', 0.14, 0.46]] as const) { const m = new Mesh(new LatheGeometry([[0, 0], [w, 0.16 * h], [w * 0.82, 0.42 * h], [w * 0.3, 0.8 * h], [0, h]].map(([a, b]) => new Vector2(a! * s, b! * s)), 10), new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false })); m.renderOrder = 3; g.add(m); } return g; }
  private flicker(g: Object3D, k: number, t: number): void { g.visible = k > 0.02; g.children.forEach((c, i) => { const f = 1 + 0.14 * Math.sin(t * (13 + i * 3) + i); c.scale.set(k * (2 - f), k * f, k * (2 - f)); c.rotation.set(Math.sin(t * 5 + i) * 0.09, t, Math.cos(t * 6 + i) * 0.09); }); }

  private block(p: Part): View {
    const def = p.def as Extract<Part['def'], { kind: 'block' }>, root = new Group(), { w } = def, b = new Batch(), r = this.rnd, m = clay(def.what === 'ice' || def.what === 'permafrost' ? 0.35 : 0.18, def.what === 'ice' ? { transparent: true, opacity: 0.86, roughness: 0.15 } : { roughness: def.what === 'metal' ? 0.45 : 0.7, metalness: 0 }), n = Math.ceil(w / 0.9);
    if (def.what === 'flames') {
      const fires: Group[] = []; for (let i = 0; i < n * 2; i++) { const f = this.flame(1.7 + r() * 0.7); f.position.set(((i + 0.5) / (n * 2) - 0.5) * w, 0, (i % 2 ? 0.3 : -0.3) + (r() - 0.5) * 0.3); fires.push(f); root.add(f); } const bed = this.mesh(new Batch().add(slab, '#3a2028', { at: [0, 0.02, 0], size: [w, 0.12, 1.3] })); root.add(bed);
      return { root, update: (s, t) => fires.forEach((f, i) => this.flicker(f, s.k, t + i * 1.7)) };
    }
    if (def.what === 'vines') { for (let i = 0; i < n * 2; i++) { const x = ((i + 0.5) / (n * 2) - 0.5) * w; b.add(post, i % 2 ? '#2f7d3a' : '#48963f', { at: [x, 1.7, (r() - 0.5) * 0.5], turn: [(r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.5], size: [0.13, 4, 0.13] }); for (let k = 0; k < 6; k++) b.add(ball, fade('#2f8f3c', '#a9e86a', -0.8, 0.8), { at: [x + (r() - 0.5) * 0.7, 0.3 + k * 0.6, (r() - 0.5) * 0.9], turn: [r() * 2, r() * 3, r() * 2], size: [0.36, 0.13, 0.24] }); if (i % 3 === 0) b.add(ball, '#ff8fb8', { at: [x, 1 + r() * 2, 0.45], size: 0.13 }); } }
    else if (def.what === 'rock') { for (let i = 0; i < n * 3; i++) b.add(pebble, fade(this.stone[0], this.stone[1], -0.7, 0.8), { at: [((i % n) + 0.5) / n * w - w / 2, 0.5 + Math.floor(i / n) * 1.1, (r() - 0.5) * 0.4], turn: [r() * 3, r() * 3, r() * 3], size: [0.78, 0.74, 0.72] }); for (let i = 0; i < 5; i++) b.add(slab, '#ffcf6a', { at: [(r() - 0.5) * w * 0.7, 0.8 + r() * 1.8, 0.62], turn: [0, 0, r() * 3], size: [0.5, 0.06, 0.1] }); }
    else if (def.what === 'metal') { for (let i = 0; i < n; i++) b.add(slab, fade('#68738c', '#c3cde0', -0.5, 0.5), { at: [((i + 0.5) / n - 0.5) * w, 1.6, 0], size: [w / n - 0.05, 3.5, 0.55] }); for (const y of [0.7, 2.5]) { b.add(slab, '#4b5469', { at: [0, y, 0], size: [w, 0.34, 0.75] }); for (let i = 0; i < n * 2; i++) for (const z of [-0.4, 0.4]) b.add(ball, '#ffd257', { at: [((i + 0.5) / (n * 2) - 0.5) * w, y, z], size: 0.08 }); } }
    else { const deep = def.what === 'permafrost'; for (let i = 0; i < n * 3; i++) { const row = Math.floor(i / n); b.add(deep ? slab : gem, fade(deep ? '#5a8fd0' : '#8ccdf5', '#f6fdff', -0.6, 0.8), { at: [((i % n) + 0.5 + (row % 2) * 0.3) / n * w - w / 2, 0.5 + row * 1.05, (r() - 0.5) * 0.4], turn: [r() * 0.6, r() * 3, r() * 0.6], size: deep ? [1.05, 1.2, 0.95] : [0.62, 1.05, 0.62] }); } if (deep) for (let i = 0; i < n; i++) b.add(gem, '#ffffff', { at: [((i + 0.5) / n - 0.5) * w, 3.5, 0], size: [0.24, 0.7, 0.24] }); }
    const q = this.mesh(b, m); root.add(q);
    return { root, update: (s) => { q.visible = s.k > 0.01; q.scale.set(1, Math.max(0.01, s.k), 1); if (s.on && s.left > 0) m.emissiveIntensity = 1.2; else m.emissiveIntensity = def.what === 'ice' || def.what === 'permafrost' ? 0.35 : 0.18; } };
  }

  update(time: number, dt: number): void {
    this.a.parts.list.forEach((p, i) => this.views[i]!.update(p, time, dt));
    const m = new Matrix4(), q = new Quaternion(); this.floes.count = this.a.parts.floes.length;
    this.a.parts.floes.forEach((f, i) => { const s = Math.min(1, f.left * 1.5); this.floes.setMatrixAt(i, m.compose(new Vector3(f.at.x, f.at.y - 0.12, f.at.z), q.setFromAxisAngle(new Vector3(0, 1, 0), f.at.x * 3), new Vector3(s, 1, s))); }); this.floes.instanceMatrix.needsUpdate = true;
    for (const f of this.a.flowers) { let g = this.flowers.get(f); if (!g) { g = this.bloom(); g.position.set(f.at.x, f.at.y, f.at.z); this.flowers.set(f, g); this.group.add(g); } const k = Math.min(1, f.left * 2, (12 - f.left) * 4 + 0.05); g.scale.set(k * (1 + f.pop * 0.35), k * (1 - f.pop * 0.45), k * (1 + f.pop * 0.35)); g.rotation.y = Math.sin(time * 1.5) * 0.1; }
    for (const [f, g] of this.flowers) if (!this.a.flowers.includes(f)) { this.group.remove(g); this.flowers.delete(f); }
  }
  private bloomShape: BufferGeometry | null = null;
  private bloom(): Group { if (!this.bloomShape) { const b = new Batch().add(post, '#4fae45', { at: [0, 0.2, 0], size: [0.16, 0.45, 0.16] }); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.add(ball, fade('#ff6fa8', '#ffe0ee', -0.9, 0.9), { at: [Math.cos(a) * 0.75, 0.46, Math.sin(a) * 0.75], turn: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], size: [0.55, 0.11, 0.4] }); } b.add(ball, '#ffd84f', { at: [0, 0.5, 0], size: [0.5, 0.18, 0.5] }); this.bloomShape = b.mesh(this.solid).geometry; } const g = new Group(), m = new Mesh(this.bloomShape, this.solid); m.castShadow = true; g.add(m); return g; }
}
