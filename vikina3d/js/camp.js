/* camp.js — «Хамкелекон»: 3D-дворик с костром-питомцем Огоньком. */
const Camp = (() => {
  const PET_NAME = 'Огонёк';
  const CARRY_LIMIT = 12;
  const PLAYER_R = 12.7;
  const PIT = { x: 0, z: -1.0 };
  const OUTSIDE = { x: 17.4, z: 2.8 };
  const SPEED = 5.6;
  const PICK_RANGE = 4.0;
  const FEED_RANGE = 4.2;
  const FEEDS = {
    coal: { label: 'Уголёк', price: 10, hunger: 32, mood: 8, color: '#fb923c', say: 'Уголёк! Хрум-хрум!' },
    wood: { label: 'Дрова', price: 3, hunger: 16, mood: 4, color: '#a3e635', say: 'Дровишки! Спасибо!' }
  };

  const PLAYER_COLORS = { shirt: '#14b8a6', pants: '#1e3a8a', skin: '#ffd9a8', hair: '#7c2d12' };
  const heroChar = () => Core.data.char || { name: 'Ты', colors: PLAYER_COLORS };
  const STARS = [];
  for (let i = 0; i < 28; i++) {
    const a = i * 2.399;
    const r = 55 + (i % 3) * 7;
    STARS.push([Math.cos(a) * r, 22 + (i % 5) * 4, Math.sin(a) * r]);
  }

  const C = {
    active: false, raf: null, last: 0, t: 0,
    ren: null, orbit: null, joy: null,
    keys: new Set(),
    player: { x: 2.2, z: 1.6, yaw: -2.44, walkT: 0, move: 0, colors: heroChar(), name: heroChar().name },
    pet: {
      x: PIT.x, z: PIT.z, yaw: 0, state: 'idle',
      carry: 0, walkT: 0, timer: 0, tx: PIT.x, tz: PIT.z
    },
    camTarget: [2.2, 1.1, 1.6],
    particles: [], emberT: 0,
    bubble: { text: '', t: 0 },
    hungryWarnT: 0, lastUi: -1, lastSave: 0
  };

  const canvas = $('camp-canvas');
  const stage = $('camp-stage');
  const ren = new Engine.Renderer(canvas);
  C.ren = ren;
  ren.cam.pitch = 0.52;
  ren.cam.yaw = 0;
  ren.fogNear = 48;
  ren.fogFar = 160;
  const orbit = Engine.orbitControl(canvas, ren.cam, {
    dist: 12, minDist: 7, maxDist: 20, dragButton: 0, touchTwoFinger: true
  });
  C.orbit = orbit;
  const joy = bindTouchJoystick(canvas, { tapSlop: 14, deadZone: 4, fullPull: 26 });
  C.joy = joy;

  function campData() {
    if (!Core.data.camp) Core.data.camp = { hunger: 72, mood: 74, gone: false, kicked: false };
    return Core.data.camp;
  }

  function bubble(text, t = 2.8) {
    C.bubble.text = text;
    C.bubble.t = t;
  }

  function persist() {
    const camp = campData();
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving') {
      camp.gone = true;
      camp.kicked = false;
    } else if (p.state === 'kicked') {
      camp.gone = false;
      camp.kicked = true;
    } else if (!camp.gone) {
      camp.kicked = false;
    }
    Core.save();
  }

  function petAvailable() {
    const s = C.pet.state;
    return s !== 'gone' && s !== 'leaving';
  }

  function petDistance() {
    return Math.hypot(C.player.x - C.pet.x, C.player.z - C.pet.z);
  }

  function loadPet() {
    const camp = campData();
    const p = C.pet;
    p.carry = 0; p.walkT = 0; p.timer = 0;
    if (camp.gone) {
      p.state = 'gone'; p.x = PIT.x; p.z = PIT.z; p.yaw = 0;
    } else if (camp.kicked) {
      p.state = 'kicked'; p.x = OUTSIDE.x; p.z = OUTSIDE.z;
      p.tx = OUTSIDE.x; p.tz = OUTSIDE.z;
      p.yaw = Math.atan2(-p.x, -p.z);
    } else {
      p.state = 'idle'; p.x = PIT.x; p.z = PIT.z;
      p.tx = PIT.x; p.tz = PIT.z; p.yaw = 0;
    }
  }

  function spawnFeedFx() {
    const p = C.pet;
    const colors = ['#f97316', '#facc15', '#fde68a', '#fb923c', '#ef4444'];
    const bx = p.state === 'held' ? C.player.x + Math.sin(C.player.yaw) * 0.72 : p.x;
    const bz = p.state === 'held' ? C.player.z + Math.cos(C.player.yaw) * 0.72 : p.z;
    const by = p.state === 'held' ? 1.2 : 1.1;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 1.8;
      C.particles.push({
        x: bx, y: by + Math.random() * 0.5, z: bz,
        vx: Math.cos(a) * sp, vy: 1.2 + Math.random() * 2.2, vz: Math.sin(a) * sp,
        s: 0.08 + Math.random() * 0.13,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 0.7 + Math.random() * 0.6, maxLife: 1.3, gravity: 3.2
      });
    }
  }

  function spawnSmoke(x, z) {
    for (let i = 0; i < 12; i++) {
      C.particles.push({
        x: x + (Math.random() - 0.5), y: 0.8 + Math.random(), z: z + (Math.random() - 0.5),
        vx: (Math.random() - 0.5) * 0.5, vy: 0.7 + Math.random() * 1.0, vz: (Math.random() - 0.5) * 0.5,
        s: 0.2 + Math.random() * 0.3, color: '#64748b',
        life: 1.2 + Math.random() * 0.8, maxLife: 2.0, gravity: -0.5
      });
    }
  }

  function pickWalkTarget() {
    const p = C.pet;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.5 + Math.random() * 6.5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - PIT.x, z - PIT.z) > 3) { p.tx = x; p.tz = z; return; }
    }
    p.tx = 5; p.tz = 3;
  }

  function movePetTo(tx, tz, speed, dt) {
    const p = C.pet;
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) return true;
    const step = Math.min(d, speed * dt);
    p.x += dx / d * step;
    p.z += dz / d * step;
    p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-9 * dt));
    p.walkT += dt * 8;
    return d - step < 0.2;
  }

  /* ---------- действия ---------- */
  function togglePick() {
    if (Core.overlayOpen()) return;
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving') {
      showToast('Огонька нет. Можно завести нового костра.', 'bad');
      return;
    }
    if (p.state === 'kicked') {
      showToast('Огонёк за забором. Нажми «Позвать обратно».', 'bad');
      return;
    }
    if (p.state === 'held') {
      dropPet();
      return;
    }
    if (petDistance() > PICK_RANGE) {
      showToast('Подойди к Огоньку поближе.', '', 1700);
      return;
    }
    p.state = 'held';
    p.carry = 0;
    p.timer = 0;
    bubble('Ура, меня взяли!', 2.2);
    showToast('Огонёк на руках. Не носи дольше 12 секунд — выпрыгнет!', '', 2300);
    updateUI();
    persist();
  }

  function dropPet(silent) {
    const p = C.pet;
    if (p.state !== 'held') return;
    p.carry = 0;
    p.x = C.player.x + Math.sin(C.player.yaw) * 0.9;
    p.z = C.player.z + Math.cos(C.player.yaw) * 0.9;
    p.tx = PIT.x; p.tz = PIT.z;
    const backHome = Math.hypot(p.x - PIT.x, p.z - PIT.z) > 1.4;
    p.state = backHome ? 'returning' : 'idle';
    if (!silent) {
      bubble(backHome ? 'Фух! Пойду обратно к костру.' : 'Фух, поставили!', 2.0);
      showToast('Огонёк опущен на землю.', '', 1600);
    }
    updateUI();
    persist();
  }

  function kickPet() {
    if (Core.overlayOpen()) return;
    const p = C.pet;
    const camp = campData();
    if (p.state === 'gone' || p.state === 'leaving') return;
    if (p.state === 'kicked') {
      p.state = 'returning';
      p.tx = PIT.x; p.tz = PIT.z;
      camp.kicked = false;
      camp.mood = clamp(camp.mood + 12, 0, 100);
      bubble('Я иду обратно!', 2.4);
      showToast('Огонёк возвращается к костру.', 'good');
      updateUI();
      persist();
      return;
    }
    if (p.state === 'held') {
      p.state = 'idle';
      p.carry = 0;
      p.x = C.player.x + Math.sin(C.player.yaw) * 0.9;
      p.z = C.player.z + Math.cos(C.player.yaw) * 0.9;
    }
    p.state = 'kicked';
    p.carry = 0;
    p.tx = OUTSIDE.x; p.tz = OUTSIDE.z;
    camp.kicked = true;
    camp.mood = clamp(camp.mood - 16, 0, 100);
    bubble('Ладно, пойду поголодаю...', 2.8);
    showToast('Огонёк обиделся и ушёл за забор. Там он голодает быстрее.', 'bad', 2600);
    updateUI();
    persist();
  }

  function askGoodbye() {
    if (Core.overlayOpen()) return;
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving') return;
    Core.showOverlay({
      icon: '👋',
      title: 'Иди найди другую семью?',
      text: 'Огонёк уйдёт насовсем и будет голодать в одиночестве. Вернуть его будет нельзя — только завести нового костра за 50 🍬.',
      actions: [
        {
          label: 'Да, пусть уходит', className: 'danger',
          onClick: () => {
            const camp = campData();
            if (p.state === 'held') {
              p.x = C.player.x + Math.sin(C.player.yaw) * 0.8;
              p.z = C.player.z + Math.cos(C.player.yaw) * 0.8;
            }
            p.state = 'leaving';
            p.carry = 0;
            p.timer = 2.3;
            p.tx = 27; p.tz = 5;
            camp.gone = true;
            camp.kicked = false;
            bubble('Пока! Я найду другую семью...', 3.2);
            spawnSmoke(p.x, p.z);
            showToast('Огонёк уходит искать другую семью...', 'bad', 2600);
            updateUI();
            persist();
          }
        },
        { label: 'Останься, Огонёк!', className: 'big' }
      ]
    });
  }

  function feed(type) {
    if (Core.overlayOpen()) return;
    const f = FEEDS[type];
    if (!f) return;
    const camp = campData();
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving') {
      showToast('Огонька нет рядом. Заведи нового костра.', 'bad');
      return;
    }
    if (p.state === 'kicked') {
      showToast('Огонёк за забором. Сначала позови его обратно.', 'bad');
      return;
    }
    if (p.state !== 'held' && petDistance() > FEED_RANGE) {
      showToast('Подойди к Огоньку поближе, чтобы покормить.', '', 1800);
      return;
    }
    if (camp.hunger >= 98) {
      showToast('Огонёк такой сытый, что больше не влезает!', 'good', 1800);
      return;
    }
    if (Core.data.fantiki < f.price) {
      showToast(`Не хватает фантиков! ${f.label} стоит ${f.price} 🍬. Победи в «Бомбе»: +200 🍬.`, 'bad', 2800);
      return;
    }
    Core.spendFantiki(f.price);
    camp.hunger = clamp(camp.hunger + f.hunger, 0, 100);
    camp.mood = clamp(camp.mood + f.mood, 0, 100);
    bubble(f.say, 2.2);
    spawnFeedFx();
    showToast(`${f.label}: +${f.hunger} сытости, +${f.mood} настроения`, 'good', 1900);
    updateUI();
    persist();
  }

  function newCampfire() {
    if (Core.overlayOpen()) return;
    const camp = campData();
    const p = C.pet;
    if (p.state !== 'gone' && p.state !== 'leaving') {
      showToast('Огонёк ещё с тобой.', '', 1500);
      return;
    }
    if (Core.data.fantiki < CAMP_NEW_PRICE) {
      showToast(`Нужно ${CAMP_NEW_PRICE} 🍬 на новый костёр. Победи в «Бомбе» — там дают 200!`, 'bad', 2600);
      return;
    }
    Core.spendFantiki(CAMP_NEW_PRICE);
    camp.hunger = 76;
    camp.mood = 82;
    camp.gone = false;
    camp.kicked = false;
    p.state = 'idle';
    p.x = PIT.x; p.z = PIT.z; p.tx = PIT.x; p.tz = PIT.z;
    p.carry = 0; p.timer = 0; p.walkT = 0; p.yaw = 0;
    C.particles.length = 0;
    bubble('Привет! Я новый Огонёк!', 3.0);
    showToast('🔥 В Хамкелеконе появился новый костёр!', 'good');
    updateUI();
    persist();
  }

  function playerMoveInput() {
    let ix = joy.vec().x, iy = joy.vec().y;
    if (C.keys.has('KeyW') || C.keys.has('ArrowUp')) iy += 1;
    if (C.keys.has('KeyS') || C.keys.has('ArrowDown')) iy -= 1;
    if (C.keys.has('KeyA') || C.keys.has('ArrowLeft')) ix -= 1;
    if (C.keys.has('KeyD') || C.keys.has('ArrowRight')) ix += 1;
    return { ix, iy };
  }

  function updatePlayer(dt) {
    const p = C.player;
    let { ix, iy } = playerMoveInput();
    const len = Math.hypot(ix, iy);
    if (len < 0.02) {
      p.move = Math.max(0, p.move - dt * 5);
      return;
    }
    const mag = Math.min(1, len);
    ix /= len; iy /= len;
    const yaw = ren.cam.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let dx = fx * iy + rx * ix;
    let dz = fz * iy + rz * ix;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    p.x += dx * SPEED * mag * dt;
    p.z += dz * SPEED * mag * dt;
    const r = Math.hypot(p.x, p.z);
    if (r > PLAYER_R) {
      p.x = p.x / r * PLAYER_R;
      p.z = p.z / r * PLAYER_R;
    }
    p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-14 * dt));
    p.walkT += dt * (1 + SPEED * 0.08);
    p.move = Math.min(1, p.move + dt * 8);
  }

  function updatePet(dt) {
    const camp = campData();
    const p = C.pet;
    const st = p.state;

    // голод и настроение
    if (st !== 'gone') {
      let hungerRate = 0.22;
      let moodRate = 0.12;
      if (st === 'kicked') { hungerRate = 0.55; moodRate = 0.34; }
      else if (st === 'held') { hungerRate = 0.28; moodRate = 0.07; }
      else if (st === 'leaving') { hungerRate = 0.2; moodRate = 0.2; }
      if (camp.hunger < 20) moodRate += 0.25;
      camp.hunger = clamp(camp.hunger - hungerRate * dt, 0, 100);
      camp.mood = clamp(camp.mood - moodRate * dt, 0, 100);
    }

    if (st === 'held') {
      p.carry += dt;
      if (p.carry >= CARRY_LIMIT) {
        const camp2 = campData();
        p.state = 'walk';
        p.carry = 0;
        p.timer = 7.0 + Math.random() * 2.0;
        p.x = C.player.x + Math.sin(C.player.yaw) * 0.55;
        p.z = C.player.z + Math.cos(C.player.yaw) * 0.55;
        pickWalkTarget();
        bubble('Уф, жарко! Пойду прогуляюсь...', 3.2);
        showToast('Огонёк выпрыгнул и пошёл гулять. Вернётся сам через несколько секунд!', 'good', 3000);
        camp2.mood = clamp(camp2.mood + 4, 0, 100);
        updateUI();
        persist();
      }
    } else if (st === 'walk') {
      p.timer -= dt;
      const reached = movePetTo(p.tx, p.tz, 2.7, dt);
      if (reached) pickWalkTarget();
      if (p.timer <= 0) {
        p.state = 'returning';
        p.tx = PIT.x; p.tz = PIT.z;
        bubble('Пора домой, к костру!', 2.4);
        updateUI();
      }
    } else if (st === 'returning') {
      const reached = movePetTo(PIT.x, PIT.z, 3.1, dt);
      if (reached) {
        p.state = 'idle';
        p.x = PIT.x; p.z = PIT.z;
        p.carry = 0;
        bubble('Я вернулся!', 2.4);
        showToast('Огонёк вернулся к кострищу.', 'good', 2000);
        updateUI();
        persist();
      }
    } else if (st === 'kicked') {
      movePetTo(OUTSIDE.x, OUTSIDE.z, 2.9, dt);
      if (camp.hunger <= 0) {
        camp.kicked = false;
        camp.gone = true;
        p.state = 'leaving';
        p.timer = 1.9;
        p.tx = 28; p.tz = 6;
        bubble('Я замёрз и ушёл искать другую семью...', 3.4);
        spawnSmoke(p.x, p.z);
        showToast('Огонёк голодал за забором и ушёл насовсем...', 'bad', 3200);
        updateUI();
        persist();
      }
    } else if (st === 'leaving') {
      p.timer -= dt;
      movePetTo(p.tx, p.tz, 3.4, dt);
      if (p.timer <= 0) {
        p.state = 'gone';
        updateUI();
      }
    } else if (st === 'idle') {
      p.carry = 0;
      // смотрит на игрока
      const want = Math.atan2(C.player.x - p.x, C.player.z - p.z);
      p.yaw = lerpAngle(p.yaw, want, 1 - Math.exp(-4 * dt));
      if (camp.hunger <= 0 && C.hungryWarnT <= 0) {
        C.hungryWarnT = 9;
        bubble('Я голодный... покорми меня!', 2.8);
      }
    } else if (st === 'gone') {
      p.carry = 0;
    }

    if (C.bubble.t > 0) C.bubble.t -= dt;
    if (C.hungryWarnT > 0) C.hungryWarnT -= dt;

    // угольки и искры
    if (st !== 'gone') {
      C.emberT -= dt;
      if (C.emberT <= 0) {
        C.emberT = 0.13;
        const held = st === 'held';
        const ex = held ? C.player.x + Math.sin(C.player.yaw) * 0.72 : p.x;
        const ez = held ? C.player.z + Math.cos(C.player.yaw) * 0.72 : p.z;
        const ey = (held ? 1.55 : 1.35) + Math.random() * 0.7;
        C.particles.push({
          x: ex + (Math.random() - 0.5) * 0.5, y: ey, z: ez + (Math.random() - 0.5) * 0.5,
          vx: (Math.random() - 0.5) * 0.35, vy: 0.65 + Math.random() * 0.65, vz: (Math.random() - 0.5) * 0.35,
          s: 0.06 + Math.random() * 0.07, color: Math.random() < 0.5 ? '#fbbf24' : '#fb923c',
          life: 0.8 + Math.random() * 0.7, maxLife: 1.5, gravity: -0.3
        });
      }
    }
  }

  function updateParticles(dt) {
    for (let i = C.particles.length - 1; i >= 0; i--) {
      const p = C.particles[i];
      p.life -= dt;
      if (p.life <= 0) { C.particles.splice(i, 1); continue; }
      p.vy -= (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.25; }
    }
  }

  function updateCamera(dt) {
    const p = C.player;
    const k = 1 - Math.exp(-9 * dt);
    C.camTarget[0] += (p.x - C.camTarget[0]) * k;
    C.camTarget[1] += (1.1 - C.camTarget[1]) * k;
    C.camTarget[2] += (p.z - C.camTarget[2]) * k;
    orbit.update(C.camTarget);
  }

  function update(dt) {
    C.t += dt;
    updatePlayer(dt);
    updatePet(dt);
    updateParticles(dt);
    updateCamera(dt);
    if (C.t - C.lastUi > 0.1) {
      C.lastUi = C.t;
      updateUI();
    }
    if (C.t - C.lastSave > 3) {
      C.lastSave = C.t;
      persist();
    }
  }

  /* ---------- UI ---------- */
  function updateUI() {
    const camp = campData();
    const p = C.pet;
    const st = p.state;
    const gone = st === 'gone' || st === 'leaving' || camp.gone;
    const kicked = st === 'kicked';
    const held = st === 'held';
    const h = Math.round(camp.hunger), m = Math.round(camp.mood);

    $('camp-hunger').style.width = h + '%';
    $('camp-mood').style.width = m + '%';
    $('camp-hunger-val').textContent = h;
    $('camp-mood-val').textContent = m;
    $('camp-hud-hunger').style.width = h + '%';
    $('camp-hud-mood').style.width = m + '%';
    $('camp-carry-wrap').classList.toggle('on', held);
    if (held) $('camp-carry').style.width = Math.min(100, p.carry / CARRY_LIMIT * 100) + '%';

    $('camp-pet-name').textContent = st === 'gone' ? 'Огонёк ушёл' : PET_NAME;

    let status = '';
    let clock = '';
    if (st === 'idle') {
      status = 'Огонёк греется у кострища.';
      if (m < 25) status += ' Он грустный — покорми и приласкай.';
      else if (h < 25) status += ' Он голодный — покорми!';
      clock = h < 25 ? 'Огонёк голодает' : 'Огонёк греется';
    } else if (st === 'held') {
      status = 'Огонёк у тебя на руках. ' + (p.carry > 9 ? 'Кажется, ему жарко — скоро выпрыгнет!' : 'Не носи дольше 12 секунд.');
      clock = `На руках ${fmt1(Math.min(p.carry, CARRY_LIMIT))} / ${CARRY_LIMIT} с`;
    } else if (st === 'walk') {
      status = 'Огонёк выпрыгнул и пошёл гулять. Вернётся сам.';
      clock = `Гуляет ещё ~${Math.max(0, Math.ceil(p.timer))} с`;
    } else if (st === 'returning') {
      status = 'Огонёк возвращается к костру.';
      clock = 'Огонёк возвращается';
    } else if (st === 'kicked') {
      status = 'Огонёк обиделся и сидит за забором. Он голодает быстрее — позови его обратно.';
      clock = `Голодает: ${h}`;
    } else if (st === 'leaving') {
      status = 'Огонёк уходит искать другую семью...';
      clock = 'Огонёк уходит';
    } else {
      status = 'Огонёк ушёл насовсем. Можно завести нового костра за 50 🍬.';
      clock = 'Огонька нет';
    }
    $('camp-status').textContent = status;
    $('camp-clock').textContent = clock;

    let note = '';
    if (st === 'gone') note = 'Огонька нет. Заведи нового за 50 🍬 — фантики дают за победы в «Бомбе».';
    else if (st === 'kicked') note = 'Пока Огонёк за забором, он голодает. При сытости 0 он уйдёт насовсем!';
    else if (st === 'held' && p.carry > 9) note = 'Огонёк скоро выпрыгнет: через ' + fmt1(Math.max(0, CARRY_LIMIT - p.carry)) + ' с.';
    else if (h < 25) note = 'Огонёк голодный! Уголёк — 10 🍬, дрова — 3 🍬.';
    else if (m < 25) note = 'Огоньку грустно. Покорми его и не выгоняй.';
    else if (held) note = 'Огонёк на руках. Можно покормить прямо сейчас.';
    else note = 'Уголёк даёт +32 сытости (10 🍬), дрова — +16 (3 🍬).';
    $('camp-note').textContent = note;

    const pickBtn = $('btn-pick');
    const kickBtn = $('btn-kick');
    const goodbyeBtn = $('btn-goodbye');
    const newBtn = $('btn-new');
    const touchPick = $('camp-touch-pick');

    pickBtn.hidden = gone;
    kickBtn.hidden = gone;
    goodbyeBtn.hidden = gone;
    newBtn.hidden = !(st === 'gone' || (camp.gone && st !== 'leaving'));
    touchPick.hidden = gone;

    if (held) {
      pickBtn.textContent = '🤲 Опустить';
      touchPick.textContent = 'Опустить';
    } else {
      pickBtn.textContent = '🤲 Взять на руки';
      touchPick.textContent = '🤲 Взять';
    }
    pickBtn.disabled = kicked;
    touchPick.disabled = kicked;
    kickBtn.textContent = kicked ? '📣 Позвать обратно' : '🚪 Выгнать';

    const canFeed = !gone && !kicked;
    document.querySelectorAll('[data-feed]').forEach(b => {
      b.disabled = !canFeed || camp.hunger >= 98;
    });
  }

  /* ---------- отрисовка ---------- */
  function petTransform() {
    const p = C.pet;
    const pl = C.player;
    if (p.state === 'held') {
      return {
        x: pl.x + Math.sin(pl.yaw) * 0.72,
        z: pl.z + Math.cos(pl.yaw) * 0.72,
        y: 0.5,
        scale: 0.66,
        yaw: pl.yaw + Math.PI,
        held: true
      };
    }
    let y = 0;
    if (p.state === 'walk' || p.state === 'returning') y = Math.abs(Math.sin(p.walkT)) * 0.1;
    return {
      x: p.x, z: p.z, y,
      scale: p.state === 'kicked' ? 0.86 : (p.state === 'leaving' ? 0.9 : 1),
      yaw: p.yaw, held: false
    };
  }

  function drawPet(t) {
    const camp = campData();
    const p = C.pet;
    if (p.state === 'gone') return;
    const campInfo = camp;
    const pt = petTransform();
    const s = pt.scale;
    const x = pt.x, z = pt.z, baseY = pt.y;
    const yaw = pt.yaw;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const biasOff = pt.held ? -4 : 0;
    const sad = campInfo.hunger < 25 || campInfo.mood < 25 || p.state === 'kicked';
    const verySad = campInfo.hunger < 10 || campInfo.mood < 15;
    const flameK = (0.68 + 0.32 * clamp(campInfo.hunger / 55, 0, 1)) * (sad ? 0.9 : 1);
    const flick = Math.sin(t * 11) * 0.05;
    const flick2 = Math.sin(t * 14 + 1.2) * 0.04;
    const shiver = sad && !pt.held ? Math.sin(t * 24) * 0.02 * s : 0;
    const px = x + shiver, pz = z;

    const place = (lx, ly, lz) => [
      px + lx * cs + lz * sn,
      baseY + ly,
      pz - lx * sn + lz * cs
    ];

    if (!pt.held) ren.shadow(x, z, 1.15 * s);
    // тёплый ореол на земле
    if (!pt.held && p.state !== 'leaving') {
      ren.ring(x, z, 2.1 * s, `rgba(251,146,60,${sad ? 0.14 : 0.3})`, 6, 0.07);
    }

    // поленья
    ren.box({ p: [px, baseY + 0.28 * s, pz], s: [1.35 * s, 0.22 * s, 0.25 * s], color: '#78350f', ry: yaw + 0.55, bias: biasOff });
    ren.box({ p: [px, baseY + 0.29 * s, pz], s: [1.35 * s, 0.22 * s, 0.25 * s], color: '#92400e', ry: yaw - 0.55, bias: biasOff });
    ren.box({ p: [px, baseY + 0.43 * s, pz], s: [1.05 * s, 0.19 * s, 0.21 * s], color: '#451a03', ry: yaw + 1.2, bias: biasOff });

    // ножки-поленья (видны при ходьбе и на руках)
    if (p.state === 'walk' || p.state === 'returning' || p.state === 'leaving' || p.state === 'kicked') {
      const sw = Math.sin(p.walkT * 1.7) * 0.16 * s;
      ren.box({ p: [px + (-0.3 + 0) * cs * s, baseY + 0.18 * s, pz - (-0.3) * sn * s], s: [0.16 * s, 0.38 * s, 0.16 * s], color: '#451a03', ry: yaw, rx: sw, bias: biasOff });
      ren.box({ p: [px + 0.3 * cs * s, baseY + 0.18 * s, pz - 0.3 * sn * s], s: [0.16 * s, 0.38 * s, 0.16 * s], color: '#451a03', ry: yaw, rx: -sw, bias: biasOff });
    }

    // пламя
    const cOuter = sad ? '#c2410c' : '#f97316';
    const cMid = sad ? '#f59e0b' : '#fbbf24';
    const cTop = sad ? '#fcd34d' : '#fef08a';
    const f1 = place(flick, 1.12 * s * flameK + 0.15, 0);
    ren.box({ p: f1, s: [0.9 * s * (0.85 + 0.15 * flameK), 1.08 * s * flameK, 0.82 * s * (0.85 + 0.15 * flameK)], color: cOuter, ry: yaw, bias: biasOff - 1 });
    const f2 = place(flick2, 1.32 * s * flameK + 0.2, 0);
    ren.box({ p: f2, s: [0.58 * s * flameK, 1.12 * s * flameK, 0.56 * s * flameK], color: cMid, ry: yaw, bias: biasOff - 1.4 });
    const f3 = place(-flick2, 1.86 * s * flameK + 0.22, 0);
    ren.box({ p: f3, s: [0.32 * s * flameK, 0.56 * s * flameK, 0.3 * s * flameK], color: cTop, ry: yaw + 0.3, bias: biasOff - 1.8 });

    // ручки-огоньки
    const wave = sad ? 0 : Math.sin(t * 7) * 0.12;
    for (const side of [-1, 1]) {
      const armY = (0.96 + (sad ? -0.14 : 0) + wave * side) * s;
      const a = place(side * 0.54 * s, armY, 0.02);
      ren.box({ p: a, s: [0.24 * s, 0.16 * s, 0.24 * s], color: cOuter, ry: yaw, bias: biasOff - 1.2 });
    }

    // лицо на передней стороне
    const faceZ = 0.415 * s;
    const eyeY = (1.3 * flameK + 0.23) * s;
    const eyeDx = 0.17 * s;
    const eyeDrop = verySad ? -0.05 * s : 0;
    for (const side of [-1, 1]) {
      const e = place(side * eyeDx, eyeY + eyeDrop, faceZ);
      ren.box({ p: e, s: [0.17 * s, 0.19 * s, 0.05 * s], color: '#fff7ed', ry: yaw, bias: biasOff - 2.2 });
      const pu = place(side * eyeDx, eyeY + eyeDrop + (sad ? -0.035 * s : 0), faceZ + 0.035 * s);
      ren.box({ p: pu, s: [0.08 * s, 0.1 * s, 0.04 * s], color: '#1c1917', ry: yaw, bias: biasOff - 2.6 });
    }
    // брови, если грустит
    if (sad) {
      for (const side of [-1, 1]) {
        const br = place(side * eyeDx, eyeY + 0.17 * s, faceZ + 0.01);
        ren.box({ p: br, s: [0.2 * s, 0.045 * s, 0.04 * s], color: '#431407', ry: yaw, rz: side * 0.35, bias: biasOff - 2.8 });
      }
    }
    // щёчки
    for (const side of [-1, 1]) {
      const ch = place(side * 0.3 * s, eyeY - 0.19 * s, faceZ - 0.02);
      ren.box({ p: ch, s: [0.1 * s, 0.07 * s, 0.04 * s], color: sad ? '#9a3412' : '#fb7185', ry: yaw, bias: biasOff - 2.1 });
    }
    // рот
    const mouthW = verySad ? 0.13 : (sad ? 0.17 : 0.24);
    const mouth = place(0, eyeY - 0.33 * s, faceZ + 0.02);
    ren.box({ p: mouth, s: [mouthW * s, 0.055 * s, 0.045 * s], color: '#7f1d1d', ry: yaw, bias: biasOff - 2.4 });

    // имя
    const labelY = pt.held ? 3.0 : baseY + 2.55 * s;
    ren.label(p.state === 'leaving' ? 'Пока...' : PET_NAME, [x, labelY, z], {
      size: 12, color: '#fed7aa', stroke: 'rgba(67,20,7,.9)'
    });
    // облачко реплики
    if (C.bubble.t > 0 && C.bubble.text) {
      ren.label(C.bubble.text, [x, labelY + (pt.held ? 0.55 : 0.5), z], {
        size: 12, color: '#fff', stroke: 'rgba(15,23,42,.9)'
      });
    }
  }

  function drawPlayer() {
    const pl = C.player;
    ren.shadow(pl.x, pl.z, 0.85);
    ren.ring(pl.x, pl.z, 0.95, 'rgba(125,211,252,.75)', 3, 0.08);
    Char3D.draw(ren, {
      x: pl.x, y: 0, z: pl.z, yaw: pl.yaw, scale: 1,
      walkT: pl.walkT, move: pl.move, colors: pl.colors, pose: 'walk'
    });
    ren.label(pl.name || 'Ты', [pl.x, 2.42, pl.z], { size: 12, color: '#fde047', stroke: 'rgba(15,23,42,.85)' });
  }

  function drawTree(x, z, s = 1) {
    ren.shadow(x, z, 1.6 * s);
    ren.box({ p: [x, 1.5 * s, z], s: [0.6 * s, 3.0 * s, 0.6 * s], color: '#451a03' });
    ren.box({ p: [x, 3.5 * s, z], s: [2.6 * s, 2.0 * s, 2.6 * s], color: '#14532d' });
    ren.box({ p: [x, 4.75 * s, z], s: [1.7 * s, 1.4 * s, 1.7 * s], color: '#166534' });
  }

  function drawCabin() {
    const x = -8.3, z = -7.6;
    ren.shadow(x, z - 0.5, 3.2);
    ren.box({ p: [x, 1.45, z], s: [5.2, 2.9, 4.2], color: '#92400e' });
    ren.box({ p: [x, 2.98, z], s: [5.9, 0.42, 4.9], color: '#451a03' });
    ren.box({ p: [x, 3.38, z], s: [4.9, 0.38, 3.9], color: '#7c2d12' });
    // дверь
    ren.box({ p: [x + 0.6, 1.15, z + 2.13], s: [1.15, 2.3, 0.12], color: '#3f2a1a' });
    ren.box({ p: [x + 0.95, 1.15, z + 2.2], s: [0.1, 0.1, 0.07], color: '#facc15' });
    // окно
    ren.box({ p: [x - 1.45, 1.85, z + 2.13], s: [0.95, 0.95, 0.12], color: '#fde68a' });
    ren.box({ p: [x - 1.45, 1.85, z + 2.2], s: [0.08, 0.95, 0.05], color: '#78350f' });
    ren.box({ p: [x - 1.45, 1.85, z + 2.2], s: [0.95, 0.08, 0.05], color: '#78350f' });
    // труба
    ren.box({ p: [x - 1.8, 3.75, z - 0.6], s: [0.55, 1.25, 0.55], color: '#57534e' });
    // тёплый свет из окна
    ren.box({ p: [x - 1.45, 1.85, z + 2.35], s: [1.2, 1.2, 0.2], color: '#fde68a', alpha: 0.18 });
  }

  function drawTent() {
    const x = 8.3, z = -8.0;
    ren.shadow(x, z, 2.6);
    ren.box({ p: [x, 1.15, z + 1.25], s: [4.4, 0.22, 3.0], color: '#d97706', rx: 0.62 });
    ren.box({ p: [x, 1.15, z - 1.25], s: [4.4, 0.22, 3.0], color: '#b45309', rx: -0.62 });
    ren.box({ p: [x, 1.25, z - 2.15], s: [4.1, 1.7, 0.18], color: '#78350f' });
    ren.box({ p: [x, 0.85, z + 2.0], s: [1.2, 1.5, 0.18], color: '#1c1917' });
    ren.box({ p: [x, 1.9, z], s: [4.4, 0.2, 0.25], color: '#f59e0b' });
    ren.box({ p: [x, 0.4, z - 2.2], s: [1.8, 0.35, 0.4], color: '#78350f' });
  }

  function drawSagLine(ax, ay, az, bx, by, bz, sag, segs, color) {
    let prev = [ax, ay, az];
    for (let i = 1; i <= segs; i++) {
      const u = i / segs;
      const x = ax + (bx - ax) * u;
      const z = az + (bz - az) * u;
      const y = ay + (by - ay) * u - Math.sin(u * Math.PI) * sag;
      const cur = [x, y, z];
      ren.line(prev, cur, color, 2);
      if (i < segs) {
        ren.box({ p: [x, y - 0.16, z], s: [0.2, 0.2, 0.2], color: '#fde047' });
        ren.box({ p: [x, y - 0.16, z], s: [0.56, 0.56, 0.56], color: '#fde047', alpha: 0.16 });
      }
      prev = cur;
    }
  }

  function drawYard(t) {
    // небо, звёзды и луна
    ren.begin({
      skyTop: '#0b1026', skyBottom: '#4c1d95', fog: '#3b1d4f',
      fogNear: 48, fogFar: 165, amb: 0.7, sunI: 0.4
    });
    for (const [x, y, z] of STARS) {
      const tw = 0.6 + 0.4 * Math.sin(t * 1.7 + x);
      ren.box({ p: [x, y, z], s: [0.55, 0.55, 0.55], color: '#fef9c3', alpha: 0.55 + tw * 0.35, bias: 160 });
    }
    ren.box({ p: [-30, 33, -58], s: [7, 7, 1.6], color: '#fef3c7', alpha: 0.95, bias: 150 });
    ren.box({ p: [-27.5, 36, -57.5], s: [5.6, 5.6, 1.4], color: '#1e1b4b', alpha: 0.88, bias: 149 });

    ren.ground({ y: 0, size: 120, color: '#14532d' });
    // двор
    ren.box({ p: [0, 0.04, 0], s: [30, 0.08, 30], color: '#3f3f46', bias: 125 });
    ren.box({ p: [0, 0.07, 0], s: [15, 0.04, 15], color: '#4b5563', bias: 120 });

    // забор
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2;
      ren.box({
        p: [Math.cos(a) * 14.2, 0.68, Math.sin(a) * 14.2],
        s: [0.24, 1.36, 0.24], color: '#92400e'
      });
    }
    ren.ring(0, 0, 14.2, '#b45309', 4, 0.42);
    ren.ring(0, 0, 14.2, '#b45309', 4, 1.0);
    ren.ring(0, 0, 14.2, '#78350f', 2, 1.34);

    // дорожка к калитке
    for (let i = 0; i < 6; i++) {
      ren.box({ p: [0, 0.1, 6 + i * 1.7], s: [2.2 - i * 0.12, 0.06, 0.95], color: '#78716c' });
    }

    drawCabin();
    drawTent();
    for (const [x, z, s] of [
      [-20, -10, 1.05], [-16, 12, 0.95], [19, 10, 1.0], [21, -8, 1.1],
      [-6, -21, 1.0], [9, -22, 0.95], [24, 0, 0.9], [-24, 0, 0.9]
    ]) drawTree(x, z, s);

    // столбы и гирлянда
    for (const [x, z] of [[-5.6, 2.6], [5.6, 2.6]]) {
      ren.box({ p: [x, 1.6, z], s: [0.24, 3.2, 0.24], color: '#78350f' });
      ren.box({ p: [x, 3.24, z], s: [0.4, 0.12, 0.4], color: '#92400e' });
    }
    drawSagLine(-5.6, 3.2, 2.6, 5.6, 3.2, 2.6, 0.85, 7, 'rgba(30,27,75,.85)');
    drawSagLine(-5.6, 3.2, 2.6, -6.2, 3.35, -5.4, 0.35, 4, 'rgba(30,27,75,.85)');
    drawSagLine(5.6, 3.2, 2.6, 6.3, 2.6, -5.4, 0.35, 4, 'rgba(30,27,75,.85)');

    // кострище
    ren.ring(PIT.x, PIT.z, 2.1, 'rgba(251,146,60,.22)', 6, 0.075);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      ren.box({
        p: [PIT.x + Math.cos(a) * 1.25, 0.16, PIT.z + Math.sin(a) * 1.25],
        s: [0.42, 0.28, 0.36], color: i % 2 ? '#57534e' : '#6b7280', ry: a
      });
    }
    ren.box({ p: [PIT.x, 0.08, PIT.z], s: [1.8, 0.08, 1.8], color: '#292524' });
    // брёвна в кострище (если Огонька нет, они всё равно лежат)
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving') {
      ren.box({ p: [PIT.x, 0.32, PIT.z], s: [1.25, 0.22, 0.24], color: '#451a03', ry: 0.55 });
      ren.box({ p: [PIT.x, 0.33, PIT.z], s: [1.25, 0.22, 0.24], color: '#78350f', ry: -0.55 });
    }
    // лавочка-бревно
    ren.box({ p: [-3.6, 0.32, 1.8], s: [2.7, 0.36, 0.55], color: '#78350f', ry: 0.25 });
    ren.box({ p: [3.5, 0.32, 1.9], s: [2.7, 0.36, 0.55], color: '#78350f', ry: -0.2 });

    // светлячки
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1 + t * 0.15;
      const x = Math.cos(a) * (8 + i % 4 * 1.4);
      const z = Math.sin(a * 1.3) * (7 + i % 3);
      ren.box({
        p: [x, 1.2 + Math.sin(t * 2 + i) * 0.45, z],
        s: [0.1, 0.1, 0.1], color: '#fef08a', alpha: 0.55 + 0.35 * Math.sin(t * 3 + i)
      });
    }
  }

  function drawParticles() {
    for (const p of C.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ren.box({ p: [p.x, p.y, p.z], s: [p.s, p.s, p.s], color: p.color, alpha: a, bias: -2.5 });
    }
  }

  function render(t) {
    drawYard(t);
    drawPet(t);
    drawPlayer();
    drawParticles();
    ren.end();
  }

  function loop(now) {
    if (!C.active) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - C.last) / 1000 || 0.016));
    C.last = now;
    update(dt);
    render(now / 1000);
    C.raf = requestAnimationFrame(loop);
  }

  function enter() {
    C.active = true;
    C.last = performance.now();
    C.t = 0;
    C.keys.clear();
    joy.reset();
    orbit.yaw = 0;
    orbit.pitch = 0.52;
    orbit.dist = 12;
    C.player.x = 2.2; C.player.z = 1.6; C.player.yaw = -2.44;
    C.player.walkT = 0; C.player.move = 0;
    C.player.colors = heroChar();
    C.player.name = heroChar().name;
    C.camTarget = [2.2, 1.1, 1.6];
    C.particles.length = 0;
    C.bubble.text = ''; C.bubble.t = 0;
    C.emberT = 0; C.hungryWarnT = 0; C.lastUi = -1; C.lastSave = 0;
    const camp = campData();
    if (typeof camp.hunger !== 'number') camp.hunger = 72;
    if (typeof camp.mood !== 'number') camp.mood = 74;
    loadPet();
    updateUI();
    C.raf = requestAnimationFrame(loop);
  }

  function leave() {
    const p = C.pet;
    const camp = campData();
    if (p.state === 'leaving') {
      p.state = 'gone';
      camp.gone = true; camp.kicked = false;
    } else if (p.state === 'held' || p.state === 'walk' || p.state === 'returning') {
      if (camp.kicked) {
        p.state = 'kicked'; p.x = OUTSIDE.x; p.z = OUTSIDE.z;
      } else {
        p.state = 'idle'; p.x = PIT.x; p.z = PIT.z;
      }
    }
    persist();
    C.active = false;
    if (C.raf) cancelAnimationFrame(C.raf);
    C.raf = null;
    C.keys.clear();
    joy.reset();
    Core.hideOverlay();
  }

  /* ---------- ввод и кнопки ---------- */
  window.addEventListener('keydown', e => {
    if (Core.current !== 'camp' || Core.overlayOpen()) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    C.keys.add(e.code);
    if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) togglePick();
  });
  window.addEventListener('keyup', e => { C.keys.delete(e.code); });
  window.addEventListener('blur', () => { C.keys.clear(); joy.reset(); });

  canvas.addEventListener('pointerup', e => {
    if (!C.active || Core.overlayOpen()) return;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch && (joy.active() || joy.wasCamera())) return;
    if (isTouch ? joy.wasDrag(e) : orbit.wasDrag()) return;
    const p = C.pet;
    if (p.state === 'gone' || p.state === 'leaving' || p.state === 'kicked') return;
    if (petDistance() <= PICK_RANGE + 0.6) togglePick();
  });

  $('btn-pick').addEventListener('click', togglePick);
  $('camp-touch-pick').addEventListener('click', togglePick);
  $('btn-kick').addEventListener('click', kickPet);
  $('btn-goodbye').addEventListener('click', askGoodbye);
  $('btn-new').addEventListener('click', newCampfire);
  document.querySelectorAll('[data-feed]').forEach(b => {
    b.addEventListener('click', () => feed(b.dataset.feed));
  });

  Core.hook('camp', { enter, leave });

  window.Bomba = window.Bomba || {};
  window.Bomba.Camp = {
    enter: () => Core.go('camp'),
    leave,
    get state() { return C; },
    get camp() { return campData(); },
    togglePick,
    feed,
    kickPet,
    newCampfire,
    debug: {
      setHunger(v) { campData().hunger = clamp(v, 0, 100); },
      setMood(v) { campData().mood = clamp(v, 0, 100); },
      teleportPlayer(x, z) { C.player.x = x; C.player.z = z; C.camTarget = [x, 1.1, z]; },
      teleportPet(x, z) { C.pet.x = x; C.pet.z = z; },
      forceCarryLimit() { if (C.pet.state === 'held') C.pet.carry = CARRY_LIMIT - 0.02; },
      setCarry(v) { C.pet.carry = v; },
      forceReturn() {
        if (C.pet.state === 'walk' || C.pet.state === 'kicked') {
          C.pet.state = 'returning';
          C.pet.tx = PIT.x; C.pet.tz = PIT.z;
          campData().kicked = false;
        }
      }
    }
  };
  return window.Bomba.Camp;
})();
