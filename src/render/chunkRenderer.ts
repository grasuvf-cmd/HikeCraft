import * as THREE from 'three';
import { CHUNK_SIZE as S } from '../world/chunk';
import { World } from '../world/world';
import type { Mesher } from './mesher';

interface Entry { mesh: THREE.Mesh | null; cx: number; cz: number }

/** Keeps chunk meshes in sync with the world around the camera. */
export class ChunkRenderer {
  private entries = new Map<number, Entry>();
  stats = { chunks: 0, triangles: 0 };

  constructor(private scene: THREE.Scene, private world: World, private mesher: Mesher, private material: THREE.Material, public radius = 6) {}

  update(px: number, pz: number, budget = 2): void {
    const pcx = Math.floor(px / S), pcz = Math.floor(pz / S), r = this.radius;
    const todo: { cx: number; cz: number; d: number }[] = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const d = dx * dx + dz * dz;
      if (d > r * r) continue;
      const cx = pcx + dx, cz = pcz + dz;
      if (!this.entries.has(World.key(cx, cz)) || this.world.getChunk(cx, cz).dirty) todo.push({ cx, cz, d });
    }
    todo.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(budget, todo.length); i++) this.build(todo[i].cx, todo[i].cz);

    for (const [k, e] of this.entries) {
      const dx = e.cx - pcx, dz = e.cz - pcz;
      if (dx * dx + dz * dz > (r + 1) * (r + 1)) { this.dispose(e); this.entries.delete(k); }
    }
    let tris = 0;
    for (const e of this.entries.values()) if (e.mesh) tris += (e.mesh.geometry.index!.count / 3) | 0;
    this.stats = { chunks: this.entries.size, triangles: tris };
  }

  private build(cx: number, cz: number): void {
    const chunk = this.world.getChunk(cx, cz);
    const k = World.key(cx, cz);
    const old = this.entries.get(k);
    if (old) this.dispose(old);
    const data = this.mesher(this.world, chunk);
    let mesh: THREE.Mesh | null = null;
    if (data) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      g.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      g.setIndex(new THREE.BufferAttribute(data.indices, 1));
      g.computeBoundingSphere();
      mesh = new THREE.Mesh(g, this.material);
      this.scene.add(mesh);
    }
    chunk.dirty = false;
    this.entries.set(k, { mesh, cx, cz });
  }

  private dispose(e: Entry): void {
    if (e.mesh) { this.scene.remove(e.mesh); e.mesh.geometry.dispose(); }
  }
}
