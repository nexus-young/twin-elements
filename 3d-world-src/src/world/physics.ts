import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../core/types';

export const STEP = 1 / 60;
export const GRAVITY = -24;

// Collision groups: who a thing is, and what it bumps into.
const group = (is: number, hits: number) => ((is << 16) | hits) >>> 0;
const SCENERY = 1, HERO = 2, LOOSE = 4;
export const GROUPS = {
  scenery: group(SCENERY, SCENERY | HERO | LOOSE),
  hero: group(HERO, SCENERY | LOOSE),
  loose: group(LOOSE, SCENERY | HERO | LOOSE),
  /** For the camera, which only minds the scenery. */
  camera: group(HERO, SCENERY),
};

export type Physics = ReturnType<typeof wrap>;

export async function createPhysics() {
  await RAPIER.init();
  return wrap(new RAPIER.World({ x: 0, y: GRAVITY, z: 0 }));
}

function wrap(world: RAPIER.World) {
  world.timestep = STEP;
  const fixed = (desc: RAPIER.ColliderDesc) => world.createCollider(desc.setCollisionGroups(GROUPS.scenery));
  const turnY = (a: number) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
  const balls = new Map<number, RAPIER.Ball>(), still = { x: 0, y: 0, z: 0, w: 1 };
  return {
    RAPIER, world,
    /** Whether a ball here touches no scenery. */
    free: (at: Vec3, radius: number): boolean => {
      let ball = balls.get(radius);
      if (!ball) balls.set(radius, (ball = new RAPIER.Ball(radius)));
      return !world.intersectionWithShape(at, still, ball, undefined, GROUPS.camera);
    },
    ground: (points: Float32Array, index: Uint32Array) => fixed(RAPIER.ColliderDesc.trimesh(points, index)),
    pillar: (at: Vec3, halfHeight: number, radius: number) => fixed(RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(at.x, at.y, at.z)),
    ball: (at: Vec3, radius: number) => fixed(RAPIER.ColliderDesc.ball(radius).setTranslation(at.x, at.y, at.z)),
    box: (at: Vec3, half: Vec3, angle = 0) => fixed(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(at.x, at.y, at.z).setRotation(turnY(angle))),
  };
}
