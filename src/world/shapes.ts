// Non-cube block geometry: a list of axis-aligned boxes (in cell coordinates 0..1) per block + metadata.
// The same boxes drive rendering, collision, and mouse picking, so what you see is what you bump into.
//
// Metadata conventions (4 bits are used):
//   slab:     bit0 = top half
//   stairs:   bits0-1 = direction of the tall back (0:+x 1:-x 2:+z 3:-z), bit2 = upside down
//   ladder:   bits0-1 = direction of the wall it is attached to
//   bed:      bits0-1 = direction from the foot half toward the head half (both halves carry it)
//   door:     bits0-1 = side the closed panel is on, bit2 = open   (both halves carry the same value)
//   wheat:    0..7 growth stage;  leaves: bit0 = placed by a player (never decays)
import { BLOCKS, Id } from './blocks';

export type Box = readonly [number, number, number, number, number, number]; // x0 y0 z0 x1 y1 z1
export interface Reader { getBlock(x: number, y: number, z: number): number }
export const DIR_VEC: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

const SLAB: Box[][] = [[[0, 0, 0, 1, 0.5, 1]], [[0, 0.5, 0, 1, 1, 1]]];
const STAIRS: Box[][] = [];
for (let m = 0; m < 8; m++) {
  const dir = m & 3, flip = (m & 4) !== 0;
  const base: Box = flip ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1];
  const y0 = flip ? 0 : 0.5, y1 = flip ? 0.5 : 1;
  const up: Box = dir === 0 ? [0.5, y0, 0, 1, y1, 1] : dir === 1 ? [0, y0, 0, 0.5, y1, 1] : dir === 2 ? [0, y0, 0.5, 1, y1, 1] : [0, y0, 0, 1, y1, 0.5];
  STAIRS.push([base, up]);
}
const T = 3 / 16;
const PANEL: Box[] = [[1 - T, 0, 0, 1, 1, 1], [0, 0, 0, T, 1, 1], [0, 0, 1 - T, 1, 1, 1], [0, 0, 0, 1, 1, T]]; // panel hugging +x, -x, +z, -z
const OPEN_SIDE = [3, 2, 0, 1]; // closed on side s -> swings to the hinge (left) side: facing +x opens at -z, -x at +z, +z at +x, -z at -x
const DOORS: Box[][] = [];
for (let m = 0; m < 8; m++) DOORS.push([PANEL[(m & 4) ? OPEN_SIDE[m & 3] : m & 3]]);
const LADDER: Box[][] = [[[14 / 16, 0, 0, 1, 1, 1]], [[0, 0, 0, 2 / 16, 1, 1]], [[0, 0, 14 / 16, 1, 1, 1]], [[0, 0, 0, 1, 1, 2 / 16]]];
const FARMLAND: Box[] = [[0, 0, 0, 1, 15 / 16, 1]];
const BED: Box[] = [[0, 0, 0, 1, 9 / 16, 1]];

const connects = (id: number): boolean => id === Id.FENCE || (BLOCKS[id].opaque && BLOCKS[id].shape !== 'torch');

function fenceBoxes(r: Reader, x: number, y: number, z: number, collision: boolean): Box[] {
  const top = collision ? 1.5 : 1;
  const out: Box[] = [[0.375, 0, 0.375, 0.625, top, 0.625]];
  for (let d = 0; d < 4; d++) {
    const v = DIR_VEC[d];
    if (!connects(r.getBlock(x + v[0], y, z + v[2]))) continue;
    const xr: [number, number] = d === 0 ? [0.625, 1] : d === 1 ? [0, 0.375] : [0.4375, 0.5625];
    const zr: [number, number] = d === 2 ? [0.625, 1] : d === 3 ? [0, 0.375] : [0.4375, 0.5625];
    if (collision) out.push([xr[0], 0, zr[0], xr[1], 1.5, zr[1]]);
    else for (const y0 of [0.375, 0.75]) out.push([xr[0], y0, zr[0], xr[1], y0 + 0.1875, zr[1]]);
  }
  return out;
}

/** Boxes for a 'boxes'-shaped block, or null for anything else. `collision` selects the (taller) fence collision shape. */
export function blockBoxes(r: Reader, id: number, meta: number, x: number, y: number, z: number, collision = false): readonly Box[] | null {
  const def = BLOCKS[id];
  if (def.shape !== 'boxes') return null;
  switch (def.boxKind) {
    case 'slab': return SLAB[meta & 1];
    case 'stairs': return STAIRS[meta & 7];
    case 'door': return DOORS[meta & 7];
    case 'ladder': return LADDER[meta & 3];
    case 'farmland': return FARMLAND;
    case 'bed': return BED;
    case 'fence': return fenceBoxes(r, x, y, z, collision);
  }
  return null;
}

/** Union bounds of a block's boxes (used for the selection outline). */
export function boundsOf(boxes: readonly Box[]): Box {
  const b = [1, 1, 1, 0, 0, 0];
  for (const x of boxes) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], x[i]); b[i + 3] = Math.max(b[i + 3], x[i + 3]); }
  return b as unknown as Box;
}

/** Slab block id -> the full block made by stacking two. */
export const FULL_BLOCK_OF_SLAB: Record<number, number> = { [Id.PLANKS_SLAB]: Id.PLANKS, [Id.COBBLESTONE_SLAB]: Id.COBBLESTONE, [Id.STONE_SLAB]: Id.STONE, [Id.SANDSTONE_SLAB]: Id.SANDSTONE };
