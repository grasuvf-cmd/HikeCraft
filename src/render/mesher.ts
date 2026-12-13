// Pure meshing (no three.js import) so it can move into a Web Worker later.
// Output: `main` (opaque + alpha-cutout geometry) and `water` (translucent, drawn in a second pass).
// Vertex colour channels carry LIGHT, not colour: r = sky light, g = block light (both 0-1), b = face shade x ambient occlusion.
// The material's shader turns these into brightness (so day/night only needs one uniform).
import { BLOCKS, Id } from '../world/blocks';
import { BIOMES, TINT_COUNT, texFor } from '../world/biomes';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H, type Chunk } from '../world/chunk';
import type { World } from '../world/world';
import { blockBoxes } from '../world/shapes';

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
const AX = [[1, 2], [1, 2], [0, 2], [0, 2], [0, 1], [0, 1]]; // the two axes in each face's plane
const E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const AO = [0.5, 0.68, 0.84, 1];
const CROSS = [[[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0]]];
const OPQ = new Uint8Array(256);
for (const b of BLOCKS) OPQ[b.id] = b.opaque ? 1 : 0;

interface Buf { pos: number[]; uvs: number[]; col: number[]; idx: number[]; v: number }
const newBuf = (): Buf => ({ pos: [], uvs: [], col: [], idx: [], v: 0 });
const finish = (b: Buf): MeshBuf | null => b.idx.length === 0 ? null : { positions: new Float32Array(b.pos), uvs: new Float32Array(b.uvs), colors: new Float32Array(b.col), indices: new Uint32Array(b.idx) };

function quad(b: Buf, corners: number[][], ox: number, oy: number, oz: number, rect: UVRect, cols: number[], reverse = false, diag13 = false, uvs?: number[]): void {
  const [u0, v0, u1, v1] = rect;
  const us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1];
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    b.pos.push(ox + c[0], oy + c[1], oz + c[2]);
    if (uvs) b.uvs.push(uvs[i * 2], uvs[i * 2 + 1]); else b.uvs.push(us[i], vs[i]);
    b.col.push(cols[i * 3], cols[i * 3 + 1], cols[i * 3 + 2]);
  }
  const v = b.v;
  if (reverse) b.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
  else if (diag13) b.idx.push(v, v + 1, v + 3, v + 1, v + 2, v + 3);
  else b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  b.v += 4;
}
/** For each face: which cell axes the texture's u and v run along, and whether they run backwards (used to slice textures across partial boxes). */
const FACE_UV = FACES.map((f) => {
  const c = f.c, ua = [0, 1, 2].find((a) => c[0][a] !== c[1][a])!, va = [0, 1, 2].find((a) => c[0][a] !== c[3][a])!;
  return { ua, uInv: c[1][ua] < c[0][ua], va, vInv: c[3][va] < c[0][va] };
});
const flatCols = (sky: number, blk: number, shade: number): number[] => [sky, blk, shade, sky, blk, shade, sky, blk, shade, sky, blk, shade];

export function createMesher(uv: UVLookup): Mesher {
  // faceUV[blockId][tint][face]
  const faceUV: UVRect[][][] = BLOCKS.map((b) =>
    Array.from({ length: TINT_COUNT }, (_, t) => {
      const side = uv(texFor(b.tex.side, t)), top = uv(texFor(b.tex.top, t)), bottom = uv(texFor(b.tex.bottom, t));
      return [side, side, top, bottom, side, side];
    }));

  const stageUV: (UVRect[] | null)[] = BLOCKS.map((b) => (b.stages ? Array.from({ length: b.stages }, (_, i) => uv(`${b.tex.side}_${i}`)) : null));

  return (world, chunk) => {
    const main = newBuf(), water = newBuf();
    const data = chunk.blocks;
    const bx = chunk.cx * S, bz = chunk.cz * S;
    const yMax = Math.min(H - 1, chunk.maxY);
    const nb: (Chunk | undefined)[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) nb.push(dx === 0 && dz === 0 ? chunk : world.chunkAt(chunk.cx + dx, chunk.cz + dz));

    /** packed: sky<<4 | block light, +256 if opaque. Works for cells in the 3x3 chunk neighbourhood. */
    const samp = (lx: number, ly: number, lz: number): number => {
      if (ly >= H) return 15 << 4;
      if (ly < 0) return 256;
      const c = nb[(lx < 0 ? 0 : lx >= S ? 2 : 1) + (lz < 0 ? 0 : lz >= S ? 2 : 1) * 3];
      if (!c) return 15 << 4;
      const i = ((lx + S) & 15) + ((lz + S) & 15) * S + ly * S * S;
      return (c.sky[i] << 4) | c.blk[i] | (OPQ[c.blocks[i]] << 8);
    };
    const aos = [0, 0, 0, 0];
    /** smooth lighting + ambient occlusion for one face: averages the 4 cells around each vertex */
    const faceCols = (f: number, lx: number, ly: number, lz: number, shade: number, emit: number): number[] => {
      const d = FACES[f].d, fx = lx + d[0], fy = ly + d[1], fz = lz + d[2];
      const F = samp(fx, fy, fz), [a1, a2] = AX[f], e1 = E[a1], e2 = E[a2], cs = FACES[f].c;
      const out: number[] = [];
      for (let i = 0; i < 4; i++) {
        const c = cs[i], s1 = c[a1] * 2 - 1, s2 = c[a2] * 2 - 1;
        const p1 = samp(fx + e1[0] * s1, fy + e1[1] * s1, fz + e1[2] * s1);
        const p2 = samp(fx + e2[0] * s2, fy + e2[1] * s2, fz + e2[2] * s2);
        const o1 = p1 >> 8, o2 = p2 >> 8;
        let p3 = F, o3 = 0;
        if (!(o1 && o2)) { p3 = samp(fx + e1[0] * s1 + e2[0] * s2, fy + e1[1] * s1 + e2[1] * s2, fz + e1[2] * s1 + e2[2] * s2); o3 = p3 >> 8; if (o3) p3 = F; }
        const ao = o1 && o2 ? 0 : 3 - (o1 + o2 + o3);
        const l1 = o1 ? F : p1, l2 = o2 ? F : p2;
        const sky = (((F >> 4) & 15) + ((l1 >> 4) & 15) + ((l2 >> 4) & 15) + ((p3 >> 4) & 15)) / 60;
        const blk = Math.max((((F & 15) + (l1 & 15) + (l2 & 15) + (p3 & 15)) / 60), emit / 15);
        out.push(sky, blk, shade * AO[ao]);
        aos[i] = ao;
      }
      return out;
    };

    for (let y = 0; y <= yMax; y++) {
      for (let z = 0; z < S; z++) {
        for (let x = 0; x < S; x++) {
          const id = data[x + z * S + y * S * S];
          if (id === 0) continue;
          const def = BLOCKS[id];
          const tint = BIOMES[chunk.biomes[x + z * S]].tint;
          const wx = bx + x, wz = bz + z;

          if (def.shape === 'boxes') { // stairs, slabs, fences, doors, ladders, farmland: draw the real boxes, slicing the texture to fit
            const meta = chunk.meta[x + z * S + y * S * S];
            const boxes = blockBoxes(world, id, meta, wx, y, wz);
            if (boxes) {
              const emitB = def.emit ?? 0;
              for (const bx0 of boxes) {
                for (let f = 0; f < 6; f++) {
                  const fd = FACES[f].d, axis = fd[0] !== 0 ? 0 : fd[1] !== 0 ? 1 : 2, sg = fd[axis];
                  const plane = sg > 0 ? bx0[3 + axis] : bx0[axis];
                  const boundary = sg > 0 ? plane >= 1 - 1e-9 : plane <= 1e-9;
                  const L = boundary ? samp(x + fd[0], y + fd[1], z + fd[2]) : samp(x, y, z);
                  if (boundary && L >> 8) continue; // flush against a solid block: hidden
                  const corners = FACES[f].c.map((c) => [bx0[0] + c[0] * (bx0[3] - bx0[0]), bx0[1] + c[1] * (bx0[4] - bx0[1]), bx0[2] + c[2] * (bx0[5] - bx0[2])]);
                  const [r0, r1, r2, r3] = faceUV[id][tint][f], fu = FACE_UV[f], uvs: number[] = [];
                  for (const p of corners) {
                    const u = fu.uInv ? 1 - p[fu.ua] : p[fu.ua], v = fu.vInv ? 1 - p[fu.va] : p[fu.va];
                    uvs.push(r0 + u * (r2 - r0), r1 + v * (r3 - r1));
                  }
                  quad(main, corners, wx, y, wz, [r0, r1, r2, r3], flatCols(((L >> 4) & 15) / 15, Math.max((L & 15) / 15, emitB / 15), FACES[f].shade), false, false, uvs);
                }
              }
            }
            continue;
          }
          if (def.shape === 'cross' || def.shape === 'torch') {
            const own = samp(x, y, z), sky = ((own >> 4) & 15) / 15, blk = (own & 15) / 15;
            if (def.shape === 'cross') {
              const st = stageUV[id], rect = st ? st[Math.min(chunk.meta[x + z * S + y * S * S], st.length - 1)] : faceUV[id][tint][0], cols = flatCols(sky, blk, 0.95);
              for (const q of CROSS) { quad(main, q, wx, y, wz, rect, cols); quad(main, q, wx, y, wz, rect, cols, true); }
            } else {
              const t = def.torch!, hw = 0.0625, h = 0.625;
              const mn = [t.cx - hw, t.y0, t.cz - hw], mx = [t.cx + hw, t.y0 + h, t.cz + hw];
              const [u0, v0, u1, v1] = faceUV[id][tint][0], du = u1 - u0, dv = v1 - v0;
              const side: UVRect = [u0 + du * 7 / 16, v0, u0 + du * 9 / 16, v0 + dv * 10 / 16];
              const topR: UVRect = [u0 + du * 7 / 16, v1 - dv * 8 / 16, u0 + du * 9 / 16, v1 - dv * 6 / 16];
              for (const f of [0, 1, 2, 4, 5]) {
                const corners = FACES[f].c.map((c) => [mn[0] + c[0] * (mx[0] - mn[0]), mn[1] + c[1] * (mx[1] - mn[1]), mn[2] + c[2] * (mx[2] - mn[2])]);
                quad(main, corners, wx, y, wz, f === 2 ? topR : side, flatCols(sky, 1, FACES[f].shade)); // block light 1 = the flame always glows
              }
            }
            continue;
          }
          const isWater = id === Id.WATER;
          const aboveId = y + 1 < H ? data[x + z * S + (y + 1) * S * S] : 0;
          const lowerTop = isWater && aboveId !== Id.WATER;
          const emit = def.emit ?? 0;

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
            const cols = faceCols(f, x, y, z, face.shade, emit);
            quad(isWater ? water : main, corners, wx, y, wz, faceUV[id][tint][f], cols, false, aos[0] + aos[2] < aos[1] + aos[3]);
          }
        }
      }
    }
    return { main: finish(main), water: finish(water) };
  };
}
