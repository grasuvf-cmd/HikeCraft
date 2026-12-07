// Pure meshing (no three.js import) so it can move into a Web Worker later.
import { BLOCKS } from '../world/blocks';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H, type Chunk } from '../world/chunk';
import type { World } from '../world/world';

export type UVRect = [number, number, number, number]; // u0, v0, u1, v1
export type UVLookup = (texture: string) => UVRect;
export interface MeshData { positions: Float32Array; uvs: Float32Array; colors: Float32Array; indices: Uint32Array }
export type Mesher = (world: World, chunk: Chunk) => MeshData | null;

// Order: +x, -x, +y(top), -y(bottom), +z, -z. Corners are CCW seen from outside: bl, br, tr, tl.
const FACES = [
  { d: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.8 },
  { d: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.8 },
  { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
  { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.65 },
  { d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.65 },
] as const;

export function createMesher(uv: UVLookup): Mesher {
  const faceUV: UVRect[][] = BLOCKS.map((b) => [uv(b.tex.side), uv(b.tex.side), uv(b.tex.top), uv(b.tex.bottom), uv(b.tex.side), uv(b.tex.side)]);

  return (world, chunk) => {
    const pos: number[] = [], uvs: number[] = [], col: number[] = [], idx: number[] = [];
    const data = chunk.blocks;
    const bx = chunk.cx * S, bz = chunk.cz * S;
    let verts = 0;

    for (let y = 0; y < H; y++) {
      for (let z = 0; z < S; z++) {
        for (let x = 0; x < S; x++) {
          const id = data[x + z * S + y * S * S];
          if (id === 0) continue;
          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const nx = x + face.d[0], ny = y + face.d[1], nz = z + face.d[2];
            if (ny < 0) continue; // never visible
            let n: number;
            if (ny >= H) n = 0;
            else if (nx >= 0 && nx < S && nz >= 0 && nz < S) n = data[nx + nz * S + ny * S * S];
            else n = world.getBlock(bx + nx, ny, bz + nz);
            if (BLOCKS[n].opaque) continue;

            const [u0, v0, u1, v1] = faceUV[id][f];
            const us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1];
            for (let i = 0; i < 4; i++) {
              const c = face.c[i];
              pos.push(bx + x + c[0], y + c[1], bz + z + c[2]);
              uvs.push(us[i], vs[i]);
              col.push(face.shade, face.shade, face.shade);
            }
            idx.push(verts, verts + 1, verts + 2, verts, verts + 2, verts + 3);
            verts += 4;
          }
        }
      }
    }
    if (idx.length === 0) return null;
    return { positions: new Float32Array(pos), uvs: new Float32Array(uvs), colors: new Float32Array(col), indices: new Uint32Array(idx) };
  };
}
