const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.Matter = require('../vendor/matter.min.js');
require('../sim.js');
require('../levels.js');
require('../languages.js');

const { messages, resolve } = globalThis.SlingLanguages;

test('вибір мови враховує регіон, пріоритет користувача й резервну українську', () => {
  assert.equal(resolve(['pl', 'en-US']), 'pl');
  assert.equal(resolve([undefined, 'fr', 'en-GB']), 'en');
  assert.equal(resolve(['PL-PL']), 'pl');
  assert.equal(resolve(['uk-UA', 'en']), 'uk');
  assert.equal(resolve(['de', 'toString']), 'uk');
});

for (const code of ['uk', 'en', 'pl']) {
  test(`${code}: усі рівні, назви зброї, підказки та повідомлення мають переклад`, () => {
    const t = messages[code];
    assert.deepEqual(Object.keys(t).sort(), Object.keys(messages.uk).sort());
    for (const { id } of globalThis.SLING_LEVELS) assert.ok(t.buildings[id]);
    for (const key of Object.keys(globalThis.SlingSim.WEAPONS)) {
      assert.ok(t.weapons[key]);
      assert.ok(t.hints[key]);
    }
    assert.ok(t.hints.start && t.hints.unlocked);
    for (const key of ['stars', 'shots', 'par']) assert.match(t[key](2), /2/);
    assert.match(t.ammo(t.weapons.drone, 5), /5/);
    assert.match(t.damage(64, 75), /64%.*75%/);
  });
}
