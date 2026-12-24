import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, AdditiveBlending, CanvasTexture, SRGBColorSpace } from 'three';
import type { Pillar } from '../adventure/shrineRun';
import { glyph } from '../characters/glyphs';
import { ELEMENTS } from '../combat/elements';
import type { ElementId } from '../core/types';

function emblemPlate(e: ElementId): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff'; glyph(c, e, 64, 64, 48);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** One pillar: stands with a faint beam that shows the way, sinks when it is woken and comes up somewhere else. */
class PillarView {
  readonly group = new Group();
  private body = new Group();
  private stone: Mesh<OctahedronGeometry, MeshStandardMaterial>;
  private beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private up = 1;
  private flare = 0;
  private times: number;

  constructor(private p: Pillar) {
    const { color } = ELEMENTS[p.element];
    this.times = p.times;
    const rock = new MeshStandardMaterial({ color: '#efe4c8', roughness: 0.85 });
    for (const [r0, r1, h, at] of [[1.35, 1.5, 0.35, 0.1], [0.95, 1.1, 0.3, 0.4], [0.5, 0.66, 0.9, 0.95], [0.78, 0.6, 0.24, 1.5]] as const) {
      const m = new Mesh(new CylinderGeometry(r0, r1, h, 28), rock);
      m.position.y = at; m.castShadow = m.receiveShadow = true; this.body.add(m);
    }
    this.stone = new Mesh(new OctahedronGeometry(0.46, 0), new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.2, flatShading: true }));
    this.stone.castShadow = true;
    const plates = new MeshBasicMaterial({ map: emblemPlate(p.element), transparent: true, side: DoubleSide, color });
    for (let i = 0; i < 4; i++) { const q = new Mesh(new PlaneGeometry(0.62, 0.62), plates), a = (i * Math.PI) / 2; q.position.set(Math.sin(a) * 0.63, 0.98, Math.cos(a) * 0.63); q.rotation.set(-0.12, a, 0, 'YXZ'); this.body.add(q); }
    this.beam = new Mesh(new CylinderGeometry(0.22, 0.34, 26, 24, 1, true).translate(0, 13, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
    this.beam.position.y = 1.6;
    this.body.add(this.stone); this.group.add(this.body, this.beam);
  }

  update(time: number, dt: number): void {
    const { p } = this, { x, y, z } = p.position;
    if (p.times !== this.times) { this.times = p.times; this.flare = 1; }
    this.group.position.set(x, y - 1, z);
    this.up = p.away ? Math.max(0, this.up - dt * 2.2) : Math.min(1, this.up + dt * 2.6);
    this.flare = Math.max(0, this.flare - dt * 1.4);
    const k = this.up * this.up * (3 - 2 * this.up);
    this.body.position.y = (k - 1) * 3.2; this.body.visible = k > 0.01;
    this.stone.position.y = 2.35 + Math.sin(time * 1.7 + x) * 0.1; this.stone.rotation.y = time * (0.6 + this.flare * 9);
    this.stone.material.emissiveIntensity = 0.35 + this.flare * 1.4;
    this.beam.material.opacity = k * (0.16 + 0.04 * Math.sin(time * 3)) + this.flare * 0.25;
    this.beam.visible = this.beam.material.opacity > 0.01;
  }
}

export function buildPillars(pillars: readonly Pillar[]): { group: Group; update(time: number, dt: number): void } {
  const group = new Group(), all = pillars.map((p) => new PillarView(p));
  for (const v of all) group.add(v.group);
  return { group, update: (time, dt) => all.forEach((v) => v.update(time, dt)) };
}
