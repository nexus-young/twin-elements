import { CanvasTexture, SRGBColorSpace } from 'three';
import type { ElementId, HeroId } from '../core/types';
import { glyph } from './glyphs';

export type Mood = 'calm' | 'blink' | 'fierce' | 'startled';

/** Each form's own eyes, as on its character sheet. */
interface EyeStyle { kind: 'ring' | 'arc' | 'dark'; ink: string; iris?: string; w: number; h: number; glow?: boolean }
export const EYES: Record<string, EyeStyle> = {
  fire: { kind: 'ring', ink: '#3a1408', iris: '#ffe94e', w: 0.056, h: 0.098 },
  earth: { kind: 'ring', ink: '#2c1a0e', iris: '#4df03c', w: 0.088, h: 0.1, glow: true },
  dendro: { kind: 'ring', ink: '#1d4a0c', iris: '#d9f56b', w: 0.078, h: 0.09 },
  electroBoy: { kind: 'ring', ink: '#3a1266', iris: '#ffd9ff', w: 0.074, h: 0.096 },
  water: { kind: 'arc', ink: '#062a55', w: 0.08, h: 0.09 },
  air: { kind: 'dark', ink: '#2c3646', w: 0.064, h: 0.09 },
  cryo: { kind: 'dark', ink: '#1c3a7a', w: 0.066, h: 0.078 },
  electroGirl: { kind: 'arc', ink: '#33155e', w: 0.08, h: 0.075 },
};
export const EYE_X = 0.19;

const PX = 512 / 0.66; // the face patch is 0.66 wide and 0.5 tall
const cache = new Map<string, CanvasTexture>();

const texture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
};
const once = (key: string, make: () => CanvasTexture) => { let t = cache.get(key); if (!t) cache.set(key, (t = make())); return t; };

export function face(form: string, mood: Mood): CanvasTexture {
  return once(`${form}/${mood}`, () => texture(512, 388, (c) => {
    const s = EYES[form]!;
    c.scale(PX, PX); c.translate(0.33, 0.2); // now in the head's own units, with y pointing down
    c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = s.ink;
    const oval = (x: number, y: number, w: number, h: number) => { c.beginPath(); c.ellipse(x, y, w, h, 0, 0, Math.PI * 2); };
    for (const side of [-1, 1]) {
      const x = side * EYE_X, y = 0.015;
      c.lineWidth = 0.024;
      if (mood === 'blink' || (s.kind === 'arc' && mood === 'calm')) {
        const flip = s.kind === 'arc' && mood === 'blink' ? 0.55 : 1;
        c.beginPath(); c.moveTo(x - s.w * 0.9, y + 0.035); c.bezierCurveTo(x - s.w * 0.85, y - 0.075 * flip, x + s.w * 0.85, y - 0.075 * flip, x + s.w * 0.9, y + 0.035); c.stroke();
        continue;
      }
      if (mood === 'fierce' && s.kind === 'arc') { // the girls' > <
        c.beginPath(); c.moveTo(x + side * 0.065, y - 0.05); c.lineTo(x - side * 0.055, y); c.lineTo(x + side * 0.065, y + 0.045); c.stroke();
        continue;
      }
      const [w, h] = mood === 'startled' ? [0.072, 0.092] : s.kind === 'arc' ? [0.066, 0.09] : [s.w, s.h];
      c.save();
      if (mood === 'fierce') { c.beginPath(); c.moveTo(x - side * 0.12, y + 0.0); c.lineTo(x + side * 0.12, y - 0.08); c.lineTo(x + side * 0.12, y + 0.2); c.lineTo(x - side * 0.12, y + 0.2); c.clip(); }
      if (s.glow) { const g = c.createRadialGradient(x, y, 0.05, x, y, 0.14); g.addColorStop(0, '#3dff3088'); g.addColorStop(1, '#3dff3000'); c.fillStyle = g; oval(x, y, 0.14, 0.14); c.fill(); }
      c.fillStyle = s.ink; oval(x, y, w, h); c.fill();
      if (s.kind === 'ring') {
        const inner = s.glow ? 0.8 : form === 'fire' ? 0.56 : 0.68;
        const g = c.createRadialGradient(x, y - h * 0.1, 0, x, y, h * inner);
        g.addColorStop(0, '#ffffee'); g.addColorStop(0.55, s.iris!); g.addColorStop(1, s.iris!);
        c.fillStyle = s.glow ? g : s.iris!; oval(x, y, w * inner, h * (inner + 0.08)); c.fill();
        if (mood === 'startled' || mood === 'fierce') { c.fillStyle = s.ink; oval(x, y, w * 0.24, h * 0.26); c.fill(); }
      } else {
        c.fillStyle = '#ffffff'; oval(x + (form === 'air' ? 0 : -w * 0.22), y - h * 0.24, w * 0.33, h * 0.38); c.fill();
        if (form !== 'air') { c.globalAlpha = 0.6; oval(x + w * 0.3, y + h * 0.4, w * 0.18, h * 0.16); c.fill(); }
      }
      c.restore();
      if (mood === 'fierce') { c.lineWidth = 0.026; c.beginPath(); c.moveTo(x - side * 0.09, y + 0.008); c.lineTo(x + side * 0.1, y - 0.068); c.stroke(); }
    }
    // Mouth
    c.strokeStyle = c.fillStyle = s.ink;
    const my = 0.175;
    if (mood === 'startled') { oval(0, my + 0.012, 0.034, 0.042); c.fill(); return; }
    if (mood === 'fierce') {
      c.beginPath(); c.moveTo(-0.075, my - 0.01); c.quadraticCurveTo(0, my + 0.012, 0.075, my - 0.01); c.quadraticCurveTo(0.06, my + 0.075, 0, my + 0.075); c.quadraticCurveTo(-0.06, my + 0.075, -0.075, my - 0.01); c.fill();
      c.fillStyle = '#e8574f'; oval(0, my + 0.05, 0.034, 0.016); c.fill(); return;
    }
    const wide = form === 'cryo' ? 0.045 : form === 'air' ? 0.06 : 0.09;
    c.lineWidth = form === 'cryo' ? 0.012 : 0.02;
    c.beginPath(); c.moveTo(-wide, my); c.quadraticCurveTo(0, my + wide * 0.62, wide, my); c.stroke();
  }));
}

const MARKS: Record<ElementId, [fill: string, halo: string]> = {
  fire: ['#ffe45e', '#ffb02000'], earth: ['#ffe033', '#ffc40099'], dendro: ['#f2ffd2', '#d8ff9000'], electro: ['#ffe6ff', '#ff8cffcc'],
  water: ['#8ff3ff', '#7deaff33'], air: ['#17c3a0', '#7dfff099'], cryo: ['#ffffff', '#ffffff55'],
};

export const emblem = (el: ElementId): CanvasTexture => once(`mark/${el}`, () => texture(192, 192, (c) => {
  const [fill, halo] = MARKS[el];
  c.fillStyle = fill; c.shadowColor = halo; c.shadowBlur = 30;
  glyph(c, el, 96, 96, 66);
  if (!halo.endsWith('00')) glyph(c, el, 96, 96, 66);
}));

export const formName = (hero: HeroId, el: ElementId): string => (el === 'electro' ? (hero === 0 ? 'electroBoy' : 'electroGirl') : el);
