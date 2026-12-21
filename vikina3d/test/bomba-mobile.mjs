/* mobile-check.mjs — проверка «Бомбы 3D» на телефонах (тач-эмуляция). */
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
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL = `http://127.0.0.1:${server.address().port}/index.html`;

const SHOT = process.argv.includes('--shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, passed = 0;
function check(name, cond, extra = '') {
  if (cond) passed++; else failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars']
});

async function drag(client, x1, y1, x2, y2, hold = 340) {
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1, id: 1 }] });
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * u, y: y1 + (y2 - y1) * u, id: 1 }]
    });
    await sleep(16);
  }
  await sleep(hold);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(60);
}

async function pinch(client, x1, y1, x2, y2, dx) {
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1, id: 1 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1, id: 1 }, { x: x2, y: y2, id: 2 }] });
  for (let i = 1; i <= 5; i++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: x1, y: y1, id: 1 }, { x: x2 + dx * i / 5, y: y2, id: 2 }]
    });
    await sleep(18);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: x1, y: y1, id: 1 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(60);
}

for (const vp of [
  { name: '390x844', width: 390, height: 844 },
  { name: '360x640', width: 360, height: 640 },
  { name: '320x568', width: 320, height: 568 }
]) {
  console.log(`\n=== ${vp.name} ===`);
  const page = await browser.newPage();
  await page.setViewport({ width: vp.width, height: vp.height, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const client = await page.target().createCDPSession();
  const overflow = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  try {
    await page.goto(URL, { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
    await sleep(250);
    check(`${vp.name}: старт без горизонтальной прокрутки`, await overflow());
    await page.tap('#btn-play');
    await sleep(250);
    check(`${vp.name}: выбор персонажа открыт`, await page.$eval('#screen-create', el => el.classList.contains('active')));
    await page.evaluate(() => {
      document.querySelectorAll('#styles .btn')[2].click(); // принцесса
      const n = document.getElementById('char-name');
      n.value = 'Мобилка';
      n.dispatchEvent(new Event('input'));
      document.getElementById('btn-save-char').click();
    });
    await sleep(250);
    check(`${vp.name}: общий хаб без горизонтальной прокрутки`, await overflow());
    await page.tap('#screen-hub [data-go="bomba"]');
    await sleep(200);
    check(`${vp.name}: хаб Бомбы без горизонтальной прокрутки`, await overflow());
    check(`${vp.name}: карточка Хамкелекона видна`, await page.$eval('#card-camp', el => {
      const r = el.getBoundingClientRect();
      return r.width > 200 && r.height > 60;
    }));

    // арена
    await page.tap('#card-arena');
    await sleep(350);
    check(`${vp.name}: в арене выбранный персонаж`, await page.evaluate(() => {
      const c = Bomba.Arena.state.chars[0];
      return c.name === 'Мобилка' && c.colors.shirt === Core.data.char.shirt;
    }));
    check(`${vp.name}: арена без горизонтальной прокрутки`, await overflow());
    const arenaBox = await page.$eval('#arena-canvas', el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    check(`${vp.name}: поле арены влезает в экран`, arenaBox.x >= 0 && arenaBox.x + arenaBox.w <= vp.width + 1 && arenaBox.h >= 250,
      JSON.stringify(arenaBox));
    const passVisible = await page.$eval('#arena-pass', el => {
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && r.width >= 60 && r.x >= 0 && r.x + r.width <= window.innerWidth + 1 && r.y + r.height <= window.innerHeight;
    });
    check(`${vp.name}: кнопка ПЕРЕДАТЬ видна на экране`, passVisible);
    await page.evaluate(() => Bomba.Arena.debug.skipCountdown());
    await sleep(180);

    // палец-джойстик: тянем вверх от центра поля
    const cx = arenaBox.x + arenaBox.w / 2, cy = arenaBox.y + arenaBox.h * 0.72;
    const p0 = await page.evaluate(() => {
      const s = Bomba.Arena.state;
      return { x: s.chars[0].x, z: s.chars[0].z, yaw: s.ren.cam.yaw };
    });
    const dragP = drag(client, cx, cy, cx, cy - 58);
    await sleep(120);
    const stickOn = await page.$eval('.arena-wrap .touch-stick', el => el.classList.contains('on'));
    await dragP;
    const p1 = await page.evaluate(() => ({ x: Bomba.Arena.state.chars[0].x, z: Bomba.Arena.state.chars[0].z }));
    check(`${vp.name}: джойстик появляется под пальцем`, stickOn);
    check(`${vp.name}: палец двигает героя`, Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.4,
      `Δ=${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)}`);
    {
      const dx = p1.x - p0.x, dz = p1.z - p0.z;
      const sx = dx * Math.cos(p0.yaw) - dz * Math.sin(p0.yaw);
      const depth = dx * Math.sin(p0.yaw) + dz * Math.cos(p0.yaw);
      check(`${vp.name}: палец вверх — герой бежит вверх экрана`, depth > 0.4 && depth > Math.abs(sx) * 2,
        `sx=${sx.toFixed(2)} depth=${depth.toFixed(2)}`);
    }

    // два пальца — камера
    const yaw0 = await page.evaluate(() => Bomba.Arena.state.orbit.yaw);
    await pinch(client, cx - 30, cy, cx + 30, cy, 55);
    const yaw1 = await page.evaluate(() => Bomba.Arena.state.orbit.yaw);
    check(`${vp.name}: двумя пальцами вращается камера`, Math.abs(yaw1 - yaw0) > 0.05, `Δyaw=${(yaw1 - yaw0).toFixed(2)}`);

    // кнопка ПЕРЕДАТЬ: неактивна и не подсвечена, пока рядом никого нет
    await page.evaluate(() => {
      const s = Bomba.Arena.state, p = s.chars[0];
      p.x = 0; p.z = 0;
      s.chars[1].x = -10; s.chars[1].z = 0;
      s.chars[2].x = 10; s.chars[2].z = 10;
      s.chars[3].x = 10; s.chars[3].z = -10;
      Bomba.Arena.debug.setHolder(0);
      Bomba.Arena.debug.setFuse(9);
      s.passCd = 0;
    });
    await sleep(110);
    const farPass = await page.evaluate(() => {
      const b = document.getElementById('arena-pass');
      return { disabled: b.disabled, ready: b.classList.contains('ready'), bg: getComputedStyle(b).backgroundImage };
    });
    check(`${vp.name}: ПЕРЕДАТЬ неактивна без игрока рядом`, farPass.disabled && !farPass.ready && !/253, 224, 71/.test(farPass.bg), JSON.stringify(farPass));
    await page.evaluate(() => document.getElementById('arena-pass').click());
    await sleep(60);
    check(`${vp.name}: неактивная ПЕРЕДАТЬ не передаёт бомбу`, await page.evaluate(() => Bomba.Arena.state.holder === 0));

    // ставим бота на расстоянии ~4 (в широкой зоне передачи): кнопка жёлтая и активна
    await page.evaluate(() => {
      const s = Bomba.Arena.state, p = s.chars[0], b = s.chars[1];
      p.x = 0; p.z = 0; b.x = 4.2; b.z = 0;
      s.chars[2].x = 12; s.chars[2].z = 12;
      s.chars[3].x = 12; s.chars[3].z = -12;
      Bomba.Arena.debug.setHolder(0);
      Bomba.Arena.debug.setFuse(9);
      s.passCd = 0;
      s.passLinger = 0;
    });
    await sleep(90);
    const nearPass = await page.evaluate(() => {
      const b = document.getElementById('arena-pass');
      const s = Bomba.Arena.state, p = s.chars[0], bot = s.chars[1];
      return {
        d: Math.hypot(bot.x - p.x, bot.z - p.z),
        disabled: b.disabled, ready: b.classList.contains('ready'),
        anim: getComputedStyle(b).animationName,
        bg: getComputedStyle(b).backgroundImage,
        tip: document.getElementById('arena-tip').textContent
      };
    });
    check(`${vp.name}: ПЕРЕДАТЬ активна и подсвечена с игроком рядом (~4)`,
      !nearPass.disabled && nearPass.ready && /pass-ready/.test(nearPass.anim), JSON.stringify(nearPass));
    check(`${vp.name}: ПЕРЕДАТЬ становится жёлтой с игроком рядом`,
      /253, 224, 71/.test(nearPass.bg), JSON.stringify(nearPass));
    check(`${vp.name}: подсказка сообщает, что игрок рядом`, /рядом/.test(nearPass.tip), nearPass.tip);
    if (vp.name === '390x844' && SHOT) await page.screenshot({ path: path.join(SHOTS, 'm-arena-ready.png') });
    await page.tap('#arena-pass');
    await sleep(140);
    const afterPass = await page.evaluate(() => ({
      holder: Bomba.Arena.state.holder,
      ready: document.getElementById('arena-pass').classList.contains('ready'),
      disabled: document.getElementById('arena-pass').disabled
    }));
    check(`${vp.name}: кнопка ПЕРЕДАТЬ работает по тапу`, afterPass.holder === 1 && !afterPass.ready && afterPass.disabled, JSON.stringify(afterPass));
    await sleep(680);
    const noReturn = await page.evaluate(() => ({ holder: Bomba.Arena.state.holder, block: Bomba.Arena.state.playerPassBlock }));
    check(`${vp.name}: бот не возвращает бомбу сразу после паса (1 с)`, noReturn.holder !== 0 && noReturn.block > 0, JSON.stringify(noReturn));

    // пас вторым пальцем, пока первый палец держит джойстик на поле
    await page.evaluate(() => {
      const s = Bomba.Arena.state, p = s.chars[0], b = s.chars[1];
      p.x = 0; p.z = 0; b.x = 1.8; b.z = 0;
      s.chars[2].x = 12; s.chars[2].z = 12;
      s.chars[3].x = 12; s.chars[3].z = -12;
      Bomba.Arena.debug.setHolder(0);
      Bomba.Arena.debug.setFuse(9.5);
      s.passCd = 0; s.passLinger = 0; s.playerPassBlock = 0;
    });
    await sleep(90);
    const passBtnBox = await page.$eval('#arena-pass', el => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const jx = arenaBox.x + arenaBox.w * 0.5, jy = arenaBox.y + arenaBox.h * 0.62;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx, y: jy - 30, id: 1 }] });
    await sleep(40);
    const heldBefore = await page.evaluate(() => ({
      holder: Bomba.Arena.state.holder,
      joy: Bomba.Arena.state.joy.active(),
      ready: Bomba.Arena.state.ready
    }));
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: jx, y: jy - 30, id: 1 }, { x: passBtnBox.x, y: passBtnBox.y, id: 2 }]
    });
    await sleep(90);
    const twoFinger = await page.evaluate(() => ({ holder: Bomba.Arena.state.holder }));
    check(`${vp.name}: пас вторым пальцем при зажатом джойстике`,
      heldBefore.joy && heldBefore.ready && heldBefore.holder === 0 && twoFinger.holder !== 0,
      JSON.stringify({ heldBefore, ...twoFinger }));
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(80);
    await page.evaluate(() => { Bomba.Arena.state.joy.reset(); });
    if (vp.name === '390x844' && SHOT) await page.screenshot({ path: path.join(SHOTS, 'm-arena.png') });

    // Хамкелекон
    await page.evaluate(() => {
      Bomba.Core.data.unlockedCamp = true;
      Bomba.Core.data.fantiki = 100;
      Bomba.Core.data.camp.hunger = 60;
      Bomba.Core.go('camp');
    });
    await sleep(350);
    check(`${vp.name}: Хамкелекон без горизонтальной прокрутки`, await overflow());
    check(`${vp.name}: в Хамкелеконе выбранный персонаж`, await page.evaluate(() => {
      const p = Bomba.Camp.state.player;
      return p.name === 'Мобилка' && p.colors.shirt === Core.data.char.shirt;
    }));
    const campBox = await page.$eval('#camp-canvas', el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    check(`${vp.name}: поле Хамкелекона влезает в экран`, campBox.x >= 0 && campBox.x + campBox.w <= vp.width + 1 && campBox.h >= 250,
      JSON.stringify(campBox));
    const campBtns = await page.evaluate(() => {
      const el = document.getElementById('camp-touch-pick');
      const r = el.getBoundingClientRect();
      return { pick: getComputedStyle(el).display !== 'none' && r.width >= 40 && r.x >= 0 && r.x + r.width <= innerWidth + 1 && r.y + r.height <= innerHeight };
    });
    const touchFeedVisible = await page.$$eval('#camp-stage .touch-feeds button', els => els.every(el => {
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && r.width >= 40 && r.x >= 0 && r.x + r.width <= innerWidth + 1 && r.y + r.height <= innerHeight;
    }));
    check(`${vp.name}: тач-кнопки Хамкелекона видны`, campBtns.pick && touchFeedVisible, JSON.stringify(campBtns));

    // берём Огонька
    await page.tap('#camp-touch-pick');
    await sleep(160);
    check(`${vp.name}: Огонёк берётся на руки по тапу`, await page.evaluate(() => Bomba.Camp.state.pet.state === 'held'));
    // кормим угольком
    const h0 = await page.evaluate(() => Bomba.Camp.camp.hunger);
    await page.tap('#camp-stage .touch-feeds [data-feed="coal"]');
    await sleep(150);
    const fed = await page.evaluate(() => ({ h: Bomba.Camp.camp.hunger, f: Bomba.Core.data.fantiki, st: Bomba.Camp.state.pet.state }));
    check(`${vp.name}: уголёк кормит по тачу и списывает 10 🍬`, fed.h > h0 && fed.f === 90 && fed.st === 'held', JSON.stringify({ h0, ...fed }));

    // движение с Огоньком на руках
    const c0 = await page.evaluate(() => {
      const s = Bomba.Camp.state;
      return { x: s.player.x, z: s.player.z, yaw: s.ren.cam.yaw };
    });
    await drag(client, campBox.x + campBox.w * 0.5, campBox.y + campBox.h * 0.72, campBox.x + campBox.w * 0.5 + 50, campBox.y + campBox.h * 0.72, 300);
    const c1 = await page.evaluate(() => ({ x: Bomba.Camp.state.player.x, z: Bomba.Camp.state.player.z, st: Bomba.Camp.state.pet.state }));
    check(`${vp.name}: палец двигает героя в Хамкелеконе`, Math.hypot(c1.x - c0.x, c1.z - c0.z) > 0.4 && c1.st === 'held',
      `Δ=${Math.hypot(c1.x - c0.x, c1.z - c0.z).toFixed(2)}`);
    {
      const dx = c1.x - c0.x, dz = c1.z - c0.z;
      const sx = dx * Math.cos(c0.yaw) - dz * Math.sin(c0.yaw);
      const depth = dx * Math.sin(c0.yaw) + dz * Math.cos(c0.yaw);
      check(`${vp.name}: палец вправо — герой бежит вправо по экрану`, sx > 0.4 && sx > Math.abs(depth) * 2,
        `sx=${sx.toFixed(2)} depth=${depth.toFixed(2)}`);
    }
    // отпускаем
    await page.tap('#camp-touch-pick');
    await sleep(140);
    check(`${vp.name}: Огонька можно опустить`, await page.evaluate(() => ['idle', 'returning'].includes(Bomba.Camp.state.pet.state)));
    if (vp.name === '390x844' && SHOT) await page.screenshot({ path: path.join(SHOTS, 'm-camp.png') });

    check(`${vp.name}: нет ошибок в консоли`, errors.length === 0, errors.join('; '));
  } catch (e) {
    failed++;
    console.log('FAIL  TEST CRASH:', e.message);
    try { await page.screenshot({ path: path.join(SHOTS, `m-crash-${vp.name}.png`) }); } catch (_) {}
  }
  await page.close();
}

await browser.close();
server.close();
console.log(`\nИтого: ${passed}/${passed + failed} PASS`);
if (failed) process.exit(1);
