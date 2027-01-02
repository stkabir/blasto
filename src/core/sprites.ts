// =====================================================
// Sprites pre-renderizados (assets/sprites, generados con
// `pnpm run sprites`): carga, teñido de naves y dibujo.
// =====================================================
import { BOSS_SPRITES, POWERUP_ROWS, ROCK_SPRITES, SHIP_SPRITES, SHIP_THUMBS, SHOT_SPRITES, SKY_SPRITES } from '../assets/manifest.js';
import { GAME_VERSION, SHIP_SCALE } from './constants.js';

/** Mapa de bits ya decodificado: dibujarlo por primera vez no detiene el hilo principal. */
export type Sheet = ImageBitmap;

const images = new Map<string, Sheet>();
const pending = new Map<string, Promise<Sheet>>();

/** Carga (una sola vez) una imagen de assets/. Un fallo no se guarda: se puede reintentar. */
export function loadSheet(path: string): Promise<Sheet> {
  const done = images.get(path);
  if (done) return Promise.resolve(done);
  let p = pending.get(path);
  if (!p) {
    p = fetch(`assets/${path}.webp?v=${GAME_VERSION}`).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar ${path}`);
      return r.blob();
    }).then((b) => createImageBitmap(b)).then((img) => {
      images.set(path, img);
      return img;
    }).finally(() => pending.delete(path));
    pending.set(path, p);
  }
  return p;
}

/** Imagen ya cargada, o null (y la pide). Para usar dentro del ciclo de dibujo. */
export function getSheet(path: string): Sheet | null {
  const img = images.get(path);
  if (img) return img;
  if (!pending.has(path) && !failed.has(path)) {
    loadSheet(path).catch(() => {
      // Evita pedirla 60 veces por segundo si no hay red.
      failed.add(path);
      setTimeout(() => failed.delete(path), 5000);
    });
  }
  return null;
}
const failed = new Set<string>();

/** Libera las hojas que empiezan con `prefix`, salvo las indicadas. */
export function dropSheets(prefix: string, keep: string[] = []): void {
  for (const [path, img] of images) {
    if (!path.startsWith(prefix) || keep.includes(path)) continue;
    images.delete(path);
    img.close();
  }
}

/** Lo indispensable para jugar. Rechaza si algo falta. */
export async function preloadCore(shipId: string, skyId: string): Promise<void> {
  const list = [
    'sprites/ship-thumbs', 'sprites/shots', 'sprites/powerups',
    ...ROCK_PATHS.values(),
    ...BOSS_PATHS.values(),
  ];
  if (SHIP_SPRITES[shipId]) list.push(`sprites/ship-${shipId}`);
  if (SKY_SPRITES[skyId]) list.push(`bg/${skyId}`);
  await Promise.all(list.map(loadSheet));
}

// Ya armadas: se piden varias veces por cuadro.
const paths = (ids: string[], path: (id: string) => string) => new Map(ids.map((id) => [id, path(id)]));
const ROCK_PATHS = paths(Object.keys(ROCK_SPRITES), (type) => `sprites/rock-${type.toLowerCase()}`);
const BOSS_PATHS = paths(Object.keys(BOSS_SPRITES), (id) => `sprites/boss-${id.replace('_', '-')}`);

// ---------------- Teñido ----------------

export interface Tinted {
  /** Casco con la pintura ya teñida. */
  hull: HTMLCanvasElement;
  /** Luces; se dibuja con composición 'lighter'. */
  glow: HTMLCanvasElement;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

let scratch: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;

/** Mezcla un color con blanco: las luces de la nave llevan el tono del jugador pero siguen brillando. */
function lighten(hex: string, t: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const m = (s: number) => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * t);
  return `rgb(${m(16)}, ${m(8)}, ${m(0)})`;
}

/**
 * Compone una región de una hoja de nave. Las tres capas (casco, pintura en gris,
 * luces en gris) están separadas verticalmente por `dy`.
 */
export function tintInto(out: Tinted, img: Sheet, sx: number, sy: number, w: number, h: number, dy: number, color: string): void {
  if (!scratch || scratch[0].width < w || scratch[0].height < h) scratch = canvas(w, h);
  const [sc, sg] = scratch;
  // `multiply` también pinta lo transparente, por eso se recorta con la propia capa.
  const layer = (row: number, tint: string) => {
    sg.globalCompositeOperation = 'copy';
    sg.drawImage(img, sx, sy + dy * row, w, h, 0, 0, w, h);
    sg.globalCompositeOperation = 'multiply';
    sg.fillStyle = tint;
    sg.fillRect(0, 0, w, h);
    sg.globalCompositeOperation = 'destination-in';
    sg.drawImage(img, sx, sy + dy * row, w, h, 0, 0, w, h);
  };
  const g = out.hull.getContext('2d')!;
  g.globalCompositeOperation = 'copy';
  g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  layer(1, color);
  g.globalCompositeOperation = 'lighter';
  g.drawImage(sc, 0, 0, w, h, 0, 0, w, h);
  // El fondo negro opaco de la pintura llenó el alfa: se recorta con la silueta del casco.
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  layer(2, lighten(color, 0.35));
  const l = out.glow.getContext('2d')!;
  l.globalCompositeOperation = 'copy';
  l.drawImage(sc, 0, 0, w, h, 0, 0, w, h);
}

export function newTinted(w: number, h: number): Tinted {
  return { hull: canvas(w, h)[0], glow: canvas(w, h)[0] };
}

// ---------------- Nave ----------------

const SHIP_FRAME = 192;
const SHIP_HALF = 1.5;
const BANK_FRAMES = 9;
const THUMB = 128;

let shipKey = '';
let shipTinted: Tinted | null = null;

/** Dibuja la nave en 0,0. `bank` -1..1 elige el cuadro de inclinación. */
export function drawShipSprite(ctx: CanvasRenderingContext2D, id: string, color: string, r: number, bank: number, pulse: number): void {
  const sheet = getSheet(`sprites/ship-${id}`);
  if (!sheet) {
    // Recién elegida y todavía descargando: se usa la miniatura, que ya está en memoria.
    const t = cachedThumb(id, color);
    const h = r * SHIP_SCALE * 1.25;
    if (t) ctx.drawImage(t, -h, -h, h * 2, h * 2);
    return;
  }
  const key = `${id}|${color}`;
  if (shipKey !== key || !shipTinted) {
    shipTinted ??= newTinted(SHIP_FRAME * BANK_FRAMES, SHIP_FRAME);
    tintInto(shipTinted, sheet, 0, 0, SHIP_FRAME * BANK_FRAMES, SHIP_FRAME, SHIP_FRAME, color);
    shipKey = key;
  }
  const f = Math.round(((Math.max(-1, Math.min(1, bank)) + 1) / 2) * (BANK_FRAMES - 1));
  const half = r * SHIP_SCALE * SHIP_HALF;
  ctx.drawImage(shipTinted.hull, f * SHIP_FRAME, 0, SHIP_FRAME, SHIP_FRAME, -half, -half, half * 2, half * 2);
  const op = ctx.globalCompositeOperation;
  const a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * pulse;
  ctx.drawImage(shipTinted.glow, f * SHIP_FRAME, 0, SHIP_FRAME, SHIP_FRAME, -half, -half, half * 2, half * 2);
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = a;
}

let thumbKey = '';
let thumbImg: HTMLCanvasElement | null = null;
function cachedThumb(id: string, color: string): HTMLCanvasElement | null {
  const key = `${id}|${color}`;
  if (thumbKey !== key) {
    thumbImg = shipThumb(id, color);
    thumbKey = thumbImg ? key : '';
  }
  return thumbImg;
}

/** Miniatura de una nave como canvas, o null si el atlas no está. */
export function shipThumb(id: string, color: string): HTMLCanvasElement | null {
  const n = SHIP_THUMBS.indexOf(id);
  const sheet = n >= 0 ? getSheet('sprites/ship-thumbs') : null;
  if (!sheet) return null;
  const t = newTinted(THUMB, THUMB);
  tintInto(t, sheet, n * THUMB, 0, THUMB, THUMB, THUMB, color);
  const g = t.hull.getContext('2d')!;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(t.glow, 0, 0);
  return t.hull;
}

// ---------------- Asteroides ----------------

export const ROCK_VARIANTS = 3;
const ROCK_DAMAGE = 3;
const ROCK_HALF = 1.5;

let shade: HTMLCanvasElement | null = null;

/** Luz desde arriba a la izquierda. Va encima de la roca sin girar con ella. */
function getShade(): HTMLCanvasElement {
  if (shade) return shade;
  const S = 128;
  const [c, g] = canvas(S, S);
  const lit = g.createRadialGradient(S * 0.33, S * 0.28, 0, S * 0.33, S * 0.28, S * 0.36);
  lit.addColorStop(0, 'rgba(255, 244, 225, 0.22)');
  lit.addColorStop(1, 'rgba(255, 244, 225, 0)');
  g.fillStyle = lit;
  g.fillRect(0, 0, S, S);
  const dark = g.createRadialGradient(S * 0.36, S * 0.3, S * 0.2, S * 0.42, S * 0.38, S * 0.68);
  dark.addColorStop(0, 'rgba(2, 4, 12, 0)');
  dark.addColorStop(1, 'rgba(2, 4, 12, 0.8)');
  g.fillStyle = dark;
  g.fillRect(0, 0, S, S);
  // Borde suave para que no se note el círculo sobre una silueta irregular.
  const mask = g.createRadialGradient(S / 2, S / 2, S * 0.4, S / 2, S / 2, S * 0.5);
  mask.addColorStop(0, '#000');
  mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = mask;
  g.fillRect(0, 0, S, S);
  shade = c;
  return c;
}

/** Sombreado fijo de una roca de radio `r` centrada en 0,0. Se dibuja sin girar. */
export function drawRockShade(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.drawImage(getShade(), -r * 1.02, -r * 1.02, r * 2.04, r * 2.04);
}

/** Roca centrada en 0,0. `health` 1..0 elige el estado de daño; `flash` 0..1 destello de impacto. */
export function drawRock(ctx: CanvasRenderingContext2D, type: string, variant: number, r: number, rotation: number, health: number, flash: number): void {
  const sheet = getSheet(ROCK_PATHS.get(type)!);
  if (!sheet) return;
  const S = ROCK_SPRITES[type].size;
  const d = Math.min(ROCK_DAMAGE - 1, Math.floor((1 - health) * ROCK_DAMAGE));
  const half = r * ROCK_HALF;
  ctx.save();
  ctx.rotate(rotation);
  ctx.drawImage(sheet, d * S, variant * S, S, S, -half, -half, half * 2, half * 2);
  if (flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= flash;
    ctx.drawImage(sheet, d * S, variant * S, S, S, -half, -half, half * 2, half * 2);
  }
  ctx.restore();
  drawRockShade(ctx, r);
}

// ---------------- Jefes ----------------

/**
 * Pieza de un jefe centrada en 0,0. `unit` = px por unidad del modelo.
 * `glow` es la fuerza de las luces (más de 1 = FURIA) y `flash` 0..1 el destello de impacto.
 */
export function drawBossPart(ctx: CanvasRenderingContext2D, id: string, frame: number, unit: number, glow: number, flash: number): void {
  const sheet = getSheet(BOSS_PATHS.get(id)!);
  if (!sheet) return;
  const { size: S, half, cols, rows } = BOSS_SPRITES[id];
  const sx = (frame % cols) * S;
  const sy = Math.floor(frame / cols) * S;
  const h = unit * half;
  ctx.drawImage(sheet, sx, sy, S, S, -h, -h, h * 2, h * 2);
  const op = ctx.globalCompositeOperation;
  const a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  if (flash > 0) {
    ctx.globalAlpha = a * flash;
    ctx.drawImage(sheet, sx, sy, S, S, -h, -h, h * 2, h * 2);
  }
  for (let g = glow; g > 0.01; g -= 1) {
    ctx.globalAlpha = a * Math.min(1, g);
    ctx.drawImage(sheet, sx, sy + rows * S, S, S, -h, -h, h * 2, h * 2);
  }
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = a;
}

// ---------------- Power-ups ----------------

const GEM = 112;
const GEM_FRAMES = 24;

/** Cristal centrado en 0,0; `s` = radio aproximado, `turn` en vueltas. */
export function drawGem(ctx: CanvasRenderingContext2D, typeId: string, s: number, turn: number): void {
  const sheet = getSheet('sprites/powerups');
  const row = POWERUP_ROWS.indexOf(typeId);
  if (!sheet || row < 0) return;
  const f = ((Math.floor(turn * GEM_FRAMES) % GEM_FRAMES) + GEM_FRAMES) % GEM_FRAMES;
  const h = s * 1.5;
  ctx.drawImage(sheet, f * GEM, row * GEM, GEM, GEM, -h, -h, h * 2, h * 2);
}

/** Misil centrado en 0,0 apuntando hacia arriba; `len` = mitad de su largo. */
export function drawMissileSprite(ctx: CanvasRenderingContext2D, len: number): void {
  const sheet = getSheet('sprites/powerups');
  const h = len * 1.25;
  if (sheet) ctx.drawImage(sheet, 0, POWERUP_ROWS.length * GEM, GEM, GEM, -h, -h, h * 2, h * 2);
}

// ---------------- Disparos ----------------

const strips = new Map<string, HTMLCanvasElement>();
const MAX_STRIPS = 16;

/** Px de CSS desde el borde superior del cuadro hasta la punta del disparo. */
export const SHOT_TIP = 16;
export const SHOT_FRAMES = SHOT_SPRITES.frames;

/** Tira de cuadros de un estilo ya teñida (a 2×: cada cuadro mide 40×80 px de CSS). */
export function shotStrip(style: string, color: string): HTMLCanvasElement | null {
  const key = `${style}|${color}`;
  const hit = strips.get(key);
  if (hit) return hit;
  const sheet = getSheet('sprites/shots');
  if (!sheet) return null;
  const { styles, w, h, frames } = SHOT_SPRITES;
  const row = Math.max(0, styles.indexOf(style));
  const W = w * frames;
  const [c, g] = canvas(W, h);
  g.drawImage(sheet, 0, row * h, W, h, 0, 0, W, h);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, W, h);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(sheet, 0, (styles.length + row) * h, W, h, 0, 0, W, h);
  if (strips.size >= MAX_STRIPS) strips.clear();
  strips.set(key, c);
  return c;
}
