/* run.mjs — тесты «Закулисья 3D» в headless Chrome.
   Запуск: node test/run.mjs [--shots]
   Поднимает локальный сервер, гоняет юнит-тесты (в странице) и E2E-сценарии,
   сохраняет скриншоты в test/shots/, падает с кодом 1 при любом провале. */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'test', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const FAV = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (req.url === '/favicon.ico') { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(FAV); return; }
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404); res.end('nf'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const URL = `http://127.0.0.1:${PORT}/index.html`;

const results = [];
let failures = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1280,860', '--hide-scrollbars']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });

const consoleErrors = [];
page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()); });

async function shot(name) {
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

// helper: click a world point on a game canvas (converts device px -> page px)
async function clickWorld(sel, hook, wx, wy, wz, button = 'left') {
  const pt = await page.evaluate((sel, hook, wx, wy, wz) => {
    const cv = document.querySelector(sel);
    const r = cv.getBoundingClientRect();
    const p = eval(hook).screenPosOf(wx, wy, wz);
    if (!p) return null;
    return { x: r.left + p.x * r.width / cv.width, y: r.top + p.y * r.height / cv.height };
  }, sel, hook, wx, wy, wz);
  if (!pt) return false;
  await page.mouse.click(pt.x, pt.y, { button });
  return true;
}

async function shotStep(name) { if (process.argv.includes('--shots')) await shot(name); }

try {
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(300);

  /* ---------- 1. загрузка ---------- */
  check('страница загрузилась, стартовый экран активен',
    await page.$eval('#screen-start', el => el.classList.contains('active')));
  check('нет ошибок при загрузке', consoleErrors.length === 0, consoleErrors.join('; '));

  /* ---------- 2. юнит-тесты движка ---------- */
  const engineTests = await page.evaluate(() => {
    const out = {};
    const cam = new Engine.Cam(60);
    cam.setViewport(800, 600);
    cam.x = 0; cam.y = 2; cam.z = -5; cam.yaw = 0; cam.pitch = 0;
    const c = cam.project([0, 2, 0]);
    out.centerProject = c && Math.abs(c.x - 400) < 0.01 && Math.abs(c.y - 300) < 0.01 && Math.abs(c.z - 5) < 0.01;
    const behind = cam.project([0, 2, -10]);
    out.behindNull = behind === null;
    const r = cam.ray(400, 300);
    out.rayFwd = Math.abs(r.d[0]) < 1e-6 && Math.abs(r.d[1]) < 1e-6 && Math.abs(r.d[2] - 1) < 1e-6;
    cam.pitch = 0.5;
    const f = cam.fwd();
    const r2 = cam.ray(400, 300);
    out.rayPitch = Math.abs(r2.d[0] - f[0]) < 1e-6 && Math.abs(r2.d[1] - f[1]) < 1e-6 && Math.abs(r2.d[2] - f[2]) < 1e-6;
    // рендер коробок: face-буфер непустой и сортируется
    const cv = document.createElement('canvas');
    cv.width = 400; cv.height = 300;
    document.body.appendChild(cv);
    cv.style.width = '400px'; cv.style.height = '300px';
    const ren = new Engine.Renderer(cv);
    Engine.lookAt(ren.cam, [3, 3, -5], [0, 0, 5]);
    ren.begin({});
    ren.box({ p: [0, 0, 5], s: [2, 2, 2], color: '#ff0000' });
    ren.box({ p: [0, 0, 20], s: [2, 2, 2], color: '#00ff00' });
    ren.end();
    out.faces = ren.faces.length;
    out.sorted = ren.faces.every((f, i) => i === 0 || ren.faces[i - 1].d >= f.d);
    // коробка за камерой не даёт граней
    const ren2 = new Engine.Renderer(cv);
    ren2.cam.x = 0; ren2.cam.y = 0; ren2.cam.z = 0; ren2.cam.yaw = 0; ren2.cam.pitch = 0;
    ren2.begin({});
    ren2.box({ p: [0, 0, -5], s: [2, 2, 2], color: '#ff0000' });
    out.behindBox = ren2.faces.length === 0;
    cv.remove();
    return out;
  });
  check('движок: точка перед камерой проецируется в центр', engineTests.centerProject);
  check('движок: точка за камерой отсечена', engineTests.behindNull);
  check('движок: луч из центра совпадает с fwd (pitch=0)', engineTests.rayFwd);
  check('движок: луч из центра совпадает с fwd (pitch>0)', engineTests.rayPitch);
  check('движок: грани коробок отрисованы и отсортированы по глубине', engineTests.faces >= 6 && engineTests.sorted, `faces=${engineTests.faces}`);
  check('движок: коробка за камерой не рисуется', engineTests.behindBox);

  /* ---------- 3. юнит-тесты Строителя ---------- */
  const buildTests = await page.evaluate(() => {
    const B = Core._build;
    const out = {};
    out.gradeNull = B.grade([]) === null;
    const cells = [];
    for (let i = 0; i < 30; i++) cells.push([i % 6, Math.floor(i / 6), 0, 1]);
    out.gradeBad = B.grade(cells).coins === 100;
    const good = B.template(7, 5);
    out.gradeGood = B.grade(good).coins === 1000;
    out.gradeMid = B.grade(good.filter(c => c[3] !== 4)).coins === 300; // без стекла
    // укрытие: закрытая комната
    B.setCell(0, 0, 0, 0);
    const p = B.player();
    p.x = 6; p.z = 6; // клетка (3,3)
    for (let x = 1; x <= 5; x++) for (let z = 1; z <= 5; z++) {
      const per = x === 1 || x === 5 || z === 1 || z === 5;
      if (!per) continue;
      B.setCell(x, 0, z, 3); B.setCell(x, 1, z, 3);
    }
    for (let x = 1; x <= 5; x++) for (let z = 1; z <= 5; z++) B.setCell(x, 2, z, 5);
    out.sheltered = B.isSheltered();
    B.setCell(3, 2, 3, 0); // дыра в крыше
    out.notShelteredGap = !B.isSheltered();
    B.setCell(3, 2, 3, 5);
    // открытое поле — не укрытие
    const grid = B.getGrid();
    for (let i = 0; i < grid.length; i++) grid[i] = 0;
    out.openField = !B.isSheltered();
    return out;
  });
  check('строитель: grade([]) === null', buildTests.gradeNull);
  check('строитель: 30 блоков без критериев → «Плохой дом» 100', buildTests.gradeBad);
  check('строитель: шаблон 7×5 → «Отличный дом» 1000', buildTests.gradeGood);
  check('строитель: дом без стекла → «Хороший дом» 300', buildTests.gradeMid);
  check('строитель: закрытая комната с крышей = укрытие', buildTests.sheltered);
  check('строитель: дыра в крыше = не укрытие', buildTests.notShelteredGap);
  check('строитель: открытое поле = не укрытие', buildTests.openField);

  /* ---------- 4. юнит-тесты Приюта (симуляция) ---------- */
  const kidsTests = await page.evaluate(() => {
    const K3 = Core._kids;
    Core.data.kids = null;
    const K = K3.S();
    const out = {};
    out.pool = K.pool.length === 6 && K.home.length === 0;
    const k = K3.makeKid();
    out.kidFields = ['name', 'gender', 'age', 'hunger', 'clean', 'happy', 'obey', 'clothes', 'shoes'].every(f => f in k);
    // возраст и голод тикают
    const age0 = k.age, hunger0 = k.hunger;
    K.home.push(k); K.watch = k.id;
    for (let i = 0; i < 20; i++) K3.tick();
    out.ageGrow = k.age > age0;
    out.hungerDrop = k.hunger < hunger0;
    // похвала/наказание
    const ob0 = k.obey;
    K3.act('praise');
    out.praise = k.obey === Math.min(100, ob0 + 10);
    k.age = 5;
    K3.act('scold');
    out.scold = k.obey < 100;
    // малыша нельзя наказать
    k.age = 1; const obB = k.obey;
    K3.act('scold');
    out.babySafe = k.obey === obB;
    // вор
    k.obey = 10; K.watch = 'other';
    const homeN = K.home.length;
    K3.steal(K, k);
    out.steal = K.home.length === homeN - 1 && K.alarm === 8;
    return out;
  });
  check('приют: стартовый пул — 6 детей', kidsTests.pool);
  check('приют: поля ребёнка на месте', kidsTests.kidFields);
  check('приют: возраст растёт, сытость падает при тиках', kidsTests.ageGrow && kidsTests.hungerDrop);
  check('приют: похвала +10 послушания', kidsTests.praise);
  check('приют: наказание снижает послушание', kidsTests.scold);
  check('приют: младенца нельзя наказать', kidsTests.babySafe);
  check('приют: вор уводит непослушного, тревога 8с', kidsTests.steal);

  /* ---------- 5. создание персонажа ---------- */
  await page.click('#btn-play');
  await sleep(400);
  check('экран создания персонажа активен', await page.$eval('#screen-create', el => el.classList.contains('active')));
  const previewPainted = await page.evaluate(() => {
    const cv = document.getElementById('preview');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const set = new Set();
    for (let i = 0; i < d.length; i += 4 * 89) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return set.size;
  });
  check('3D-превью персонажа рисуется', previewPainted > 4, `цветов: ${previewPainted}`);
  await page.evaluate(() => {
    document.querySelectorAll('#styles .btn')[5].click(); // зомби-стиль
    const n = document.getElementById('char-name');
    n.value = 'Тестер';
    n.dispatchEvent(new Event('input'));
  });
  await shotStep('create');
  await page.click('#btn-save-char');
  await sleep(200);
  check('после сохранения — хаб', await page.$eval('#screen-hub', el => el.classList.contains('active')));
  check('приветствие содержит имя', (await page.$eval('#hub-hello', el => el.textContent)).includes('Тестер'));
  await shotStep('hub');

  /* ---------- 6. Строитель E2E ---------- */
  await page.click('#screen-hub [data-go="build"]');
  await sleep(600);
  // юнит-тесты двигали игрока — возвращаем на спавн
  await page.evaluate(() => { const p = Core._build.player(); p.x = 3; p.z = 25; p.lives = 3; p.invT = 0; });
  await sleep(200);
  check('режим Строителя активен', await page.$eval('#screen-build', el => el.classList.contains('active')));
  const buildPainted = await page.evaluate(() => {
    const cv = document.getElementById('build-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const set = new Set();
    for (let i = 0; i < d.length; i += 4 * 199) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return set.size;
  });
  check('3D-мир Строителя рисуется', buildPainted > 8, `цветов: ${buildPainted}`);

  // клик по земле рядом с игроком — ставим блок
  const coinsBefore = await page.evaluate(() => Core.data.coins);
  const placed = await clickWorld('#build-canvas', 'Core._build', 5, 0.01, 25);
  await sleep(200);
  const cellAfter = await page.evaluate(() => Core._build.getGrid()[0 * 14 * 24 + 12 * 24 + 2]);
  check('клик по земле ставит блок (клетка 2,0,12 = дерево)', placed && cellAfter === 1, `cell=${cellAfter}`);

  // инструмент «Ломать» + клик — убираем блок
  await page.evaluate(() => {
    [...document.querySelectorAll('#palette .tool')].find(b => b.textContent.includes('Ломать')).click();
  });
  await clickWorld('#build-canvas', 'Core._build', 5, 0.01, 25);
  await sleep(200);
  const cellBroken = await page.evaluate(() => Core._build.getGrid()[12 * 24 + 2]);
  check('ломание убирает блок', cellBroken === 0, `cell=${cellBroken}`);

  // строим хороший дом через шаблон и оцениваем
  await page.evaluate(() => {
    const B = Core._build;
    const grid = B.getGrid();
    for (const [x, y, z, t] of B.template(7, 5)) grid[(y * 14 + z) * 24 + x] = t;
  });
  const coinsMid = await page.evaluate(() => Core.data.coins);
  await page.click('#btn-eval');
  await sleep(200);
  const coinsAfter = await page.evaluate(() => Core.data.coins);
  const houses = await page.evaluate(() => Core.data.houses.length);
  check('оценка дома даёт +1000 монет', coinsAfter === coinsMid + 1000, `${coinsMid} → ${coinsAfter}`);
  check('дом опубликован в галерее', houses === 1);
  await shotStep('build');

  /* ---------- 7. Приют E2E ---------- */
  await page.click('#screen-build [data-go="hub"]');
  await sleep(150);
  await page.click('#screen-hub [data-go="kids"]');
  await sleep(600);
  check('режим Приюта активен', await page.$eval('#screen-kids', el => el.classList.contains('active')));
  check('старой нижней панели .kids-layout нет', await page.$('.kids-layout') === null && await page.$('#kid-panel') === null);
  check('панель статуса скрыта, пока нет ребёнка',
    await page.$eval('#kids-status', el => getComputedStyle(el).display === 'none'));
  // забираем первого ребёнка кликом по нему в 3D-мире (площадка приюта)
  const poolPt = await page.evaluate(() => {
    const K = Core._kids;
    const sp = K.poolSpots()[0];
    const s = K.screenPosOf(sp.x, 1.1, sp.z);
    if (!s) return null;
    const cv = document.getElementById('kids-canvas');
    const r = cv.getBoundingClientRect();
    return { x: r.left + s.x * r.width / cv.width, y: r.top + s.y * r.height / cv.height };
  });
  check('ребёнок приюта спроецирован на экран (клик возможен)', poolPt !== null);
  if (poolPt) await page.mouse.click(poolPt.x, poolPt.y);
  await sleep(300);
  const homeLen = await page.evaluate(() => Core._kids.S().home.length);
  check('клик по ребёнку в 3D забирает его бесплатно', homeLen === 1, `home=${homeLen}`);
  // статус ребёнка — панель под игровым полем, её можно свернуть/развернуть
  const statusInfo = await page.evaluate(() => {
    const panel = document.getElementById('kids-status');
    const cv = document.getElementById('kids-canvas');
    const pr = panel.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    return {
      visible: getComputedStyle(panel).display !== 'none' && pr.height > 0,
      below: pr.top >= cr.bottom - 1,
      fields: panel.querySelectorAll('.ks-field').length,
      buttons: panel.querySelectorAll('.ks-actions .btn').length,
      title: document.getElementById('kids-status-title').textContent,
      where: document.getElementById('kids-status-where').textContent
    };
  });
  check('панель статуса с 4 показателями и 2 кнопками под игровым полем',
    statusInfo.visible && statusInfo.below && statusInfo.fields === 4 && statusInfo.buttons === 2 && statusInfo.where.includes('Одето'),
    JSON.stringify(statusInfo));
  await page.click('#kids-status-toggle');
  await sleep(100);
  const collapsed = await page.$eval('#kids-status', el => ({
    body: getComputedStyle(el.querySelector('#kids-status-body')).display,
    collapsed: el.classList.contains('collapsed'),
    label: el.querySelector('#kids-status-toggle').textContent
  }));
  check('статус ребёнка можно скрыть кнопкой',
    collapsed.body === 'none' && collapsed.collapsed && collapsed.label.includes('Показать'), JSON.stringify(collapsed));
  await page.click('#kids-status-toggle');
  await sleep(100);
  check('статус ребёнка можно показать обратно',
    await page.$eval('#kids-status-body', el => getComputedStyle(el).display !== 'none'));
  await page.click('#kids-praise');
  await sleep(150);
  const obey = await page.evaluate(() => Core._kids.S().home[0].obey);
  check('кнопка «Похвалить» в панели статуса работает (+10)', obey === 60, `obey=${obey}`);
  // маленькая кнопка смены активного ребёнка рядом со «Скрыть статус»
  const nextInfo = await page.evaluate(() => {
    const next = document.getElementById('kids-next');
    const toggle = document.getElementById('kids-status-toggle');
    return next && toggle ? {
      sameParent: next.parentElement === toggle.parentElement,
      text: next.textContent.trim(),
      title: next.title,
      small: next.classList.contains('small')
    } : null;
  });
  check('рядом со «Скрыть статус» есть маленькая кнопка смены активного ребёнка',
    nextInfo && nextInfo.sameParent && nextInfo.small && nextInfo.text.length > 0 && nextInfo.title.length > 0, JSON.stringify(nextInfo));
  await page.evaluate(() => { const K = Core._kids; K.adopt(K.S().pool[0].id); });
  await sleep(150);
  const beforeCycle = await page.evaluate(() => { const K = Core._kids.S(); return { count: K.home.length, watch: K.watch, second: K.home[1] && K.home[1].id }; });
  const cycle = [];
  for (let i = 0; i < 3; i++) {
    await page.click('#kids-next');
    await sleep(80);
    cycle.push(await page.evaluate(() => {
      const K = Core._kids.S();
      const k = K.home.find(q => q.id === K.watch);
      return { watch: K.watch, name: k && k.name, title: document.getElementById('kids-status-title').textContent, ids: K.home.map(q => q.id) };
    }));
  }
  check('кнопка смены активного ребёнка переключает детей по кругу и обновляет статус',
    beforeCycle.count === 2 && beforeCycle.watch === beforeCycle.second &&
    cycle[0].watch === cycle[0].ids[0] && cycle[0].title.includes(cycle[0].name) &&
    cycle[1].watch === cycle[1].ids[1] && cycle[1].title.includes(cycle[1].name) &&
    cycle[2].watch === cycle[2].ids[0],
    JSON.stringify({ beforeCycle, cycle: cycle.map(c => c.name) }));
  // ребёнок появился в 3D и идёт за героем
  await sleep(700);
  const kidPos = await page.evaluate(() => {
    const K = Core._kids;
    const k = K.S().home[0];
    const v = K.kidVis()[k.id];
    return v ? { d: Math.hypot(v.x - K.player().x, v.z - K.player().z) } : null;
  });
  check('ребёнок появляется в 3D-мире', kidPos !== null);
  check('ребёнок идёт за героем (ближе 8 юнитов)', kidPos && kidPos.d < 8, kidPos ? `d=${kidPos.d.toFixed(1)}` : '');
  // пиксельная проверка: земля зелёная, а не чёрная (регрессия на баг с NaN-цветами)
  const kidsPixels = await page.evaluate(() => {
    const cv = document.getElementById('kids-canvas');
    const y0 = Math.floor(cv.height * 0.6), hh = Math.floor(cv.height * 0.3);
    const d = cv.getContext('2d').getImageData(0, y0, cv.width, hh).data;
    let black = 0, green = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 53) {
      n++;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r < 12 && g < 12 && b < 12) black++;
      if (g > r && g > b && g > 80) green++;
    }
    return { black: +(black / n).toFixed(3), green: +(green / n).toFixed(3) };
  });
  check('приют: земля зелёная, а не чёрная', kidsPixels.black < 0.25 && kidsPixels.green > 0.05, JSON.stringify(kidsPixels));
  const dayNight = await page.evaluate(() => {
    const K = Core._kids.S();
    const c0 = K.clock;
    K.clock = 10; const day = Core._kids.darkness();
    K.clock = 48; const night = Core._kids.darkness();
    K.clock = c0;
    return { day, night };
  });
  check('приют: день/ночь переключаются', dayNight.day === 0 && dayNight.night === 1, JSON.stringify(dayNight));
  // идём в магазин
  await page.evaluate(() => {
    const p = Core._kids.player();
    p.x = 4; p.z = -6;
    [...document.querySelectorAll('#kids-places .btn')].find(b => b.dataset.place === 'shop').click();
  });
  await sleep(1600);
  const place = await page.evaluate(() => Core._kids.S().place);
  check('герой дошёл до магазина и сменил место', place === 'shop', `place=${place}`);
  const shopObjects = await page.evaluate(() =>
    Core._kids.objects().filter(o => o.b === 'shop').map(o => o.key));
  check('в магазине 3D-товары: одежда, обувь, еда, игрушка',
    shopObjects.length >= 11 && shopObjects.includes('apple') && shopObjects.includes('cloth_basic'),
    shopObjects.join(','));
  await shotStep('kids');
  // душ дома: телепорт к дому, клик по душу — ребёнок вымылся
  await page.evaluate(() => {
    const p = Core._kids.player();
    p.x = -28.3; p.z = -21.0;
    Core._kids.S().home[0].clean = 10;
  });
  await sleep(400);
  const showerPt = await page.evaluate(() => {
    const K = Core._kids;
    const ob = K.objects().find(o => o.key === 'shower');
    const s = K.screenPosOf(ob.x, 1.5, ob.z);
    if (!s) return null;
    const cv = document.getElementById('kids-canvas');
    const r = cv.getBoundingClientRect();
    return { x: r.left + s.x * r.width / cv.width, y: r.top + s.y * r.height / cv.height };
  });
  if (showerPt) await page.mouse.click(showerPt.x, showerPt.y);
  await sleep(200);
  const cleanAfter = await page.evaluate(() => Core._kids.S().home[0].clean);
  check('клик по душу в доме моет ребёнка (+50)', cleanAfter > 55, `clean=${cleanAfter.toFixed(1)}`);
  // стол с бургером в бургерной: клик — ребёнок поел
  await page.evaluate(() => {
    const p = Core._kids.player();
    p.x = 30; p.z = -17.6;
    Core._kids.S().home[0].hunger = 10;
  });
  await sleep(400);
  const coinsBeforeMeal = await page.evaluate(() => Core.data.coins);
  const burgerPt = await page.evaluate(() => {
    const K = Core._kids;
    const ob = K.objects().find(o => o.key === 'burgerSet');
    const s = K.screenPosOf(ob.x, 1.2, ob.z);
    if (!s) return null;
    const cv = document.getElementById('kids-canvas');
    const r = cv.getBoundingClientRect();
    return { x: r.left + s.x * r.width / cv.width, y: r.top + s.y * r.height / cv.height };
  });
  if (burgerPt) await page.mouse.click(burgerPt.x, burgerPt.y);
  await sleep(200);
  const meal = await page.evaluate(() => ({ hunger: Core._kids.S().home[0].hunger, coins: Core.data.coins }));
  check('клик по столу с бургером кормит ребёнка (+45 сытости, −40 🪙)',
    meal.hunger > 50 && meal.coins === coinsBeforeMeal - 40,
    `hunger=${meal.hunger.toFixed(1)}, coins ${coinsBeforeMeal}→${meal.coins}`);

  /* ---------- 8. Лестницы E2E ---------- */
  await page.click('#screen-kids [data-go="hub"]');
  await sleep(150);
  await page.click('#screen-hub [data-go="stairs"]');
  await sleep(500);
  check('режим Лестниц активен', await page.$eval('#screen-stairs', el => el.classList.contains('active')));
  // кликаем злую кнопку — проигрыш
  const evilPt = await page.evaluate(() => {
    const b = Core._stairs.buttons().find(b => b.evil);
    return b ? b.x : null;
  });
  await clickWorld('#stairs-canvas', 'Core._stairs', evilPt, 0.65, 0);
  await sleep(300);
  check('злая кнопка = проигрыш (оверлей)', await page.$eval('#overlay', el => !el.classList.contains('hidden')));
  const ovTitle = await page.$eval('#ov-title', el => el.textContent);
  check('оверлей проигрыша показывает причину', ovTitle.includes('проиграл'), ovTitle);
  await page.click('#ov-btn');
  await sleep(200);
  check('после рестарта — снова stage 1', await page.evaluate(() => Core._stairs.stage) === 1);

  // безопасная кнопка → stage 2
  const safeX = await page.evaluate(() => Core._stairs.buttons().find(b => !b.evil).x);
  await clickWorld('#stairs-canvas', 'Core._stairs', safeX, 0.65, 0);
  await sleep(200);
  check('безопасная кнопка → выбор лестницы (stage 2)', await page.evaluate(() => Core._stairs.stage) === 2);
  // лестница «катушка: быстрый бег» (x=-9)
  await clickWorld('#stairs-canvas', 'Core._stairs', -9, 1.5, 0);
  await sleep(1500);
  const st3 = await page.evaluate(() => ({ stage: Core._stairs.stage, mode: Core._stairs.mode, runZ: Core._stairs.runZ }));
  check('после подъёма — забег (stage 3, режим speed)', st3.stage === 3 && st3.mode === 'speed', JSON.stringify(st3));
  check('персонаж бежит вперёд (runZ > 5)', st3.runZ > 5, `runZ=${st3.runZ.toFixed(1)}`);
  // прыжок
  await page.evaluate(() => Core._stairs.pressJump());
  await sleep(250);
  const jumped = await page.evaluate(() => Core._stairs.py);
  check('прыжок поднимает персонажа', jumped > 0.5, `py=${jumped.toFixed(2)}`);
  await shotStep('stairs-run');
  // смена полосы
  await page.evaluate(() => Core._stairs.moveLane(1));
  await sleep(400);
  const laneX = await page.evaluate(() => Math.abs(Core._stairs.lane));
  check('смена полосы работает', laneX === 2, `lane=${laneX}`);
  // финиш
  const coinsPre = await page.evaluate(() => Core.data.coins);
  await page.evaluate(() => { Core._stairs.runZ = Core._stairs.GOAL - 1; });
  await sleep(500);
  const coinsPost = await page.evaluate(() => Core.data.coins);
  check('победа: +2000 монет', coinsPost === coinsPre + 2000, `${coinsPre} → ${coinsPost}`);
  check('победа: оверлей показан', await page.$eval('#overlay', el => !el.classList.contains('hidden')));
  const wins = await page.evaluate(() => Core.data.stairsWins);
  check('победа засчитана (stairsWins=1)', wins === 1, `wins=${wins}`);
  await shotStep('stairs-win');

  /* ---------- 9. сохранение ---------- */
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  const savedCoins = await page.$eval('#coins', el => el.textContent);
  check('монеты сохраняются в localStorage после перезагрузки', savedCoins === String(coinsPost), `coins=${savedCoins}`);

  check('нет ошибок консоли за всю сессию', consoleErrors.length === 0, consoleErrors.slice(0, 3).join('; '));

} catch (e) {
  check('исключение во время теста', false, e.message);
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} тестов пройдено`);
if (failed.length) {
  console.log('Провалы:');
  for (const f of failed) console.log(' -', f.name, f.extra);
  process.exit(1);
}