import { boonsOf, buy, isOpen, POWERS, UPGRADES, type Progress } from '../adventure/upgrades';
import { LEVELS, levelOf } from '../levels';
import type { LevelId } from '../levels/types';
import { $ } from './ui';
import { PICTURES } from './pictures';

export type Place = LevelId | 'island';
const ORDER = LEVELS.map((l) => l.id);
export const clockText = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>', LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/></svg>';
const make = (tag: string, cls: string, text = ''): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };

export const nextLevel = (id: Place): LevelId | null => (id === 'island' ? null : ORDER[ORDER.indexOf(id) + 1] ?? null);

/** The screen with all levels, what is open, and the upgrades. */
export class LevelSelect {
  constructor(private progress: () => Progress, private save: () => void, private go: (place: Place) => void) {}

  /** `may` is off on the device of Player 2, who follows Player 1. */
  draw(may: boolean, duo: boolean): void {
    const p = this.progress();
    $('#levelsay').textContent = may ? 'Finish a level to open the next one. Gems pay for upgrades that help you both.' : 'Player 1 chooses the level. You can spend your gems meanwhile.';
    $('#levelsback').textContent = duo ? 'Leave the game' : 'Back';
    $('#cards').replaceChildren(...LEVELS.map((l) => {
      const open = isOpen(p, ORDER, l.id), done = p.levels[l.id], card = this.card(l.id, l.name, l.about), state = make('span', 'state');
      card.classList.toggle('locked', !open); card.classList.toggle('done', !!done?.done); card.disabled = !open || !may;
      if (!open) { state.innerHTML = LOCK; state.append(`Finish ${LEVELS[ORDER.indexOf(l.id) - 1]!.name} first`); }
      else { if (done?.done) { state.innerHTML = TICK; state.append(`Done, best ${clockText(done.best)}`); } else state.append('Open'); }
      card.append(state);
      if (open) { const gems = make('span', 'state'); gems.append(make('i', 'gem'), `${done?.gems.length ?? 0} of ${l.gems.length} gems`); card.append(gems); }
      return card;
    }), (() => { const c = this.card('island', 'Seven Shrines', 'A quiet island to explore, with no monsters.'); c.disabled = !may; c.append(make('span', 'state', 'Free play')); return c; })());
    $('#purse').textContent = String(p.purse);
    $('#upgrades').replaceChildren(...UPGRADES.map((u) => {
      const b = document.createElement('button'), have = p.upgrades[u.id], cost = u.costs[have], pips = make('span', 'pips'), price = make('span', 'price');
      b.type = 'button'; b.dataset.upgrade = u.id;
      u.costs.forEach((_, n) => pips.append(make('i', n < have ? 'on' : '')));
      if (cost === undefined) price.textContent = 'Full'; else price.append(make('i', 'gem'), String(cost));
      b.append(u.name, make('small', '', u.about), pips, price);
      b.disabled = cost === undefined || p.purse < cost;
      b.setAttribute('aria-label', `${u.name}: ${u.about}. Level ${have} of ${u.costs.length}. ${cost === undefined ? 'Full' : `Costs ${cost} gems`}`);
      b.addEventListener('click', () => { if (buy(p, u.id)) { this.save(); this.draw(may, duo); $(`[data-upgrade=${u.id}]`).focus(); } });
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

export interface Result { place: LevelId; seconds: number; best: boolean; gems: number; won: number; falls: number; power: boolean }

/** What was reached, after a level is won. */
export function showResult(r: Result, may: boolean): void {
  const l = levelOf(r.place), rows: [string, string][] = [['Time', clockText(r.seconds)], ['Gems found', `${r.gems} of ${l.gems.length}`], ['Gems earned', `+${r.won}`], ['Knocked out', r.falls ? `${r.falls} time${r.falls > 1 ? 's' : ''}` : 'Never']];
  $('#resultname').textContent = `${l.name} is safe again.${r.best ? ' Your best time so far!' : ''}`;
  $('#resultlist').replaceChildren(...rows.map(([t, d]) => { const box = document.createElement('div'); box.append(make('dt', '', t), make('dd', '', d)); return box; }));
  const power = $('#resultpower');
  power.hidden = !r.power; power.replaceChildren(make('b', '', `New power: ${l.reward.name}.`), ` ${l.reward.about}`);
  const next = nextLevel(r.place);
  $('#next').hidden = !next || !may; $('#again').hidden = !may;
  if (next) $('#next').textContent = `Next: ${levelOf(next).name}`;
}
