let AC = null;

function ac() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  return AC;
}

function blip(f, d, t, v, sl) {
  try {
    const a = ac(), o = a.createOscillator(), g = a.createGain();
    o.type = t || 'square';
    o.frequency.value = f;
    if (sl) o.frequency.exponentialRampToValueAtTime(sl, a.currentTime + d);
    g.gain.value = v || 0.05;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + d);
    o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + d);
  } catch (e) {}
}

function noise(d, v) {
  try {
    const a = ac(), n = a.sampleRate * d, b = a.createBuffer(1, n, a.sampleRate), dd = b.getChannelData(0);
    for (let i = 0; i < n; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = a.createBufferSource();
    s.buffer = b;
    const g = a.createGain();
    g.gain.value = v || 0.12;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + d);
    s.connect(g); g.connect(a.destination); s.start();
  } catch (e) {}
}

export function unlockAudio() {
  if (AC === null) ac();
  else if (AC.state === 'suspended') AC.resume();
}

export { blip };

export const SFX = {
  jump() { blip(360, 0.14, 'square', 0.045, 560); },
  kill(c) {
    const f = 620 + Math.min(c || 0, 24) * 16;
    noise(0.12, 0.1);
    blip(f, 0.08, 'square', 0.05, f * 0.5);
  },
  chain() { noise(0.16, 0.12); blip(300, 0.14, 'sawtooth', 0.07, 90); },
  boom() { noise(0.3, 0.2); blip(160, 0.3, 'sawtooth', 0.1, 50); },
  hurt() { blip(180, 0.22, 'sawtooth', 0.1, 70); },
  heal() { blip(520, 0.2, 'sine', 0.06, 860); },
  die() { blip(420, 0.6, 'sawtooth', 0.12, 60); },
  level() {
    blip(523, 0.1, 'square', 0.055);
    setTimeout(() => blip(659, 0.1, 'square', 0.055), 85);
    setTimeout(() => blip(784, 0.2, 'square', 0.06, 1100), 170);
  },
};
