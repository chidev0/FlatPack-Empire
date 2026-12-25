/**
 * Draws both floors flat, with every wall, shelf, standing place and route, so
 * the plan can be argued with before anybody models a teapot.
 *
 *   node scripts/plan.ts [out-dir]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { clashes, footprint, FURNITURE, OBSTACLES } from '../src/sim/furniture.ts';
import { CAGE_SLOTS, OVERFLOW, STAGING, ZONES, type Level } from '../src/sim/layout.ts';
import { collisions, eachEdge, NODES, routeBetween, unreachablePlaces, type Mode } from '../src/sim/nav.ts';
import { GUIDE, poi, POIS } from '../src/sim/pois.ts';

const out = process.argv[2] ?? '.qa-screenshots/wave2/plan';
mkdirSync(out, { recursive: true });

const COLORS: Record<string, string> = { wall: '#28251f', rack: '#c58a2b', counter: '#a5482f', furniture: '#c9b79a', void: '#e8edf0', flight: '#9fb4bf', post: '#8b8f92' };
const KIND: Record<string, string> = { look: '#1f6f8b', pick: '#d2691e', queue: '#b03a5b', seat: '#5f9467', order: '#2e7d4f', line: '#2e7d4f', post: '#6a4c93', work: '#444', pay: '#b03a5b', laneExit: '#b03a5b', returns: '#3f8c8c', cart: '#111', car: '#888', door: '#e00', outside: '#e00' };

const routes: [string, string, Mode, string][] = [
  ['bay-12', 'door-in', 0, '#e0218a'],
  ['door-in', 'look-l1-a', 0, '#e0218a'],
  ['look-l1-a', 'look-k2-c', 0, '#e0218a'],
  ['look-k2-c', 'look-w-a', 0, '#e0218a'],
  ['look-w-a', 'look-home-a', 0, '#e0218a'],
  ['look-home-a', 'look-rail-1', 0, '#e0218a'],
  ['look-rail-1', 'order-0', 0, '#e0218a'],
  ['order-0', 'look-table-a', 0, '#e0218a'],
  ['look-table-a', 'pick-1-s2', 0, '#e0218a'],
  ['pick-1-s2', 'queue-4-0', 1, '#e0218a'],
  ['lane-exit-4', 'door-out', 1, '#e0218a'],
  ['door-out', 'bay-12', 1, '#e0218a'],
  ['door-in', 'pick-5-n1', 0, '#0a7d6c'],
  ['look-table-a', 'look-l3-a', 1, '#7a3ff2'],
  ['work-dock2', 'work-bay1-2', 3, '#111'],
  ['work-dock2', 'pick-cups-2', 3, '#111'],
  ['post-staff-room', 'post-office', 2, '#111'],
];

function draw(level: Level): string {
  const [x0, z0, x1, z1] = level === 1 ? [-39, -28, -2, 35] : [-47, -40, 62, 90];
  const k = level === 1 ? 26 : 15;
  const X = (x: number): string => ((x - x0) * k).toFixed(1);
  const Z = (z: number): string => ((z - z0) * k).toFixed(1);
  const parts: string[] = [];
  const box = (q: { x0: number; z0: number; x1: number; z1: number }, fill: string, extra = ''): void => {
    parts.push(`<rect x="${X(q.x0)}" y="${Z(q.z0)}" width="${((q.x1 - q.x0) * k).toFixed(1)}" height="${((q.z1 - q.z0) * k).toFixed(1)}" fill="${fill}" ${extra}/>`);
  };
  parts.push(`<rect width="100%" height="100%" fill="#f6f1e7"/>`);
  for (const z of Object.values(ZONES)) {
    if (z.level !== level) continue;
    box(z.rect, z.map?.color ?? '#ffffff', 'fill-opacity="0.13" stroke="#999" stroke-width="0.6"');
    parts.push(`<text x="${X(z.rect.x0 + 0.2)}" y="${Z(z.rect.z0 + 0.7)}" font-size="${k * 0.5}" fill="#777">${z.id}</text>`);
  }
  for (const o of OBSTACLES) if (o.level === level) box(o, COLORS[o.kind], o.kind === 'void' ? 'fill-opacity="0.8"' : '');
  for (const it of FURNITURE) {
    if (it.level !== level) continue;
    const f = footprint(it);
    parts.push(`<text x="${X((f.x0 + f.x1) / 2)}" y="${Z((f.z0 + f.z1) / 2)}" font-size="${k * 0.26}" text-anchor="middle" fill="#5d4a2f">${it.kind}</text>`);
  }
  if (level === 0) for (const p of [...STAGING, ...OVERFLOW, ...CAGE_SLOTS]) box({ x0: p.x - 0.6, z0: p.z - 0.5, x1: p.x + 0.6, z1: p.z + 0.5 }, 'none', 'stroke="#c80" stroke-width="1"');
  eachEdge((a, b, via) => {
    if (via === 0 && a.level === level) parts.push(`<line x1="${X(a.x)}" y1="${Z(a.z)}" x2="${X(b.x)}" y2="${Z(b.z)}" stroke="#3a7" stroke-width="0.35" stroke-opacity="0.55"/>`);
  });
  for (const n of NODES) if (n.level === level) parts.push(`<circle cx="${X(n.x)}" cy="${Z(n.z)}" r="${k * 0.06}" fill="${n.staff ? '#a33' : '#2a6'}"/>`);
  for (const g of GUIDE) {
    if (g.level === level) parts.push(`<polyline points="${g.points.map(([x, z]) => `${X(x)},${Z(z)}`).join(' ')}" fill="none" stroke="#2f5fd0" stroke-width="2.2" stroke-dasharray="7 5"/>`);
  }
  for (const p of POIS) {
    if (p.level !== level) continue;
    parts.push(`<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="${k * 0.13}" fill="${KIND[p.kind] ?? '#000'}"/>`);
    parts.push(`<line x1="${X(p.x)}" y1="${Z(p.z)}" x2="${X(p.x + Math.sin(p.face) * 0.45)}" y2="${Z(p.z + Math.cos(p.face) * 0.45)}" stroke="${KIND[p.kind] ?? '#000'}" stroke-width="1.4"/>`);
  }
  for (const [a, b, mode, color] of routes) {
    const from = poi(a);
    const route = routeBetween(from, poi(b), mode);
    if (!route) continue;
    let [px, py, pz] = [from.x, from.y, from.z];
    for (let i = 0; i < route.points.length; i += 4) {
      const [x, y, z] = route.points.slice(i, i + 3);
      const on = level === 1 ? py > 2.5 || y > 2.5 : py < 2.5 || y < 2.5;
      if (on) parts.push(`<line x1="${X(px)}" y1="${Z(pz)}" x2="${X(x)}" y2="${Z(z)}" stroke="${color}" stroke-width="2.4" stroke-opacity="0.8"/>`);
      [px, py, pz] = [x, y, z];
    }
  }
  const [w, h] = [(x1 - x0) * k, (z1 - z0) * k];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif">${parts.join('')}</svg>`;
}

writeFileSync(`${out}/ground.svg`, draw(0));
writeFileSync(`${out}/upper.svg`, draw(1));

console.log('nodes', NODES.length, 'places', POIS.length);
console.log('clashes', clashes());
console.log('unreachable', unreachablePlaces());
for (const [a, b, mode] of routes) {
  const route = routeBetween(poi(a), poi(b), mode);
  console.log(`${a} -> ${b} [${mode}]`, route ? `${route.length.toFixed(1)} m, ${route.points.length / 4} points` : 'NO ROUTE', route ? collisions(poi(a), route).join() : '');
}
