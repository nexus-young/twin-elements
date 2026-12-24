import {
  AdditiveBlending, type BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OctahedronGeometry, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { EventBus } from '../core/events';
import type { ElementId, Vec3 } from '../core/types';
import { BURST_RADIUS } from './combat';
import { ELEMENTS } from './elements';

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

/** Sparks and burst waves. Purely for show: nothing here changes the game. */
export class Effects {
  readonly group = new Group();
  private sparks: Spark[] = [];
  private mesh: InstancedMesh;
  private waves: Wave[] = [];
  private shapes = new Map<ElementId, BufferGeometry>();
  private next = 0;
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
