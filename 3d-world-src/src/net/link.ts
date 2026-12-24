/**
 * A line between two devices, the same way the 2D game does it. Two routes run side by side and whichever
 * message arrives first counts: a direct line (fast, but many phone networks block it) and a public message
 * relay (works on any network). Each device keeps one state current on the other; nothing is ever queued.
 */
export type Packet = Record<string, unknown>;
export interface Link {
  readonly me: string;
  readonly up: boolean;
  peers(): { id: string; s: Packet }[];
  /** Seconds since the last message from a device. */
  silence(id: string | null): number;
  /** The other device says that it can't hear this one, although this one may hear it well. */
  unheard: boolean;
  send(state: Packet): void;
  open(code: string, host: boolean): void;
  wake(away: number): void;
  close(): void;
}

// The automatic tests put stand-ins here.
interface Hooks { RELAYS?: string[]; PEERJS_URL?: string; PEER_OPTIONS?: object }
const hooks = () => window as unknown as Hooks;
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const NAME = 'twin-elements-3d';

/** The few parts of MQTT 3.1.1 that the game needs: connect, listen to one topic, send to another. */
class Relay {
  up = false;
  wait = 1000;
  private ws: WebSocket | null = null;
  private at = 0;
  private again = 0;
  private beat: number;

  constructor(private url: string, private hear: string, private out: string, private got: (m: unknown) => void, private ready: () => void) {
    this.start();
    this.beat = window.setInterval(() => { if (this.up && performance.now() - this.at > 8000) this.start(); else if (this.up) this.raw([0xc0, 0]); }, 2500);
  }

  private raw(bytes: number[]): void { try { if (this.ws?.readyState === 1) this.ws.send(new Uint8Array(bytes)); } catch { /* the line is closing */ } }
  private static str(t: string): number[] { const b = [...new TextEncoder().encode(t)]; return [b.length >> 8, b.length & 255, ...b]; }
  private static packet(type: number, body: number[]): number[] {
    let n = body.length;
    const head = [type];
    do { head.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
    return [...head, ...body];
  }

  start(): void {
    clearTimeout(this.again);
    this.up = false;
    const old = this.ws;
    this.ws = null;
    try { old?.close(); } catch { /* already closed */ }
    let ws: WebSocket;
    try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer';
    let buf: number[] = [];
    const id = 'te' + Math.random().toString(36).slice(2, 14), { str, packet } = Relay;
    const retry = () => { if (this.ws !== ws) return; this.up = false; this.again = window.setTimeout(() => this.start(), this.wait); this.wait = Math.min(6000, this.wait * 2); };
    const slow = setTimeout(() => { if (this.ws === ws && !this.up) { retry(); this.ws = null; ws.close(); } }, 8000);
    ws.onopen = () => this.raw(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str(id)]));
    ws.onclose = () => { clearTimeout(slow); retry(); };
    ws.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (this.ws !== ws) return;
      this.at = performance.now();
      buf.push(...new Uint8Array(data));
      for (;;) {
        let n = 0, k = 1, shift = 0;
        for (; ; k++) { if (k >= buf.length) return; n |= (buf[k]! & 127) << shift; shift += 7; if (buf[k]! < 128) break; }
        if (buf.length <= k + n) return;
        const type = buf[0]! >> 4, body = buf.slice(k + 1, k + 1 + n);
        buf = buf.slice(k + 1 + n);
        if (type === 2) { if (body[1]) return ws.close(); this.raw(packet(0x82, [0, 1, ...str(this.hear), 0])); }
        else if (type === 9) { this.up = true; this.wait = 1000; this.ready(); }
        else if (type === 3) { try { this.got(JSON.parse(new TextDecoder().decode(new Uint8Array(body.slice(2 + ((body[0]! << 8) | body[1]!)))))); } catch { /* not ours */ } }
      }
    };
  }

  send(text: string): void { if (this.up) this.raw(Relay.packet(0x30, [...Relay.str(this.out), ...new TextEncoder().encode(text)])); }
  close(): void { clearInterval(this.beat); clearTimeout(this.again); const w = this.ws; this.ws = null; this.up = false; try { w?.close(); } catch { /* already closed */ } }
}

// The little of PeerJS that is used here.
interface Conn { open: boolean; dataChannel?: { bufferedAmount: number }; send(m: unknown): void; on(name: string, f: (m: never) => void): void; close(): void }
interface PeerLine { open: boolean; destroyed: boolean; disconnected: boolean; connect(id: string, o: object): Conn; reconnect(): void; destroy(): void; on(name: string, f: (x: never) => void): void }

export class DirectLink implements Link {
  /** A fresh name each time the page loads. */
  readonly me = Math.random().toString(36).slice(2, 12);
  unheard = false;
  private all = new Map<string, { s: Packet; at: number }>();
  private relays: Relay[] = [];
  private peer: PeerLine | null = null;
  private conn: Conn | null = null;
  private trying: Conn | null = null;
  private lib: Promise<void> | null = null;
  private want: [string, boolean] | null = null;
  private state: Packet | null = null;
  private z = 0;
  private wired = -1e9;
  private sent = -1e9;
  private timer = 0;
  private redial = 0;

  constructor(private changed: () => void) {}

  get up(): boolean { return this.relays.some((r) => r.up) || !!this.peer?.open; }

  peers(): { id: string; s: Packet }[] {
    const now = performance.now();
    return [...this.all].filter(([, e]) => now - e.at < 6000).map(([id, e]) => ({ id, s: e.s }));
  }

  silence(id: string | null): number { const e = id ? this.all.get(id) : undefined; return e ? (performance.now() - e.at) / 1000 : Infinity; }

  private got(raw: unknown, wire = false): void {
    const m = raw as Packet | null;
    if (!m || typeof m !== 'object' || typeof m.f !== 'string' || m.f === this.me || !Number.isFinite(m.z)) return;
    if (wire) this.wired = performance.now();
    const e = this.all.get(m.f);
    if (e && (m.z as number) <= (e.s.z as number)) return;
    this.all.set(m.f, { s: m, at: performance.now() });
    this.changed();
  }

  send(s: Packet): void {
    this.z = Math.max(this.z + 1, Date.now());
    this.state = { ...s, f: this.me, z: this.z };
    // Only the newest state matters, so nothing more goes into a line that is jammed.
    if (this.conn?.open && (this.conn.dataChannel?.bufferedAmount ?? 0) < 30000) try { this.conn.send(this.state); } catch { /* the line is closing */ }
    // The relay carries everything when there is no direct line, and just a sign of life when there is.
    const gap = performance.now() - this.wired < 1500 && !this.unheard ? 1000 : 100, left = gap - (performance.now() - this.sent);
    if (left <= 0) this.flush();
    else if (!this.timer) this.timer = window.setTimeout(() => this.flush(), left);
  }

  private flush(): void {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.state) return;
    this.sent = performance.now();
    const text = JSON.stringify(this.state);
    for (const r of this.relays) r.send(text);
  }

  open(code: string, host: boolean): void {
    this.close();
    this.want = [code, host];
    const [mine, theirs] = host ? ['h', 'g'] : ['g', 'h'], topic = `${NAME}/${code}/`;
    this.relays = (hooks().RELAYS ?? RELAYS).map((u) => new Relay(u, topic + mine, topic + theirs, (m) => this.got(m), () => this.flush()));
    void this.wire(code, host);
  }

  /** The direct line, set up through the public PeerJS service. */
  private async wire(code: string, host: boolean): Promise<void> {
    clearInterval(this.redial);
    const old = this.peer, want = this.want;
    this.peer = this.conn = null;
    old?.destroy();
    try {
      await (this.lib ??= new Promise<void>((ok, no) => {
        const s = document.createElement('script');
        s.src = hooks().PEERJS_URL ?? '../peerjs.min.js';
        s.onload = () => ok();
        s.onerror = () => { this.lib = null; no(new Error('no direct line')); };
        document.head.append(s);
      }));
    } catch { return; }
    if (this.want !== want || this.peer) return;
    const id = `${NAME}-${code}`, Peer = (window as unknown as { Peer: new (...a: unknown[]) => PeerLine }).Peer, options = hooks().PEER_OPTIONS;
    let line: PeerLine;
    try { line = this.peer = host ? new Peer(id, options) : new Peer(options); } catch { return; }
    const hook = (c: Conn) => {
      c.on('open', () => { times = 0; this.conn = c; if (this.state) c.send(this.state); });
      c.on('data', (m: never) => { this.conn = c; this.got(m, true); });
      c.on('close', () => { if (this.conn === c) this.conn = null; });
    };
    let tried = -1e9, times = 0, known = false;
    // A line that has worked before is worth more tries.
    const often = () => (times < 6 ? 8000 : 25000);
    const dial = () => {
      const now = performance.now();
      if (host || (now - this.wired < 3000 && !this.unheard) || now - tried < often()) return;
      times++; tried = now;
      this.trying?.close();
      hook((this.trying = line.connect(id, { serialization: 'json' })));
    };
    // Phones cut the line whenever the page goes to the background, so keep checking that it is up.
    const check = () => {
      if (this.peer !== line || document.hidden) return;
      if (line.destroyed) void this.wire(code, host);
      else if (line.disconnected) { if (known) line.reconnect(); else void this.wire(code, host); }
      else if (line.open) dial();
    };
    line.on('open', () => { known = true; dial(); });
    line.on('connection', hook);
    line.on('error', (e: never) => { if (this.peer === line && (e as { type?: string }).type === 'peer-unavailable') tried = performance.now() - often() + 3000; });
    this.redial = window.setInterval(check, 2500);
  }

  /** Back from another app, such as after sending the link: old lines may look open but be dead. */
  wake(away: number): void {
    if (!this.want || away < 1500) return;
    for (const r of this.relays) { r.wait = 1000; r.start(); }
    if (performance.now() - this.wired > 3000) void this.wire(...this.want);
  }

  close(): void {
    clearInterval(this.redial);
    clearTimeout(this.timer);
    this.timer = 0;
    const p = this.peer;
    this.peer = this.conn = null;
    p?.destroy();
    for (const r of this.relays) r.close();
    this.relays = [];
    this.want = null;
    this.all.clear();
    this.state = null;
    this.wired = -1e9;
    this.unheard = false;
  }
}
