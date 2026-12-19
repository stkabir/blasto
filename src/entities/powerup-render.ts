// =====================================================
// Power-up rendering (vector/neón).
// - Cristales facetados por tipo (pickup que cae y cristal
//   guardado orbitando la nave).
// - Misil teledirigido con llama y estela.
// - Escarcha del Freeze (asteroides + viñeta de pantalla).
// =====================================================
import { POWERUP_HP } from '../core/constants.js';
import type { PowerUpType, Rocket } from '../core/types.js';
import { drawGlow, glowEnabled, getGlowSprite, withAlpha } from '../systems/glow.js';

const TAU = Math.PI * 2;

export const FREEZE_ICE = '#bae6fd';

// ---------------- Cristales ----------------

export type Pt = [number, number];

interface Gem {
  outer: Pt[];
  inner: Pt[];
}

/** Gema a partir del contorno: la "mesa" interior es el contorno escalado hacia (cx, cy). */
function gem(outer: Pt[], innerScale: number, cx = 0, cy = 0): Gem {
  return {
    outer,
    inner: outer.map(([x, y]) => [cx + (x - cx) * innerScale, cy + (y - cy) * innerScale] as Pt),
  };
}

function ring(n: number, rx: number, ry: number, rot = -Math.PI / 2): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return pts;
}

function star(n: number, r0: number, r1: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i / (n * 2)) * TAU;
    const r = i % 2 === 0 ? r0 : r1;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

const SHARD: Pt[] = [[0, -1.25], [0.36, -0.35], [0.26, 0.85], [0, 1.0], [-0.26, 0.85], [-0.36, -0.35]];

interface GemPart { gem: Gem; dx: number; dy: number; rot: number; k: number }

/** Forma por tipo (una o varias gemas con desplazamiento, giro y escala). */
const CRYSTALS: Record<string, GemPart[]> = {
  shield: [{ gem: gem(ring(6, 1.0, 0.86, 0), 0.5), dx: 0, dy: 0, rot: 0, k: 1 }],
  freeze: [{ gem: gem(star(6, 1.12, 0.52), 0.32), dx: 0, dy: 0, rot: 0, k: 1 }],
  rocket: [{ gem: gem(SHARD, 0.35, 0, -0.1), dx: 0, dy: 0, rot: 0.35, k: 1.05 }],
  life: [{
    gem: gem([[0, -0.45], [0.35, -0.85], [0.85, -0.7], [1.0, -0.2], [0.6, 0.4], [0, 0.95], [-0.6, 0.4], [-1.0, -0.2], [-0.85, -0.7], [-0.35, -0.85]], 0.42, 0, -0.15),
    dx: 0, dy: 0.05, rot: 0, k: 1,
  }],
  triple: [
    { gem: gem(SHARD, 0.35, 0, -0.1), dx: -0.5, dy: 0.25, rot: -0.45, k: 0.68 },
    { gem: gem(SHARD, 0.35, 0, -0.1), dx: 0.5, dy: 0.25, rot: 0.45, k: 0.68 },
    { gem: gem(SHARD, 0.35, 0, -0.1), dx: 0, dy: -0.05, rot: 0, k: 0.92 },
  ],
};

function mix(hex: string, target: number, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number) => Math.round(c + (target - c) * k);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

const shadeCache = new Map<string, string[]>();
/** 5 tonos: oscuro → claro. */
function shades(color: string): string[] {
  let s = shadeCache.get(color);
  if (!s) {
    s = [mix(color, 0, 0.55), mix(color, 0, 0.28), color, mix(color, 255, 0.22), mix(color, 255, 0.55)];
    shadeCache.set(color, s);
  }
  return s;
}

/** Luz desde arriba-izquierda. */
const LIGHT = -Math.PI * 0.75;

function polyPath(ctx: CanvasRenderingContext2D, pts: Pt[], s: number): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * s, pts[0][1] * s);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * s, pts[i][1] * s);
  ctx.closePath();
}

function drawGem(ctx: CanvasRenderingContext2D, g: Gem, s: number, color: string, t: number, rot: number, shine: boolean): void {
  const sh = shades(color);
  const n = g.outer.length;
  // Facetas laterales, sombreadas según su orientación respecto a la luz.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const mx = (g.outer[i][0] + g.outer[j][0]) / 2;
    const my = (g.outer[i][1] + g.outer[j][1]) / 2;
    const d = Math.cos(Math.atan2(my, mx) + rot - LIGHT);
    const idx = Math.max(0, Math.min(4, Math.round(2 + d * 1.7)));
    ctx.fillStyle = sh[idx];
    ctx.beginPath();
    ctx.moveTo(g.outer[i][0] * s, g.outer[i][1] * s);
    ctx.lineTo(g.outer[j][0] * s, g.outer[j][1] * s);
    ctx.lineTo(g.inner[j][0] * s, g.inner[j][1] * s);
    ctx.lineTo(g.inner[i][0] * s, g.inner[i][1] * s);
    ctx.closePath();
    ctx.fill();
  }
  // Mesa central.
  polyPath(ctx, g.inner, s);
  ctx.fillStyle = sh[3];
  ctx.fill();

  // Destello que barre la gema.
  if (shine) {
    ctx.save();
    polyPath(ctx, g.outer, s);
    ctx.clip();
    const bx = (((t * 0.45) % 1) * 4 - 1.5) * s;
    const grad = ctx.createLinearGradient(bx - s * 0.5, -s, bx + s * 0.5, s);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-s * 1.5, -s * 1.5, s * 3, s * 3);
    ctx.restore();
  }

  // Aristas.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    ctx.moveTo(g.outer[i][0] * s, g.outer[i][1] * s);
    ctx.lineTo(g.inner[i][0] * s, g.inner[i][1] * s);
  }
  ctx.stroke();
  polyPath(ctx, g.outer, s);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/** Grietas por golpe recibido (determinísticas). */
function drawCracks(ctx: CanvasRenderingContext2D, s: number, hits: number): void {
  if (hits <= 0) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < hits; i++) {
    let a = (i / POWERUP_HP) * TAU + 0.4;
    ctx.moveTo(0, 0);
    for (let k = 1; k <= 3; k++) {
      a += Math.sin(i * 12.9898 + k * 78.233) * 0.5;
      const r = (k / 3) * s * 0.85;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  ctx.stroke();
}

/** Brillito de 4 puntas. */
function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  if (alpha <= 0.02) return;
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/**
 * Cristal del power-up centrado en 0,0 (contexto ya trasladado). `s` ≈ radio.
 * `hits` = golpes recibidos (grietas), `flash` 0..1 destello de impacto.
 */
export function drawCrystal(ctx: CanvasRenderingContext2D, typeId: string, color: string, s: number, t: number, rot: number, hits = 0, flash = 0): void {
  const parts = CRYSTALS[typeId] ?? CRYSTALS.shield;
  const glow = glowEnabled();
  if (glow) drawGlow(ctx, 0, 0, s * 2.6, color, 0.45 + 0.12 * Math.sin(t * 3) + flash * 0.4);

  ctx.save();
  ctx.rotate(rot);
  for (const p of parts) {
    ctx.save();
    ctx.translate(p.dx * s, p.dy * s);
    ctx.rotate(p.rot);
    drawGem(ctx, p.gem, s * p.k, color, t + p.dx, rot + p.rot, glow);
    ctx.restore();
  }
  drawCracks(ctx, s, hits);
  if (flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,255,255,${0.6 * flash})`;
    for (const p of parts) {
      ctx.save();
      ctx.translate(p.dx * s, p.dy * s);
      ctx.rotate(p.rot);
      polyPath(ctx, p.gem.outer, s * p.k);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();

  // Brillitos intermitentes.
  glint(ctx, -s * 0.55, -s * 0.6, s * 0.32, Math.max(0, Math.sin(t * 2.3)) * 0.95);
  glint(ctx, s * 0.6, s * 0.35, s * 0.22, Math.max(0, Math.sin(t * 2.3 + 2.2)) * 0.85);
}

export interface FallingCrystalView {
  x: number;
  y: number;
  radius: number;
  type: PowerUpType;
  hp: number;
  hitFlash: number;
  seed: number;
}

/** Cristal cayendo (pickup). */
export function drawFallingCrystal(ctx: CanvasRenderingContext2D, p: FallingCrystalView, t: number): void {
  const bob = Math.sin(t * 2.6 + p.seed) * 2.5;
  const scale = 1 + p.hitFlash * 0.12;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.scale(scale, scale);
  drawCrystal(ctx, p.type.id, p.type.color, p.radius * 0.95, t + p.seed, Math.sin(t * 0.8 + p.seed) * 0.25, POWERUP_HP - p.hp, p.hitFlash);
  ctx.restore();
}

/** Cristal guardado orbitando la nave, con estela de chispas (`trail`: posiciones previas, más vieja primero). */
export function drawOrbitCrystal(ctx: CanvasRenderingContext2D, type: PowerUpType, x: number, y: number, t: number, trail: Pt[], scale = 1): void {
  if (glowEnabled()) {
    for (let i = 0; i < trail.length; i++) {
      const k = (i + 1) / (trail.length + 1);
      drawGlow(ctx, trail[i][0], trail[i][1], 3 + 6 * k, type.color, 0.55 * k);
    }
  }
  const pulse = (1 + Math.sin(t * 5) * 0.08) * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  drawCrystal(ctx, type.id, type.color, 10.5, t, t * 1.2);
  ctx.restore();
}

// ---------------- Misil ----------------

const ROCKET_COLOR = '#f59e0b';
const ROCKET_HOT = '#fde68a';

export function drawRocket(ctx: CanvasRenderingContext2D, r: Rocket, t: number): void {
  const glow = glowEnabled();

  // Estela: humo gris + chispas cálidas.
  if (r.trail.length > 1) {
    const smoke = getGlowSprite('#94a3b8');
    const ember = getGlowSprite(ROCKET_COLOR);
    const prevA = ctx.globalAlpha;
    for (const p of r.trail) {
      const s = 6 + (1 - p.life) * 14;
      ctx.globalAlpha = p.life * 0.28;
      ctx.drawImage(smoke, p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of r.trail) {
      const s = 3 + p.life * 6;
      ctx.globalAlpha = p.life * 0.7;
      ctx.drawImage(ember, p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = prevA;
  }

  const L = r.radius * 1.7;
  const w = r.radius * 0.5;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(Math.atan2(r.vy, r.vx) + Math.PI / 2);

  // Llama.
  ctx.globalCompositeOperation = 'lighter';
  const flen = L * (0.9 + 0.35 * Math.sin(t * 55) + 0.15 * Math.sin(t * 23));
  const fg = ctx.createLinearGradient(0, L * 0.7, 0, L * 0.7 + flen);
  fg.addColorStop(0, 'rgba(255,255,255,0.95)');
  fg.addColorStop(0.3, withAlpha(ROCKET_HOT, 0.9));
  fg.addColorStop(1, withAlpha(ROCKET_COLOR, 0));
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-w * 0.75, L * 0.7);
  ctx.quadraticCurveTo(-w * 0.4, L * 0.7 + flen * 0.6, 0, L * 0.7 + flen);
  ctx.quadraticCurveTo(w * 0.4, L * 0.7 + flen * 0.6, w * 0.75, L * 0.7);
  ctx.closePath();
  ctx.fill();
  if (glow) {
    drawGlow(ctx, 0, L * 0.9, L * 1.4, ROCKET_COLOR, 0.8);
    drawGlow(ctx, 0, 0, L * 1.8, ROCKET_COLOR, 0.25);
  }
  ctx.globalCompositeOperation = 'source-over';

  // Aletas.
  ctx.fillStyle = ROCKET_COLOR;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w, L * 0.15);
  ctx.lineTo(-w * 2.2, L * 0.85);
  ctx.lineTo(-w, L * 0.7);
  ctx.closePath();
  ctx.moveTo(w, L * 0.15);
  ctx.lineTo(w * 2.2, L * 0.85);
  ctx.lineTo(w, L * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cuerpo.
  const bg = ctx.createLinearGradient(-w, 0, w, 0);
  bg.addColorStop(0, '#cbd5e1');
  bg.addColorStop(0.45, '#ffffff');
  bg.addColorStop(1, '#94a3b8');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(0, -L);
  ctx.quadraticCurveTo(w * 1.2, -L * 0.55, w, -L * 0.1);
  ctx.lineTo(w, L * 0.72);
  ctx.lineTo(-w, L * 0.72);
  ctx.lineTo(-w, -L * 0.1);
  ctx.quadraticCurveTo(-w * 1.2, -L * 0.55, 0, -L);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ROCKET_COLOR;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Ojiva y franja.
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(0, -L);
  ctx.quadraticCurveTo(w * 1.05, -L * 0.62, w * 0.92, -L * 0.42);
  ctx.lineTo(-w * 0.92, -L * 0.42);
  ctx.quadraticCurveTo(-w * 1.05, -L * 0.62, 0, -L);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ROCKET_COLOR;
  ctx.fillRect(-w, L * 0.25, w * 2, L * 0.14);

  // Luz parpadeante en la punta.
  if (Math.sin(t * 18) > 0) {
    if (glow) drawGlow(ctx, 0, -L, 7, '#ffffff', 0.9);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -L, 1.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------- Freeze ----------------

/** Escarcha sobre un asteroide congelado. */
export function drawFrostOnAsteroid(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rotation: number, t: number, intensity: number): void {
  if (intensity <= 0.01) return;
  const glow = glowEnabled();
  ctx.save();
  ctx.translate(x, y);
  if (glow) drawGlow(ctx, 0, 0, radius * 1.6, FREEZE_ICE, 0.35 * intensity);

  // Velo helado (tinte).
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = withAlpha('#38bdf8', 0.16 * intensity);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.95, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // Contorno escarchado + cristales.
  ctx.rotate(rotation * 0.3);
  ctx.strokeStyle = withAlpha(FREEZE_ICE, 0.75 * intensity);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([radius * 0.25, radius * 0.18]);
  ctx.lineDashOffset = t * 6;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = withAlpha('#ffffff', 0.85 * intensity);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const r0 = radius * 1.0;
    const r1 = radius * 1.25;
    ctx.moveTo(c * r0, s * r0);
    ctx.lineTo(c * r1, s * r1);
    const mx = c * radius * 1.14, my = s * radius * 1.14;
    const k = radius * 0.08;
    ctx.moveTo(mx - s * k, my + c * k);
    ctx.lineTo(mx + s * k, my - c * k);
  }
  ctx.stroke();
  ctx.restore();
}

/** Viñeta helada en los bordes de la pantalla. */
export function drawFreezeVignette(ctx: CanvasRenderingContext2D, w: number, h: number, intensity: number, t: number): void {
  if (intensity <= 0.01) return;
  const cx = w / 2, cy = h / 2;
  const outer = Math.hypot(cx, cy);
  const pulse = 1 + Math.sin(t * 2.2) * 0.04;
  const g = ctx.createRadialGradient(cx, cy, outer * 0.55, cx, cy, outer * pulse);
  g.addColorStop(0, withAlpha('#38bdf8', 0));
  g.addColorStop(0.7, withAlpha('#7dd3fc', 0.14 * intensity));
  g.addColorStop(1, withAlpha(FREEZE_ICE, 0.38 * intensity));
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
