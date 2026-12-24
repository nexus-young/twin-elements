import type { Adventure } from '../adventure/adventure';
import type { Hero } from '../characters/hero';
import { ELECTRO_TIME } from '../combat/electro';
import { HERO_ELEMENTS, type ElementId, type Vec3 } from '../core/types';
import type { LooseThings } from '../world/loose';
import { readNote } from './notes';
import type { ShrineProgress } from '../world/shrines';
import type { Packet } from './link';

const short = (n: number) => Math.round(n * 100) / 100;
const numbers = (v: unknown, n: number): number[] | null => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e4) ? v : null);
const count = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);

/** How many of the latest events every message repeats, so that a lost message loses nothing. */
const RECENT = 14;

/** What the game must do after the partner's news. */
export interface News { bursts: number; tapped: boolean; doubleTapped: boolean; electro: boolean }

/**
 * One world on two devices. Each device moves its own hero and shows the other where the partner's device
 * says it is, a little ahead to make up for the journey. Balls and crates belong to whoever is nearer.
 */
export class Duo {
  /** Counted up for each event, so that a lost message never loses the event. */
  private mine = { bursts: 0, taps: 0, pacts: 0 };
  private seen: { id: string; bursts: number; taps: number; pacts: number } | null = null;
  private goal: { p: Vec3; v: Vec3; facing: number; turn: number; age: number; grounded: boolean; gliding: boolean } | null = null;
  private turn = 0;
  /** Changes when the host starts the shrines afresh, so that the guest takes over the host's list. */
  private era = 1 + Math.floor(Math.random() * 1e9);
  private following = 0;
  private heardNotes = 0;

  constructor(private me: Hero, private other: Hero, private loose: LooseThings | null, private shrines: ShrineProgress | null, private host: boolean, private adventure: Adventure | null = null) {}

  burst(): void { this.mine.bursts++; }
  doubleTap(): void { this.mine.taps++; }
  pact(): void { this.mine.pacts++; }
  newEra(): void { this.era++; }

  pack(): Packet {
    const h = this.me, p = h.position, v = h.velocity;
    return {
      p: [p.x, p.y, p.z].map(short), v: [v.x, v.y, v.z].map(short), a: short(h.facing), t: short(h.turn), g: h.grounded ? 1 : 0, l: h.gliding ? 1 : 0,
      e: h.element, q: short(h.charged), b: this.mine.bursts, d: this.mine.taps, k: this.mine.pacts,
      ...(this.shrines && { s: this.shrines.list, y: this.host ? this.era : this.following, i: this.things() }),
      ...(this.adventure && this.level(this.adventure)),
    };
  }

  /** The hero's health, the last things that happened here, and from the host the state of the level. */
  private level(a: Adventure): Packet {
    const v = this.me.vitals, n = a.notes.length, from = Math.max(0, n - RECENT);
    return { h3: [v.health, v.max, short(v.down), short(v.shield)], n: [from, a.notes.slice(from)], ...(this.host && { w3: a.pack() }) };
  }

  private hearLevel(a: Adventure, m: Packet, first: boolean): void {
    const v = this.other.vitals, h = numbers(m.h3, 4), notes = m.n as [number, unknown[]] | undefined;
    if (h) { v.max = Math.max(1, h[1]!); v.health = Math.min(v.max, h[0]!); v.down = Math.max(0, h[2]!); v.shield = Math.max(0, h[3]!); }
    if (!this.host && m.w3 && typeof m.w3 === 'object') a.follow(m.w3 as Record<string, unknown>);
    if (!Array.isArray(notes) || count(notes[0]) === null || !Array.isArray(notes[1])) return;
    const [from, list] = notes, end = from + list.length;
    // What happened before this device came is over.
    if (first || end < this.heardNotes) this.heardNotes = end;
    for (let i = Math.max(from, this.heardNotes); i < end; i++) { const n = readNote(list[i - from]); if (n) a.hear(n, this.other.id); }
    this.heardNotes = Math.max(this.heardNotes, end);
  }

  private nearerToMe(at: Vec3): boolean {
    const a = this.me.position, b = this.other.position;
    return Math.hypot(at.x - a.x, at.z - a.z) < Math.hypot(at.x - b.x, at.z - b.z);
  }

  /** The balls and crates this device looks after: all that move, and one at rest in turn. */
  private things(): number[][] {
    const items = this.loose?.items ?? [];
    this.turn = items.length ? (this.turn + 1) % items.length : 0;
    return items.flatMap(({ body }, n) => {
      const p = body.translation(), r = body.rotation(), v = body.linvel();
      if (!this.nearerToMe(p) || (body.isSleeping() && n !== this.turn)) return [];
      return [[n, p.x, p.y, p.z, r.x, r.y, r.z, r.w, v.x, v.y, v.z].map(short)];
    });
  }

  /** Takes in the partner's latest message. Anything malformed is ignored. */
  hear(id: string, m: Packet): News {
    const news: News = { bursts: 0, tapped: false, doubleTapped: false, electro: false }, o = this.other;
    const p = numbers(m.p, 3), v = numbers(m.v, 3), facing = numbers([m.a, m.t], 2), bursts = count(m.b), taps = count(m.d), pacts = count(m.k);
    if (!p || !v || !facing || bursts === null || taps === null || pacts === null) return news;
    const first = this.seen?.id !== id, was = o.element, left = o.charged;
    this.goal = { p: { x: p[0]!, y: p[1]!, z: p[2]! }, v: { x: v[0]!, y: v[1]!, z: v[2]! }, facing: facing[0]!, turn: Math.max(-1, Math.min(1, facing[1]!)), age: 0, grounded: !!m.g, gliding: !!m.l };
    if (first) o.moveTo(this.goal.p);
    if (m.e !== o.element && (m.e === 'electro' || HERO_ELEMENTS[o.id].includes(m.e as ElementId))) o.become(m.e as ElementId);
    if (m.e === 'electro' && typeof m.q === 'number') o.charged = Math.max(0.2, Math.min(ELECTRO_TIME, m.q || 0));
    if (!first && this.seen) {
      news.bursts = Math.min(2, Math.max(0, bursts - this.seen.bursts));
      news.doubleTapped = taps > this.seen.taps;
      news.electro = pacts > this.seen.pacts;
    }
    // Electro that ran out by itself is not a change made by the player.
    news.tapped = !first && o.element !== was && o.element !== 'electro' && !(was === 'electro' && left < 0.5);
    this.seen = { id, bursts, taps, pacts };
    if (this.adventure) this.hearLevel(this.adventure, m, first);
    this.hearShrines(m);
    if (Array.isArray(m.i)) for (const raw of m.i.slice(0, 40)) this.hearThing(numbers(raw, 11));
    return news;
  }

  private hearShrines(m: Packet): void {
    const { shrines } = this;
    if (!shrines || !Array.isArray(m.s) || !Number.isInteger(m.y)) return;
    const theirs = shrines.all.filter((e) => (m.s as unknown[]).includes(e));
    if (!this.host && m.y !== this.following) { this.following = m.y as number; shrines.replace(theirs); }
    else if (!this.host || m.y === this.era) theirs.forEach((e) => shrines.wake(e, this.other.position));
  }

  private hearThing(t: number[] | null): void {
    const item = t && this.loose?.items[t[0]!];
    if (!t || !item) return;
    const { body } = item, now = body.translation(), to = { x: t[1]!, y: t[2]!, z: t[3]! }, off = Math.hypot(to.x - now.x, to.y - now.y, to.z - now.z);
    if (this.nearerToMe(now) || off < 0.05) return;
    const k = off > 2.5 ? 1 : 0.35;
    body.setTranslation({ x: now.x + (to.x - now.x) * k, y: now.y + (to.y - now.y) * k, z: now.z + (to.z - now.z) * k }, true);
    if (Math.hypot(t[4]!, t[5]!, t[6]!, t[7]!) > 0.5) body.setRotation({ x: t[4]!, y: t[5]!, z: t[6]!, w: t[7]! }, true);
    body.setLinvel({ x: t[8]!, y: t[9]!, z: t[10]! }, true);
  }

  /** Moves the partner's hero for one physics step. */
  step(dt: number, present: boolean): void {
    const g = this.goal, o = this.other;
    if (!g) { o.place(o.position, { x: 0, y: 0, z: 0 }); return; }
    g.age += dt;
    // Guess on from the last news, but not for long: with no news the hero stops.
    const ahead = present ? Math.min(g.age, 0.3) : 0, moving = present && g.age < 0.6, p = o.position;
    const to = { x: g.p.x + g.v.x * ahead, y: g.p.y + (g.grounded ? 0 : g.v.y * Math.min(ahead, 0.12)), z: g.p.z + g.v.z * ahead };
    const gap = Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z), k = gap > 6 ? 1 : 1 - Math.exp(-14 * dt);
    o.place({ x: p.x + (to.x - p.x) * k, y: p.y + (to.y - p.y) * k, z: p.z + (to.z - p.z) * k }, moving ? g.v : { x: 0, y: 0, z: 0 }, k === 1);
    const d = Math.atan2(Math.sin(g.facing - o.facing), Math.cos(g.facing - o.facing));
    o.facing += d * (1 - Math.exp(-13 * dt));
    o.turn = moving ? g.turn : 0;
    o.grounded = g.grounded || !moving; o.gliding = g.gliding && moving;
  }
}
