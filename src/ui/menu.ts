import type { GameMode, WorldMeta } from '../save/types';

export interface MenuHandlers {
  onPlay(id: string): void;
  onCreate(name: string, seedText: string, mode: GameMode): void;
  onDelete(id: string): void;
  onExport(id: string): void;
  onImport(file: File): void;
  onResume(): void;
  onRespawn(): void;
  onQuit(): void;
  onExportCurrent(): void;
}

type Child = Node | string | null | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const kid of kids) if (kid !== null && kid !== false) e.append(kid); // append(string) = text, never HTML
  return e;
}
const btn = (label: string, onClick: () => void, cls = ''): HTMLButtonElement => {
  const b = el('button', cls ? { class: cls } : {}, label);
  b.addEventListener('click', onClick);
  return b;
};

const CSS = `#menu{position:fixed;inset:0;z-index:20;display:none;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 25%,#2f5233,#0e1519);color:#fff;font-family:system-ui,sans-serif}
#menu.show{display:flex}#menu.over{background:rgba(0,0,0,.62)}
#menu .panel{width:min(580px,92vw);max-height:88vh;overflow:auto;text-align:center;padding:8px}
#menu h1{font-size:56px;margin:0 0 4px;letter-spacing:2px;text-shadow:3px 3px #0008}
#menu h2{margin:0 0 14px}#menu .sub{opacity:.75;margin:0 0 18px}
#menu button{font:inherit;color:#fff;background:#4a4f55;border:2px solid #1c1f22;border-radius:4px;padding:9px 18px;margin:5px;cursor:pointer;min-width:120px}
#menu button:hover{background:#5d646b}#menu button.primary{background:#3d7d3a}#menu button.primary:hover{background:#4c9a48}
#menu button.danger{background:#7a3030}#menu button.small{min-width:0;padding:5px 10px;margin:2px;font-size:13px}
#menu button:disabled{opacity:.5;cursor:default}
#menu .world{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:10px 12px;margin:8px 0;text-align:left}
#menu .world .info{flex:1;min-width:0}#menu .world .name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#menu .world .meta{font-size:12px;opacity:.7}
#menu input[type=text]{font:inherit;padding:8px 10px;width:min(320px,80%);border-radius:4px;border:2px solid #1c1f22;background:#22272b;color:#fff;margin:4px 0 12px}
#menu label{display:block;text-align:left;width:min(320px,80%);margin:0 auto;font-size:13px;opacity:.85}
#menu .msg{min-height:20px;margin:8px 0;color:#ffd27a;font-size:14px}`;

export class Menu {
  private root: HTMLDivElement;
  private panel: HTMLDivElement;
  private fileInput: HTMLInputElement;

  constructor(private h: MenuHandlers, private canSave: boolean) {
    document.head.appendChild(el('style', {}, CSS));
    this.panel = el('div', { class: 'panel' });
    this.root = el('div', { id: 'menu' }, this.panel);
    this.fileInput = el('input', { type: 'file', accept: '.hikesave,.json,application/json', style: 'display:none' });
    this.fileInput.addEventListener('change', () => { const f = this.fileInput.files?.[0]; this.fileInput.value = ''; if (f) this.h.onImport(f); });
    document.body.append(this.root, this.fileInput);
  }

  private show(over: boolean, ...kids: Child[]): void {
    this.panel.replaceChildren(...(kids.filter((k) => k !== null && k !== false) as Node[]));
    this.root.className = over ? 'show over' : 'show';
  }
  hide(): void { this.root.className = ''; }

  showLoading(text: string): void { this.show(false, el('h1', {}, 'HikeCraft'), el('p', { class: 'sub' }, text)); }

  showMain(worlds: WorldMeta[], message = ''): void {
    const list = worlds.map((w) => {
      const del = btn('Delete', () => {
        if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'Really delete?'; del.classList.add('danger'); setTimeout(() => { del.dataset.armed = ''; del.textContent = 'Delete'; del.classList.remove('danger'); }, 3500); }
        else this.h.onDelete(w.id);
      }, 'small');
      return el('div', { class: 'world' },
        el('div', { class: 'info' }, el('div', { class: 'name' }, w.name), el('div', { class: 'meta' }, `${w.mode === 'survival' ? 'Survival' : 'Creative'} · seed ${w.seed} · last played ${new Date(w.lastPlayed).toLocaleString()}`)),
        btn('Play', () => this.h.onPlay(w.id), 'primary small'), btn('Export', () => this.h.onExport(w.id), 'small'), del);
    });
    this.show(false,
      el('h1', {}, 'HikeCraft'), el('p', { class: 'sub' }, 'Offline voxel sandbox'),
      !this.canSave && el('div', { class: 'msg' }, 'Saving is unavailable in this browser mode, so worlds will not be kept.'),
      ...(list.length ? list : [el('p', { class: 'sub' }, 'No worlds yet. Create one to begin.')]),
      el('div', { class: 'msg' }, message),
      btn('New World', () => this.showCreate(), 'primary'),
      this.canSave && btn('Import World', () => this.fileInput.click()));
  }

  showCreate(): void {
    const name = el('input', { type: 'text', value: 'New World', maxlength: '64' });
    const seed = el('input', { type: 'text', placeholder: 'leave empty for random', maxlength: '40' });
    let mode: GameMode = 'survival';
    const surv = btn('Survival', () => pick('survival'), 'primary');
    const crea = btn('Creative', () => pick('creative'));
    const pick = (m: GameMode) => { mode = m; surv.classList.toggle('primary', m === 'survival'); crea.classList.toggle('primary', m === 'creative'); };
    const go = () => this.h.onCreate(name.value, seed.value, mode);
    this.show(false, el('h2', {}, 'Create New World'),
      el('label', {}, 'World name'), name, el('label', {}, 'Seed (number or any text)'), seed,
      el('label', {}, 'Game mode'), el('div', {}, surv, crea),
      el('p', { class: 'sub' }, 'Survival: gather resources, craft, watch your health and hunger. Creative: unlimited blocks and flying.'),
      el('div', {}, btn('Create', go, 'primary'), btn('Back', () => this.backToMain())));
    name.focus(); name.select();
    seed.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
  private backToMain: () => void = () => {};
  setBack(fn: () => void): void { this.backToMain = fn; }

  showDeath(): void {
    this.show(true, el('h1', {}, 'You died!'), el('p', { class: 'sub' }, 'Your items dropped where you fell.'),
      el('div', {}, btn('Respawn', () => this.h.onRespawn(), 'primary'), btn('Save & Quit to Menu', () => this.h.onQuit())));
  }

  showPause(status = '', busy = false): void {
    const resume = btn('Resume', () => this.h.onResume(), 'primary');
    resume.disabled = busy;
    const quit = btn('Save & Quit to Menu', () => this.h.onQuit()); quit.disabled = busy;
    const exp = btn('Export World', () => this.h.onExportCurrent()); exp.disabled = busy || !this.canSave;
    this.show(true, el('h2', {}, 'Paused'), el('div', { class: 'msg' }, status),
      el('div', {}, resume), el('div', {}, exp, quit),
      el('p', { class: 'sub' }, 'WASD move · Space jump · Shift sprint · F fly (creative) · LMB mine · RMB place/use · E inventory · Q drop · 1-9/wheel hotbar'));
  }
}
