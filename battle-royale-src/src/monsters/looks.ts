import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, type Material, Mesh, MeshBasicMaterial, type MeshStandardMaterial,
  OctahedronGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { badge } from '../characters/glyphs';
import { ELEMENTS } from '../combat/elements';
import { REACTIONS, type ReactionId } from '../combat/reactions';
import type { ElementId } from '../core/types';
import { Batch, type Paint } from '../world/batch';
import { clay } from '../world/clay';
import { smooth } from '../world/terrain';
import type { MonsterKind } from './kinds';
import { APPEAR, DYING, type Monster, type Monsters } from './monsters';

const fade = (low: string, high: string, y0 = -1, y1 = 1): Paint => { const a = new Color(low), b = new Color(high); return (_x, y, _z, out) => { out.lerpColors(a, b, smooth(y0, y1, y)); }; };
const TAU = Math.PI * 2;

// ---------- Shapes ----------
const ball = new SphereGeometry(1, 20, 14), bead = new SphereGeometry(1, 10, 8), gem = new OctahedronGeometry(1, 0), cone = new ConeGeometry(1, 1, 10, 3), post = new CylinderGeometry(0.8, 1, 1, 12, 2), pebble = new IcosahedronGeometry(1, 1), slab = new RoundedBoxGeometry(1, 1, 1, 3, 0.2);
type Three = readonly [number, number, number];
/** One moving part of a monster: a mesh around its own joint. */
interface Piece { name: string; at: Three; solid?: Batch; glow?: Batch }

/** Big friendly eyes with a spark of light, as on the heroes. `mean` slants the lids. */
function eyes(b: Batch, y: number, z: number, gap: number, s: number, lid: string, iris = '#3b2a22', mean = 0.35): void {
  for (const k of [-1, 1]) {
    b.add(bead, '#ffffff', { at: [k * gap, y, z], size: [0.15 * s, 0.19 * s, 0.07 * s] }).add(bead, iris, { at: [k * gap * 0.93, y - 0.01 * s, z + 0.045 * s], size: [0.095 * s, 0.135 * s, 0.045 * s] }).add(bead, '#ffffff', { at: [k * gap * 0.93 + 0.035 * s, y + 0.05 * s, z + 0.085 * s], size: 0.032 * s });
    b.add(slab, lid, { at: [k * gap, y + 0.17 * s, z + 0.03 * s], turn: [0, 0, k * -mean], size: [0.34 * s, 0.075 * s, 0.12 * s] });
  }
}

const COAT: Record<ElementId, { low: string; high: string; dark: string; accent: string }> = {
  dendro: { low: '#3c9a3a', high: '#b6ea66', dark: '#2b6b34', accent: '#ff8fb8' }, fire: { low: '#d9381a', high: '#ffb347', dark: '#8a2418', accent: '#ffe27a' },
  water: { low: '#1c7fd6', high: '#a2e6ff', dark: '#175a9e', accent: '#e6fbff' }, cryo: { low: '#6db4ea', high: '#f3fcff', dark: '#4a84c4', accent: '#cfeaff' },
  earth: { low: '#b5762f', high: '#ffd98a', dark: '#7d5028', accent: '#fff0b8' }, electro: { low: '#7a36d8', high: '#e4b0ff', dark: '#4d1f94', accent: '#ffe4ff' }, air: { low: '#39bfa2', high: '#d5fff0', dark: '#23806c', accent: '#ffffff' },
};

function slime(el: ElementId): Piece[] {
  const c = COAT[el], body = new Batch(), top = new Batch(), glow = new Batch();
  body.add(ball, fade(c.low, c.high, -0.7, 0.75), { at: [0, 0.5, 0], size: [0.72, 0.56, 0.68] });
  body.add(ball, fade(c.low, c.high, -1.4, 1.6), { at: [0, 0.16, 0], size: [0.82, 0.18, 0.78] });
  eyes(body, 0.6, 0.56, 0.23, 1, c.dark);
  body.add(bead, '#ff9aa8', { at: [-0.42, 0.42, 0.5], size: [0.09, 0.05, 0.03] }).add(bead, '#ff9aa8', { at: [0.42, 0.42, 0.5], size: [0.09, 0.05, 0.03] });
  body.add(bead, c.dark, { at: [0, 0.4, 0.655], size: [0.09, 0.045, 0.02] });
  if (el === 'dendro') { for (const k of [-1, 1]) top.add(bead, fade('#2f8f3c', '#c6f279', -0.8, 0.8), { at: [k * 0.2, 0.2, 0], turn: [0, 0, k * -0.8], size: [0.13, 0.3, 0.05] }); top.add(bead, c.accent, { at: [0, 0.12, 0.02], size: 0.1 }); }
  if (el === 'fire') for (const [x, y, s] of [[0, 0.24, 1], [-0.2, 0.1, 0.62], [0.2, 0.1, 0.62]] as const) glow.add(cone, fade('#ff5a1f', '#fff0a0', -0.4, 0.5), { at: [x, y, 0], turn: [0, 0, -x * 1.2], size: [0.2 * s, 0.6 * s, 0.2 * s] });
  if (el === 'water') { glow.add(bead, '#e8fbff', { at: [0, 0.16, 0], size: 0.2 }).add(cone, '#e8fbff', { at: [0, 0.38, 0], size: [0.15, 0.3, 0.15] }); body.add(torus(0.6, 0.06), '#eafcff', { at: [0, 0.28, 0], turn: [Math.PI / 2, 0, 0], size: [1.24, 1.18, 1] }); }
  if (el === 'cryo') for (const [x, z, s] of [[0, 0, 1], [-0.22, 0.05, 0.7], [0.22, -0.05, 0.7]] as const) glow.add(gem, fade('#8ccaf5', '#ffffff', -0.6, 0.8), { at: [x, 0.12 * s, z], turn: [0, x * 3, -x * 1.4], size: [0.13 * s, 0.4 * s, 0.13 * s] });
  return [{ name: 'body', at: [0, 0, 0], solid: body }, { name: 'top', at: [0, 1.02, 0], solid: top, glow }];
}
const torus = (r: number, t: number) => new TorusGeometry(r, t, 8, 28);

function sprite(el: ElementId): Piece[] {
  const c = COAT[el], body = new Batch(), head = new Batch(), glow = new Batch(), tail = new Batch(), foot = () => new Batch().add(ball, c.dark, { at: [0, -0.12, 0.06], size: [0.14, 0.12, 0.2] });
  body.add(ball, fade(c.low, c.high, -0.9, 0.6), { at: [0, 0.42, 0], size: [0.38, 0.4, 0.36] }).add(ball, c.accent, { at: [0, 0.4, 0.16], size: [0.26, 0.29, 0.24] });
  head.add(ball, fade(c.low, c.high, -1, 0.8), { at: [0, 0.26, 0], size: [0.46, 0.4, 0.42] });
  eyes(head, 0.28, 0.36, 0.17, 0.88, c.dark);
  head.add(bead, c.dark, { at: [0, 0.16, 0.42], size: [0.05, 0.035, 0.03] });
  for (const k of [-1, 1]) { head.add(ball, fade(c.dark, c.high, -0.7, 0.9), { at: [k * 0.42, 0.52, -0.02], turn: [0.1, 0, k * -0.75], size: [0.13, 0.36, 0.07] }); head.add(ball, c.accent, { at: [k * 0.42, 0.52, 0.035], turn: [0.1, 0, k * -0.75], size: [0.07, 0.24, 0.05] }); }
  if (el === 'dendro') { head.add(bead, '#7a4a2c', { at: [0, 0.68, 0], size: [0.03, 0.12, 0.03] }).add(ball, '#c6f279', { at: [0.1, 0.8, 0], turn: [0, 0, -0.9], size: [0.07, 0.17, 0.03] }); tail.add(ball, fade('#2f8f3c', '#c6f279', -0.8, 0.8), { at: [0, 0.16, -0.2], turn: [-0.9, 0, 0], size: [0.16, 0.34, 0.08] }); }
  else if (el === 'fire') { glow.add(cone, fade('#ff5a1f', '#fff0a0', -0.4, 0.5), { at: [0, 0.8, 0], size: [0.15, 0.42, 0.15] }); tail.add(cone, fade('#ff5a1f', '#ffe07a', -0.4, 0.5), { at: [0, 0.2, -0.22], turn: [-0.9, 0, 0], size: [0.17, 0.55, 0.17] }); }
  else { glow.add(gem, '#ffffff', { at: [0, 0.76, 0], size: [0.09, 0.24, 0.09] }); tail.add(ball, '#ffffff', { at: [0, 0.12, -0.16], size: 0.2 }); }
  return [{ name: 'body', at: [0, 0.16, 0], solid: body }, { name: 'head', at: [0, 0.86, 0], solid: head, glow }, { name: 'tail', at: [0, 0.4, -0.2], solid: tail }, { name: 'legL', at: [-0.17, 0.2, 0], solid: foot() }, { name: 'legR', at: [0.17, 0.2, 0], solid: foot() }];
}

/** Golems of any size: crystal ones, lava ones and Prisma herself. */
function golem(stone: [string, string], shard: [string, string], crown = 0): Piece[] {
  const body = new Batch(), glow = new Batch(), head = new Batch(), hglow = new Batch(), rocky = fade(stone[0], stone[1], -0.8, 0.9);
  body.add(pebble, rocky, { at: [0, 0.75, 0], size: [0.95, 0.85, 0.75] }).add(slab, stone[1], { at: [0, 0.18, 0], size: [1.15, 0.5, 0.95] }).add(slab, stone[0], { at: [0, 1.2, 0.05], turn: [0.15, 0, 0], size: [1.5, 0.45, 1] });
  glow.add(gem, fade(shard[0], shard[1], -0.7, 0.7), { at: [0, 0.8, 0.68], size: [0.26, 0.36, 0.18] });
  for (const [x, y, z, s] of [[-0.5, 1.35, -0.45, 1], [0.45, 1.4, -0.5, 1.15], [0, 1.15, -0.75, 1.3], [-0.85, 1.35, 0, 0.7], [0.85, 1.35, 0, 0.7]] as const) glow.add(gem, fade(shard[0], shard[1], -0.7, 0.8), { at: [x, y + 0.2 * s, z], turn: [-0.5 + z * 0.3, 0, -x * 0.7], size: [0.2 * s, 0.62 * s, 0.2 * s] });
  head.add(slab, rocky, { at: [0, 0.28, 0], size: [0.8, 0.62, 0.7] }).add(slab, stone[0], { at: [0, 0.52, 0.12], turn: [0.2, 0, 0], size: [0.92, 0.2, 0.68] });
  for (const k of [-1, 1]) hglow.add(bead, shard[1], { at: [k * 0.18, 0.32, 0.35], turn: [0, 0, k * 0.3], size: [0.12, 0.075, 0.05] });
  if (crown) for (let i = 0; i < 5; i++) hglow.add(gem, fade(shard[0], shard[1], -0.7, 0.8), { at: [(i - 2) * 0.2, 0.72 + (i % 2 ? 0 : 0.12), 0], turn: [0, 0, -(i - 2) * 0.22], size: [0.11, i === 2 ? 0.46 : 0.32, 0.11] });
  const arm = (k: number) => ({ s: new Batch().add(pebble, rocky, { at: [k * 0.08, -0.12, 0], size: [0.3, 0.36, 0.3] }).add(post, stone[0], { at: [k * 0.1, -0.48, 0.05], size: [0.2, 0.5, 0.2] }).add(slab, rocky, { at: [k * 0.1, -0.92, 0.1], size: [0.56, 0.56, 0.56] }), g: new Batch().add(gem, fade(shard[0], shard[1], -0.7, 0.8), { at: [k * 0.2, 0.18, 0], turn: [0, 0, -k * 0.5], size: [0.15, 0.4, 0.15] }) });
  const leg = () => new Batch().add(slab, stone[0], { at: [0, -0.1, 0.05], size: [0.46, 0.5, 0.56] }), l = arm(-1), r = arm(1);
  return [{ name: 'body', at: [0, 0.42, 0], solid: body, glow }, { name: 'head', at: [0, 1.75, 0.22], solid: head, glow: hglow }, { name: 'armL', at: [-1, 1.62, 0.05], solid: l.s, glow: l.g }, { name: 'armR', at: [1, 1.62, 0.05], solid: r.s, glow: r.g }, { name: 'legL', at: [-0.34, 0.34, 0], solid: leg() }, { name: 'legR', at: [0.34, 0.34, 0], solid: leg() }];
}

function wisp(el: ElementId): Piece[] {
  const c = COAT[el], body = new Batch(), core = new Batch(), bits = new Batch();
  // A hooded cloak around a little light.
  body.add(cone, fade(c.dark, c.low, -0.5, 0.4), { at: [0, 0.62, 0], size: [0.46, 0.95, 0.46] }).add(ball, fade(c.low, c.high, -0.8, 0.9), { at: [0, 1.12, -0.04], size: [0.44, 0.44, 0.42] }).add(cone, c.high, { at: [0, 1.62, -0.16], turn: [-0.45, 0, 0], size: [0.2, 0.55, 0.2] });
  body.add(ball, '#2c2340', { at: [0, 1.1, 0.14], size: [0.31, 0.3, 0.28] });
  for (const k of [-1, 1]) core.add(bead, c.accent, { at: [k * 0.12, 1.12, 0.4], turn: [0, 0, k * 0.25], size: [0.07, 0.1, 0.04] });
  core.add(bead, c.high, { at: [0, 0.72, 0.36], size: 0.12 });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; bits.add(el === 'dendro' ? bead : el === 'fire' ? cone : gem, c.high, { at: [Math.cos(a) * 0.72, Math.sin(i * 2) * 0.1, Math.sin(a) * 0.72], turn: [0, a, 0.5], size: el === 'dendro' ? [0.14, 0.05, 0.09] : [0.09, 0.2, 0.09] }); }
  return [{ name: 'body', at: [0, 0.15, 0], solid: body, glow: core }, { name: 'orbit', at: [0, 0.95, 0], glow: bits }];
}

function oak(): Piece[] {
  const bark: Paint = fade('#5a3826', '#b07a4c', -0.7, 0.7), body = new Batch(), glow = new Batch(), crown = new Batch(), cg = new Batch(), leaves = fade('#25803f', '#a6e362', -0.9, 0.9);
  body.add(post, bark, { at: [0, 0.95, 0], size: [0.78, 1.9, 0.72] }).add(ball, fade('#5a3826', '#a87247', -1, 1), { at: [0, 0.3, 0], size: [1.05, 0.5, 0.95] });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; body.add(post, '#6d452c', { at: [Math.cos(a) * 0.95, 0.12, Math.sin(a) * 0.95], turn: [Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15], size: [0.17, 0.95, 0.17] }); }
  body.add(ball, '#8c5b3a', { at: [0, 1.02, 0.74], size: [0.2, 0.28, 0.24] }); // nose
  for (const k of [-1, 1]) { body.add(ball, '#3a2419', { at: [k * 0.3, 1.32, 0.6], size: [0.22, 0.2, 0.12] }).add(slab, '#7fcf55', { at: [k * 0.32, 1.6, 0.7], turn: [0, 0, k * -0.42], size: [0.5, 0.16, 0.24] }); glow.add(bead, '#ffe27a', { at: [k * 0.3, 1.32, 0.7], size: [0.11, 0.12, 0.06] }); }
  body.add(slab, '#3a2419', { at: [0, 0.7, 0.72], size: [0.52, 0.12, 0.12] }); for (let i = 0; i < 5; i++) body.add(ball, i % 2 ? '#8fd85c' : '#6dbf4b', { at: [(i - 2) * 0.17, 0.44 - Math.abs(Math.abs(i - 2) - 0.2) * -0.02, 0.72], size: [0.14, 0.3 - Math.abs(i - 2) * 0.05, 0.12] }); // a beard of moss
  for (const [x, y, z, r] of [[0, 0.75, 0, 1.15], [-0.95, 0.4, 0.1, 0.8], [0.95, 0.4, 0, 0.82], [0, 0.35, 0.72, 0.68], [0, 0.4, -0.8, 0.85], [-0.45, 1.25, 0, 0.62], [0.5, 1.2, 0.1, 0.6]] as const) crown.add(ball, leaves, { at: [x, y, z], size: [r, r * 0.8, r] });
  for (let i = 0; i < 9; i++) { const a = i * 0.7 - 2.8; cg.add(bead, i % 3 ? '#ff8fb8' : '#ffd84f', { at: [Math.cos(a) * 1.25, 0.55 + 0.35 * Math.sin(i * 2.1), 0.45 + Math.abs(Math.sin(a)) * 0.6], size: 0.13 }); }
  const arm = (k: number) => new Batch().add(post, bark, { at: [k * 0.24, -0.34, 0.05], turn: [0, 0, k * 0.42], size: [0.2, 0.95, 0.2] }).add(post, bark, { at: [k * 0.42, -1.05, 0.18], turn: [-0.3, 0, 0], size: [0.23, 0.7, 0.23] }).add(pebble, '#8c5b3a', { at: [k * 0.42, -1.45, 0.28], size: 0.34 }).add(ball, '#7fcf55', { at: [k * 0.1, 0.05, 0], size: [0.36, 0.26, 0.34] });
  return [{ name: 'body', at: [0, 0, 0], solid: body, glow }, { name: 'head', at: [0, 1.75, -0.05], solid: crown, glow: cg }, { name: 'armL', at: [-0.72, 1.5, 0.05], solid: arm(-1) }, { name: 'armR', at: [0.72, 1.5, 0.05], solid: arm(1) }];
}

function ember(): Piece[] {
  const rock = fade('#3a232c', '#8a4a42', -0.8, 0.8), body = new Batch(), glow = new Batch(), head = new Batch(), hg = new Batch();
  body.add(ball, rock, { at: [0, 0.95, 0], size: [0.92, 0.78, 0.7] }).add(cone, fade('#5a1f24', '#c43a24', -0.5, 0.5), { at: [0, 0.42, -0.05], size: [1, 1.1, 0.9] }).add(slab, '#ffcf4a', { at: [0, 0.62, 0], size: [1.35, 0.16, 1.15] });
  for (const k of [-1, 1]) body.add(ball, fade('#7a2a24', '#ffb347', -0.7, 0.9), { at: [k * 0.85, 1.42, 0], size: [0.44, 0.3, 0.42] }).add(cone, '#ffd36a', { at: [k * 1, 1.72, 0], turn: [0, 0, -k * 0.45], size: [0.14, 0.42, 0.14] });
  for (const [x, y, s, a] of [[0, 1.02, 0.34, 0], [-0.4, 0.92, 0.2, 0.5], [0.4, 0.92, 0.2, -0.5]] as const) glow.add(gem, fade('#ff4a1a', '#fff0a0', -0.7, 0.7), { at: [x, y, 0.62 - Math.abs(x) * 0.25], turn: [0, 0, a], size: [s * 0.55, s, s * 0.4] });
  head.add(ball, fade('#5c2a2c', '#b3543c', -0.8, 0.8), { at: [0, 0.3, 0], size: [0.52, 0.46, 0.46] });
  for (const k of [-1, 1]) { hg.add(bead, '#fff2a8', { at: [k * 0.19, 0.34, 0.41], turn: [0, 0, k * 0.4], size: [0.12, 0.075, 0.05] }); head.add(slab, '#ffcf4a', { at: [k * 0.2, 0.49, 0.38], turn: [0, 0, k * 0.42], size: [0.3, 0.08, 0.14] }); }
  head.add(slab, '#2a161c', { at: [0, 0.12, 0.42], size: [0.28, 0.06, 0.06] }).add(torus(0.42, 0.075), '#ffcf4a', { at: [0, 0.62, 0], turn: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; hg.add(cone, fade('#ff5a1f', '#fff3a8', -0.4, 0.5), { at: [Math.sin(a) * 0.36, 0.9, Math.cos(a) * 0.36], turn: [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2], size: [0.15, 0.62, 0.15] }); }
  hg.add(cone, fade('#ff7a2a', '#ffffff', -0.4, 0.5), { at: [0, 1, 0], size: [0.24, 0.85, 0.24] });
  const fist = () => ({ s: new Batch().add(slab, rock, { at: [0, 0, 0], size: [0.62, 0.58, 0.6] }).add(slab, '#ffcf4a', { at: [0, 0.32, 0], size: [0.5, 0.12, 0.5] }), g: new Batch().add(cone, fade('#ff5a1f', '#ffe07a', -0.4, 0.5), { at: [0, 0.62, -0.05], size: [0.22, 0.5, 0.22] }) }), l = fist(), r = fist();
  return [{ name: 'body', at: [0, 0.35, 0], solid: body, glow }, { name: 'head', at: [0, 1.95, 0.05], solid: head, glow: hg }, { name: 'armL', at: [-1.25, 1, 0.3], solid: l.s, glow: l.g }, { name: 'armR', at: [1.25, 1, 0.3], solid: r.s, glow: r.g }];
}

const PIECES: Record<MonsterKind, () => Piece[]> = {
  leafSlime: () => slime('dendro'), fireSlime: () => slime('fire'), waterSlime: () => slime('water'), frostSlime: () => slime('cryo'),
  mossling: () => sprite('dendro'), snowling: () => sprite('cryo'), cinderling: () => sprite('fire'),
  golem: () => golem(['#8f7a62', '#d9c7a4'], ['#e59a2a', '#fff0a8']), magmaGolem: () => golem(['#3d2a33', '#80504a'], ['#e8391a', '#ffd06a']),
  leafWisp: () => wisp('dendro'), frostWisp: () => wisp('cryo'), stormWisp: () => wisp('electro'), emberWisp: () => wisp('fire'),
  oak, prism: () => golem(['#6f86b8', '#dbe8ff'], ['#6f8cff', '#f6e6ff'], 1), ember,
};
/** How large the shapes above are drawn. */
const SIZE: Partial<Record<MonsterKind, number>> = { oak: 1.6, prism: 1.85, ember: 1.75, golem: 1, magmaGolem: 1 };

type Shapes = { name: string; at: Three; solid: BufferGeometry | null; glow: BufferGeometry | null }[];
const shapes = new Map<MonsterKind, Shapes>();
const plain = new MeshBasicMaterial();
function shapesOf(kind: MonsterKind): Shapes {
  let s = shapes.get(kind);
  if (!s) shapes.set(kind, (s = PIECES[kind]().map((p) => { const g = (b?: Batch) => { const q = b?.mesh(plain).geometry; return q?.getAttribute('position').count ? q : null; }; return { name: p.name, at: p.at, solid: g(p.solid), glow: g(p.glow) }; })));
  return s;
}

// ---------- Signs above a monster ----------
const plates = new Map<string, CanvasTexture>();
function plate(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  let t = plates.get(key);
  if (!t) { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; draw(canvas.getContext('2d')!); t = new CanvasTexture(canvas); t.colorSpace = SRGBColorSpace; plates.set(key, t); }
  return t;
}
export const elementPlate = (e: ElementId): CanvasTexture => plate(e, 96, 96, (c) => c.drawImage(badge(e, ELEMENTS[e].color), 0, 0));
/** The two elements of a reaction, side by side. */
export const reactionPlate = (id: ReactionId): CanvasTexture => plate(id, 256, 104, (c) => {
  c.fillStyle = '#fffaf0'; c.strokeStyle = REACTIONS[id].color; c.lineWidth = 7; c.beginPath(); c.roundRect(6, 6, 244, 92, 46); c.fill(); c.stroke();
  const [a, b] = REACTIONS[id].pairs[0]!;
  c.drawImage(badge(a, ELEMENTS[a].color), 18, 13, 78, 78); c.drawImage(badge(b, ELEMENTS[b].color), 160, 13, 78, 78);
  c.strokeStyle = '#4a3a2c'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 38); c.lineTo(128, 66); c.moveTo(114, 52); c.lineTo(142, 52); c.stroke();
});
const sign = (map: CanvasTexture | null, color = '#ffffff') => { const s = new Sprite(new SpriteMaterial({ map, color, depthTest: false, transparent: true, fog: false, toneMapped: false })); s.renderOrder = 8; return s; };

/** One monster on the screen. All of its movement comes from its state, so host and guest see the same. */
class MonsterView {
  readonly root = new Group();
  private rig = new Group();
  private joints = new Map<string, Group>();
  private solid: MeshStandardMaterial;
  private bright: MeshStandardMaterial;
  private bar: { back: Sprite; fill: Sprite; mark: Sprite } | null = null;
  private stars: Group;
  private ice: Mesh<BufferGeometry, Material>;
  private bubble: Mesh<BufferGeometry, MeshBasicMaterial>;
  private wanted: Sprite;
  private shownNeed: ReactionId | null = null;
  private shownMark: ElementId | null = null;
  private stride = 0;
  private last = { x: 0, z: 0 };
  private seen = 0;
  private lastHealth: number;
  private phase: number;

  constructor(readonly m: Monster) {
    this.solid = clay(0.22); this.bright = clay(0.9, { roughness: 0.35 });
    const size = SIZE[m.kind] ?? 1;
    for (const p of shapesOf(m.kind)) {
      const g = new Group(); g.position.set(...p.at); g.userData.at = p.at;
      if (p.solid) { const q = new Mesh(p.solid, this.solid); q.castShadow = true; q.receiveShadow = true; g.add(q); }
      if (p.glow) { const q = new Mesh(p.glow, this.bright); q.castShadow = true; g.add(q); }
      this.joints.set(p.name, g); this.rig.add(g);
    }
    this.rig.scale.setScalar(size);
    const r = m.radius, tall = m.def.height;
    this.stars = new Group();
    for (let i = 0; i < 3; i++) { const s = new Mesh(STAR, STAR_PAINT); s.position.set(Math.cos((i / 3) * TAU) * r * 0.9, 0, Math.sin((i / 3) * TAU) * r * 0.9); s.scale.setScalar(m.boss ? 0.34 : 0.17); this.stars.add(s); }
    this.stars.position.y = tall + 0.1;
    this.ice = new Mesh(ICE, ICE_PAINT); this.ice.scale.set(r * 1.35, tall * 0.62, r * 1.35); this.ice.position.y = tall * 0.5;
    this.bubble = new Mesh(BUBBLE, new MeshBasicMaterial({ transparent: true, opacity: 0.26, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })); this.bubble.scale.set(r * 1.65, tall * 0.66, r * 1.65); this.bubble.position.y = tall * 0.48;
    this.wanted = sign(null); this.wanted.position.y = tall + 1.5; this.wanted.scale.set(2.7, 1.1, 1);
    this.root.add(this.rig, this.stars, this.ice, this.bubble, this.wanted);
    if (!m.boss) {
      const y = tall + 0.42, back = sign(null, '#3a2c24'), fill = sign(null, '#7ed957'), mark = sign(null);
      back.scale.set(1.16, 0.19, 1); fill.scale.set(1.08, 0.11, 1); back.position.y = fill.position.y = y; fill.renderOrder = 9; mark.scale.setScalar(0.5); mark.position.y = y + 0.42;
      this.bar = { back, fill, mark }; this.root.add(back, fill, mark);
    }
    this.lastHealth = m.health; this.phase = (m.id * 1.7) % TAU;
  }

  update(time: number, dt: number): void {
    const { m } = this, { root, rig } = this, look = m.def.look, p = m.position, j = (n: string) => this.joints.get(n), t = time + this.phase;
    root.position.set(p.x, p.y, p.z); rig.rotation.set(0, m.facing, 0, 'YXZ'); rig.position.set(0, 0, 0);
    const size = SIZE[m.kind] ?? 1, moved = Math.hypot(p.x - this.last.x, p.z - this.last.z), speed = dt > 0 ? Math.min(8, moved / dt) : 0; this.last = { x: p.x, z: p.z };
    this.stride += moved * (look === 'golem' || look === 'prism' ? 1.6 : 3.4);
    const warn = m.state === 'warn' ? Math.min(1, m.time / (m.pattern?.warn ?? 1)) : 0, blow = m.state === 'strike' ? Math.max(0, 1 - m.time * 2.5) : 0, still = m.state === 'frozen' ? 0 : 1, daze = m.state === 'dazed', going = Math.min(1, speed / 2.5) * still;
    let sx = 1, sy = 1;

    // In and out: monsters pop up from the ground, and burst into sparks.
    if (m.state === 'appear') { const k = Math.min(1, m.time / APPEAR), b = k < 0.7 ? k / 0.7 : 1 + Math.sin((k - 0.7) * 10.5) * 0.08; sx = b; sy = b; rig.rotation.y += (1 - k) * 5; }
    if (m.state === 'dead') { const k = Math.min(1, m.time / DYING); if (m.boss) { sx = 1 + k * 0.12; sy = 1 - k * 0.3; rig.rotation.z = Math.sin(m.time * 42) * 0.05; rig.position.y = -k * 0.5; } else { sx = 1 + k * 0.5; sy = Math.max(0.01, 1 - k); } }

    // How each kind moves.
    const head = j('head'), armL = j('armL'), armR = j('armR'), legL = j('legL'), legR = j('legR');
    if (look === 'slime') { const hop = Math.abs(Math.sin(this.stride)) * going, idle = Math.sin(t * 3) * 0.05 * still; rig.position.y = hop * 0.32; sy *= 1 + idle + hop * 0.18 - warn * 0.34 + blow * 0.35; sx *= 1 - idle * 0.7 - hop * 0.1 + warn * 0.22 - blow * 0.12; j('top')!.rotation.set(Math.sin(t * 2.3) * 0.12, 0, Math.sin(t * 1.7) * 0.14); }
    else if (look === 'sprite') {
      const s = Math.sin(this.stride * 1.3) * going; legL!.rotation.x = s * 1; legR!.rotation.x = -s; rig.position.y = Math.abs(s) * 0.1; rig.rotation.x = warn * -0.32 + blow * 0.5 + going * 0.12;
      head!.rotation.set(-rig.rotation.x * 0.6, 0, Math.sin(t * 1.9) * 0.07 * still); j('tail')!.rotation.y = Math.sin(t * 6) * 0.45 * still; rig.position.z = 0; if (warn) rig.position.x = Math.sin(m.time * 46) * 0.03 * warn;
    } else if (look === 'wisp') { rig.position.y = 0.25 + Math.sin(t * 2.2) * 0.13 * still; j('orbit')!.rotation.y = t * (1.4 + warn * 9); j('orbit')!.scale.setScalar(1 - warn * 0.35 + blow * 0.7); rig.rotation.x = going * 0.16 - warn * 0.2 + blow * 0.3; }
    else {
      // Golems and bosses share two arms and a heavy step.
      const s = Math.sin(this.stride) * going; if (legL) { legL.rotation.x = s * 0.55; legR!.rotation.x = -s * 0.55; }
      const act = m.pattern?.do, both = act === 'slam' || act === 'wave' || act === 'rain' || act === 'pools' || act === 'summon', lift = warn * (both ? -2.5 : -1.6) + blow * 0.7, breathe = Math.sin(t * 1.6) * 0.05 * still;
      rig.position.y = Math.abs(s) * 0.07 * size + blow * 0; rig.rotation.x = warn * -0.1 + blow * 0.16 + (daze ? 0.24 : 0); rig.rotation.z = s * 0.045;
      if (armL && armR) {
        const alone = act === 'roots' || act === 'shots'; armL.rotation.set(lift - s * 0.45 + (daze ? 0.2 : 0), 0, -breathe - 0.05 - warn * (both ? 0.3 : 0)); armR.rotation.set((alone && look !== 'ember' ? lift * 1.2 : lift) + s * 0.45 + (daze ? 0.2 : 0), 0, breathe + 0.05 + warn * (both ? 0.3 : 0));
        if (look === 'ember') { for (const [a, k] of [[armL, -1], [armR, 1]] as const) { const at = a.userData.at as Three; a.position.set(at[0] * (1 - blow * 0.25), at[1] + Math.sin(t * 2 + k) * 0.08 * still + warn * (both ? 1.1 : 0.25) - blow * 0.45 - (daze ? 0.45 : 0), at[2] + (both ? 0 : warn * -0.3 + blow * 0.8)); } rig.position.y += Math.sin(t * 1.8) * 0.06 * still; }
      }
      if (head) { head.rotation.set((daze ? 0.45 : 0) - warn * 0.12, 0, Math.sin(t * 1.3) * 0.035 * still + (daze ? Math.sin(t * 4) * 0.1 : 0)); const k = 1 + breathe * 0.6; if (look === 'oak') head.scale.set(k, 1 / k, k); }
    }
    if (daze && !m.boss) rig.rotation.z = Math.sin(m.time * 9) * 0.14;
    rig.scale.set(sx * size, sy * size, sx * size);

    // Colours: a white flash for a hit, a warm glow before a blow, cold blue when chilled.
    const hot = m.flash * 0.85, chill = m.state === 'frozen' ? 1 : Math.min(1, m.chill / 4);
    this.solid.emissiveIntensity = 0.22 + hot + warn * 0.22; this.bright.emissiveIntensity = 0.9 + hot + warn * 0.7 + blow * 0.5;
    this.solid.color.setRGB(1 - chill * 0.35 + warn * 0.16, 1 - chill * 0.05, 1 + chill * 0.3);
    this.stars.visible = daze; this.stars.rotation.y = time * 4; this.ice.visible = m.state === 'frozen';

    // The shield of a boss, and the reaction that breaks it.
    if (this.shownNeed !== m.shield) { this.shownNeed = m.shield; if (m.shield) { this.wanted.material.map = reactionPlate(m.shield); this.wanted.material.needsUpdate = true; this.bubble.material.color.set(REACTIONS[m.shield].color); } }
    this.bubble.visible = this.wanted.visible = !!m.shield && m.alive; this.bubble.rotation.y = time * 0.5; this.bubble.material.opacity = 0.17 + 0.05 * Math.sin(time * 4) + hot * 0.14; const pulse = 1 + 0.06 * Math.sin(time * 5); this.wanted.scale.set(2.7 * pulse, 1.1 * pulse, 1);

    if (!this.bar) return;
    if (m.health !== this.lastHealth) { this.lastHealth = m.health; this.seen = 6; }
    this.seen = Math.max(0, this.seen - dt);
    const show = m.alive && m.state !== 'appear' && (this.seen > 0 || m.health < m.max), share = Math.max(0.001, m.health / m.max), { back, fill, mark } = this.bar;
    back.visible = fill.visible = show; fill.scale.x = 1.08 * share; fill.center.set(0.5 / share, 0.5); fill.material.color.set(m.def.armour && !m.cracked ? '#d9c08a' : share > 0.5 ? '#7ed957' : share > 0.25 ? '#ffc83d' : '#ff6a4d');
    if (this.shownMark !== m.mark) { this.shownMark = m.mark; if (m.mark) { mark.material.map = elementPlate(m.mark); mark.material.needsUpdate = true; } }
    mark.visible = show && !!m.mark;
  }

  dispose(): void { this.solid.dispose(); this.bright.dispose(); this.bubble.material.dispose(); this.wanted.material.dispose(); if (this.bar) for (const s of Object.values(this.bar)) s.material.dispose(); }
}
const STAR = new OctahedronGeometry(1, 0), STAR_PAINT = new MeshBasicMaterial({ color: '#ffe066' }), ICE = new IcosahedronGeometry(1, 1), ICE_PAINT = new MeshBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.42, depthWrite: false }), BUBBLE = new SphereGeometry(1, 28, 18);

/** Draws all monsters of a level. */
export class MonsterViews {
  readonly group = new Group();
  private all = new Map<Monster, MonsterView>();
  constructor(private monsters: Monsters) {}
  update(time: number, dt: number): void {
    for (const m of this.monsters.list) { let v = this.all.get(m); if (!v) { v = new MonsterView(m); this.all.set(m, v); this.group.add(v.root); } v.update(time, dt); }
    for (const [m, v] of this.all) if (!this.monsters.list.includes(m)) { this.group.remove(v.root); v.dispose(); this.all.delete(m); }
  }
  /** Prepares the shapes of these kinds, so that nothing stutters when they first appear. */
  warm(kinds: Iterable<MonsterKind>): void { for (const k of kinds) shapesOf(k); }
}
