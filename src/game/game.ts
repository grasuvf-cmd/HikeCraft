import * as THREE from 'three';
import { World } from '../world/world';
import { BLOCKS } from '../world/blocks';
import { BIOMES } from '../world/biomes';
import { CHUNK_SIZE } from '../world/chunk';
import { ChunkRenderer } from '../render/chunkRenderer';
import { Sky } from '../render/sky';
import type { Atlas } from '../render/atlas';
import type { Mesher } from '../render/mesher';
import { Input } from './input';
import { Player } from './player';
import { Interaction } from './interaction';
import { Hotbar } from '../ui/hotbar';
import type { SaveStore } from '../save/storage';
import type { SavedChunk, WorldMeta } from '../save/types';

export const RENDER_RADIUS = 6;
const AUTOSAVE_SECONDS = 20;

export interface Shared {
  renderer: THREE.WebGLRenderer; input: Input; atlas: Atlas; hotbar: Hotbar; mesher: Mesher;
  mats: { main: THREE.MeshBasicMaterial; water: THREE.MeshBasicMaterial };
  underwater: HTMLElement; debug: HTMLElement; store: SaveStore | null;
}

/** One loaded world: scene, player, chunks, sky and saving. */
export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.1, 600);
  readonly world: World;
  private chunks: ChunkRenderer;
  private sky: Sky;
  readonly player: Player;
  private interaction = new Interaction();
  private outline: THREE.LineSegments;
  private sinceSave = 0; private sinceGc = 0; private saving = false; private saveFailed = false;
  private fpsAcc = 0; private frames = 0; private fps = 0;
  private fogNear = RENDER_RADIUS * 16 * 0.6; private fogFar = RENDER_RADIUS * 16 * 0.95;

  constructor(private sh: Shared, private meta: WorldMeta, saved: SavedChunk[]) {
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, this.fogNear, this.fogFar);
    this.camera.rotation.order = 'YXZ';
    this.world = new World(meta.seed, saved);
    this.chunks = new ChunkRenderer(this.scene, this.world, sh.mesher, sh.mats, RENDER_RADIUS);
    this.sky = new Sky(this.scene);
    this.sky.time = meta.time;
    this.player = meta.player ? Player.restore(this.world, meta.player) : Player.spawn(this.world);
    this.interaction.slots = [...meta.hotbar];
    this.interaction.selected = meta.selected;
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000 }));
    this.outline.visible = false;
    this.scene.add(this.outline);
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w: number, h: number): void { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frame(dt: number): void {
    const { input, hotbar, renderer, mats } = this.sh;
    const playing = input.locked;
    if (playing) {
      this.player.update(dt, input, this.world);
      this.interaction.update(dt, input, this.player, this.world);
    }
    hotbar.update(this.interaction.slots, this.interaction.selected);

    const [ex, ey, ez] = this.player.eye();
    this.camera.position.set(ex, ey, ez);
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    const h = this.interaction.hit;
    this.outline.visible = !!h && playing;
    if (h) this.outline.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5);

    this.chunks.update(ex, ez, 2, 3);
    this.sinceGc += dt;
    if (this.sinceGc > 3) { this.sinceGc = 0; this.world.pruneFar(Math.floor(ex / CHUNK_SIZE), Math.floor(ez / CHUNK_SIZE), RENDER_RADIUS + 3); }

    this.sky.update(playing ? dt : 0, this.camera, [mats.main, mats.water]); // time freezes while paused
    const under = !!BLOCKS[this.world.getBlock(Math.floor(ex), Math.floor(ey), Math.floor(ez))].liquid;
    const fog = this.scene.fog as THREE.Fog;
    if (under) {
      fog.near = 0.5; fog.far = 26;
      fog.color.setRGB(0.1, 0.28, 0.6).multiplyScalar(0.3 + 0.7 * this.sky.daylight);
      (this.scene.background as THREE.Color).copy(fog.color);
    } else { fog.near = this.fogNear; fog.far = this.fogFar; }
    this.sh.underwater.style.display = under ? 'block' : 'none';
    renderer.render(this.scene, this.camera);

    if (playing) { this.sinceSave += dt; if (this.sinceSave >= AUTOSAVE_SECONDS) void this.save(); }
    this.fpsAcc += dt; this.frames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsAcc); this.fpsAcc = 0; this.frames = 0;
      const b = this.player.body;
      this.sh.debug.textContent = `HikeCraft  ${this.fps} fps  ${this.sky.clockText()}${this.player.flying ? '  [FLY]' : ''}${this.saving ? '  saving…' : ''}${this.saveFailed ? '  SAVE FAILED' : ''}\n` +
        `xyz ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.z.toFixed(1)}\nchunks ${this.chunks.stats.chunks}  tris ${this.chunks.stats.triangles}\n` +
        `biome ${BIOMES[this.world.biomeAt(Math.floor(b.x), Math.floor(b.z))].name}  holding ${BLOCKS[this.interaction.slots[this.interaction.selected]].name}  (Q/E change block)` +
        (h ? `  looking at ${BLOCKS[this.world.getBlock(h.x, h.y, h.z)].name}` : '');
    }
  }

  get isSaving(): boolean { return this.saving; }

  /** Writes metadata + all edited chunks in one transaction. Safe to call at any time; overlapping calls are ignored. */
  async save(): Promise<boolean> {
    const store = this.sh.store;
    if (!store) return true;
    if (this.saving) return false;
    this.saving = true; this.sinceSave = 0;
    try {
      const recs = this.world.flush();
      this.meta = { ...this.meta, lastPlayed: Date.now(), player: this.player.state(), hotbar: [...this.interaction.slots], selected: this.interaction.selected, time: this.sky.time };
      await store.saveAll(this.meta, recs);
      this.world.markWritten(recs);
      this.saveFailed = false;
      return true;
    } catch (e) {
      console.error('Save failed', e);
      this.saveFailed = true;
      return false;
    } finally { this.saving = false; }
  }

  get id(): string { return this.meta.id; }

  dispose(): void {
    this.chunks.disposeAll();
    this.scene.clear();
    this.sh.underwater.style.display = 'none';
  }
}
