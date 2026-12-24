import { Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Adventure } from '../adventure/adventure';
import { ELEMENTS } from '../combat/elements';
import type { EventBus } from '../core/events';
import type { Vec3 } from '../core/types';
import { elementPlate } from '../monsters/looks';
import { clay } from '../world/clay';

const MAX = 90, UP = new Vector3(0, 1, 0);
interface Shard { p: Vector3; v: Vector3; time: number; coin: boolean; to: () => Vec3 }

/** The gems that lie in a level, and the shards and coins that fly to the heroes from monsters and chests. */
export class GemView {
  readonly group = new Group();
  private gems = new Map<string, Group>();
  private shards: Shard[] = [];
  private meshes: readonly InstancedMesh[];
  private body = new OctahedronGeometry(0.36, 0).scale(0.85, 1.2, 0.85);

  constructor(private a: Adventure, events: EventBus, found: ReadonlySet<string>) {
    for (const g of a.gemsLeft.values()) {
      const color = g.element ? ELEMENTS[g.element].color : '#ffcf3f', root = new Group(), old = found.has(g.id);
      const m = new Mesh(this.body, clay(0.55, { vertexColors: false, color: new Color(color).lerp(new Color('#ffffff'), old ? 0.55 : 0.12), roughness: 0.15, flatShading: true, transparent: old, opacity: old ? 0.6 : 1 })); m.castShadow = true; root.add(m);
      if (g.element) { const mark = new Mesh(new PlaneGeometry(0.42, 0.42), new MeshBasicMaterial({ map: elementPlate(g.element), transparent: true, depthWrite: false })); mark.position.y = 0.85; mark.onBeforeRender = (_r, _s, cam) => { mark.quaternion.copy(cam.quaternion); mark.updateMatrixWorld(); }; root.add(mark); }
      root.position.set(g.x, a.height(g.x, g.z) + (g.up ?? 0) + 0.85, g.z); this.gems.set(g.id, root); this.group.add(root);
    }
    this.meshes = [new OctahedronGeometry(0.17, 0).scale(0.85, 1.25, 0.85), new CylinderGeometry(0.2, 0.2, 0.07, 14).rotateX(Math.PI / 2)].map((shape, i) => { const m = new InstancedMesh(shape, i ? clay(0.55, { vertexColors: false, color: '#f0a81e', roughness: 0.3 }) : new MeshBasicMaterial({ color: '#ffd84f' }), MAX); m.count = 0; m.frustumCulled = false; this.group.add(m); return m; });
    events.on('monsterDefeated', ({ at, gems, boss }) => this.drop(at, boss ? 34 : 3 + gems * 2));
    events.on('part', ({ part }) => { if (part.on && part.def.kind === 'chest') this.drop({ ...part.at, y: part.at.y + 0.6 }, 18, true); });
  }

  private drop(at: Vec3, count: number, coin = false): void {
    for (let i = 0; i < count && this.shards.length < MAX; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 3.5, who = i % 2 ? 1 : 0; this.shards.push({ p: new Vector3(at.x, at.y + 0.7, at.z), v: new Vector3(Math.cos(a) * s, 5 + Math.random() * 4, Math.sin(a) * s), time: -Math.random() * 0.3, coin, to: () => this.a.hero(who).position }); }
  }

  update(time: number, dt: number): void {
    let i = 0;
    for (const [id, g] of this.gems) { if (!this.a.gemsLeft.has(id)) { this.group.remove(g); this.gems.delete(id); continue; } g.children[0]!.rotation.y = time * 1.6 + i; g.children[0]!.position.y = Math.sin(time * 2.2 + i++) * 0.1; }
    const m = new Matrix4(), q = new Quaternion().setFromAxisAngle(UP, time * 5), one = new Vector3(1, 1, 1);
    for (let n = this.shards.length - 1; n >= 0; n--) {
      const s = this.shards[n]!; s.time += dt;
      if (s.time < 0.75) { s.v.y -= 20 * dt; s.p.addScaledVector(s.v, dt); const y = this.a.height(s.p.x, s.p.z) + 0.25; if (s.p.y < y) { s.p.y = y; s.v.y = Math.abs(s.v.y) * 0.45; s.v.x *= 0.6; s.v.z *= 0.6; } }
      else { const to = s.to(), t = new Vector3(to.x, to.y + 0.9, to.z).sub(s.p), l = t.length(); if (l < 0.5 || s.time > 4) { this.shards.splice(n, 1); continue; } s.p.addScaledVector(t, Math.min(1, ((8 + (s.time - 0.75) * 22) * dt) / l)); }
    }
    this.meshes.forEach((mesh, kind) => { let n = 0; for (const s of this.shards) if (s.coin === !!kind) mesh.setMatrixAt(n++, m.compose(s.p, q, one)); mesh.count = n; mesh.instanceMatrix.needsUpdate = true; });
  }
}
