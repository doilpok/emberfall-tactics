// WebAudio-synthesised sound effects — no audio files. The context is
// created lazily on the first user gesture; M toggles mute.
let ctx = null;
let muted = false;
let unlocked = false; // set on the first user gesture; silent before that

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }
export function unlockAudio() { unlocked = true; ensure(); }

function ensure() {
  if (!unlocked) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  const t = ac.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, gain, freq) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start();
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.08),
  move:   () => { noise(0.12, 0.05, 500); tone(220, 0.1, 'sine', 0.04, 180); },
  swing:  () => noise(0.14, 0.12, 1800),
  hit:    () => { noise(0.16, 0.16, 300); tone(120, 0.16, 'square', 0.07, 70); },
  crit:   () => { noise(0.25, 0.2, 900); tone(880, 0.22, 'sawtooth', 0.07, 220); },
  miss:   () => noise(0.12, 0.06, 2400),
  heal:   () => { tone(523, 0.14, 'sine', 0.07); setTimeout(() => tone(784, 0.18, 'sine', 0.07), 90); },
  death:  () => tone(300, 0.4, 'triangle', 0.1, 60),
  turn:   () => { tone(392, 0.12, 'triangle', 0.08); setTimeout(() => tone(523, 0.16, 'triangle', 0.08), 110); },
  enemy:  () => tone(196, 0.25, 'sawtooth', 0.05, 147),
  victory:() => [523, 659, 784, 1047].forEach((f, i) =>
              setTimeout(() => tone(f, 0.28, 'triangle', 0.09), i * 140)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) =>
              setTimeout(() => tone(f, 0.32, 'triangle', 0.09), i * 170)),
};
