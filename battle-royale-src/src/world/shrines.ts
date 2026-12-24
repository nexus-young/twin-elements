import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, AdditiveBlending, CanvasTexture, SRGBColorSpace } from 'three';
import { glyph } from '../characters/glyphs';
import type { Combat, Hit, Target } from '../combat/combat';
import { ELEMENTS } from '../combat/elements';
import type { EventBus } from '../core/events';
import type { ElementId, Vec3 } from '../core/types';
import type { IslandDef, ShrineDef } from './islands/types';
import type { Physics } from './physics';
import { groundHeight } from './terrain';

/** Which shrines are lit. Knows nothing about drawing, so it can be tested alone. */
export class ShrineProgress {
  private lit: Set<ElementId>;

  constructor(readonly all: readonly ElementId[], saved: readonly ElementId[], private events: EventBus) {
    this.lit = new Set(saved.filter((s) => all.includes(s)));
  }

  get count(): number { return this.lit.size; }
  get list(): ElementId[] { return [...this.lit]; }
  isLit(e: ElementId): boolean { return this.lit.has(e); }

  /** Only a burst of the shrine's own element wakes it. */
  hit(shrine: ElementId, by: ElementId, at: Vec3): boolean {
    return by === shrine && this.wake(shrine, at);
  }

  wake(shrine: ElementId, at: Vec3): boolean {
    if (this.lit.has(shrine)) return false;
    this.lit.add(shrine);
    this.events.emit('shrine', { element: shrine, lit: this.lit.size, total: this.all.length, at });
    return true;
  }

  reset(): void { this.lit.clear(); }
  /** Takes over the shrines of the player who started the game. */
  replace(lit: readonly ElementId[]): void { this.lit = new Set(lit); }
}

function emblemPlate(e: ElementId): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff'; glyph(c, e, 64, 64, 48);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

class Shrine implements Target {
  readonly radius = 1.1;
  readonly position: Vec3;
  readonly group = new Group();
  private stone: Mesh<OctahedronGeometry, MeshStandardMaterial>;
  private beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private plates: MeshBasicMaterial;
  private glow = 0;

  constructor(readonly def: ShrineDef, y: number, private progress: ShrineProgress, physics: Physics) {
    const { color } = ELEMENTS[def.element];
    this.position = { x: def.x, y: y + 1, z: def.z };
    this.group.position.set(def.x, y, def.z);
    const rock = new MeshStandardMaterial({ color: '#efe4c8', roughness: 0.85 });
    for (const [r0, r1, h, at] of [[1.35, 1.5, 0.35, 0.1], [0.95, 1.1, 0.3, 0.4], [0.5, 0.66, 0.9, 0.95], [0.78, 0.6, 0.24, 1.5]] as const) {
      const m = new Mesh(new CylinderGeometry(r0, r1, h, 28), rock);
      m.position.y = at; m.castShadow = m.receiveShadow = true; this.group.add(m);
    }
    this.stone = new Mesh(new OctahedronGeometry(0.46, 0), new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.2, flatShading: true }));
    this.stone.castShadow = true;
    this.plates = new MeshBasicMaterial({ map: emblemPlate(def.element), transparent: true, side: DoubleSide, color });
    for (let i = 0; i < 4; i++) { const p = new Mesh(new PlaneGeometry(0.62, 0.62), this.plates), a = (i * Math.PI) / 2; p.position.set(Math.sin(a) * 0.63, 0.98, Math.cos(a) * 0.63); p.rotation.set(-0.12, a, 0, 'YXZ'); this.group.add(p); }
    this.beam = new Mesh(new CylinderGeometry(0.5, 0.75, 26, 24, 1, true).translate(0, 13, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
    this.beam.position.y = 1.6;
    this.group.add(this.stone, this.beam);
    physics.pillar({ x: def.x, y: y + 0.1, z: def.z }, 0.18, 1.45);
    physics.pillar({ x: def.x, y: y + 0.85, z: def.z }, 0.85, 0.7);
  }

  onHit(hit: Hit): void { this.progress.hit(this.def.element, hit.element, this.position); }

  update(time: number, dt: number): void {
    const lit = this.progress.isLit(this.def.element);
    this.glow += ((lit ? 1 : 0) - this.glow) * Math.min(1, dt * 3);
    this.stone.position.y = 2.35 + Math.sin(time * 1.7 + this.def.x) * 0.1 + this.glow * 0.25;
    this.stone.rotation.y = time * (0.5 + this.glow * 1.3);
    this.stone.material.emissiveIntensity = 0.15 + this.glow * 1.25;
    this.beam.material.opacity = this.glow * (0.2 + 0.04 * Math.sin(time * 3));
    this.beam.visible = this.glow > 0.01;
  }
}

export function buildShrines(island: IslandDef, progress: ShrineProgress, combat: Combat, physics: Physics): { group: Group; update(time: number, dt: number): void } {
  const group = new Group(), shrines = island.shrines.map((d) => new Shrine(d, groundHeight(island, d.x, d.z), progress, physics));
  for (const s of shrines) { group.add(s.group); combat.add(s); }
  return { group, update: (time, dt) => shrines.forEach((s) => s.update(time, dt)) };
}
