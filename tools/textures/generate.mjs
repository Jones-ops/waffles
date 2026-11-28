// Generates Waffles' tileable surface textures as WebP into mobile/assets/textures.
//   cd tools/textures && npm install && npm run build
//
// Everything is procedural and seeded, so the output is reproducible and
// free of third-party licensing. Every noise function wraps at the tile edge,
// so the textures repeat seamlessly.
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mobile', 'assets', 'textures');
mkdirSync(OUT, { recursive: true });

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

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (c1, c2, t) => c1.map((v, i) => lerp(v, c2[i], t));

/** Periodic value noise: a px × py lattice that wraps. u, v in [0, 1). */
function periodicNoise(px, py, seed) {
  const rand = mulberry32(seed);
  const grid = Float32Array.from({ length: px * py }, rand);
  return (u, v) => {
    const x = u * px;
    const y = v * py;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const g = (i, j) => grid[((j % py) + py) % py * px + (((i % px) + px) % px)];
    return lerp(lerp(g(x0, y0), g(x0 + 1, y0), fx), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), fx), fy);
  };
}

/** Fractal sum of periodic noise; periods double each octave so it still tiles. */
function fbm(px, py, octaves, seed) {
  const layers = Array.from({ length: octaves }, (_, o) => periodicNoise(px << o, py << o, seed + o * 101));
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const n of layers) {
      sum += n(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

async function write(name, size, channels, pixel, webp) {
  const buf = Buffer.alloc(size * size * channels);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = pixel(x / size, y / size, x, y);
      const o = (y * size + x) * channels;
      for (let c = 0; c < channels; c++) buf[o + c] = Math.round(Math.max(0, Math.min(255, px[c])));
    }
  }
  const file = join(OUT, name);
  await sharp(buf, { raw: { width: size, height: size, channels } }).webp(webp).toFile(file);
  const kb = (statSync(file).size / 1024).toFixed(0);
  console.log(`${name.padEnd(18)} ${size}x${size}  ${kb} KB`);
  if (statSync(file).size > 200 * 1024) throw new Error(`${name} is over the 200 KB budget`);
}

// ---- Walnut: warped growth rings running horizontally, fine pores, soft figure
{
  const warp = fbm(2, 3, 3, 11);
  const pores = fbm(8, 160, 3, 23);
  const figure = fbm(3, 3, 2, 37);
  const dark = hex('#2E1B0E');
  const mid = hex('#5C3B23');
  const light = hex('#8A5E3B');
  await write('wood.webp', 512, 3, (u, v) => {
    const rings = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 24 + warp(u, v) * 1.5));
    const band = Math.pow(rings, 2.2);
    const p = pores(u, v);
    let t = 0.42 + band * 0.22 + (p - 0.5) * 0.85 + (figure(u, v) - 0.5) * 0.25;
    t = clamp01(t);
    const c = t < 0.5 ? mix(dark, mid, t * 2) : mix(mid, light, (t - 0.5) * 2);
    return c;
  }, { quality: 80, effort: 6 });
}

// ---- Paper grain: transparent overlay of fibres and tooth, tints any paper colour
{
  const tooth = fbm(32, 32, 2, 51);
  const cloud = fbm(4, 4, 3, 53);
  const size = 256;
  const fibres = new Float32Array(size * size);
  const rand = mulberry32(57);
  for (let f = 0; f < 140; f++) {
    let x = rand() * size;
    let y = rand() * size;
    let a = rand() * Math.PI * 2;
    const len = 6 + rand() * 22;
    const strength = 0.25 + rand() * 0.5;
    for (let s = 0; s < len; s++) {
      a += (rand() - 0.5) * 0.35;
      x += Math.cos(a);
      y += Math.sin(a);
      const ix = ((Math.round(x) % size) + size) % size;
      const iy = ((Math.round(y) % size) + size) % size;
      fibres[iy * size + ix] = Math.max(fibres[iy * size + ix], strength);
    }
  }
  await write('paper-grain.webp', size, 4, (u, v, x, y) => {
    const t = (tooth(u, v) - 0.5) * 1.6 + (cloud(u, v) - 0.5) * 0.45;
    const fib = fibres[y * size + x];
    const alpha = clamp01(Math.abs(t) * 0.35 + fib * 0.4) * 255 * 0.55;
    const light = t > 0 && fib === 0;
    return light ? [255, 251, 240, alpha * 0.8] : [120, 92, 60, alpha];
  }, { quality: 85, alphaQuality: 80, effort: 6 });
}

// ---- Kraft: warm brown with long dark and pale fibres
{
  const cloud = fbm(4, 4, 4, 71);
  const speck = fbm(64, 64, 1, 73);
  const size = 256;
  const fibres = new Float32Array(size * size);
  const rand = mulberry32(79);
  for (let f = 0; f < 220; f++) {
    let x = rand() * size;
    let y = rand() * size;
    let a = rand() * Math.PI;
    const len = 8 + rand() * 30;
    const tone = rand() < 0.6 ? -1 : 1;
    for (let s = 0; s < len; s++) {
      a += (rand() - 0.5) * 0.25;
      x += Math.cos(a);
      y += Math.sin(a);
      const i = (((Math.round(y) % size) + size) % size) * size + (((Math.round(x) % size) + size) % size);
      fibres[i] = tone * (0.3 + rand() * 0.4);
    }
  }
  const base = hex('#C9A57A');
  await write('kraft.webp', size, 3, (u, v, x, y) => {
    const t = (cloud(u, v) - 0.5) * 0.22 + (speck(u, v) - 0.5) * 0.12 + fibres[y * size + x] * 0.18;
    return base.map((c) => c * (1 + t));
  }, { quality: 82, effort: 6 });
}

// ---- Leather: pebbled grain (tileable Worley cells) with soft creases
{
  const size = 256;
  const cells = 22;
  const rand = mulberry32(91);
  const pts = Array.from({ length: cells * cells }, (_, k) => [((k % cells) + rand()) / cells, (Math.floor(k / cells) + rand()) / cells]);
  const crease = fbm(3, 3, 3, 97);
  const base = hex('#6E3B26');
  await write('leather.webp', size, 3, (u, v) => {
    const cx = Math.floor(u * cells);
    const cy = Math.floor(v * cells);
    let d1 = 9;
    let d2 = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const gx = (cx + i + cells) % cells;
        const gy = (cy + j + cells) % cells;
        // unwrap the neighbouring cell's point across the tile edge
        const ox = (cx + i - gx) / cells;
        const oy = (cy + j - gy) / cells;
        const dx = u - (pts[gy * cells + gx][0] + ox);
        const dy = v - (pts[gy * cells + gx][1] + oy);
        const d = Math.sqrt(dx * dx + dy * dy) * cells;
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
    }
    const edge = clamp01((d2 - d1) * 2.2); // 0 at the cracks between pebbles
    const dome = 1 - clamp01(d1 * 0.9); // light on top of each pebble
    const t = -0.28 + edge * 0.22 + dome * 0.12 + (crease(u, v) - 0.5) * 0.25;
    return base.map((c) => c * (1 + t));
  }, { quality: 82, effort: 6 });
}
