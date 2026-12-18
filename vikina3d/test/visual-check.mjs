/* visual-check.mjs — проверка что 3D-сцены действительно содержат ожидаемые цвета:
   персонаж (рубашка/кожа), дома (кирпич/крыша), кнопки, здания городка. */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'test', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'text/plain' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1280,860']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
function check(name, cond, extra = '') {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
}
// счётчик «похожих на цвет» пикселей в области canvas
const colorCount = (sel, region, pred) => page.evaluate((sel, region, predSrc) => {
  const cv = document.querySelector(sel);
  const ctx = cv.getContext('2d');
  const x0 = Math.floor(cv.width * region[0]), y0 = Math.floor(cv.height * region[1]);
  const w = Math.floor(cv.width * region[2]), h = Math.floor(cv.height * region[3]);
  const d = ctx.getImageData(x0, y0, w, h).data;
  const pred = eval(predSrc);
  let n = 0, tot = 0;
  for (let i = 0; i < d.length; i += 4 * 17) {
    tot++;
    if (pred(d[i], d[i + 1], d[i + 2])) n++;
  }
  return { n, tot, frac: n / tot };
}, sel, region, pred);

const reddish = '(r,g,b)=>r>110 && r>g*1.4 && r>b*1.4';
const skinish = '(r,g,b)=>r>110 && r>g+8 && g>b+8 && (r-b)>35 && (r-b)<140';
const greenish = '(r,g,b)=>g>90 && g>r*1.15 && g>b*1.15';
const yellowish = '(r,g,b)=>r>150 && g>110 && b<110 && r>b*1.4 && g>b*1.2';
const blueish = '(r,g,b)=>b>110 && b>r*1.2 && b>g*1.1';
const darkred = '(r,g,b)=>r>90 && r<200 && g<70 && b<70';

await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'networkidle0' });
await sleep(300);

/* A. создание: аватар роблокс-стиля (красная футболка, синие штаны, кожа) */
await page.click('#btn-play');
await sleep(600);
const aRed = await colorCount('#preview', [0.2, 0.3, 0.6, 0.5], reddish);
const aSkin = await colorCount('#preview', [0.2, 0.15, 0.6, 0.7], skinish);
check('создание: красная футболка аватара видна', aRed.frac > 0.01, JSON.stringify(aRed));
check('создание: цвет кожи виден', aSkin.frac > 0.004, JSON.stringify(aSkin));
await page.screenshot({ path: path.join(SHOTS, 'v-create.png') });

/* B. строитель: дом из шаблона — кирпич и крыша */
await page.evaluate(() => { Core.data.created = true; Core.go('build'); });
await sleep(500);
await page.evaluate(() => {
  const B = Core._build;
  const grid = B.getGrid();
  for (const [x, y, z, t] of B.template(7, 5)) grid[(y * 14 + z) * 24 + x] = t;
});
await sleep(400);
const bBrick = await colorCount('#build-canvas', [0, 0, 1, 1], darkred);
const bRoof = await colorCount('#build-canvas', [0, 0, 1, 1], reddish);
check('строитель: кирпично-красные стены дома видны', bBrick.frac > 0.005, JSON.stringify(bBrick));
check('строитель: красная крыша видна', bRoof.frac > 0.01, JSON.stringify(bRoof));
await page.screenshot({ path: path.join(SHOTS, 'v-build-house.png') });

/* C. приют: жёлтый дом и зелёная трава */
await page.evaluate(() => { Core.go('kids'); });
await sleep(900);
const cYellow = await colorCount('#kids-canvas', [0, 0, 1, 1], yellowish);
const cGreen = await colorCount('#kids-canvas', [0.3, 0.5, 0.4, 0.4], greenish);
check('приют: жёлтые стены дома видны', cYellow.frac > 0.005, JSON.stringify(cYellow));
check('приют: зелёная трава видна', cGreen.frac > 0.1, JSON.stringify(cGreen));
await page.screenshot({ path: path.join(SHOTS, 'v-kids.png') });

/* D. лестницы: stage 1 — красные кнопки */
await page.evaluate(() => { Core.go('stairs'); });
await sleep(700);
const dRed = await colorCount('#stairs-canvas', [0, 0.2, 1, 0.6], reddish);
check('лестницы: красные кнопки видны', dRed.frac > 0.01, JSON.stringify(dRed));
await page.screenshot({ path: path.join(SHOTS, 'v-stairs1.png') });

/* E. забег: зомби-зелень на трассе */
await page.evaluate(() => {
  const S = Core._stairs;
  S.resetAll();
  S.stage = 2;
});
await sleep(200);
await page.evaluate(() => Core._stairs.startRun('speed'));
await sleep(1200);
const eGreen = await colorCount('#stairs-canvas', [0, 0.2, 1, 0.6], greenish);
check('забег: зелёные зомби/трава на трассе', eGreen.frac > 0.05, JSON.stringify(eGreen));
await page.screenshot({ path: path.join(SHOTS, 'v-stairs-run.png') });

await browser.close();
server.close();
console.log(fails ? `\n${fails} провалов` : '\nвсе визуальные проверки пройдены');
process.exit(fails ? 1 : 0);