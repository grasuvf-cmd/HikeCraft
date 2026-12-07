// Original procedural pixel-art textures drawn to a canvas atlas (no external assets).
import * as THREE from 'three';
import { blockTextureNames } from '../world/blocks';
import { TINTED, TINTS } from '../world/biomes';
import type { UVRect } from './mesher';

export const TILE = 16;
export const ATLAS_COLS = 16;
type RGBA = [number, number, number, number];
type Tint = [number, number, number];
type Painter = (x: number, y: number, r: () => number, t: Tint) => RGBA;

function rng(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const noisy = (base: Tint, amt: number, r: () => number, off = 0): RGBA => {
  const n = (r() - 0.5) * 2 * amt + off;
  return [clamp(base[0] + n), clamp(base[1] + n), clamp(base[2] + n), 255];
};
const cellHash = (cx: number, cy: number) => rng((cx * 73856093) ^ (cy * 19349663))();
const sc = (c: Tint, k: number): Tint => [c[0] * k, c[1] * k, c[2] * k];
const CLEAR: RGBA = [0, 0, 0, 0];
const STONE: Tint = [125, 125, 125], DIRT: Tint = [134, 96, 67];

const flat = (c: Tint, amt: number, off?: (x: number, y: number) => number): Painter => (x, y, r) => noisy(c, amt, r, off ? off(x, y) : 0);
const ore = (seed: number, col: Tint): Painter => (x, y, r) => (cellHash(x >> 1, (y >> 1) + seed * 31) < 0.2 ? noisy(col, 12, r) : noisy(STONE, 16, r));
const logSide = (base: Tint, mark: Tint, p: number): Painter => (x, y, r) => (cellHash(x, y >> 1) < p ? noisy(mark, 6, r) : noisy(base, 6, r, x % 4 === 0 ? -10 : 0));
const logTop = (ring: Tint, bark: Tint): Painter => (x, y, r) => {
  const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
  return d >= 7 ? noisy(bark, 6, r) : noisy(Math.floor(d) % 2 === 0 ? ring : sc(ring, 0.8), 6, r);
};
const stem = (x: number, y: number): boolean => (x === 7 || x === 8) && y >= 8;
const flower = (petal: Tint, center: Tint): Painter => (x, y, r) => {
  if (stem(x, y)) return noisy([60, 130, 40], 10, r);
  if (x >= 5 && x <= 10 && y >= 3 && y <= 8 && !((x === 5 || x === 10) && (y === 3 || y === 8))) return (x === 7 || x === 8) && (y === 5 || y === 6) ? noisy(center, 8, r) : noisy(petal, 12, r);
  return CLEAR;
};

const PAINTERS: Record<string, Painter> = {
  stone: flat(STONE, 16), dirt: flat(DIRT, 14), sand: flat([219, 207, 142], 8),
  grass_top: (_x, _y, r, t) => noisy(t, 16, r),
  grass_side: (_x, y, r, t) => (y < 3 || (y < 5 && r() < 0.5) ? noisy(t, 16, r) : noisy(DIRT, 14, r)),
  leaves: (_x, _y, r, t) => (r() < 0.18 ? CLEAR : noisy(sc(t, 0.62), 24, r)),
  tall_grass: (x, y, r, t) => {
    if (![1, 3, 4, 6, 8, 9, 11, 13, 14].includes(x)) return CLEAR;
    return y < 16 - (5 + Math.floor(cellHash(x, 3) * 9)) ? CLEAR : noisy(sc(t, 0.9), 18, r);
  },
  log_side: logSide([102, 81, 51], [102, 81, 51], 0), log_top: logTop([160, 130, 80], [102, 81, 51]),
  planks: flat([157, 125, 75], 7, (_x, y) => (y % 4 === 3 ? -22 : 0)),
  cobblestone: (x, y, r) => { const b = 90 + cellHash(x >> 2, y >> 2) * 50; return noisy([b, b, b], 6, r, x % 4 === 0 || y % 4 === 0 ? -25 : 0); },
  bedrock: flat([50, 50, 50], 35),
  water: flat([36, 88, 200], 10),
  lava: (_x, _y, r) => (r() < 0.15 ? noisy([255, 210, 70], 10, r) : noisy([220, 90, 20], 20, r)),
  gravel: (x, y, r) => { const b = 110 + cellHash(x >> 1, y >> 1) * 50; return noisy([b, b - 4, b - 8], 10, r); },
  sandstone: flat([216, 200, 150], 6, (_x, y) => (y % 8 === 7 ? -16 : 0)),
  red_sand: flat([190, 100, 40], 8), snow: flat([245, 248, 250], 4), ice: flat([160, 200, 240], 6), clay: flat([160, 166, 178], 6),
  coal_ore: ore(1, [30, 30, 30]), iron_ore: ore(2, [216, 175, 147]), gold_ore: ore(3, [252, 238, 75]),
  diamond_ore: ore(4, [93, 219, 213]), redstone_ore: ore(5, [200, 20, 20]), lapis_ore: ore(6, [38, 80, 180]),
  cactus_side: (x, _y, r) => (x % 5 === 2 ? noisy([10, 80, 25], 8, r) : noisy([20, 120, 45], 10, r)),
  cactus_top: flat([30, 135, 55], 10),
  dandelion: flower([250, 220, 40], [200, 160, 20]), poppy: flower([200, 30, 30], [30, 20, 20]),
  dead_bush: (x, y, r) => ((y >= 6 && Math.abs(x - 7.5) <= (15 - y) * 0.6 && cellHash(x, y) < 0.3) || (x >= 7 && x <= 8 && y >= 11) ? noisy([110, 80, 40], 10, r) : CLEAR),
  birch_log_side: logSide([215, 215, 205], [60, 60, 55], 0.1), birch_log_top: logTop([200, 185, 130], [215, 215, 205]),
  spruce_log_side: logSide([58, 37, 16], [58, 37, 16], 0), spruce_log_top: logTop([120, 90, 50], [58, 37, 16]),
  jungle_log_side: logSide([85, 67, 25], [60, 80, 25], 0.08), jungle_log_top: logTop([150, 110, 60], [85, 67, 25]),
  acacia_log_side: logSide([103, 96, 86], [103, 96, 86], 0), acacia_log_top: logTop([168, 90, 50], [103, 96, 86]),
  terracotta: flat([150, 92, 66], 6), orange_terracotta: flat([161, 83, 37], 6), red_terracotta: flat([143, 61, 46], 6),
  white_terracotta: flat([209, 178, 161], 6), yellow_terracotta: flat([186, 133, 35], 6),
  andesite: flat([136, 136, 136], 10), diorite: (x, y, r) => noisy([190, 190, 190], cellHash(x >> 1, y >> 1) < 0.3 ? 25 : 8, r), granite: flat([150, 103, 86], 12),
};

export interface Atlas { texture: THREE.CanvasTexture; uv: (name: string) => UVRect; canvas: HTMLCanvasElement }

export function buildAtlas(): Atlas {
  const tiles: { name: string; base: string; tint: Tint }[] = [];
  for (const name of blockTextureNames()) {
    if (TINTED.has(name)) TINTS.forEach((t, i) => tiles.push({ name: `${name}#${i}`, base: name, tint: t }));
    else tiles.push({ name, base: name, tint: [255, 255, 255] });
  }
  const rows = Math.ceil(tiles.length / ATLAS_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const rects = new Map<string, UVRect>();
  const inset = 0.0004;

  tiles.forEach(({ name, base, tint }, i) => {
    const painter = PAINTERS[base] ?? (() => [255, 0, 255, 255] as RGBA); // missing texture = magenta
    const r = rng(i * 9973 + 17);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const [R, G, B, A] = painter(x, y, r, tint);
      const o = (y * TILE + x) * 4;
      img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = A;
    }
    const col = i % ATLAS_COLS, row = Math.floor(i / ATLAS_COLS);
    ctx.putImageData(img, col * TILE, row * TILE);
    rects.set(name, [col / ATLAS_COLS + inset, 1 - (row + 1) / rows + inset, (col + 1) / ATLAS_COLS - inset, 1 - row / rows - inset]);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  return { texture, canvas, uv: (n) => rects.get(n) ?? rects.get(n + '#0') ?? [0, 0, 0, 0] };
}
