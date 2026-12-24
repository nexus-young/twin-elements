import type RAPIER from '@dimforge/rapier3d-compat';
import { Color, Group, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BURST_RADIUS } from '../combat/combat';
import { ELEMENTS } from '../combat/elements';
import type { EventBus } from '../core/events';
import type { ElementId, Vec3 } from '../core/types';
import { Batch } from './batch';
import type { IslandDef } from './islands/types';
import { GROUPS, type Physics } from './physics';
import { groundHeight } from './terrain';

/** Balls and crates that heroes can push and bursts throw about. */
export class LooseThings {
  readonly group = new Group();
  readonly items: { body: RAPIER.RigidBody; mesh: Mesh; home: Vec3; from: Vector3; turn: Quaternion }[] = [];

  constructor(private island: IslandDef, physics: Physics, events: EventBus) {
    const { RAPIER, world } = physics, paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const ball = new Batch().add(new SphereGeometry(0.62, 28, 20), (x, _y, z, out) => { out.copy(new Color(['#ff6b5e', '#fff7e8', '#ffc83d', '#fff7e8', '#38b6e8', '#fff7e8'][Math.floor(((Math.atan2(z, x) / Math.PI + 1) / 2) * 5.999)]!)); }, { at: [0, 0, 0] });
    const crate = new Batch().add(new RoundedBoxGeometry(1, 1, 1, 3, 0.1), '#c08a52', { at: [0, 0, 0] });
    for (const s of [-1, 1]) for (const [w, h, d, x, y, z] of [[1.06, 0.16, 1.06, 0, s * 0.4, 0], [0.16, 1.02, 1.06, s * 0.4, 0, 0]] as const) crate.add(new RoundedBoxGeometry(w, h, d, 2, 0.05), '#96653a', { at: [x, y, z] });
    const shape = { ball: ball.mesh(paint).geometry, crate: crate.mesh(paint).geometry };
    for (const { kind, x, z } of island.loose) {
      const home = { x, y: groundHeight(island, x, z) + 0.8, z };
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setAngularDamping(kind === 'ball' ? 0.6 : 1.4).setLinearDamping(0.25).setCcdEnabled(true));
      world.createCollider((kind === 'ball' ? RAPIER.ColliderDesc.ball(0.62).setRestitution(0.65).setDensity(0.6) : RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setRestitution(0.1).setDensity(1)).setFriction(0.7).setCollisionGroups(GROUPS.loose), body);
      const mesh = new Mesh(shape[kind], paint);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.items.push({ body, mesh, home, from: new Vector3(home.x, home.y, home.z), turn: new Quaternion() });
    }
    events.on('burst', ({ element, at }) => this.blow(element, at));
  }

  private blow(element: ElementId, at: Vec3): void {
    for (const { body } of this.items) {
      const p = body.translation(), dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz) || 1;
      if (d > BURST_RADIUS + 0.6 || Math.abs(p.y - at.y) > 4) continue;
      const k = ELEMENTS[element].push * body.mass() * (1.15 - d / (BURST_RADIUS + 0.6)) ;
      body.applyImpulse({ x: (dx / d) * k, y: k * 0.75, z: (dz / d) * k }, true);
      body.applyTorqueImpulse({ x: (dz / d) * k * 0.12, y: 0, z: (-dx / d) * k * 0.12 }, true);
    }
  }

  beforeStep(): void {
    for (const it of this.items) {
      const p = it.body.translation();
      it.from.set(p.x, p.y, p.z);
      if (p.y < this.island.seaLevel - 1.5) { it.body.setTranslation(it.home, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); it.from.set(it.home.x, it.home.y, it.home.z); }
    }
  }

  draw(blend: number): void {
    for (const it of this.items) {
      const p = it.body.translation(), r = it.body.rotation();
      it.mesh.position.set(it.from.x + (p.x - it.from.x) * blend, it.from.y + (p.y - it.from.y) * blend, it.from.z + (p.z - it.from.z) * blend);
      it.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
