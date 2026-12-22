// Рівні. build(add) розставляє блоки: add(матеріал, x центра, y центра, ширина, висота).
// sink — на скільки px блок має впасти, щоб рахуватися зваленим (трохи більше за поверх);
// goal — частка будівлі, яку треба зруйнувати; par — за скільки пострілів дають 3 зірки.
(root => {
  'use strict';

  const GROUND = 780;

  // Один поверх: стіни, заповнення прогонів і суцільна плита зверху. Повертає рівень наступної підлоги.
  // fill — матеріал на кожен прогін ('glass', 'tnt', null) або один на всі.
  function storey(add, { cx, base, bays, bay, height, pillar = 26, wall = 'brick', top = 'slab', slab = 22, fill = 'glass', overhang = 8 }) {
    const left = cx - bay * bays / 2;
    for (let i = 0; i <= bays; i++) add(wall, left + i * bay, base - height / 2, pillar, height);
    for (let i = 0; i < bays; i++) {
      const kind = Array.isArray(fill) ? fill[i] : fill;
      if (!kind) continue;
      const size = kind === 'tnt' ? 48 : Math.round(height * 0.77);
      const width = kind === 'tnt' ? 48 : bay - pillar - 8;
      add(kind, left + (i + 0.5) * bay, base - size / 2, width, size);
    }
    add(top, cx, base - height - slab / 2, bay * bays + pillar + overhang * 2, slab);
    return base - height - slab;
  }

  function roof(add, { cx, base, width, rows, shrink, height = 34, kind = 'roof' }) {
    for (let i = 0; i < rows; i++) add(kind, cx, base - height * (i + 0.5), width - i * shrink, height);
  }

  // Кожна наступна будівля більша й міцніша за попередню; це перевіряє tests/sim.test.js.
  // Зброя додається по черзі: кулі, гранати, ракети.
  root.SLING_LEVELS = [
    {
      id: 'hut', name: 'Хатина', goal: 0.75, par: 2, sink: 60,
      ammo: { bullet: 4 },
      sky: ['#f6c98d', '#f2a477', '#e98a6b'], land: '#5a4250', hills: '#dc8066',
      build(add) {
        const cx = 1120;
        const top = storey(add, { cx, base: GROUND, bays: 2, bay: 150, height: 130, wall: 'wood', top: 'wood' });
        roof(add, { cx, base: top, width: 320, rows: 4, shrink: 74, height: 32 });
      },
    },
    {
      id: 'house', name: 'Будинок', goal: 0.75, par: 2, sink: 140,
      ammo: { bullet: 2, grenade: 2 },
      sky: ['#bfe0e2', '#e6e3c4', '#f3cf9b'], land: '#4d5a49', hills: '#b9c79c',
      build(add) {
        const cx = 1160;
        let base = GROUND;
        for (let i = 0; i < 3; i++) base = storey(add, { cx, base, bays: 3, bay: 124, height: 104 });
        roof(add, { cx, base, width: 358, rows: 3, shrink: 110 });
      },
    },
    {
      id: 'factory', name: 'Завод', goal: 0.87, par: 3, sink: 145,
      ammo: { bullet: 2, grenade: 3 },
      sky: ['#f8dfa4', '#f3c07a', '#dd9a5c'], land: '#54453a', hills: '#d39a5e',
      build(add) {
        const cx = 1110;
        let base = storey(add, { cx, base: GROUND, bays: 4, bay: 112, height: 108, wall: 'stone', fill: ['wood', 'glass', 'tnt', 'wood'] });
        base = storey(add, { cx, base, bays: 4, bay: 112, height: 108, fill: ['glass', 'glass', 'glass', 'tnt'] });
        base = storey(add, { cx, base, bays: 4, bay: 112, height: 108 });
        roof(add, { cx, base, width: 470, rows: 2, shrink: 140 });
        for (let i = 0; i < 7; i++) add('brick', 1412, GROUND - 31 - i * 62, 62, 62);   // димар
      },
    },
    {
      id: 'fort', name: 'Фортеця', goal: 0.8, par: 4, sink: 140,
      ammo: { bullet: 2, grenade: 2, rocket: 2 },
      sky: ['#cfdde8', '#dcd5d8', '#e8bfa9'], land: '#474a55', hills: '#b7aeb6',
      build(add) {
        // Мур попереду закриває головну башту від прямого пострілу
        for (let i = 0; i < 6; i++) add('stone', 850, GROUND - 28 - i * 56, 90, 56);
        const cx = 1220;
        let base = GROUND;
        for (let i = 0; i < 4; i++) {
          base = storey(add, { cx, base, bays: 3, bay: 130, height: 104, pillar: 40, wall: 'stone', fill: i % 2 ? 'glass' : 'wood' });
        }
        for (let i = 0; i < 5; i++) add('stone', cx - 196 + i * 98, base - 21, 48, 42);
      },
    },
    {
      id: 'skyscraper', name: 'Хмарочос', goal: 0.93, par: 4, sink: 140,
      ammo: { bullet: 1, grenade: 2, rocket: 2 },
      sky: ['#a9cfe0', '#d3dcdc', '#f1cdb0'], land: '#3f4a5a', hills: '#a8bcc4',
      build(add) {
        const cx = 1230;
        let base = GROUND;
        for (let i = 0; i < 7; i++) {
          const fill = i === 5 ? ['glass', 'tnt', 'glass', 'glass'] : 'glass';
          base = storey(add, { cx, base, bays: 4, bay: 112, height: 76, pillar: 28, wall: 'steel', slab: 18, fill });
        }
        roof(add, { cx, base, width: 220, rows: 1, shrink: 0, height: 36, kind: 'steel' });
      },
    },
  ];
})(globalThis);
