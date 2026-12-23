import { EYE_HEIGHT, collides, stepBody, type Body } from './physics';
import type { PlayerState } from '../save/types';
import type { Input } from './input';
import type { World } from '../world/world';
import { CHUNK_HEIGHT } from '../world/chunk';
import { BLOCKS } from '../world/blocks';
import { surfaceInfo, SEA } from '../world/generator';

const SENSITIVITY = 0.0022;
const GRAVITY = 32, JUMP = 9.0, TERMINAL = 60, CLIMB_OUT = 10.5; // CLIMB_OUT clears a 1-block bank from the water surface
const approach = (v: number, target: number, max: number) => v + Math.max(-max, Math.min(max, target - v));

export class Player {
  body: Body;
  yaw = 0;
  pitch = 0;
  flying = false;
  // per-frame facts for survival logic
  jumped = false; sprinting = false; moved = 0; onLadder = false;
  knock = 0;

  constructor(x: number, y: number, z: number) {
    this.body = { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false };
  }

  /** Rebuilds a saved player; lifts them out of blocks if the terrain under them changed. */
  static restore(world: World, s: PlayerState): Player {
    const p = new Player(s.x, Math.max(0, Math.min(CHUNK_HEIGHT - 3, s.y)), s.z);
    while (collides(world, p.body.x, p.body.y, p.body.z) && p.body.y < CHUNK_HEIGHT - 3) p.body.y += 1;
    p.yaw = s.yaw; p.pitch = s.pitch; p.flying = s.flying;
    return p;
  }

  state(): PlayerState { const b = this.body; return { x: b.x, y: b.y, z: b.z, yaw: this.yaw, pitch: this.pitch, flying: this.flying }; }

  /** Spirals out from the origin to find dry land with free space above it. */
  static spawn(world: World): Player {
    for (let r = 0; r < 3000; r += 12) {
      const steps = Math.max(1, Math.floor((2 * Math.PI * r) / 12));
      for (let k = 0; k < steps; k++) {
        const x = Math.round(r * Math.cos((k / steps) * Math.PI * 2)), z = Math.round(r * Math.sin((k / steps) * Math.PI * 2));
        const c = surfaceInfo(world.seed, x, z);
        if (c.height < SEA + 2 || c.height > SEA + 25) continue;
        const ok = BLOCKS[world.getBlock(x, c.height, z)].solid && [1, 2, 3].every((dy) => !BLOCKS[world.getBlock(x, c.height + dy, z)].solid) &&
          [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => !BLOCKS[world.getBlock(x + dx, c.height + 1, z + dz)].solid);
        if (ok) return new Player(x + 0.5, c.height + 1.01, z + 0.5);
      }
    }
    return new Player(0.5, CHUNK_HEIGHT - 2, 0.5);
  }

  update(dt: number, input: Input, world: World, opts: { canFly: boolean; canSprint: boolean } = { canFly: true, canSprint: true }): void {
    this.jumped = false;
    const ladderAt = (dy: number) => BLOCKS[world.getBlock(Math.floor(this.body.x), Math.floor(this.body.y + dy), Math.floor(this.body.z))].boxKind === 'ladder';
    this.onLadder = !this.flying && (ladderAt(0.3) || ladderAt(1.2));
    this.yaw -= input.mdx * SENSITIVITY;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - input.mdy * SENSITIVITY));
    if (input.pressed.has('KeyF') && opts.canFly) this.flying = !this.flying;
    if (!opts.canFly) this.flying = false;

    const k = input.keys, b = this.body;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = 0, mz = 0;
    if (k.has('KeyW')) { mx += fx; mz += fz; }
    if (k.has('KeyS')) { mx -= fx; mz -= fz; }
    if (k.has('KeyD')) { mx += rx; mz += rz; }
    if (k.has('KeyA')) { mx -= rx; mz -= rz; }
    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }
    const sprint = k.has('ShiftLeft') && opts.canSprint;
    this.sprinting = sprint && (mx !== 0 || mz !== 0) && !this.flying;
    const x0 = b.x, z0 = b.z;

    if (this.flying) {
      const speed = sprint ? 20 : 10;
      b.vx = mx * speed; b.vz = mz * speed;
      b.vy = ((k.has('Space') ? 1 : 0) - (k.has('KeyC') ? 1 : 0)) * speed;
    } else if (this.onLadder) { // climb: Space/W up, C/S down, otherwise hold on
      const speed = 2.4, a = 30 * dt;
      b.vx = approach(b.vx, mx * speed, a); b.vz = approach(b.vz, mz * speed, a);
      b.vy = k.has('Space') || k.has('KeyW') ? 3.2 : k.has('KeyC') || k.has('KeyS') ? -3.2 : 0;
    } else if (BLOCKS[world.getBlock(Math.floor(b.x), Math.floor(b.y + 0.4), Math.floor(b.z))].liquid) {
      const speed = sprint ? 3.6 : 2.6, a = 20 * dt;
      b.vx = approach(b.vx, mx * speed, a);
      b.vz = approach(b.vz, mz * speed, a);
      b.vy = approach(b.vy, k.has('Space') ? 4.4 : -2.2, 28 * dt);
      // Climb out: swimming against a 1-block ledge with the space above it free gives a jump-sized boost.
      if (k.has('Space') && (mx || mz)) {
        const px = Math.floor(b.x + mx * 0.45), pz = Math.floor(b.z + mz * 0.45);
        if (BLOCKS[world.getBlock(px, Math.floor(b.y + 0.5), pz)].solid && !BLOCKS[world.getBlock(px, Math.floor(b.y + 1.5), pz)].solid) b.vy = Math.max(b.vy, CLIMB_OUT);
      }
    } else {
      const speed = sprint ? 5.6 : 4.3;
      const a = (b.onGround ? 60 : 14) * dt;
      if (this.knock > 0) this.knock -= dt; // being knocked back: no steering for a moment
      else { b.vx = approach(b.vx, mx * speed, a); b.vz = approach(b.vz, mz * speed, a); }
      b.vy = Math.max(b.vy - GRAVITY * dt, -TERMINAL);
      if (k.has('Space') && b.onGround) { b.vy = JUMP; this.jumped = true; }
    }
    stepBody(world, b, dt);
    this.moved = Math.hypot(b.x - x0, b.z - z0);
    if (b.y < -20) { b.y = CHUNK_HEIGHT; b.vy = 0; } // fell out of the world: reset above it
  }

  /** Shoved away from a point (a creature hit us). */
  applyKnock(fromX: number, fromZ: number, strength = 6): void {
    const b = this.body, dx = b.x - fromX, dz = b.z - fromZ, l = Math.hypot(dx, dz) || 1;
    b.vx = (dx / l) * strength; b.vz = (dz / l) * strength; b.vy = Math.max(b.vy, 4.5); this.knock = 0.3;
  }

  eye(): [number, number, number] { return [this.body.x, this.body.y + EYE_HEIGHT, this.body.z]; }
  dir(): [number, number, number] {
    const c = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
  }
}
