import { EYE_HEIGHT, stepBody, type Body } from './physics';
import type { Input } from './input';
import type { World } from '../world/world';
import { CHUNK_HEIGHT } from '../world/chunk';
import { BLOCKS } from '../world/blocks';

const SENSITIVITY = 0.0022;
const GRAVITY = 32, JUMP = 9.0, TERMINAL = 60;
const approach = (v: number, target: number, max: number) => v + Math.max(-max, Math.min(max, target - v));

export class Player {
  body: Body;
  yaw = 0;
  pitch = 0;
  flying = false;

  constructor(x: number, y: number, z: number) {
    this.body = { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false };
  }

  static spawnAt(world: World, x: number, z: number): Player {
    let y = CHUNK_HEIGHT - 1;
    while (y > 0 && !BLOCKS[world.getBlock(Math.floor(x), y, Math.floor(z))].solid) y--;
    return new Player(x, y + 1.01, z);
  }

  update(dt: number, input: Input, world: World): void {
    this.yaw -= input.mdx * SENSITIVITY;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - input.mdy * SENSITIVITY));
    if (input.pressed.has('KeyF')) this.flying = !this.flying;

    const k = input.keys, b = this.body;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = 0, mz = 0;
    if (k.has('KeyW')) { mx += fx; mz += fz; }
    if (k.has('KeyS')) { mx -= fx; mz -= fz; }
    if (k.has('KeyD')) { mx += rx; mz += rz; }
    if (k.has('KeyA')) { mx -= rx; mz -= rz; }
    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }
    const sprint = k.has('ShiftLeft');

    if (this.flying) {
      const speed = sprint ? 20 : 10;
      b.vx = mx * speed; b.vz = mz * speed;
      b.vy = ((k.has('Space') ? 1 : 0) - (k.has('KeyC') ? 1 : 0)) * speed;
    } else {
      const speed = sprint ? 5.6 : 4.3;
      const a = (b.onGround ? 60 : 14) * dt;
      b.vx = approach(b.vx, mx * speed, a);
      b.vz = approach(b.vz, mz * speed, a);
      b.vy = Math.max(b.vy - GRAVITY * dt, -TERMINAL);
      if (k.has('Space') && b.onGround) b.vy = JUMP;
    }
    stepBody(world, b, dt);
    if (b.y < -20) { b.y = CHUNK_HEIGHT; b.vy = 0; } // fell out of the world: reset above it
  }

  eye(): [number, number, number] { return [this.body.x, this.body.y + EYE_HEIGHT, this.body.z]; }
  dir(): [number, number, number] {
    const c = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
  }
}
