import { HEARTS } from '../adventure/adventure';
import { boonsOf, buy, expire, GEMS_LAST, isOpen, POWERS, purseOf, UPGRADES, type Progress, RATE, swapCoins } from '../adventure/upgrades';
import { LEVELS, levelOf } from '../levels';
import { HERO_NAMES, type HeroId } from '../core/types';
import type { LevelId } from '../levels/types';
import { $, clockText } from './ui';
import { PICTURES } from './pictures';

export type Place = LevelId | 'island';
const ORDER = LEVELS.map((l) => l.id);
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>', LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/></svg>';
const make = (tag: string, cls: string, text = ''): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };

export const nextLevel = (id: Place): LevelId | null => (id === 'island' ? null : ORDER[ORDER.indexOf(id) + 1] ?? null);

/** The screen with all levels, what is open, and the upgrades. */
export class LevelSelect {
  constructor(private progress: () => Progress, private best: () => number, private save: () => void, private go: (place: Place) => void) {}

  /** `may` is off on the device of Player 2, who follows Player 1. */
  draw(may: boolean, duo: boolean, solo = false): void {
    const p = this.progress(); expire(p);
    $('#levelsay').textContent = may ? 'Finish a level to open the next one. Chests hold coins to swap for gems.' : 'Player 1 chooses the level. You can spend your gems meanwhile.';
    $('#levelsback').textContent = duo ? 'Leave the game' : 'Back';
    $('#cards').replaceChildren(...LEVELS.map((l) => {
      const open = isOpen(p, ORDER, l.id), done = p.levels[l.id], card = this.card(l.id, l.name, l.about), state = make('span', 'state');
      card.classList.toggle('locked', !open); card.classList.toggle('done', !!done?.done); card.disabled = !open || !may;
      if (!open) { state.innerHTML = LOCK; state.append(`Finish ${LEVELS[ORDER.indexOf(l.id) - 1]!.name} first`); }
      else { if (done?.done) { state.innerHTML = TICK; state.append(`Done, best ${clockText(done.best)}`); } else state.append('Open'); }
      card.append(state);
      if (open) { const gems = make('span', 'state'); gems.append(make('i', 'gem'), `${done?.gems.length ?? 0} of ${l.gems.length} gems`); card.append(gems); }
      return card;
    }), (() => { const c = this.card('island', 'Seven Shrines', 'One against one! Wake more pillars than the other player in 3 minutes. The purple one is open to both.'), best = this.best(); c.disabled = !may; c.append(make('span', 'state', solo ? '1 v 1 against the computer' : '1 v 1')); if (best) c.append(make('span', 'state', `Best: ${best} pillar${best === 1 ? '' : 's'}`)); return c; })());
    $('#purse').textContent = String(purseOf(p));
    const [first] = p.lots, wait = first ? Math.max(1, Math.ceil((first[1] + GEMS_LAST - Date.now()) / 60e3)) : 0;
    $('#lasting').textContent = `Upgrades last for the next level you play. Gems last 24 hours.${first ? ` ${first[0]} run${first[0] === 1 ? 's' : ''} out in ${wait >= 60 ? `${Math.floor(wait / 60)} h ` : ''}${wait % 60} min.` : ''}`; $('#purseCoins').textContent = String(p.coins);
    const all = Math.floor(p.coins / RATE);
    $<HTMLButtonElement>('#swap1').disabled = !all; $('#swapall').hidden = all < 2; $('#swapall').textContent = `Swap ${all * RATE} coins for ${all} gems`;
    for (const [q, most] of [['#swap1', 1], ['#swapall', Infinity]] as const) $(q).onclick = () => { if (swapCoins(p, most)) { this.save(); this.draw(may, duo, solo); ($<HTMLButtonElement>(q).disabled || $(q).hidden ? $('#levelsback') : $(q)).focus({ preventScroll: true }); } };
    $('#upgrades').replaceChildren(...UPGRADES.map((u) => {
      const b = document.createElement('button'), have = p.upgrades[u.id], cost = u.costs[have], pips = make('span', 'pips'), price = make('span', 'price');
      b.type = 'button'; b.dataset.upgrade = u.id;
      u.costs.forEach((_, n) => pips.append(make('i', n < have ? 'on' : '')));
      if (cost === undefined) price.textContent = 'Full'; else price.append(make('i', 'gem'), String(cost));
      b.append(u.name, make('small', '', u.about), pips, price);
      b.disabled = cost === undefined || purseOf(p) < cost;
      b.setAttribute('aria-label', `${u.name}: ${u.about}. Level ${have} of ${u.costs.length}. ${cost === undefined ? 'Full' : `Costs ${cost} gems`}`);
      b.addEventListener('click', () => { if (buy(p, u.id)) { this.save(); this.draw(may, duo, solo); $(`[data-upgrade=${u.id}]`).focus(); } });
      return b;
    }));
    $('#powers').textContent = POWERS.filter((x) => boonsOf(p)[x]).map((x) => { const r = LEVELS.find((l) => l.reward.id === x)!.reward; return `${r.name}: ${r.about}`; }).join(' ');
  }

  private card(place: Place, name: string, about: string): HTMLButtonElement {
    const b = document.createElement('button'), img = new Image();
    b.type = 'button'; b.dataset.level = place; img.alt = ''; img.src = PICTURES[place];
    b.append(img, make('b', '', name), make('span', 'about', about));
    b.addEventListener('click', () => this.go(place));
    return b;
  }
}

export interface Result { place: LevelId; seconds: number; best: boolean; gems: number; won: number; coins: number; hearts: number; power: boolean }

const list = (rows: [string, string][]): void => $('#resultlist').replaceChildren(...rows.map(([t, d]) => { const box = document.createElement('div'); box.append(make('dt', '', t), make('dd', '', d)); return box; }));

/** How the pillar match ended. `you` is the player of this device, if there is only one, and `best` their best score so far, this one included. */
export function showRun(r: { points: readonly [number, number]; you: HeroId | null; best: number; record: boolean; slimes: number }, may: boolean): string {
  const [a, b] = r.points, by = Math.abs(a - b), many = (n: number) => `${n} pillar${n === 1 ? '' : 's'}`, winner: HeroId = a > b ? 0 : 1;
  $('#resultname').textContent = `${by ? `Ahead by ${many(by)}.` : a ? `${many(a)} each.` : 'Hold your burst beside a pillar of the same element to wake it.'}${r.record ? ' Your best score so far!' : ''}`;
  list([[HERO_NAMES[0], String(a)], [HERO_NAMES[1], String(b)], [r.you === null ? 'Best score' : 'Your best', String(r.best)], ['Slimes beaten', String(r.slimes)]]);
  $('#resultpower').hidden = $('#next').hidden = true; $('#again').hidden = !may;
  return !by ? "It's a draw!" : r.you === winner ? 'You win!' : `${HERO_NAMES[winner]} wins!`;
}

/** What was reached, after a level is won. */
export function showResult(r: Result, may: boolean): void {
  const l = levelOf(r.place), rows: [string, string][] = [['Time', clockText(r.seconds)], ['Gems found', `${r.gems} of ${l.gems.length}`], ['Gems earned', `+${r.won}`], ['Coins earned', `+${r.coins}`], ['Hearts left', `${r.hearts} of ${HEARTS}`]];
  $('#resultname').textContent = `${l.name} is safe again.${r.best ? ' Your best time so far!' : ''}`;
  list(rows);
  const power = $('#resultpower');
  power.hidden = !r.power; power.replaceChildren(make('b', '', `New power: ${l.reward.name}.`), ` ${l.reward.about}`);
  const next = nextLevel(r.place);
  $('#next').hidden = !next || !may; $('#again').hidden = !may;
  if (next) $('#next').textContent = `Next: ${levelOf(next).name}`;
}
