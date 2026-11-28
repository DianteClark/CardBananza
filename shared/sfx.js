// CardBananza — tiny synthesized 8-bit sound effects (no audio files needed).
let ctx = null;
let muted = false;
try { muted = localStorage.getItem('cb_muted') === '1'; } catch (e) {}

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur = 0.08, type = 'square', vol = 0.08, when = 0, slide = 0) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur = 0.08, vol = 0.06, when = 0) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(a.destination);
  src.start(a.currentTime + when);
}

export const sfx = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    try { localStorage.setItem('cb_muted', muted ? '1' : '0'); } catch (e) {}
    return muted;
  },
  click: () => tone(660, 0.04, 'square', 0.05),
  select: () => tone(880, 0.05, 'square', 0.05),
  flip: () => noise(0.06, 0.08),
  chip: (i = 0) => tone(500 + i * 60, 0.06, 'square', 0.06),
  mult: (i = 0) => tone(300 + i * 40, 0.09, 'sawtooth', 0.05),
  win: () => { tone(523, 0.08); tone(659, 0.08, 'square', 0.08, 0.08); tone(784, 0.14, 'square', 0.08, 0.16); },
  lose: () => { tone(300, 0.15, 'triangle', 0.1, 0, -150); },
  war: () => { noise(0.25, 0.1); tone(110, 0.3, 'sawtooth', 0.08, 0, -40); tone(147, 0.3, 'sawtooth', 0.06, 0.12, -40); },
  coin: () => { tone(988, 0.05, 'square', 0.05); tone(1319, 0.1, 'square', 0.05, 0.05); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.15, 'square', 0.07, i * 0.12)),
  doom: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.18)),
};
