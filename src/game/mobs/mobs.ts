// Mob simulation: state, AI (idle / wander / flee), physics via the shared body physics, damage, spawning, saving. Pure (no three.js).
import { BLOCKS, Id } from '../../world/blocks';
import type { World } from '../../world/world';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H } from '../../world/chunk';
import { stepBody } from '../physics';
import { HOSTILE_TYPES, PASSIVE_TYPES, mobType, type MobType } from './types';

export type MobState = 'idle' | 'wander' | 'flee' | 'chase' | 'dead';
export interface Mob {
  id: number; type: MobType;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; w: number; h: number; onGround: boolean; // a physics Body
  heading: number;   // radians; forward = (sin h, cos h)
  hp: number; state: MobState; timer: number; tx: number; tz: number;
  hurt: number; knock: number; death: number; jumpCd: number; stuck: number; lastX: number; lastZ: number;
  walk: number;      // animation phase
  baby: boolean; age: number; scale: number;   // babies have negative age and grow up at 0
  love: number; breedCd: number;               // seconds left in love mode / until it can breed again
  sheared: boolean; eggT: number;
  atkCd: number;
  px: number; pz: number;                      // gentle push away from neighbours (set by the manager every frame)
}
export interface RawMob { t: string; x: number; y: number; z: number; yaw: number; hp: number; a?: number; sh?: boolean }
export const BABY_TIME = 1200, LOVE_TIME = 30, BREED_COOLDOWN = 300;

const approach = (v: number, t: number, m: number) => v + Math.max(-m, Math.min(m, t - v));
const angDiff = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function makeMob(id: number, type: MobType, x: number, y: number, z: number, rnd: () => number, hp = type.hp, heading = rnd() * Math.PI * 2, babyAge = 0): Mob {
  const baby = babyAge < 0, scale = baby ? 0.5 : 1;
  return { id, type, x, y, z, vx: 0, vy: 0, vz: 0, w: type.w * scale, h: type.h * scale, onGround: false, heading, hp, state: 'idle', timer: 1 + rnd() * 3, tx: x, tz: z,
    hurt: 0, knock: 0, death: 0, jumpCd: 0, stuck: 0, lastX: x, lastZ: z, walk: 0,
    baby, age: baby ? babyAge : 0, scale, love: 0, breedCd: 0, sheared: false, eggT: 240 + rnd() * 360, px: 0, pz: 0, atkCd: 0.5 };
}

function growUp(m: Mob): void { m.baby = false; m.age = 0; m.scale = 1; m.w = m.type.w; m.h = m.type.h; }

/** Is the ground one step ahead safe to walk on (not a cliff, not water or lava)? */
export function safeAhead(world: World, m: Mob, dx: number, dz: number, inLiquid: boolean, maxDrop = 2): boolean {
  const bx = Math.floor(m.x + dx * (m.w / 2 + 0.55)), bz = Math.floor(m.z + dz * (m.w / 2 + 0.55));
  const feet = Math.floor(m.y + 0.01);
  for (let cy = feet + 1; cy >= feet - maxDrop - 1; cy--) {
    const def = BLOCKS[world.getBlock(bx, cy, bz)];
    if (def.liquid) return inLiquid && def.name === 'water';
    if (def.solid) return cy >= feet - maxDrop;
  }
  return false;
}

/** Safe to move in direction (dx,dz)? Checks the diagonal AND each axis on its own, so walking diagonally can't clip a pond or cliff corner. */
export function safeDir(world: World, m: Mob, dx: number, dz: number, inLiquid: boolean, maxDrop = 2): boolean {
  if (!safeAhead(world, m, dx, dz, inLiquid, maxDrop)) return false;
  if (Math.abs(dx) > 0.2 && !safeAhead(world, m, Math.sign(dx), 0, inLiquid, maxDrop)) return false;
  if (Math.abs(dz) > 0.2 && !safeAhead(world, m, 0, Math.sign(dz), inLiquid, maxDrop)) return false;
  return true;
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

/** What a hostile creature needs to know each tick: where the player is, whether to target them, and how bright the sky currently is. */
export interface MobCtx { tx: number; ty: number; tz: number; target: boolean; uSky: number; onAttack?: (m: Mob) => void }

/** Light as the player would experience it: sky light scaled by time of day, or block light, whichever is brighter. */
export function effectiveLight(world: World, x: number, y: number, z: number, uSky: number): number {
  return Math.max(world.light.get(x, y, z, true) * uSky, world.light.get(x, y, z, false));
}

export function updateMob(world: World, m: Mob, dt: number, rnd: () => number, ctx?: MobCtx): void {
  m.hurt = Math.max(0, m.hurt - dt); m.knock = Math.max(0, m.knock - dt); m.jumpCd = Math.max(0, m.jumpCd - dt);
  m.love = Math.max(0, m.love - dt); m.breedCd = Math.max(0, m.breedCd - dt); m.atkCd = Math.max(0, m.atkCd - dt);
  if (m.baby) { m.age += dt; if (m.age >= 0) growUp(m); }
  const fx = Math.floor(m.x), fz = Math.floor(m.z);
  const inLiquid = !!BLOCKS[world.getBlock(fx, Math.floor(m.y + 0.2), fz)].liquid;
  const inLava = world.getBlock(fx, Math.floor(m.y + 0.2), fz) === Id.LAVA;
  let wantX = 0, wantZ = 0, speed = 0;

  const hd = m.type.hostile;
  let chaseDist = 99, chaseDy = 0;
  if (hd && ctx && m.state !== 'dead') {
    const dx = ctx.tx - m.x, dz = ctx.tz - m.z;
    chaseDist = Math.hypot(dx, dz); chaseDy = ctx.ty - m.y;
    const sees = ctx.target && chaseDist < (m.state === 'chase' ? hd.detect * 1.5 : hd.detect) && Math.abs(chaseDy) < 12;
    if (sees) { m.state = 'chase'; m.tx = ctx.tx; m.tz = ctx.tz; m.timer = 5; }
    else if (m.state === 'chase') { m.state = 'idle'; m.timer = 1 + rnd() * 2; }
    if (hd.sun && !inLiquid && effectiveLight(world, fx, Math.floor(m.y + m.h), fz, ctx.uSky) >= 12) { m.hp -= 1.5 * dt; m.hurt = Math.max(m.hurt, 0.15); } // dries out in daylight
    if (m.state === 'chase' && m.atkCd <= 0 && chaseDist <= hd.reach && Math.abs(chaseDy) < 1.3) { ctx.onAttack?.(m); m.atkCd = hd.cooldown; }
    if (hd.leap && m.state === 'chase' && m.onGround && m.jumpCd <= 0 && chaseDist > 2.2 && chaseDist < 5) { // pounce
      m.vx = (dx / chaseDist) * 7; m.vz = (dz / chaseDist) * 7; m.vy = 6.5; m.knock = 0.4; m.jumpCd = 1.6;
    }
  }

  if (m.state === 'dead') { m.death += dt; m.vx *= 0.9; m.vz *= 0.9; }
  else if (m.state === 'chase' && hd) {
    const dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz);
    if (d > hd.reach * 0.7) { wantX = dx / d; wantZ = dz / d; speed = hd.speed; }
    else m.heading += Math.max(-9 * dt, Math.min(9 * dt, angDiff(m.heading, Math.atan2(dx, dz))));
    if (speed > 0 && m.onGround && !safeDir(world, m, wantX, wantZ, inLiquid, 4)) { speed = 0; wantX = wantZ = 0; } // hostiles still stop at lava, water and big drops
    if (speed > 0) m.heading += Math.max(-9 * dt, Math.min(9 * dt, angDiff(m.heading, Math.atan2(wantX, wantZ))));
    if (inLava) { m.hp -= 8 * dt; }
  }
  else {
    m.timer -= dt;
    if (m.state === 'idle') {
      if (m.timer <= 0) {
        const gx = Math.floor(m.x), gy = Math.floor(m.y) - 1, gz = Math.floor(m.z);
        if (m.type.id === 'sheep' && m.sheared && m.onGround && rnd() < 0.5 && world.getBlock(gx, gy, gz) === Id.GRASS) { // graze: eats the grass, wool grows back
          world.setBlock(gx, gy, gz, Id.DIRT); m.sheared = false; m.timer = 1.5;
        } else pickWander(m, rnd);
      }
    }
    else {
      const dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz);
      if (d < 0.5 || m.timer <= 0) { m.state = 'idle'; m.timer = 2 + rnd() * 4; }
      else { wantX = dx / d; wantZ = dz / d; speed = m.type.speed * (m.state === 'flee' ? 1.9 : 1); }
    }
    if (speed > 0 && m.onGround && !safeDir(world, m, wantX, wantZ, inLiquid)) { // would step off a cliff or into water: turn around instead
      speed = 0; wantX = wantZ = 0;
      if (m.state === 'flee') pickFlee(m, m.x + Math.sin(m.heading) * 3, m.z + Math.cos(m.heading) * 3, rnd); else { m.state = 'idle'; m.timer = 0.3 + rnd(); }
    }
    if (speed > 0) m.heading += Math.max(-9 * dt, Math.min(9 * dt, angDiff(m.heading, Math.atan2(wantX, wantZ))));
    if (inLava) { m.hp -= 4 * dt * 2; if (m.hp <= 0 && (m.state as MobState) !== 'dead') { m.hp = 0; m.state = 'dead'; } }
  }

  if (m.knock <= 0) { m.vx = approach(m.vx, wantX * speed + m.px, 25 * dt); m.vz = approach(m.vz, wantZ * speed + m.pz, 25 * dt); }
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
  onLay: ((m: Mob) => void) | null = null;
  onBreed: ((a: Mob, b: Mob, baby: Mob) => void) | null = null;
  /** A hostile creature landed a hit on the player. */
  onHit: ((m: Mob) => void) | null = null;

  spawn(type: MobType, x: number, y: number, z: number, rnd: () => number = Math.random, hp?: number, heading?: number, babyAge = 0): Mob {
    const m = makeMob(this.nextId++, type, x, y, z, rnd, hp, heading, babyAge);
    this.list.push(m);
    return m;
  }

  /** Simulates mobs near the player (others are frozen); removes the dead and the very distant. */
  update(world: World, dt: number, px: number, pz: number, rnd: () => number = Math.random, simRadius = 64, despawnRadius = 140, player?: { y: number; target: boolean; uSky: number }): void {
    this.separate(world, px, pz, simRadius);
    this.breeding(rnd);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      const d = Math.hypot(m.x - px, m.z - pz);
      if (d > despawnRadius || (m.type.hostile && d > 64)) { this.list.splice(i, 1); continue; }
      if (d > simRadius || !world.chunkAt(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4)) continue;
      updateMob(world, m, dt, rnd, player ? { tx: px, ty: player.y, tz: pz, target: player.target, uSky: player.uSky, onAttack: (mm) => this.onHit?.(mm) } : undefined);
      if (m.type.id === 'chicken' && !m.baby && m.state !== 'dead') { m.eggT -= dt; if (m.eggT <= 0) { this.onLay?.(m); m.eggT = 300 + rnd() * 300; } }
      if (m.state !== 'dead' && m.hp <= 0) this.kill(m);
      if (m.state === 'dead' && m.death > 0.7) this.list.splice(i, 1);
      else if (m.y < -20) this.list.splice(i, 1);
    }
  }

  /** Animals gently push each other apart instead of stacking up (only toward safe ground). */
  private separate(world: World, px: number, pz: number, radius: number): void {
    const L = this.list.filter((m) => m.state !== 'dead' && Math.hypot(m.x - px, m.z - pz) < radius);
    for (const m of L) { m.px = 0; m.pz = 0; }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), min = (a.w + b.w) * 0.5 * 0.9;
      if (d >= min || Math.abs(a.y - b.y) > 1.2) continue;
      const nx = d > 1e-4 ? dx / d : (i % 2 ? 1 : -1), nz = d > 1e-4 ? dz / d : 0, push = (1 - d / min) * 1.6;
      a.px += nx * push; a.pz += nz * push; b.px -= nx * push; b.pz -= nz * push;
    }
    for (const m of L) { // never shove anyone off a ledge or into water
      const l = Math.hypot(m.px, m.pz);
      if (l > 1e-6 && !safeDir(world, m, m.px / l, m.pz / l, !!BLOCKS[world.getBlock(Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z))].liquid)) { m.px = 0; m.pz = 0; }
    }
  }

  /** Two adults of a kind in love walk toward each other and make a baby. */
  private breeding(rnd: () => number): void {
    const loving = this.list.filter((m) => m.love > 0 && m.state !== 'dead' && !m.baby);
    for (const a of loving) {
      let best: Mob | null = null, bd = 8;
      for (const b of loving) { if (b === a || b.type !== a.type) continue; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < bd) { bd = d; best = b; } }
      if (!best) continue;
      if (bd < 1.4) {
        if (a.id < best.id) {
          const baby = this.spawn(a.type, (a.x + best.x) / 2, Math.max(a.y, best.y), (a.z + best.z) / 2, rnd, undefined, undefined, -BABY_TIME);
          a.love = best.love = 0; a.breedCd = best.breedCd = BREED_COOLDOWN;
          this.onBreed?.(a, best, baby);
        }
      } else if (a.state !== 'flee') { a.state = 'wander'; a.tx = best.x; a.tz = best.z; a.timer = 5; }
    }
  }

  /** Feeding: an adult off cooldown goes into love mode; a baby grows up 10% faster. Returns true if the item was used. */
  feed(m: Mob, itemId: number): boolean {
    if (m.state === 'dead' || itemId !== m.type.breed) return false;
    if (m.baby) { m.age += -m.age * 0.1; return true; }
    if (m.breedCd > 0 || m.love > 0) return false;
    m.love = LOVE_TIME;
    return true;
  }

  /** Shears a sheep: returns how much wool it gave (0 if it can't be sheared). */
  shear(m: Mob, rnd: () => number = Math.random): number {
    if (m.type.id !== 'sheep' || m.baby || m.sheared || m.state === 'dead') return 0;
    m.sheared = true;
    return 1 + Math.floor(rnd() * 3);
  }

  private kill(m: Mob): void { m.state = 'dead'; m.hp = 0; m.death = 0; this.onDeath?.(m); }

  /** Damages a mob; it is knocked away from (fromX, fromZ) and runs. Returns true if it died. */
  hurt(m: Mob, dmg: number, fromX: number, fromZ: number, rnd: () => number = Math.random): boolean {
    if (m.state === 'dead') return false;
    m.hp -= dmg; m.hurt = 0.4;
    const dx = m.x - fromX, dz = m.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.vx = (dx / l) * 5; m.vz = (dz / l) * 5; m.vy = 5; m.knock = 0.25;
    if (m.hp <= 0) { this.kill(m); return true; }
    if (m.type.hostile) { m.state = 'chase'; m.timer = 5; } else pickFlee(m, fromX, fromZ, rnd);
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

  serialize(): RawMob[] { return this.list.filter((m) => m.state !== 'dead' && !m.type.hostile).slice(0, 300).map((m) => ({ t: m.type.id, x: m.x, y: m.y, z: m.z, yaw: m.heading, hp: m.hp, a: m.baby ? m.age : 0, sh: m.sheared })); }
  restore(raw: RawMob[], rnd: () => number = Math.random): void {
    for (const r of raw) { const t = mobType(r.t); if (t) { const m = this.spawn(t, r.x, r.y, r.z, rnd, r.hp, r.yaw, r.a && r.a < 0 ? r.a : 0); m.sheared = !!r.sh; } }
  }
}

export function cleanMobs(raw: unknown): RawMob[] {
  const out: RawMob[] = [];
  if (!Array.isArray(raw)) return out;
  for (const r of raw.slice(0, 300)) {
    const t = r && typeof r.t === 'string' ? mobType(r.t) : undefined;
    if (!t || ![r.x, r.y, r.z].every((v) => typeof v === 'number' && Number.isFinite(v)) || r.y < -10 || r.y > H + 10) continue;
    const hp = typeof r.hp === 'number' && Number.isFinite(r.hp) ? Math.max(1, Math.min(t.hp, r.hp)) : t.hp;
    const a = typeof r.a === 'number' && Number.isFinite(r.a) && r.a < 0 ? Math.max(-BABY_TIME, r.a) : 0;
    out.push({ t: t.id, x: r.x, y: r.y, z: r.z, yaw: typeof r.yaw === 'number' && Number.isFinite(r.yaw) ? r.yaw : 0, hp, a, sh: r.sh === true });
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
    for (const m of mgr.list) if (!m.type.hostile && Math.hypot(m.x - px, m.z - pz) < 80) near++;
    if (near >= this.cap) return 0;
    let total = 0; for (const t of PASSIVE_TYPES) total += t.weight;
    let pick = rnd() * total, type = PASSIVE_TYPES[0];
    for (const t of PASSIVE_TYPES) { pick -= t.weight; if (pick <= 0) { type = t; break; } }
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

// ---------------- hostile spawning ----------------
/** A dark, solid, roomy spot in the column at (x, z): on the surface at night, or on any cave floor. Null if none. */
export function findHostileSpot(world: World, x: number, z: number, uSky: number, rnd: () => number, minDist: { x: number; y: number; z: number } | null = null): { x: number; y: number; z: number } | null {
  const bx = Math.floor(x), bz = Math.floor(z), c = world.chunkAt(bx >> 4, bz >> 4);
  if (!c) return null;
  const lx = bx & 15, lz = bz & 15;
  let top = Math.min(H - 3, c.maxY);
  while (top > 0 && c.blocks[lx + lz * S + top * S * S] === 0) top--;
  const found: number[] = []; // every dark, roomy floor in this column: the surface and each cave
  for (let y = top; y >= 4; y--) {
    const g = BLOCKS[c.blocks[lx + lz * S + y * S * S]];
    if (!g || !g.solid || g.liquid || g.name === 'leaves' || g.name === 'ice' || g.shape === 'boxes') continue;
    const a1 = BLOCKS[c.blocks[lx + lz * S + (y + 1) * S * S]], a2 = BLOCKS[c.blocks[lx + lz * S + (y + 2) * S * S]];
    if (a1.solid || a1.liquid || a2.solid || a2.liquid) continue;
    if (effectiveLight(world, bx, y + 1, bz, uSky) > 7) continue;
    if (minDist && Math.hypot(bx + 0.5 - minDist.x, y + 1 - minDist.y, bz + 0.5 - minDist.z) < 20) continue;
    found.push(y);
  }
  if (!found.length) return null;
  return { x: bx + 0.5, y: found[Math.floor(rnd() * found.length)] + 1, z: bz + 0.5 };
}

export class HostileSpawner {
  private acc = 0;
  constructor(public cap = 16) {}

  /** Adds a small group 22-44 blocks from the player in a dark place (night on the surface, always underground). */
  update(world: World, mgr: MobManager, dt: number, px: number, py: number, pz: number, uSky: number, rnd: () => number = Math.random): number {
    this.acc += dt;
    if (this.acc < 1.2) return 0;
    this.acc = 0;
    let near = 0;
    for (const m of mgr.list) if (m.type.hostile && Math.hypot(m.x - px, m.z - pz) < 80) near++;
    if (near >= this.cap) return 0;
    let total = 0; for (const t of HOSTILE_TYPES) total += t.weight;
    let pick = rnd() * total, type = HOSTILE_TYPES[0];
    for (const t of HOSTILE_TYPES) { pick -= t.weight; if (pick <= 0) { type = t; break; } }
    const a = rnd() * Math.PI * 2, d = 22 + rnd() * 22, cx = px + Math.sin(a) * d, cz = pz + Math.cos(a) * d;
    const n = type.group[0] + Math.floor(rnd() * (type.group[1] - type.group[0] + 1));
    let spawned = 0;
    for (let i = 0; i < n; i++) {
      const spot = findHostileSpot(world, cx + (rnd() - 0.5) * 6, cz + (rnd() - 0.5) * 6, uSky, rnd, { x: px, y: py, z: pz });
      if (spot) { mgr.spawn(type, spot.x, spot.y, spot.z, rnd); spawned++; }
    }
    return spawned;
  }
}
