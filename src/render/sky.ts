import * as THREE from 'three';

const DAY = new THREE.Color(0x87ceeb), NIGHT = new THREE.Color(0x05050f), SUNSET = new THREE.Color(0xff8c5a);
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Day/night cycle: sky + fog colour, square sun/moon, stars, and a world brightness multiplier. */
export class Sky {
  static readonly DAY_LENGTH = 600; // seconds per full day
  time = 0.1;                       // 0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight
  daylight = 1;
  private sun: THREE.Mesh; private moon: THREE.Mesh; private stars: THREE.Points;
  private tmp = new THREE.Color();

  constructor(private scene: THREE.Scene) {
    const mk = (size: number, color: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide, depthWrite: false }));
      scene.add(m); return m;
    };
    this.sun = mk(70, 0xfff2a0);
    this.moon = mk(50, 0xdfe6f0);
    const pts = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      pts.set([Math.cos(a) * s * 450, u * 450, Math.sin(a) * s * 450], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);
  }

  update(dt: number, camera: THREE.Camera, lit: THREE.MeshBasicMaterial[], flat: THREE.MeshBasicMaterial[] = []): void {
    this.time = (this.time + dt / Sky.DAY_LENGTH) % 1;
    const ang = this.time * Math.PI * 2, sy = Math.sin(ang), sx = Math.cos(ang);
    this.daylight = smooth(-0.12, 0.3, sy);

    this.tmp.copy(NIGHT).lerp(DAY, this.daylight);
    this.tmp.lerp(SUNSET, Math.max(0, 1 - Math.abs(sy) / 0.3) * 0.55);
    (this.scene.background as THREE.Color).copy(this.tmp);
    (this.scene.fog as THREE.Fog).color.copy(this.tmp);
    for (const m of lit) m.userData.uSky.value = 0.32 + 0.68 * this.daylight; // sky light is dimmer at night; block light is not
    for (const m of flat) m.color.setScalar(0.28 + 0.72 * this.daylight);

    const dir = new THREE.Vector3(sx, sy, 0.25).normalize().multiplyScalar(400);
    this.sun.position.copy(camera.position).add(dir); this.sun.lookAt(camera.position);
    this.moon.position.copy(camera.position).sub(dir); this.moon.lookAt(camera.position);
    this.stars.position.copy(camera.position);
    this.stars.rotation.z = ang;
    const op = Math.max(0, 1 - this.daylight * 1.6);
    (this.stars.material as THREE.PointsMaterial).opacity = op;
    this.stars.visible = op > 0.01;
  }

  clockText(): string {
    const h = ((this.time * 24 + 6) % 24); // 0 sunrise ~ 06:00
    return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  }
}
