import { AdditiveBlending, type BufferGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import type { Adventure } from '../adventure/adventure';
import { AttackView } from '../combat/attackView';
import type { Combat } from '../combat/combat';
import { DangerViews } from '../combat/dangerView';
import { ELEMENTS } from '../combat/elements';
import type { MonsterKind } from '../monsters/kinds';
import { MonsterViews } from '../monsters/looks';
import { PartsView } from '../puzzles/partsView';
import type { EventBus } from './events';
import type { HeroId, Vec3 } from './types';

/** Everything of a fight that can be seen, apart from the heroes. The same in levels and on the island. */
export class FightScene {
  readonly group = new Group();
  private monsters: MonsterViews;
  private dangers: DangerViews;
  private parts: PartsView;
  private attacks: AttackView;
  private shields: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  private sparks: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];

  /** `kinds` are the monsters that may come, so that their shapes are ready. */
  constructor(private a: Adventure, events: EventBus, combat: Combat, private crown: boolean, kinds: Iterable<MonsterKind>) {
    this.monsters = new MonsterViews(a.monsters); this.dangers = new DangerViews(a.dangers); this.parts = new PartsView(a); this.attacks = new AttackView(events, a.attacks, combat);
    this.monsters.warm(kinds);
    this.group.add(this.monsters.group, this.dangers.group, this.parts.group, this.attacks.group);
    for (let i = 0; i < 2; i++) {
      const bubble = new Mesh(new SphereGeometry(1.15, 22, 14), new MeshBasicMaterial({ color: '#ffd84f', transparent: true, opacity: 0.25, depthWrite: false, blending: AdditiveBlending }));
      this.shields.push(bubble); this.group.add(bubble);
      if (crown) for (let k = 0; k < 7; k++) { const s = new Mesh(new IcosahedronGeometry(0.07, 0), new MeshBasicMaterial({ color: k % 2 ? '#ffb347' : '#ff7a2a', transparent: true })); this.sparks.push(s); this.group.add(s); }
    }
    events.on('reaction', ({ id, at }) => { if (id === 'Electro-Charged') for (const m of a.monsters.list) if (Math.hypot(m.position.x - at.x, m.position.z - at.z) < 9.4) this.attacks.arc({ ...at, y: at.y + 0.8 }, { x: m.position.x, y: m.position.y + m.def.height * 0.6, z: m.position.z }); });
  }

  update(time: number, dt: number, heroes: readonly Vec3[]): void {
    this.monsters.update(time, dt); this.dangers.update(time); this.parts.update(time, dt); this.attacks.update(time, dt);
    heroes.forEach((h, i) => {
      const v = this.a.hero(i as HeroId).vitals, bubble = this.shields[i]!;
      bubble.visible = v.shield > 0; bubble.position.set(h.x, h.y + 0.85, h.z); bubble.rotation.y = time; bubble.material.opacity = v.shield < 1 ? 0.12 + 0.12 * Math.sin(time * 20) : 0.24 + 0.05 * Math.sin(time * 5); bubble.material.color.set(ELEMENTS.earth.color).lerp(bubble.material.color.clone().set('#fff0a0'), 0.6);
    });
    if (this.crown) this.sparks.forEach((s, n) => { const i = n < 7 ? 0 : 1, k = (time * 0.9 + (n % 7) / 7) % 1, h = heroes[i]!; if (k < s.userData.k) s.position.set(h.x + Math.sin(n * 5 + time) * 0.3, h.y + 0.2, h.z + Math.cos(n * 3 + time) * 0.3); s.userData.k = k; s.position.y += dt * 0.9; s.material.opacity = 1 - k; });
  }
}
