import type { ElementId } from '../core/types';

const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;
const line = (c: Ctx, pts: number[][], close = false) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x!, y!) : c.moveTo(x!, y!))); if (close) c.closePath(); };

/** The element emblems, drawn with the current fill colour in a circle of radius r. Same shapes as in the 2D game, apart from Electro's bolt. */
export function glyph(c: Ctx, el: ElementId, x: number, y: number, r: number): void {
  c.save(); c.translate(x, y); c.scale(r, r); c.strokeStyle = c.fillStyle; c.lineCap = c.lineJoin = 'round'; c.beginPath();
  if (el === 'fire') {
    c.moveTo(0, -1.05); c.bezierCurveTo(.1, -.6, .55, -.4, .42, .02); c.bezierCurveTo(.6, -.05, .66, -.22, .6, -.42); c.bezierCurveTo(1.02, .05, 1, .5, .64, .76); c.quadraticCurveTo(.34, .92, 0, 1.08); c.quadraticCurveTo(-.34, .92, -.64, .76); c.bezierCurveTo(-1, .5, -1.02, .05, -.6, -.42); c.bezierCurveTo(-.66, -.22, -.6, -.05, -.42, .02); c.bezierCurveTo(-.5, -.4, -.1, -.55, 0, -1.05);
    c.moveTo(.46, .42); c.arc(0, .42, .46, 0, TAU, true); c.fill();
    c.lineWidth = .2; c.beginPath(); c.arc(0, .42, .22, -2.6, 1.9); c.stroke();
  } else if (el === 'earth') {
    c.lineWidth = .19; line(c, [[0, -1], [.8, 0], [0, 1], [-.8, 0]], true); c.stroke();
    c.lineWidth = .17; line(c, [[-.32, -.12], [0, -.52], [.4, -.02], [.12, .3], [-.1, .04]]); c.stroke(); line(c, [[.32, .18], [0, .56], [-.4, .08]]); c.stroke();
  } else if (el === 'dendro') {
    c.lineWidth = .19; c.moveTo(0, .98); c.bezierCurveTo(-.5, .75, -1, .35, -.92, -.25); c.bezierCurveTo(-.84, -.72, -.3, -.72, 0, -.32); c.bezierCurveTo(.3, -.72, .84, -.72, .92, -.25); c.bezierCurveTo(1, .35, .5, .75, 0, .98); c.stroke();
    line(c, [[0, -1.05], [.2, -.78], [0, -.5], [-.2, -.78]], true); c.fill();
    for (const k of [-1, 1]) { c.beginPath(); c.moveTo(k * .06, .62); c.bezierCurveTo(k * .75, .42, k * .72, -.1, k * .42, -.28); c.bezierCurveTo(k * .45, .1, k * .1, .1, k * .06, .62); c.fill(); }
  } else if (el === 'air') {
    for (const k of [-1, 1]) for (const [x1, y1, w] of [[1.02, -.62, .3], [.74, -.86, .26], [.98, -.12, .22]] as const) { c.beginPath(); c.moveTo(k * .05, .62); c.bezierCurveTo(k * (x1 * .55), .5, k * (x1 * .95), y1 + .62, k * x1, y1); c.bezierCurveTo(k * (x1 - .12), y1 + .5, k * (x1 * .35), .32 - w * .4, k * .05, .62); c.fill(); }
    line(c, [[0, -.5], [.14, -.18], [0, .2], [-.14, -.18]], true); c.fill(); line(c, [[0, .66], [.16, .84], [0, 1.06], [-.16, .84]], true); c.fill();
  } else if (el === 'water') {
    c.lineWidth = .22; c.arc(.06, .02, .86, -2.35, 1.95); c.stroke();
    c.beginPath(); c.moveTo(-.4, -.3); c.bezierCurveTo(.1, -.62, .66, -.2, .5, .26); c.bezierCurveTo(.36, .62, -.1, .6, -.16, .26); c.bezierCurveTo(-.16, .02, .14, 0, .16, .2); c.stroke();
    for (const [a, b, q] of [[-.76, .12, .13], [-.56, .5, .16], [-.24, .86, .12]] as const) { c.beginPath(); c.arc(a, b, q, 0, TAU); c.fill(); }
  } else if (el === 'cryo') {
    c.lineWidth = .17; for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); line(c, [[0, 0], [0, -1]]); c.stroke(); line(c, [[-.24, -.86], [0, -.6], [.24, -.86]]); c.stroke(); }
  } else {
    line(c, [[.16, -1.02], [-.6, .16], [-.06, .16], [-.22, 1.02], [.62, -.2], [.08, -.2], [.42, -1.02]], true); c.fill();
  }
  c.restore();
}

/** A round badge with the emblem in it, for the screen controls. */
export function badge(el: ElementId, color: string, size = 96): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!, m = size / 2;
  const g = c.createRadialGradient(m * .7, m * .6, 0, m, m, m);
  g.addColorStop(0, '#ffffff66'); g.addColorStop(1, '#ffffff00');
  c.beginPath(); c.arc(m, m, m * .94, 0, TAU); c.fillStyle = color; c.fill(); c.fillStyle = g; c.fill();
  c.fillStyle = '#fff'; c.shadowColor = '#0005'; c.shadowBlur = size * .05; glyph(c, el, m, m, m * .6);
  return canvas;
}
