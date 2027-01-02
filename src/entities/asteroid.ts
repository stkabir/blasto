import { ASTEROID_TYPES, SPLIT_MAP } from '../core/constants.js';
import { drawFrostOnAsteroid } from './powerup-render.js';
import { ROCK_VARIANTS, drawRock } from '../core/sprites.js';
import type { AsteroidType, AsteroidTypeKey, PlayerBullet } from '../core/types.js';
import { getScreenWidth, getScreenHeight } from '../core/screen.js';
import { runStats } from '../systems/stats.js';
import { CURVE, composePhase, getPhasePauseMs, getSpawnGapMs } from '../systems/difficulty.js';

/** Los dígitos se rasterizan al doble para que se vean nítidos en pantallas densas. */
const DIGIT_SCALE = 2;
const NUMBER_FONT = 'Tektur, system-ui';
const NUMBER_FONT_WEIGHT = 700;

/** Dígito ya dibujado y su ancho: medir texto en cada cuadro es caro. */
interface DigitSprite {
  img: HTMLCanvasElement;
  advance: number;
}

/** Por tamaño de letra; hay uno por tipo de asteroide. */
const DIGIT_SPRITES = new Map<number, DigitSprite[]>();
const DIGIT_STROKE = 4;

function getDigitSprites(fontSize: number): DigitSprite[] {
  let set = DIGIT_SPRITES.get(fontSize);
  if (!set) {
    set = Array.from({ length: 10 }, (_, n) => paintDigit(String(n), fontSize, DIGIT_STROKE));
    DIGIT_SPRITES.set(fontSize, set);
  }
  return set;
}

function paintDigit(digit: string, fontSize: number, strokeWidth: number): DigitSprite {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = `${NUMBER_FONT_WEIGHT} ${fontSize}px ${NUMBER_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(digit);
  const width = Math.ceil(metrics.width + strokeWidth * 2 + 4);
  const height = Math.ceil(fontSize + strokeWidth * 2 + 4);
  c.width = width * DIGIT_SCALE;
  c.height = height * DIGIT_SCALE;
  ctx.scale(DIGIT_SCALE, DIGIT_SCALE);

  ctx.lineJoin = 'round';
  ctx.font = `${NUMBER_FONT_WEIGHT} ${fontSize}px ${NUMBER_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.strokeText(digit, width / 2, height / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(digit, width / 2, height / 2);

  return { img: c, advance: metrics.width };
}

/** Número entero positivo centrado en (x, y). */
function drawNumber(ctx: CanvasRenderingContext2D, value: number, x: number, y: number, fontSize: number): void {
  const sprites = getDigitSprites(fontSize);
  const text = String(value);
  let width = 0;
  for (let i = 0; i < text.length; i++) width += sprites[text.charCodeAt(i) - 48].advance;

  let left = x - width / 2;
  for (let i = 0; i < text.length; i++) {
    const { img, advance } = sprites[text.charCodeAt(i) - 48];
    const sw = img.width / DIGIT_SCALE;
    const sh = img.height / DIGIT_SCALE;
    ctx.drawImage(img, left + advance * 0.5 - sw * 0.5, y - sh * 0.5, sw, sh);
    left += advance;
  }
}

export class Asteroid {
  x: number;
  y: number;
  type: AsteroidType;
  radius: number;
  hp: number;
  vx: number;
  vy: number;
  createdAt: number;
  rotation: number;
  rotationSpeed: number;
  maxHp: number;
  /** ms restantes del destello al recibir un impacto. */
  hitFlash: number = 0;
  /** Última consulta de la cuadrícula de colisiones que lo revisó (SpatialGrid). */
  gridStamp: number = 0;
  private readonly key: AsteroidTypeKey;
  private readonly variant = Math.floor(Math.random() * ROCK_VARIANTS);

  constructor(x: number, y: number, type: AsteroidTypeKey, vx: number | null = null, vy: number | null = null) {
    this.x = x;
    this.y = y;
    this.key = type;
    this.type = ASTEROID_TYPES[type];
    this.radius = this.type.radius;
    this.hp = this.type.hp;

    if (vx !== null && vy !== null) {
      this.vx = vx;
      this.vy = vy;
    } else {
      const speed = this.type.fallSpeed;
      const angle = Math.random() * Math.PI * 0.2 + Math.PI * 0.4;
      this.vx = Math.cos(angle) * speed * 0.3 * (x < window.innerWidth / 2 ? 1 : -1);
      this.vy = Math.sin(angle) * speed;
    }

    this.createdAt = Date.now();
    this.rotation = 0;
    this.rotationSpeed = (Math.random() - 0.5) * 2;
    this.maxHp = this.hp;
  }

  update(dt: number, frozen: boolean): boolean {
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 1000);
    const speedMod = frozen ? 0.5 : 1;
    if (this.vy < this.type.fallSpeed && Date.now() - this.createdAt > 500) {
      this.vy = this.type.fallSpeed;
    }
    this.x += this.vx * speedMod * dt;
    this.y += this.vy * speedMod * dt;
    this.rotation += this.rotationSpeed * dt;

    const w = getScreenWidth();
    const h = getScreenHeight();
    if (this.y > h + this.radius * 2) return false;
    if (this.x < -this.radius * 2 || this.x > w + this.radius * 2) return false;
    return true;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.x, this.y);
    drawRock(ctx, this.key, this.variant, this.radius, this.rotation, this.hp / this.maxHp, this.hitFlash / 60);
    // El número no gira con la roca: siempre se lee derecho.
    drawNumber(ctx, this.hp, 0, 0, this.radius * 0.62);
    ctx.restore();
  }

  hit(damage: number): boolean {
    this.hp -= damage;
    this.hitFlash = 60;
    return this.hp <= 0;
  }

  split(): Asteroid[] {
    const nextType = SPLIT_MAP[this.type.level];
    if (!nextType) return [];

    const children: Asteroid[] = [];
    const speed = 80 + Math.random() * 60;
    const verticalSpeed = speed * (0.8 + Math.random() * 0.2);
    const horizontalSpeed = speed * 0.1;
    const upwardBoost = -80 - Math.random() * 40;

    children.push(new Asteroid(this.x, this.y, nextType, -horizontalSpeed * Math.random(), verticalSpeed + upwardBoost));
    children.push(new Asteroid(this.x, this.y, nextType, horizontalSpeed * Math.random(), verticalSpeed + upwardBoost));

    return children;
  }

  getBounds(): { x: number; y: number; width: number; height: number } {
    return { x: this.x - this.radius, y: this.y - this.radius, width: this.radius * 2, height: this.radius * 2 };
  }
}

export class AsteroidManager {
  asteroids: Asteroid[] = [];

  currentWave: number = 0;
  currentPhase: number = 0;
  private targetPhase: number = 1;
  phaseTimer: number = 0;
  waveSystemActive: boolean = false;
  warmupActive: boolean = false;
  private waitingForBoss: boolean = false;
  /** Asteroides pendientes de la fase actual; se sueltan en tiempo de juego (respeta pausa y freeze). */
  private spawnQueue: AsteroidTypeKey[] = [];
  private spawnTimer: number = 0;
  private recentLanes: number[] = [];
  /** Multiplicador de dificultad adaptativa (1 = curva base). */
  difficulty: number = 1;

  onPhaseStart: ((wave: number, phase: number) => void) | null = null;
  onWaveComplete: ((wave: number) => void) | null = null;
  onBossWave: ((wave: number) => void) | null = null;
  onWarmupComplete: (() => void) | null = null;
  onPauseStart: ((isWaveEnd: boolean, duration: number, waveBeforePause: number) => void) | null = null;

  update(dt: number, frozen: boolean): void {
    const asteroids = this.asteroids;
    for (let i = asteroids.length - 1; i >= 0; i--) {
      if (!asteroids[i].update(dt, frozen)) {
        if (asteroids[i].y > getScreenHeight()) runStats.addEscaped();
        asteroids[i] = asteroids[asteroids.length - 1];
        asteroids.pop();
      }
    }

    if (this.waitingForBoss) return;

    if (this.spawnQueue.length > 0 && !frozen) {
      this.spawnTimer -= dt * 1000;
      if (this.spawnTimer <= 0) {
        const type = this.spawnNext();
        this.spawnTimer = type ? this.nextSpawnDelay(type) : 0;
      }
    }

    if (this.warmupActive && this.asteroids.length === 0) {
      this.warmupActive = false;
      if (this.onWarmupComplete) this.onWarmupComplete();
      return;
    }

    if (!this.waveSystemActive) return;

    if (this.currentPhase === 0) {
      this.phaseTimer -= dt * 1000;
      if (this.phaseTimer <= 0) {
        this.startPhase(this.targetPhase);
      }
      return;
    }

    if (this.asteroids.length === 0 && this.spawnQueue.length === 0) {
      if (this.currentPhase < 3) {
        this.targetPhase = this.currentPhase + 1;
        const pause = getPhasePauseMs(this.currentWave);
        this.phaseTimer = pause;
        this.currentPhase = 0;
        if (this.onPauseStart) this.onPauseStart(false, pause, this.currentWave);
      } else {
        this.targetPhase = 1;
        const waveCompleted = this.currentWave;
        this.phaseTimer = CURVE.wavePauseMs;
        this.currentPhase = 0;
        this.currentWave++;
        if (this.onPauseStart) this.onPauseStart(true, CURVE.wavePauseMs, waveCompleted);
        if (this.onWaveComplete) this.onWaveComplete(this.currentWave);
      }
    }
  }

  startWaveSystem(): void {
    this.cancelPendingSpawns();
    this.currentWave = 0;
    this.currentPhase = 0;
    this.targetPhase = 1;
    this.phaseTimer = 0;
    this.waveSystemActive = true;
    this.warmupActive = false;
    this.waitingForBoss = false;
    this.startPhase(1);
  }

  jumpToWave(wave: number): void {
    this.cancelPendingSpawns();
    this.currentWave = wave;
    this.currentPhase = 0;
    this.targetPhase = 1;
    this.phaseTimer = 0;
    this.waveSystemActive = true;
    this.warmupActive = false;
    this.waitingForBoss = false;
    this.asteroids = [];
  }

  spawnInitial(): void {
    this.warmupActive = true;
    const left = new Asteroid(window.innerWidth * 0.25, -30, 'LIGHT');
    const right = new Asteroid(window.innerWidth * 0.75, -30, 'LIGHT');
    const cx = window.innerWidth / 2;
    left.vx = (cx - left.x) * 0.015;
    left.vy = 60 + Math.random() * 40;
    right.vx = (cx - right.x) * 0.015;
    right.vy = 60 + Math.random() * 40;
    this.asteroids.push(left, right);
  }

  spawnFromBoss(x: number, y: number): void {
    const a = new Asteroid(x, y, 'MED');
    a.vx = (Math.random() - 0.5) * 30;
    a.vy = 30 + Math.random() * 30;
    this.asteroids.push(a);
  }

  notifyBossDefeated(): void {
    if (!this.waitingForBoss) return;
    this.waitingForBoss = false;
    this.targetPhase = 1;
    const waveCompleted = this.currentWave;
    this.phaseTimer = CURVE.wavePauseMs;
    this.currentPhase = 0;
    this.currentWave++;
    if (this.onPauseStart) this.onPauseStart(true, CURVE.wavePauseMs, waveCompleted);
    if (this.onWaveComplete) this.onWaveComplete(this.currentWave);
  }

  private startPhase(phase: number): void {
    this.currentPhase = phase;
    if (this.currentWave === 0) {
      this.currentWave = 1;
    }

    if (phase === 3 && this.currentWave % 5 === 0) {
      this.waitingForBoss = true;
      if (this.onBossWave) this.onBossWave(this.currentWave);
      return;
    }

    const types = this.getPhaseSpawns(phase);
    this.spawnTypes(types);

    if (this.onPhaseStart) {
      this.onPhaseStart(this.currentWave, phase);
    }
  }

  private getPhaseSpawns(phase: number): AsteroidTypeKey[] {
    return composePhase(this.currentWave, phase, this.difficulty);
  }

  private spawnTypes(types: AsteroidTypeKey[]): void {
    // Mezclar tipos para que ligeros y pesados lleguen intercalados.
    const queue = types.slice();
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    this.spawnQueue = queue;
    this.spawnTimer = 0;
    this.recentLanes = [];
  }

  /** Espacio tras soltar `type`: los pesados dejan más aire detrás. ±15 % de variación. */
  private nextSpawnDelay(type: AsteroidTypeKey): number {
    return getSpawnGapMs(type, this.currentWave, this.difficulty) * (0.85 + Math.random() * 0.3);
  }

  /** Elige un carril distinto a los dos últimos para no apilar asteroides. */
  private pickLaneX(): number {
    const w = window.innerWidth;
    const margin = 40;
    const lanes = Math.max(3, Math.floor((w - margin * 2) / 90));
    const laneW = (w - margin * 2) / lanes;
    const options: number[] = [];
    for (let l = 0; l < lanes; l++) if (!this.recentLanes.includes(l)) options.push(l);
    const lane = options[Math.floor(Math.random() * options.length)];
    this.recentLanes.push(lane);
    if (this.recentLanes.length > 2) this.recentLanes.shift();
    return margin + laneW * (lane + 0.2 + Math.random() * 0.6);
  }

  private spawnNext(): AsteroidTypeKey | null {
    const type = this.spawnQueue.shift();
    if (!type || !this.waveSystemActive) return null;
    const x = this.pickLaneX();
    const y = -30 - Math.random() * 40;
    const a = new Asteroid(x, y, type);
    a.vx = (Math.random() - 0.5) * 30;
    a.vy = Math.abs(a.vy) || 50 + Math.random() * 40;
    this.asteroids.push(a);
    return type;
  }

  cancelPendingSpawns(): void {
    this.spawnQueue.length = 0;
    this.spawnTimer = 0;
  }

  get queuedCount(): number {
    return this.spawnQueue.length;
  }

  /** Debug: salta directo al jefe de la ola actual. */
  debugForceBoss(): void {
    this.cancelPendingSpawns();
    this.asteroids = [];
    if (this.currentWave === 0) this.currentWave = 1;
    this.currentPhase = 3;
    this.waveSystemActive = true;
    this.warmupActive = false;
    this.waitingForBoss = true;
    if (this.onBossWave) this.onBossWave(this.currentWave);
  }

  /** `frost` 0..1: intensidad de la escarcha del power-up FREEZE. */
  draw(ctx: CanvasRenderingContext2D, frost: number = 0): void {
    for (const a of this.asteroids) a.draw(ctx);
    if (frost > 0.01) {
      const t = Date.now() / 1000;
      for (const a of this.asteroids) drawFrostOnAsteroid(ctx, a.x, a.y, a.radius, a.rotation, t, frost);
    }
  }

  checkBulletCollision(bullets: PlayerBullet[]): { asteroid: Asteroid; bullet: PlayerBullet; index: number } | null {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      const br = b.radius;
      for (let j = this.asteroids.length - 1; j >= 0; j--) {
        const a = this.asteroids[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const r = a.radius + br;
        if (dx * dx + dy * dy < r * r) {
          bullets.splice(i, 1);
          return { asteroid: a, bullet: b, index: j };
        }
      }
    }
    return null;
  }

  remove(index: number): void {
    this.asteroids.splice(index, 1);
  }

  getLargestAsteroid(): Asteroid | null {
    let best: Asteroid | null = null;
    for (const a of this.asteroids) {
      if (!best || a.type.level > best.type.level) best = a;
    }
    return best;
  }

  clear(): void {
    this.cancelPendingSpawns();
    this.asteroids = [];
    this.currentWave = 0;
    this.currentPhase = 0;
    this.targetPhase = 1;
    this.phaseTimer = 0;
    this.waveSystemActive = false;
    this.warmupActive = false;
    this.waitingForBoss = false;
  }
}
