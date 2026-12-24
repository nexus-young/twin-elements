import { DirectionalLight, InstancedMesh, Light, type Material, Mesh, Scene, type Texture } from 'three';
import type { Adventure } from '../adventure/adventure';
import { SLIMES } from '../adventure/shrineRun';
import { boonsOf, freshProgress } from '../adventure/upgrades';
import { FollowCamera } from '../cameras/followCamera';
import type { HeroParts } from '../characters/assets';
import { HeroModel } from '../characters/model';
import { Effects } from '../combat/effects';
import { either, idle, type Intent } from '../controls/intent';
import type { Keyboard } from '../controls/keyboard';
import type { Touch } from '../controls/touch';
import type { LevelDef } from '../levels/types';
import type { Packet } from '../net/link';
import type { SaveData } from '../saves/store';
import type { IslandDef } from '../world/islands/types';
import { buildLiquids } from '../world/liquids';
import { LooseThings } from '../world/loose';
import { STEP, type Physics } from '../world/physics';
import { buildScenery } from '../world/scenery';
import { buildPillars } from '../world/shrines';
import { buildSky } from '../world/sky';
import type { EventBus } from './events';
import { FightScene } from './fightScene';
import { LevelScene } from './levelScene';
import { Sim, type Mode } from './sim';
import type { Stage } from './stage';
import type { HeroId, Vec3 } from './types';

export type { Mode };
export interface GameOptions {
  stage: Stage; physics: Physics; parts: HeroParts; save: SaveData; events: EventBus; keyboard: Keyboard; touch: Touch | null; phone: boolean;
  mode: Mode; hero?: HeroId; host?: boolean;
  /** Where to play: the island of the seven shrines, or a level. */
  place: { island: IslandDef } | { level: LevelDef };
}

/** One world with its picture: reads the controls, moves the world in even steps, then draws it. Every level gets a new one. */
export class Game {
  readonly sim: Sim;
  readonly cameras: [FollowCamera, FollowCamera];
  readonly models: [HeroModel, HeroModel];
  readonly loose: LooseThings | null = null;
  readonly scene = new Scene();
  state: 'title' | 'play' | 'pause' = 'title';
  private left = 0;
  private clock = 0;
  private paint: { update(time: number, dt: number): void }[] = [];
  private level: LevelScene | null = null;
  private fight: FightScene | null = null;
  private temple: ((k: number) => void) | null = null;
  private templeGlow = 0;
  private scope: { events: EventBus; end(): void };
  /** A short stop when something big lands, so that it is felt. */
  private hush = 0;
  private plain = false;
  /** The pillar match stands still on both devices while one can't hear the other. */
  waiting = false;

  constructor(private o: GameOptions) {
    const { physics, save, parts, place, phone } = o, scope = (this.scope = o.events.scope()), { events } = scope, common = { physics, events, mode: o.mode, hero: o.hero, host: o.host };
    const boons = boonsOf('level' in place ? save.progress : { ...save.progress, upgrades: freshProgress().upgrades }); // upgrades are for levels
    if ('level' in place) {
      const { level } = place, found = new Set(save.progress.levels[level.id]?.gems ?? []);
      this.sim = new Sim({ ...common, place, boons, found });
      this.level = new LevelScene(this.scene, this.adventure, level, this.sim.land!, events, this.sim.combat, boons.crown, found, phone);
      this.scene.add(this.level.group);
    } else {
      const { island } = place, sky = buildSky(this.scene, island.radius + 4, phone ? 1536 : 2560), scenery = buildScenery(island, physics), liquids = buildLiquids(island);
      this.loose = new LooseThings(island, physics, events);
      physics.world.step(); // the challenge looks for room among the scenery
      this.sim = new Sim({ ...common, place, loose: this.loose, boons });
      const pillars = buildPillars(this.run!.pillars);
      this.fight = new FightScene(this.adventure, events, this.sim.combat, boons.crown, SLIMES);
      this.temple = scenery.setTempleLight;
      this.scene.add(scenery.group, liquids.group, pillars.group, this.loose.group, this.fight.group);
      this.paint.push(sky, scenery, liquids, pillars);
    }
    const effects = new Effects(events), camera = (i: HeroId) => { const c = new FollowCamera(physics, this.heroes[i].position); c.yaw = 'level' in place ? place.level.start.yaw : 0; return c; };
    this.models = [new HeroModel(0, parts, this.heroes[0].element), new HeroModel(1, parts, this.heroes[1].element)];
    this.cameras = [camera(0), camera(1)];
    this.scene.add(effects.group, this.models[0].root, this.models[1].root);
    this.paint.push({ update: (_t, dt) => effects.update(dt) });

    events.on('switch', ({ hero: i, element }) => this.models[i].setForm(element));
    events.on('burst', ({ hero: i }) => { this.models[i].playBurst(); this.shake(i, 0.12); });
    events.on('fell', ({ hero: i }) => this.models[i].playStartled());
    events.on('attack', ({ hero: i, big }) => { this.models[i].playAttack(big); });
    events.on('hurt', ({ hero: i, damage }) => { this.models[i].playStartled(0.4); this.shake(i, Math.min(0.4, 0.1 + damage / 90)); });
    events.on('reaction', ({ at, id }) => { this.quake(at, id === 'Overloaded' ? 0.35 : 0.16); });
    events.on('bossShield', ({ needs, at }) => { this.quake(at, 0.45); if (!needs) this.hush = 0.09; });
    events.on('monsterDefeated', ({ boss, at }) => { if (boss) { this.quake(at, 0.7); this.hush = 0.35; } });
    events.on('danger', ({ danger: d }) => { if ((d.kind === 'circle' && d.size > 4) || d.kind === 'ring') this.thuds.push({ left: d.warn, at: { ...d.at } }); });
    physics.world.step(); // lets the first queries see the scenery
  }
  private thuds: { left: number; at: Vec3 }[] = [];

  get heroes() { return this.sim.heroes; }
  get active(): HeroId { return this.sim.active; }
  get mode(): Mode { return this.sim.mode; }
  get duo() { return this.sim.duo; }
  get intents() { return this.sim.intents; }
  get adventure(): Adventure { return this.sim.adventure; }
  /** The pillar challenge, if this is the island. */
  get run() { return this.sim.adventure.run; }
  get time(): number { return this.clock; }
  set time(t: number) { this.clock = t; }
  get partnerHere(): boolean { return this.sim.partnerHere; }
  set partnerHere(on: boolean) { this.sim.partnerHere = on; }

  private shake(i: HeroId, k: number): void { if (this.mode === 'split' || i === this.active) this.cameras[i].shake(k); }
  private quake(at: Vec3, k: number): void { this.heroes.forEach((h, i) => { const far = Math.hypot(h.position.x - at.x, h.position.z - at.z); this.shake(i as HeroId, k * Math.max(0, 1 - far / 26)); }); }

  swapHero(): void {
    const from = this.cameras[this.active];
    this.sim.active = this.active ? 0 : 1;
    this.cameras[this.active].yaw = from.yaw;
    this.cameras[this.active].pitch = from.pitch;
  }

  /** One even step of the world. */
  step(): void {
    const keys = this.o.keyboard.read(STEP), me = this.active, ask: [Intent, Intent] = [keys[0], keys[1]];
    if (this.mode !== 'split') {
      // With one hero to play, either player's keys and the touch controls all move them.
      const both = either(keys[0], keys[1]);
      ask[me] = this.o.touch ? either(this.o.touch.read(STEP), both) : both;
      ask[me ? 0 : 1] = idle();
    }
    if (this.waiting) return;
    this.sim.step(ask, [this.cameras[0].yaw, this.cameras[1].yaw]);
    this.clock += STEP;
    for (let i = this.thuds.length - 1; i >= 0; i--) { const t = this.thuds[i]!; if ((t.left -= STEP) <= 0) { this.quake(t.at, 0.3); this.thuds.splice(i, 1); } }
  }

  hear(id: string, m: Packet): void { this.sim.hear(id, m); }

  /** Moves the world on by the time that has passed, then draws. */
  frame(passed: number): void {
    const dt = Math.min(0.1, passed);
    let blend = 1;
    if (this.state === 'play' && this.waiting) this.left = 0;
    else if (this.state === 'play') {
      if (this.hush > 0 && this.mode !== 'duo') { this.hush -= dt; this.left += dt * 0.15; } else this.left += dt;
      while (this.left >= STEP) { this.left -= STEP; this.step(); }
      blend = this.left / STEP;
    } else if (this.state === 'title') { this.clock += dt; }
    this.draw(this.state === 'pause' ? 0 : dt, blend);
    if (this.state === 'play') this.o.stage.adapt(passed);
  }

  draw(dt: number, blend = 1): void {
    const { stage } = this.o, title = this.state === 'title', views = this.mode === 'split' && !title ? ([0, 1] as const) : ([this.active] as const);
    const turn = this.o.touch?.takeTurn();
    if (turn && this.state === 'play') this.cameras[this.active].look(turn.yaw, turn.pitch);
    const spots: Vec3[] = this.heroes.map((h, i) => {
      const p = h.position, b = h.before, m = this.models[i]!;
      const at = { x: b.x + (p.x - b.x) * blend, y: b.y + (p.y - b.y) * blend, z: b.z + (p.z - b.z) * blend };
      m.root.position.set(at.x, at.y, at.z);
      m.root.rotation.y = title ? 0 : h.facing;
      if (m.form !== h.element) m.setForm(h.element);
      m.update(dt, { speed: h.speed, grounded: h.grounded || title, rise: h.velocity.y, gliding: h.gliding, turn: h.turn, down: !h.vitals.up, blink: h.vitals.safe > 0 && h.vitals.up });
      return at;
    });
    this.loose?.draw(blend);
    for (const p of this.paint) p.update(this.clock, dt);
    this.level?.update(this.clock, dt, spots, views); this.fight?.update(this.clock, dt, spots);
    if (this.run) { this.templeGlow += (Math.min(1, (this.run.points[0] + this.run.points[1]) / 12) - this.templeGlow) * Math.min(1, dt * 2); this.temple?.(this.templeGlow); }

    stage.fit();
    const { w, h } = stage.size, { renderer } = stage;
    if (stage.plain && !this.plain) { this.plain = true; this.scene.traverse((o) => { if (o instanceof DirectionalLight) o.castShadow = false; }); }
    renderer.shadowMap.needsUpdate = !this.plain;
    views.forEach((i, n) => {
      const cam = this.cameras[i], wide = views.length === 2 ? Math.floor(w / 2) : w, x = n * (w - wide), intent = this.intents[i];
      cam.frame(wide, h);
      if (title) this.titleView(cam);
      else if (dt > 0) {
        if (intent?.look) cam.look(-intent.look * 2.3 * dt, 0);
        cam.update(spots[i]!, intent?.x ?? 0, this.heroes[i].speed > 1, dt, this.fightView(spots[i]!));
      }
      renderer.setViewport(x, 0, wide, h);
      renderer.setScissor(x, 0, wide, h);
      renderer.render(this.scene, cam.camera);
    });
  }

  /** While a boss is near, the camera turns to keep it in view and stands a little further back. */
  private fightView(hero: Vec3): { yaw: number; back: number } | null {
    const boss = this.adventure.monsters.list.find((m) => m.boss && m.alive);
    if (!boss) return null;
    const dx = hero.x - boss.position.x, dz = hero.z - boss.position.z;
    return Math.hypot(dx, dz) > 26 ? null : { yaw: Math.atan2(dx, dz), back: 3.2 };
  }

  /** A slow look at both heroes behind the title. */
  private titleView(cam: FollowCamera): void {
    const a = Math.sin(this.clock * 0.12) * 0.2, wide = cam.camera.aspect > 1.1, far = wide ? 7 : 7.4;
    cam.camera.position.set(Math.sin(a) * far, 2.2, 6 + Math.cos(a) * far);
    cam.camera.lookAt(0, wide ? -0.7 : -1.1, 6); // the heroes stand above the panel
  }

  begin(): void { this.state = 'play'; this.left = 0; }

  /** Lets go of everything, to make room for the next level. */
  dispose(): void {
    this.scope.end();
    this.scene.traverse((o) => {
      if (o instanceof Light) o.dispose();
      const m = (o as Mesh).material as Material | Material[] | undefined;
      // Whatever other worlds share is simply sent to the graphics card again when it is next used.
      for (const q of Array.isArray(m) ? m : m ? [m] : []) { (q as Material & { map?: Texture | null }).map?.dispose(); q.dispose(); }
      if (o instanceof InstancedMesh) o.dispose();
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.o.physics.world.free();
  }
}
