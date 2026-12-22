// Запуск: node --test
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.Matter = require('../vendor/matter.min.js');
require('../sim.js');
require('../levels.js');

const { SlingSim: S, SLING_LEVELS: LEVELS } = globalThis;
const run = (sim, until, max = 1500) => { for (let i = 0; i < max && !until(); i++) sim.step(); };

for (const level of LEVELS) {
  test(`${level.name}: будівля стоїть сама і поміщається у світ`, () => {
    const sim = S.createSim(level);
    run(sim, () => false, 600);
    assert.equal(sim.damage, 0);
    assert.equal(sim.phase, 'ready');
    assert.ok(sim.bounds.right < S.WORLD.w - 40 && sim.bounds.top > 60, JSON.stringify(sim.bounds));
    assert.ok(level.par <= sim.shotsLeft());
  });
}

test('політ збігається з пунктиром', () => {
  const sim = S.createSim(LEVELS[0]);
  const p = S.clampPull(-140, 60);
  const path = S.flightPath('stone', p, 40);
  sim.fire('stone', p);
  for (const point of path) {
    sim.step();
    const { x, y } = sim.balls[0].body.position;
    assert.ok(Math.hypot(x - point.x, y - point.y) < 0.5);
  }
});

test('промахи всіма снарядами — програш', () => {
  const sim = S.createSim(LEVELS[0]);
  while (sim.shotsLeft()) {
    sim.fire('stone', S.clampPull(-30, 0));
    run(sim, () => sim.phase !== 'flying');
  }
  assert.equal(sim.phase, 'over');
  assert.equal(sim.won, false);
  assert.equal(sim.stars, 0);
});

test('трійка ділиться один раз і лише в польоті', () => {
  const sim = S.createSim(LEVELS.find(l => l.ammo.triple));
  sim.fire('triple', S.clampPull(-140, 60));
  run(sim, () => false, 20);
  assert.equal(sim.act(), true);
  assert.equal(sim.balls.length, 3);
  assert.equal(sim.act(), false);
});

test('бомба вибухає після удару навіть без торкання', () => {
  const sim = S.createSim(LEVELS.find(l => l.ammo.bomb));
  sim.fire('bomb', S.clampPull(-148, 20));
  run(sim, () => sim.balls.length === 0);
  assert.ok(sim.drain().some(e => e.type === 'boom'));
  assert.ok(sim.damage > 0);
});

test('не можна стріляти без снарядів або під час польоту', () => {
  const sim = S.createSim(LEVELS[0]);
  assert.equal(sim.fire('bomb', S.clampPull(-140, 0)), false);
  assert.equal(sim.fire('stone', S.clampPull(-140, 0)), true);
  assert.equal(sim.fire('stone', S.clampPull(-140, 0)), false);
});
