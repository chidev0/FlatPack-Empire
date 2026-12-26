/**
 * The car park, headless: node scripts/dev/traffic.ts [days]
 *
 * Do cars overlap, do people walk through them, how long does anybody wait, and
 * does everybody leave in their own car with their own shopping?
 */
import { carPose } from '../../src/sim/arrivals.ts';
import { createScenario } from '../../src/scenarios/index.ts';
import type { Car } from '../../src/sim/types.ts';

const days = Number(process.argv[2] ?? 5);
const sim = createScenario('day-one', {});
const s = sim.state;
const [half, wide] = [2.24, 0.86];
const cars = new Map<string, { n: number; deep: number; at: string }>();
const feet = new Set<string>();
const held: number[] = [];
const came = new Map<number, { car: number; look: number }>();
const drivers = { left: 0, wrongCar: 0, loadedRight: 0, loadedWrong: 0 };
let most = 0;

for (let i = 0; i < 1440 * days; i++) {
  const before = new Map(s.shoppers.map((x) => [x.id, x]));
  const parked = new Map(s.cars.map((c) => [c.id, c]));
  sim.tick();
  const when = `day ${Math.floor(s.tick / 1440) + 1}, minute ${s.tick % 1440}`;

  // Who came in what, and who left in it.
  for (const x of s.shoppers) {
    const c = x.travel === 'car' && !came.has(x.id) ? s.cars.find((k) => k.id === x.car) : undefined;
    if (c) came.set(x.id, { car: c.id, look: c.look });
    before.delete(x.id);
  }
  for (const x of before.values()) {
    if (x.travel !== 'car') continue;
    const [was, c] = [came.get(x.id), parked.get(x.car)];
    drivers.left++;
    if (!was || !c || c.id !== was.car || c.look !== was.look) drivers.wrongCar++;
    const packed = x.diary.find((m) => m.what === 'packed')?.n ?? 0;
    if (packed) drivers[c?.load.length === packed ? 'loadedRight' : 'loadedWrong']++;
  }

  const moving = s.cars.filter((c) => c.phase !== 'parked' && !(c.phase === 'leaving' && c.run === 0));
  most = Math.max(most, moving.length);
  for (const c of s.cars) if (c.held > 0) held.push(c.held);
  const afoot = s.shoppers.filter((w) => w.z > 48 && (w.state === 'arriving' || w.state === 'outside' || w.state === 'cartBack'));
  for (const alpha of [0.25, 0.5, 0.75, 1]) {
    const pose = (c: Car) => ({ c, ...carPose(c, c.prun + (c.run - c.prun) * alpha) });
    const now = moving.map(pose);
    for (const [a, p] of now.entries()) {
      const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
      for (const w of afoot) {
        const dx = w.px + (w.x - w.px) * alpha - p.x;
        const dz = w.pz + (w.z - w.pz) * alpha - p.z;
        if (w.car !== p.c.id && Math.abs(dx * sin + dz * cos) < 2.3 && Math.abs(dx * cos - dz * sin) < 0.95) feet.add(`${w.id}/${p.c.id}`);
      }
      for (const q of now.slice(a + 1)) {
        const [dx, dz] = [q.x - p.x, q.z - p.z];
        if (dx * dx + dz * dz > 25) continue;
        let gap = -9;
        for (const yaw of [p.yaw, p.yaw + Math.PI / 2, q.yaw, q.yaw + Math.PI / 2]) {
          const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
          const reach = (y: number): number => half * Math.abs(Math.sin(y) * ux + Math.cos(y) * uz) + wide * Math.abs(Math.cos(y) * ux - Math.sin(y) * uz);
          gap = Math.max(gap, Math.abs(dx * ux + dz * uz) - reach(p.yaw) - reach(q.yaw));
        }
        if (gap >= 0) continue;
        const key = `${p.c.id}/${q.c.id}`;
        const was = cars.get(key);
        cars.set(key, { n: (was?.n ?? 0) + 1, deep: Math.min(was?.deep ?? 0, gap), at: was?.at ?? `${when}: ${p.c.phase} and ${q.c.phase} at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})` });
      }
    }
  }
}

held.sort((a, b) => a - b);
console.log(`${days} days, seed ${s.seed ?? '?'}`);
console.log(`cars that overlap:      ${cars.size} pairs`);
for (const v of [...cars.values()].sort((a, b) => a.deep - b.deep).slice(0, 10)) console.log(`   ${(-v.deep).toFixed(2)} m deep, ${v.n} quarter-minutes, ${v.at}`);
console.log(`people inside a car:    ${feet.size} pairs of a person and a car`);
console.log(`minutes spent waiting:  ${held.length} in all, 95% under ${held[Math.floor(held.length * 0.95)] ?? 0}, longest ${held.at(-1) ?? 0}; at most ${most} cars moving at once`);
console.log(`drivers who went home:  ${drivers.left}, ${drivers.wrongCar} in the wrong car; shopping in the boot right ${drivers.loadedRight}, wrong ${drivers.loadedWrong}`);
