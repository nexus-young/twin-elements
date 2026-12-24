import type { LevelId } from '../levels/types';

export interface Upgrade { id: 'heart' | 'might' | 'haste' | 'bond'; name: string; about: string; costs: readonly number[] }
/** Bought with gems between levels, for the next level only. Everything here helps both heroes. */
export const UPGRADES: readonly Upgrade[] = [
  { id: 'heart', name: 'Big heart', about: '+20 health', costs: [25, 60, 110] },
  { id: 'might', name: 'Might', about: 'Attacks and bursts hurt 12% more', costs: [30, 70, 120] },
  { id: 'haste', name: 'Quick burst', about: 'Bursts are ready 15% sooner', costs: [25, 60, 100] },
  { id: 'bond', name: 'Strong bond', about: 'Reactions hurt monsters 20% more', costs: [35, 80, 130] },
];
export type Levels = Record<Upgrade['id'], number>;
export const POWERS = ['finisher', 'wind', 'crown'] as const;
export type Power = (typeof POWERS)[number];

export interface LevelRecord { done: boolean; best: number; gems: string[] }
/** Gems that were won around the same time, and when. */
export type Lot = [gems: number, at: number];
export interface Progress { levels: Partial<Record<LevelId, LevelRecord>>; lots: Lot[]; coins: number; upgrades: Levels; powers: Power[] }
/** How long gems last, in milliseconds. */
export const GEMS_LAST = 24 * 3600e3;
/** Gems won this close together count as one lot, which keeps the save short. */
const TOGETHER = 60e3;
export const freshProgress = (): Progress => ({ levels: {}, lots: [], coins: 0, upgrades: { heart: 0, might: 0, haste: 0, bond: 0 }, powers: [] });

export const purseOf = (p: Progress): number => p.lots.reduce((sum, [n]) => sum + n, 0);
export function earn(p: Progress, gems: number, now = Date.now()): void {
  if (gems <= 0) return;
  const last = p.lots.at(-1);
  if (last && now - last[1] < TOGETHER) last[0] += gems; else p.lots.push([gems, now]);
}
/** Drops the gems that have run out. */
export function expire(p: Progress, now = Date.now()): void { if (p.lots.some(([, at]) => now - at >= GEMS_LAST)) p.lots = p.lots.filter(([, at]) => now - at < GEMS_LAST); }
/** Takes the oldest gems first. */
function spend(p: Progress, gems: number): void {
  for (const lot of p.lots) { const n = Math.min(gems, lot[0]); lot[0] -= n; gems -= n; }
  p.lots = p.lots.filter(([n]) => n);
}

const whole = (v: unknown, max: number): number => (Number.isInteger(v) && (v as number) >= 0 ? Math.min(max, v as number) : 0);
/** Reads saved progress and drops anything that makes no sense. */
export function readProgress(raw: unknown, levels: readonly { id: LevelId; gems: readonly { id: string }[] }[], now = Date.now()): Progress {
  const out = freshProgress(), r = raw as (Partial<Progress> & { purse?: unknown }) | null;
  if (!r || typeof r !== 'object') return out;
  for (const { id, gems } of levels) {
    const l = r.levels?.[id];
    if (l && typeof l === 'object') out.levels[id] = { done: l.done === true, best: whole(l.best, 1e6), gems: Array.isArray(l.gems) ? gems.map((g) => g.id).filter((g) => l.gems.includes(g)) : [] };
  }
  // A clock that was set back must not make gems last longer.
  if (Array.isArray(r.lots)) { for (const l of r.lots as unknown[]) if (Array.isArray(l) && whole(l[0], 1e6) && Number.isFinite(l[1])) out.lots.push([whole(l[0], 1e6), Math.min(now, l[1])]); out.lots.sort((a, b) => a[1] - b[1]); expire(out, now); }
  else earn(out, whole(r.purse, 1e6), now); // from before gems ran out
  out.coins = whole(r.coins, 1e6);
  for (const u of UPGRADES) out.upgrades[u.id] = whole(r.upgrades?.[u.id], u.costs.length);
  if (Array.isArray(r.powers)) out.powers = POWERS.filter((p) => r.powers!.includes(p));
  return out;
}

/** The first level is always open. The others open when the one before is done. */
export const isOpen = (p: Progress, order: readonly LevelId[], id: LevelId): boolean => { const i = order.indexOf(id); return i === 0 || (i > 0 && !!p.levels[order[i - 1]!]?.done); };
export function buy(p: Progress, id: Upgrade['id']): boolean {
  const cost = UPGRADES.find((u) => u.id === id)!.costs[p.upgrades[id]];
  if (cost === undefined || purseOf(p) < cost) return false;
  spend(p, cost); p.upgrades[id]++;
  return true;
}

/** The level they were bought for is over. */
export const useUp = (p: Progress): void => { p.upgrades = freshProgress().upgrades; };

/** Coins that make one gem. */
export const RATE = 10;
/** Turns coins into up to this many gems, and says how many it made. */
export function swapCoins(p: Progress, most = Infinity): number {
  const n = Math.min(most, Math.floor(p.coins / RATE));
  p.coins -= n * RATE; earn(p, n);
  return n;
}

/** What the upgrades and powers come to. */
export interface Boons { health: number; might: number; burstRest: number; bond: number; finisher: boolean; wind: boolean; crown: boolean }
export const boonsOf = (p: Progress): Boons => ({
  health: 100 + 20 * p.upgrades.heart, might: 1 + 0.12 * p.upgrades.might, burstRest: 4 * (1 - 0.15 * p.upgrades.haste), bond: 1 + 0.2 * p.upgrades.bond,
  finisher: p.powers.includes('finisher'), wind: p.powers.includes('wind'), crown: p.powers.includes('crown'),
});
