import { AdditiveBlending, type BufferGeometry, CanvasTexture, Color, ConeGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, OctahedronGeometry, RingGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { EventBus } from '../core/events';
import type { ElementId, Vec3 } from '../core/types';
import { ATTACKS, type Bolt, type HeroAttacks } from './attacks';
import type { Combat } from './combat';
import { ELEMENTS } from './elements';
import { REACTIONS } from './reactions';

const glow = (color: string, opacity: number) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
const ORB = new IcosahedronGeometry(1, 2), SHARD = new OctahedronGeometry(1, 0), CRESCENT = new TorusGeometry(0.42, 0.1, 8, 20, 3.1).rotateX(Math.PI / 2).rotateY(Math.PI / 2 - 1.55), ROD = new SphereGeometry(1, 8, 6);
const BOLT: Partial<Record<ElementId, { shape: BufferGeometry; size: [number, number, number] }>> = { water: { shape: ORB, size: [0.24, 0.24, 0.36] }, air: { shape: CRESCENT, size: [1.25, 1.25, 1.25] }, cryo: { shape: SHARD, size: [0.15, 0.15, 0.46] } };

interface Fading { at: Group; time: number; full: number; paint: MeshBasicMaterial[]; move: (k: number) => void }
interface Label { sprite: Sprite; time: number; full: number; rise: number; big: number }

/** Heroes' attacks, the numbers that fly off monsters and the names of reactions. */
export class AttackView {
  readonly group = new Group();
  private fading: Fading[] = [];
  private labels: Label[] = [];
  private bolts = new Map<Bolt, Group>();
  private words = new Map<string, CanvasTexture>();
  private arcs = new Map<ElementId, BufferGeometry>();

  constructor(events: EventBus, private attacks: HeroAttacks, private combat: Combat) {
    events.on('attack', ({ element, at, yaw, big }) => this.swing(element, at, yaw, big));
    events.on('monsterHurt', ({ at, damage, element, weak, boss }) => this.say(String(damage), boss ? { ...at, y: at.y - 2.2 } : at, weak ? 0.58 : 0.44, weak ? ELEMENTS[element].color : '#ffffff', weak ? '#ffffff' : ELEMENTS[element].color, 0.75, boss ? 1.1 : 0.4));
    events.on('hurt', ({ at, damage }) => this.say(`-${damage}`, { ...at, y: at.y + 1.9 }, 0.5, '#ff5a45', '#ffffff', 0.9, 0.3));
    events.on('healed', ({ at }) => this.say('+', { ...at, y: at.y + 1.9 }, 0.55, '#6fd957', '#ffffff', 0.9, 0.3));
    events.on('blocked', ({ at }) => this.say('Blocked', { ...at, y: at.y + 1.9 }, 0.42, '#ffd84f', '#7a5a10', 0.8, 0.2));
    events.on('reaction', ({ id, at }) => this.say(id, { ...at, y: at.y + 1.9 }, 0.68, REACTIONS[id].color, '#3a2618', 1.5, 0));
  }

  private word(text: string, fill: string, edge: string): CanvasTexture {
    const key = `${text}/${fill}/${edge}`;
    let t = this.words.get(key);
    if (t) return t;
    if (this.words.size > 260) { for (const [k, v] of [...this.words].slice(0, 130)) { if (this.labels.some((l) => l.sprite.material.map === v)) continue; v.dispose(); this.words.delete(k); } }
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, font = '800 74px "Baloo 2",sans-serif';
    c.font = font; canvas.width = Math.ceil(c.measureText(text).width) + 36; canvas.height = 104;
    c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 15; c.strokeStyle = edge; c.strokeText(text, canvas.width / 2, 58); c.fillStyle = fill; c.fillText(text, canvas.width / 2, 58);
    t = new CanvasTexture(canvas); t.colorSpace = SRGBColorSpace; t.generateMipmaps = false; this.words.set(key, t);
    return t;
  }

  private say(text: string, at: Vec3, size: number, fill: string, edge: string, seconds: number, spread: number): void {
    const map = this.word(text, fill, edge), s = new Sprite(new SpriteMaterial({ map, transparent: true, depthTest: false, fog: false, toneMapped: false })), wide = map.image as HTMLCanvasElement;
    s.renderOrder = 10; s.position.set(at.x + (Math.random() - 0.5) * 2 * spread, at.y + Math.random() * spread * 0.6, at.z + (Math.random() - 0.5) * 2 * spread); s.scale.set((size * wide.width) / wide.height, size, 1); s.userData.w = s.scale.x;
    this.group.add(s); this.labels.push({ sprite: s, time: 0, full: seconds, rise: 1.3, big: size });
    if (this.labels.length > 26) { const old = this.labels.shift()!; this.group.remove(old.sprite); old.sprite.material.dispose(); }
  }

  private fade(at: Group, full: number, paint: MeshBasicMaterial[], move: (k: number) => void): void { this.group.add(at); this.fading.push({ at, time: 0, full, paint, move }); move(0); }

  private swing(element: ElementId, at: Vec3, yaw: number, big: boolean): void {
    const a = ATTACKS[element], { color, spark } = ELEMENTS[element];
    if (a.style === 'bolt') return; // the bolt itself is shown
    if (a.style === 'chain') { this.lightning(at, yaw, a.range, a.arc); return; }
    let arc = this.arcs.get(element);
    if (!arc) this.arcs.set(element, (arc = new RingGeometry(0.55, 1, 28, 1, Math.PI / 2 - a.arc, a.arc * 2).rotateX(-Math.PI / 2).rotateY(Math.PI)));
    const g = new Group(), outer = glow(color, 0.75), inner = glow(spark, 0.85), one = new Mesh(arc, outer), two = new Mesh(arc, inner), reach = a.range * (big ? 1.2 : 1);
    g.position.set(at.x, at.y + 0.75, at.z); g.rotation.set(element === 'fire' ? 0.12 : 0, yaw, 0, 'YXZ'); g.add(one, two);
    if (element === 'dendro') { for (const k of [-1, 0, 1]) { const vine = new Mesh(new ConeGeometry(0.12, reach, 6).rotateX(Math.PI / 2).translate(0, 0, reach / 2), outer); vine.rotation.y = k * 0.28; g.add(vine); } }
    this.fade(g, big ? 0.32 : 0.24, [outer, inner], (k) => { const s = reach * (0.45 + 0.55 * Math.min(1, k * 1.8)); one.scale.set(s, 1, s); two.scale.set(s * 0.86, 1, s * 0.86); one.position.y = element === 'earth' ? -0.55 * k : 0.05; g.children.slice(2).forEach((c) => c.scale.set(1, 1, Math.min(1, 0.3 + k * 2))); });
  }

  /** Jagged light to each target, or straight ahead when there is none. */
  private lightning(at: Vec3, yaw: number, range: number, arc: number): void {
    const from = new Vector3(at.x, at.y + 0.9, at.z), to = this.combat.ahead({ ...at, y: at.y + 0.8 }, yaw, range, arc).filter((t) => t.aim).slice(0, 3).map((t) => new Vector3(t.position.x, t.position.y + 0.8, t.position.z));
    if (!to.length) to.push(new Vector3(at.x + Math.sin(yaw) * 4, at.y + 0.9, at.z + Math.cos(yaw) * 4));
    const g = new Group(), paint = glow('#e3b0ff', 1), core = glow('#ffffff', 0.9);
    let last = from;
    for (const end of to) { this.bolt(g, last, end, paint, core); last = end; }
    this.fade(g, 0.22, [paint, core], () => {});
  }
  private bolt(g: Group, from: Vector3, to: Vector3, paint: MeshBasicMaterial, core: MeshBasicMaterial): void {
    let p = from.clone(); const n = Math.max(3, Math.round(from.distanceTo(to) / 0.9));
    for (let i = 1; i <= n; i++) { const q = from.clone().lerp(to, i / n); if (i < n) q.add(new Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7)); const long = p.distanceTo(q); for (const [m, w] of [[paint, 0.11], [core, 0.045]] as const) { const r = new Mesh(ROD, m); r.position.copy(p).lerp(q, 0.5); r.scale.set(w, w, long * 0.56); r.lookAt(q); g.add(r); } p = q; }
  }
  /** Lightning between any two places, for Electro-Charged. */
  arc(from: Vec3, to: Vec3): void { const g = new Group(), paint = glow('#c98bff', 1), core = glow('#dff6ff', 0.9); this.bolt(g, new Vector3(from.x, from.y, from.z), new Vector3(to.x, to.y, to.z), paint, core); this.fade(g, 0.45, [paint, core], () => {}); }

  update(time: number, dt: number): void {
    for (const b of this.attacks.bolts) {
      let g = this.bolts.get(b);
      if (!g) {
        const { color, spark } = ELEMENTS[b.element], look = BOLT[b.element] ?? { shape: ORB, size: [0.22, 0.22, 0.22] as [number, number, number] }, core = new Mesh(look.shape, new MeshBasicMaterial({ color: new Color(color).lerp(new Color(spark), 0.55) })), halo = new Mesh(ORB, glow(color, 0.4)), k = b.big ? 1.6 : 1;
        core.scale.set(look.size[0] * k, look.size[1] * k, look.size[2] * k); halo.scale.set(0.4 * k, 0.4 * k, 0.75 * k); halo.position.z = -0.2; g = new Group(); g.add(core, halo); g.rotation.y = Math.atan2(b.vx, b.vz); this.bolts.set(b, g); this.group.add(g);
      }
      g.position.set(b.at.x, b.at.y, b.at.z); g.children[0]!.rotation.z = time * 14;
    }
    for (const [b, g] of this.bolts) if (!this.attacks.bolts.includes(b)) { this.group.remove(g); g.children.forEach((c) => ((c as Mesh).material as MeshBasicMaterial).dispose()); this.bolts.delete(b); }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i]!; f.time += dt; const k = Math.min(1, f.time / f.full);
      f.move(k); f.paint.forEach((p) => { p.userData.o ??= p.opacity; p.opacity = p.userData.o * (1 - k * k); });
      if (k >= 1) { this.group.remove(f.at); f.paint.forEach((p) => p.dispose()); this.fading.splice(i, 1); }
    }
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i]!; l.time += dt; const k = l.time / l.full, pop = k < 0.12 ? 0.5 + (k / 0.12) * 0.75 : Math.max(1, 1.25 - (k - 0.12) * 2.5);
      l.sprite.position.y += l.rise * dt * (1 - k); l.sprite.scale.set(l.sprite.userData.w * pop, l.big * pop, 1); l.sprite.material.opacity = 0.8 * Math.min(1, (1 - k) * 3);
      if (k >= 1) { this.group.remove(l.sprite); l.sprite.material.dispose(); this.labels.splice(i, 1); }
    }
  }
}
