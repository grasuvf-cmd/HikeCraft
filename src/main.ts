import * as THREE from 'three';
import { World } from './world/world';
import { BLOCKS } from './world/blocks';
import { BIOMES } from './world/biomes';
import { buildAtlas } from './render/atlas';
import { createMesher } from './render/mesher';
import { ChunkRenderer } from './render/chunkRenderer';
import { Sky } from './render/sky';
import { Input } from './game/input';
import { Player } from './game/player';
import { Interaction } from './game/interaction';
import { Hotbar } from './ui/hotbar';

const RENDER_RADIUS = 6; // chunks

const overlay = document.getElementById('overlay')!;
const debug = document.getElementById('debug')!;

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('app')!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, RENDER_RADIUS * 16 * 0.6, RENDER_RADIUS * 16 * 0.95);
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 600);
camera.rotation.order = 'YXZ';

const world = new World(1337);
const atlas = buildAtlas();
const material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 });
const waterMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });
const chunks = new ChunkRenderer(scene, world, createMesher(atlas.uv), { main: material, water: waterMaterial }, RENDER_RADIUS);
const sky = new Sky(scene);
const hotbar = new Hotbar(atlas);
const underwater = document.getElementById('underwater')!;
const FOG_NEAR = RENDER_RADIUS * 16 * 0.6, FOG_FAR = RENDER_RADIUS * 16 * 0.95;

const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000 }));
outline.visible = false;
scene.add(outline);

const input = new Input(renderer.domElement, (locked) => { overlay.style.display = locked ? 'none' : 'flex'; });
overlay.addEventListener('click', () => renderer.domElement.requestPointerLock());
const player = Player.spawn(world);
const interaction = new Interaction();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now(), acc = 0, frames = 0;
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (input.locked) {
    player.update(dt, input, world);
    interaction.update(dt, input, player, world);
  }
  input.endFrame();
  hotbar.update(interaction.slots, interaction.selected);

  const [ex, ey, ez] = player.eye();
  camera.position.set(ex, ey, ez);
  camera.rotation.set(player.pitch, player.yaw, 0);
  const h = interaction.hit;
  outline.visible = !!h;
  if (h) outline.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5);

  chunks.update(ex, ez, 2);
  sky.update(dt, camera, [material, waterMaterial]);
  const under = !!BLOCKS[world.getBlock(Math.floor(ex), Math.floor(ey), Math.floor(ez))].liquid;
  const fog = scene.fog as THREE.Fog;
  if (under) {
    fog.near = 0.5; fog.far = 26;
    fog.color.setRGB(0.1, 0.28, 0.6).multiplyScalar(0.3 + 0.7 * sky.daylight);
    (scene.background as THREE.Color).copy(fog.color);
  } else { fog.near = FOG_NEAR; fog.far = FOG_FAR; }
  underwater.style.display = under ? 'block' : 'none';
  renderer.render(scene, camera);

  acc += dt; frames++;
  if (acc >= 0.5) {
    const b = player.body;
    debug.textContent = `HikeCraft  ${Math.round(frames / acc)} fps  ${sky.clockText()}${player.flying ? '  [FLY]' : ''}\n` +
      `xyz ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.z.toFixed(1)}\nchunks ${chunks.stats.chunks}  tris ${chunks.stats.triangles}\n` +
      `biome ${BIOMES[world.biomeAt(Math.floor(b.x), Math.floor(b.z))].name}  holding ${BLOCKS[interaction.slots[interaction.selected]].name}  (Q/E change block)` + (h ? `  looking at ${BLOCKS[world.getBlock(h.x, h.y, h.z)].name}` : '');
    acc = 0; frames = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
