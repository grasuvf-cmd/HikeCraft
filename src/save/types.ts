import { DEFAULT_HOTBAR } from '../world/blocks';

import { getItem, isValidItem, maxStack } from '../game/items';
import { INV_SIZE, type RawStack } from '../game/inventory';
import { cleanEntities, type RawEntity } from '../game/entities';
import { cleanMobs, type RawMob } from '../game/mobs/mobs';

/** Bump when the save layout changes and add a migration in normalizeMeta. v2 = survival: mode, inventory, vitals, spawn, drops. v3 = block entities (chests, furnaces). v7 = worn armor. v6 = baby age + sheared flag on mobs, and the bed respawn point. v5 = mobs (animals) saved with the world. v4 = per-block metadata in saved chunks (optional `meta`; older chunks simply have none). */
export const FORMAT_VERSION = 7;

export type GameMode = 'survival' | 'creative';
export interface PlayerState { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean }
export interface WorldMeta {
  version: number; id: string; name: string; seed: number; created: number; lastPlayed: number;
  mode: GameMode; player: PlayerState | null; selected: number; time: number;
  inventory: (RawStack | null)[]; armor: (RawStack | null)[]; health: number; hunger: number; saturation: number;
  spawn: { x: number; y: number; z: number } | null;
  drops: number[][]; // [x, y, z, itemId, count, damage, ageSeconds]
  blockEntities: RawEntity[];
  mobs: RawMob[];
  bed: { x: number; y: number; z: number } | null; // respawn point set by sleeping
}
/** One edited chunk. `blocks` is RLE-compressed (see codec.ts). Unedited chunks are never stored; they regenerate from the seed. */
export interface SavedChunk { cx: number; cz: number; blocks: Uint8Array; biomes: Uint8Array; maxY: number; meta?: Uint8Array }

export const newId = (): string => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function seedFromString(s: string): number {
  const t = s.trim();
  if (t === '') return (Math.random() * 2147483647) | 0;
  if (/^-?\d+$/.test(t)) return Number(t) | 0;
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) + t.charCodeAt(i)) | 0;
  return h;
}

const emptyInv = (): (RawStack | null)[] => Array.from({ length: INV_SIZE }, () => null);

export function newWorldMeta(name: string, seed: number, mode: GameMode = 'survival'): WorldMeta {
  const now = Date.now();
  const inventory = emptyInv();
  if (mode === 'creative') DEFAULT_HOTBAR.forEach((id, i) => { inventory[i] = [id, 1, 0]; });
  return { version: FORMAT_VERSION, id: newId(), name: name.trim().slice(0, 64) || 'New World', seed: seed | 0, created: now, lastPlayed: now, mode, player: null, selected: 0, time: 0.1, inventory, armor: [null, null, null, null], health: 20, hunger: 20, saturation: 5, spawn: null, drops: [], blockEntities: [], mobs: [], bed: null };
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function cleanInventory(raw: unknown): (RawStack | null)[] {
  const out = emptyInv();
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < INV_SIZE; i++) {
    const r = raw[i];
    if (Array.isArray(r) && isValidItem(r[0]) && Number.isInteger(r[1]) && r[1] >= 1 && r[1] <= maxStack(r[0])) out[i] = [r[0], r[1], Number.isInteger(r[2]) && r[2] > 0 ? r[2] : 0];
  }
  return out;
}

function cleanArmor(raw: unknown): (RawStack | null)[] {
  const out: (RawStack | null)[] = [null, null, null, null];
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 4; i++) { const r = raw[i]; if (Array.isArray(r) && isValidItem(r[0]) && getItem(r[0])?.armor?.slot === i) out[i] = [r[0], 1, Number.isInteger(r[2]) && r[2] > 0 ? r[2] : 0]; }
  return out;
}

/** Validates untrusted/old metadata, migrates older versions and fills defaults. Throws a user-readable Error if unusable. */
export function normalizeMeta(raw: unknown): WorldMeta {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || typeof o.seed !== 'number') throw new Error('This is not a HikeCraft world.');
  const ver = num(o.version, 1);
  if (ver > FORMAT_VERSION) throw new Error('This world was saved by a newer version of HikeCraft.');

  const p = o.player as Record<string, unknown> | null;
  const player: PlayerState | null = p && [p.x, p.y, p.z].every((v) => typeof v === 'number' && Number.isFinite(v))
    ? { x: p.x as number, y: p.y as number, z: p.z as number, yaw: num(p.yaw, 0), pitch: num(p.pitch, 0), flying: p.flying === true } : null;
  const t = num(o.time, 0.1);
  const base = {
    version: FORMAT_VERSION, id: o.id, name: String(o.name ?? 'World').slice(0, 64), seed: (o.seed as number) | 0,
    created: num(o.created, Date.now()), lastPlayed: num(o.lastPlayed, Date.now()), player,
    selected: clamp(Math.floor(num(o.selected, 0)), 0, 8), time: t >= 0 && t < 1 ? t : 0.1,
  };

  if (ver < 2) { // v1 -> v2: old worlds were creative with a 9-block hotbar
    const inventory = emptyInv();
    const hb = o.hotbar;
    const ids = Array.isArray(hb) && hb.length === 9 && hb.every((v) => isValidItem(v)) ? (hb as number[]) : DEFAULT_HOTBAR;
    ids.forEach((id, i) => { inventory[i] = [id, 1, 0]; });
    return { ...base, mode: 'creative', inventory, armor: [null, null, null, null], health: 20, hunger: 20, saturation: 5, spawn: null, drops: [], blockEntities: [], mobs: [], bed: null };
  }

  const sp = o.spawn as Record<string, unknown> | null;
  const spawn = sp && [sp.x, sp.y, sp.z].every((v) => typeof v === 'number' && Number.isFinite(v)) ? { x: sp.x as number, y: sp.y as number, z: sp.z as number } : null;
  const drops: number[][] = [];
  if (Array.isArray(o.drops)) for (const d of o.drops.slice(0, 300)) {
    if (Array.isArray(d) && d.length >= 7 && d.slice(0, 7).every((v) => typeof v === 'number' && Number.isFinite(v)) && isValidItem(d[3]) && Number.isInteger(d[4]) && d[4] >= 1 && d[4] <= maxStack(d[3])) drops.push(d.slice(0, 7));
  }
  return {
    ...base, mode: o.mode === 'survival' ? 'survival' : 'creative', inventory: cleanInventory(o.inventory), armor: cleanArmor(o.armor),
    health: clamp(num(o.health, 20), 1, 20), hunger: clamp(num(o.hunger, 20), 0, 20), saturation: clamp(num(o.saturation, 5), 0, 20), spawn, drops,
    blockEntities: ver >= 3 ? cleanEntities(o.blockEntities) : [],
    mobs: ver >= 5 ? cleanMobs(o.mobs) : [],
    bed: (() => { const b = o.bed as Record<string, unknown> | null; return b && [b.x, b.y, b.z].every((v) => typeof v === 'number' && Number.isFinite(v)) ? { x: b.x as number, y: b.y as number, z: b.z as number } : null; })(),
  };
}
