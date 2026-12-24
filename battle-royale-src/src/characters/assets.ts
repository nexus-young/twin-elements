import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace } from 'three';
import file from './assets/heroes.bin?url';

export type HeroParts = ReadonlyMap<string, BufferGeometry>;

/** Reads the sculpted heads and bodies written by tools/sculpt.ts. */
export async function loadHeroParts(): Promise<HeroParts> {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`The characters could not be loaded (${answer.status}).`);
  // The file is packed, because the web host doesn't compress this kind of file by itself.
  const data = await new Response(answer.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), size = new DataView(data).getUint32(0, true);
  const list: { name: string; vertices: number; indices: number; at: number; skinned: boolean }[] = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
  const start = 4 + size, parts = new Map<string, BufferGeometry>(), pad = (n: number) => Math.ceil(n / 4) * 4, color = new Color();
  for (const { name, vertices: n, indices, at, skinned } of list) {
    let o = start + at;
    const pos = Float32Array.from(new Int16Array(data, o, n * 3), (v) => v / 20000);
    o += pad(n * 6);
    const normal = new Int8Array(data, o, n * 3);
    o += pad(n * 3);
    const paint = new Uint8Array(data, o, n * 3);
    o += pad(n * 3);
    const index = new Uint16Array(data, o, indices);
    o += pad(indices * 2);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3, true));
    g.setIndex(new BufferAttribute(index, 1));
    const flat = name.endsWith('/face') || name === 'chest'; // these carry texture coordinates in place of colour
    if (flat) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { uv[i * 2] = paint[i * 3]! / 255; uv[i * 2 + 1] = paint[i * 3 + 1]! / 255; }
      g.setAttribute('uv', new BufferAttribute(uv, 2));
    } else {
      const linear = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i += 3) color.setRGB(paint[i]! / 255, paint[i + 1]! / 255, paint[i + 2]! / 255, SRGBColorSpace).toArray(linear, i);
      g.setAttribute('color', new BufferAttribute(linear, 3));
    }
    if (skinned) {
      const raw = new Uint8Array(data, o, n * 2), bones = new Uint8Array(n * 4), shares = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { bones[i * 4] = raw[i * 2]!; shares[i * 4] = raw[i * 2 + 1]! / 255; shares[i * 4 + 1] = 1 - shares[i * 4]!; }
      g.setAttribute('skinIndex', new BufferAttribute(bones, 4));
      g.setAttribute('skinWeight', new BufferAttribute(shares, 4));
    }
    parts.set(name, g);
  }
  return parts;
}
