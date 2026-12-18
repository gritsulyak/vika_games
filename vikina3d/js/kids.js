/* kids.js — «Приют Закулисье 3D»: городок, дети ходят за героем, уход, воры ночью.
   Симуляция — порт оригинала (те же числа и правила). */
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
    home:   { name: '🏠 Дом',        anchor: [-26, -6] },
    shop:   { name: '🛒 Магазин',    anchor: [4, -12] },
    burger: { name: '🍔 Бургерная',  anchor: [30, -6] }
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

  // ---- 3D state ----
  const cv = $('kids-canvas');
  const ren = new Engine.Renderer(cv);
  const orbit = Engine.orbitControl(cv, ren.cam, { dragButton: 0, dist: 13, minDist: 5, maxDist: 26 });
  const keys = new Set();
  const player = { x: -18, z: 6, yaw: 0, walkT: 0, moving: false, auto: null, autoPlace: null };
  const hist = [];
  const kidVis = {};   // id -> {x, z, walkT, yaw, moving}
  const ghosts = [];   // thieves / stolen visuals

  function kidScale(k) { return 0.5 + 0.5 * Math.min(k.age, 17) / 17; }
  function kidColors(k) {
    return {
      shirt: CLOTHES[k.clothes].color,
      pants: '#334155',
      skin: '#f1c27d',
      hair: k.gender === 'boy' ? '#5b3a1a' : '#facc15'
    };
  }

  function steal(K, k) {
    K.home = K.home.filter(q => q !== k);
    K.alarm = 8;
    K.note = `🦹 Вор украл непослушного ${k.name}! Других непослушных заберут следом!`;
    const v = kidVis[k.id];
    if (v) {
      ghosts.push({ type: 'steal', kid: k, x: v.x, z: v.z, t: 0 });
      delete kidVis[k.id];
    }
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
          for (const k of bad) {
            const v = kidVis[k.id];
            if (v) ghosts.push({ type: 'steal', kid: k, x: v.x, z: v.z, t: 0 });
            delete kidVis[k.id];
          }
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

  // ---- DOM ----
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
      b.onclick = () => goPlace(id);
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
    const v = { x: player.x + (Math.random() - 0.5) * 3, z: player.z + 2 + Math.random() * 2, walkT: 0, yaw: Math.PI, moving: false };
    kidVis[kid.id] = v;
    say(K, `${kid.name} теперь твой! Остальные в приюте плачут 😭`);
  }

  function adoptAll() {
    const K = S();
    if (!K.pool.length) return;
    if (!Core.spend(ADOPT_ALL)) return say(K, `Всех детей можно взять только за ${ADOPT_ALL} 🪙`);
    K.home.push(...K.pool);
    K.pool = [];
    if (!K.watch) K.watch = K.home[0].id;
    for (const kid of K.home) {
      if (!kidVis[kid.id]) kidVis[kid.id] = { x: player.x + (Math.random() - 0.5) * 4, z: player.z + 2 + Math.random() * 3, walkT: 0, yaw: Math.PI, moving: false };
    }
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

  function goPlace(id) {
    const K = S();
    if ((K.place || 'home') === id) {
      K.note = `Вы уже в ${PLACES[id].name}`;
      render();
      return;
    }
    player.auto = [...PLACES[id].anchor];
    player.autoPlace = id;
    K.note = `Идём в ${PLACES[id].name}...`;
    render();
  }

  $('screen-kids').addEventListener('click', e => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { S().watch = pick.dataset.pick; render(); return; }
    const ad = e.target.closest('[data-adopt]');
    if (ad) { adopt(ad.dataset.adopt); return; }
    if (e.target.closest('[data-adopt-all]')) { adoptAll(); return; }
    const doBtn = e.target.closest('[data-do]');
    if (doBtn) act(doBtn.dataset.do, doBtn.dataset.val);
  });

  // ---- 3D scene ----
  const BUILDINGS = [
    { id: 'home', x: -26, z: -20, w: 10, h: 5, d: 8, wall: '#fbbf24', roof: '#b45309', label: '🏠 Дом' },
    { id: 'shop', x: 4, z: -24, w: 12, h: 6, d: 8, wall: '#e2e8f0', roof: '#94a3b8', label: '🛒 Магазин' },
    { id: 'burger', x: 30, z: -20, w: 10, h: 5, d: 7, wall: '#fcd34d', roof: '#b45309', label: '🍔 Бургерная' }
  ];

  function drawBuilding(b) {
    const K = S();
    ren.box({ p: [b.x, b.h / 2, b.z], s: [b.w, b.h, b.d], color: b.wall });
    ren.box({ p: [b.x, b.h + 0.45, b.z], s: [b.w + 1.4, 0.9, b.d + 1.4], color: b.roof });
    // door on the front (+z)
    ren.box({ p: [b.x, 1.2, b.z + b.d / 2 + 0.16], s: [2, 2.4, 0.32], color: '#5b3210' });
    // windows
    ren.box({ p: [b.x - b.w / 4, b.h * 0.6, b.z + b.d / 2 + 0.1], s: [1.6, 1.4, 0.2], color: '#7dd3fc' });
    ren.box({ p: [b.x + b.w / 4, b.h * 0.6, b.z + b.d / 2 + 0.1], s: [1.6, 1.4, 0.2], color: '#7dd3fc' });
    if (b.id === 'shop') {
      // awning stripes
      for (let i = 0; i < 6; i++) {
        ren.box({ p: [b.x - b.w / 2 + (i + 0.5) * b.w / 6, b.h - 0.6, b.z + b.d / 2 + 0.5], s: [b.w / 12, 0.5, 1], color: i % 2 ? '#f472b6' : '#ffffff' });
      }
    }
    if (b.id === 'burger') {
      // giant burger sign on the roof
      const by = b.h + 0.9;
      ren.box({ p: [b.x, by + 0.4, b.z], s: [4.4, 0.8, 4.4], color: '#f59e0b' });
      ren.box({ p: [b.x, by + 1.0, b.z], s: [4.6, 0.5, 4.6], color: '#7c2d12' });
      ren.box({ p: [b.x, by + 1.4, b.z], s: [4.9, 0.3, 4.9], color: '#84cc16' });
      ren.box({ p: [b.x, by + 2.1, b.z], s: [4.4, 1.1, 4.4], color: '#fbbf24' });
    }
    ren.label(b.label, [b.x, b.h + (b.id === 'burger' ? 5.4 : 2.6), b.z], { size: 14 });
    if ((K.place || 'home') === b.id) {
      ren.boxOutline([b.x, b.h / 2, b.z], [b.w + 0.6, b.h + 0.6, b.d + 0.6], '#facc15', 3);
    }
  }

  function darkness(K) {
    const c = K.clock % (DAY + NIGHT);
    if (c >= 38 && c < 42) return (c - 38) / 4;
    if (c >= 42 && c < 58) return 1;
    if (c >= 58) return (60 - c) / 2;
    return 0;
  }

  function skyFor(dark) {
    const lerp = (a, b) => Engine.rgbToHex(Engine.mixRgb(Engine.hexToRgb(a), Engine.hexToRgb(b), dark));
    return {
      skyTop: lerp('#7dd3fc', '#0f172a'),
      skyBottom: lerp('#e0f2fe', '#1e293b'),
      fog: lerp('#e0f2fe', '#1e293b'),
      ground: lerp('#4ade80', '#14532d'),
      amb: 0.55 - 0.25 * dark,
      sunI: 0.55 - 0.45 * dark
    };
  }

  function movePlayer(dt) {
    const K = S();
    let mx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    let mz = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
    let vx = 0, vz = 0;
    if (mx || mz) {
      const fwd = [Math.sin(ren.cam.yaw), Math.cos(ren.cam.yaw)];
      const right = [Math.cos(ren.cam.yaw), -Math.sin(ren.cam.yaw)];
      vx = fwd[0] * mz + right[0] * mx;
      vz = fwd[1] * mz + right[1] * mx;
      player.auto = null; player.autoPlace = null;
    } else if (player.auto) {
      const dx = player.auto[0] - player.x, dz = player.auto[1] - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.3) {
        if (player.autoPlace) {
          K.place = player.autoPlace;
          K.note = K.place === 'home' ? 'Вы дома. Ребёнок под присмотром.' : `Вы пришли в ${PLACES[K.place].name}`;
          render();
        }
        player.auto = null; player.autoPlace = null;
      } else {
        vx = dx / d; vz = dz / d;
      }
    }
    const l = Math.hypot(vx, vz);
    if (l > 0.01) {
      const spd = 7;
      player.x = Math.max(-70, Math.min(70, player.x + vx / l * spd * dt));
      player.z = Math.max(-70, Math.min(70, player.z + vz / l * spd * dt));
      player.yaw = Math.atan2(vx, vz);
      player.walkT += dt;
      player.moving = true;
    } else player.moving = false;
  }

  function moveKids(dt) {
    const K = S();
    hist.unshift({ x: player.x, z: player.z });
    if (hist.length > 1500) hist.pop();
    for (let i = 0; i < K.home.length; i++) {
      const k = K.home[i];
      if (!kidVis[k.id]) kidVis[k.id] = { x: player.x, z: player.z + 2, walkT: 0, yaw: Math.PI, moving: false };
      const v = kidVis[k.id];
      const at = hist[Math.min((i + 1) * 18, hist.length - 1)];
      const dx = at.x - v.x, dz = at.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const spd = Math.min(d / dt, 6.8);
        v.x += dx / d * spd * dt;
        v.z += dz / d * spd * dt;
        v.yaw = Math.atan2(dx, dz);
        v.walkT += dt;
        v.moving = true;
      } else v.moving = false;
    }
    for (const id of Object.keys(kidVis)) {
      if (!K.home.some(k => k.id === id)) delete kidVis[id];
    }
  }

  function drawGhosts(dt) {
    for (const g of ghosts) {
      g.t += dt;
      if (g.type === 'steal') {
        if (g.t < 1.2) {
          // thief appears over the kid, kid shrinks
          Char3D.drawMob(ren, 'thief', g.x, g.z + 0.8, g.t * 3, Math.PI, 1);
          const s = Math.max(0.05, 1 - g.t / 1.2) * kidScale(g.kid);
          Char3D.draw(ren, { x: g.x, y: g.t * 0.4, z: g.z, yaw: 0, scale: s, colors: kidColors(g.kid), pose: 'stand' });
        } else if (g.t < 2.6) {
          Char3D.drawMob(ren, 'thief', g.x, g.z + (g.t - 1.2) * 8, g.t * 5, 0, 1);
        }
      }
    }
    for (let i = ghosts.length - 1; i >= 0; i--) if (ghosts[i].t > 2.6) ghosts.splice(i, 1);
  }

  let lastT = null, raf = null, kidTimer = null;
  function frame(now) {
    if (lastT === null) lastT = now;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const K = S();
    movePlayer(dt);
    moveKids(dt);
    orbit.update([player.x, 1.2, player.z]);
    const dark = darkness(K);
    const sky = skyFor(dark);
    ren.begin({ skyTop: sky.skyTop, skyBottom: sky.skyBottom, fog: sky.fog, amb: sky.amb, sunI: sky.sunI, fogNear: 70, fogFar: 240 });
    ren.ground({ y: 0, size: 260, color: sky.ground });
    for (const b of BUILDINGS) drawBuilding(b);
    // kids
    for (const k of K.home) {
      const v = kidVis[k.id];
      if (!v) continue;
      const s = kidScale(k);
      Char3D.draw(ren, { x: v.x, y: 0, z: v.z, yaw: v.yaw, scale: s, walkT: v.walkT, move: v.moving ? 1 : 0, colors: kidColors(k) });
      ren.shadow(v.x, v.z, 0.7 * s);
      ren.label(k.name + (k.cry > 0 ? ' 😭' : ''), [v.x, 2.4 * s + 0.6, v.z], { size: 11, color: k.id === K.watch ? '#facc15' : '#111' });
      if (k.id === K.watch) ren.ring(v.x, v.z, 0.85 * s + 0.25, '#facc15', 3);
    }
    drawGhosts(dt);
    // player
    Char3D.draw(ren, { x: player.x, y: 0, z: player.z, yaw: player.yaw, walkT: player.walkT, move: player.moving ? 1 : 0, colors: Core.data.char });
    ren.shadow(player.x, player.z, 0.75);
    ren.label(Core.data.char.name, [player.x, 2.7, player.z], { size: 12 });
    ren.end();
    raf = requestAnimationFrame(frame);
  }

  // ---- canvas input ----
  function canvasXY(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
  }

  cv.addEventListener('pointerup', e => {
    if (e.button !== 0 || orbit.wasDrag()) return;
    const K = S();
    const p = canvasXY(e);
    // 1) kid selection: nearest projected head within 60px
    let best = null, bd = 60 * ren.dpr;
    for (const k of K.home) {
      const v = kidVis[k.id];
      if (!v) continue;
      const s = ren.cam.project([v.x, 2.2 * kidScale(k), v.z]);
      if (!s) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bd) { bd = d; best = k; }
    }
    if (best) { K.watch = best.id; render(); return; }
    // 2) building click -> go there
    const { o, d } = ren.cam.ray(p.x, p.y);
    for (const b of BUILDINGS) {
      const t = rayBox(o, d, [b.x - b.w / 2, 0, b.z - b.d / 2], [b.x + b.w / 2, b.h + 3, b.z + b.d / 2]);
      if (t !== null) { goPlace(b.id); return; }
    }
    // 3) ground click -> walk there
    if (d[1] < -1e-6) {
      const t = -o[1] / d[1];
      if (t > 0 && t < 200) {
        const gx = o[0] + d[0] * t, gz = o[2] + d[2] * t;
        if (Math.abs(gx) < 70 && Math.abs(gz) < 70) {
          player.auto = [gx, gz];
          player.autoPlace = null;
        }
      }
    }
  });

  function rayBox(o, d, min, max) {
    let tmin = 0, tmax = 1e9;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < min[i] || o[i] > max[i]) return null;
        continue;
      }
      let t1 = (min[i] - o[i]) / d[i], t2 = (max[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    return tmin;
  }

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right'
  };
  window.addEventListener('keydown', e => {
    const d = KEYMAP[e.code];
    if (!d || !raf) return;
    e.preventDefault();
    keys.add(d);
    if (e.code === 'KeyQ') orbit.yaw -= 0.12;
    if (e.code === 'KeyE') orbit.yaw += 0.12;
  });
  window.addEventListener('keyup', e => {
    const d = KEYMAP[e.code];
    if (d) keys.delete(d);
  });

  Core._kids = {
    S, tick, adopt, adoptAll, act, makeKid, clamp, steal, PLACES, CLOTHES,
    player: () => player,
    kidVis: () => kidVis,
    darkness: () => darkness(S())
  };

  Core.hook('kids', {
    enter() {
      S();
      render();
      kidTimer = setInterval(tick, DT * 1000);
      lastT = null;
      raf = requestAnimationFrame(frame);
    },
    leave() {
      clearInterval(kidTimer);
      kidTimer = null;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }
  });
})();