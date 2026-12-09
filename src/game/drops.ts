import * as THREE from 'three';
import { BLOCKS } from '../world/blocks';
import { texFor } from '../world/biomes';
import { FACES } from '../render/mesher';
import type { Atlas } from '../render/atlas';
import type { World } from '../world/world';
import { stepDrop, type DropState } from './dropPhysics';
import { getItem } from './items';
import type { Inventory, Stack } from './inventory';

interface Drop extends DropState { stack: Stack; age: number; delay: number; phase: number; mesh: THREE.Mesh }
const MAX_DROPS = 300, LIFETIME = 300;

/** Dropped item entities: little spinning cubes (blocks) or flat sprites (items). */
export class DropManager {
  list: Drop[] = [];
  private geos = new Map<number, THREE.BufferGeometry>();

  constructor(private scene: THREE.Scene, private world: World, private atlas: Atlas, private mat: THREE.Material) {}

  private geometry(id: number): THREE.BufferGeometry {
    let g = this.geos.get(id);
    if (g) return g;
    const def = getItem(id)!;
    const pos: number[] = [], uvs: number[] = [], col: number[] = [], idx: number[] = [];
    const quad = (corners: number[][], rect: number[], shade: number) => {
      const v = pos.length / 3, [u0, v0, u1, v1] = rect, us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1];
      corners.forEach((c, i) => { pos.push(c[0], c[1], c[2]); uvs.push(us[i], vs[i]); col.push(shade, shade, shade); });
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    if (def.block !== undefined && BLOCKS[id].shape !== 'cross') {
      const b = BLOCKS[id], sz = 0.25;
      FACES.forEach((f, i) => {
        const name = i === 2 ? b.tex.top : i === 3 ? b.tex.bottom : b.tex.side;
        quad((f.c as unknown as number[][]).map((c) => c.map((v) => (v - 0.5) * sz)), this.atlas.uv(texFor(name, 0)), f.shade);
      });
    } else {
      const r = this.atlas.uv(def.icon), s = 0.22;
      quad([[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0]], r, 1);
      quad([[s, -s, 0], [-s, -s, 0], [-s, s, 0], [s, s, 0]], r, 1);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    this.geos.set(id, g);
    return g;
  }

  spawn(x: number, y: number, z: number, stack: Stack, vel?: [number, number, number], delay = 0.6, age = 0): void {
    if (this.list.length >= MAX_DROPS) this.remove(0);
    const mesh = new THREE.Mesh(this.geometry(stack.id), this.mat);
    this.scene.add(mesh);
    const v = vel ?? [(Math.random() - 0.5) * 3, 3 + Math.random() * 2, (Math.random() - 0.5) * 3];
    this.list.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], stack: { ...stack }, age, delay, phase: Math.random() * 6.28, mesh });
  }

  private remove(i: number): void { const d = this.list[i]; this.scene.remove(d.mesh); this.list.splice(i, 1); }

  /** Advances physics and (when `inv` is given) picks up nearby items. Returns the number of items picked up. */
  update(dt: number, px: number, py: number, pz: number, inv: Inventory | null): number {
    let picked = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.age += dt; d.delay -= dt;
      stepDrop(this.world, d, dt);
      d.mesh.position.set(d.x, d.y + 0.2 + Math.sin(d.age * 2.5 + d.phase) * 0.05, d.z);
      d.mesh.rotation.y = d.age * 1.5 + d.phase;
      if (d.age > LIFETIME || d.y < -10) { this.remove(i); continue; }
      if (inv && d.delay <= 0 && Math.abs(d.x - px) < 1.2 && Math.abs(d.z - pz) < 1.2 && d.y > py - 1 && d.y < py + 1.9) {
        const before = d.stack.n;
        const left = inv.add(d.stack);
        if (!left) { picked += before; this.remove(i); } else { picked += before - left.n; d.stack = left; }
      }
    }
    return picked;
  }

  serialize(): number[][] { return this.list.map((d) => [d.x, d.y, d.z, d.stack.id, d.stack.n, d.stack.dmg, d.age]); }
  restore(raw: number[][]): void { for (const r of raw) this.spawn(r[0], r[1], r[2], { id: r[3], n: r[4], dmg: r[5] }, [0, 0, 0], 0, r[6]); }

  clear(): void { while (this.list.length) this.remove(0); }
  dispose(): void { this.clear(); for (const g of this.geos.values()) g.dispose(); this.geos.clear(); }
}
