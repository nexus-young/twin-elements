import './ui/style.css';
import { Sound } from './audio/sound';
import { loadHeroParts } from './characters/assets';
import { face, formName } from './characters/faces';
import { ELEMENTS } from './combat/elements';
import { Keyboard } from './controls/keyboard';
import { mouseLook, Touch } from './controls/touch';
import { EventBus } from './core/events';
import { Game, type Mode } from './core/game';
import type { HeroId } from './core/types';
import { Store } from './saves/store';
import { $, Hud, KeyEditor, showKeys } from './ui/ui';
import { createPhysics } from './world/physics';
import { sevenShrines } from './world/islands/sevenShrines';

const query = new URLSearchParams(location.search), agent = navigator.userAgent;
// The same test as the rest of the site, so a device gets the touch version in both games.
const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) || (!/Windows|CrOS/.test(agent) && matchMedia('(pointer: coarse)').matches);
const mode: Mode = phone ? 'solo' : 'split';

/** The other hero's face on the change hero button. */
function drawFace(hero: HeroId, game: Game): void {
  const c = $<HTMLCanvasElement>('#t-hero canvas').getContext('2d')!, e = game.heroes[hero].element;
  c.fillStyle = ELEMENTS[e].color; c.fillRect(0, 0, 96, 96);
  c.drawImage(face(formName(hero, e), 'calm').image as HTMLCanvasElement, 0, 14, 96, 73);
}

async function start(): Promise<void> {
  const store = new Store(), events = new EventBus(), keyboard = new Keyboard(store.data.bindings), canvas = $<HTMLCanvasElement>('#view');
  document.body.classList.toggle('touch', phone);
  $('#keysopen').hidden = $('#controls').hidden = phone;
  showKeys($('#keys'), store.data.bindings, phone);
  const editor = new KeyEditor(() => store.data.bindings, (b) => { store.data.bindings = keyboard.bindings = b; store.save(); showKeys($('#keys'), b, phone); });
  $('#keysopen').addEventListener('click', () => editor.open());

  const [parts, physics] = await Promise.all([loadHeroParts(), createPhysics()]);
  const sound = new Sound(events, store.data.sound);
  const touch = phone ? new Touch($('#pad'), $('#stick'), { jump: $('#t-jump'), burst: $('#t-burst'), switch: $('#t-switch'), hero: $('#t-hero') }, canvas, () => { game.swapHero(); hud.toast(game.active ? 'Water Girl' : 'Fire Boy', 1); face0(); }) : null;
  const game = new Game({ canvas, mode, island: sevenShrines, physics, parts, save: store.data, events, keyboard, touch, phone });
  const hud = new Hud(game, touch?.burst ?? null);
  const face0 = () => { if (phone) drawFace(game.active ? 0 : 1, game); };
  keyboard.attach(window);
  if (!phone) mouseLook(canvas, (side, yaw, pitch) => { if (game.state === 'play') game.cameras[side].look(yaw, pitch); });

  events.on('switch', face0);
  events.on('shrine', ({ element, lit, total }) => {
    store.data.shrines = game.shrines.list; store.save(); hud.marks();
    hud.toast(lit === total ? 'All seven shrines are awake!' : `The ${ELEMENTS[element].name} shrine is awake (${lit} of ${total})`, lit === total ? 5 : 2.6);
  });
  events.on('gem', ({ gemId }) => { store.data.gems.push(gemId); store.save(); });
  events.on('fell', ({ into }) => { if (into !== 'sea') hud.toast(into === 'lava' ? 'Only Fire can wade through lava' : 'Only Water can wade through the lake'); });

  // ---------- Pausing ----------
  const menu = $<HTMLDialogElement>('#menu'), playing = (on: boolean) => { keyboard.enabled = on; keyboard.clear(); touch?.clear(); if (touch) $('#pad').hidden = !on; };
  const pause = () => { if (game.state !== 'play') return; game.state = 'pause'; playing(false); menu.showModal(); };
  const resume = () => { if (game.state !== 'pause') return; game.state = 'play'; (document.activeElement as HTMLElement | null)?.blur(); playing(true); last = performance.now(); };
  $('#pause').addEventListener('click', pause);
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.state === 'play') { e.preventDefault(); pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  menu.addEventListener('close', resume);
  $('#resume').addEventListener('click', () => menu.close());
  $('#controls').addEventListener('click', () => editor.open());
  const showSound = () => { $('#sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('#sound').setAttribute('aria-pressed', String(sound.on)); };
  $('#sound').addEventListener('click', () => { sound.on = store.data.sound = !sound.on; store.save(); showSound(); });
  $('#reset').addEventListener('click', () => { game.shrines.reset(); store.data.shrines = []; store.save(); hud.marks(); menu.close(); });
  showSound();

  if (phone && document.documentElement.requestFullscreen) {
    const full = $('#full');
    full.hidden = false;
    full.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) return await document.exitFullscreen();
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('landscape');
      } catch { /* the phone may refuse to turn */ }
    });
  }

  const play = $<HTMLButtonElement>('#play');
  play.disabled = false; play.textContent = 'Play'; play.focus({ preventScroll: true });
  play.addEventListener('click', () => {
    sound.wake(); play.blur(); $('#title').classList.add('gone'); $('#title').inert = true;
    for (const q of ['#shrines', '#tools']) $(q).hidden = false;
    $('#divider').hidden = mode !== 'split';
    game.begin(); playing(true); face0();
    hud.toast(phone && innerHeight > innerWidth ? 'Turn your phone sideways for a wider view' : 'Burst beside each shrine with its own element', 4);
  }, { once: true });

  let last = performance.now();
  const tick = (now: number) => {
    game.frame((now - last) / 1000); last = now;
    if (game.state !== 'title') hud.update(mode === 'split', [keyboard.element[0].progress, keyboard.element[1].progress]);
  };
  // The automatic tests drive the clock themselves.
  if (query.has('test')) Object.assign(window, { game, hud, keyboard, events, tick, physics });
  else game.renderer.setAnimationLoop(tick);
  document.documentElement.dataset.ready = 'yes';
}

start().catch((e: unknown) => {
  console.error(e);
  const box = document.createElement('div');
  box.id = 'bad';
  box.innerHTML = '<div><h1>The island could not load</h1><p>Your browser needs WebGL 2 for this mode. Try another browser, or reload the page.</p><p><a class="button" href="../">Home</a></p></div>';
  document.body.append(box);
});
