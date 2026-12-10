// IndexedDB persistence. Stores: worlds (metadata) and chunks (edited chunks only, keyed "worldId:cx:cz").
import { normalizeMeta, type SavedChunk, type WorldMeta } from './types';

const DB_NAME = 'hikecraft', DB_VERSION = 1;
const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error ?? new Error('aborted')); });
const ckey = (id: string, cx: number, cz: number) => `${id}:${cx}:${cz}`;

export class SaveStore {
  private constructor(private db: IDBDatabase) {}

  static open(): Promise<SaveStore> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: 'key' });
      };
      r.onsuccess = () => resolve(new SaveStore(r.result));
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Database blocked by another tab'));
    });
  }

  async listWorlds(): Promise<WorldMeta[]> {
    const all = await req(this.db.transaction('worlds').objectStore('worlds').getAll());
    const out: WorldMeta[] = [];
    for (const raw of all) { try { out.push(normalizeMeta(raw)); } catch { /* skip unreadable entries */ } }
    return out.sort((a, b) => b.lastPlayed - a.lastPlayed);
  }

  async getWorld(id: string): Promise<WorldMeta | null> {
    const raw = await req(this.db.transaction('worlds').objectStore('worlds').get(id));
    return raw ? normalizeMeta(raw) : null;
  }

  async loadChunks(id: string): Promise<SavedChunk[]> {
    const rows = await req(this.db.transaction('chunks').objectStore('chunks').getAll(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`)));
    return rows.map((r) => ({ cx: r.cx, cz: r.cz, blocks: r.blocks, biomes: r.biomes, maxY: r.maxY, ...(r.meta ? { meta: r.meta } : {}) }));
  }

  /** Metadata + chunks in ONE transaction, so a crash can never leave a half-written save. */
  async saveAll(meta: WorldMeta, chunks: SavedChunk[]): Promise<void> {
    const tx = this.db.transaction(['worlds', 'chunks'], 'readwrite');
    tx.objectStore('worlds').put(meta);
    const cs = tx.objectStore('chunks');
    for (const c of chunks) cs.put({ key: ckey(meta.id, c.cx, c.cz), cx: c.cx, cz: c.cz, blocks: c.blocks, biomes: c.biomes, maxY: c.maxY, meta: c.meta });
    await done(tx);
  }

  async deleteWorld(id: string): Promise<void> {
    const tx = this.db.transaction(['worlds', 'chunks'], 'readwrite');
    tx.objectStore('worlds').delete(id);
    tx.objectStore('chunks').delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
    await done(tx);
  }
}
