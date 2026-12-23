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

  // Ярус башти: дві стіни, заповнення між ними й карниз зверху. Повертає рівень наступного ярусу.
  function tier(add, { x, base, w, h, wall, kind, fill, fillKind = kind, cornice, ledge = 14, overhang = 8 }) {
    add(kind, x - (w - wall) / 2, base - h / 2, wall, h, { look: { type: 'wall', colors: cornice.wall } });
    add(kind, x + (w - wall) / 2, base - h / 2, wall, h, { look: { type: 'wall', colors: cornice.wall } });
    add(fillKind, x, base - h / 2 + 1, w - wall * 2 - 4, h - 2, { look: fill });
    add('slab', x, base - h - ledge / 2, w + overhang * 2, ledge, { look: { type: 'cornice', colors: cornice.top } });
    return base - h - ledge;
  }

  // Собор Василя Блаженного: галерея з арками, чотири башти з різними банями і шатро посередині
  function buildCathedral(add) {
    const cx = 1215, RED = '#c8482f', CREAM = '#f3e3c3', GREEN = '#3f8f63';
    const cornice = { wall: [RED, CREAM], top: [CREAM, GREEN] };
    const window = { type: 'arch', colors: [RED, CREAM] };

    const bays = 5, bay = 114, pillar = 34, height = 96;
    for (let i = 0; i <= bays; i++) {
      add('masonry', cx + (i - bays / 2) * bay, GROUND - height / 2, pillar, height, { look: { type: 'wall', colors: [RED, CREAM] } });
    }
    for (let i = 0; i < bays; i++) {
      add('brick', cx + (i - 2) * bay, GROUND - height / 2 + 1, bay - pillar - 4, height - 2, { look: { type: 'arch', colors: ['#d9603f', CREAM] } });
    }
    add('slab', cx, GROUND - height - 11, bays * bay + pillar + 16, 22, { look: { type: 'cornice', colors: [CREAM, GREEN] } });
    const roof = GROUND - height - 22;

    const tower = (dx, w, h, tiers, dome) => {
      let base = roof;
      for (let i = 0; i < tiers; i++) base = tier(add, { x: cx + dx, base, w, h, wall: 26, kind: 'masonry', fill: window, fillKind: 'brick', cornice, overhang: 4 });
      add('roof', cx + dx, base - dome.h / 2, dome.w, dome.h, { shape: 'dome', look: dome });
    };
    tower(-226, 100, 84, 2, { w: 118, h: 122, type: 'swirl', colors: ['#f1efe0', '#3b8f5c'] });
    tower(-117, 88, 104, 1, { w: 100, h: 106, type: 'swirl', colors: ['#f4f6f8', '#3f86c6'] });
    tower(117, 88, 104, 1, { w: 100, h: 106, type: 'scales', colors: ['#d8c53a', '#4f9a4a', '#e9da6a'] });
    tower(226, 100, 84, 2, { w: 118, h: 122, type: 'scales', colors: ['#b9372b', '#3b8f5c', '#d8553f'] });

    let base = roof;
    for (let i = 0; i < 3; i++) base = tier(add, { x: cx, base, w: 124, h: 88, wall: 32, kind: 'masonry', fill: window, fillKind: 'brick', cornice, overhang: 4 });
    add('masonry', cx, base - 74, 128, 148, { shape: 'tent', look: { type: 'scales', colors: ['#c8482f', '#dd6a44', '#c8482f', '#4f9a4a'] } });
    add('roof', cx, base - 148 - 23, 44, 46, { shape: 'dome', look: { type: 'gold', colors: ['#f0b429'] } });
  }

  // Кремль: Спаська вежа з годинником і зіркою, ліворуч надбрамна башта, праворуч мур із зубцями
  function buildKremlin(add) {
    const RED = '#a93a2b', WHITE = '#f3efe6', GREEN = '#3f8f63';
    const cornice = { wall: [RED, WHITE], top: [WHITE, WHITE] }, green = { wall: [RED, WHITE], top: [WHITE, GREEN] };
    const slits = { type: 'rampart', colors: [RED, WHITE] };

    // Мур складений з рядів, зубці стоять окремо
    const rampart = (left, right, rows, h, merlons) => {
      const w = right - left, half = w / 2;
      for (let i = 0; i < rows; i++) {
        for (const side of [-1, 1]) {
          add('rampart', left + half + side * half / 2, GROUND - (i + 0.5) * h, half - 2, h, { look: i % 2 ? slits : { type: 'wall', colors: [RED, RED] } });
        }
      }
      const top = GROUND - rows * h, step = w / merlons;
      add('slab', left + half, top - 6, w, 12, { look: { type: 'cornice', colors: [WHITE, WHITE] } });
      for (let i = 0; i < merlons; i++) add('brick', left + (i + 0.5) * step, top - 12 - 17, step * 0.62, 34, { look: { type: 'merlon', colors: [RED, WHITE] } });
    };
    rampart(826, 982, 3, 84, 4);
    rampart(1322, 1556, 3, 76, 6);

    const x = 1153, w = 306;
    let base = GROUND;
    for (let i = 0; i < 3; i++) {
      const h = [120, 106, 90][i], bay = (w - 44) / 2;
      for (const dx of [-bay, 0, bay]) add('rampart', x + dx, base - h / 2, 44, h, { look: { type: 'wall', colors: [RED, WHITE] } });
      for (const dx of [-bay / 2, bay / 2]) {
        const look = i === 1 ? slits : { type: 'arch', colors: [RED, WHITE] };
        add(i === 1 ? 'rampart' : 'masonry', x + dx, base - h / 2 + 1, bay - 44 - 4, h - 2, { look });
      }
      add('slab', x, base - h - 8, w + 16, 16, { look: { type: 'cornice', colors: i === 2 ? green.top : cornice.top } });
      base -= h + 16;
    }
    // Білі шпилі на кутах третього ярусу
    for (const dx of [-133, 133]) add('roof', x + dx, base - 32, 30, 64, { shape: 'tent', look: { type: 'plain', colors: [WHITE] } });

    base = tier(add, { x, base, w: 176, h: 108, wall: 30, kind: 'rampart', fill: { type: 'clock', colors: [RED, WHITE, '#17151c'] }, fillKind: 'masonry', cornice: green, overhang: 6 });
    base = tier(add, { x, base, w: 132, h: 62, wall: 26, kind: 'masonry', fill: { type: 'bell', colors: [RED, WHITE] }, fillKind: 'brick', cornice: green, overhang: 6, ledge: 12 });
    add('masonry', x, base - 54, 124, 108, { shape: 'tent', look: { type: 'scales', colors: ['#3f8f63', '#2f7a50', '#5aa877', '#d9c06a'] } });
    add('glass', x, base - 108 - 19, 38, 38, { shape: 'star', look: { type: 'star', colors: ['#c8281e', '#f0b429'] } });
  }

  // Броньовані секції та центральний шлюз руйнуються незалежно.
  function buildBunker(add) {
    const cx = 1150;
    const panel = (dx, bottom, w, h, type) => add('armor', cx + dx, GROUND - bottom - h / 2, w, h,
      { look: { type, colors: ['#394453', '#687887', '#cad4cc'] } });
    for (const side of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          panel(side * (150 + col * 96), row * 64, 95, 64, row === 2 ? 'vent' : 'plate');
        }
      }
    }
    panel(0, 0, 202, 256, 'gate');
    for (let i = -2; i <= 2; i++) panel(i * 156, 256, 155, 56, 'stripe');
    for (let i = -3; i <= 3; i++) panel(i * 102, 312, 101, 80, 'plate');
    for (let i = -2; i <= 2; i++) panel(i * 118, 392, 117, 68, 'vent');
    panel(0, 460, 624, 38, 'stripe');
    panel(0, 498, 302, 65, 'control');
    panel(0, 563, 340, 26, 'plate');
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
      id: 'cathedral', name: 'Собор', goal: 0.75, par: 5, sink: 140,
      ammo: { bullet: 2, grenade: 2, rocket: 3, drone: 2 },
      sky: ['#93aab3', '#cfcab2', '#f2cf90'], land: '#5b5a5e', hills: '#b3a98c',
      build: buildCathedral,
    },
    {
      id: 'kremlin', name: 'Кремль', goal: 0.72, par: 7, sink: 140,
      ammo: { bullet: 2, grenade: 3, rocket: 5, drone: 3, flamingo: 1 },
      sky: ['#a9bfda', '#cfdce9', '#eef0ee'], land: '#5f6066', hills: '#b4c0c9',
      build: buildKremlin,
    },
    {
      id: 'bunker', name: 'Бункер Путіна', goal: 0.88, par: 1, sink: 96,
      ammo: { bullet: 1, grenade: 1, rocket: 2, nuke: 2 },
      land: '#372b40', build: buildBunker,
    },
  ];
})(globalThis);
