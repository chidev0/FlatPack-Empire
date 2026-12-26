/** Decides what deserves a pin, an outline or a ring, and in which view. */
import type { CameraRig } from '../render/camera.ts';
import type { Crowd, Figure } from '../render/crowd.ts';
import type { Overlay, PinIcon } from '../render/overlay.ts';
import { DISPLAY_SIZE, displayRect, type Placement, TROLLEY_NEEDS, TURN } from '../sim/display.ts';
import { flooding, POOL } from '../sim/incidents.ts';
import { BAY1, DOORS, LANE, laneX, STORE, UPPER_Y, VALVE_AT, ZONES } from '../sim/layout.ts';
import type { Display, SimState } from '../sim/types.ts';
import type { Guide } from './guide.ts';
import type { Session } from './session.ts';
import { rackBox, type Target } from './targets.ts';

export const INK = {
  cream: 0xf6f0e3,
  amber: 0xe9a72c,
  orange: 0xe66c37,
  red: 0xdc5147,
  green: 0x55b07a,
  violet: 0x8f7fe0,
  teal: 0x4d93bd,
  grey: 0x9aa7b1,
} as const;

export interface Placing {
  at: Pick<Display, 'x' | 'z' | 'rot'>;
  check: Placement;
}

export interface MarkInput {
  session: Session;
  rig: CameraRig;
  crowd: Crowd;
  hover: Target | null;
  selected: Target | null;
  placing: Placing | null;
  guide: Guide | null;
  time: number;
}

const feeling = (mood: number): [PinIcon, number] => (mood > 0.66 ? ['smile', INK.green] : mood < 0.4 ? ['frown', INK.red] : ['flat', INK.amber]);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export function drawMarks(o: Overlay, m: MarkInput): void {
  const { session, rig } = m;
  const s = session.state;
  const floor = 1 - clamp01(rig.lift * 4);
  const tablet = clamp01((rig.lift - 0.75) * 4);
  // Over somebody's shoulder there is nothing to point at but them.
  if (floor > 0 && !rig.followed && !rig.elsewhere) onFoot(o, m, s, floor);
  if (m.guide && floor > 0 && !rig.followed) wayTo(o, m.guide, m.time, floor);
  if (tablet > 0) fromAbove(o, m, s, tablet);
  if (m.placing) placement(o, m.placing, m.time);
  else {
    if (m.selected) outline(o, m, m.selected, INK.amber, 1, tablet > 0.5 ? 3.4 : 2.6);
    if (m.hover && tablet > 0.5) outline(o, m, m.hover, INK.cream, 0.62, 1.8);
  }
}

// ---------------------------------------------------------------- on the floor

function onFoot(o: Overlay, { session, crowd, hover, rig, time }: MarkInput, s: SimState, alpha: number): void {
  const near: Figure[] = [];
  for (const f of crowd.list) {
    if (f.companion || f.distance > 19 || f.distance < 0.9) continue;
    // Behind the camera costs nothing to skip.
    if ((f.x - rig.x) * rig.look.x + (f.z - rig.z) * rig.look.z < 0) continue;
    near.push(f);
  }
  near.sort((a, b) => a.distance - b.distance);
  let shown = 0;
  for (const f of near) {
    const at = { x: f.x + f.dx, y: f.y + (f.staff?.vehicle === 'forklift' ? 2.62 : 1.76 * f.look.scale + 0.1), z: f.z + f.dz };
    const size = Math.max(24, Math.min(54, 250 / (f.distance + 2.4)));
    const fade = alpha * clamp01((19 - f.distance) / 4) * clamp01((f.distance - 0.9) / 0.6);
    if (f.staff) {
      const speaking = session.speaking?.who === f.staff.id;
      const waiting = session.promise?.npc === f.staff.id || session.tickets.some((t) => t.until === Infinity && t.items[0].parsed.addressee === f.staff?.id);
      const grudge = f.staff.named && session.hasSomethingToSay(f.staff.id);
      if (!speaking && !waiting && !grudge) continue;
      const nod = speaking ? Math.sin(time * 9) * 0.012 : 0;
      o.pin({ ...at, y: at.y + nod, icon: waiting ? 'ask' : 'talk', color: waiting ? INK.orange : speaking ? INK.teal : INK.amber, size: size * 1.05, alpha: fade });
      continue;
    }
    if (shown >= 11 || !f.shopper) continue;
    const [icon, color] = feeling(f.mood);
    const targeted = hover?.kind === 'shopper' && hover.id === f.shopper.id;
    // The content majority stay unmarked unless they are close; anyone unhappy is worth seeing across the hall.
    if (icon === 'flat' && f.distance > 9 && !targeted) continue;
    shown++;
    o.pin({ ...at, icon, color, size: targeted ? size * 1.18 : size, alpha: fade });
  }
  if (flooding(s)) {
    const far = Math.hypot(POOL.x - rig.x, POOL.z - rig.z);
    if (far > 9) o.pin({ x: POOL.x, y: 2.5, z: POOL.z, icon: 'water', color: INK.orange, size: 40, alpha: alpha * clamp01((far - 9) / 3) * 0.95, always: far > 20 });
    // The wheel is behind the racks, so it says where it is.
    const wheel = Math.hypot(VALVE_AT.x - rig.x, VALVE_AT.z - rig.z);
    if (!s.flood?.isolated && wheel > 2.6) o.pin({ x: VALVE_AT.x, y: 2.62, z: VALVE_AT.z + 0.3, icon: 'tool', color: INK.orange, size: 36, alpha: alpha * clamp01((wheel - 2.6) / 1.2) * clamp01((30 - wheel) / 6) * 0.95, always: true });
  }
}

// ---------------------------------------------------------------- on the tablet

function fromAbove(o: Overlay, { crowd, session, time, selected }: MarkInput, s: SimState, alpha: number): void {
  const pulse = 1 + Math.max(0, Math.sin(time * 3.2)) * 0.07;
  const pin = (x: number, y: number, z: number, icon: PinIcon, color: number, size: number, urgent = false): void => o.pin({ x, y, z, icon, color, size: urgent ? size * pulse : size, alpha, always: true });
  if (flooding(s)) pin(POOL.x, 2.6, POOL.z, 'water', INK.orange, 50, true);
  if (s.drones) pin(DOORS.dock[s.drones.dock - 1].x - 3.2, 6.6, STORE.z0 - 5, 'drone', INK.violet, 44, true);
  for (const t of s.trucks) if (t.status === 'DOCKED') pin(DOORS.dock[t.dock - 1].x, 4.4, STORE.z0 - 7, 'truck', INK.teal, 38);
  for (const p of s.spills) if (!p.cleaned) pin(p.x, 1, p.z, 'spill', INK.orange, 36, true);
  for (const lane of s.lanes) if (lane.open && lane.faultUntil > s.tick && !lane.longQueue) pin(laneX(lane.id) + LANE.counterDx, 3.9, LANE.counterZ0, 'tool', INK.amber, 36);
  for (const sku of s.day.stockoutSkus) {
    const loc = { 'SHELF-70': 'AISLE_05', 'DESK-120': 'AISLE_02', 'SOFA-300': 'AISLE_01', 'WARD-210': 'AISLE_06', 'MIRR-80': 'AISLE_03', 'LAMP-40': 'AISLE_04', 'BIRCH-PALLET': 'BAY_1', 'BISTRO-PLATE': null, 'CUP-06': null }[sku] as Parameters<typeof rackBox>[0] | null;
    if (!loc || loc === 'BAY_1') continue;
    const b = rackBox(loc);
    pin((b.x0 + b.x1) / 2, 6.8, b.z1 - 2, 'box', INK.red, 36);
  }
  const wanted = new Set<string>();
  if (session.promise) wanted.add(session.promise.npc);
  for (const t of session.tickets) if (t.until === Infinity) wanted.add(t.items[0].parsed.addressee);
  if (session.speaking) wanted.add(session.speaking.who);
  for (const f of crowd.list) {
    if (f.companion) continue;
    const at = { x: f.x + f.dx, y: f.y + 1.9, z: f.z + f.dz };
    if (f.staff) {
      if (wanted.has(f.staff.id)) pin(at.x, at.y, at.z, session.speaking?.who === f.staff.id ? 'talk' : 'ask', session.speaking?.who === f.staff.id ? INK.teal : INK.orange, 36);
    } else if (f.shopper && (f.mood < 0.34 || (selected?.kind === 'shopper' && selected.id === f.shopper.id))) {
      const [icon, color] = feeling(f.mood);
      o.pin({ ...at, icon, color, size: 25, alpha: alpha * 0.95 });
    }
  }
}

/** Chevrons on the floor, one a stride, walking on ahead of you. */
function wayTo(o: Overlay, g: Guide, time: number, alpha: number): void {
  const { path } = g;
  const [every, far] = [0.95, 17];
  let next = 1.3 + ((time * 0.9) % 1) * every;
  let run = 0;
  for (let i = 4; i < path.length && next < far; i += 4) {
    const [ax, ay, az, bx, by, bz] = [path[i - 4], path[i - 3], path[i - 2], path[i], path[i + 1], path[i + 2]];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
    for (; next < run + len && next < far; next += every) {
      const t = (next - run) / len;
      const [x, y, z] = [ax + (bx - ax) * t, ay + (by - ay) * t + 0.03, az + (bz - az) * t];
      const a = alpha * clamp01((next - 1.1) / 0.8) * clamp01((far - next) / 6) * 0.9;
      for (const s of [-1, 1]) o.line([x, y, z], [x - ux * 0.17 + uz * s * 0.17, y, z - uz * 0.17 - ux * s * 0.17], 3.4, INK.amber, a);
    }
    run += len;
  }
}

// ---------------------------------------------------------------- outlines

function outline(o: Overlay, { session, crowd }: MarkInput, t: Target, color: number, alpha: number, width: number): void {
  const s = session.state;
  switch (t.kind) {
    case 'rack': {
      const b = rackBox(t.zone);
      o.box(b.x0 - 0.12, 0.03, b.z0 - 0.12, b.x1 + 0.12, b.h, b.z1 + 0.12, width, color, alpha);
      break;
    }
    case 'zone': {
      const { rect: r, level } = ZONES[t.zone];
      const y = level * UPPER_Y + 0.05;
      o.box(r.x0 + 0.2, y, r.z0 + 0.2, r.x1 - 0.2, y, r.z1 - 0.2, width, color, alpha);
      break;
    }
    case 'lane': {
      const x = laneX(t.id);
      o.box(x - 0.75, 0.04, LANE.headZ - 9.6, x + LANE.counterDx + 1.5, 0.04, LANE.counterZ1 + 0.5, width, color, alpha);
      break;
    }
    case 'dock': {
      const { x } = DOORS.dock[t.id - 1];
      o.box(x - 1.95, 0.04, STORE.z0 - 0.05, x + 1.95, DOORS.dockHeight + 0.1, STORE.z0 + 0.3, width, color, alpha);
      break;
    }
    case 'desk': {
      const r = displayRect(s.display);
      o.box(r.x0 - 0.06, 0.03, r.z0 - 0.06, r.x1 + 0.06, DISPLAY_SIZE.h, r.z1 + 0.06, width, color, alpha);
      break;
    }
    case 'staff':
    case 'shopper': {
      const f = crowd.figures.get(t.kind === 'staff' ? t.id : `s${t.id}`);
      if (f) o.circle(f.x + f.dx, f.y, f.z + f.dz, f.staff?.vehicle === 'forklift' ? 1.7 : 0.62, color);
      break;
    }
    case 'spill': {
      const p = s.spills.find((q) => q.id === t.id);
      if (p) o.circle(p.x, 0.02, p.z, 1.35, color);
      break;
    }
    case 'valve':
    case 'switch':
    case 'lift':
      break;
  }
}

/** The desk's footprint, and the swing a stock trolley needs around the rack corner. */
function placement(o: Overlay, { at, check }: Placing, time: number): void {
  const color = !check.legal ? INK.red : check.blocksTrolley ? INK.orange : INK.green;
  const r = displayRect(at);
  o.box(r.x0, 0.03, r.z0, r.x1, DISPLAY_SIZE.h + 0.05, r.z1, 3, color, 0.95);
  // Which way it faces.
  const [fx, fz] = [Math.sin((at.rot * Math.PI) / 2), Math.cos((at.rot * Math.PI) / 2)];
  const [tipX, tipZ] = [at.x + fx * 1.7, at.z + fz * 1.7];
  o.line([at.x + fx * 0.8, 0.05, at.z + fz * 0.8], [tipX, 0.05, tipZ], 3, color, 0.9);
  for (const side of [-1, 1]) o.line([tipX, 0.05, tipZ], [tipX - fx * 0.35 + fz * side * 0.3, 0.05, tipZ - fz * 0.35 - fx * side * 0.3], 3, color, 0.9);
  // The route: in through the receiving gate, down the front of Bay 1, round the corner post, to the dry side.
  const swing = TROLLEY_NEEDS * 0.62;
  const route: [number, number][] = [[TURN.x + swing, BAY1.z0 - 2.6], [TURN.x + swing, TURN.z - 0.4]];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 - (i / 8) * (Math.PI / 2);
    route.push([TURN.x + Math.sin(a) * swing, TURN.z + Math.cos(a) * swing]);
  }
  route.push([-1, TURN.z + swing], [-1, TURN.z - 3.4]);
  const flow = (time * 1.4) % 1;
  for (let i = 0; i + 1 < route.length; i++) {
    const [a, b] = [route[i], route[i + 1]];
    o.line([a[0], 0.04, a[1]], [b[0], 0.04, b[1]], 2.4, check.blocksTrolley ? INK.orange : INK.green, 0.45 + 0.4 * Math.max(0, Math.cos((i / route.length - flow) * Math.PI * 4)));
  }
}
