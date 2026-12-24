// The eight forms, sculpted to match the character sheets. Heads are centred on
// their own origin; +x is the viewer's right, +z is the front.
import { ball, clamp, hex, mix, sculpt, smax, smin, step, stroke, type P, type Paint, type Part, type Sculpt, type Shape } from './sdf.ts';

type Pt = readonly [number, number, number, number];
const flat = (c: string): Paint => { const v = hex(c); return () => v; };
const HEAD: P = [0.49, 0.405, 0.455];
const head = ball([0, 0, 0], HEAD);

/** Soft light from the top front, painted in, as on the sheets. */
const shaded = (top: string, low: string): Paint => { const a = hex(low), b = hex(top); return (_x, y, z) => mix(a, b, clamp(0.5 + y * 0.9 + z * 0.35)); };

/** A lock of hair that hugs the head: the part of a slightly bigger head inside a brush shape. */
const lock = (brush: Shape, lift: number, round = 0.035): Shape => { const big = ball([0, 0, 0], [HEAD[0] + lift, HEAD[1] + lift, HEAD[2] + lift]); return (x, y, z) => smax(big(x, y, z), brush(x, y, z), round); };

/** A flame leaning along its own curve, placed around the crown. angle 0 is the front, positive to the viewer's right. */
function flame(angle: number, ring: number, y: number, height: number, width: number, lean: number, curl = 0.05): Shape {
  const s = Math.sin(angle), c = Math.cos(angle), at = (r: number, h: number, w: number, side = 0): Pt => [s * r + side, y + h, c * r * 0.93, w];
  return stroke([
    at(ring * 0.72, -0.14, width * 0.8),
    at(ring, 0, width),
    at(ring + lean * 0.4, height * 0.28, width * 0.78),
    at(ring + lean * 0.75, height * 0.62, width * 0.42, -curl * 0.6),
    at(ring + lean, height, 0.012, curl),
  ]);
}

// ---------- Fire ----------
const RED = hex('#f23a12'), ORANGE = hex('#ff9716'), AMBER = hex('#ffb02a');
const firePaint: Paint = (x, y, z) => {
  const face = Math.exp(-((x / 0.36) ** 2 + ((y + 0.02) / 0.3) ** 2)) * step(-0.05, 0.32, z);
  const lick = step(0.12, 0.4, y) * step(0.5, 0.95, Math.sin(Math.atan2(x, z) * 7 + 1.2) * 0.5 + 0.5) * 0.65;
  const tip = step(0.42, 0.85, y) * 0.75;
  return mix(mix(RED, ORANGE, clamp(face * 0.95 + lick)), AMBER, tip);
};
const flames: Shape[] = [
  flame(0.1, 0.03, 0.36, 0.52, 0.2, -0.02, 0.07),
  flame(-0.95, 0.24, 0.27, 0.42, 0.135, 0.07, -0.02),
  flame(0.95, 0.25, 0.27, 0.44, 0.135, 0.07, 0.03),
  flame(-1.55, 0.385, 0.16, 0.34, 0.11, 0.06, -0.02),
  flame(1.55, 0.385, 0.16, 0.36, 0.11, 0.06, 0.03),
  flame(-2.45, 0.26, 0.27, 0.36, 0.14, 0.06, -0.02),
  flame(2.45, 0.27, 0.25, 0.4, 0.14, 0.07, 0.03),
  flame(3.14, 0.2, 0.33, 0.36, 0.15, 0.04, 0.03),
  flame(0, 0.2, 0.31, 0.24, 0.15, 0.0, -0.03),
];
const fire = sculpt([{ shape: head, paint: firePaint }, ...flames.map((shape): Part => ({ shape, paint: firePaint, blend: 0.09 }))]);

// ---------- Earth ----------
const facets: { n: P; r: number; c: number }[] = [];
for (let i = 0; i < 54; i++) { // evenly spread directions, each nudged a little
  const y = 1 - (2 * (i + 0.5)) / 54, a = i * 2.39996 + Math.sin(i * 12.9) * 0.22, r = Math.sqrt(1 - y * y);
  const j = Math.sin(i * 78.2) * 0.12, l = Math.hypot(r, y + j);
  facets.push({ n: [(Math.cos(a) * r) / l, (y + j) / l, (Math.sin(a) * r) / l], r: 0.945 + 0.02 * Math.sin(i * 41.3), c: Math.sin(i * 91.7) });
}
const rockAt = (x: number, y: number, z: number) => {
  let a = -9, b = -9, c = 0;
  for (const f of facets) { const d = (x / 0.5) * f.n[0] + (y / 0.44) * f.n[1] + (z / 0.475) * f.n[2] - f.r; if (d > a) { b = a; a = d; c = f.c; } else if (d > b) b = d; }
  return { d: a * 0.44, edge: a - b, tone: c };
};
const BROWN = hex('#a5683c'), UMBER = hex('#7b4a29'), TAN = hex('#b97c4c');
const rockPaint: Paint = (x, y, z) => {
  const r = rockAt(x, y, z), speck = Math.sin(x * 61 + 3) * Math.sin(y * 57) * Math.sin(z * 63 + 1);
  let c = mix(BROWN, r.tone > 0 ? TAN : UMBER, Math.abs(r.tone) * 0.38);
  c = mix(c, UMBER, clamp(1 - r.edge / 0.018) * 0.45);
  return mix(c, UMBER, clamp(speck * 3 - 1.7) * 0.7);
};
const LEAF = shaded('#58c832', '#2f9a22');
const leaf = (side: number): Shape => stroke([[0, 0.555, 0, 0.022], [side * 0.08, 0.63, 0, 0.055], [side * 0.18, 0.665, 0, 0.066], [side * 0.29, 0.66, 0, 0.012]], { axis: [side * -0.25, 0.75, 0.6], by: 2.6 });
const earth = sculpt([
  { shape: (x, y, z) => rockAt(x, y, z).d, paint: rockPaint },
  { shape: stroke([[0, 0.36, 0, 0.04], [0, 0.48, 0.01, 0.026], [0, 0.565, 0, 0.028]]), paint: flat('#3f9a26'), blend: 0.02 },
  { shape: leaf(1), paint: LEAF, blend: 0.022 },
  { shape: leaf(-1), paint: LEAF, blend: 0.022 },
]);

// ---------- Dendro ----------
const dendroPaint: Paint = (x, y, z) => {
  const face = Math.exp(-((x / 0.4) ** 2 + ((y + 0.04) / 0.32) ** 2)) * step(-0.05, 0.3, z);
  return mix(mix(hex('#35a010'), hex('#6fce1c'), clamp(face + 0.18)), hex('#7fdb2a'), step(0.4, 0.8, y) * 0.6);
};
const dendro = sculpt([
  { shape: head, paint: dendroPaint },
  { shape: stroke([[0, 0.24, 0.05, 0.25], [-0.03, 0.44, 0, 0.17], [-0.05, 0.6, -0.02, 0.1], [0.03, 0.72, -0.02, 0.05], [0.13, 0.83, -0.02, 0.01]]), paint: dendroPaint, blend: 0.08 },
  ...([[-0.75, 0.26, 0.24, 0.32, 0.12, 0.05, -0.03], [0.75, 0.26, 0.24, 0.33, 0.12, 0.05, 0.03], [-1.35, 0.4, 0.07, 0.36, 0.1, 0.09, -0.03], [1.35, 0.4, 0.07, 0.38, 0.1, 0.09, 0.03],
    [-1.75, 0.43, -0.06, 0.28, 0.08, 0.1, -0.02], [1.75, 0.43, -0.06, 0.28, 0.08, 0.1, 0.02], [2.4, 0.28, 0.2, 0.3, 0.13, 0.05, 0.02], [-2.4, 0.28, 0.2, 0.3, 0.13, 0.05, -0.02]] as const)
    .map(([a, r, y, h, w, l, c]): Part => ({ shape: flame(a, r, y, h, w, l, c), paint: dendroPaint, blend: 0.05 })),
]);

// ---------- Electro Boy ----------
const VIOLET = hex('#9a35f0'), DEEP = hex('#7a22d8'), ORCHID = hex('#cc66fb'), SPARK = hex('#ffc4fb');
/** The zigzag hairline of the paler front of the head. */
const hairline = (x: number) => { const t = Math.abs(((x + 1.043) / 0.149) % 2 - 1); return 0.33 - 0.55 * x * x + 0.15 * t - 0.09; };
const electroFace: Paint = (x, y, z) => {
  const side = z - 0.02 - 0.55 * Math.max(0, y), line = Math.min(hairline(x) - y, side * 1.6);
  const base = mix(DEEP, VIOLET, clamp(0.55 + y)), pale = mix(VIOLET, ORCHID, clamp(0.45 + z * 0.9 + y * 0.6));
  return mix(mix(base, pale, step(-0.01, 0.01, line)), SPARK, clamp(1 - Math.abs(line) / 0.026));
};
const electroSpike: Paint = (_x, y, z) => mix(DEEP, VIOLET, clamp(0.4 + y * 0.8 + z * 0.3));
const bolt = (angle: number, ring: number, y: number, h: number, w: number, lean: number): Shape => flame(angle, ring, y, h, w, lean, 0.03 * Math.sign(angle || 1));
const electroBoy = sculpt([
  { shape: head, paint: electroFace },
  { shape: stroke([[0, 0.3, -0.05, 0.22], [-0.02, 0.5, -0.06, 0.15], [0, 0.67, -0.05, 0.08], [0.1, 0.82, -0.04, 0.012]]), paint: electroSpike, blend: 0.04 },
  ...([[-1.3, 0.24, 0.26, 0.42, 0.13, 0.1], [1.3, 0.24, 0.26, 0.42, 0.13, 0.1], [-1.75, 0.38, 0.12, 0.42, 0.12, 0.13], [1.75, 0.38, 0.12, 0.42, 0.12, 0.13],
    [-1.7, 0.42, -0.06, 0.32, 0.1, 0.17], [1.7, 0.42, -0.06, 0.32, 0.1, 0.17], [-1.7, 0.39, -0.18, 0.2, 0.08, 0.16], [1.7, 0.39, -0.18, 0.2, 0.08, 0.16],
    [2.5, 0.28, 0.2, 0.38, 0.14, 0.1], [-2.5, 0.28, 0.2, 0.38, 0.14, 0.1], [3.14, 0.32, 0.12, 0.34, 0.15, 0.1]] as const)
    .map(([a, r, y, h, w, l]): Part => ({ shape: bolt(a, r, y, h, w, l), paint: electroSpike, blend: 0.03 })),
]);

// ---------- Hair shared by the girls: two locks parted in the middle ----------
/** side -1 is the viewer's left. */
const fringe = (side: number, lift: number, drop = 0): Shape => {
  const cover = lock(ball([side * 0.27, 0.27 - drop, 0.2], [0.35, 0.165, 0.4], [0.25, side * -0.3, side * -0.62]), lift);
  const tip = stroke([[side * 0.34, 0.21 - drop, 0.27, 0.06], [side * 0.46, 0.1 - drop, 0.19, 0.05], [side * 0.555, 0.055 - drop, 0.14, 0.012]]);
  return (x, y, z) => smin(cover(x, y, z), tip(x, y, z), 0.05);
};

// ---------- Water ----------
const waterSkin = shaded('#35b6ff', '#1187ea'), waterHair = shaded('#3dc0ff', '#1690ee');
const bun = (paint: Paint): Part[] => [
  { shape: ball([0, 0.535, -0.05], [0.2, 0.155, 0.19]), paint, blend: 0.02 },
];
const water = sculpt([
  { shape: head, paint: waterSkin },
  { shape: lock(ball([0, 0.2, -0.32], [0.46, 0.44, 0.38]), 0.028), paint: waterHair, blend: 0.022 },
  { shape: ball([0, 0.17, -0.36], [0.21, 0.2, 0.14]), paint: waterHair, blend: 0.022 },
  { shape: fringe(-1, 0.05), paint: waterHair, blend: 0.022 },
  { shape: fringe(1, 0.05), paint: waterHair, blend: 0.022 },
  { shape: (x, y, z) => { const a = Math.hypot(x, z + 0.05) - 0.185, b = y - 0.415; return Math.hypot(a, b) - 0.04; }, paint: flat('#0b5fcf'), blend: 0.016 },
  ...bun(waterHair),
]);

// ---------- Air ----------
const airSkin = shaded('#f7f6f4', '#d9dce3'), airHair = shaded('#ffffff', '#dbe5ef');
/** A raised curl lying on the hair. */
const curl = (cx: number, cy: number, r: number, spin: number): Part => {
  const big = [HEAD[0] + 0.1, HEAD[1] + 0.1, HEAD[2] + 0.1], pts: Pt[] = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9, a = spin * (0.6 + t * 7.4), q = r * (1 - t * 0.86), x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q;
    pts.push([x, y, big[2]! * Math.sqrt(Math.max(0, 1 - (x / big[0]!) ** 2 - (y / big[1]!) ** 2)) + 0.004, 0.024]);
  }
  return { shape: stroke(pts), paint: airHair, blend: 0.012 };
};
const puff = (x: number, y: number, z: number, r: number): Part => ({ shape: ball([x, y, z], [r, r * 0.92, r]), paint: airHair, blend: 0.022 });
const air = sculpt([
  { shape: head, paint: airSkin },
  puff(0, 0.05, -0.42, 0.21), puff(0.27, 0.12, -0.33, 0.19), puff(-0.27, 0.12, -0.33, 0.19), puff(0.17, -0.12, -0.36, 0.18), puff(-0.17, -0.12, -0.36, 0.18),
  puff(0.15, 0.33, -0.27, 0.2), puff(-0.15, 0.33, -0.27, 0.2), puff(0.42, 0.02, -0.12, 0.16), puff(-0.42, 0.02, -0.12, 0.16), puff(0.38, -0.15, -0.14, 0.14), puff(-0.38, -0.15, -0.14, 0.14),
  puff(-0.41, 0.17, 0.05, 0.16), puff(0.4, 0.2, 0.0, 0.17), puff(0.43, -0.05, 0.1, 0.095), puff(-0.44, -0.06, 0.1, 0.1),
  { shape: fringe(-1, 0.085, 0.01), paint: airHair, blend: 0.02 },
  { shape: fringe(1, 0.1, 0.01), paint: airHair, blend: 0.02 },
  curl(0.23, 0.3, 0.1, 1), curl(-0.3, 0.25, 0.08, -1),
  { shape: stroke([[0.38, 0.24, 0.22, 0.1], [0.5, 0.17, 0.16, 0.07], [0.6, 0.2, 0.13, 0.042], [0.62, 0.3, 0.12, 0.022], [0.585, 0.345, 0.12, 0.01]]), paint: airHair, blend: 0.03 },
  { shape: stroke([[0.45, 0.06, 0.16, 0.07], [0.53, 0.0, 0.15, 0.045], [0.59, 0.03, 0.14, 0.012]]), paint: airHair, blend: 0.03 },
  { shape: ball([-0.03, 0.47, 0.0], [0.23, 0.15, 0.2], [0, 0, 0.2]), paint: airHair, blend: 0.022 },
  { shape: stroke([[-0.17, 0.46, 0.03, 0.07], [-0.08, 0.6, 0.03, 0.08], [0.08, 0.61, 0.02, 0.07], [0.2, 0.5, 0.02, 0.03]]), paint: airHair, blend: 0.022 },
]);

// ---------- Cryo ----------
const cryoSkin = shaded('#c3e8ff', '#97cef6'), cryoHair = shaded('#b1e3ff', '#74bcee');
const cryo = sculpt([
  { shape: head, paint: cryoSkin },
  { shape: lock((x, y, z) => smax(z - 0.14 + 0.12 * step(0, 0.35, y), -y - 0.36, 0.05), 0.032), paint: cryoHair, blend: 0.022 },
  { shape: fringe(-1, 0.055), paint: cryoHair, blend: 0.022 },
  { shape: fringe(1, 0.06, -0.01), paint: cryoHair, blend: 0.022 },
  { shape: stroke([[-0.47, 0.03, 0.08, 0.06], [-0.5, -0.07, 0.08, 0.055], [-0.56, -0.05, 0.1, 0.012]]), paint: cryoHair, blend: 0.03 },
  { shape: stroke([[0.47, 0.03, 0.08, 0.06], [0.5, -0.08, 0.08, 0.05], [0.47, -0.17, 0.09, 0.012]]), paint: cryoHair, blend: 0.03 },
  { shape: stroke([[-0.12, 0.41, -0.02, 0.075], [-0.11, 0.53, -0.02, 0.085], [0.0, 0.59, -0.02, 0.08], [0.12, 0.55, -0.01, 0.055], [0.17, 0.48, 0, 0.012]]), paint: cryoHair, blend: 0.022 },
  { shape: ball([0.02, 0.45, -0.03], [0.17, 0.085, 0.15]), paint: cryoHair, blend: 0.022 },
]);

// ---------- Electro Girl ----------
const plumSkin = shaded('#b35cff', '#7d2fe0');
/** Pink light along the rim of a petal, with a jagged vein through it. */
const petalPaint = (shape: Shape, side: number): Paint => {
  const base = shaded('#a04cf6', '#7427d6');
  return (x, y, z) => {
    const outer = head(x, y, z), rim = clamp(1 - Math.abs(outer - 0.02) / 0.016) * step(0.02, 0, Math.abs(shape(x, y, z)));
    const u = side * x, path = 0.33 - u * 0.52 + 0.03 * (2 * Math.abs(((u * 11) % 2) - 1) - 1);
    const vein = z > 0.05 && u > 0.1 && u < 0.47 ? clamp(1 - Math.abs(y - path) / 0.022) : 0;
    return mix(base(x, y, z), SPARK, clamp(Math.max(rim * 0.9, vein)));
  };
};
const petals: Part[] = ([-1, 1] as const).flatMap((s) => {
  const front = fringe(s, 0.07, -0.01);
  const back = lock(ball([s * 0.25, 0.27, -0.24], [0.36, 0.17, 0.36], [-0.25, s * 0.3, s * -0.55]), 0.06);
  return [{ shape: front, paint: petalPaint(front, s), blend: 0.02 }, { shape: back, paint: petalPaint(back, s), blend: 0.02 }];
});
const budPaint: Paint = (x, y, z) => mix(shaded('#a855f7', '#7a2bdc')(x, y, z), SPARK, clamp(1 - Math.abs(x - 0.03 - (y - 0.5) * 0.25) / 0.012) * step(0.42, 0.5, y) * 0.55);
const electroGirl = sculpt([
  { shape: head, paint: plumSkin },
  { shape: stroke([[-0.455, 0.12, -0.02, 0.09], [-0.485, -0.06, -0.01, 0.085], [-0.44, -0.22, 0, 0.03]]), paint: plumSkin, blend: 0.022 },
  { shape: stroke([[0.455, 0.12, -0.02, 0.09], [0.485, -0.06, -0.01, 0.085], [0.44, -0.22, 0, 0.03]]), paint: plumSkin, blend: 0.022 },
  ...petals,
  { shape: stroke([[0.02, 0.38, -0.03, 0.08], [0.03, 0.5, -0.03, 0.155], [-0.01, 0.62, -0.03, 0.115], [-0.13, 0.75, -0.03, 0.012]]), paint: budPaint, blend: 0.022 },
]);

// ---------- Bodies ----------
export const ARM: readonly [P, P] = [[0.115, 0.66, 0], [0.315, 0.365, 0.02]];
export const LEG: readonly [P, P] = [[0.095, 0.33, 0], [0.105, 0.09, 0]];
export const legs: Shape = (x, y, z) => { const a = Math.abs(x); return smin(stroke([[LEG[0][0], LEG[0][1], 0, 0.084], [LEG[1][0], LEG[1][1], 0, 0.084]])(a, y, z), ball([0.107, 0.065, 0.025], [0.09, 0.066, 0.112])(a, y, z), 0.04); };
export const arms: Shape = (x, y, z) => stroke([[ARM[0][0], ARM[0][1], 0, 0.06], [0.225, 0.52, 0.005, 0.074], [ARM[1][0], ARM[1][1], 0.02, 0.088]])(Math.abs(x), y, z);
export const trunk: Shape = stroke([[0, 0.72, 0, 0.11], [0, 0.6, 0, 0.15], [0, 0.42, 0.005, 0.185]], { axis: [0, 0, 1], by: 1.12 });
const body: Shape = (x, y, z) => smin(smin(trunk(x, y, z), legs(x, y, z), 0.035), arms(x, y, z), 0.045);

const skins: Record<string, Paint> = {
  fire: shaded('#ff4a1c', '#e22d10'),
  water: shaded('#2aa9fb', '#1080e4'),
  air: shaded('#f7f6f4', '#d6dae2'),
  dendro: shaded('#55bd16', '#2f930f'),
  electroBoy: shaded('#a944f7', '#7d25dc'),
  electroGirl: shaded('#a44df8', '#752bd8'),
  earth: (x, y, z) => {
    const cell = Math.sin(Math.round(x * 9 + y * 3) * 12.9 + Math.round(y * 9 - x * 2) * 78.2 + Math.round(z * 8) * 37.7);
    return mix(hex('#97603a'), cell > 0 ? hex('#ab7142') : hex('#7d4c2b'), Math.abs(cell) * 0.32);
  },
  cryo: (x, y, z) => mix(shaded('#a3d8fd', '#7abcf0')(x, y, z), hex('#d8f1ff'), step(0.115, 0.1, Math.abs(x)) * step(0.32, 0.34, y) * step(0.03, 0.08, z) * 0.85),
};

export const FORMS: Record<string, { head: Sculpt; body: Sculpt }> = Object.fromEntries(
  Object.entries({ fire, earth, dendro, electroBoy, water, air, cryo, electroGirl }).map(([id, h]) => [id, { head: h, body: { d: body, paint: skins[id]! } }]),
);
/** The bare front of the head, which the face is laid on. */
export const faceOf = (id: string): Shape => (id === 'earth' ? (x, y, z) => rockAt(x, y, z).d : head);
export const bodyShape = body;
