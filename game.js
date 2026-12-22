// Екран: малювання, керування, камера, меню. Правила гри — у sim.js, рівні — у levels.js.
(() => {
  'use strict';

  const { WORLD, STEP, SLING, SHOTS, createSim, clampPull, flightPath } = SlingSim;
  const LEVELS = SLING_LEVELS;
  const Sound = SlingSound;

  const FULL_PULL_PX = 110;         // на малому екрані повний натяг не коротший за цей рух пальця
  const COLORS = {
    glass: { fill: '#9fd3dd', shard: '#d9f1f4' },
    wood:  { fill: '#b07a45', shard: '#8f5f32' },
    brick: { fill: '#c4623f', shard: '#a84d2f' },
    stone: { fill: '#9a9aa6', shard: '#7d7d8a' },
    slab:  { fill: '#cbbfae', shard: '#a89c8b' },
    roof:  { fill: '#6d4a63', shard: '#54374c' },
    tnt:   { fill: '#d23b2c', shard: '#f0a81c' },
  };
  const INK = '#2b2233', PAPER = '#fff4e2';

  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------------------------------------------------------------- Збереження

  const STORE = 'slingshot-siege';
  const saved = (() => {
    try {
      const data = JSON.parse(localStorage.getItem(STORE)) || {};
      return { stars: data.stars || {}, muted: !!data.muted };
    } catch { return { stars: {}, muted: false }; }
  })();
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* приватний режим: граємо без збереження */ }
  }
  const isOpen = i => i === 0 || !!saved.stars[LEVELS[i - 1].id];

  // ---------------------------------------------------------------- Стан екрана

  let sim, levelIndex, selected;
  let aim = null;                   // { id, startX, startY, x, y } — x, y це точка каменя у світі
  let shards = [], puffs = [], flashes = [], trail = [];
  let shake = 0, lastDamage = -1;
  const view = { w: 0, h: 0, dpr: 1, scale: 1, x: 0, y: 0 };

  function startLevel(i) {
    levelIndex = i;
    sim = createSim(LEVELS[i]);
    selected = Object.keys(sim.ammo)[0];
    shards = []; puffs = []; flashes = []; trail = [];
    shake = 0; lastDamage = -1;
    cancelAim();
    if ($('result').open) $('result').close();
    if ($('menu').open) $('menu').close();
    $('levelName').textContent = `${i + 1}. ${sim.level.name}`;
    $('goal').style.left = `${sim.level.goal * 100}%`;
    document.querySelector('meta[name=theme-color]').content = sim.level.sky[0];
    document.body.style.background = sim.level.land;
    Object.assign(view, cameraTarget());
    buildTray();
    showHint(i === 0 ? 'Потягни будь-де назад і відпусти' : newShotHint());
  }

  // Перша поява снаряда з особливою дією — підказка до пострілу
  function newShotHint() {
    const kind = Object.keys(sim.ammo).find(k => SHOTS[k].tap);
    return kind ? `${SHOTS[kind].name}: торкнись у польоті, щоб ${SHOTS[kind].tap}` : '';
  }

  function showHint(text) {
    if (text) $('hint').textContent = text;
    $('hint').classList.toggle('off', !text);
  }

  // ---------------------------------------------------------------- Панель

  function buildTray() {
    $('tray').replaceChildren(...Object.keys(sim.ammo).map(kind => {
      const button = document.createElement('button');
      const icon = document.createElement('canvas'), count = document.createElement('i');
      button.type = 'button';
      button.dataset.kind = kind;
      button.title = SHOTS[kind].name;
      icon.width = icon.height = 132;
      const c = icon.getContext('2d');
      c.scale(2.2, 2.2); c.translate(30, 30);
      drawShot(c, kind, SHOTS[kind].r * 0.92);
      button.append(icon, count);
      button.addEventListener('click', () => select(kind));
      return button;
    }));
    updateTray();
  }

  function updateTray() {
    if (!sim.ammo[selected]) selected = Object.keys(sim.ammo).find(k => sim.ammo[k]) || selected;
    for (const button of $('tray').children) {
      const kind = button.dataset.kind, left = sim.ammo[kind];
      button.disabled = !left;
      button.setAttribute('aria-pressed', String(kind === selected && left > 0));
      button.setAttribute('aria-label', `${SHOTS[kind].name}, залишилось ${left}`);
      button.lastChild.textContent = left;
    }
  }

  function select(kind) {
    if (!sim.ammo[kind]) return;
    selected = kind;
    updateTray();
    if (SHOTS[kind].tap) showHint(`${SHOTS[kind].name}: торкнись у польоті, щоб ${SHOTS[kind].tap}`);
  }

  function updateDamage() {
    if (sim.damage === lastDamage) return;
    lastDamage = sim.damage;
    $('fill').style.width = `${sim.damage * 100}%`;
    $('percent').textContent = `${Math.floor(sim.damage * 100)}%`;
  }

  function setStars(node, n) {
    const on = Array.from({ length: n }, () => Object.assign(document.createElement('b'), { textContent: '★' }));
    node.replaceChildren(...on, '★'.repeat(3 - n));
    node.setAttribute('aria-label', `Зірок: ${n} з 3`);
  }

  function showResult({ won, stars }) {
    const { level, fired, damage } = sim, last = levelIndex === LEVELS.length - 1;
    if (won && stars > (saved.stars[level.id] || 0)) { saved.stars[level.id] = stars; save(); }
    $('resultStars').hidden = !won;
    setStars($('resultStars'), stars);
    $('resultTitle').textContent = !won ? 'Будівля встояла' : last ? 'Це була остання будівля!' : 'Будівлю знесено!';
    $('resultText').textContent = !won
      ? `Зруйновано ${Math.floor(damage * 100)}%, а треба ${Math.round(level.goal * 100)}%`
      : stars === 3 ? `Витрачено снарядів: ${fired}` : `Витрачено снарядів: ${fired}. Для трьох зірок — не більше ${level.par}`;
    $('next').hidden = !won;
    $('next').textContent = last ? 'До рівнів' : 'Далі';
    $('again').classList.toggle('quiet', won);
    showHint('');
    if (!$('menu').open) $('result').show();
    (won ? $('next') : $('again')).focus({ preventScroll: true });
    Sound.play(won ? 'win' : 'lose');
  }

  function openMenu() {
    cancelAim();
    $('levels').replaceChildren(...LEVELS.map((level, i) => {
      const button = document.createElement('button'), stars = document.createElement('span');
      button.type = 'button';
      button.disabled = !isOpen(i);
      button.append(`${i + 1}. ${level.name}`, stars);
      stars.className = 'stars';
      setStars(stars, saved.stars[level.id] || 0);
      stars.setAttribute('role', 'img');
      if (i === levelIndex) button.setAttribute('aria-current', 'true');
      if (button.disabled) { stars.removeAttribute('role'); stars.removeAttribute('aria-label'); stars.textContent = 'закрито'; stars.style.cssText = 'font-size:14px;letter-spacing:0;color:inherit'; }
      button.addEventListener('click', () => startLevel(i));
      return button;
    }));
    $('menu').showModal();
    $('levels').children[levelIndex].focus({ preventScroll: true });
  }

  function setMuted(value) {
    saved.muted = value;
    Sound.setMuted(value);
    $('mute').setAttribute('aria-pressed', String(value));
    save();
  }

  // ---------------------------------------------------------------- Керування

  // Тягнути можна з будь-якого місця: рахується зсув від точки дотику, тож палець не закриває камінь
  function pullFrom(e) {
    const k = Math.max(view.scale, FULL_PULL_PX / SLING.maxPull);
    return clampPull((e.clientX - aim.startX) / k, (e.clientY - aim.startY) / k);
  }
  const pullSize = () => Math.hypot(aim.x - SLING.x, aim.y - SLING.y) / SLING.maxPull;

  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') Sound.unlock();
    if (aim || e.button !== 0) return;
    if (sim.canAct()) { sim.act(); return; }
    if (sim.phase !== 'ready') return;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('aiming');
    aim = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: SLING.x, y: SLING.y, creak: 0 };
  });

  canvas.addEventListener('pointermove', e => {
    if (!aim || e.pointerId !== aim.id) return;
    Object.assign(aim, pullFrom(e));
    const pull = pullSize();
    if (Math.abs(pull - aim.creak) > 0.07) { aim.creak = pull; Sound.play('stretch', pull); }
  });

  canvas.addEventListener('pointerup', e => {
    Sound.unlock();                 // для дотику браузер дозволяє звук лише тут, а не на pointerdown
    if (!aim || e.pointerId !== aim.id) return;
    Object.assign(aim, pullFrom(e));
    const p = { x: aim.x, y: aim.y }, enough = pullSize() * SLING.maxPull >= SLING.minPull;
    cancelAim();
    if (enough && sim.fire(selected, p)) {
      trail = [];
      showHint('');
      updateTray();
    }
  });

  canvas.addEventListener('pointercancel', cancelAim);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  function cancelAim() {
    aim = null;
    canvas.classList.remove('aiming');
  }

  $('restart').addEventListener('click', () => startLevel(levelIndex));
  $('again').addEventListener('click', () => startLevel(levelIndex));
  $('next').addEventListener('click', () => {
    if (levelIndex + 1 < LEVELS.length) startLevel(levelIndex + 1);
    else openMenu();
  });
  $('openMenu').addEventListener('click', openMenu);
  $('closeMenu').addEventListener('click', () => $('menu').close());
  $('mute').addEventListener('click', () => { Sound.unlock(); setMuted(!saved.muted); });

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('menu').open) return;
    const kind = /^Digit[1-4]$/.test(e.code) && Object.keys(sim.ammo)[e.code.at(-1) - 1];
    if (kind) select(kind);
    else if (e.code === 'KeyR') startLevel(levelIndex);
    else if (e.code === 'Escape') cancelAim();
    else if (e.code === 'Space' && !e.target.closest('button') && sim.act()) e.preventDefault();
  });

  // ---------------------------------------------------------------- Камера

  // Горизонтально видно весь світ. Вертикально екран вузький, тому кадр підганяється
  // під рогатку й будівлю, а поки снаряд летить — наближається до будівлі.
  function cameraTarget() {
    const { w, h } = view;
    if (w > h * 1.1) {
      const scale = Math.min(w / WORLD.w, h / WORLD.h);
      return { scale, x: (w - WORLD.w * scale) / 2, y: (h - WORLD.h * scale) / 2 };
    }
    let left = 78, right = sim.bounds.right + 45;
    const ball = sim.phase !== 'ready' && sim.balls.at(-1);
    if (ball && !calmMotion.matches) {
      left = Math.max(left, Math.min(ball.body.position.x - 130, sim.bounds.left - 150));
      right += 45;
    }
    const scale = Math.min(w / (right - left), h * 0.5 / (WORLD.ground - sim.bounds.top + 60));
    return { scale, x: (w - (right + left) * scale) / 2, y: h * 0.66 - WORLD.ground * scale };
  }

  function moveCamera(dt) {
    const target = cameraTarget(), k = 1 - Math.exp(-dt / 220);
    for (const key of ['scale', 'x', 'y']) view[key] += (target[key] - view[key]) * k;
  }

  function resize() {
    view.dpr = Math.min(devicePixelRatio || 1, 2.5);
    view.w = innerWidth; view.h = innerHeight;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    if (sim) Object.assign(view, cameraTarget());
  }

  // ---------------------------------------------------------------- Ефекти

  const spread = n => (Math.random() - 0.5) * n;

  function addShards({ kind, x, y, w, h, angle, vx, vy }) {
    const cos = Math.cos(angle), sin = Math.sin(angle), count = Math.min(22, 6 + Math.round(w * h / 450));
    for (let i = 0; i < count; i++) {
      const dx = spread(w), dy = spread(h);
      shards.push({
        x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos,
        vx: vx * 0.5 + spread(7), vy: vy * 0.5 - Math.random() * 6,
        a: Math.random() * 6, va: spread(0.4), size: 5 + Math.random() * 10, life: 1, color: COLORS[kind].shard,
      });
    }
    if (kind !== 'glass') for (let i = 0; i < 3; i++) addPuff(x + spread(w), y + spread(h), 16 + Math.random() * 16, '#e9d9c4');
    if (shards.length > 500) shards.splice(0, shards.length - 500);
  }

  function addPuff(x, y, r, color) {
    if (puffs.length > 120) puffs.shift();
    puffs.push({ x, y, r, color, vx: spread(1.6), vy: -Math.random() * 0.9, life: 1 });
  }

  function onEvent(e) {
    if (e.type === 'hit') {
      Sound.play('hit', e.kind, e.impulse);
      shake = Math.min(10, shake + e.impulse * 0.05);
      if (e.impulse > 14) addPuff(e.x, e.y, 8 + Math.min(16, e.impulse / 4), '#efe0ca');
    } else if (e.type === 'break') {
      Sound.play('break', e.kind);
      addShards(e);
    } else if (e.type === 'boom') {
      Sound.play('boom');
      shake = 22;
      flashes.push({ x: e.x, y: e.y, r: e.radius, life: 1 });
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 7, d = Math.random() * e.radius * 0.6;
        addPuff(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 20 + Math.random() * 34, i % 3 ? '#5b4b55' : '#f3a33a');
      }
    } else if (e.type === 'fire' || e.type === 'split') {
      Sound.play(e.type);
    } else if (e.type === 'over') {
      showResult(e);
    }
  }

  function step() {
    sim.step();
    for (const e of sim.drain()) onEvent(e);

    const shot = sim.balls.at(-1);
    if (sim.phase === 'flying' && shot && shot.contactAt === null && shot.kind !== 'fragment') {
      const { x, y } = shot.body.position, prev = trail.at(-1);
      if (!prev || Math.hypot(x - prev.x, y - prev.y) > 34) trail.push({ x, y });
    }

    const k = STEP / (1000 / 60);
    shake *= 0.94;
    for (const s of shards) {
      s.vy += 0.28 * k; s.x += s.vx * k; s.y += s.vy * k; s.a += s.va * k;
      if (s.y > WORLD.ground - 3) { s.y = WORLD.ground - 3; s.vy *= -0.3; s.vx *= 0.7; s.va *= 0.6; }
      s.life -= STEP / 1900;
    }
    for (const p of puffs) { p.x += p.vx * k; p.y += p.vy * k; p.r += 0.35 * k; p.life -= STEP / 900; }
    for (const f of flashes) f.life -= STEP / 320;
    const alive = p => p.life > 0;
    shards = shards.filter(alive); puffs = puffs.filter(alive); flashes = flashes.filter(alive);
  }

  // ---------------------------------------------------------------- Малювання

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }

  function drawScene() {
    const { sky, land, hills } = sim.level, { w, h, scale } = view;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    const horizon = view.y + WORLD.ground * scale;
    const gradient = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.forEach((color, i) => gradient.addColorStop([0, 0.6, 1][i], color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, horizon + 1);

    ctx.fillStyle = 'rgb(255 244 214 / .75)';
    circle(ctx, w * 0.45, horizon * 0.42, Math.min(w, h) * 0.085); ctx.fill();

    ctx.fillStyle = hills;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= w + 12; x += 12) {
      const t = (x - view.x) / scale;
      ctx.lineTo(x, horizon - (70 + 34 * Math.sin(t / 190 + levelIndex) + 20 * Math.sin(t / 83 + levelIndex * 2)) * scale);
    }
    ctx.lineTo(w, horizon);
    ctx.fill();

    ctx.fillStyle = land;
    ctx.fillRect(0, horizon, w, h - horizon);
    ctx.fillStyle = 'rgb(255 244 226 / .16)';
    ctx.fillRect(0, horizon, w, 10 * scale);

    const jolt = calmMotion.matches ? 0 : shake * scale;
    ctx.translate(view.x + spread(jolt), view.y + spread(jolt));
    ctx.scale(scale, scale);
  }

  function drawBlock({ kind, w, h, body, hp, maxHp, fuse }) {
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.fillStyle = fuse ? PAPER : COLORS[kind].fill;
    ctx.fillRect(-w / 2, -h / 2, w, h);

    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgb(43 34 51 / .28)';
    ctx.beginPath();
    if (kind === 'brick') {
      for (let y = -h / 2 + 13, odd = 0; y < h / 2; y += 13, odd ^= 1) {
        ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y);
        const x = odd ? -w / 6 : w / 6;
        ctx.moveTo(x, y - 13); ctx.lineTo(x, y);
      }
    } else if (kind === 'glass') {
      ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2);
      ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0);
    } else if (kind === 'roof') {
      for (let x = -w / 2 + 24; x < w / 2; x += 24) { ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); }
    } else if (kind === 'wood') {
      const along = w > h, size = along ? h : w, n = Math.max(2, Math.round(size / 14));
      for (let i = 1; i < n; i++) {
        const t = -size / 2 + i * size / n;
        if (along) { ctx.moveTo(-w / 2, t); ctx.lineTo(w / 2, t); } else { ctx.moveTo(t, -h / 2); ctx.lineTo(t, h / 2); }
      }
    } else if (kind === 'stone') {
      const rows = Math.max(1, Math.round(h / 30));
      for (let i = 0; i < rows; i++) {
        const y = -h / 2 + i * h / rows, x = i % 2 ? -w / 7 : w / 7;
        if (i) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); }
        ctx.moveTo(x, y); ctx.lineTo(x, y + h / rows);
      }
    }
    ctx.stroke();
    if (kind === 'tnt') {
      ctx.fillStyle = PAPER;
      ctx.fillRect(-w / 2, -9, w, 18);
      ctx.fillStyle = INK;
      ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 1);
    }

    // Тріщини з'являються, коли блок утратив помітну частину міцності
    const wear = 1 - hp / maxHp;
    if (wear > 0.15) {
      ctx.strokeStyle = `rgb(43 34 51 / ${Math.min(0.85, 0.35 + wear * 0.5)})`;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.2); ctx.lineTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.1, -h * 0.18); ctx.lineTo(w * 0.5, h * 0.12);
      if (wear > 0.5) { ctx.moveTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.05, h * 0.5); ctx.moveTo(w * 0.1, -h * 0.18); ctx.lineTo(-w * 0.05, -h * 0.5); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgb(43 34 51 / .55)';
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    ctx.restore();
  }

  function ball(c, r, fill, shine) {
    c.fillStyle = fill; circle(c, 0, 0, r); c.fill();
    c.fillStyle = shine; circle(c, -r * 0.3, -r * 0.34, r * 0.32); c.fill();
  }

  // Малює снаряд у центрі координат; ним же намальовані кнопки вибору
  function drawShot(c, kind, r) {
    if (kind === 'heavy') {
      ball(c, r, '#23202b', '#5d5869');
    } else if (kind === 'bomb') {
      c.strokeStyle = '#c99a5b'; c.lineWidth = r * 0.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(r * 0.5, -r * 0.75); c.quadraticCurveTo(r * 0.8, -r * 1.3, r * 1.15, -r * 1.1); c.stroke();
      c.fillStyle = '#f0a81c'; circle(c, r * 1.15, -r * 1.1, r * 0.22); c.fill();
      ball(c, r, '#8e2a20', '#d8705c');
    } else if (kind === 'triple') {
      for (const [x, y] of [[-0.46, 0.34], [0.46, 0.34], [0, -0.46]]) {
        c.save(); c.translate(x * r, y * r); ball(c, r * 0.54, '#2f6f74', '#7fc0bf'); c.restore();
      }
    } else if (kind === 'fragment') {
      ball(c, r, '#2f6f74', '#7fc0bf');
    } else {
      ball(c, r, '#857e90', '#bdb6c8');
    }
  }

  function drawShotAt(kind, r, x, y, angle = 0) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    drawShot(ctx, kind, r);
    ctx.restore();
  }

  function drawSling() {
    const loaded = sim.phase === 'ready' && sim.ammo[selected] > 0;
    const p = aim || (loaded ? SLING : { x: SLING.x, y: SLING.y + 14 });
    const back = { x: SLING.x + 30, y: SLING.y - 8 }, front = { x: SLING.x - 30, y: SLING.y - 8 };
    const r = loaded ? SHOTS[selected].r : 0;

    const band = from => {
      ctx.strokeStyle = '#7e2d20'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(p.x - (aim ? r * 0.5 : 0), p.y); ctx.stroke();
    };
    band(back);
    ctx.strokeStyle = '#6b4327'; ctx.lineWidth = 20; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(SLING.x, WORLD.ground); ctx.lineTo(SLING.x, SLING.y + 70); ctx.lineTo(back.x, back.y);
    ctx.moveTo(SLING.x, SLING.y + 70); ctx.lineTo(front.x, front.y);
    ctx.stroke();
    if (loaded) drawShotAt(selected, r, p.x, p.y);
    band(front);
  }

  function drawAimLine() {
    if (!aim || pullSize() * SLING.maxPull < SLING.minPull) return;
    ctx.fillStyle = PAPER;
    flightPath(selected, aim, 84).forEach((p, i) => {
      if ((i + 1) % 6) return;
      ctx.globalAlpha = 1 - i / 100;
      circle(ctx, p.x, p.y, 7 - i / 22); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    drawScene();

    // Слід попереднього пострілу допомагає пристрілятися
    ctx.fillStyle = 'rgb(43 34 51 / .22)';
    for (const p of trail) { circle(ctx, p.x, p.y, 4.5); ctx.fill(); }

    for (const block of sim.blocks) if (!block.broken) drawBlock(block);
    for (const { kind, r, body } of sim.balls) drawShotAt(kind, r, body.position.x, body.position.y, body.angle);

    for (const s of shards) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, s.life * 2);
      ctx.translate(s.x, s.y); ctx.rotate(s.a);
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.7);
      ctx.restore();
    }
    for (const p of puffs) {
      ctx.globalAlpha = p.life * 0.5;
      ctx.fillStyle = p.color;
      circle(ctx, p.x, p.y, p.r); ctx.fill();
    }
    for (const f of flashes) {
      ctx.globalAlpha = f.life * 0.8;
      ctx.fillStyle = '#ffe9b8';
      circle(ctx, f.x, f.y, f.r * (1 - f.life * f.life) * 0.7); ctx.fill();
      ctx.strokeStyle = PAPER; ctx.lineWidth = 10 * f.life;
      circle(ctx, f.x, f.y, f.r * (1.1 - f.life * 0.8)); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    drawAimLine();
    drawSling();
  }

  // ---------------------------------------------------------------- Цикл

  let last = performance.now(), debt = 0;
  function frame(now) {
    const dt = Math.min(now - last, 100);   // після згорнутої вкладки не надолужуємо час
    last = now;
    if (!$('menu').open) debt += dt;        // під меню гра на паузі
    while (debt >= STEP) { step(); debt -= STEP; }
    moveCamera(dt);
    updateDamage();
    draw();
    requestAnimationFrame(frame);
  }

  addEventListener('resize', resize);
  resize();
  setMuted(saved.muted);
  const firstOpen = LEVELS.findIndex((level, i) => isOpen(i) && !saved.stars[level.id]);
  startLevel(Math.max(0, firstOpen));
  requestAnimationFrame(frame);

  // Для налагодження з консолі
  window.slingshot = {
    get sim() { return sim; },
    get view() { return { ...view }; },
    startLevel, select,
    step(n = 1) { while (n--) step(); updateDamage(); draw(); },
    toScreen: (x, y) => ({ x: view.x + x * view.scale, y: view.y + y * view.scale }),
  };
})();
