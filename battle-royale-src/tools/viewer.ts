// A development page for checking the sculpts against the character sheets. Not part of the build.
import { Color, DirectionalLight, HemisphereLight, NeutralToneMapping, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { loadHeroParts } from '../src/characters/assets';
import { HeroModel } from '../src/characters/model';
import { HERO_ELEMENTS } from '../src/core/types';

const q = new URLSearchParams(location.search), yaw = +(q.get('yaw') ?? 0), only = q.get('only');
const r = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1.05;
r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
const scene = new Scene(); if (!q.has('cut')) scene.background = new Color('#dfe8f7');
scene.add(new HemisphereLight('#ffffff', '#cfcbd6', 2.3));
const sun = new DirectionalLight('#fff3df', 2.1); sun.position.set(-2, 4, 5); scene.add(sun);
const cam = new PerspectiveCamera(22, innerWidth / innerHeight, 0.1, 50);
const parts = await loadHeroParts();
([0, 1] as const).forEach((h) => HERO_ELEMENTS[h].forEach((el, i) => {
  if (only && only !== el + h) return;
  const m = new HeroModel(h, parts, el);
  m.root.position.set(only ? 0 : (i - 1.5) * 1.35, only ? 0 : h ? -2.05 : 0, 0);
  m.root.rotation.y = yaw;
  m.update(1, { speed: 0, grounded: true, rise: 0, gliding: false, turn: 0 });
  m.update(0.9, { speed: 0, grounded: true, rise: 0, gliding: false, turn: 0 });
  // Raises a hand in greeting, for the homepage pictures.
  if (q.has('wave')) (m as unknown as { bones: { rotation: { z: number; x: number } }[] }).bones[+q.get('wave')!]!.rotation.z = +q.get('wave')! === 1 ? -1.9 : 1.9;
  scene.add(m.root);
}));
cam.position.set(0, only ? 0.95 : -0.15, only ? 5.5 : 11.5); cam.lookAt(0, only ? 0.95 : -0.2, 0);
r.render(scene, cam);
document.title = 'ready';
