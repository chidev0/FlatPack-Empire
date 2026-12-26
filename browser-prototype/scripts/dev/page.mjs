/**
 * Opens the running dev server (`npm run dev -- --port 5173 --strictPort`) in a
 * headless browser, so the other scripts in this folder can pose, run and
 * photograph the game. Pictures land in .qa-screenshots/dev/.
 *
 * CHROMIUM=/path/to/chrome   which browser   (default: the first of BROWSERS that exists)
 * GAME=http://host:port/     which server    (default: http://127.0.0.1:5173/)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const OUT = fileURLToPath(new URL('../../.qa-screenshots/dev/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const windows = process.platform === 'win32';
const BROWSERS = [
  process.env.CHROMIUM,
  `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
export const executablePath = BROWSERS.find((p) => p && existsSync(p));
if (!executablePath) throw new Error('No browser found. Set CHROMIUM to one.');
const args = [`--use-angle=${windows ? 'd3d11' : 'gl-egl'}`, '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];

export async function start(query = '?scenario=day-one', { w = 1280, h = 720, hold = true } = {}) {
  // A profile that stays, so that shaders are only compiled once.
  const browser = await chromium.launchPersistentContext(join(tmpdir(), 'flatpack-dev-profile'), { executablePath, headless: true, viewport: { width: w, height: h }, args });
  const page = browser.pages()[0] ?? (await browser.newPage());
  const problems = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text().slice(0, 1500)));
  page.on('pageerror', (e) => problems.push(String(e.stack ?? e).slice(0, 1500)));
  const from = Date.now();
  await page.goto((process.env.GAME ?? 'http://127.0.0.1:5173/') + query);
  await page.waitForFunction(() => window.__fpe?.ready, null, { timeout: 180_000 });
  const loaded = Date.now() - from;
  if (hold) await page.evaluate(() => window.__fpe.hold());

  /** Run something in the page, then take the picture. */
  const shot = async (name, act = () => {}, arg = null, { ui = false } = {}) => {
    await page.evaluate(act, arg);
    await page.evaluate((ui) => { document.getElementById('hud').style.opacity = ui ? '' : '0'; }, ui);
    await page.waitForTimeout(60);
    await page.screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 88 });
  };
  /** Look from a to b, wherever that is. */
  const look = (name, from, at, o = {}) => shot(name, ({ from, at, fov, secs }) => {
    const f = window.__fpe;
    // Stand there first and let the eyes adjust.
    f.game.shot = null;
    f.game.rig.standAt(from[0], from[2], 0, from[1] > 4.8 && from[0] < -4 ? 1 : 0);
    f.run(4, 1 / 8);
    f.game.shot = (camera) => {
      camera.clearViewOffset();
      camera.position.set(...from);
      camera.up.set(0, 1, 0);
      camera.lookAt(...at);
      camera.fov = fov;
      camera.near = 0.08;
      camera.far = 520;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
    f.run(secs, 1 / 30);
  }, { from, at, fov: o.fov ?? 62, secs: o.secs ?? 0.3 }, o);
  /** Stand somewhere, the way a player does. */
  const stand = (name, x, z, yaw, level = 0, o = {}) => shot(name, ({ x, z, yaw, level, pitch, secs }) => {
    const f = window.__fpe;
    f.game.shot = null;
    f.game.rig.standAt(x, z, yaw, level);
    f.game.rig.pitch = pitch;
    f.run(secs, 1 / 30);
  }, { x, z, yaw, level, pitch: o.pitch ?? 0.02, secs: o.secs ?? 0.4 }, o);
  const done = async () => {
    console.log(`loaded in ${loaded} ms; ${problems.length ? `${problems.length} problems:\n${[...new Set(problems)].join('\n---\n')}` : 'no console errors or warnings'}`);
    await browser.close();
  };
  return { browser, page, shot, look, stand, done, problems, loaded };
}

/** The store so many minutes after the scenario starts (Tuesday starts at 06:30), with every light on. */
export async function studio(query, minutes, size) {
  const g = await start(query, size);
  await g.page.evaluate((minutes) => {
    const f = window.__fpe;
    const s = f.session.state;
    for (const k of Object.keys(s.lights)) s.lights[k] = true;
    if (minutes > 0) f.session.sim.run(minutes);
    f.run(5, 1 / 15);
  }, minutes);
  /**
   * A film strip of one figure, frames in a grid. `watch` is a key of `world.crowd.figures`: 'dana', 's12', 's12.0'.
   * The camera goes along at `side` metres, `turn` radians off their heading.
   */
  g.strip = async (name, o) => {
    const r = await g.page.evaluate(({ watch, side = 3, turn = 1.57, high = 1.1, aim = 0.95, fov = 40, frames = 12, step = 1 / 12, sub = 3, cols = 6, cell = [300, 420] }) => {
      const f = window.__fpe;
      const who = () => f.world.crowd.figures.get(watch);
      let head = who()?.yaw ?? 0;
      f.game.shot = (camera) => {
        const p = who();
        if (!p) return;
        const off = p.yaw - head;
        head += Math.atan2(Math.sin(off), Math.cos(off)) * 0.06;
        camera.clearViewOffset();
        camera.position.set(p.x + p.dx + Math.sin(head + turn) * side, p.y + high, p.z + p.dz + Math.cos(head + turn) * side);
        camera.up.set(0, 1, 0);
        camera.lookAt(p.x + p.dx, p.y + aim, p.z + p.dz);
        camera.fov = fov;
        camera.near = 0.08;
        camera.far = 520;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      };
      const film = document.createElement('canvas');
      film.width = cols * cell[0];
      film.height = Math.ceil(frames / cols) * cell[1];
      const c = film.getContext('2d');
      const src = f.stage.renderer.domElement;
      const sw = Math.min(src.width, (src.height * cell[0]) / cell[1]);
      for (let i = 0; i < frames; i++) {
        for (let k = 0; k < sub; k++) f.game.frame(step / sub);
        c.drawImage(src, (src.width - sw) / 2, 0, sw, src.height, (i % cols) * cell[0], Math.floor(i / cols) * cell[1], cell[0], cell[1]);
      }
      f.game.shot = null;
      return film.toDataURL('image/jpeg', 0.88);
    }, o);
    writeFileSync(`${OUT}${name}.jpg`, Buffer.from(r.split(',')[1], 'base64'));
  };
  return g;
}
