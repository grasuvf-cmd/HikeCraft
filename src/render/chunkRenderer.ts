import * as THREE from 'three';
import { CHUNK_SIZE as S } from '../world/chunk';
import { World } from '../world/world';
import type { MeshBuf, Mesher } from './mesher';

interface Entry { meshes: THREE.Mesh[]; cx: number; cz: number }

/** Generates and meshes chunks around the camera with per-frame budgets. */
export class ChunkRenderer {
  private entries = new Map<number, Entry>();
  stats = { chunks: 0, triangles: 0 };

  constructor(private scene: THREE.Scene, private world: World, private mesher: Mesher,
    private mats: { main: THREE.Material; water: THREE.Material }, public radius = 6) {}

  update(px: number, pz: number, meshBudget = 2, genBudget = 3): void {
    const pcx = Math.floor(px / S), pcz = Math.floor(pz / S), r = this.radius, w = this.world;

    // 1) generate missing chunks (radius+1 so every meshed chunk has its 4 neighbours)
    const gen: { cx: number; cz: number; d: number }[] = [];
    for (let dz = -(r + 1); dz <= r + 1; dz++) for (let dx = -(r + 1); dx <= r + 1; dx++) {
      const d = dx * dx + dz * dz;
      if (d <= (r + 1) * (r + 1) && !w.hasChunk(pcx + dx, pcz + dz)) gen.push({ cx: pcx + dx, cz: pcz + dz, d });
    }
    gen.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(genBudget, gen.length); i++) w.getChunk(gen[i].cx, gen[i].cz);

    // 2) mesh chunks that are new or dirty and fully surrounded
    const todo: { cx: number; cz: number; d: number }[] = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const d = dx * dx + dz * dz;
      if (d > r * r) continue;
      const cx = pcx + dx, cz = pcz + dz;
      if (!w.hasChunk(cx, cz) || !w.hasChunk(cx + 1, cz) || !w.hasChunk(cx - 1, cz) || !w.hasChunk(cx, cz + 1) || !w.hasChunk(cx, cz - 1)) continue;
      if (!this.entries.has(World.key(cx, cz)) || w.getChunk(cx, cz).dirty) todo.push({ cx, cz, d });
    }
    todo.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(meshBudget, todo.length); i++) this.build(todo[i].cx, todo[i].cz);

    for (const [k, e] of this.entries) {
      const dx = e.cx - pcx, dz = e.cz - pcz;
      if (dx * dx + dz * dz > (r + 1) * (r + 1)) { this.dispose(e); this.entries.delete(k); }
    }
    let tris = 0;
    for (const e of this.entries.values()) for (const m of e.meshes) tris += (m.geometry.index!.count / 3) | 0;
    this.stats = { chunks: this.entries.size, triangles: tris };
  }

  private make(buf: MeshBuf, mat: THREE.Material, order: number): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(buf.colors, 3));
    g.setIndex(new THREE.BufferAttribute(buf.indices, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = order;
    this.scene.add(m);
    return m;
  }

  private build(cx: number, cz: number): void {
    const chunk = this.world.getChunk(cx, cz);
    const k = World.key(cx, cz);
    const old = this.entries.get(k);
    if (old) this.dispose(old);
    const data = this.mesher(this.world, chunk);
    const meshes: THREE.Mesh[] = [];
    if (data.main) meshes.push(this.make(data.main, this.mats.main, 0));
    if (data.water) meshes.push(this.make(data.water, this.mats.water, 1));
    chunk.dirty = false;
    this.entries.set(k, { meshes, cx, cz });
  }

  disposeAll(): void {
    for (const e of this.entries.values()) this.dispose(e);
    this.entries.clear();
  }

  private dispose(e: Entry): void {
    for (const m of e.meshes) { this.scene.remove(m); m.geometry.dispose(); }
  }
}
