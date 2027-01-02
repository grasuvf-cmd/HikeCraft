import * as THREE from 'three';
import type { Projectile } from '../game/projectiles';

/** Draws arrows: a thin shaft with a stone tip and pale fletching, pointing the way they fly. */
export class ProjectileRenderer {
  private meshes = new Map<number, THREE.Group>();
  private parts = [
    { geo: new THREE.BoxGeometry(0.04, 0.04, 0.55), mat: new THREE.MeshBasicMaterial({ color: 0x8a6a42 }), z: 0 },
    { geo: new THREE.BoxGeometry(0.08, 0.08, 0.1), mat: new THREE.MeshBasicMaterial({ color: 0x585d66 }), z: 0.31 },
    { geo: new THREE.BoxGeometry(0.12, 0.012, 0.12), mat: new THREE.MeshBasicMaterial({ color: 0xe8e6de }), z: -0.24 },
    { geo: new THREE.BoxGeometry(0.012, 0.12, 0.12), mat: new THREE.MeshBasicMaterial({ color: 0xe8e6de }), z: -0.24 },
  ];
  constructor(private scene: THREE.Scene) {}

  sync(list: Projectile[]): void {
    const alive = new Set<number>();
    for (const p of list) {
      alive.add(p.id);
      let g = this.meshes.get(p.id);
      if (!g) {
        g = new THREE.Group();
        for (const part of this.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.z = part.z; g.add(m); }
        this.scene.add(g);
        this.meshes.set(p.id, g);
        g.position.set(p.x, p.y, p.z);
        if (p.vx || p.vy || p.vz) g.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      }
      g.position.set(p.x, p.y, p.z);
      if (!p.stuck && (p.vx || p.vy || p.vz)) g.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz); // stuck arrows keep their angle
    }
    for (const [id, g] of this.meshes) if (!alive.has(id)) { this.scene.remove(g); this.meshes.delete(id); }
  }

  dispose(): void {
    for (const g of this.meshes.values()) this.scene.remove(g);
    this.meshes.clear();
    for (const part of this.parts) { part.geo.dispose(); part.mat.dispose(); }
  }
}
