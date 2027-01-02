// =====================================================
// Nave del jugador y sus disparos. El casco y los disparos
// son sprites 3D teñidos (core/sprites.ts); llamas, escudo,
// aro de vida y destellos se dibujan aquí con sprites
// cacheados (sin shadowBlur ni gradientes por cuadro).
// =====================================================
import { PLAYER_DESIGNS, DEFAULT_DESIGN_ID, SHIP_SCALE, SHIP_ZOOM } from '../core/constants.js';
import type { PlayerBullet } from '../core/types.js';
import { drawShipSprite, shipThumb, shotStrip, SHOT_FRAMES, SHOT_TIP } from '../core/sprites.js';
import { drawGlow, glowEnabled, withAlpha } from '../systems/glow.js';

const TAU = Math.PI * 2;

export interface ShipView {
  x: number;
  y: number;
  radius: number;
  color: string;
  designId: string;
  /** -1..1: inclinación por movimiento lateral. */
  bank: number;
  lastFireTime: number;
}

// ---------------- Sprites de efectos ----------------

const fxCache = new Map<string, HTMLCanvasElement>();

function cached(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  let c = fxCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    paint(c.getContext('2d')!);
    fxCache.set(key, c);
  }
  return c;
}

/** Llama de motor: cono del color de la nave con dardo blanco. */
const flame = (color: string) => cached(`flame|${color}`, 48, 128, (g) => {
  const cone = (w: number, len: number, stops: [number, string][]) => {
    const grad = g.createLinearGradient(0, 4, 0, len);
    for (const [k, c] of stops) grad.addColorStop(k, c);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(24 - w, 6);
    g.bezierCurveTo(24 - w * 1.15, len * 0.4, 24 - w * 0.25, len * 0.75, 24, len);
    g.bezierCurveTo(24 + w * 0.25, len * 0.75, 24 + w * 1.15, len * 0.4, 24 + w, 6);
    g.closePath();
    g.fill();
  };
  g.filter = 'blur(3px)';
  cone(15, 124, [[0, withAlpha(color, 0.9)], [0.5, withAlpha(color, 0.45)], [1, withAlpha(color, 0)]]);
  g.filter = 'blur(1px)';
  g.globalCompositeOperation = 'lighter';
  cone(8, 74, [[0, '#ffffff'], [0.4, withAlpha('#ffffff', 0.7)], [1, withAlpha(color, 0)]]);
});

/** Burbuja de energía: borde denso, celdas hexagonales y reflejo arriba a la izquierda. */
const bubble = (color: string) => cached(`bubble|${color}`, 192, 192, (g) => {
  const R = 92;
  g.translate(96, 96);
  g.strokeStyle = withAlpha(color, 0.9);
  g.lineWidth = 1.5;
  const a = 15;
  for (let q = -8; q <= 8; q++) for (let r = -8; r <= 8; r++) {
    const x = a * 1.5 * q, y = a * Math.sqrt(3) * (r + q / 2);
    if (Math.hypot(x, y) > R) continue;
    g.beginPath();
    for (let i = 0; i < 6; i++) g.lineTo(x + Math.cos((i / 6) * TAU) * a * 0.92, y + Math.sin((i / 6) * TAU) * a * 0.92);
    g.closePath();
    g.stroke();
  }
  // Las celdas solo se notan hacia el borde, como una esfera vista de frente.
  const fade = g.createRadialGradient(0, 0, R * 0.45, 0, 0, R);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.75, 'rgba(0,0,0,0.35)');
  fade.addColorStop(0.97, 'rgba(0,0,0,0.9)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = fade;
  g.fillRect(-96, -96, 192, 192);
  g.globalCompositeOperation = 'lighter';
  const rim = g.createRadialGradient(0, 0, R * 0.6, 0, 0, R);
  rim.addColorStop(0, withAlpha(color, 0));
  rim.addColorStop(0.8, withAlpha(color, 0.22));
  rim.addColorStop(0.96, withAlpha(color, 0.85));
  rim.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = rim;
  g.fillRect(-96, -96, 192, 192);
  const spec = g.createRadialGradient(-36, -46, 0, -36, -46, 34);
  spec.addColorStop(0, 'rgba(255,255,255,0.5)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spec;
  g.fillRect(-96, -96, 192, 192);
});

/** Cápsula del TRIPLE: cañón corto de metal con luz propia. */
const pod = (color: string) => cached(`pod|${color}`, 32, 64, (g) => {
  const body = g.createLinearGradient(6, 0, 26, 0);
  body.addColorStop(0, '#2b3442');
  body.addColorStop(0.35, '#dfe7f0');
  body.addColorStop(0.6, '#7d8a9b');
  body.addColorStop(1, '#1b222c');
  g.fillStyle = body;
  g.fillRect(12, 2, 8, 26);
  g.beginPath();
  g.moveTo(16, 14); g.lineTo(25, 26); g.lineTo(25, 48); g.lineTo(20, 58); g.lineTo(12, 58); g.lineTo(7, 48); g.lineTo(7, 26);
  g.closePath();
  g.fill();
  g.strokeStyle = '#0b1017';
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = '#0b1017';
  g.fillRect(11, 1, 10, 5);
  g.fillStyle = color;
  g.fillRect(13, 28, 6, 18);
  g.fillStyle = '#ffffff';
  g.fillRect(15, 30, 2, 14);
});

// ---------------- Nave ----------------

const TRIPLE_COLOR = '#22d3ee';

/** Salida de los disparos laterales del TRIPLE, en radios: [izq x, izq y, der x, der y]. */
export const TRIPLE_MOUNTS: [number, number, number, number] = [-0.72, -0.1, 0.72, -0.1];

/** Power-ups activos que se ven en la nave (ms restantes; 0 = inactivo). */
export interface ShipFx {
  shield: number;
  triple: number;
  life: boolean;
}

const NO_FX: ShipFx = { shield: 0, triple: 0, life: false };
/** Últimos ms en los que el efecto parpadea avisando que se acaba. */
const EXPIRE_WARN_MS = 2000;

function fxVisible(remaining: number, now: number): boolean {
  if (remaining <= 0) return false;
  if (remaining > EXPIRE_WARN_MS) return true;
  // Parpadeo cada vez más rápido.
  const period = remaining > 1000 ? 220 : 120;
  return Math.floor(now / period) % 2 === 0;
}

export function drawShip(ctx: CanvasRenderingContext2D, p: ShipView, invulnerable: boolean, fx: ShipFx = NO_FX): void {
  const r = p.radius;
  const now = Date.now();
  const t = now / 1000;
  const design = PLAYER_DESIGNS[p.designId] || PLAYER_DESIGNS[DEFAULT_DESIGN_ID];
  const glow = glowEnabled();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(SHIP_ZOOM, SHIP_ZOOM);
  if (invulnerable) ctx.globalAlpha = Math.floor(now / 120) % 2 === 0 ? 1 : 0.3;
  ctx.rotate(p.bank * 0.08);

  // Llamas (debajo del casco).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const fl = flame(p.color);
  // Al inclinarse, las toberas se acercan al eje igual que en el modelo.
  const squeeze = Math.cos(p.bank * 0.62);
  design.engines.forEach(([ex, ey], i) => {
    const x = ex * r * squeeze;
    const y = ey * r;
    const w = r * (design.engines.length > 1 ? 0.62 : 0.8);
    const len = r * (1.5 + 0.22 * Math.sin(t * 42 + i * 2.1) + 0.1 * Math.sin(t * 17 + i));
    ctx.drawImage(fl, x - w / 2, y - 3, w, len);
    if (glow) drawGlow(ctx, x, y + 2, r * 0.6, p.color, 0.5);
  });
  ctx.restore();

  if (glow) drawGlow(ctx, 0, 0, r * 2.2, p.color, 0.12);
  drawShipSprite(ctx, design.id, p.color, r, p.bank, 0.85 + 0.15 * Math.sin(t * 6));

  // Luces de navegación en las puntas (parpadeo alterno).
  if (glow) {
    design.tips.forEach(([tx, ty], i) => {
      if (Math.sin(t * 5 + i * Math.PI) > 0.55) drawGlow(ctx, tx * r * squeeze, ty * r, 7, '#ffffff', 0.9);
    });
  }

  const tripleOn = fxVisible(fx.triple, now);
  const sinceShot = now - p.lastFireTime;
  const k = sinceShot < 50 ? 1 - sinceShot / 50 : 0;
  if (tripleOn) {
    const sprite = pod(TRIPLE_COLOR);
    for (let i = 0; i < 2; i++) {
      const mx = TRIPLE_MOUNTS[i * 2] * r;
      const my = TRIPLE_MOUNTS[i * 2 + 1] * r;
      if (glow) drawGlow(ctx, mx, my, 11 + Math.sin(t * 8 + i) * 2, TRIPLE_COLOR, 0.6);
      ctx.drawImage(sprite, mx - 5, my - 12, 10, 20);
      if (glow && k > 0) drawGlow(ctx, mx, my - 13, 9 * k + 3, TRIPLE_COLOR, 0.8 * k);
    }
  }

  // Destello del cañón, en la proa.
  if (glow && k > 0) {
    const nose = -r * SHIP_SCALE * 1.02;
    drawGlow(ctx, 0, nose, 12 * k + 4, p.color, 0.7 * k);
    drawGlow(ctx, 0, nose, 6 * k + 2, '#ffffff', 0.8 * k);
  }

  if (fx.life) drawLifeRing(ctx, r, t, glow);
  if (fxVisible(fx.shield, now)) drawShield(ctx, r, t);
  ctx.restore();
}

/** Vida extra activa: aro rojo segmentado que late. */
function drawLifeRing(ctx: CanvasRenderingContext2D, r: number, t: number, glow: boolean): void {
  const col = '#ef4444';
  const beat = Math.max(0, Math.sin(t * 6)) ** 4;
  const R = r * 1.75 + beat * 2;
  if (glow) drawGlow(ctx, 0, 0, R * 1.25, col, 0.1 + beat * 0.18);
  ctx.strokeStyle = withAlpha(col, 0.55 + beat * 0.45);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    // Dentro de una vuelta: con ángulos enormes, arc() pierde precisión y dibuja rectas.
    const a = (t * 0.8 + (i / 3) * TAU) % TAU;
    ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R);
    ctx.arc(0, 0, R, a, a + 1.55);
  }
  ctx.stroke();
}

function drawShield(ctx: CanvasRenderingContext2D, r: number, t: number): void {
  const R = r * 2.05 * (1 + Math.sin(t * 4) * 0.015);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(bubble('#34d399'), -R, -R, R * 2, R * 2);
  // Onda que recorre el borde.
  ctx.strokeStyle = withAlpha('#a7f3d0', 0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  const wave = (t * 2) % TAU;
  ctx.arc(0, 0, R * 0.94, wave, wave + 1.1);
  ctx.stroke();
  ctx.restore();
}

// ---------------- Miniatura (clasificación) ----------------

const previewCache = new Map<string, string>();

/** <img> de la nave con su color, cacheada por diseño y color. */
export function getDesignPreview(designId: string, color: string): string {
  const id = PLAYER_DESIGNS[designId] ? designId : DEFAULT_DESIGN_ID;
  const key = `${id}|${color}`;
  let url = previewCache.get(key);
  if (!url) {
    const thumb = shipThumb(id, color);
    if (!thumb) return '';
    url = thumb.toDataURL('image/png');
    previewCache.set(key, url);
  }
  return `<img class="ship-preview" src="${url}" alt="">`;
}

// ---------------- Disparos ----------------

/** Parte útil del cuadro por estilo, en px de CSS: [semiancho, largo]. Evita pintar área vacía. */
const SHOT_BOX: Record<string, [number, number]> = {
  glow: [14, 54], elongated: [9, 54], dual: [13, 40], beam: [10, 78], spark: [18, 52], vortex: [14, 64], plasma: [18, 62],
};

export function drawPlayerBullets(ctx: CanvasRenderingContext2D, bullets: PlayerBullet[], style: string, color: string): void {
  const strip = bullets.length > 0 ? shotStrip(style, color) : null;
  if (!strip) return;
  const [hw, len] = SHOT_BOX[style] ?? SHOT_BOX.dual;
  const step = Math.floor(Date.now() / 45);
  const glow = glowEnabled();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const b of bullets) {
    const k = b.radius < 8 ? 0.8 : 1;
    // La posición desfasa la animación para que no parpadeen todos a la vez.
    const f = (step + (Math.floor(b.y / 17) & 7)) % SHOT_FRAMES;
    if (b.vx === 0) {
      // La mayoría sube derecho: sin girar no hace falta guardar el contexto.
      ctx.drawImage(strip, f * 80 + 40 - hw * 2, 0, hw * 4, len * 2, b.x - hw * k, b.y - SHOT_TIP * k, hw * 2 * k, len * k);
      continue;
    }
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    if (b.triple && glow) drawGlow(ctx, 0, 0, 13, TRIPLE_COLOR, 0.6);
    ctx.drawImage(strip, f * 80 + 40 - hw * 2, 0, hw * 4, len * 2, -hw * k, -SHOT_TIP * k, hw * 2 * k, len * k);
    ctx.restore();
  }
  ctx.restore();
}
