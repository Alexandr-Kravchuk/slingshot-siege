(global => {
  'use strict';

  const messages = {
    uk: {
      language: 'Мова', title: 'Рогатка', subtitle: 'проти будівлі', play: 'Грати',
      description: 'Стріляй з рогатки та руйнуй будівлі на шести рівнях.',
      field: 'Ігрове поле: рогатка ліворуч, будівля праворуч', tray: 'Зброя',
      levels: 'Рівні', mute: 'Вимкнути звук', unmute: 'Увімкнути звук', restart: 'Почати рівень заново',
      locked: 'закрито', close: 'Закрити', again: 'Ще раз', next: 'Далі', back: 'До рівнів',
      lost: 'Будівля встояла', won: 'Будівлю знесено!', complete: 'Усі будівлі знесено!',
      stars: n => `Зірок: ${n} з 3`, ammo: (name, n) => `${name}, залишилось ${n}`,
      damage: (n, goal) => `Зруйновано ${n}%, а треба ${goal}%`,
      shots: n => `Пострілів: ${n}`, par: n => `Для трьох зірок — не більше ${n}`,
      bunkerCode: 'Б-06',
      buildings: Object.fromEntries(global.SLING_LEVELS.map(l => [l.id, l.name])),
      weapons: Object.fromEntries(Object.entries(global.SlingSim.WEAPONS).map(([id, w]) => [id, w.name])),
      hints: {
        start: 'Потягни будь-де назад і відпусти', unlocked: 'Відкрито ракету й дрон',
        bullet: 'Куля пробиває те, що розбила', grenade: 'Торкнись, щоб підірвати гранату',
        flamingo: '«Фламінго» — більша зона вибуху', drone: 'Торкнись екрана для піке дрона',
        nuke: 'Ядерна бомба — цілься у ворота!', rocket: 'Ракета вибухає від удару',
      },
    },
    en: {
      language: 'Language', title: 'Slingshot', subtitle: 'Siege', play: 'Play',
      description: 'Launch projectiles from a slingshot and knock down buildings across six levels.',
      field: 'Playing field: slingshot on the left, building on the right', tray: 'Weapons',
      levels: 'Levels', mute: 'Mute sound', unmute: 'Unmute sound', restart: 'Restart level',
      locked: 'locked', close: 'Close', again: 'Try again', next: 'Next', back: 'Back to levels',
      lost: 'Still standing', won: 'Building demolished!', complete: 'All buildings demolished!',
      stars: n => `${n} out of 3 stars`, ammo: (name, n) => `${name}, ${n} left`,
      damage: (n, goal) => `${n}% destroyed. Target: ${goal}%`,
      shots: n => `Shots: ${n}`, par: n => `Use ${n} shots or fewer for three stars`,
      bunkerCode: 'B-06',
      buildings: { hut: 'Hut', house: 'House', factory: 'Factory', cathedral: 'Cathedral', kremlin: 'Kremlin', bunker: 'Putin’s bunker' },
      weapons: { bullet: 'Bullet', grenade: 'Grenade', rocket: 'Rocket', drone: 'Kamikaze drone', flamingo: 'Flamingo', nuke: 'Nuclear bomb' },
      hints: {
        start: 'Drag back anywhere and release', unlocked: 'Rocket and drone unlocked',
        bullet: 'Bullets fly through broken blocks', grenade: 'Tap to detonate the grenade',
        flamingo: 'Flamingo has a wider blast radius', drone: 'Tap to make the drone dive',
        nuke: 'Nuclear bomb — aim for the gate!', rocket: 'Rockets explode on impact',
      },
    },
    pl: {
      language: 'Język', title: 'Oblężenie', subtitle: 'z procą', play: 'Graj',
      description: 'Strzelaj z procy i burz budynki na sześciu poziomach.',
      field: 'Pole gry: proca po lewej, budynek po prawej', tray: 'Broń',
      levels: 'Poziomy', mute: 'Wyłącz dźwięk', unmute: 'Włącz dźwięk', restart: 'Zacznij poziom od nowa',
      locked: 'zablokowany', close: 'Zamknij', again: 'Jeszcze raz', next: 'Dalej', back: 'Wróć do poziomów',
      lost: 'Budynek nadal stoi', won: 'Budynek zburzony!', complete: 'Wszystkie budynki zburzone!',
      stars: n => `Gwiazdki: ${n} z 3`, ammo: (name, n) => `${name}, pozostało: ${n}`,
      damage: (n, goal) => `Zniszczono ${n}%. Cel: ${goal}%`,
      shots: n => `Liczba strzałów: ${n}`, par: n => `Na trzy gwiazdki: maksymalnie ${n}`,
      bunkerCode: 'B-06',
      buildings: { hut: 'Chata', house: 'Dom', factory: 'Fabryka', cathedral: 'Sobór', kremlin: 'Kreml', bunker: 'Bunkier Putina' },
      weapons: { bullet: 'Pocisk', grenade: 'Granat', rocket: 'Rakieta', drone: 'Dron kamikadze', flamingo: 'Flamingo', nuke: 'Bomba jądrowa' },
      hints: {
        start: 'Przeciągnij do tyłu i puść', unlocked: 'Odblokowano rakietę i drona',
        bullet: 'Pocisk przebija rozbite bloki', grenade: 'Dotknij, by zdetonować granat',
        flamingo: 'Flamingo ma większy zasięg wybuchu', drone: 'Dotknij, by dron zanurkował',
        nuke: 'Bomba jądrowa — celuj w bramę!', rocket: 'Rakieta wybucha przy uderzeniu',
      },
    },
  };

  function resolve(preferences) {
    for (const locale of preferences) {
      const code = locale?.toLowerCase().split('-')[0];
      if (Object.hasOwn(messages, code)) return code;
    }
    return 'uk';
  }

  global.SlingLanguages = { messages, resolve };
})(globalThis);
