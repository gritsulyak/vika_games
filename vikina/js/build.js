(() => {
const COLS = 24, ROWS = 14, CS = 32, TICK = 100;
const WAVE_EVERY = 60, WAVE_LEN = 20;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BLOCKS = {
  wood: { name: 'Дерево', color: '#a16207' },
  stone: { name: 'Камень', color: '#6b7280' },
  brick: { name: 'Кирпич', color: '#c2410c' },
  glass: { name: 'Стекло', color: '#7dd3fc' },
  roof: { name: 'Крыша', color: '#b91c1c' },
  door: { name: 'Дверь', color: '#5b3210' },
  break: { name: 'Ломать', color: '#111827' }
};
const MOBS = {
  zombie: { name: 'Зомби', color: '#4d7c0f', hp: 2, every: 0.9 },
  spider: { name: 'Паук', color: '#374151', hp: 1, every: 0.55 },
  skeleton: { name: 'Скелет', color: '#e5e7eb', hp: 3, every: 1.2 }
};
const MARKET = [
  { name: 'Домик', price: 300, w: 7, h: 5 },
  { name: 'Коттедж', price: 800, w: 11, h: 7 }
];
const LIKERS = ['🤖 Робот Бип', '🤖 Робот Искра', '🧑 Игрок Саша', '🧑 Игрок Маша', '🧑 Игрок Кирилл'];

const cv = $('build-canvas');
const ctx = cv.getContext('2d');
const idx = (x, y) => y * COLS + x;
const inB = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let grid = new Array(COLS * ROWS).fill(null);
let mobs = [];
let tool = 'wood', night = false, tickN = 0, timer = null, busy = false;
const player = { px: 1, py: ROWS - 2, lives: 3, invT: 0, sheltered: false, moving: false };
const keys = new Set();
const activeMobs = new Set(Object.keys(MOBS));
const wave = { active: false, t: WAVE_EVERY, spawnT: 0 };

function grade(g) {
  let n = 0, roof = 0, door = 0, glass = 0;
  for (const b of g) {
    if (!b) continue;
    n++;
    if (b === 'roof') roof++;
    if (b === 'door') door++;
    if (b === 'glass') glass++;
  }
  if (n === 0) return null;
  if (n >= 30 && roof >= 5 && door >= 1 && glass >= 2) return { name: 'Отличный дом', coins: 1000 };
  if (n >= 12 && roof >= 3 && door >= 1) return { name: 'Хороший дом', coins: 300 };
  return { name: 'Плохой дом', coins: 100 };
}

function template(w, h) {
  const g = new Array(COLS * ROWS).fill(null);
  const x0 = Math.floor((COLS - w) / 2), y0 = ROWS - h - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let b = null;
      if (y === 0) b = 'roof';
      else if (x === 0 || x === w - 1 || y === h - 1) b = 'brick';
      if (y === h - 1 && x === Math.floor(w / 2)) b = 'door';
      if (b === 'brick' && y === 2 && (x === 2 || x === w - 3)) b = 'glass';
      if (b) g[idx(x0 + x, y0 + y)] = b;
    }
  }
  return g;
}

function paintBlock(c, x, y, type, s) {
  c.fillStyle = BLOCKS[type].color;
  c.fillRect(x, y, s, s);
  if (s >= 16) {
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.fillRect(x, y, s, 4);
    c.fillRect(x, y, 4, s);
    c.fillStyle = 'rgba(0,0,0,0.2)';
    c.fillRect(x, y + s - 4, s, 4);
    c.fillRect(x + s - 4, y, 4, s);
  }
}

function drawGrid(c, g, s) {
  c.fillStyle = '#7dd3fc';
  c.fillRect(0, 0, COLS * s, ROWS * s);
  for (let i = 0; i < g.length; i++) {
    if (g[i]) paintBlock(c, (i % COLS) * s, Math.floor(i / COLS) * s, g[i], s);
  }
}

function mobAt(x, y) {
  return mobs.find(m => m.x === x && m.y === y);
}

function spawnMob() {
  const types = [...activeMobs];
  if (!types.length) return;
  const count = night ? 2 : 1;
  for (let i = 0; i < count; i++) {
    if (mobs.length >= 24) return;
    const type = types[rnd(types.length)];
    const side = rnd(4);
    let x, y;
    if (side === 0) { x = 0; y = rnd(ROWS); }
    else if (side === 1) { x = COLS - 1; y = rnd(ROWS); }
    else if (side === 2) { x = rnd(COLS); y = 0; }
    else { x = rnd(COLS); y = ROWS - 1; }
    if (grid[idx(x, y)] || mobAt(x, y)) continue;
    mobs.push({ type, x, y, hp: MOBS[type].hp, stepT: MOBS[type].every, atkT: 0.5 });
  }
}

function passable(x, y, isPlayer) {
  if (!inB(x, y)) return false;
  const b = grid[idx(x, y)];
  return !b || (isPlayer && b === 'door');
}

function isSheltered() {
  const sx = Math.round(player.px), sy = Math.round(player.py);
  const here = grid[idx(sx, sy)];
  if (here && here !== 'door') return false;
  const seen = new Set([sy * COLS + sx]);
  const q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop();
    if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) return false;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (seen.has(k) || grid[k]) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return true;
}

function stepToward(m, t) {
  const dx = Math.sign(t.x - m.x), dy = Math.sign(t.y - m.y);
  const opts = Math.abs(t.x - m.x) >= Math.abs(t.y - m.y) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
  for (const [ox, oy] of opts) {
    if (!ox && !oy) continue;
    const nx = m.x + ox, ny = m.y + oy;
    if (passable(nx, ny, false) && !mobAt(nx, ny)) { m.x = nx; m.y = ny; break; }
  }
}

function hurtPlayer(m) {
  player.lives--;
  player.invT = 1.5;
  for (let i = 2; i > 0; i--) {
    const nx = player.px + Math.sign(player.px - m.x) * i;
    const ny = player.py + Math.sign(player.py - m.y) * i;
    if (passable(Math.round(nx), Math.round(ny), true) && !mobAt(Math.round(nx), Math.round(ny))) {
      player.px = nx;
      player.py = ny;
      break;
    }
  }
  if (player.lives <= 0) {
    Core.addCoins(-Math.min(100, Core.data.coins));
    player.lives = 3;
    player.px = 1;
    player.py = ROWS - 2;
    player.invT = 3;
    setMsg('Монстры поймали тебя! −100 🪙, ты снова на краю поля');
  }
}

function moveMobs(dt) {
  const pt = { x: Math.round(player.px), y: Math.round(player.py) };
  for (const m of mobs) {
    m.stepT -= dt;
    if (m.stepT <= 0) {
      stepToward(m, pt);
      m.stepT = MOBS[m.type].every;
    }
    if (Math.max(Math.abs(m.x - pt.x), Math.abs(m.y - pt.y)) <= 1) {
      m.atkT -= dt;
      if (m.atkT <= 0) {
        m.atkT = 1;
        if (player.invT <= 0) hurtPlayer(m);
      }
    } else {
      m.atkT = 0.5;
    }
  }
}

function movePlayer(dt) {
  let dx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  let dy = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
  player.moving = !!(dx || dy);
  if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
  const spd = 3.2;
  const nx = player.px + dx * spd * dt;
  if (passable(Math.round(nx), Math.round(player.py), true) && !mobAt(Math.round(nx), Math.round(player.py))) player.px = nx;
  const ny = player.py + dy * spd * dt;
  if (passable(Math.round(player.px), Math.round(ny), true) && !mobAt(Math.round(player.px), Math.round(ny))) player.py = ny;
  player.px = Math.max(0, Math.min(COLS - 1, player.px));
  player.py = Math.max(0, Math.min(ROWS - 1, player.py));
}

function drawMob(m) {
  const x = m.x * CS, y = m.y * CS;
  ctx.fillStyle = MOBS[m.type].color;
  ctx.fillRect(x + 4, y + 2, CS - 8, CS - 4);
  ctx.fillStyle = '#111';
  ctx.fillRect(x + 9, y + 10, 5, 5);
  ctx.fillRect(x + CS - 14, y + 10, 5, 5);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(x + 4, y, (CS - 8) * m.hp / MOBS[m.type].hp, 3);
}

function drawPlayer() {
  const x = player.px * CS + CS / 2 - 12, y = player.py * CS - 10;
  const blink = player.invT > 0 && Math.floor(player.invT * 10) % 2 === 0;
  if (!blink) drawCharacter(ctx, x, y, Core.data.char, 2);
  ctx.font = '16px sans-serif';
  ctx.textAlign = 'left';
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < player.lives ? '#ef4444' : '#4b5563';
    ctx.fillText('❤', 8 + i * 18, 20);
  }
  if (player.sheltered) {
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('🏠 Укрыт', cv.width - 78, 20);
  }
}

function draw() {
  ctx.fillStyle = night ? '#0f172a' : '#7dd3fc';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) paintBlock(ctx, (i % COLS) * CS, Math.floor(i / COLS) * CS, grid[i], CS);
  }
  ctx.strokeStyle = night ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  for (let x = 0; x <= COLS; x++) {
    ctx.beginPath(); ctx.moveTo(x * CS, 0); ctx.lineTo(x * CS, cv.height); ctx.stroke();
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.beginPath(); ctx.moveTo(0, y * CS); ctx.lineTo(cv.width, y * CS); ctx.stroke();
  }
  for (const m of mobs) drawMob(m);
  drawPlayer();
}

function updateHUD() {
  $('wave-info').textContent = wave.active
    ? `⚔ Атака! Осталось ${Math.ceil(wave.t)} с`
    : `Волна через ${Math.ceil(wave.t)} с`;
}

function tick() {
  tickN++;
  const dt = TICK / 1000;
  player.invT = Math.max(0, player.invT - dt);
  movePlayer(dt);
  player.sheltered = isSheltered();
  wave.t -= dt;
  if (wave.active) {
    wave.spawnT -= dt;
    if (wave.spawnT <= 0) { spawnMob(); wave.spawnT = 2; }
    if (wave.t <= 0) { wave.active = false; wave.t = WAVE_EVERY; mobs = []; }
  } else if (wave.t <= 0) {
    wave.active = true;
    wave.t = WAVE_LEN;
    wave.spawnT = 0;
  }
  moveMobs(dt);
  draw();
  updateHUD();
}

function cellAt(e) {
  const r = cv.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) * (cv.width / r.width) / CS);
  const y = Math.floor((e.clientY - r.top) * (cv.height / r.height) / CS);
  return { x, y };
}

function setMsg(t) { $('build-msg').textContent = t; }

cv.addEventListener('click', e => {
  const { x, y } = cellAt(e);
  if (!inB(x, y)) return;
  const m = mobAt(x, y);
  if (m) {
    m.hp--;
    if (m.hp <= 0) mobs = mobs.filter(q => q !== m);
  } else if (tool === 'break') {
    grid[idx(x, y)] = null;
  } else if (!grid[idx(x, y)]) {
    if (x === Math.round(player.px) && y === Math.round(player.py)) return;
    grid[idx(x, y)] = tool;
  }
  draw();
});

cv.addEventListener('contextmenu', e => {
  e.preventDefault();
  const { x, y } = cellAt(e);
  if (inB(x, y)) grid[idx(x, y)] = null;
  draw();
});

function addHouse(name, g) {
  const likes = rnd(11);
  const likers = [];
  for (let i = 0; i < likes; i++) likers.push(LIKERS[rnd(LIKERS.length)]);
  const gr = grade(g);
  Core.data.houses.push({ name, grid: g, grade: gr ? gr.name : '—', likers });
  Core.save();
  renderGallery();
}

function renderGallery() {
  const box = $('gallery');
  box.innerHTML = '';
  const houses = Core.data.houses;
  if (!houses.length) { box.textContent = 'Пока нет домов'; return; }
  houses.slice().reverse().forEach(h => {
    const d = document.createElement('div');
    d.className = 'house';
    const c = document.createElement('canvas');
    c.width = COLS * 5;
    c.height = ROWS * 5;
    drawGrid(c.getContext('2d'), h.grid, 5);
    const info = document.createElement('div');
    const likers = h.likers.length ? h.likers.join(', ') : 'пока никто';
    info.innerHTML = `<b></b><br>${h.grade}<br>❤️ ${h.likers.length}: ${likers}`;
    info.querySelector('b').textContent = h.name;
    d.append(c, info);
    box.append(d);
  });
}

function buildPalette() {
  const pal = $('palette');
  pal.innerHTML = '';
  for (const [k, b] of Object.entries(BLOCKS)) {
    const btn = document.createElement('button');
    btn.className = 'tool' + (k === tool ? ' sel' : '');
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = b.color;
    btn.append(sw, b.name);
    btn.onclick = () => { tool = k; buildPalette(); };
    pal.append(btn);
  }
}

function buildMobs() {
  const box = $('mobs-box');
  box.innerHTML = '';
  for (const [k, m] of Object.entries(MOBS)) {
    const l = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = activeMobs.has(k);
    cb.onchange = () => { if (cb.checked) activeMobs.add(k); else activeMobs.delete(k); };
    l.append(cb, ' ' + m.name);
    box.append(l);
  }
}

function autoBuild(item) {
  busy = true;
  const target = template(item.w, item.h);
  if (target[idx(Math.round(player.px), Math.round(player.py))]) {
    const free = target.findIndex(b => !b);
    if (free >= 0) { player.px = free % COLS; player.py = Math.floor(free / COLS); }
  }
  const cells = [];
  target.forEach((b, i) => { if (b) cells.push([i, b]); });
  cells.sort((a, b) => b[0] - a[0]);
  grid = new Array(COLS * ROWS).fill(null);
  let i = 0;
  const iv = setInterval(() => {
    const [k, b] = cells[i++];
    grid[k] = b;
    draw();
    if (i >= cells.length) {
      clearInterval(iv);
      busy = false;
      addHouse(item.name, target);
      setMsg(`${item.name} построен автоматически!`);
    }
  }, 60);
}

function buildMarket() {
  const box = $('market');
  box.innerHTML = '';
  for (const item of MARKET) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = `${item.name} — ${item.price} 🪙`;
    b.onclick = () => {
      if (busy) return;
      if (grid.some(Boolean) && !confirm('Текущая стройка будет убрана. Продолжить?')) return;
      if (!Core.spend(item.price)) { setMsg('Не хватает монет!'); return; }
      autoBuild(item);
    };
    box.append(b);
  }
}

$('btn-eval').onclick = () => {
  const g = grade(grid);
  if (!g) { setMsg('Сначала построй что-нибудь!'); return; }
  Core.addCoins(g.coins);
  addHouse(`Дом ${Core.data.houses.length + 1}`, [...grid]);
  setMsg(`${g.name}! Получено ${g.coins} 🪙. Дом опубликован.`);
  grid = new Array(COLS * ROWS).fill(null);
  draw();
};

$('btn-clear').onclick = () => {
  grid = new Array(COLS * ROWS).fill(null);
  draw();
};

$('btn-night').onclick = () => {
  night = !night;
  $('btn-night').textContent = night ? '🌙 Ночь' : '☀ День';
  draw();
};

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right'
};
window.addEventListener('keydown', e => {
  const d = KEYMAP[e.code];
  if (!d || !timer) return;
  e.preventDefault();
  keys.add(d);
});
window.addEventListener('keyup', e => {
  const d = KEYMAP[e.code];
  if (d) keys.delete(d);
});
for (const b of document.querySelectorAll('#dpad button')) {
  const dir = b.dataset.dir;
  b.addEventListener('pointerdown', e => { e.preventDefault(); keys.add(dir); });
  b.addEventListener('pointerup', () => keys.delete(dir));
  b.addEventListener('pointerleave', () => keys.delete(dir));
}

Core._build = {
  grade, template, spawnMob, draw,
  isSheltered, moveMobs, passable,
  player: () => player,
  mobs: () => mobs,
  setCell: (x, y, b) => { grid[idx(x, y)] = b; }
};
Core.hook('build', {
  enter() {
    if (!timer) timer = setInterval(tick, TICK);
    buildPalette();
    buildMobs();
    buildMarket();
    renderGallery();
    updateHUD();
    draw();
  },
  leave() {
    clearInterval(timer);
    timer = null;
  }
});
})();
