import { HEARTS } from '../adventure/adventure';
import type { ShrineRun } from '../adventure/shrineRun';
import { ELEMENTS } from '../combat/elements';
import { REACTIONS } from '../combat/reactions';
import { keyName, type Bindings } from '../controls/actions';
import type { EventBus } from '../core/events';
import type { Game } from '../core/game';
import { HERO_ELEMENTS, HERO_NAMES, type ElementId, type HeroId } from '../core/types';
import { $, clockText, icon, paintInto } from './ui';

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.500C5 15.500 2.500 12 2.500 8.500a4.800 4.800 0 0 1 9.500-1.300 4.800 4.800 0 0 1 9.500 1.300c0 3.500-2.500 7-9.500 12z"/></svg>';

/** Only touches the page when something changed. */
const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
const hide = (el: HTMLElement, on: boolean) => { if (el.hidden !== on) el.hidden = on; };
const share = (el: HTMLElement, name: string, k: number) => { const v = k.toFixed(3); if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v); };

interface Box { root: HTMLElement; ring: SVGCircleElement; wait: HTMLElement; bar: HTMLElement; fill: HTMLElement; shield: HTMLElement; small: HTMLElement; emblem: HTMLCanvasElement; dots: NodeListOf<HTMLElement>; shown: ElementId | null }

/** Everything drawn over the world while playing: health, goals, the boss, messages. */
export class Hud {
  private boxes: Box[];
  private game!: Game;
  private hearts = -1;
  private shown = [-1, -1];
  private hideToast = 0;
  private hideSign = 0;
  private boss: string | null = null;
  private needs: string | null = '';

  constructor(events: EventBus, private touch: { progress: number } | null, private bindings: () => Bindings, private wallet: () => readonly [gems: number, coins: number]) {
    // On phones the health is in the same corner as the gems and coins.
    if (touch) $('#corner').prepend($('#hero0'), $('#hero1'));
    this.boxes = ([0, 1] as const).map((i) => {
      const root = $(`#hero${i}`), q = <T extends Element = HTMLElement>(s: string) => root.querySelector<T & HTMLElement>(s)!;
      root.innerHTML = `<div class="badge"><canvas width="96" height="96"></canvas><i class="wait"></i><svg class="charge" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="1"/></svg></div><div><b>${HERO_NAMES[i]}</b><div class="bar health" role="meter" aria-label="Health of ${HERO_NAMES[i]}" aria-valuemin="0"><i></i><u></u></div><small></small><div class="forms"></div></div>`;
      q('.forms').replaceChildren(...HERO_ELEMENTS[i].map((e) => { const dot = document.createElement('i'); dot.style.color = dot.style.background = ELEMENTS[e].color; return dot; }));
      return { root, ring: root.querySelector('circle')!, wait: q('.wait'), bar: q('.health'), fill: q('.health i'), shield: q('.health u'), small: q('small'), emblem: q<HTMLCanvasElement>('canvas'), dots: root.querySelectorAll<HTMLElement>('.forms i'), shown: null };
    });
    if (touch) { const w = document.createElement('i'); w.className = 'wait'; $('#t-burst').prepend(w); }
    events.on('hurt', ({ hero }) => this.flash(hero));
  }

  /** Shows another world. */
  use(game: Game): void {
    this.game = game; this.hearts = -1; this.shown = [-1, -1]; this.boss = null; this.needs = '';
    const a = game.adventure;
    for (const b of this.boxes) { b.root.classList.remove('down'); }
    $('#boss').hidden = $('#sign').hidden = true;
    clearTimeout(this.hideToast); $('#toast').classList.remove('on');
    a.said = (text) => this.sign(text);
  }

  toast(text: string, seconds = 2.6): void {
    const t = $('#toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(this.hideToast);
    this.hideToast = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  /** What a wooden sign says, with this player's own keys in it. */
  private sign(text: string): void {
    const el = $('#sign'), b = this.bindings(), keys = this.touch ? 'The yellow button' : `${keyName(b[0].attack[0]!)} (Fire Boy) or ${keyName(b[1].attack[0]!)} (Water Girl)`;
    el.textContent = text.replace('{attack}', keys); el.hidden = false;
    clearTimeout(this.hideSign);
    this.hideSign = window.setTimeout(() => { el.hidden = true; }, 3200 + el.textContent.length * 55);
  }

  private flash(hero: HeroId): void {
    const { game } = this, el = $(game.mode === 'split' ? `#hurt${hero}` : '#hurt0');
    if (game.mode !== 'split' && hero !== game.active) return;
    el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 90);
  }

  update(split: boolean, progress: readonly [number, number]): void {
    const g = this.game, a = g.adventure;
    ([0, 1] as const).forEach((i) => {
      const box = this.boxes[i]!, h = g.heroes[i], v = h.vitals, e = h.element;
      // In a level the partner's health matters too.
      hide(box.root, !split && g.active !== i);
      if (box.shown !== e) { box.shown = e; paintInto(box.emblem, e); box.dots.forEach((d, n) => d.classList.toggle('on', HERO_ELEMENTS[i][n] === e)); }
      const friend = g.heroes[i ? 0 : 1].vitals, one = !split ? (friend.up ? `${HERO_NAMES[i ? 0 : 1]}: ${Math.ceil((friend.health / friend.max) * 100)}%` : `${HERO_NAMES[i ? 0 : 1]} is down`) : '';
      put(box.small, !v.up ? `Up again in ${Math.ceil(v.down)} s` : h.charged > 0 ? `Electro ${Math.ceil(h.charged)} s` : one || ELEMENTS[e].name);
      box.ring.style.strokeDashoffset = String(1 - progress[i]);
      share(box.wait, '--k', h.cooldown / h.burstRest);
      box.root.classList.toggle('down', !v.up);
      const k = v.health / v.max, now = String(v.health);
      box.fill.style.transform = `scaleX(${k})`; box.bar.classList.toggle('low', k < 0.35);
      if (box.bar.ariaValueNow !== now) { box.bar.ariaValueNow = now; box.bar.ariaValueMax = String(v.max); }
      box.shield.style.width = v.shield > 0 ? '100%' : '0';
    });
    this.count();
    if (this.hearts !== a.hearts) this.showHearts(a.hearts);
    if (g.run) this.score(g.run); else this.goals();
    if (!this.touch) return;
    $('#t-burst circle').style.strokeDashoffset = String(1 - this.touch.progress);
    const h = g.heroes[g.active], next = HERO_ELEMENTS[g.active], e = h.charged > 0 ? h.ownElement : next[(next.indexOf(h.element) + 1) % next.length]!;
    share($('#t-burst .wait'), '--k', h.cooldown / h.burstRest);
    const sw = $<HTMLCanvasElement>('#t-switch canvas');
    if (sw.dataset.e !== e) { sw.dataset.e = e; paintInto(sw, e); }
  }

  /** Gems and coins to spend. What was just won shows beside the count for a moment. */
  private count(): void {
    const now = this.wallet();
    (['#gems', '#coins'] as const).forEach((q, i) => {
      const before = this.shown[i]!, n = now[i]!;
      if (before === n) return;
      this.shown[i] = n; $(`${q} b`).textContent = String(n);
      $('#wallet').ariaLabel = `${now[0]} gems and ${now[1]} coins`;
      const plus = $(`${q} u`);
      plus.classList.remove('on');
      if (before < 0 || n < before) return;
      plus.textContent = `+${n - before}`; void plus.offsetWidth; plus.classList.add('on');
    });
  }

  private showHearts(left: number): void {
    const el = $('#hearts'), before = this.hearts;
    this.hearts = left; el.ariaLabel = `${left} of ${HEARTS} shared hearts left`;
    el.replaceChildren(...Array.from({ length: HEARTS }, (_, i) => { const t = document.createElement('template'); t.innerHTML = HEART; const h = t.content.firstElementChild!; h.classList.toggle('gone', i >= left); h.classList.toggle('broke', i >= left && i < before); return h; }));
  }

  /** The clock and both players' points in the pillar match. */
  private score(run: ShrineRun): void {
    hide($('#goal'), false); hide($('#boss'), true);
    put($('#goaltext'), clockText(Math.ceil(run.left)));
    const more = $('#goalmore'), [a, b] = run.points;
    if (more.childElementCount !== 2) more.replaceChildren(...[0, 1].map((i) => { const s = document.createElement('em'); s.className = `side${i}`; return s; }));
    put(more.children[0] as HTMLElement, `${HERO_NAMES[0]} ${a}`); put(more.children[1] as HTMLElement, `${b} ${HERO_NAMES[1]}`);
    $('#goal').classList.toggle('late', run.left <= 10);
  }

  private goals(): void {
    $('#goal').classList.remove('late');
    const g = this.game, a = g.adventure, { goal } = a, boss = a.monsters.list.find((m) => m.boss && m.alive);
    hide($('#goal'), !goal || !!boss);
    if (goal) {
      put($('#goaltext'), goal.text);
      const spots = g.mode === 'split' ? g.heroes : [g.heroes[g.active]], far = Math.min(...spots.map((h) => Math.hypot(h.position.x - goal.at.x, h.position.z - goal.at.z)));
      const wave = a.fighting && a.fighting.def.waves.length > 1 && a.fighting.wave >= 0 ? `Wave ${a.fighting.wave + 1} of ${a.fighting.def.waves.length}` : far > 6 ? `${Math.round(far)} m away` : 'Here';
      const text = `${wave}   ·   ${a.level.gems.length - a.gemsLeft.size} of ${a.level.gems.length} gems`;
      put($('#goalmore'), text);
    }
    hide($('#boss'), !boss);
    if (!boss) return;
    if (this.boss !== boss.kind) {
      this.boss = boss.kind; $('#bossname').textContent = boss.def.name;
      $('#boss .bar').querySelectorAll('u').forEach((u) => u.remove());
      for (const p of boss.def.phases!.slice(1)) { const u = document.createElement('u'); u.style.left = `${p.below * 100}%`; $('#boss .bar').append(u); }
    }
    const k = boss.health / boss.max;
    $('#boss .bar i').style.transform = `scaleX(${k})`; $('#boss .bar').ariaValueNow = String(Math.round(k * 100));
    if (this.needs === boss.shield) return;
    this.needs = boss.shield; $('#boss').classList.toggle('shielded', !!boss.shield); hide($('#bossneeds'), !boss.shield);
    if (boss.shield) { const [x, y] = REACTIONS[boss.shield].pairs[0]!; $('#bossneeds').replaceChildren(`${boss.shield}:`, icon(x), icon(y)); }
  }
}
