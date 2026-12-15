import * as THREE from 'three';
import { buildAtlas } from './render/atlas';
import { createMesher } from './render/mesher';
import { Input } from './game/input';
import { Game, type Shared } from './game/game';
import { Hotbar } from './ui/hotbar';
import { Hud } from './ui/hud';
import { makeFlatMaterial, makeLitMaterial } from './render/materials';
import { Menu } from './ui/menu';
import { SaveStore } from './save/storage';
import { exportWorld, importWorld } from './save/serialize';
import { MOB_TYPES } from './game/mobs/types';
import { newWorldMeta, seedFromString, newId, type WorldMeta } from './save/types';

async function main(): Promise<void> {
  let store: SaveStore | null = null;
  try { store = await SaveStore.open(); } catch (e) { console.warn('Saving disabled:', e); }

  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('app')!.appendChild(renderer.domElement);

  const atlas = buildAtlas();
  const sh: Shared = {
    renderer, atlas, store, mesher: createMesher(atlas.uv), hotbar: new Hotbar(atlas), hud: new Hud(), hooks: { onDeath: () => menu.showDeath() },
    mats: {
      main: makeLitMaterial(atlas, { alphaTest: 0.5 }),
      water: makeLitMaterial(atlas, { transparent: true, opacity: 0.72, depthWrite: false }),
      flat: makeFlatMaterial(atlas),
    },
    toast: (msg: string) => { const t = document.getElementById('toast')!; t.textContent = msg; t.style.opacity = '1'; clearTimeout((t as unknown as { _t: number })._t); (t as unknown as { _t: number })._t = window.setTimeout(() => { t.style.opacity = '0'; }, 2400); },
    fade: () => { const f = document.getElementById('fade')!; f.style.opacity = '1'; setTimeout(() => { f.style.opacity = '0'; }, 450); },
    underwater: document.getElementById('underwater')!, hurt: document.getElementById('hurt')!, debug: document.getElementById('debug')!,
    input: new Input(renderer.domElement, (locked) => {
      if (!game) return;
      if (locked) menu.hide(); else if (!game.uiBlocksPause) menu.showPause();
    }),
  };

  let game: Game | null = null;
  // Dev/test hook: lets automated browser tests inspect the running game.
  (window as unknown as { __hike: unknown }).__hike = { get game() { return game; }, sh, mobTypes: MOB_TYPES };

  const download = (name: string, text: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name.replace(/[^\w\- ]+/g, '_') + '.hikesave';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const refresh = async (msg = '') => menu.showMain(store ? await store.listWorlds() : [], msg);
  const start = async (meta: WorldMeta, saved: Awaited<ReturnType<SaveStore['loadChunks']>>) => {
    menu.showLoading('Loading world…');
    await new Promise((r) => setTimeout(r, 30)); // let the loading text paint
    game = new Game(sh, meta, saved);
    document.body.classList.add('ingame');
    menu.showPause('Press Resume to start playing');
  };
  const exportById = async (id: string) => {
    if (!store) return;
    const meta = await store.getWorld(id);
    if (meta) download(meta.name, exportWorld(meta, await store.loadChunks(id)));
  };

  const menu: Menu = new Menu({
    onPlay: async (id) => {
      if (!store) return;
      try { const meta = await store.getWorld(id); if (!meta) return void refresh('World not found.'); await start(meta, await store.loadChunks(id)); }
      catch (e) { console.error(e); void refresh('Could not open that world.'); }
    },
    onCreate: async (name, seedText, mode) => {
      const meta = newWorldMeta(name, seedFromString(seedText), mode);
      try { await store?.saveAll(meta, []); } catch (e) { console.error(e); }
      await start(meta, []);
    },
    onDelete: async (id) => { try { await store?.deleteWorld(id); await refresh('World deleted.'); } catch (e) { console.error(e); void refresh('Could not delete the world.'); } },
    onExport: (id) => void exportById(id),
    onImport: async (file) => {
      if (!store) return;
      try {
        const { meta, chunks } = importWorld(await file.text());
        await store.saveAll({ ...meta, id: newId(), name: meta.name + ' (imported)', lastPlayed: Date.now() }, chunks);
        await refresh(`Imported "${meta.name}".`);
      } catch (e) { void refresh(e instanceof Error ? e.message : 'Import failed.'); }
    },
    onResume: () => renderer.domElement.requestPointerLock(),
    onRespawn: () => { game?.respawn(); renderer.domElement.requestPointerLock(); menu.hide(); },
    onQuit: async () => {
      if (!game) return;
      menu.showPause('Saving…', true);
      const ok = await game.save();
      if (!ok && store) { menu.showPause('Saving failed. Your progress is still in memory; try again or Export World.'); return; }
      game.dispose(); game = null;
      document.body.classList.remove('ingame');
      await refresh();
    },
    onExportCurrent: async () => {
      if (!game || !store) return;
      menu.showPause('Saving…', true);
      if (await game.save()) { await exportById(game.id); menu.showPause('World exported.'); } else menu.showPause('Saving failed; could not export.');
    },
  }, !!store);
  menu.setBack(() => void refresh());

  const saveNow = () => { if (game && !game.isSaving) void game.save(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  window.addEventListener('pagehide', saveNow);

  window.addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight); game?.resize(window.innerWidth, window.innerHeight); });

  let loopError = false;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    try { if (game) game.frame(dt); } catch (e) { if (!loopError) console.error('Frame error (the game keeps running):', e); loopError = true; }
    sh.input.endFrame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  await refresh();
}
void main();
