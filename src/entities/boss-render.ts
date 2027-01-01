// =====================================================
// Jefes: piezas 3D pre-renderizadas (casco + luces) que se
// combinan y animan aquí. FURIA sube la fuerza de las luces.
// La lógica y las zonas de impacto viven en boss.ts.
// =====================================================
import type { Boss, SerpentPart } from './boss.js';
import { SERPENT } from './boss.js';
import { drawBossPart, drawRock, drawRockShade, shotStrip, SHOT_FRAMES, SHOT_TIP } from '../core/sprites.js';
import { drawGlow, glowEnabled, withAlpha } from '../systems/glow.js';

const TAU = Math.PI * 2;

const BOSS_PALETTE = {
  horizontal: { main: '#ef4444', bullet: '#ff5a4d' },
  pattern: { main: '#a855f7', bullet: '#c46bff' },
  asteroid_spawner: { main: '#f97316', bullet: '#fb923c' },
  serpent: { main: '#10b981', bullet: '#2fe0a0' },
} as const;

/** Destello de impacto 0..1. */
const flashOf = (ms: number) => Math.max(0, Math.min(1, ms / 70)) * 0.8;

/** Fuerza de las luces: respiran en fase 1 y laten fuerte en FURIA. */
const heat = (b: Boss) => (b.phase2 ? 1.45 + 0.4 * Math.sin(b.anim * 8) : 0.85 + 0.15 * Math.sin(b.anim * 3));

export function drawBoss(ctx: CanvasRenderingContext2D, b: Boss): void {
  const glow = glowEnabled();
  ctx.save();
  if (b.type === 'serpent') {
    // La serpiente se dibuja en coordenadas de pantalla (sus partes no giran alrededor de un centro).
    drawSerpent(ctx, b, glow);
  } else {
    ctx.translate(b.x + b.width / 2, b.y + b.height / 2);
    if (b.type === 'horizontal') drawSaucer(ctx, b, glow);
    else if (b.type === 'pattern') drawAssault(ctx, b, glow);
    else drawMother(ctx, b, glow);
  }
  ctx.restore();
  drawTelegraph(ctx, b, glow);
}

export function drawBossBullets(ctx: CanvasRenderingContext2D, b: Boss): void {
  const strip = b.bullets.length > 0 ? shotStrip('enemy', BOSS_PALETTE[b.type].bullet) : null;
  if (!strip) return;
  const f = Math.floor(b.anim * 18) % SHOT_FRAMES;
  for (const bullet of b.bullets) {
    const k = bullet.radius / 6;
    ctx.drawImage(strip, f * 80, 0, 80, 80, bullet.x - 20 * k, bullet.y - SHOT_TIP * k, 40 * k, 40 * k);
  }
}

// ---------- Aviso de disparo ----------

const TELEGRAPH_START = 0.68;

/** 0..1 durante el último tramo de la carga. */
function charge(b: Boss): number {
  return Math.max(0, Math.min(1, (b.chargeProgress - TELEGRAPH_START) / (1 - TELEGRAPH_START)));
}

function drawTelegraph(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const k = charge(b);
  // El Asteroide Madre avisa con su propio núcleo.
  if (k <= 0 || b.type === 'asteroid_spawner') return;
  const pal = BOSS_PALETTE[b.type];
  const m = b.getMuzzle();
  if (glow) drawGlow(ctx, m.x, m.y, 10 + 22 * k, pal.bullet, 0.5 + 0.5 * k);
  ctx.fillStyle = withAlpha('#ffffff', 0.4 + 0.6 * k);
  ctx.beginPath();
  ctx.arc(m.x, m.y, 2 + 3 * k, 0, TAU);
  ctx.fill();
}

/** Dirección unitaria hacia el jugador desde (x, y). */
function aim(b: Boss, x: number, y: number): [number, number] {
  const dx = b.aimX - x, dy = b.aimY - y;
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}

// ---------- Jefe Alien ----------

/** Cuadros del anillo; cubren 60° por la simetría del modelo. El siguiente cuadro es el ojo. */
const RING_FRAMES = 12;

function drawSaucer(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const unit = b.width * 0.6;
  const fl = flashOf(b.hitFlash);
  const h = heat(b);
  if (glow) drawGlow(ctx, 0, 0, unit * 1.7, BOSS_PALETTE.horizontal.main, 0.16 * h);
  const turn = (b.anim * (b.phase2 ? 2.8 : 1.2)) / (Math.PI / 3);
  drawBossPart(ctx, b.type, Math.floor(turn * RING_FRAMES) % RING_FRAMES, unit, h, fl);
  // El ojo sigue al jugador.
  const [ax, ay] = aim(b, b.x + b.width / 2, b.y + b.height / 2);
  ctx.translate(ax * unit * 0.07, -unit * 0.17 + ay * unit * 0.045);
  drawBossPart(ctx, b.type, RING_FRAMES, unit, 1, fl);
}

// ---------- Nave de Asalto ----------

function drawAssault(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.pattern;
  const unit = b.width * 0.43;
  const fl = flashOf(b.hitFlash);
  // La proa sobresale un poco de la zona de impacto; se sube para que las balas salgan de ella.
  ctx.translate(0, -8);
  ctx.rotate(-b.direction * 0.05);
  if (glow) drawGlow(ctx, 0, 0, unit * 2, pal.main, 0.16 * heat(b));

  // Llamas hacia arriba: avanza de frente al jugador.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) {
    const len = unit * (0.5 + 0.12 * Math.sin(b.anim * 32 + side) + (b.phase2 ? 0.25 : 0));
    const x = side * unit * 0.5, y = -unit * 0.76, w = unit * 0.1;
    ctx.fillStyle = withAlpha(pal.main, 0.55);
    flameShape(ctx, x, y, w, len);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    flameShape(ctx, x, y, w * 0.5, len * 0.5);
    if (glow) drawGlow(ctx, x, y, unit * 0.35, pal.main, 0.7);
  }
  ctx.restore();

  drawBossPart(ctx, b.type, 0, unit, heat(b), fl);
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  for (const side of [-1, 1]) {
    const tx = side * unit * 0.82, ty = -unit * 0.08;
    const [ax, ay] = aim(b, cx + tx, cy + ty);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(Math.atan2(ay, ax) + Math.PI / 2);
    drawBossPart(ctx, b.type, 1, unit * 1.25, 1, fl);
    ctx.restore();
  }
}

function flameShape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, len: number): void {
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x - w * 0.8, y - len * 0.5, x, y - len);
  ctx.quadraticCurveTo(x + w * 0.8, y - len * 0.5, x + w, y);
  ctx.fill();
}

// ---------- Asteroide Madre ----------

function drawMother(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.asteroid_spawner;
  const r = b.config.radius ?? 80;
  const k = charge(b);
  const h = heat(b) + 0.5 * k;
  if (glow) drawGlow(ctx, 0, 0, r * 1.7, pal.main, 0.14 * h);

  // Crías en órbita, detrás y delante según el ángulo.
  const spawn = (front: boolean) => {
    for (let i = 0; i < 3; i++) {
      const a = b.anim * (b.phase2 ? 1.4 : 0.8) + (i / 3) * TAU;
      if (Math.sin(a) > 0 !== front) continue;
      ctx.save();
      ctx.translate(Math.cos(a) * r * 1.35, Math.sin(a) * r * 0.45);
      drawRock(ctx, 'MED', i, front ? 12 : 9, b.anim + i, 1, 0);
      ctx.restore();
    }
  };
  spawn(false);

  const damage = Math.min(2, Math.floor((1 - b.hp / b.maxHp) * 3));
  ctx.save();
  ctx.rotate(b.anim * 0.12);
  drawBossPart(ctx, b.type, damage, r, h, flashOf(b.hitFlash));
  ctx.restore();
  drawRockShade(ctx, r);
  // El núcleo crece justo antes de soltar una cría.
  if (glow) drawGlow(ctx, 0, 0, r * (0.5 + 0.4 * k), '#ffb347', 0.3 + 0.7 * k);

  spawn(true);
}

// ---------- Serpiente ----------

const HEAD = 0, JAW = 1, VERTEBRA = 2, VERTEBRA_HURT = 3, TAIL = 4;
/** Las piezas se ven un poco más grandes que su zona de impacto, para que se traslapen. */
const SERPENT_SCALE = 1.2;

function drawSerpent(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.serpent;
  const head = b.head;
  // Cadena de la cabeza a la cola (solo partes vivas).
  const chain: SerpentPart[] = [head, ...b.segments.filter((s) => s.alive)];
  const su = SERPENT.segmentRadius * SERPENT_SCALE;
  const hu = SERPENT.headRadius * SERPENT_SCALE;

  // De la cola hacia la cabeza para que se solapen bien.
  for (let i = chain.length - 1; i >= 1; i--) {
    const s = chain[i];
    const prev = chain[i - 1];
    const pulse = 0.5 + 0.5 * Math.sin(b.anim * 5 - i * 0.7);
    if (glow) drawGlow(ctx, s.x, s.y, su * 2, pal.main, 0.12 + 0.12 * pulse);
    const last = i === chain.length - 1;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(prev.y - s.y, prev.x - s.x) + Math.PI / 2 + Math.sin(b.anim * 8 - i) * 0.07);
    const hurt = s.hp / s.maxHp < 0.5;
    // La luz recorre el cuerpo en ola.
    drawBossPart(ctx, b.type, last ? TAIL : hurt ? VERTEBRA_HURT : VERTEBRA, su, heat(b) * (0.55 + 0.45 * pulse), flashOf(s.flash));
    ctx.restore();
  }

  const next = chain[1] ?? { x: head.x, y: head.y - 10 };
  const ang = Math.atan2(head.y - next.y, head.x - next.x) + Math.PI / 2;
  const fl = flashOf(head.flash);
  if (glow) drawGlow(ctx, head.x, head.y, hu * 2.2, pal.main, 0.2 * heat(b));
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(ang);
  // Las mandíbulas se abren al cargar el disparo.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * hu * 0.3, -hu * 0.55);
    ctx.scale(side, 1);
    ctx.rotate(0.05 + 0.55 * charge(b));
    drawBossPart(ctx, b.type, JAW, hu, 1, fl);
    ctx.restore();
  }
  drawBossPart(ctx, b.type, HEAD, hu, heat(b), fl);
  // Pupilas: rendijas que siguen al jugador.
  const [ax, ay] = aim(b, head.x, head.y);
  const lx = ax * Math.cos(-ang) - ay * Math.sin(-ang), ly = ax * Math.sin(-ang) + ay * Math.cos(-ang);
  ctx.fillStyle = '#120a02';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * hu * 0.42 + lx * hu * 0.05, -hu * 0.3 + ly * hu * 0.06, hu * 0.035, hu * 0.11, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
