/* char3d.js — блочные аватары в стиле Роблокс (R6-подобные): голова, торс, руки, ноги.
   Единица мира = 1; ячейка Строителя = 2; рост персонажа ≈ 1.9. */
const Char3D = (() => {
  const D = {
    legW: 0.32, legH: 0.55, legD: 0.32, legX: 0.19,
    torsoW: 0.85, torsoH: 0.62, torsoD: 0.48,
    armW: 0.26, armH: 0.55, armD: 0.26, armX: 0.56,
    headW: 0.66, headH: 0.56, headD: 0.6
  };
  const LEG_TOP = D.legH;                  // 0.55
  const TORSO_TOP = LEG_TOP + D.torsoH;    // 1.17
  const HEAD_CY = TORSO_TOP + D.headH / 2; // 1.45
  const HEIGHT = HEAD_CY + D.headH / 2 + 0.22; // ~1.95 с волосами

  // apply Ry(ry)*Rx(rx)*Rz(rz) to a local vector (same order as engine)
  function xf(v, rx = 0, ry = 0, rz = 0) {
    let [x, y, z] = v;
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x * c - y * s; y = x * s + y * c; x = nx; }
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y * c + z * s; z = -y * s + z * c; y = ny; }
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x * c + z * s; z = -x * s + z * c; x = nx; }
    return [x, y, z];
  }

  /* ch: {x, y, z, yaw, scale=1, walkT=0, move=0..1, colors:{shirt,pants,skin,hair},
         pose: 'walk'|'zombie'|'cheer'|'stand', hideFace?} */
  function draw(rnd, ch) {
    const s = ch.scale || 1;
    const yaw = ch.yaw || 0;
    const move = ch.move || 0;
    const t = ch.walkT || 0;
    const swing = Math.sin(t * 9) * 0.75 * move;
    const bob = Math.abs(Math.sin(t * 9)) * 0.05 * move;
    const px = ch.x, py = (ch.y || 0) + bob, pz = ch.z;
    const C = ch.colors;
    const pose = ch.pose || 'walk';

    const put = (local, size, color) => {
      const w = xf(local, 0, yaw, 0);
      rnd.box({
        p: [px + w[0] * s, py + w[1] * s, pz + w[2] * s],
        s: [size[0] * s, size[1] * s, size[2] * s],
        color, ry: yaw
      });
    };

    // torso
    put([0, LEG_TOP + D.torsoH / 2, 0], [D.torsoW, D.torsoH, D.torsoD], C.shirt);
    // head
    put([0, HEAD_CY, 0], [D.headW, D.headH, D.headD], C.skin);
    // hair: cap + back fringe
    put([0, HEAD_CY + D.headH / 2 + 0.09, 0], [D.headW + 0.06, 0.2, D.headD + 0.04], C.hair);
    put([0, HEAD_CY + 0.08, -(D.headD / 2 + 0.03)], [D.headW + 0.06, 0.34, 0.08], C.hair);
    if (!ch.hideFace) {
      const fz = D.headD / 2 + 0.02;
      put([-0.14, HEAD_CY + 0.05, fz], [0.09, 0.11, 0.04], '#111');
      put([0.14, HEAD_CY + 0.05, fz], [0.09, 0.11, 0.04], '#111');
      put([0, HEAD_CY - 0.12, fz], [0.2, 0.05, 0.04], '#7f1d1d');
    }

    // limbs (pivot-rotated)
    let legL = swing, legR = -swing;
    let armL = -swing * 0.85, armR = swing * 0.85;
    if (pose === 'zombie') { armL = 1.5; armR = 1.5; legL = legR = 0; }
    if (pose === 'cheer') { armL = armR = Math.PI; }
    limb(rnd, px, py, pz, s, yaw, [-D.legX, LEG_TOP, 0], [D.legW, D.legH, D.legD], C.pants, legL);
    limb(rnd, px, py, pz, s, yaw, [D.legX, LEG_TOP, 0], [D.legW, D.legH, D.legD], C.pants, legR);
    limb(rnd, px, py, pz, s, yaw, [-D.armX, TORSO_TOP - 0.04, 0], [D.armW, D.armH, D.armD], C.skin, armL);
    limb(rnd, px, py, pz, s, yaw, [D.armX, TORSO_TOP - 0.04, 0], [D.armW, D.armH, D.armD], C.skin, armR);
  }

  // a limb hanging from a pivot, rotated by rx (swing forward = positive), then yawed
  function limb(rnd, px, py, pz, s, yaw, pivotLocal, size, color, rx) {
    const off = xf([0, -size[1] / 2, 0], rx, 0, 0);
    const center = [pivotLocal[0] + off[0], pivotLocal[1] + off[1], pivotLocal[2] + off[2]];
    const w = xf(center, 0, yaw, 0);
    rnd.box({
      p: [px + w[0] * s, py + w[1] * s, pz + w[2] * s],
      s: [size[0] * s, size[1] * s, size[2] * s],
      color, ry: yaw, rx
    });
  }

  const MOB_COLORS = {
    zombie: { shirt: '#4d7c0f', pants: '#365314', skin: '#a3e635', hair: '#1f2937' },
    skeleton: { shirt: '#d1d5db', pants: '#9ca3af', skin: '#e5e7eb', hair: '#f9fafb' },
    thief: { shirt: '#111827', pants: '#0b1020', skin: '#1f2937', hair: '#000000' }
  };

  function drawMob(rnd, type, x, z, t, yaw = 0, scale = 1) {
    if (type === 'spider') return drawSpider(rnd, x, z, t, yaw, scale);
    const colors = MOB_COLORS[type] || MOB_COLORS.zombie;
    draw(rnd, {
      x, y: 0, z, yaw, scale,
      walkT: t, move: type === 'zombie' ? 0.6 : 0.8,
      colors, pose: type === 'zombie' ? 'zombie' : 'walk'
    });
  }

  function drawSpider(rnd, x, z, t, yaw, scale) {
    const s = scale;
    const bob = Math.sin(t * 8) * 0.06 * s;
    const y = 0.42 * s + bob;
    const w = xf([0, 0, 0], 0, yaw, 0);
    const cx = x + w[0], cz = z + w[2];
    rnd.box({ p: [cx, y, cz], s: [0.78 * s, 0.44 * s, 0.95 * s], color: '#374151', ry: yaw });
    const hf = xf([0, 0.06 * s, 0.62 * s], 0, yaw, 0);
    rnd.box({ p: [cx + hf[0], y + hf[1], cz + hf[2]], s: [0.42 * s, 0.36 * s, 0.4 * s], color: '#1f2937', ry: yaw });
    for (const ex of [-0.1, 0.1]) {
      const e = xf([ex * s, 0.1 * s, 0.83 * s], 0, yaw, 0);
      rnd.box({ p: [cx + e[0], y + e[1], cz + e[2]], s: [0.08 * s, 0.08 * s, 0.04 * s], color: '#ef4444', ry: yaw });
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const pz = (-0.3 + i * 0.2) * s;
        const pivot = xf([side * 0.36 * s, 0.1 * s, pz], 0, yaw, 0);
        const off = xf([0, -0.3 * s, 0], 0, 0, side * 0.95);
        rnd.box({
          p: [cx + pivot[0] + off[0], y + pivot[1] + off[1], cz + pivot[2] + off[2]],
          s: [0.09 * s, 0.62 * s, 0.09 * s], color: '#111827', ry: yaw, rz: side * 0.95
        });
      }
    }
  }

  return { draw, drawMob, drawSpider, HEIGHT, D };
})();