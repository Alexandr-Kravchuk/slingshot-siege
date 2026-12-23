// Екран: малювання, керування, камера, меню. Правила гри — у sim.js, рівні — у levels.js.
(() => {
  'use strict';

  const { WORLD, STEP, SLING, WEAPONS, createSim, clampPull, flightPath } = SlingSim;
  const LEVELS = SLING_LEVELS;
  const Sound = SlingSound, Art = SlingArt;

  const FULL_PULL_PX = 110;         // на малому екрані повний натяг не коротший за цей рух пальця
  const MAX_PIXELS = 8.3e6;         // на 4K і 5K малюємо не більше за 3840×2160, щоб не втрачати плавність
  const PORTRAIT_SHIFT = 280;       // у вузькому екрані будівля стоїть ближче, тож і виглядає більшою
  const LANDSCAPE_SHIFT = -200;      // додатковий простір для польоту на широкому екрані телефона
  const compact = matchMedia('(orientation: landscape) and (max-height: 520px), (orientation: landscape) and (pointer: coarse)');
  const hud = document.querySelector('.hud');
  const COLORS = {
    armor: { fill: '#687887', shard: '#394453' },
    glass: { fill: '#9fd3dd', shard: '#d9f1f4' },
    wood:  { fill: '#b07a45', shard: '#8f5f32' },
    brick: { fill: '#c4623f', shard: '#a84d2f' },
    stone: { fill: '#9a9aa6', shard: '#7d7d8a' },
    slab:  { fill: '#cbbfae', shard: '#a89c8b' },
    masonry: { fill: '#c8482f', shard: '#a83a26' },
    rampart: { fill: '#a93a2b', shard: '#872c20' },
    roof:  { fill: '#6d4a63', shard: '#54374c' },
    tnt:   { fill: '#d23b2c', shard: '#f0a81c' },
  };
  const INK = '#2b2233', PAPER = '#fff4e2';

  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------------------------------------------------------------- Збереження

  const STORE = 'slingshot-siege-2';    // нова версія рівнів — нові зірки
  const saved = (() => {
    try {
      const data = JSON.parse(localStorage.getItem(STORE)) || {};
      return { stars: data.stars || {}, language: data.language };
    } catch { return { stars: {} }; }
  })();
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* приватний режим: граємо без збереження */ }
  }
  const isOpen = i => i === 0 || !!saved.stars[LEVELS[i - 1].id];

  // ---------------------------------------------------------------- Стан екрана

  let sim, levelIndex, selected, text, hintKey;
  const languageMenus = document.querySelectorAll('.language');

  function updateLevelName() {
    $('levelName').textContent = `${levelIndex + 1}/${LEVELS.length} · ${text.buildings[sim.level.id]}`;
  }

  function updateSoundLabel() {
    const label = muted ? text.unmute : text.mute;
    $('mute').title = label;
    $('mute').setAttribute('aria-label', label);
  }

  function setLanguage(code) {
    text = SlingLanguages.messages[code];
    document.documentElement.lang = code;
    document.title = `${text.title} ${text.subtitle}`;
    document.querySelector('meta[name=description]').content = text.description;
    document.querySelector('meta[name=apple-mobile-web-app-title]').content = text.title;
    for (const menu of languageMenus) {
      menu.value = code;
      menu.setAttribute('aria-label', text.language);
    }
    $('startTitle').replaceChildren(text.title + ' ', Object.assign(document.createElement('span'), { textContent: text.subtitle }));
    $('play').textContent = text.play;
    $('again').textContent = text.again;
    $('menuTitle').textContent = text.levels;
    $('closeMenu').textContent = text.close;
    $('openMenu').title = text.levels;
    $('restart').title = text.restart + ' (R)';
    $('openMenu').setAttribute('aria-label', text.levels);
    $('restart').setAttribute('aria-label', text.restart);
    $('game').setAttribute('aria-label', text.field);
    $('tray').setAttribute('aria-label', text.tray);
    updateSoundLabel();
    if (!sim) return;
    updateLevelName();
    buildTray();
    showHint(hintKey);
    if ($('menu').open) renderLevels();
    if ($('result').open) renderResult(sim);
    fitCamera();
  }
  let aim = null;                   // { id, startX, startY, x, y } — x, y це точка каменя у світі
  let shards = [], puffs = [], flashes = [], trail = [];
  let clock = 0, recoil = 0, sparks = [];
  let shake = 0, lastDamage = -1, muted = false;
  const view = { w: 0, h: 0, dpr: 1, scale: 1, x: 0, y: 0 };

  function startLevel(i) {
    levelIndex = i;
    sim = createSim(LEVELS[i], targetShift());
    selected = sim.ammo.nuke ? 'nuke' : Object.keys(sim.ammo)[0];
    shards = []; puffs = []; flashes = []; trail = [];
    recoil = 0; sparks = [];
    shake = 0; lastDamage = -1;
    cancelAim();
    Sound.stopEngine();
    if ($('result').open) $('result').close();
    if ($('menu').open) $('menu').close();
    updateLevelName();
    $('goal').style.left = `${sim.level.goal * 100}%`;
    document.querySelector('meta[name=theme-color]').content = SlingScenery.themes[i][0];
    document.documentElement.style.background = document.body.style.background = sim.level.land;
    buildTray();
    fitCamera();
    showHint(i === 0 ? 'start' : newWeaponHint());
  }

  function newWeaponHint() {
    if (levelIndex === 3) return 'unlocked';
    return Object.keys(sim.ammo).find(k => !(k in LEVELS[levelIndex - 1].ammo));
  }

  function showHint(key) {
    hintKey = key;
    $('hint').textContent = text.hints[key] || '';
    $('hint').classList.toggle('off', !key);
  }

  // ---------------------------------------------------------------- Панель

  function buildTray() {
    $('tray').replaceChildren(...Object.keys(sim.ammo).map(kind => {
      const button = document.createElement('button');
      const icon = document.createElement('canvas'), count = document.createElement('i');
      button.type = 'button';
      button.dataset.kind = kind;
      icon.width = icon.height = 180;
      const c = icon.getContext('2d');
      c.scale(3, 3); c.translate(30, 30);
      if (kind !== 'grenade' && kind !== 'drone') c.rotate(-0.6);
      drawShot(c, kind, { bullet: 13, grenade: 17, rocket: 14, drone: 13, flamingo: 12, nuke: 14 }[kind]);
      const name = Object.assign(document.createElement('span'), { textContent: text.weapons[kind] });
      button.append(icon, name, count);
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
      button.setAttribute('aria-label', text.ammo(text.weapons[kind], left));
      button.lastChild.textContent = left;
    }
  }

  function select(kind) {
    if (!sim.ammo[kind]) return;
    selected = kind;
    updateTray();
    showHint(kind);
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
    node.setAttribute('aria-label', text.stars(n));
  }

  function renderResult({ won, stars }) {
    const { level, fired, damage } = sim, last = levelIndex === LEVELS.length - 1;
    $('resultStars').hidden = !won;
    setStars($('resultStars'), stars);
    $('resultTitle').textContent = won ? (last ? text.complete : text.won) : text.lost;
    $('resultText').textContent = won
      ? text.shots(fired) + (stars === 3 ? '' : '. ' + text.par(level.par))
      : text.damage(Math.floor(damage * 100), Math.round(level.goal * 100));
    $('next').hidden = !won;
    $('next').textContent = last ? text.back : text.next;
    $('again').classList.toggle('quiet', won);
  }

  function showResult({ won, stars }) {
    cancelAim();
    Sound.stopEngine();
    const id = sim.level.id;
    if (won && stars > (saved.stars[id] || 0)) { saved.stars[id] = stars; save(); }
    renderResult({ won, stars });
    showHint('');
    if (!$('menu').open) $('result').show();
    (won ? $('next') : $('again')).focus({ preventScroll: true });
    Sound.play(won ? 'win' : 'lose');
  }

  function renderLevels() {
    $('levels').replaceChildren(...LEVELS.map((level, i) => {
      const button = document.createElement('button'), stars = document.createElement('span');
      button.type = 'button';
      button.disabled = !isOpen(i);
      button.append(`${i + 1}. ${text.buildings[level.id]}`, stars);
      if (button.disabled) {
        stars.className = 'locked';
        stars.textContent = text.locked;
      } else {
        stars.className = 'stars';
        stars.setAttribute('role', 'img');
        setStars(stars, saved.stars[level.id] || 0);
      }
      if (i === levelIndex) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => startLevel(i));
      return button;
    }));
  }

  function openMenu() {
    cancelAim();
    renderLevels();
    $('menu').showModal();
    $('levels').children[levelIndex].focus({ preventScroll: true });
  }

  // Вимкнення діє до перезавантаження: щоразу гра починається зі звуком
  function setMuted(value) {
    muted = value;
    Sound.setMuted(value);
    updateSoundLabel();
    $('mute').setAttribute('aria-pressed', String(value));
  }

  // ---------------------------------------------------------------- Керування

  // Тягнути можна з будь-якого місця: рахується зсув від точки дотику, тож палець не закриває камінь
  function pullFrom(e) {
    const k = Math.max(view.scale, FULL_PULL_PX / SLING.maxPull);
    return clampPull((e.clientX - aim.startX) / k, (e.clientY - aim.startY) / k);
  }
  const pullSize = () => Math.hypot(aim.x - SLING.x, aim.y - SLING.y) / SLING.maxPull;

  canvas.addEventListener('pointerdown', e => {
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
  $('mute').addEventListener('click', () => setMuted(!muted));
  $('play').addEventListener('click', () => $('start').close());
  $('start').addEventListener('close', () => { Sound.unlock(); Sound.play('start'); });

  // Для дотику браузер дозволяє звук лише на відпусканні пальця, для миші — вже на натисканні
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') Sound.unlock(); }, true);
  addEventListener('pointerup', Sound.unlock, true);
  addEventListener('keydown', Sound.unlock, true);

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('menu').open || $('start').open) return;
    const kind = /^Digit[1-5]$/.test(e.code) && Object.keys(sim.ammo)[e.code.at(-1) - 1];
    if (kind) select(kind);
    else if (e.code === 'KeyR') startLevel(levelIndex);
    else if (e.code === 'Escape') cancelAim();
    else if (e.code === 'Space' && (!e.target.closest('button') || e.target.closest('#tray')) && sim.act()) e.preventDefault();
  });

  // ---------------------------------------------------------------- Камера

  // Горизонтально видно весь світ. Вертикально екран вузький, тому кадр підганяється
  // під рогатку й будівлю, а поки снаряд летить — наближається до будівлі.
  const isPortrait = () => view.w <= view.h;

  // На телефоні залишаємо місце для вирізу екрана, панелі зброї та лічильників.
  function landscapeFrame() {
    const { top, right, left } = sim.bounds;
    const safe = hud.getBoundingClientRect();
    const tools = $('openMenu').getBoundingClientRect();
    const floor = $('tray').getBoundingClientRect().top - 15;
    const start = SLING.x - SLING.maxPull - 50;
    const width = right + 36 - start;
    const height = WORLD.ground - Math.min(top, 420);
    const fit = margin => Math.max(.01, Math.min(safe.width / width, (floor - margin) / height));
    let scale = fit(safe.top + 6);
    let x = safe.left + (safe.width - width * scale) / 2 - start * scale;
    // Високу будівлю посуваємо під вільну частину неба або зменшуємо масштаб.
    if (floor - (WORLD.ground - top) * scale < tools.bottom + 8) {
      const upperEdge = Math.max(...sim.blocks
        .filter(b => floor - (WORLD.ground - b.home.y + b.h / 2) * scale < tools.bottom + 8)
        .map(b => b.home.x + b.w / 2));
      const limit = tools.left - 10 - upperEdge * scale;
      if (limit >= safe.left - start * scale) x = Math.min(x, limit);
      else {
        scale = fit(tools.bottom + 8);
        x = safe.left + (safe.width - width * scale) / 2 - start * scale;
      }
    }
    $('hint').style.setProperty('--room', Math.max(0, x + left * scale - safe.left - 10) + 'px');
    return { scale, x, y: floor - WORLD.ground * scale };
  }

  function targetShift() {
    if (isPortrait()) return PORTRAIT_SHIFT;
    return compact.matches ? LANDSCAPE_SHIFT : 0;
  }

  let shiftPending = false;
  function fitCamera() {
    if (!sim) return;
    shiftPending = sim.phase === 'flying' && sim.shift !== targetShift();
    const dx = sim.setShift(targetShift());
    if (dx) {
      trail = [];
      for (const group of [shards, puffs, flashes, sparks]) {
        for (const particle of group) particle.x += dx;
      }
    }
    Object.assign(view, compact.matches ? landscapeFrame() : cameraTarget());
  }

  function cameraTarget() {
    const { w, h } = view;
    if (!isPortrait()) {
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
    if (!isPortrait()) return;
    const target = cameraTarget(), k = 1 - Math.exp(-dt / 220);
    for (const key of ['scale', 'x', 'y']) view[key] += (target[key] - view[key]) * k;
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    if (view.w !== width || view.h !== height) cancelAim();
    view.w = width; view.h = height;
    view.dpr = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(MAX_PIXELS / (view.w * view.h)));
    const pixelsWide = Math.round(width * view.dpr), pixelsHigh = Math.round(height * view.dpr);
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    fitCamera();
  }

  // ---------------------------------------------------------------- Ефекти

  const spread = n => (Math.random() - 0.5) * n;

  function addShards({ kind, look, x, y, w, h, angle, vx, vy }) {
    const cos = Math.cos(angle), sin = Math.sin(angle), count = Math.min(22, 6 + Math.round(w * h / 450));
    for (let i = 0; i < count; i++) {
      const dx = spread(w), dy = spread(h);
      shards.push({
        x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos,
        vx: vx * 0.5 + spread(7), vy: vy * 0.5 - Math.random() * 6,
        a: Math.random() * 6, va: spread(0.4), size: 5 + Math.random() * 10, life: 1, color: look ? look.colors[i % look.colors.length] : COLORS[kind].shard,
      });
    }
    if (kind !== 'glass') for (let i = 0; i < 3; i++) addPuff(x + spread(w), y + spread(h), 16 + Math.random() * 16, '#e9d9c4');
    if (shards.length > 500) shards.splice(0, shards.length - 500);
  }

  function addPuff(x, y, r, color) {
    if (puffs.length > 240) puffs.shift();
    puffs.push({ x, y, r, color, vx: spread(1.6), vy: -Math.random() * 0.9, life: 1 });
  }

  function burst({x,y}, count, speed, confetti = false) {
    if (calmMotion.matches) return;
    for (let i=0; i<count; i++) {
      const a = Math.random()*Math.PI*2, v = speed*(.25+Math.random());
      sparks.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(confetti?14:3),life:1,confetti,
        color:confetti ? ['#ff4a55','#ffdc38','#36ebce','#fff'][i%4] : i%2?'#fffac0':'#ff922e'});
    }
    if (sparks.length>200) sparks.splice(0,sparks.length-200);
  }

  function onEvent(e) {
    if (e.type === 'hit') {
      if (e.by && e.impulse>6) burst(e,12,8);
      Sound.play('hit', e.kind, e.impulse, e.by);
      shake = Math.min(10, shake + e.impulse * 0.05);
      if (e.impulse > 14) addPuff(e.x, e.y, 8 + Math.min(16, e.impulse / 4), '#efe0ca');
    } else if (e.type === 'break') {
      Sound.play('break', e.kind);
      addShards(e);
    } else if (e.type === 'boom') {
      const nuclear = e.by === 'nuke';
      burst(e,nuclear ? 130 : 55,nuclear ? 26 : 15);
      Sound.play('boom', e.by);
      shake = e.by === 'flamingo' ? 35 : e.by === 'rocket' ? 30 : 22;
      flashes.push({ x: e.x, y: e.y, r: e.radius, life: 1, nuclear });
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 7, d = Math.random() * e.radius * 0.6;
        addPuff(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 20 + Math.random() * 34, i % 3 ? '#5b4b55' : '#f3a33a');
      }
    } else if (e.type === 'fire') {
      recoil = calmMotion.matches ? 0 : 1;
      Sound.play('fire', e.kind);
    } else if (e.type === 'over') {
      if (e.won) burst({x: (view.w/2-view.x)/view.scale, y: WORLD.ground-150},120,14,true);
      showResult(e);
    }
  }

  function step() {
    sim.step();
    for (const e of sim.drain()) onEvent(e);
    if (shiftPending && sim.phase === 'ready') fitCamera();

    const shot = sim.balls.at(-1);
    if (sim.phase === 'flying' && shot && shot.contactAt === null) {
      const { x, y } = shot.body.position, prev = trail.at(-1);
      if (!prev || Math.hypot(x - prev.x, y - prev.y) > 34) trail.push({ x, y });
      shot.heading = shot.kind === 'grenade' ? shot.age * 0.008 : Math.atan2(shot.body.velocity.y, shot.body.velocity.x);
      if (isBurning(shot)) {
        const back = shot.r * 2.2;
        const hot = Math.random() < 0.35;
        const smoke = shot.kind === 'flamingo' ? (hot ? '#ff448c' : '#ffc7e7') : (hot ? '#f3a33a' : '#efe7df');
        addPuff(x - Math.cos(shot.heading) * back, y - Math.sin(shot.heading) * back, 7 + Math.random() * 7, smoke);
      }
    }

    const k = STEP / (1000 / 60);
    shake *= 0.94;
    recoil = Math.max(0,recoil-STEP/410);
    for (const p of sparks) {
      p.x += p.vx*k; p.y += p.vy*k; p.vy += .34*k;
      p.life -= STEP/(p.confetti ? 2350 : 440);
    }
    sparks = sparks.filter(p=>p.life>0 && p.y<WORLD.ground);
    for (const s of shards) {
      s.vy += 0.28 * k; s.x += s.vx * k; s.y += s.vy * k; s.a += s.va * k;
      if (s.y > WORLD.ground - 3) { s.y = WORLD.ground - 3; s.vy *= -0.3; s.vx *= 0.7; s.va *= 0.6; }
      s.life -= STEP / 1900;
    }
    for (const p of puffs) { p.x += p.vx * k; p.y += p.vy * k; p.r += 0.35 * k; p.life -= STEP / 900; }
    for (const f of flashes) f.life -= STEP / (f.nuclear ? 1750 : 320);
    const alive = p => p.life > 0;
    shards = shards.filter(alive); puffs = puffs.filter(alive); flashes = flashes.filter(alive);
  }

  // ---------------------------------------------------------------- Малювання

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }

  function drawScene() {
    const { scale } = view;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    SlingScenery.draw(ctx, view, view.y + WORLD.ground * scale, levelIndex, clock);
    const jolt = calmMotion.matches ? 0 : shake * scale;
    ctx.translate(view.x + spread(jolt), view.y + spread(jolt));
    ctx.scale(scale, scale);
  }

  // Тріщини з'являються, коли блок утратив помітну частину міцності
  function drawCracks(w, h, wear) {
    if (wear <= 0.15) return;
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(43 34 51 / ${Math.min(0.85, 0.35 + wear * 0.5)})`;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.2); ctx.lineTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.1, -h * 0.18); ctx.lineTo(w * 0.5, h * 0.12);
    if (wear > 0.5) { ctx.moveTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.05, h * 0.5); ctx.moveTo(w * 0.1, -h * 0.18); ctx.lineTo(-w * 0.05, -h * 0.5); }
    ctx.stroke();
  }

  function drawArmor({w,h,look}) {
    const {type} = look;
    const x = -w/2, y = -h/2;
    const steel = ctx.createLinearGradient(0,y,0,-y);
    steel.addColorStop(0,'#9babb0'); steel.addColorStop(1,'#475365');
    ctx.fillStyle = '#202337'; ctx.fillRect(x,y,w,h);
    ctx.fillStyle = steel; ctx.fillRect(x+2,y+2,w-4,h-6);
    ctx.fillStyle = '#d1d8ce'; ctx.fillRect(x+3,y+2,w-6,3);
    if (type === 'stripe') {
      ctx.save(); ctx.beginPath(); ctx.rect(x+6,-9,w-12,18); ctx.clip();
      ctx.fillStyle = INK; ctx.fillRect(x,-9,w,18);
      ctx.transform(1,0,-.55,1,0,0); ctx.fillStyle = '#ffc13c';
      for (let i=x;i<-x+16;i+=36) ctx.fillRect(i,-9,18,18);
      ctx.restore();
    } else if (type === 'gate') {
      ctx.fillStyle = '#22283b'; ctx.fillRect(x+13,y+15,w-26,h-15);
      ctx.fillStyle = '#485368';
      for (let i=0;i<2;i++) ctx.fillRect(x+21+i*82,y+54,78,h-54);
      ctx.fillStyle = '#ffbe3c'; ctx.textAlign = 'center'; ctx.font = '26px Russo, sans-serif';
      ctx.fillText(text.bunkerCode,0,y+44);
      for (const r of [59,49,20]) {
        ctx.fillStyle = r===49?'#69788a':'#242436'; circle(ctx,0,21,r); ctx.fill();
      }
      ctx.strokeStyle = '#ffbb38'; ctx.lineWidth = 9;
      circle(ctx,0,21,32); ctx.stroke();
      for(let i=0;i<6;i++) {
        ctx.beginPath(); ctx.moveTo(0,21); ctx.lineTo(39*Math.cos(i*Math.PI/3),21+39*Math.sin(i*Math.PI/3)); ctx.stroke();
      }
    } else if (type === 'vent' || type === 'control') {
      ctx.fillStyle = '#212032'; ctx.fillRect(x+12,-17,w-24,34);
      if (type==='vent') {
        ctx.fillStyle = '#526171';
        for(let i=-12;i<=12;i+=8) ctx.fillRect(x+12,i,w-24,3);
      } else {
        for(let i=-3;i<=3;i++) {
          ctx.fillStyle = '#ff5138'; ctx.globalAlpha = .6+.4*Math.cos(clock*5+i);
          ctx.fillRect(i*39-16,-11,32,22);
        }
        ctx.globalAlpha = 1;
      }
    }
    ctx.fillStyle = '#30354b';
    for (const dx of [x+8,-x-8]) for (const dy of [y+8,-y-8]) {
      circle(ctx,dx,dy,3); ctx.fill();
    }
  }

  function drawBlock(block) {
    if (!block.look) return drawPlainBlock(block);
    const { shape, w, h, body, offset, hp, maxHp } = block;
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.translate(-offset.x, -offset.y);
    if (block.kind === 'armor') drawArmor(block);
    else Art.paint(ctx, block);
    Art.outline(ctx, shape, w, h);
    ctx.clip();
    drawCracks(w, h, 1 - hp / maxHp);
    ctx.restore();
  }

  function drawPlainBlock({ kind, w, h, body, hp, maxHp, fuse }) {
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    const surface = ctx.createLinearGradient(0,-h/2,0,h/2);
    const base = COLORS[kind].fill;
    const tones = {
      glass:['#30769c','#58d6f1','#b7f5ff'], roof:['#ff9954','#ed4929','#952642'],
      wood:['#ffcb71','#ce7634','#904025'], brick:['#ffac72','#dc6342','#973d32'],
    }[kind] || [base,base,'#543751'];
    tones.forEach((v,i)=>surface.addColorStop(i/2,v));
    ctx.fillStyle = fuse ? PAPER : surface;
    ctx.fillRect(-w / 2, -h / 2, w, h);

    ctx.fillStyle = '#ffffff52'; ctx.fillRect(-w/2,-h/2,w,4);
    ctx.fillRect(-w/2,-h/2,4,h);
    ctx.fillStyle = '#34132a50'; ctx.fillRect(-w/2,h/2-5,w,5);
    ctx.fillRect(w/2-4,-h/2,4,h);
    if (kind==='glass') {
      ctx.save(); ctx.beginPath(); ctx.rect(-w/2,-h/2,w,h); ctx.clip();
      ctx.transform(1,0,-.55,1,0,0); ctx.fillStyle='#fff9';
      ctx.fillRect(-w*.26,-h/2,w*.16,h); ctx.fillRect(-w*.04,-h/2,w*.06,h);
      ctx.restore();
      ctx.strokeStyle='#ffdea2'; ctx.lineWidth=5; ctx.strokeRect(4-w/2,4-h/2,w-8,h-8);
    }
    if (kind==='wood') {
      for (const side of [-1,1]) {
        circle(ctx,side*Math.max(0,w/2-12),side*Math.max(0,h/2-12),4);
        ctx.fillStyle='#612828'; ctx.fill();
        circle(ctx,side*Math.max(0,w/2-12),side*Math.max(0,h/2-12)-1,2);
        ctx.fillStyle='#ffd38e'; ctx.fill();
      }
    }
    ctx.lineWidth = kind==='glass'?5:2;
    ctx.strokeStyle = kind==='glass'?'#ffdea2':'rgb(43 34 51 / .28)';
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
      const tiles = Math.round(w / 26), pitch = w / tiles;
      for (let i = 0; i < tiles; i++) {
        const x = i * pitch - w / 2;
        ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2 - 7);
        ctx.quadraticCurveTo(x + pitch / 2, h / 2 + 2, x + pitch, h / 2 - 7);
        ctx.fillStyle = '#ffeda245'; ctx.fillRect(x + 3, 3 - h / 2, 4, h - 13);
      }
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

    drawCracks(w, h, 1 - hp / maxHp);
    ctx.strokeStyle = 'rgb(43 34 51 / .55)';
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    ctx.restore();
  }

  const isBurning = shot => !!WEAPONS[shot.kind].thrust && shot.contactAt === null && shot.age < WEAPONS[shot.kind].burn;

  // Малює снаряд носом праворуч у центрі координат; ним же намальовані кнопки вибору
  function drawShot(c, kind, r, burning = false) {
    c.lineWidth = r * 0.14;
    c.strokeStyle = 'rgb(43 34 51 / .7)';
    if (kind === 'bullet') {
      const brass = c.createLinearGradient(0,-r*.72,0,r*.72);
      ['#f69d25','#fff393','#ffb416','#aa4b18'].forEach((v,i)=>brass.addColorStop(i/3,v));
      c.fillStyle = brass;
      c.beginPath();
      c.moveTo(-r * 1.3, -r * 0.72); c.lineTo(r * 0.3, -r * 0.72);
      c.quadraticCurveTo(r * 1.35, -r * 0.6, r * 1.7, 0);
      c.quadraticCurveTo(r * 1.35, r * 0.6, r * 0.3, r * 0.72);
      c.lineTo(-r * 1.3, r * 0.72); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = '#8c5a24'; c.fillRect(-r * 1.3, -r * 0.72, r * 0.42, r * 1.44);
      c.fillStyle = '#ffe2a8'; c.fillRect(-r * 0.7, -r * 0.46, r * 1.2, r * 0.24);
    } else if (kind === 'drone') {
      c.save();
      c.scale(r, r);
      c.lineCap = 'round';
      c.lineWidth = .21;
      c.strokeStyle = INK;
      for (const side of [-1, 1]) {
        const x = side * 1.18;
        c.beginPath(); c.moveTo(0, .14); c.lineTo(x, -.24); c.lineTo(x, -.74); c.stroke();
        c.fillStyle = '#ff9345'; c.fillRect(x - .19, -.58, .38, .36);
        const blade = c === ctx ? .74 * Math.cos(clock * 33) : .74;
        c.fillStyle = '#e0ffff99';
        c.beginPath(); c.ellipse(x, -.78, .87, .15, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(x - blade, -.78); c.lineTo(x + blade, -.78); c.stroke();
      }
      c.fillStyle = '#ff7245'; circle(c, 0, .55, .42); c.fill(); c.stroke();
      c.fillStyle = '#ffcf45';
      c.beginPath(); c.roundRect(-.85, -.48, 1.7, .95, .4); c.fill(); c.stroke();
      c.fillStyle = INK;
      c.beginPath(); c.roundRect(-.56, -.26, 1.27, .48, .22); c.fill();
      c.fillStyle = '#63f9ff';
      for (const x of [-.16, .37]) { circle(c, x, -.02, .13); c.fill(); }
      c.restore();
    } else if (kind === 'nuke') {
      c.save(); c.scale(r,r); c.lineWidth = .12;
      c.fillStyle = '#e45334'; c.strokeStyle = INK;
      c.beginPath(); c.moveTo(-1.6,-.9); c.lineTo(-.5,0); c.lineTo(-1.6,.9); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#40475d';
      c.beginPath(); c.ellipse(.13,0,1.27,.91,0,0,Math.PI*2); c.fill(); c.stroke();
      c.fillStyle = '#ffe338'; circle(c,.13,0,.72); c.fill();
      c.fillStyle = INK; circle(c,.13,0,.105); c.fill();
      for (let i=0; i<3; i++) {
        const a = i*Math.PI*2/3;
        c.beginPath(); c.arc(.13,0,.61,a,a+Math.PI/3);
        c.arc(.13,0,.17,a+Math.PI/3,a,true); c.fill();
      }
      c.restore();
    } else if (kind === 'grenade') {
      c.fillStyle = '#8d8a7c'; c.fillRect(-r * 0.32, -r * 1.42, r * 0.64, r * 0.6);
      c.strokeStyle = '#c9c4b2'; c.lineWidth = r * 0.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(r * 0.2, -r * 1.36); c.quadraticCurveTo(r * 1.15, -r * 1.2, r * 1.02, -r * 0.2); c.stroke();
      c.beginPath(); c.arc(-r * 0.62, -r * 1.2, r * 0.26, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgb(43 34 51 / .7)'; c.lineWidth = r * 0.14;
      c.fillStyle = '#5c7a3c';
      c.beginPath(); c.ellipse(0, 0, r * 0.88, r, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.lineWidth = r * 0.1;
      c.beginPath();
      c.moveTo(-r * 0.8, -r * 0.34); c.lineTo(r * 0.8, -r * 0.34); c.moveTo(-r * 0.8, r * 0.34); c.lineTo(r * 0.8, r * 0.34);
      c.moveTo(-r * 0.3, -r * 0.92); c.lineTo(-r * 0.3, r * 0.92); c.moveTo(r * 0.3, -r * 0.92); c.lineTo(r * 0.3, r * 0.92);
      c.stroke();
      c.fillStyle = 'rgb(255 255 255 / .3)'; circle(c, -r * 0.36, -r * 0.5, r * 0.2); c.fill();
    } else {
      const flamingo = kind === 'flamingo';
      const trim = flamingo ? '#932254' : '#c93a2b';
      if (flamingo) c.scale(1.18, 1);
      if (burning) {
        const long = r * (2.9 + Math.random() * 1.1);
        c.fillStyle = flamingo ? '#ff4889' : '#f3a33a';
        c.beginPath(); c.moveTo(-r * 1.6, -r * 0.5); c.lineTo(-long, 0); c.lineTo(-r * 1.6, r * 0.5); c.fill();
        c.fillStyle = '#fff1c2';
        c.beginPath(); c.moveTo(-r * 1.6, -r * 0.26); c.lineTo(-long * 0.78, 0); c.lineTo(-r * 1.6, r * 0.26); c.fill();
      }
      c.fillStyle = trim;
      for (const side of [-1, 1]) {
        c.beginPath(); c.moveTo(-r * 0.7, side * r * 0.5); c.lineTo(-r * 1.8, side * r * 1.15); c.lineTo(-r * 1.6, side * r * 0.4); c.closePath();
        c.fill(); c.stroke();
      }
      if (flamingo) {
        c.fillStyle = '#ff97c5';
        for (const side of [-1, 1]) {
          c.beginPath(); c.moveTo(r * .55, 0); c.lineTo(-r * .7, side * r * 1.48);
          c.lineTo(-r * 1.12, side * r * 1.48); c.lineTo(-r * .6, 0);
          c.fill(); c.stroke();
        }
      }
      c.fillStyle = flamingo ? '#ff5197' : '#f4efe6';
      c.beginPath(); c.moveTo(-r * 1.6, -r * 0.55); c.lineTo(r * 0.8, -r * 0.55); c.lineTo(r * 0.8, r * 0.55); c.lineTo(-r * 1.6, r * 0.55); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = trim;
      c.beginPath(); c.moveTo(r * 0.8, -r * 0.55); c.quadraticCurveTo(r * 1.7, -r * 0.4, r * 2, 0); c.quadraticCurveTo(r * 1.7, r * 0.4, r * 0.8, r * 0.55); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = flamingo ? '#fff5cb' : '#4b86a8'; circle(c, r * 0.1, 0, r * 0.25); c.fill(); c.stroke();
    }
  }

  function drawShotAt(kind, r, x, y, angle, burning) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    drawShot(ctx, kind, r, burning);
    ctx.restore();
  }

  function drawFlying(shot) {
    const { kind, r, body, contactAt, heading = 0 } = shot, { x, y } = body.position;
    if (kind === 'bullet' && contactAt === null) {
      const tail = ctx.createLinearGradient(x, y, x - Math.cos(heading) * 130, y - Math.sin(heading) * 130);
      tail.addColorStop(0, 'rgb(255 241 194 / .85)'); tail.addColorStop(1, 'rgb(255 241 194 / 0)');
      ctx.strokeStyle = tail; ctx.lineWidth = r * 1.1; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(heading) * 130, y - Math.sin(heading) * 130); ctx.stroke();
    }
    if (kind === 'drone') {
      ctx.save();
      ctx.fillStyle = shot.diving ? '#ffb448' : '#97faff';
      for (let i = 1; i <= 8; i++) {
        const d = 24 + i * 7;
        ctx.globalAlpha = (9 - i) / 10;
        circle(ctx, x - Math.cos(heading) * d, y - Math.sin(heading) * d, 7 - i * .65);
        ctx.fill();
      }
      ctx.restore();
    }
    drawShotAt(kind, r, x, y, heading + body.angle, isBurning(shot));
  }

  function drawSling() {
    const loaded = sim.phase === 'ready' && sim.ammo[selected] > 0;
    const p = aim || (loaded ? SLING : { x: SLING.x + 68*recoil**2*Math.sin((1-recoil)*17), y: SLING.y + 14 });
    const back = { x: SLING.x + 30, y: SLING.y - 8 }, front = { x: SLING.x - 30, y: SLING.y - 8 };
    const r = loaded ? WEAPONS[selected].r : 0;
    const angle = selected === 'grenade' ? 0 : aim && pullSize() > 0.05 ? Math.atan2(SLING.y - aim.y, SLING.x - aim.x) : -0.2;

    ctx.lineCap = ctx.lineJoin = 'round';
    const band = from => {
      ctx.beginPath(); ctx.moveTo(from.x,from.y); ctx.lineTo(p.x-(aim?r*.5:0),p.y);
      ctx.strokeStyle='#481c30'; ctx.lineWidth=12; ctx.stroke();
      ctx.strokeStyle='#ed4540'; ctx.lineWidth=6; ctx.stroke();
    };
    ctx.fillStyle='#35213566'; ctx.beginPath();
    ctx.ellipse(SLING.x,WORLD.ground,60,8,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(SLING.x, WORLD.ground-9); ctx.lineTo(SLING.x, SLING.y+70);
    ctx.quadraticCurveTo(back.x,SLING.y+39,back.x,back.y);
    ctx.moveTo(SLING.x, SLING.y+70); ctx.quadraticCurveTo(front.x,SLING.y+39,front.x,front.y);
    for (const [width,color] of [[32,'#402138'],[24,'#994324'],[15,'#e38939'],[6,'#ffd174']]) {
      ctx.lineWidth=width; ctx.strokeStyle=color; ctx.stroke();
    }
    for (const {x,y} of [front,back,{x:SLING.x,y:SLING.y+81}]) {
      for(let j=0;j<4;j++) {
        ctx.fillStyle='#452139'; ctx.fillRect(x-18,y+j*6-7,36,9);
        ctx.fillStyle=j%2?'#ffbd42':'#ffee91'; ctx.fillRect(x-15,y+j*6-6,30,5);
      }
    }
    band(back);
    band(front);
    if (loaded) drawShotAt(selected, r, p.x, p.y, angle);
    if (aim) {
      ctx.lineCap='round'; ctx.lineWidth=10; ctx.strokeStyle=INK;
      ctx.beginPath(); ctx.arc(SLING.x,SLING.y+83,62,.15*Math.PI,.85*Math.PI); ctx.stroke();
      ctx.lineWidth=6; ctx.strokeStyle=pullSize()>.95?'#ff7041':'#ffde43';
      ctx.beginPath(); ctx.arc(SLING.x,SLING.y+83,62,.85*Math.PI,(.85-.7*pullSize())*Math.PI,true); ctx.stroke();
    }
  }

  function drawAimLine() {
    if (!aim || pullSize() * SLING.maxPull < SLING.minPull) return;
    ctx.fillStyle = PAPER;
    flightPath(selected, aim, 84).forEach((p, i) => {
      if ((i + 1 - Math.floor(clock*24)%6) % 6) return;
      ctx.globalAlpha = 1 - i / 100;
      const size = Math.max(1, .77 / view.scale);
      circle(ctx, p.x, p.y, (7 - i / 22) * size);
      ctx.strokeStyle = '#26304abf'; ctx.lineWidth = 3 * size; ctx.stroke(); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function drawBlastCloud({x,y,life}) {
    const age = 1-life, rise = 1-Math.exp(-age*5);
    ctx.save(); ctx.translate(x,y);
    ctx.globalAlpha = Math.min(1,life*2);
    ctx.strokeStyle = '#ffe49a'; ctx.lineWidth = 18*life;
    circle(ctx,0,0,age*1550); ctx.stroke();
    ctx.scale(rise,rise);
    for(let i=0;i<14;i++) {
      const r = 95-i*3;
      ctx.fillStyle = i%2?'#ff9b23':'#ffce44';
      circle(ctx,Math.sin(i*3)*22,-i*29,r); ctx.fill();
    }
    for(let i=-4;i<=4;i++) {
      const cy = -445+i*i*6+Math.sin(age*10+i)*10;
      const cloud = ctx.createRadialGradient(i*61,cy+45,10,i*61,cy,116);
      cloud.addColorStop(0,'#fff4a8'); cloud.addColorStop(.58,'#ff912a'); cloud.addColorStop(1,'#b22c37');
      ctx.fillStyle = cloud;
      circle(ctx,i*61,cy,116-Math.abs(i)*10); ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    drawScene();

    // Слід попереднього пострілу допомагає пристрілятися
    ctx.fillStyle = 'rgb(43 34 51 / .22)';
    for (const p of trail) { circle(ctx, p.x, p.y, 4.5); ctx.fill(); }

    if (sim.level.id === 'factory') {
      const chimney = sim.blocks.at(-1);
      if (!chimney.broken && Math.abs(chimney.body.angle) < .1) {
        const {x,y} = chimney.body.position;
        for (let i=0; i<9; i++) {
          const age = (clock*.35+i/9)%1;
          ctx.globalAlpha = .45*(1-age);
          circle(ctx,x+age*95+Math.sin(age*10)*10,y-35-age*175,16+age*35);
          ctx.fillStyle = '#644b68'; ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    for (const block of sim.blocks) if (!block.broken) drawBlock(block);
    sim.balls.forEach(drawFlying);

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
      if (f.nuclear && !calmMotion.matches) {
        ctx.globalAlpha = 1;
        drawBlastCloud(f);
        continue;
      }
      ctx.globalAlpha = f.life * 0.8;
      const fire = ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,f.r*.7);
      ['#fff','#ffed68','#ff7b12','#ff312100'].forEach((v,i)=>fire.addColorStop(i/3,v));
      ctx.fillStyle = fire;
      circle(ctx, f.x, f.y, f.r * (1 - f.life * f.life) * 0.7); ctx.fill();
      ctx.strokeStyle = PAPER; ctx.lineWidth = 10 * f.life;
      circle(ctx, f.x, f.y, f.r * (1.1 - f.life * 0.8)); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const p of sparks) {
      ctx.save(); ctx.translate(p.x,p.y); ctx.globalAlpha=Math.min(1,p.life*3);
      ctx.rotate(p.confetti?p.life*18+p.vx:Math.atan2(p.vy,p.vx));
      ctx.fillStyle=p.color; ctx.fillRect(-6,-2,p.confetti?15:24*p.life,p.confetti?9:4);
      ctx.restore();
    }
    drawAimLine();
    drawSling();
  }

  // ---------------------------------------------------------------- Цикл

  let last = performance.now(), debt = 0;
  function frame(now) {
    const dt = Math.min(now - last, 100);   // після згорнутої вкладки не надолужуємо час
    last = now;
    if (!$('menu').open) { debt += dt; if (!calmMotion.matches) clock += dt / 1000; }        // під меню гра на паузі
    while (debt >= STEP) { step(); debt -= STEP; }
    moveCamera(dt);
    updateDamage();
    draw();
    requestAnimationFrame(frame);
  }

  for (const menu of languageMenus) {
    for (const [code, label] of Object.entries({ en: 'English', uk: 'Українська', pl: 'Polski' })) {
      const option = new Option(label, code);
      option.lang = code;
      menu.add(option);
    }
    menu.addEventListener('change', () => {
      saved.language = menu.value;
      save();
      setLanguage(menu.value);
    });
  }
  setLanguage(SlingLanguages.resolve([saved.language, ...navigator.languages, navigator.language]));
  addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);
  matchMedia('(orientation: landscape)').addEventListener('change', cancelAim);
  const layoutObserver = new ResizeObserver(resize);
  for (const element of [canvas, hud, $('tray')]) layoutObserver.observe(element);
  addEventListener('visibilitychange', () => { if (document.hidden) { cancelAim(); Sound.stopEngine(); } });
  resize();
  const firstOpen = LEVELS.findIndex((level, i) => isOpen(i) && !saved.stars[level.id]);
  startLevel(0);
  // Хатина залишає місце для логотипа. Після заставки повертаємо гравця на його рівень.
  $('start').addEventListener('close', () => startLevel(Math.max(0, firstOpen)), { once: true });
  $('start').showModal();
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
