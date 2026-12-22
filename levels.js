// Рівні. build(add) розставляє блоки: add(матеріал, x центра, y центра, ширина, висота).
// goal — частка будівлі, яку треба зруйнувати; par — за скільки снарядів дають 3 зірки.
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

  root.SLING_LEVELS = [
    {
      id: 'hut', name: 'Хатина', goal: 0.7, par: 2,
      ammo: { stone: 4 },
      sky: ['#f6c98d', '#f2a477', '#e98a6b'], land: '#5a4250', hills: '#dc8066',
      build(add) {
        const cx = 1120;
        const top = storey(add, { cx, base: GROUND, bays: 2, bay: 150, height: 130, wall: 'wood', top: 'wood' });
        roof(add, { cx, base: top, width: 320, rows: 4, shrink: 74, height: 32 });
      },
    },
    {
      id: 'house', name: 'Триповерхівка', goal: 0.65, par: 3,
      ammo: { stone: 3, heavy: 2 },
      sky: ['#bfe0e2', '#e6e3c4', '#f3cf9b'], land: '#4d5a49', hills: '#b9c79c',
      build(add) {
        const cx = 1180;
        let base = GROUND;
        for (let i = 0; i < 3; i++) base = storey(add, { cx, base, bays: 3, bay: 124, height: 104 });
        roof(add, { cx, base, width: 358, rows: 3, shrink: 110 });
      },
    },
    {
      id: 'tower', name: 'Вежа', goal: 0.8, par: 2,
      ammo: { stone: 1, triple: 2 },
      sky: ['#f4d5c9', '#efb3b0', '#d98c9a'], land: '#4f3f5c', hills: '#cf8296',
      build(add) {
        const cx = 1160;
        let base = GROUND;
        for (let i = 0; i < 5; i++) base = storey(add, { cx, base, bays: 1, bay: 130, height: 84, pillar: 30, slab: 20 });
        roof(add, { cx, base, width: 190, rows: 2, shrink: 0, height: 40, kind: 'stone' });
        roof(add, { cx, base: base - 80, width: 150, rows: 2, shrink: 80, height: 26 });
      },
    },
    {
      id: 'depot', name: 'Склад', goal: 0.88, par: 2,
      ammo: { stone: 2, heavy: 1, bomb: 1 },
      sky: ['#f8dfa4', '#f3c07a', '#dd9a5c'], land: '#54453a', hills: '#d39a5e',
      build(add) {
        const cx = 1150;
        let base = storey(add, { cx, base: GROUND, bays: 4, bay: 120, height: 110, fill: ['wood', null, 'tnt', 'wood'], wall: 'brick' });
        base = storey(add, { cx, base, bays: 4, bay: 120, height: 96, fill: ['glass', 'glass', 'glass', 'tnt'], wall: 'brick' });
        roof(add, { cx, base, width: 480, rows: 2, shrink: 150 });
      },
    },
    {
      id: 'fort', name: 'Фортеця', goal: 0.8, par: 3,
      ammo: { stone: 1, heavy: 2, bomb: 2 },
      sky: ['#cfdde8', '#dcd5d8', '#e8bfa9'], land: '#474a55', hills: '#b7aeb6',
      build(add) {
        // Мур попереду закриває головну башту від прямого пострілу
        for (let i = 0; i < 5; i++) add('stone', 900, GROUND - 28 - i * 56, 64, 56);
        const cx = 1200;
        let base = GROUND;
        for (let i = 0; i < 3; i++) {
          base = storey(add, { cx, base, bays: 2, bay: 132, height: 100, pillar: 40, wall: 'stone', fill: i === 1 ? 'glass' : 'wood' });
        }
        for (const dx of [-132, -44, 44, 132]) add('stone', cx + dx, base - 20, 44, 40);
      },
    },
    {
      id: 'skyscraper', name: 'Хмарочос', goal: 0.9, par: 2,
      ammo: { stone: 1, heavy: 1, bomb: 1, triple: 1 },
      sky: ['#a9cfe0', '#d3dcdc', '#f1cdb0'], land: '#3f4a5a', hills: '#a8bcc4',
      build(add) {
        const cx = 1180;
        let base = GROUND;
        for (let i = 0; i < 6; i++) {
          const fill = i === 2 ? ['glass', 'tnt'] : 'glass';
          base = storey(add, { cx, base, bays: 2, bay: 118, height: 78, pillar: 28, wall: 'slab', slab: 18, fill });
        }
        roof(add, { cx, base, width: 130, rows: 1, shrink: 0, height: 36, kind: 'slab' });
      },
    },
  ];
})(globalThis);
