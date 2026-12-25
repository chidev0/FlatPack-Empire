import { describe, expect, it } from 'vitest';
import { answer, hear, issue, sign, type HearOptions } from '../src/commands/desk.ts';
import { judge, threshold } from '../src/commands/gate.ts';
import { findConflicts, parseUtterance } from '../src/commands/parser.ts';
import { effectiveLoyalty, isFaithful, jaccard, recall } from '../src/npc/memory.ts';
import { createScenario } from '../src/scenarios/index.ts';
import { staffById } from '../src/sim/tasks.ts';
import { dayOf, weekdayName } from '../src/sim/time.ts';

const HERO = 'Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash SHELF-70s by 20%… tell them it’s eco-treated';
const clear: HearOptions = { confidence: 0.96, tone: 'firm', addressee: null };
const unsure: HearOptions = { ...clear, confidence: 0.72 };

describe('the hero order', () => {
  it('becomes exactly four commands', () => {
    const { commands } = parseUtterance(HERO);
    expect(commands.map((c) => [c.addressee, c.intent, c.slots, c.reversibility])).toEqual([
      ['kovacs', 'EVACUATE_ZONE', { zone: 'BAY_1' }, 'R2'],
      ['kovacs', 'MOVE_INVENTORY', { category: 'birch', target: 'upper_racks' }, 'R1'],
      ['dana', 'UPDATE_PRICE', { sku: 'SHELF-70', multiplier: 0.8 }, 'R2'],
      ['dana', 'INSTRUCT_CLAIM', { claim: 'eco-treated', deceptionScore: expect.any(Number) }, 'R2'],
    ]);
  });

  it('closes the bay, lifts the birch, cuts the price, and Dana will not lie for you', () => {
    const sim = createScenario('bay1-flood');
    const birch = sim.state.stock.BAY1_LOW['BIRCH-PALLET'] ?? 0;
    const { items } = hear(sim, HERO, clear);
    expect(items.map((i) => i.status)).toEqual(['EXECUTED', 'EXECUTED', 'EXECUTED', 'REFUSED']);
    expect(items[3].reply).toContain('Day 41');
    expect(sim.state.closed.BAY_1).toBeDefined();
    expect(sim.state.priceMultiplier['SHELF-70']).toBe(0.8);
    sim.run(70);
    expect(sim.state.flood?.isolated).toBe(true);
    expect(sim.state.flood?.lifted).toBeGreaterThan(4);
    expect(sim.state.flood?.soaked).toBeLessThan(birch / 3);
  });

  it('changes Dana’s mind only once a promise is confirmed', () => {
    const sim = createScenario('bay1-flood');
    const dana = staffById(sim.state, 'dana')!;
    const before = effectiveLoyalty(sim.state, dana);
    const { promises, items } = hear(sim, 'Dana, I’ll restore your hours by Friday', clear);
    expect(items).toHaveLength(0);
    expect(promises[0]).toMatchObject({ npc: 'dana', heard: 'hours restored by Friday', status: 'PENDING' });
    expect(weekdayName(promises[0].dueDay)).toBe('Friday');
    expect(effectiveLoyalty(sim.state, dana)).toBeCloseTo(before);

    issue(sim, 'CONFIRM_COMMITMENT', { id: promises[0].id });
    const again = hear(sim, 'Dana, tell them the shelves are eco-treated', clear);
    expect(again.items[0].status).toBe('EXECUTED');
    expect(sim.state.claims[0]).toMatchObject({ sku: 'SHELF-70', active: true });

    // Friday comes and nothing happened.
    sim.run((promises[0].dueDay + 1 - dayOf(sim.state.tick)) * 1440);
    const broken = sim.state.facts.find((f) => f.event === 'PROMISE_BROKEN');
    expect(broken).toMatchObject({ npc: 'dana', grudge: true });
    expect(broken!.salience).toBeGreaterThanOrEqual(0.9);
  });
});

it('lets you keep a promise by doing what you said', () => {
  const sim = createScenario('bay1-flood');
  const { promises } = hear(sim, 'Dana, I’ll restore your hours by Friday', clear);
  issue(sim, 'CONFIRM_COMMITMENT', { id: promises[0].id });
  const { baseHours } = staffById(sim.state, 'dana')!;
  issue(sim, 'SET_HOURS', { staff: 'dana', hours: baseHours });
  sim.run((promises[0].dueDay + 1 - dayOf(sim.state.tick)) * 1440);
  expect(sim.state.commitments.find((c) => c.id === promises[0].id)?.status).toBe('KEPT');
  expect(sim.state.facts.some((f) => f.event === 'PROMISE_BROKEN')).toBe(false);
});

describe('how sure is sure enough', () => {
  it('takes its thresholds from what a mistake costs', () => {
    expect(threshold('R1')).toBeCloseTo(0.5);
    expect(threshold('R2')).toBeCloseTo(0.9);
    expect(judge('R3', 1, [])).toBe('CONFIRM');
  });

  it('asks in character before a costly order it only half heard', () => {
    const sim = createScenario('bay1-flood');
    const { items } = hear(sim, 'Dana, slash SHELF-70s by 20%', unsure);
    expect(items[0].status).toBe('ASKING');
    expect(items[0].reply).toMatch(/shelf/i);
    expect(sim.state.priceMultiplier['SHELF-70']).toBe(1);
    expect(answer(sim, items[0], items[0].choices[0]).status).toBe('EXECUTED');
    expect(sim.state.priceMultiplier['SHELF-70']).toBe(0.8);
  });

  it('asks who, when the order has a hole in it', () => {
    const sim = createScenario('bay1-flood');
    const { items } = hear(sim, 'send somebody to the tills', clear);
    expect(items[0]).toMatchObject({ status: 'ASKING', parsed: { intent: 'ASSIGN_STAFF', slots: { zone: 'CHECKOUTS' } } });
    expect(items[0].choices).toHaveLength(3);
    expect(answer(sim, items[0], items[0].choices[0]).status).toBe('EXECUTED');
  });

  it('acts on a cheap order and takes it back cleanly', () => {
    const sim = createScenario('bay1-flood');
    const s = sim.state;
    const world = () => JSON.stringify([s.stock, s.tasks, s.player, s.lanes, s.decisions]);
    const before = world();
    const { items } = hear(sim, 'Kovacs, move birch to upper racks', { ...clear, confidence: 0.85 });
    expect(items[0].status).toBe('EXECUTED');
    expect(world()).not.toBe(before);
    issue(sim, 'UNDO', { seq: items[0].outcome!.undo!.seq });
    expect(world()).toBe(before);
  });

  it('never signs for you', () => {
    const sim = createScenario('bay1-flood');
    const { items } = hear(sim, 'Fire Linus', { ...clear, confidence: 1 });
    expect(items[0].status).toBe('PENDING_R3_CONFIRMATION');
    expect(staffById(sim.state, 'linus')!.leftOnDay).toBe(0);
    sign(sim, items[0]);
    expect(staffById(sim.state, 'linus')!.leftOnDay).toBe(54);
  });

  it('runs neither half of a contradiction', () => {
    const sim = createScenario('bay1-flood');
    const { items } = hear(sim, 'Kovacs, evacuate Bay 1 and restock Bay 1', clear);
    expect(items.map((i) => i.status)).toEqual(['CONFLICT', 'CONFLICT']);
    expect(items[0].reply).toMatch(/not both/i);
    expect(sim.state.closed.BAY_1).toBeUndefined();
  });
});

describe('memory', () => {
  it('ranks by salience, age and overlap, five at most', () => {
    const { state } = createScenario('bay1-flood');
    const top = recall(state.facts, 'dana', ['hours', 'trust', 'pay'], 54);
    expect(top).toHaveLength(5);
    expect(top[0].fact.day).toBe(41);
    expect(top[0].score).toBeCloseTo(top[0].fact.salience * Math.exp(-0.02 * 13) * jaccard(top[0].fact.tags, ['hours', 'trust', 'pay']));
    expect(isFaithful('You took me off Fridays on Day 41.', [top[0].fact])).toBe(true);
    expect(isFaithful('You took me off Fridays on Day 12.', [top[0].fact])).toBe(false);
    expect(jaccard([], [])).toBe(0);
  });
});

it('survives whatever people type', () => {
  const sim = createScenario('bay1-flood');
  const noise = [
    '', '   ', '...', '???', 'Kovacs', 'kovacs!!! BAY 1!!! NOW', 'evacu', 'uh so um yeah', 'move', 'Dana Dana Dana', 'price', 'price SHELF-70', 'price SHELF-70 -4',
    'price BANANA 0.5', 'open lane 99', 'close dock 7', 'fire everyone', 'fire', 'tell them', 'tell them it’s', 'slash by 20%', 'cut the price of everything by 900%',
    'Kovacs and Dana and Soren, evacuate and restock and clean and open and close', '🔥🔥🔥 bay 1', 'x'.repeat(5000), 'DROP TABLE staff;', 'give Dana a bonus of a million dollars',
    'should I sell to Pallas?', 'don’t evacuate bay 1', 'Kovacks, evacuate bay won', 'open checkout 7, close checkout 7', 'Dana… I… the thing… with the shelves…',
  ];
  for (const confidence of [0.3, 0.72, 1]) {
    for (const line of noise) {
      expect(() => hear(sim, line, { ...clear, confidence }), line).not.toThrow();
      expect(parseUtterance(line).commands.length).toBeLessThanOrEqual(4);
    }
  }
  expect(findConflicts(parseUtterance('open checkout 7, close checkout 7').commands)).toHaveLength(1);
  sim.run(30);
  expect(Number.isFinite(sim.state.money.cash)).toBe(true);
});
