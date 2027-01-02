import type { Star } from './core/types.js';
import { getQualitySettings } from './core/quality.js';
import { getScreenHeight, getScreenWidth } from './core/screen.js';
import { dropSheets, getSheet } from './core/sprites.js';
import { SKY_SPRITES } from './assets/manifest.js';

export interface BackgroundState {
  stars: Star[];
  starSprites: Map<string, HTMLCanvasElement[]>;
  /** Desplazamiento de la capa lejana, en px. */
  skyOffset: number;
  /** Cuerpo celeste: y en px; x y tamaño como fracción de la pantalla. */
  body: { x: number; y: number; size: number };
}

export interface BackgroundTheme {
  id: string;
  name: string;
  base: string;
}

export const BACKGROUNDS: BackgroundTheme[] = [
  { id: 'starfield', name: 'Estrellas',  base: '#0b1017' },
  { id: 'nebula',    name: 'Nebulosa',   base: '#0a0418' },
  { id: 'deep',      name: 'Cosmos',     base: '#06070d' },
  { id: 'grid',      name: 'Cyber',      base: '#04060c' },
  { id: 'aurora',    name: 'Aurora',     base: '#031018' },
  { id: 'crimson',   name: 'Carmesí',    base: '#160506' },
  { id: 'inferno',   name: 'Infierno',   base: '#1a0502' },
  { id: 'abyss',     name: 'Abismo',     base: '#020513' },
  { id: 'paradise',  name: 'Paraíso',    base: '#021a0f' },
];

export function createBackgroundState(): BackgroundState {
  const stars: Star[] = [];
  for (let i = 0; i < 140; i++) {
    stars.push({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      speed: 15 + Math.random() * 55,
      size: 0.4 + Math.random() * 1.8,
      alpha: 0.25 + Math.random() * 0.75,
    });
  }

  return {
    stars,
    starSprites: new Map(),
    skyOffset: 0,
    body: { x: 0.8, y: window.innerHeight * 0.2, size: 0.62 },
  };
}

export function updateBackground(state: BackgroundState, dt: number, isPlaying: boolean, speedMult: number): void {
  for (const star of state.stars) {
    const s = star.speed * speedMult;
    if (isPlaying) {
      star.y += s * dt;
      if (star.y > window.innerHeight + 5) {
        star.y = -5;
        star.x = Math.random() * window.innerWidth;
      }
    } else {
      star.x -= s * dt;
      if (star.x < -5) {
        star.x = window.innerWidth + 5;
        star.y = Math.random() * window.innerHeight;
      }
    }
  }

  state.skyOffset += dt * 9 * speedMult;
  const body = state.body;
  body.y += dt * 15 * speedMult;
  if (body.y > window.innerHeight * 1.4) {
    // Vuelve a entrar por arriba después de un rato, en otro lado y con otro tamaño.
    body.y = -window.innerHeight * (0.5 + Math.random() * 0.8);
    body.x = Math.random() < 0.5 ? 0.08 + Math.random() * 0.2 : 0.72 + Math.random() * 0.2;
    body.size = 0.45 + Math.random() * 0.4;
  }
}

/**
 * Mientras carga la imagen del tema se ven el color base y las estrellas. Después la imagen, que es
 * opaca, tapa todo: el color solo hace falta si la sacudida (`shaking`) descubre los bordes.
 */
export function drawBackground(ctx: CanvasRenderingContext2D, state: BackgroundState, themeId: string, shaking: boolean): void {
  const quality = getQualitySettings();
  if (shaking || !getSheet(`bg/${themeId}`)) {
    ctx.fillStyle = (BACKGROUNDS.find((b) => b.id === themeId) ?? BACKGROUNDS[0]).base;
    ctx.fillRect(-10, -10, getScreenWidth() + 20, getScreenHeight() + 20);
  }
  drawSky(ctx, state, themeId, getScreenWidth(), getScreenHeight(), quality.distantBodies);
  drawStars(ctx, state, state.stars, themeId, quality.starCount);
}

let shownSky = '';

/** Capa lejana repetible (1:2) y un cuerpo celeste que avanza un poco más rápido. */
function drawSky(ctx: CanvasRenderingContext2D, state: BackgroundState, id: string, w: number, h: number, bodies: boolean): void {
  const sky = getSheet(`bg/${id}`);
  if (!sky) return;
  if (id !== shownSky) {
    // Solo se conserva en memoria el fondo en uso.
    shownSky = id;
    dropSheets('bg/', [`bg/${id}`, `bg/${id}-body`]);
  }
  const tw = Math.min(1100, Math.max(w, h * 0.5));
  const th = tw * 2;
  // Un pixel de traslape: evita líneas entre mosaicos con escalas fraccionarias.
  const x0 = -Math.max(0, tw - w) / 2;
  for (let y = (state.skyOffset % th) - th; y < h + 20; y += th) {
    if (y + th < -20) continue;
    for (let x = x0; x < w + 20; x += tw) ctx.drawImage(sky, x - 10, y, tw + 1, th + 1);
  }
  if (bodies && SKY_SPRITES[id]?.body) {
    const img = getSheet(`bg/${id}-body`);
    if (img) {
      const s = Math.min(w, 620) * state.body.size;
      ctx.drawImage(img, state.body.x * w - s / 2, state.body.y - s / 2, s, s);
    }
  }
}

const STAR_SIZE_BUCKETS = [0.5, 0.9, 1.3, 1.7, 2.1];

function tintForTheme(themeId: string): string {
  return themeId === 'crimson' ? '#fecaca'
    : themeId === 'aurora' ? '#bbf7d0'
    : themeId === 'inferno' ? '#fed7aa'
    : themeId === 'abyss' ? '#bfdbfe'
    : themeId === 'paradise' ? '#a7f3d0'
    : '#ffffff';
}

function getStarSprites(state: BackgroundState, themeId: string): HTMLCanvasElement[] {
  const cached = state.starSprites.get(themeId);
  if (cached) return cached;
  const tint = tintForTheme(themeId);
  const sprites: HTMLCanvasElement[] = STAR_SIZE_BUCKETS.map((size) => {
    const blur = size > 1.4 ? size * 3 : 0;
    const pad = blur + size + 2;
    const dim = Math.ceil(pad * 2);
    const c = document.createElement('canvas');
    c.width = dim;
    c.height = dim;
    const cx = c.getContext('2d')!;
    cx.fillStyle = tint;
    if (blur > 0) {
      cx.shadowColor = tint;
      cx.shadowBlur = blur;
    }
    cx.beginPath();
    cx.arc(pad, pad, size, 0, Math.PI * 2);
    cx.fill();
    return c;
  });
  state.starSprites.set(themeId, sprites);
  return sprites;
}

function bucketIndex(size: number): number {
  let best = 0;
  let bestDiff = Math.abs(STAR_SIZE_BUCKETS[0] - size);
  for (let i = 1; i < STAR_SIZE_BUCKETS.length; i++) {
    const d = Math.abs(STAR_SIZE_BUCKETS[i] - size);
    if (d < bestDiff) { bestDiff = d; best = i; }
  }
  return best;
}

function drawStars(ctx: CanvasRenderingContext2D, state: BackgroundState, stars: Star[], themeId: string, maxCount?: number): void {
  const sprites = getStarSprites(state, themeId);
  const count = Math.min(stars.length, maxCount ?? stars.length);
  for (let i = 0; i < count; i++) {
    const star = stars[i];
    const sprite = sprites[bucketIndex(star.size)];
    const half = sprite.width * 0.5;
    ctx.globalAlpha = star.alpha;
    ctx.drawImage(sprite, star.x - half, star.y - half);
  }
  ctx.globalAlpha = 1;
}
