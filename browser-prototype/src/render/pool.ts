/** Many copies of one shape, each with its own place, size, tint and one spare number. */
import { type BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, type Mesh } from 'three';

export class Pool {
  readonly geometry = new InstancedBufferGeometry();
  readonly capacity: number;
  count = 0;
  mesh: Mesh | null = null;
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  private readonly c: InstancedBufferAttribute;

  constructor(base: BufferGeometry, capacity: number) {
    this.capacity = capacity;
    for (const name of ['position', 'aNormal', 'aColor', 'aSurf']) this.geometry.setAttribute(name, base.getAttribute(name));
    this.geometry.setIndex(base.getIndex());
    const make = (): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.a = make();
    this.b = make();
    this.c = make();
    this.geometry.setAttribute('iA', this.a);
    this.geometry.setAttribute('iB', this.b);
    this.geometry.setAttribute('iC', this.c);
    this.geometry.instanceCount = 0;
  }

  clear(): this {
    this.count = 0;
    return this;
  }

  /** `misc` lifts parts flagged MOVE, or picks a printed label on cartons. */
  put(x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1, seed = 0, r = 1, g = 1, b = 1, misc = 0): void {
    if (this.count >= this.capacity) return;
    const k = this.count++ * 4;
    const [A, B, C] = [this.a.array, this.b.array, this.c.array];
    A[k] = x;
    A[k + 1] = y;
    A[k + 2] = z;
    A[k + 3] = yaw;
    B[k] = sx;
    B[k + 1] = sy;
    B[k + 2] = sz;
    B[k + 3] = seed;
    C[k] = r;
    C[k + 1] = g;
    C[k + 2] = b;
    C[k + 3] = misc;
  }

  /** Show only the first `n`, without touching the data. */
  show(n: number): void {
    const next = Math.max(0, Math.min(this.count, Math.round(n)));
    if (this.geometry.instanceCount === next) return;
    this.geometry.instanceCount = next;
    if (this.mesh) this.mesh.visible = next > 0;
  }

  flush(): void {
    for (const t of [this.a, this.b, this.c]) {
      t.clearUpdateRanges();
      t.addUpdateRange(0, Math.max(4, this.count * 4));
      t.needsUpdate = true;
    }
    this.geometry.instanceCount = this.count;
    if (this.mesh) this.mesh.visible = this.count > 0;
  }
}
