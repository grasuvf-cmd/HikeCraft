// Single-file world export/import (.hikesave = JSON with base64 chunk payloads). Pure.
import { CHUNK_SIZE, CHUNK_HEIGHT } from '../world/chunk';
import { rleDecode } from './codec';
import { FORMAT_VERSION, normalizeMeta, type SavedChunk, type WorldMeta } from './types';

const BLOCK_BYTES = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

function toB64(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export function exportWorld(meta: WorldMeta, chunks: SavedChunk[]): string {
  return JSON.stringify({
    format: 'hikecraft-world', version: FORMAT_VERSION, meta,
    chunks: chunks.map((c) => ({ cx: c.cx, cz: c.cz, maxY: c.maxY, biomes: toB64(c.biomes), blocks: toB64(c.blocks), ...(c.meta ? { meta: toB64(c.meta) } : {}) })),
  });
}

export function importWorld(text: string): { meta: WorldMeta; chunks: SavedChunk[] } {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error('That file is not a valid HikeCraft world.'); }
  if (!raw || raw.format !== 'hikecraft-world' || !Array.isArray(raw.chunks)) throw new Error('That file is not a valid HikeCraft world.');
  const meta = normalizeMeta(raw.meta);
  const chunks: SavedChunk[] = raw.chunks.map((c: any) => {
    if (!Number.isInteger(c?.cx) || !Number.isInteger(c?.cz) || typeof c.blocks !== 'string' || typeof c.biomes !== 'string') throw new Error('The world file is corrupted.');
    const blocks = fromB64(c.blocks), biomes = fromB64(c.biomes);
    if (biomes.length !== CHUNK_SIZE * CHUNK_SIZE || rleDecode(blocks, BLOCK_BYTES) === null) throw new Error('The world file is corrupted.');
    let meta: Uint8Array | undefined;
    if (typeof c.meta === 'string') { meta = fromB64(c.meta); if (rleDecode(meta, BLOCK_BYTES) === null) throw new Error('The world file is corrupted.'); }
    return { cx: c.cx, cz: c.cz, blocks, biomes, ...(meta ? { meta } : {}), maxY: Math.max(0, Math.min(CHUNK_HEIGHT - 1, Math.floor(Number(c.maxY) || 0))) };
  });
  return { meta, chunks };
}
