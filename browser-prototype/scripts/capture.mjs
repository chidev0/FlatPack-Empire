/** Photographs the built game. Run `npm run build` first, then `npm run qa:shots`. Exits 1 if the page logs an error. */
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const OUT = new URL('../.qa-screenshots/', import.meta.url).pathname;
const executablePath = process.env.CHROMIUM ?? `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const HERO = 'Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash SHELF-70s by 20%… tell them it’s eco-treated';

const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const problems = [];

async function open(query, width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(`${query}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${query}: ${e.stack ?? e}`));
  await page.goto(`http://localhost:4179/${query}`);
  await page.waitForFunction(() => window.__fpe?.ready, null, { timeout: 90_000 });
  /** Run something in the game, let the interface settle, take the picture. */
  const shot = async (name, act, arg) => {
    await page.evaluate(act, arg);
    await page.waitForTimeout(700);
    await page.evaluate(() => window.__fpe.run(0.2));
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${OUT}${name}.png` });
    console.log(`  ${name}.png`);
  };
  return { page, shot };
}

const title = await open('');
await title.page.waitForTimeout(6000);
await title.page.screenshot({ path: `${OUT}00_title.png` });
await title.page.close();

const { page, shot } = await open('?start');
await shot('01_fp_bay1_flood', () => { const f = window.__fpe; f.hold(); f.run(1.5); });
await shot('02_fp_npc_inspector', () => {
  const f = window.__fpe;
  const at = f.world.crowd.figures.get('dana');
  f.game.rig.standAt(at.x + 1.5, at.z + 1.2, Math.atan2(-1.5, -1.2));
  f.run(0.6);
  f.game.select({ kind: 'staff', id: 'dana' });
  f.session.chat('dana', 'SMALL_TALK');
  f.run(1.6);
});
await shot('04_iso_overview', () => { const f = window.__fpe; f.game.select(null); f.hud.flip(); f.run(3.2); });
await shot('05_iso_aisle_inspector', () => { const f = window.__fpe; f.hud.show(6.5, -19, { kind: 'rack', zone: 'AISLE_05' }); f.run(1.8); });
await shot('06_ledger', () => { const f = window.__fpe; f.game.select(null); f.hud.pages.open('money'); f.run(0.4); });
await shot('03_fp_hero_utterance', (hero) => {
  const f = window.__fpe;
  f.hud.pages.close();
  f.hud.flip();
  f.run(2.6);
  f.game.rig.standAt(-34.4, 0.6, 0.22);
  f.session.say(hero, null);
  f.run(1.8);
}, HERO);
await shot('07_r3_modal', () => { const f = window.__fpe; f.session.order('FIRE_STAFF', { staff: 'dana' }, 'kovacs'); f.run(1.2); });
await page.close();

const small = await open('?start', 1280, 720);
await small.shot('08_fp_1280x720', () => { const f = window.__fpe; f.hold(); f.run(1.5); });
await small.shot('09_iso_1280x720', () => { const f = window.__fpe; f.hud.flip(); f.run(3.2); });
// The sound only exists after a key press: start it, let the game run by itself, and see that it keeps going.
await small.page.evaluate(() => window.__fpe.hold(false));
await small.page.keyboard.press('Shift');
await small.page.waitForTimeout(4000);
console.log('  sound:', await small.page.evaluate(() => window.__fpe.sound.live?.state ?? 'never started'));
await small.page.close();

const first = await open('?scenario=day-one');
await first.shot('10_day_one', () => { const f = window.__fpe; f.hold(); f.run(1.5); });

await first.page.close();

// The same Saturday, seen through to midnight.
const late = await open('?start');
await late.shot('11_fp_birches', () => {
  const f = window.__fpe;
  f.hold();
  f.run(1);
  f.game.rig.standAt(0.9, 15.4, 2.35);
  f.game.rig.pitch = 0.1;
  f.run(1.4);
});
await late.shot('12_fp_checkouts', () => { const f = window.__fpe; f.game.rig.standAt(11.6, 5.4, 1.2); f.game.rig.pitch = 0.05; f.run(1.4); });
await late.shot('13_fp_dock_drones', () => {
  const f = window.__fpe;
  f.game.rig.standAt(-32.2, 25, 0.02);
  f.game.rig.pitch = 0.1;
  f.run(7);
});
await late.shot('14_incident_report', () => {
  const f = window.__fpe;
  f.game.rig.standAt(-34.4, 0.6, 0.22);
  f.session.order('EVACUATE_ZONE', { zone: 'BAY_1' }, 'kovacs');
  f.session.setSpeed(4);
  for (let i = 0; i < 90 && !f.session.state.flood?.resolvedAt; i++) f.run(1, 1 / 12);
  f.session.setSpeed(1);
  f.run(1);
  f.hud.forms.report();
  f.run(0.4);
});
await late.shot('15_day_sheet', () => {
  const f = window.__fpe;
  f.hud.forms.key('Escape');
  f.run(0.4);
  // Jump to the last minute, then let the doors close by themselves.
  f.session.sim.run(1079 - (f.session.state.tick % 1440));
  f.run(1.6);
});
await late.shot('16_fp_night_shift', () => {
  const f = window.__fpe;
  f.hud.forms.key('Escape');
  f.run(0.4);
  f.session.order('OPEN_NIGHT_SHIFT', {}, 'kovacs');
  f.session.signNow();
  // No raid while we are taking pictures.
  f.session.state.night.raidTick = 0;
  f.run(1);
  f.session.sim.run(75);
  f.game.rig.standAt(-13.2, -6.6, -0.42);
  f.run(3);
});
await late.shot('17_iso_night_shift', () => { const f = window.__fpe; f.hud.flip(); f.run(3.4); });

await browser.close();
await new Promise((done) => server.httpServer.close(done));
console.log(problems.length ? `${problems.length} problems\n${[...new Set(problems)].join('\n').slice(0, 2500)}` : '  0 console errors or warnings');
process.exit(problems.length ? 1 : 0);
