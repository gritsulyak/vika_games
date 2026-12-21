/* smoke.mjs — браузерная проверка «Бомбы 3D» (headless Chrome).
   Запуск: node smoke.mjs [--shots] */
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
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404); res.end('nf'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL = `http://127.0.0.1:${server.address().port}/index.html`;

const results = [];
let failed = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond });
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOT = process.argv.includes('--shots');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1280,860', '--hide-scrollbars']
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

async function shot(name) { if (SHOT) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
async function clickText(sel, text) {
  const ok = await page.evaluate((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text));
    if (!el) return false;
    el.click(); return true;
  }, sel, text);
  if (!ok) throw new Error(`Не найдена кнопка ${sel} «${text}»`);
}

try {
  await page.goto(URL, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await sleep(300);
  await shot('01-start');
  check('стартовый экран активен', await page.$eval('#screen-start', el => el.classList.contains('active')));
  check('нет ошибок при загрузке', errors.length === 0, errors.join('; '));

  await page.click('#btn-play');
  await sleep(250);
  check('новый игрок попадает к выбору персонажа', await page.$eval('#screen-create', el => el.classList.contains('active')));
  await page.evaluate(() => {
    document.querySelectorAll('#styles .btn')[5].click(); // зомби-стиль
    const n = document.getElementById('char-name');
    n.value = 'Бомбик';
    n.dispatchEvent(new Event('input'));
  });
  await page.click('#btn-save-char');
  await sleep(250);
  check('общий хаб открылся', await page.$eval('#screen-hub', el => el.classList.contains('active')));
  check('карточка Бомбы есть в общем хабе', await page.$('#screen-hub [data-go="bomba"]') !== null);
  await page.click('#screen-hub [data-go="bomba"]');
  await sleep(200);
  await shot('02-hub');
  check('хаб Бомбы открылся', await page.$eval('#screen-bomba', el => el.classList.contains('active')));
  check('Хамкелекон закрыт', await page.$eval('#card-camp', el => el.classList.contains('locked')));
  check('стартовый кошелёк 40 фантиков', await page.$eval('#fantiki', el => el.textContent === '40'));
  check('локации арены — 3 кнопки', await page.$$eval('#theme-chips .theme-chip', els => els.length === 3));

  // меняем локацию арены
  await page.click('#theme-chips .theme-chip:nth-child(2)');
  await sleep(100);
  check('тема арены сменилась на снежную', await page.evaluate(() => Bomba.Core.data.arenaTheme === 'snow'));
  await page.click('#theme-chips .theme-chip:nth-child(1)');

  // арена
  await page.click('#card-arena');
  await sleep(350);
  check('арена открылась', await page.$eval('#screen-arena', el => el.classList.contains('active')));
  await shot('03-arena-countdown');
  await page.evaluate(() => Bomba.Arena.debug.skipCountdown());
  await sleep(220);
  const play = await page.evaluate(() => {
    const s = Bomba.Arena.state;
    return { phase: s.phase, fuse: s.fuse, holder: s.holder, chars: s.chars.length, canvasW: document.querySelector('#arena-canvas').width };
  });
  check('раунд идёт, 4 персонажа', play.phase === 'play' && play.chars === 4, JSON.stringify(play));
  check('таймер бомбы стартует с 10 и тикает', play.fuse > 8.5 && play.fuse <= 10, 'fuse=' + play.fuse.toFixed(2));
  check('canvas отрисован', play.canvasW > 100, 'w=' + play.canvasW);
  const heroArena = await page.evaluate(() => {
    const c = Bomba.Arena.state.chars[0];
    return { name: c.name, colors: c.colors, saved: Core.data.char };
  });
  check('в арене выбранный персонаж', heroArena.name === 'Бомбик' && heroArena.colors.shirt === heroArena.saved.shirt && heroArena.colors.skin === heroArena.saved.skin,
    JSON.stringify({ name: heroArena.name, shirt: heroArena.colors.shirt }));
  await shot('04-arena-play');

  // движение игрока
  const before = await page.evaluate(() => ({ x: Bomba.Arena.state.chars[0].x, z: Bomba.Arena.state.chars[0].z }));
  await page.keyboard.down('KeyW');
  await sleep(350);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => ({ x: Bomba.Arena.state.chars[0].x, z: Bomba.Arena.state.chars[0].z }));
  check('игрок двигается с клавиатуры', Math.hypot(after.x - before.x, after.z - before.z) > 0.5, JSON.stringify({ before, after }));

  // направления движения относительно камеры (камера повёрнута)
  await page.evaluate(() => { Bomba.Arena.state.orbit.yaw = 0.9; });
  await sleep(160);
  const arenaDir = {};
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA']) {
    const p0 = await page.evaluate(() => {
      const s = Bomba.Arena.state;
      return { x: s.chars[0].x, z: s.chars[0].z, yaw: s.ren.cam.yaw };
    });
    await page.keyboard.down(key);
    await sleep(260);
    await page.keyboard.up(key);
    await sleep(40);
    const p1 = await page.evaluate(() => { const c = Bomba.Arena.state.chars[0]; return { x: c.x, z: c.z }; });
    const dx = p1.x - p0.x, dz = p1.z - p0.z;
    arenaDir[key] = {
      sx: dx * Math.cos(p0.yaw) - dz * Math.sin(p0.yaw),
      depth: dx * Math.sin(p0.yaw) + dz * Math.cos(p0.yaw)
    };
  }
  const dirStr = JSON.stringify(arenaDir, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v);
  check('арена: W бежит вверх экрана (от камеры)', arenaDir.KeyW.depth > 0.4 && arenaDir.KeyW.depth > Math.abs(arenaDir.KeyW.sx) * 2, dirStr);
  check('арена: D бежит вправо по экрану', arenaDir.KeyD.sx > 0.4 && arenaDir.KeyD.sx > Math.abs(arenaDir.KeyD.depth) * 2, dirStr);
  check('арена: S бежит вниз экрана (к камере)', arenaDir.KeyS.depth < -0.4 && -arenaDir.KeyS.depth > Math.abs(arenaDir.KeyS.sx) * 2, dirStr);
  check('арена: A бежит влево по экрану', arenaDir.KeyA.sx < -0.4 && -arenaDir.KeyA.sx > Math.abs(arenaDir.KeyA.depth) * 2, dirStr);
  await page.evaluate(() => { Bomba.Arena.state.orbit.yaw = 0; });
  await sleep(100);

  // кнопка «Передать»: неактивна, пока рядом никого нет
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0];
    p.x = 0; p.z = 0;
    A.chars[1].x = -10; A.chars[1].z = 0;
    A.chars[2].x = 10; A.chars[2].z = 10;
    A.chars[3].x = 10; A.chars[3].z = -10;
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(9);
    A.passCd = 0;
  });
  await sleep(130);
  const farPass = await page.evaluate(() => {
    const side = document.getElementById('arena-pass-side');
    const touch = document.getElementById('arena-pass');
    return {
      sideDisabled: side.disabled, touchDisabled: touch.disabled,
      sideReady: side.classList.contains('ready'), touchReady: touch.classList.contains('ready'),
      sideBg: getComputedStyle(side).backgroundImage,
      tip: document.getElementById('arena-tip').textContent
    };
  });
  check('кнопка «Передать» неактивна без игрока рядом', farPass.sideDisabled && farPass.touchDisabled, JSON.stringify(farPass));
  check('кнопка «Передать» не подсвечена без игрока рядом', !farPass.sideReady && !farPass.touchReady && !/253, 224, 71/.test(farPass.sideBg), JSON.stringify(farPass));
  await page.evaluate(() => document.getElementById('arena-pass-side').click());
  await sleep(70);
  check('неактивная кнопка не передаёт бомбу', await page.evaluate(() => Bomba.Arena.state.holder === 0));

  // кнопка «Передать»: активна и подсвечена, когда игрок рядом
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; b.x = 1.5; b.z = 0;
    A.chars[2].x = 12; A.chars[2].z = 12;
    A.chars[3].x = 12; A.chars[3].z = -12;
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(9);
    A.passCd = 0;
  });
  await sleep(80);
  const nearPass = await page.evaluate(() => {
    const side = document.getElementById('arena-pass-side');
    const touch = document.getElementById('arena-pass');
    return {
      sideDisabled: side.disabled, touchDisabled: touch.disabled,
      sideReady: side.classList.contains('ready'), touchReady: touch.classList.contains('ready'),
      sideAnim: getComputedStyle(side).animationName,
      sideBg: getComputedStyle(side).backgroundImage,
      touchBg: getComputedStyle(touch).backgroundImage,
      sideText: side.textContent,
      tip: document.getElementById('arena-tip').textContent
    };
  });
  check('кнопка «Передать» активна, когда игрок рядом', !nearPass.sideDisabled && !nearPass.touchDisabled, JSON.stringify(nearPass));
  check('кнопка «Передать» подсвечена, когда игрок рядом',
    nearPass.sideReady && nearPass.touchReady && /side-ready/.test(nearPass.sideAnim), JSON.stringify(nearPass));
  check('кнопка «Передать» становится жёлтой с именем игрока рядом',
    /253, 224, 71/.test(nearPass.sideBg) && /253, 224, 71/.test(nearPass.touchBg) && /Мила/.test(nearPass.sideText),
    JSON.stringify(nearPass));
  check('подсказка сообщает, что игрок рядом', /рядом/.test(nearPass.tip), nearPass.tip);
  await shot('04b-arena-ready');
  await page.click('#arena-pass-side');
  await sleep(120);
  const passed = await page.evaluate(() => ({
    holder: Bomba.Arena.state.holder, fuse: Bomba.Arena.state.fuse,
    sideReady: document.getElementById('arena-pass-side').classList.contains('ready')
  }));
  check('передача бомбы кнопкой «Передать»', passed.holder === 1 && !passed.sideReady, JSON.stringify(passed));

  // кнопка срабатывает в момент нажатия, даже если игрок в этот момент бежит
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; p.dead = false;
    b.x = 2.4; b.z = 0;
    A.chars[2].x = 12; A.chars[2].z = 12;
    A.chars[3].x = 12; A.chars[3].z = -12;
    A.orbit.yaw = 0;
    A.fuse = 9;
    A.passCd = 0; A.passLinger = 0; A.playerPassBlock = 0;
    Bomba.Arena.debug.setHolder(0);
  });
  await sleep(80);
  const passBtn = await page.$eval('#arena-pass-side', el => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.keyboard.down('KeyW');
  await sleep(40);
  await page.mouse.move(passBtn.x, passBtn.y);
  await page.mouse.down();
  await sleep(50);
  const pressedHolder = await page.evaluate(() => Bomba.Arena.state.holder);
  await page.mouse.up();
  await page.keyboard.up('KeyW');
  check('кнопка «Передать» срабатывает в момент нажатия, даже во время бега', pressedHolder !== 0, 'holder=' + pressedHolder);

  // широкая зона передачи: кнопка желтеет уже на расстоянии ~4–5
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; b.x = -4.4; b.z = 0;
    A.chars[2].x = 12; A.chars[2].z = 12;
    A.chars[3].x = 12; A.chars[3].z = -12;
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(9);
    A.passCd = 0;
    A.passLinger = 0;
  });
  await sleep(70);
  const midPass = await page.evaluate(() => {
    const A = Bomba.Arena.state, side = document.getElementById('arena-pass-side');
    const p = A.chars[0], b = A.chars[1];
    return {
      d: Math.hypot(b.x - p.x, b.z - p.z),
      ready: A.ready, disabled: side.disabled,
      bg: getComputedStyle(side).backgroundImage
    };
  });
  check('кнопка «Передать» желтеет на расстоянии ~4–5', midPass.ready && !midPass.disabled && /253, 224, 71/.test(midPass.bg), JSON.stringify(midPass));
  // цель чуть отбежала в момент нажатия — льготное окно позволяет передать
  await page.evaluate(() => {
    const b = Bomba.Arena.state.chars[1];
    b.x = -5.2; b.z = 0;
  });
  await page.click('#arena-pass-side');
  await sleep(110);
  const lingerPass = await page.evaluate(() => ({ holder: Bomba.Arena.state.holder }));
  check('передача срабатывает, даже если цель чуть отбежала при нажатии', lingerPass.holder === 1, JSON.stringify(lingerPass));
  // вне зоны (без сближения) кнопка снова неактивна
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; b.x = -6.2; b.z = 0;
    A.chars[2].x = 12; A.chars[2].z = 12;
    A.chars[3].x = 12; A.chars[3].z = -12;
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(9);
    A.passCd = 0;
    A.passLinger = 0;
  });
  await sleep(40);
  const tooFar = await page.evaluate(() => ({
    ready: Bomba.Arena.state.ready,
    disabled: document.getElementById('arena-pass-side').disabled
  }));
  check('вне зоны передачи кнопка снова неактивна', !tooFar.ready && tooFar.disabled, JSON.stringify(tooFar));

  // после паса бот не возвращает бомбу игроку в течение 1 секунды, а ищет других
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b1 = A.chars[1], b2 = A.chars[2], b3 = A.chars[3];
    p.x = 0; p.z = 0;
    b1.x = 1.5; b1.z = 0;
    b2.x = 3.2; b2.z = 0;
    b3.x = 12; b3.z = 12;
    A.orbit.yaw = 0;
    A.fuse = 9.8;
    A.passCd = 0;
    A.passLinger = 0;
    A.playerPassBlock = 0;
    A.noPassBack = { idx: -1, t: 0 };
    Bomba.Arena.debug.setHolder(0);
  });
  await sleep(60);
  await page.click('#arena-pass-side');
  const backStart = Date.now();
  const timeline = [];
  let forcedB2 = false;
  while (Date.now() - backStart < 950) {
    const st = await page.evaluate(() => {
      const A = Bomba.Arena.state;
      return { holder: A.holder, passCd: A.passCd, block: A.playerPassBlock };
    });
    if (st.holder === 1 && st.passCd <= 0) {
      await page.evaluate(() => { Bomba.Arena.state.chars[1].passTimer = 0; });
    }
    if (st.holder === 2 && !forcedB2) {
      forcedB2 = true;
      await page.evaluate(() => { Bomba.Arena.state.chars[2].passTimer = 0; });
    }
    timeline.push(st.holder);
    await sleep(25);
  }
  const chainPassed = timeline.includes(2);
  const returnedEarly = timeline.includes(0);
  const afterBlock = await page.evaluate(() => ({ holder: Bomba.Arena.state.holder, block: Bomba.Arena.state.playerPassBlock }));
  check('после паса бот ищет другого игрока, а не возвращает бомбу тебе', chainPassed && !returnedEarly, JSON.stringify({ holders: [...new Set(timeline)] }));
  check('в течение 1 секунды после паса бомба не возвращается игроку', !returnedEarly && afterBlock.holder !== 0, JSON.stringify(afterBlock));
  check('запрет возврата держится ~1 секунду', afterBlock.block > 0, 'block=' + afterBlock.block.toFixed(2));

  // передача по пробелу, таймер не сбрасывается
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; b.x = 1.5; b.z = 0;
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(5);
    A.passCd = 0;
  });
  await sleep(70);
  await page.keyboard.press('Space');
  await sleep(110);
  const spacePass = await page.evaluate(() => ({ holder: Bomba.Arena.state.holder, fuse: Bomba.Arena.state.fuse }));
  check('передача бомбы по пробелу', spacePass.holder === 1, JSON.stringify(spacePass));
  check('таймер не сбрасывается при передаче', spacePass.fuse < 5, 'fuse=' + spacePass.fuse.toFixed(2));

  // с бомбой скорость выше на 10%
  const measureSpeed = async withBomb => {
    await page.evaluate(withBomb => {
      const A = Bomba.Arena.state, p = A.chars[0];
      p.x = 0; p.z = 7.5; p.dead = false;
      A.chars[1].x = -12; A.chars[1].z = -12;
      A.chars[2].x = 12; A.chars[2].z = 12;
      A.chars[3].x = 12; A.chars[3].z = -12;
      A.orbit.yaw = 0;
      A.camTarget = [0, 1.15, 7.5];
      A.passCd = 1;
      A.bombFly = null;
      A.fuse = 9.5;
      A.lastTenth = -1;
      Bomba.Arena.debug.setHolder(withBomb ? 0 : 1);
    }, withBomb);
    await sleep(140);
    const p0 = await page.evaluate(() => ({ x: Bomba.Arena.state.chars[0].x, z: Bomba.Arena.state.chars[0].z }));
    await page.keyboard.down('KeyW');
    await sleep(600);
    await page.keyboard.up('KeyW');
    await sleep(40);
    const p1 = await page.evaluate(() => ({ x: Bomba.Arena.state.chars[0].x, z: Bomba.Arena.state.chars[0].z }));
    return Math.hypot(p1.x - p0.x, p1.z - p0.z);
  };
  const without = [], withB = [];
  for (let i = 0; i < 2; i++) {
    without.push(await measureSpeed(false));
    withB.push(await measureSpeed(true));
  }
  const avgWithout = without.reduce((a, b) => a + b, 0) / without.length;
  const avgWith = withB.reduce((a, b) => a + b, 0) / withB.length;
  const speedRatio = avgWith / avgWithout;
  check('с бомбой игрок бежит примерно на 10% быстрее', speedRatio > 1.06 && speedRatio < 1.15,
    `без=${avgWithout.toFixed(2)} с=${avgWith.toFixed(2)} ×${speedRatio.toFixed(3)}`);

  // реальный кейс: догоняем ближайшего бота и жмём пожелтевшую кнопку «Передать»
  await page.evaluate(() => {
    Bomba.Arena.startRound();
    Bomba.Arena.debug.skipCountdown();
    Bomba.Arena.debug.setHolder(0);
  });
  await sleep(120);
  const chase = { passed: false, yellowSeen: false, minDist: 999, time: 0 };
  const chaseStart = Date.now();
  const heldKeys = new Set();
  const holdKeys = async desired => {
    for (const k of [...heldKeys]) {
      if (!desired.has(k)) { heldKeys.delete(k); await page.keyboard.up(k); }
    }
    for (const k of desired) {
      if (!heldKeys.has(k)) { heldKeys.add(k); await page.keyboard.down(k); }
    }
  };
  while (Date.now() - chaseStart < 6000) {
    const st = await page.evaluate(() => {
      const A = Bomba.Arena.state, p = A.chars[0];
      let best = null, bd = Infinity;
      for (const c of A.chars) {
        if (c.isPlayer || c.dead) continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < bd) { bd = d; best = c; }
      }
      const side = document.getElementById('arena-pass-side');
      return {
        px: p.x, pz: p.z, tx: best.x, tz: best.z, d: bd,
        holder: A.holder, phase: A.phase, yaw: A.ren.cam.yaw,
        ready: A.ready, disabled: side.disabled,
        bg: getComputedStyle(side).backgroundImage, text: side.textContent
      };
    });
    if (st.d < chase.minDist) chase.minDist = st.d;
    if (st.holder !== 0) { chase.passed = true; break; }
    if (st.phase !== 'play') break;
    if (st.ready && !st.disabled) {
      if (/253, 224, 71/.test(st.bg) && /(Мила|Тим|Рокки)/.test(st.text)) chase.yellowSeen = true;
      await holdKeys(new Set());
      await page.click('#arena-pass-side');
      await sleep(80);
      if (await page.evaluate(() => Bomba.Arena.state.holder !== 0)) { chase.passed = true; break; }
    } else {
      const dx = st.tx - st.px, dz = st.tz - st.pz;
      const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
      const rx = Math.cos(st.yaw), rz = -Math.sin(st.yaw);
      const iy = dx * fx + dz * fz, ix = dx * rx + dz * rz;
      const want = new Set();
      if (iy > 0.2) want.add('KeyW'); else if (iy < -0.2) want.add('KeyS');
      if (ix > 0.2) want.add('KeyD'); else if (ix < -0.2) want.add('KeyA');
      await holdKeys(want);
    }
    await sleep(40);
  }
  await holdKeys(new Set());
  chase.time = +((Date.now() - chaseStart) / 1000).toFixed(2);
  check('реальный кейс: догнал бота и передал бомбу кнопкой', chase.passed, JSON.stringify(chase));
  check('реальный кейс: кнопка «Передать» пожелтела с именем игрока', chase.yellowSeen, JSON.stringify(chase));

  // победа: бомба у бота рядом с игроком, взрываем
  await page.evaluate(() => {
    const A = Bomba.Arena.state, p = A.chars[0], b = A.chars[1];
    p.x = 0; p.z = 0; b.x = 1.5; b.z = 0; b.dead = false;
    Bomba.Arena.debug.setHolder(1);
    Bomba.Arena.debug.setFuse(0.05);
  });
  await sleep(420);
  await shot('05-arena-boom');
  await sleep(1800);
  await shot('06-arena-result');
  const res = await page.evaluate(() => ({
    overlay: !document.getElementById('overlay').classList.contains('hidden'),
    title: document.getElementById('ov-title').textContent,
    text: document.getElementById('ov-text').textContent,
    fantiki: Bomba.Core.data.fantiki,
    knopki: Bomba.Core.data.knopki
  }));
  check('после взрыва показан результат', res.overlay && /Победа/.test(res.title), JSON.stringify(res));
  check('за победу +200 фантиков', res.fantiki === 240, 'fantiki=' + res.fantiki);
  check('за победу +5 кнопок', res.knopki === 5, 'knopki=' + res.knopki);

  // из результата можно сменить локацию
  await clickText('#ov-actions button', 'Сменить локацию');
  await sleep(250);
  check('из результата можно сменить локацию', await page.$eval('#screen-bomba', el => el.classList.contains('active')));

  // снежная локация и проигрыш: бомба взрывается у игрока
  await page.click('#theme-chips .theme-chip:nth-child(2)');
  await sleep(100);
  await page.click('#card-arena');
  await sleep(300);
  check('арена открылась в снежной локации', await page.$eval('#arena-loc-name', el => el.textContent === 'Снежная арена'));
  await page.evaluate(() => Bomba.Arena.debug.skipCountdown());
  await sleep(150);
  await page.evaluate(() => {
    Bomba.Arena.debug.setHolder(0);
    Bomba.Arena.debug.setFuse(0.05);
  });
  await sleep(2300);
  const loss = await page.evaluate(() => ({
    overlay: !document.getElementById('overlay').classList.contains('hidden'),
    title: document.getElementById('ov-title').textContent,
    text: document.getElementById('ov-text').textContent,
    fantiki: Bomba.Core.data.fantiki,
    knopki: Bomba.Core.data.knopki
  }));
  check('проигрыш показывает результат', loss.overlay && /Бомба взорвалась/.test(loss.title), JSON.stringify(loss));
  check('за проигрыш +1 кнопка и фантики не меняются', loss.fantiki === 240 && loss.knopki === 6, JSON.stringify({ f: loss.fantiki, k: loss.knopki }));
  await clickText('#ov-actions button', 'Сменить локацию');
  await sleep(250);
  check('после проигрыша можно вернуться к локациям', await page.$eval('#screen-bomba', el => el.classList.contains('active')));

  // закатная тема и победа без сброса таймера
  await page.click('#theme-chips .theme-chip:nth-child(3)');
  await sleep(100);
  check('тема арены переключилась на закатную', await page.evaluate(() => Bomba.Core.data.arenaTheme === 'sunset'));
  await page.click('#theme-chips .theme-chip:nth-child(1)');
  await sleep(80);

  // открытие Хамкелекона (добавим кнопок до 20)
  await page.evaluate(() => { Bomba.Core.data.knopki = 20; Bomba.Core.save(); Bomba.Core.renderWallet(); });
  await page.evaluate(() => { document.getElementById('hub-wins').textContent = Bomba.Core.data.wins; });
  await page.click('#card-camp');
  await sleep(200);
  check('оверлей открытия Хамкелекона', await page.$eval('#ov-title', el => /Открыть Хамкелекон/.test(el.textContent)));
  await clickText('#ov-actions button', 'Открыть за 20');
  await sleep(450);
  await shot('07-camp-idle');
  const campState = await page.evaluate(() => ({
    screen: Bomba.Core.current,
    unlocked: Bomba.Core.data.unlockedCamp,
    knopki: Bomba.Core.data.knopki,
    state: Bomba.Camp.state.pet.state,
    hunger: Bomba.Camp.camp.hunger
  }));
  check('Хамкелекон открыт за 20 кнопок', campState.screen === 'camp' && campState.unlocked && campState.knopki === 0, JSON.stringify(campState));
  check('Огонёк на месте', campState.state === 'idle', campState.state);
  const heroCamp = await page.evaluate(() => {
    const p = Bomba.Camp.state.player;
    return { name: p.name, colors: p.colors, saved: Core.data.char };
  });
  check('в Хамкелеконе тот же выбранный персонаж', heroCamp.name === 'Бомбик' && heroCamp.colors.shirt === heroCamp.saved.shirt && heroCamp.colors.hair === heroCamp.saved.hair,
    JSON.stringify({ name: heroCamp.name, shirt: heroCamp.colors.shirt }));

  // направления движения относительно камеры в Хамкелеконе
  await page.evaluate(() => { Bomba.Camp.state.orbit.yaw = -0.7; });
  await sleep(160);
  const campDir = {};
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA']) {
    const p0 = await page.evaluate(() => {
      const s = Bomba.Camp.state;
      return { x: s.player.x, z: s.player.z, yaw: s.ren.cam.yaw };
    });
    await page.keyboard.down(key);
    await sleep(260);
    await page.keyboard.up(key);
    await sleep(40);
    const p1 = await page.evaluate(() => { const p = Bomba.Camp.state.player; return { x: p.x, z: p.z }; });
    const dx = p1.x - p0.x, dz = p1.z - p0.z;
    campDir[key] = {
      sx: dx * Math.cos(p0.yaw) - dz * Math.sin(p0.yaw),
      depth: dx * Math.sin(p0.yaw) + dz * Math.cos(p0.yaw)
    };
  }
  const campDirStr = JSON.stringify(campDir, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v);
  check('Хамкелекон: W бежит вверх экрана', campDir.KeyW.depth > 0.4 && campDir.KeyW.depth > Math.abs(campDir.KeyW.sx) * 2, campDirStr);
  check('Хамкелекон: D бежит вправо по экрану', campDir.KeyD.sx > 0.4 && campDir.KeyD.sx > Math.abs(campDir.KeyD.depth) * 2, campDirStr);
  check('Хамкелекон: S бежит вниз экрана', campDir.KeyS.depth < -0.4 && -campDir.KeyS.depth > Math.abs(campDir.KeyS.sx) * 2, campDirStr);
  check('Хамкелекон: A бежит влево по экрану', campDir.KeyA.sx < -0.4 && -campDir.KeyA.sx > Math.abs(campDir.KeyA.depth) * 2, campDirStr);
  await page.evaluate(() => {
    Bomba.Camp.debug.teleportPlayer(2.2, 1.6);
    Bomba.Camp.state.orbit.yaw = 0;
  });
  await sleep(180);

  // берем на руки
  await page.click('#btn-pick');
  await sleep(180);
  check('Огонька взяли на руки', await page.evaluate(() => Bomba.Camp.state.pet.state === 'held'));
  await shot('08-camp-held');

  // кормим угольком
  const h0 = await page.evaluate(() => Bomba.Camp.camp.hunger);
  await page.click('.camp-side [data-feed="coal"]');
  await sleep(160);
  const fed = await page.evaluate(() => ({ hunger: Bomba.Camp.camp.hunger, fantiki: Bomba.Core.data.fantiki, state: Bomba.Camp.state.pet.state }));
  check('уголёк кормит и стоит 10 фантиков', fed.hunger > h0 && fed.fantiki === 230 && fed.state === 'held', JSON.stringify({ h0, ...fed }));

  // слишком долго на руках → выпрыгивает
  await page.evaluate(() => Bomba.Camp.debug.forceCarryLimit());
  await sleep(500);
  const jumped = await page.evaluate(() => ({ state: Bomba.Camp.state.pet.state, carry: Bomba.Camp.state.pet.carry }));
  check('Огонёк выпрыгивает, если носить 12 секунд', jumped.state === 'walk', JSON.stringify(jumped));
  await shot('09-camp-walk');

  // выгоняем
  await page.evaluate(() => { Bomba.Camp.debug.forceReturn(); });
  await sleep(500);
  await page.evaluate(() => {
    const p = Bomba.Camp.state.pet;
    p.x = 0; p.z = -1; p.state = 'idle';
  });
  await page.click('#btn-kick');
  await sleep(350);
  const kicked = await page.evaluate(() => ({ state: Bomba.Camp.state.pet.state, kicked: Bomba.Camp.camp.kicked }));
  check('Огонька можно выгнать', kicked.state === 'kicked' && kicked.kicked, JSON.stringify(kicked));
  await shot('10-camp-kicked');
  await page.click('#btn-kick');
  await sleep(200);
  check('Огонька можно позвать обратно', await page.evaluate(() => Bomba.Camp.camp.kicked === false && (Bomba.Camp.state.pet.state === 'returning' || Bomba.Camp.state.pet.state === 'idle')));

  // прощаемся насовсем
  await page.click('#btn-goodbye');
  await sleep(180);
  await clickText('#ov-actions button', 'Да, пусть уходит');
  await sleep(2600);
  const gone = await page.evaluate(() => ({ state: Bomba.Camp.state.pet.state, gone: Bomba.Camp.camp.gone }));
  check('Огонька можно прогнать насовсем', gone.state === 'gone' && gone.gone, JSON.stringify(gone));
  await shot('11-camp-gone');

  // новый костёр
  await page.evaluate(() => { Bomba.Core.addFantiki(60); });
  await page.click('#btn-new');
  await sleep(250);
  const newPet = await page.evaluate(() => ({ state: Bomba.Camp.state.pet.state, gone: Bomba.Camp.camp.gone, fantiki: Bomba.Core.data.fantiki }));
  check('можно завести новый костёр за 50 фантиков', newPet.state === 'idle' && !newPet.gone && newPet.fantiki === 240, JSON.stringify(newPet));

  // сохранение
  await page.evaluate(() => { Bomba.Core.save(); });
  await page.reload({ waitUntil: 'load' });
  await sleep(300);
  const saved = await page.evaluate(() => ({ f: Bomba.Core.data.fantiki, k: Bomba.Core.data.knopki, unlocked: Bomba.Core.data.unlockedCamp }));
  check('прогресс сохраняется в localStorage', saved.f === 240 && saved.unlocked, JSON.stringify(saved));
  check('нет ошибок за сцену', errors.length === 0, errors.join('; '));
} catch (e) {
  failed++;
  console.error('TEST CRASH:', e);
  console.error('errors:', errors);
  try { await shot('99-crash'); } catch (_) {}
} finally {
  await browser.close();
  server.close();
}
console.log(`\nИтого: ${results.length - failed}/${results.length} PASS`);
if (failed) process.exit(1);
