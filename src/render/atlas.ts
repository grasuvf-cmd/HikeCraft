// Original procedural pixel-art textures drawn to a canvas atlas (no external assets).
import * as THREE from 'three';
import { textureNames } from '../world/blocks';
import type { UVRect } from './mesher';

export const TILE = 16;
export const ATLAS_COLS = 8;
type RGBA = [number, number, number, number];
type Painter = (x: number, y: number, r: () => number) => RGBA;

function rng(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const noisy = (base: [number, number, number], amt: number, r: () => number, off = 0): RGBA => {
  const n = (r() - 0.5) * 2 * amt + off;
  return [clamp(base[0] + n), clamp(base[1] + n), clamp(base[2] + n), 255];
};
const cellHash = (cx: number, cy: number) => rng(cx * 73856093 ^ cy * 19349663)();

const PAINTERS: Record<string, Painter> = {
  stone: (_x, _y, r) => noisy([125, 125, 125], 16, r),
  dirt: (_x, _y, r) => noisy([134, 96, 67], 14, r),
  grass_top: (_x, _y, r) => noisy([96, 160, 56], 16, r),
  grass_side: (_x, y, r) => (y < 3 || (y < 5 && r() < 0.5) ? noisy([96, 160, 56], 16, r) : noisy([134, 96, 67], 14, r)),
  sand: (_x, _y, r) => noisy([219, 207, 142], 8, r),
  log_side: (x, _y, r) => noisy([102, 81, 51], 8, r, x % 4 === 0 ? -18 : 0),
  log_top: (x, y, r) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d >= 7) return noisy([102, 81, 51], 6, r);
    return Math.floor(d) % 2 === 0 ? noisy([160, 130, 80], 6, r) : noisy([130, 100, 60], 6, r);
  },
  leaves: (_x, _y, r) => (r() < 0.18 ? [0, 0, 0, 0] : noisy([50, 120, 40], 24, r)),
  planks: (_x, y, r) => noisy([157, 125, 75], 7, r, y % 4 === 3 ? -22 : 0),
  cobblestone: (x, y, r) => {
    const base = 90 + cellHash(x >> 2, y >> 2) * 50;
    return noisy([base, base, base], 6, r, x % 4 === 0 || y % 4 === 0 ? -25 : 0);
  },
  bedrock: (_x, _y, r) => noisy([50, 50, 50], 35, r),
};

export interface Atlas { texture: THREE.CanvasTexture; uv: (name: string) => UVRect; canvas: HTMLCanvasElement }

export function buildAtlas(): Atlas {
  const names = textureNames();
  const rows = Math.ceil(names.length / ATLAS_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const rects = new Map<string, UVRect>();
  const inset = 0.0004;

  names.forEach((name, i) => {
    const painter = PAINTERS[name] ?? (() => [255, 0, 255, 255] as RGBA); // missing texture = magenta
    const r = rng(i * 9973 + 17);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const [R, G, B, A] = painter(x, y, r);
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
  return { texture, canvas, uv: (n) => rects.get(n) ?? [0, 0, 0, 0] };
}
