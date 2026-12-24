import type RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Vec3 } from '../core/types';
import { GROUPS, type Physics } from '../world/physics';

const DISTANCE = 7.2, BALL = 0.28, LOW = -0.25, HIGH = 1.25, REST = 0.36;

/** A third-person camera that trails one hero and never ends up inside the scenery. */
export class FollowCamera {
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 700);
  yaw = 0;
  pitch = REST;
  /** How far back the camera sits right now. Shorter when something is in the way. */
  distance = DISTANCE;
  private focus = new Vector3();
  private sinceLook = 9;
  private jolt = 0;
  private away = 0;
  private time = 0;
  private probe: RAPIER.Ball;

  constructor(private physics: Physics, start: Vec3) {
    this.probe = new physics.RAPIER.Ball(BALL);
    this.focus.set(start.x, start.y + 1.35, start.z);
  }

  /** Turned by hand: a swipe, a mouse drag or the camera keys. */
  look(yaw: number, pitch: number): void {
    if (!yaw && !pitch) return;
    this.yaw += yaw;
    this.pitch = Math.min(HIGH, Math.max(LOW, this.pitch + pitch));
    this.sinceLook = 0;
  }

  /** Shakes the view for a moment. 0.1 is a nudge, 0.7 the fall of a boss. */
  shake(k: number): void { this.jolt = Math.min(0.8, Math.max(this.jolt, k)); }

  /** strafe is the sideways part of the stick, which gently turns the view so that players rarely have to. `keep` names a yaw to drift to and how much further back to stand, during a fight. */
  update(target: Vec3, strafe: number, moving: boolean, dt: number, keep: { yaw: number; back: number } | null = null): void {
    this.time += dt;
    this.sinceLook += dt;
    if (this.sinceLook > 1.2) {
      if (keep) this.yaw += Math.atan2(Math.sin(keep.yaw - this.yaw), Math.cos(keep.yaw - this.yaw)) * (1 - Math.exp(-1.9 * dt));
      else this.yaw -= strafe * 0.95 * dt;
      if (moving) this.pitch += (REST - this.pitch) * (1 - Math.exp(-1.2 * dt));
    }
    const follow = 1 - Math.exp(-14 * dt), rise = 1 - Math.exp(-7 * dt), y = target.y + 1.35 + this.away * 0.42; // bosses are tall
    if (Math.hypot(target.x - this.focus.x, target.z - this.focus.z) > 9) this.focus.set(target.x, y, target.z);
    this.focus.x += (target.x - this.focus.x) * follow;
    this.focus.z += (target.z - this.focus.z) * follow;
    this.focus.y += (y - this.focus.y) * rise;

    this.away += ((keep?.back ?? 0) - this.away) * (1 - Math.exp(-1.5 * dt));
    const reach = DISTANCE + this.away, flat = Math.cos(this.pitch), dir = { x: Math.sin(this.yaw) * flat, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * flat };
    const hit = this.physics.world.castShape(this.focus, { x: 0, y: 0, z: 0, w: 1 }, dir, this.probe, 0.02, reach, true, undefined, GROUPS.camera);
    const room = Math.max(0.9, hit ? hit.time_of_impact - 0.05 : reach);
    // Move in at once, so nothing is ever seen from the inside, but ease back out.
    this.distance = room < this.distance ? room : this.distance + (room - this.distance) * (1 - Math.exp(-3.5 * dt));
    this.camera.position.set(this.focus.x + dir.x * this.distance, this.focus.y + dir.y * this.distance, this.focus.z + dir.z * this.distance);
    this.camera.lookAt(this.focus);
    if (this.jolt > 0.005) { const t = this.time * 34, k = this.jolt * 0.09; this.camera.rotateX(Math.sin(t) * k); this.camera.rotateY(Math.sin(t * 1.31 + 1) * k); this.camera.rotateZ(Math.sin(t * 0.83 + 2) * k * 0.6); this.jolt *= Math.exp(-6.5 * dt); }
  }

  frame(width: number, height: number): void {
    const aspect = width / height, fov = aspect < 0.75 ? 62 : aspect < 1.2 ? 54 : 48;
    if (this.camera.aspect === aspect && this.camera.fov === fov) return;
    this.camera.aspect = aspect; this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
