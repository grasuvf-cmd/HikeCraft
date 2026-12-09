// Pure meshing (no three.js import) so it can move into a Web Worker later.
// Output: `main` (opaque + alpha-cutout geometry) and `water` (translucent, drawn in a second pass).
import { BLOCKS, Id } from '../world/blocks';
import { BIOMES, TINT_COUNT, texFor } from '../world/biomes';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H, type Chunk } from '../world/chunk';
import type { World } from '../world/world';

export type UVRect = [number, number, number, number]; // u0, v0, u1, v1
export type UVLookup = (texture: string) => UVRect;
export interface MeshBuf { positions: Float32Array; uvs: Float32Array; colors: Float32Array; indices: Uint32Array }
export interface MeshData { main: MeshBuf | null; water: MeshBuf | null }
export type Mesher = (world: World, chunk: Chunk) => MeshData;

// Order: +x, -x, +y(top), -y(bottom), +z, -z. Corners are CCW seen from outside: bl, br, tr, tl.
export const FACES = [
  { d: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.8 },
  { d: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.8 },
  { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
  { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.65 },
  { d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.65 },
] as const;
const CROSS = [[[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0]]];

interface Buf { pos: number[]; uvs: number[]; col: number[]; idx: number[]; v: number }
const newBuf = (): Buf => ({ pos: [], uvs: [], col: [], idx: [], v: 0 });
const finish = (b: Buf): MeshBuf | null => b.idx.length === 0 ? null : { positions: new Float32Array(b.pos), uvs: new Float32Array(b.uvs), colors: new Float32Array(b.col), indices: new Uint32Array(b.idx) };

function quad(b: Buf, corners: number[][], ox: number, oy: number, oz: number, rect: UVRect, shade: number, flip = false): void {
  const [u0, v0, u1, v1] = rect;
  const us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1];
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    b.pos.push(ox + c[0], oy + c[1], oz + c[2]);
    b.uvs.push(us[i], vs[i]);
    b.col.push(shade, shade, shade);
  }
  const v = b.v;
  if (flip) b.idx.push(v, v + 2, v + 1, v, v + 3, v + 2); else b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  b.v += 4;
}

export function createMesher(uv: UVLookup): Mesher {
  // faceUV[blockId][tint][face]
  const faceUV: UVRect[][][] = BLOCKS.map((b) =>
    Array.from({ length: TINT_COUNT }, (_, t) => {
      const side = uv(texFor(b.tex.side, t)), top = uv(texFor(b.tex.top, t)), bottom = uv(texFor(b.tex.bottom, t));
      return [side, side, top, bottom, side, side];
    }));

  return (world, chunk) => {
    const main = newBuf(), water = newBuf();
    const data = chunk.blocks;
    const bx = chunk.cx * S, bz = chunk.cz * S;
    const yMax = Math.min(H - 1, chunk.maxY);

    for (let y = 0; y <= yMax; y++) {
      for (let z = 0; z < S; z++) {
        for (let x = 0; x < S; x++) {
          const id = data[x + z * S + y * S * S];
          if (id === 0) continue;
          const def = BLOCKS[id];
          const tint = BIOMES[chunk.biomes[x + z * S]].tint;
          const wx = bx + x, wz = bz + z;

          if (def.shape === 'cross') {
            const rect = faceUV[id][tint][0];
            for (const q of CROSS) { quad(main, q, wx, y, wz, rect, 0.95); quad(main, q, wx, y, wz, rect, 0.95, true); }
            continue;
          }
          const isWater = id === Id.WATER;
          const aboveId = y + 1 < H ? data[x + z * S + (y + 1) * S * S] : 0;
          const lowerTop = isWater && aboveId !== Id.WATER;

          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const nx = x + face.d[0], ny = y + face.d[1], nz = z + face.d[2];
            if (ny < 0) continue;
            let n: number;
            if (ny >= H) n = 0;
            else if (nx >= 0 && nx < S && nz >= 0 && nz < S) n = data[nx + nz * S + ny * S * S];
            else n = world.getBlock(bx + nx, ny, bz + nz);
            if (BLOCKS[n].opaque || (def.cullSame && n === id)) continue;

            let corners: number[][] = face.c as unknown as number[][];
            if (lowerTop) corners = corners.map((c) => (c[1] === 1 ? [c[0], 0.9, c[2]] : c));
            quad(isWater ? water : main, corners, wx, y, wz, faceUV[id][tint][f], face.shade);
          }
        }
      }
    }
    return { main: finish(main), water: finish(water) };
  };
}
