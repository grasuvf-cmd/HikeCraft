import { BLOCKS, DEFAULT_HOTBAR } from '../world/blocks';

/** Bump when the save layout changes and add a migration in normalizeMeta. */
export const FORMAT_VERSION = 1;

export interface PlayerState { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean }
export interface WorldMeta {
  version: number; id: string; name: string; seed: number; created: number; lastPlayed: number;
  player: PlayerState | null; hotbar: number[]; selected: number; time: number;
}
/** One edited chunk. `blocks` is RLE-compressed (see codec.ts). Unedited chunks are never stored; they regenerate from the seed. */
export interface SavedChunk { cx: number; cz: number; blocks: Uint8Array; biomes: Uint8Array; maxY: number }

export const newId = (): string => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function seedFromString(s: string): number {
  const t = s.trim();
  if (t === '') return (Math.random() * 2147483647) | 0;
  if (/^-?\d+$/.test(t)) return Number(t) | 0;
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) + t.charCodeAt(i)) | 0;
  return h;
}

export function newWorldMeta(name: string, seed: number): WorldMeta {
  const now = Date.now();
  return { version: FORMAT_VERSION, id: newId(), name: name.trim().slice(0, 64) || 'New World', seed: seed | 0, created: now, lastPlayed: now, player: null, hotbar: [...DEFAULT_HOTBAR], selected: 0, time: 0.1 };
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Validates untrusted/old metadata and fills defaults. Throws a user-readable Error if unusable. */
export function normalizeMeta(raw: unknown): WorldMeta {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || typeof o.seed !== 'number') throw new Error('This is not a HikeCraft world.');
  if (num(o.version, 1) > FORMAT_VERSION) throw new Error('This world was saved by a newer version of HikeCraft.');
  const p = o.player as Record<string, unknown> | null;
  const player: PlayerState | null = p && [p.x, p.y, p.z].every((v) => typeof v === 'number' && Number.isFinite(v))
    ? { x: p.x as number, y: p.y as number, z: p.z as number, yaw: num(p.yaw, 0), pitch: num(p.pitch, 0), flying: p.flying === true } : null;
  const hb = o.hotbar;
  const hotbar = Array.isArray(hb) && hb.length === 9 && hb.every((v) => Number.isInteger(v) && v > 0 && v < BLOCKS.length && !BLOCKS[v as number].liquid) ? (hb as number[]) : [...DEFAULT_HOTBAR];
  const t = num(o.time, 0.1);
  return {
    version: FORMAT_VERSION, id: o.id, name: String(o.name ?? 'World').slice(0, 64), seed: (o.seed as number) | 0,
    created: num(o.created, Date.now()), lastPlayed: num(o.lastPlayed, Date.now()), player, hotbar,
    selected: Math.max(0, Math.min(8, Math.floor(num(o.selected, 0)))), time: t >= 0 && t < 1 ? t : 0.1,
  };
}
