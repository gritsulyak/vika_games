/* build.js — «Строитель 3D»: воксельный мир, монстра-волны, укрытие, оценка домов, магазин. */
(() => {
  const COLS = 24, ROWS = 14, HEIGHT = 8, CELL = 2;
  const WAVE_EVERY = 60, WAVE_LEN = 20;
  const EMPTY = 0, WOOD = 1, STONE = 2, BRICK = 3, GLASS = 4, ROOF = 5, DOOR = 6;
  const BLOCKS = {
    wood:  { id: WOOD,  name: 'Дерево', color: '#a16207' },
    stone: { id: STONE, name: 'Камень', color: '#6b7280' },
    brick: { id: BRICK, name: 'Кирпич', color: '#c2410c' },
    glass: { id: GLASS, name: 'Стекло', color: '#7dd3fc', alpha: 0.55 },
    roof:  { id: ROOF,  name: 'Крыша',  color: '#b91c1c' },
    door:  { id: DOOR,  name: 'Дверь',  color: '#5b3210' },
    break: { id: 0,     name: 'Ломать', color: '#111827' }
  };
  const BLOCK_BY_ID = {};
  for (const b of Object.values(BLOCKS)) if (b.id) BLOCK_BY_ID[b.id] = b;
  const MOBS = {
    zombie:   { name: 'Зомби',  hp: 2, speed: 2.2 },
    spider:   { name: 'Паук',   hp: 1, speed: 3.4 },
    skeleton: { name: 'Скелет', hp: 3, speed: 1.7 }
  };
  const MARKET = [
    { name: 'Домик', price: 300, w: 7, d: 5 },
    { name: 'Коттедж', price: 800, w: 11, d: 7 }
  ];
  const LIKERS = ['🤖 Робот Бип', '🤖 Робот Искра', '🧑 Игрок Саша', '🧑 Игрок Маша', '🧑 Игрок Кирилл'];
  const TOOL_ICONS = { wood: '🪵', stone: '🪨', brick: '🧱', glass: '🪟', roof: '🏠', door: '🚪', break: '⛏️' };

  const cv = $('build-canvas');
  const ren = new Engine.Renderer(cv);
  const idx = (x, y, z) => (y * ROWS + z) * COLS + x;
  const inB = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < COLS && y < HEIGHT && z < ROWS;

  let grid = new Uint8Array(COLS * HEIGHT * ROWS);
  let mobs = [];
  let tool = 'wood', night = false, busy = false;
  const player = { x: 1.5 * CELL, z: (ROWS - 1.5) * CELL, lives: 3, invT: 0, sheltered: false, walkT: 0, moving: false, yaw: Math.PI };
  const keys = new Set();
  const dpad = bindDirectionPad($('screen-build'), keys);
  const activeMobs = new Set(Object.keys(MOBS));
  const wave = { active: false, t: WAVE_EVERY, spawnT: 0 };
  let target = null; // {cell:[x,y,z], normal:[..], place:boolean}

  const orbit = Engine.orbitControl(cv, ren.cam, { dragButton: 0, dist: 12, minDist: 5, maxDist: 24, touchTwoFinger: true });
  const touchStick = bindTouchJoystick(cv);

  function cellCenter(x, z) { return [(x + 0.5) * CELL, (z + 0.5) * CELL]; }
  function cellOf(wx, wz) { return [Math.floor(wx / CELL), Math.floor(wz / CELL)]; }

  function grade(cells) {
    let n = 0, roof = 0, door = 0, glass = 0;
    for (const c of cells) {
      n++;
      if (c[3] === ROOF) roof++;
      if (c[3] === DOOR) door++;
      if (c[3] === GLASS) glass++;
    }
    if (n === 0) return null;
    if (n >= 30 && roof >= 5 && door >= 1 && glass >= 2) return { name: 'Отличный дом', coins: 1000 };
    if (n >= 12 && roof >= 3 && door >= 1) return { name: 'Хороший дом', coins: 300 };
    return { name: 'Плохой дом', coins: 100 };
  }

  function gridCells() {
    const cells = [];
    for (let y = 0; y < HEIGHT; y++)
      for (let z = 0; z < ROWS; z++)
        for (let x = 0; x < COLS; x++) {
          const t = grid[idx(x, y, z)];
          if (t) cells.push([x, y, z, t]);
        }
    return cells;
  }

  function template(w, d) {
    const cells = [];
    const x0 = Math.floor((COLS - w) / 2), z0 = Math.floor((ROWS - d) / 2);
    const wallH = 2;
    for (let y = 0; y < wallH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < d; z++) {
          const per = x === 0 || x === w - 1 || z === 0 || z === d - 1;
          if (!per) continue;
          let t = BRICK;
          if (z === d - 1 && x === Math.floor(w / 2) && y === 0) t = DOOR;
          else if ((x === 0 || x === w - 1) && y === 1 && (z === 2 || z === d - 3)) t = GLASS;
          cells.push([x0 + x, y, z0 + z, t]);
        }
      }
    }
    for (let x = 0; x < w; x++)
      for (let z = 0; z < d; z++)
        cells.push([x0 + x, wallH, z0 + z, ROOF]);
    return cells;
  }

  function mobAtCell(cx, cz) {
    return mobs.find(m => m.cx === cx && m.cz === cz);
  }

  function spawnMob() {
    const types = [...activeMobs];
    if (!types.length) return;
    const count = night ? 2 : 1;
    for (let i = 0; i < count; i++) {
      if (mobs.length >= 24) return;
      const type = types[rnd(types.length)];
      const side = rnd(4);
      let cx, cz;
      if (side === 0) { cx = 0; cz = rnd(ROWS); }
      else if (side === 1) { cx = COLS - 1; cz = rnd(ROWS); }
      else if (side === 2) { cx = rnd(COLS); cz = 0; }
      else { cx = rnd(COLS); cz = ROWS - 1; }
      if (grid[idx(cx, 0, cz)] || mobAtCell(cx, cz)) continue;
      const [wx, wz] = cellCenter(cx, cz);
      mobs.push({ type, x: wx, z: wz, cx, cz, tcx: cx, tcz: cz, hp: MOBS[type].hp, atkT: 0.5, walkT: Math.random() * 10 });
    }
  }

  function passable(cx, cz, isPlayer) {
    if (cx < 0 || cz < 0 || cx >= COLS || cz >= ROWS) return false;
    const t = grid[idx(cx, 0, cz)];
    return !t || (isPlayer && t === DOOR);
  }

  function isSheltered() {
    const [sx, sz] = cellOf(player.x, player.z);
    const here = grid[idx(sx, 0, sz)];
    if (here && here !== DOOR) return false;
    const seen = new Set();
    const q = [[sx, 0, sz]];
    seen.add(idx(sx, 0, sz));
    const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (q.length) {
      const [x, y, z] = q.pop();
      if (x === 0 || z === 0 || x === COLS - 1 || z === ROWS - 1 || y === HEIGHT - 1) return false;
      for (const [dx, dy, dz] of DIRS) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (ny < 0) continue; // под землёй — сплошь
        if (nx < 0 || nz < 0 || nx >= COLS || nz >= ROWS || ny >= HEIGHT) return false; // мир снаружи = побег
        const k = idx(nx, ny, nz);
        if (seen.has(k) || grid[k]) continue;
        seen.add(k);
        q.push([nx, ny, nz]);
      }
    }
    return true;
  }

  function hurtPlayer(m) {
    player.lives--;
    player.invT = 1.5;
    for (let i = 2; i > 0; i--) {
      const nx = player.x + Math.sign(player.x - m.x) * i * CELL * 0.6;
      const nz = player.z + Math.sign(player.z - m.z) * i * CELL * 0.6;
      const [cx, cz] = cellOf(nx, nz);
      if (passable(cx, cz, true) && !mobAtCell(cx, cz)) {
        player.x = Math.max(CELL * 0.4, Math.min(COLS * CELL - CELL * 0.4, nx));
        player.z = Math.max(CELL * 0.4, Math.min(ROWS * CELL - CELL * 0.4, nz));
        break;
      }
    }
    if (player.lives <= 0) {
      Core.addCoins(-Math.min(100, Core.data.coins));
      player.lives = 3;
      player.x = 1.5 * CELL;
      player.z = (ROWS - 1.5) * CELL;
      player.invT = 3;
      setMsg('Монстры поймали тебя! −100 🪙, ты снова на краю поля');
    }
  }

  function stepToward(m) {
    const [ptx, ptz] = cellOf(player.x, player.z);
    const dx = Math.sign(ptx - m.cx), dz = Math.sign(ptz - m.cz);
    const opts = Math.abs(ptx - m.cx) >= Math.abs(ptz - m.cz) ? [[dx, 0], [0, dz]] : [[0, dz], [dx, 0]];
    for (const [ox, oz] of opts) {
      if (!ox && !oz) continue;
      const nx = m.cx + ox, nz = m.cz + oz;
      if (passable(nx, nz, false) && !mobAtCell(nx, nz)) {
        m.tcx = nx; m.tcz = nz;
        return;
      }
    }
    m.tcx = m.cx; m.tcz = m.cz;
  }

  function moveMobs(dt) {
    for (const m of mobs) {
      const [tx, tz] = cellCenter(m.tcx, m.tcz);
      const dx = tx - m.x, dz = tz - m.z;
      const dist = Math.hypot(dx, dz);
      const spd = MOBS[m.type].speed;
      if (dist > 0.05) {
        const step = Math.min(dist, spd * dt);
        m.x += dx / dist * step;
        m.z += dz / dist * step;
        m.walkT += dt;
        m.yaw = Math.atan2(dx, dz);
      } else {
        m.cx = m.tcx; m.cz = m.tcz;
        stepToward(m);
      }
      const [pcx, pcz] = cellOf(player.x, player.z);
      if (Math.max(Math.abs(m.cx - pcx), Math.abs(m.cz - pcz)) <= 1) {
        m.atkT -= dt;
        if (m.atkT <= 0) {
          m.atkT = 1;
          if (player.invT <= 0) hurtPlayer(m);
        }
      } else m.atkT = 0.5;
    }
  }

  function movePlayer(dt) {
    const fwd = [Math.sin(ren.cam.yaw), Math.cos(ren.cam.yaw)];
    const right = [Math.cos(ren.cam.yaw), -Math.sin(ren.cam.yaw)];
    const jv = touchStick.vec();
    let mx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + jv.x;
    let mz = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0) + jv.y; // W / палец вверх = вперёд по взгляду камеры
    if (Math.abs(mx) < 0.01 && Math.abs(mz) < 0.01) { player.moving = false; return; }
    let vx = fwd[0] * mz + right[0] * mx;
    let vz = fwd[1] * mz + right[1] * mx;
    const l = Math.hypot(vx, vz) || 1;
    vx /= l; vz /= l;
    const spd = 6.5 * Math.min(1, l);
    const nx = player.x + vx * spd * dt;
    const nz = player.z + vz * spd * dt;
    const R = 0.35;
    const okX = passable(...cellOf(nx + Math.sign(vx) * R, player.z), true) && !mobAtCell(...cellOf(nx + Math.sign(vx) * R, player.z));
    if (okX) player.x = Math.max(0.4, Math.min(COLS * CELL - 0.4, nx));
    const okZ = passable(...cellOf(player.x, nz + Math.sign(vz) * R), true) && !mobAtCell(...cellOf(player.x, nz + Math.sign(vz) * R));
    if (okZ) player.z = Math.max(0.4, Math.min(ROWS * CELL - 0.4, nz));
    player.moving = true;
    player.walkT += dt;
    player.yaw = Math.atan2(vx, vz);
  }

  // ---- raycasting ----
  function rayAABB(o, d, min, max) {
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

  function raycastVoxels(o, d, maxDist) {
    // DDA over the voxel grid; also intersects the ground plane y=0
    let x = Math.floor(o[0] / CELL), y = Math.floor(o[1] / CELL), z = Math.floor(o[2] / CELL);
    const stepX = d[0] > 0 ? 1 : -1, stepY = d[1] > 0 ? 1 : -1, stepZ = d[2] > 0 ? 1 : -1;
    const tDX = Math.abs(1 / (d[0] || 1e-9)) * CELL, tDY = Math.abs(1 / (d[1] || 1e-9)) * CELL, tDZ = Math.abs(1 / (d[2] || 1e-9)) * CELL;
    const nextV = (p, dp, ds, size) => {
      const c = Math.floor(p / size);
      const boundary = ds > 0 ? (c + 1) * size : c * size;
      return Math.abs((boundary - p) / (dp || 1e-9));
    };
    let tX = nextV(o[0], d[0], stepX, CELL), tY = nextV(o[1], d[1], stepY, CELL), tZ = nextV(o[2], d[2], stepZ, CELL);
    let travelled = 0, normal = [0, 0, 0];
    // ground intersection
    let groundT = null;
    if (d[1] < -1e-9 && o[1] > 0) groundT = -o[1] / d[1];
    for (let i = 0; i < 500; i++) {
      let tHit, axis;
      if (tX <= tY && tX <= tZ) { tHit = tX; axis = 0; }
      else if (tY <= tX && tY <= tZ) { tHit = tY; axis = 1; }
      else { tHit = tZ; axis = 2; }
      if (tHit > maxDist) break;
      if (groundT !== null && groundT < tHit) break;
      if (axis === 0) { x += stepX; tX += tDX; normal = [-stepX, 0, 0]; }
      else if (axis === 1) { y += stepY; tY += tDY; normal = [0, -stepY, 0]; }
      else { z += stepZ; tZ += tDZ; normal = [0, 0, -stepZ]; }
      if (y < 0) break;
      if (inB(x, y, z) && grid[idx(x, y, z)]) {
        return { cell: [x, y, z], normal, dist: tHit };
      }
    }
    if (groundT !== null && groundT <= maxDist) {
      const gx = o[0] + d[0] * groundT, gz = o[2] + d[2] * groundT;
      const cx = Math.floor(gx / CELL), cz = Math.floor(gz / CELL);
      if (cx >= 0 && cz >= 0 && cx < COLS && cz < ROWS) {
        return { cell: [cx, 0, cz], normal: [0, 1, 0], dist: groundT, ground: true };
      }
    }
    return null;
  }

  function screenToRay(e) {
    const r = cv.getBoundingClientRect();
    const sx = (e.clientX - r.left) * (cv.width / r.width);
    const sy = (e.clientY - r.top) * (cv.height / r.height);
    return ren.cam.ray(sx, sy);
  }

  function updateTarget(e) {
    const { o, d } = screenToRay(e);
    // monsters first
    let best = null, bestT = 1e9;
    for (const m of mobs) {
      const t = rayAABB(o, d, [m.x - 0.7, 0, m.z - 0.7], [m.x + 0.7, 2.1, m.z + 0.7]);
      if (t !== null && t < bestT) { bestT = t; best = m; }
    }
    if (best) { target = { mob: best }; return; }
    const hit = raycastVoxels(o, d, 90);
    if (!hit) { target = null; return; }
    if (tool === 'break') {
      target = { cell: hit.cell, remove: true };
    } else {
      const [x, y, z] = hit.cell;
      const [nx, ny, nz] = hit.normal;
      // для земли ставим прямо в клетку, для блока — в соседнюю по нормали
      const px = hit.ground ? x : x + nx;
      const py = hit.ground ? y : y + ny;
      const pz = hit.ground ? z : z + nz;
      target = { cell: [px, py, pz], place: true };
    }
  }

  function canPlace(x, y, z) {
    if (!inB(x, y, z)) return false;
    if (grid[idx(x, y, z)]) return false;
    const [pcx, pcz] = cellOf(player.x, player.z);
    if (x === pcx && z === pcz && y === 0) return false;
    if (mobAtCell(x, z)) return false;
    return true;
  }

  function doAction(e) {
    updateTarget(e);
    if (!target) return;
    if (target.mob) {
      const m = target.mob;
      m.hp--;
      if (m.hp <= 0) mobs = mobs.filter(q => q !== m);
      return;
    }
    if (target.remove) {
      const [x, y, z] = target.cell;
      if (inB(x, y, z)) grid[idx(x, y, z)] = EMPTY;
    } else if (target.place) {
      const [x, y, z] = target.cell;
      if (canPlace(x, y, z)) grid[idx(x, y, z)] = BLOCKS[tool].id;
    }
  }

  function doRemove(e) {
    const { o, d } = screenToRay(e);
    const hit = raycastVoxels(o, d, 90);
    if (hit) {
      const [x, y, z] = hit.cell;
      if (inB(x, y, z)) grid[idx(x, y, z)] = EMPTY;
    }
  }

  // ---- drawing ----
  function drawWorld() {
    for (let y = 0; y < HEIGHT; y++) {
      for (let z = 0; z < ROWS; z++) {
        for (let x = 0; x < COLS; x++) {
          const t = grid[idx(x, y, z)];
          if (!t) continue;
          const b = BLOCK_BY_ID[t];
          if (t === DOOR) {
            const [wx, wz] = cellCenter(x, z);
            ren.box({ p: [wx, CELL * 0.475, wz], s: [CELL * 0.86, CELL * 0.95, 0.3], color: b.color });
            ren.box({ p: [wx + CELL * 0.28, CELL * 0.5, wz + 0.2], s: [0.12, 0.12, 0.12], color: '#facc15' });
            continue;
          }
          const cull = [
            inB(x + 1, y, z) && grid[idx(x + 1, y, z)],
            inB(x - 1, y, z) && grid[idx(x - 1, y, z)],
            inB(x, y + 1, z) && grid[idx(x, y + 1, z)],
            inB(x, y - 1, z) && grid[idx(x, y - 1, z)],
            inB(x, y, z + 1) && grid[idx(x, y, z + 1)],
            inB(x, y, z - 1) && grid[idx(x, y, z - 1)]
          ];
          ren.box({
            p: [(x + 0.5) * CELL, (y + 0.5) * CELL, (z + 0.5) * CELL],
            s: [CELL, CELL, CELL],
            color: b.color,
            alpha: b.alpha,
            cull
          });
        }
      }
    }
  }

  function drawTarget() {
    if (!target || target.mob) return;
    const [x, y, z] = target.cell;
    if (!inB(x, y, z)) return;
    const [wx, wz] = cellCenter(x, z);
    const p = [wx, (y + 0.5) * CELL, wz];
    if (target.place) {
      const b = BLOCKS[tool];
      if (b && b.id && canPlace(x, y, z)) {
        ren.box({ p, s: [CELL, CELL, CELL], color: b.color, alpha: 0.35 });
      }
      ren.boxOutline(p, [CELL, CELL, CELL], '#ffffff', 2);
    } else {
      ren.boxOutline(p, [CELL * 1.02, CELL * 1.02, CELL * 1.02], '#ef4444', 2.5);
    }
  }

  function drawMobs() {
    for (const m of mobs) {
      Char3D.drawMob(ren, m.type, m.x, m.z, m.walkT, m.yaw || 0);
      ren.shadow(m.x, m.z, 0.7);
      const maxHp = MOBS[m.type].hp;
      if (m.hp < maxHp) {
        ren.box({ p: [m.x, 2.35, m.z], s: [0.9 * m.hp / maxHp, 0.14, 0.14], color: '#22c55e' });
      }
    }
  }

  function drawPlayer() {
    const blink = player.invT > 0 && Math.floor(player.invT * 10) % 2 === 0;
    if (!blink) {
      Char3D.draw(ren, {
        x: player.x, y: 0, z: player.z, yaw: player.yaw,
        walkT: player.walkT, move: player.moving ? 1 : 0,
        colors: Core.data.char
      });
    }
    ren.shadow(player.x, player.z, 0.75);
  }

  function skyParams() {
    return night
      ? { skyTop: '#0f172a', skyBottom: '#1e293b', fog: '#1e293b', amb: 0.32, sunI: 0.18 }
      : { skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe', amb: 0.55, sunI: 0.55 };
  }

  function draw() {
    const [tx, tz] = [player.x, player.z + 1];
    orbit.update([tx, 1, tz]);
    ren.begin({ ...skyParams(), fogNear: 50, fogFar: 160 });
    ren.ground({ y: 0, size: 240, color: night ? '#14532d' : '#4ade80', grid: CELL, gridColor: 'rgba(0,0,0,0.10)' });
    drawWorld();
    drawTarget();
    drawMobs();
    drawPlayer();
    ren.label('🏗️ Стройка', [COLS * CELL / 2, HEIGHT * CELL + 2, ROWS * CELL / 2], { size: 13, color: '#fff' });
    ren.end();
  }

  // ---- HUD ----
  function updateHUD() {
    $('wave-info').textContent = wave.active
      ? `⚔ Атака! Осталось ${Math.ceil(wave.t)} с`
      : `Волна через ${Math.ceil(wave.t)} с`;
    $('build-hearts').textContent = '❤'.repeat(Math.min(3, Math.max(0, player.lives))) + '🖤'.repeat(Math.max(0, 3 - player.lives));
    const sh = $('build-shelter');
    sh.textContent = player.sheltered ? '🏠 Укрыт' : '';
    sh.style.display = player.sheltered ? 'block' : 'none';
  }

  let lastT = null, raf = null;
  function frame(now) {
    if (lastT === null) lastT = now;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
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
    raf = requestAnimationFrame(frame);
  }

  function setMsg(t) { $('build-msg').textContent = t; }

  // ---- input ----
  cv.addEventListener('pointerup', e => {
    if (e.button === 0 && !orbit.wasDrag() && !touchStick.wasDrag(e)) doAction(e);
  });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!orbit.wasDrag() && !touchStick.wasDrag(e)) doRemove(e);
  });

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

  // ---- side panel ----
  function buildPalette() {
    const pal = $('palette');
    const touchPal = $('build-touch-palette');
    pal.innerHTML = '';
    if (touchPal) touchPal.innerHTML = '';
    for (const [k, b] of Object.entries(BLOCKS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool' + (k === tool ? ' sel' : '');
      const sw = document.createElement('span');
      sw.className = 'sw';
      sw.style.background = b.color;
      btn.append(sw, b.name);
      btn.onclick = () => { tool = k; buildPalette(); };
      pal.append(btn);
      if (touchPal) {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'touch-tool' + (k === tool ? ' sel' : '');
        tb.dataset.tool = k;
        tb.title = b.name;
        tb.setAttribute('aria-label', b.name);
        tb.textContent = TOOL_ICONS[k] || b.name;
        tb.onclick = () => { tool = k; buildPalette(); };
        touchPal.append(tb);
      }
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

  function addHouse(name, cells) {
    const likes = rnd(11);
    const likers = [];
    for (let i = 0; i < likes; i++) likers.push(LIKERS[rnd(LIKERS.length)]);
    const gr = grade(cells);
    Core.data.houses.push({ name, cells, grade: gr ? gr.name : '—', likers });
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
      c.width = 176; c.height = 120;
      renderThumb(c, h.cells);
      const info = document.createElement('div');
      const likers = h.likers.length ? h.likers.join(', ') : 'пока никто';
      info.innerHTML = `<b></b><br>${h.grade}<br>❤️ ${h.likers.length}: ${likers}`;
      info.querySelector('b').textContent = h.name;
      d.append(c, info);
      box.append(d);
    });
  }

  function renderThumb(canvas, cells) {
    const r = new Engine.Renderer(canvas);
    r.begin({ skyTop: '#7dd3fc', skyBottom: '#e0f2fe', fog: '#e0f2fe', fogNear: 60, fogFar: 200, amb: 0.6, sunI: 0.5 });
    if (!cells.length) { r.end(); return; }
    let minX = 99, maxX = -99, minY = 99, maxY = -99, minZ = 99, maxZ = -99;
    for (const [x, y, z] of cells) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const cx = (minX + maxX + 1) / 2 * CELL, cy = (minY + maxY + 1) / 2 * CELL, cz = (minZ + maxZ + 1) / 2 * CELL;
    const size = Math.max(maxX - minX, maxY - minY, maxZ - minZ) + 2;
    Engine.lookAt(r.cam, [cx + size * CELL * 0.9, cy + size * CELL * 0.75, cz + size * CELL * 0.9], [cx, cy, cz]);
    r.cam.fov = 50;
    for (const [x, y, z, t] of cells) {
      const b = BLOCK_BY_ID[t];
      r.box({
        p: [(x + 0.5) * CELL, (y + 0.5) * CELL, (z + 0.5) * CELL],
        s: [CELL, CELL, CELL], color: b.color, alpha: b.alpha
      });
    }
    r.end();
  }

  function autoBuild(item) {
    busy = true;
    const cells = template(item.w, item.d);
    const [pcx, pcz] = cellOf(player.x, player.z);
    const blocked = cells.some(c => c[3] !== DOOR && c[0] === pcx && c[2] === pcz && c[1] === 0);
    if (blocked) {
      player.x = (Math.floor(COLS / 2) + 0.5) * CELL;
      player.z = (Math.floor(ROWS / 2) + 0.5) * CELL;
    }
    grid = new Uint8Array(COLS * HEIGHT * ROWS);
    cells.sort((a, b) => a[1] - b[1]);
    let i = 0;
    const iv = setInterval(() => {
      const [x, y, z, t] = cells[i++];
      grid[idx(x, y, z)] = t;
      if (i >= cells.length) {
        clearInterval(iv);
        busy = false;
        addHouse(item.name, cells);
        setMsg(`${item.name} построен автоматически!`);
      }
    }, 40);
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
    const cells = gridCells();
    const g = grade(cells);
    if (!g) { setMsg('Сначала построй что-нибудь!'); return; }
    Core.addCoins(g.coins);
    addHouse(`Дом ${Core.data.houses.length + 1}`, cells);
    setMsg(`${g.name}! Получено ${g.coins} 🪙. Дом опубликован.`);
    grid = new Uint8Array(COLS * HEIGHT * ROWS);
  };

  $('btn-clear').onclick = () => {
    grid = new Uint8Array(COLS * HEIGHT * ROWS);
  };

  $('btn-night').onclick = () => {
    night = !night;
    $('btn-night').textContent = night ? '🌙 Ночь' : '☀ День';
  };

  Core._build = {
    grade, template, spawnMob, isSheltered, gridCells,
    COLS, ROWS, HEIGHT, CELL, BLOCKS, MOBS,
    player: () => player,
    mobs: () => mobs,
    wave,
    setCell: (x, y, z, t) => { grid[idx(x, y, z)] = t; },
    getGrid: () => grid,
    setNight: v => { night = v; },
    screenPosOf: (wx, wy, wz) => ren.cam.project([wx, wy, wz])
  };

  Core.hook('build', {
    enter() {
      buildPalette();
      buildMobs();
      buildMarket();
      renderGallery();
      updateHUD();
      lastT = null;
      raf = requestAnimationFrame(frame);
    },
    leave() {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      dpad.clear();
      touchStick.reset();
    }
  });
})();