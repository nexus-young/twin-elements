import type { ReactionId } from '../combat/reactions';
import type { EventBus } from '../core/events';
import type { ElementId } from '../core/types';

const NOTE: Record<ElementId, number> = { fire: 330, earth: 165, dendro: 262, electro: 440, water: 494, air: 659, cryo: 880 };

/** Small sounds made on the spot, so there is nothing to download. */
export class Sound {
  private ctx: AudioContext | null = null;

  constructor(events: EventBus, public on: boolean) {
    events.on('jump', () => this.tone(280, 0.14, 440, 0.06));
    events.on('land', () => this.tone(110, 0.1, 70, 0.07, 'sine'));
    events.on('switch', ({ element }) => { this.tone(NOTE[element], 0.12, NOTE[element] * 1.2, 0.09); this.tone(NOTE[element] * 1.5, 0.22, NOTE[element] * 1.5, 0.08, 'triangle', 0.08); });
    events.on('burst', ({ element }) => { this.noise(0.5, 0.2, NOTE[element] * 3); this.tone(NOTE[element] / 2, 0.5, NOTE[element] / 5, 0.16, 'sine'); });
    events.on('fell', () => this.tone(420, 0.35, 120, 0.1, 'sine'));
    // ---------- Levels ----------
    events.on('attack', ({ element, big }) => { this.noise(big ? 0.22 : 0.12, big ? 0.2 : 0.11, NOTE[element] * 4); this.tone(NOTE[element] * 1.3, big ? 0.2 : 0.1, NOTE[element] * 0.7, big ? 0.09 : 0.05); });
    events.on('monsterHurt', ({ weak, boss }) => { this.tone(weak ? 320 : 190, 0.09, 80, weak ? 0.15 : 0.1, 'square'); if (boss) this.tone(90, 0.12, 50, 0.1, 'sine'); });
    events.on('monsterDefeated', ({ boss }) => { if (boss) { this.noise(1.4, 0.35, 180); this.chime([0, 4, 7, 12, 16, 19, 24], 0.13, 0.5); } else { this.noise(0.2, 0.13, 900); this.chime([7, 12, 16], 0.06); } });
    events.on('hurt', () => { this.tone(300, 0.2, 90, 0.17, 'sawtooth'); this.noise(0.14, 0.15, 400); });
    events.on('blocked', () => this.tone(980, 0.25, 760, 0.1, 'triangle'));
    events.on('felled', () => { this.tone(440, 0.7, 70, 0.17); });
    events.on('rose', () => this.chime([0, 7, 12], 0.08));
    events.on('healed', () => this.chime([4, 9, 16], 0.09, 0.4, 0.07));
    events.on('danger', ({ danger: d }) => { if (d.warn > 0) this.tone(520, Math.min(0.35, d.warn), 700, 0.045, 'triangle'); else this.tone(600, 0.16, 260, 0.05); });
    events.on('reaction', ({ id }) => this.react(id));
    events.on('bossShield', ({ needs }) => { if (needs) { this.tone(140, 0.8, 420, 0.13, 'sawtooth'); this.tone(560, 0.6, 840, 0.07, 'triangle', 0.15); } else { this.noise(0.6, 0.3, 1800); this.chime([12, 7, 4, 0], 0.07, 0.3); } });
    events.on('part', ({ part }) => {
      const { def, on } = part;
      if (def.kind === 'plate') this.tone(on ? 260 : 210, 0.1, on ? 330 : 160, 0.1);
      else if (def.kind === 'chest' && on) this.chime([0, 4, 7, 11, 14], 0.07, 0.4);
      else if (def.kind === 'camp' && on) { this.noise(0.6, 0.12, 700); this.chime([0, 7], 0.12); }
      else if (def.kind === 'crystal' || def.kind === 'coil' || def.kind === 'torch') { if (on) this.chime([7, 14], 0.08); else this.tone(500, 0.3, 240, 0.06); }
      else if (def.kind === 'block' && on) this.noise(0.45, 0.24, 500);
      else if (def.kind === 'door' || def.kind === 'bridge' || def.kind === 'lift' || def.kind === 'sprout') { this.noise(0.7, 0.12, on ? 220 : 160); this.tone(on ? 110 : 160, 0.6, on ? 165 : 90, 0.09, 'triangle'); }
    });
    events.on('found', () => this.chime([12, 16, 19, 24], 0.06, 0.3, 0.08));
    events.on('fight', ({ boss, wave }) => { if (boss) { this.tone(82, 1.2, 62, 0.2, 'sawtooth'); this.tone(123, 1.2, 93, 0.13, 'sawtooth', 0.1); } else if (!wave) this.tone(196, 0.35, 147, 0.12, 'triangle'); });
    events.on('fightWon', ({ boss }) => { if (!boss) this.chime([0, 4, 7, 12], 0.09); });
    events.on('objective', ({ text }) => { if (text) this.chime([7, 12], 0.14, 0.35, 0.06); });
    events.on('won', () => this.chime([0, 4, 7, 12, 7, 12, 16, 19, 24], 0.15, 0.6, 0.12));
    events.on('mended', () => this.tone(740, 0.12, 880, 0.02, 'sine'));
    events.on('heart', () => { this.tone(330, 0.25, 260, 0.13); this.tone(247, 0.4, 165, 0.13, 'triangle', 0.2); });
    events.on('lost', () => this.chime([12, 8, 5, 0], 0.18, 0.5));
    // ---------- The pillar challenge ----------
    events.on('shrine', () => this.chime([0, 4, 7, 12], 0.09, 0.45));
    events.on('pillar', ({ element }) => { this.noise(0.4, 0.06, 260); this.tone(NOTE[element], 0.3, NOTE[element] * 1.5, 0.05, 'sine'); });
    events.on('slimes', () => { this.tone(196, 0.35, 147, 0.13); this.tone(147, 0.5, 98, 0.13, 'triangle', 0.25); });
    events.on('tick', () => this.tone(880, 0.07, 880, 0.08, 'sine'));
    events.on('runOver', ({ why }) => this.chime(why === 'time' ? [0, 4, 7, 12, 16, 19] : [12, 8, 5, 0], 0.13, 0.5));
  }

  /** Browsers only allow sound after a press, so this runs on the first one. */
  wake(): void { try { this.ctx ??= new AudioContext(); void this.ctx.resume(); } catch { /* no sound here */ } }

  private last = new Map<string, number>();
  /** Notes one after another, in half steps above G. */
  private chime(notes: number[], gap = 0.1, long = 0.3, volume = 0.09): void { notes.forEach((n, i) => this.tone(392 * 2 ** (n / 12), long, 392 * 2 ** (n / 12), volume, 'triangle', i * gap)); }

  /** Each reaction has a sound of its own. */
  private react(id: ReactionId): void {
    const t = (...a: Parameters<Sound['tone']>) => this.tone(...a);
    if (id === 'Vaporize') { this.noise(0.8, 0.28, 3400); t(220, 0.5, 880, 0.12, 'sine'); }
    else if (id === 'Swirl') { this.noise(0.9, 0.2, 1200); t(330, 0.3, 660, 0.09); t(440, 0.3, 880, 0.09, 'triangle', 0.14); t(550, 0.4, 1100, 0.08, 'triangle', 0.28); }
    else if (id === 'Crystallize') [0, 5, 9, 14].forEach((n, i) => t(784 * 2 ** (n / 12), 0.5, 784 * 2 ** (n / 12), 0.08, 'sine', i * 0.05));
    else if (id === 'Melt') { t(1200, 0.5, 200, 0.12, 'sine'); this.noise(0.5, 0.2, 2200); }
    else if (id === 'Bloom') [0, 4, 7, 9].forEach((n, i) => t(330 * 2 ** (n / 12), 0.35, 350 * 2 ** (n / 12), 0.1, 'sine', i * 0.07));
    else if (id === 'Overloaded') { this.noise(0.9, 0.45, 140); t(130, 0.7, 32, 0.28, 'sine'); }
    else { [0, 0.07, 0.15, 0.24].forEach((w) => t(1400, 0.06, 300, 0.09, 'sawtooth', w)); this.noise(0.4, 0.18, 5000); }
  }

  private tone(from: number, time: number, to: number, volume: number, type: OscillatorType = 'triangle', wait = 0): void {
    if (!this.on || !this.ctx || this.crowded(`${type}${from}${wait}`)) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + wait;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + time + 0.02);
  }

  /** The same sound many times at once would only be louder, so it plays once. */
  private crowded(what: string): boolean { const now = this.ctx!.currentTime, near = now - (this.last.get(what) ?? -1) < 0.045; if (!near) this.last.set(what, now); return near; }

  private noise(time: number, volume: number, pitch: number): void {
    if (!this.on || !this.ctx || this.crowded(`noise${pitch}`)) return;
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * time, c.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 2;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 0.7; g.gain.value = volume;
    s.connect(f).connect(g).connect(c.destination); s.start();
  }
}
