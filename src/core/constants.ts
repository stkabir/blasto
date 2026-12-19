import type { AsteroidType, AsteroidTypeKey, PlayerDesign, BulletStyle, PowerUpType, BossTypeKey } from './types.js';

export const GAME_CONFIG = {
  targetFPS: 60,
  stepMs: 1000 / 60,
};

export const ASTEROID_TYPES: Record<AsteroidTypeKey, AsteroidType> = {
  LIGHT:  { level: 1, color: '#84cc16', hp: 10,  radius: 20, fallSpeed: 70 },
  MED:    { level: 2, color: '#15803d', hp: 20,  radius: 28, fallSpeed: 50 },
  BLUE:   { level: 3, color: '#3b82f6', hp: 35,  radius: 30, fallSpeed: 50 },
  PURPLE: { level: 4, color: '#a855f7', hp: 50,  radius: 38, fallSpeed: 40 },
  RED:    { level: 5, color: '#ef4444', hp: 100, radius: 46, fallSpeed: 30 },
};

export const SPLIT_MAP: Record<number, AsteroidTypeKey | null> = {
  1: null,
  2: 'LIGHT',
  3: 'MED',
  4: 'BLUE',
  5: 'PURPLE',
};

export const PLAYER_CONFIG = {
  speed: 350,
  radius: 18,
  fireRate: 25,
  bulletSpeed: 500,
  bulletDamage: 1,
};

export interface BossTypeConfig {
  id: BossTypeKey;
  name: string;
  hp: number;
  speed: number;
  bulletSpeed: number;
  fireInterval: number;
  width: number;
  height: number;
  radius?: number;
}

/** `hp` here is legacy/reference only: real boss HP comes from getBossHp() (systems/difficulty.ts). */
export const BOSS_TYPES: Record<BossTypeKey, BossTypeConfig> = {
  horizontal: {
    id: 'horizontal',
    name: 'Jefe Alien',
    hp: 350,
    speed: 100,
    bulletSpeed: 225,
    fireInterval: 600,
    width: 80,
    height: 60,
  },
  asteroid_spawner: {
    id: 'asteroid_spawner',
    name: 'Asteroide Madre',
    hp: 300,
    speed: 22,
    bulletSpeed: 0,
    fireInterval: 0,
    width: 160,
    height: 160,
    radius: 80,
  },
  pattern: {
    id: 'pattern',
    name: 'Nave de Asalto',
    hp: 300,
    speed: 130,
    bulletSpeed: 250,
    fireInterval: 800,
    width: 90,
    height: 50,
  },
  serpent: {
    id: 'serpent',
    name: 'Serpiente',
    hp: 400,
    speed: 110,
    bulletSpeed: 220,
    fireInterval: 900,
    width: 36,
    height: 36,
  },
};

export const BOSS_POINTS_BONUS = 5000;


export const POWERUP_TYPES: Record<string, PowerUpType> = {
  TRIPLE: { id: 'triple', name: 'Triple', duration: 10000, color: '#22d3ee', icon: '⚡' },
  ROCKET: { id: 'rocket', name: 'Rocket', duration: 0, color: '#f59e0b', icon: '🚀' },
  SHIELD: { id: 'shield', name: 'Shield', duration: 10000, color: '#34d399', icon: '🛡' },
  FREEZE: { id: 'freeze', name: 'Freeze', duration: 8000, color: '#a78bfa', icon: '❄' },
  LIFE:   { id: 'life',   name: 'Life',   duration: 0, color: '#ef4444', icon: '❤' },
};

export const POWERUP_SPAWN_KILLS = 10;
export const POWERUP_LIFE_CHANCE = 0.08;
export const POWERUP_REGULAR_CHANCE = 0.15;
export const POWERUP_HP = 7;
export const LIFE_INVULNERABILITY_DURATION = 4000;

export function formatScore(n: number): string {
  return n.toLocaleString('es');
}

export const SAVE_KEY = 'blasto_savedGame';

export const SHIP_COLORS = ['#22d3ee', '#e879f9', '#a3e635', '#818cf8', '#facc15', '#fb923c', '#f43f5e', '#cbd5e1', '#10b981', '#8b5cf6'];

// ---------- Ship rendering helpers (vector/neón) ----------
// Each design builds its hull as the current path and calls fillStrokeShip(),
// which paints: tinted metal gradient → top-left sheen (clipped) → neon rim
// (wide soft pass + crisp pass) → thin inner highlight. No shadowBlur.

function shipMix(hex: string, target: string, t: number): string {
  const a = parseInt(hex.slice(1, 7), 16);
  const b = parseInt(target.slice(1, 7), 16);
  const ch = (n: number, s: number) => (n >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return `rgb(${m(16)}, ${m(8)}, ${m(0)})`;
}

function shipAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Color base de la nave (strokeStyle lo fija Player.draw antes de dibujar). */
function shipColor(ctx: CanvasRenderingContext2D): string {
  const c = ctx.strokeStyle;
  return typeof c === 'string' && c.startsWith('#') ? c : '#22d3ee';
}

function fillStrokeShip(ctx: CanvasRenderingContext2D, fill: string): void {
  const color = shipColor(ctx);
  ctx.fillStyle = fill;
  ctx.fill();

  // Brillo especular arriba a la izquierda, recortado al casco.
  ctx.save();
  ctx.clip();
  const sheen = ctx.createRadialGradient(-6, -10, 0, -6, -10, 22);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.32)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-30, -30, 60, 60);
  ctx.restore();

  // Borde neón: pasada ancha y suave + pasada nítida.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = shipAlpha(color, 0.28);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

function cockpit(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const color = shipColor(ctx);
  // Marco.
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.15, r * 1.35, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 12, 0.85)';
  ctx.fill();
  // Cristal.
  const grad = ctx.createLinearGradient(x, y - r, x, y + r);
  grad.addColorStop(0, shipMix(color, '#ffffff', 0.55));
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, shipMix(color, '#000000', 0.6));
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.85, r * 1.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  // Reflejo.
  ctx.beginPath();
  ctx.ellipse(x - r * 0.3, y - r * 0.4, r * 0.22, r * 0.38, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fill();
}

/** Metal tintado con el color de la nave: claro arriba, casi negro en la cola. */
function bodyFill(ctx: CanvasRenderingContext2D, r: number): string {
  const color = shipColor(ctx);
  const grad = ctx.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, shipMix(color, '#0b1220', 0.42));
  grad.addColorStop(0.5, shipMix(color, '#060b14', 0.74));
  grad.addColorStop(1, '#03060b');
  return grad as unknown as string;
}

type ShipPt = [number, number];

/** Construye un polígono (en unidades de radio) como path actual. */
function shipPoly(ctx: CanvasRenderingContext2D, r: number, pts: ShipPt[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
  ctx.closePath();
}

function mirrorPts(pts: ShipPt[]): ShipPt[] {
  return pts.map(([x, y]) => [-x, y] as ShipPt).reverse();
}

/** Pieza del casco: polígono + relleno metálico + borde neón. */
function shipPart(ctx: CanvasRenderingContext2D, r: number, pts: ShipPt[]): void {
  shipPoly(ctx, r, pts);
  fillStrokeShip(ctx, bodyFill(ctx, r));
}

/** Relleno de acento semitransparente en el color de la nave. */
function shipAccent(ctx: CanvasRenderingContext2D, r: number, pts: ShipPt[], alpha: number): void {
  shipPoly(ctx, r, pts);
  ctx.save();
  ctx.fillStyle = shipColor(ctx);
  ctx.globalAlpha *= alpha;
  ctx.fill();
  ctx.restore();
}

/** Líneas de panel finas. */
function shipLines(ctx: CanvasRenderingContext2D, r: number, segs: ShipPt[][], alpha: number = 0.45): void {
  ctx.save();
  ctx.strokeStyle = shipAlpha(shipColor(ctx), alpha);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const seg of segs) seg.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
  ctx.stroke();
  ctx.restore();
}

/** Caza ligero: fuselaje fino, alas en flecha y cañones en las puntas. */
function drawInterceptor(ctx: CanvasRenderingContext2D, r: number): void {
  const wing: ShipPt[] = [[-0.12, -0.05], [-0.86, 0.38], [-0.86, 0.56], [-0.12, 0.44]];
  const cannon: ShipPt[] = [[-0.93, -0.32], [-0.83, -0.32], [-0.83, 0.52], [-0.93, 0.52]];
  shipPart(ctx, r, wing);
  shipPart(ctx, r, mirrorPts(wing));
  shipPart(ctx, r, cannon);
  shipPart(ctx, r, mirrorPts(cannon));
  shipPart(ctx, r, [[0, -1], [0.14, -0.55], [0.18, 0.2], [0.27, 0.62], [0, 0.74], [-0.27, 0.62], [-0.18, 0.2], [-0.14, -0.55]]);
  shipLines(ctx, r, [[[0, 0.05], [0, 0.6]], [[-0.7, 0.42], [-0.2, 0.18]], [[0.7, 0.42], [0.2, 0.18]]]);
  shipAccent(ctx, r, [[-0.6, 0.27], [-0.3, 0.1], [-0.3, 0.2], [-0.6, 0.38]], 0.4);
  shipAccent(ctx, r, mirrorPts([[-0.6, 0.27], [-0.3, 0.1], [-0.3, 0.2], [-0.6, 0.38]]), 0.4);
  cockpit(ctx, 0, -r * 0.27, r * 0.15);
}

/** Ala delta con derivas dobles y canards junto a la cabina. */
function drawRaptor(ctx: CanvasRenderingContext2D, r: number): void {
  shipPart(ctx, r, [[0, -1], [0.22, -0.45], [0.95, 0.48], [0.56, 0.62], [0.3, 0.5], [0, 0.64], [-0.3, 0.5], [-0.56, 0.62], [-0.95, 0.48], [-0.22, -0.45]]);
  const canard: ShipPt[] = [[-0.15, -0.5], [-0.44, -0.3], [-0.17, -0.28]];
  shipPart(ctx, r, canard);
  shipPart(ctx, r, mirrorPts(canard));
  const fin: ShipPt[] = [[-0.38, 0.02], [-0.3, 0.02], [-0.28, 0.6], [-0.42, 0.56]];
  shipAccent(ctx, r, fin, 0.55);
  shipAccent(ctx, r, mirrorPts(fin), 0.55);
  shipLines(ctx, r, [[[-0.62, 0.4], [0, -0.12], [0.62, 0.4]], [[0, -0.12], [0, 0.55]]]);
  cockpit(ctx, 0, -r * 0.4, r * 0.16);
}

/** Cañonera pesada: cuerpo blindado y dos góndolas con motor y cañón. */
function drawTitan(ctx: CanvasRenderingContext2D, r: number): void {
  const strut: ShipPt[] = [[-0.62, -0.02], [-0.3, -0.1], [-0.3, 0.22], [-0.62, 0.28]];
  shipPart(ctx, r, strut);
  shipPart(ctx, r, mirrorPts(strut));
  const barrel: ShipPt[] = [[-0.81, -0.9], [-0.69, -0.9], [-0.69, -0.45], [-0.81, -0.45]];
  shipPart(ctx, r, barrel);
  shipPart(ctx, r, mirrorPts(barrel));
  const pod: ShipPt[] = [[-0.96, -0.32], [-0.75, -0.52], [-0.55, -0.34], [-0.55, 0.6], [-0.96, 0.6]];
  shipPart(ctx, r, pod);
  shipPart(ctx, r, mirrorPts(pod));
  shipPart(ctx, r, [[0, -0.82], [0.32, -0.55], [0.38, 0.5], [0.2, 0.74], [-0.2, 0.74], [-0.38, 0.5], [-0.32, -0.55]]);
  shipLines(ctx, r, [[[-0.34, -0.18], [0.34, -0.18]], [[-0.36, 0.22], [0.36, 0.22]], [[-0.86, -0.1], [-0.65, -0.1]], [[0.86, -0.1], [0.65, -0.1]], [[-0.86, 0.3], [-0.65, 0.3]], [[0.86, 0.3], [0.65, 0.3]]]);
  shipAccent(ctx, r, [[-0.12, 0.3], [0.12, 0.3], [0.1, 0.6], [-0.1, 0.6]], 0.45);
  cockpit(ctx, 0, -r * 0.45, r * 0.14);
}

/** Alas con flecha hacia adelante, cañón central largo y cabina retrasada. */
function drawMantis(ctx: CanvasRenderingContext2D, r: number): void {
  const wing: ShipPt[] = [[-0.14, 0.22], [-0.86, -0.56], [-0.98, -0.4], [-0.42, 0.56], [-0.16, 0.56]];
  shipPart(ctx, r, wing);
  shipPart(ctx, r, mirrorPts(wing));
  shipAccent(ctx, r, [[-0.2, 0.22], [-0.82, -0.46], [-0.88, -0.38], [-0.3, 0.32]], 0.45);
  shipAccent(ctx, r, mirrorPts([[-0.2, 0.22], [-0.82, -0.46], [-0.88, -0.38], [-0.3, 0.32]]), 0.45);
  shipPart(ctx, r, [[-0.06, -1], [0.06, -1], [0.08, -0.6], [-0.08, -0.6]]);
  shipPart(ctx, r, [[0, -0.72], [0.17, -0.4], [0.21, 0.45], [0.13, 0.82], [-0.13, 0.82], [-0.21, 0.45], [-0.17, -0.4]]);
  shipLines(ctx, r, [[[0, -0.55], [0, -0.15]], [[-0.15, 0.4], [0.15, 0.4]]]);
  cockpit(ctx, 0, r * 0.05, r * 0.15);
}

function drawWing(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(-r * 0.9, r * 0.5);
  ctx.lineTo(-r * 0.5, r * 0.3);
  ctx.lineTo(0, r * 0.5);
  ctx.lineTo(r * 0.5, r * 0.3);
  ctx.lineTo(r * 0.9, r * 0.5);
  ctx.closePath();
  fillStrokeShip(ctx, bodyFill(ctx, r));
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, r * 0.4);
  ctx.lineTo(-r * 0.4, r * 0.4);
  ctx.moveTo(r * 0.7, r * 0.4);
  ctx.lineTo(r * 0.4, r * 0.4);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineWidth = 2;
  cockpit(ctx, 0, -r * 0.2, r * 0.25);
}

function drawCrescent(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI * 0.85, Math.PI * 0.85);
  ctx.arc(r * 0.35, 0, r * 0.7, Math.PI * 0.85, -Math.PI * 0.85, true);
  ctx.closePath();
  fillStrokeShip(ctx, bodyFill(ctx, r));
  ctx.restore();
  cockpit(ctx, -r * 0.2, 0, r * 0.2);
}

/** Diseño por defecto y de respaldo para ids que ya no existen. */
export const DEFAULT_DESIGN_ID = 'wing';

export const PLAYER_DESIGNS: Record<string, PlayerDesign> = {
  wing:        { id: 'wing',        name: 'Ala',         color: '#a3e635', draw: drawWing,        engines: [[-0.28, 0.42], [0.28, 0.42]], tips: [[-0.9, 0.5], [0.9, 0.5]] },
  crescent:    { id: 'crescent',    name: 'Media Luna',  color: '#cbd5e1', draw: drawCrescent,    engines: [[-0.45, 0.55]], tips: [[-0.65, -0.75], [-0.65, 0.75]] },
  interceptor: { id: 'interceptor', name: 'Interceptor', color: '#22d3ee', draw: drawInterceptor, engines: [[-0.13, 0.68], [0.13, 0.68]], tips: [[-0.88, -0.32], [0.88, -0.32]] },
  raptor:      { id: 'raptor',      name: 'Raptor',      color: '#f43f5e', draw: drawRaptor,      engines: [[-0.16, 0.6], [0.16, 0.6]], tips: [[-0.95, 0.48], [0.95, 0.48]] },
  titan:       { id: 'titan',       name: 'Titán',       color: '#f59e0b', draw: drawTitan,       engines: [[-0.75, 0.62], [0, 0.76], [0.75, 0.62]], tips: [[-0.96, 0.12], [0.96, 0.12]] },
  mantis:      { id: 'mantis',      name: 'Mantis',      color: '#e879f9', draw: drawMantis,      engines: [[0, 0.84]], tips: [[-0.92, -0.5], [0.92, -0.5]] },
};

export const GAME_VERSION = '2.0.1';

export const BULLET_STYLES: Record<string, BulletStyle> = {
  glow:      { id: 'glow',      name: 'Brillo' },
  elongated: { id: 'elongated', name: 'Alargado' },
  dual:      { id: 'dual',      name: 'Doble' },
  beam:      { id: 'beam',      name: 'Láser' },
  spark:     { id: 'spark',     name: 'Chispa' },
  vortex:    { id: 'vortex',    name: 'Vórtice' },
  plasma:    { id: 'plasma',    name: 'Plasma' },
};
