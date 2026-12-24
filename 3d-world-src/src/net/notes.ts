import type { Note } from '../adventure/adventure';
import type { DangerDef } from '../combat/dangers';
import { REACTIONS } from '../combat/reactions';
import { ALL_ELEMENTS, type ElementId, type Vec3 } from '../core/types';

const num = (v: unknown, most = 1e4): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most;
const spot = (v: unknown): v is Vec3 => { const p = v as Vec3 | null; return !!p && typeof p === 'object' && num(p.x) && num(p.y) && num(p.z); };
const element = (v: unknown): v is ElementId => ALL_ELEMENTS.includes(v as ElementId);
const KINDS = ['circle', 'line', 'ring', 'shot', 'field'];

/** Checks news from the other device before the game acts on it. Null if it makes no sense. */
export function readNote(raw: unknown): Note | null {
  if (!Array.isArray(raw)) return null;
  if (raw[0] === 'd') {
    const d = raw[1] as DangerDef | null;
    const ok = d && typeof d === 'object' && KINDS.includes(d.kind) && spot(d.at) && element(d.element) && num(d.yaw) && num(d.size, 20) && num(d.reach, 80) && num(d.speed, 60) && num(d.warn, 6) && num(d.stay, 20) && num(d.damage, 100);
    return ok ? ['d', d] : null;
  }
  if (raw[0] === 'r') return Object.hasOwn(REACTIONS, raw[1]) && spot(raw[2]) && element(raw[4]) && element(raw[5]) ? (raw as Note) : null;
  if (raw[0] === 'a') return element(raw[1]) && spot(raw[2]) && num(raw[3]) && num(raw[4], 10) ? (raw as Note) : null;
  if (raw[0] === 'm') return ['m'];
  if (raw[0] === 'w') return Number.isInteger(raw[1]) && raw[1] >= 0 && raw[1] < 7 && Number.isInteger(raw[2]) && raw[2] >= 0 ? ['w', raw[1], raw[2]] : null;
  return null;
}
