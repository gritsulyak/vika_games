(() => {
const BOYS = ['Миша', 'Тимур', 'Артём', 'Лёва', 'Кирилл', 'Ваня', 'Ярик', 'Сеня'];
const GIRLS = ['Маша', 'Аня', 'Соня', 'Лиза', 'Ника', 'Катя', 'Ева', 'Ляля'];
const FOOD = {
  apple: { name: '🍎 Яблоко', price: 10, hunger: 25, happy: 0 },
  cake: { name: '🍰 Торт', price: 25, hunger: 45, happy: 10 }
};
const BURGER = {
  nuggets: { name: '🍟 Наггетсы', price: 20, hunger: 25, happy: 8 },
  burger: { name: '🍔 Бургер-набор', price: 40, hunger: 45, happy: 15 },
  kidsMeal: { name: '🎁 Детское меню', price: 70, hunger: 60, happy: 30 }
};
const TOY = { name: '🧸 Игрушка', price: 30, happy: 20 };
const CLOTHES = {
  basic: { name: 'Обычная', price: 0, color: '#94a3b8' },
  stripe: { name: 'Полоски', price: 30, color: '#f97316' },
  suit: { name: 'Костюм', price: 120, color: '#1e40af' },
  royal: { name: 'Королевская', price: 300, color: '#a21caf' }
};
const SHOES = {
  basic: { name: 'Тапочки', price: 0 },
  sneakers: { name: 'Кроссовки', price: 40 },
  boots: { name: 'Сапоги', price: 90 },
  gold: { name: 'Золотые', price: 250 }
};
const PLACES = {
  home: { name: '🏠 Дом', x: 85 },
  shop: { name: '🛒 Магазин', x: 325 },
  burger: { name: '🍔 Бургерная', x: 615 }
};
const DAY = 40, NIGHT = 20, YEAR = 12, DT = 0.5;
const ADOPT_EXTRA = 100, ADOPT_ALL = 500;
const DISOBEY = 30;
const FIELDS = ['hunger', 'clean', 'happy', 'obey'];
const FIELD_NAMES = { hunger: 'Сытость', clean: 'Чистота', happy: 'Настроение', obey: 'Послушность' };

const clamp = v => Math.max(0, Math.min(100, v));

function makeKid() {
  const boy = Math.random() < 0.5;
  const list = boy ? BOYS : GIRLS;
  return {
    id: Math.random().toString(36).slice(2, 9),
    name: list[rnd(list.length)],
    gender: boy ? 'boy' : 'girl',
    age: 0, hunger: 80, clean: 80, happy: 70, obey: 50,
    clothes: 'basic', shoes: 'basic', neglect: 0, cry: 0
  };
}

function faceOf(k) {
  if (k.age < 3) return '👶';
  if (k.age < 12) return k.gender === 'boy' ? '🧒' : '👧';
  if (k.age < 60) return k.gender === 'boy' ? '🧑' : '👩';
  return k.gender === 'boy' ? '👴' : '👵';
}

function S() {
  if (!Core.data.kids) {
    const pool = [];
    for (let i = 0; i < 6; i++) pool.push(makeKid());
    Core.data.kids = { home: [], pool, watch: null, place: 'home', clock: 0, alarm: 0, earn: 0, note: 'Возьми первого ребёнка — он бесплатно!' };
  }
  return Core.data.kids;
}

function say(K, text) {
  K.note = text;
  render();
}

function steal(K, k) {
  K.home = K.home.filter(q => q !== k);
  K.alarm = 8;
  K.note = `🦹 Вор украл непослушного ${k.name}! Других непослушных заберут следом!`;
}

function tick() {
  const K = S();
  K.clock += DT;
  const night = K.clock % (DAY + NIGHT) >= DAY;
  let dirty = false;
  let helpers = 0;

  for (const k of K.home) {
    k.age = Math.min(100, k.age + DT / YEAR);
    k.hunger = clamp(k.hunger - DT * 0.35);
    k.clean = clamp(k.clean - DT * 0.2);
    const mood = (k.hunger + k.clean) / 2;
    k.happy = clamp(k.happy + DT * (mood > 50 ? 0.1 : -0.3));
    if (k.obey < 20 && k.age >= 3) k.happy = clamp(k.happy - DT * 0.3);
    if (k.neglect > 0) k.obey = clamp(k.obey - DT * 0.2);
    k.cry = Math.max(0, k.cry - DT);
    if (k.hunger < 15 || k.clean < 15) k.neglect += DT;
    else k.neglect = Math.max(0, k.neglect - DT);
    if (k.age >= 6 && k.obey >= 60) helpers++;
  }
  for (const k of K.pool) k.cry = Math.max(0, k.cry - DT);

  K.earn += helpers * DT;
  if (K.earn >= 10) {
    const c = Math.floor(K.earn / 10);
    K.earn -= c * 10;
    Core.addCoins(c);
  }

  for (const k of [...K.home]) {
    if (k.neglect > 40) {
      K.home = K.home.filter(q => q !== k);
      K.note = `${k.name} пропал: за ним не ухаживали!`;
      dirty = true;
    } else if (k.age >= 100) {
      const reward = 300 + Math.round(k.obey * 3);
      K.home = K.home.filter(q => q !== k);
      Core.addCoins(reward);
      K.note = `${k.name} вырос и ушёл во взрослую жизнь! +${reward} 🪙`;
      dirty = true;
    }
  }

  if (night) {
    for (const k of [...K.home]) {
      if (k.obey < DISOBEY && k.id !== K.watch && K.home.includes(k) && Math.random() < 0.015) {
        steal(K, k);
        dirty = true;
      }
    }
  }

  if (K.alarm > 0) {
    K.alarm -= DT;
    if (K.alarm <= 0) {
      K.alarm = 0;
      const bad = K.home.filter(k => k.obey < DISOBEY);
      if (bad.length) {
        K.home = K.home.filter(k => k.obey >= DISOBEY);
        K.note = `🦹 Воры забрали всех непослушных (${bad.length})...`;
        dirty = true;
      }
    }
  }

  if (K.pool.length < 4 && Math.random() < 0.02) {
    K.pool.push(makeKid());
    dirty = true;
  }

  if (!K.home.some(k => k.id === K.watch)) K.watch = K.home.length ? K.home[0].id : null;

  Core.save();
  if (dirty) render(); else live();
}

function clockText(K) {
  const night = K.clock % (DAY + NIGHT) >= DAY;
  const base = night ? '🌙 Ночь — воры могут прийти!' : '☀ День';
  return K.alarm > 0 ? `🚨 ТРЕВОГА! ${base}` : base;
}

function kidCard(k, opts) {
  const el = document.createElement('div');
  el.className = 'kid' + (opts.sel ? ' sel' : '') + (k.cry > 0 ? ' cry' : '');
  el.dataset.kid = k.id;
  if (opts.pick) el.dataset.pick = k.id;
  el.innerHTML = `<div class="face" style="background:${CLOTHES[k.clothes].color}">${faceOf(k)}</div>
    <div class="kid-info"><b></b><span class="age"></span><small>${k.gender === 'boy' ? 'мальчик' : 'девочка'}</small></div>`;
  el.querySelector('b').textContent = k.name;
  el.querySelector('.age').textContent = `${Math.floor(k.age)} лет`;
  if (opts.adopt) {
    const b = document.createElement('button');
    b.className = 'btn small';
    b.dataset.adopt = k.id;
    b.textContent = opts.cost ? `Взять — ${opts.cost} 🪙` : 'Взять бесплатно';
    el.append(b);
  }
  return el;
}

function placeSection(K, k) {
  const place = K.place || 'home';
  if (place === 'shop') {
    const clothesBtns = Object.entries(CLOTHES).map(([id, c]) =>
      `<button class="btn small" data-do="clothes" data-val="${id}">${c.name} ${c.price ? c.price + ' 🪙' : 'бесплатно'}</button>`).join('');
    const shoesBtns = Object.entries(SHOES).map(([id, s]) =>
      `<button class="btn small" data-do="shoes" data-val="${id}">${s.name} ${s.price ? s.price + ' 🪙' : 'бесплатно'}</button>`).join('');
    const foodBtns = Object.entries(FOOD).map(([id, f]) =>
      `<button class="btn small" data-do="food" data-val="${id}">${f.name} ${f.price} 🪙</button>`).join('');
    return `<h4>Одежда</h4><div class="btns">${clothesBtns}</div>
      <h4>Обувь</h4><div class="btns">${shoesBtns}</div>
      <h4>Продукты</h4><div class="btns">${foodBtns}</div>
      <h4>Игрушки</h4><div class="btns"><button class="btn small" data-do="toy">${TOY.name} ${TOY.price} 🪙</button></div>`;
  }
  if (place === 'burger') {
    const meals = Object.entries(BURGER).map(([id, f]) =>
      `<button class="btn small" data-do="meal" data-val="${id}">${f.name} ${f.price} 🪙</button>`).join('');
    return `<h4>Меню бургерной</h4><div class="btns">${meals}</div>
      <p class="hint">В бургерной ребёнок сытый и довольный.</p>`;
  }
  return `<h4>Дома</h4><div class="btns">
      <button class="btn small" data-do="wash">🧼 Помыть</button>
      <button class="btn small" data-do="play">🎮 Поиграть</button>
      <button class="btn small" data-do="praise">👍 Похвалить</button>
      <button class="btn small danger" data-do="scold">👎 Наказать</button>
    </div>`;
}

function renderPanel(K) {
  const k = K.home.find(q => q.id === K.watch);
  const p = $('kid-panel');
  if (!k) {
    p.innerHTML = '<h3>Уход</h3><p>Дома никого нет. Возьми ребёнка из приюта.</p>';
    return;
  }
  const bars = FIELDS.map(f => `<div class="stat"><span>${FIELD_NAMES[f]}</span><div class="bar"><i id="bar-${f}"></i></div></div>`).join('');
  p.innerHTML = `
    <h3>${faceOf(k)} <span id="panel-name"></span></h3>
    <p class="hint">Сейчас: ${PLACES[K.place || 'home'].name}</p>
    ${bars}
    ${placeSection(K, k)}
    <p class="hint">Одето: ${CLOTHES[k.clothes].name}, обувь: ${SHOES[k.shoes].name}.</p>
    <p class="warn" id="panel-warn"></p>`;
  $('panel-name').textContent = `${k.name}, ${Math.floor(k.age)} лет`;
  p.dataset.kid = k.id;
}

function renderPlaces(K) {
  const box = $('kids-places');
  box.innerHTML = '';
  for (const [id, pl] of Object.entries(PLACES)) {
    const b = document.createElement('button');
    b.className = 'btn' + ((K.place || 'home') === id ? ' on' : '');
    b.dataset.place = id;
    b.textContent = pl.name;
    box.append(b);
  }
}

function render() {
  const K = S();
  if (!K.home.some(k => k.id === K.watch)) K.watch = K.home.length ? K.home[0].id : null;
  $('kids-note').textContent = K.note;
  $('kids-clock').textContent = clockText(K);
  renderPlaces(K);

  const home = $('kids-home');
  home.innerHTML = '';
  if (!K.home.length) home.textContent = 'Дома пока никого нет';
  for (const k of K.home) home.append(kidCard(k, { sel: k.id === K.watch, pick: true }));

  const pool = $('kids-pool');
  pool.innerHTML = '';
  if (!K.pool.length) pool.textContent = 'В приюте пусто';
  const cost = K.home.length ? ADOPT_EXTRA : 0;
  for (const k of K.pool) pool.append(kidCard(k, { adopt: true, cost }));

  renderPanel(K);
  live();
}

function live() {
  const K = S();
  $('kids-clock').textContent = clockText(K);
  $('kids-note').textContent = K.note;
  for (const k of [...K.home, ...K.pool]) {
    document.querySelectorAll(`[data-kid="${k.id}"]`).forEach(el => {
      const age = el.querySelector('.age');
      if (age) age.textContent = `${Math.floor(k.age)} лет`;
      el.classList.toggle('cry', k.cry > 0);
    });
  }
  const w = K.home.find(q => q.id === K.watch);
  if (w) {
    for (const f of FIELDS) {
      const bar = $('bar-' + f);
      if (bar) bar.style.width = w[f] + '%';
    }
    const warn = $('panel-warn');
    if (warn) warn.textContent = w.neglect > 5 ? '⚠ Ребёнка могут забрать, если не ухаживать!' : '';
  }
}

function adopt(id) {
  const K = S();
  const kid = K.pool.find(k => k.id === id);
  if (!kid) return;
  const cost = K.home.length ? ADOPT_EXTRA : 0;
  if (!Core.spend(cost)) return say(K, 'Не хватает монет на следующего ребёнка');
  K.pool = K.pool.filter(k => k !== kid);
  K.home.push(kid);
  K.watch = kid.id;
  K.pool.forEach(k => { k.cry = 30; });
  say(K, `${kid.name} теперь твой! Остальные в приюте плачут 😭`);
}

function adoptAll() {
  const K = S();
  if (!K.pool.length) return;
  if (!Core.spend(ADOPT_ALL)) return say(K, `Всех детей можно взять только за ${ADOPT_ALL} 🪙`);
  K.home.push(...K.pool);
  K.pool = [];
  if (!K.watch) K.watch = K.home[0].id;
  say(K, 'Ты забрал всех детей из приюта!');
}

function act(what, val) {
  const K = S();
  const k = K.home.find(q => q.id === K.watch);
  if (!k) return;
  if (what === 'food') {
    const f = FOOD[val];
    if (!Core.spend(f.price)) return say(K, 'Не хватает монет на еду');
    k.hunger = clamp(k.hunger + f.hunger);
    k.happy = clamp(k.happy + f.happy);
    K.note = `${k.name} съел ${f.name}`;
  } else if (what === 'meal') {
    const f = BURGER[val];
    if (!Core.spend(f.price)) return say(K, 'Не хватает монет на обед');
    k.hunger = clamp(k.hunger + f.hunger);
    k.happy = clamp(k.happy + f.happy);
    K.note = `${k.name} поел в бургерной: ${f.name}`;
  } else if (what === 'toy') {
    if (!Core.spend(TOY.price)) return say(K, 'Не хватает монет на игрушку');
    k.happy = clamp(k.happy + TOY.happy);
    K.note = `${k.name} получил ${TOY.name}`;
  } else if (what === 'wash') {
    k.clean = clamp(k.clean + 50);
    k.happy = clamp(k.happy + 5);
  } else if (what === 'play') {
    k.happy = clamp(k.happy + 15);
  } else if (what === 'praise') {
    k.obey = clamp(k.obey + 10);
    k.happy = clamp(k.happy + 5);
  } else if (what === 'scold') {
    if (k.age < 3) return say(K, 'Малыша нельзя наказывать 👶');
    k.obey = clamp(k.obey - 15);
    k.happy = clamp(k.happy - 15);
  } else if (what === 'clothes') {
    if (k.clothes === val) return;
    if (!Core.spend(CLOTHES[val].price)) return say(K, 'Не хватает монет на одежду');
    k.clothes = val;
  } else if (what === 'shoes') {
    if (k.shoes === val) return;
    if (!Core.spend(SHOES[val].price)) return say(K, 'Не хватает монет на обувь');
    k.shoes = val;
  }
  Core.save();
  render();
}

const walkCv = $('walk-canvas');
const walkX = walkCv.getContext('2d');
const WW = 800, WH = 170, WGROUND = WH - 26;
const walk = { px: 90, tx: 90, hist: [], pos: {}, dest: null, on: false, raf: null, lastT: null, t: 0 };

function walkEventX(e) {
  const r = walkCv.getBoundingClientRect();
  return (e.clientX - r.left) * WW / r.width;
}

function walkSelect(e) {
  const x = walkEventX(e);
  walk.tx = x;
  const K = S();
  let best = null, bd = 26;
  for (const k of K.home) {
    const p = walk.pos[k.id];
    if (!p) continue;
    const d = Math.abs(p.x - x);
    if (d < bd) { bd = d; best = k; }
  }
  if (best) { K.watch = best.id; render(); return; }
  for (const [id, pl] of Object.entries(PLACES)) {
    if (Math.abs(pl.x - x) < 60) {
      walk.dest = id;
      walk.tx = pl.x;
      K.note = `Идём в ${pl.name}...`;
      render();
      return;
    }
  }
}

walkCv.addEventListener('pointermove', e => { walk.tx = walkEventX(e); });
walkCv.addEventListener('pointerdown', walkSelect);

function drawKidFigure(x, groundY, k, bob, step, sel) {
  const y = groundY - bob;
  walkX.fillStyle = 'rgba(0,0,0,0.15)';
  walkX.beginPath();
  walkX.ellipse(x, groundY + 2, 9, 3, 0, 0, Math.PI * 2);
  walkX.fill();
  if (sel) {
    walkX.strokeStyle = '#facc15';
    walkX.lineWidth = 3;
    walkX.beginPath();
    walkX.ellipse(x, groundY + 2, 13, 5, 0, 0, Math.PI * 2);
    walkX.stroke();
  }
  const s = Math.round(step);
  walkX.fillStyle = '#334155';
  walkX.fillRect(x - 6, y - 14, 5, 10 - s);
  walkX.fillRect(x + 1, y - 14, 5, 10 + s);
  walkX.fillStyle = CLOTHES[k.clothes].color;
  walkX.fillRect(x - 7, y - 27, 14, 14);
  walkX.fillStyle = '#f1c27d';
  walkX.fillRect(x - 7, y - 34, 5, 9);
  walkX.fillRect(x + 2, y - 34, 5, 9);
  walkX.beginPath();
  walkX.arc(x, y - 35, 7, 0, Math.PI * 2);
  walkX.fill();
  walkX.fillStyle = k.gender === 'boy' ? '#5b3a1a' : '#facc15';
  walkX.fillRect(x - 7, y - 43, 14, 5);
  walkX.fillStyle = '#111';
  walkX.fillRect(x - 4, y - 37, 2, 2);
  walkX.fillRect(x + 2, y - 37, 2, 2);
  walkX.fillStyle = '#111';
  walkX.font = 'bold 10px sans-serif';
  walkX.textAlign = 'center';
  walkX.fillText(k.name, x, y - 48);
}

function drawBuilding(id, w, h, color, roofC, label) {
  const K = S();
  const cx = PLACES[id].x;
  const x = cx - w / 2, top = WGROUND - h;
  walkX.fillStyle = color;
  walkX.fillRect(x, top, w, h);
  walkX.fillStyle = roofC;
  walkX.fillRect(x - 6, top - 14, w + 12, 14);
  walkX.fillStyle = '#334155';
  walkX.fillRect(cx - 11, WGROUND - 30, 22, 30);
  if (id === 'shop') {
    walkX.fillStyle = '#7dd3fc';
    walkX.fillRect(x + 10, top + 14, w - 20, 22);
    walkX.fillStyle = '#f472b6';
    for (let i = 0; i < 6; i++) walkX.fillRect(x + i * (w / 6), top + 2, w / 12, 8);
  }
  if (id === 'burger') {
    walkX.fillStyle = '#b91c1c';
    walkX.fillRect(cx - 22, top + 12, 44, 12);
    walkX.fillStyle = '#84cc16';
    walkX.fillRect(cx - 24, top + 24, 48, 8);
    walkX.fillStyle = '#fbbf24';
    walkX.fillRect(cx - 22, top + 32, 44, 10);
  }
  if ((K.place || 'home') === id) {
    walkX.strokeStyle = '#facc15';
    walkX.lineWidth = 4;
    walkX.strokeRect(x - 8, top - 16, w + 16, h + 18);
  }
  walkX.fillStyle = '#111';
  walkX.font = 'bold 13px sans-serif';
  walkX.textAlign = 'center';
  walkX.fillText(label, cx, top - 20);
}

function walkFrame(now) {
  if (!walk.on) return;
  const f = Math.min(3, (now - (walk.lastT || now)) / 16.67);
  walk.lastT = now;
  walk.t += f;
  const K = S();
  const dx = walk.tx - walk.px;
  const moving = Math.abs(dx) > 2;
  if (moving) walk.px += Math.sign(dx) * 2.6 * f;
  walk.px = Math.max(20, Math.min(WW - 20, walk.px));
  if (walk.dest && Math.abs(walk.px - PLACES[walk.dest].x) < 26) {
    K.place = walk.dest;
    walk.dest = null;
    K.note = K.place === 'home' ? 'Вы дома. Ребёнок под присмотром.' : `Вы пришли в ${PLACES[K.place].name}`;
    render();
  }
  walk.hist.unshift(walk.px);
  if (walk.hist.length > 600) walk.hist.pop();

  for (let i = 0; i < K.home.length; i++) {
    const k = K.home[i];
    const at = walk.hist[Math.min((i + 1) * 10, walk.hist.length - 1)];
    if (!walk.pos[k.id]) walk.pos[k.id] = { x: walk.px, born: Math.random() * 100 };
    const p = walk.pos[k.id];
    const ddx = at - p.x;
    if (Math.abs(ddx) > 1) p.x += Math.sign(ddx) * Math.min(Math.abs(ddx), 2.4 * f);
  }
  for (const id of Object.keys(walk.pos)) {
    if (!K.home.some(k => k.id === id)) delete walk.pos[id];
  }

  walkX.fillStyle = '#bae6fd';
  walkX.fillRect(0, 0, WW, WH);
  walkX.fillStyle = '#86efac';
  walkX.fillRect(0, WGROUND, WW, WH - WGROUND);
  walkX.fillStyle = '#4ade80';
  walkX.fillRect(0, WGROUND, WW, 8);
  walkX.fillStyle = 'rgba(255,255,255,0.8)';
  walkX.fillRect(180, 18, 60, 18);
  walkX.fillRect(700, 26, 60, 18);
  drawBuilding('home', 90, 70, '#fbbf24', '#b45309', 'Дом');
  drawBuilding('shop', 110, 85, '#e2e8f0', '#94a3b8', 'Магазин');
  drawBuilding('burger', 110, 85, '#fcd34d', '#b45309', 'Бургерная');
  const bob = moving ? Math.abs(Math.sin(walk.t / 5)) * 3 : 0;
  for (let i = K.home.length - 1; i >= 0; i--) {
    const k = K.home[i];
    const p = walk.pos[k.id];
    if (!p) continue;
    const kb = Math.abs(Math.sin(walk.t / 5 + p.born)) * 2;
    const step = moving ? Math.sin(walk.t / 3 + p.born) * 3 : 0;
    drawKidFigure(p.x, WGROUND - 8, k, kb, step, k.id === K.watch);
  }
  drawCharacter(walkX, walk.px - 15, WGROUND - 55 - bob, Core.data.char, 2.5);
  walkX.fillStyle = '#111';
  walkX.font = 'bold 11px sans-serif';
  walkX.textAlign = 'center';
  walkX.fillText(Core.data.char.name, walk.px, WGROUND - 62 - bob);
  walk.raf = requestAnimationFrame(walkFrame);
}

$('screen-kids').addEventListener('click', e => {
  const K = S();
  const place = e.target.closest('[data-place]');
  if (place) {
    const id = place.dataset.place;
    if ((K.place || 'home') !== id) {
      walk.dest = id;
      walk.tx = PLACES[id].x;
      K.note = `Идём в ${PLACES[id].name}...`;
    } else {
      K.note = `Вы уже в ${PLACES[id].name}`;
    }
    render();
    return;
  }
  const pick = e.target.closest('[data-pick]');
  if (pick) { K.watch = pick.dataset.pick; render(); return; }
  const ad = e.target.closest('[data-adopt]');
  if (ad) { adopt(ad.dataset.adopt); return; }
  if (e.target.closest('[data-adopt-all]')) { adoptAll(); return; }
  const doBtn = e.target.closest('[data-do]');
  if (doBtn) act(doBtn.dataset.do, doBtn.dataset.val);
});

Core._kids = { S, tick, adopt, adoptAll, act, walkFrame, walk, clamp, makeKid, steal };
let kidTimer = null;
Core.hook('kids', {
  enter() {
    S();
    render();
    kidTimer = setInterval(tick, DT * 1000);
    walk.on = true;
    walk.lastT = null;
    walk.raf = requestAnimationFrame(walkFrame);
  },
  leave() {
    clearInterval(kidTimer);
    kidTimer = null;
    walk.on = false;
    cancelAnimationFrame(walk.raf);
  }
});
})();
