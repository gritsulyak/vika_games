/* mobile-check.mjs — проверки мобильной играбельности «Закулисья 3D»:
   тач-управление нарисовано поверх игрового canvas (а не под ним),
   кнопки ходьбы/инструментов/мест/полос/прыжка реально работают пальцем. */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'test', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL = `http://127.0.0.1:${server.address().port}/index.html`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
let failures = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const consoleErrors = [];
page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()); });

async function rect(sel) {
  return page.$eval(sel, el => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, top: r.top, left: r.left, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  });
}
async function center(sel) {
  const r = await rect(sel);
  return { x: r.left + r.w / 2, y: r.top + r.h / 2 };
}
function inside(a, b, tol = 1.5) {
  return a && b && a.left >= b.left - tol && a.top >= b.top - tol && a.right <= b.right + tol && a.bottom <= b.bottom + tol;
}
function visible(a) { return a && a.w > 0 && a.h > 0; }
async function touchWorld(sel, hook, wx, wy, wz) {
  const pt = await page.evaluate((sel, hook, wx, wy, wz) => {
    const cv = document.querySelector(sel);
    const r = cv.getBoundingClientRect();
    const p = eval(hook).screenPosOf(wx, wy, wz);
    if (!p) return null;
    return { x: r.left + p.x * r.width / cv.width, y: r.top + p.y * r.height / cv.height };
  }, sel, hook, wx, wy, wz);
  if (!pt) return false;
  await page.touchscreen.tap(pt.x, pt.y);
  return true;
}
async function hold(sel, ms = 350) {
  const c = await center(sel);
  const t = await page.touchscreen.touchStart(c.x, c.y);
  const p = page.$eval(sel, el => el.classList.contains('pressed'));
  await sleep(ms);
  const during = await p;
  const cls = await page.$eval(sel, el => el.classList.contains('pressed'));
  await t.end();
  await sleep(60);
  return { during, cls };
}

try {
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  check('mobile: страница загрузилась без ошибок', consoleErrors.length === 0, consoleErrors.join('; '));
  const touchMode = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches);
  check('mobile: браузер в тач-режиме', touchMode);

  /* ================= СТРОИТЕЛЬ ================= */
  await page.evaluate(() => { Core.data.created = true; Core.save(); Core.go('build'); });
  await sleep(600);
  await page.evaluate(() => window.scrollTo(0, 0));

  const bCv = await rect('#build-canvas');
  const bTouch = await rect('#build-touch');
  const bUp = await rect('#build-touch .touch-dpad [data-dir="up"]');
  const bPal = await rect('#build-touch-palette');
  check('строитель mobile: тач-управление видно поверх canvas', visible(bTouch) && visible(bUp) && visible(bPal));
  check('строитель mobile: блок управления совпадает с областью canvas', inside(bTouch, bCv) && inside(bUp, bCv) && inside(bPal, bCv),
    JSON.stringify({ canvas: [bCv.left, bCv.top, bCv.right, bCv.bottom], up: [bUp.left, bUp.top, bUp.right, bUp.bottom] }));
  check('строитель mobile: canvas и кнопки помещаются в экран без скролла', bCv.bottom <= 844 && bTouch.bottom <= 844,
    `canvas.bottom=${bCv.bottom.toFixed(0)}, touch.bottom=${bTouch.bottom.toFixed(0)}`);
  check('строитель mobile: старые кнопки под canvas скрыты',
    await page.$eval('#dpad', el => getComputedStyle(el).display === 'none') &&
    await page.$eval('#palette', el => getComputedStyle(el).display === 'none'));
  check('строитель mobile: тач-подсказка показана, десктопная скрыта',
    await page.$eval('#screen-build .hint-touch', el => getComputedStyle(el).display !== 'none') &&
    await page.$eval('#screen-build .hint-desktop', el => getComputedStyle(el).display === 'none'));
  const bTools = await page.$$eval('#build-touch-palette [data-tool]', els => els.map(e => e.dataset.tool));
  check('строитель mobile: панель блоков на canvas содержит все 7 инструментов', bTools.length === 7 && bTools.includes('break'), bTools.join(','));

  // выбираем кирпич тапом по палитре на canvas
  const brickC = await center('#build-touch-palette [data-tool="brick"]');
  await page.touchscreen.tap(brickC.x, brickC.y);
  await sleep(100);
  check('строитель mobile: тап по палитре выбирает блок',
    await page.$eval('#build-touch-palette [data-tool="brick"]', el => el.classList.contains('sel')));

  // тап по земле ставит выбранный кирпич (id=3)
  await page.evaluate(() => { const p = Core._build.player(); p.x = 3; p.z = 25; p.lives = 3; p.invT = 0; });
  await sleep(250);
  const placedTouch = await touchWorld('#build-canvas', 'Core._build', 5, 0.01, 25);
  await sleep(200);
  const cellTouch = await page.evaluate(() => Core._build.getGrid()[12 * 24 + 2]);
  check('строитель mobile: тап по полю ставит выбранный блок', placedTouch && cellTouch === 3, `cell=${cellTouch}`);

  // удержание экранной стрелки двигает игрока
  const pos0 = await page.evaluate(() => { const p = Core._build.player(); return { x: p.x, z: p.z }; });
  const upHold = await hold('#build-touch .touch-dpad [data-dir="up"]', 380);
  const pos1 = await page.evaluate(() => { const p = Core._build.player(); return { x: p.x, z: p.z }; });
  const dist1 = Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z);
  check('строитель mobile: кнопка «вперёд» двигает героя и подсвечивается', dist1 > 0.8 && upHold.during,
    `d=${dist1.toFixed(2)}, pressed=${upHold.during}`);
  await sleep(250);
  const pos2 = await page.evaluate(() => { const p = Core._build.player(); return { x: p.x, z: p.z }; });
  check('строитель mobile: после отпускания кнопки герой останавливается',
    Math.hypot(pos2.x - pos1.x, pos2.z - pos1.z) < 0.2 && !(await page.$eval('#build-touch .touch-dpad [data-dir="up"]', el => el.classList.contains('pressed'))));

  // свайп по полю вращает камеру
  const camBefore = await page.evaluate(() => Core._build.screenPosOf(5, 0, 25));
  await page.touchscreen.touchStart(bCv.left + bCv.w * 0.55, bCv.top + bCv.h * 0.45);
  await page.touchscreen.touchMove(bCv.left + bCv.w * 0.55 + 55, bCv.top + bCv.h * 0.45 + 10);
  await page.touchscreen.touchEnd();
  await sleep(150);
  const camAfter = await page.evaluate(() => Core._build.screenPosOf(5, 0, 25));
  check('строитель mobile: свайп пальцем вращает камеру', camBefore && camAfter && Math.abs(camAfter.x - camBefore.x) > 5,
    camBefore && camAfter ? `dx=${(camAfter.x - camBefore.x).toFixed(1)}` : 'нет проекции');

  await page.screenshot({ path: path.join(SHOTS, 'mobile-build.png') });

  /* ================= ПРИЮТ ================= */
  await page.evaluate(() => {
    Core.data.kids = null; Core.save();
    Core.go('kids');
  });
  await sleep(700);
  await page.evaluate(() => window.scrollTo(0, 0));
  const kCv = await rect('#kids-canvas');
  const kTouch = await rect('#kids-touch');
  const kUp = await rect('#kids-touch .touch-dpad [data-dir="up"]');
  const kPlacesR = await rect('#kids-touch-places');
  check('приют mobile: тач-управление и кнопки мест видны поверх canvas',
    visible(kTouch) && visible(kUp) && visible(kPlacesR) && inside(kTouch, kCv) && inside(kPlacesR, kCv) && inside(kUp, kCv));
  check('приют mobile: canvas и кнопки помещаются в экран без скролла', kCv.bottom <= 844 && kTouch.bottom <= 844,
    `canvas.bottom=${kCv.bottom.toFixed(0)}`);
  check('приют mobile: старые кнопки мест под canvas скрыты',
    await page.$eval('#kids-places', el => getComputedStyle(el).display === 'none'));
  const touchPlaces = await page.$$eval('#kids-touch-places [data-place]', els => els.map(e => e.dataset.place));
  check('приют mobile: на canvas есть кнопки Дом/Магазин/Бургерная',
    touchPlaces.join(',') === 'home,shop,burger' && await page.$eval('#kids-touch-places [data-place="home"]', el => el.classList.contains('on')),
    touchPlaces.join(','));

  // кнопка «Магазин» на canvas запускает переход
  const shopC = await center('#kids-touch-places [data-place="shop"]');
  await page.touchscreen.tap(shopC.x, shopC.y);
  await sleep(120);
  const autoShop = await page.evaluate(() => Core._kids.player().auto);
  check('приют mobile: кнопка «Магазин» на canvas ведёт героя к магазину',
    Array.isArray(autoShop) && autoShop[0] === 4 && autoShop[1] === -12, JSON.stringify(autoShop));

  // удержание стрелки двигает героя (и сбрасывает автопереход)
  const kp0 = await page.evaluate(() => { const p = Core._kids.player(); return { x: p.x, z: p.z }; });
  const kHold = await hold('#kids-touch .touch-dpad [data-dir="right"]', 320);
  const kp1 = await page.evaluate(() => { const p = Core._kids.player(); return { x: p.x, z: p.z, auto: p.auto }; });
  const kd = Math.hypot(kp1.x - kp0.x, kp1.z - kp0.z);
  check('приют mobile: экранная стрелка двигает героя', kd > 0.8 && kHold.during && kp1.auto === null,
    `d=${kd.toFixed(2)}, pressed=${kHold.during}`);

  // тап по ребёнку в 3D-мире забирает его (тап не считается свайпом)
  const poolPt = await page.evaluate(() => {
    const K = Core._kids;
    const cv = document.getElementById('kids-canvas');
    const r = cv.getBoundingClientRect();
    for (const sp of K.poolSpots()) {
      const s = K.screenPosOf(sp.x, 1.1, sp.z);
      if (!s) continue;
      const x = r.left + s.x * r.width / cv.width;
      const y = r.top + s.y * r.height / cv.height;
      if (x > r.left + 20 && x < r.right - 20 && y > r.top + 20 && y < r.bottom - 20) return { x, y };
    }
    return null;
  });
  check('приют mobile: ребёнок с площадки виден на экране', poolPt !== null);
  if (poolPt) await page.touchscreen.tap(poolPt.x, poolPt.y);
  await sleep(300);
  const homeAfterTap = await page.evaluate(() => Core._kids.S().home.length);
  check('приют mobile: тап по ребёнку забирает его', homeAfterTap === 1, `home=${homeAfterTap}`);

  // статус ребёнка — панель под игровым полем, не перекрывает canvas
  const statusM = await page.evaluate(() => {
    const panel = document.getElementById('kids-status');
    const body = document.getElementById('kids-status-body');
    const cv = document.getElementById('kids-canvas');
    const pr = panel.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    const hd = panel.querySelector('.ks-head').getBoundingClientRect();
    return {
      visible: getComputedStyle(panel).display !== 'none' && pr.height > 0,
      below: pr.top >= cr.bottom - 1,
      headerInView: hd.bottom <= innerHeight,
      bodyVisible: getComputedStyle(body).display !== 'none',
      fields: panel.querySelectorAll('.ks-field').length,
      buttons: panel.querySelectorAll('.ks-actions .btn').length,
      title: document.getElementById('kids-status-title').textContent,
      rectTop: pr.top, canvasBottom: cr.bottom
    };
  });
  check('приют mobile: статус перенесён под игровое поле (не перекрывает canvas)',
    statusM.visible && statusM.below && statusM.fields === 4 && statusM.buttons === 2,
    JSON.stringify(statusM));
  check('приют mobile: шапка статуса и кнопка скрытия видны без скролла', statusM.headerInView && statusM.bodyVisible);

  // сворачиваем статус тапом — поле остаётся видимым, данные скрыты
  const cvBeforeToggle = await rect('#kids-canvas');
  const togC = await center('#kids-status-toggle');
  await page.touchscreen.tap(togC.x, togC.y);
  await sleep(120);
  const collapsedM = await page.evaluate(() => {
    const panel = document.getElementById('kids-status');
    const body = document.getElementById('kids-status-body');
    return {
      bodyDisplay: getComputedStyle(body).display,
      collapsed: panel.classList.contains('collapsed'),
      label: document.getElementById('kids-status-toggle').textContent
    };
  });
  const cvAfterToggle = await rect('#kids-canvas');
  check('приют mobile: статус скрывается кнопкой на панели',
    collapsedM.bodyDisplay === 'none' && collapsedM.collapsed && collapsedM.label.includes('Показать'), JSON.stringify(collapsedM));
  check('приют mobile: после скрытия статуса игровое поле не изменилось',
    Math.abs(cvAfterToggle.w - cvBeforeToggle.w) < 1 && Math.abs(cvAfterToggle.h - cvBeforeToggle.h) < 1);

  // показываем обратно
  await page.touchscreen.tap(togC.x, togC.y);
  await sleep(120);
  check('приют mobile: статус можно показать обратно',
    await page.$eval('#kids-status-body', el => getComputedStyle(el).display !== 'none'));

  // кнопка «Похвалить» в панели статуса работает тапом
  const praisePt = await page.evaluate(() => {
    const b = document.getElementById('kids-praise');
    let r = b.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) {
      b.scrollIntoView({ block: 'center' });
      r = b.getBoundingClientRect();
    }
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const el = document.elementFromPoint(x, y);
    return { x, y, hit: el ? (el.id || el.tagName) : null };
  });
  check('приют mobile: кнопка «Похвалить» доступна для тапа', praisePt.hit === 'kids-praise', JSON.stringify(praisePt));
  if (praisePt.hit === 'kids-praise') await page.touchscreen.tap(praisePt.x, praisePt.y);
  await sleep(200);
  const obeyAfterPraise = await page.evaluate(() => Core._kids.S().home[0].obey);
  check('приют mobile: тап по «Похвалить» работает', obeyAfterPraise >= 59 && obeyAfterPraise < 70, `obey=${obeyAfterPraise}`);

  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(120);
  await page.screenshot({ path: path.join(SHOTS, 'mobile-kids.png') });

  /* ================= ЛЕСТНИЦЫ ================= */
  await page.evaluate(() => { Core.go('stairs'); });
  await sleep(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  check('лестницы mobile: на этапе выбора кнопки тач-бегунки скрыты',
    await page.$eval('#stairs-touch', el => el.hidden && getComputedStyle(el).display === 'none'));

  // безопасная кнопка, видимая на экране
  const safePt = await page.evaluate(() => {
    const S = Core._stairs;
    const cv = document.getElementById('stairs-canvas');
    const r = cv.getBoundingClientRect();
    for (const b of S.buttons()) {
      if (b.evil) continue;
      const p = S.screenPosOf(b.x, 0.65, 0);
      if (!p) continue;
      const x = r.left + p.x * r.width / cv.width;
      const y = r.top + p.y * r.height / cv.height;
      if (x > r.left + 30 && x < r.right - 30 && y > r.top + 30 && y < r.bottom - 30) return { x, y };
    }
    return null;
  });
  check('лестницы mobile: безопасная кнопка видна на экране', safePt !== null);
  if (safePt) await page.touchscreen.tap(safePt.x, safePt.y);
  await sleep(200);
  check('лестницы mobile: тап по кнопке открывает выбор лестницы', await page.evaluate(() => Core._stairs.stage) === 2);

  const ladOk = await touchWorld('#stairs-canvas', 'Core._stairs', 0, 1.5, 0);
  await sleep(1500);
  const runState = await page.evaluate(() => ({ stage: Core._stairs.stage, mode: Core._stairs.mode }));
  check('лестницы mobile: тап по лестнице запускает забег', ladOk && runState.stage === 3 && runState.mode === 'mid', JSON.stringify(runState));

  const sCv = await rect('#stairs-canvas');
  const sTouchR = await rect('#stairs-touch');
  const sLanesR = await rect('#stairs-touch .touch-lanes');
  const sJumpR = await rect('#stairs-jump');
  check('лестницы mobile: кнопки полос и прыжка видны поверх canvas в забеге',
    visible(sTouchR) && visible(sLanesR) && visible(sJumpR) && inside(sLanesR, sCv) && inside(sJumpR, sCv) && sCv.bottom <= 844);
  check('лестницы mobile: кнопка прыжка подписана для обычного режима',
    (await page.$eval('#stairs-jump-label', el => el.textContent)) === 'Прыжок');

  // смена полос тапом по кнопкам на canvas
  const rightBtn = await center('#stairs-touch [data-lane="1"]');
  await page.touchscreen.tap(rightBtn.x, rightBtn.y);
  await sleep(80);
  const laneR1 = await page.evaluate(() => Core._stairs.lane);
  await page.touchscreen.tap(rightBtn.x, rightBtn.y);
  await sleep(80);
  await page.touchscreen.tap(rightBtn.x - 80, rightBtn.y); // левая кнопка рядом
  await sleep(80);
  const laneBack = await page.evaluate(() => Core._stairs.lane);
  check('лестницы mobile: кнопки ◀ ▶ меняют полосу', laneR1 === 2 && laneBack === 1, `${laneR1} → ${laneBack}`);

  // удержание кнопки прыжка: прыжок, а второй палец на полосе не сбрасывает удержание
  const jumpC = await center('#stairs-jump');
  const jt = await page.touchscreen.touchStart(jumpC.x, jumpC.y);
  await sleep(140);
  const jState = await page.evaluate(() => ({ py: Core._stairs.py, hold: Core._stairs.holdUp }));
  check('лестницы mobile: кнопка прыжка поднимает героя и держит удержание', jState.py > 0.3 && jState.hold, JSON.stringify(jState));
  const lt = await page.touchscreen.touchStart(rightBtn.x, rightBtn.y);
  await sleep(60);
  await lt.end();
  await sleep(60);
  const holdAfterOtherFinger = await page.evaluate(() => ({ hold: Core._stairs.holdUp, lane: Core._stairs.lane }));
  check('лестницы mobile: отпускание второго пальца не сбрасывает удержание прыжка', holdAfterOtherFinger.hold === true,
    JSON.stringify(holdAfterOtherFinger));
  await jt.end();
  await sleep(60);
  check('лестницы mobile: после отпускания кнопки прыжка удержание сброшено',
    await page.evaluate(() => Core._stairs.holdUp) === false);

  // тап по самому полю тоже прыжок (ждём приземления после предыдущего прыжка)
  await sleep(1300);
  const grounded = await page.evaluate(() => Core._stairs.onGround);
  await page.touchscreen.tap(sCv.left + sCv.w * 0.5, sCv.top + sCv.h * 0.45);
  await sleep(140);
  const tapJumpPy = await page.evaluate(() => Core._stairs.py);
  check('лестницы mobile: тап по полю тоже прыгает', grounded && tapJumpPy > 0.2, `grounded=${grounded}, py=${tapJumpPy.toFixed(2)}`);

  await page.screenshot({ path: path.join(SHOTS, 'mobile-stairs-run.png') });

  // режим ковра-самолёта: подпись «Вверх» и подъём при удержании
  await page.evaluate(() => Core._stairs.startRun('fly'));
  await sleep(120);
  check('лестницы mobile: на ковре кнопка подписана «Вверх»',
    (await page.$eval('#stairs-jump-label', el => el.textContent)) === 'Вверх');
  const jt2 = await page.touchscreen.touchStart(jumpC.x, jumpC.y);
  await sleep(450);
  const flyPy = await page.evaluate(() => Core._stairs.py);
  await jt2.end();
  check('лестницы mobile: на ковре удержание кнопки поднимает вверх', flyPy > 0.5, `py=${flyPy.toFixed(2)}`);

  /* ================= ГЕОМЕТРИЯ НА МАЛЕНЬКИХ ЭКРАНАХ ================= */
  for (const [vw, vh] of [[360, 640], [320, 568]]) {
    await page.setViewport({ width: vw, height: vh, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await sleep(300);
    for (const [name, go, cvSel, touchSel, ctrlSel, wantCount] of [
      ['строитель', 'build', '#build-canvas', '#build-touch', '.touch-dpad [data-dir]', 4],
      ['приют', 'kids', '#kids-canvas', '#kids-touch', '.touch-dpad [data-dir]', 4],
      ['лестницы', 'stairs', '#stairs-canvas', '#stairs-touch', '.touch-lanes button, #stairs-jump', 3]
    ]) {
      await page.evaluate(g => { Core.go(g); window.scrollTo(0, 0); }, go);
      await sleep(450);
      if (name === 'лестницы') await page.evaluate(() => Core._stairs.startRun('speed'));
      await sleep(150);
      const cvR = await rect(cvSel);
      const tr = await rect(touchSel);
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      const btns = await page.$$eval(touchSel + ' ' + ctrlSel, els => els.map(el => {
        const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
      }));
      const ok = visible(tr) && tr.w > 0 && tr.h > 0 && inside(tr, cvR) && btns.length === wantCount && btns.every(b => inside(b, cvR)) &&
        cvR.right <= vw && cvR.bottom <= vh && noOverflow;
      check(`mobile ${vw}×${vh}: ${name} — кнопки внутри canvas, без горизонтального скролла и влезают в экран`, ok,
        `canvas.bottom=${cvR.bottom.toFixed(0)}, controls=${btns.length}, overflow=${!noOverflow}`);
    }
  }

  check('mobile: нет ошибок консоли за всю сессию', consoleErrors.length === 0, consoleErrors.slice(0, 3).join('; '));
} catch (e) {
  check('исключение во время мобильного теста', false, e.stack || e.message);
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} мобильных проверок пройдено`);
if (failed.length) {
  console.log('Провалы:');
  for (const f of failed) console.log(' -', f.name, f.extra);
  process.exit(1);
}
