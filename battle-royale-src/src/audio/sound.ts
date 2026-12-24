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
    events.on('shrine', ({ lit, total }) => (lit === total ? [0, 4, 7, 12, 16, 19] : [0, 4, 7, 12]).forEach((n, i) => this.tone(392 * 2 ** (n / 12), 0.5, 392 * 2 ** (n / 12), 0.1, 'triangle', i * 0.11)));
  }

  /** Browsers only allow sound after a press, so this runs on the first one. */
  wake(): void { try { this.ctx ??= new AudioContext(); void this.ctx.resume(); } catch { /* no sound here */ } }

  private tone(from: number, time: number, to: number, volume: number, type: OscillatorType = 'triangle', wait = 0): void {
    if (!this.on || !this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + wait;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + time + 0.02);
  }

  private noise(time: number, volume: number, pitch: number): void {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * time, c.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 2;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 0.7; g.gain.value = volume;
    s.connect(f).connect(g).connect(c.destination); s.start();
  }
}
