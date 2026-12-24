import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Mesh, type Material, Quaternion, Vector3 } from 'three';

export type Paint = string | ((x: number, y: number, z: number, out: Color) => void);
export interface Place { at: readonly [number, number, number]; turn?: readonly [number, number, number]; size?: number | readonly [number, number, number] }

/** Collects still scenery into one mesh, so that hundreds of rocks and trees cost a single draw. */
export class Batch {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private index: number[] = [];

  /** Paint is a colour, or a function of the point in the shape's own space. */
  add(source: BufferGeometry, paint: Paint, place: Place): this {
    const size = typeof place.size === 'number' ? [place.size, place.size, place.size] as const : place.size ?? [1, 1, 1] as const;
    const m = new Matrix4().compose(new Vector3(...place.at), new Quaternion().setFromEuler(new Euler(...(place.turn ?? [0, 0, 0]))), new Vector3(...size));
    const n = new Matrix4().copy(m).invert().transpose();
    const p = source.getAttribute('position'), q = source.getAttribute('normal'), v = new Vector3(), base = this.position.length / 3;
    const c = new Color(typeof paint === 'string' ? paint : '#fff');
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (typeof paint !== 'string') paint(v.x, v.y, v.z, c);
      v.applyMatrix4(m);
      this.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(q, i).transformDirection(n);
      this.normal.push(v.x, v.y, v.z);
      this.color.push(c.r, c.g, c.b);
    }
    if (source.index) for (let i = 0; i < source.index.count; i++) this.index.push(base + source.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(base + i);
    return this;
  }

  mesh(material: Material, shadows = true): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    g.setIndex(new BufferAttribute(new Uint32Array(this.index), 1));
    const mesh = new Mesh(g, material);
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    return mesh;
  }
}
