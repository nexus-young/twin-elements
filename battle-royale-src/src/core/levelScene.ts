import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, type Scene, SphereGeometry } from 'three';
import type { Adventure } from '../adventure/adventure';
import { AttackView } from '../combat/attackView';
import { DangerViews } from '../combat/dangerView';
import type { Combat } from '../combat/combat';
import { ELEMENTS } from '../combat/elements';
import { GemView } from '../gems/gemView';
import { MonsterViews } from '../monsters/looks';
import { PartsView } from '../puzzles/partsView';
import type { Land } from '../world/land';
import { buildLandscape } from '../world/landscape';
import { buildSky } from '../world/sky';
import { LOOKS } from '../world/themes';
import type { EventBus } from './events';
import type { HeroId, Vec3 } from './types';

/** Everything of a level that can be seen, apart from the heroes. */
export class LevelScene {
  readonly group = new Group();
  private sky: ReturnType<typeof buildSky>;
  private land: ReturnType<typeof buildLandscape>;
  private monsters: MonsterViews;
  private dangers: DangerViews;
  private parts: PartsView;
  private gems: GemView;
  private attacks: AttackView;
  /** A golden arrow at each hero's feet that points to the goal. */
  private arrows: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  private shields: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  private sparks: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];

  constructor(scene: Scene, private a: Adventure, land: Land, events: EventBus, combat: Combat, private crown: boolean, found: ReadonlySet<string>, phone: boolean) {
    this.sky = buildSky(scene, 30, phone ? 1024 : 2048, LOOKS[a.level.theme]);
    this.land = buildLandscape(a.level, land, phone);
    this.monsters = new MonsterViews(a.monsters); this.dangers = new DangerViews(a.dangers); this.parts = new PartsView(a); this.gems = new GemView(a, events, found); this.attacks = new AttackView(events, a.attacks, combat);
    this.monsters.warm(new Set(a.level.encounters.flatMap((e) => e.waves.flatMap((w) => w.map((m) => m[0])))));
    this.group.add(this.land.group, this.monsters.group, this.dangers.group, this.parts.group, this.gems.group, this.attacks.group);
    const shape = new BufferGeometry(); shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.55, -0.34, 0, -0.1, 0, 0, 0.06, 0, 0, 0.55, 0, 0, 0.06, 0.34, 0, -0.1]), 3));
    for (let i = 0; i < 2; i++) {
      const arrow = new Mesh(shape, new MeshBasicMaterial({ color: '#ffd23f', side: DoubleSide, transparent: true, depthWrite: false })), bubble = new Mesh(new SphereGeometry(1.15, 22, 14), new MeshBasicMaterial({ color: '#ffd84f', transparent: true, opacity: 0.25, depthWrite: false, blending: AdditiveBlending }));
      this.arrows.push(arrow); this.shields.push(bubble); this.group.add(arrow, bubble);
      if (crown) for (let k = 0; k < 7; k++) { const s = new Mesh(new IcosahedronGeometry(0.07, 0), new MeshBasicMaterial({ color: k % 2 ? '#ffb347' : '#ff7a2a', transparent: true })); this.sparks.push(s); this.group.add(s); }
    }
    events.on('reaction', ({ id, at }) => { if (id === 'Electro-Charged') for (const m of a.monsters.list) if (Math.hypot(m.position.x - at.x, m.position.z - at.z) < 9.4) this.attacks.arc({ ...at, y: at.y + 0.8 }, { x: m.position.x, y: m.position.y + m.def.height * 0.6, z: m.position.z }); });
  }

  update(time: number, dt: number, heroes: readonly Vec3[], watched: readonly HeroId[]): void {
    const { a } = this, [p, q] = heroes as [Vec3, Vec3], both = watched.length === 2, eye = both ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 } : heroes[watched[0]!]!, wide = both ? Math.min(62, Math.max(30, Math.hypot(p.x - q.x, p.z - q.z) / 2 + 22)) : 30;
    this.sky.follow(eye.x, eye.y, eye.z - 6, wide); this.sky.update(time); this.land.update(time, dt, eye, a.exitOpen && !a.won, watched.map((i) => heroes[i]!));
    this.monsters.update(time, dt); this.dangers.update(time); this.parts.update(time, dt); this.gems.update(time, dt); this.attacks.update(time, dt);
    const goal = a.goal?.at;
    heroes.forEach((h, i) => {
      const arrow = this.arrows[i]!, v = a.hero(i as HeroId).vitals, bubble = this.shields[i]!, far = goal ? Math.hypot(goal.x - h.x, goal.z - h.z) : 0;
      arrow.visible = !!goal && far > 7 && v.up && !a.monsters.list.length && watched.includes(i as HeroId);
      if (arrow.visible) { const yaw = Math.atan2(goal!.x - h.x, goal!.z - h.z), r = 1.25 + Math.sin(time * 4) * 0.12; arrow.position.set(h.x + Math.sin(yaw) * r, h.y + 0.16, h.z + Math.cos(yaw) * r); arrow.rotation.y = yaw; arrow.material.opacity = 0.9; }
      bubble.visible = v.shield > 0; bubble.position.set(h.x, h.y + 0.85, h.z); bubble.rotation.y = time; bubble.material.opacity = v.shield < 1 ? 0.12 + 0.12 * Math.sin(time * 20) : 0.24 + 0.05 * Math.sin(time * 5); bubble.material.color.set(ELEMENTS.earth.color).lerp(bubble.material.color.clone().set('#fff0a0'), 0.6);
    });
    if (this.crown) this.sparks.forEach((s, n) => { const i = n < 7 ? 0 : 1, k = (time * 0.9 + (n % 7) / 7) % 1, h = heroes[i]!; if (k < s.userData.k) s.position.set(h.x + Math.sin(n * 5 + time) * 0.3, h.y + 0.2, h.z + Math.cos(n * 3 + time) * 0.3); s.userData.k = k; s.position.y += dt * 0.9; s.material.opacity = 1 - k; });
  }
}
