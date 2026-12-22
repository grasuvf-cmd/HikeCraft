// Health, hunger, air and fall/drown/lava/starvation damage. Pure, deterministic, testable.
export interface VitalsInput {
  onGround: boolean; y: number; flying: boolean; inLiquid: boolean; headInWater: boolean; inLava: boolean; touchingCactus: boolean;
  sprinting: boolean; moved: number; jumped: boolean;
}
export type DamageKind = 'fall' | 'drown' | 'lava' | 'cactus' | 'starve' | 'void' | 'mob';

export class Vitals {
  health = 20; hunger = 20; saturation = 5; air = 15;
  exhaustion = 0;
  dead = false;
  lastDamage: DamageKind | null = null;
  /** Incremented on every damage event; the UI watches it to flash the screen. */
  hurtCount = 0;
  private peakY = 0; private wasGround = true; private healTimer = 0; private starveTimer = 0;
  private invuln = 0; private drownTimer = 0;

  damage(amount: number, kind: DamageKind, ignoreInvuln = false): void {
    if (this.dead || amount <= 0) return;
    if (!ignoreInvuln && this.invuln > 0) return;
    this.health = Math.max(0, this.health - amount);
    this.lastDamage = kind; this.hurtCount++;
    this.invuln = ignoreInvuln ? this.invuln : 0.5;
    if (this.health <= 0) this.dead = true;
  }
  heal(amount: number): void { if (!this.dead) this.health = Math.min(20, this.health + amount); }
  addExhaustion(v: number): void { this.exhaustion += v; }
  eat(hunger: number, sat: number): void { this.hunger = Math.min(20, this.hunger + hunger); this.saturation = Math.min(this.hunger, this.saturation + sat); }
  reset(): void { this.health = 20; this.hunger = 20; this.saturation = 5; this.air = 15; this.exhaustion = 0; this.dead = false; this.peakY = 0; this.wasGround = true; this.invuln = 0; }

  update(dt: number, s: VitalsInput): void {
    if (this.dead) return;
    this.invuln = Math.max(0, this.invuln - dt);

    // fall damage: distance fallen onto solid ground beyond 3 blocks (water/flying cancels)
    if (s.flying || s.inLiquid) { this.peakY = s.y; }
    else if (s.onGround) {
      if (!this.wasGround) { const dist = this.peakY - s.y; if (dist > 3) this.damage(Math.ceil(dist - 3), 'fall', true); }
      this.peakY = s.y;
    } else this.peakY = Math.max(this.peakY, s.y);
    this.wasGround = s.onGround || s.inLiquid;

    // air / drowning
    if (s.headInWater) {
      this.air = Math.max(-1, this.air - dt);
      if (this.air <= 0) { this.drownTimer += dt; if (this.drownTimer >= 1) { this.drownTimer = 0; this.damage(2, 'drown', true); } }
    } else { this.air = Math.min(15, this.air + dt * 6); this.drownTimer = 0; }

    if (s.inLava) this.damage(4, 'lava');
    if (s.touchingCactus) this.damage(1, 'cactus');

    // hunger
    if (s.sprinting && s.moved > 0) this.exhaustion += s.moved * 0.1;
    if (s.jumped) this.exhaustion += s.sprinting ? 0.2 : 0.05;
    while (this.exhaustion >= 4) { this.exhaustion -= 4; if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1); else this.hunger = Math.max(0, this.hunger - 1); }

    if (this.hunger >= 18 && this.health < 20) {
      this.healTimer += dt;
      if (this.healTimer >= 4) { this.healTimer = 0; this.heal(1); this.exhaustion += 3; }
    } else this.healTimer = 0;
    if (this.hunger <= 0) {
      this.starveTimer += dt;
      if (this.starveTimer >= 4) { this.starveTimer = 0; if (this.health > 2) this.damage(1, 'starve', true); }
    } else this.starveTimer = 0;
  }
}
