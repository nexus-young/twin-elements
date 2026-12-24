import { type MeshStandardMaterialParameters, MeshStandardMaterial } from 'three';

/** Painted clay: some of its own colour shines through, so that it stays bright in the shade, as on the character sheets. */
export function clay(shine = 0.2, more: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#ffffff', emissiveIntensity: shine, ...more });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;'); };
  return m;
}
