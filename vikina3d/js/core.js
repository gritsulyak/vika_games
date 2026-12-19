/* core.js — общий прогресс (монеты, персонаж, дома), переключение экранов, создание персонажа с 3D-превью. */
const STYLES = {
  roblox:   { name: 'Роблокс', shirt: '#e11d48', pants: '#1e3a8a', skin: '#ffd9a8', hair: '#1b1b1b' },
  craft:    { name: 'Майнкрафт', shirt: '#22d3ee', pants: '#3730a3', skin: '#d6a57a', hair: '#5b3a1a' },
  princess: { name: 'Принцесса', shirt: '#f472b6', pants: '#db2777', skin: '#ffe4c4', hair: '#facc15' },
  robot:    { name: 'Робот', shirt: '#94a3b8', pants: '#475569', skin: '#cbd5e1', hair: '#0f172a' },
  ninja:    { name: 'Ниндзя', shirt: '#111827', pants: '#111827', skin: '#f1c27d', hair: '#0b0b0b' },
  zombie:   { name: 'Зомби', shirt: '#4d7c0f', pants: '#365314', skin: '#a3e635', hair: '#1f2937' },
  hero:     { name: 'Супергерой', shirt: '#2563eb', pants: '#dc2626', skin: '#f1c27d', hair: '#fde047' }
};

const $ = id => document.getElementById(id);
const rnd = n => Math.floor(Math.random() * n);

/* Общий хелпер для экранных стрелок (d-pad): мышь + мультитач.
   Держит набор keys, пока палец на кнопке; корректно отпускает при
   pointerup/cancel/lostpointercapture и при потере фокуса. */
function bindDirectionPad(root, keys) {
  const held = new Map(); // pointerId -> { dir, btn }
  const release = e => {
    if (!e || e.pointerId === undefined) return;
    const h = held.get(e.pointerId);
    if (!h) return;
    held.delete(e.pointerId);
    let stillHeld = false;
    for (const q of held.values()) if (q.dir === h.dir) { stillHeld = true; break; }
    if (!stillHeld) keys.delete(h.dir);
    h.btn.classList.remove('pressed');
  };
  if (!root) return { clear() { keys.clear(); } };
  for (const btn of root.querySelectorAll('[data-dir]')) {
    const dir = btn.dataset.dir;
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      const prev = held.get(e.pointerId);
      if (prev) { prev.btn.classList.remove('pressed'); if (prev.dir !== dir) keys.delete(prev.dir); }
      held.set(e.pointerId, { dir, btn });
      keys.add(dir);
      btn.classList.add('pressed');
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  const clear = () => {
    for (const h of held.values()) h.btn.classList.remove('pressed');
    held.clear();
    keys.clear();
  };
  window.addEventListener('blur', clear);
  return { clear };
}

/* Виртуальный джойстик как в «Лабиринте»: веди пальцем по игровому полю —
   герой идёт в сторону движения пальца; короткий тап остаётся действием.
   Второй палец на поле не двигает героя (им вращают камеру в orbitControl). */
function bindTouchJoystick(canvas, opts = {}) {
  const stage = canvas.closest('.canvas-stage') || canvas.parentElement || canvas;
  const el = document.createElement('div');
  el.className = 'touch-stick';
  el.innerHTML = '<i></i>';
  stage.append(el);
  const knob = el.firstElementChild;
  const DEAD = opts.deadZone || 12;
  const FULL = opts.fullPull || 44;
  const TAP_SLOP = opts.tapSlop || 16;
  const touches = new Set();
  const st = {
    pointerId: null, active: false, camera: false,
    ox: 0, oy: 0, dx: 0, dy: 0, moved: 0,
    vx: 0, vy: 0, lastMoved: false
  };
  function updateKnob() {
    const maxOff = 46 * 0.62;
    const d = Math.hypot(st.dx, st.dy);
    let kx = st.dx, ky = st.dy;
    if (d > maxOff) { kx = st.dx / d * maxOff; ky = st.dy / d * maxOff; }
    knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
  }
  function setVec(dx, dy) {
    if (st.camera) { st.vx = 0; st.vy = 0; return; }
    const dist = Math.hypot(dx, dy);
    if (dist < DEAD) { st.vx = 0; st.vy = 0; return; }
    const mag = Math.min(1, (dist - DEAD) / Math.max(1, FULL - DEAD));
    st.vx = dx / dist * mag;
    st.vy = -dy / dist * mag; // вверх по экрану = вперёд
  }
  function showAt(e) {
    const r = stage.getBoundingClientRect();
    el.style.left = (e.clientX - r.left) + 'px';
    el.style.top = (e.clientY - r.top) + 'px';
    el.classList.add('on');
    updateKnob();
  }
  function pauseForCamera() {
    if (!st.active) return;
    st.camera = true; st.vx = 0; st.vy = 0;
  }
  function resumeAfterCamera() {
    if (!st.active) return;
    st.camera = false;
    // сбрасываем точку старта, чтобы герой не рванул после жеста камеры
    st.ox += st.dx; st.oy += st.dy; st.dx = 0; st.dy = 0; st.moved = 0;
    st.vx = 0; st.vy = 0;
    updateKnob();
  }
  function isTouchEvt(e) { return e && (e.pointerType === 'touch' || e.pointerType === 'pen'); }
  function end(e, cancelled) {
    if (st.pointerId === null || (e && e.pointerId !== st.pointerId)) return;
    st.active = false; st.pointerId = null; st.camera = false;
    st.vx = 0; st.vy = 0;
    st.lastMoved = !cancelled && st.moved >= TAP_SLOP;
    el.classList.remove('on');
  }
  canvas.addEventListener('pointerdown', e => {
    if (!isTouchEvt(e)) return;
    touches.add(e.pointerId);
    if (st.active) { // второй палец — это жест камеры (orbitControl)
      pauseForCamera();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }
    e.preventDefault();
    st.active = true; st.pointerId = e.pointerId; st.camera = false;
    st.ox = e.clientX; st.oy = e.clientY;
    st.dx = 0; st.dy = 0; st.moved = 0; st.vx = 0; st.vy = 0;
    st.lastMoved = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    showAt(e);
  });
  canvas.addEventListener('pointermove', e => {
    if (!isTouchEvt(e) || !st.active || e.pointerId !== st.pointerId) return;
    e.preventDefault();
    st.dx = e.clientX - st.ox; st.dy = e.clientY - st.oy;
    const dist = Math.hypot(st.dx, st.dy);
    if (dist > st.moved) st.moved = dist;
    setVec(st.dx, st.dy);
    updateKnob();
  });
  const up = e => {
    if (!isTouchEvt(e)) return;
    touches.delete(e.pointerId);
    if (st.pointerId === e.pointerId) {
      end(e, false);
      if (touches.has(e.pointerId) === false && st.camera) resumeAfterCamera();
      return;
    }
    if (st.active && st.camera && touches.size <= 1) resumeAfterCamera();
  };
  const cancel = e => {
    if (!isTouchEvt(e)) return;
    touches.delete(e.pointerId);
    if (st.pointerId === e.pointerId) { end(e, true); return; }
    if (st.active && st.camera && touches.size <= 1) resumeAfterCamera();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  const reset = () => {
    touches.clear();
    if (st.active) { st.active = false; st.pointerId = null; st.camera = false; st.vx = 0; st.vy = 0; el.classList.remove('on'); }
  };
  window.addEventListener('blur', reset);
  return {
    vec: () => ({ x: st.vx, y: st.vy }),
    active: () => st.active,
    wasDrag: e => !!(e && (e.pointerType === 'touch' || e.pointerType === 'pen') && st.lastMoved),
    reset
  };
}

function charFrom(style, name) {
  const s = STYLES[style];
  return { name, style, shirt: s.shirt, pants: s.pants, skin: s.skin, hair: s.hair };
}

function showOverlay(title, text, label, cb) {
  $('ov-title').textContent = title;
  $('ov-text').textContent = text;
  const b = $('ov-btn');
  b.textContent = label;
  b.onclick = () => { hideOverlay(); if (cb) cb(); };
  $('overlay').classList.remove('hidden');
}

function hideOverlay() {
  $('overlay').classList.add('hidden');
}

const Core = (() => {
  const KEY = 'zakulisye3d-save-v1';
  const data = Object.assign({
    coins: 100,
    created: false,
    char: charFrom('roblox', 'Игрок'),
    kids: null,
    houses: [],
    stairsWins: 0
  }, JSON.parse(localStorage.getItem(KEY) || '{}'));
  const hooks = {};
  let current = 'start';

  function save() { localStorage.setItem(KEY, JSON.stringify(data)); }
  function renderCoins() { $('coins').textContent = data.coins; }
  function addCoins(n) { data.coins += n; save(); renderCoins(); }
  function spend(n) {
    if (data.coins < n) return false;
    data.coins -= n;
    save();
    renderCoins();
    return true;
  }

  function go(name) {
    if (hooks[current] && hooks[current].leave) hooks[current].leave();
    current = name;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    $('topbar').classList.toggle('hidden', name === 'start' || name === 'create');
    renderCoins();
    if (hooks[name] && hooks[name].enter) hooks[name].enter();
  }

  return {
    data, save, addCoins, spend, go, renderCoins,
    hook(name, h) { hooks[name] = h; }
  };
})();

/* ---------- создание персонажа с 3D-превью ---------- */
(() => {
  let draft;
  const fields = { 'c-shirt': 'shirt', 'c-pants': 'pants', 'c-skin': 'skin', 'c-hair': 'hair' };

  for (const [key, s] of Object.entries(STYLES)) {
    const b = document.createElement('button');
    b.className = 'btn chip';
    b.textContent = s.name;
    b.onclick = () => { draft = charFrom(key, draft.name); fill(); };
    $('styles').appendChild(b);
  }

  for (const [id, k] of Object.entries(fields)) {
    $(id).addEventListener('input', e => { draft[k] = e.target.value; });
  }
  $('char-name').addEventListener('input', e => { draft.name = e.target.value.trim() || 'Игрок'; });

  function fill() {
    $('char-name').value = draft.name;
    for (const [id, k] of Object.entries(fields)) $(id).value = draft[k];
  }

  // 3D-превью: вращающийся аватар на подиуме
  const cv = $('preview');
  const ren = new Engine.Renderer(cv);
  ren.cam.x = 0; ren.cam.y = 3.6; ren.cam.z = -7; ren.cam.yaw = 0; ren.cam.pitch = 0.22;
  let raf = null, t0 = 0;

  function paintPreview(now) {
    if (!t0) t0 = now;
    const t = (now - t0) / 1000;
    ren.begin({ skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe', fogNear: 30, fogFar: 90 });
    ren.ground({ y: 0, size: 40, color: '#86efac', grid: 4, gridColor: 'rgba(0,0,0,0.08)' });
    // подиум
    ren.box({ p: [0, 0.15, 0], s: [3, 0.3, 3], color: '#94a3b8' });
    ren.box({ p: [0, 0.35, 0], s: [2.4, 0.1, 2.4], color: '#facc15' });
    Char3D.draw(ren, {
      x: 0, y: 0.4, z: 0, yaw: t * 0.9, scale: 1.5,
      colors: draft, pose: 'stand'
    });
    ren.shadow(0, 0, 1.4);
    ren.label(draft.name, [0, 3.6, 0], { size: 15 });
    ren.end();
    raf = requestAnimationFrame(paintPreview);
  }

  $('btn-save-char').onclick = () => {
    Core.data.char = draft;
    Core.data.created = true;
    Core.save();
    Core.go('hub');
  };

  Core.hook('create', {
    enter() { draft = JSON.parse(JSON.stringify(Core.data.char)); fill(); t0 = 0; raf = requestAnimationFrame(paintPreview); },
    leave() { if (raf) cancelAnimationFrame(raf); raf = null; }
  });
  Core.hook('hub', { enter() { $('hub-hello').textContent = `Привет, ${Core.data.char.name}!`; } });
})();

$('btn-play').onclick = () => Core.go(Core.data.created ? 'hub' : 'create');
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => Core.go(b.dataset.go)));
Core.renderCoins();