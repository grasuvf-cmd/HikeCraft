// Mob simulation: state, AI (idle / wander / flee), physics via the shared body physics, damage, spawning, saving. Pure (no three.js).
import { BLOCKS, Id } from '../../world/blocks';
import type { World } from '../../world/world';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H } from '../../world/chunk';
import { stepBody } from '../physics';
import { MOB_TYPES, mobType, type MobType } from './types';

export type MobState = 'idle' | 'wander' | 'flee' | 'dead';
export interface Mob {
  id: number; type: MobType;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; w: number; h: number; onGround: boolean; // a physics Body
  heading: number;   // radians; forward = (sin h, cos h)
  hp: number; state: MobState; timer: number; tx: number; tz: number;
  hurt: number; knock: number; death: number; jumpCd: number; stuck: number; lastX: number; lastZ: number;
  walk: number;      // animation phase
}
export interface RawMob { t: string; x: number; y: number; z: number; yaw: number; hp: number }

const approach = (v: number, t: number, m: number) => v + Math.max(-m, Math.min(m, t - v));
const angDiff = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function makeMob(id: number, type: MobType, x: number, y: number, z: number, rnd: () => number, hp = type.hp, heading = rnd() * Math.PI * 2): Mob {
  return { id, type, x, y, z, vx: 0, vy: 0, vz: 0, w: type.w, h: type.h, onGround: false, heading, hp, state: 'idle', timer: 1 + rnd() * 3, tx: x, tz: z,
    hurt: 0, knock: 0, death: 0, jumpCd: 0, stuck: 0, lastX: x, lastZ: z, walk: 0 };
}

/** Is the ground one step ahead safe to walk on (not a cliff, not water or lava)? */
export function safeAhead(world: World, m: Mob, dx: number, dz: number, inLiquid: boolean): boolean {
  const bx = Math.floor(m.x + dx * (m.w / 2 + 0.55)), bz = Math.floor(m.z + dz * (m.w / 2 + 0.55));
  const feet = Math.floor(m.y + 0.01);
  for (let cy = feet + 1; cy >= feet - 3; cy--) {
    const def = BLOCKS[world.getBlock(bx, cy, bz)];
    if (def.liquid) return inLiquid && def.name === 'water';
    if (def.solid) return cy >= feet - 2;
  }
  return false;
}

function pickWander(m: Mob, rnd: () => number): void {
  const a = rnd() * Math.PI * 2, d = 3 + rnd() * 5;
  m.tx = m.x + Math.sin(a) * d; m.tz = m.z + Math.cos(a) * d; m.state = 'wander'; m.timer = 12;
}
function pickFlee(m: Mob, fromX: number, fromZ: number, rnd: () => number): void {
  let dx = m.x - fromX, dz = m.z - fromZ; const l = Math.hypot(dx, dz) || 1;
  const a = Math.atan2(dx / l, dz / l) + (rnd() - 0.5) * 1.2;
  m.tx = m.x + Math.sin(a) * 10; m.tz = m.z + Math.cos(a) * 10; m.state = 'flee'; m.timer = 5;
  dx = 0; dz = 0;
}

export function updateMob(world: World, m: Mob, dt: number, rnd: () => number): void {
  m.hurt = Math.max(0, m.hurt - dt); m.knock = Math.max(0, m.knock - dt); m.jumpCd = Math.max(0, m.jumpCd - dt);
  const fx = Math.floor(m.x), fz = Math.floor(m.z);
  const inLiquid = !!BLOCKS[world.getBlock(fx, Math.floor(m.y + 0.2), fz)].liquid;
  const inLava = world.getBlock(fx, Math.floor(m.y + 0.2), fz) === Id.LAVA;
  let wantX = 0, wantZ = 0, speed = 0;

  if (m.state === 'dead') { m.death += dt; m.vx *= 0.9; m.vz *= 0.9; }
  else {
    m.timer -= dt;
    if (m.state === 'idle') { if (m.timer <= 0) pickWander(m, rnd); }
    else {
      const dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz);
      if (d < 0.5 || m.timer <= 0) { m.state = 'idle'; m.timer = 2 + rnd() * 4; }
      else { wantX = dx / d; wantZ = dz / d; speed = m.type.speed * (m.state === 'flee' ? 1.9 : 1); }
    }
    if (speed > 0 && m.onGround && !safeAhead(world, m, wantX, wantZ, inLiquid)) { // would step off a cliff or into water: turn around instead
      speed = 0; wantX = wantZ = 0;
      if (m.state === 'flee') pickFlee(m, m.x + Math.sin(m.heading) * 3, m.z + Math.cos(m.heading) * 3, rnd); else { m.state = 'idle'; m.timer = 0.3 + rnd(); }
    }
    if (speed > 0) m.heading += Math.max(-9 * dt, Math.min(9 * dt, angDiff(m.heading, Math.atan2(wantX, wantZ))));
    if (inLava) { m.hp -= 4 * dt * 2; if (m.hp <= 0 && (m.state as MobState) !== 'dead') { m.hp = 0; m.state = 'dead'; } }
  }

  if (m.knock <= 0) { m.vx = approach(m.vx, wantX * speed, 25 * dt); m.vz = approach(m.vz, wantZ * speed, 25 * dt); }
  m.vy = Math.max(m.vy - 32 * dt, -60);
  if (inLiquid) m.vy = approach(m.vy, 2.2, 28 * dt); // float up and out
  const ox = m.x, oz = m.z;
  stepBody(world, m, dt);
  const moved = Math.hypot(m.x - ox, m.z - oz);
  if (speed > 0 && m.onGround && moved < speed * dt * 0.25 && m.jumpCd <= 0) { m.vy = 9.2; m.jumpCd = 0.7; } // blocked by a 1-block ledge: hop up
  m.walk += Math.hypot(m.vx, m.vz) * dt * 4.5;

  if (speed > 0) { // stuck for a while? choose somewhere else
    m.stuck += dt;
    if (m.stuck > 1.5) { if (Math.hypot(m.x - m.lastX, m.z - m.lastZ) < 0.4) { m.state = 'idle'; m.timer = 0.2; } m.stuck = 0; m.lastX = m.x; m.lastZ = m.z; }
  } else { m.stuck = 0; m.lastX = m.x; m.lastZ = m.z; }
}

export interface MobHit { mob: Mob; t: number }

export class MobManager {
  list: Mob[] = [];
  private nextId = 1;
  onDeath: ((m: Mob) => void) | null = null;

  spawn(type: MobType, x: number, y: number, z: number, rnd: () => number = Math.random, hp?: number, heading?: number): Mob {
    const m = makeMob(this.nextId++, type, x, y, z, rnd, hp, heading);
    this.list.push(m);
    return m;
  }

  /** Simulates mobs near the player (others are frozen); removes the dead and the very distant. */
  update(world: World, dt: number, px: number, pz: number, rnd: () => number = Math.random, simRadius = 64, despawnRadius = 140): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      const d = Math.hypot(m.x - px, m.z - pz);
      if (d > despawnRadius) { this.list.splice(i, 1); continue; }
      if (d > simRadius || !world.chunkAt(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4)) continue;
      updateMob(world, m, dt, rnd);
      if (m.state !== 'dead' && m.hp <= 0) this.kill(m);
      if (m.state === 'dead' && m.death > 0.7) this.list.splice(i, 1);
      else if (m.y < -20) this.list.splice(i, 1);
    }
  }

  private kill(m: Mob): void { m.state = 'dead'; m.hp = 0; m.death = 0; this.onDeath?.(m); }

  /** Damages a mob; it is knocked away from (fromX, fromZ) and runs. Returns true if it died. */
  hurt(m: Mob, dmg: number, fromX: number, fromZ: number, rnd: () => number = Math.random): boolean {
    if (m.state === 'dead') return false;
    m.hp -= dmg; m.hurt = 0.4;
    const dx = m.x - fromX, dz = m.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.vx = (dx / l) * 5; m.vz = (dz / l) * 5; m.vy = 5; m.knock = 0.25;
    if (m.hp <= 0) { this.kill(m); return true; }
    pickFlee(m, fromX, fromZ, rnd);
    return false;
  }

  /** Nearest living mob along a ray (box test), within maxDist. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): MobHit | null {
    let best: MobHit | null = null;
    for (const m of this.list) {
      if (m.state === 'dead') continue;
      const lo = [m.x - m.w / 2 - 0.05, m.y - 0.02, m.z - m.w / 2 - 0.05], hi = [m.x + m.w / 2 + 0.05, m.y + m.h + 0.05, m.z + m.w / 2 + 0.05];
      const o = [ox, oy, oz], d = [dx, dy, dz];
      let tmin = 0, tmax = maxDist, ok = true;
      for (let a = 0; a < 3 && ok; a++) {
        if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo[a] || o[a] > hi[a]) ok = false; continue; }
        let t1 = (lo[a] - o[a]) / d[a], t2 = (hi[a] - o[a]) / d[a];
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) ok = false;
      }
      if (ok && (!best || tmin < best.t)) best = { mob: m, t: tmin };
    }
    return best;
  }

  serialize(): RawMob[] { return this.list.filter((m) => m.state !== 'dead').slice(0, 300).map((m) => ({ t: m.type.id, x: m.x, y: m.y, z: m.z, yaw: m.heading, hp: m.hp })); }
  restore(raw: RawMob[], rnd: () => number = Math.random): void {
    for (const r of raw) { const t = mobType(r.t); if (t) this.spawn(t, r.x, r.y, r.z, rnd, r.hp, r.yaw); }
  }
}

export function cleanMobs(raw: unknown): RawMob[] {
  const out: RawMob[] = [];
  if (!Array.isArray(raw)) return out;
  for (const r of raw.slice(0, 300)) {
    const t = r && typeof r.t === 'string' ? mobType(r.t) : undefined;
    if (!t || ![r.x, r.y, r.z].every((v) => typeof v === 'number' && Number.isFinite(v)) || r.y < -10 || r.y > H + 10) continue;
    const hp = typeof r.hp === 'number' && Number.isFinite(r.hp) ? Math.max(1, Math.min(t.hp, r.hp)) : t.hp;
    out.push({ t: t.id, x: r.x, y: r.y, z: r.z, yaw: typeof r.yaw === 'number' && Number.isFinite(r.yaw) ? r.yaw : 0, hp });
  }
  return out;
}

// ---------------- spawning ----------------
export function findSpawnSpot(world: World, type: MobType, x: number, z: number): { x: number; y: number; z: number } | null {
  const bx = Math.floor(x), bz = Math.floor(z);
  const c = world.chunkAt(bx >> 4, bz >> 4);
  if (!c) return null;
  const lx = bx & 15, lz = bz & 15;
  if (!type.biomes.includes(c.biomes[lx + lz * S])) return null;
  let y = Math.min(H - 3, c.maxY);
  while (y > 0 && c.blocks[lx + lz * S + y * S * S] === 0) y--;
  const ground = c.blocks[lx + lz * S + y * S * S];
  if (!type.surfaces.includes(ground)) return null;
  for (const dy of [1, 2]) { const def = BLOCKS[c.blocks[lx + lz * S + (y + dy) * S * S]]; if (def.solid || def.liquid) return null; }
  if (world.light.get(bx, y + 1, bz, true) < 9) return null;
  return { x: bx + 0.5, y: y + 1, z: bz + 0.5 };
}

export class MobSpawner {
  private acc = 0;
  private elapsed = 0;
  constructor(public cap = 16) {}

  /** Tries to add a group of animals around a random spot 16-40 blocks from the player. Returns how many spawned. */
  update(world: World, mgr: MobManager, dt: number, px: number, pz: number, rnd: () => number = Math.random): number {
    this.acc += dt; this.elapsed += dt;
    const interval = this.elapsed < 12 ? 0.3 : 2; // populate quickly after loading, then trickle
    if (this.acc < interval) return 0;
    this.acc = 0;
    let near = 0;
    for (const m of mgr.list) if (Math.hypot(m.x - px, m.z - pz) < 80) near++;
    if (near >= this.cap) return 0;
    let total = 0; for (const t of MOB_TYPES) total += t.weight;
    let pick = rnd() * total, type = MOB_TYPES[0];
    for (const t of MOB_TYPES) { pick -= t.weight; if (pick <= 0) { type = t; break; } }
    const a = rnd() * Math.PI * 2, d = 16 + rnd() * 24;
    const cx = px + Math.sin(a) * d, cz = pz + Math.cos(a) * d;
    const n = type.group[0] + Math.floor(rnd() * (type.group[1] - type.group[0] + 1));
    let spawned = 0;
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 3; tries++) {
        const spot = findSpawnSpot(world, type, cx + (rnd() - 0.5) * 6, cz + (rnd() - 0.5) * 6);
        if (spot) { mgr.spawn(type, spot.x, spot.y, spot.z, rnd); spawned++; break; }
      }
    }
    return spawned;
  }
}
