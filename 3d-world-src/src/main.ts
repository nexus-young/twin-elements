import './ui/style.css';
import { Sound } from './audio/sound';
import { loadHeroParts } from './characters/assets';
import { face, formName } from './characters/faces';
import { ELEMENTS } from './combat/elements';
import { earn, expire, purseOf, useUp } from './adventure/upgrades';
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
import { $, KeyEditor } from './ui/ui';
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
/** Seconds without news from the other device before the pillar match waits for it. */
const SILENT = 2.5;
const PANELS = ['#front', '#lobby', '#levels', '#results'] as const;

async function start(): Promise<void> {
  const store = new Store(), events = new EventBus(), keyboard = new Keyboard(store.data.bindings), canvas = $<HTMLCanvasElement>('#view');
  document.body.classList.toggle('touch', phone);
  if (phone) $('#controls').textContent = 'Controls';
  const editor = new KeyEditor(() => store.data.bindings, (b) => { store.data.bindings = keyboard.bindings = b; store.save(); });

  const [parts, first] = await Promise.all([loadHeroParts(), createPhysics()]);
  const sound = new Sound(events, store.data.sound), stage = new Stage(canvas, phone);
  const touch = phone ? new Touch($('#pad'), $('#stick'), { jump: $('#t-jump'), attack: $('#t-attack'), burst: $('#t-burst'), switch: $('#t-switch'), sprint: $('#t-sprint'), hero: $('#t-hero') }, canvas, () => otherHero()) : null;
  /** In the pillar match the heroes play against each other, so a side is chosen at the start, before the first point. */
  const maySwap = () => mode === 'solo' && (!game.run || (game.run.passed < 20 && !game.run.points.some(Boolean)));
  const otherHero = () => { if (!maySwap()) { hud.toast('You can only change sides at the start', 2); return; } game.swapHero(); hud.toast(HERO_NAMES[game.active], 1); face0(); };
  const hud = new Hud(events, touch?.burst ?? null, () => store.data.bindings, () => { const p = store.data.progress, a = game.adventure; expire(p); return [purseOf(p) + Math.max(0, a.purse - banked), p.coins + Math.max(0, a.coins - bankedCoins)]; });

  // ---------- Where we are ----------
  let mode: Mode = 'solo', physics = first, last = performance.now();
  /** The place being played, and a number that is new on every visit. The host sends both, so that the other device follows. */
  let place: Place | null = null, run = 0, busy = false, banked = 0, bankedCoins = 0;
  /** The upgrades are at work in a level that is not over yet. Starting it again keeps them. */
  let upgraded = false;
  const levelOver = () => { if (upgraded) useUp(store.data.progress); upgraded = false; };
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
  const drawLevels = () => {
    levels.draw(chooser(), mode === 'duo', mode === 'solo');
    $('#seats').hidden = phone || mode === 'duo';
    for (const [q, m] of [['#seat1', 'solo'], ['#seat2', 'split']] as const) $(q).setAttribute('aria-pressed', String(mode === m));
  };
  for (const [q, m] of [['#seat1', 'solo'], ['#seat2', 'split']] as const) $(q).addEventListener('click', () => { mode = m; drawLevels(); });
  const showLevels = () => {
    levelOver(); bank(); place = null;
    if (game.state === 'play') game.state = 'pause';
    drawLevels(); panel('#levels', 'Choose a level'); share();
    document.querySelector<HTMLElement>('#cards button:enabled')?.focus({ preventScroll: true });
  };

  /** Puts what was won on this visit into the save. It runs often, so that closing the page loses nothing. */
  const bank = () => {
    const a = game.adventure;
    if (game.state === 'title') return;
    const p = store.data.progress, { id } = a.level;
    earn(p, a.purse - banked); banked = Math.max(banked, a.purse);
    p.coins += Math.max(0, a.coins - bankedCoins); bankedCoins = Math.max(bankedCoins, a.coins);
    if (id !== 'island') { const rec = (p.levels[id] ??= { done: false, best: 0, gems: [] }); for (const g of a.newGems) if (!rec.gems.includes(g)) rec.gems.push(g); }
    store.save();
  };

  /** Goes to a place: builds its world, then lets the players loose. */
  const enter = async (where: Place, visit: number) => {
    if (busy) return;
    busy = true; bank(); if (where !== place) levelOver(); (document.activeElement as HTMLElement | null)?.blur();
    $('#loading').hidden = false; $('#loading p').textContent = where === 'island' ? 'Seven Shrines' : levelOf(where).name;
    await new Promise((ok) => setTimeout(ok, 60)); // lets the message appear
    const next = await createPhysics();
    game.dispose(); physics = next; banked = bankedCoins = 0; place = where; upgraded = where !== 'island'; run = visit; heardZ = null;
    game = build(where); hud.use(game); game.begin(); game.partnerHere = !!lobby.session.mate;
    panel(null); $('#hearts').hidden = !!game.run; document.body.classList.toggle('split', mode === 'split');
    $('#divider').hidden = mode !== 'split'; $('#t-hero').hidden = mode !== 'solo';
    playing(true); face0(); share();
    game.draw(1 / 60); $('#loading').hidden = true; busy = false; last = performance.now();
    hud.toast(phone && innerHeight > innerWidth ? 'Turn your phone sideways for a wider view' : game.run ? 'Most pillars wins! Hold your burst beside one of your element' : game.adventure.level.name, game.run ? 4 : 3);
    if (!phone && mode === 'solo') setTimeout(() => { if (run === visit && !away()) hud.toast(game.run ? `Press Tab now to play as ${HERO_NAMES[game.active ? 0 : 1]} instead` : 'Press Tab to play as the other hero', 3); }, game.run ? 4400 : 3400);
    hear();
  };

  keyboard.attach(window);
  if (!phone) mouseLook(canvas, (side, yaw, pitch) => { if (game.state === 'play') game.cameras[game.mode === 'split' ? side : game.active].look(yaw, pitch); });

  // ---------- News from the world ----------
  events.on('switch', face0);
  events.on('shrine', ({ element, by }) => hud.toast(`${ELEMENTS[element].name} pillar for ${HERO_NAMES[by]}!`, 1.3));
  events.on('slimes', () => hud.toast('Slimes are coming!', 1.8));
  events.on('lost', () => {
    const visit = run;
    bank(); hud.toast('No hearts left. The level starts again.', 3);
    // Player 2's device follows Player 1's.
    setTimeout(() => { if (run !== visit || !place || !chooser()) return; void enter(place, run + 1); if (menu.open) menu.close(); }, query.has('test') ? 50 : 2600);
  });
  events.on('runOver', ({ points }) => {
    const visit = run, you = mode === 'split' ? null : game.active, best = you === null ? Math.max(...points) : points[you], record = best > store.data.pillars;
    if (record) store.data.pillars = best;
    bank(); store.save(); keyboard.enabled = false;
    hud.toast('Time is up!', 2);
    setTimeout(() => {
      if (run !== visit || !place) return;
      const heading = showRun({ points, you, best: store.data.pillars, record, slimes: game.run!.slimes }, chooser());
      if (menu.open) menu.close();
      panel('#results', heading);
      ($('#again').hidden ? $('#tolevels') : $('#again')).focus({ preventScroll: true });
    }, query.has('test') ? 50 : 1800);
  });
  events.on('fell', ({ into }) => { if (into !== 'sea') hud.toast(into === 'lava' ? 'Only Fire can wade through lava' : 'Only Water can wade through deep water'); });
  events.on('electro', () => hud.toast('Electro for 20 seconds!'));
  events.on('tooFar', () => hud.toast('Stand closer together for Electro'));
  events.on('felled', ({ hero }) => hud.toast(`${HERO_NAMES[hero]} is down!`, 1.8));
  events.on('regroup', () => hud.toast('Back to the last camp. Try again!', 3.4));
  events.on('fightWon', ({ boss }) => { if (!boss) hud.toast('All clear!', 1.6); bank(); });
  events.on('found', bank);
  events.on('part', ({ part }) => { if (part.def.kind === 'chest' && part.on) { hud.toast(`A chest! +${part.def.coins} coins`); setTimeout(bank); } if (part.def.kind === 'camp' && part.on) hud.toast('Camp lit. You will come back here.', 2.2); });
  events.on('bossShield', ({ name, needs }) => hud.toast(needs ? `${name} is shielded. Make ${needs}!` : `${name} is dazed. Attack now!`, 3.4));
  events.on('won', () => {
    const a = game.adventure, { id } = a.level, p = store.data.progress, visit = run;
    if (id === 'island') return;
    levelOver(); bank();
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
  $('#tolevels').addEventListener('click', () => { if (chooser()) showLevels(); else { drawLevels(); panel('#levels', 'Choose a level'); } });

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
  // A phone gives no click while another finger is down, or just after.
  $('#pause').addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') pause(); });
  addEventListener('keydown', (e) => { if (e.code === 'Tab' && game.state === 'play' && !away() && !menu.open) { e.preventDefault(); if (mode === 'solo' && !e.repeat) otherHero(); } });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.state === 'play' && !away()) { e.preventDefault(); pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { bank(); if (game.mode !== 'duo') pause(); } });
  addEventListener('pagehide', bank);
  menu.addEventListener('close', resume);
  $('#resume').addEventListener('click', () => menu.close());
  $('#restart').addEventListener('click', () => { const p = place; if (p) void enter(p, run + 1); menu.close(); });
  $('#leavelevel').addEventListener('click', () => { showLevels(); menu.close(); });
  $('#controls').addEventListener('click', () => { if (phone) $<HTMLDialogElement>('#touchhelp').showModal(); else editor.open(); });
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

  // home/account.js found newer progress for this player, or the player started from the beginning.
  addEventListener('twin-save', (e) => { e.preventDefault(); store.reload(); keyboard.bindings = store.data.bindings; sound.on = store.data.sound; showSound(); if (!$('#levels').hidden) drawLevels(); });

  // Without this a phone's screen goes dark while its player waits, and the connection with it.
  if (phone) {
    let lock: { released: boolean } | null = null;
    setInterval(async () => {
      if (document.hidden || game.state === 'title' || (lock && !lock.released)) return;
      try { lock = await (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<{ released: boolean }> } }).wakeLock?.request('screen') ?? null; } catch { /* the phone may refuse, for example on low battery */ }
    }, 5000);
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
    const { mate, mateId } = lobby.session, was = game.waiting, deaf = !mate || lobby.link.silence(mateId) > SILENT;
    // Sometimes a line breaks in one direction only. Then the device that still hears the other has to be told.
    lobby.link.unheard = !!mate?.df;
    // A page in the background stands still, so its partner has to wait for it as well.
    game.waiting = !!game.run && !game.run.over && game.state !== 'title' && (deaf || !!mate.df || !!mate.bg || mate.lv !== place || mate.rn !== run || document.hidden);
    lobby.session.send({ ...(place && game.duo?.pack()), lv: place, rn: run, ...(document.hidden && { bg: 1 }), ...(deaf && { df: 1 }) });
    if (game.waiting) { hud.toast(`Waiting for ${other()}. The match goes on when they are back.`, 1.5); here = game.partnerHere; return; }
    if (was) { hud.toast(`${other()} is back. Go!`, 1.6); here = game.partnerHere; return; }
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
  play.textContent = 'Single player';
  play.focus({ preventScroll: true });
  play.addEventListener('click', () => { mode = 'solo'; showLevels(); });
  $('#levelsback').addEventListener('click', () => {
    if (mode === 'duo') { place = null; lobby.session.leave(); mode = 'solo'; }
    panel('#front'); play.focus({ preventScroll: true });
  });

  let broke = false;
  const tick = (now: number) => {
    // One bad moment must not stop the picture for good.
    try { game.frame((now - last) / 1000); } catch (e) { if (!broke) console.error(e); broke = true; }
    last = now;
    if (mode === 'duo' && now - sent > 48) share();
    if (game.state !== 'title' && !away()) {
      // With one hero to play, either player's keys charge the burst.
      const [a, b] = [keyboard.element[0].progress, keyboard.element[1].progress], most = Math.max(a, b), split = game.mode === 'split';
      if (phone && game.run) { const no = !maySwap(); if ($('#t-hero').hidden !== no) $('#t-hero').hidden = no; }
      hud.update(split, split ? [a, b] : [most, most]);
    }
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
