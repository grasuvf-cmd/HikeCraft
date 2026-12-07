import * as THREE from 'three';

/** Session 1: free-fly camera. Replaced by a collision-aware player controller in Session 2. */
export class FlyControls {
  yaw = 0;
  pitch = -0.3;
  locked = false;
  private keys = new Set<string>();

  constructor(el: HTMLElement, onLockChange: (locked: boolean) => void) {
    el.addEventListener('click', () => el.requestPointerLock());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (!this.locked) this.keys.clear();
      onLockChange(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * 0.0022));
    });
    window.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);
    const k = this.keys;
    const speed = (k.has('ShiftLeft') ? 22 : 9) * dt;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = 0, mz = 0, my = 0;
    if (k.has('KeyW')) { mx += fx; mz += fz; }
    if (k.has('KeyS')) { mx -= fx; mz -= fz; }
    if (k.has('KeyD')) { mx += rx; mz += rz; }
    if (k.has('KeyA')) { mx -= rx; mz -= rz; }
    if (k.has('Space')) my += 1;
    if (k.has('KeyC')) my -= 1;
    const len = Math.hypot(mx, mz) || 1;
    camera.position.x += (mx / len) * speed * (mx || mz ? 1 : 0);
    camera.position.z += (mz / len) * speed * (mx || mz ? 1 : 0);
    camera.position.y += my * speed;
  }
}
