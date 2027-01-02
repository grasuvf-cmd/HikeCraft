// Projectiles (arrows): ballistic flight with gravity, collision with block shapes, hits on creatures or the player, sticking in blocks.
// Pure logic (no three.js): the renderer only draws `list`.
import { BLOCKS } from '../world/blocks';
import type { World } from '../world/world';
import { raycast } from './raycast';
import type { Mob, MobManager } from './mobs/mobs';

export interface Projectile {
  id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  dmg: number; owner: 'player' | 'mob';
  age: number; stuck: boolean; stuckAge: number;
  ox: number; oz: number; // where it was fired from (for knockback direction)
}
export const ARROW_GRAVITY = 18;   // blocks/s^2
export const STUCK_LIFETIME = 60;  // seconds an arrow stays in a block
export const MAX_FLIGHT = 30;      // seconds before an arrow that never lands is removed
export const DRAW_TIME = 1.0;      // seconds to fully draw a bow
export const MIN_CHARGE = 0.12;    // a bow drawn less than this just dribbles: no shot

/** Speed and damage of a shot for a bow drawn to `charge` (0..1). Fully drawn shots are critical. */
export function bowShot(charge: number): { speed: number; dmg: number; crit: boolean } {
  const c = Math.max(0, Math.min(1, charge));
  const speed = 12 + 24 * c, crit = c >= 0.98;
  return { speed, dmg: speed * 0.2 * (crit ? 1.3 : 1), crit };
}

/** Where along the segment (origin, unit dir, length) does it enter the box? Returns t or null. */
function segmentBox(o: number[], d: number[], len: number, lo: number[], hi: number[]): number | null {
  let tmin = 0, tmax = len;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo[a] || o[a] > hi[a]) return null; continue; }
    let t1 = (lo[a] - o[a]) / d[a], t2 = (hi[a] - o[a]) / d[a];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

export class ProjectileManager {
  list: Projectile[] = [];
  private nextId = 1;
  /** Downward acceleration in blocks/s^2 (tests set 0 for straight lines). */
  gravity = ARROW_GRAVITY;
  onMobHit: ((p: Projectile, m: Mob) => void) | null = null;
  onPlayerHit: ((p: Projectile) => void) | null = null;

  /** Fires an arrow from (x,y,z) along the UNIT direction (dx,dy,dz). */
  fire(owner: 'player' | 'mob', x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, dmg: number): Projectile {
    const p: Projectile = { id: this.nextId++, x, y, z, vx: dx * speed, vy: dy * speed, vz: dz * speed, dmg, owner, age: 0, stuck: false, stuckAge: 0, ox: x, oz: z };
    this.list.push(p);
    return p;
  }

  /** `player` is the player's box (feet-centre position + size); only arrows fired by creatures can hit it. */
  update(world: World, mobs: MobManager, dt: number, player?: { x: number; y: number; z: number; w: number; h: number }): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.stuck) { p.stuckAge += dt; if (p.stuckAge > STUCK_LIFETIME) this.list.splice(i, 1); continue; }
      p.age += dt;
      if (p.age > MAX_FLIGHT || p.y < -20) { this.list.splice(i, 1); continue; }
      const steps = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy, p.vz) * dt) / 0.4)), h = dt / steps;
      let gone = false;
      for (let k = 0; k < steps && !gone; k++) {
        p.vy -= this.gravity * h;
        const dx = p.vx * h, dy = p.vy * h, dz = p.vz * h, len = Math.hypot(dx, dy, dz);
        if (len < 1e-9) continue;
        const ux = dx / len, uy = dy / len, uz = dz / len;
        const blockHit = raycast(world, p.x, p.y, p.z, ux, uy, uz, len, (id) => id === 0 || !BLOCKS[id].solid);
        const mobHit = p.owner === 'player' ? mobs.raycast(p.x, p.y, p.z, ux, uy, uz, len) : null;
        let playerT: number | null = null;
        if (p.owner === 'mob' && player) {
          const hw = player.w / 2;
          playerT = segmentBox([p.x, p.y, p.z], [ux, uy, uz], len, [player.x - hw, player.y, player.z - hw], [player.x + hw, player.y + player.h, player.z + hw]);
        }
        const bt = blockHit ? blockHit.dist : Infinity, mt = mobHit ? mobHit.t : Infinity, pt = playerT ?? Infinity;
        if (pt <= bt && pt <= mt && pt !== Infinity) { this.onPlayerHit?.(p); this.list.splice(i, 1); gone = true; }
        else if (mt <= bt && mt !== Infinity) { const m = mobHit!.mob; if (this.onMobHit) this.onMobHit(p, m); else mobs.hurt(m, p.dmg, p.ox, p.oz); this.list.splice(i, 1); gone = true; }
        else if (bt !== Infinity) { p.x += ux * (bt + 0.12); p.y += uy * (bt + 0.12); p.z += uz * (bt + 0.12); p.vx = p.vy = p.vz = 0; p.stuck = true; } // embeds slightly
        else { p.x += dx; p.y += dy; p.z += dz; }
        if (p.stuck) break;
      }
    }
  }

  /** Removes arrows stuck in blocks near (px,py,pz) that the player fired, and returns how many were picked up. */
  collectStuck(px: number, py: number, pz: number, radius = 1.3): number {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.stuck && p.owner === 'player' && Math.hypot(p.x - px, p.y - (py + 0.9), p.z - pz) < radius + 0.6) { this.list.splice(i, 1); n++; }
    }
    return n;
  }

  clear(): void { this.list.length = 0; }
}
