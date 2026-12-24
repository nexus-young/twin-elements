import { badge } from '../characters/glyphs';
import { ELEMENTS } from '../combat/elements';
import { ACTIONS, ACTION_NAMES, copyBindings, DEFAULT_BINDINGS, keyName, rebind, RESERVED, type Action, type Bindings } from '../controls/actions';
import type { ElementId, HeroId } from '../core/types';

export const $ = <T extends HTMLElement = HTMLElement>(q: string): T => { const el = document.querySelector<T>(q); if (!el) throw new Error(`Missing ${q}`); return el; };
export const icon = (e: ElementId) => { const c = badge(e, ELEMENTS[e].color); c.setAttribute('role', 'img'); c.setAttribute('aria-label', ELEMENTS[e].name); return c; };
export const paintInto = (canvas: HTMLCanvasElement, e: ElementId) => { const c = canvas.getContext('2d')!; c.clearRect(0, 0, 96, 96); c.drawImage(badge(e, ELEMENTS[e].color), 0, 0); };

/** The change keys window. */
export class KeyEditor {
  private waiting: { hero: HeroId; action: Action; slot: number } | null = null;

  constructor(private get: () => Bindings, private set: (b: Bindings) => void) {
    const box = $<HTMLDialogElement>('#binds');
    const take = (e: KeyboardEvent) => {
      if (!this.waiting || !box.open || (e.type === 'keyup' && e.code !== 'PrintScreen')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const { hero, action, slot } = this.waiting;
      this.waiting = null;
      if (e.code && !RESERVED.has(e.code)) this.set(rebind(this.get(), hero, action, slot, e.code));
      this.draw(); this.focus(hero, action, slot);
    };
    addEventListener('keydown', take, true); addEventListener('keyup', take, true);
    box.addEventListener('close', () => { this.waiting = null; });
    $('#bindsdone').addEventListener('click', () => box.close());
    $('#bindsreset').addEventListener('click', () => { this.waiting = null; this.set(copyBindings(DEFAULT_BINDINGS)); this.draw(); });
  }

  open(): void { this.draw(); $<HTMLDialogElement>('#binds').showModal(); }
  private focus(hero: HeroId, action: Action, slot: number): void { document.querySelector<HTMLElement>(`[data-key="${hero}/${action}/${slot}"]`)?.focus(); }

  private draw(): void {
    $('#binds tbody').replaceChildren(...ACTIONS.map((action) => {
      const tr = document.createElement('tr'), th = document.createElement('th');
      th.scope = 'row'; th.textContent = ACTION_NAMES[action]; tr.append(th);
      this.get().forEach((b, hero) => {
        const td = document.createElement('td');
        b[action].forEach((code, slot) => {
          const k = document.createElement('button'), wait = this.waiting?.hero === hero && this.waiting.action === action && this.waiting.slot === slot;
          k.type = 'button'; k.dataset.key = `${hero}/${action}/${slot}`;
          k.textContent = wait ? 'Press a key' : keyName(code); k.classList.toggle('wait', wait);
          k.addEventListener('click', () => { this.waiting = { hero: hero as HeroId, action, slot }; this.draw(); this.focus(hero as HeroId, action, slot); });
          td.append(k);
        });
        tr.append(td);
      });
      return tr;
    }));
  }
}

export const clockText = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
