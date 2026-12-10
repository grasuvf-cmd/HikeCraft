// Blocks that carry data: chests (27 slots) and furnaces (input, fuel, output).
import { Id } from './blocks';
import type { Stack } from '../game/inventory';

export type EntityType = 'chest' | 'furnace';
export interface BlockEntity { type: EntityType; slots: (Stack | null)[]; burn: number; burnMax: number; cook: number }

export const entityKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;
export const newEntity = (type: EntityType): BlockEntity => ({ type, slots: Array.from({ length: type === 'chest' ? 27 : 3 }, () => null), burn: 0, burnMax: 0, cook: 0 });
export const entityTypeFor = (blockId: number): EntityType | null =>
  blockId === Id.CHEST ? 'chest' : blockId === Id.FURNACE || blockId === Id.FURNACE_LIT ? 'furnace' : null;
