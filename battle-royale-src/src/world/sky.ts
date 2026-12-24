import { BackSide, Color, DirectionalLight, Fog, Group, HemisphereLight, type Scene, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry } from 'three';
import { Batch } from './batch';
import { random } from './terrain';
import type { Look } from './themes';

const AFTERNOON: Pick<Look, 'top' | 'low' | 'fog' | 'near' | 'far' | 'sun' | 'sunPower' | 'above' | 'below' | 'ambient' | 'cloud'> = {
  top: '#4aa8ea', low: '#d8f0f8', fog: '#cfeaf6', near: 60, far: 230, sun: '#fff0d2', sunPower: 2.6, above: '#e4f4ff', below: '#d2caa6', ambient: 2.25, cloud: ['#d5e8f5', '#ffffff'],
};
export interface Sky { sun: DirectionalLight; update(time: number): void; /** Moves the light, its shadows and the sky along with whoever is watched. */ follow(x: number, y: number, z: number, reach: number): void }

/** A soft afternoon: warm sun, pale horizon, slow clouds. */
export function buildSky(scene: Scene, reach: number, shadowSize: number, look = AFTERNOON): Sky {
  scene.fog = new Fog(look.fog, look.near, look.far);
  const dome = new Mesh(new SphereGeometry(300, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new Color(look.top) }, low: { value: new Color(look.low) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float h; uniform vec3 top, low; void main(){ gl_FragColor = vec4(mix(low, top, smoothstep(0.0, 0.5, h)), 1.0);\n#include <colorspace_fragment>\n}',
  }));
  scene.add(dome, new HemisphereLight(look.above, look.below, look.ambient));
  const sun = new DirectionalLight(look.sun, look.sunPower);
  sun.position.set(34, 58, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 5, far: 150 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  const clouds = new Group(), rnd = random(5), ball = new SphereGeometry(1, 14, 10);
  for (let i = 0; i < 11; i++) {
    const puffs = new Batch(), wide = 5 + rnd() * 6;
    for (let k = 0; k < 6; k++) { const s = wide * (0.3 + rnd() * 0.22); puffs.add(ball, (_x, y, _z, out) => { out.set(look.cloud[0]).lerp(new Color(look.cloud[1]), Math.min(1, Math.max(0, y + 0.6))); }, { at: [(k - 2.5) * wide * 0.32, rnd() * s * 0.4, (rnd() - 0.5) * wide * 0.5], size: [s, s * 0.62, s] }); }
    const m = puffs.mesh(new MeshBasicMaterial({ vertexColors: true, fog: false }), false), a = (i / 11) * Math.PI * 2, r = 110 + rnd() * 60;
    m.receiveShadow = false;
    m.position.set(Math.cos(a) * r, 34 + rnd() * 34, Math.sin(a) * r); m.lookAt(0, m.position.y, 0);
    clouds.add(m);
  }
  scene.add(clouds);
  let wide = reach;
  return {
    sun, update: (time) => { clouds.rotation.y = time * 0.004; },
    follow: (x, y, z, to) => {
      dome.position.set(x, 0, z); clouds.position.set(x, 0, z);
      // Moves in whole steps, so that the edges of shadows don't crawl.
      if (Math.abs(to - wide) > 3) { wide = to; Object.assign(sun.shadow.camera, { left: -to, right: to, top: to, bottom: -to }); sun.shadow.camera.updateProjectionMatrix(); }
      const step = (wide * 2) / shadowSize * 8, sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
      sun.target.position.set(sx, y, sz); sun.position.set(sx + 34, y + 58, sz + 30);
    },
  };
}
