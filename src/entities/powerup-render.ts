// =====================================================
// Power-ups: cristal que cae, cristal guardado en órbita,
// misil teledirigido y escarcha del Freeze. Los cuerpos
// son sprites 3D; brillos, grietas y estelas van por código.
// =====================================================
import { POWERUP_HP } from '../core/constants.js';
import { drawGem, drawMissileSprite } from '../core/sprites.js';
import type { PowerUpType, Rocket } from '../core/types.js';
import { drawGlow, glowEnabled, getGlowSprite, withAlpha } from '../systems/glow.js';

const TAU = Math.PI * 2;

export const FREEZE_ICE = '#bae6fd';

export type Pt = [number, number];

// ---------------- Cristales ----------------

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
function drawCrystal(ctx: CanvasRenderingContext2D, typeId: string, color: string, s: number, t: number, hits = 0, flash = 0): void {
  if (glowEnabled()) drawGlow(ctx, 0, 0, s * 2.6, color, 0.5 + 0.12 * Math.sin(t * 3) + flash * 0.4);
  const turn = t * 0.42;
  drawGem(ctx, typeId, s, turn);
  if (flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= flash;
    drawGem(ctx, typeId, s, turn);
    ctx.restore();
  }
  drawCracks(ctx, s * 0.8, hits);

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
  drawCrystal(ctx, p.type.id, p.type.color, p.radius * 0.95, t + p.seed, POWERUP_HP - p.hp, p.hitFlash);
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
  drawCrystal(ctx, type.id, type.color, 11, t);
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

  drawMissileSprite(ctx, L);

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
