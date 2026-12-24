import { Bone, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import type { ElementId, HeroId } from '../core/types';
import type { HeroParts } from './assets';
import { emblem, face, formName, type Mood } from './faces';

/** What the animation needs to know about the hero this frame. */
export interface Motion { speed: number; grounded: boolean; rise: number; gliding: boolean; turn: number; down?: boolean; blink?: boolean }

const HEAD_Y = 1.115;
const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** One hero's body, head and face. All forms share a skeleton, so a change of element only swaps the shapes. */
export class HeroModel {
  readonly root = new Group();
  form: ElementId;
  private hips = new Group();
  private neck = new Group();
  private bones: Bone[] = [];
  private body: SkinnedMesh;
  private head: Mesh;
  private face: Mesh<Mesh['geometry'], MeshBasicMaterial>;
  private mark: Mesh<Mesh['geometry'], MeshBasicMaterial>;
  private stride = 0;
  private time = Math.random() * 9;
  private squash = 0;
  private pop = 1;
  private cast = 0;
  private startled = 0;
  private hit = 0;
  private hitSide = 1;
  private lying = 0;
  private wasGrounded = true;
  private run = 0;
  private air = 0;

  constructor(private hero: HeroId, private parts: HeroParts, form: ElementId) {
    this.form = form;
    const clay = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0.2 });
    // A little of the hero's own colour shines through, so they stay bright in the shade as on the sheets.
    clay.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;'); };
    const pivots: [number, number][] = [[0, 0], [-0.13, 0.65], [0.13, 0.65], [-0.095, 0.34], [0.095, 0.34]];
    for (const [x, y] of pivots) {
      const b = new Bone();
      b.position.set(x, y, 0);
      if (this.bones[0]) this.bones[0].add(b);
      this.bones.push(b);
    }
    // Bone 0 is the root of the others and never moves by itself.
    const inverse = pivots.map(([x, y]) => new Matrix4().makeTranslation(-x, -y, 0));
    this.body = new SkinnedMesh(this.part('body'), clay);
    this.body.add(this.bones[0]!);
    this.body.bind(new Skeleton(this.bones, inverse), new Matrix4());
    this.body.frustumCulled = false;
    this.head = new Mesh(this.part('head'), clay);
    const print = () => new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.face = new Mesh(this.part('face'), print());
    this.mark = new Mesh(parts.get('chest')!, print());
    this.body.castShadow = this.head.castShadow = true;
    this.body.receiveShadow = this.head.receiveShadow = true;
    this.neck.position.y = HEAD_Y;
    this.neck.add(this.head, this.face);
    this.hips.add(this.body, this.mark, this.neck);
    this.root.add(this.hips);
    this.setForm(form);
    this.pop = 1;
  }

  private part(kind: 'head' | 'face' | 'body') {
    const g = this.parts.get(`${formName(this.hero, this.form)}/${kind}`);
    if (!g) throw new Error(`No ${kind} for ${this.form}`);
    return g;
  }

  setForm(form: ElementId): void {
    this.form = form;
    this.body.geometry = this.part('body');
    this.head.geometry = this.part('head');
    this.face.geometry = this.part('face');
    this.mark.material.map = emblem(form);
    this.pop = 0;
    this.setMood('calm');
  }

  private setMood(mood: Mood): void {
    const map = face(formName(this.hero, this.form), mood);
    if (this.face.material.map !== map) this.face.material.map = map;
  }

  /** Arms up and a fierce face, for a burst. */
  playBurst(): void { this.cast = 1; }
  playStartled(seconds = 1.2): void { this.startled = Math.max(this.startled, seconds); }
  /** A quick swing, left and right in turn. The big one uses both arms. */
  playAttack(big: boolean): void { this.hit = 1; this.hitSide = big ? 0 : this.hitSide > 0 ? -1 : 1; }

  update(dt: number, m: Motion): void {
    this.time += dt;
    const t = this.time;
    this.run = damp(this.run, m.grounded ? Math.min(1, m.speed / 5.5) : 0, 12, dt);
    this.air = damp(this.air, m.grounded ? 0 : 1, 14, dt);
    this.stride += dt * (4 + m.speed * 1.75) * (m.speed > 0.2 ? 1 : 0);
    if (m.grounded && !this.wasGrounded) this.squash = 1;
    this.wasGrounded = m.grounded;
    this.squash = damp(this.squash, 0, 9, dt);
    this.pop = damp(this.pop, 1, 10, dt);
    this.cast = Math.max(0, this.cast - dt * 1.7);
    this.startled = Math.max(0, this.startled - dt);
    this.hit = Math.max(0, this.hit - dt * 4.6);
    this.lying = damp(this.lying, m.down ? 1 : 0, 9, dt);

    const [, armL, armR, legL, legR] = this.bones as [Bone, Bone, Bone, Bone, Bone];
    const swing = Math.sin(this.stride) * this.run, breathe = Math.sin(t * 2.1), cast = Math.sin(Math.min(1, this.cast * 1.6) * Math.PI * 0.5);
    legL.rotation.x = swing * 0.95 - this.air * 0.35;
    legR.rotation.x = -swing * 0.95 + this.air * 0.5;
    const flap = m.gliding ? Math.sin(t * 9) * 0.12 : 0, lift = Math.max(this.air * (m.gliding ? 1.25 : 0.75), cast * 1.3);
    armL.rotation.set(-swing * 0.8, 0, -lift - flap - 0.03 * breathe);
    armR.rotation.set(swing * 0.8, 0, lift + flap + 0.03 * breathe);

    // The swing: back a little, then through.
    const strike = this.hit > 0 ? Math.sin((1 - this.hit) ** 0.6 * Math.PI) : 0;
    if (strike) { if (this.hitSide >= 0) armR.rotation.set(-1.9 * strike, 0, lift + 0.5 * strike); if (this.hitSide <= 0) armL.rotation.set(-1.9 * strike, 0, -lift - 0.5 * strike); }

    const bounce = Math.abs(Math.cos(this.stride)) * 0.05 * this.run, wide = 1 + this.squash * 0.16 - this.air * 0.03;
    const birth = 0.72 + 0.28 * this.pop + Math.sin(this.pop * Math.PI) * 0.12;
    this.hips.position.y = bounce;
    this.hips.scale.set(wide * birth, (1 - this.squash * 0.17 + this.air * 0.04 + breathe * 0.008) * birth, wide * birth);
    this.hips.rotation.set(this.run * 0.13 + strike * 0.12 - this.lying * 1.45, (1 - this.pop) * 5 - this.hitSide * strike * 0.45, -m.turn * 0.08 * this.run);
    this.hips.position.y += this.lying * 0.3;
    // Blinks while nothing can hurt, just after a blow.
    this.hips.visible = !m.blink || t % 0.16 < 0.1;
    this.neck.rotation.set(-this.run * 0.09 - cast * 0.12 + breathe * 0.012, 0, Math.sin(t * 1.1) * 0.025 * (1 - this.run) + swing * 0.035);
    this.neck.position.y = HEAD_Y + breathe * 0.006 - this.squash * 0.05;

    this.setMood(m.down ? 'blink' : this.startled > 0 ? 'startled' : this.cast > 0.1 || this.hit > 0.1 ? 'fierce' : t % 3.7 < 0.13 ? 'blink' : 'calm');
  }
}
