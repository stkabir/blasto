// =====================================================
// Boss rendering (vector / neon 2D).
// Layers per boss: glow → hull → details → animated parts
// → hit flash → telegraph (charge glow + aim lines).
// Glows use cached radial sprites with additive blending
// and are skipped on the low quality tier.
// =====================================================
import type { Boss, SerpentPart } from './boss.js';
import { SERPENT } from './boss.js';
import { getQualitySettings } from '../core/quality.js';
import { drawGlow, withAlpha } from '../systems/glow.js';

const TAU = Math.PI * 2;

// ---------- cached sprites ----------

const bulletCache = new Map<string, HTMLCanvasElement>();

/** Boss bullet: soft halo + bright core, drawn once per color. */
function getBulletSprite(color: string): HTMLCanvasElement {
  let c = bulletCache.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d')!;
  const halo = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  halo.addColorStop(0, withAlpha(color, 0.9));
  halo.addColorStop(0.4, withAlpha(color, 0.35));
  halo.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, 48, 48);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(24, 24, 5, 0, TAU);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.stroke();
  bulletCache.set(color, c);
  return c;
}

function flashOver(ctx: CanvasRenderingContext2D, path: Path2D, b: Boss): void {
  if (b.hitFlash <= 0) return;
  ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * (b.hitFlash / 70)})`;
  ctx.fill(path);
}

const BOSS_PALETTE = {
  horizontal: { main: '#ef4444', accent: '#fbbf24', bullet: '#f87171' },
  pattern: { main: '#a855f7', accent: '#22d3ee', bullet: '#c084fc' },
  asteroid_spawner: { main: '#f97316', accent: '#fde047', bullet: '#fb923c' },
  serpent: { main: '#10b981', accent: '#facc15', bullet: '#34d399' },
} as const;

// ---------- public API ----------

export function drawBoss(ctx: CanvasRenderingContext2D, b: Boss): void {
  const glow = getQualitySettings().bulletShadows;
  if (b.type === 'serpent') {
    // La serpiente se dibuja en coordenadas de pantalla (sus partes no giran alrededor de un centro).
    drawSerpent(ctx, b, glow);
    drawTelegraph(ctx, b, glow);
    return;
  }
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;

  ctx.save();
  ctx.translate(cx, cy);
  switch (b.type) {
    case 'horizontal': drawSaucer(ctx, b, glow); break;
    case 'pattern': drawAssault(ctx, b, glow); break;
    case 'asteroid_spawner': drawMother(ctx, b, glow); break;
  }
  ctx.restore();

  drawTelegraph(ctx, b, glow);
}

export function drawBossBullets(ctx: CanvasRenderingContext2D, b: Boss): void {
  const sprite = getBulletSprite(BOSS_PALETTE[b.type].bullet);
  for (const bullet of b.bullets) {
    const s = bullet.radius * 4.2;
    ctx.drawImage(sprite, bullet.x - s / 2, bullet.y - s / 2, s, s);
  }
}

// ---------- telegraph ----------

const TELEGRAPH_START = 0.68;

function drawTelegraph(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  if (b.type === 'asteroid_spawner') return; // handled inside drawMother (core pulse)
  const charge = b.chargeProgress;
  if (charge < TELEGRAPH_START) return;
  const k = Math.min(1, (charge - TELEGRAPH_START) / (1 - TELEGRAPH_START));
  const angles = b.getVolleyAngles();
  if (angles.length === 0) return;
  const pal = BOSS_PALETTE[b.type];
  const m = b.getMuzzle();

  if (glow) drawGlow(ctx, m.x, m.y, 10 + 22 * k, pal.bullet, 0.5 + 0.5 * k);
  ctx.fillStyle = withAlpha('#ffffff', 0.4 + 0.6 * k);
  ctx.beginPath();
  ctx.arc(m.x, m.y, 2 + 3 * k, 0, TAU);
  ctx.fill();
}

// ---------- Jefe Alien: platillo ----------

function drawSaucer(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.horizontal;
  const w = b.width;
  const h = b.height;
  const rx = w * 0.62;
  const ry = h * 0.2;
  const hullY = h * 0.1;

  if (glow) drawGlow(ctx, 0, hullY, w * 0.95, pal.main, 0.22 + (b.phase2 ? 0.12 * Math.sin(b.anim * 8) : 0));

  // Emisor inferior (pulsa).
  const beam = 0.35 + 0.25 * Math.sin(b.anim * 6);
  const beamGrad = ctx.createLinearGradient(0, hullY, 0, hullY + h * 0.55);
  beamGrad.addColorStop(0, withAlpha(pal.main, beam));
  beamGrad.addColorStop(1, withAlpha(pal.main, 0));
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, hullY + ry * 0.6);
  ctx.lineTo(w * 0.12, hullY + ry * 0.6);
  ctx.lineTo(w * 0.22, hullY + h * 0.55);
  ctx.lineTo(-w * 0.22, hullY + h * 0.55);
  ctx.closePath();
  ctx.fill();

  // Casco.
  const hull = new Path2D();
  hull.ellipse(0, hullY, rx, ry, 0, 0, TAU);
  const hullGrad = ctx.createLinearGradient(0, hullY - ry, 0, hullY + ry);
  hullGrad.addColorStop(0, '#3b1d2a');
  hullGrad.addColorStop(0.5, '#1a1020');
  hullGrad.addColorStop(1, '#0b0710');
  ctx.fillStyle = hullGrad;
  ctx.fill(hull);
  ctx.strokeStyle = pal.main;
  ctx.lineWidth = 2;
  ctx.stroke(hull);

  // Anillo superior.
  ctx.fillStyle = '#1c1a2e';
  ctx.strokeStyle = withAlpha(pal.main, 0.55);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, hullY - ry * 0.55, rx * 0.68, ry * 0.6, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Cúpula de cristal.
  const domeY = hullY - ry * 0.7;
  const dome = new Path2D();
  dome.ellipse(0, domeY, w * 0.26, h * 0.34, 0, Math.PI, TAU);
  dome.closePath();
  const domeGrad = ctx.createRadialGradient(-w * 0.08, domeY - h * 0.2, 2, 0, domeY, w * 0.3);
  domeGrad.addColorStop(0, 'rgba(191, 219, 254, 0.55)');
  domeGrad.addColorStop(0.6, 'rgba(59, 130, 246, 0.18)');
  domeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.85)');
  ctx.fillStyle = domeGrad;
  ctx.fill(dome);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke(dome);

  // Ojo que sigue al jugador.
  const eyeY = domeY - h * 0.13;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const ax = b.aimX - cx;
  const ay = b.aimY - cy;
  const al = Math.hypot(ax, ay) || 1;
  if (glow) drawGlow(ctx, 0, eyeY, 16, pal.main, 0.8);
  ctx.fillStyle = '#fee2e2';
  ctx.beginPath();
  ctx.ellipse(0, eyeY, 7, 5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = pal.main;
  ctx.beginPath();
  ctx.arc((ax / al) * 2.5, eyeY + (ay / al) * 1.5, 3, 0, TAU);
  ctx.fill();

  // Luces del borde que giran (solo la cara frontal brilla).
  const lights = 10;
  const speed = b.phase2 ? 5 : 2.2;
  for (let i = 0; i < lights; i++) {
    const a = b.anim * speed + (i / lights) * TAU;
    const s = Math.sin(a);
    if (s < -0.15) continue;
    const lx = Math.cos(a) * rx * 0.9;
    const ly = hullY + s * ry * 0.55;
    const col = i % 2 === 0 ? pal.main : pal.accent;
    const bright = 0.35 + 0.65 * Math.max(0, s);
    if (glow) drawGlow(ctx, lx, ly, 9, col, bright * 0.7);
    ctx.fillStyle = withAlpha(col, bright);
    ctx.beginPath();
    ctx.arc(lx, ly, 2.2, 0, TAU);
    ctx.fill();
  }

  flashOver(ctx, hull, b);
}

// ---------- Nave de Asalto ----------

function drawAssault(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.pattern;
  const w = b.width;
  const h = b.height;

  if (glow) drawGlow(ctx, 0, 0, w * 0.85, pal.main, 0.2 + (b.phase2 ? 0.15 : 0));

  // Llamas de los motores (arriba, la nave "cae" hacia el jugador).
  for (const side of [-1, 1]) {
    const ex = side * w * 0.4;
    const ey = -h * 0.42;
    const flick = 12 + Math.sin(b.anim * 32 + side) * 4 + (b.phase2 ? 6 : 0);
    const fg = ctx.createLinearGradient(ex, ey, ex, ey - flick);
    fg.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
    fg.addColorStop(0.5, withAlpha(pal.main, 0.7));
    fg.addColorStop(1, withAlpha(pal.main, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(ex - 5, ey);
    ctx.lineTo(ex + 5, ey);
    ctx.lineTo(ex, ey - flick);
    ctx.closePath();
    ctx.fill();
  }

  // Casco: alas en flecha con la nariz hacia abajo.
  const hull = new Path2D();
  hull.moveTo(0, h * 0.62);
  hull.lineTo(w * 0.16, h * 0.12);
  hull.lineTo(w * 0.52, -h * 0.05);
  hull.lineTo(w * 0.46, -h * 0.42);
  hull.lineTo(w * 0.14, -h * 0.22);
  hull.lineTo(0, -h * 0.5);
  hull.lineTo(-w * 0.14, -h * 0.22);
  hull.lineTo(-w * 0.46, -h * 0.42);
  hull.lineTo(-w * 0.52, -h * 0.05);
  hull.lineTo(-w * 0.16, h * 0.12);
  hull.closePath();
  const hg = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.6);
  hg.addColorStop(0, '#2e1f47');
  hg.addColorStop(1, '#0d0a18');
  ctx.fillStyle = hg;
  ctx.fill(hull);
  ctx.strokeStyle = b.phase2 ? '#e9d5ff' : pal.main;
  ctx.lineWidth = 2;
  ctx.stroke(hull);

  // Líneas de panel.
  ctx.strokeStyle = withAlpha(pal.main, 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -h * 0.2);
  ctx.lineTo(0, h * 0.05);
  ctx.lineTo(w * 0.46, -h * 0.2);
  ctx.moveTo(0, -h * 0.5);
  ctx.lineTo(0, h * 0.5);
  ctx.stroke();

  // Torretas laterales.
  for (const side of [-1, 1]) {
    const tx = side * w * 0.3;
    const ty = h * 0.02;
    ctx.fillStyle = '#1e1b2e';
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx, ty + 4);
    ctx.lineTo(tx + side * 2, ty + 11);
    ctx.stroke();
  }

  // Cabina.
  const pulse = 0.6 + 0.4 * Math.sin(b.anim * 4);
  if (glow) drawGlow(ctx, 0, -h * 0.02, 18, pal.accent, 0.6 * pulse + 0.2);
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.02, 5, 8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.ellipse(-1.5, -h * 0.08, 1.5, 3, 0, 0, TAU);
  ctx.fill();

  flashOver(ctx, hull, b);
}

// ---------- Asteroide Madre ----------

const CRATERS = [
  { x: -0.35, y: -0.25, r: 0.13 },
  { x: 0.3, y: -0.38, r: 0.09 },
  { x: 0.42, y: 0.22, r: 0.12 },
  { x: -0.25, y: 0.42, r: 0.1 },
];

function drawMother(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.asteroid_spawner;
  const r = b.spawnerRadius || b.config.radius || 60;
  const charge = b.chargeProgress;
  const k = charge > TELEGRAPH_START ? (charge - TELEGRAPH_START) / (1 - TELEGRAPH_START) : 0;
  const heat = 0.5 + 0.3 * Math.sin(b.anim * 2.5) + 0.5 * k + (b.phase2 ? 0.2 : 0);

  if (glow) drawGlow(ctx, 0, 0, r * 1.7, pal.main, 0.12 + 0.2 * heat);

  // Crías orbitando (detrás y delante según el ángulo).
  const drawSpawn = (front: boolean) => {
    for (let i = 0; i < 3; i++) {
      const a = b.anim * (b.phase2 ? 1.4 : 0.8) + (i / 3) * TAU;
      const isFront = Math.sin(a) > 0;
      if (isFront !== front) continue;
      const ox = Math.cos(a) * r * 1.3;
      const oy = Math.sin(a) * r * 0.45;
      const s = 7 + (isFront ? 2 : 0);
      ctx.fillStyle = isFront ? '#57534e' : '#292524';
      ctx.strokeStyle = withAlpha(pal.main, isFront ? 0.7 : 0.3);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let j = 0; j < 6; j++) {
        const aa = (j / 6) * TAU + i;
        const rr = s * (0.8 + 0.2 * Math.sin(j * 2.3 + i));
        if (j === 0) ctx.moveTo(ox + Math.cos(aa) * rr, oy + Math.sin(aa) * rr);
        else ctx.lineTo(ox + Math.cos(aa) * rr, oy + Math.sin(aa) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };
  drawSpawn(false);

  ctx.save();
  ctx.rotate(b.anim * 0.12);
  const outer = b.spawnerOuterPath!;
  const rock = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  rock.addColorStop(0, '#57534e');
  rock.addColorStop(0.6, '#292524');
  rock.addColorStop(1, '#0c0a09');
  ctx.fillStyle = rock;
  ctx.fill(outer);

  ctx.save();
  ctx.clip(outer);
  // Cráteres.
  for (const c of CRATERS) {
    ctx.fillStyle = 'rgba(12, 10, 9, 0.6)';
    ctx.beginPath();
    ctx.arc(c.x * r, c.y * r, c.r * r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168, 162, 158, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(c.x * r - 1, c.y * r - 1, c.r * r, Math.PI * 0.9, Math.PI * 1.6);
    ctx.stroke();
  }
  // Vetas de magma.
  const rays = b.spawnerRays!;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? withAlpha(pal.main, Math.min(0.85, 0.6 * heat)) : withAlpha(pal.accent, Math.min(1, 0.9 * heat));
    ctx.lineWidth = pass === 0 ? 7 : 2.5;
    for (const a of rays) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12);
      ctx.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
      ctx.lineTo(Math.cos(a + 0.35) * r * 0.85, Math.sin(a + 0.35) * r * 0.85);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(120, 113, 108, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke(outer);
  flashOver(ctx, outer, b);
  ctx.restore();

  // Núcleo: crece justo antes de soltar una cría (telegraph).
  const coreR = r * (0.2 + 0.08 * k);
  if (glow) drawGlow(ctx, 0, 0, coreR * 3, pal.accent, 0.4 + 0.6 * k);
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR);
  core.addColorStop(0, '#fffbeb');
  core.addColorStop(0.4, pal.accent);
  core.addColorStop(1, withAlpha(pal.main, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, TAU);
  ctx.fill();

  drawSpawn(true);
}

// ---------- Serpiente ----------

function partFlash(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, flash: number): void {
  if (flash <= 0) return;
  ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * (flash / 70)})`;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function drawSerpent(ctx: CanvasRenderingContext2D, b: Boss, glow: boolean): void {
  const pal = BOSS_PALETTE.serpent;
  const head = b.head;
  // Cadena de la cabeza a la cola (solo partes vivas).
  const chain: SerpentPart[] = [head, ...b.segments.filter((s) => s.alive)];
  const sr = SERPENT.segmentRadius;
  const hr = SERPENT.headRadius;

  // Conectores (de la cola hacia la cabeza).
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = chain.length - 1; i > 0; i--) {
    const a = chain[i];
    const c = chain[i - 1];
    ctx.strokeStyle = '#022c22';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(pal.main, 0.55);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  // Segmentos (de la cola hacia la cabeza para que se solapen bien).
  for (let i = chain.length - 1; i >= 1; i--) {
    const s = chain[i];
    const prev = chain[i - 1];
    const ang = Math.atan2(prev.y - s.y, prev.x - s.x);
    const damaged = s.hp / s.maxHp < 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(b.anim * 5 - i * 0.7);

    if (glow) drawGlow(ctx, s.x, s.y, sr * 2.2, pal.main, 0.18 + 0.12 * pulse);

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(ang);
    // Aletas laterales que ondulan.
    const flap = Math.sin(b.anim * 8 - i) * 3;
    ctx.fillStyle = '#064e3b';
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 1.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-4, side * sr * 0.6);
      ctx.lineTo(-sr * 0.9, side * (sr + 7 + flap));
      ctx.lineTo(sr * 0.3, side * sr * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Placa del segmento.
    const g = ctx.createRadialGradient(-sr * 0.3, -sr * 0.3, 1, 0, 0, sr);
    g.addColorStop(0, '#065f46');
    g.addColorStop(1, '#011c14');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, sr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = damaged ? withAlpha(pal.main, 0.5) : pal.main;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Cresta.
    ctx.strokeStyle = withAlpha(pal.main, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-sr * 0.6, 0);
    ctx.lineTo(sr * 0.6, 0);
    ctx.stroke();
    if (damaged) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.beginPath();
      ctx.moveTo(-sr * 0.4, -sr * 0.5);
      ctx.lineTo(0, -sr * 0.1);
      ctx.lineTo(-sr * 0.2, sr * 0.4);
      ctx.stroke();
    }
    ctx.restore();

    // Núcleo que late en ola a lo largo del cuerpo.
    if (glow) drawGlow(ctx, s.x, s.y, 9, pal.accent, 0.4 + 0.5 * pulse);
    ctx.fillStyle = withAlpha(pal.accent, 0.6 + 0.4 * pulse);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 3, 0, TAU);
    ctx.fill();
    partFlash(ctx, s.x, s.y, sr, s.flash);
  }

  // Cabeza: cuña orientada al movimiento, mandíbulas que se abren al cargar el disparo.
  const next = chain[1] ?? { x: head.x, y: head.y - 10 };
  const ang = Math.atan2(head.y - next.y, head.x - next.x);
  const charge = b.chargeProgress;
  const k = charge > TELEGRAPH_START ? (charge - TELEGRAPH_START) / (1 - TELEGRAPH_START) : 0;
  const jaw = 0.18 + 0.5 * k;

  if (glow) drawGlow(ctx, head.x, head.y, hr * 2.6, pal.main, 0.3 + (b.phase2 ? 0.2 * Math.abs(Math.sin(b.anim * 6)) : 0));

  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(ang);

  // Mandíbulas.
  ctx.strokeStyle = b.phase2 ? pal.accent : pal.main;
  ctx.fillStyle = '#022c22';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * jaw);
    ctx.beginPath();
    ctx.moveTo(hr * 0.3, side * hr * 0.35);
    ctx.lineTo(hr * 1.45, side * hr * 0.1);
    ctx.lineTo(hr * 0.9, side * hr * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Cráneo.
  const skull = new Path2D();
  skull.moveTo(hr * 1.05, 0);
  skull.lineTo(hr * 0.35, -hr * 0.85);
  skull.lineTo(-hr * 0.85, -hr * 0.7);
  skull.lineTo(-hr * 1.1, 0);
  skull.lineTo(-hr * 0.85, hr * 0.7);
  skull.lineTo(hr * 0.35, hr * 0.85);
  skull.closePath();
  const hg = ctx.createLinearGradient(-hr, 0, hr, 0);
  hg.addColorStop(0, '#011c14');
  hg.addColorStop(1, '#065f46');
  ctx.fillStyle = hg;
  ctx.fill(skull);
  ctx.strokeStyle = pal.main;
  ctx.lineWidth = 2.5;
  ctx.stroke(skull);
  // Cuernos.
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-hr * 0.6, -hr * 0.72);
  ctx.lineTo(-hr * 1.35, -hr * 1.15);
  ctx.moveTo(-hr * 0.6, hr * 0.72);
  ctx.lineTo(-hr * 1.35, hr * 1.15);
  ctx.stroke();
  ctx.restore();

  // Ojos que siguen al jugador (en coordenadas de pantalla).
  const ax = b.aimX - head.x;
  const ay = b.aimY - head.y;
  const al = Math.hypot(ax, ay) || 1;
  for (const side of [-1, 1]) {
    const ex = head.x + Math.cos(ang) * hr * 0.25 + Math.cos(ang + Math.PI / 2) * side * hr * 0.42;
    const ey = head.y + Math.sin(ang) * hr * 0.25 + Math.sin(ang + Math.PI / 2) * side * hr * 0.42;
    if (glow) drawGlow(ctx, ex, ey, 10, pal.accent, 0.8);
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(ex, ey, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.ellipse(ex + (ax / al) * 1.6, ey + (ay / al) * 1.6, 1.2, 3, ang, 0, TAU);
    ctx.fill();
  }

  partFlash(ctx, head.x, head.y, hr, head.flash);
}
