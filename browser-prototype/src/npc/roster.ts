/** Who works here. Twelve people with names and histories, thirty more who make the store run. */
import type { Role } from '../sim/types.ts';

export interface Person {
  id: string;
  name: string;
  title: string;
  role: Role;
  /** Minutes after 04:00. */
  shift: number;
  /** Where they stand when nothing is on fire, in order of preference. */
  posts: readonly string[];
  skill: number;
  morale: number;
  loyalty: number;
  named: boolean;
}

const POSTS: Record<Role, readonly string[]> = {
  floor: ['post-floor-living', 'post-market', 'post-floor-work', 'post-greeter', 'post-floor-rooms', 'post-market-b', 'post-door', 'post-floor-kitchens', 'post-market-c', 'post-floor-home', 'post-arrivals', 'post-landing'],
  cashier: ['post-service', 'post-checkout-help', 'post-checkout-rover', 'post-checkout-rover-b'],
  warehouse: ['post-receiving-c', 'post-bay2-north', 'post-aisles', 'post-receiving-b', 'post-receiving-d', 'post-bay2-south', 'post-aisles-b', 'post-receiving-e'],
  forklift: ['post-forklift-park', 'post-forklift-park-b'],
  inventory: ['post-inventory', 'post-aisles', 'post-aisles-b'],
  returns: ['post-returns-staff-0', 'post-returns-staff-1', 'post-returns-staff-2'],
  bistro: ['post-snack', 'post-kitchen-1', 'post-kitchen-2', 'post-kitchen-0', 'post-kitchen-3'],
  lead: ['post-service'],
};

const named = (
  id: string,
  name: string,
  title: string,
  role: Role,
  shift: number,
  skill: number,
  morale: number,
  loyalty: number,
  posts: readonly string[] = POSTS[role],
): Person => ({ id, name, title, role, shift, posts, skill, morale, loyalty, named: true });

const NAMED: readonly Person[] = [
  named('kovacs', 'Kovacs', 'Warehouse & Dock Lead', 'lead', 60, 0.88, 0.62, 0.74, ['post-receiving', 'work-staging-3']),
  named('linus', 'Linus', 'Forklift · Receiving', 'forklift', 60, 0.76, 0.66, 0.6),
  named('bram', 'Bram', 'Warehouse Hand', 'warehouse', 60, 0.64, 0.58, 0.55),
  named('dana', 'Dana', 'Floor Lead · Showroom', 'lead', 240, 0.86, 0.6, 0.68, ['post-crossing', 'post-landing']),
  named('soren', 'Soren', 'Checkout Supervisor', 'lead', 240, 0.8, 0.63, 0.66, ['post-checkout-lead', 'post-checkout-help']),
  named('priya', 'Priya', 'Inventory Specialist', 'inventory', 180, 0.9, 0.67, 0.64),
  named('maren', 'Maren', 'Returns & Damages', 'returns', 240, 0.78, 0.6, 0.62),
  named('tove', 'Tove', 'Cashier', 'cashier', 240, 0.72, 0.64, 0.58),
  named('idris', 'Idris', 'Kitchen Lead', 'bistro', 240, 0.82, 0.7, 0.66, ['post-kitchen-1']),
  named('hana', 'Hana', 'Cashier', 'cashier', 360, 0.7, 0.66, 0.6),
  named('yusuf', 'Yusuf', 'Showroom Host', 'floor', 360, 0.71, 0.68, 0.6),
  named('oskar', 'Oskar', 'Evening Cashier', 'cashier', 600, 0.69, 0.6, 0.57),
];

/** The rest of the crew: role and shift start for each. */
const CREW: readonly [string, Role, number][] = [
  ['Mikkel', 'warehouse', 60], ['Sunniva', 'warehouse', 60], ['Torben', 'warehouse', 60], ['Anja', 'warehouse', 60], ['Rasmus', 'forklift', 60],
  ['Liv', 'cashier', 240], ['Eskil', 'cashier', 240], ['Marit', 'floor', 240], ['Jorn', 'floor', 240], ['Selma', 'floor', 240], ['Birk', 'bistro', 240], ['Kaja', 'bistro', 600],
  ['Nils', 'cashier', 360], ['Runa', 'cashier', 360], ['Espen', 'floor', 360], ['Halvor', 'floor', 360], ['Silje', 'floor', 360], ['Dag', 'warehouse', 360],
  ['Frida', 'warehouse', 360], ['Vilde', 'warehouse', 360], ['Geir', 'forklift', 360], ['Astri', 'bistro', 360], ['Loke', 'returns', 360],
  ['Ylva', 'cashier', 600], ['Sten', 'cashier', 600], ['Moa', 'cashier', 360], ['Pelle', 'floor', 600], ['Disa', 'floor', 600], ['Arne', 'warehouse', 600], ['Gry', 'bistro', 600],
];

const TITLES: Record<Role, string> = {
  floor: 'Showroom Host',
  cashier: 'Cashier',
  warehouse: 'Warehouse Hand',
  forklift: 'Forklift Driver',
  inventory: 'Inventory',
  returns: 'Returns Desk',
  bistro: 'Kitchen',
  lead: 'Lead',
};

export const ROSTER: readonly Person[] = [
  ...NAMED,
  ...CREW.map(([name, role, shift], i): Person => ({
    id: name.toLowerCase(),
    name,
    title: TITLES[role],
    role,
    shift,
    posts: POSTS[role],
    skill: 0.52 + ((i * 7) % 10) * 0.03,
    morale: 0.54 + ((i * 3) % 7) * 0.025,
    loyalty: 0.48 + ((i * 5) % 9) * 0.02,
    named: false,
  })),
];

export const personById = (id: string): Person | undefined => ROSTER.find((p) => p.id === id);
