// Симуляція: фізика, снаряди, руйнування, правила. Без DOM, тому працює і в Node (див. tests/).
(root => {
  'use strict';

  const { Engine, Bodies, Body, Composite, Events } = root.Matter;

  const WORLD = { w: 1600, h: 900, ground: 780 };
  const STEP = 1000 / 120;          // фіксований крок фізики, мс
  const BASE_STEP = 1000 / 60;      // у цих одиницях Matter міряє швидкість
  const GRAVITY = 0.001;            // px / мс²
  const SLING = { x: 270, y: 610, maxPull: 150, minPull: 18 };

  // hp — скільки сумарного імпульсу удару витримує блок
  const MATERIALS = {
    glass: { hp: 4,  density: 0.0006 },
    wood:  { hp: 22, density: 0.0008 },
    brick: { hp: 34, density: 0.0011 },
    stone: { hp: 60, density: 0.0013 },
    slab:  { hp: 60, density: 0.0010 },
    roof:  { hp: 30, density: 0.0008 },
    tnt:   { hp: 7,  density: 0.0009 },
  };
  const HIT_THRESHOLD = 2.5;        // слабші дотики не шкодять

  const SHOTS = {
    stone:  { name: 'Камінь', r: 21, density: 0.0030, speed: 27 },
    heavy:  { name: 'Ядро',   r: 27, density: 0.0055, speed: 23 },
    bomb:   { name: 'Бомба',  r: 22, density: 0.0025, speed: 26, tap: 'підірвати' },
    triple: { name: 'Трійка', r: 21, density: 0.0030, speed: 27, tap: 'розділити' },
  };
  const FRAGMENT = { r: 16, density: 0.0040, spread: 0.13 };
  const BOMB = { fuse: 450, radius: 170, power: 62, push: 24 };
  const TNT = { fuse: 90, radius: 190, power: 62, push: 26 };

  const RELOAD = 900;               // мс після першого удару до наступного снаряда
  const FLIGHT_MAX = 4000;
  const SETTLE_MIN = 1500;          // після останнього снаряда чекаємо, доки все вляжеться,
  const SETTLE_MAX = 9000;          // але не довше за цей час

  // Швидкість снаряда, якщо відпустити його в точці p
  function launchVelocity(kind, p) {
    const k = SHOTS[kind].speed / SLING.maxPull;
    return { x: (SLING.x - p.x) * k, y: (SLING.y - p.y) * k };
  }

  function clampPull(dx, dy) {
    const k = Math.min(1, SLING.maxPull / (Math.hypot(dx, dy) || 1));
    return { x: SLING.x + dx * k, y: Math.min(SLING.y + dy * k, WORLD.ground - 30) };
  }

  // Політ рахується тим самим кроком, що й у рушії, тож пунктир збігається з траєкторією
  function flightPath(kind, p, steps) {
    const k = STEP / BASE_STEP, v = launchVelocity(kind, p), g = GRAVITY * STEP * STEP;
    const points = [];
    let { x, y } = p, vx = v.x * k, vy = v.y * k;
    for (let i = 0; i < steps; i++) {
      vy += g; x += vx; y += vy;
      if (y > WORLD.ground - SHOTS[kind].r) break;
      points.push({ x, y });
    }
    return points;
  }

  function createSim(level) {
    const engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
    engine.gravity.y = 1;
    engine.gravity.scale = GRAVITY;

    const blocks = [], balls = [], events = [];
    const ammo = { ...level.ammo };
    const sim = {
      level, blocks, balls, events, ammo,
      phase: 'ready', time: 0, damage: 0, fired: 0, won: false, stars: 0,
      bounds: null, step, fire, act, canAct, shotsLeft, drain,
    };
    let current = null;             // останній випущений снаряд
    let firedAt = 0;

    Composite.add(engine.world, Bodies.rectangle(WORLD.w / 2, WORLD.ground + 100, WORLD.w * 4, 200, {
      isStatic: true, friction: 0.9,
    }));

    level.build((kind, x, y, w, h) => {
      const m = MATERIALS[kind];
      const body = Bodies.rectangle(x, y, w, h, {
        density: m.density, friction: 0.7, frictionStatic: 1.2, restitution: 0.02, slop: 0.03,
      });
      const block = { kind, w, h, body, hp: m.hp, maxHp: m.hp, home: { x, y }, down: false, broken: false };
      body.plugin.block = block;
      blocks.push(block);
      Composite.add(engine.world, body);
    });
    const totalArea = blocks.reduce((sum, b) => sum + b.w * b.h, 0);
    sim.bounds = {
      left: Math.min(...blocks.map(b => b.home.x - b.w / 2)),
      right: Math.max(...blocks.map(b => b.home.x + b.w / 2)),
      top: Math.min(...blocks.map(b => b.home.y - b.h / 2)),
    };

    Events.on(engine, 'collisionStart', ({ pairs }) => {
      if (!sim.fired) return;       // до першого пострілу будівля лише осідає
      for (const { bodyA, bodyB, collision } of pairs) {
        for (const body of [bodyA, bodyB]) {
          const shot = body.plugin.shot;
          if (shot && shot.contactAt === null) shot.contactAt = sim.time;
        }
        const a = Body.getVelocity(bodyA), b = Body.getVelocity(bodyB);
        const speed = Math.abs((a.x - b.x) * collision.normal.x + (a.y - b.y) * collision.normal.y);
        if (speed < HIT_THRESHOLD) continue;
        const impulse = speed / (bodyA.inverseMass + bodyB.inverseMass);
        const at = collision.supports[0] || bodyA.position;
        let kind = 'ground';
        for (const body of [bodyA, bodyB]) {
          if (!body.plugin.block) continue;
          kind = body.plugin.block.kind;
          body.plugin.block.hp -= impulse;
        }
        events.push({ type: 'hit', kind, impulse, x: at.x, y: at.y });
      }
    });

    function drain() { return events.splice(0); }
    function shotsLeft() { return Object.values(ammo).reduce((a, b) => a + b, 0); }

    function addBall(kind, r, density, p, v) {
      const body = Bodies.circle(p.x, p.y, r, { density, friction: 0.6, frictionAir: 0, restitution: 0.25 });
      Body.setVelocity(body, v);
      const shot = { kind, r, body, contactAt: null, spent: false };
      body.plugin.shot = shot;
      balls.push(shot);
      Composite.add(engine.world, body);
      return shot;
    }

    function removeBall(shot) {
      Composite.remove(engine.world, shot.body);
      balls.splice(balls.indexOf(shot), 1);
    }

    function fire(kind, p) {
      if (sim.phase !== 'ready' || !ammo[kind]) return false;
      const { r, density } = SHOTS[kind];
      current = addBall(kind, r, density, p, launchVelocity(kind, p));
      ammo[kind]--;
      sim.fired++;
      sim.phase = 'flying';
      firedAt = sim.time;
      events.push({ type: 'fire', kind, x: p.x, y: p.y });
      return true;
    }

    // Дія снаряда в польоті: бомбу підірвати, трійку розділити
    function canAct() {
      if (!current || current.spent) return false;
      return current.kind === 'bomb' || (current.kind === 'triple' && current.contactAt === null);
    }

    function act() {
      if (!canAct()) return false;
      if (current.kind === 'bomb') detonate(current);
      else split(current);
      return true;
    }

    function detonate(shot) {
      shot.spent = true;
      if (shot.contactAt === null) shot.contactAt = sim.time;
      removeBall(shot);
      explode(shot.body.position, BOMB);
    }

    function split(shot) {
      shot.spent = true;
      removeBall(shot);
      const { x, y } = shot.body.position, v = Body.getVelocity(shot.body);
      const speed = Math.hypot(v.x, v.y), angle = Math.atan2(v.y, v.x);
      const parts = [-1, 0, 1].map(i => {
        const a = angle + i * FRAGMENT.spread, side = i * (FRAGMENT.r * 2 + 2);
        return addBall('fragment', FRAGMENT.r, FRAGMENT.density,
          { x: x - Math.sin(angle) * side, y: y + Math.cos(angle) * side },
          { x: Math.cos(a) * speed, y: Math.sin(a) * speed });
      });
      current = parts[1];
      events.push({ type: 'split', x, y });
    }

    function explode({ x, y }, { radius, power, push }) {
      events.push({ type: 'boom', x, y, radius });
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
        const kick = push * fall / Math.sqrt(Math.max(1, body.mass));
        Body.setVelocity(body, { x: v.x + dx / len * kick, y: v.y + dy / len * kick - kick * 0.25 });
        if (item.hp !== undefined) item.hp -= power * fall;
      }
    }

    function breakBlock(block) {
      block.broken = block.down = true;
      Composite.remove(engine.world, block.body);
      const { position: p, angle } = block.body, v = Body.getVelocity(block.body);
      events.push({ type: 'break', kind: block.kind, x: p.x, y: p.y, w: block.w, h: block.h, angle, vx: v.x, vy: v.y });
      if (block.kind === 'tnt') explode(p, TNT);
    }

    function step() {
      Engine.update(engine, STEP);
      sim.time += STEP;

      for (const shot of balls.slice()) {
        if (shot.kind === 'bomb' && shot.contactAt !== null && sim.time - shot.contactAt > BOMB.fuse) detonate(shot);
      }

      let downArea = 0;
      for (const block of blocks) {
        if (!block.broken && block.hp <= 0) {
          // Вибухівка спрацьовує з паузою, щоб ланцюжок було видно
          if (block.kind === 'tnt' && !block.fuse) block.fuse = sim.time + TNT.fuse;
          if (!block.fuse || sim.time >= block.fuse) breakBlock(block);
        }
        if (!block.down) {
          // Блок рахується зваленим, коли просів, відлетів або перекинувся
          const { position: p, angle } = block.body;
          block.down = p.y - block.home.y > 30 || Math.abs(p.x - block.home.x) > 60 || Math.abs(angle) > 0.6;
        }
        if (block.down) downArea += block.w * block.h;
      }
      sim.damage = downArea / totalArea;
      updateRules();
    }

    function updateRules() {
      if (sim.phase === 'over' || !sim.fired) return;
      const flight = sim.time - firedAt;
      const sinceHit = current.contactAt === null ? -1 : sim.time - current.contactAt;

      if (sim.damage >= level.goal && sinceHit > 600) return finish(true);
      if (shotsLeft() > 0) {
        if (sim.phase === 'flying' && (sinceHit > RELOAD || flight > FLIGHT_MAX)) sim.phase = 'ready';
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

  root.SlingSim = { WORLD, STEP, SLING, MATERIALS, SHOTS, createSim, clampPull, flightPath };
})(globalThis);
