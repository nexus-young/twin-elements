import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, type Scene } from 'three';
import type { Adventure } from '../adventure/adventure';
import type { Combat } from '../combat/combat';
import { GemView } from '../gems/gemView';
import type { LevelDef } from '../levels/types';
import type { Land } from '../world/land';
import { buildLandscape } from '../world/landscape';
import { buildSky } from '../world/sky';
import { LOOKS } from '../world/themes';
import type { EventBus } from './events';
import { FightScene } from './fightScene';
import type { HeroId, Vec3 } from './types';

/** Everything of a level that can be seen, apart from the heroes. */
export class LevelScene {
  readonly group = new Group();
  private sky: ReturnType<typeof buildSky>;
  private land: ReturnType<typeof buildLandscape>;
  private fight: FightScene;
  private gems: GemView;
  /** A golden arrow at each hero's feet that points to the goal. */
  private arrows: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];

  constructor(scene: Scene, private a: Adventure, level: LevelDef, land: Land, events: EventBus, combat: Combat, crown: boolean, found: ReadonlySet<string>, phone: boolean) {
    this.sky = buildSky(scene, 30, phone ? 1024 : 2048, LOOKS[a.level.theme]);
    this.land = buildLandscape(level, land, phone);
    this.fight = new FightScene(a, events, combat, crown, new Set(a.level.encounters.flatMap((e) => e.waves.flatMap((w) => w.map((m) => m[0]))))); this.gems = new GemView(a, events, found);
    this.group.add(this.land.group, this.fight.group, this.gems.group);
    const shape = new BufferGeometry(); shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.55, -0.34, 0, -0.1, 0, 0, 0.06, 0, 0, 0.55, 0, 0, 0.06, 0.34, 0, -0.1]), 3));
    for (let i = 0; i < 2; i++) {
      const arrow = new Mesh(shape, new MeshBasicMaterial({ color: '#ffd23f', side: DoubleSide, transparent: true, depthWrite: false }));
      this.arrows.push(arrow); this.group.add(arrow);
    }
  }

  update(time: number, dt: number, heroes: readonly Vec3[], watched: readonly HeroId[]): void {
    const { a } = this, [p, q] = heroes as [Vec3, Vec3], both = watched.length === 2, eye = both ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 } : heroes[watched[0]!]!, wide = both ? Math.min(62, Math.max(30, Math.hypot(p.x - q.x, p.z - q.z) / 2 + 22)) : 30;
    this.sky.follow(eye.x, eye.y, eye.z - 6, wide); this.sky.update(time); this.land.update(time, dt, eye, a.exitOpen && !a.won, watched.map((i) => heroes[i]!));
    this.fight.update(time, dt, heroes); this.gems.update(time, dt);
    const goal = a.goal?.at;
    heroes.forEach((h, i) => {
      const arrow = this.arrows[i]!, v = a.hero(i as HeroId).vitals, far = goal ? Math.hypot(goal.x - h.x, goal.z - h.z) : 0;
      arrow.visible = !!goal && far > 7 && v.up && !a.monsters.list.length && watched.includes(i as HeroId);
      if (arrow.visible) { const yaw = Math.atan2(goal!.x - h.x, goal!.z - h.z), r = 1.25 + Math.sin(time * 4) * 0.12; arrow.position.set(h.x + Math.sin(yaw) * r, h.y + 0.16, h.z + Math.cos(yaw) * r); arrow.rotation.y = yaw; arrow.material.opacity = 0.9; }
    });
  }
}
