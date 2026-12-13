(() => {
const W = 800, H = 400, GROUND = 330, PH = 55, U = 2.5, PX = 150, GOAL = 6000;
const cv = $('stairs-canvas');
const ctx = cv.getContext('2d');

const LADDERS = [
  { x: 230, h: 1, name: 'Катушка: быстрый бег', mode: 'speed' },
  { x: 430, h: 2, name: 'Катушка: бег и высокий прыжок', mode: 'mid' },
  { x: 630, h: 3, name: 'Ковёр-самолёт', mode: 'fly' }
];
const MODES = {
  speed: { run: 5.2, jump: -11 },
  mid: { run: 6.2, jump: -15 },
  fly: { run: 4.6 }
};
const BTN_COUNT = 10;

let stage = 1, lives = 3, mode = null, dist = 0;
let py = 0, vy = 0, onGround = true, jumpReq = false, holdUp = false, invT = 0;
let zombies = [], nextSpawn = 0, chaseT = 0, buttons = [], climb = null;
let active = false, raf = null, lastT = null;

function resetAll() {
  stage = 1;
  lives = 3;
  mode = null;
  dist = 0;
  buttons = [];
  for (let i = 0; i < BTN_COUNT; i++) {
    buttons.push({ i, x: 90 + i * 66, y: GROUND - PH, w: 44, h: PH, gone: false });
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
  dist = 0;
  py = GROUND - PH;
  vy = 0;
  onGround = true;
  jumpReq = false;
  invT = 0;
  zombies = [];
  nextSpawn = 500;
  chaseT = 1200;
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

function inRect(p, r) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function toCanvas(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}

cv.addEventListener('click', e => {
  if (!active) return;
  const p = toCanvas(e);
  if (stage === 1) {
    const b = buttons.find(q => !q.gone && inRect(p, q));
    if (!b) return;
    if (!b.evil) {
      stage = 2;
    } else {
      b.gone = true;
      lose('Злая кнопка исчезла — ты проиграл!');
    }
  } else if (stage === 2) {
    const L = LADDERS.find(l => inRect(p, { x: l.x, y: GROUND - l.h * PH, w: 60, h: l.h * PH }));
    if (L && !climb) climb = { L, t: 0 };
  }
});

const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
window.addEventListener('keydown', e => {
  if (!active || !JUMP_KEYS.includes(e.code)) return;
  e.preventDefault();
  if (!e.repeat) jumpReq = true;
  holdUp = true;
});
window.addEventListener('keyup', e => {
  if (JUMP_KEYS.includes(e.code)) holdUp = false;
});
cv.addEventListener('pointerdown', () => {
  if (stage !== 3) return;
  jumpReq = true;
  holdUp = true;
});
window.addEventListener('pointerup', () => { holdUp = false; });

function update(f, dtms) {
  const M = MODES[mode];
  dist += M.run * f;

  if (mode === 'fly') {
    vy += (holdUp ? -0.8 : 0.5) * f;
    vy = Math.max(-6, Math.min(6, vy));
    py += vy * f;
    if (py < 20) { py = 20; vy = 0; }
    if (py > GROUND - PH) { py = GROUND - PH; vy = 0; }
  } else {
    if (jumpReq && onGround) { vy = M.jump; onGround = false; }
    vy += 0.6 * f;
    py += vy * f;
    if (py >= GROUND - PH) { py = GROUND - PH; vy = 0; onGround = true; }
  }
  jumpReq = false;

  while (nextSpawn < dist + W) {
    zombies.push({ wx: nextSpawn, chase: false });
    nextSpawn += 170 + rnd(180);
  }

  chaseT -= dtms;
  if (chaseT <= 0) {
    zombies.push({ wx: dist - 260, chase: true });
    chaseT = 2200;
  }
  const prog = dist / GOAL;
  for (const z of zombies) {
    if (z.chase) z.wx += (4.4 + 2 * prog) * f;
  }

  invT = Math.max(0, invT - dtms);
  for (const z of zombies) {
    const sx = z.wx - dist + PX;
    if (invT <= 0 && Math.abs(sx - PX) < 26 && py + PH > GROUND - PH + 12) {
      z.dead = true;
      lives--;
      invT = 1200;
      if (lives <= 0) { lose('Зомби догнали тебя!'); return; }
    }
  }
  zombies = zombies.filter(z => !z.dead && z.wx - dist + PX > -150 && z.wx - dist + PX < W + 300);

  if (dist >= GOAL) win();
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#7dd3fc');
  g.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const off = stage >= 3 ? (dist * 0.3) % 240 : 0;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 6; i++) ctx.fillRect(i * 240 - off, 50 + (i % 3) * 30, 80, 22);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#a16207';
  ctx.fillRect(0, GROUND + 14, W, H - GROUND - 14);
  const tile = stage >= 3 ? dist % 40 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = -tile; x < W; x += 40) ctx.fillRect(x, GROUND + 14, 20, 20);
}

function drawStage1() {
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Выбери одну кнопку — только одна безопасная!', W / 2, 60);
  for (const b of buttons) {
    if (b.gone) continue;
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, 6);
    if (b.evil) {
      ctx.fillStyle = '#450a0a';
      for (let x = b.x + 2; x + 6 <= b.x + b.w - 2; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, b.y + b.h);
        ctx.lineTo(x + 3, b.y + b.h - 4);
        ctx.lineTo(x + 6, b.y + b.h);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('ЖМИ', b.x + b.w / 2, b.y + b.h / 2 + 4);
  }
  drawCharacter(ctx, 30, GROUND - PH, Core.data.char, U);
}

function drawStage2() {
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Выбери лестницу — персонаж запрыгнет на неё!', W / 2, 60);
  let px = 30, py2 = GROUND - PH;
  if (climb) {
    const t = climb.t;
    px = 30 + (climb.L.x + 10 - 30) * t;
    py2 = GROUND - PH - t * climb.L.h * PH - Math.abs(Math.sin(t * Math.PI * climb.L.h * 3)) * 16;
  }
  drawCharacter(ctx, px, py2, Core.data.char, U);
  for (const L of LADDERS) {
    const top = GROUND - L.h * PH;
    ctx.fillStyle = '#78350f';
    ctx.fillRect(L.x, top, 6, L.h * PH);
    ctx.fillRect(L.x + 44, top, 6, L.h * PH);
    for (let y = top + 10; y < GROUND; y += 16) ctx.fillRect(L.x, y, 50, 4);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${L.h}× твоего роста`, L.x + 25, top - 30);
    ctx.fillText(L.name, L.x + 25, top - 12);
  }
}

function drawRun() {
  for (const z of zombies) {
    const sx = z.wx - dist + PX;
    drawCharacter(ctx, sx - 15, GROUND - PH, STYLES.zombie, U);
  }
  const blink = invT > 0 && Math.floor(invT / 100) % 2 === 0;
  if (!blink) {
    if (mode === 'fly') {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(PX - 28, py + PH - 2, 56, 8);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(PX - 28, py + PH + 4, 56, 2);
    }
    drawCharacter(ctx, PX - 15, py, Core.data.char, U);
  }
  ctx.fillStyle = '#111827';
  ctx.fillRect(20, 14, W - 40, 10);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(20, 14, (W - 40) * Math.min(1, dist / GOAL), 10);
  ctx.font = '22px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('❤'.repeat(Math.max(0, lives)), 20, 60);
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#111827';
  ctx.fillText(`Режим: ${LADDERS.find(l => l.mode === mode).name}`, W - 20, 60);
}

function draw() {
  drawBackground();
  if (stage === 1) drawStage1();
  else if (stage === 2) drawStage2();
  else drawRun();
}

function frame(now) {
  if (!active) return;
  const dtms = Math.min(50, now - (lastT || now));
  lastT = now;
  if (climb) {
    climb.t += dtms / 1100;
    if (climb.t >= 1) {
      const m = climb.L.mode;
      climb = null;
      startRun(m);
    }
  }
  if (stage === 3) update(dtms / 16.67, dtms);
  draw();
  raf = requestAnimationFrame(frame);
}

const _stairs = {
  resetAll, startRun, update, draw, win, lose,
  get stage() { return stage; }, set stage(v) { stage = v; },
  get mode() { return mode; }, set mode(v) { mode = v; },
  get dist() { return dist; }, set dist(v) { dist = v; },
  get py() { return py; }, set py(v) { py = v; },
  get vy() { return vy; }, set vy(v) { vy = v; },
  get onGround() { return onGround; }, set onGround(v) { onGround = v; },
  get jumpReq() { return jumpReq; }, set jumpReq(v) { jumpReq = v; },
  get lives() { return lives; }, set lives(v) { lives = v; },
  get zombies() { return zombies; }, set zombies(v) { zombies = v; },
  get invT() { return invT; }, set invT(v) { invT = v; },
  buttons() { return buttons; }
};
Core._stairs = _stairs;

Core.hook('stairs', {
  enter() {
    active = true;
    resetAll();
    lastT = null;
    raf = requestAnimationFrame(frame);
  },
  leave() {
    active = false;
    cancelAnimationFrame(raf);
    hideOverlay();
  }
});
})();
