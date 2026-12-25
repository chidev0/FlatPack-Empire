/**
 * Hand-rolled LIFO and FIFO containers, ported from the Java core's
 * ArrayStack<T> and ArrayQueue<T>: fixed capacity, slots nulled on removal,
 * circular index maths for the queue. Trucks unload through the stack and
 * checkout lanes serve through the queue, so ordering is a property of the
 * structure instead of a convention callers must remember.
 */
export class CapacityExceededError extends Error {
  constructor(capacity: number) {
    super(`Structure is at capacity (${capacity})`);
    this.name = 'CapacityExceededError';
  }
}

export class EmptyStructureError extends Error {
  constructor() {
    super('Structure is empty');
    this.name = 'EmptyStructureError';
  }
}

export class ArrayStack<T> {
  slots: (T | null)[];
  top: number;
  capacity: number;

  constructor(capacity = 100) {
    this.capacity = capacity;
    this.slots = new Array<T | null>(capacity).fill(null);
    this.top = -1;
  }

  push(item: T): void {
    if (this.isFull()) throw new CapacityExceededError(this.capacity);
    this.slots[++this.top] = item;
  }

  pop(): T {
    if (this.isEmpty()) throw new EmptyStructureError();
    const item = this.slots[this.top] as T;
    this.slots[this.top] = null;
    this.top--;
    return item;
  }

  peek(): T {
    if (this.isEmpty()) throw new EmptyStructureError();
    return this.slots[this.top] as T;
  }

  isEmpty(): boolean {
    return this.top === -1;
  }

  isFull(): boolean {
    return this.size() === this.capacity;
  }

  size(): number {
    return this.top + 1;
  }

  /** Bottom to top, i.e. the item that will come off last is first. */
  toArray(): T[] {
    return this.slots.slice(0, this.top + 1) as T[];
  }
}

export class ArrayQueue<T> {
  slots: (T | null)[];
  front: number;
  rear: number;
  count: number;
  capacity: number;

  constructor(capacity = 100) {
    this.capacity = capacity;
    this.slots = new Array<T | null>(capacity).fill(null);
    this.front = 0;
    this.rear = -1;
    this.count = 0;
  }

  enqueue(item: T): void {
    if (this.isFull()) throw new CapacityExceededError(this.capacity);
    this.rear = (this.rear + 1) % this.capacity;
    this.slots[this.rear] = item;
    this.count++;
  }

  dequeue(): T {
    if (this.isEmpty()) throw new EmptyStructureError();
    const item = this.slots[this.front] as T;
    this.slots[this.front] = null;
    this.front = (this.front + 1) % this.capacity;
    this.count--;
    return item;
  }

  peek(): T {
    if (this.isEmpty()) throw new EmptyStructureError();
    return this.slots[this.front] as T;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  isFull(): boolean {
    return this.count === this.capacity;
  }

  size(): number {
    return this.count;
  }

  /** Front to back. */
  toArray(): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.count; i++) out.push(this.slots[(this.front + i) % this.capacity] as T);
    return out;
  }

  /** A shopper giving up mid-queue. Everyone behind closes the gap; order is preserved. */
  remove(item: T): boolean {
    const items = this.toArray();
    const index = items.indexOf(item);
    if (index < 0) return false;
    items.splice(index, 1);
    this.slots.fill(null);
    this.front = 0;
    this.rear = -1;
    this.count = 0;
    for (const it of items) this.enqueue(it);
    return true;
  }
}
