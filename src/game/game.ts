import * as THREE from 'three';
import { World } from '../world/world';
import { BLOCKS, Id } from '../world/blocks';
import { BIOMES } from '../world/biomes';
import { CHUNK_SIZE } from '../world/chunk';
import { ChunkRenderer } from '../render/chunkRenderer';
import { Sky } from '../render/sky';
import type { Atlas } from '../render/atlas';
import type { Mesher } from '../render/mesher';
import { Input } from './input';
import { Player } from './player';
import { Interaction } from './interaction';
import { Inventory, stackOf, type Stack } from './inventory';
import { Vitals } from './vitals';
import { DropManager } from './drops';
import { rollDrops } from '../world/blockProps';
import { TickState, runRandomTicks } from '../world/ticks';
import { blockBoxes, boundsOf } from '../world/shapes';
import { entityKey } from '../world/blockEntity';
import { restoreEntities, serializeEntities, tickBlockEntities } from './entities';
import { MobManager, MobSpawner, HostileSpawner } from './mobs/mobs';
import { armorPoints, reduceDamage, wearArmor } from './armor';
import { ProjectileManager } from './projectiles';
import { ProjectileRenderer } from '../render/projectileRenderer';
import { isNight, MORNING } from './sleep';
import { DIR_VEC } from '../world/shapes';
import { Item } from './items';
import { MobRenderer } from '../render/mobRenderer';
import { Hotbar } from '../ui/hotbar';
import { Hud } from '../ui/hud';
import { InventoryScreen, type ScreenKind } from '../ui/inventoryScreen';
import type { SaveStore } from '../save/storage';
import type { GameMode, SavedChunk, WorldMeta } from '../save/types';

export const RENDER_RADIUS = 6;
const AUTOSAVE_SECONDS = 20;

export interface Shared {
  renderer: THREE.WebGLRenderer; input: Input; atlas: Atlas; hotbar: Hotbar; hud: Hud; mesher: Mesher;
  mats: { main: THREE.MeshBasicMaterial; water: THREE.MeshBasicMaterial; flat: THREE.MeshBasicMaterial };
  underwater: HTMLElement; hurt: HTMLElement; debug: HTMLElement; store: SaveStore | null;
  toast(msg: string): void; fade(): void;
  hooks: { onDeath(): void };
}
type UiState = 'none' | ScreenKind | 'dead';

/** One loaded world: scene, player, chunks, sky, inventory, survival state and saving. */
export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.1, 600);
  readonly world: World;
  readonly mode: GameMode;
  readonly inv: Inventory;
  readonly vitals = new Vitals();
  readonly drops: DropManager;
  readonly mobs = new MobManager();
  private spawner = new MobSpawner();
  private hostileSpawner = new HostileSpawner();
  readonly projectiles = new ProjectileManager();
  private arrows: ProjectileRenderer;
  private mobRenderer: MobRenderer;
  player: Player;
  ui: UiState = 'none';
  private chunks: ChunkRenderer;
  private sky: Sky;
  private interaction = new Interaction();
  private screen: InventoryScreen;
  private outline: THREE.LineSegments;
  private crack: THREE.Mesh;
  private spawn: { x: number; y: number; z: number };
  bed: { x: number; y: number; z: number } | null = null;
  private tickState = new TickState();
  private sinceSave = 0; private sinceGc = 0; private saving = false; private saveFailed = false;
  private fpsAcc = 0; private frames = 0; private fps = 0;
  private hurtSeen = 0; private hurtAlpha = 0;
  private fogNear = RENDER_RADIUS * 16 * 0.6; private fogFar = RENDER_RADIUS * 16 * 0.95;

  constructor(private sh: Shared, private meta: WorldMeta, saved: SavedChunk[]) {
    this.mode = meta.mode;
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, this.fogNear, this.fogFar);
    this.camera.rotation.order = 'YXZ';
    this.world = new World(meta.seed, saved);
    this.chunks = new ChunkRenderer(this.scene, this.world, sh.mesher, { main: sh.mats.main, water: sh.mats.water }, RENDER_RADIUS);
    restoreEntities(this.world, meta.blockEntities);
    this.sky = new Sky(this.scene);
    this.sky.time = meta.time;

    const sp = Player.spawn(this.world);
    this.spawn = meta.spawn ?? { x: sp.body.x, y: sp.body.y, z: sp.body.z };
    this.player = meta.player ? Player.restore(this.world, meta.player) : sp;
    if (this.mode === 'survival') this.player.flying = false;

    this.inv = Inventory.restore(meta.inventory, meta.armor);
    this.vitals.health = meta.health; this.vitals.hunger = meta.hunger; this.vitals.saturation = meta.saturation;
    this.interaction.selected = meta.selected;
    this.drops = new DropManager(this.scene, this.world, sh.atlas, sh.mats.flat);
    this.drops.restore(meta.drops);
    this.world.onPop = (id, x, y, z, meta) => { if (this.mode === 'survival') for (const d of rollDrops(id, null, Math.random, meta)) this.drops.spawn(x + 0.5, y + 0.4, z + 0.5, { id: d.id, n: d.n, dmg: 0 }); };
    this.world.onEntityRemoved = (e, x, y, z) => { if (this.mode === 'survival') for (const s of e.slots) if (s) this.drops.spawn(x + 0.5, y + 0.6, z + 0.5, s); };
    this.bed = meta.bed;
    this.mobs.restore(meta.mobs);
    this.mobs.onLay = (m) => { if (this.mode === 'survival') this.drops.spawn(m.x, m.y + 0.3, m.z, { id: Item.EGG, n: 1, dmg: 0 }); };
    this.mobRenderer = new MobRenderer(this.scene);
    this.arrows = new ProjectileRenderer(this.scene);
    this.mobs.onDeath = (m) => {
      if (this.mode !== 'survival') return;
      for (const d of m.type.drops) { if (d.chance !== undefined && Math.random() >= d.chance) continue; const n = d.min + Math.floor(Math.random() * (d.max - d.min + 1)); if (n > 0) this.drops.spawn(m.x, m.y + 0.4, m.z, { id: d.id, n, dmg: 0 }); }
    };
    this.mobs.onHit = (m) => { // a hostile creature reached the player
      if (this.mode !== 'survival' || this.vitals.dead) return;
      const hd = m.type.hostile!, before = this.vitals.health;
      this.vitals.damage(reduceDamage(hd.dmg, armorPoints(this.inv)), 'mob');
      if (this.vitals.health < before) { wearArmor(this.inv, hd.dmg); this.player.applyKnock(m.x, m.z, hd.dmg >= 5 ? 8 : 6); }
    };
    this.screen = new InventoryScreen(sh.atlas, this.inv, {
      mode: () => this.mode,
      onClose: () => { this.ui = 'none'; sh.renderer.domElement.requestPointerLock(); },
      dropOut: (s) => this.throwItem(s),
    });

    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000 }));
    this.outline.visible = false;
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    this.crack.visible = false;
    this.scene.add(this.outline, this.crack);
    document.body.classList.toggle('survival', this.mode === 'survival');
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w: number, h: number): void { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  get uiBlocksPause(): boolean { return this.ui !== 'none'; }

  openContainer(kind: 'crafting' | 'chest' | 'furnace', x: number, y: number, z: number): void {
    if (kind === 'crafting') { this.openInventory('crafting'); return; }
    const e = this.world.entities.get(entityKey(x, y, z));
    if (e) this.openInventory(kind, e);
  }

  openInventory(kind: ScreenKind, ext: import('../world/blockEntity').BlockEntity | null = null): void {
    if (this.ui !== 'none') return;
    this.ui = kind;
    this.sh.input.endFrame();
    this.screen.open(kind, ext);
    document.exitPointerLock();
  }

  private throwItem(s: Stack): void {
    const [ex, ey, ez] = this.player.eye(), [dx, dy, dz] = this.player.dir();
    this.drops.spawn(ex + dx * 0.4, ey - 0.3, ez + dz * 0.4, s, [dx * 4, dy * 4 + 2, dz * 4], 1.5);
  }

  private die(): void {
    const b = this.player.body;
    for (const s of this.inv.clear()) this.drops.spawn(b.x, b.y + 1, b.z, s, undefined, 2);
    this.ui = 'dead';
    this.screen.close();
    document.exitPointerLock();
    this.sh.hooks.onDeath();
  }

  /** Sleeping in a bed (only at night): skips to morning and sets the respawn point. */
  sleep(x: number, y: number, z: number): void {
    if (!isNight(this.sky.time)) { this.sh.toast('You can only sleep at night'); return; }
    let hx = x, hz = z;
    if (this.world.getBlock(x, y, z) === Id.BED_FOOT) { const v = DIR_VEC[this.world.getMeta(x, y, z) & 3]; hx = x + v[0]; hz = z + v[2]; }
    this.bed = { x: hx, y, z: hz };
    this.sky.time = MORNING;
    this.sh.fade();
    this.sh.toast('Good morning! Your respawn point is set.');
  }

  respawn(): void {
    this.vitals.reset();
    let at = { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z };
    if (this.bed) {
      const id = this.world.getBlock(this.bed.x, this.bed.y, this.bed.z);
      if (id === Id.BED_HEAD || id === Id.BED_FOOT) at = { x: this.bed.x + 0.5, y: this.bed.y + 0.7, z: this.bed.z + 0.5 };
      else { this.bed = null; this.sh.toast('Your bed was missing or blocked'); }
    }
    this.player = Player.restore(this.world, { x: at.x, y: at.y, z: at.z, yaw: this.player.yaw, pitch: 0, flying: false });
    this.interaction.mining = null;
    this.ui = 'none';
  }

  frame(dt: number): void {
    const { input, hotbar, renderer, mats } = this.sh;
    const survival = this.mode === 'survival';
    const playing = input.locked && this.ui === 'none';
    if (playing && input.pressed.has('KeyE')) this.openInventory('inventory');

    if (playing && this.ui === 'none') {
      const p = this.player, b = p.body;
      p.update(dt, input, this.world, { canFly: !survival, canSprint: !survival || this.vitals.hunger > 6 });
      this.interaction.update(dt, input, p, this.world, { mode: this.mode, inv: this.inv, vitals: this.vitals, drops: this.drops, mobs: this.mobs, projectiles: this.projectiles, sleep: (x, y, z) => this.sleep(x, y, z), openContainer: (k, x, y, z) => this.openContainer(k, x, y, z) });
      if (survival) {
        const id = (dy: number) => this.world.getBlock(Math.floor(b.x), Math.floor(b.y + dy), Math.floor(b.z));
        const cactus = [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].some(([ox, oz]) => [0.3, 1.2].some((dy) => this.world.getBlock(Math.floor(b.x + ox), Math.floor(b.y + dy), Math.floor(b.z + oz)) === Id.CACTUS));
        this.vitals.update(dt, {
          onGround: b.onGround, y: b.y, flying: p.flying, inLiquid: !!BLOCKS[id(0.4)].liquid || p.onLadder, headInWater: id(1.62) === Id.WATER,
          inLava: id(0.1) === Id.LAVA || id(0.9) === Id.LAVA, touchingCactus: cactus, sprinting: p.sprinting, moved: p.moved, jumped: p.jumped,
        });
        if (this.vitals.dead) this.die();
      }
      this.drops.update(dt, b.x, b.y, b.z, this.inv);
      const uSky = 0.32 + 0.68 * this.sky.daylight;
      this.mobs.update(this.world, dt, b.x, b.z, Math.random, 64, 140, { y: b.y, target: survival && !this.vitals.dead, uSky });
      this.spawner.update(this.world, this.mobs, dt, b.x, b.z);
      if (survival) this.hostileSpawner.update(this.world, this.mobs, dt, b.x, b.y, b.z, uSky);
      this.projectiles.update(this.world, this.mobs, dt, { x: b.x, y: b.y, z: b.z, w: 0.6, h: 1.8 });
      const got = this.projectiles.collectStuck(b.x, b.y, b.z); // walk up to your arrows to take them back
      if (got && survival) { const left = this.inv.add(stackOf(Item.ARROW, got)); if (left) this.drops.spawn(b.x, b.y + 1, b.z, left); }
      runRandomTicks(this.world, this.tickState, dt, Math.floor(b.x / CHUNK_SIZE), Math.floor(b.z / CHUNK_SIZE));
    }
    if (playing || this.ui === 'chest' || this.ui === 'furnace') tickBlockEntities(this.world, dt);
    if (this.ui === 'chest' || this.ui === 'furnace') this.screen.tick();
    hotbar.update(this.inv, this.interaction.selected);
    if (survival) this.sh.hud.update(this.vitals, armorPoints(this.inv));

    if (this.vitals.hurtCount !== this.hurtSeen) { this.hurtSeen = this.vitals.hurtCount; this.hurtAlpha = 0.55; }
    this.hurtAlpha = Math.max(0, this.hurtAlpha - dt * 1.6);
    this.sh.hurt.style.opacity = String(this.hurtAlpha);

    const [ex, ey, ez] = this.player.eye();
    this.camera.position.set(ex, ey, ez);
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    const h = this.interaction.hit;
    this.outline.visible = !!h && playing;
    if (h) { // outline hugs the real shape (slabs, stairs, fences...)
      const boxes = blockBoxes(this.world, this.world.getBlock(h.x, h.y, h.z), this.world.getMeta(h.x, h.y, h.z), h.x, h.y, h.z);
      const bb = boxes && boxes.length ? boundsOf(boxes) : [0, 0, 0, 1, 1, 1];
      this.outline.scale.set(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]);
      this.outline.position.set(h.x + (bb[0] + bb[3]) / 2, h.y + (bb[1] + bb[4]) / 2, h.z + (bb[2] + bb[5]) / 2);
    }
    const m = this.interaction.mining;
    this.crack.visible = !!m && m.progress > 0.02;
    if (m) { this.crack.position.set(m.x + 0.5, m.y + 0.5, m.z + 0.5); (this.crack.material as THREE.MeshBasicMaterial).opacity = Math.min(0.75, m.progress * 0.8); }

    this.arrows.sync(this.projectiles.list);
    const bar = document.getElementById('bowdraw');
    if (bar) { const d = playing ? this.interaction.draw : 0; bar.style.display = d > 0 ? 'block' : 'none'; (bar.firstElementChild as HTMLElement).style.width = `${d * 100}%`; }
    this.mobRenderer.sync(this.mobs.list, this.world, 0.32 + 0.68 * this.sky.daylight, dt);
    this.chunks.update(ex, ez, 2, 3);
    this.sinceGc += dt;
    if (this.sinceGc > 3) { this.sinceGc = 0; this.world.pruneFar(Math.floor(ex / CHUNK_SIZE), Math.floor(ez / CHUNK_SIZE), RENDER_RADIUS + 3); }

    this.sky.update(playing ? dt : 0, this.camera, [mats.main, mats.water], [mats.flat]); // time freezes while paused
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
      const b = this.player.body, held = this.inv.get(this.interaction.selected);
      this.sh.debug.textContent = `HikeCraft  ${this.fps} fps  ${this.sky.clockText()}  ${this.mode}${this.player.flying ? ' [FLY]' : ''}${this.saving ? '  saving…' : ''}${this.saveFailed ? '  SAVE FAILED' : ''}\n` +
        `xyz ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.z.toFixed(1)}  chunks ${this.chunks.stats.chunks}  drops ${this.drops.list.length}  mobs ${this.mobs.list.length}\n` +
        `light ${this.world.light.get(Math.floor(b.x), Math.floor(b.y + 1), Math.floor(b.z), true)}/${this.world.light.get(Math.floor(b.x), Math.floor(b.y + 1), Math.floor(b.z), false)} (sky/block)  biome ${BIOMES[this.world.biomeAt(Math.floor(b.x), Math.floor(b.z))].name}  holding ${held ? BLOCKS[held.id]?.name ?? 'item ' + held.id : 'nothing'}` +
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
      const v = this.vitals;
      this.meta = {
        ...this.meta, lastPlayed: Date.now(), player: this.player.state(), selected: this.interaction.selected, time: this.sky.time,
        inventory: this.inv.serialize(), armor: this.inv.serializeArmor(), health: v.dead ? 20 : Math.max(1, v.health), hunger: v.hunger, saturation: v.saturation, spawn: this.spawn, drops: this.drops.serialize(), blockEntities: serializeEntities(this.world), mobs: this.mobs.serialize(), bed: this.bed,
      };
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
  give(id: number, n = 1): void { const left = this.inv.add(stackOf(id, n)); if (left) this.throwItem(left); }

  dispose(): void {
    this.screen.close();
    this.chunks.disposeAll();
    this.mobRenderer.dispose();
    this.arrows.dispose();
    this.projectiles.clear();
    const bow = document.getElementById('bowdraw'); if (bow) bow.style.display = 'none';
    this.drops.dispose();
    this.scene.clear();
    this.sh.underwater.style.display = 'none';
    this.sh.hurt.style.opacity = '0';
    document.body.classList.remove('survival');
  }
}
