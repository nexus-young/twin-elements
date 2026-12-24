import { ATTACKS } from '../src/combat/attacks';
import { Dangers } from '../src/combat/dangers';
import { REACTIONS, type ReactionId } from '../src/combat/reactions';
import { idle, type Intent } from '../src/controls/intent';
import { HERO_ELEMENTS, type ElementId, type HeroId } from '../src/core/types';
import { hurts } from '../src/monsters/kinds';
import { STEP } from '../src/world/physics';
import type { Rig } from './rig';

type Spot = readonly [number, number];
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Plays both heroes through their controls alone, as two people would. Never touches the game's state. */
export class Bot {
  readonly asks: [Intent, Intent] = [idle(), idle()];
  /** For one player: plays the other hero from now on, as the face button does. */
  swap(i: HeroId): void { this.r.sim.active = i; }
  private tapped = [0, 0];
  private stuck = [0, 0];
  private was = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  time = 0;

  constructor(readonly r: Rig, private solo = false) {}
  get a() { return this.r.sim.adventure!; }
  hero(i: HeroId) { return this.r.sim.heroes[i]; }
  who(): HeroId[] { return this.solo ? [this.r.sim.active] : [0, 1]; }

  tick(): void {
    const { sim } = this.r;
    sim.step(this.asks, [0, 0]); this.time += STEP;
    for (const i of [0, 1] as const) {
      const p = this.hero(i).position, want = Math.hypot(this.asks[i].x, this.asks[i].y) > 0.3;
      this.stuck[i] = want && flat(p, this.was[i]!) < 0.02 ? this.stuck[i]! + STEP : 0;
      this.was[i] = { x: p.x, z: p.z }; this.tapped[i]! -= STEP;
      this.asks[i] = idle();
    }
  }
  until(done: () => boolean, each: () => void, limit: number, what: string): void {
    const end = this.time + limit;
    while (!done()) {
      if (this.time > end) throw new Error(`${what}: not done after ${limit} s. Heroes at ${this.r.sim.heroes.map((h) => `${h.element} ${h.position.x.toFixed(1)},${h.position.y.toFixed(1)},${h.position.z.toFixed(1)} hp ${h.vitals.health}`).join(' | ')}; monsters ${this.a.monsters.list.map((m) => `${m.kind} ${m.health} ${m.state} ${m.shield ?? ''} at ${m.position.x.toFixed(0)},${m.position.z.toFixed(0)}`).join('; ')}; goal "${this.a.goal?.text}"`);
      each(); this.tick();
    }
  }

  walk(i: HeroId, to: Spot, run = true): boolean {
    const p = this.hero(i).position, dx = to[0] - p.x, dz = to[1] - p.z, l = Math.hypot(dx, dz), ask = this.asks[i];
    if (l < 0.4) return true;
    const k = Math.min(1, l * 1.2 + 0.1); ask.x = (dx / l) * k; ask.y = (-dz / l) * k; ask.sprint = run && l > 3;
    if (this.stuck[i]! > 0.3) { ask.jumpPressed = this.hero(i).grounded; ask.jumpHeld = true; }
    return false;
  }
  /** Both go, each to a spot of its own beside the point. */
  go(...points: Spot[]): void { for (const p of points) { const side: [Spot, Spot] = [[p[0] - 0.7, p[1]], [p[0] + 0.7, p[1]]]; this.until(() => this.who().every((i) => Math.hypot(this.hero(i).position.x - side[i][0], this.hero(i).position.z - side[i][1]) < 0.6), () => { for (const i of this.who()) if (!this.dodge(i)) this.walk(i, side[i]); }, 40, `walk to ${p}`); } }
  goOne(i: HeroId, p: Spot, limit = 25): void { this.until(() => Math.hypot(this.hero(i).position.x - p[0], this.hero(i).position.z - p[1]) < 0.45, () => { this.walk(i, p); }, limit, `hero ${i} walks to ${p}`); }
  /** Waits for a moving stone at one side, rides it and steps off at the other. */
  ride(i: HeroId, from: Spot, to: Spot, off: Spot): void {
    const stone = () => this.a.parts.list.filter((p) => p.def.kind === 'mover').sort((p, q) => Math.hypot(p.base.x - from[0], p.base.z - from[1]) - Math.hypot(q.base.x - from[0], q.base.z - from[1]))[0]!.at, at = (p: Spot) => Math.hypot(stone().x - p[0], stone().z - p[1]);
    this.until(() => at(from) < 0.1, () => {}, 12, 'stone comes'); this.until(() => at(from) > 0.1, () => {}, 12, 'stone leaves'); this.until(() => at(from) < 0.3, () => {}, 12, 'stone comes back');
    this.until(() => at(to) < 0.25, () => { this.walk(i, [stone().x, stone().z], false); }, 9, 'ride'); this.goOne(i, off, 5);
  }
  wait(s: number): void { const end = this.time + s; while (this.time < end) this.tick(); }

  /** Taps towards an element, never twice within a double tap. True once it has it. */
  tap(i: HeroId, e: ElementId): boolean {
    const h = this.hero(i);
    if (h.element === e) return true;
    if (this.tapped[i]! <= 0 && (HERO_ELEMENTS[i].includes(e))) { this.asks[i].switchElement = true; this.tapped[i] = 0.45; }
    return false;
  }
  be(...e: [ElementId | null, ElementId | null]): void { this.until(() => this.who().every((i) => !e[i] || this.hero(i).element === e[i]), () => { for (const i of this.who()) if (e[i]) this.tap(i, e[i]!); }, 6, `change to ${e}`); }

  electro(): void {
    this.wait(0.5);
    const both = () => { for (const i of this.who()) this.asks[i].switchElement = true; this.tick(); };
    both(); this.wait(0.12); both(); this.tapped = [0.6, 0.6];
    this.until(() => this.r.sim.heroes.every((h) => h.element === 'electro'), () => {}, 2, 'Electro');
  }

  /** Side by side, both change until the pair reacts. */
  react(id: ReactionId): void {
    const seen = () => (this.r.log.reaction ?? []).filter((e) => e.id === id && e.together).length, before = seen(), pair = REACTIONS[id].pairs[0]!;
    const mine = ([0, 1] as const).map((i) => pair.find((e) => HERO_ELEMENTS[i].includes(e)) ?? null) as [ElementId | null, ElementId | null];
    if (pair.includes('electro')) { this.be(mine[0], mine[1]); this.electro(); }
    else if (this.r.sim.heroes.every((h, i) => h.element === mine[i])) this.be(HERO_ELEMENTS[0].find((e) => e !== mine[0])!, null);
    this.until(() => seen() > before, () => { for (const i of this.who()) if (mine[i] && (!pair.includes('electro') || this.tapped[i]! <= 0)) this.tap(i, mine[i]!); }, 9, `make ${id}`);
  }

  attackAt(i: HeroId, spot: { x: number; z: number }, e: ElementId, near = 2.4): void { this.tap(i, e); if (flat(this.hero(i).position, spot) > near) this.walk(i, [spot.x, spot.z]); else this.asks[i].attack = this.hero(i).element === e; }

  /** Steps out of what is about to land and jumps over waves. */
  dodge(i: HeroId): boolean {
    const h = this.hero(i), p = h.position, ask = this.asks[i], d = this.a.dangers;
    for (const r of d.list) if (r.kind === 'ring' && r.time > r.warn) { const to = flat(p, r.at) - Dangers.front(r); if (to > -0.6 && to < r.speed * 0.26) { ask.jumpPressed = h.grounded; } if (to > -1 && to < r.speed * 0.5) ask.jumpHeld = true; }
    const t = d.threat(p, 0.7);
    if (!t || t.element === h.element) return false;
    let x = p.x - t.at.x, z = p.z - t.at.z;
    if (t.kind === 'line' || t.kind === 'shot') { const s = Math.sin(t.yaw), c = Math.cos(t.yaw), k = x * c - z * s >= 0 ? 1 : -1; x = c * k; z = -s * k; }
    const l = Math.hypot(x, z) || 1, ok = (k: number) => this.a.open(p.x + (x / l) * 2 * k, p.z + (z / l) * 2 * k, 0.4), k = ok(1) || !ok(-1) ? 1 : -1;
    ask.x = ((x || 1) / l) * k; ask.y = (-z / l) * k; ask.sprint = true;
    return true;
  }

  /** Fights until the encounter is won. */
  fight(id: string, limit = 150): void {
    const def = this.a.level.encounters.find((e) => e.id === id)!, falls = () => this.r.sim.heroes.reduce((n, h) => n + h.vitals.falls, 0), before = falls(), t0 = this.time;
    let ready = 0;
    this.until(() => this.a.parts.done.has(id), () => {
      const list = this.a.monsters.list.filter((m) => m.aim), boss = list.find((m) => m.shield), [p, q] = this.r.sim.heroes;
      if (boss && this.r.sim.heroes.every((h) => h.vitals.up)) {
        // Close to the boss and to each other, then the reaction it asks for.
        const mid = { x: (p.position.x + q.position.x) / 2, z: (p.position.z + q.position.z) / 2 }, far = flat(mid, boss.position), apart = flat(p.position, q.position), pair = REACTIONS[boss.shield!].pairs[0]!;
        const aim: Spot = [boss.position.x + ((mid.x - boss.position.x) / (far || 1)) * 6, boss.position.z + ((mid.z - boss.position.z) / (far || 1)) * 6];
        const mine = (i: HeroId) => pair.find((e) => HERO_ELEMENTS[i].includes(e));
        const calm = this.who().filter((i) => !this.dodge(i));
        for (const i of calm) {
          if (this.solo ? flat(this.hero(i).position, { x: aim[0], z: aim[1] }) > 2.5 : flat(this.hero(i).position, { x: aim[0] + (i ? 0.8 : -0.8), z: aim[1] }) > 0.7) this.walk(i, [aim[0] + (i ? 0.8 : -0.8), aim[1]]);
        }
        ready = apart < 2.6 && far < 9 ? ready + STEP : 0;
        if (ready < 0.2) return;
        if (pair.includes('electro')) {
          const electric = this.r.sim.heroes.map((h) => h.charged > 0);
          if (electric.every(Boolean)) { if (this.r.sim.heroes.every((h) => h.charged < 18.8)) for (const i of this.who()) { const e = mine(i); if (e && this.hero(i).ownElement === e) { this.asks[i].switchElement = true; this.tapped = [1.2, 1.2]; } } }
          else if (this.who().every((i) => !mine(i) || this.hero(i).element === mine(i) || this.hero(i).charged > 0) && this.tapped[0]! <= 0 && this.tapped[1]! <= 0) { for (const i of this.who()) { this.asks[i] = { ...idle(), switchElement: true }; } this.tick(); this.wait(0.1); for (const i of this.who()) this.asks[i].switchElement = true; this.tapped = [1, 1]; }
          else for (const i of this.who()) { const e = mine(i); if (e) this.tap(i, e); }
        } else {
          const right = this.r.sim.heroes.every((h, i) => !mine(i as HeroId) || h.element === mine(i as HeroId));
          if (right && ready > 1.4) { ready = 0.2; const i = this.who()[0]!; if (this.tapped[i]! <= 0) { this.asks[i].switchElement = true; this.tapped[i] = 0.45; } } else if (!right) for (const i of this.who()) { const e = mine(i); if (e) this.tap(i, e); }
        }
        return;
      }
      ready = 0;
      for (const i of this.who()) {
        const h = this.hero(i);
        if (!h.vitals.up) continue;
        const other = this.hero(i ? 0 : 1);
        if (this.dodge(i)) continue;
        if (!this.solo && !other.vitals.up && flat(h.position, other.position) > 2.5) { this.walk(i, [other.position.x, other.position.z]); continue; }
        const foe = [...list].sort((a, b) => flat(a.position, h.position) - flat(b.position, h.position))[0];
        if (!foe) { if (flat(h.position, def) > 2) this.walk(i, [def.x, def.z]); continue; }
        const best = [...HERO_ELEMENTS[i]].sort((a, b) => hurts(foe.def.element, b) * ATTACKS[b].damage / ATTACKS[b].rest - hurts(foe.def.element, a) * ATTACKS[a].damage / ATTACKS[a].rest)[0]!;
        this.tap(i, foe.def.armour && !foe.cracked && !i && foe.def.element !== 'earth' ? 'earth' : best);
        const range = ATTACKS[h.element].range, far = flat(foe.position, h.position) - foe.radius, keep = range * (range > 7 ? 0.7 : 0.8);
        if (far > keep) this.walk(i, [foe.position.x, foe.position.z]); else if (far < keep * 0.4) { this.asks[i].x = Math.sign(h.position.x - foe.position.x) * 0.8; this.asks[i].y = -Math.sign(h.position.z - foe.position.z) * 0.8; }
        this.asks[i].attack = far < range;
        this.asks[i].burst = far < 4 && h.cooldown === 0;
      }
    }, limit, `fight ${id}`);
    this.fights.push({ id, seconds: Math.round(this.time - t0), falls: falls() - before });
  }
  readonly fights: { id: string; seconds: number; falls: number }[] = [];
}
