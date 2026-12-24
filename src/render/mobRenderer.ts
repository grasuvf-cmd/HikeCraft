import * as THREE from 'three';
import type { Mob } from '../game/mobs/mobs';
import { MOB_TYPES, type MobType, type PartDef } from '../game/mobs/types';
import type { World } from '../world/world';

interface Assets { texture: THREE.CanvasTexture; geos: THREE.BoxGeometry[] }
interface Rig { group: THREE.Group; mat: THREE.MeshBasicMaterial; pivots: { g: THREE.Group; part: PartDef }[] }

function seeded(seed: number): () => number {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Builds each animal from its box model (textures are painted in code) and animates walking, heads and wings. */
export class MobRenderer {
  private assets = new Map<string, Assets>();
  private rigs = new Map<number, Rig>();
  private time = 0;
  constructor(private scene: THREE.Scene) {}

  private buildAssets(t: MobType): Assets {
    const rows = t.parts.length;
    const canvas = document.createElement('canvas');
    canvas.width = 96; canvas.height = rows * 16;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(16, 16);
    const rnd = seeded(t.id.length * 7919 + t.id.charCodeAt(0));
    t.parts.forEach((p, row) => {
      for (let f = 0; f < 6; f++) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const c = p.paint(f, x, y, rnd), o = (y * 16 + x) * 4;
          img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
        }
        ctx.putImageData(img, f * 16, row * 16);
      }
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter; texture.generateMipmaps = false; texture.colorSpace = THREE.SRGBColorSpace;
    const geos = t.parts.map((p, row) => {
      const g = new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      const e = 0.0015;
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
        const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i); // BoxGeometry gives each face its own 0..1 uv square
        uv.setXY(i, (f + (u * (1 - 2 * e) + e)) / 6, 1 - (row + 1) / rows + (v * (1 - 2 * e) + e) / rows);
      }
      return g;
    });
    return { texture, geos };
  }

  private rigFor(m: Mob): Rig {
    let rig = this.rigs.get(m.id);
    if (rig) return rig;
    let a = this.assets.get(m.type.id);
    if (!a) { a = this.buildAssets(m.type); this.assets.set(m.type.id, a); }
    const mat = new THREE.MeshBasicMaterial({ map: a.texture });
    const group = new THREE.Group();
    const pivots: Rig['pivots'] = [];
    m.type.parts.forEach((p, i) => {
      const pivot = p.pivot ?? p.pos;
      const g = new THREE.Group();
      g.position.set(pivot[0], pivot[1], pivot[2]);
      const mesh = new THREE.Mesh(a!.geos[i], mat);
      mesh.position.set(p.pos[0] - pivot[0], p.pos[1] - pivot[1], p.pos[2] - pivot[2]);
      g.add(mesh); group.add(g);
      pivots.push({ g, part: p });
    });
    this.scene.add(group);
    rig = { group, mat, pivots };
    this.rigs.set(m.id, rig);
    return rig;
  }

  sync(mobs: Mob[], world: World, uSky: number, dt = 0.016): void {
    this.time += dt;
    const alive = new Set<number>();
    for (const m of mobs) {
      alive.add(m.id);
      const rig = this.rigFor(m);
      const g = rig.group;
      g.position.set(m.x, m.y, m.z);
      g.rotation.y = m.heading;
      g.scale.setScalar(m.scale);
      g.rotation.z = m.state === 'dead' ? Math.min(1, m.death / 0.35) * (Math.PI / 2) : 0; // topples over when it dies
      const swing = Math.sin(m.walk) * Math.min(1, Math.hypot(m.vx, m.vz) / 0.6) * 0.75;
      for (const { g: pg, part } of rig.pivots) {
        pg.visible = !part.only || (part.only === 'sheared' ? m.sheared : !m.sheared);
        const rs = part.rest ?? [0, 0, 0];
        pg.rotation.set(rs[0], rs[1], rs[2]);
        const lunge = m.type.hostile && m.atkCd > m.type.hostile.cooldown - 0.25 ? 0.5 : 0; // arms snap forward right after a hit
        switch (part.anim) {
          case 'legA': pg.rotation.x += swing; break;
          case 'legB': pg.rotation.x -= swing; break;
          case 'armA': pg.rotation.x += swing * 0.4 + lunge; break;
          case 'armB': pg.rotation.x -= swing * 0.4 - lunge; break;
          case 'head': pg.rotation.x += Math.sin(this.time * 0.9 + m.id) * 0.06 + (m.state === 'idle' ? 0.12 * Math.max(0, Math.sin(this.time * 0.4 + m.id * 3)) : 0); break;
          case 'wingL': pg.rotation.z += (m.onGround ? 0.08 : Math.sin(this.time * 34 + m.id) * 0.9 + 0.5); break;
          case 'wingR': pg.rotation.z -= (m.onGround ? 0.08 : Math.sin(this.time * 34 + m.id) * 0.9 + 0.5); break;
        }
      }
      const bx = Math.floor(m.x), by = Math.floor(m.y + m.h * 0.5), bz = Math.floor(m.z);
      const L = Math.max((world.light.get(bx, by, bz, true) / 15) * uSky, world.light.get(bx, by, bz, false) / 15);
      const b = Math.max(Math.pow(0.8, 15 * (1 - L)), 0.035);
      if (m.hurt > 0) rig.mat.color.setRGB(b, b * 0.3, b * 0.3); else rig.mat.color.setRGB(b, b, b);
    }
    for (const [id, rig] of this.rigs) if (!alive.has(id)) { this.scene.remove(rig.group); rig.mat.dispose(); this.rigs.delete(id); }
  }

  dispose(): void {
    for (const rig of this.rigs.values()) { this.scene.remove(rig.group); rig.mat.dispose(); }
    this.rigs.clear();
    for (const a of this.assets.values()) { a.texture.dispose(); a.geos.forEach((g) => g.dispose()); }
    this.assets.clear();
  }
}
export { MOB_TYPES };
