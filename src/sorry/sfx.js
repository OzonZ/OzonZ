// Cute synthesized sound effects (Web Audio API) — no audio files needed
let ctx = null;
let master = null;

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function tone({ type = 'sine', from, to, start = 0, dur = 0.15, gain = 0.3, curve = 'exp' }) {
  const ac = getCtx();
  if (!ac) return;
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
  else osc.frequency.linearRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ start = 0, dur = 0.06, gain = 0.18, freq = 1800, q = 1 }) {
  const ac = getCtx();
  if (!ac) return;
  const t0 = ac.currentTime + start;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(bp);
  bp.connect(g);
  g.connect(master);
  src.start(t0);
}

// Head: cartoon "bonk / boing"
export function sfxHead() {
  const p = rand(0.92, 1.1);
  noise({ dur: 0.04, gain: 0.22, freq: 2600, q: 0.8 });
  tone({ type: 'sine', from: 760 * p, to: 230 * p, dur: 0.22, gain: 0.34 });
  tone({ type: 'triangle', from: 380 * p, to: 520 * p, start: 0.06, dur: 0.18, gain: 0.08, curve: 'lin' });
}

// Body: soft squishy "thump / puff"
export function sfxBody() {
  const p = rand(0.9, 1.1);
  noise({ dur: 0.08, gain: 0.2, freq: 500, q: 0.7 });
  tone({ type: 'sine', from: 210 * p, to: 80 * p, dur: 0.2, gain: 0.42 });
}

// Arms & legs: cute "pop / pat"
export function sfxLimb() {
  const p = rand(0.88, 1.15);
  noise({ dur: 0.03, gain: 0.16, freq: 3200, q: 1.2 });
  tone({ type: 'triangle', from: 980 * p, to: 520 * p, dur: 0.11, gain: 0.26 });
}

// Happy "kyu~" chirp
export function sfxHappy() {
  const p = rand(0.95, 1.12);
  tone({ type: 'sine', from: 880 * p, to: 1320 * p, start: 0.05, dur: 0.12, gain: 0.12, curve: 'lin' });
  tone({ type: 'sine', from: 1180 * p, to: 1560 * p, start: 0.17, dur: 0.14, gain: 0.1, curve: 'lin' });
}

// Level-up sparkly arpeggio
export function sfxLevelUp() {
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    tone({ type: 'triangle', from: f, to: f, start: i * 0.07, dur: 0.22, gain: 0.14, curve: 'lin' });
    tone({ type: 'sine', from: f * 2, to: f * 2, start: i * 0.07, dur: 0.18, gain: 0.04, curve: 'lin' });
  });
}

// Shop purchase kaching chime
export function sfxBuy() {
  tone({ type: 'triangle', from: 784, to: 1046.5, start: 0, dur: 0.1, gain: 0.2, curve: 'lin' });
  tone({ type: 'sine', from: 1318.5, to: 1568, start: 0.08, dur: 0.22, gain: 0.18, curve: 'lin' });
}

// Super critical hit sparkly pop
export function sfxCrit() {
  noise({ dur: 0.05, gain: 0.24, freq: 3400, q: 0.9 });
  tone({ type: 'triangle', from: 660, to: 1320, start: 0, dur: 0.14, gain: 0.26, curve: 'exp' });
  tone({ type: 'sine', from: 1046.5, to: 1760, start: 0.07, dur: 0.2, gain: 0.16, curve: 'lin' });
}

// Caress: warm velvety glide + gentle shimmer
export function sfxCaress() {
  const p = rand(0.95, 1.08);
  tone({ type: 'sine', from: 360 * p, to: 540 * p, start: 0, dur: 0.26, gain: 0.16, curve: 'lin' });
  tone({ type: 'triangle', from: 720 * p, to: 960 * p, start: 0.08, dur: 0.22, gain: 0.08, curve: 'lin' });
}

// Kiss: cute "mwah" pop + sparkly chime
export function sfxKiss() {
  const p = rand(0.94, 1.1);
  noise({ dur: 0.045, gain: 0.16, freq: 3800, q: 2.2 });
  tone({ type: 'sine', from: 520 * p, to: 1240 * p, start: 0.01, dur: 0.11, gain: 0.26, curve: 'exp' });
  tone({ type: 'sine', from: 1240 * p, to: 880 * p, start: 0.11, dur: 0.12, gain: 0.14, curve: 'exp' });
}

// Hold: warm double heartbeat squeeze
export function sfxHold() {
  tone({ type: 'sine', from: 170, to: 95, start: 0, dur: 0.16, gain: 0.3, curve: 'exp' });
  tone({ type: 'sine', from: 210, to: 110, start: 0.13, dur: 0.18, gain: 0.22, curve: 'exp' });
}

export function unlockAudio() {
  getCtx();
}
