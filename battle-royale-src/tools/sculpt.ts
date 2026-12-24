// Turns the sculpts in forms.ts into src/characters/assets/heroes.bin.
// Run it after changing a shape: npm run sculpt
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { arms, ARM, bodyShape, faceOf, FORMS, legs, LEG, trunk } from './forms.ts';
import { clamp, patch, step, toMesh, type MeshData } from './sdf.ts';

const CELL = 0.021;
type Piece = { name: string; mesh: MeshData; weights?: number[] };
function make(id: string): Piece[] {
  const form = FORMS[id]!, parts: Piece[] = [];
  parts.push({ name: `${id}/head`, mesh: toMesh(form.head, [-0.72, -0.5, -0.68], [0.72, 1.02, 0.6], CELL) });
  parts.push({ name: `${id}/face`, mesh: patch(faceOf(id), -0.33, -0.3, 0.33, 0.2, 22, 16) });
  const mesh = toMesh(form.body, [-0.48, -0.06, -0.3], [0.48, 0.88, 0.32], CELL);
  // Each vertex follows one limb a little and the trunk for the rest.
  const weights: number[] = [];
  for (let i = 0; i < mesh.position.length; i += 3) {
    const [x, y, z] = [mesh.position[i]!, mesh.position[i + 1]!, mesh.position[i + 2]!], ax = Math.abs(x), side = x > 0 ? 1 : 0;
    const t = ((ax - ARM[0][0]) * (ARM[1][0] - ARM[0][0]) + (y - ARM[0][1]) * (ARM[1][1] - ARM[0][1])) / ((ARM[1][0] - ARM[0][0]) ** 2 + (ARM[1][1] - ARM[0][1]) ** 2);
    const arm = step(0.02, 0.45, t) * step(0.05, 0.005, arms(x, y, z)) * step(-0.03, 0.035, trunk(x, y, z)), leg = step(LEG[0][1] + 0.05, LEG[0][1] - 0.1, y) * step(0.05, 0.01, legs(x, y, z));
    const w = clamp(Math.max(arm, leg));
    weights.push(arm >= leg ? 1 + side : 3 + side, Math.round(w * 255)); // bone, share out of 255
  }
  parts.push({ name: `${id}/body`, mesh, weights });
  return parts;
}

if (!isMainThread) parentPort!.postMessage(make(workerData as string));
else {
const ids = Object.keys(FORMS), done: Piece[][] = [];
const run = async () => { for (let i; ids.length && (i = Object.keys(FORMS).length - ids.length) >= 0; ) { const id = ids.shift()!; done[i] = await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: id }).once('message', ok).once('error', no)); } };
await Promise.all([run(), run(), run(), run()]);
const parts = done.flat();
parts.push({ name: 'chest', mesh: patch(bodyShape, -0.15, 0.43, 0.15, 0.73, 10, 10) });

// The file: header length, JSON header, then each part's numbers, all aligned to four bytes.
const head: { name: string; vertices: number; indices: number; at: number; skinned: boolean }[] = [], chunks: Buffer[] = [];
let at = 0;
const push = (b: Buffer) => { const pad = (4 - (b.length % 4)) % 4; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; };
for (const { name, mesh, weights } of parts) {
  const n = mesh.position.length / 3;
  if (n > 65535) throw new Error(`${name} has too many vertices`);
  head.push({ name, vertices: n, indices: mesh.index.length, at, skinned: !!weights });
  push(Buffer.from(Int16Array.from(mesh.position, (v) => Math.round(v * 20000)).buffer));
  push(Buffer.from(Int8Array.from(mesh.normal, (v) => Math.round(v * 127)).buffer));
  push(Buffer.from(Uint8Array.from(mesh.color, (v) => Math.round(v * 255)).buffer));
  push(Buffer.from(Uint16Array.from(mesh.index).buffer));
  if (weights) push(Buffer.from(Uint8Array.from(weights).buffer));
}
let json = JSON.stringify(head);
json += ' '.repeat((4 - (Buffer.byteLength(json) % 4)) % 4);
const size = Buffer.alloc(4);
size.writeUInt32LE(Buffer.byteLength(json));
const file = new URL('../src/characters/assets/heroes.bin', import.meta.url);
const bytes = gzipSync(Buffer.concat([size, Buffer.from(json), ...chunks]), { level: 9 });
writeFileSync(file, bytes);
console.log(head.map((h) => `${h.name} ${h.vertices}`).join(', '), `\n${(bytes.length / 1024).toFixed(0)} KB`);
}
