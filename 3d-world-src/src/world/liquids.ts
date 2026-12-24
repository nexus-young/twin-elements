import { CircleGeometry, Color, Group, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import type { IslandDef } from './islands/types';
import { poolSurface } from './terrain';

/** Flat, drawn-looking water and lava with slow moving cells of light. */
export const liquid = (deep: string, light: string, foam: string, scale: number, speed: number, edge: number, opacity: number) => new ShaderMaterial({
  transparent: opacity < 1, fog: true,
  uniforms: UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 }, deep: { value: new Color(deep) }, light: { value: new Color(light) }, foam: { value: new Color(foam) }, scale: { value: scale }, speed: { value: speed }, edge: { value: edge }, opacity: { value: opacity } }]),
  vertexShader: `varying vec2 vPlace; varying vec2 vUvs; 
    #include <fog_pars_vertex>
    void main(){ vUvs = uv; vec4 w = modelMatrix * vec4(position,1.0); vPlace = w.xz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`,
  fragmentShader: `varying vec2 vPlace; varying vec2 vUvs; uniform float time, scale, speed, edge, opacity; uniform vec3 deep, light, foam;
    #include <common>
    #include <fog_pars_fragment>
    vec2 hash(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
    float cells(vec2 p){ vec2 i=floor(p), f=fract(p); float a=8.0, b=8.0; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=0.5+0.42*sin(time*speed+6.2831*hash(i+g)); float d=length(g+o-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return b-a; }
    void main(){ float c = cells(vPlace*scale); float r = length(vUvs-0.5)*2.0;
      vec3 col = mix(light, deep, smoothstep(0.02,0.32,c)); col = mix(col, foam, (1.0-smoothstep(0.02,0.07,c))*0.55);
      if (edge < 5.0) col = mix(col, foam, smoothstep(edge, 1.0, r + 0.02*sin(time*1.4+atan(vUvs.y-0.5,vUvs.x-0.5)*9.0)) * 0.8);
      gl_FragColor = vec4(col, opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
});

export function buildLiquids(island: IslandDef): { group: Group; update(time: number): void } {
  const group = new Group(), materials: ShaderMaterial[] = [];
  const put = (m: ShaderMaterial, r: number, x: number, y: number, z: number) => { const mesh = new Mesh(new CircleGeometry(r, 64).rotateX(-Math.PI / 2), m); mesh.position.set(x, y, z); materials.push(m); group.add(mesh); };
  for (const p of island.pools) put(p.kind === 'lava' ? liquid('#ff5a14', '#ffb52e', '#fff0a0', 0.55, 0.5, 0.94, 1) : liquid('#29a8e8', '#5fd0f5', '#e8fdff', 0.6, 0.8, 0.93, 0.86), p.radius + 0.5, p.x, poolSurface(island, p), p.z);
  put(liquid('#2fb4dd', '#54cbe8', '#dffaff', 0.16, 0.5, 2, 1), 340, 0, island.seaLevel, 0);
  return { group, update: (time) => { for (const m of materials) m.uniforms.time!.value = time; } };
}
