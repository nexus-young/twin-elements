import './ui/style.css';
import { Sound } from './audio/sound';
import { loadHeroParts } from './characters/assets';
import { face, formName } from './characters/faces';
import { ELEMENTS } from './combat/elements';
import { Keyboard } from './controls/keyboard';
import { mouseLook, Touch } from './controls/touch';
import { EventBus } from './core/events';
import { Game, type Mode } from './core/game';
import { Stage } from './core/stage';
import { HERO_NAMES, type HeroId } from './core/types';
import { Store } from './saves/store';
import { LEVELS, levelOf } from './levels';
import { Hud } from './ui/hud';
import { LevelSelect, nextLevel, showResult, showRun, type Place } from './ui/levelSelect';
import { Lobby } from './ui/lobby';
import { $, KeyEditor, showKeys } from './ui/ui';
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

const isPlace = (v: unknown): v is Place => v === 'island' || LEVELS.some((l) => l.id === v);
const PANELS = ['#front', '#lobby', '#levels', '#results'] as const;

async function start(): Promise<void> {
  const store = new Store(), events = new EventBus(), keyboard = new Keyboard(store.data.bindings), canvas = $<HTMLCanvasElement>('#view');
  document.body.classList.toggle('touch', phone);
  $('#keysopen').hidden = $('#controls').hidden = phone;
  showKeys($('#keys'), store.data.bindings, phone);
  const editor = new KeyEditor(() => store.data.bindings, (b) => { store.data.bindings = keyboard.bindings = b; store.save(); showKeys($('#keys'), b, phone); });
  $('#keysopen').addEventListener('click', () => editor.open());

  const [parts, first] = await Promise.all([loadHeroParts(), createPhysics()]);
  const sound = new Sound(events, store.data.sound), stage = new Stage(canvas, phone);
  const touch = phone ? new Touch($('#pad'), $('#stick'), { jump: $('#t-jump'), attack: $('#t-attack'), burst: $('#t-burst'), switch: $('#t-switch'), sprint: $('#t-sprint'), hero: $('#t-hero') }, canvas, () => { game.swapHero(); hud.toast(game.active ? 'Water Girl' : 'Fire Boy', 1); face0(); }) : null;
  const hud = new Hud(events, touch?.burst ?? null, () => store.data.bindings, () => { const p = store.data.progress, a = game.adventure; return [p.purse + Math.max(0, a.purse - banked), p.coins + Math.max(0, a.coins - bankedCoins)]; });

  // ---------- Where we are ----------
  let mode: Mode = phone ? 'solo' : 'split', physics = first, last = performance.now();
  /** The place being played, and a number that is new on every visit. The host sends both, so that the other device follows. */
  let place: Place | null = null, run = 0, busy = false, banked = 0, bankedCoins = 0;
  const build = (where: Place): Game => new Game({
    stage, physics, parts, save: store.data, events, keyboard, touch, phone, mode,
    ...(mode === 'duo' && { hero: lobby.session.hero, host: lobby.session.host }),
    place: where === 'island' ? { island: sevenShrines } : { level: levelOf(where) },
  });
  const face0 = () => { if (phone) drawFace(game.active ? 0 : 1, game); };
  const playing = (on: boolean) => { keyboard.enabled = on; keyboard.clear(); touch?.clear(); if (touch) $('#pad').hidden = !on; };
  const chooser = () => mode !== 'duo' || lobby.session.host;

  /** Shows one part of the panel over the world, or none. */
  const panel = (which: (typeof PANELS)[number] | null, heading = '3D World') => {
    const title = $('#title');
    title.classList.toggle('gone', !which); title.inert = !which; title.classList.toggle('wide', which === '#levels');
    for (const q of PANELS) $(q).hidden = q !== which;
    $('#heading').textContent = heading;
    for (const q of ['#hearts', '#goal', '#tools', '#wallet']) $(q).hidden = !!which;
    if (which) { $('#toast').classList.remove('on'); for (const q of ['#hero0', '#hero1', '#boss', '#sign', '#divider']) $(q).hidden = true; playing(false); title.scrollTop = 0; }
    $('#home').hidden = !which && phone;
  };
  const levels = new LevelSelect(() => store.data.progress, () => store.data.pillars, () => store.save(), (where) => { if (chooser()) void enter(where, Math.floor(Math.random() * 1e9) + 1); });
  const showLevels = () => {
    bank(); place = null;
    if (game.state === 'play') game.state = 'pause';
    levels.draw(chooser(), mode === 'duo'); panel('#levels', 'Choose a level'); share();
    document.querySelector<HTMLElement>('#cards button:enabled')?.focus({ preventScroll: true });
  };

  /** Puts what was won on this visit into the save. It runs often, so that closing the page loses nothing. */
  const bank = () => {
    const a = game.adventure;
    if (game.state === 'title') return;
    const p = store.data.progress, { id } = a.level;
    p.purse += Math.max(0, a.purse - banked); banked = Math.max(banked, a.purse);
    p.coins += Math.max(0, a.coins - bankedCoins); bankedCoins = Math.max(bankedCoins, a.coins);
    if (id !== 'island') { const rec = (p.levels[id] ??= { done: false, best: 0, gems: [] }); for (const g of a.newGems) if (!rec.gems.includes(g)) rec.gems.push(g); }
    store.save();
  };

  /** Goes to a place: builds its world, then lets the players loose. */
  const enter = async (where: Place, visit: number) => {
    if (busy) return;
    busy = true; bank(); (document.activeElement as HTMLElement | null)?.blur();
    $('#loading').hidden = false; $('#loading p').textContent = where === 'island' ? 'Seven Shrines' : levelOf(where).name;
    await new Promise((ok) => setTimeout(ok, 60)); // lets the message appear
    const next = await createPhysics();
    game.dispose(); physics = next; banked = bankedCoins = 0; place = where; run = visit; heardZ = null;
    game = build(where); hud.use(game); game.begin(); game.partnerHere = !!lobby.session.mate;
    panel(null); document.body.classList.toggle('split', mode === 'split');
    $('#divider').hidden = mode !== 'split'; $('#t-hero').hidden = mode !== 'solo';
    playing(true); face0(); share();
    game.draw(0); $('#loading').hidden = true; busy = false; last = performance.now();
    hud.toast(phone && innerHeight > innerWidth ? 'Turn your phone sideways for a wider view' : game.run ? 'Hold your burst beside a pillar of the same element' : game.adventure.level.name, game.run ? 4 : 3);
    hear();
  };

  keyboard.attach(window);
  if (!phone) mouseLook(canvas, (side, yaw, pitch) => { if (game.state === 'play') game.cameras[game.mode === 'split' ? side : game.active].look(yaw, pitch); });

  // ---------- News from the world ----------
  events.on('switch', face0);
  events.on('shrine', ({ element }) => hud.toast(`${ELEMENTS[element].name} pillar!`, 1.1));
  events.on('slimes', () => hud.toast('Slimes are coming!', 1.8));
  events.on('lost', () => {
    const visit = run;
    bank(); hud.toast('No hearts left. The level starts again.', 3);
    // Player 2's device follows Player 1's.
    setTimeout(() => { if (run !== visit || !place || !chooser()) return; void enter(place, run + 1); if (menu.open) menu.close(); }, query.has('test') ? 50 : 2600);
  });
  events.on('runOver', ({ points, why }) => {
    const visit = run, a = game.adventure, record = points > store.data.pillars;
    if (record) store.data.pillars = points;
    bank(); store.save(); keyboard.enabled = false;
    hud.toast(why === 'time' ? 'Time is up!' : 'No hearts left!', 2);
    setTimeout(() => {
      if (run !== visit || !place) return;
      showRun({ points, best: store.data.pillars, record, slimes: a.run!.slimes, hearts: a.hearts, won: a.purse }, chooser());
      if (menu.open) menu.close();
      panel('#results', why === 'time' ? 'Time is up' : 'Game over');
      ($('#again').hidden ? $('#tolevels') : $('#again')).focus({ preventScroll: true });
    }, query.has('test') ? 50 : 1800);
  });
  events.on('fell', ({ into }) => { if (into !== 'sea') hud.toast(into === 'lava' ? 'Only Fire can wade through lava' : 'Only Water can wade through deep water'); });
  events.on('electro', () => hud.toast('Electro for 20 seconds!'));
  events.on('tooFar', () => hud.toast('Stand closer together for Electro'));
  events.on('felled', ({ hero }) => hud.toast(`${HERO_NAMES[hero]} is down!`, 1.8));
  events.on('regroup', () => hud.toast(game.run ? 'Back to the start. Keep going!' : 'Back to the last camp. Try again!', 3.4));
  events.on('fightWon', ({ boss }) => { if (!boss) hud.toast('All clear!', 1.6); bank(); });
  events.on('found', bank);
  events.on('part', ({ part }) => { if (part.def.kind === 'chest' && part.on) { hud.toast(`A chest! +${part.def.coins} coins`); setTimeout(bank); } if (part.def.kind === 'camp' && part.on) hud.toast('Camp lit. You will come back here.', 2.2); });
  events.on('bossShield', ({ name, needs }) => hud.toast(needs ? `${name} is shielded. Make ${needs}!` : `${name} is dazed. Attack now!`, 3.4));
  events.on('won', () => {
    const a = game.adventure, { id } = a.level, p = store.data.progress, visit = run;
    if (id === 'island') return;
    bank();
    const rec = p.levels[id]!, seconds = Math.max(1, Math.round(a.time)), best = !rec.done || seconds < rec.best, power = !p.powers.includes(a.level.reward.id);
    rec.best = best ? seconds : rec.best; rec.done = true;
    if (power) p.powers.push(a.level.reward.id);
    store.save(); keyboard.enabled = false;
    hud.toast(`${a.level.name} is safe!`, 2.4);
    setTimeout(() => {
      if (run !== visit || !place) return;
      showResult({ place: id, seconds, best, gems: rec.gems.length, won: a.purse, coins: a.coins, hearts: a.hearts, power }, chooser());
      if (menu.open) menu.close();
      panel('#results', 'Level complete');
      ($('#next').hidden ? $('#tolevels') : $('#next')).focus({ preventScroll: true });
    }, query.has('test') ? 50 : 2200);
  });
  $('#next').addEventListener('click', () => { const n = place && nextLevel(place); if (n && chooser()) void enter(n, run + 1); });
  $('#again').addEventListener('click', () => { if (place && chooser()) void enter(place, run + 1); });
  $('#tolevels').addEventListener('click', () => { if (chooser()) showLevels(); else { levels.draw(false, true); panel('#levels', 'Choose a level'); } });

  // ---------- Pausing ----------
  // With two devices the world can't stop for one of them, so there the menu only lets go of the controls.
  const menu = $<HTMLDialogElement>('#menu'), away = () => !$('#title').inert;
  const pause = () => {
    if (game.state !== 'play' || menu.open || away()) return;
    if (game.mode !== 'duo') game.state = 'pause';
    $('#menutitle').textContent = game.mode === 'duo' ? 'Menu' : 'Paused';
    $('#restart').hidden = $('#leavelevel').hidden = !chooser();
    playing(false); menu.showModal();
  };
  const resume = () => { if (game.state === 'title' || away() || busy) return; if (game.state === 'pause') last = performance.now(); game.state = 'play'; (document.activeElement as HTMLElement | null)?.blur(); playing(true); };
  $('#pause').addEventListener('click', pause);
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.state === 'play' && !away()) { e.preventDefault(); pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { bank(); if (game.mode !== 'duo') pause(); } });
  addEventListener('pagehide', bank);
  menu.addEventListener('close', resume);
  $('#resume').addEventListener('click', () => menu.close());
  $('#restart').addEventListener('click', () => { const p = place; if (p) void enter(p, run + 1); menu.close(); });
  $('#leavelevel').addEventListener('click', () => { showLevels(); menu.close(); });
  $('#controls').addEventListener('click', () => editor.open());
  const showSound = () => { $('#sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('#sound').setAttribute('aria-pressed', String(sound.on)); };
  $('#sound').addEventListener('click', () => { sound.on = store.data.sound = !sound.on; store.save(); showSound(); });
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

  // Any press lets the sound start, also when the other device began the game.
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => sound.wake(), { capture: true });

  // ---------- Two devices ----------
  let here = false, heardZ: unknown = null, sent = 0;
  const other = () => HERO_NAMES[lobby.session.hero ? 0 : 1];
  const hear = () => {
    const { mate, mateId, host } = lobby.session;
    if (!mate || !mateId || mode !== 'duo' || mate.z === heardZ) return;
    heardZ = mate.z;
    if (!host && !busy && Number.isInteger(mate.rn)) {
      // Player 2 goes wherever Player 1 is.
      if (isPlace(mate.lv) && (mate.lv !== place || mate.rn !== run)) { if (menu.open) menu.close(); void enter(mate.lv, mate.rn as number); return; }
      if (mate.lv === null && place) { if (menu.open) menu.close(); showLevels(); }
    }
    if (place && mate.lv === place && mate.rn === run) game.hear(mateId, mate);
  };
  /** Sends this device's news, and says when the partner goes or comes back. */
  const share = () => {
    if (mode !== 'duo') return;
    sent = performance.now(); game.partnerHere = !!lobby.session.mate;
    lobby.session.send({ ...(place && game.duo?.pack()), lv: place, rn: run });
    if (game.partnerHere !== here) { here = game.partnerHere; hud.toast(here ? `${other()} is back` : `${other()} lost the connection. Waiting for them to come back.`, here ? 2.6 : 6); }
  };
  setInterval(() => { if (performance.now() - sent > 400) share(); }, 500); // also while the page is not drawn
  const lobby = new Lobby(() => {
    if (mode === 'duo') return;
    for (const d of document.querySelectorAll('dialog')) d.close();
    mode = 'duo'; here = !!lobby.session.mate; showLevels(); hear();
  }, () => hear());

  let game = build('island');
  hud.use(game);
  const play = $<HTMLButtonElement>('#play');
  play.disabled = $<HTMLButtonElement>('#two').disabled = $<HTMLButtonElement>('#bycode').disabled = false;
  play.textContent = phone ? 'Single player' : 'Same keyboard';
  play.focus({ preventScroll: true });
  play.addEventListener('click', () => { mode = phone ? 'solo' : 'split'; showLevels(); });
  $('#levelsback').addEventListener('click', () => {
    if (mode === 'duo') { place = null; lobby.session.leave(); mode = phone ? 'solo' : 'split'; }
    panel('#front'); play.focus({ preventScroll: true });
  });

  const tick = (now: number) => {
    game.frame((now - last) / 1000); last = now;
    if (mode === 'duo' && now - sent > 48) share();
    if (game.state !== 'title' && !away()) hud.update(game.mode === 'split', [keyboard.element[0].progress, keyboard.element[1].progress]);
  };
  // The automatic tests drive the clock themselves.
  if (query.has('test')) {
    Object.assign(window, { hud, keyboard, events, tick, lobby, share, enter, store, sound, stage });
    Object.defineProperties(window, { game: { get: () => game }, physics: { get: () => physics } });
  } else stage.renderer.setAnimationLoop(tick);
  panel('#front');
  lobby.open();
  document.documentElement.dataset.ready = 'yes';
}

start().catch((e: unknown) => {
  console.error(e);
  const box = document.createElement('div');
  box.id = 'bad';
  box.innerHTML = '<div><h1>The game could not load</h1><p>Your browser needs WebGL 2 for this mode. Try another browser, or reload the page.</p><p><a class="button" href="../">Home</a></p></div>';
  document.body.append(box);
});
