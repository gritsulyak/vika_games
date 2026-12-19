/* engine.js — минимальный 3D-рендерер коробок на canvas 2D, без зависимостей.
   Стиль: блочный «роблокс»-мир. Химик: painter's algorithm + отсечение спинок. */
const Engine = (() => {
  const NEAR = 0.12;

  function hexToRgb(hex) {
    hex = String(hex).trim();
    const m = hex.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) return [+m[1], +m[2], +m[3]];
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const n = parseInt(hex, 16);
    if (Number.isNaN(n)) return [255, 0, 255]; // явная магента вместо тихого NaN
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(c) {
    const h = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + h(c[0]) + h(c[1]) + h(c[2]);
  }
  function rgbStr(c, a = 1) {
    const r = Math.max(0, Math.min(255, c[0] | 0)), g = Math.max(0, Math.min(255, c[1] | 0)), b = Math.max(0, Math.min(255, c[2] | 0));
    return a >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
  }
  function mixRgb(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

  // directions of the 6 local face normals + corner indices (bit0=x+, bit1=y+, bit2=z+)
  const FACES = [
    { n: [1, 0, 0], c: [1, 3, 7, 5] },
    { n: [-1, 0, 0], c: [0, 2, 6, 4] },
    { n: [0, 1, 0], c: [2, 3, 7, 6] },
    { n: [0, -1, 0], c: [0, 1, 5, 4] },
    { n: [0, 0, 1], c: [4, 5, 7, 6] },
    { n: [0, 0, -1], c: [0, 1, 3, 2] }
  ];

  class Cam {
    constructor(fov = 60) {
      this.x = 0; this.y = 4; this.z = 10;
      this.yaw = 0;      // looking direction: (sin yaw * cos pitch, -sin pitch, cos yaw * cos pitch); pitch>0 = вниз
      this.pitch = 0.35;
      this.fov = fov;
      this.W = 1; this.H = 1; this.f = 1;
    }
    setViewport(w, h) { this.W = w; this.H = h; this.f = (h / 2) / Math.tan(this.fov * Math.PI / 360); }
    fwd() {
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      return [Math.sin(this.yaw) * cp, -sp, Math.cos(this.yaw) * cp];
    }
    // world point -> {x,y,z} camera space (z = depth) or null
    toCam(px, py, pz) {
      const vx = px - this.x, vy = py - this.y, vz = pz - this.z;
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const x1 = vx * cy - vz * sy;
      const z1 = vx * sy + vz * cy;
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      return { x: x1, y: vy * cp + z1 * sp, z: z1 * cp - vy * sp };
    }
    project(p) {
      const c = this.toCam(p[0], p[1], p[2]);
      if (c.z < NEAR) return null;
      return { x: this.W / 2 + this.f * c.x / c.z, y: this.H / 2 - this.f * c.y / c.z, z: c.z };
    }
    // screen pixel -> world ray {o, d}
    ray(sx, sy) {
      const xc = (sx - this.W / 2) / this.f, yc = (this.H / 2 - sy) / this.f;
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
      const vy = yc * cp - sp, z1 = yc * sp + cp;
      const vx = xc * cyaw + z1 * syaw, vz = -xc * syaw + z1 * cyaw;
      const l = Math.hypot(vx, vy, vz) || 1;
      return { o: [this.x, this.y, this.z], d: [vx / l, vy / l, vz / l] };
    }
  }

  class Renderer {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.cam = new Cam();
      this.faces = [];
      this.labels = [];
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.skyTop = '#7dd3fc'; this.skyBottom = '#e0f2fe';
      this.fog = [224, 242, 254];
      this.amb = 0.55; this.sunI = 0.55;
      this.sunDir = (() => { const l = Math.hypot(0.45, 0.85, 0.35); return [0.45 / l, 0.85 / l, 0.35 / l]; })();
      this.fogNear = 60; this.fogFar = 220;
      this.showGround = true;
    }

    resize() {
      const w = this.cv.clientWidth || this.cv.width, h = this.cv.clientHeight || this.cv.height;
      const W = Math.max(2, Math.round(w * this.dpr)), H = Math.max(2, Math.round(h * this.dpr));
      if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
      this.cam.setViewport(W, H);
    }

    begin(o = {}) {
      this.resize();
      const ctx = this.ctx;
      this.lines = this.lines || [];
      this.lines.length = 0;
      this.rings = this.rings || [];
      this.rings.length = 0;
      if (o.skyTop) this.skyTop = o.skyTop;
      if (o.skyBottom) this.skyBottom = o.skyBottom;
      if (o.fog) this.fog = hexToRgb(o.fog);
      if (o.amb !== undefined) this.amb = o.amb;
      if (o.sunI !== undefined) this.sunI = o.sunI;
      if (o.fogNear !== undefined) this.fogNear = o.fogNear;
      if (o.fogFar !== undefined) this.fogFar = o.fogFar;
      this.faces.length = 0;
      this.labels.length = 0;
      const g = ctx.createLinearGradient(0, 0, 0, this.cv.height);
      g.addColorStop(0, this.skyTop);
      g.addColorStop(1, this.skyBottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    }

    // box: {p:[x,y,z] center, s:[w,h,d], color, alpha?, ry?, rx?, rz?, cull?:[6]bool, stroke?, bias?}
    // rotation order: world = Ry(ry) * Rx(rx) * Rz(rz) * local
    // bias: сдвиг глубины для сортировки (больше = рисуется раньше, «дальше»);
    // спасает painter's algorithm: большие полы/стены не перекрывают мебель на них
    box(b) {
      const cam = this.cam;
      const hw = b.s[0] / 2, hh = b.s[1] / 2, hd = b.s[2] / 2;
      const ry = b.ry || 0, rx = b.rx || 0, rz = b.rz || 0;
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
      const p = b.p;
      // world-space rotated corners + camera-space
      const wc = [], cc = [];
      for (let i = 0; i < 8; i++) {
        const lx = (i & 1 ? hw : -hw), ly = (i & 2 ? hh : -hh), lz = (i & 4 ? hd : -hd);
        // Rz(rz): x' = x*c - y*s ; y' = x*s + y*c
        const x0 = lx * cz - ly * sz, y0 = lx * sz + ly * cz, z0 = lz;
        // Rx(rx): y' = y*c + z*s ; z' = -y*s + z*c
        const y1 = y0 * cx + z0 * sx, z1 = -y0 * sx + z0 * cx, x1 = x0;
        // Ry(ry): x' = x*c + z*s ; z' = -x*s + z*c
        const wx = x1 * cy + z1 * sy, wz = -x1 * sy + z1 * cy;
        wc.push([p[0] + wx, p[1] + y1, p[2] + wz]);
        cc.push(cam.toCam(p[0] + wx, p[1] + y1, p[2] + wz));
      }
      const base = typeof b.color === 'string' ? hexToRgb(b.color) : b.color;
      const alpha = b.alpha === undefined ? 1 : b.alpha;
      const camPos = [cam.x, cam.y, cam.z];
      for (let fi = 0; fi < 6; fi++) {
        if (b.cull && b.cull[fi]) continue;
        const F = FACES[fi];
        // world normal
        let nx = F.n[0], ny = F.n[1], nz = F.n[2];
        const nx0 = nx * cz - ny * sz, ny0 = nx * sz + ny * cz, nz0 = nz;
        let y1 = ny0 * cx + nz0 * sx, z1 = -ny0 * sx + nz0 * cx;
        const wnx = nx0 * cy + z1 * sy, wny = y1, wnz = -nx0 * sy + z1 * cy;
        // face center (average of corners)
        let fcx = 0, fcy = 0, fcz = 0;
        for (const k of F.c) { fcx += wc[k][0]; fcy += wc[k][1]; fcz += wc[k][2]; }
        fcx /= 4; fcy /= 4; fcz /= 4;
        // backface cull (skip for transparent boxes so glass shows depth)
        if (alpha >= 0.999) {
          const vx = camPos[0] - fcx, vy = camPos[1] - fcy, vz = camPos[2] - fcz;
          if (wnx * vx + wny * vy + wnz * vz <= 0) continue;
        }
        // gather camera-space pts, clip near plane
        let pts = F.c.map(k => cc[k]);
        pts = clipNear(pts);
        if (pts.length < 3) continue;
        // project
        const sp = [];
        let depth = 0;
        for (const q of pts) {
          sp.push([cam.W / 2 + cam.f * q.x / q.z, cam.H / 2 - cam.f * q.y / q.z]);
          depth += q.z;
        }
        depth /= pts.length;
        // shade
        const nl = wnx * this.sunDir[0] + wny * this.sunDir[1] + wnz * this.sunDir[2];
        const br = this.amb + this.sunI * Math.max(0, nl);
        let col = [base[0] * br, base[1] * br, base[2] * br];
        const ft = clamp01((depth - this.fogNear) / (this.fogFar - this.fogNear));
        if (ft > 0) col = mixRgb(col, this.fog, ft);
        this.faces.push({ d: depth + (b.bias || 0), sp, fill: rgbStr(col), alpha, stroke: b.stroke || null });
      }
    }

    // ground plane with optional grid
    ground(o) {
      if (o.alpha !== undefined && o.alpha < 0.999) return; // ground is opaque in practice
      const cam = this.cam, y = o.y || 0, S = o.size || 300;
      const col = hexToRgb(o.color || '#4ade80');
      // corners
      let pts = [
        cam.toCam(-S, y, -S), cam.toCam(S, y, -S), cam.toCam(S, y, S), cam.toCam(-S, y, S)
      ];
      pts = clipNear(pts);
      if (pts.length >= 3) {
        this.ctx.beginPath();
        pts.forEach((q, i) => {
          const x = cam.W / 2 + cam.f * q.x / q.z, sy = cam.H / 2 - cam.f * q.y / q.z;
          i ? this.ctx.lineTo(x, sy) : this.ctx.moveTo(x, sy);
        });
        this.ctx.closePath();
        // shade ground by sun (normal up)
        const nl = this.sunDir[1];
        const br = this.amb + this.sunI * Math.max(0, nl);
        this.ctx.fillStyle = rgbStr([col[0] * br, col[1] * br, col[2] * br]);
        this.ctx.fill();
      }
      if (o.grid) {
        const step = o.grid;
        const lim = Math.min(S, 200);
        for (let gx = -lim; gx <= lim; gx += step) {
          this.line([gx, y + 0.02, -lim], [gx, y + 0.02, lim], o.gridColor || 'rgba(0,0,0,0.12)');
        }
        for (let gz = -lim; gz <= lim; gz += step) {
          this.line([-lim, y + 0.02, gz], [lim, y + 0.02, gz], o.gridColor || 'rgba(0,0,0,0.12)');
        }
      }
    }

    // world-space line segment (stored, drawn in end())
    line(a, b, color = '#111', width = 1) {
      this.lines.push({ a, b, color, width });
    }

    // outline of a world-space box (12 edges)
    boxOutline(p, s, color = '#111', width = 2) {
      const [x, y, z] = p, [w, h, d] = s;
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const c = [];
      for (let i = 0; i < 8; i++) c.push([x + (i & 1 ? hw : -hw), y + (i & 2 ? hh : -hh), z + (i & 4 ? hd : -hd)]);
      const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
      for (const [i, j] of E) this.line(c[i], c[j], color, width);
    }

    // ground ring (selection marker)
    ring(x, z, r, color = '#facc15', width = 3, y = 0.05) {
      this.rings = this.rings || [];
      this.rings.push({ x, z, r, color, width, y });
    }

    // soft shadow blob on the ground
    shadow(x, z, r, y = 0.03) {
      const cam = this.cam;
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        const c = cam.toCam(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
        if (c.z < NEAR) return null;
        pts.push([cam.W / 2 + cam.f * c.x / c.z, cam.H / 2 - cam.f * c.y / c.z]);
      }
      const ctx = this.ctx;
      ctx.beginPath();
      pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.fill();
    }

    label(text, wp, o = {}) {
      this.labels.push({ text, wp, size: o.size || 13, color: o.color || '#111', stroke: o.stroke || 'rgba(255,255,255,0.9)', bold: o.bold !== false });
    }

    end() {
      const ctx = this.ctx;
      this.faces.sort((a, b) => b.d - a.d);
      for (const f of this.faces) {
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.moveTo(f.sp[0][0], f.sp[0][1]);
        for (let i = 1; i < f.sp.length; i++) ctx.lineTo(f.sp[i][0], f.sp[i][1]);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        if (f.stroke) { ctx.strokeStyle = f.stroke; ctx.lineWidth = 1; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      // lines & rings
      const cam = this.cam;
      const proj = q => {
        const c = cam.toCam(q[0], q[1], q[2]);
        if (c.z < NEAR) return null;
        return [cam.W / 2 + cam.f * c.x / c.z, cam.H / 2 - cam.f * c.y / c.z];
      };
      for (const l of this.lines) {
        let p = proj(l.a), q = proj(l.b);
        if (!p && !q) continue;
        if (!p || !q) {
          const ca = cam.toCam(l.a[0], l.a[1], l.a[2]), cb = cam.toCam(l.b[0], l.b[1], l.b[2]);
          if (ca.z < NEAR && cb.z < NEAR) continue;
          const t = (NEAR - ca.z) / (cb.z - ca.z);
          const mx = ca.x + (cb.x - ca.x) * t, my = ca.y + (cb.y - ca.y) * t;
          const mp = [cam.W / 2 + cam.f * mx / NEAR, cam.H / 2 - cam.f * my / NEAR];
          if (!p) p = mp; else q = mp;
        }
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
        ctx.strokeStyle = l.color;
        ctx.lineWidth = l.width * this.dpr;
        ctx.stroke();
      }
      for (const r of this.rings) {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= 16; i++) {
          const a = i / 16 * Math.PI * 2;
          const q = proj([r.x + Math.cos(a) * r.r, r.y, r.z + Math.sin(a) * r.r]);
          if (!q) { started = false; continue; }
          started ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
          started = true;
        }
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.width * this.dpr;
        ctx.stroke();
      }
      // labels on top
      for (const l of this.labels) {
        const c = cam.toCam(l.wp[0], l.wp[1], l.wp[2]);
        if (c.z < NEAR) continue;
        const x = cam.W / 2 + cam.f * c.x / c.z, y = cam.H / 2 - cam.f * c.y / c.z;
        const size = Math.max(9, l.size * this.dpr * Math.min(2.2, 14 / c.z));
        ctx.font = `${l.bold ? 'bold ' : ''}${size}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(2, size / 5);
        ctx.strokeStyle = l.stroke;
        ctx.strokeText(l.text, x, y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, x, y);
      }
    }
  }

  function clipNear(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ain = a.z >= NEAR, bin = b.z >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
      }
    }
    return out;
  }

  // shared third-person orbit camera control: drag to look, wheel to zoom
  // opts.touchTwoFinger: на телефоне один палец — джойстику ходьбы, камера — двумя пальцами (drag + pinch)
  function orbitControl(canvas, cam, opts = {}) {
    const st = { yaw: cam.yaw, pitch: cam.pitch, dist: opts.dist || 10, minPitch: 0.05, maxPitch: 1.35, minDist: opts.minDist || 4, maxDist: opts.maxDist || 22 };
    let dragging = false, pointerId = null, lx = 0, ly = 0, moved = 0, threshold = 6;
    const touches = new Map(); // pointerId -> {x, y} для жеста двумя пальцами
    let pinch = null;
    const clampDist = d => Math.max(st.minDist, Math.min(st.maxDist, d));
    const clampPitch = p => Math.max(st.minPitch, Math.min(st.maxPitch, p));
    const isTouch = e => e && (e.pointerType === 'touch' || e.pointerType === 'pen');
    canvas.addEventListener('pointerdown', e => {
      if (isTouch(e) && opts.touchTwoFinger) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        if (touches.size === 1) { moved = 0; pinch = null; }
        else if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinch = { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
          moved = 999; // жест камеры не считается тапом
        }
        return;
      }
      if (dragging) return; // одна активная точка вращения; второй палец не мешает
      if (e.button === 1 || e.button === 2 || (e.button === 0 && opts.dragButton === 0)) {
        dragging = true; pointerId = e.pointerId; threshold = isTouch(e) ? 14 : 6;
        lx = e.clientX; ly = e.clientY; moved = 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (isTouch(e) && opts.touchTwoFinger) {
        if (!touches.has(e.pointerId)) return;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size >= 2 && pinch) {
          const pts = [...touches.values()];
          const a = pts[0], b = pts[1];
          const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          st.yaw -= (cx - pinch.cx) * 0.006;
          st.pitch = clampPitch(st.pitch + (cy - pinch.cy) * 0.005);
          if (pinch.dist > 1 && dist > 1) st.dist = clampDist(st.dist * pinch.dist / dist);
          pinch = { cx, cy, dist };
          moved = 999;
        }
        return;
      }
      if (!dragging || e.pointerId !== pointerId) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      st.yaw -= dx * 0.006;
      st.pitch = clampPitch(st.pitch + dy * 0.005);
    });
    const up = e => {
      if (isTouch(e) && opts.touchTwoFinger) {
        touches.delete(e.pointerId);
        pinch = null;
        return;
      }
      if (!dragging) return;
      if (e && e.pointerId !== undefined && e.pointerId !== pointerId) return;
      dragging = false; pointerId = null;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      st.dist = clampDist(st.dist + e.deltaY * 0.01);
    }, { passive: false });
    // follow target
    st.update = target => {
      cam.yaw = st.yaw; cam.pitch = st.pitch;
      const cp = Math.cos(st.pitch);
      cam.x = target[0] + st.dist * Math.sin(st.yaw) * cp;
      cam.y = Math.max(0.6, target[1] + st.dist * Math.sin(st.pitch));
      cam.z = target[2] + st.dist * Math.cos(st.yaw) * cp;
      // look at target: derive yaw/pitch from offset
      const ox = target[0] - cam.x, oy = target[1] - cam.y, oz = target[2] - cam.z;
      const l = Math.hypot(ox, oy, oz) || 1;
      cam.yaw = Math.atan2(ox, oz);
      cam.pitch = Math.asin(Math.max(-1, Math.min(1, -oy / l)));
    };
    st.wasDrag = () => moved > threshold;
    return st;
  }

  function lookAt(cam, eye, target) {
    cam.x = eye[0]; cam.y = eye[1]; cam.z = eye[2];
    const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    cam.yaw = Math.atan2(dx, dz);
    cam.pitch = Math.asin(Math.max(-1, Math.min(1, -dy / l)));
  }

  return { Cam, Renderer, orbitControl, lookAt, hexToRgb, rgbToHex, rgbStr, mixRgb, clamp01, NEAR };
})();