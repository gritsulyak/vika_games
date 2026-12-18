/* perf-check.mjs — FPS в загруженной сцене Строителя: много блоков + монстры */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'networkidle0' });
await page.evaluate(() => { Core.data.created = true; Core.go('build'); });
await sleep(400);

// заполняем мир: 3 слоя кирпичей (крайний кольцо оставляем пустым — там спавнятся монстры)
await page.evaluate(() => {
  const B = Core._build;
  const grid = B.getGrid();
  for (let y = 0; y < 3; y++)
    for (let z = 1; z < 13; z++)
      for (let x = 1; x < 23; x++)
        grid[(y * 14 + z) * 24 + x] = (x + z + y) % 7 === 0 ? 4 : 3;
  for (let i = 0; i < 24; i++) B.spawnMob();
});
await sleep(500);

const fps = await page.evaluate(() => new Promise(res => {
  let frames = 0;
  const t0 = performance.now();
  function cnt() {
    frames++;
    if (performance.now() - t0 < 2000) requestAnimationFrame(cnt);
    else res(frames / ((performance.now() - t0) / 1000));
  }
  requestAnimationFrame(cnt);
}));
const mobs = await page.evaluate(() => Core._build.mobs().length);
console.log(`FPS в тяжёлой сцене (24 монстра, ~1000 блоков): ${fps.toFixed(1)}`);
console.log(mobs >= 15 ? 'PASS  монстры заспавнились' : `FAIL  монстров: ${mobs}`);
console.log(fps > 30 ? 'PASS  производительность > 30 FPS' : 'FAIL  мало FPS');

// бой: подводим монстра к игроку, замораживаем скорость и кликаем по нему — hp падает/монстр гибнет
const combat = await page.evaluate(() => {
  const B = Core._build;
  const m = B.mobs()[0];
  if (!m) return { err: 'no mobs' };
  const p = B.player();
  m.x = p.x + 1.5; m.z = p.z; m.cx = Math.floor(m.x / 2); m.cz = Math.floor(m.z / 2);
  m.tcx = m.cx; m.tcz = m.cz;
  m.marker = 42;
  // остальные монстры уводятся подальше: иначе их AABB может перекрыть луч
  // и клик попадёт не в цель (флака-риск при 24 монстрах)
  for (const q of B.mobs()) {
    if (q === m) continue;
    q.x = p.x + 60; q.z = p.z + 60;
    q.cx = Math.floor(q.x / 2); q.cz = Math.floor(q.z / 2);
    q.tcx = q.cx; q.tcz = q.cz;
  }
  B.MOBS[m.type].speed = 0; // не убегает пока кликаем
  p.invT = 99;
  const hp0 = m.hp;
  const sp = B.screenPosOf(m.x, 1, m.z);
  return { hp0, type: m.type, p: sp ? { x: sp.x, y: sp.y } : null };
});
if (combat.p) {
  const cvBox = await page.evaluate(() => {
    const r = document.getElementById('build-canvas').getBoundingClientRect();
    return { l: r.left, t: r.top, w: r.width, h: r.height, cw: document.getElementById('build-canvas').width, ch: document.getElementById('build-canvas').height };
  });
  await page.mouse.click(cvBox.l + combat.p.x * cvBox.w / cvBox.cw, cvBox.t + combat.p.y * cvBox.h / cvBox.ch);
  await sleep(200);
  const hitRes = await page.evaluate(() => {
    const m = Core._build.mobs().find(q => q.marker === 42);
    return m ? { alive: true, hp: m.hp } : { alive: false };
  });
  const hitOk = !hitRes.alive || hitRes.hp < combat.hp0;
  console.log(hitOk ? `PASS  удар по монстру работает (${combat.type} hp ${combat.hp0} → ${hitRes.alive ? hitRes.hp : 'убит'})` : `FAIL  удар не сработал (hp ${combat.hp0} → ${JSON.stringify(hitRes)})`);
  await page.evaluate(() => {
    const m = Core._build.mobs().find(q => q.marker === 42);
    if (m) Core._build.MOBS[m.type].speed = Core._build.MOBS[m.type].speed || 2;
  });
}

// урон игроку: монстр рядом, без неуязвимости
const dmg = await page.evaluate(async () => {
  const B = Core._build;
  const p = B.player();
  const m = B.mobs()[0];
  if (!m) return 'no mobs';
  const lives0 = 5;
  p.lives = 5; // запас жизней: чтобы смерть+респавн не маскировали факт атаки
  p.invT = 0;
  m.x = p.x + 1; m.z = p.z; m.cx = Math.floor(m.x / 2); m.cz = Math.floor(m.z / 2);
  m.tcx = m.cx; m.tcz = m.cz; m.atkT = 0.1;
  await new Promise(r => setTimeout(r, 1600));
  return { lives0, lives1: p.lives };
});
console.log(dmg.lives1 < dmg.lives0 ? `PASS  монстр атакует игрока (жизни ${dmg.lives0} → ${dmg.lives1})` : `FAIL  атакы нет: ${JSON.stringify(dmg)}`);

// магазин домов (confirm() блокирует страницу — обработчик диалога регистрируем ЗАРАНЕЕ)
page.on('dialog', async d => { await d.accept(); });
await page.evaluate(() => { Core.addCoins(1000); });
await page.evaluate(() => { [...document.querySelectorAll('#market .btn')][0].click(); });
await sleep(3500);
const afterMarket = await page.evaluate(() => ({
  coins: Core.data.coins,
  solids: Core._build.gridCells().length,
  houses: Core.data.houses.length
}));
console.log(afterMarket.solids > 50 ? `PASS  магазин построил дом (${afterMarket.solids} блоков, домов: ${afterMarket.houses})` : `FAIL  магазин: ${JSON.stringify(afterMarket)}`);

await browser.close();
server.close();