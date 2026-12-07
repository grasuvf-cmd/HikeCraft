import * as THREE from 'three';
import { World } from './world/world';
import { buildAtlas } from './render/atlas';
import { createMesher } from './render/mesher';
import { ChunkRenderer } from './render/chunkRenderer';
import { FlyControls } from './game/controls';

const SKY = 0x87ceeb;
const RENDER_RADIUS = 6; // chunks

const container = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;
const debug = document.getElementById('debug')!;

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, RENDER_RADIUS * 16 * 0.6, RENDER_RADIUS * 16 * 0.95);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(8, 45, 8);

const world = new World(1337);
const atlas = buildAtlas();
const material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 });
const chunks = new ChunkRenderer(scene, world, createMesher(atlas.uv), material, RENDER_RADIUS);
const controls = new FlyControls(renderer.domElement, (locked) => { overlay.style.display = locked ? 'none' : 'flex'; });
overlay.addEventListener('click', () => renderer.domElement.requestPointerLock());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now(), acc = 0, frames = 0, fps = 0;
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  controls.update(dt, camera);
  chunks.update(camera.position.x, camera.position.z, 2);
  renderer.render(scene, camera);

  acc += dt; frames++;
  if (acc >= 0.5) {
    fps = Math.round(frames / acc); acc = 0; frames = 0;
    const p = camera.position;
    debug.textContent = `HikeCraft  ${fps} fps\nxyz ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}\nchunks ${chunks.stats.chunks}  tris ${chunks.stats.triangles}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
