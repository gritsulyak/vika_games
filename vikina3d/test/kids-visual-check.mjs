/* Проверка новой сцены приюта по пикселям: интерьеры, срез стен, панель статуса.
   Точки проверяются через проекцию мировых координат на экран. */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/home/rtg/github/vika_games/vikina3d';
const SHOTS = path.join(ROOT, 'test', 'shots');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'text/plain' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1280,860', '--hide-scrollbars']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, cond, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const nearCount = (sel, predSrc, step = 7) => page.evaluate((sel, predSrc, step) => {
  const cv = document.querySelector(sel);
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const pred = eval(predSrc);
  let n = 0, tot = 0;
  for (let i = 0; i < d.length; i += 4 * step) { tot++; if (pred(d[i], d[i + 1], d[i + 2])) n++; }
  return { n, tot, frac: n / tot };
}, sel, predSrc, step);
// доля пикселей, близких к цвету, вокруг спроецированной мировой точки
const nearAt = (wx, wy, wz, predSrc, rad = 16) => page.evaluate((wx, wy, wz, predSrc, rad) => {
  const s = Core._kids.screenPosOf(wx, wy, wz);
  if (!s) return { vis: false, n: 0, tot: 0, frac: 0 };
  const cv = document.getElementById('kids-canvas');
  const x0 = Math.max(0, Math.floor(s.x - rad)), y0 = Math.max(0, Math.floor(s.y - rad));
  const w = Math.min(cv.width - x0, rad * 2), h = Math.min(cv.height - y0, rad * 2);
  if (w <= 0 || h <= 0) return { vis: false, n: 0, tot: 0, frac: 0 };
  const d = cv.getContext('2d').getImageData(x0, y0, w, h).data;
  const pred = eval(predSrc);
  let n = 0, tot = 0;
  for (let i = 0; i < d.length; i += 4 * 3) { tot++; if (pred(d[i], d[i + 1], d[i + 2])) n++; }
  return { vis: true, n, tot, frac: n / tot };
}, wx, wy, wz, predSrc, rad);

await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'networkidle0' });
await page.evaluate(() => { Core.data.created = true; Core.data.kids = null; Core.go('kids'); });
await sleep(900);

// 1) снаружи: крыша дома #b45309 видна
const ROOF = '(r,g,b)=>r>100 && r<220 && g>40 && g<120 && b<50';
const roofOut = await nearAt(-26, 5.9, -20, ROOF, 20);
check('снаружи: крыша дома видна', roofOut.vis && roofOut.frac > 0.15, JSON.stringify(roofOut));

// 2) внутри дома: срез (крыши нет), пол, душ, игрушки
await page.evaluate(() => { const p = Core._kids.player(); p.x = -26; p.z = -19; });
await sleep(700);
const roofIn = await nearAt(-26, 5.9, -20, ROOF, 20);
check('внутри дома: крыша скрыта (срез «кукольный домик»)', roofIn.vis ? roofIn.frac < 0.1 : true, JSON.stringify(roofIn));
const tray = await nearAt(-29.4, 0.35, -22.7, '(r,g,b)=>r>150 && g>175 && b>190 && b>r', 13);
check('внутри дома: поддон душа виден', tray.vis && tray.frac > 0.15, JSON.stringify(tray));
const head = await nearAt(-29.4, 2.38, -22.7, '(r,g,b)=>r>50 && r<95 && g>65 && g<110 && b>85 && b<130', 12);
check('внутри дома: лейка душа видна', head.vis && head.frac > 0.06, JSON.stringify(head));
const toys = await nearAt(-23.2, 0.6, -22.9, '(r,g,b)=>r>150 && r<215 && g>90 && g<140 && b<40', 14);
check('внутри дома: ящик с игрушками виден', toys.vis && toys.frac > 0.1, JSON.stringify(toys));
const bed = await nearAt(-29.4, 0.75, -18.3, '(r,g,b)=>r>215 && g>215 && b>215', 12);
check('внутри дома: кровать видна', bed.vis && bed.frac > 0.1, JSON.stringify(bed));
await page.screenshot({ path: path.join(SHOTS, 'kids-inside-home.png') });

// 3) бургерная внутри: столы, бургер, наггетсы, детское меню, стойка
await page.evaluate(() => { const p = Core._kids.player(); p.x = 28.3; p.z = -18.2; });
await sleep(700);
const tableTop = await nearAt(27, 1.05, -19.2, '(r,g,b)=>r>225 && g>225 && b>225', 12);
check('в бургерной: белый стол виден', tableTop.vis && tableTop.frac > 0.15, JSON.stringify(tableTop));
const burgerStack = await nearAt(30, 1.5, -19.2, '(r,g,b)=>r>180 && g>100 && g<180 && b<70', 13);
check('в бургерной: бургер на столе виден', burgerStack.vis && burgerStack.frac > 0.1, JSON.stringify(burgerStack));
const nuggets = await nearAt(27, 1.3, -19.2, '(r,g,b)=>r>140 && r<200 && g<70 && b<70', 12);
check('в бургерной: наггетсы видны', nuggets.vis && nuggets.frac > 0.08, JSON.stringify(nuggets));
const kidsMeal = await nearAt(33, 1.35, -19.2, '(r,g,b)=>r>140 && r<200 && g<90 && b<90', 12);
check('в бургерной: детское меню видно', kidsMeal.vis && kidsMeal.frac > 0.08, JSON.stringify(kidsMeal));
const counter = await nearAt(30, 0.7, -22.8, '(r,g,b)=>r>80 && r<140 && g>35 && g<75 && b<35', 13);
check('в бургерной: стойка видна', counter.vis && counter.frac > 0.1, JSON.stringify(counter));
await page.screenshot({ path: path.join(SHOTS, 'kids-inside-burger.png') });

// 4) магазин внутри: одежда на вешалке, обувь, яблоко, торт, игрушка
await page.evaluate(() => { const p = Core._kids.player(); p.x = 4; p.z = -23; });
await sleep(700);
const stripe = await nearAt(-1.2, 1.1, -25.2, '(r,g,b)=>r>150 && r<215 && g>55 && g<120 && b<50', 13);
check('в магазине: вещь на вешалке (полоски) видна', stripe.vis && stripe.frac > 0.1, JSON.stringify(stripe));
const suit = await nearAt(-1.2, 1.1, -24.0, '(r,g,b)=>b>95 && b>r+50 && g<80', 13);
check('в магазине: костюм на вешалке виден', suit.vis && suit.frac > 0.1, JSON.stringify(suit));
const apple = await nearAt(-0.3, 1.25, -27.4, '(r,g,b)=>r>140 && r<200 && g<70 && b<70', 12);
check('в магазине: яблоко на полке видно', apple.vis && apple.frac > 0.08, JSON.stringify(apple));
const cake = await nearAt(1.1, 1.42, -27.4, '(r,g,b)=>r>220 && g>130 && g<205 && b>175', 12);
check('в магазине: торт на полке виден', cake.vis && cake.frac > 0.05, JSON.stringify(cake));
const pedestal = await nearAt(7.6, 0.9, -27.2, '(r,g,b)=>r>90 && r<170 && g<100 && b>150', 13);
check('в магазине: подставка с игрушкой видна', pedestal.vis && pedestal.frac > 0.1, JSON.stringify(pedestal));
const shoes = await nearAt(9.08, 0.64, -23.8, '(r,g,b)=>r>215 && g>150 && g<225 && b<90', 11);
check('в магазине: золотые ботиночки на полке видны', shoes.vis && shoes.frac > 0.05, JSON.stringify(shoes));
await page.screenshot({ path: path.join(SHOTS, 'kids-inside-shop.png') });

// 5) статус ребёнка: панель под игровым полем, показатели и кнопки, можно скрыть
await page.evaluate(() => { Core._kids.adopt(Core._kids.S().pool[0].id); });
await sleep(900);
const statusPanel = await page.evaluate(() => {
  const panel = document.getElementById('kids-status');
  const cv = document.getElementById('kids-canvas');
  const pr = panel.getBoundingClientRect(), cr = cv.getBoundingClientRect();
  const praise = document.getElementById('kids-praise');
  const scold = document.getElementById('kids-scold');
  const pc = getComputedStyle(praise).backgroundColor.match(/\d+/g).map(Number);
  const sc = getComputedStyle(scold).backgroundColor.match(/\d+/g).map(Number);
  return {
    visible: getComputedStyle(panel).display !== 'none' && pr.height > 0,
    below: pr.top >= cr.bottom - 1,
    bg: getComputedStyle(panel).backgroundColor,
    title: document.getElementById('kids-status-title').textContent,
    where: document.getElementById('kids-status-where').textContent,
    fields: panel.querySelectorAll('.ks-field').length,
    values: [...panel.querySelectorAll('.ks-field b')].map(b => b.textContent),
    praiseGreen: pc[1] > 140 && pc[1] > pc[0] + 40 && pc[1] > pc[2] + 20,
    scoldRed: sc[0] > 180 && sc[0] > sc[1] + 80 && sc[0] > sc[2] + 80,
    nextBtn: !!document.getElementById('kids-next') && document.getElementById('kids-next').parentElement === document.getElementById('kids-status-toggle').parentElement,
    rectTop: Math.round(pr.top), canvasBottom: Math.round(cr.bottom)
  };
});
check('панель статуса рисуется под игровым полем (не поверх canvas)',
  statusPanel.visible && statusPanel.below && statusPanel.fields === 4 && statusPanel.values.every(v => v !== ''),
  JSON.stringify(statusPanel));
check('в панели статуса есть кнопки «Похвалить» (зелёная), «Наказать» (красная) и смены ребёнка',
  statusPanel.praiseGreen && statusPanel.scoldRed && statusPanel.nextBtn && statusPanel.title.length > 0 && statusPanel.where.includes('Одето'));
await page.evaluate(() => document.getElementById('kids-status-toggle').click());
await sleep(120);
const collapsed = await page.evaluate(() => ({
  body: getComputedStyle(document.getElementById('kids-status-body')).display,
  collapsed: document.getElementById('kids-status').classList.contains('collapsed')
}));
check('статус ребёнка сворачивается кнопкой (данные скрываются)',
  collapsed.body === 'none' && collapsed.collapsed);
await page.evaluate(() => document.getElementById('kids-status-toggle').click());
await sleep(120);
await page.screenshot({ path: path.join(SHOTS, 'kids-status-card.png'), fullPage: true });

// 6) площадка приюта: ковёр виден, дети на месте
await page.evaluate(() => { const p = Core._kids.player(); p.x = -18; p.z = 8; });
await sleep(700);
const mat = await nearCount('#kids-canvas', '(r,g,b)=>r>230 && g>130 && g<190 && b>140 && b<200');
check('площадка приюта с ковром видна', mat.frac > 0.002, JSON.stringify(mat));
const poolKid = await page.evaluate(() => {
  const K = Core._kids;
  const sp = K.poolSpots()[0];
  return K.screenPosOf(sp.x, 1.0, sp.z) !== null;
});
check('дети приюта видны в 3D', poolKid);
await page.screenshot({ path: path.join(SHOTS, 'kids-pool.png') });

await browser.close();
server.close();
console.log(fails ? `\n${fails} провалов` : '\nвсе пиксель-проверки пройдены');
process.exit(fails ? 1 : 0);