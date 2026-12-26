/**
 * Follow shoppers and photograph it. Needs the dev server.
 *
 *   node scripts/dev/follow.mjs visit  <tag> [minute]              one person from the gate to the gate
 *   node scripts/dev/follow.mjs stages <tag> [minute] [a,b,c]      somebody at each of these moments
 */
import { studio } from './page.mjs';

const [mode = 'stages', tag = 'follow', minute, only = ''] = process.argv.slice(2);
const g = await studio('?scenario=day-one&quality=high', Number(minute ?? (mode === 'visit' ? 300 : 520)));
await g.page.evaluate(() => { const f = window.__fpe; f.game.shot = null; f.game.rig.standAt(-9, 9, 0, 1); f.run(0.5, 1 / 30); });
const shots = [];

if (mode === 'visit') {
  await g.page.evaluate(() => window.__fpe.game.follow(null));
  for (let i = 0, last = ''; i < 900 && shots.length < 40; i++) {
    const st = await g.page.evaluate(() => {
      const f = window.__fpe;
      f.run(1.2, 1 / 30);
      const t = f.game.tail;
      if (!t) return null;
      const x = t.who.shopper;
      return { name: x.name, state: x.state, ride: x.ride, stop: x.stop, y: +t.at.y.toFixed(1), minute: f.session.state.tick % 1440, gone: t.gone };
    });
    if (!st) break;
    const key = `${st.state}${st.ride}${st.stop}${st.y > 0.4 && st.y < 4.6}${st.gone > 0}`;
    if (key === last) continue;
    last = key;
    await g.page.evaluate(() => window.__fpe.run(0.9, 1 / 30));
    shots.push(`${tag}_${String(shots.length + 1).padStart(2, '0')}`);
    await g.shot(shots.at(-1));
    console.log(shots.at(-1), JSON.stringify(st));
  }
} else {
  const STAGES = {
    ride: (x) => x.state === 'riding', arrive: (x) => x.state === 'arriving', up: (x) => x.state === 'walking' && x.y > 1 && x.y < 4 && x.x < -30,
    room: (x) => x.state === 'looking' && x.y > 4, walkup: (x) => x.state === 'walking' && x.y > 4, down: (x) => x.y > 1 && x.y < 4 && x.x > -23 && x.x < -12,
    trolley: (x) => x.state === 'fetching', market: (x) => x.state === 'walking' && x.y < 0.5 && x.x < -6 && x.z < 14, aisle: (x) => x.state === 'walking' && x.x > 8 && x.z < 12,
    pick: (x) => x.state === 'picking', queue: (x) => x.state === 'queued', pay: (x) => x.state === 'paying', eat: (x) => x.state === 'eating', lift: (x) => x.ride === 2,
    out: (x) => x.state === 'outside', load: (x) => x.state === 'loading', seat: (x) => x.state === 'seated',
  };
  for (const [name, test] of Object.entries(STAGES)) {
    if (only && !only.split(',').includes(name)) continue;
    const who = await g.page.evaluate((src) => {
      const f = window.__fpe;
      const test = eval(src);
      for (let i = 0; i < 40; i++) {
        const some = f.session.state.shoppers.filter(test);
        if (some.length) {
          const s = some[Math.floor(some.length / 2)];
          f.game.letGo();
          f.game.rig.followed = null;
          f.game.follow({ kind: 'shopper', id: s.id });
          f.run(4, 1 / 24);
          return `${s.name}, ${s.state}, trolley ${s.trolley}, party of ${s.party.length + 1}`;
        }
        f.run(1.8, 1 / 8);
      }
      return null;
    }, `(${test})`);
    if (!who) { console.log(name, 'nobody'); continue; }
    for (const k of ['', '2']) {
      shots.push(`${tag}_${name}${k}`);
      await g.shot(shots.at(-1));
      await g.page.evaluate(() => window.__fpe.run(3.2, 1 / 24));
    }
    console.log(name, who);
  }
}
await g.done();
console.log(shots.join(' '));
