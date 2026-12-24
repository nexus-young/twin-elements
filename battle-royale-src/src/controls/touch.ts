import { idle, type Intent } from './intent';
import { TapHold } from './tapHold';

const REACH = 46; // how far the stick travels, in pixels
const SWIPE = 0.0062; // camera turn for each pixel

/**
 * The on-screen stick, buttons and camera swipe. Every finger is followed by its own
 * pointer id, so all of them can be used at once.
 */
export class Touch {
  readonly burst = new TapHold();
  private stick: { id: number; x: number; y: number } | null = null;
  private swipes = new Map<number, { x: number; y: number }>();
  private held = new Map<string, Set<number>>([['jump', new Set()], ['burst', new Set()], ['attack', new Set()]]);
  private fresh = new Set<string>();
  private turn = { yaw: 0, pitch: 0 };
  private sprinting = false;
  private knob: HTMLElement;
  private sprintButton: HTMLElement;

  constructor(private pad: HTMLElement, private stickBox: HTMLElement, buttons: Record<'jump' | 'attack' | 'burst' | 'switch' | 'hero' | 'sprint', HTMLElement>, surface: HTMLElement, onHero: () => void) {
    this.knob = stickBox.querySelector('.knob')!;
    this.sprintButton = buttons.sprint;
    const grab = (el: HTMLElement, e: PointerEvent) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* the finger may already be up */ } };
    const release = (el: HTMLElement, done: (e: PointerEvent) => void) => { for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, done); };

    stickBox.addEventListener('pointerdown', (e) => { if (this.stick) return; grab(stickBox, e); this.stick = { id: e.pointerId, x: 0, y: 0 }; this.moveStick(e); });
    stickBox.addEventListener('pointermove', (e) => { if (this.stick?.id === e.pointerId) this.moveStick(e); });
    release(stickBox, (e) => { if (this.stick?.id === e.pointerId) { this.stick = null; this.knob.style.transform = ''; } });

    for (const [name, el] of Object.entries(buttons)) {
      el.addEventListener('pointerdown', (e) => { grab(el, e); el.classList.add('down'); if (name === 'hero') onHero(); this.fresh.add(name); this.held.get(name)?.add(e.pointerId); });
      release(el, (e) => { this.held.get(name)?.delete(e.pointerId); if (!this.held.get(name)?.size) el.classList.remove('down'); });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    surface.addEventListener('pointerdown', (e) => { if (this.pad.hidden) return; grab(surface, e); this.swipes.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    surface.addEventListener('pointermove', (e) => {
      const s = this.swipes.get(e.pointerId);
      if (!s) return;
      this.turn.yaw -= (e.clientX - s.x) * SWIPE; this.turn.pitch += (e.clientY - s.y) * SWIPE * 0.8;
      s.x = e.clientX; s.y = e.clientY;
    });
    release(surface, (e) => this.swipes.delete(e.pointerId));
  }

  private moveStick(e: PointerEvent): void {
    const box = this.stickBox.getBoundingClientRect();
    let x = (e.clientX - box.left - box.width / 2) / REACH, y = (e.clientY - box.top - box.height / 2) / REACH;
    const long = Math.hypot(x, y);
    if (long > 1) { x /= long; y /= long; }
    this.knob.style.transform = `translate(${x * REACH}px, ${y * REACH}px)`;
    const dead = Math.hypot(x, y) < 0.14 ? 0 : 1;
    this.stick!.x = x * dead; this.stick!.y = -y * dead;
  }

  read(dt: number): Intent {
    const out = idle();
    if (this.stick) { out.x = this.stick.x; out.y = this.stick.y; }
    out.jumpPressed = this.fresh.has('jump');
    out.jumpHeld = this.held.get('jump')!.size > 0 || out.jumpPressed;
    out.attack = this.held.get('attack')!.size > 0 || this.fresh.has('attack');
    out.switchElement = this.fresh.has('switch');
    out.burst = this.burst.step(this.held.get('burst')!.size > 0, dt) === 'hold';
    // One tap sprints until the stick is let go, which leaves the thumb free to jump and look around.
    if (this.fresh.has('sprint')) this.sprinting = !this.sprinting;
    if (!out.x && !out.y) this.sprinting = false;
    out.sprint = this.sprinting;
    if (this.sprintButton.ariaPressed !== String(this.sprinting)) this.sprintButton.ariaPressed = String(this.sprinting);
    this.fresh.clear();
    return out;
  }

  /** The camera turn swiped since the last call. */
  takeTurn(): { yaw: number; pitch: number } { const t = this.turn; this.turn = { yaw: 0, pitch: 0 }; return t; }

  clear(): void { this.stick = null; this.swipes.clear(); this.held.forEach((s) => s.clear()); this.fresh.clear(); this.burst.cancel(); this.sprinting = false; this.sprintButton.ariaPressed = 'false'; this.knob.style.transform = ''; }
}

/** Dragging with the mouse turns the camera of the half it started in. */
export function mouseLook(surface: HTMLElement, onTurn: (side: 0 | 1, yaw: number, pitch: number) => void): void {
  let side: 0 | 1 | null = null;
  surface.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; side = e.clientX < innerWidth / 2 ? 0 : 1; surface.setPointerCapture(e.pointerId); });
  surface.addEventListener('pointermove', (e) => { if (side !== null && e.pointerType === 'mouse') onTurn(side, -e.movementX * 0.005, e.movementY * 0.004); });
  for (const n of ['pointerup', 'pointercancel'] as const) surface.addEventListener(n, () => { side = null; });
}
