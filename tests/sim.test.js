// Запуск: node --test
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.Matter = require('../vendor/matter.min.js');
require('../sim.js');
require('../levels.js');

const { SlingSim: S, SLING_LEVELS: LEVELS } = globalThis;
const run = (sim, until, max = 1500) => { for (let i = 0; i < max && !until(); i++) sim.step(); };
const range = (level, ammo) => ({ ...level, ammo: { bullet: 0, grenade: 0, rocket: 0, ...ammo } });
const EMPTY = { id: 'empty', goal: 1, par: 1, sink: 60, build: add => add('stone', 5000, 750, 60, 60) };
const pane = x => ({ id: 'pane', goal: 1, par: 1, sink: 60, build: add => add('glass', x, 580, 18, 400) });

test('шість рівнів, кожна будівля більша й міцніша за попередню', () => {
  assert.equal(LEVELS.length, 6);
  const sims = LEVELS.map(S.createSim);
  for (let i = 1; i < sims.length; i++) {
    assert.ok(sims[i].size > sims[i - 1].size * 1.1, `розмір ${LEVELS[i].name}: ${sims[i].size} проти ${sims[i - 1].size}`);
    assert.ok(sims[i].strength > sims[i - 1].strength * 1.3, `міцність ${LEVELS[i].name}: ${sims[i].strength} проти ${sims[i - 1].strength}`);
  }
});

test('зброя з\'являється по черзі: кулі, гранати, ракети, дрони, Фламінго, ядерна бомба', () => {
  const order = [...new Set(LEVELS.flatMap(l => Object.keys(l.ammo)))];
  assert.deepEqual(order, ['bullet', 'grenade', 'rocket', 'drone', 'flamingo', 'nuke']);
  assert.deepEqual(Object.keys(S.WEAPONS), order);
  assert.deepEqual(Object.keys(LEVELS[0].ammo), ['bullet']);
  assert.ok(!LEVELS[1].ammo.rocket);
});

for (const level of LEVELS) for (const shift of [0, 280]) {
  test(`${level.name}, зсув ${shift}: будівля стоїть сама і поміщається у світ`, () => {
    const sim = S.createSim(level, shift);
    assert.ok(sim.bounds.left > S.SLING.x + 200);
    run(sim, () => false, 600);
    assert.equal(sim.damage, 0);
    assert.equal(sim.phase, 'ready');
    assert.ok(sim.bounds.right < S.WORLD.w - 40 && sim.bounds.top > 60, JSON.stringify(sim.bounds));
    assert.ok(level.par <= sim.shotsLeft());
  });
}

for (const kind of Object.keys(S.WEAPONS)) {
  test(`${kind}: політ збігається з пунктиром`, () => {
    const sim = S.createSim(range(EMPTY, { [kind]: 1 }));
    const p = S.clampPull(-140, 60), path = S.flightPath(kind, p, 120);
    sim.fire(kind, p);
    for (const point of path) {
      sim.step();
      const { x, y } = sim.balls[0].body.position;
      assert.ok(Math.hypot(x - point.x, y - point.y) < 1, `${x},${y} проти ${point.x},${point.y}`);
    }
  });

  test(`${kind}: не проскакує крізь найтонший блок`, () => {
    for (let x = 800; x < 824; x += 2) {
      const sim = S.createSim(range(pane(x), { [kind]: 1 }));
      sim.fire(kind, S.clampPull(-150, 0));
      run(sim, () => sim.blocks[0].hp < sim.blocks[0].maxHp, 200);
      assert.ok(sim.blocks[0].hp < sim.blocks[0].maxHp, `скло на x=${x}`);
    }
  });
}

test('куля пробиває скло і летить далі', () => {
  const sim = S.createSim(range(pane(800), { bullet: 1 }));
  sim.fire('bullet', S.clampPull(-150, 0));
  run(sim, () => sim.balls[0].body.position.x > 900, 200);
  assert.ok(sim.blocks[0].broken);
  assert.ok(sim.balls[0].body.position.x > 900);
});

test('граната: вибух від торкання або сама після удару', () => {
  const tapped = S.createSim(LEVELS[1]);
  tapped.fire('grenade', S.clampPull(-140, 60));
  run(tapped, () => false, 20);
  assert.equal(tapped.act(), true);
  assert.equal(tapped.balls.length, 0);
  assert.equal(tapped.act(), false);

  const left = S.createSim(LEVELS[1]);
  left.fire('grenade', S.clampPull(-148, 20));
  run(left, () => left.balls.length === 0);
  assert.ok(left.drain().some(e => e.type === 'boom' && e.by === 'grenade'));
  assert.ok(left.damage > 0);
});

test('ракета розганяється, вибухає від удару і сильніша за гранату', () => {
  const sim = S.createSim(LEVELS[3]);
  sim.fire('rocket', S.clampPull(-148, 40));
  const speed = () => sim.balls[0].body.speed;
  sim.step();
  const slow = speed();
  run(sim, () => false, 50);
  assert.ok(speed() > slow * 1.4);
  assert.equal(sim.act(), false);
  run(sim, () => sim.balls.length === 0);
  assert.ok(sim.drain().some(e => e.type === 'boom' && e.by === 'rocket'));
  assert.ok(S.WEAPONS.rocket.blast.power > S.WEAPONS.grenade.blast.power);
});

test('промахи всіма снарядами — програш', () => {
  for (const level of LEVELS) {
    const sim = S.createSim(level);
    run(sim, () => {
      const kind = Object.keys(sim.ammo).find(k => sim.ammo[k]);
      if (sim.phase === 'ready' && kind) sim.fire(kind, S.clampPull(40, 0));
      return sim.phase === 'over';
    }, 30000);
    assert.equal(sim.phase, 'over', level.name);
    assert.equal(sim.won, false);
    assert.equal(sim.stars, 0);
  }
});

test('не можна стріляти без снарядів або під час польоту', () => {
  const sim = S.createSim(LEVELS[0]);
  assert.equal(sim.fire('rocket', S.clampPull(-140, 0)), false);
  assert.equal(sim.fire('bullet', S.clampPull(-140, 0)), true);
  assert.equal(sim.fire('bullet', S.clampPull(-140, 0)), false);
});

for (const shift of [0, 280]) {
  test(`Бункер, зсув ${shift}: влучання ядерною бомбою дає три зірки`, () => {
    const bunker = LEVELS.at(-1);
    assert.equal(bunker.id, 'bunker');
    assert.ok(LEVELS.slice(0, -1).every(level => !level.ammo.nuke));
    const sim = S.createSim(bunker, shift);
    run(sim, () => false, 120);
    assert.ok(sim.fire('nuke', S.clampPull(-150, 0)));
    run(sim, () => sim.phase === 'over', 600);
    assert.equal(sim.drain().filter(e => e.type === 'boom' && e.by === 'nuke').length, 1);
    assert.equal(sim.ammo.nuke, 1);
    assert.ok(sim.won);
    assert.equal(sim.stars, 3);
  });
}

test('дрони доступні лише в Соборі та Кремлі, вибухають при ударі', () => {
  assert.deepEqual(LEVELS.map(level => level.ammo.drone || 0), [0, 0, 0, 2, 3, 0]);
  for (const level of LEVELS.filter(l => l.ammo.drone)) {
    const sim = S.createSim(level);
    assert.ok(sim.fire('drone', S.clampPull(-150, 0)));
    run(sim, () => sim.phase === 'ready', 500);
    assert.equal(sim.ammo.drone, level.ammo.drone - 1);
    assert.equal(sim.balls.length, 0);
    assert.equal(sim.drain().filter(e => e.type === 'boom' && e.by === 'drone').length, 1);
    assert.ok(sim.damage > 0);
  }
});

test('дрон переходить у піке лише раз і вибухає після зіткнення', () => {
  const sim = S.createSim(range(EMPTY, { drone: 1 }));
  sim.fire('drone', S.clampPull(-140, 50));
  run(sim, () => false, 60);
  const x = sim.balls[0].body.position.x;
  assert.ok(sim.act());
  assert.equal(sim.act(), false);
  assert.equal(sim.balls.length, 1);
  run(sim, () => !sim.balls.length, 200);
  const boom = sim.drain().find(e => e.type === 'boom');
  assert.equal(boom.by, 'drone');
  assert.ok(Math.abs(boom.x - x) < 1);
});

test('Фламінго доступна один раз лише на п’ятому рівні', () => {
  assert.deepEqual(LEVELS.map(level => level.ammo.flamingo || 0), [0, 0, 0, 0, 1, 0]);
  for (const shift of [0, 280]) {
    const sim = S.createSim(LEVELS[4], shift);
    const pull = S.clampPull(-150, 0);
    assert.ok(sim.fire('flamingo', pull));
    run(sim, () => sim.phase === 'ready', 500);
    const blasts = sim.drain().filter(e => e.type === 'boom' && e.by === 'flamingo');
    assert.equal(blasts.length, 1);
    assert.ok(blasts[0].radius > S.WEAPONS.rocket.blast.radius);
    assert.ok(sim.damage > 0);
    assert.equal(sim.ammo.flamingo, 0);
    assert.equal(sim.ammo.rocket, 5);
    assert.equal(sim.fire('flamingo', pull), false);
    assert.ok(sim.fire('rocket', pull));
  }
});

test('поворот екрана змінює відстань без втрати пошкоджень і боєзапасу', () => {
  const sim = S.createSim(LEVELS[4], 280);
  const left = sim.bounds.left;
  sim.fire('drone', S.clampPull(-150, 0));
  assert.equal(sim.setShift(-200), 0);
  assert.equal(sim.bounds.left, left);
  run(sim, () => sim.phase === 'ready', 500);
  assert.ok(sim.damage > 0);
  const state = () => [sim.damage, sim.fired, sim.shotsLeft(), ...sim.blocks.map(b => b.hp)];
  const before = state();
  const live = sim.blocks.find(b => !b.broken);
  const x = live.body.position.x;
  assert.equal(sim.setShift(-200), 480);
  assert.equal(sim.bounds.left, left + 480);
  assert.equal(live.body.position.x, x + 480);
  assert.equal(sim.setShift(-200), 0);
  assert.deepEqual(state(), before);
  assert.equal(sim.setShift(280), -480);
  assert.equal(sim.bounds.left, left);
  assert.deepEqual(state(), before);
});

for (const level of LEVELS) {
  test(`${level.name}: у горизонтальному режимі снаряд долітає до будівлі`, () => {
    const sim = S.createSim(level, -200);
    const kind = Object.keys(level.ammo).at(-1);
    sim.fire(kind, S.clampPull(-150, 0));
    run(sim, () => sim.damage > 0, 600);
    assert.ok(sim.damage > 0);
  });
}
