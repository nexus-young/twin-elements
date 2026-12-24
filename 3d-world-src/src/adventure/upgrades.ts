import type { LevelId } from '../levels/types';

export interface Upgrade { id: 'heart' | 'might' | 'haste' | 'bond'; name: string; about: string; costs: readonly number[] }
/** Bought with gems between levels. Everything here helps both heroes. */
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
export interface Progress { levels: Partial<Record<LevelId, LevelRecord>>; purse: number; coins: number; upgrades: Levels; powers: Power[] }
export const freshProgress = (): Progress => ({ levels: {}, purse: 0, coins: 0, upgrades: { heart: 0, might: 0, haste: 0, bond: 0 }, powers: [] });

const whole = (v: unknown, max: number): number => (Number.isInteger(v) && (v as number) >= 0 ? Math.min(max, v as number) : 0);
/** Reads saved progress and drops anything that makes no sense. */
export function readProgress(raw: unknown, levels: readonly { id: LevelId; gems: readonly { id: string }[] }[]): Progress {
  const out = freshProgress(), r = raw as Partial<Progress> | null;
  if (!r || typeof r !== 'object') return out;
  for (const { id, gems } of levels) {
    const l = r.levels?.[id];
    if (l && typeof l === 'object') out.levels[id] = { done: l.done === true, best: whole(l.best, 1e6), gems: Array.isArray(l.gems) ? gems.map((g) => g.id).filter((g) => l.gems.includes(g)) : [] };
  }
  out.purse = whole(r.purse, 1e6); out.coins = whole(r.coins, 1e6);
  for (const u of UPGRADES) out.upgrades[u.id] = whole(r.upgrades?.[u.id], u.costs.length);
  if (Array.isArray(r.powers)) out.powers = POWERS.filter((p) => r.powers!.includes(p));
  return out;
}

/** The first level is always open. The others open when the one before is done. */
export const isOpen = (p: Progress, order: readonly LevelId[], id: LevelId): boolean => { const i = order.indexOf(id); return i === 0 || (i > 0 && !!p.levels[order[i - 1]!]?.done); };
export function buy(p: Progress, id: Upgrade['id']): boolean {
  const cost = UPGRADES.find((u) => u.id === id)!.costs[p.upgrades[id]];
  if (cost === undefined || p.purse < cost) return false;
  p.purse -= cost; p.upgrades[id]++;
  return true;
}

/** Coins that make one gem. */
export const RATE = 10;
/** Turns coins into up to this many gems, and says how many it made. */
export function swapCoins(p: Progress, most = Infinity): number {
  const n = Math.min(most, Math.floor(p.coins / RATE));
  p.coins -= n * RATE; p.purse += n;
  return n;
}

/** What the upgrades and powers come to. */
export interface Boons { health: number; might: number; burstRest: number; bond: number; finisher: boolean; wind: boolean; crown: boolean }
export const boonsOf = (p: Progress): Boons => ({
  health: 100 + 20 * p.upgrades.heart, might: 1 + 0.12 * p.upgrades.might, burstRest: 4 * (1 - 0.15 * p.upgrades.haste), bond: 1 + 0.2 * p.upgrades.bond,
  finisher: p.powers.includes('finisher'), wind: p.powers.includes('wind'), crown: p.powers.includes('crown'),
});
