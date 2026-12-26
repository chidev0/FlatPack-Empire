/** What people push, and what is on it. */
import type { Sku } from '../sim/catalog.ts';
import type { Shopper, Staff } from '../sim/types.ts';
import { BOX, pile, type Props } from './props.ts';
import { GRIP, type Grip } from './vehicles.ts';

export type Wheels = 'cart' | 'flatbed' | 'jack' | 'pram' | 'train';

/** How far ahead of its owner the middle of each one is. Close enough to push, far enough not to kick. */
export const LEAD: Readonly<Record<Wheels, number>> = { cart: 0.9, flatbed: 0.99, jack: 1.0, pram: 0.8, train: 0.9 };
export const HANDLE: Readonly<Record<Wheels, Grip>> = { ...GRIP, train: GRIP.cart };
/** Radians a second it can be swung round, empty and full. */
export const SWING: Readonly<Record<Wheels, readonly [number, number]>> = { cart: [3, 2], flatbed: [2.3, 1.4], jack: [2.4, 1.3], pram: [3.2, 3.2], train: [1.4, 1] };

const HALF = Math.PI / 2;

/** Goods as they sit in a wire trolley: size, long side first. */
const IN_CART: Partial<Record<Sku, readonly [number, number, number]>> = {
  'SHELF-70': [0.42, 0.26, 0.7], 'LAMP-40': [0.36, 0.34, 0.36], 'MIRR-80': [0.09, 0.56, 0.7], 'DESK-120': [0.14, 0.5, 0.86], 'CUP-06': [0.3, 0.17, 0.22],
};

export const wheelsOf = (staff: Staff | null, shopper: Shopper | null): Wheels | null => {
  if (staff) return staff.train > 0 ? 'train' : staff.vehicle === 'jack' ? 'jack' : null;
  if (!shopper) return null;
  return shopper.trolley === 'cart' ? 'cart' : shopper.trolley === 'flatbed' ? 'flatbed' : shopper.wheels ? 'pram' : null;
};

/** 0 is an empty trolley, 1 is six hundred kilos and a wet floor. */
export function burdenOf(staff: Staff | null, shopper: Shopper | null, kind: Wheels): number {
  if (kind === 'pram') return 0.05;
  if (staff) return kind === 'train' ? 0.25 + staff.train * 0.07 : staff.pallet || staff.load ? 0.95 : 0.12;
  const n = (shopper?.cart.length ?? 0) + (shopper?.bought.length ?? 0);
  return Math.min(1, n * (kind === 'flatbed' ? 0.42 : 0.16));
}

/** A pallet's worth of one product, as far as anybody can see from the front. */
export function stack(props: Props, sku: Sku, units: number, x: number, y: number, z: number, yaw: number, seed: number): void {
  if (sku === 'BIRCH-PALLET') {
    for (let i = 0; i < Math.min(2, units); i++) props.bundles.put(x, y + i * 0.88, z, yaw + HALF, 1, 1, 1, seed);
    return;
  }
  props.pallets.put(x, y, z, yaw + HALF, 1, 1, 1, seed);
  pile(props.loads, sku, Math.min(10, Math.max(2, Math.ceil(units / 2))), x, y + 0.142, z, yaw, Math.floor(seed * 50), [0.98, 1.2]);
}

export function drawWheels(props: Props, kind: Wheels, staff: Staff | null, shopper: Shopper | null, x: number, y: number, z: number, yaw: number, seed: number): void {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  if (kind === 'pram') {
    const tint = seed < 0.33 ? [0.12, 0.24, 0.2] : seed < 0.66 ? [0.5, 0.33, 0.1] : [0.16, 0.2, 0.28];
    props.prams.put(x, y, z, yaw, 1, 1, 1, seed, tint[0], tint[1], tint[2]);
    return;
  }
  if (kind === 'train') {
    const n = staff?.train ?? 1;
    for (let i = 0; i < n; i++) props.carts.put(x + s * i * 0.3, y, z + c * i * 0.3, yaw, 1, 1, 1, i / 11);
    return;
  }
  if (kind === 'jack') {
    // Pumped up a hand's breadth when there is something on it.
    const full = staff !== null && (staff.pallet !== null || staff.load !== null);
    props.jacks.put(x, y + (full ? 0.035 : 0), z, yaw, 1, 1, 1, seed);
    const [px, pz] = [x + s * 0.3, z + c * 0.3];
    if (staff?.pallet) props.pallet(staff.pallet, px, y + 0.085, pz, yaw);
    else if (staff?.load) stack(props, staff.load, Math.max(1, staff.loadUnits), px, y + 0.085, pz, yaw, seed);
    return;
  }
  const goods = shopper ? [...shopper.cart, ...shopper.bought] : [];
  const salt = Math.floor(seed * 97);
  if (kind === 'flatbed') {
    props.flatbeds.put(x, y, z, yaw, 1, 1, 1, seed);
    let top = y + 0.256;
    for (const sku of goods.slice(0, 5)) {
      if (sku === 'BIRCH-PALLET') {
        props.bundles.put(x + s * 0.12, top, z + c * 0.12, yaw + HALF, 0.92, 0.72, 0.62, seed);
        top += 0.64;
        continue;
      }
      const size = BOX[sku];
      if (!size) continue;
      pile(props.loads, sku, 1, x + s * 0.12, top, z + c * 0.12, yaw, salt + goods.length, [0.7, 1.3]);
      top += size[1];
    }
    return;
  }
  props.carts.put(x, y, z, yaw, 1, 1, 1, seed);
  let slot = 0;
  let floor = 0;
  for (const sku of goods.slice(0, 6)) {
    const size = IN_CART[sku];
    if (!size) continue;
    const flat = size[0] < 0.2;
    const ox = flat ? (slot % 2 ? 0.17 : -0.17) : size[0] < 0.34 ? (slot % 2 ? 0.1 : -0.08) : 0;
    const oz = flat ? 0 : size[2] < 0.5 ? (slot % 2 ? 0.2 : -0.18) : 0.02;
    props.loads.put(x + ox * c + oz * s, y + 0.57 + (flat ? 0 : floor), z - ox * s + oz * c, yaw + (((salt + slot) % 5) - 2) * 0.03, size[0], size[1], size[2], seed, 0.98, 0.95, 0.9, -1);
    if (!flat && slot % 2) floor += 0.27;
    slot++;
  }
  if (goods.length > 0 && seed < 0.72) {
    const t = seed < 0.45 ? [0.86, 0.5, 0.07] : [0.09, 0.27, 0.42];
    props.bags.put(x - s * 0.06, y + 0.6 + Math.min(0.2, slot * 0.07), z - c * 0.06, yaw + 0.2, 1, 0.8 + Math.min(0.5, slot * 0.14), 1, seed, t[0], t[1], t[2]);
  }
}
