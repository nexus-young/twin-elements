import './ui/style.css';
import { Sound } from './audio/sound';
import { loadHeroParts } from './characters/assets';
import { face, formName } from './characters/faces';
import { ELEMENTS } from './combat/elements';
import { Keyboard } from './controls/keyboard';
import { mouseLook, Touch } from './controls/touch';
import { EventBus } from './core/events';
import { Game } from './core/game';
import { HERO_NAMES, type HeroId } from './core/types';
import { Store } from './saves/store';
import { Lobby } from './ui/lobby';
import { $, Hud, KeyEditor, showKeys } from './ui/ui';
import { createPhysics } from './world/physics';
import { sevenShrines } from './world/islands/sevenShrines';

const query = new URLSearchParams(location.search), agent = navigator.userAgent;
// The same test as the rest of the site, so a device gets the touch version in both games.
const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) || (!/Windows|CrOS/.test(agent) && matchMedia('(pointer: coarse)').matches);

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
  const touch = phone ? new Touch($('#pad'), $('#stick'), { jump: $('#t-jump'), burst: $('#t-burst'), switch: $('#t-switch'), sprint: $('#t-sprint'), hero: $('#t-hero') }, canvas, () => { game.swapHero(); hud.toast(game.active ? 'Water Girl' : 'Fire Boy', 1); face0(); }) : null;
  const game = new Game({ canvas, island: sevenShrines, physics, parts, save: store.data, events, keyboard, touch, phone });
  const hud = new Hud(game, touch?.burst ?? null);
  const face0 = () => { if (phone) drawFace(game.active ? 0 : 1, game); };
  keyboard.attach(window);
  if (!phone) mouseLook(canvas, (side, yaw, pitch) => { if (game.state === 'play') game.cameras[game.mode === 'split' ? side : game.active].look(yaw, pitch); });

  events.on('switch', face0);
  events.on('shrine', ({ element, lit, total }) => {
    store.data.shrines = [...new Set([...store.data.shrines, ...game.shrines.list])]; store.save();
    hud.toast(lit === total ? 'All seven shrines are awake!' : `The ${ELEMENTS[element].name} shrine is awake (${lit} of ${total})`, lit === total ? 5 : 2.6);
  });
  events.on('gem', ({ gemId }) => { store.data.gems.push(gemId); store.save(); });
  events.on('fell', ({ into }) => { if (into !== 'sea') hud.toast(into === 'lava' ? 'Only Fire can wade through lava' : 'Only Water can wade through the lake'); });

  events.on('electro', () => hud.toast('Electro for 20 seconds!'));
  events.on('tooFar', () => hud.toast('Stand closer together for Electro'));

  // ---------- Pausing ----------
  // With two devices the world can't stop for one of them, so there the menu only lets go of the controls.
  const menu = $<HTMLDialogElement>('#menu'), playing = (on: boolean) => { keyboard.enabled = on; keyboard.clear(); touch?.clear(); if (touch) $('#pad').hidden = !on; };
  const pause = () => { if (game.state !== 'play' || menu.open) return; if (game.mode !== 'duo') game.state = 'pause'; $('#menutitle').textContent = game.mode === 'duo' ? 'Menu' : 'Paused'; playing(false); menu.showModal(); };
  const resume = () => { if (game.state === 'title') return; if (game.state === 'pause') last = performance.now(); game.state = 'play'; (document.activeElement as HTMLElement | null)?.blur(); playing(true); };
  $('#pause').addEventListener('click', pause);
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.state === 'play') { e.preventDefault(); pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.mode !== 'duo') pause(); });
  menu.addEventListener('close', resume);
  $('#resume').addEventListener('click', () => menu.close());
  $('#controls').addEventListener('click', () => editor.open());
  const showSound = () => { $('#sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('#sound').setAttribute('aria-pressed', String(sound.on)); };
  $('#sound').addEventListener('click', () => { sound.on = store.data.sound = !sound.on; store.save(); showSound(); });
  $('#reset').addEventListener('click', () => { game.shrines.reset(); game.duo?.newEra(); store.data.shrines = []; store.save(); menu.close(); });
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
  play.disabled = $<HTMLButtonElement>('#two').disabled = $<HTMLButtonElement>('#bycode').disabled = false;
  play.textContent = phone ? 'Single player' : 'Same keyboard';
  play.focus({ preventScroll: true });
  const enter = () => {
    (document.activeElement as HTMLElement | null)?.blur(); $('#title').classList.add('gone'); $('#title').inert = true;
    for (const q of ['#shrines', '#tools']) $(q).hidden = false;
    $('#divider').hidden = game.mode !== 'split'; $('#t-hero').hidden = game.mode !== 'solo';
    playing(true); face0();
    hud.toast(phone && innerHeight > innerWidth ? 'Turn your phone sideways for a wider view' : 'Burst beside each shrine with its own element', 4);
  };
  // Any press lets the sound start, also when the other device began the game.
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => sound.wake(), { capture: true });
  play.addEventListener('click', () => { if (game.state !== 'title') return; game.mode = phone ? 'solo' : 'split'; game.begin(); enter(); });

  // ---------- Two devices ----------
  const lobby = new Lobby(() => {
    if (game.state !== 'title') return;
    for (const d of document.querySelectorAll('dialog')) d.close();
    game.beginDuo(lobby.session.hero, lobby.session.host); $('#reset').hidden = !lobby.session.host; enter();
    here = !!lobby.session.mate; if (lobby.session.mate) hear();
  }, () => hear());
  let here = false, heardZ: unknown = null, sent = 0;
  const other = () => HERO_NAMES[game.active ? 0 : 1];
  const hear = () => {
    const { mate, mateId } = lobby.session;
    if (!mate || !mateId || !game.duo || mate.z === heardZ) return;
    heardZ = mate.z; game.hear(mateId, mate);
  };
  /** Sends this device's news, and says when the partner goes or comes back. */
  const share = () => {
    if (!game.duo) return;
    sent = performance.now(); game.partnerHere = !!lobby.session.mate;
    lobby.session.send(game.duo.pack());
    if (game.partnerHere !== here) { here = game.partnerHere; hud.toast(here ? `${other()} is back` : `${other()} lost the connection. Waiting for them to come back.`, here ? 2.6 : 6); }
  };
  setInterval(() => { if (performance.now() - sent > 400) share(); }, 500); // also while the page is not drawn

  let last = performance.now();
  const tick = (now: number) => {
    game.frame((now - last) / 1000); last = now;
    if (game.duo && now - sent > 48) share();
    if (game.state !== 'title') hud.update(game.mode === 'split', [keyboard.element[0].progress, keyboard.element[1].progress]);
  };
  // The automatic tests drive the clock themselves.
  if (query.has('test')) Object.assign(window, { game, hud, keyboard, events, tick, physics, lobby, share });
  else game.renderer.setAnimationLoop(tick);
  lobby.open();
  document.documentElement.dataset.ready = 'yes';
}

start().catch((e: unknown) => {
  console.error(e);
  const box = document.createElement('div');
  box.id = 'bad';
  box.innerHTML = '<div><h1>The island could not load</h1><p>Your browser needs WebGL 2 for this mode. Try another browser, or reload the page.</p><p><a class="button" href="../">Home</a></p></div>';
  document.body.append(box);
});
