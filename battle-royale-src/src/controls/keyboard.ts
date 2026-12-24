import type { HeroId } from '../core/types';
import type { Action, Bindings } from './actions';
import { idle, type Intent } from './intent';
import { TapHold } from './tapHold';

/** Long enough for a full jump, short enough to stay a tap. */
const PULSE = 0.3;
/** How long forward is held before the hero sprints. */
export const SPRINT_AFTER = 0.8;

/**
 * Both players' keys. Keys are read by their place on the keyboard, so Shift or
 * another layout doesn't change them.
 */
export class Keyboard {
  private down = new Set<string>();
  /** Keys pressed since the last step, so that a very quick press is never missed. */
  private pressed = new Set<string>();
  /** Keys that can't be held, with how much longer they count as down. */
  private pulses = new Map<string, number>();
  readonly element = [new TapHold(), new TapHold()] as const;
  private forward = [0, 0];
  enabled = false;

  constructor(public bindings: Bindings) {}

  attach(target: Window): () => void {
    const onDown = (e: KeyboardEvent) => {
      if (!this.enabled || e.metaKey || !this.uses(e.code)) return;
      e.preventDefault(); // stops / opening quick find and the arrows scrolling
      if (!e.repeat) this.press(e.code);
    };
    const onUp = (e: KeyboardEvent) => {
      if (!this.enabled) return;
      // Windows browsers report PrtSc only when it is let go, so that counts as a short press.
      if (e.code === 'PrintScreen' && this.uses(e.code) && !this.down.has(e.code)) { this.press(e.code); this.pulses.set(e.code, PULSE); }
      else this.release(e.code);
    };
    const onBlur = () => this.clear();
    target.addEventListener('keydown', onDown);
    target.addEventListener('keyup', onUp);
    target.addEventListener('blur', onBlur);
    return () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    };
  }

  press(code: string): void { this.down.add(code); this.pressed.add(code); }
  release(code: string): void { this.down.delete(code); }

  clear(): void {
    this.down.clear();
    this.pressed.clear();
    this.pulses.clear();
    this.forward = [0, 0];
    this.element.forEach((t) => t.cancel());
  }

  private uses(code: string): boolean {
    return this.bindings.some((hero) => Object.values(hero).some((codes) => codes.includes(code)));
  }

  /** Reads both heroes for one physics step, then forgets the quick presses. */
  read(dt: number): [Intent, Intent] {
    const out: [Intent, Intent] = [this.readHero(0, dt), this.readHero(1, dt)];
    this.pressed.clear();
    for (const [code, left] of this.pulses) {
      if (left > dt) this.pulses.set(code, left - dt);
      else { this.pulses.delete(code); this.release(code); }
    }
    return out;
  }

  private readHero(i: HeroId, dt: number): Intent {
    const keys = this.bindings[i], out = idle();
    const fresh = (a: Action) => keys[a].some((c) => this.pressed.has(c));
    const held = (a: Action) => fresh(a) || keys[a].some((c) => this.down.has(c));
    out.x = +held('right') - +held('left');
    out.y = +held('forward') - +held('back');
    const long = Math.hypot(out.x, out.y);
    if (long > 1) { out.x /= long; out.y /= long; }
    this.forward[i] = held('forward') ? this.forward[i]! + dt : 0;
    out.sprint = this.forward[i]! >= SPRINT_AFTER;
    out.look = +held('lookRight') - +held('lookLeft');
    out.jumpPressed = fresh('jump');
    out.jumpHeld = held('jump');
    out.attack = held('attack');
    const result = this.element[i].step(held('element'), dt);
    out.switchElement = result === 'tap';
    out.burst = result === 'hold';
    return out;
  }
}
