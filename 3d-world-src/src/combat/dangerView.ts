import { AdditiveBlending, CircleGeometry, Color, ConeGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, TorusGeometry, Vector3 } from 'three';
import { Dangers, type Danger } from './dangers';
import { ELEMENTS } from './elements';

/** Warnings on the ground fill up from the middle, and the blow lands when they are full. Red says danger, the inner colour says which element. */
const warning = (round: boolean) => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  uniforms: { fill: { value: 0 }, hit: { value: 0 }, tint: { value: new Color() }, shape: { value: new Vector3(1, 1, 0) } },
  vertexShader: 'varying vec2 q; void main(){ q = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `varying vec2 q; uniform float fill, hit; uniform vec3 tint, shape;
    void main(){ ${round ? 'float d = length(q), f = d; float rim = smoothstep(1.0 - 0.13/shape.x, 1.0 - 0.07/shape.x, d) * step(d, 1.0);' : 'float d = max(abs(q.x), abs(q.y)), f = (q.y+1.0)*0.5; vec2 m = (1.0-abs(q))*shape.xy; float rim = 1.0 - smoothstep(0.07, 0.13, min(m.x, m.y));'}
      if (d > 1.0) discard; float full = 1.0 - smoothstep(fill, fill + 0.03, f); vec3 red = vec3(0.92, 0.03, 0.015);
      vec3 col = mix(red, tint, 0.12 + 0.45*full*(1.0-rim)); float a = 0.3 + 0.36*full + rim*0.85; col = mix(col, vec3(1.0,0.95,0.85), hit); gl_FragColor = vec4(col, min(0.95, a + hit*0.5));
      #include <colorspace_fragment>
    }`,
});
const DISC = new CircleGeometry(1, 40).rotateX(-Math.PI / 2), STRIP = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), ORB = new IcosahedronGeometry(1, 2), TONGUE = new ConeGeometry(0.22, 0.9, 7).translate(0, 0.45, 0), WAVE = new TorusGeometry(1, 0.03, 8, 72).rotateX(Math.PI / 2), BAND = new RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2);
const FLAMES = 16;

class View {
  readonly root = new Group();
  private paint: ShaderMaterial | null = null;
  private halo: MeshBasicMaterial | null = null;
  private tongues: InstancedMesh | null = null;
  private spin: Mesh | null = null;
  constructor(readonly d: Danger) {
    const color = ELEMENTS[d.element].color, spark = ELEMENTS[d.element].spark;
    if (d.kind === 'shot') {
      this.halo = new MeshBasicMaterial({ color, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false });
      const core = new Mesh(ORB, new MeshBasicMaterial({ color: spark })), halo = new Mesh(ORB, this.halo), tail = new Mesh(ORB, this.halo);
      core.scale.setScalar(d.size * 0.62); halo.scale.setScalar(d.size * 1.25); tail.scale.set(d.size * 0.7, d.size * 0.7, d.size * 2); tail.position.z = -d.size * 1.2; this.root.add(core, halo, tail); this.root.rotation.y = d.yaw;
      return;
    }
    if (d.kind === 'ring') {
      this.halo = new MeshBasicMaterial({ color: spark, transparent: true, opacity: 0.95, side: DoubleSide, depthWrite: false });
      this.spin = new Mesh(WAVE, this.halo); this.root.add(this.spin, new Mesh(BAND, new MeshBasicMaterial({ color: '#ff3a22', transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false })));
      this.root.position.set(d.at.x, d.at.y + 0.14, d.at.z);
      return;
    }
    const line = d.kind === 'line';
    this.paint = warning(!line); this.paint.uniforms.tint!.value.set(color);
    const m = new Mesh(line ? STRIP : DISC, this.paint); m.renderOrder = 2;
    if (line) { m.scale.set(d.size * 2, 1, d.reach); m.rotation.y = d.yaw + Math.PI; this.paint.uniforms.shape!.value.set(d.size, d.reach / 2, 0); } else { m.scale.setScalar(d.size); this.paint.uniforms.shape!.value.set(d.size, d.size, 0); }
    m.position.y = 0.17 + (d.id % 5) * 0.008; this.root.add(m); this.root.position.set(d.at.x, d.at.y, d.at.z);
    if (!d.damage && !d.stay) return;
    // What comes up when it lands: flames, thorns or ice.
    this.tongues = new InstancedMesh(TONGUE, new MeshBasicMaterial({ color: d.kind === 'field' ? spark : color }), FLAMES); this.tongues.frustumCulled = false; this.tongues.visible = false; this.root.add(this.tongues);
  }

  update(time: number): void {
    const { d, root } = this;
    if (d.kind === 'shot') { root.position.set(d.at.x, d.at.y, d.at.z); const s = 1 + 0.12 * Math.sin(time * 18 + d.id); root.scale.setScalar(s); root.visible = d.time >= d.warn; return; }
    if (d.kind === 'ring') {
      const r = Dangers.front(d), before = d.time < d.warn, k = d.time / d.warn;
      root.scale.set(before ? 0.4 + k * 1.2 : Math.max(0.5, r), before ? 1 : 8, before ? 0.4 + k * 1.2 : Math.max(0.5, r)); this.halo!.opacity = before ? 0.4 + 0.5 * k : 0.95 * (1 - Math.max(0, r / d.reach - 0.8) * 4);
      return;
    }
    const age = d.time - d.warn, u = this.paint!.uniforms;
    u.fill!.value = Math.min(1, d.time / d.warn); u.hit!.value = age > 0 ? (d.kind === 'field' ? 0.12 + 0.08 * Math.sin(time * 9) : Math.max(0, 1 - age / 0.35)) : 0;
    const t = this.tongues;
    if (!t) return;
    t.visible = age > 0;
    if (age <= 0) return;
    const up = d.kind === 'field' ? Math.min(1, age * 5) * Math.min(1, (d.stay - age) * 3) : Math.sin(Math.min(1, age / 0.35) * Math.PI) ** 0.6, m = new Matrix4(), q = new Quaternion(), at = new Vector3(), s = Math.sin(d.yaw), c = Math.cos(d.yaw);
    for (let i = 0; i < FLAMES; i++) {
      const a = i * 2.4, r = d.size * Math.sqrt((i + 0.5) / FLAMES) * 0.92, flick = d.kind === 'field' ? 0.7 + 0.3 * Math.sin(time * 11 + i * 1.9) : 1;
      if (d.kind === 'line') { const along = ((i + 0.5) / FLAMES) * d.reach, side = (i % 2 ? 0.45 : -0.45) * d.size; at.set(s * along + c * side, 0, c * along - s * side); } else at.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      const big = Math.max(0.001, up * flick * (d.kind === 'line' ? 1.5 : 1.1) * Math.min(1.5, 0.6 + d.size * 0.3)); t.setMatrixAt(i, m.compose(at, q, new Vector3(big, big, big)));
    }
    t.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { this.root.traverse((o) => { if (o instanceof Mesh) (o.material as MeshBasicMaterial).dispose(); if (o instanceof InstancedMesh) o.dispose(); }); }
}

export class DangerViews {
  readonly group = new Group();
  private all = new Map<Danger, View>();
  constructor(private dangers: Dangers) {}
  update(time: number): void {
    for (const d of this.dangers.list) { let v = this.all.get(d); if (!v) { v = new View(d); this.all.set(d, v); this.group.add(v.root); } v.update(time); }
    for (const [d, v] of this.all) if (!this.dangers.list.includes(d)) { this.group.remove(v.root); v.dispose(); this.all.delete(d); }
  }
}
