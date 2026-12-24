import type RAPIER from '@dimforge/rapier3d-compat';
import type { Intent } from '../controls/intent';
import { BURST_COOLDOWN, type Combat } from '../combat/combat';
import { ELECTRO_TIME } from '../combat/electro';
import { ELEMENTS } from '../combat/elements';
import type { EventBus } from '../core/events';
import { HERO_ELEMENTS, type ElementId, type HeroId, type Vec3 } from '../core/types';
import { GRAVITY, GROUPS, type Physics } from '../world/physics';
import type { Ground, Liquid } from '../world/ground';
import { Vitals } from '../combat/vitals';

const HALF = 0.42, RADIUS = 0.36, SKIN = 0.02;
/** From the middle of the capsule down to the soles. */
export const FEET = HALF + RADIUS + SKIN;
const COYOTE = 0.1, BUFFER = 0.12, SINK_TIME = 0.35;
/** How much faster a sprint is. */
export const SPRINT = 1.5;

/** Moves one hero through the world. It has no idea how the hero looks. */
export class Hero {
  readonly velocity = { x: 0, y: 0, z: 0 };
  /** The soles of the feet, now and one step ago. */
  readonly position: Vec3;
  readonly before: Vec3;
  /** Where the hero returns to after a fall. */
  readonly safe: Vec3;
  facing = Math.PI;
  turn = 0;
  grounded = false;
  gliding = false;
  cooldown = 0;
  /** Seconds of Electro left, or 0. */
  charged = 0;
  readonly vitals = new Vitals();
  /** Seconds a burst rests. Levels make it longer, since bursts are strong there. */
  burstRest = BURST_COOLDOWN;
  burstPower = 1;
  /** Moves with the platform underfoot. Set by the level before each step. */
  carried: Vec3 | null = null;
  /** Colliders this hero walks through, such as vines for Dendro. */
  passes: ReadonlySet<number> | null = null;
  /** Called instead of going back to safe ground, when falling costs something. */
  onFall: ((into: Liquid) => void) | null = null;
  /** Seconds during which walking doesn't turn the hero, so that attacks look where they land. */
  steady = 0;
  /** Seconds without control, after a blow. */
  stunned = 0;
  private elementAt = 0;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private mover: RAPIER.KinematicCharacterController;
  private sinceGround = 9;
  private sinceJump = 9;
  private jumping = false;
  private sinking = 0;
  private safeTimer = 0;
  private launched = false;
  /** Off while standing somewhere that won't last, such as thin ice. */
  sureFooted = true;

  constructor(readonly id: HeroId, start: Vec3, private ground: Ground, physics: Physics, private combat: Combat, private events: EventBus) {
    this.position = { ...start }; this.before = { ...start }; this.safe = { ...start };
    const { RAPIER, world } = physics;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y + FEET, start.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(GROUPS.hero), this.body);
    this.mover = world.createCharacterController(SKIN);
    this.mover.enableAutostep(0.38, 0.15, false);
    this.mover.enableSnapToGround(0.35);
    this.mover.setMaxSlopeClimbAngle(0.87);
    this.mover.setMinSlopeSlideAngle(0.95);
    this.mover.setApplyImpulsesToDynamicBodies(true);
    this.mover.setCharacterMass(3);
  }

  get element(): ElementId { return this.charged > 0 ? 'electro' : this.ownElement; }
  /** The hero's own form, which Electro covers for a while. */
  get ownElement(): ElementId { return HERO_ELEMENTS[this.id][this.elementAt]!; }
  get speed(): number { return Math.hypot(this.velocity.x, this.velocity.z); }

  setElement(e: ElementId): void {
    this.charged = e === 'electro' ? ELECTRO_TIME : 0;
    if (!this.charged) this.elementAt = Math.max(0, HERO_ELEMENTS[this.id].indexOf(e));
  }

  /** Changes form and lets everyone know. */
  become(e: ElementId): void { this.setElement(e); this.events.emit('switch', { hero: this.id, element: this.element, at: { ...this.position } }); }

  step(intent: Intent, cameraYaw: number, dt: number): void {
    Object.assign(this.before, this.position);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const forms = HERO_ELEMENTS[this.id];
    if (this.charged > 0) {
      this.charged = Math.max(0, this.charged - dt);
      if (intent.switchElement || !this.charged) this.become(this.ownElement); // a tap ends Electro early
    } else if (intent.switchElement) this.become(forms[(this.elementAt + 1) % forms.length]!);
    if (intent.burst && this.cooldown === 0) {
      this.cooldown = this.burstRest;
      this.burst();
    }

    const stats = ELEMENTS[this.element], v = this.velocity;
    // The stick is read from where this hero's own camera looks.
    const sin = Math.sin(cameraYaw), cos = Math.cos(cameraYaw);
    this.stunned = Math.max(0, this.stunned - dt); this.steady = Math.max(0, this.steady - dt);
    const free = this.stunned ? 0 : 1, wx = (intent.x * cos - intent.y * sin) * free, wz = (-intent.x * sin - intent.y * cos) * free;
    const grip = this.stunned ? 1.5 : this.grounded ? 14 : 5, k = 1 - Math.exp(-grip * dt), pace = stats.speed * (this.sinking > 0 ? 0.35 : intent.sprint ? SPRINT : 1);
    v.x += (wx * pace - v.x) * k;
    v.z += (wz * pace - v.z) * k;
    const pushing = Math.hypot(wx, wz) > 0.05;
    if (pushing && !this.steady) {
      let d = Math.atan2(wx, wz) - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const step = d * (1 - Math.exp(-13 * dt));
      this.facing += step;
      this.turn += (Math.max(-1, Math.min(1, d * 1.4)) - this.turn) * 0.2;
    } else this.turn *= 0.85;

    this.sinceGround = this.grounded ? 0 : this.sinceGround + dt;
    this.sinceJump = intent.jumpPressed ? 0 : this.sinceJump + dt;
    if (this.sinceJump < BUFFER && this.sinceGround < COYOTE && !this.jumping) {
      v.y = stats.jump; this.jumping = true; this.sinceJump = 9;
      this.events.emit('jump', { hero: this.id, at: { ...this.position } });
    }
    // A short press makes a lower jump.
    if (this.jumping && !this.launched && v.y > 3.5 && !intent.jumpHeld) v.y -= 34 * dt;
    v.y = Math.max(-26, v.y + GRAVITY * dt);
    this.gliding = !!stats.glide && intent.jumpHeld && v.y < 0 && !this.grounded;
    if (this.gliding) v.y = Math.max(v.y, stats.glide!);
    if (this.grounded && !this.jumping) v.y = Math.min(v.y, -1.5);

    const { passes, carried } = this, through = passes && this.element === 'dendro' ? (c: RAPIER.Collider) => !passes.has(c.handle) : undefined;
    this.mover.computeColliderMovement(this.collider, { x: v.x * dt, y: v.y * dt, z: v.z * dt }, undefined, GROUPS.hero, through);
    const m = this.mover.computedMovement(), was = this.grounded, falling = v.y;
    this.grounded = this.mover.computedGrounded() && v.y <= 0.01;
    // Bumping into something stops that part of the movement.
    if (v.y > 0 && m.y < v.y * dt * 0.4) v.y = 0;
    if (Math.abs(m.x) < Math.abs(v.x * dt) * 0.5) v.x = m.x / dt;
    if (Math.abs(m.z) < Math.abs(v.z * dt) * 0.5) v.z = m.z / dt;
    if (this.grounded) { v.y = 0; this.jumping = false; this.launched = false; }
    this.position.x += m.x + (carried?.x ?? 0); this.position.y += m.y + (carried?.y ?? 0); this.position.z += m.z + (carried?.z ?? 0);
    this.body.setNextKinematicTranslation({ x: this.position.x, y: this.position.y + FEET, z: this.position.z });
    if (this.grounded && !was && falling < -5) this.events.emit('land', { hero: this.id, at: { ...this.position } });
    this.checkLiquid(stats.safeIn, dt);
  }

  /** Thrown up, by Vaporize or a flower. A held jump doesn't matter, and letting go doesn't cut it short. */
  launch(speed: number): void { this.velocity.y = speed; this.grounded = false; this.jumping = false; this.launched = true; this.sinceGround = 9; this.sinceJump = 9; }
  /** Pushed by a blow. */
  knock(x: number, z: number, up: number): void { this.velocity.x = x; this.velocity.z = z; this.velocity.y = Math.max(this.velocity.y, up); this.grounded = false; this.stunned = 0.25; }

  burst(): void {
    const at = { ...this.position };
    this.combat.burst({ x: at.x, y: at.y + 0.8, z: at.z }, this.element, this.id, undefined, this.burstPower);
    this.events.emit('burst', { hero: this.id, element: this.element, at });
  }

  /** Puts a hero that another device moves in its place. */
  place(at: Vec3, velocity: Vec3, jump = false): void {
    if (jump) { this.moveTo(at); Object.assign(this.position, at); }
    Object.assign(this.before, this.position);
    Object.assign(this.position, at);
    Object.assign(this.velocity, velocity);
    this.body.setNextKinematicTranslation({ x: at.x, y: at.y + FEET, z: at.z });
  }

  private checkLiquid(safeIn: 'lava' | 'water' | undefined, dt: number): void {
    const p = this.position, into = this.ground.liquidAt(p.x, p.y, p.z);
    if (p.y < this.ground.floor) { this.fall(into ?? 'sea'); return; }
    if (into && into !== safeIn) {
      this.sinking += dt;
      if (this.sinking > SINK_TIME) this.fall(into);
      return;
    }
    this.sinking = 0;
    this.safeTimer += dt;
    // Remember dry, level ground now and then, never a spot inside a pool.
    if (this.grounded && !into && !this.carried && this.sureFooted && this.safeTimer > 0.4) { this.safeTimer = 0; Object.assign(this.safe, p); }
  }

  private fall(into: Liquid): void {
    this.events.emit('fell', { hero: this.id, into, at: { ...this.position } });
    if (this.onFall) this.onFall(into); else this.moveTo(this.safe);
  }

  moveTo(at: Vec3): void {
    Object.assign(this.position, { x: at.x, y: at.y + 0.3, z: at.z });
    Object.assign(this.before, this.position);
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 });
    this.sinking = 0; this.jumping = false; this.grounded = false;
    this.body.setTranslation({ x: this.position.x, y: this.position.y + FEET, z: this.position.z }, true);
    this.body.setNextKinematicTranslation(this.body.translation());
  }
}
