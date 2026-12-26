/** Contact sheet of pictures in .qa-screenshots/dev/: node scripts/dev/sheet.mjs <out> <columns> <cell width> <shot> [shot…] */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath, OUT } from './page.mjs';

const [out, cols, cell, ...names] = process.argv.slice(2);
const b = await chromium.launch({ executablePath, headless: true });
const p = await b.newPage({ viewport: { width: Number(cols) * Number(cell), height: 600 } });
const cells = names.map((n) => `<figure><img src="data:image/jpeg;base64,${readFileSync(`${OUT}${n}.jpg`).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('');
await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${cell}px);background:#222}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:4px;top:4px;font:bold 15px sans-serif;color:#fff;background:#000a;padding:2px 6px}</style>${cells}`);
await p.waitForFunction(() => [...document.images].every((i) => i.complete));
await p.screenshot({ path: `${OUT}${out}.jpg`, type: 'jpeg', quality: 88, fullPage: true });
await b.close();
console.log(`${OUT}${out}.jpg`);
