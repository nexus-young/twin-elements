import { beforeEach, describe, expect, it } from 'vitest';
import { FollowCamera } from '../src/cameras/followCamera';
import { Hero, SPRINT } from '../src/characters/hero';
import { Combat } from '../src/combat/combat';
import { idle, type Intent } from '../src/controls/intent';
import { EventBus } from '../src/core/events';
import { islandGround } from '../src/world/ground';
import type { IslandDef } from '../src/world/islands/types';
import { createPhysics, STEP, type Physics } from '../src/world/physics';

// A bare field with one wall and one lava pool.
const field: IslandDef = {
  name: 'Field', seed: 1, radius: 400, seaLevel: -20, spawns: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], shrines: [], loose: [], gems: [],
  zones: [{ biome: 'fire', x: 40, z: 0, flat: 10, reach: 12, height: 0 }], pools: [{ kind: 'lava', x: 40, z: 0, radius: 6, depth: 1 }],
};
let physics: Physics, events: EventBus;
const go = (hero: Hero, ask: Partial<Intent>, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += STEP) { hero.step({ ...idle(), ...ask }, 0, STEP); physics.world.step(); each?.(); } };

beforeEach(async () => { physics = await createPhysics(); events = new EventBus(); physics.box({ x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 }); physics.world.step(); });
const make = (id: 0 | 1 = 0, at = { x: 0, y: 0.2, z: 0 }) => new Hero(id, at, islandGround(field), physics, new Combat(), events);

describe('heroes', () => {
  it('walks at its own speed and stops', () => {
    const h = make();
    go(h, { y: 1 }, 2);
    expect(h.speed).toBeCloseTo(6.4, 1); expect(h.position.z).toBeLessThan(-10); expect(h.grounded).toBe(true);
    go(h, {}, 0.6);
    expect(h.speed).toBeLessThan(0.1);
  });
  it('is stopped by a wall', () => {
    physics.box({ x: 0, y: 1, z: -4 }, { x: 10, y: 2, z: 0.5 }); physics.world.step();
    const h = make();
    go(h, { y: 1 }, 2);
    expect(h.position.z).toBeGreaterThan(-3.2);
  });
  it('jumps once for each press and lands again', () => {
    const h = make();
    go(h, {}, 0.3);
    let top = 0;
    h.step({ ...idle(), jumpPressed: true, jumpHeld: true }, 0, STEP);
    go(h, { jumpHeld: true }, 1.2, () => { top = Math.max(top, h.position.y); });
    expect(top).toBeGreaterThan(1.5); expect(top).toBeLessThan(2.3); expect(h.grounded).toBe(true);
  });
  it('Air glides, Water does not', () => {
    const fall = (el: 'water' | 'air') => { const h = make(1, { x: 0, y: 12, z: 0 }); h.setElement(el); go(h, { jumpHeld: true }, 1); return h.position.y; };
    expect(fall('air')).toBeGreaterThan(fall('water') + 4);
  });
  it('changes element in order, and waits between bursts', () => {
    const h = make(), seen: string[] = []; let bursts = 0;
    events.on('switch', (e) => seen.push(e.element)); events.on('burst', () => bursts++);
    for (let i = 0; i < 4; i++) h.step({ ...idle(), switchElement: true }, 0, STEP);
    expect(seen).toEqual(['earth', 'dendro', 'fire', 'earth']);
    for (let i = 0; i < 30; i++) h.step({ ...idle(), burst: true }, 0, STEP);
    expect(bursts).toBe(1);
  });
  it('keeps Electro for 20 seconds, then goes back', () => {
    const h = make(); h.setElement('earth'); h.become('electro');
    go(h, {}, 19.8); expect(h.element).toBe('electro');
    go(h, {}, 0.4); expect(h.element).toBe('earth');
    h.become('electro'); h.step({ ...idle(), switchElement: true }, 0, STEP); expect(h.element).toBe('earth');
  });
  it('sprints faster than it walks', () => {
    const h = make(); go(h, { y: 1, sprint: true }, 2);
    expect(h.speed).toBeCloseTo(6.4 * SPRINT, 1);
  });
  it('only Fire can stay in lava', () => {
    let falls = 0; events.on('fell', () => falls++);
    const pit = { x: 40, y: -0.6, z: 0 };
    physics.world.forEachCollider((c) => { c.setTranslation({ x: 0, y: -1.5, z: 0 }); }); physics.world.step();
    const h = make(0, pit);
    go(h, {}, 1); expect(falls).toBe(0);
    h.setElement('earth'); go(h, {}, 0.6); expect(falls).toBe(1);
  });
});

describe('camera', () => {
  it('comes in front of a wall, then eases back', () => {
    const cam = new FollowCamera(physics, { x: 0, y: 0, z: 0 });
    for (let i = 0; i < 60; i++) cam.update({ x: 0, y: 0, z: 0 }, 0, false, STEP);
    const free = cam.distance;
    const wall = physics.box({ x: 0, y: 3, z: 3 }, { x: 10, y: 6, z: 0.3 }); physics.world.step();
    cam.update({ x: 0, y: 0, z: 0 }, 0, false, STEP);
    expect(free).toBeGreaterThan(6.8); expect(cam.camera.position.z).toBeLessThan(2.7);
    physics.world.removeCollider(wall, false); physics.world.step();
    cam.update({ x: 0, y: 0, z: 0 }, 0, false, STEP);
    expect(cam.distance).toBeLessThan(4);
    for (let i = 0; i < 200; i++) cam.update({ x: 0, y: 0, z: 0 }, 0, false, STEP);
    expect(cam.distance).toBeGreaterThan(6.8);
  });
});
