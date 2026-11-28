// Synthesizes Waffles' sound effects as small mono WAV files into
// mobile/assets/sounds. Pure Node, no dependencies, seeded, so the output is
// reproducible and has no licensing strings attached.
//   node tools/sounds/generate.mjs
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mobile', 'assets', 'sounds');
mkdirSync(OUT, { recursive: true });
const RATE = 22050;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad filter. type: lowpass | highpass | bandpass */
function biquad(type, freq, q = 0.707) {
  const w = (2 * Math.PI * freq) / RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lowpass') [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === 'highpass') [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

const buffer = (seconds) => new Float32Array(Math.round(seconds * RATE));

function writeWav(name, samples, gain = 0.9) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const scale = peak > 0 ? gain / peak : 0;
  // 8 ms fade in/out so nothing clicks
  const fade = Math.round(0.008 * RATE);
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => {
    let env = 1;
    if (i < fade) env = i / fade;
    if (i > samples.length - fade) env = (samples.length - i) / fade;
    data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(s * scale * env * 32767))), i * 2);
  });
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  const file = join(OUT, name);
  writeFileSync(file, Buffer.concat([header, data]));
  console.log(`${name.padEnd(18)} ${(samples.length / RATE).toFixed(2)} s  ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

// Paper rustle: bursts of bright, crinkly noise
{
  const rand = mulberry32(1);
  const s = buffer(0.5);
  const hp = biquad('highpass', 1800);
  const bp = biquad('bandpass', 4200, 0.8);
  let burst = 0;
  for (let i = 0; i < s.length; i++) {
    if (rand() < 0.004) burst = 0.4 + rand() * 0.6;
    burst *= 0.9965;
    const t = i / s.length;
    const env = Math.sin(Math.PI * t) ** 0.6;
    s[i] = bp(hp(rand() * 2 - 1)) * (0.25 + burst) * env;
  }
  writeWav('paper-rustle.wav', s, 0.55);
}

// Wax crack: a sharp snap with two small aftershocks
{
  const rand = mulberry32(2);
  const s = buffer(0.28);
  const bp = biquad('bandpass', 2600, 1.4);
  const hits = [0, 0.045, 0.09];
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    let v = 0;
    hits.forEach((h, k) => {
      if (t >= h) v += Math.exp(-(t - h) * (k === 0 ? 90 : 160)) * (k === 0 ? 1 : 0.4);
    });
    s[i] = bp(rand() * 2 - 1) * v;
  }
  writeWav('wax-crack.wav', s, 0.8);
}

// Stamp thud: a low, wooden knock
{
  const rand = mulberry32(3);
  const s = buffer(0.42);
  const lp = biquad('lowpass', 500);
  let phase = 0;
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const f = 95 * Math.exp(-t * 6) + 48;
    phase += (2 * Math.PI * f) / RATE;
    const body = Math.sin(phase) * Math.exp(-t * 11);
    const knock = lp(rand() * 2 - 1) * Math.exp(-t * 70) * 1.6;
    s[i] = body + knock;
  }
  writeWav('stamp-thud.wav', s, 0.95);
}

// Drawer slide: wood sliding on wood, with a little judder
{
  const rand = mulberry32(4);
  const s = buffer(0.65);
  const lp = biquad('lowpass', 900);
  const bp = biquad('bandpass', 380, 0.9);
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const env = Math.min(1, t / 0.08) * Math.exp(-Math.max(0, t - 0.45) * 18);
    const judder = 0.7 + 0.3 * Math.sin(2 * Math.PI * 34 * t);
    s[i] = (lp(rand() * 2 - 1) * 0.6 + bp(rand() * 2 - 1)) * env * judder;
  }
  writeWav('drawer-slide.wav', s, 0.7);
}

// Mail-slot drop: the envelope slides through the slot, then lands softly
{
  const rand = mulberry32(5);
  const s = buffer(0.7);
  const hp = biquad('highpass', 1200);
  const lp = biquad('lowpass', 350);
  let phase = 0;
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const slide = t < 0.28 ? hp(rand() * 2 - 1) * Math.sin((Math.PI * t) / 0.28) * 0.35 : 0;
    let land = 0;
    if (t >= 0.36) {
      const u = t - 0.36;
      phase += (2 * Math.PI * (130 * Math.exp(-u * 5) + 70)) / RATE;
      land = Math.sin(phase) * Math.exp(-u * 14) * 0.8 + lp(rand() * 2 - 1) * Math.exp(-u * 40) * 0.8;
    }
    s[i] = slide + land;
  }
  writeWav('mail-drop.wav', s, 0.8);
}
