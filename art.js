// Оздоблення блоків для собору й Кремля: бані, шатра, годинник, арки, зубці.
// Блок має look = { type, colors }; усе малюється у власних координатах блока, центр — середина w × h.
(root => {
  'use strict';

  const INK = 'rgb(43 34 51 / .55)', GOLD = '#f0b429', DARK = '#33262f';

  function outline(c, shape, w, h) {
    c.beginPath();
    if (shape === 'dome') {
      c.moveTo(-w * 0.3, h / 2);
      c.bezierCurveTo(-w * 0.34, h * 0.42, -w / 2, h * 0.34, -w / 2, h * 0.1);
      c.bezierCurveTo(-w / 2, -h * 0.2, -w * 0.1, -h * 0.24, 0, -h / 2);
      c.bezierCurveTo(w * 0.1, -h * 0.24, w / 2, -h * 0.2, w / 2, h * 0.1);
      c.bezierCurveTo(w / 2, h * 0.34, w * 0.34, h * 0.42, w * 0.3, h / 2);
    } else if (shape === 'tent') {
      c.moveTo(-w / 2, h / 2); c.lineTo(-w * 0.13, -h / 2); c.lineTo(w * 0.13, -h / 2); c.lineTo(w / 2, h / 2);
    } else if (shape === 'star') {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.24 : 0.56;
        c.lineTo(Math.cos(a) * w * r, h * 0.05 + Math.sin(a) * h * r);
      }
    } else {
      c.rect(-w / 2, -h / 2, w, h);
    }
    c.closePath();
  }

  // Арка: прямокутник із півколом зверху; x — центр, base — низ
  function arch(c, x, base, w, h) {
    c.beginPath();
    c.moveTo(x - w / 2, base); c.lineTo(x - w / 2, base - h + w / 2);
    c.arc(x, base - h + w / 2, w / 2, Math.PI, 0);
    c.lineTo(x + w / 2, base); c.closePath();
  }

  // Смуги, що обвивають баню: кожна — проміжок між двома меридіанами, закрученими знизу вгору
  function swirl(c, w, h, color, bands = 12, twist = 1.5) {
    c.fillStyle = color;
    const width = t => (t < 0.4 ? 0.6 + t : Math.max(0, 1 - ((t - 0.4) / 0.6) ** 1.5)) * w / 2;
    const at = (phase, t) => {
      const p = phase + twist * t;
      return Math.cos(p) > 0 ? Math.sin(p) : Math.sign(Math.sin(p));
    };
    for (let i = 0; i < bands; i += 2) {
      const a = i * 2 * Math.PI / bands, b = a + 2 * Math.PI / bands, seen = [];
      for (let k = 0; k <= 20; k++) {               // лише та частина смуги, що на видимому боці бані
        const t = k / 20;
        if (Math.cos(a + twist * t) > 0 || Math.cos(b + twist * t) > 0) seen.push(t);
      }
      c.beginPath();
      for (const t of seen) c.lineTo(at(a, t) * width(t) * 1.1, h * (0.5 - t));
      for (const t of seen.reverse()) c.lineTo(at(b, t) * width(t) * 1.1, h * (0.5 - t));
      c.fill();
    }
  }

  function scales(c, w, h, colors, step) {
    const cols = Math.ceil(w / step) + 1, rows = Math.ceil(h / (step * 0.62)) + 1;
    for (let r = 0; r < rows; r++) for (let i = 0; i <= cols; i++) {
      const x = -w / 2 + (i + (r % 2) / 2 - 0.5) * step, y = -h / 2 + r * step * 0.62;
      c.fillStyle = colors[(r + i) % colors.length];
      c.beginPath();
      c.moveTo(x, y - step * 0.5); c.lineTo(x + step * 0.42, y); c.lineTo(x, y + step * 0.5); c.lineTo(x - step * 0.42, y);
      c.fill();
    }
  }

  function bricks(c, w, h) {
    c.strokeStyle = 'rgb(43 34 51 / .16)'; c.lineWidth = 1.5;
    c.beginPath();
    for (let y = -h / 2 + 12, odd = 0; y < h / 2; y += 12, odd ^= 1) {
      c.moveTo(-w / 2, y); c.lineTo(w / 2, y);
      for (let x = -w / 2 + (odd ? 11 : 22); x < w / 2; x += 22) { c.moveTo(x, y - 12); c.lineTo(x, y); }
    }
    c.stroke();
  }

  const LOOKS = {
    swirl(c, w, h, [, b]) { swirl(c, w, h, b); },
    scales(c, w, h, [, ...rest]) { scales(c, w, h, rest, Math.max(12, w / 7)); },
    plain() {},
    gold(c, w, h) { c.fillStyle = 'rgb(255 255 255 / .4)'; c.beginPath(); c.ellipse(-w * 0.18, h * 0.05, w * 0.09, h * 0.2, 0.2, 0, 7); c.fill(); },
    // Мурована стіна з білою смугою; у вузькій — ромби, у широкій — віконця
    wall(c, w, h, [, trim]) {
      bricks(c, w, h);
      c.fillStyle = trim;
      c.fillRect(-w / 2, -h / 2, w, 5); c.fillRect(-w / 2, h / 2 - 5, w, 5);
      if (w < 48) {
        for (const y of [-h * 0.2, h * 0.2]) {
          c.beginPath(); c.moveTo(0, y - 11); c.lineTo(7, y); c.lineTo(0, y + 11); c.lineTo(-7, y); c.fill();
        }
      }
    },
    // Мур з бійницями
    rampart(c, w, h, [, trim]) {
      bricks(c, w, h);
      const n = Math.max(1, Math.round(w / 60));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * w / n;
        c.fillStyle = trim; arch(c, x, h * 0.2, 16, 32); c.fill();
        c.fillStyle = DARK; arch(c, x, h * 0.2, 9, 26); c.fill();
      }
    },
    // Висока арка: вікно собору, ворота вежі
    arch(c, w, h, [, trim, inside = DARK]) {
      bricks(c, w, h);
      c.fillStyle = trim; arch(c, 0, h / 2, w * 0.82, h * 0.88); c.fill();
      c.fillStyle = inside; arch(c, 0, h / 2, w * 0.58, h * 0.74); c.fill();
    },
    bell(c, w, h, [, trim]) {
      c.fillStyle = trim; arch(c, 0, h / 2, w * 0.9, h * 0.95); c.fill();
      c.fillStyle = DARK; arch(c, 0, h / 2, w * 0.7, h * 0.82); c.fill();
      c.fillStyle = GOLD;
      c.beginPath(); c.moveTo(-w * 0.2, h * 0.28); c.quadraticCurveTo(-w * 0.12, h * 0.16, -w * 0.11, -h * 0.02);
      c.arc(0, -h * 0.02, w * 0.11, Math.PI, 0); c.quadraticCurveTo(w * 0.12, h * 0.16, w * 0.2, h * 0.28); c.fill();
    },
    // Годинник показує справжній час
    clock(c, w, h, [, trim]) {
      bricks(c, w, h);
      const r = Math.min(w, h) * 0.45, now = new Date();
      c.fillStyle = trim; c.beginPath(); c.arc(0, 0, r * 1.06, 0, 7); c.fill();
      c.fillStyle = '#17151c'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
      c.strokeStyle = c.fillStyle = GOLD; c.lineCap = 'round';
      c.lineWidth = r * 0.09; c.beginPath(); c.arc(0, 0, r * 0.95, 0, 7); c.stroke();
      c.lineWidth = r * 0.07;
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, from = i % 3 ? 0.72 : 0.6;
        c.moveTo(Math.sin(a) * r * from, -Math.cos(a) * r * from); c.lineTo(Math.sin(a) * r * 0.82, -Math.cos(a) * r * 0.82);
      }
      c.stroke();
      const hand = (turn, long, thick) => {
        const a = turn * Math.PI * 2;
        c.lineWidth = r * thick; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a) * r * long, -Math.cos(a) * r * long); c.stroke();
      };
      hand((now.getHours() % 12 + now.getMinutes() / 60) / 12, 0.45, 0.12);
      hand(now.getMinutes() / 60, 0.66, 0.08);
    },
    // Карниз: біла смуга з зеленим верхом
    cornice(c, w, h, [, top]) {
      c.fillStyle = top; c.fillRect(-w / 2, -h / 2, w, h * 0.42);
      c.fillStyle = 'rgb(43 34 51 / .25)';
      for (let x = -w / 2 + 8; x < w / 2 - 4; x += 14) c.fillRect(x, h * 0.08, 5, h * 0.3);
    },
    // Зубець «ластівчин хвіст»
    merlon(c, w, h, [, trim]) {
      bricks(c, w, h);
      c.fillStyle = trim; c.fillRect(-w / 2, -h / 2, w, 5);
      c.fillStyle = DARK; c.fillRect(-2.5, -h * 0.1, 5, h * 0.35);
    },
    star(c, w, h) {
      c.strokeStyle = 'rgb(255 214 120 / .8)'; c.lineWidth = 1.5;
      c.beginPath();
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.4; c.moveTo(0, h * 0.05); c.lineTo(Math.cos(a) * w * 0.5, h * 0.05 + Math.sin(a) * h * 0.5); }
      c.stroke();
    },
  };

  function paint(c, { shape, look, w, h }) {
    c.save();
    outline(c, shape, w, h);
    c.fillStyle = look.colors[0];
    c.fill();
    c.clip();
    LOOKS[look.type](c, w, h, look.colors);
    if (shape === 'dome' || shape === 'tent') {     // тінь праворуч додає об'єму
      c.fillStyle = 'rgb(43 34 51 / .16)';
      c.beginPath(); c.ellipse(w * 0.46, h * 0.1, w * 0.3, h * 0.75, 0, 0, 7); c.fill();
    }
    c.restore();

    if (shape === 'dome') {                         // золотий шпиль
      c.fillStyle = GOLD; c.strokeStyle = GOLD; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.arc(0, -h / 2 - 1, 4.5, 0, 7); c.fill();
      c.beginPath(); c.moveTo(0, -h / 2); c.lineTo(0, -h / 2 - Math.min(26, h * 0.26)); c.stroke();
    }
    outline(c, shape, w, h);
    c.lineWidth = 2; c.strokeStyle = shape === 'star' ? GOLD : INK; c.lineJoin = 'round';
    c.stroke();
  }

  root.SlingArt = { outline, paint };
})(globalThis);
