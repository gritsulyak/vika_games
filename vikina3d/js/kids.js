/* kids.js — «Приют Закулисье 3D»: городок, дети ходят за героем, уход, воры ночью.
   Симуляция — порт оригинала (те же числа и правила).
   Все действия — в 3D-мире: душ и ящик с игрушками дома, столы с едой в бургерной,
   вешалка/полки в магазине, дети приюта стоят на ковровой площадке.
   Статус выбранного ребёнка — карточка над головой (без нижней панели). */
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
    basic: { name: 'Тапочки', price: 0, color: '#94a3b8' },
    sneakers: { name: 'Кроссовки', price: 40, color: '#ef4444' },
    boots: { name: 'Сапоги', price: 90, color: '#78350f' },
    gold: { name: 'Золотые', price: 250, color: '#fbbf24' }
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
  const FIELD_COLORS = { hunger: '#f97316', clean: '#38bdf8', happy: '#facc15', obey: '#22c55e' };
  // площадка приюта (дети-сироты стоят здесь и ждут, когда их заберут)
  const POOL_X = -18, POOL_Z = 1.5, POOL_STEP = 2.4;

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
      Core.data.kids = { home: [], pool, watch: null, place: 'home', clock: 0, alarm: 0, earn: 0, note: 'Возьми первого ребёнка — он бесплатно! Кликни по нему на ковровой площадке.' };
      saveNote();
    }
    return Core.data.kids;
  }
  function saveNote() { Core.save(); }

  function say(K, text) {
    K.note = text;
    render();
  }

  // ---- 3D state ----
  const cv = $('kids-canvas');
  const ren = new Engine.Renderer(cv);
  const orbit = Engine.orbitControl(cv, ren.cam, { dragButton: 0, dist: 13, minDist: 5, maxDist: 26 });
  const keys = new Set();
  const dpad = bindDirectionPad($('screen-kids'), keys);
  const player = { x: -18, z: 6, yaw: 0, walkT: 0, moving: false, auto: null, autoPlace: null };
  const hist = [];
  const kidVis = {};   // id -> {x, z, walkT, yaw, moving}
  const ghosts = [];   // воры / визуал похищения
  const uiHits = [];   // кнопки карточки статуса (device px canvas)
  let pending = null;  // объект, к которому идём выполнить действие

  function kidScale(k) { return 0.5 + 0.5 * Math.min(k.age, 17) / 17; }
  function kidColors(k) {
    return {
      shirt: CLOTHES[k.clothes].color,
      pants: SHOES[k.shoes].color,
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
        if (k.obey < DISOBEY && k.id !== K.watch && k.home.includes(k) && Math.random() < 0.015) {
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

  // ---- DOM (компактно: часы, заметка, кнопки мест) ----
  function renderPlaces(K) {
    for (const boxId of ['kids-places', 'kids-touch-places']) {
      const box = $(boxId);
      if (!box) continue;
      box.innerHTML = '';
      for (const [id, pl] of Object.entries(PLACES)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = (boxId === 'kids-places' ? 'btn' : 'touch-place') + ((K.place || 'home') === id ? ' on' : '');
        b.dataset.place = id;
        b.textContent = pl.name;
        b.onclick = () => goPlace(id);
        box.append(b);
      }
    }
  }

  function render() {
    const K = S();
    if (!K.home.some(k => k.id === K.watch)) K.watch = K.home.length ? K.home[0].id : null;
    $('kids-note').textContent = K.note;
    $('kids-clock').textContent = clockText(K);
    renderPlaces(K);
  }

  function live() {
    const K = S();
    $('kids-clock').textContent = clockText(K);
    $('kids-note').textContent = K.note;
  }

  // ---- действия ----
  function adopt(id) {
    const K = S();
    const kid = K.pool.find(k => k.id === id);
    if (!kid) return;
    const cost = K.home.length ? ADOPT_EXTRA : 0;
    if (!Core.spend(cost)) return say(K, `Не хватает монет: следующий ребёнок стоит ${cost} 🪙`);
    K.pool = K.pool.filter(k => k !== kid);
    K.home.push(kid);
    K.watch = kid.id;
    K.pool.forEach(k => { k.cry = 30; });
    const v = { x: player.x + (Math.random() - 0.5) * 3, z: player.z + 2 + Math.random() * 2, walkT: 0, yaw: Math.PI, moving: false };
    kidVis[kid.id] = v;
    say(K, `${kid.name} теперь твой! Статус — над его головой. Остальные в приюте плачут 😭`);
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
    say(K, 'Ты забрал всех детей из приюта! Кликай по ним, чтобы выбрать, Tab — переключать.');
  }

  function act(what, val) {
    const K = S();
    const k = K.home.find(q => q.id === K.watch);
    if (!k) return say(K, 'Сначала возьми ребёнка из приюта (кликни по нему на площадке)');
    if (what === 'food') {
      const f = FOOD[val];
      if (!Core.spend(f.price)) return say(K, 'Не хватает монет на еду');
      k.hunger = clamp(k.hunger + f.hunger);
      k.happy = clamp(k.happy + f.happy);
      K.note = `${k.name} съел ${f.name}`;
    } else if (what === 'meal') {
      const f = BURGER[val];
      if (!Core.spend(f.price)) return say(K, `Не хватает монет: ${f.name} стоит ${f.price} 🪙`);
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
      K.note = `🚿 ${k.name} вымылся в душа!`;
    } else if (what === 'play') {
      k.happy = clamp(k.happy + 15);
      K.note = `🧸 ${k.name} поиграл с игрушками`;
    } else if (what === 'praise') {
      k.obey = clamp(k.obey + 10);
      k.happy = clamp(k.happy + 5);
      K.note = `👍 ${k.name} похвален (+послушание)`;
    } else if (what === 'scold') {
      if (k.age < 3) return say(K, 'Малыша нельзя наказывать 👶');
      k.obey = clamp(k.obey - 15);
      k.happy = clamp(k.happy - 15);
      K.note = `👎 ${k.name} наказан (−послушание)`;
    } else if (what === 'clothes') {
      if (k.clothes === val) return say(K, `${CLOTHES[val].name} уже надета на ${k.name}`);
      if (!Core.spend(CLOTHES[val].price)) return say(K, 'Не хватает монет на одежду');
      k.clothes = val;
      K.note = `${k.name} переоделся: ${CLOTHES[val].name}`;
    } else if (what === 'shoes') {
      if (k.shoes === val) return say(K, `${SHOES[val].name} уже надеты на ${k.name}`);
      if (!Core.spend(SHOES[val].price)) return say(K, 'Не хватает монет на обувь');
      k.shoes = val;
      K.note = `${k.name} обул: ${SHOES[val].name}`;
    }
    Core.save();
    render();
  }

  function goPlace(id) {
    const K = S();
    pending = null;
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

  // клики по DOM-панелям больше нет — остался только «взять всех»
  $('screen-kids').addEventListener('click', e => {
    if (e.target.closest('[data-adopt-all]')) adoptAll();
  });

  // ---- 3D: здания с интерьерами ----
  const BUILDINGS = [
    { id: 'home', x: -26, z: -20, w: 10, h: 5, d: 8, wall: '#fbbf24', roof: '#b45309', floor: '#e8d9c0', label: '🏠 Дом' },
    { id: 'shop', x: 4, z: -24, w: 12, h: 6, d: 8, wall: '#e2e8f0', roof: '#94a3b8', floor: '#d4dce6', label: '🛒 Магазин' },
    { id: 'burger', x: 30, z: -20, w: 10, h: 5, d: 7, wall: '#fcd34d', roof: '#b45309', floor: '#f3e2b8', label: '🍔 Бургерная' }
  ];
  const DOOR_W = 2.4; // ширина дверного проёма

  function insideRect(b, x, z) {
    return Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2;
  }

  function drawBuilding(b) {
    const K = S();
    const open = insideRect(b, player.x, player.z) || insideRect(b, ren.cam.x, ren.cam.z);
    // какая стена между камерой и комнатой — скрываем (кукольный домик)
    let hide = null;
    if (open && !insideRect(b, ren.cam.x, ren.cam.z)) {
      const fx = ren.cam.x - b.x, fz = ren.cam.z - b.z;
      const l = Math.hypot(fx, fz) || 1;
      const nx = fx / l, nz = fz / l;
      const cand = [['front', nz], ['back', -nz], ['left', -nx], ['right', nx]];
      cand.sort((a, c) => c[1] - a[1]);
      hide = cand[0][0];
    }
    const H = b.h, T = 0.3;
    // bias: большие плоскости пола/стен уходят в сортировке «назад»,
    // чтобы мебель и персонажи рисовались поверх них (painter's algorithm)
    const wallBias = open ? 6 : 0;
    const floorBias = 8;
    // пол
    ren.box({ p: [b.x, 0.06, b.z], s: [b.w, 0.12, b.d], color: b.floor, bias: floorBias });
    // стены
    if (hide !== 'back') ren.box({ p: [b.x, H / 2, b.z - b.d / 2], s: [b.w, H, T], color: b.wall, bias: wallBias });
    if (hide !== 'left') ren.box({ p: [b.x - b.w / 2, H / 2, b.z], s: [T, H, b.d], color: b.wall, bias: wallBias });
    if (hide !== 'right') ren.box({ p: [b.x + b.w / 2, H / 2, b.z], s: [T, H, b.d], color: b.wall, bias: wallBias });
    if (hide !== 'front') {
      const segW = (b.w - DOOR_W) / 2;
      ren.box({ p: [b.x - DOOR_W / 2 - segW / 2, H / 2, b.z + b.d / 2], s: [segW, H, T], color: b.wall, bias: wallBias });
      ren.box({ p: [b.x + DOOR_W / 2 + segW / 2, H / 2, b.z + b.d / 2], s: [segW, H, T], color: b.wall, bias: wallBias });
      ren.box({ p: [b.x, (H + 2.4) / 2, b.z + b.d / 2], s: [DOOR_W, H - 2.4, T], color: b.wall, bias: wallBias });
      const winW = Math.min(1.5, segW * 0.6);
      ren.box({ p: [b.x - DOOR_W / 2 - segW / 2, H * 0.62, b.z + b.d / 2 + 0.08], s: [winW, 1.3, 0.14], color: '#7dd3fc' });
      ren.box({ p: [b.x + DOOR_W / 2 + segW / 2, H * 0.62, b.z + b.d / 2 + 0.08], s: [winW, 1.3, 0.14], color: '#7dd3fc' });
      // козырёк магазина
      if (b.id === 'shop') {
        for (let i = 0; i < 6; i++) {
          ren.box({ p: [b.x - b.w / 2 + (i + 0.5) * b.w / 6, H - 0.6, b.z + b.d / 2 + 0.5], s: [b.w / 12, 0.5, 1], color: i % 2 ? '#f472b6' : '#ffffff' });
        }
      }
    }
    // крыша (скрываем, когда зашли внутрь)
    if (!open) {
      ren.box({ p: [b.x, H + 0.45, b.z], s: [b.w + 1.4, 0.9, b.d + 1.4], color: b.roof });
      if (b.id === 'burger') {
        const by = H + 0.9;
        ren.box({ p: [b.x, by + 0.4, b.z], s: [4.4, 0.8, 4.4], color: '#f59e0b' });
        ren.box({ p: [b.x, by + 1.0, b.z], s: [4.6, 0.5, 4.6], color: '#7c2d12' });
        ren.box({ p: [b.x, by + 1.4, b.z], s: [4.9, 0.3, 4.9], color: '#84cc16' });
        ren.box({ p: [b.x, by + 2.1, b.z], s: [4.4, 1.1, 4.4], color: '#fbbf24' });
      }
    }
    ren.label(b.label, [b.x, b.h + (b.id === 'burger' && !open ? 4.6 : 2.6), b.z], { size: 14 });
    if ((K.place || 'home') === b.id && !open) {
      ren.boxOutline([b.x, b.h / 2, b.z], [b.w + 0.6, b.h + 0.6, b.d + 0.6], '#facc15', 3);
    }
  }

  // ---- 3D: интерактивные объекты (действия внутри домов) ----
  const OBJECTS = [];
  function defObj(key, b, x, z, r, h, label, action) {
    OBJECTS.push({ key, b, x, z, r, h, label, do: action });
  }

  defObj('shower', 'home', -29.4, -22.7, 1.15, 3.0, '🚿 Душ — помыть', () => act('wash'));
  defObj('toys', 'home', -23.2, -22.9, 1.15, 1.7, '🧸 Игрушки — поиграть', () => act('play'));

  defObj('nuggets', 'burger', 27, -19.2, 1.15, 2.0, '🍟 Наггетсы — 20 🪙', () => act('meal', 'nuggets'));
  defObj('burgerSet', 'burger', 30, -19.2, 1.15, 2.0, '🍔 Бургер-набор — 40 🪙', () => act('meal', 'burger'));
  defObj('kidsMeal', 'burger', 33, -19.2, 1.15, 2.0, '🎁 Детское меню — 70 🪙', () => act('meal', 'kidsMeal'));

  Object.entries(CLOTHES).forEach(([id, c], i) =>
    defObj('cloth_' + id, 'shop', -1.2, -26.4 + i * 1.2, 0.75, 2.2, `👕 ${c.name} — ${c.price ? c.price + ' 🪙' : 'бесплатно'}`, () => act('clothes', id)));
  Object.entries(SHOES).forEach(([id, s], i) =>
    defObj('shoe_' + id, 'shop', 9.2, -26.2 + i * 0.8, 0.7, 1.9, `👟 ${s.name} — ${s.price ? s.price + ' 🪙' : 'бесплатно'}`, () => act('shoes', id)));
  defObj('apple', 'shop', -0.3, -27.4, 0.65, 1.7, '🍎 Яблоко — 10 🪙', () => act('food', 'apple'));
  defObj('cake', 'shop', 1.1, -27.4, 0.65, 1.7, '🍰 Торт — 25 🪙', () => act('food', 'cake'));
  defObj('toy', 'shop', 7.6, -27.2, 0.8, 1.9, '🧸 Игрушка — 30 🪙', () => act('toy'));

  function useObject(ob) {
    const K = S();
    if (Math.hypot(player.x - ob.x, player.z - ob.z) < 3.4) {
      K.place = ob.b;
      ob.do();
    } else {
      player.auto = [ob.x, ob.z + 1.5];
      player.autoPlace = null;
      pending = ob;
      K.note = `Идём: ${ob.label}`;
      render();
    }
  }

  function drawInteriors() {
    // ---------- ДОМ ----------
    {
      // душ
      ren.box({ p: [-29.4, 0.2, -22.7], s: [1.5, 0.16, 1.5], color: '#e2e8f0' });
      ren.box({ p: [-30.05, 1.35, -23.3], s: [0.12, 2.5, 0.12], color: '#94a3b8' });
      ren.box({ p: [-29.72, 2.5, -23.0], s: [0.1, 0.1, 0.95], color: '#94a3b8', ry: Math.PI / 4 });
      ren.box({ p: [-29.4, 2.38, -22.7], s: [0.5, 0.14, 0.5], color: '#475569' });
      ren.box({ p: [-29.4, 1.35, -22.7], s: [0.5, 1.9, 0.5], color: '#7dd3fc', alpha: 0.3 });
      // ящик с игрушками
      ren.box({ p: [-23.2, 0.52, -22.9], s: [1.5, 0.85, 1.0], color: '#f59e0b' });
      ren.box({ p: [-23.2, 1.06, -23.25], s: [1.5, 0.12, 1.0], color: '#d97706', rx: -0.9 });
      ren.box({ p: [-23.6, 1.0, -22.9], s: [0.24, 0.24, 0.24], color: '#ef4444' });
      ren.box({ p: [-23.1, 1.02, -22.7], s: [0.22, 0.22, 0.22], color: '#3b82f6' });
      ren.box({ p: [-22.7, 0.98, -23.0], s: [0.2, 0.2, 0.2], color: '#22c55e' });
      // кровать
      ren.box({ p: [-29.4, 0.32, -18.3], s: [1.6, 0.4, 2.4], color: '#92400e' });
      ren.box({ p: [-29.4, 0.6, -18.3], s: [1.5, 0.2, 2.3], color: '#f8fafc' });
      ren.box({ p: [-29.4, 0.74, -19.2], s: [1.0, 0.16, 0.55], color: '#93c5fd' });
      ren.box({ p: [-29.4, 0.72, -17.8], s: [1.5, 0.12, 1.3], color: '#f472b6' });
      // столик со стульями
      ren.box({ p: [-24.3, 0.85, -18.2], s: [1.7, 0.12, 1.2], color: '#a16207' });
      ren.box({ p: [-24.3, 0.42, -18.2], s: [0.16, 0.8, 0.16], color: '#78350f' });
      ren.box({ p: [-25.5, 0.37, -18.2], s: [0.5, 0.5, 0.5], color: '#fb923c' });
      ren.box({ p: [-23.1, 0.37, -18.2], s: [0.5, 0.5, 0.5], color: '#fb923c' });
      // ковёр
      ren.box({ p: [-26, 0.15, -19.9], s: [3.4, 0.05, 2.2], color: '#c4b5fd', bias: 9 });
    }
    // ---------- БУРГЕРНАЯ ----------
    {
      // стойка
      ren.box({ p: [30, 0.62, -22.8], s: [6.4, 1.05, 0.9], color: '#92400e' });
      ren.box({ p: [30, 1.2, -22.8], s: [6.8, 0.12, 1.1], color: '#f1f5f9' });
      ren.box({ p: [32.3, 1.45, -22.8], s: [0.5, 0.4, 0.4], color: '#334155' });
      // меню на стене
      ren.box({ p: [30, 3.3, -23.32], s: [3.6, 1.7, 0.12], color: '#1f2937' });
      ren.label('🍔 МЕНЮ', [30, 3.3, -23.1], { size: 13, color: '#fbbf24' });
      // столы с едой
      const tableX = { nuggets: 27, burgerSet: 30, kidsMeal: 33 };
      for (const [key, x] of Object.entries(tableX)) {
        ren.box({ p: [x, 0.55, -19.2], s: [0.22, 0.9, 0.22], color: '#78350f' });
        ren.box({ p: [x, 1.02, -19.2], s: [1.6, 0.12, 1.6], color: '#f8fafc' });
        ren.box({ p: [x, 0.37, -17.9], s: [0.55, 0.55, 0.55], color: '#ef4444' });
        if (key === 'nuggets') {
          ren.box({ p: [x, 1.28, -19.2], s: [0.55, 0.38, 0.4], color: '#dc2626' });
          ren.box({ p: [x - 0.12, 1.52, -19.3], s: [0.16, 0.1, 0.16], color: '#f59e0b' });
          ren.box({ p: [x + 0.05, 1.54, -19.1], s: [0.16, 0.1, 0.16], color: '#fbbf24' });
          ren.box({ p: [x + 0.16, 1.5, -19.32], s: [0.14, 0.1, 0.14], color: '#d97706' });
        } else if (key === 'burgerSet') {
          ren.box({ p: [x - 0.15, 1.15, -19.2], s: [0.6, 0.14, 0.6], color: '#d97706' });
          ren.box({ p: [x - 0.15, 1.27, -19.2], s: [0.62, 0.1, 0.62], color: '#7c2d12' });
          ren.box({ p: [x - 0.15, 1.35, -19.2], s: [0.66, 0.07, 0.66], color: '#65a30d' });
          ren.box({ p: [x - 0.15, 1.41, -19.2], s: [0.6, 0.05, 0.6], color: '#fbbf24' });
          ren.box({ p: [x - 0.15, 1.52, -19.2], s: [0.6, 0.16, 0.6], color: '#f59e0b' });
          ren.box({ p: [x + 0.5, 1.28, -19.35], s: [0.3, 0.4, 0.22], color: '#dc2626' });
          ren.box({ p: [x + 0.5, 1.55, -19.35], s: [0.2, 0.22, 0.06], color: '#facc15' });
        } else {
          ren.box({ p: [x, 1.32, -19.2], s: [0.55, 0.45, 0.5], color: '#ef4444' });
          ren.box({ p: [x, 1.33, -19.2], s: [0.57, 0.47, 0.1], color: '#facc15' });
          ren.box({ p: [x, 1.33, -19.2], s: [0.1, 0.47, 0.52], color: '#facc15' });
          ren.box({ p: [x, 1.68, -19.2], s: [0.22, 0.22, 0.22], color: '#22c55e' });
        }
      }
    }
    // ---------- МАГАЗИН ----------
    {
      // вешалка с одеждой (левая стена)
      ren.box({ p: [-1.2, 0.9, -26.8], s: [0.1, 1.8, 0.1], color: '#64748b' });
      ren.box({ p: [-1.2, 0.9, -22.4], s: [0.1, 1.8, 0.1], color: '#64748b' });
      ren.box({ p: [-1.2, 1.78, -24.6], s: [0.08, 0.08, 4.6], color: '#94a3b8' });
      Object.entries(CLOTHES).forEach(([id, c], i) => {
        const z = -26.4 + i * 1.2;
        ren.box({ p: [-1.2, 1.66, z], s: [0.05, 0.26, 0.05], color: '#cbd5e1' });
        ren.box({ p: [-1.2, 1.02, z], s: [0.6, 1.2, 0.2], color: c.color });
      });
      // полка с обувью (правая стена)
      ren.box({ p: [9.2, 0.5, -25.0], s: [0.7, 0.08, 3.4], color: '#92400e' });
      ren.box({ p: [9.2, 1.1, -25.0], s: [0.7, 0.08, 3.4], color: '#92400e' });
      ren.box({ p: [9.52, 0.8, -25.0], s: [0.08, 1.6, 3.4], color: '#b45309' });
      Object.values(SHOES).forEach((s, i) => {
        const z = -26.2 + i * 0.8;
        ren.box({ p: [9.08, 0.63, z], s: [0.18, 0.16, 0.44], color: s.color });
        ren.box({ p: [9.32, 0.63, z], s: [0.18, 0.16, 0.44], color: s.color });
      });
      // полка с продуктами
      ren.box({ p: [0.5, 0.55, -27.4], s: [3.0, 1.0, 0.7], color: '#a16207' });
      ren.box({ p: [-0.3, 1.22, -27.4], s: [0.34, 0.34, 0.34], color: '#dc2626' });
      ren.box({ p: [-0.3, 1.44, -27.4], s: [0.1, 0.1, 0.1], color: '#16a34a' });
      ren.box({ p: [1.1, 1.2, -27.4], s: [0.5, 0.3, 0.5], color: '#fdf2f8' });
      ren.box({ p: [1.1, 1.4, -27.4], s: [0.52, 0.1, 0.52], color: '#f9a8d4' });
      ren.box({ p: [1.1, 1.5, -27.4], s: [0.1, 0.1, 0.1], color: '#dc2626' });
      // подставка с игрушкой
      ren.box({ p: [7.6, 0.4, -27.2], s: [0.9, 0.7, 0.9], color: '#7c3aed' });
      ren.box({ p: [7.6, 0.98, -27.2], s: [0.42, 0.5, 0.34], color: '#a16207' });
      ren.box({ p: [7.6, 1.4, -27.2], s: [0.34, 0.32, 0.3], color: '#a16207' });
      ren.box({ p: [7.46, 1.6, -27.2], s: [0.12, 0.12, 0.08], color: '#78350f' });
      ren.box({ p: [7.74, 1.6, -27.2], s: [0.12, 0.12, 0.08], color: '#78350f' });
      // касса у двери
      ren.box({ p: [8.2, 0.5, -21.2], s: [1.6, 0.95, 0.8], color: '#64748b' });
      ren.box({ p: [8.2, 1.12, -21.2], s: [0.5, 0.3, 0.3], color: '#334155' });
    }
    // подписи к объектам — показываем, когда герой рядом
    for (const ob of OBJECTS) {
      if (Math.hypot(player.x - ob.x, player.z - ob.z) < 13) {
        ren.label(ob.label, [ob.x, ob.h + 0.55, ob.z], { size: 11 });
      }
    }
  }

  // ---- 3D: площадка приюта ----
  function poolSpots() {
    const K = S();
    const n = K.pool.length;
    return K.pool.map((kid, i) => ({
      kid,
      x: POOL_X + (i - (n - 1) / 2) * POOL_STEP,
      z: POOL_Z
    }));
  }

  function drawPool() {
    const K = S();
    ren.box({ p: [POOL_X, 0.05, POOL_Z], s: [19, 0.1, 5], color: '#fda4af' });
    for (const sp of poolSpots()) {
      const k = sp.kid, s = kidScale(k);
      Char3D.draw(ren, { x: sp.x, y: 0.1, z: sp.z, yaw: 0, scale: s, colors: kidColors(k), pose: 'stand' });
      ren.shadow(sp.x, sp.z, 0.7 * s, 0.12);
      const cost = K.home.length ? ADOPT_EXTRA : 0;
      const cry = k.cry > 0 ? ' 😭' : '';
      ren.label(`${faceOf(k)} ${k.name}, ${Math.floor(k.age)} л. — взять: ${cost ? cost + ' 🪙' : 'бесплатно'}${cry}`, [sp.x, 2.2 * s + 0.8, sp.z], { size: 11 });
    }
    ren.label('🏠 Приют «Закулисье»: кликни по ребёнку, чтобы забрать домой', [POOL_X, 3.6, POOL_Z], { size: 14, color: '#9d174d' });
  }

  // ---- 3D: карточка статуса выбранного ребёнка (в мире, над головой) ----
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawStatusCard() {
    uiHits.length = 0;
    const K = S();
    const k = K.home.find(q => q.id === K.watch);
    if (!k) return;
    const v = kidVis[k.id];
    if (!v) return;
    const s = kidScale(k);
    const head = ren.cam.project([v.x, 2.3 * s + 1.0, v.z]);
    if (!head) return;
    const ctx = ren.ctx, u = ren.dpr;
    const W = 254 * u, pad = 11 * u;
    const warn = k.neglect > 5;
    const H = pad * 2 + 26 * u + 16 * u + 15 * u + FIELDS.length * 22 * u + (warn ? 16 * u : 0) + 8 * u + 34 * u;
    let x = Math.max(10 * u, Math.min(head.x - W / 2, cv.width - W - 10 * u));
    let y = head.y - H - 18 * u;
    // на мобильном поверх canvas сверху места и снизу d-pad — не прячем под них карточку
    const touchLayout = window.matchMedia && window.matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse)').matches;
    const minY = (touchLayout ? 48 : 10) * u;
    const maxY = Math.max(10 * u, cv.height - H - (touchLayout ? 108 : 10) * u);
    if (y < minY) y = Math.min(minY, maxY);
    if (y > maxY) y = maxY;
    // фон
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10 * u;
    rr(ctx, x, y, W, H, 12 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    // заголовок
    let ty = y + pad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `${22 * u}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = '#111';
    ctx.fillText(faceOf(k), x + pad, ty + 20 * u);
    ctx.font = `bold ${16 * u}px "Trebuchet MS", sans-serif`;
    ctx.fillText(`${k.name}, ${Math.floor(k.age)} л.`, x + pad + 30 * u, ty + 18 * u);
    ty += 26 * u + 4 * u;
    ctx.font = `${12 * u}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = '#475569';
    ctx.fillText(`Сейчас: ${PLACES[K.place || 'home'].name}`, x + pad, ty + 10 * u);
    ty += 16 * u;
    ctx.fillText(`Одето: ${CLOTHES[k.clothes].name}, обувь: ${SHOES[k.shoes].name}`, x + pad, ty + 9 * u);
    ty += 14 * u;
    // полоски статуса
    for (const f of FIELDS) {
      const val = k[f];
      ctx.font = `${11.5 * u}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = '#334155';
      ctx.fillText(FIELD_NAMES[f], x + pad, ty + 11 * u);
      const bx = x + pad + 92 * u, bw = W - pad * 2 - 92 * u - 34 * u, bh = 10 * u;
      rr(ctx, bx, ty + 3 * u, bw, bh, 5 * u);
      ctx.fillStyle = '#e5e7eb';
      ctx.fill();
      if (val > 1) {
        rr(ctx, bx, ty + 3 * u, Math.max(bh, bw * val / 100), bh, 5 * u);
        ctx.fillStyle = val >= 60 ? FIELD_COLORS[f] : val >= 30 ? '#f59e0b' : '#ef4444';
        ctx.fill();
      }
      ctx.font = `bold ${10.5 * u}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = '#111';
      ctx.fillText(String(Math.round(val)), bx + bw + 6 * u, ty + 12 * u);
      ty += 22 * u;
    }
    if (warn) {
      ctx.font = `bold ${11.5 * u}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = '#b91c1c';
      ctx.fillText('⚠ Ребёнка могут забрать, если не ухаживать!', x + pad, ty + 10 * u);
      ty += 16 * u;
    } else ty += 4 * u;
    // кнопки похвалы/наказания
    const bw2 = (W - pad * 2 - 10 * u) / 2, bh2 = 30 * u;
    const btns = [
      { do: 'praise', text: '👍 Похвалить', color: '#22c55e', edge: '#15803d' },
      { do: 'scold', text: '👎 Наказать', color: '#ef4444', edge: '#b91c1c' }
    ];
    btns.forEach((b, i) => {
      const bx = x + pad + i * (bw2 + 10 * u), by = ty;
      rr(ctx, bx, by, bw2, bh2, 8 * u);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.lineWidth = 2 * u;
      ctx.strokeStyle = b.edge;
      ctx.stroke();
      ctx.font = `bold ${12.5 * u}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(b.text, bx + bw2 / 2, by + 20 * u);
      ctx.textAlign = 'left';
      uiHits.push({ do: b.do, x: bx, y: by, w: bw2, h: bh2 });
    });
    ctx.restore();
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

  function placeAt(x, z) {
    for (const b of BUILDINGS) if (insideRect(b, x, z)) return b.id;
    return null;
  }

  function movePlayer(dt) {
    const K = S();
    let mx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    let mz = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0); // W = вперёд по взгляду камеры
    let vx = 0, vz = 0;
    if (mx || mz) {
      const fwd = [Math.sin(ren.cam.yaw), Math.cos(ren.cam.yaw)];
      const right = [Math.cos(ren.cam.yaw), -Math.sin(ren.cam.yaw)];
      vx = fwd[0] * mz + right[0] * mx;
      vz = fwd[1] * mz + right[1] * mx;
      player.auto = null; player.autoPlace = null; pending = null;
    } else if (player.auto) {
      const dx = player.auto[0] - player.x, dz = player.auto[1] - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.3) {
        if (pending) {
          const ob = pending;
          pending = null;
          K.place = ob.b;
          ob.do();
        }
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
          // вор появляется над ребёнком, ребёнок уменьшается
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
    const p = placeAt(player.x, player.z);
    if (p && p !== K.place) { K.place = p; render(); }
    orbit.update([player.x, 1.2, player.z]);
    const dark = darkness(K);
    const sky = skyFor(dark);
    ren.begin({ skyTop: sky.skyTop, skyBottom: sky.skyBottom, fog: sky.fog, amb: sky.amb, sunI: sky.sunI, fogNear: 70, fogFar: 240 });
    ren.ground({ y: 0, size: 260, color: sky.ground });
    for (const b of BUILDINGS) drawBuilding(b);
    drawInteriors();
    drawPool();
    // дети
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
    // герой
    Char3D.draw(ren, { x: player.x, y: 0, z: player.z, yaw: player.yaw, walkT: player.walkT, move: player.moving ? 1 : 0, colors: Core.data.char });
    ren.shadow(player.x, player.z, 0.75);
    ren.label(Core.data.char.name, [player.x, 2.7, player.z], { size: 12 });
    ren.end();
    drawStatusCard();
    raf = requestAnimationFrame(frame);
  }

  // ---- ввод: клики по canvas ----
  function canvasXY(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
  }

  cv.addEventListener('pointerup', e => {
    if (e.button !== 0 || orbit.wasDrag()) return;
    const K = S();
    const p = canvasXY(e);
    // 0) кнопки карточки статуса
    for (const b of uiHits) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { act(b.do); return; }
    }
    // 1) выбор ребёнка: ближайшая спроецированная голова ближе 60px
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
    const { o, d } = ren.cam.ray(p.x, p.y);
    // 2) дети приюта — клик забрать домой
    for (const sp of poolSpots()) {
      const s = kidScale(sp.kid);
      if (rayBox(o, d, [sp.x - 0.7, 0, sp.z - 0.7], [sp.x + 0.7, 2.2 * s + 0.5, sp.z + 0.7]) !== null) {
        adopt(sp.kid.id);
        return;
      }
    }
    // 3) интерактивные объекты внутри домов
    let ob = null, bt = 1e9;
    for (const it of OBJECTS) {
      const t = rayBox(o, d, [it.x - it.r, 0, it.z - it.r], [it.x + it.r, it.h, it.z + it.r]);
      if (t !== null && t < bt) { bt = t; ob = it; }
    }
    if (ob) { useObject(ob); return; }
    // 4) здание — пойти туда (если уже внутри этого здания — идём к точке на земле)
    const myPlace = placeAt(player.x, player.z);
    for (const b of BUILDINGS) {
      const t = rayBox(o, d, [b.x - b.w / 2, 0, b.z - b.d / 2], [b.x + b.w / 2, b.h + 3, b.z + b.d / 2]);
      if (t !== null && myPlace !== b.id) { goPlace(b.id); return; }
    }
    // 5) земля — идти туда
    if (d[1] < -1e-6) {
      const t = -o[1] / d[1];
      if (t > 0 && t < 200) {
        const gx = o[0] + d[0] * t, gz = o[2] + d[2] * t;
        if (Math.abs(gx) < 70 && Math.abs(gz) < 70) {
          player.auto = [gx, gz];
          player.autoPlace = null;
          pending = null;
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
    if (!raf) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      const K = S();
      if (K.home.length) {
        const i = K.home.findIndex(k => k.id === K.watch);
        K.watch = K.home[(i + 1) % K.home.length].id;
        render();
      }
      return;
    }
    const d = KEYMAP[e.code];
    if (!d) return;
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
    darkness: () => darkness(S()),
    poolSpots,
    objects: () => OBJECTS,
    uiHits: () => uiHits,
    screenPosOf: (wx, wy, wz) => ren.cam.project([wx, wy, wz])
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
      dpad.clear();
    }
  });
})();