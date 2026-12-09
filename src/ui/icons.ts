import { TILE, type Atlas } from '../render/atlas';
import { getItem } from '../game/items';

/** Draws an item/block icon (pixelated) into a 2D canvas context at the top-left, scaled to `size`. */
export function drawItemIcon(ctx: CanvasRenderingContext2D, atlas: Atlas, id: number, size = TILE): void {
  ctx.clearRect(0, 0, size, size);
  const def = getItem(id);
  if (!def) return;
  const [u0, , , v1] = atlas.uv(def.icon);
  const W = atlas.canvas.width, H = atlas.canvas.height;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(atlas.canvas, Math.round(u0 * W), Math.round((1 - v1) * H), TILE, TILE, 0, 0, size, size);
}

export function durabilityBar(dmg: number, max: number): { frac: number; color: string } {
  const frac = Math.max(0, Math.min(1, 1 - dmg / max));
  return { frac, color: `hsl(${Math.round(frac * 120)}, 85%, 45%)` };
}
