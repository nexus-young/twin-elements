import { badge } from '../characters/glyphs';
import { ELEMENTS } from '../combat/elements';
import { ACTIONS, ACTION_NAMES, copyBindings, DEFAULT_BINDINGS, keyName, rebind, RESERVED, type Action, type Bindings } from '../controls/actions';
import type { Game } from '../core/game';
import { HERO_ELEMENTS, HERO_NAMES, type ElementId, type HeroId } from '../core/types';

export const $ = <T extends HTMLElement = HTMLElement>(q: string): T => { const el = document.querySelector<T>(q); if (!el) throw new Error(`Missing ${q}`); return el; };
const icon = (e: ElementId) => { const c = badge(e, ELEMENTS[e].color); c.setAttribute('role', 'img'); c.setAttribute('aria-label', ELEMENTS[e].name); return c; };
const paintInto = (canvas: HTMLCanvasElement, e: ElementId) => { const c = canvas.getContext('2d')!; c.clearRect(0, 0, 96, 96); c.drawImage(badge(e, ELEMENTS[e].color), 0, 0); };

/** The key guide on the title screen. */
export function showKeys(box: HTMLElement, bindings: Bindings, touch: boolean): void {
  box.replaceChildren();
  if (touch) {
    const s = document.createElement('section'), list = document.createElement('ul');
    s.style.cssText = 'grid-column:1/-1;background:var(--water)'; list.className = 'touchhelp';
    list.innerHTML = '<li>Stick on the left to walk, swipe anywhere else to look around.</li><li>Tap the emblem to change element. Hold the star for a burst. Tap the arrows to sprint.</li><li>Electro: stand close and both double tap the emblem.</li><li>In single player, tap the small face to play as the other hero, who follows you.</li>';
    s.append(list); box.append(s);
    return;
  }
  bindings.forEach((b, i) => {
    const s = document.createElement('section'), h = document.createElement('h3'), dl = document.createElement('dl');
    h.textContent = HERO_NAMES[i as HeroId];
    const row = (name: string, codes: string[], join = '') => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = name; codes.forEach((c, n) => { if (n && join) dd.append(join); const k = document.createElement('kbd'); k.textContent = keyName(c); dd.append(k); }); dl.append(dt, dd); };
    row('Move', [b.forward[0]!, b.left[0]!, b.back[0]!, b.right[0]!]);
    row('Jump', b.jump, 'or ');
    row('Change element', b.element.slice(0, 1)); dl.lastElementChild!.append('tap');
    row('Burst', b.element.slice(0, 1)); dl.lastElementChild!.append('hold');
    row('Sprint', [b.forward[0]!]); dl.lastElementChild!.append('keep holding');
    row('Camera', [b.lookLeft[0]!, b.lookRight[0]!]);
    s.append(h, dl); box.append(s);
  });
}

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

/** Everything drawn over the world while playing. */
export class Hud {
  private shown: (ElementId | null)[] = [null, null];
  private rings: SVGCircleElement[] = [];
  private hide = 0;
  private names = ['', ''];
  private lit = -1;

  constructor(private game: Game, private touch: { progress: number } | null) {
    $('#shrines').replaceChildren(...game.shrines.all.map((e) => { const li = document.createElement('li'); li.dataset.shrine = e; li.append(icon(e)); return li; }));
    ([0, 1] as const).forEach((i) => {
      const box = $(`#hero${i}`);
      box.innerHTML = `<div class="badge"><canvas width="96" height="96"></canvas><svg class="charge" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="1"/></svg></div><div><b>${HERO_NAMES[i]}</b><small></small><div class="forms"></div></div>`;
      box.querySelector('.forms')!.replaceChildren(...HERO_ELEMENTS[i].map((e) => { const dot = document.createElement('i'); dot.style.color = dot.style.background = ELEMENTS[e].color; return dot; }));
      this.rings.push(box.querySelector('circle')!);
    });
    this.marks();
  }

  marks(): void { for (const li of document.querySelectorAll<HTMLElement>('#shrines li')) li.classList.toggle('lit', this.game.shrines.isLit(li.dataset.shrine as ElementId)); }

  toast(text: string, seconds = 2.6): void {
    const t = $('#toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(this.hide);
    this.hide = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  update(split: boolean, progress: readonly [number, number]): void {
    const g = this.game;
    ([0, 1] as const).forEach((i) => {
      const box = $(`#hero${i}`), e = g.heroes[i].element;
      box.hidden = !split && g.active !== i;
      if (this.shown[i] !== e) {
        this.shown[i] = e;
        paintInto(box.querySelector('canvas')!, e);
        box.querySelectorAll('.forms i').forEach((d, n) => d.classList.toggle('on', HERO_ELEMENTS[i][n] === e));
      }
      const left = g.heroes[i].charged, name = left > 0 ? `Electro ${Math.ceil(left)} s` : ELEMENTS[e].name;
      if (this.names[i] !== name) { this.names[i] = name; box.querySelector('small')!.textContent = name; }
      this.rings[i]!.style.strokeDashoffset = String(1 - progress[i]);
    });
    if (this.lit !== g.shrines.count) { this.lit = g.shrines.count; this.marks(); }
    if (!this.touch) return;
    $('#t-burst circle').style.strokeDashoffset = String(1 - this.touch.progress);
    const h = g.heroes[g.active], next = HERO_ELEMENTS[g.active], e = h.charged > 0 ? h.ownElement : next[(next.indexOf(h.element) + 1) % next.length]!;
    const sw = $<HTMLCanvasElement>('#t-switch canvas');
    if (sw.dataset.e !== e) { sw.dataset.e = e; paintInto(sw, e); }
  }
}
