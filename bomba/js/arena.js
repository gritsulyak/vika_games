/* arena.js — «Бомба»: 3D-арена, горячая картошка на 10 секунд. */
const Arena = (() => {
  const PASS_RANGE = 5.0;        // с какого расстояния загорается кнопка «Передать»
  const PASS_GRACE_RANGE = 6.5;  // если цель чуть отбежала, пока игрок жмёт кнопку
  const PASS_LINGER = 0.9;       // секунд кнопка остаётся жёлтой после сближения
  const PASS_BACK_BLOCK = 1.0;   // секунд после паса игрока боты не возвращают бомбу ему и ищут других
  const BOUNDARY = 16.1;
  const FUSE_TIME = 10;
  const MAX_FUSE = 10;
  const SPEED_BOOST = 1.1; // с бомбой в руках бежишь на 10% быстрее

  const THEMES = {
    meadow: {
      name: 'Луговой двор', skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe',
      grass: '#4ade80', floor: '#fde68a', fence: '#f8fafc', fencePost: '#e2e8f0',
      accent: '#f97316', tree: '#166534', treeTop: '#22c55e', amb: 0.62, sunI: 0.52,
      grid: 'rgba(0,0,0,.055)', decor: 'meadow'
    },
    snow: {
      name: 'Снежная арена', skyTop: '#0c4a6e', skyBottom: '#bae6fd', fog: '#e0f2fe',
      grass: '#e2e8f0', floor: '#bae6fd', fence: '#f8fafc', fencePost: '#93c5fd',
      accent: '#38bdf8', tree: '#475569', treeTop: '#f1f5f9', amb: 0.72, sunI: 0.38,
      grid: 'rgba(15,23,42,.06)', decor: 'snow'
    },
    sunset: {
      name: 'Закатная крыша', skyTop: '#4c1d95', skyBottom: '#fb923c', fog: '#7c2d12',
      grass: '#3b0764', floor: '#7c2d12', fence: '#fbbf24', fencePost: '#f59e0b',
      accent: '#facc15', tree: '#451a03', treeTop: '#9a3412', amb: 0.52, sunI: 0.45,
      grid: 'rgba(255,255,255,.055)', decor: 'city'
    }
  };

  const BOTS = [
    { name: 'Мила', colors: { shirt: '#f472b6', pants: '#7e22ce', skin: '#ffe4c4', hair: '#fbbf24' } },
    { name: 'Тим', colors: { shirt: '#22c55e', pants: '#1e3a8a', skin: '#d6a57a', hair: '#5b3a1a' } },
    { name: 'Рокки', colors: { shirt: '#f97316', pants: '#334155', skin: '#f1c27d', hair: '#111827' } }
  ];
  const PLAYER_COLORS = { shirt: '#ef4444', pants: '#1d4ed8', skin: '#ffd9a8', hair: '#1f2937' };

  const OBSTACLES = [45, 135, 225, 315].map((deg, i) => {
    const a = deg * Math.PI / 180;
    return { x: Math.cos(a) * 10.6, z: Math.sin(a) * 10.6, r: 1.28, kind: i };
  });

  const A = {
    active: false, raf: null, last: 0,
    phase: 'idle', countdown: 0, countShown: -1, goFx: 0,
    fuse: MAX_FUSE, holder: -1, passCd: 0, bombFly: null, noPassBack: { idx: -1, t: 0 },
    playerPassBlock: 0,
    passTarget: null, ready: false, passLinger: 0,
    chars: [], particles: [], rings: [], shake: 0, boomT: 0, rewarded: false,
    lastResult: null, lastTenth: -1, lastNoTarget: 0,
    camTarget: [0, 1.2, 0], keys: new Set()
  };

  const canvas = $('arena-canvas');
  const stage = $('arena-stage');
  const ren = new Engine.Renderer(canvas);
  A.ren = ren;
  ren.cam.pitch = 0.58;
  ren.cam.yaw = 0;
  ren.fogNear = 40;
  ren.fogFar = 120;
  const orbit = Engine.orbitControl(canvas, ren.cam, {
    dist: 11, minDist: 7, maxDist: 19, dragButton: 0, touchTwoFinger: true
  });
  A.orbit = orbit;
  const joy = bindTouchJoystick(canvas, { tapSlop: 14, deadZone: 4, fullPull: 26 });
  A.joy = joy;

  const countdownEl = $('arena-countdown');
  const flashEl = $('arena-flash');

  function theme() { return THEMES[Core.data.arenaTheme] || THEMES.meadow; }

  function makeChars() {
    const spawn = [
      { x: 0, z: 7.0 },
      { x: -6.06, z: -3.5 },
      { x: 6.06, z: -3.5 },
      { x: 6.06, z: 3.5 }
    ];
    const chars = [];
    chars.push({
      idx: 0, name: 'Ты', isPlayer: true, colors: PLAYER_COLORS,
      x: spawn[0].x, z: spawn[0].z, yaw: Math.PI, speed: 6.7,
      walkT: 0, move: 0, dead: false, passTimer: 0
    });
    for (let i = 0; i < BOTS.length; i++) {
      const s = spawn[i + 1];
      chars.push({
        idx: i + 1, name: BOTS[i].name, isPlayer: false, colors: BOTS[i].colors,
        x: s.x, z: s.z, yaw: Math.atan2(-s.x, -s.z),
        speed: 6.05 + i * 0.16, walkT: i * 1.7, move: 0, dead: false, passTimer: 0
      });
    }
    return chars;
  }

  function startRound() {
    if (!A.active) return;
    Core.hideOverlay();
    A.phase = 'countdown';
    A.countdown = 3.0;
    A.countShown = -1;
    A.goFx = 0;
    A.fuse = MAX_FUSE;
    A.holder = -1;
    A.passCd = 0;
    A.bombFly = null;
    A.noPassBack = { idx: -1, t: 0 };
    A.playerPassBlock = 0;
    A.passTarget = null;
    A.ready = false;
    A.passLinger = 0;
    A.lastNoTarget = 0;
    A.particles.length = 0;
    A.rings.length = 0;
    A.shake = 0;
    A.boomT = 0;
    A.rewarded = false;
    A.lastResult = null;
    A.lastTenth = -1;
    A.chars = makeChars();
    A.camTarget = [A.chars[0].x, 1.15, A.chars[0].z];
    A.keys.clear();
    joy.reset();
    stage.classList.remove('danger');
    $('bomb-card').classList.remove('danger');
    $('bomb-owner').textContent = '—';
    $('bomb-timer').textContent = '10.0';
    $('bomb-bar').style.width = '100%';
    countdownEl.className = 'countdown on';
    countdownEl.textContent = '3';
    $('arena-tip').textContent = 'Приготовься! Бомба появится у одного из игроков.';
    $('arena-pass').disabled = true;
    $('arena-pass-side').disabled = true;
    $('arena-pass').classList.remove('ready');
    $('arena-pass-side').classList.remove('ready');
    $('arena-pass-side').textContent = '💣 Передать бомбу';
    updatePlayersList();
  }

  function startPlay() {
    A.phase = 'play';
    A.fuse = MAX_FUSE;
    A.holder = Math.floor(Math.random() * 4);
    A.passCd = 0.45;
    A.countdown = 0;
    countdownEl.className = 'countdown go on';
    countdownEl.textContent = 'БЕГИ!';
    A.goFx = 0.7;
    for (const ch of A.chars) if (!ch.isPlayer) ch.passTimer = 0.55 + Math.random() * 0.75;
    updateHud(true);
    updatePlayersList();
    updateTip();
    const h = A.chars[A.holder];
    showToast(h.isPlayer ? 'Бомба у тебя! Скорее передай её!' : `Бомба у ${h.name}! Беги!`, h.isPlayer ? 'bad' : '');
  }

  function updatePlayersList() {
    const box = $('arena-players');
    if (!box) return;
    box.innerHTML = '';
    for (const ch of A.chars) {
      const row = document.createElement('div');
      row.className = 'player-row'
        + (ch.idx === A.holder && !ch.dead ? ' has-bomb' : '')
        + (ch.dead ? ' is-dead' : '')
        + (ch.isPlayer ? ' is-player' : '');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = ch.colors.shirt;
      const name = document.createElement('span');
      name.className = 'p-name';
      name.textContent = ch.isPlayer ? 'Ты' : ch.name;
      const status = document.createElement('span');
      status.className = 'p-status';
      status.textContent = ch.dead ? '💥 выбыл' : (ch.idx === A.holder ? '💣 бомба' : '');
      row.append(dot, name, status);
      box.appendChild(row);
    }
  }

  function passInfo() {
    if (A.phase !== 'play' || A.holder !== 0) return { target: null, ready: false };
    const p = A.chars[0];
    if (!p || p.dead) return { target: null, ready: false };
    const t = nearestOther(p, false);
    if (!t || t.dead) return { target: null, ready: false };
    const d = dist2d(p, t);
    if (d <= PASS_RANGE) A.passLinger = PASS_LINGER;
    if (d <= PASS_RANGE || (d <= PASS_GRACE_RANGE && A.passLinger > 0)) {
      return { target: t, ready: A.passCd <= 0 };
    }
    return { target: null, ready: false };
  }

  function updateHud(force) {
    if (!A.chars.length) return;
    const h = A.chars[A.holder];
    const name = A.holder < 0 ? '—' : (h.isPlayer ? 'Ты' : h.name);
    if (force || $('bomb-owner').textContent !== name) $('bomb-owner').textContent = name;
    const t = Math.max(0, A.fuse);
    const tenth = Math.ceil(t * 10) / 10;
    if (force || tenth !== A.lastTenth) {
      A.lastTenth = tenth;
      $('bomb-timer').textContent = fmt1(t);
      $('bomb-bar').style.width = Math.max(0, Math.min(100, t / MAX_FUSE * 100)) + '%';
    }
    const danger = A.phase === 'play' && A.holder === 0 && t < 3;
    $('bomb-card').classList.toggle('danger', danger);
    stage.classList.toggle('danger', danger);
    const info = passInfo();
    const changed = info.target !== A.passTarget || info.ready !== A.ready;
    A.passTarget = info.target;
    A.ready = info.ready;
    const canPass = info.ready;
    $('arena-pass').disabled = !canPass;
    $('arena-pass-side').disabled = !canPass;
    $('arena-pass').classList.toggle('ready', canPass);
    $('arena-pass-side').classList.toggle('ready', canPass);
    const sideText = canPass && info.target ? `💣 Передать: ${info.target.name}` : '💣 Передать бомбу';
    if ($('arena-pass-side').textContent !== sideText) $('arena-pass-side').textContent = sideText;
    if (changed && A.phase === 'play' && A.holder === 0) updateTip();
  }

  function updateTip() {
    if (A.phase === 'countdown') {
      $('arena-tip').textContent = 'Приготовься! Бомба появится у одного из игроков.';
      return;
    }
    if (A.phase === 'boom' || A.phase === 'result') {
      $('arena-tip').textContent = 'Бум! Раунд закончен.';
      return;
    }
    if (A.holder === 0) {
      $('arena-tip').textContent = (A.ready && A.passTarget)
        ? `${A.passTarget.name} рядом — жми «Передать»!`
        : 'Ты держишь бомбу! Подбеги к игроку и нажми «Передать».';
    } else if (A.holder > 0) {
      $('arena-tip').textContent = `Бомба у ${A.chars[A.holder].name}. Беги и не подпускай его!`;
    }
  }

  function botTargetBlocked(o) {
    if (!o) return true;
    if (o.idx === 0 && A.playerPassBlock > 0) return true;
    if (A.noPassBack.idx === o.idx && A.noPassBack.t > 0) return true;
    return false;
  }

  function nearestOther(ch, forBot) {
    let best = null, bd = Infinity;
    for (const o of A.chars) {
      if (o === ch || o.dead) continue;
      if (forBot && botTargetBlocked(o)) continue;
      const d = dist2d(ch, o);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function tryPass(fromIdx, toIdx) {
    if (!A.active || A.phase !== 'play' || A.passCd > 0) return false;
    if (A.holder !== fromIdx) return false;
    const from = A.chars[fromIdx];
    if (!from || from.dead) return false;
    let target = toIdx !== undefined && toIdx !== null ? A.chars[toIdx] : nearestOther(from, false);
    if (!target || target.dead) return false;
    // боты не возвращают бомбу игроку в течение PASS_BACK_BLOCK после его паса,
    // и не отдают её обратно тому, от кого только что получили, — ищут других
    if (fromIdx !== 0 && botTargetBlocked(target)) {
      target = nearestOther(from, true);
      if (!target || target.dead) return false;
    }
    const targetDist = dist2d(from, target);
    const inRange = targetDist <= PASS_RANGE
      || (fromIdx === 0 && targetDist <= PASS_GRACE_RANGE && A.passLinger > 0);
    if (!inRange) {
      if (fromIdx === 0) {
        const now = performance.now();
        if (now - A.lastNoTarget > 1200) {
          A.lastNoTarget = now;
          showToast('Слишком далеко! Подбеги к игроку.', 'bad');
        }
      }
      return false;
    }
    A.holder = target.idx;
    A.passCd = 0.36;
    A.passLinger = 0;
    if (fromIdx === 0) A.playerPassBlock = PASS_BACK_BLOCK;
    A.noPassBack = { idx: fromIdx, t: PASS_BACK_BLOCK };
    A.bombFly = { fromX: from.x, fromZ: from.z, t: 0 };
    if (!target.isPlayer) target.passTimer = 0.55 + Math.random() * 0.8;
    if (fromIdx === 0) showToast(`Передал бомбу: ${target.name}!`, 'good');
    if (target.idx === 0) showToast('Бомба у тебя! Скорее передай!', 'bad');
    updateHud(true);
    updatePlayersList();
    updateTip();
    return true;
  }

  function moveChar(ch, dx, dz, speed, dt) {
    let len = Math.hypot(dx, dz);
    if (len < 0.0001) {
      ch.move = Math.max(0, ch.move - dt * 5);
      return;
    }
    dx /= len; dz /= len;
    let ax = 0, az = 0;
    for (const o of OBSTACLES) {
      const ox = ch.x - o.x, oz = ch.z - o.z;
      const d = Math.hypot(ox, oz);
      const min = o.r + 0.95;
      if (d < min + 2.0 && d > 0.001) {
        const k = (min + 2.0 - d) / (min + 2.0);
        ax += ox / d * k * 2.1;
        az += oz / d * k * 2.1;
      }
    }
    const r = Math.hypot(ch.x, ch.z);
    if (r > 14.2) {
      const k = Math.min(1, (r - 14.2) / 2.0);
      ax += -ch.x / r * k * 2.4;
      az += -ch.z / r * k * 2.4;
    }
    let mx = dx + ax, mz = dz + az;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    ch.x += mx * speed * dt;
    ch.z += mz * speed * dt;
    const nr = Math.hypot(ch.x, ch.z);
    if (nr > BOUNDARY) {
      ch.x = ch.x / nr * BOUNDARY;
      ch.z = ch.z / nr * BOUNDARY;
    }
    for (const o of OBSTACLES) {
      const ox = ch.x - o.x, oz = ch.z - o.z;
      const d = Math.hypot(ox, oz), min = o.r + 0.5;
      if (d < min && d > 0.001) {
        ch.x = o.x + ox / d * min;
        ch.z = o.z + oz / d * min;
      }
    }
    ch.yaw = lerpAngle(ch.yaw, Math.atan2(mx, mz), 1 - Math.exp(-14 * dt));
    ch.walkT += dt * (1 + speed * 0.08);
    ch.move = Math.min(1, ch.move + dt * 8);
  }

  function updatePlayer(dt) {
    const p = A.chars[0];
    if (!p || p.dead || A.phase !== 'play') return;
    let ix = joy.vec().x, iy = joy.vec().y;
    if (A.keys.has('KeyW') || A.keys.has('ArrowUp')) iy += 1;
    if (A.keys.has('KeyS') || A.keys.has('ArrowDown')) iy -= 1;
    if (A.keys.has('KeyA') || A.keys.has('ArrowLeft')) ix -= 1;
    if (A.keys.has('KeyD') || A.keys.has('ArrowRight')) ix += 1;
    const len = Math.hypot(ix, iy);
    if (len < 0.02) { p.move = Math.max(0, p.move - dt * 5); return; }
    const mag = Math.min(1, len);
    ix /= len; iy /= len;
    const yaw = ren.cam.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const speedMul = A.holder === 0 ? SPEED_BOOST : 1;
    moveChar(p, fx * iy + rx * ix, fz * iy + rz * ix, p.speed * mag * speedMul, dt);
  }

  function updateBots(dt) {
    if (A.phase !== 'play') return;
    for (const b of A.chars) {
      if (b.isPlayer || b.dead) continue;
      const holder = A.holder >= 0 ? A.chars[A.holder] : null;
      if (!holder) continue;
      b.passTimer = Math.max(0, b.passTimer - dt);
      if (b === holder) {
        const target = nearestOther(b, true);
        if (!target) {
          // передать некому (игроку временно нельзя) — убегаем и пережидаем
          const threat = A.chars.find(c => c !== b && !c.dead);
          if (threat) {
            let dx = b.x - threat.x, dz = b.z - threat.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.01) { dx = Math.cos(b.idx * 1.7); dz = Math.sin(b.idx * 1.7); }
            else { dx /= d; dz /= d; }
            moveChar(b, dx, dz, b.speed * (A.fuse < 3 ? 1.08 : 1) * SPEED_BOOST, dt);
          }
          continue;
        }
        const dx = target.x - b.x, dz = target.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d <= PASS_RANGE * 0.92 && b.passTimer <= 0) {
          if (tryPass(b.idx, target.idx)) continue;
        }
        moveChar(b, dx, dz, b.speed * (A.fuse < 3 ? 1.08 : 1) * SPEED_BOOST, dt);
      } else {
        let dx = b.x - holder.x, dz = b.z - holder.z;
        const d = Math.hypot(dx, dz) || 1;
        const tx = -dz / d, tz = dx / d;
        const sign = b.idx % 2 ? 1 : -1;
        dx = dx / d + tx * sign * 0.62;
        dz = dz / d + tz * sign * 0.62;
        // когда бомба у игрока, убегающие боты чуть медленнее — их легче догнать и передать бомбу
        const fleeMul = holder.isPlayer ? (A.fuse < 3 ? 0.86 : 0.82) : (A.fuse < 3 ? 1.06 : 0.94);
        moveChar(b, dx, dz, b.speed * fleeMul, dt);
      }
    }
  }

  function separateChars() {
    for (let i = 0; i < A.chars.length; i++) {
      for (let j = i + 1; j < A.chars.length; j++) {
        const a = A.chars[i], b = A.chars[j];
        if (a.dead || b.dead) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.95 && d > 0.001) {
          const push = (0.95 - d) / 2;
          dx /= d; dz /= d;
          a.x -= dx * push; a.z -= dz * push;
          b.x += dx * push; b.z += dz * push;
        }
      }
    }
  }

  function spawnExplosion(x, z) {
    const colors = ['#f97316', '#facc15', '#ef4444', '#111827', '#fde68a', '#fb923c'];
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 7;
      A.particles.push({
        x, y: 1 + Math.random() * 1.6, z,
        vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 7, vz: Math.sin(a) * sp,
        s: 0.12 + Math.random() * 0.36, color: colors[Math.floor(Math.random() * colors.length)],
        life: 0.9 + Math.random() * 1.1, maxLife: 2.0
      });
    }
    for (let i = 0; i < 14; i++) {
      A.particles.push({
        x: x + (Math.random() - 0.5) * 2, y: 0.5 + Math.random(), z: z + (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 2, vy: 0.4 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 2,
        s: 0.35 + Math.random() * 0.55, color: '#4b5563',
        life: 1.2 + Math.random() * 0.8, maxLife: 2.0
      });
    }
    A.rings.push({ x, z, r: 0.6, max: 7, t: 0 });
  }

  function spawnConfetti(x, z) {
    const colors = ['#facc15', '#f472b6', '#22d3ee', '#a3e635', '#fb923c', '#fff'];
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4.5;
      A.particles.push({
        x, y: 2.2 + Math.random() * 0.8, z,
        vx: Math.cos(a) * sp, vy: 4 + Math.random() * 5, vz: Math.sin(a) * sp,
        s: 0.1 + Math.random() * 0.18, color: colors[Math.floor(Math.random() * colors.length)],
        life: 1.4 + Math.random() * 1.0, maxLife: 2.4
      });
    }
  }

  function explode() {
    if (A.phase !== 'play' || A.rewarded) return;
    A.rewarded = true;
    A.phase = 'boom';
    A.boomT = 1.55;
    const loser = A.chars[A.holder];
    if (!loser) return;
    loser.dead = true;
    A.shake = 0.9;
    spawnExplosion(loser.x, loser.z);
    flashEl.classList.remove('on');
    void flashEl.offsetWidth;
    flashEl.classList.add('on');
    setTimeout(() => flashEl.classList.remove('on'), 480);
    stage.classList.remove('danger');
    $('bomb-card').classList.remove('danger');
    A.passTarget = null;
    A.ready = false;
    A.passLinger = 0;
    A.playerPassBlock = 0;
    $('arena-pass').disabled = true;
    $('arena-pass-side').disabled = true;
    $('arena-pass').classList.remove('ready');
    $('arena-pass-side').classList.remove('ready');
    $('arena-pass-side').textContent = '💣 Передать бомбу';
    const won = !loser.isPlayer;
    A.lastResult = { won, loserName: loser.name };
    if (won) {
      Core.addFantiki(200);
      Core.addKnopki(5);
      Core.data.wins++;
      spawnConfetti(A.chars[0].x, A.chars[0].z);
    } else {
      Core.addKnopki(1);
    }
    Core.data.rounds++;
    Core.save();
    updatePlayersList();
    updateTip();
    $('arena-tip').textContent = won ? 'Победа! Бомба взорвалась не у тебя.' : 'Бомба взорвалась у тебя!';
  }

  function showResult() {
    if (A.phase === 'result') return;
    A.phase = 'result';
    const r = A.lastResult || { won: false, loserName: '?' };
    const unlocked = Core.data.unlockedCamp;
    const progress = unlocked
      ? 'Хамкелекон уже открыт — Огонёк ждёт!'
      : `До Хамкелекона: ${Core.data.knopki}/${CAMP_PRICE} 🔘`;
    if (r.won) {
      Core.showOverlay({
        icon: '🎉',
        title: 'Победа!',
        text: `Бомба взорвалась у ${r.loserName}, а ты выжил!\n\n+200 🍬 фантиков\n+5 🔘 кнопок\n\n${progress}`,
        actions: [
          { label: '🔁 Ещё раунд', className: 'big', onClick: () => startRound() },
          { label: '🗺 Сменить локацию', className: 'ghost', onClick: () => Core.go('hub') },
          ...(unlocked ? [{ label: '🔥 В Хамкелекон', onClick: () => Core.go('camp') }] : [])
        ]
      });
    } else {
      Core.showOverlay({
        icon: '💥',
        title: 'Бомба взорвалась!',
        text: `Ты держал бомбу, когда она взорвалась. В следующий раз передавай быстрее!\n\n+1 🔘 кнопка за участие\n\n${progress}`,
        actions: [
          { label: '🔁 Ещё раунд', className: 'big', onClick: () => startRound() },
          { label: '🗺 Сменить локацию', className: 'ghost', onClick: () => Core.go('hub') },
          ...(unlocked ? [{ label: '🔥 В Хамкелекон', onClick: () => Core.go('camp') }] : [])
        ]
      });
    }
  }

  function updateParticles(dt) {
    for (let i = A.particles.length - 1; i >= 0; i--) {
      const p = A.particles[i];
      p.life -= dt;
      if (p.life <= 0) { A.particles.splice(i, 1); continue; }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.1) {
        p.y = 0.1;
        p.vy *= -0.32;
        p.vx *= 0.78;
        p.vz *= 0.78;
      }
    }
    for (let i = A.rings.length - 1; i >= 0; i--) {
      const r = A.rings[i];
      r.t += dt;
      r.r = 0.6 + r.max * (r.t / 0.75);
      if (r.t > 0.75) A.rings.splice(i, 1);
    }
  }

  function updateCamera(dt) {
    const p = A.chars[0];
    if (!p) return;
    const tx = p.x, tz = p.z;
    const k = 1 - Math.exp(-9 * dt);
    A.camTarget[0] += (tx - A.camTarget[0]) * k;
    A.camTarget[1] += (1.15 - A.camTarget[1]) * k;
    A.camTarget[2] += (tz - A.camTarget[2]) * k;
    orbit.update(A.camTarget);
    if (A.shake > 0) {
      A.shake = Math.max(0, A.shake - dt * 2.4);
      const s = A.shake * 0.34;
      ren.cam.x += (Math.random() - 0.5) * s;
      ren.cam.y += (Math.random() - 0.5) * s;
      ren.cam.z += (Math.random() - 0.5) * s;
    }
  }

  function update(dt) {
    if (A.passCd > 0) A.passCd = Math.max(0, A.passCd - dt);
    if (A.passLinger > 0) A.passLinger = Math.max(0, A.passLinger - dt);
    if (A.playerPassBlock > 0) A.playerPassBlock = Math.max(0, A.playerPassBlock - dt);
    if (A.noPassBack.t > 0) A.noPassBack.t = Math.max(0, A.noPassBack.t - dt);
    if (A.bombFly) {
      A.bombFly.t += dt / 0.28;
      if (A.bombFly.t >= 1) A.bombFly = null;
    }
    if (A.goFx > 0) {
      A.goFx -= dt;
      if (A.goFx <= 0) countdownEl.className = 'countdown';
    }

    if (A.phase === 'countdown') {
      A.countdown -= dt;
      const n = Math.ceil(A.countdown);
      if (n > 0 && n !== A.countShown) {
        A.countShown = n;
        countdownEl.textContent = n;
        countdownEl.className = 'countdown on';
      }
      if (A.countdown <= 0) startPlay();
    } else if (A.phase === 'play') {
      A.fuse -= dt;
      if (A.fuse <= 0) {
        A.fuse = 0;
        updateHud(true);
        explode();
      } else {
        updatePlayer(dt);
        updateBots(dt);
        separateChars();
        updateHud(false);
        updateParticles(dt);
        updateCamera(dt);
      }
    } else if (A.phase === 'boom') {
      A.boomT -= dt;
      updateParticles(dt);
      updateCamera(dt);
      if (A.boomT <= 0) showResult();
    } else if (A.phase === 'result') {
      updateParticles(dt);
      updateCamera(dt);
    } else {
      updateCamera(dt);
    }
  }

  function drawTree(x, z, th, scale = 1) {
    ren.shadow(x, z, 1.5 * scale);
    ren.box({ p: [x, 1.5 * scale, z], s: [0.55 * scale, 3.0 * scale, 0.55 * scale], color: th.tree });
    ren.box({ p: [x, 3.55 * scale, z], s: [2.5 * scale, 1.9 * scale, 2.5 * scale], color: th.treeTop });
    ren.box({ p: [x, 4.75 * scale, z], s: [1.55 * scale, 1.35 * scale, 1.55 * scale], color: th.treeTop });
  }

  function drawDecor(th, t) {
    const trees = [
      [-21, -8, 1.05], [-16, -18, 0.9], [18, -16, 1.0], [22, -4, 0.92],
      [19, 12, 1.0], [-20, 14, 0.95], [-9, -22, 0.88], [8, 23, 0.9]
    ];
    for (const [x, z, s] of trees) drawTree(x, z, th, s);
    if (th.decor === 'meadow') {
      const flowers = [[-12, 4, '#f472b6'], [-14, -2, '#facc15'], [13, 5, '#a78bfa'], [15, -4, '#fb7185'], [-4, 14, '#fef08a']];
      for (const [x, z, c] of flowers) {
        ren.box({ p: [x, 0.35, z], s: [0.12, 0.7, 0.12], color: '#15803d' });
        ren.box({ p: [x, 0.78, z], s: [0.38, 0.38, 0.38], color: c });
      }
    } else if (th.decor === 'snow') {
      for (const [x, z] of [[-13, 6], [14, 7], [-6, -15], [12, -13]]) {
        ren.box({ p: [x, 0.55, z], s: [1.4, 1.1, 1.4], color: '#f8fafc' });
        ren.box({ p: [x, 1.5, z], s: [0.9, 0.9, 0.9], color: '#f8fafc' });
        ren.box({ p: [x, 2.15, z], s: [0.35, 0.35, 0.35], color: '#f97316' });
      }
    } else {
      for (const [x, z, c] of [[-13, 4, '#22d3ee'], [14, 6, '#f472b6'], [-10, -14, '#a3e635'], [12, -14, '#facc15']]) {
        ren.box({ p: [x, 1.8, z], s: [0.35, 3.6, 0.35], color: '#1e293b' });
        ren.box({ p: [x, 3.8, z], s: [0.7, 0.7, 0.7], color: c });
        ren.ring(x, z, 1.4, c, 2, 0.12);
      }
    }
    // фонари у арены
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 18.6, z = Math.sin(a) * 18.6;
      ren.box({ p: [x, 1.65, z], s: [0.2, 3.3, 0.2], color: '#334155' });
      ren.box({ p: [x, 3.45, z], s: [0.55, 0.55, 0.55], color: '#fde68a' });
      const glow = 0.5 + 0.5 * Math.sin(t * 2 + i);
      ren.box({ p: [x, 3.45, z], s: [0.9 + glow * 0.2, 0.9 + glow * 0.2, 0.9 + glow * 0.2], color: '#fef3c7', alpha: 0.12 });
    }
  }

  function drawArena(th) {
    ren.ground({ y: 0, size: 90, color: th.grass, grid: 5, gridColor: th.grid });
    ren.box({ p: [0, 0.04, 0], s: [35, 0.08, 35], color: th.floor, bias: 120 });
    ren.ring(0, 0, 16.0, th.accent, 3, 0.12);
    ren.ring(0, 0, 10.4, 'rgba(255,255,255,.18)', 2, 0.11);
    ren.ring(0, 0, 5.3, 'rgba(255,255,255,.16)', 2, 0.11);
    // забор
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2;
      ren.box({
        p: [Math.cos(a) * 17.25, 0.78, Math.sin(a) * 17.25],
        s: [0.22, 1.56, 0.22], color: th.fencePost
      });
    }
    ren.ring(0, 0, 17.25, th.fence, 3, 0.5);
    ren.ring(0, 0, 17.25, th.fence, 3, 1.08);
    ren.ring(0, 0, 17.25, th.fence, 2, 1.5);
  }

  function drawObstacles(th) {
    for (const o of OBSTACLES) {
      ren.shadow(o.x, o.z, 1.55);
      const crate = th.decor === 'snow' ? '#93c5fd' : (th.decor === 'city' ? '#7c2d12' : '#b45309');
      const edge = th.decor === 'snow' ? '#e0f2fe' : (th.decor === 'city' ? '#f59e0b' : '#78350f');
      ren.box({ p: [o.x, 0.85, o.z], s: [1.75, 1.7, 1.75], color: crate, ry: 0.1 * o.kind });
      ren.boxOutline([o.x, 0.85, o.z], [1.78, 1.73, 1.78], edge, 2);
      ren.box({ p: [o.x, 1.35, o.z], s: [1.82, 0.18, 1.82], color: edge, ry: 0.1 * o.kind });
      ren.box({ p: [o.x, 0.52, o.z], s: [1.82, 0.15, 1.82], color: edge, ry: 0.1 * o.kind });
    }
  }

  function drawBomb(x, y, z, t) {
    const blink = Math.sin(t * 16) > 0;
    ren.box({ p: [x, y, z], s: [0.62, 0.62, 0.62], color: '#111827', bias: -1.5 });
    ren.box({ p: [x, y + 0.4, z], s: [0.2, 0.24, 0.2], color: '#374151', bias: -1.5 });
    ren.box({ p: [x - 0.2, y + 0.02, z + 0.33], s: [0.13, 0.13, 0.06], color: blink ? '#ef4444' : '#7f1d1d', bias: -2 });
    ren.box({ p: [x + 0.17, y + 0.72, z], s: [0.12, 0.12, 0.12], color: '#fde047', bias: -2 });
    ren.line([x, y + 0.48, z], [x + 0.19, y + 0.78, z], '#f59e0b', 3);
    ren.label(fmt1(Math.max(0, A.fuse)), [x, y + 1.0, z], {
      size: 14, color: '#fff', stroke: 'rgba(127,29,29,.95)'
    });
  }

  function drawChars(th, t) {
    for (const ch of A.chars) {
      if (ch.dead) {
        ren.box({ p: [ch.x, 0.22, ch.z], s: [1.35, 0.45, 0.9], color: '#374151', ry: ch.yaw, bias: -1 });
        ren.box({ p: [ch.x + 0.2, 0.5, ch.z], s: [0.5, 0.5, 0.5], color: '#1f2937', ry: ch.yaw, bias: -1 });
        continue;
      }
      ren.shadow(ch.x, ch.z, 0.82);
      if (ch.isPlayer) ren.ring(ch.x, ch.z, 1.0, 'rgba(250,204,21,.9)', 3, 0.08);
      if (ch.idx === A.holder && A.phase === 'play') {
        ren.ring(ch.x, ch.z, 1.25, 'rgba(239,68,68,.85)', 4, 0.09);
      }
      if (A.phase === 'play' && A.ready && A.passTarget && ch.idx === A.passTarget.idx) {
        ren.ring(ch.x, ch.z, 1.34 + Math.sin(t * 9) * 0.1, 'rgba(74,222,128,.95)', 4, 0.1);
      }
      Char3D.draw(ren, {
        x: ch.x, y: 0, z: ch.z, yaw: ch.yaw, scale: 1,
        walkT: ch.walkT, move: ch.move, colors: ch.colors, pose: 'walk'
      });
      ren.label(ch.isPlayer ? 'Ты' : ch.name, [ch.x, 2.42, ch.z], {
        size: 12, color: ch.isPlayer ? '#fde047' : '#fff', stroke: 'rgba(15,23,42,.8)'
      });
    }
  }

  function drawParticles() {
    for (const p of A.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ren.box({ p: [p.x, p.y, p.z], s: [p.s, p.s, p.s], color: p.color, alpha: a, bias: -3 });
    }
    for (const r of A.rings) {
      const a = clamp(1 - r.t / 0.75, 0, 1);
      ren.ring(r.x, r.z, r.r, `rgba(251,146,60,${a * 0.9})`, 5, 0.16);
    }
  }

  function render(t) {
    if (!A.chars.length) return;
    const th = theme();
    ren.begin({
      skyTop: th.skyTop, skyBottom: th.skyBottom, fog: th.fog,
      fogNear: 40, fogFar: 125, amb: th.amb, sunI: th.sunI
    });
    drawDecor(th, t);
    drawArena(th);
    drawObstacles(th);
    drawChars(th, t);
    if (A.holder >= 0 && A.phase !== 'boom' && A.phase !== 'result') {
      const h = A.chars[A.holder];
      if (h && !h.dead) {
        if (A.bombFly) {
          const u = clamp(A.bombFly.t, 0, 1);
          const x = A.bombFly.fromX + (h.x - A.bombFly.fromX) * u;
          const z = A.bombFly.fromZ + (h.z - A.bombFly.fromZ) * u;
          drawBomb(x, 2.2 + Math.sin(u * Math.PI) * 1.2, z, t);
        } else {
          drawBomb(h.x, 2.3, h.z, t);
        }
      }
    }
    drawParticles();
    ren.end();
  }

  function loop(now) {
    if (!A.active) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - A.last) / 1000 || 0.016));
    A.last = now;
    update(dt);
    render(now / 1000);
    A.raf = requestAnimationFrame(loop);
  }

  function enter() {
    A.active = true;
    A.last = performance.now();
    A.keys.clear();
    joy.reset();
    orbit.yaw = 0;
    orbit.pitch = 0.52;
    orbit.dist = 11;
    $('arena-loc-name').textContent = theme().name;
    startRound();
    A.raf = requestAnimationFrame(loop);
  }

  function leave() {
    A.active = false;
    if (A.raf) cancelAnimationFrame(A.raf);
    A.raf = null;
    A.keys.clear();
    joy.reset();
    Core.hideOverlay();
  }

  /* ---------- ввод ---------- */
  window.addEventListener('keydown', e => {
    if (Core.current !== 'arena' || Core.overlayOpen()) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    A.keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) tryPass(0);
  });
  window.addEventListener('keyup', e => { A.keys.delete(e.code); });
  window.addEventListener('blur', () => { A.keys.clear(); joy.reset(); });

  canvas.addEventListener('pointerup', e => {
    if (!A.active || A.phase !== 'play' || Core.overlayOpen()) return;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch && (joy.active() || joy.wasCamera())) return;
    if (isTouch ? !joy.wasDrag(e) : !orbit.wasDrag()) tryPass(0);
  });

  function bindPassButton(id) {
    const btn = $(id);
    if (!btn) return;
    // срабатывает сразу по нажатию, а не по click: на телефоне click может не прийти,
    // если второй палец в этот момент держит джойстик на поле
    btn.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (btn.disabled) return;
      e.preventDefault();
      tryPass(0);
    });
    btn.addEventListener('click', () => tryPass(0));
  }
  bindPassButton('arena-pass');
  bindPassButton('arena-pass-side');
  $('arena-restart').addEventListener('click', () => {
    if (A.active) startRound();
  });

  Core.hook('arena', { enter, leave });

  window.Bomba = window.Bomba || {};
  window.Bomba.Arena = {
    enter, leave, startRound,
    get state() { return A; },
    debug: {
      skipCountdown() { if (A.phase === 'countdown') startPlay(); },
      setHolder(i) { A.holder = i; updateHud(true); updatePlayersList(); updateTip(); },
      setFuse(v) { A.fuse = v; },
      explode() { if (A.phase === 'play') { A.fuse = 0; explode(); } },
      teleportPlayer(x, z) { const p = A.chars[0]; if (p) { p.x = x; p.z = z; A.camTarget = [x, 1.15, z]; } }
    }
  };
  window.Bomba.Core = Core;
  window.Bomba.THEMES = THEMES;
  window.Bomba.ARENA_LOCATIONS = ARENA_LOCATIONS;
  return window.Bomba.Arena;
})();
