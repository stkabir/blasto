// =====================================================
// Player ship + bullet rendering (vector/neón).
// Ship: engine flames → under-glow → hull (design.draw,
// banked when moving) → nav lights → muzzle flash → shield.
// Bullets: cached "bolt" sprites per style/color drawn
// along their velocity with additive blending (no
// per-frame shadowBlur).
// =====================================================
import { PLAYER_DESIGNS, DEFAULT_DESIGN_ID } from '../core/constants.js';
import type { PlayerBullet } from '../core/types.js';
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

// ---------------- Nave ----------------

const TRIPLE_COLOR = '#22d3ee';

/**
 * Puntos de montaje de los cañones laterales del TRIPLE (unidades de radio):
 * [lx, ly, rx, ry]. Usa las puntas de ala si son simétricas; si no, un valor fijo.
 */
export function getWingMounts(tips: [number, number][]): [number, number, number, number] {
  if (tips.length >= 2) {
    const l = tips[0][0] <= tips[1][0] ? tips[0] : tips[1];
    const r = l === tips[0] ? tips[1] : tips[0];
    if (l[0] < -0.3 && r[0] > 0.3) {
      return [l[0] * 0.8, l[1] - 0.15, r[0] * 0.8, r[1] - 0.15];
    }
  }
  return [-0.6, 0, 0.6, 0];
}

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
  if (invulnerable) ctx.globalAlpha = Math.floor(now / 120) % 2 === 0 ? 1 : 0.3;

  // Llamas de los motores (debajo del casco).
  const prevOp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  design.engines.forEach(([ex, ey], i) => {
    const x = ex * r;
    const y = ey * r;
    const w = r * (design.engines.length > 1 ? 0.2 : 0.28);
    const len = r * (0.75 + 0.22 * Math.sin(t * 42 + i * 2.1) + 0.1 * Math.sin(t * 17 + i));
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.25, withAlpha(p.color, 0.85));
    g.addColorStop(1, withAlpha(p.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 0.6, y + len * 0.55, x, y + len);
    ctx.quadraticCurveTo(x + w * 0.6, y + len * 0.55, x + w, y);
    ctx.closePath();
    ctx.fill();
    if (glow) drawGlow(ctx, x, y + 2, r * 0.6, p.color, 0.55);
  });
  ctx.globalCompositeOperation = prevOp;

  // Casco con inclinación.
  ctx.save();
  ctx.rotate(p.bank * 0.16);
  ctx.scale(1 - Math.abs(p.bank) * 0.16, 1);
  if (glow) drawGlow(ctx, 0, 0, r * 1.7, p.color, 0.2);
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 2;
  design.draw(ctx, r);

  // Luces de navegación en las puntas (parpadeo alterno).
  design.tips.forEach(([tx, ty], i) => {
    const on = Math.sin(t * 5 + i * Math.PI) > 0.55;
    if (!on) return;
    const x = tx * r;
    const y = ty * r;
    if (glow) drawGlow(ctx, x, y, 7, '#ffffff', 0.9);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, TAU);
    ctx.fill();
  });

  // Cañones laterales del TRIPLE.
  const mounts = fxVisible(fx.triple, now) ? getWingMounts(design.tips) : null;
  if (mounts) {
    for (let i = 0; i < 2; i++) {
      const mx = mounts[i * 2] * r;
      const my = mounts[i * 2 + 1] * r;
      if (glow) drawGlow(ctx, mx, my, 10 + Math.sin(t * 8 + i) * 2, TRIPLE_COLOR, 0.75);
      ctx.fillStyle = 'rgba(8, 10, 24, 0.9)';
      ctx.strokeStyle = TRIPLE_COLOR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mx, my - 6);
      ctx.lineTo(mx + 2.6, my - 1);
      ctx.lineTo(mx + 2.6, my + 4);
      ctx.lineTo(mx - 2.6, my + 4);
      ctx.lineTo(mx - 2.6, my - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx, my - 1, 1.1, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();

  // Destello del cañón.
  const sinceShot = now - p.lastFireTime;
  if (sinceShot < 50) {
    const k = 1 - sinceShot / 50;
    if (glow) drawGlow(ctx, 0, -r - 3, 12 * k + 4, p.color, 0.8 * k);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * k})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -r - 3 - 7 * k);
    ctx.lineTo(0, -r + 1);
    ctx.moveTo(-4 * k, -r - 3);
    ctx.lineTo(4 * k, -r - 3);
    ctx.stroke();
    if (mounts) {
      for (let i = 0; i < 2; i++) {
        const mx = mounts[i * 2] * r;
        const my = mounts[i * 2 + 1] * r - 7;
        if (glow) drawGlow(ctx, mx, my, 9 * k + 3, TRIPLE_COLOR, 0.8 * k);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * k})`;
        ctx.beginPath();
        ctx.arc(mx, my, 1.5 + 1.5 * k, 0, TAU);
        ctx.fill();
      }
    }
  }

  if (fx.life) drawLifeRing(ctx, r, t, glow);
  if (fxVisible(fx.shield, now)) drawShield(ctx, r, t);
  ctx.restore();
}

/** Vida extra activa: aro rojo fino que late. */
function drawLifeRing(ctx: CanvasRenderingContext2D, r: number, t: number, glow: boolean): void {
  const col = '#ef4444';
  const beat = Math.max(0, Math.sin(t * 6)) ** 4;
  const R = r + 6 + beat * 2;
  if (glow) drawGlow(ctx, 0, 0, R * 1.3, col, 0.12 + beat * 0.2);
  ctx.strokeStyle = withAlpha(col, 0.45 + beat * 0.45);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.stroke();
}

function drawShield(ctx: CanvasRenderingContext2D, r: number, t: number): void {
  const R = r + 11;
  const col = '#34d399';
  const fill = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
  fill.addColorStop(0, withAlpha(col, 0));
  fill.addColorStop(1, withAlpha(col, 0.28));
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(col, 0.9);
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  ctx.lineDashOffset = -t * 40;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = withAlpha(col, 0.35);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, R, t * 2, t * 2 + 1.2);
  ctx.stroke();
}

// ---------------- Preview (menús y leaderboard) ----------------

const previewCache = new Map<string, string>();

/**
 * Miniatura de la nave renderizada con el mismo dibujo del juego (llamas fijas).
 * Devuelve un <img> con data URL, cacheado por diseño y color.
 */
export function getDesignPreview(designId: string, color: string): string {
  const id = PLAYER_DESIGNS[designId] ? designId : DEFAULT_DESIGN_ID;
  const key = `${id}|${color}`;
  let url = previewCache.get(key);
  if (!url) {
    const design = PLAYER_DESIGNS[id];
    const size = 96;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const r = 18;
    g.translate(size / 2, size / 2 - 4);
    g.scale(2.1, 2.1);
    g.globalCompositeOperation = 'lighter';
    design.engines.forEach(([ex, ey]) => {
      const x = ex * r;
      const y = ey * r;
      const w = r * (design.engines.length > 1 ? 0.2 : 0.28);
      const len = r * 0.8;
      const grad = g.createLinearGradient(0, y, 0, y + len);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.25, withAlpha(color, 0.85));
      grad.addColorStop(1, withAlpha(color, 0));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x - w, y);
      g.quadraticCurveTo(x - w * 0.6, y + len * 0.55, x, y + len);
      g.quadraticCurveTo(x + w * 0.6, y + len * 0.55, x + w, y);
      g.closePath();
      g.fill();
    });
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = color;
    g.lineWidth = 2;
    design.draw(g, r);
    url = c.toDataURL('image/png');
    previewCache.set(key, url);
  }
  return `<img class="ship-preview" src="${url}" alt="">`;
}

// ---------------- Disparos ----------------

interface BoltSprite {
  canvas: HTMLCanvasElement;
  /** Punto del sprite que coincide con la posición de la bala. */
  anchorY: number;
}

const boltCache = new Map<string, BoltSprite>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function capsule(g: CanvasRenderingContext2D, cx: number, top: number, bottom: number, w: number, fill: string | CanvasGradient): void {
  const r = w / 2;
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(cx - r, top + r);
  g.arc(cx, top + r, r, Math.PI, 0);
  g.lineTo(cx + r, bottom - r);
  g.arc(cx, bottom - r, r, 0, Math.PI);
  g.closePath();
  g.fill();
}

function halo(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, withAlpha(color, alpha));
  grad.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Estela vertical que se desvanece hacia la cola. */
function streak(g: CanvasRenderingContext2D, cx: number, top: number, bottom: number, w: number, color: string, alpha: number): void {
  const grad = g.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, withAlpha(color, alpha));
  grad.addColorStop(1, withAlpha(color, 0));
  capsule(g, cx, top, bottom, w, grad);
}

function getBolt(style: string, color: string, small: boolean): BoltSprite {
  const key = `${style}|${color}|${small ? 's' : 'n'}`;
  const cached = boltCache.get(key);
  if (cached) return cached;
  const s = small ? 0.8 : 1;
  let sprite: BoltSprite;

  switch (style) {
    case 'elongated': {
      const [c, g] = makeCanvas(18, Math.round(58 * s));
      const h = c.height;
      halo(g, 9, 10, 9, color, 0.55);
      streak(g, 9, 6, h - 2, 9, color, 0.55);
      capsule(g, 9, 5, h * 0.55, 4, '#ffffff');
      sprite = { canvas: c, anchorY: 10 };
      break;
    }
    case 'dual': {
      const [c, g] = makeCanvas(28, Math.round(40 * s));
      const h = c.height;
      for (const dx of [-5, 5]) {
        streak(g, 14 + dx, 6, h - 2, 6, color, 0.6);
        capsule(g, 14 + dx, 6, 20, 2.6, '#ffffff');
      }
      halo(g, 14, 10, 13, color, 0.35);
      sprite = { canvas: c, anchorY: 10 };
      break;
    }
    case 'beam': {
      const [c, g] = makeCanvas(16, Math.round(76 * s));
      const h = c.height;
      streak(g, 8, 2, h, 12, color, 0.4);
      streak(g, 8, 2, h, 3, '#ffffff', 1);
      halo(g, 8, 6, 8, '#ffffff', 0.9);
      sprite = { canvas: c, anchorY: 6 };
      break;
    }
    case 'plasma': {
      const [c, g] = makeCanvas(40, Math.round(54 * s));
      const h = c.height;
      streak(g, 20, 20, h, 12, color, 0.45);
      halo(g, 20, 20, 19, color, 0.75);
      halo(g, 20, 20, 9, '#ffffff', 0.9);
      sprite = { canvas: c, anchorY: 20 };
      break;
    }
    case 'glow':
    case 'spark':
    case 'vortex':
    default: {
      const big = style === 'glow';
      const [c, g] = makeCanvas(30, Math.round((big ? 48 : 40) * s));
      const h = c.height;
      streak(g, 15, 14, h, big ? 8 : 6, color, 0.45);
      halo(g, 15, 14, big ? 14 : 11, color, 0.7);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(15, 14, big ? 4 : 3, 0, TAU);
      g.fill();
      sprite = { canvas: c, anchorY: 14 };
      break;
    }
  }
  boltCache.set(key, sprite);
  return sprite;
}

export function drawPlayerBullets(ctx: CanvasRenderingContext2D, bullets: PlayerBullet[], style: string, color: string): void {
  if (bullets.length === 0) return;
  const t = Date.now() / 1000;
  const glow = glowEnabled();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const b of bullets) {
    const sprite = getBolt(style, color, b.radius < 8);
    const angle = Math.atan2(b.vy, b.vx) + Math.PI / 2;
    const c = sprite.canvas;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (angle !== 0) ctx.rotate(angle);

    if (b.triple) {
      // Halo y estela cian del power-up debajo del disparo del jugador.
      if (glow) drawGlow(ctx, 0, 0, 14, TRIPLE_COLOR, 0.65);
      ctx.fillStyle = withAlpha(TRIPLE_COLOR, 0.35);
      ctx.fillRect(-1.5, 2, 3, 22);
    }

    if (style === 'plasma') {
      const pulse = 1 + Math.sin(t * 22 + b.x * 0.05) * 0.12;
      ctx.scale(pulse, pulse);
    }
    ctx.drawImage(c, -c.width / 2, -sprite.anchorY);

    if (style === 'spark') {
      // Chispas que orbitan el núcleo.
      ctx.fillStyle = color;
      for (let s = 0; s < 4; s++) {
        const a = t * 14 + (s / 4) * TAU + b.y * 0.02;
        const d = 7 + Math.sin(t * 30 + s) * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5, 0, TAU);
        ctx.fill();
      }
    } else if (style === 'vortex') {
      // Anillo que gira con tres orbes.
      const a0 = t * 9 + b.y * 0.03;
      ctx.strokeStyle = withAlpha(color, 0.75);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8, a0, a0 + Math.PI * 1.4);
      ctx.stroke();
      ctx.fillStyle = color;
      for (let s = 0; s < 3; s++) {
        const a = -a0 * 1.3 + (s / 3) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 1.9, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
