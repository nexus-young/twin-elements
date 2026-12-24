import {
  AdditiveBlending, type BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, Euler, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OctahedronGeometry, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { EventBus } from '../core/events';
import type { ElementId, Vec3 } from '../core/types';
import { BURST_RADIUS } from './combat';
import { ELEMENTS } from './elements';
import { REACTIONS, type ReactionId } from './reactions';

const MAX = 420, PIECES = 14;
interface Spark { p: Vector3; v: Vector3; life: number; full: number; size: number; fall: number }
interface Wave { group: Group; ring: Mesh<RingGeometry, MeshBasicMaterial>; dome: Mesh<SphereGeometry, MeshBasicMaterial>; pieces: InstancedMesh; time: number; element: ElementId }

/** What rises from the ground around a burst. */
const PIECE: Record<ElementId, () => BufferGeometry> = {
  fire: () => new ConeGeometry(0.34, 1.7, 10).translate(0, 0.8, 0),
  earth: () => new IcosahedronGeometry(0.55, 0).scale(1, 1.5, 1).translate(0, 0.4, 0),
  dendro: () => new SphereGeometry(0.5, 12, 8).scale(0.5, 1.7, 0.16).translate(0, 0.8, 0),
  electro: () => new OctahedronGeometry(0.4, 0).scale(0.45, 2.7, 0.45).translate(0, 1, 0),
  water: () => new SphereGeometry(0.4, 14, 10).scale(1, 1.4, 1).translate(0, 0.6, 0),
  air: () => new TorusGeometry(0.45, 0.09, 8, 20, 4.6).translate(0, 0.9, 0),
  cryo: () => new OctahedronGeometry(0.45, 0).scale(0.7, 2.1, 0.7).translate(0, 0.7, 0),
};

const REACTION_SHAPE: Record<ReactionId, { make: () => BufferGeometry; count: number; size: number; time: number }> = {
  Vaporize: { make: () => new SphereGeometry(0.42, 10, 8), count: 22, size: 1, time: 1 },
  Swirl: { make: () => new TorusGeometry(0.6, 0.11, 6, 14, 2.4).rotateX(Math.PI / 2), count: 24, size: 1, time: 1.1 },
  Crystallize: { make: () => new OctahedronGeometry(0.5, 0).scale(0.75, 1.15, 0.18), count: 12, size: 1, time: 1.2 },
  Melt: { make: () => new OctahedronGeometry(0.3, 0), count: 26, size: 1, time: 0.85 },
  Bloom: { make: () => new SphereGeometry(0.5, 10, 6).scale(0.55, 1.1, 0.14), count: 18, size: 0.9, time: 1.1 },
  Overloaded: { make: () => new IcosahedronGeometry(0.34, 0), count: 30, size: 1, time: 0.8 },
  'Electro-Charged': { make: () => new OctahedronGeometry(0.22, 0).scale(0.4, 4, 0.4), count: 26, size: 1, time: 0.9 },
};

/** Sparks and burst waves. Purely for show: nothing here changes the game. */
export class Effects {
  readonly group = new Group();
  private sparks: Spark[] = [];
  private mesh: InstancedMesh;
  private waves: Wave[] = [];
  private shapes = new Map<ElementId, BufferGeometry>();
  private next = 0;
  private shows: { group: Group; time: number; full: number; move(t: number): void; end(): void }[] = [];
  private matrix = new Matrix4();
  private still = new Quaternion();
  private scale = new Vector3();

  constructor(events: EventBus) {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshBasicMaterial(), MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const zero = new Matrix4().makeScale(0, 0, 0), white = new Color('#fff');
    for (let i = 0; i < MAX; i++) { this.sparks.push({ p: new Vector3(), v: new Vector3(), life: 0, full: 1, size: 0, fall: 0 }); this.mesh.setMatrixAt(i, zero); this.mesh.setColorAt(i, white); }
    this.group.add(this.mesh);
    events.on('burst', ({ element, at }) => this.wave(element, at));
    events.on('switch', ({ element, at }) => this.puff(at, element, 22, 3.6, 0.8));
    events.on('jump', ({ at }) => this.dust(at, 7));
    events.on('land', ({ at }) => this.dust(at, 10));
    events.on('reaction', ({ id, at, pair }) => this.react(id, at, pair));
    events.on('monsterHurt', ({ at, element }) => { const { color, spark } = ELEMENTS[element]; for (let i = 0; i < 7; i++) this.spark({ ...at, y: at.y - 0.6 }, 0, i % 2 ? color : spark, 3.4, 0.085, 0.4, 6); });
    events.on('monsterDefeated', ({ at, element, boss }) => { this.puff(at, element, boss ? 90 : 26, boss ? 11 : 5, 0.7); for (let i = 0; i < (boss ? 40 : 8); i++) this.spark(at, 0.8, '#fff3c0', boss ? 9 : 4, 0.1, 1, 5); });
    events.on('bossShield', ({ needs, at }) => { if (!needs) for (let i = 0; i < 60; i++) this.spark(at, 2, i % 2 ? '#ffffff' : '#ffe58a', 9, 0.16, 0.9, 8); });
    events.on('found', ({ at, element }) => { for (let i = 0; i < 20; i++) this.spark(at, 0, i % 3 ? (element ? ELEMENTS[element].color : '#ffd84f') : '#ffffff', 3.8, 0.09, 0.7, 5); });
    events.on('part', ({ part }) => { const { def, at, on } = part; if (def.kind === 'plate' || def.kind === 'sign' || (def.kind === 'block' && on)) return; const e: ElementId = def.kind === 'crystal' || def.kind === 'sprout' ? def.element : def.kind === 'coil' ? 'electro' : def.kind === 'torch' || def.kind === 'camp' ? 'fire' : def.kind === 'mill' ? 'air' : def.kind === 'bridge' || (def.kind === 'block' && def.what === 'vines') ? 'dendro' : def.kind === 'block' && def.what === 'ice' ? 'cryo' : 'earth'; if (on || def.kind === 'block') this.puff(at, e, 26, 4.5, 1); });
    events.on('felled', ({ at }) => this.dust(at, 16));
    events.on('rose', ({ at }) => { for (let i = 0; i < 30; i++) this.spark(at, 0.3, i % 2 ? '#fff6c8' : '#8ff0a0', 3, 0.1, 0.9, -2); });
    events.on('healed', ({ at }) => { for (let i = 0; i < 12; i++) this.spark(at, 0.4, '#8ff0a0', 1.8, 0.1, 0.8, -2); });
    events.on('mended', ({ at }) => { for (let i = 0; i < 3; i++) this.spark(at, 0.5, '#8ff0a0', 1.4, 0.07, 0.6, -2); });
    events.on('pillar', ({ element, at }) => { this.puff({ ...at, y: at.y - 1 }, element, 24, 4, 0.2); this.dust({ ...at, y: at.y - 1 }, 14); });
    events.on('shrine', ({ element, at }) => this.puff(at, element, 70, 8, 1.6));
    events.on('fell', ({ into, at }) => this.puff(at, into === 'lava' ? 'fire' : 'water', 34, 5, 0.3));
  }

  private spark(at: Vec3, up: number, color: string, speed: number, size: number, life: number, fall: number): void {
    const s = this.sparks[this.next]!, a = Math.random() * Math.PI * 2, k = Math.random() ** 0.5 * speed;
    s.p.set(at.x + Math.cos(a) * 0.25, at.y + up, at.z + Math.sin(a) * 0.25);
    s.v.set(Math.cos(a) * k, speed * (0.35 + Math.random() * 0.75), Math.sin(a) * k);
    s.life = s.full = life * (0.6 + Math.random() * 0.6); s.size = size * (0.6 + Math.random() * 0.8); s.fall = fall;
    this.mesh.setColorAt(this.next, new Color(color));
    this.mesh.instanceColor!.needsUpdate = true;
    this.next = (this.next + 1) % MAX;
  }

  private puff(at: Vec3, element: ElementId, count: number, speed: number, up: number): void {
    const { color, spark } = ELEMENTS[element];
    for (let i = 0; i < count; i++) this.spark(at, up, i % 3 ? color : spark, speed, 0.1, 0.7, element === 'earth' || element === 'water' ? 11 : 4);
  }

  /** Each reaction looks like itself: steam, a whirl of fire, golden plates, a flash of melt, petals, a blast or lightning. */
  private react(id: ReactionId, at: Vec3, pair: readonly [ElementId, ElementId]): void {
    const { color, radius } = REACTIONS[id], group = new Group(), [a, b] = pair.map((e) => ELEMENTS[e].color) as [string, string], tau = Math.PI * 2;
    group.position.set(at.x, at.y, at.z);
    const paint = (c: string, o: number, add = true) => new MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: DoubleSide, blending: add ? AdditiveBlending : undefined });
    const ring = new Mesh(new RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2), paint(color, 0.95)), dome = new Mesh(new SphereGeometry(1, 24, 14), paint(color, 0.3)), shape = REACTION_SHAPE[id], n = shape.count;
    const pieces = new InstancedMesh(shape.make(), new MeshStandardMaterial({ color: '#ffffff', emissive: color, emissiveIntensity: 0.65, roughness: 0.4, transparent: id === 'Vaporize', opacity: id === 'Vaporize' ? 0.7 : 1 }), n);
    for (let i = 0; i < n; i++) pieces.setColorAt(i, new Color(i % 3 === 0 ? color : i % 2 ? a : b));
    pieces.frustumCulled = false; group.add(ring, dome, pieces); this.group.add(group);
    const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), full = shape.time;
    const move = (time: number) => {
      const t = Math.min(1, time / full), out = 1 - (1 - t) ** 3, r = radius * out, up = Math.sin(t * Math.PI) ** 0.6;
      ring.scale.setScalar(Math.max(0.1, r)); ring.material.opacity = 0.95 * (1 - t); dome.scale.setScalar(Math.max(0.1, (id === 'Overloaded' ? 0.7 : 0.35) * r)); dome.material.opacity = 0.34 * (1 - t) ** 2;
      for (let i = 0; i < n; i++) {
        const k = i / n, f = k * tau;
        if (id === 'Vaporize') { p.set(Math.cos(f * 3) * (0.3 + r * 0.25), t * 5 * (0.5 + k), Math.sin(f * 3) * (0.3 + r * 0.25)); e.set(0, f, 0); }
        else if (id === 'Swirl') { const w = f + t * 7; p.set(Math.cos(w) * r * (0.35 + 0.6 * (i % 3) / 2), 0.2 + (i % 4) * 0.45 * up, Math.sin(w) * r * (0.35 + 0.6 * (i % 3) / 2)); e.set(0, -w, 0.6); }
        else if (id === 'Crystallize') { const w = f + t * 2; p.set(Math.cos(w) * 1.7, 0.3 + (i % 2) * 0.8, Math.sin(w) * 1.7); e.set(0, -w + Math.PI / 2, 0); }
        else if (id === 'Melt') { p.set(Math.cos(f * 2) * r * 0.75, up * 1.6 - 0.8 + (i % 2) * 0.4, Math.sin(f * 2) * r * 0.75); e.set(t * 5, f, t * 3); }
        else if (id === 'Bloom') { p.set(Math.cos(f) * (0.4 + r * 0.8), up * 1.5 - 0.5, Math.sin(f) * (0.4 + r * 0.8)); e.set(0.9, -f + Math.PI / 2, t * 2, 'YXZ'); }
        else if (id === 'Overloaded') { const s = Math.acos(1 - 2 * (k * 0.5)); p.set(Math.cos(i * 2.4) * Math.sin(s) * r * 0.8, Math.cos(s) * r * 0.6, Math.sin(i * 2.4) * Math.sin(s) * r * 0.8); e.set(i, t * 6, i * 2); }
        else { p.set(Math.cos(f) * r * 0.9, Math.sin(t * 30 + i * 2) * 0.4, Math.sin(f) * r * 0.9); e.set(0, -f, Math.PI / 2 + Math.sin(i * 3 + t * 20) * 0.6); }
        pieces.setMatrixAt(i, m.compose(p, q.setFromEuler(e), this.scale.setScalar(Math.max(0.001, up * shape.size * (0.7 + 0.5 * ((i * 7) % 5) / 5)))));
      }
      pieces.instanceMatrix.needsUpdate = true;
    };
    move(0.01);
    this.shows.push({ group, time: 0, full, move, end: () => { ring.geometry.dispose(); ring.material.dispose(); dome.geometry.dispose(); dome.material.dispose(); (pieces.material as MeshStandardMaterial).dispose(); pieces.geometry.dispose(); pieces.dispose(); } });
    for (let i = 0; i < 44; i++) this.spark(at, 0.2, i % 3 === 0 ? color : i % 2 ? a : b, id === 'Vaporize' ? 6 : 7.5, 0.13, 0.9, id === 'Vaporize' || id === 'Swirl' ? -1.5 : 6);
  }

  private dust(at: Vec3, count: number): void { for (let i = 0; i < count; i++) this.spark(at, 0.08, '#f3ead2', 1.7, 0.1, 0.4, 1); }

  private wave(element: ElementId, at: Vec3): void {
    const { color, spark } = ELEMENTS[element], group = new Group();
    const glow = (c: string, opacity: number) => new MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, side: DoubleSide, blending: element === 'air' || element === 'cryo' ? undefined : AdditiveBlending });
    const ring = new Mesh(new RingGeometry(0.82, 1, 64).rotateX(-Math.PI / 2), glow(spark, 0.9)), dome = new Mesh(new SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glow(color, 0.2));
    ring.position.y = 0.12;
    if (!this.shapes.has(element)) this.shapes.set(element, PIECE[element]());
    const pieces = new InstancedMesh(this.shapes.get(element)!, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: element === 'earth' ? 0.1 : 0.55, roughness: 0.4, flatShading: ['earth', 'cryo', 'electro'].includes(element), transparent: element === 'water', opacity: element === 'water' ? 0.8 : 1 }), PIECES);
    pieces.frustumCulled = false;
    group.position.set(at.x, at.y, at.z);
    group.add(ring, dome, pieces);
    this.group.add(group);
    this.waves.push({ group, ring, dome, pieces, time: 0, element });
    this.puff(at, element, 46, 7, 0.8);
    this.moveWave(this.waves[this.waves.length - 1]!);
  }

  private moveWave(w: Wave): void {
    const t = Math.min(1, w.time / 0.75), out = 1 - (1 - t) ** 3, r = 0.6 + (BURST_RADIUS - 0.6) * out;
    w.ring.scale.setScalar(r); w.ring.material.opacity = 0.9 * (1 - t);
    w.dome.scale.set(r * 0.96, r * 0.62, r * 0.96); w.dome.material.opacity = 0.2 * (1 - t) ** 1.5;
    const up = Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.7, turn = new Quaternion(), axis = new Vector3(0, 1, 0), lean = new Quaternion(), side = new Vector3(1, 0, 0);
    for (let i = 0; i < PIECES; i++) {
      const a = (i / PIECES) * Math.PI * 2 + (w.element === 'air' ? t * 3 : 0), q = r * (i % 2 ? 0.86 : 0.62), s = up * (i % 2 ? 1 : 0.75) + 1e-4;
      turn.setFromAxisAngle(axis, Math.PI / 2 - a).multiply(lean.setFromAxisAngle(side, 0.38));
      w.pieces.setMatrixAt(i, this.matrix.compose(new Vector3(Math.cos(a) * q, w.element === 'water' || w.element === 'air' ? up * 0.8 : -0.1, Math.sin(a) * q), turn, this.scale.setScalar(s)));
    }
    w.pieces.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]!;
      w.time += dt;
      if (w.time < 0.75) { this.moveWave(w); continue; }
      this.group.remove(w.group);
      w.ring.geometry.dispose(); w.ring.material.dispose(); w.dome.geometry.dispose(); w.dome.material.dispose(); (w.pieces.material as MeshStandardMaterial).dispose(); w.pieces.dispose();
      this.waves.splice(i, 1);
    }
    for (let i = this.shows.length - 1; i >= 0; i--) { const s = this.shows[i]!; s.time += dt; if (s.time < s.full) { s.move(s.time); continue; } this.group.remove(s.group); s.end(); this.shows.splice(i, 1); }
    let busy = false;
    this.sparks.forEach((s, i) => {
      if (s.life <= 0) return;
      busy = true;
      s.life -= dt; s.v.y -= s.fall * dt; s.v.multiplyScalar(1 - 1.6 * dt); s.p.addScaledVector(s.v, dt);
      this.mesh.setMatrixAt(i, this.matrix.compose(s.p, this.still, this.scale.setScalar(s.life > 0 ? s.size * Math.min(1, (s.life / s.full) * 1.8) : 0)));
    });
    if (busy) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
