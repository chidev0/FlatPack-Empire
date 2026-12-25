import { chromium } from 'playwright-core';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
const out = process.argv[2];
const exe = `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage();
p.on('console', (m) => m.type() === 'error' && console.log('E', m.text()));
p.on('pageerror', (e) => console.log('X', e.message));
await p.goto('http://localhost:5391/.qa-screenshots/proof/index.html');
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
console.log(await p.evaluate(() => window.used));
for (const i of [0, 1, 2]) {
  const url = await p.evaluate((k) => window.sheets[k].canvas.toDataURL('image/png'), i);
  writeFileSync(`${out}/sheet-${i}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
