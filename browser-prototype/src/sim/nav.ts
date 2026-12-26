/**
 * Walking routes over two floors.
 *
 * Nobody places the nodes by hand. A lattice is dropped over each floor, every
 * point drifts to the middle of whatever gap it landed in, and the crowded ones
 * are thinned out: sparse across the concourse, tight between the gondolas.
 * Move a sofa and the paths move with it.
 *
 * Each destination then gets one flow map: the way there from everywhere. A
 * route is read off the map, pulled straight where there is room to, and cached.
 *
 * The floors only meet at the escalators, the stairs and the lift. There is no
 * fallback that walks through a wall; if there is no way, the answer is null.
 */
import { onUpperFloor, STAFF_AREAS, type Zone } from './layout.ts';
import { inRect, segmentHits, type Level, type Rect } from './geometry.ts';
import { DOORWAYS, DRIVEWAYS, FLIGHTS, floorOf, LIFT, PARK, STORE, ZONES, type ZoneId } from './layout.ts';
import { OBSTACLES, obstaclesOn, type Obstacle } from './furniture.ts';
import { POIS, type Poi } from './pois.ts';

export { segmentHits } from './geometry.ts';

/** How somebody is travelling decides which doors count as doors. */
export type Mode = 0 | 1 | 2 | 3;
export const ON_FOOT: Mode = 0;
export const WITH_CART: Mode = 1;
export const CREW: Mode = 2;
export const HAULING: Mode = 3;

/** How a stretch of the route is covered. */
export const WALK = 0;
export const ESCALATOR = 1;
export const STAIRS = 2;
export const BY_LIFT = 3;

/** Shoulders. Anything narrower is a gap in the furniture, not a way through. */
const BODY = 0.33;
const NEED: readonly number[] = [BODY, 0.42, BODY, 0.5];

// ---------------------------------------------------------------- what is in the way

const CELL = 4;
const [GX, GZ, GW, GH] = [-64, -64, 36, 40];
const grid: readonly [number[][], number[][]] = [0, 1].map(() => Array.from({ length: GW * GH }, () => [] as number[])) as unknown as [number[][], number[][]];
OBSTACLES.forEach((o, i) => {
  const [c0, c1] = [Math.max(0, Math.floor((o.x0 - GX) / CELL)), Math.min(GW - 1, Math.floor((o.x1 - GX) / CELL))];
  const [r0, r1] = [Math.max(0, Math.floor((o.z0 - GZ) / CELL)), Math.min(GH - 1, Math.floor((o.z1 - GZ) / CELL))];
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) grid[o.level][row * GW + col].push(i);
});
const stamps = new Int32Array(OBSTACLES.length);
let stamp = 0;

function eachNear(level: Level, x0: number, z0: number, x1: number, z1: number, visit: (o: Obstacle) => boolean | void): void {
  const cells = grid[level];
  const c0 = Math.max(0, Math.floor((x0 - GX) / CELL));
  const c1 = Math.min(GW - 1, Math.floor((x1 - GX) / CELL));
  const r0 = Math.max(0, Math.floor((z0 - GZ) / CELL));
  const r1 = Math.min(GH - 1, Math.floor((z1 - GZ) / CELL));
  stamp++;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      for (const i of cells[row * GW + col]) {
        if (stamps[i] === stamp) continue;
        stamps[i] = stamp;
        if (visit(OBSTACLES[i]) === true) return;
      }
    }
  }
}

const toBox = (x: number, z: number, b: Rect): number => {
  const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
  const dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0;
  return Math.sqrt(dx * dx + dz * dz);
};
const toSegment = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  const ex = ax + dx * t - x;
  const ez = az + dz * t - z;
  return Math.sqrt(ex * ex + ez * ez);
};

/** Metres to the nearest thing to bump into. */
export function openness(level: Level, x: number, z: number, most = 4): number {
  let best = most;
  eachNear(level, x - most, z - most, x + most, z + most, (o) => {
    const d = toBox(x, z, o);
    if (d < best) best = d;
    return best === 0;
  });
  return best;
}

/** Free width either side of a straight walk, or 0 when something is in the way. */
export function clearance(level: Level, ax: number, az: number, bx: number, bz: number, most = 2.4): number {
  let best = most;
  eachNear(level, Math.min(ax, bx) - most, Math.min(az, bz) - most, Math.max(ax, bx) + most, Math.max(az, bz) + most, (o) => {
    if (!segmentHits(ax, az, bx, bz, o, best)) return false;
    if (segmentHits(ax, az, bx, bz, o, 0)) {
      best = 0;
      return true;
    }
    best = Math.min(
      best,
      toBox(ax, az, o),
      toBox(bx, bz, o),
      toSegment(o.x0, o.z0, ax, az, bx, bz),
      toSegment(o.x1, o.z0, ax, az, bx, bz),
      toSegment(o.x0, o.z1, ax, az, bx, bz),
      toSegment(o.x1, o.z1, ax, az, bx, bz),
    );
    return false;
  });
  return best;
}

const staffOnly = (level: Level, x: number, z: number): boolean => STAFF_AREAS.some((a) => a.level === level && inRect(a, x, z));
const crossesStaff = (level: Level, ax: number, az: number, bx: number, bz: number): boolean =>
  STAFF_AREAS.some((a) => a.level === level && segmentHits(ax, az, bx, bz, a, 0));

// ---------------------------------------------------------------- the lattice settles

interface Node {
  x: number;
  z: number;
  level: Level;
  /** Metres to the nearest obstacle. */
  open: number;
  staff: boolean;
}
const nodes: Node[] = [];
const buckets: [Map<number, number[]>, Map<number, number[]>] = [new Map(), new Map()];
const bucketOf = (x: number, z: number): number => Math.floor((z + 100) / CELL) * 256 + Math.floor((x + 100) / CELL);

function eachNode(level: Level, x: number, z: number, reach: number, visit: (i: number, d: number) => void): void {
  const n = Math.ceil(reach / CELL);
  const [cx, cz] = [Math.floor((x + 100) / CELL), Math.floor((z + 100) / CELL)];
  for (let dz = -n; dz <= n; dz++) {
    for (let dx = -n; dx <= n; dx++) {
      const found = buckets[level].get((cz + dz) * 256 + cx + dx);
      if (!found) continue;
      for (const i of found) {
        const d = Math.hypot(nodes[i].x - x, nodes[i].z - z);
        if (d <= reach) visit(i, d);
      }
    }
  }
}

function plant(level: Level, x: number, z: number, open: number): number {
  const i = nodes.length;
  nodes.push({ x, z, level, open, staff: staffOnly(level, x, z) });
  const key = bucketOf(x, z);
  const found = buckets[level].get(key);
  if (found) found.push(i);
  else buckets[level].set(key, [i]);
  return i;
}

const outdoors = (level: Level, x: number, z: number): boolean => level === 0 && !inRect(STORE, x, z);
const spacing = (level: Level, x: number, z: number, open: number): number => Math.max(0.72, Math.min(outdoors(level, x, z) ? 3.8 : 2.3, open * 0.95));

/** Ends of the flights and the lift lobby: fixed points where one floor hands over to the other. */
const handovers = FLIGHTS.map((k) => {
  const dx = k.head.x - k.foot.x;
  const dz = k.head.z - k.foot.z;
  const l = Math.hypot(dx, dz);
  const [ux, uz] = [dx / l, dz / l];
  return {
    flight: k,
    low: plant(0, k.foot.x - ux * 1.15, k.foot.z - uz * 1.15, 0.6),
    high: plant(1, k.head.x + ux * 1.15, k.head.z + uz * 1.15, 0.6),
  };
});
const liftLobby = [plant(0, LIFT.wait.x, LIFT.wait.z, 0.8), plant(1, LIFT.wait.x, LIFT.wait.z, 0.8)] as const;
for (const d of DOORWAYS) {
  const n = Math.max(1, Math.floor(d.w / 1.7));
  for (let k = 0; k < n; k++) {
    const off = (k - (n - 1) / 2) * 1.5;
    const [x, z] = d.along === 'x' ? [d.x + off, d.z] : [d.x, d.z + off];
    const open = openness(d.level, x, z);
    if (open >= BODY) plant(d.level, x, z, open);
  }
}
// Between two rows of bumpers people walk at the edge, not where the cars are.
for (const lane of PARK.lanes) for (const side of [-2.25, 2.25]) for (let x = PARK.outX + 2.4; x < PARK.inX - 2; x += 3) if (openness(0, x, lane + side) >= BODY) plant(0, x, lane + side, 2.4);
{
  const PITCH = 1.1;
  const found: { level: Level; x: number; z: number; open: number; n: number }[] = [];
  const sweep = (level: Level, area: Rect): void => {
    for (let z = area.z0; z <= area.z1; z += PITCH) {
      for (let x = area.x0; x <= area.x1; x += PITCH) {
        if (level === 1 && !onUpperFloor(x, z)) continue;
        if (level === 0 && DRIVEWAYS.some((q) => inRect(q, x, z))) continue;
        let [px, pz] = [x, z];
        let open = openness(level, px, pz);
        if (open === 0) continue;
        // Drift to the middle of the gap.
        for (let k = 0; k < 6 && open < 1.1; k++) {
          let near: Obstacle | null = null;
          eachNear(level, px - 1.5, pz - 1.5, px + 1.5, pz + 1.5, (o) => {
            if (Math.abs(toBox(px, pz, o) - open) >= 1e-6) return false;
            near = o;
            return true;
          });
          if (!near) break;
          const b = near as Obstacle;
          const qx = Math.max(b.x0, Math.min(b.x1, px));
          const qz = Math.max(b.z0, Math.min(b.z1, pz));
          const move = Math.min(0.18, 1.1 - open);
          const nx = px + ((px - qx) / open) * move;
          const nz = pz + ((pz - qz) / open) * move;
          const now = openness(level, nx, nz);
          if (now <= open + 1e-3) break;
          [px, pz, open] = [nx, nz, now];
        }
        if (open >= BODY) found.push({ level, x: px, z: pz, open, n: found.length });
      }
    }
  };
  sweep(0, { x0: -45, z0: -33.2, x1: 61, z1: 87 });
  // The pavement carries on after the car park stops.
  sweep(0, { x0: -78, z0: 84.6, x1: -45.6, z1: 87.4 });
  sweep(0, { x0: 61.6, z0: 84.6, x1: 94, z1: 87.4 });
  sweep(1, { x0: -37.4, z0: -26.4, x1: -4.4, z1: 33.4 });
  found.sort((a, b) => b.open - a.open || a.n - b.n);
  for (const c of found) {
    const r = spacing(c.level, c.x, c.z, c.open);
    let taken = false;
    eachNode(c.level, c.x, c.z, 4, (i, d) => {
      if (d < 0.5 * (r + spacing(c.level, nodes[i].x, nodes[i].z, nodes[i].open))) taken = true;
    });
    if (!taken) plant(c.level, c.x, c.z, c.open);
  }
}

// ---------------------------------------------------------------- edges

interface Edge {
  /** Where it leads. */
  to: number;
  from: number;
  length: number;
  room: number;
  via: 0 | 1 | 2 | 3;
  staff: boolean;
}
/** Edges by the node they arrive at, because the flow maps are solved backwards from the destination. */
const into: Edge[][] = nodes.map(() => []);
const COUNT = nodes.length;

for (let i = 0; i < COUNT; i++) {
  const a = nodes[i];
  const ra = spacing(a.level, a.x, a.z, a.open);
  const near: { j: number; d: number }[] = [];
  eachNode(a.level, a.x, a.z, 9, (j, d) => {
    if (j > i && d < 1.15 * (ra + spacing(a.level, nodes[j].x, nodes[j].z, nodes[j].open)) + 0.75) near.push({ j, d });
  });
  near.sort((p, q) => p.d - q.d || p.j - q.j);
  for (const { j, d } of near.slice(0, 14)) {
    const b = nodes[j];
    const room = clearance(a.level, a.x, a.z, b.x, b.z);
    if (room < BODY) continue;
    const staff = a.staff || b.staff || crossesStaff(a.level, a.x, a.z, b.x, b.z);
    into[j].push({ from: i, to: j, length: d, room, via: WALK, staff });
    into[i].push({ from: j, to: i, length: d, room, via: WALK, staff });
  }
}
for (const { flight, low, high } of handovers) {
  const via = flight.kind === 'escalator' ? ESCALATOR : STAIRS;
  const staff = flight.staffOnly === true;
  const length = Math.hypot(flight.head.x - flight.foot.x, flight.head.z - flight.foot.z);
  const room = flight.width / 2;
  if (flight.runs >= 0) into[high].push({ from: low, to: high, length, room, via, staff });
  if (flight.runs <= 0) into[low].push({ from: high, to: low, length, room, via, staff });
}
into[liftLobby[0]].push({ from: liftLobby[1], to: liftLobby[0], length: 0, room: 0.7, via: BY_LIFT, staff: false });
into[liftLobby[1]].push({ from: liftLobby[0], to: liftLobby[1], length: 0, room: 0.7, via: BY_LIFT, staff: false });

/** What a stretch costs, in metres of ordinary walking. Infinity where this traveller cannot go. */
function cost(e: Edge, mode: Mode): number {
  if (e.staff && mode < CREW) return Infinity;
  const wheels = mode === WITH_CART || mode === HAULING;
  if (e.via === BY_LIFT) return wheels ? 24 : mode === CREW ? 34 : 44;
  if (e.via !== WALK) return wheels ? Infinity : e.via === ESCALATOR ? 14 : mode === CREW ? 15 : 21;
  if (e.room < NEED[mode]) return Infinity;
  const snug = wheels ? e.room - 0.3 : e.room;
  return e.length * (snug < 0.5 ? 1.75 : snug < 0.8 ? 1.3 : snug < 1.2 ? 1.08 : 1);
}

// ---------------------------------------------------------------- flow maps

interface Attachment {
  node: number;
  d: number;
  room: number;
}

/** The nodes somebody standing here could set off towards. */
function attach(level: Level, x: number, z: number): Attachment[] {
  const out: Attachment[] = [];
  // The ends of a flight are inside its own railings. Whoever changes their mind half way up steps off first.
  for (const h of handovers) {
    const end = level === 0 ? h.flight.foot : h.flight.head;
    const d = Math.hypot(end.x - x, end.z - z);
    if (d < 0.4) return [{ node: level === 0 ? h.low : h.high, d: d + 1.15, room: 0.6 }];
  }
  for (const reach of [4.6, 9.5]) {
    const ranked: { i: number; d: number }[] = [];
    eachNode(level, x, z, reach, (i, d) => ranked.push({ i, d }));
    ranked.sort((a, b) => a.d - b.d || a.i - b.i);
    for (const c of ranked) {
      if (out.some((a) => a.node === c.i)) continue;
      const room = clearance(level, x, z, nodes[c.i].x, nodes[c.i].z);
      if (room > 0.12) out.push({ node: c.i, d: c.d, room });
      if (out.length === 9) return out;
    }
    if (out.length >= 3) return out;
  }
  return out;
}

const attachments = new Map<number, Attachment[]>();
function attachmentsOf(p: Poi): Attachment[] {
  let found = attachments.get(p.index);
  if (!found) attachments.set(p.index, (found = attach(p.level, p.x, p.z)));
  return found;
}

interface Flow {
  far: Float32Array;
  next: Int16Array;
}

const heapKey = new Float64Array(COUNT * 16);
const heapNode = new Int32Array(COUNT * 16);
let heapSize = 0;
function push(key: number, node: number): void {
  let i = heapSize++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapKey[up] <= key) break;
    heapKey[i] = heapKey[up];
    heapNode[i] = heapNode[up];
    i = up;
  }
  heapKey[i] = key;
  heapNode[i] = node;
}
function pop(): number {
  const top = heapNode[0];
  const key = heapKey[--heapSize];
  const node = heapNode[heapSize];
  let i = 0;
  for (;;) {
    let kid = i * 2 + 1;
    if (kid >= heapSize) break;
    if (kid + 1 < heapSize && heapKey[kid + 1] < heapKey[kid]) kid++;
    if (heapKey[kid] >= key) break;
    heapKey[i] = heapKey[kid];
    heapNode[i] = heapNode[kid];
    i = kid;
  }
  heapKey[i] = key;
  heapNode[i] = node;
  return top;
}

/** Stepping over a rope costs this many times its length, so people only do it to get out. */
const ROPED = 16;

function solveFlow(to: Poi, mode: Mode, shut: readonly Zone[]): Flow {
  const far = new Float32Array(COUNT).fill(Infinity);
  const next = new Int16Array(COUNT).fill(-1);
  const done = new Uint8Array(COUNT);
  const roped = shut.length > 0 ? nodes.map((n) => shut.some((q) => q.level === n.level && inRect(q.rect, n.x, n.z))) : null;
  heapSize = 0;
  for (const a of attachmentsOf(to)) {
    if (nodes[a.node].staff && mode < CREW && !staffOnly(to.level, to.x, to.z)) continue;
    const d = a.d * (a.room < BODY ? 1.6 : 1);
    if (d < far[a.node]) {
      far[a.node] = d;
      push(d, a.node);
    }
  }
  while (heapSize > 0) {
    const at = pop();
    if (done[at]) continue;
    done[at] = 1;
    for (const e of into[at]) {
      if (done[e.from]) continue;
      const c = cost(e, mode);
      if (c === Infinity) continue;
      const total = far[at] + c * (roped && (roped[at] || roped[e.from]) ? ROPED : 1);
      if (total < far[e.from] - 1e-6) {
        far[e.from] = total;
        next[e.from] = at;
        push(total, e.from);
      }
    }
  }
  return { far, next };
}

/** Areas roped off right now, as the walker sees them. */
export const NOWHERE: readonly ZoneId[] = [];

interface Book {
  flows: Map<number, Flow>;
  routes: Map<number, Route | null>;
  shut: Zone[];
}
const books = new Map<string, Book>();
function bookFor(shut: readonly ZoneId[]): Book {
  const key = shut.length === 0 ? '' : shut.join();
  let book = books.get(key);
  if (!book) {
    // Closures come and go; yesterday's detours are not worth keeping.
    if (books.size > 5) for (const k of books.keys()) if (k !== '') books.delete(k);
    books.set(key, (book = { flows: new Map(), routes: new Map(), shut: shut.map((id) => ZONES[id]) }));
  }
  return book;
}
function flowTo(to: Poi, mode: Mode, book: Book): Flow {
  const key = to.index * 4 + mode;
  let flow = book.flows.get(key);
  if (!flow) book.flows.set(key, (flow = solveFlow(to, mode, book.shut)));
  return flow;
}

// ---------------------------------------------------------------- routes

/** Points to walk through. `room` is how far aside somebody may drift there. */
export interface Route {
  /** x, y, z, via: the last says how this point is reached from the one before. */
  points: number[];
  room: number[];
  length: number;
  /** Metres-equivalent, counting waits: what choosing this way costs. */
  effort: number;
}

const edgeBetween = (a: number, b: number): Edge | undefined => into[b].find((e) => e.from === a);

/** The straight walk, when there is one worth taking. */
function direct(level: Level, ax: number, az: number, to: Poi, mode: Mode, shut: readonly Zone[]): Route | null {
  if (level !== to.level) return null;
  const d = Math.hypot(to.x - ax, to.z - az);
  if (d > 11) return null;
  if (clearance(level, ax, az, to.x, to.z) < (d < 1.6 ? 0.12 : BODY)) return null;
  if (mode < CREW && crossesStaff(level, ax, az, to.x, to.z) && !staffOnly(level, ax, az) && !staffOnly(level, to.x, to.z)) return null;
  if (shut.some((q) => q.level === level && !inRect(q.rect, ax, az) && !inRect(q.rect, to.x, to.z) && segmentHits(ax, az, to.x, to.z, q.rect, 0))) return null;
  return { points: [to.x, to.y, to.z, WALK], room: [0], length: d, effort: d };
}

function solve(level: Level, ax: number, az: number, from: readonly Attachment[], to: Poi, mode: Mode, book: Book): Route | null {
  const straight = direct(level, ax, az, to, mode, book.shut);
  if (straight) return straight;
  const flow = flowTo(to, mode, book);
  let start: Attachment | null = null;
  let least = Infinity;
  for (const a of from) {
    const total = a.d * (a.room < BODY ? 1.6 : 1) + flow.far[a.node];
    if (total < least) {
      least = total;
      start = a;
    }
  }
  if (!start) return null;

  // Walk the map, noting how much room each stretch has.
  const xs = [ax];
  const zs = [az];
  const ys = [floorOf(level)];
  const via = [WALK as number];
  const wide = [start.room];
  let at = start.node;
  let came: number = WALK;
  for (let guard = 0; guard < COUNT; guard++) {
    const n = nodes[at];
    const leaving = flow.next[at];
    const e = leaving >= 0 ? edgeBetween(at, leaving) : undefined;
    // A flight adds the two ends of its slope between the landings.
    xs.push(n.x);
    zs.push(n.z);
    ys.push(floorOf(n.level));
    via.push(came === ESCALATOR || came === STAIRS ? WALK : came);
    wide.push(e ? e.room : 0.5);
    if (!e) break;
    if (e.via === ESCALATOR || e.via === STAIRS) {
      const h = handovers.find((q) => (q.low === e.from && q.high === e.to) || (q.high === e.from && q.low === e.to));
      if (h) {
        const up = h.high === e.to;
        const [p, q] = up ? [h.flight.foot, h.flight.head] : [h.flight.head, h.flight.foot];
        xs.push(p.x, q.x);
        zs.push(p.z, q.z);
        ys.push(floorOf(up ? 0 : 1), floorOf(up ? 1 : 0));
        via.push(WALK, e.via);
        wide.push(e.room, e.room);
      }
    }
    came = e.via;
    at = leaving;
  }
  xs.push(to.x);
  zs.push(to.z);
  ys.push(to.y);
  via.push(WALK);
  wide.push(0);

  // Pull it straight, but never so tight that people scrape along the shelves.
  const keep = [0];
  const last = xs.length - 1;
  let i = 0;
  while (i < last) {
    let best = i + 1;
    if (via[i + 1] === WALK && ys[i] === ys[i + 1]) {
      const l = ys[i] > 2.5 ? 1 : 0;
      let tightest = Infinity;
      for (let j = i + 1; j <= last; j++) {
        if (via[j] !== WALK || ys[j] !== ys[i]) break;
        tightest = Math.min(tightest, wide[j - 1]);
        if (j === i + 1) continue;
        const d = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
        if (d > 34) break;
        const room = clearance(l, xs[i], zs[i], xs[j], zs[j]);
        if (room < Math.min(0.95, tightest - 0.02) && !(room >= BODY && j === last && d < 4)) continue;
        if (room <= 0.12) continue;
        if (mode < CREW && crossesStaff(l, xs[i], zs[i], xs[j], zs[j]) && !staffOnly(l, xs[i], zs[i]) && !staffOnly(l, xs[j], zs[j])) continue;
        if (book.shut.some((q) => q.level === l && segmentHits(xs[i], zs[i], xs[j], zs[j], q.rect, 0) && !inRect(q.rect, xs[i], zs[i]))) continue;
        best = j;
      }
    }
    keep.push(best);
    i = best;
  }

  const points: number[] = [];
  const room: number[] = [];
  let length = 0;
  for (let k = 1; k < keep.length; k++) {
    const [p, q] = [keep[k - 1], keep[k]];
    points.push(xs[q], ys[q], zs[q], via[q]);
    length += Math.hypot(xs[q] - xs[p], zs[q] - zs[p]);
    if (k === keep.length - 1 || ys[q] !== ys[p] || via[q] !== WALK) {
      room.push(via[q] === STAIRS ? 0.45 : via[q] === ESCALATOR ? 0.2 : 0);
      continue;
    }
    const n = keep[k + 1];
    if (via[n] !== WALK) {
      room.push(via[n] === STAIRS ? 0.45 : via[n] === ESCALATOR ? 0.2 : 0);
      continue;
    }
    const l = ys[q] > 2.5 ? 1 : 0;
    const both = Math.min(clearance(l, xs[p], zs[p], xs[q], zs[q]), clearance(l, xs[q], zs[q], xs[n], zs[n]));
    room.push(Math.max(0, Math.min(1.5, both - 0.36)));
  }
  return { points, room, length, effort: least };
}

/** Route between two known places. Cached: the map only ever holds pairs people actually walk. */
export function routeBetween(from: Poi, to: Poi, mode: Mode = ON_FOOT, shut = NOWHERE): Route | null {
  const book = bookFor(shut);
  const key = (from.index * 1024 + to.index) * 4 + mode;
  const hit = book.routes.get(key);
  if (hit !== undefined) return hit;
  const route = solve(from.level, from.x, from.z, attachmentsOf(from), to, mode, book);
  book.routes.set(key, route);
  return route;
}

/** Route from an arbitrary position, for anybody redirected mid-walk. */
export const routeFrom = (level: Level, x: number, z: number, to: Poi, mode: Mode = ON_FOOT, shut = NOWHERE): Route | null =>
  solve(level, x, z, attach(level, x, z), to, mode, bookFor(shut));

/** How far it feels, without working out every step. */
export function effortBetween(from: Poi, to: Poi, mode: Mode = ON_FOOT): number {
  const flow = flowTo(to, mode, bookFor(NOWHERE));
  let least = from.level === to.level && Math.hypot(from.x - to.x, from.z - to.z) < 0.1 ? 0 : Infinity;
  for (const a of attachmentsOf(from)) least = Math.min(least, a.d + flow.far[a.node]);
  return least;
}

/**
 * One person's own version of a route: [x, y, z, via, ...].
 * `lean` is how far to the right of the middle they like to walk, so two
 * streams pass each other the way they do on a pavement.
 */
export function layPath(route: Route, lean: number): number[] {
  const p = route.points;
  const n = route.room.length;
  const path = p.slice();
  for (let i = 0; i < n; i++) {
    const give = route.room[i] * lean;
    if (Math.abs(give) < 0.02) continue;
    const k = i * 4;
    const inX = i > 0 ? p[k] - p[k - 4] : p[k + 4] - p[k];
    const inZ = i > 0 ? p[k + 2] - p[k - 2] : p[k + 6] - p[k + 2];
    const outX = i < n - 1 ? p[k + 4] - p[k] : inX;
    const outZ = i < n - 1 ? p[k + 6] - p[k + 2] : inZ;
    const a = Math.hypot(inX, inZ) || 1;
    const b = Math.hypot(outX, outZ) || 1;
    const hx = inX / a + outX / b;
    const hz = inZ / a + outZ / b;
    const h = Math.hypot(hx, hz);
    if (h < 0.2) continue;
    path[k] -= (hz / h) * give;
    path[k + 2] += (hx / h) * give;
  }
  return path;
}

// ---------------------------------------------------------------- for the tests and the drawing

export const NODES: readonly Readonly<Node>[] = nodes;
export const eachEdge = (visit: (a: Readonly<Node>, b: Readonly<Node>, via: number, room: number) => void): void =>
  into.forEach((list) => list.forEach((e) => visit(nodes[e.from], nodes[e.to], e.via, e.room)));

/** Kinds of place only staff are expected to reach. */
const crewOnly = (p: Poi): boolean => p.kind === 'post' || p.kind === 'work' || p.kind === 'pay';

/** Every place must be reachable from the front door by whoever is meant to be there; used by the layout tests. */
export function unreachablePlaces(): string[] {
  const door = POIS.find((p) => p.id === 'door-in') as Poi;
  return POIS.filter((p) => p !== door && routeBetween(door, p, crewOnly(p) ? CREW : ON_FOOT) === null).map((p) => p.id);
}

/** Does any stretch of this route pass through something solid? Should always be empty. */
export function collisions(from: Poi, route: Route): string[] {
  const out: string[] = [];
  let [x, y, z] = [from.x, from.y, from.z];
  for (let i = 0; i < route.points.length; i += 4) {
    const [nx, ny, nz, via] = route.points.slice(i, i + 4);
    if (via === WALK && ny === y) {
      for (const o of obstaclesOn(y > 2.5 ? 1 : 0)) {
        if (o.kind !== 'furniture' && segmentHits(x, z, nx, nz, o, 0)) out.push(o.id);
      }
    }
    [x, y, z] = [nx, ny, nz];
  }
  return out;
}
