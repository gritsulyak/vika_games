/* core.js — сохранение, кошелёк, экраны, оверлеи, виртуальный джойстик. */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const fmt1 = v => (Math.round(v * 10) / 10).toFixed(1);

const SAVE_KEY = 'bomba-save-v1';
const ARENA_LOCATIONS = [
  { key: 'meadow', name: 'Луговой двор', icon: '🌿' },
  { key: 'snow', name: 'Снежная арена', icon: '❄️' },
  { key: 'sunset', name: 'Закатная крыша', icon: '🌇' }
];
const CAMP_PRICE = 20;       // кнопок за вход в Хамкелекон
const CAMP_NEW_PRICE = 50;   // фантиков за нового костра

const DEFAULT_SAVE = {
  fantiki: 40,
  knopki: 0,
  unlockedCamp: false,
  wins: 0,
  rounds: 0,
  arenaTheme: 'meadow',
  camp: { hunger: 72, mood: 74, gone: false, kicked: false }
};

/* ---------- экранные кнопки и палец-джойстик ---------- */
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
    pointerId: null, active: false, camera: false, cameraUsed: false,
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
    st.camera = true; st.cameraUsed = true; st.vx = 0; st.vy = 0;
  }
  function resumeAfterCamera() {
    if (!st.active) return;
    st.camera = false;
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
    if (st.active) {
      pauseForCamera();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }
    e.preventDefault();
    st.active = true; st.pointerId = e.pointerId; st.camera = false; st.cameraUsed = false;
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
      if (!touches.has(e.pointerId) && st.camera) resumeAfterCamera();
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
    if (st.active) {
      st.active = false; st.pointerId = null; st.camera = false; st.cameraUsed = false;
      st.vx = 0; st.vy = 0;
      el.classList.remove('on');
    }
  };
  window.addEventListener('blur', reset);
  return {
    vec: () => ({ x: st.vx, y: st.vy }),
    active: () => st.active,
    wasDrag: e => !!(e && (e.pointerType === 'touch' || e.pointerType === 'pen') && st.lastMoved),
    wasCamera: () => st.cameraUsed,
    reset
  };
}

/* ---------- сохранение и экраны ---------- */
const Core = (() => {
  let data;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); }
  catch (_) { data = {}; }
  data = Object.assign({}, DEFAULT_SAVE, data);
  data.camp = Object.assign({}, DEFAULT_SAVE.camp, data.camp || {});
  data.fantiki = Math.max(0, Number(data.fantiki) || 0);
  data.knopki = Math.max(0, Number(data.knopki) || 0);

  const hooks = {};
  let current = 'start';
  let overlayActions = [];

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (_) {}
  }
  function renderWallet() {
    const f = $('fantiki'), k = $('knopki');
    if (f) f.textContent = data.fantiki;
    if (k) k.textContent = data.knopki;
  }
  function addFantiki(n) { data.fantiki = Math.max(0, data.fantiki + n); save(); renderWallet(); }
  function addKnopki(n) { data.knopki = Math.max(0, data.knopki + n); save(); renderWallet(); }
  function spendFantiki(n) {
    if (data.fantiki < n) return false;
    data.fantiki -= n; save(); renderWallet(); return true;
  }
  function spendKnopki(n) {
    if (data.knopki < n) return false;
    data.knopki -= n; save(); renderWallet(); return true;
  }
  function go(name) {
    if (hooks[current] && hooks[current].leave) hooks[current].leave();
    current = name;
    hideOverlay();
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    const tb = $('topbar');
    if (tb) tb.classList.toggle('hidden', name === 'start');
    document.body.dataset.screen = name;
    renderWallet();
    if (hooks[name] && hooks[name].enter) hooks[name].enter();
  }
  function hook(name, h) { hooks[name] = h; }

  function hideOverlay() {
    const ov = $('overlay');
    if (ov) ov.classList.add('hidden');
    overlayActions = [];
  }
  function overlayOpen() {
    const ov = $('overlay');
    return !!ov && !ov.classList.contains('hidden');
  }
  function showOverlay(o) {
    const ov = $('overlay');
    if (!ov) return;
    $('ov-icon').textContent = o.icon || '';
    $('ov-title').textContent = o.title || '';
    $('ov-text').textContent = o.text || '';
    const box = $('ov-actions');
    box.innerHTML = '';
    overlayActions = (o.actions && o.actions.length) ? o.actions : [{ label: 'Ок' }];
    for (const a of overlayActions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.className || '');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        hideOverlay();
        if (a.onClick) a.onClick();
      });
      box.appendChild(b);
    }
    ov.classList.remove('hidden');
  }

  return {
    data, save, renderWallet, addFantiki, addKnopki, spendFantiki, spendKnopki,
    go, hook, hideOverlay, showOverlay, overlayOpen,
    get current() { return current; }
  };
})();

/* ---------- всплывающие сообщения ---------- */
let toastTimer = null;
function showToast(text, kind = '', ms = 2300) {
  const t = $('toast');
  if (!t) return;
  t.textContent = text;
  t.className = 'toast show' + (kind ? ' ' + kind : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, ms);
}

/* ---------- главное меню и локации ---------- */
(() => {
  function renderHub() {
    Core.renderWallet();
    const wins = $('hub-wins');
    if (wins) wins.textContent = Core.data.wins;
    const chips = $('theme-chips');
    if (chips) {
      chips.innerHTML = '';
      for (const loc of ARENA_LOCATIONS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'theme-chip' + (Core.data.arenaTheme === loc.key ? ' on' : '');
        b.innerHTML = `<span>${loc.icon}</span> ${loc.name}`;
        b.addEventListener('click', () => {
          Core.data.arenaTheme = loc.key;
          Core.save();
          renderHub();
          showToast(`Локация арены: ${loc.name}`);
        });
        chips.appendChild(b);
      }
    }
    const card = $('card-camp');
    const lock = $('camp-lock');
    const progress = $('camp-progress');
    if (card) card.classList.toggle('locked', !Core.data.unlockedCamp);
    const campGo = $('camp-go');
    if (campGo) campGo.textContent = Core.data.unlockedCamp ? 'Войти →' : 'Открыть →';
    if (lock) {
      lock.textContent = Core.data.unlockedCamp
        ? 'Открыто! Заходи и забирай Огонька.'
        : `Нужно ${CAMP_PRICE} кнопок — у тебя ${Core.data.knopki}.`;
    }
    if (progress) {
      progress.style.width = Math.min(100, Core.data.knopki / CAMP_PRICE * 100) + '%';
      progress.parentElement.classList.toggle('done', Core.data.unlockedCamp);
    }
    const note = $('hub-camp-note');
    if (note) {
      note.textContent = Core.data.unlockedCamp
        ? 'Огонёк ждёт тебя в Хамкелеконе.'
        : 'Кнопки дают за раунды в «Бомбе»: +5 за победу, +1 за участие.';
    }
  }

  function openCamp() {
    if (Core.data.unlockedCamp) { Core.go('camp'); return; }
    if (Core.data.knopki >= CAMP_PRICE) {
      Core.showOverlay({
        icon: '🔥',
        title: 'Открыть Хамкелекон?',
        text: `Потратить ${CAMP_PRICE} кнопок и познакомиться с Огоньком? Он умеет гулять, обижаться и есть угольки.`,
        actions: [
          {
            label: `Открыть за ${CAMP_PRICE} 🔘`, className: 'big',
            onClick: () => {
              Core.spendKnopki(CAMP_PRICE);
              Core.data.unlockedCamp = true;
              Core.save();
              renderHub();
              Core.go('camp');
            }
          },
          { label: 'Позже', className: 'ghost' }
        ]
      });
    } else {
      const need = CAMP_PRICE - Core.data.knopki;
      Core.showOverlay({
        icon: '🔘',
        title: 'Ещё кнопки нужны',
        text: `До Хамкелекона не хватает ${need} кнопок. Побеждай в «Бомбе»: за победу дают 5 кнопок, за любой раунд — 1.`,
        actions: [
          { label: '💣 На арену', className: 'big', onClick: () => Core.go('arena') },
          { label: 'Понятно' }
        ]
      });
    }
  }

  $('btn-play').addEventListener('click', () => Core.go('hub'));
  document.querySelectorAll('[data-go]').forEach(b => {
    b.addEventListener('click', () => Core.go(b.dataset.go));
  });
  $('card-arena').addEventListener('click', () => Core.go('arena'));
  $('card-camp').addEventListener('click', openCamp);
  $('card-camp').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCamp(); }
  });
  Core.hook('hub', { enter: renderHub });

  // глобальное «назад» из игр
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && Core.overlayOpen()) {
      Core.hideOverlay();
      e.preventDefault();
    }
  });
})();

/* ---------- старт ---------- */
window.addEventListener('load', () => {
  Core.renderWallet();
  document.body.dataset.screen = 'start';
});
