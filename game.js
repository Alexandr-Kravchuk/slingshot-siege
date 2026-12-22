(() => {
  'use strict';

  const { Engine, Bodies, Body, Composite, Events } = Matter;

  // ---------------------------------------------------------------- Налаштування

  // Логічний світ має сталий розмір; canvas лише масштабує його під вікно.
  const WORLD = { w: 1600, h: 900, ground: 780 };
  const STEP = 1000 / 120;          // фіксований крок фізики, мс
  const BASE_STEP = 1000 / 60;      // у цих одиницях Matter міряє швидкість
  const GRAVITY = 0.001;            // px / мс²

  const SLING = { x: 270, y: 610, maxPull: 150, grab: 110, minPull: 18, maxSpeed: 27 };
  const BALL = { r: 21, density: 0.003 };
  const SHOTS = 5;
  const GOAL = 0.75;                // частка будівлі, яку треба зруйнувати
  const RELOAD = 1600;              // мс до наступного каменя
  const SETTLE_MIN = 1500;          // після останнього пострілу чекаємо, доки все вляжеться,
  const SETTLE_MAX = 8000;          // але не довше за цей час

  // hp — скільки сумарного імпульсу удару витримує блок
  const MATERIALS = {
    glass: { hp: 5,  density: 0.0006, color: '#9fd3dd', shard: '#d3eef2' },
    brick: { hp: 34, density: 0.0011, color: '#c4623f', shard: '#a84d2f' },
    slab:  { hp: 60, density: 0.0010, color: '#cbbfae', shard: '#a89c8b' },
    roof:  { hp: 30, density: 0.0008, color: '#6d4a63', shard: '#54374c' },
  };
  const HIT_THRESHOLD = 2.5;        // слабші дотики не шкодять

  // ---------------------------------------------------------------- Стан

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const ui = Object.fromEntries(
    ['shots', 'fill', 'goal', 'percent', 'hint', 'result', 'resultTitle', 'resultText', 'restart', 'again']
      .map(id => [id, document.getElementById(id)]));

  let engine, blocks, balls, shards, state;
  let aim = null;                   // { id, x, y } — куди відтягнуто камінь
  let view = { scale: 1, x: 0, y: 0, w: 0, h: 0 };

  // ---------------------------------------------------------------- Рівень

  function addBlock(kind, x, y, w, h) {
    const m = MATERIALS[kind];
    const body = Bodies.rectangle(x, y, w, h, {
      density: m.density, friction: 0.7, frictionStatic: 1.2, restitution: 0.02, slop: 0.03,
    });
    const block = { kind, w, h, body, hp: m.hp, maxHp: m.hp, home: { x, y }, down: false };
    body.plugin.block = block;
    blocks.push(block);
    Composite.add(engine.world, body);
  }

  function buildHouse() {
    const cx = 1180, bay = 124, bays = 3, pillar = 26, wall = 104, slab = 22;
    const width = bay * bays + pillar;
    let floor = WORLD.ground;
    for (let storey = 0; storey < 3; storey++) {
      for (let i = 0; i <= bays; i++) {
        addBlock('brick', cx - (bay * bays) / 2 + i * bay, floor - wall / 2, pillar, wall);
      }
      for (let i = 0; i < bays; i++) {
        addBlock('glass', cx - (bay * bays) / 2 + (i + 0.5) * bay, floor - 40, bay - pillar - 8, 80);
      }
      addBlock('slab', cx, floor - wall - slab / 2, width + 16, slab);
      floor -= wall + slab;
    }
    for (let row = 0; row < 3; row++) {
      addBlock('roof', cx, floor - 17 - row * 34, width - 40 - row * 110, 34);
    }
  }

  function reset() {
    engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
    engine.gravity.y = 1;
    engine.gravity.scale = GRAVITY;
    blocks = []; balls = []; shards = [];
    aim = null;
    state = { phase: 'ready', shots: SHOTS, time: 0, firedAt: -Infinity, damage: 0, shake: 0 };

    Composite.add(engine.world, Bodies.rectangle(WORLD.w / 2, WORLD.ground + 100, WORLD.w * 4, 200, {
      isStatic: true, friction: 0.9,
    }));
    buildHouse();
    Events.on(engine, 'collisionStart', onHit);

    canvas.classList.remove('aiming');
    ui.result.hidden = true;
    ui.hint.classList.remove('off');
    updateHud();
  }

  // ---------------------------------------------------------------- Фізика і правила

  function onHit({ pairs }) {
    if (state.shots === SHOTS) return;      // до першого пострілу будівля лише осідає
    for (const { bodyA, bodyB, collision } of pairs) {
      const a = Body.getVelocity(bodyA), b = Body.getVelocity(bodyB);
      const speed = Math.abs((a.x - b.x) * collision.normal.x + (a.y - b.y) * collision.normal.y);
      if (speed < HIT_THRESHOLD) continue;
      const impulse = speed / (bodyA.inverseMass + bodyB.inverseMass);
      for (const body of [bodyA, bodyB]) {
        if (body.plugin.block) body.plugin.block.hp -= impulse;
      }
      state.shake = Math.min(9, state.shake + impulse * 0.05);
    }
  }

  function shatter(block) {
    Composite.remove(engine.world, block.body);
    const { x, y } = block.body.position;
    const v = Body.getVelocity(block.body);
    const cos = Math.cos(block.body.angle), sin = Math.sin(block.body.angle);
    const count = Math.min(18, 5 + Math.round(block.w * block.h / 500));
    for (let i = 0; i < count; i++) {
      const dx = (Math.random() - 0.5) * block.w, dy = (Math.random() - 0.5) * block.h;
      shards.push({
        x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos,
        vx: v.x * 0.5 + (Math.random() - 0.5) * 7, vy: v.y * 0.5 - Math.random() * 6,
        a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
        size: 5 + Math.random() * 9, life: 1, color: MATERIALS[block.kind].shard,
      });
    }
  }

  function step() {
    Engine.update(engine, STEP);
    state.time += STEP;
    state.shake *= 0.94;

    for (const block of blocks) {
      if (block.hp <= 0 && !block.broken) {
        block.broken = block.down = true;
        shatter(block);
      } else if (!block.down) {
        // Блок рахується зваленим, коли просів, відлетів або перекинувся
        const { position: p, angle } = block.body;
        block.down = p.y - block.home.y > 30 || Math.abs(p.x - block.home.x) > 60 || Math.abs(angle) > 0.6;
      }
    }

    const k = STEP / BASE_STEP;
    for (const s of shards) {
      s.vy += 0.28 * k; s.x += s.vx * k; s.y += s.vy * k; s.a += s.va * k;
      if (s.y > WORLD.ground - 3) { s.y = WORLD.ground - 3; s.vy *= -0.3; s.vx *= 0.7; s.va *= 0.6; }
      s.life -= STEP / 1800;
    }
    shards = shards.filter(s => s.life > 0);

    updateRules();
  }

  function updateRules() {
    const area = b => b.w * b.h;
    const total = blocks.reduce((sum, b) => sum + area(b), 0);
    const damage = blocks.reduce((sum, b) => sum + (b.down ? area(b) : 0), 0) / total;
    if (damage !== state.damage) { state.damage = damage; updateHud(); }

    const since = state.time - state.firedAt;
    if (state.phase === 'flying' && state.shots > 0 && since > RELOAD) state.phase = 'ready';

    if (state.phase === 'over' || state.shots === SHOTS) return;
    if (damage >= GOAL && since > SETTLE_MIN) return finish(true);
    if (state.shots === 0 && (since > SETTLE_MAX || (since > SETTLE_MIN && isCalm()))) finish(false);
  }

  function isCalm() {
    return [...balls, ...blocks.filter(b => !b.broken).map(b => b.body)]
      .every(b => Math.abs(b.position.x - WORLD.w / 2) > WORLD.w || Body.getSpeed(b) < 0.25);
  }

  function finish(won) {
    state.phase = 'over';
    state.won = won;
    aim = null;
    canvas.classList.remove('aiming');
    const used = SHOTS - state.shots;
    ui.resultTitle.textContent = won ? 'Будівлю знесено!' : 'Будівля встояла';
    ui.resultText.textContent = won
      ? `Витрачено каменів: ${used} з ${SHOTS}`
      : `Зруйновано ${percent(state.damage)}%, а треба ${percent(GOAL)}%`;
    ui.result.hidden = false;
  }

  // ---------------------------------------------------------------- Рогатка

  // Швидкість каменя, якщо відпустити його в точці p
  function launchVelocity(p) {
    const k = SLING.maxSpeed / SLING.maxPull;
    return { x: (SLING.x - p.x) * k, y: (SLING.y - p.y) * k };
  }

  function clampPull(x, y) {
    const dx = x - SLING.x, dy = y - SLING.y;
    const k = Math.min(1, SLING.maxPull / (Math.hypot(dx, dy) || 1));
    return { x: SLING.x + dx * k, y: Math.min(SLING.y + dy * k, WORLD.ground - BALL.r - 1) };
  }

  function fire(p) {
    const ball = Bodies.circle(p.x, p.y, BALL.r, {
      density: BALL.density, friction: 0.6, frictionAir: 0, restitution: 0.25,
    });
    Body.setVelocity(ball, launchVelocity(p));
    balls.push(ball);
    Composite.add(engine.world, ball);
    state.shots--;
    state.phase = 'flying';
    state.firedAt = state.time;
    ui.hint.classList.add('off');
    updateHud();
  }

  function toWorld(e) {
    return { x: (e.clientX - view.x) / view.scale, y: (e.clientY - view.y) / view.scale };
  }

  canvas.addEventListener('pointerdown', e => {
    if (aim || state.phase !== 'ready' || e.button !== 0) return;
    const p = toWorld(e);
    // На малому екрані зона захвату не менша за палець
    const grab = Math.max(SLING.grab, 44 / view.scale);
    if (Math.hypot(p.x - SLING.x, p.y - SLING.y) > grab) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('aiming');
    aim = { id: e.pointerId, ...clampPull(p.x, p.y) };
  });

  canvas.addEventListener('pointermove', e => {
    if (!aim || e.pointerId !== aim.id) return;
    const p = toWorld(e);
    Object.assign(aim, clampPull(p.x, p.y));
  });

  canvas.addEventListener('pointerup', e => {
    if (!aim || e.pointerId !== aim.id) return;
    const p = { x: aim.x, y: aim.y };
    cancelAim();
    if (Math.hypot(p.x - SLING.x, p.y - SLING.y) >= SLING.minPull) fire(p);
  });

  canvas.addEventListener('pointercancel', cancelAim);

  function cancelAim() {
    aim = null;
    canvas.classList.remove('aiming');
  }

  ui.restart.addEventListener('click', reset);
  ui.again.addEventListener('click', reset);
  addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey) reset();
    if (e.code === 'Escape') cancelAim();
  });

  // ---------------------------------------------------------------- Малювання

  function percent(x) { return Math.round(x * 100); }

  function updateHud() {
    ui.shots.innerHTML = Array.from({ length: SHOTS }, (_, i) => `<i class="${i < state.shots ? '' : 'used'}"></i>`).join('');
    ui.shots.setAttribute('aria-label', `Залишилось каменів: ${state.shots}`);
    ui.fill.style.width = `${state.damage * 100}%`;
    ui.goal.style.left = `${GOAL * 100}%`;
    ui.percent.textContent = `${percent(state.damage)}%`;
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    view.w = innerWidth; view.h = innerHeight;
    canvas.width = Math.round(view.w * dpr);
    canvas.height = Math.round(view.h * dpr);
    view.dpr = dpr;
    view.scale = Math.min(view.w / WORLD.w, view.h / WORLD.h);
    view.x = (view.w - WORLD.w * view.scale) / 2;
    view.y = (view.h - WORLD.h * view.scale) / 2;
  }

  function drawScene() {
    // Небо й земля заповнюють усе вікно, навіть коли пропорції не 16:9
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    const horizon = view.y + WORLD.ground * view.scale;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#f6c98d');
    sky.addColorStop(0.65, '#f2a477');
    sky.addColorStop(1, '#e98a6b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, view.w, horizon);
    ctx.fillStyle = '#5a4250';
    ctx.fillRect(0, horizon, view.w, view.h - horizon);
    ctx.fillStyle = '#75566a';
    ctx.fillRect(0, horizon, view.w, 10 * view.scale);

    const s = view.scale, sx = (Math.random() - 0.5) * state.shake, sy = (Math.random() - 0.5) * state.shake;
    ctx.translate(view.x + sx * s, view.y + sy * s);
    ctx.scale(s, s);

    ctx.fillStyle = '#ffe3b0';
    ctx.beginPath(); ctx.arc(720, 330, 74, 0, Math.PI * 2); ctx.fill();
  }

  function drawBlock({ kind, w, h, body, hp, maxHp }) {
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.fillStyle = MATERIALS[kind].color;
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
    }
    ctx.stroke();

    // Тріщини з'являються, коли блок утратив помітну частину міцності
    const wear = 1 - hp / maxHp;
    if (wear > 0.15) {
      ctx.strokeStyle = `rgb(43 34 51 / ${0.35 + wear * 0.5})`;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.2); ctx.lineTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.1, -h * 0.18); ctx.lineTo(w * 0.5, h * 0.12);
      if (wear > 0.5) { ctx.moveTo(-w * 0.12, h * 0.05); ctx.lineTo(w * 0.05, h * 0.5); ctx.moveTo(w * 0.1, -h * 0.18); ctx.lineTo(-w * 0.05, -h * 0.5); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgb(43 34 51 / .55)';
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    ctx.restore();
  }

  function drawBall(x, y, angle = 0) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = '#4a4453';
    ctx.beginPath(); ctx.arc(0, 0, BALL.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#726a7d';
    ctx.beginPath(); ctx.arc(-6, -7, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSling() {
    const loaded = state.phase === 'ready';
    const p = aim || (loaded ? SLING : { x: SLING.x, y: SLING.y + 14 });
    const back = { x: SLING.x + 30, y: SLING.y - 8 }, front = { x: SLING.x - 30, y: SLING.y - 8 };

    const band = from => {
      ctx.strokeStyle = '#7e2d20'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    };
    const wood = path => {
      ctx.strokeStyle = '#6b4327'; ctx.lineWidth = 20; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); path(); ctx.stroke();
    };

    band(back);
    wood(() => {
      ctx.moveTo(SLING.x, WORLD.ground); ctx.lineTo(SLING.x, SLING.y + 70);
      ctx.lineTo(back.x, back.y);
      ctx.moveTo(SLING.x, SLING.y + 70); ctx.lineTo(front.x, front.y);
    });
    if (loaded) drawBall(p.x, p.y);
    band(front);
  }

  // Пунктир рахується тим самим кроком, що й фізика, тож збігається з польотом
  function drawTrajectory() {
    if (!aim || Math.hypot(aim.x - SLING.x, aim.y - SLING.y) < SLING.minPull) return;
    const k = STEP / BASE_STEP, v = launchVelocity(aim), g = GRAVITY * STEP * STEP;
    let x = aim.x, y = aim.y, vx = v.x * k, vy = v.y * k;
    ctx.fillStyle = '#fff4e2';
    for (let i = 1; i <= 84; i++) {
      vy += g; x += vx; y += vy;
      if (y > WORLD.ground - BALL.r) break;
      if (i % 6) continue;
      ctx.globalAlpha = 1 - i / 100;
      ctx.beginPath(); ctx.arc(x, y, 6 - i / 24, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    drawScene();
    for (const block of blocks) if (!block.broken) drawBlock(block);
    for (const ball of balls) drawBall(ball.position.x, ball.position.y, ball.angle);
    for (const s of shards) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, s.life * 2);
      ctx.translate(s.x, s.y); ctx.rotate(s.a);
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.7);
      ctx.restore();
    }
    drawTrajectory();
    drawSling();
  }

  // ---------------------------------------------------------------- Цикл

  let last = performance.now(), debt = 0;
  function frame(now) {
    debt += Math.min(now - last, 100);      // після згорнутої вкладки не надолужуємо час
    last = now;
    while (debt >= STEP) { step(); debt -= STEP; }
    draw();
    requestAnimationFrame(frame);
  }

  addEventListener('resize', resize);
  resize();
  reset();
  requestAnimationFrame(frame);

  // Для налагодження і перевірки балансу з консолі
  window.slingshot = {
    reset, fire: (x, y) => fire(clampPull(x, y)),
    step: (n = 1) => { while (n--) step(); draw(); },
    get state() {
      return { ...state, blocks: blocks.length, down: blocks.filter(b => b.down).length,
        broken: blocks.filter(b => b.broken).length, balls: balls.map(b => ({ ...b.position })) };
    },
    toScreen: (x, y) => ({ x: view.x + x * view.scale, y: view.y + y * view.scale }),
    SLING,
  };
})();
