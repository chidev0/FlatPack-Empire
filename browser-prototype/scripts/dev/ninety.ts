/** Ninety days without lifting a finger, twice: speed (contract: under 10 s), same ending from the same seed, and what doing nothing costs. */
import { createHash } from 'node:crypto';
import { createScenario } from '../../src/scenarios/index.ts';

for (let n = 0; n < 2; n++) {
  const sim = createScenario('day-one', {});
  const from = performance.now();
  sim.run(1440 * 90);
  const ms = Math.round(performance.now() - from);
  const { money, shoppers, cars } = sim.state;
  const sum = (key: 'visitors' | 'revenue'): number => money.history.reduce((t, d) => t + d[key], 0);
  const hash = createHash('sha1').update(JSON.stringify(sim.state)).digest('hex').slice(0, 12);
  console.log(`${ms} ms | state ${hash} | $${Math.round(money.cash / 100)} against $${money.debt / 100} owed | ${sum('visitors')} visitors, $${Math.round(sum('revenue') / 100)} taken | ${shoppers.length} shoppers and ${cars.length} cars left behind`);
}
