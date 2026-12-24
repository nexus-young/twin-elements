import type { Hero } from '../characters/hero';
import { ATTACKS, FINISHER, HeroAttacks } from '../combat/attacks';
import type { Combat } from '../combat/combat';
import { Dangers, type Danger, type DangerDef, type Victim } from '../combat/dangers';
import { TOGETHER } from '../combat/electro';
import { FLOWERS, FLOWER_TIME, LAUNCH, NEAR, ReactionClock, REACTIONS, reactionOf, Settling, SHIELD_REST, type ReactionId } from '../combat/reactions';
import type { EventBus } from '../core/events';
import type { ElementId, HeroId, Vec3 } from '../core/types';
import type { Arena, Encounter, LevelGem } from '../levels/types';
import { Monsters, SHIELD_REACH, type Den, type Monster } from '../monsters/monsters';
import { Parts } from '../puzzles/parts';
import type { Field } from '../world/ground';
import { STEP, type Physics } from '../world/physics';
import type { ShrineRun } from './shrineRun';
import type { Boons } from './upgrades';

/** Knock-outs that both heroes together can take before the level starts over. */
export const HEARTS = 5;
/** What an attack of Water Girl's gives back to each hero, at most four times a second. */
export const MEND = 2, MEND_REST = 0.25;
const WATER_GIRL: HeroId = 1;
const BURST = 26, FALL_COST = 12, FLAME = 10, HEAL = 18;
const gap = (a: Vec3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });

export interface Flower { at: Vec3; left: number; pop: number }
/** Something the other device has to hear about once. */
export type Note = ['d', DangerDef] | ['r', ReactionId, Vec3, 0 | 1, ElementId, ElementId, (0 | 1)?] | ['m'] | ['a', ElementId, Vec3, number, number, 0 | 1]
  /** The guest's burst reached this pillar, which had been woken so often. */
  | ['w', number, number];

export interface AdventureOptions {
  level: Arena; land: Field; physics: Physics; combat: Combat; events: EventBus; heroes: readonly [Hero, Hero]; boons: Boons;
  /** Gems found on earlier visits. */
  found: ReadonlySet<string>;
  /** Makes monsters a little weaker for one player. */
  toughness: number;
}

/**
 * One visit to a level: its monsters, puzzles, gems and goals. It holds rules only and draws nothing.
 * With two devices, the host's runs in full. The guest's follows the host, but each device
 * decides for itself what hits its own hero, so that dodging feels right on both.
 */
export class Adventure implements Den {
  readonly parts: Parts;
  readonly monsters: Monsters;
  readonly dangers: Dangers;
  readonly attacks: HeroAttacks;
  readonly clock = new ReactionClock();
  readonly flowers: Flower[] = [];
  readonly gemsLeft: Map<string, LevelGem>;
  /** Found on this visit, for the first time or again. */
  readonly newGems = new Set<string>();
  /** Gems won from monsters and found in the level. */
  purse = 0;
  /** Coins from chests. */
  coins = 0;
  time = 0;
  objective = 0;
  won = false;
  /** Shared by both heroes. */
  hearts = HEARTS;
  /** The hearts have run out, and the level is about to start again. */
  lost = false;
  /** The pillar challenge, on the island. */
  run: ShrineRun | null = null;
  /** Whose knock-outs cost a heart. The follower of a single player is free. */
  counts: (i: HeroId) => boolean = () => true;
  camp: Vec3;
  /** Which heroes this device moves. */
  mine: readonly HeroId[] = [0, 1];
  /** Off for a guest. */
  live = true;
  fighting: { def: Encounter; wave: number } | null = null;
  /** News for the other device since the visit began. */
  readonly notes: Note[] = [];
  /** When each of them was written. */
  readonly noted: number[] = [];
  private settling = new Settling();
  private rests = [0, 0];
  private combo = [{ n: 0, at: -9 }, { n: 0, at: -9 }];
  private between = 0;
  private wasUp = [true, true];
  private mendRest = 0;
  private shieldRest = 0;
  private quiet = new Set<string>();
  private marks = new Set<string>();

  constructor(private o: AdventureOptions) {
    const { level, land, physics, combat, events, heroes, boons } = o;
    combat.burstDamage = BURST;
    const blocked = (x: number, z: number) => land.edge(x, z) > 0.6 || !this.parts.open(x, z, 0.1);
    this.parts = new Parts(level, land, physics, combat, (part) => {
      events.emit('part', { part });
      if (part.on && part.def.kind === 'chest') this.coins += part.def.coins;
      if (part.on && part.def.kind === 'camp') { this.camp = { x: part.at.x + (part.at.x > 0 ? -1.6 : 1.6), y: part.at.y, z: part.at.z }; for (const i of this.mine) { const v = heroes[i].vitals; if (v.up && v.health < v.max) { v.heal(v.max); events.emit('healed', { hero: i, at: heroes[i].position }); } } }
    }, (i) => this.hurtHero(i as HeroId, FLAME, null));
    this.attacks = new HeroAttacks(combat, (x, z) => land.height(x, z), blocked);
    this.dangers = new Dangers((x, z) => land.height(x, z), blocked);
    this.monsters = new Monsters(combat, this);
    this.gemsLeft = new Map(level.gems.map((g) => [g.id, g]));
    this.camp = { x: level.start.x, y: land.height(level.start.x, level.start.z), z: level.start.z };
    for (const h of heroes) {
      const v = h.vitals;
      v.max = boons.health; v.wind = boons.wind; v.down = v.falls = v.shield = v.safe = 0; v.rise(); v.safe = 0;
      h.burstRest = boons.burstRest; h.burstPower = boons.might; h.passes = this.parts.vines;
      h.onFall = () => this.sank(h);
    }
  }

  /** Nothing can hurt anybody any more. */
  get over(): boolean { return this.won || this.lost || !!this.run?.over; }
  get level(): Arena { return this.o.level; }
  get goal(): Arena['objectives'][number] | null { return this.o.level.objectives[this.objective] ?? null; }
  hero(i: HeroId): Hero { return this.o.heroes[i]; }

  // ---------- What monsters ask ----------
  edge(x: number, z: number): number { return this.o.land.edge(x, z); }
  height(x: number, z: number): number { return this.o.land.height(x, z); }
  open(x: number, z: number, r: number): boolean { return this.o.land.clear(x, z, r) && this.parts.open(x, z, r); }
  prey(): readonly Hero[] { return this.o.heroes.filter((h) => h.vitals.up); }
  danger(d: DangerDef): void { this.note(['d', d]); this.addDanger(d); }
  private addDanger(d: DangerDef, late = 0): void { this.o.events.emit('danger', { danger: this.dangers.add(d, late) }); }
  /** Whatever Water Girl hits, both heroes feel a little better. In the pillar match she only heals herself. */
  struck(by: HeroId): void {
    if (by !== WATER_GIRL || this.mendRest > 0) return;
    this.mendRest = MEND_REST;
    this.note(['m']); this.mend();
  }
  private mend(): void {
    for (const i of this.mine) { if (this.run && i !== WATER_GIRL) continue; const h = this.hero(i), v = h.vitals; if (v.up && v.health < v.max) { v.heal(MEND); this.o.events.emit('mended', { hero: i, at: h.position }); } }
  }
  hurtShown(m: Monster, damage: number, element: ElementId, weak: boolean): void { this.o.events.emit('monsterHurt', { at: { ...m.position, y: m.position.y + m.def.height }, damage, element, weak, boss: m.boss }); }
  shieldChanged(m: Monster): void { this.o.events.emit('bossShield', { name: m.def.name, needs: m.shield, at: { ...m.position } }); }
  defeated(m: Monster): void {
    // The pillar challenge is played for points, not for gems.
    const gems = this.run ? 0 : m.def.gems;
    this.purse += gems;
    this.o.events.emit('monsterDefeated', { kind: m.kind, at: { ...m.position }, boss: m.boss, element: m.def.element, gems });
  }
  reaction(id: ReactionId, at: Vec3, on: Monster): void { this.react(id, { ...at, y: at.y + 0.6 }, false, REACTIONS[id].pairs[0]!, on); }

  note(n: Note): void {
    if (!this.live && n[0] !== 'a' && n[0] !== 'w') return;
    // Two decimals are plenty, and keep the messages small.
    this.notes.push(JSON.parse(JSON.stringify(n, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))) as Note);
    this.noted.push(this.time);
  }

  // ---------- Reactions ----------
  /** A hero changed element. After a moment the pair reacts, if the heroes stand close. */
  tapped(): void { this.settling.tap(this.time); }
  doubleTapped(): void { this.settling.doubleTap(this.time, TOGETHER); }
  electroMade(): void { this.settling.cancel(); }

  private combine(): void {
    const [a, b] = this.o.heroes, p = a.position, q = b.position;
    if (!a.vitals.up || !b.vitals.up || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > NEAR) return;
    const id = reactionOf(a.element, b.element);
    if (!id || (id === 'Bloom' && !a.grounded && !b.grounded)) return;
    this.react(id, middle(p, q), true, [a.element, b.element]);
  }

  /** Lets a reaction happen, at most once a second each. */
  private react(id: ReactionId, at: Vec3, together: boolean, pair: readonly [ElementId, ElementId], on?: Monster): void {
    if (!this.live || !this.clock.take(id)) return;
    const shield = !!REACTIONS[id].shield && (together || this.shieldRest === 0);
    if (shield && !together) this.shieldRest = SHIELD_REST;
    this.note(['r', id, at, together ? 1 : 0, pair[0], pair[1], shield ? 1 : 0]);
    const { radius } = REACTIONS[id];
    for (const m of [...this.monsters.list]) if (m === on || gap(m.position, at) - m.radius < (m.shield === id ? SHIELD_REACH : radius)) m.react(id, at, this.o.boons.bond);
    this.parts.react(id, at);
    this.show(id, at, together, pair, shield);
  }

  /** The part of a reaction that each device does for its own heroes. */
  private show(id: ReactionId, at: Vec3, together: boolean, pair: readonly [ElementId, ElementId], shield: boolean): void {
    const r = REACTIONS[id];
    for (const i of this.mine) {
      const h = this.hero(i);
      if (!h.vitals.up) continue;
      if (r.launch && together && h.grounded && gap(h.position, at) < NEAR) h.launch(LAUNCH);
      // It protects both heroes, wherever they are.
      if (shield) h.vitals.shield = r.shield!;
    }
    if (r.flower) { const y = Math.max(this.height(at.x, at.z), at.y - 1.2); this.flowers.push({ at: { x: at.x, y, z: at.z }, left: FLOWER_TIME, pop: 0 }); if (this.flowers.length > FLOWERS) this.flowers.shift(); }
    this.o.events.emit('reaction', { id, at, pair, together });
  }

  // ---------- Attacks ----------
  /** One attack by a hero of this device, if it is ready. Heroes turn to what they can reach. */
  attack(i: HeroId, share = 1): boolean {
    const h = this.hero(i), a = ATTACKS[h.element], combo = this.combo[i]!;
    if (this.rests[i]! > 0 || !h.vitals.up) return false;
    const seen = this.o.combat.aim(h.position, h.facing, a.range + 1.2);
    // Nothing alive nearby? Then turn to a crystal or a block that is almost in front.
    const thing = seen ? null : this.o.combat.ahead({ ...h.position, y: h.position.y + 0.8 }, h.facing, a.range, 1.1, 3)[0];
    const yaw = seen?.yaw ?? (thing ? Math.atan2(thing.position.x - h.position.x, thing.position.z - h.position.z) : h.facing);
    h.facing = yaw; h.steady = 0.22;
    combo.n = this.time - combo.at < 1.3 ? combo.n + 1 : 1; combo.at = this.time;
    const big = this.o.boons.finisher && combo.n % 3 === 0;
    this.rests[i] = a.rest * (big ? 1.25 : 1);
    this.swing(i, h.element, h.position, yaw, this.o.boons.might * share, big);
    this.note(['a', h.element, { ...h.position }, yaw, this.o.boons.might * share, big ? 1 : 0]);
    return true;
  }
  rest(i: HeroId): number { return this.rests[i]!; }

  private swing(i: HeroId, element: ElementId, at: Vec3, yaw: number, power: number, big: boolean): void {
    this.attacks.strike(i, element, at, yaw, power, big);
    this.o.events.emit('attack', { hero: i, element, at: { ...at }, yaw, big });
  }

  /** Shots and bolts meet in the air: they put each other out, and may react. */
  private clash(): void {
    for (const b of [...this.attacks.bolts]) {
      const d = this.dangers.list.find((x) => x.kind === 'shot' && Math.hypot(x.at.x - b.at.x, x.at.z - b.at.z) < x.size + 0.7 && Math.abs(x.at.y - b.at.y) < 1.4);
      if (!d) continue;
      this.dangers.list.splice(this.dangers.list.indexOf(d), 1);
      this.attacks.bolts.splice(this.attacks.bolts.indexOf(b), 1);
      const id = reactionOf(b.element, d.element);
      if (id) this.react(id, { ...d.at }, false, [b.element, d.element]);
    }
  }

  /** A burst, as every device sees it. Water's heals. */
  bursted(element: ElementId, at: Vec3): void {
    if (element !== 'water') return;
    for (const n of this.mine) { const h = this.hero(n); if (this.run && n !== WATER_GIRL) continue; if (h.vitals.up && h.vitals.health < h.vitals.max && gap(h.position, at) < 5.5) { h.vitals.heal(HEAL); this.o.events.emit('healed', { hero: n, at: h.position }); } }
  }

  // ---------- Heroes ----------
  private hurtHero(i: HeroId, damage: number, from: Vec3 | null): void {
    if (!this.mine.includes(i)) return;
    const h = this.hero(i), v = h.vitals, blocked = v.shield > 0 && v.up && v.safe === 0, what = v.hurt(damage);
    if (what === 'no') { if (blocked) { v.safe = 0.3; this.o.events.emit('blocked', { hero: i, at: h.position }); } return; }
    if (from) { const dx = h.position.x - from.x, dz = h.position.z - from.z, l = Math.hypot(dx, dz) || 1; h.knock((dx / l) * 6, (dz / l) * 6, 3.5); }
    this.o.events.emit('hurt', { hero: i, damage, at: { ...h.position } });
    if (what === 'fell') { h.stunned = 0; this.o.events.emit('felled', { hero: i, at: { ...h.position } }); }
  }

  private sank(h: Hero): void {
    h.moveTo(h.safe);
    if (!this.mine.includes(h.id)) return;
    h.vitals.safe = 0;
    this.hurtHero(h.id, FALL_COST, null);
  }

  /** Every knock-out costs one of the shared hearts. The pillar match has none: there it only costs time. */
  private countHearts(): void {
    if (this.run) return;
    for (const { id, vitals } of this.o.heroes) {
      if (!vitals.up && this.wasUp[id] && this.counts(id) && this.hearts) { this.hearts--; this.o.events.emit('heart', { hero: id, left: this.hearts }); }
      this.wasUp[id] = vitals.up;
    }
    if (!this.hearts) this.lose();
  }
  private lose(): void {
    if (this.over) return;
    this.dangers.clear();
    this.lost = true; this.o.events.emit('lost', {});
  }

  private rise(dt: number): void {
    if (this.over) return;
    const all = this.o.heroes;
    if (!this.run && all.every((h) => !h.vitals.up)) {
      // Both are down: the fight starts over and everyone goes back to the last camp.
      if (this.live && this.fighting) { this.monsters.clear(); this.dangers.clear(); this.fighting = null; }
      this.between = 0;
      for (const i of this.mine) { const v = this.hero(i).vitals; v.down = Math.max(0.001, Math.min(v.down, 2.2) - dt); }
      if (this.mine.some((i) => this.hero(i).vitals.down > 0.02)) return;
      for (const i of this.mine) { const h = this.hero(i); h.moveTo({ x: this.camp.x + (i ? 0.9 : -0.9), y: this.camp.y, z: this.camp.z }); Object.assign(h.safe, h.position); h.vitals.rise(); this.o.events.emit('rose', { hero: i, at: h.position }); }
      if (this.mine.length === 2) this.o.events.emit('regroup', {});
      return;
    }
    for (const i of this.mine) {
      const h = this.hero(i), v = h.vitals, friend = all[i ? 0 : 1];
      if (v.up) continue;
      // A partner beside a fallen hero helps them up twice as fast.
      v.down = Math.max(0, v.down - dt * (!this.run && friend.vitals.up && gap(friend.position, h.position) < 3 ? 2 : 1));
      if (v.down > 0) continue;
      if (this.o.land.liquidAt(h.position.x, h.position.y, h.position.z)) h.moveTo(h.safe);
      v.rise(0.6);
      this.o.events.emit('rose', { hero: i, at: h.position });
    }
  }

  // ---------- Every step ----------
  /** Before the heroes move: what carries them, and flowers that throw them up. */
  beforeHeroes(): void {
    for (const h of this.o.heroes) {
      h.carried = this.parts.carry(h.position);
      h.sureFooted = !this.o.land.riverAt(h.position.x, h.position.z) && this.o.land.edge(h.position.x, h.position.z) < -0.2;
    }
    for (const i of this.mine) {
      const h = this.hero(i), v = h.velocity;
      if (v.y > -2 || h.grounded) continue;
      const f = this.flowers.find((x) => gap(h.position, x.at) < 1.15 && h.position.y - x.at.y < 1 && h.position.y > x.at.y - 0.3);
      if (f) { h.launch(LAUNCH); f.pop = 1; }
    }
  }

  step(dt = STEP): void {
    this.time += dt;
    const { heroes, land } = this.o;
    this.mendRest = Math.max(0, this.mendRest - dt); this.shieldRest = Math.max(0, this.shieldRest - dt);
    if (!this.over) {
      this.rests = this.rests.map((r) => Math.max(0, r - dt));
      for (const i of this.mine) heroes[i].vitals.step(dt);
    }
    this.clock.step(dt);
    if (this.settling.due(this.time) && this.live) this.combine();
    const who = heroes.map((h) => ({ id: h.id, position: h.position, velocity: h.velocity, element: h.element, grounded: h.grounded, up: h.vitals.up }));
    this.parts.live = this.live;
    this.parts.step(dt, who);
    this.monsters.step(dt);
    this.attacks.step(dt);
    this.clash();
    if (!this.over) this.dangers.step(dt, who.filter((w) => this.mine.includes(w.id)) as Victim[], (i, d: Danger) => this.hurtHero(i as HeroId, d.damage, d.at));
    for (let i = this.flowers.length - 1; i >= 0; i--) { const f = this.flowers[i]!; f.pop = Math.max(0, f.pop - dt * 3); if ((f.left -= dt) <= 0) this.flowers.splice(i, 1); }
    // Nobody ends up on top of the hills for good.
    for (const i of this.mine) { const h = heroes[i]; if (h.grounded && land.offLimits(h.position.x, h.position.z)) h.moveTo(h.safe); }
    if (this.live) this.countHearts();
    this.rise(dt);
    this.signs();
    this.run?.step(dt);
    if (!this.live || this.over) return;
    this.fights(dt);
    this.pick();
    this.goals();
  }

  private signs(): void {
    // Every device shows its own signs.
    for (const p of this.parts.list) {
      if (p.def.kind !== 'sign') continue;
      const key = `sign${p.index}`, near = this.mine.some((i) => gap(this.hero(i).position, p.at) < ((p.def as { r?: number }).r ?? 4));
      if (near && !this.quiet.has(key)) { this.quiet.add(key); this.said?.(p.def.text); }
    }
  }
  said?: (text: string) => void;

  private fights(dt: number): void {
    const { events, level, toughness } = this.o;
    if (!this.fighting) {
      const def = level.encounters.find((e) => !this.parts.done.has(e.id) && this.prey().some((h) => gap(h.position, e) < e.r));
      if (!def) return;
      this.fighting = { def, wave: -1 }; this.between = 0;
    }
    const f = this.fighting, { def } = f;
    if (this.monsters.of(def.id).length) {
      // Walking far away ends the fight, and it starts over on the way back.
      if (this.prey().length && this.prey().every((h) => gap(h.position, def) > def.r + 22)) { this.monsters.clear(def.id); this.dangers.clear(); this.fighting = null; }
      return;
    }
    if (this.between > 0) { this.between -= dt; return; }
    f.wave++;
    const wave = def.waves[f.wave];
    if (!wave) {
      this.fighting = null; this.parts.done.add(def.id);
      events.emit('fightWon', { id: def.id, boss: !!def.boss, at: { x: def.x, y: this.height(def.x, def.z), z: def.z } });
      return;
    }
    for (const [kind, dx, dz] of wave) this.monsters.spawn(kind, this.clearSpot(def, def.x + dx, def.z + dz), def.id, undefined, toughness);
    this.between = 0.9;
    events.emit('fight', { id: def.id, wave: f.wave, waves: def.waves.length, boss: !!def.boss });
  }

  /** Monsters never appear on top of a hero: if one stands there, they come up elsewhere in the clearing. */
  private clearSpot(def: Encounter, x: number, z: number): { x: number; z: number } {
    const far = (a: number, b: number) => this.prey().every((h) => Math.hypot(h.position.x - a, h.position.z - b) > 4.5);
    if (far(x, z) && this.open(x, z, 1)) return { x, z };
    for (let r = def.r * 0.8; r > 1; r -= 1.5) for (let n = 0; n < 12; n++) { const a = n * 0.5236 + x, px = def.x + Math.sin(a) * r, pz = def.z + Math.cos(a) * r; if (far(px, pz) && this.open(px, pz, 1.1)) return { x: px, z: pz }; }
    return { x, z };
  }

  private pick(): void {
    for (const g of this.gemsLeft.values()) {
      const y = this.height(g.x, g.z) + (g.up ?? 0);
      // As in the 2D game, a coloured gem needs the form of its colour.
      const h = this.prey().find((p) => gap(p.position, g) < 1.35 && Math.abs(p.position.y - y) < 1.9 && (!g.element || p.element === g.element));
      if (h) this.take(g);
    }
  }
  private take(g: LevelGem): void {
    this.gemsLeft.delete(g.id); this.newGems.add(g.id);
    if (!this.o.found.has(g.id)) this.purse += 3;
    this.o.events.emit('found', { gem: g, at: { x: g.x, y: this.height(g.x, g.z) + (g.up ?? 0) + 0.8, z: g.z }, element: g.element ?? null });
  }

  /** Signals of a level: encounters by name, "gate:n" for the nth door, "crystals:id" for a group, "exit" for the way out. */
  private reached(need: string): boolean {
    if (this.marks.has(need)) return true;
    const [what, which] = need.split(':');
    let ok = false;
    if (what === 'gate') ok = this.parts.list.filter((p) => p.def.kind === 'door')[Number(which)]!.on;
    else if (what === 'crystals') ok = this.parts.active(which!);
    else if (what === 'exit') ok = this.prey().some((h) => gap(h.position, this.o.level.exit) < 1.8);
    else ok = this.parts.active(need);
    if (ok) this.marks.add(need);
    return ok;
  }

  private goals(): void {
    const { objectives } = this.o.level;
    // Goals count whenever they are met, also ahead of their turn.
    for (const o of objectives) for (const n of o.needs) if (n !== 'exit' || this.objective === objectives.length - 1) this.reached(n);
    const before = this.objective;
    while (this.objective < objectives.length && objectives[this.objective]!.needs.every((n) => this.marks.has(n))) this.objective++;
    if (this.objective === before) return;
    this.announce();
  }
  private announce(): void {
    this.o.events.emit('objective', { text: this.goal?.text ?? null });
    if (!this.goal && !this.won) { this.won = true; this.dangers.clear(); this.o.events.emit('won', {}); }
  }
  get exitOpen(): boolean { return this.objective >= this.o.level.objectives.length - 1; }

  // ---------- Two devices ----------
  /** Everything the guest needs to show the same level. */
  pack(): Record<string, unknown> {
    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      t: r(this.time), o: this.objective, b: this.parts.bits, c: r(this.parts.clock), f: this.fighting ? [this.fighting.def.id, this.fighting.wave] : null, d: [...this.parts.done], u: this.purse, k: this.coins, h: this.hearts, x: this.lost ? 1 : 0, ...(this.run && { r: this.run.pack() }),
      g: this.o.level.gems.map((g) => (this.gemsLeft.has(g.id) ? 0 : 1)).join(''),
      m: this.monsters.list.map((m) => [m.id, m.kind, r(m.position.x), r(m.position.y), r(m.position.z), r(m.facing), m.health, m.state, r(m.time), m.phase, m.shield ?? 0, m.markLeft > 0 ? m.mark : 0, m.cracked ? 1 : 0]),
    };
  }

  /** Takes over the host's level. Anything malformed is ignored. */
  follow(s: Record<string, unknown>): void {
    const { events, level } = this.o, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (!num(s.t) || !num(s.c) || typeof s.b !== 'string' || typeof s.g !== 'string' || !Array.isArray(s.m) || !Array.isArray(s.d)) return;
    this.time = s.t;
    const before = this.purse, had = this.coins;
    this.parts.follow(s.b, s.c);
    level.gems.forEach((g, i) => { if ((s.g as string)[i] === '1' && this.gemsLeft.has(g.id)) this.take(g); });
    const f = Array.isArray(s.f) ? level.encounters.find((e) => e.id === (s.f as unknown[])[0]) : null, wave = f ? Number((s.f as unknown[])[1]) : -1;
    if (f && (this.fighting?.def !== f || this.fighting.wave !== wave)) { this.fighting = { def: f, wave }; if (wave >= 0) events.emit('fight', { id: f.id, wave, waves: f.waves.length, boss: !!f.boss }); }
    if (!f) this.fighting = null;
    for (const id of s.d) { const e = level.encounters.find((x) => x.id === id); if (e && !this.parts.done.has(e.id)) { this.parts.done.add(e.id); events.emit('fightWon', { id: e.id, boss: !!e.boss, at: { x: e.x, y: this.height(e.x, e.z), z: e.z } }); } }
    this.monsters.follow(s.m);
    this.purse = num(s.u) ? s.u : before; this.coins = num(s.k) ? s.k : had;
    if (num(s.h) && s.h >= 0 && s.h < this.hearts) { this.hearts = Math.floor(s.h); events.emit('heart', { hero: null, left: this.hearts }); }
    if (s.x === 1 && !this.lost) { this.lost = true; this.dangers.clear(); events.emit('lost', {}); }
    this.run?.follow(s.r);
    if (num(s.o) && s.o !== this.objective) { this.objective = Math.max(0, Math.min(level.objectives.length, Math.floor(s.o))); this.announce(); }
  }

  /** Plays one thing that happened on the other device. */
  hear(n: Note, partner: HeroId): void {
    if (n[0] === 'd' && !this.live) this.addDanger(n[1]);
    if (n[0] === 'r' && !this.live) this.show(n[1], n[2], n[3] === 1, [n[4], n[5]], n[6] === 1);
    if (n[0] === 'm' && !this.live) this.mend();
    if (n[0] === 'w' && this.live) this.run?.claimed(n[1], n[2], partner);
    if (n[0] === 'a') this.swing(partner, n[1], n[2], n[3], Math.min(2 * FINISHER, Math.max(0, n[4])), n[5] === 1);
  }
}
