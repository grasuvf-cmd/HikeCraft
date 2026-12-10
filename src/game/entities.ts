// Ticking, saving and loading of block entities (chests, furnaces).
import { Id } from '../world/blocks';
import { entityKey, newEntity, type BlockEntity, type EntityType } from '../world/blockEntity';
import type { World } from '../world/world';
import { isValidItem, maxStack } from './items';
import { updateFurnace } from './smelting';
import type { RawStack } from './inventory';

export interface RawEntity { x: number; y: number; z: number; t: EntityType; s: (RawStack | null)[]; b: number; bm: number; c: number }

/** Smelts in every loaded furnace and swaps the block between lit and unlit. */
export function tickBlockEntities(world: World, dt: number): void {
  for (const [key, e] of world.entities) {
    if (e.type !== 'furnace') continue;
    const [x, y, z] = key.split(',').map(Number);
    if (!world.chunkAt(x >> 4, z >> 4)) continue; // only loaded chunks run, like the original
    const burning = updateFurnace(e, dt);
    const id = world.getBlock(x, y, z);
    const want = burning ? Id.FURNACE_LIT : Id.FURNACE;
    if ((id === Id.FURNACE || id === Id.FURNACE_LIT) && id !== want) world.setBlock(x, y, z, want);
  }
}

export function serializeEntities(world: World): RawEntity[] {
  const out: RawEntity[] = [];
  for (const [key, e] of world.entities) {
    const [x, y, z] = key.split(',').map(Number);
    out.push({ x, y, z, t: e.type, s: e.slots.map((s) => (s ? [s.id, s.n, s.dmg] : null)), b: e.burn, bm: e.burnMax, c: e.cook });
  }
  return out;
}

export function cleanEntities(raw: unknown): RawEntity[] {
  const out: RawEntity[] = [];
  if (!Array.isArray(raw)) return out;
  for (const r of raw.slice(0, 5000)) {
    if (!r || !Number.isInteger(r.x) || !Number.isInteger(r.y) || !Number.isInteger(r.z) || (r.t !== 'chest' && r.t !== 'furnace')) continue;
    const size = r.t === 'chest' ? 27 : 3;
    const s: (RawStack | null)[] = Array.from({ length: size }, (_, i) => {
      const v = Array.isArray(r.s) ? r.s[i] : null;
      return Array.isArray(v) && isValidItem(v[0]) && Number.isInteger(v[1]) && v[1] >= 1 && v[1] <= maxStack(v[0]) ? [v[0], v[1], Number.isInteger(v[2]) && v[2] > 0 ? v[2] : 0] : null;
    });
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    out.push({ x: r.x, y: r.y, z: r.z, t: r.t, s, b: n(r.b), bm: n(r.bm), c: n(r.c) });
  }
  return out;
}

export function restoreEntities(world: World, raw: RawEntity[]): void {
  for (const r of raw) {
    const e: BlockEntity = newEntity(r.t);
    e.slots = r.s.map((s) => (s ? { id: s[0], n: s[1], dmg: s[2] } : null));
    e.burn = r.b; e.burnMax = r.bm; e.cook = r.c;
    world.entities.set(entityKey(r.x, r.y, r.z), e);
  }
}
