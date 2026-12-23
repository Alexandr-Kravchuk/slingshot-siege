// Симуляція: фізика, зброя, руйнування, правила. Без DOM, тому працює і в Node (див. tests/).
(root => {
  'use strict';

  const { Engine, Bodies, Body, Composite, Events, Vertices } = root.Matter;

  const WORLD = { w: 1600, h: 900, ground: 780 };
  const STEP = 1000 / 120;          // фіксований крок фізики, мс
  const BASE_STEP = 1000 / 60;      // у цих одиницях Matter міряє швидкість
  const GRAVITY = 0.001;            // px / мс²
  const SLING = { x: 270, y: 610, maxPull: 150, minPull: 18 };

  // hp — скільки сумарного імпульсу удару витримує блок; grip — яку частку поштовху вибуху він відчуває
  const MATERIALS = {
    armor: { hp: 140, density: 0.0014, grip: 0.65 },
    glass: { hp: 4,  density: 0.0006 },
    wood:  { hp: 22, density: 0.0008 },
    brick: { hp: 34, density: 0.0011 },
    stone: { hp: 60, density: 0.0013, grip: 0.6 },
    slab:  { hp: 60, density: 0.0010 },
    masonry: { hp: 80, density: 0.0012, grip: 0.6 },
    rampart: { hp: 110, density: 0.0014, grip: 0.8 },
    roof:  { hp: 30, density: 0.0008 },
    tnt:   { hp: 7,  density: 0.0009 },
  };
  // Опуклі контури непрямокутних блоків у частках ширини й висоти. Малюнок (art.js) може мати
  // увігнутий край, фізиці досить опуклого.
  const SHAPES = {
    dome: [[-0.3, 0.5], [-0.5, 0.1], [-0.36, -0.15], [-0.06, -0.5], [0.06, -0.5], [0.36, -0.15], [0.5, 0.1], [0.3, 0.5]],
    tent: [[-0.5, 0.5], [-0.13, -0.5], [0.13, -0.5], [0.5, 0.5]],
    star: [[-0.38, 0.5], [-0.5, -0.12], [0, -0.5], [0.5, -0.12], [0.38, 0.5]],
  };
  const HIT_THRESHOLD = 2.5;        // слабші дотики не шкодять

  // reload — мс від влучання (або вибуху) до наступного пострілу
  const WEAPONS = {
    // Куля пробиває блок, який розбила, і летить далі, втративши частину швидкості
    bullet: { name: 'Куля', r: 11, density: 0.012, speed: 38, restitution: 0.25, reload: 500 },
    // Граната відскакує і вибухає за fuse мс після першого удару або від торкання екрана
    grenade: {
      name: 'Граната', r: 19, density: 0.003, speed: 26, restitution: 0.45, reload: 900,
      tap: 'підірвати', fuse: 1100, blast: { radius: 165, power: 66, push: 24 },
    },
    // Ракета розганяється двигуном burn мс, майже не падає і вибухає від першого ж удару
    rocket: {
      name: 'Ракета', r: 17, density: 0.004, speed: 17, restitution: 0, reload: 900,
      thrust: 0.0021, burn: 800, lift: 0.8, fuse: 0, blast: { radius: 210, power: 100, push: 20 },
    },
    drone: {
      name: 'Дрон-камікадзе', r: 19, density: 0.003, speed: 13, restitution: 0, reload: 850,
      tap: 'пікірувати', lift: 1, burn: 2100, fuse: 0, blast: { radius: 185, power: 94, push: 22 },
    },
    flamingo: {
      name: 'Фламінго', r: 21, density: 0.004, speed: 19, restitution: 0, reload: 1100,
      thrust: 0.0021, burn: 950, lift: 0.8, fuse: 0, blast: { radius: 310, power: 155, push: 28 },
    },
    nuke: {
      name: 'Ядерна бомба', r: 24, density: 0.003, speed: 32, restitution: 0, reload: 1600,
      fuse: 0, blast: { radius: 1080, power: 390, push: 40 },
    },
  };
  const TNT = { fuse: 90, radius: 190, power: 62, push: 26 };

  const FLIGHT_MAX = 4000;
  const FAR = 2200;                 // далі за цю координату снаряд уже нікуди не влучить
  const SETTLE_MIN = 1500;          // після останнього снаряда чекаємо, доки все вляжеться,
  const SETTLE_MAX = 9000;          // але не довше за цей час

  // Швидкість снаряда, якщо відпустити його в точці p
  function launchVelocity(kind, p) {
    const k = WEAPONS[kind].speed / SLING.maxPull;
    return { x: (SLING.x - p.x) * k, y: (SLING.y - p.y) * k };
  }

  function clampPull(dx, dy) {
    const k = Math.min(1, SLING.maxPull / (Math.hypot(dx, dy) || 1));
    return { x: SLING.x + dx * k, y: Math.min(SLING.y + dy * k, WORLD.ground - 30) };
  }

  // Прискорення двигуна понад звичайну гравітацію, px / мс²
  function engineAccel({ thrust, burn, lift }, age, v) {
    if (!burn || age >= burn) return { x: 0, y: 0 };
    if (!thrust) return { x: 0, y: -GRAVITY * lift };
    const speed = Math.hypot(v.x, v.y) || 1;
    return { x: thrust * v.x / speed, y: thrust * v.y / speed - GRAVITY * lift };
  }

  // Політ рахується тим самим кроком, що й у рушії, тож пунктир збігається з траєкторією
  function flightPath(kind, p, steps) {
    const weapon = WEAPONS[kind], k = STEP / BASE_STEP, start = launchVelocity(kind, p), points = [];
    const v = { x: start.x * k, y: start.y * k };
    let { x, y } = p;
    for (let i = 0; i < steps; i++) {
      const a = engineAccel(weapon, i * STEP, v);
      v.x += a.x * STEP * STEP; v.y += (a.y + GRAVITY) * STEP * STEP;
      x += v.x; y += v.y;
      if (y > WORLD.ground - weapon.r) break;
      points.push({ x, y });
    }
    return points;
  }

  // shift — на скільки px присунути будівлю до рогатки (вертикальний телефон)
  function createSim(level, shift = 0) {
    const engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
    engine.gravity.y = 1;
    engine.gravity.scale = GRAVITY;

    const blocks = [], balls = [], events = [];
    const ammo = { ...level.ammo };
    const sim = {
      level, blocks, balls, events, ammo,
      get shift() { return shift; },
      phase: 'ready', time: 0, damage: 0, fired: 0, won: false, stars: 0,
      bounds: null, size: 0, strength: 0, setShift, step, fire, act, canAct, shotsLeft, drain,
    };
    let current = null;             // останній випущений снаряд
    let firedAt = 0;

    Composite.add(engine.world, Bodies.rectangle(WORLD.w / 2, WORLD.ground + 100, WORLD.w * 4, 200, {
      isStatic: true, friction: 0.9,
    }));

    level.build((kind, x, y, w, h, { shape = 'rect', look = null } = {}) => {
      const m = MATERIALS[kind];
      x -= shift;
      const options = { density: m.density, friction: 0.7, frictionStatic: 1.2, restitution: 0.02, slop: 0.03 };
      let body, offset = { x: 0, y: 0 };      // offset — центр мас відносно середини w × h
      if (SHAPES[shape]) {
        const outline = SHAPES[shape].map(([px, py]) => ({ x: px * w, y: py * h }));
        offset = Vertices.centre(outline);
        body = Bodies.fromVertices(x + offset.x, y + offset.y, [outline], options);
      } else {
        body = Bodies.rectangle(x, y, w, h, options);
      }
      const block = {
        kind, shape, look, w, h, offset, body, hp: m.hp, maxHp: m.hp,
        home: { x: body.position.x, y: body.position.y }, down: false, broken: false,
      };
      body.plugin.block = block;
      blocks.push(block);
      Composite.add(engine.world, body);
    });
    const totalArea = blocks.reduce((sum, b) => sum + b.w * b.h, 0);
    sim.size = totalArea;
    sim.strength = blocks.reduce((sum, b) => sum + b.maxHp, 0);
    sim.bounds = {
      left: Math.min(...blocks.map(b => b.body.bounds.min.x)),
      right: Math.max(...blocks.map(b => b.body.bounds.max.x)),
      top: Math.min(...blocks.map(b => b.body.bounds.min.y)),
    };

    // Після повороту переносимо і уламки, і початкові точки відліку пошкоджень.
    // Доки летить снаряд, відстань до цілі має лишатися незмінною.
    function setShift(next) {
      if (sim.phase !== 'ready' || next === shift) return 0;
      const dx = shift - next;
      shift = next;
      for (const block of blocks) {
        block.home.x += dx;
        if (!block.broken) Body.translate(block.body, { x: dx, y: 0 });
      }
      for (const ball of balls) Body.translate(ball.body, { x: dx, y: 0 });
      sim.bounds.left += dx;
      sim.bounds.right += dx;
      return dx;
    }

    Events.on(engine, 'collisionStart', ({ pairs }) => {
      if (!sim.fired) return;       // до першого пострілу будівля лише осідає
      for (const { bodyA, bodyB, collision } of pairs) {
        const shot = bodyA.plugin.shot || bodyB.plugin.shot;
        if (shot) land(shot);
        const a = Body.getVelocity(bodyA), b = Body.getVelocity(bodyB);
        const speed = Math.abs((a.x - b.x) * collision.normal.x + (a.y - b.y) * collision.normal.y);
        if (speed < HIT_THRESHOLD) continue;
        const impulse = speed / (bodyA.inverseMass + bodyB.inverseMass);
        const at = collision.supports[0] || bodyA.position;
        let kind = 'ground';
        for (const body of [bodyA, bodyB]) {
          const { block } = body.plugin;
          if (!block) continue;
          kind = block.kind;
          if (shot) shot.hits.push({ block, cost: Math.min(1, block.hp / impulse) });
          block.hp -= impulse;
        }
        if (shot && !shot.before) shot.before = shot === bodyA.plugin.shot ? a : b;
        events.push({ type: 'hit', kind, by: shot ? shot.kind : null, impulse, x: at.x, y: at.y });
      }
    });

    function drain() { return events.splice(0); }
    function shotsLeft() { return Object.values(ammo).reduce((a, b) => a + b, 0); }

    // Перший дотик до будь-чого: куля відлітала своє, у вибухівки пішов запал
    function land(shot) {
      if (shot.contactAt !== null) return;
      shot.contactAt = sim.time;
      if (!WEAPONS[shot.kind].blast) shot.doneAt = sim.time;
    }

    function removeBall(shot) {
      Composite.remove(engine.world, shot.body);
      balls.splice(balls.indexOf(shot), 1);
    }

    function fire(kind, p) {
      if (sim.phase !== 'ready' || !ammo[kind]) return false;
      const { r, density, restitution } = WEAPONS[kind];
      const body = Bodies.circle(p.x, p.y, r, { density, restitution, friction: 0.6, frictionAir: 0 });
      Body.setVelocity(body, launchVelocity(kind, p));
      // contactAt — перший удар, doneAt — момент, від якого рахується перезарядка
      current = { kind, r, body, age: 0, contactAt: null, doneAt: null, hits: [], before: null };
      body.plugin.shot = current;
      balls.push(current);
      Composite.add(engine.world, body);
      ammo[kind]--;
      sim.fired++;
      sim.phase = 'flying';
      firedAt = sim.time;
      events.push({ type: 'fire', kind, x: p.x, y: p.y });
      return true;
    }

    // Торкання підриває гранату або переводить дрон у піке.
    function canAct() {
      return sim.phase === 'flying' && !!current && !!WEAPONS[current.kind].tap && !current.diving && current.doneAt === null;
    }

    function act() {
      if (!canAct()) return false;
      if (current.kind === 'drone') {
        current.diving = true;
        Body.setVelocity(current.body, { x: 0, y: 23 });
      } else {
        detonate(current);
      }
      return true;
    }

    function detonate(shot) {
      land(shot);
      shot.doneAt = sim.time;
      removeBall(shot);
      explode(shot.body.position, WEAPONS[shot.kind].blast, shot.kind);
    }

    function pierce(shot) {
      if (shot.kind === 'bullet' && shot.hits.length && shot.hits.every(h => h.block.broken)) {
        const keep = 1 - 0.5 * Math.max(...shot.hits.map(h => h.cost));
        Body.setVelocity(shot.body, { x: shot.before.x * keep, y: shot.before.y * keep });
      }
      shot.hits = [];
      shot.before = null;
    }

    function explode({ x, y }, { radius, power, push }, by) {
      events.push({ type: 'boom', by, x, y, radius });
      const bodies = blocks.filter(b => !b.broken).concat(balls);
      for (const item of bodies) {
        const { body } = item, p = body.position;
        // Відстань до найближчої точки блока, а не до центра: довгі плити теж мають відчути вибух
        let dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
        if (item.hp !== undefined) {
          const c = Math.cos(body.angle), s = Math.sin(body.angle);
          const lx = Math.abs(dx * c + dy * s) - item.w / 2, ly = Math.abs(dy * c - dx * s) - item.h / 2;
          d = Math.hypot(Math.max(0, lx), Math.max(0, ly));
        }
        if (d >= radius) continue;
        const fall = 1 - d / radius, len = Math.hypot(dx, dy) || 1, v = Body.getVelocity(body);
        const kick = push * fall * (MATERIALS[item.kind]?.grip ?? 1) / Math.sqrt(Math.max(1, body.mass));
        Body.setVelocity(body, { x: v.x + dx / len * kick, y: v.y + dy / len * kick - kick * 0.25 });
        if (item.hp !== undefined) item.hp -= power * fall;
      }
    }

    function breakBlock(block) {
      block.broken = block.down = true;
      Composite.remove(engine.world, block.body);
      const { position: p, angle } = block.body, v = Body.getVelocity(block.body);
      events.push({ type: 'break', kind: block.kind, look: block.look, x: p.x, y: p.y, w: block.w, h: block.h, angle, vx: v.x, vy: v.y });
      if (block.kind === 'tnt') explode(p, TNT, 'tnt');
    }

    function step() {
      for (const { kind, body, age, contactAt, diving } of balls) {
        if (contactAt !== null || diving) continue;
        const a = engineAccel(WEAPONS[kind], age, body.velocity);
        body.force.x += a.x * body.mass;
        body.force.y += a.y * body.mass;
      }
      Engine.update(engine, STEP);
      sim.time += STEP;

      for (const shot of balls.slice()) {
        shot.age += STEP;
        if (Math.abs(shot.body.position.x - WORLD.w / 2) > FAR) land(shot);
        const { blast, fuse } = WEAPONS[shot.kind];
        if (blast && shot.contactAt !== null && sim.time - shot.contactAt >= fuse) detonate(shot);
      }

      let downArea = 0;
      for (const block of blocks) {
        if (!block.broken && block.hp <= 0) {
          // Вибухівка спрацьовує з паузою, щоб ланцюжок було видно
          if (block.kind === 'tnt' && !block.fuse) block.fuse = sim.time + TNT.fuse;
          if (!block.fuse || sim.time >= block.fuse) breakBlock(block);
        }
        if (!block.down) {
          // Блок рахується зваленим, коли перекинувся, відлетів або впав. Просідання на один
          // поверх не рахується (level.sink), інакше підбита колона «валила» б усю вежу
          const { position: p, angle } = block.body;
          block.down = p.y - block.home.y > level.sink || Math.abs(p.x - block.home.x) > 60 || Math.abs(angle) > 0.6;
        }
        if (block.down) downArea += block.w * block.h;
      }
      sim.damage = downArea / totalArea;
      balls.forEach(pierce);
      updateRules();
    }

    function updateRules() {
      if (sim.phase === 'over' || !sim.fired) return;
      const flight = sim.time - firedAt;
      const sinceHit = current.doneAt === null ? -1 : sim.time - current.doneAt;

      if (sim.damage >= level.goal) {     // ціль досягнуто: нового пострілу вже не даємо
        if (sinceHit > (current.kind === 'nuke' ? 1550 : 600) || flight > SETTLE_MAX) finish(true);
        return;
      }
      if (shotsLeft() > 0) {
        if (sim.phase === 'flying' && (sinceHit > WEAPONS[current.kind].reload || (flight > FLIGHT_MAX && current.contactAt === null))) sim.phase = 'ready';
      } else if (flight > SETTLE_MAX || (sinceHit > SETTLE_MIN && isCalm())) {
        finish(false);
      }
    }

    function isCalm() {
      return [...balls, ...blocks.filter(b => !b.broken)].every(({ body }) =>
        Math.abs(body.position.x - WORLD.w / 2) > WORLD.w || Body.getSpeed(body) < 0.25);
    }

    function finish(won) {
      sim.phase = 'over';
      sim.won = won;
      sim.stars = !won ? 0 : sim.fired <= level.par ? 3 : sim.fired === level.par + 1 ? 2 : 1;
      events.push({ type: 'over', won, stars: sim.stars });
    }

    return sim;
  }

  root.SlingSim = { WORLD, STEP, SLING, MATERIALS, WEAPONS, createSim, clampPull, flightPath };
})(globalThis);
