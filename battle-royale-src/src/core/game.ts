import { NeutralToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { FollowCamera } from '../cameras/followCamera';
import type { HeroParts } from '../characters/assets';
import { Companion } from '../characters/companion';
import { Hero } from '../characters/hero';
import { HeroModel } from '../characters/model';
import { Combat } from '../combat/combat';
import { ELECTRO_REACH, ELECTRO_TIME, ElectroPact } from '../combat/electro';
import { Effects } from '../combat/effects';
import { either, idle, type Intent } from '../controls/intent';
import type { Keyboard } from '../controls/keyboard';
import type { Touch } from '../controls/touch';
import { Gems } from '../gems/gems';
import { Monsters } from '../monsters/monsters';
import { Duo } from '../net/duo';
import type { Packet } from '../net/link';
import type { SaveData } from '../saves/store';
import type { IslandDef } from '../world/islands/types';
import { buildLiquids } from '../world/liquids';
import { LooseThings } from '../world/loose';
import { STEP, type Physics } from '../world/physics';
import { buildScenery } from '../world/scenery';
import { buildShrines, ShrineProgress } from '../world/shrines';
import { buildSky } from '../world/sky';
import { EventBus } from './events';
import type { GameSystem, HeroId, Vec3 } from './types';

/** Two players on one screen, one player with a follower, or one of two devices. */
export type Mode = 'split' | 'solo' | 'duo';
export interface GameOptions { canvas: HTMLCanvasElement; island: IslandDef; physics: Physics; parts: HeroParts; save: SaveData; events: EventBus; keyboard: Keyboard; touch: Touch | null; phone: boolean }

/** Ties the systems together: reads the controls, moves the world in even steps, then draws it. */
export class Game {
  readonly heroes: [Hero, Hero];
  readonly cameras: [FollowCamera, FollowCamera];
  readonly models: [HeroModel, HeroModel];
  readonly shrines: ShrineProgress;
  readonly monsters: Monsters;
  readonly gems: Gems;
  readonly loose: LooseThings;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** The hero being played when there is one screen. */
  active: HeroId = 0;
  mode: Mode = 'solo';
  duo: Duo | null = null;
  /** Whether the other device can be heard. */
  partnerHere = false;
  state: 'title' | 'play' | 'pause' = 'title';
  time = 0;
  /** What each hero was last asked to do, for the camera and the screen. */
  readonly intents: [Intent | null, Intent | null] = [null, null];
  private systems: GameSystem[];
  private companion = new Companion();
  private pact = new ElectroPact();
  private left = 0;
  private paint: { update(time: number, dt: number): void }[];
  private size = { w: 0, h: 0 };
  private detail: number;
  private slow = 0;
  private temple: (k: number) => void;
  private templeGlow = 0;

  constructor(private o: GameOptions) {
    const { island, physics, events, save, parts } = o;
    this.detail = Math.min(devicePixelRatio || 1, o.phone ? 1.75 : 2);
    this.renderer = new WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // both halves share one shadow pass
    this.renderer.setScissorTest(true);

    const combat = new Combat(), spots = () => this.heroes.map((h) => h.position);
    const sky = buildSky(this.scene, island.radius + 4, o.phone ? 1536 : 2560), scenery = buildScenery(island, physics), liquids = buildLiquids(island), effects = new Effects(events);
    this.shrines = new ShrineProgress(island.shrines.map((s) => s.element), save.shrines, events);
    const shrines = buildShrines(island, this.shrines, combat, physics);
    this.loose = new LooseThings(island, physics, events);
    const hero = (i: HeroId) => new Hero(i, island.spawns[i], island, physics, combat, events);
    this.heroes = [hero(0), hero(1)];
    this.models = [new HeroModel(0, parts, this.heroes[0].element), new HeroModel(1, parts, this.heroes[1].element)];
    this.cameras = [new FollowCamera(physics, island.spawns[0]), new FollowCamera(physics, island.spawns[1])];
    this.monsters = new Monsters(combat, events, spots);
    island.monsters.forEach((m) => this.monsters.spawn(m.def, m.at));
    this.gems = new Gems(island.gems, new Set(save.gems), events, spots);
    this.systems = [this.monsters, this.gems];
    this.temple = scenery.setTempleLight;
    this.scene.add(scenery.group, liquids.group, shrines.group, this.loose.group, effects.group, this.models[0].root, this.models[1].root);
    this.paint = [sky, scenery, liquids, shrines, { update: (_t, dt) => effects.update(dt) }];
    events.on('switch', ({ hero: i, element }) => this.models[i].setForm(element));
    events.on('burst', ({ hero: i }) => this.models[i].playBurst());
    events.on('fell', ({ hero: i }) => this.models[i].playStartled());
    physics.world.step(); // lets the first queries see the scenery
  }

  swapHero(): void {
    const from = this.cameras[this.active];
    this.active = this.active ? 0 : 1;
    this.cameras[this.active].yaw = from.yaw;
    this.cameras[this.active].pitch = from.pitch;
  }

  /** One even step of the world. */
  step(): void {
    const dt = STEP, keys = this.o.keyboard.read(dt);
    let ask: [Intent, Intent] = keys;
    if (this.mode !== 'split') {
      // With one hero to play, either player's keys and the touch controls all move them.
      const me = this.active, both = either(keys[0], keys[1]), mine = this.o.touch ? either(this.o.touch.read(dt), both) : both;
      const theirs = this.mode === 'solo' ? this.companion.step(this.heroes[me ? 0 : 1], this.heroes[me], dt) : idle();
      ask = me ? [theirs, mine] : [mine, theirs];
    }
    this.loose.beforeStep();
    this.heroes.forEach((h, i) => {
      const other = this.mode !== 'split' && i !== this.active, form = h.element;
      this.intents[i] = ask[i]!;
      if (other && this.duo) { this.duo.step(dt, this.partnerHere); return; }
      const cooled = h.cooldown === 0;
      h.step(ask[i]!, other ? 0 : this.cameras[i]!.yaw, dt);
      if (ask[i]!.burst && cooled) this.duo?.burst();
      if (ask[i]!.switchElement && this.pact.tap(h.id, this.time, form)) {
        this.duo?.doubleTap();
        if (this.mode === 'solo') this.pact.note(h.id ? 0 : 1, this.time); // the follower joins in
      }
    });
    this.makeElectro();
    for (const s of this.systems) s.step(dt);
    this.o.physics.world.step();
    this.time += dt;
  }

  private makeElectro(): void {
    if (!this.pact.agreed(this.time)) return;
    const [a, b] = this.heroes.map((h) => h.position) as [Vec3, Vec3];
    this.pact.clear();
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > ELECTRO_REACH) { this.o.events.emit('tooFar', {}); return; }
    this.duo?.pact();
    this.charge();
  }

  /** Gives Electro to the heroes this device moves. The partner's device does the same with theirs. */
  private charge(): void {
    this.heroes.forEach((h, i) => {
      if (this.duo && i !== this.active) return;
      const back = this.pact.from[i]!;
      if (back !== 'electro') h.setElement(back);
      h.become('electro');
    });
    this.o.events.emit('electro', {});
  }

  /** Two devices, one hero each. */
  beginDuo(hero: HeroId, host: boolean): void {
    this.mode = 'duo'; this.active = hero;
    this.duo = new Duo(this.heroes[hero], this.heroes[hero ? 0 : 1], this.loose, this.shrines, host);
    this.begin();
  }

  /** News from the other device. */
  hear(id: string, m: Packet): void {
    if (!this.duo) return;
    const news = this.duo.hear(id, m), other = this.heroes[this.active ? 0 : 1];
    for (let i = 0; i < news.bursts; i++) other.burst();
    if (news.doubleTapped) this.pact.note(other.id, this.time);
    // Whichever device sees both taps first decides for both, so that they always agree.
    if (news.electro && this.heroes[this.active].charged < ELECTRO_TIME - 3) { this.pact.clear(); this.charge(); }
  }

  /** Moves the world on by the time that has passed, then draws. */
  frame(passed: number): void {
    const dt = Math.min(0.1, passed);
    let blend = 1;
    if (this.state === 'play') {
      this.left += dt;
      while (this.left >= STEP) { this.left -= STEP; this.step(); }
      blend = this.left / STEP;
    } else if (this.state === 'title') { this.time += dt; }
    this.draw(this.state === 'pause' ? 0 : dt, blend);
    if (this.state === 'play') this.adapt(passed);
  }

  draw(dt: number, blend = 1): void {
    const views = this.mode === 'split' && this.state !== 'title' ? ([0, 1] as const) : ([this.active] as const);
    const turn = this.o.touch?.takeTurn();
    if (turn && this.state === 'play') this.cameras[this.active].look(turn.yaw, turn.pitch);
    const spots: Vec3[] = this.heroes.map((h, i) => {
      const p = h.position, b = h.before, m = this.models[i]!;
      const at = { x: b.x + (p.x - b.x) * blend, y: b.y + (p.y - b.y) * blend, z: b.z + (p.z - b.z) * blend };
      m.root.position.set(at.x, at.y, at.z);
      m.root.rotation.y = this.state === 'title' ? 0 : h.facing;
      if (m.form !== h.element) m.setForm(h.element);
      m.update(dt, { speed: h.speed, grounded: h.grounded || this.state === 'title', rise: h.velocity.y, gliding: h.gliding, turn: h.turn });
      return at;
    });
    this.loose.draw(blend);
    for (const p of this.paint) p.update(this.time, dt);
    this.templeGlow += (this.shrines.count / this.shrines.all.length - this.templeGlow) * Math.min(1, dt * 2);
    this.temple(this.templeGlow);

    this.fit();
    const { w, h } = this.size;
    this.renderer.shadowMap.needsUpdate = true;
    views.forEach((i, n) => {
      const cam = this.cameras[i], wide = views.length === 2 ? Math.floor(w / 2) : w, x = n * (w - wide), intent = this.intents[i];
      cam.frame(wide, h);
      if (this.state === 'title') this.titleView(cam);
      else if (dt > 0) {
        if (intent?.look) cam.look(-intent.look * 2.3 * dt, 0);
        cam.update(spots[i]!, intent?.x ?? 0, this.heroes[i].speed > 1, dt);
      }
      this.renderer.setViewport(x, 0, wide, h);
      this.renderer.setScissor(x, 0, wide, h);
      this.renderer.render(this.scene, cam.camera);
    });
  }

  /** A slow look at both heroes behind the title. */
  private titleView(cam: FollowCamera): void {
    const a = Math.sin(this.time * 0.12) * 0.2, wide = cam.camera.aspect > 1.1, far = wide ? 7 : 7.4;
    cam.camera.position.set(Math.sin(a) * far, 2.2, 6 + Math.cos(a) * far);
    cam.camera.lookAt(0, wide ? -0.7 : -1.1, 6); // the heroes stand above the panel
  }

  begin(): void { this.state = 'play'; this.left = 0; }

  private fit(): void {
    const c = this.o.canvas, w = c.clientWidth, h = c.clientHeight;
    if ((w === this.size.w && h === this.size.h) || !w || !h) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(this.detail);
    this.renderer.setSize(w, h, false);
  }

  /** Lowers the sharpness a little when frames keep coming late. */
  private adapt(passed: number): void {
    this.slow = this.slow * 0.97 + (passed > 1 / 42 ? 0.03 : 0);
    if (this.slow < 0.6 || this.detail <= 0.8) return;
    this.slow = 0;
    this.detail = Math.max(0.8, this.detail * 0.82);
    this.size = { w: 0, h: 0 };
  }
}
