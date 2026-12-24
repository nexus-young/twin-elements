import { Adventure } from '../adventure/adventure';
import type { Boons } from '../adventure/upgrades';
import { Companion } from '../characters/companion';
import { Hero } from '../characters/hero';
import { Combat } from '../combat/combat';
import { ELECTRO_REACH, ELECTRO_TIME, ElectroPact } from '../combat/electro';
import { idle, type Intent } from '../controls/intent';
import type { LevelDef } from '../levels/types';
import { Duo } from '../net/duo';
import type { Packet } from '../net/link';
import type { Ground } from '../world/ground';
import { Land } from '../world/land';
import { solidLand } from '../world/landMesh';
import type { LooseThings } from '../world/loose';
import { STEP, type Physics } from '../world/physics';
import type { ShrineProgress } from '../world/shrines';
import type { EventBus } from './events';
import type { GameSystem, HeroId, Vec3 } from './types';

/** Two players on one screen, one player with a follower, or one of two devices. */
export type Mode = 'split' | 'solo' | 'duo';

export interface SimOptions {
  physics: Physics; events: EventBus; mode: Mode; hero?: HeroId; host?: boolean;
  /** Where the heroes start and what they stand on. A level brings its own. */
  ground?: Ground; spawns?: readonly [Vec3, Vec3]; loose?: LooseThings | null; shrines?: ShrineProgress | null;
  level?: LevelDef; boons?: Boons; found?: ReadonlySet<string>;
}
/** How much of a player's strength the follower has, and how much of their health monsters keep, when one plays alone. */
const HELPER = 0.55, ALONE = 0.8;

/** The whole game without a picture: two heroes in a world, moved in even steps. The tests play it as it is. */
export class Sim {
  readonly combat = new Combat();
  readonly heroes: [Hero, Hero];
  readonly land: Land | null = null;
  readonly adventure: Adventure | null = null;
  readonly intents: [Intent | null, Intent | null] = [null, null];
  readonly systems: GameSystem[] = [];
  readonly companion = new Companion();
  /** The hero being played when there is one screen. */
  active: HeroId;
  mode: Mode;
  duo: Duo | null = null;
  /** Whether the other device can be heard. */
  partnerHere = false;
  time = 0;
  private pact = new ElectroPact();

  constructor(private o: SimOptions) {
    const { physics, events, level } = o;
    this.mode = o.mode; this.active = o.hero ?? 0;
    let ground = o.ground, spawns = o.spawns;
    if (level) {
      const land = (this.land = new Land(level)), at = (x: number) => ({ x: level.start.x + x, y: land.height(level.start.x + x, level.start.z) + 0.02, z: level.start.z });
      ground = land; spawns = [at(-1.2), at(1.2)];
      solidLand(land, physics);
    }
    const hero = (i: HeroId) => new Hero(i, spawns![i], ground!, physics, this.combat, events);
    this.heroes = [hero(0), hero(1)];
    if (level) {
      this.adventure = new Adventure({ level, land: this.land!, physics, combat: this.combat, events, heroes: this.heroes, boons: o.boons!, found: o.found ?? new Set(), toughness: o.mode === 'solo' ? ALONE : 1 });
      if (o.mode === 'duo') { this.adventure.mine = [this.active]; this.adventure.live = this.combat.live = !!o.host; }
    }
    if (o.mode === 'duo') this.duo = new Duo(this.heroes[this.active], this.heroes[this.active ? 0 : 1], o.loose ?? null, o.shrines ?? null, !!o.host, this.adventure);
    physics.world.step(); // lets the first queries see the scenery
  }

  /** One even step. `asks` are the players' controls: both with split screen, otherwise only the active hero's counts. */
  step(asks: readonly [Intent, Intent], yaws: readonly [number, number], dt = STEP): void {
    const { adventure } = this;
    this.o.loose?.beforeStep();
    adventure?.beforeHeroes();
    this.heroes.forEach((h, i) => {
      const other = this.mode !== 'split' && i !== this.active;
      if (other && this.duo) { this.intents[i] = idle(); this.duo.step(dt, this.partnerHere); return; }
      let ask = other ? this.companion.step(h, this.heroes[this.active], dt, adventure) : asks[i]!;
      this.intents[i] = ask;
      if (!h.vitals.up) ask = idle();
      const form = h.element, cooled = h.cooldown === 0;
      h.step(ask, other ? 0 : yaws[i]!, dt);
      if (ask.burst && cooled) { this.duo?.burst(); adventure?.bursted(h.element, h.position); }
      if (ask.switchElement) {
        adventure?.tapped();
        if (this.pact.tap(h.id, this.time, form)) {
          adventure?.doubleTapped(); this.duo?.doubleTap();
          if (this.mode === 'solo') this.pact.note(h.id ? 0 : 1, this.time); // the follower joins in
        }
      }
      if (ask.attack) adventure?.attack(h.id, other ? HELPER : 1);
    });
    this.makeElectro();
    for (const s of this.systems) s.step(dt);
    adventure?.step(dt);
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
    this.adventure?.electroMade();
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
    for (let i = 0; i < news.bursts; i++) { other.burst(); this.adventure?.bursted(other.element, other.position); }
    if (news.tapped) this.adventure?.tapped();
    if (news.doubleTapped) { this.pact.note(other.id, this.time); this.adventure?.doubleTapped(); }
    // Whichever device sees both taps first decides for both, so that they always agree.
    if (news.electro && this.heroes[this.active].charged < ELECTRO_TIME - 3) { this.pact.clear(); this.charge(); }
  }
}
