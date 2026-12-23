// Усі звуки синтезуються через Web Audio, без аудіофайлів.
// Гра задумана зі звуком: він увімкнений на кожному запуску, а unlock() викликається на кожну дію
// гравця, бо браузер вмикає (і після згортання вкладки знову дозволяє) звук лише так.
(root => {
  'use strict';

  const MIN_GAP = 45;               // мс між однаковими звуками, щоб обвал не перетворився на шум
  const lastPlayed = {};
  const VOLUME = 0.8;
  let ctx = null, out = null, noiseBuffer = null, muted = false, engine = null;

  function unlock() {
    if (!ctx) {
      // Без цього перемикач «без звуку» на iPhone глушить Web Audio
      if (root.navigator.audioSession) root.navigator.audioSession.type = 'playback';
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : VOLUME;
      out.connect(limiter).connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume();
  }

  function envelope(at, gain, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(out);
    return g;
  }

  function noise(dur, { type = 'lowpass', from, to = from, q = 0.8, gain = 0.5, delay = 0 }) {
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    src.buffer = noiseBuffer;
    filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + dur);
    src.connect(filter).connect(envelope(at, gain, dur));
    src.start(at, Math.random() * 0.5, dur + 0.05);
  }

  function tone(from, to, dur, { type = 'sine', gain = 0.3, delay = 0 } = {}) {
    const at = ctx.currentTime + delay, osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    osc.connect(envelope(at, gain, dur));
    osc.start(at); osc.stop(at + dur + 0.05);
  }

  const vary = f => f * (0.85 + Math.random() * 0.3);

  const SOUNDS = {
    stretch: pull => tone(90 + pull * 130, 100 + pull * 150, 0.05, { type: 'triangle', gain: 0.14 }),
    start() { [262, 392, 523].forEach((f, i) => tone(f, f, 0.2, { type: 'triangle', gain: 0.25, delay: i * 0.08 })); },
    fire(kind) {
      tone(330, 85, 0.2, { type: 'triangle', gain: 0.4 });          // тятива
      if (kind === 'bullet') {
        noise(0.12, { type: 'highpass', from: 1800, gain: 0.55 });
        tone(900, 160, 0.09, { type: 'square', gain: 0.22 });
      } else if (kind === 'drone') {
        for (const f of [150, 158]) tone(f, f * 1.8, 1.25, { type: 'triangle', gain: .16 });
      } else if (kind === 'grenade') {
        noise(0.3, { type: 'bandpass', from: 700, to: 2000, gain: 0.3 });
        tone(1900, 1500, 0.07, { gain: 0.16, delay: 0.05 });          // чека
      } else {
        if (kind === 'nuke') tone(540, 95, 0.6, { type: 'triangle', gain: 0.45 });
        else startEngine();
      }
    },
    hit(kind, impulse, by) {
      const gain = Math.min(0.55, 0.05 + impulse / 90);
      if (by === 'bullet' && kind !== 'glass' && kind !== 'ground') tone(vary(2600), 900, 0.16, { gain: 0.16 });   // рикошет
      if (by === 'grenade') return tone(vary(1250), 800, 0.1, { type: 'triangle', gain: Math.min(0.35, gain * 1.2) });
      if (kind === 'glass') return tone(vary(2300), 1700, 0.09, { gain: gain * 0.4 });
      if (kind === 'wood') return noise(0.1, { type: 'bandpass', from: vary(520), q: 4, gain: gain * 1.6 });
      noise(0.16, { from: vary(420), to: 110, gain: gain * 1.4 });
    },
    break(kind) {
      if (kind === 'glass') {
        noise(0.32, { type: 'highpass', from: 3200, gain: 0.3 });
        for (let i = 0; i < 4; i++) tone(vary(3000 + i * 500), 2200, 0.14, { gain: 0.07, delay: i * 0.035 });
      } else if (kind === 'wood') {
        for (let i = 0; i < 3; i++) noise(0.06, { type: 'bandpass', from: vary(1100), q: 3, gain: 0.55, delay: i * 0.03 });
      } else {
        noise(0.4, { from: vary(900), to: 120, gain: 0.6 });
      }
    },
    boom(by) {
      const big = by === 'nuke' ? 2 : by === 'flamingo' ? 1.65 : by === 'rocket' ? 1.35 : 1;
      if (by === 'rocket' || by === 'flamingo') stopEngine();
      noise(0.95 * big, { from: 1700, to: 45, gain: 1.1 });
      noise(0.22, { type: 'bandpass', from: 900, to: 260, gain: 0.8 });   // чутно й на динаміку телефона
      tone(130, 30, 0.7 * big, { gain: 0.9 });
      if (big > 1) noise(1.6, { from: 420, to: 40, gain: 0.6, delay: 0.18 });
    },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, { type: 'triangle', gain: 0.28, delay: i * 0.11 })); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.97, 0.36, { type: 'triangle', gain: 0.24, delay: i * 0.17 })); },
  };

  // Двигун ракети гуде, доки вона летить; stopEngine() глушить його при вибуху й перезапуску рівня
  function startEngine() {
    stopEngine();
    const at = ctx.currentTime, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = noiseBuffer; src.loop = true;
    filter.type = 'bandpass'; filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(350, at);
    filter.frequency.exponentialRampToValueAtTime(1500, at + 0.8);
    gain.gain.setValueAtTime(0.05, at);
    gain.gain.exponentialRampToValueAtTime(0.75, at + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.4);
    src.connect(filter).connect(gain).connect(out);
    src.start(at); src.stop(at + 2.5);
    engine = { src, gain };
  }

  function stopEngine() {
    if (!engine) return;
    const { src, gain } = engine, at = ctx.currentTime;
    engine = null;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(0, at, 0.02);
    src.stop(at + 0.15);
  }

  function play(name, ...args) {
    if (!ctx || muted) return;
    const key = name + (typeof args[0] === 'string' ? args[0] : ''), now = performance.now();
    if (now - (lastPlayed[key] || -Infinity) < MIN_GAP) return;
    lastPlayed[key] = now;
    SOUNDS[name](...args);
  }

  function setMuted(value) {
    muted = value;
    if (out) out.gain.value = muted ? 0 : VOLUME;
  }

  root.SlingSound = { unlock, play, setMuted, stopEngine };
})(globalThis);
