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

function charFrom(style, name) {
  const s = STYLES[style];
  return { name, style, shirt: s.shirt, pants: s.pants, skin: s.skin, hair: s.hair };
}

function drawCharacter(ctx, x, y, c, u) {
  const r = (dx, dy, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x + dx * u, y + dy * u, w * u, h * u); };
  r(2, 0, 8, 8, c.skin);
  r(2, 0, 8, 3, c.hair);
  r(3, 4, 2, 2, '#111');
  r(7, 4, 2, 2, '#111');
  r(2, 8, 8, 8, c.shirt);
  r(0, 8, 2, 8, c.skin);
  r(10, 8, 2, 8, c.skin);
  r(2, 16, 4, 6, c.pants);
  r(6, 16, 4, 6, c.pants);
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
  const KEY = 'zakulisye-save-v1';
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
    $(id).addEventListener('input', e => { draft[k] = e.target.value; paint(); });
  }
  $('char-name').addEventListener('input', e => {
    draft.name = e.target.value.trim() || 'Игрок';
    paint();
  });

  function fill() {
    $('char-name').value = draft.name;
    for (const [id, k] of Object.entries(fields)) $(id).value = draft[k];
    paint();
  }

  function paint() {
    const cv = $('preview');
    const x = cv.getContext('2d');
    x.clearRect(0, 0, cv.width, cv.height);
    drawCharacter(x, (cv.width - 96) / 2, 30, draft, 8);
    x.fillStyle = '#111';
    x.font = 'bold 20px sans-serif';
    x.textAlign = 'center';
    x.fillText(draft.name, cv.width / 2, 290);
  }

  $('btn-save-char').onclick = () => {
    Core.data.char = draft;
    Core.data.created = true;
    Core.save();
    Core.go('hub');
  };

  Core.hook('create', { enter() { draft = JSON.parse(JSON.stringify(Core.data.char)); fill(); } });
  Core.hook('hub', { enter() { $('hub-hello').textContent = `Привет, ${Core.data.char.name}!`; } });
})();

$('btn-play').onclick = () => Core.go(Core.data.created ? 'hub' : 'create');
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => Core.go(b.dataset.go)));
Core.renderCoins();
