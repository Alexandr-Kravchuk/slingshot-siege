// Усі звуки синтезуються через Web Audio, без аудіофайлів.
(root => {
  'use strict';

  const MIN_GAP = 45;               // мс між однаковими звуками, щоб обвал не перетворився на шум
  const lastPlayed = {};
  let ctx = null, out = null, noiseBuffer = null, muted = false;

  // Браузер дозволяє звук лише після дії гравця, тому контекст створюється з обробника натискання
  function unlock() {
    if (!ctx) {
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.6;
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
    fire() { tone(330, 85, 0.22, { type: 'triangle', gain: 0.45 }); noise(0.25, { type: 'bandpass', from: 900, to: 2600, gain: 0.25 }); },
    split() { tone(520, 1100, 0.12, { type: 'square', gain: 0.1 }); },
    hit(kind, impulse) {
      const gain = Math.min(0.55, 0.05 + impulse / 90);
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
    boom() {
      noise(0.95, { from: 1400, to: 45, gain: 1.1 });
      tone(120, 32, 0.7, { gain: 0.9 });
    },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, { type: 'triangle', gain: 0.28, delay: i * 0.11 })); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.97, 0.36, { type: 'triangle', gain: 0.24, delay: i * 0.17 })); },
  };

  function play(name, ...args) {
    if (!ctx || muted) return;
    const key = name + (typeof args[0] === 'string' ? args[0] : ''), now = performance.now();
    if (now - (lastPlayed[key] || -Infinity) < MIN_GAP) return;
    lastPlayed[key] = now;
    SOUNDS[name](...args);
  }

  function setMuted(value) {
    muted = value;
    if (out) out.gain.value = muted ? 0 : 0.6;
  }

  root.SlingSound = { unlock, play, setMuted };
})(globalThis);
