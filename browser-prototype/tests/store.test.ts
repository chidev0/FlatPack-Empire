import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/scenarios/index.ts';
import { SKUS, STOCK_LOCATIONS } from '../src/sim/catalog.ts';
import { CONFIG } from '../src/sim/config.ts';
import { checkPlacement, LAYOUTS } from '../src/sim/display.ts';
import { closeZone } from '../src/sim/incidents.ts';
import { inRect, ZONES } from '../src/sim/layout.ts';
import { unreachablePlaces } from '../src/sim/nav.ts';
import { guestsInside } from '../src/sim/shoppers.ts';
import { evaluateEnding, openNight } from '../src/sim/story.ts';
import type { SimState } from '../src/sim/types.ts';

/** Every unit is on a shelf, in a cart, in somebody's hands, sold, or written off. Every pallet and trolley too. */
function expectNothingLost(s: SimState): void {
  for (const sku of SKUS) {
    const f = s.flow[sku];
    const held =
      STOCK_LOCATIONS.reduce((n, loc) => n + (s.stock[loc][sku] ?? 0), 0) +
      s.shoppers.reduce((n, x) => n + x.cart.filter((c) => c === sku).length, 0) +
      s.staff.reduce((n, x) => n + (x.load === sku ? x.loadUnits : 0), 0);
    expect(held, sku).toBe(f.initial + f.received + f.refunded - f.sold - f.writtenOff);
    for (const loc of STOCK_LOCATIONS) {
      const units = s.stock[loc][sku] ?? 0;
      expect(units).toBeGreaterThanOrEqual(0);
      const lots = s.lots[loc][sku] ?? [];
      expect(lots.reduce((n, v, i) => n + (i % 2 ? v : 0), 0), `${loc} ${sku} lots`).toBe(units);
    }
  }
  const t = s.freight;
  const underway = s.trucks.reduce((n, x) => n + x.cargo.size(), 0) + s.floor.filter((f) => f.area !== 'cage').length + s.staff.filter((x) => x.pallet).length + (s.hands.pallet ? 1 : 0);
  expect(underway + t.good + t.damaged + t.second, 'pallets').toBe(t.sent);
  expect(trolleys(s), 'trolleys').toEqual(CONFIG.trolleys.carts + CONFIG.trolleys.flatbeds);
}

const trolleys = (s: SimState): number =>
  s.trolleys.carts +
  s.trolleys.flatbeds +
  s.trolleys.out.reduce((n, o) => n + o.carts + o.flatbeds, 0) +
  s.shoppers.filter((x) => x.trolley === 'cart' || x.trolley === 'flatbed').length +
  s.staff.reduce((n, x) => n + x.train, 0);

describe('the store', () => {
  it('starts Day 54 at 11:42 with everything going wrong at once', () => {
    const s = createScenario('bay1-flood').state;
    expect(s.staff.filter((x) => x.onDuty)).toHaveLength(34);
    expect(s.flood?.level).toBeGreaterThan(0.3);
    expect(s.drones?.dock).toBe(1);
    expect(s.lanes[3].longQueue).toBe(true);
    expect(s.trucks.find((t) => t.dock === 2)?.status).toBe('DOCKED');
    expectNothingLost(s);
  });

  it('plays the same way twice, and keeps honest books for ninety days', () => {
    const play = (): SimState => {
      const sim = createScenario('day-one', { seed: 77 });
      for (let d = 0; d < 90; d++) {
        // Hourly, so a pallet cannot go missing at noon and turn up by midnight.
        for (let h = 0; h < 24; h++) {
          sim.run(60);
          expectNothingLost(sim.state);
        }
      }
      return sim.state;
    };
    const a = play();
    const b = play();
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.ending).not.toBeNull();
    for (const d of a.money.history) expect(d.closing).toBe(d.opening + d.revenue - d.cogs - d.wages - d.fixed - d.interest + d.night);
  });

  it('has no place anyone could get stuck', () => {
    expect(unreachablePlaces()).toEqual([]);
  });

  it('keeps shoppers out of a roped-off bay while the crew works in it', () => {
    const sim = createScenario('bay1-flood');
    closeZone(sim.state, 'BAY_1', 'player');
    sim.run(12);
    let [strays, crew] = [0, 0];
    for (let i = 0; i < 30; i++) {
      sim.run(1);
      // The living room next door has its only doorway at the rope, so the first metre doesn't count.
      strays += sim.state.shoppers.filter((p) => p.state !== 'outside' && inRect(ZONES.BAY_1.rect, p.x, p.z, -1)).length;
      crew += sim.state.staff.filter((p) => p.onDuty && inRect(ZONES.BAY_1.rect, p.x, p.z)).length;
    }
    expect(strays).toBe(0);
    expect(crew).toBeGreaterThan(30);
  });

  it('opens at night for people who are in nobody’s numbers', () => {
    const sim = createScenario('bay1-flood');
    sim.run(22 * 60 - (11 * 60 + 42) + 5);
    const { visitors } = sim.state.day;
    openNight(sim.state);
    sim.state.night.raidTick = 0;
    sim.run(90);
    expect(guestsInside(sim.state)).toBeGreaterThan(5);
    expect(sim.state.staff.filter((p) => p.onDuty && !p.clockingOff).map((p) => p.id).sort()).toEqual(['idris', 'kovacs', 'priya']);
    expect(sim.state.day.visitors).toBe(visitors);
    sim.run(6 * 60);
    expect(guestsInside(sim.state)).toBe(0);
    expectNothingLost(sim.state);
  });

  it('knows a blocked corner and a blocked exit', () => {
    expect(checkPlacement(LAYOUTS.aisle)).toMatchObject({ legal: true, blocksTrolley: true });
    expect(checkPlacement(LAYOUTS.tucked)).toMatchObject({ legal: true, blocksTrolley: false });
  });

  it('ends the way it was run', () => {
    const rep = { commercial: 0.8, people: 0.5, quality: 0.5 };
    expect(evaluateEnding(rep, 1, 30_000_000, 0, 90)?.id).toBe('BANKRUPTCY');
    expect(evaluateEnding(rep, 5, 1, 7, 40)?.id).toBe('BANKRUPTCY');
    expect(evaluateEnding(rep, 5, 1, 0, 90)?.id).toBe('DOMINANT_COMMERCIAL');
    expect(evaluateEnding({ commercial: 0.7, people: 0.7, quality: 0.71 }, 5, 1, 0, 90)?.id).toBe('TRI_AXIS');
    expect(evaluateEnding({ commercial: 0.6, people: 0.55, quality: 0.58 }, 5, 1, 0, 90)?.id).toBe('HOLDOUT');
  });
});
