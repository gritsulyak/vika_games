/* stairs.js — «Лестницы 3D»: выбери кнопку, залезь на лестницу, пройди полосу с зомби. */
(() => {
  const GOAL = 300;
  const LANES = [-3, 0, 3];
  const LADDERS = [
    { x: -9, h: 1, name: 'Катушка: быстрый бег', mode: 'speed' },
    { x: 0, h: 2, name: 'Катушка: бег и высокий прыжок', mode: 'mid' },
    { x: 9, h: 3, name: 'Ковёр-самолёт', mode: 'fly' }
  ];
  const MODES = {
    speed: { run: 18, jump: 11.5 },
    mid: { run: 21, jump: 13.5 },
    fly: { run: 15 }
  };
  const BTN_COUNT = 10;

  const cv = $('stairs-canvas');
  const ren = new Engine.Renderer(cv);
  ren.cam.yaw = 0;
  ren.cam.pitch = 0.3;
  const orbit = Engine.orbitControl(cv, ren.cam, { dragButton: 0, dist: 17, minDist: 8, maxDist: 30 });

  let stage = 1, lives = 3, mode = null;
  let px = 0, py = 0, vy = 0, onGround = true, jumpReq = false, holdUp = false, invT = 0;
  let lane = 1, runZ = 0;
  let zombies = [], nextSpawn = 0, chaseT = 0, buttons = [], climb = null;
  let active = false, raf = null, lastT = null;

  const clouds = [];
  for (let i = 0; i < 10; i++) clouds.push({ x: (Math.random() - 0.5) * 90, y: 13 + Math.random() * 8, z: Math.random() * (GOAL + 60), s: 4 + Math.random() * 6 });

  function resetAll() {
    stage = 1;
    lives = 3;
    mode = null;
    px = 0; py = 0; vy = 0;
    lane = 1;
    runZ = 0;
    zombies = [];
    buttons = [];
    for (let i = 0; i < BTN_COUNT; i++) {
      buttons.push({ i, x: -13.5 + i * 3, gone: false, evil: false });
    }
    const evil = rnd(BTN_COUNT);
    buttons.forEach(b => { b.evil = b.i === evil; });
    climb = null;
    hideOverlay();
  }

  function startRun(m) {
    mode = m;
    stage = 3;
    lives = 3;
    px = 0; py = 0; vy = 0;
    lane = 1;
    onGround = true;
    jumpReq = false;
    invT = 0;
    zombies = [];
    nextSpawn = 30;
    chaseT = 2.5;
  }

  function lose(text) {
    stage = 4;
    showOverlay('Ты проиграл 😢', text, 'Ещё раз', resetAll);
  }

  function win() {
    stage = 5;
    Core.addCoins(2000);
    Core.data.stairsWins++;
    Core.save();
    showOverlay('Победа! 🎉', 'Ты прошёл всю полосу! Получено 2000 🪙 — их можно тратить в других играх.', 'Играть снова', resetAll);
  }

  function toCanvas(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
  }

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

  function handleClick(e) {
    const p = toCanvas(e);
    const { o, d } = ren.cam.ray(p.x, p.y);
    if (stage === 1) {
      for (const b of buttons) {
        if (b.gone) continue;
        if (rayBox(o, d, [b.x - 1, 0, -1], [b.x + 1, 1.3, 1]) !== null) {
          if (!b.evil) stage = 2;
          else { b.gone = true; lose('Злая кнопка исчезла — ты проиграл!'); }
          return;
        }
      }
    } else if (stage === 2) {
      for (const L of LADDERS) {
        const H = L.h * 2;
        if (rayBox(o, d, [L.x - 1.4, 0, -1.2], [L.x + 1.4, H + 1, 1.2]) !== null) {
          if (!climb) climb = { L, t: 0 };
          return;
        }
      }
    }
  }

  // ---- touch controls (overlaid on canvas) ----
  const touchEl = $('stairs-touch');
  const jumpBtn = $('stairs-jump');
  const jumpLabel = $('stairs-jump-label');
  const jumpHeld = new Map(); // pointerId -> button|null
  function startJump(pointerId, btn) {
    jumpHeld.set(pointerId, btn || null);
    jumpReq = true;
    holdUp = true;
    if (btn) btn.classList.add('pressed');
  }
  function endJump(pointerId) {
    if (!jumpHeld.has(pointerId)) return;
    const btn = jumpHeld.get(pointerId);
    jumpHeld.delete(pointerId);
    if (btn) btn.classList.remove('pressed');
    if (!jumpHeld.size) holdUp = false;
  }
  const laneSwipes = new Map(); // pointerId -> {lastX, lastY}
  function clearJumps() {
    for (const btn of jumpHeld.values()) if (btn) btn.classList.remove('pressed');
    jumpHeld.clear();
    laneSwipes.clear();
    holdUp = false;
  }
  if (jumpBtn) {
    jumpBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!active || stage !== 3) return;
      try { jumpBtn.setPointerCapture(e.pointerId); } catch (_) {}
      startJump(e.pointerId, jumpBtn);
    });
    jumpBtn.addEventListener('contextmenu', e => e.preventDefault());
    jumpBtn.addEventListener('lostpointercapture', e => endJump(e.pointerId));
  }
  function endPointer(e) {
    endJump(e.pointerId);
    laneSwipes.delete(e.pointerId);
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('blur', clearJumps);

  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  window.addEventListener('keydown', e => {
    if (!active) return;
    if (JUMP_KEYS.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) jumpReq = true;
      holdUp = true;
    }
    if (stage === 3) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); lane = Math.max(0, lane - 1); }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); lane = Math.min(2, lane + 1); }
    }
  });
  window.addEventListener('keyup', e => {
    if (JUMP_KEYS.includes(e.code)) holdUp = false;
  });
  cv.addEventListener('pointerdown', e => {
    if (!active || stage !== 3) return;
    startJump(e.pointerId, null);
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      laneSwipes.set(e.pointerId, { lastX: e.clientX, lastY: e.clientY });
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!active || stage !== 3) return;
    const sw = laneSwipes.get(e.pointerId);
    if (!sw) return;
    const dx = e.clientX - sw.lastX, dy = e.clientY - sw.lastY;
    if (Math.abs(dx) >= 26 && Math.abs(dx) > Math.abs(dy)) {
      lane = Math.max(0, Math.min(2, lane + Math.sign(dx)));
      sw.lastX = e.clientX; sw.lastY = e.clientY;
    }
  });
  cv.addEventListener('pointerup', e => {
    if (!active) return;
    if (stage < 3 && !orbit.wasDrag()) handleClick(e);
  });

  function update(dt) {
    const M = MODES[mode];
    // forward run
    runZ += M.run * dt;

    // lane x
    const tx = LANES[lane];
    const dx = tx - px;
    px += Math.sign(dx) * Math.min(Math.abs(dx), 14 * dt);

    if (mode === 'fly') {
      vy += (holdUp ? 26 : -18) * dt;
      vy = Math.max(-8, Math.min(8, vy));
      py += vy * dt;
      if (py < 0) { py = 0; vy = 0; }
      if (py > 9) { py = 9; vy = 0; }
    } else {
      if (jumpReq && onGround) { vy = M.jump; onGround = false; }
      vy -= 26 * dt;
      py += vy * dt;
      if (py <= 0) { py = 0; vy = 0; onGround = true; }
    }
    jumpReq = false;

    while (nextSpawn < runZ + 70) {
      const l = rnd(3);
      zombies.push({ z: nextSpawn, x: LANES[l], chase: false, walkT: Math.random() * 10 });
      nextSpawn += 20 + rnd(24);
    }

    chaseT -= dt;
    if (chaseT <= 0) {
      zombies.push({ z: runZ - 18, x: px, chase: true, walkT: 0 });
      chaseT = 2.4;
    }
    const prog = runZ / GOAL;
    for (const z of zombies) {
      z.walkT += dt;
      if (z.chase) z.z += (15 + 8 * prog) * dt;
    }

    invT = Math.max(0, invT - dt);
    for (const z of zombies) {
      if (invT <= 0 && Math.abs(z.z - runZ) < 1.15 && Math.abs(z.x - px) < 1.35 && py < 1.7) {
        z.dead = true;
        lives--;
        invT = 1.2;
        if (lives <= 0) { lose('Зомби догнали тебя!'); return; }
      }
    }
    zombies = zombies.filter(z => !z.dead && z.z > runZ - 40 && z.z < runZ + 250);

    if (runZ >= GOAL) win();
  }

  function drawScene12() {
    ren.begin({ skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe', fogNear: 60, fogFar: 200 });
    ren.ground({ y: 0, size: 200, color: '#4ade80' });
    if (stage === 1) {
      // platform
      ren.box({ p: [0, 0.1, 0], s: [34, 0.2, 8], color: '#94a3b8' });
      for (const b of buttons) {
        if (b.gone) continue;
        ren.box({ p: [b.x, 0.65, 0], s: [1.7, 0.9, 1.7], color: '#ef4444' });
        ren.box({ p: [b.x, 1.15, 0], s: [1.7, 0.12, 1.7], color: '#fca5a5' });
        if (b.evil) {
          for (const [sx, sz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
            ren.box({ p: [b.x + sx, 1.45, sz], s: [0.2, 0.55, 0.2], color: '#450a0a' });
          }
        }
      }
      ren.label('Выбери одну кнопку — только одна безопасная!', [0, 4.5, 0], { size: 15 });
      Char3D.draw(ren, { x: -19, y: 0, z: 2, yaw: Math.PI / 2, colors: Core.data.char, pose: 'stand' });
      ren.shadow(-19, 2, 0.75);
    } else {
      for (const L of LADDERS) {
        const H = L.h * 2;
        ren.box({ p: [L.x - 0.8, H / 2, 0], s: [0.3, H, 0.3], color: '#78350f' });
        ren.box({ p: [L.x + 0.8, H / 2, 0], s: [0.3, H, 0.3], color: '#78350f' });
        for (let y = 0.6; y < H; y += 0.9) {
          ren.box({ p: [L.x, y, 0], s: [1.9, 0.14, 0.22], color: '#92400e' });
        }
        ren.label(`${L.h}× твоего роста`, [L.x, H + 1.6, 0], { size: 12 });
        ren.label(L.name, [L.x, H + 0.8, 0], { size: 11 });
      }
      ren.label('Выбери лестницу — персонаж запрыгнет на неё!', [0, 9.5, 0], { size: 15 });
      // character: at start, or climbing
      let cx = -16, cy = 0;
      if (climb) {
        const t = climb.t;
        cx = -16 + (climb.L.x + 16) * t;
        cy = climb.L.h * 2 * t + Math.abs(Math.sin(t * Math.PI * climb.L.h * 3)) * 1.6;
      }
      Char3D.draw(ren, { x: cx, y: cy, z: 1.5, yaw: Math.PI / 2, colors: Core.data.char, pose: 'stand' });
      ren.shadow(cx, 1.5, 0.75);
    }
    ren.end();
  }

  function drawRun() {
    ren.begin({ skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe', fogNear: 80, fogFar: 260 });
    ren.ground({ y: 0, size: 300, color: '#4ade80' });
    // track
    ren.box({ p: [0, -0.14, GOAL / 2 - 10], s: [13, 0.3, GOAL + 90], color: '#a16207' });
    ren.line([-1.5, 0.05, -20], [-1.5, 0.05, GOAL + 10], 'rgba(255,255,255,0.5)', 2);
    ren.line([1.5, 0.05, -20], [1.5, 0.05, GOAL + 10], 'rgba(255,255,255,0.5)', 2);
    // rails
    ren.box({ p: [-7, 0.5, GOAL / 2 - 10], s: [0.4, 1, GOAL + 90], color: '#78350f' });
    ren.box({ p: [7, 0.5, GOAL / 2 - 10], s: [0.4, 1, GOAL + 90], color: '#78350f' });
    // clouds
    for (const c of clouds) {
      if (Math.abs(c.z - runZ) > 120) continue;
      ren.box({ p: [c.x, c.y, c.z], s: [c.s, c.s * 0.35, c.s * 0.7], color: '#ffffff' });
    }
    // finish gate
    if (GOAL - runZ < 140) {
      ren.box({ p: [-5, 3.5, GOAL], s: [1.2, 7, 1.2], color: '#dc2626' });
      ren.box({ p: [5, 3.5, GOAL], s: [1.2, 7, 1.2], color: '#dc2626' });
      ren.box({ p: [0, 6.6, GOAL], s: [11.2, 1.6, 0.8], color: '#facc15' });
      ren.label('ФИНИШ 🏁', [0, 8.2, GOAL], { size: 16 });
    }
    // zombies
    for (const z of zombies) {
      if (Math.abs(z.z - runZ) > 130) continue;
      Char3D.drawMob(ren, 'zombie', z.x, z.z, z.walkT, z.chase ? 0 : Math.PI);
      ren.shadow(z.x, z.z, 0.7);
    }
    // player
    const blink = invT > 0 && Math.floor(invT * 10) % 2 === 0;
    if (!blink) {
      if (mode === 'fly') {
        ren.box({ p: [px, py + 0.1, runZ], s: [1.8, 0.18, 1.4], color: '#b91c1c' });
        ren.box({ p: [px, py + 0.02, runZ], s: [1.9, 0.06, 1.5], color: '#facc15' });
        Char3D.draw(ren, { x: px, y: py + 0.2, z: runZ, yaw: 0, colors: Core.data.char, pose: 'stand' });
      } else {
        Char3D.draw(ren, { x: px, y: py, z: runZ, yaw: 0, walkT: runZ * 0.6, move: 1, colors: Core.data.char });
      }
      ren.shadow(px, runZ, 0.75);
    }
    // follow camera
    ren.cam.x = px;
    ren.cam.y = py + 4.6;
    ren.cam.z = runZ - 10;
    ren.cam.yaw = 0;
    ren.cam.pitch = 0.3;
    ren.end();
  }

  function draw() {
    if (stage === 3) drawRun();
    else drawScene12();
    updateHUD();
  }

  function updateHUD() {
    $('stairs-hearts').textContent = stage === 3 ? '❤'.repeat(Math.max(0, lives)) : '';
    const prog = Math.max(0, Math.min(1, runZ / GOAL));
    $('stairs-prog').style.width = (prog * 100) + '%';
    $('stairs-mode').textContent = stage === 3 && mode ? LADDERS.find(l => l.mode === mode).name : '';
    if (touchEl) touchEl.hidden = stage !== 3;
    if (jumpLabel) jumpLabel.textContent = mode === 'fly' ? 'Вверх' : 'Прыжок';
  }

  function frame(now) {
    if (!active) return;
    if (lastT === null) lastT = now;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (climb) {
      climb.t += dt / 1.1;
      if (climb.t >= 1) {
        const m = climb.L.mode;
        climb = null;
        startRun(m);
      }
    }
    if (stage === 3) {
      update(dt);
      drawRun();
    } else {
      orbit.update([0, 1, 0]);
      drawScene12();
    }
    updateHUD();
    raf = requestAnimationFrame(frame);
  }

  Core._stairs = {
    resetAll, startRun, win, lose,
    get stage() { return stage; }, set stage(v) { stage = v; },
    get mode() { return mode; }, set mode(v) { mode = v; },
    get runZ() { return runZ; }, set runZ(v) { runZ = v; },
    get py() { return py; }, set py(v) { py = v; },
    get vy() { return vy; }, set vy(v) { vy = v; },
    get onGround() { return onGround; }, set onGround(v) { onGround = v; },
    get jumpReq() { return jumpReq; }, set jumpReq(v) { jumpReq = v; },
    get holdUp() { return holdUp; }, set holdUp(v) { holdUp = v; },
    get lives() { return lives; }, set lives(v) { lives = v; },
    get zombies() { return zombies; }, set zombies(v) { zombies = v; },
    get invT() { return invT; }, set invT(v) { invT = v; },
    get lane() { return lane; }, set lane(v) { lane = v; },
    buttons() { return buttons; },
    LADDERS, GOAL,
    screenPosOf: (wx, wy, wz) => ren.cam.project([wx, wy, wz]),
    pressJump: () => { jumpReq = true; holdUp = true; },
    releaseJump: () => { holdUp = false; },
    moveLane: d => { lane = Math.max(0, Math.min(2, lane + d)); }
  };

  Core.hook('stairs', {
    enter() {
      active = true;
      resetAll();
      lastT = null;
      raf = requestAnimationFrame(frame);
    },
    leave() {
      active = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      clearJumps();
      if (touchEl) touchEl.hidden = true;
      hideOverlay();
    }
  });
})();