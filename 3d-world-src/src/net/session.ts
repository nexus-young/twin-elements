import type { HeroId } from '../core/types';
import type { Link, Packet } from './link';

/** Kept for this tab only, so that a reload goes back to the same game. */
export interface Seat { code: string; host: boolean; hero: HeroId; going: boolean }
export type Trouble = 'none' | 'full' | null;

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newCode = (): string => [...crypto.getRandomValues(new Uint8Array(5))].map((x) => LETTERS[x % LETTERS.length]).join('');
/** Finds a game code in whatever was typed or pasted, such as a whole link. */
export const readCode = (text: string): string | null => (/join-([a-z0-9]{5})\b/i.exec(text)?.[1] ?? /^\s*([a-z0-9]{5})\s*$/i.exec(text)?.[1])?.toLowerCase() ?? null;

/** Who is in the game, and which hero each device plays. Player 1 hosts: they choose a hero and start. */
export class Session {
  code: string | null = null;
  host = false;
  /** This device's hero. */
  hero: HeroId = 0;
  going = false;
  mate: Packet | null = null;
  mateId: string | null = null;
  trouble: Trouble = null;
  /** The one guest a host plays with. */
  private guest: string | null = null;

  constructor(private link: Link, private changed: (seat: Seat | null) => void) {}

  get seat(): Seat | null { return this.code ? { code: this.code, host: this.host, hero: this.hero, going: this.going } : null; }

  sit(seat: Seat): void {
    Object.assign(this, seat, { mate: null, mateId: null, guest: null, trouble: null });
    this.link.open(seat.code, seat.host);
    this.changed(this.seat);
    this.send();
  }

  leave(): void {
    if (!this.code) return;
    this.link.send({}); // tells the other device at once
    this.link.close();
    Object.assign(this, { code: null, going: false, mate: null, mateId: null, guest: null, trouble: null });
    this.changed(null);
  }

  pick(hero: HeroId): void { if (!this.host || this.going) return; this.hero = hero; this.changed(this.seat); this.send(); }
  start(): void { if (!this.host || !this.mate || this.going) return; this.going = true; this.changed(this.seat); this.send(); }

  /** Sends who this is, together with the state of the game. */
  send(game: Packet = {}): void {
    if (this.code) this.link.send({ ...game, c: this.code, h: this.host ? 1 : 0, w: this.guest, r: this.hero, go: this.going ? 1 : 0 });
  }

  /** Looks at who can be heard now. Call it on every message, and now and then to notice silence. */
  update(): void {
    if (!this.code) return;
    const here = this.link.peers().filter((p) => p.s.c === this.code && !!p.s.h !== this.host);
    let mate: (typeof here)[number] | undefined, trouble: Trouble = null;
    if (this.host) {
      mate = here.find((p) => p.id === this.guest) ?? here[0];
      if (mate && mate.id !== this.guest) { this.guest = mate.id; this.send(); }
    } else {
      mate = here.find((p) => p.s.w === this.link.me);
      if (!mate) trouble = here.length && here.every((p) => p.s.w) ? 'full' : here.length ? null : 'none';
    }
    const before = `${this.mateId} ${this.trouble} ${this.hero} ${this.going}`;
    this.mate = mate?.s ?? null; this.mateId = mate?.id ?? null; this.trouble = trouble;
    if (mate && !this.host) {
      if (mate.s.r === 0 || mate.s.r === 1) this.hero = mate.s.r ? 0 : 1; // the hero Player 1 left over
      if (mate.s.go) this.going = true;
    }
    if (before !== `${this.mateId} ${this.trouble} ${this.hero} ${this.going}`) this.changed(this.seat);
  }
}
