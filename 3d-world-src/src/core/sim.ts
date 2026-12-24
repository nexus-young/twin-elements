import { Adventure } from '../adventure/adventure';
import { arenaOf, ShrineRun } from '../adventure/shrineRun';
import { boonsOf, freshProgress, type Boons } from '../adventure/upgrades';
import { Companion } from '../characters/companion';
import { Rival } from '../characters/rival';
import { Hero } from '../characters/hero';
import { Combat } from '../combat/combat';
import { ELECTRO_REACH, ELECTRO_TIME, ElectroPact } from '../combat/electro';
import { idle, type Intent } from '../controls/intent';
import type { Arena, LevelDef } from '../levels/types';
import { Duo } from '../net/duo';
import type { Packet } from '../net/link';
import { islandField, type Field } from '../world/ground';
import type { IslandDef } from '../world/islands/types';
import { Land } from '../world/land';
import { solidLand } from '../world/landMesh';
import type { LooseThings } from '../world/loose';
import { STEP, type Physics } from '../world/physics';
import type { EventBus } from './events';
import type { GameSystem, HeroId, Vec3 } from './types';
import { random } from '../world/terrain';

/** Two players on one screen, one player with a follower, or one of two devices. */
export type Mode = 'split' | 'solo' | 'duo';

export interface SimOptions {
  physics: Physics; events: EventBus; mode: Mode; hero?: HeroId; host?: boolean;
  /** Where to play. The scenery of an island has to be in the physics already. */
  place: { level: LevelDef } | { island: IslandDef };
  loose?: LooseThings | null; boons?: Boons; found?: ReadonlySet<string>;
  /** Makes the pillars' random spots repeatable. */
  seed?: number;
}
/** How much of a player's strength the follower has, and how much of their health monsters keep, when one plays alone. */
const HELPER = 0.55, ALONE = 0.8;

/** The whole game without a picture: two heroes in a world, moved in even steps. The tests play it as it is. */
export class Sim {
  readonly combat = new Combat();
  readonly heroes: [Hero, Hero];
  /** The ground of a level. An island has none of its own. */
  readonly land: Land | null = null;
  readonly adventure: Adventure;
  readonly intents: [Intent | null, Intent | null] = [null, null];
  readonly systems: GameSystem[] = [];
  readonly companion = new Companion();
  /** Plays against a single player in the pillar match. */
  readonly rival: Rival;
  /** The hero being played when there is one screen. */
  active: HeroId;
  mode: Mode;
  duo: Duo | null = null;
  /** Whether the other device can be heard. */
  partnerHere = false;
  time = 0;
  private pact = new ElectroPact();

  constructor(private o: SimOptions) {
    const { physics, events, place } = o, tough = o.mode === 'solo' ? ALONE : 1;
    this.rival = new Rival(random((o.seed ?? Math.floor(Math.random() * 1e9)) + 7));
    this.mode = o.mode; this.active = o.hero ?? 0;
    let field: Field, arena: Arena, spawns: readonly [Vec3, Vec3];
    if ('level' in place) {
      const { level } = place, { start } = level, land = (this.land = new Land(level)), at = (x: number) => ({ x: start.x + x, y: land.height(start.x + x, start.z) + 0.02, z: start.z });
      arena = level; field = land; spawns = [at(-1.2), at(1.2)];
      solidLand(land, physics);
    } else { field = islandField(place.island, physics); arena = arenaOf(place.island); spawns = place.island.spawns; }
    const hero = (i: HeroId) => new Hero(i, spawns[i], field, physics, this.combat, events);
    this.heroes = [hero(0), hero(1)];
    const a = (this.adventure = new Adventure({ level: arena, land: field, physics, combat: this.combat, events, heroes: this.heroes, boons: o.boons ?? boonsOf(freshProgress()), found: o.found ?? new Set(), toughness: tough }));
    a.counts = (i) => this.mode !== 'solo' || i === this.active;
    if ('island' in place) a.run = new ShrineRun(place.island, a, field, physics, this.combat, events, tough, o.seed);
    if (o.mode === 'duo') { a.mine = [this.active]; a.live = this.combat.live = !!o.host; this.duo = new Duo(this.heroes[this.active], this.heroes[this.active ? 0 : 1], o.loose ?? null, !!o.host, a); }
    physics.world.step(); // lets the first queries see the scenery
  }

  /** One even step. `asks` are the players' controls: both with split screen, otherwise only the active hero's counts. */
  step(asks: readonly [Intent, Intent], yaws: readonly [number, number], dt = STEP): void {
    const { adventure } = this;
    this.o.loose?.beforeStep();
    adventure.beforeHeroes();
    this.heroes.forEach((h, i) => {
      const other = this.mode !== 'split' && i !== this.active;
      if (other && this.duo) { this.intents[i] = idle(); this.duo.step(dt, this.partnerHere); return; }
      let ask = other ? adventure.run ? this.rival.step(h, adventure.run, adventure, dt) : this.companion.step(h, this.heroes[this.active], dt, adventure) : asks[i]!;
      this.intents[i] = ask;
      if (!h.vitals.up) ask = idle();
      const form = h.element, cooled = h.cooldown === 0;
      h.step(ask, other ? 0 : yaws[i]!, dt);
      if (ask.burst && cooled) { this.duo?.burst(); adventure.run?.claim(h.id, form); adventure.bursted(h.element, h.position); }
      if (ask.switchElement) {
        adventure.tapped();
        if (this.pact.tap(h.id, this.time, form)) {
          adventure.doubleTapped(); this.duo?.doubleTap();
          if (this.mode === 'solo' && !adventure.run) this.pact.note(h.id ? 0 : 1, this.time); // the follower joins in
        }
      }
      if (ask.attack) adventure.attack(h.id, other ? HELPER : 1);
    });
    this.makeElectro();
    for (const s of this.systems) s.step(dt);
    adventure.step(dt);
    this.o.physics.world.step();
    this.time += dt;
  }

  private makeElectro(): void {
    if (!this.pact.agreed(this.time)) return;
    const [a, b] = this.heroes.map((h) => h.position) as [Vec3, Vec3];
    this.pact.clear();
    if (this.heroes.some((h) => !h.vitals.up) || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > ELECTRO_REACH) { this.o.events.emit('tooFar', {}); return; }
    this.duo?.pact();
    this.charge();
  }

  /** Gives Electro to the heroes this device moves. The partner's device does the same with theirs. */
  private charge(): void {
    this.adventure.electroMade();
    this.heroes.forEach((h, i) => {
      if (this.duo && i !== this.active) return;
      const back = this.pact.from[i]!;
      if (back !== 'electro') h.setElement(back);
      h.become('electro');
    });
    this.o.events.emit('electro', {});
  }

  /** News from the other device. */
  hear(id: string, m: Packet): void {
    if (!this.duo) return;
    const other = this.heroes[this.active ? 0 : 1], news = this.duo.hear(id, m);
    for (let i = 0; i < news.bursts; i++) { other.burst(); this.adventure.bursted(other.element, other.position); }
    if (news.tapped) this.adventure.tapped();
    if (news.doubleTapped) { this.pact.note(other.id, this.time); this.adventure.doubleTapped(); }
    // Whichever device sees both taps first decides for both, so that they always agree.
    if (news.electro && this.heroes[this.active].charged < ELECTRO_TIME - 3) { this.pact.clear(); this.charge(); }
  }
}
