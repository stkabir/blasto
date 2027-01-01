import { POWERUP_TYPES, POWERUP_SPAWN_KILLS, POWERUP_LIFE_CHANCE, POWERUP_REGULAR_CHANCE, POWERUP_HP, SHIP_ZOOM } from '../core/constants.js';
import type { PowerUpType, ActivePowerUp, PlayerBullet } from '../core/types.js';
import { getScreenHeight } from '../core/screen.js';
import { drawFallingCrystal, drawOrbitCrystal, type Pt } from './powerup-render.js';

type ActivePowerUpsMap = Record<string, ActivePowerUp>;

export class PowerUp {
  x: number;
  y: number;
  type: PowerUpType;
  radius: number;
  speed: number;
  angle: number;
  hp: number;
  /** 0..1, destello al recibir un disparo. */
  hitFlash: number = 0;
  /** Desfase de animación. */
  seed: number = Math.random() * 10;

  constructor(x: number, y: number, type: PowerUpType) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.radius = 20;
    this.speed = 60;
    this.angle = Math.PI / 2;
    this.hp = POWERUP_HP;
  }

  update(dt: number, frozen: boolean): void {
    const speedMod = frozen ? 0.5 : 1;
    this.y += Math.sin(this.angle) * this.speed * speedMod * dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
  }

  draw(ctx: CanvasRenderingContext2D, t: number): void {
    drawFallingCrystal(ctx, this, t);
  }
}

/** Duración del vuelo del cristal desde donde se recogió hasta la órbita. */
const ORBIT_FLIGHT_S = 0.3;
const ORBIT_SPEED = 1.8;
const ORBIT_TRAIL = 6;

export class PowerUpManager {
  powerups: PowerUp[];
  activePowerUps: ActivePowerUpsMap;
  killsSinceLastSpawn: number;
  /** Power-up guardado (orbita la nave hasta que se usa). Solo uno. */
  stored: PowerUpType | null = null;
  /** Tiempo de juego acumulado (anima órbita y cristales; se detiene en pausa). */
  time = 0;
  private flight: { x: number; y: number; elapsed: number } | null = null;
  private orbitTrail: Pt[] = [];

  constructor() {
    this.powerups = [];
    this.activePowerUps = {};
    this.killsSinceLastSpawn = 0;
  }

  update(dt: number, frozen: boolean): void {
    this.time += dt;
    if (this.flight) {
      this.flight.elapsed += dt;
      if (this.flight.elapsed >= ORBIT_FLIGHT_S) this.flight = null;
    }
    const powerups = this.powerups;
    const h = getScreenHeight();
    for (let i = powerups.length - 1; i >= 0; i--) {
      powerups[i].update(dt, frozen);
      if (powerups[i].y > h + 50) {
        powerups[i] = powerups[powerups.length - 1];
        powerups.pop();
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    for (const p of this.powerups) {
      p.draw(ctx, t);
    }
  }

  /** Posición del cristal guardado en su órbita alrededor de la nave. */
  getOrbitPos(px: number, py: number, pr: number): Pt {
    const a = this.time * ORBIT_SPEED;
    const R = pr * SHIP_ZOOM * 2.4;
    return [px + Math.cos(a) * R, py + Math.sin(a) * R * 0.85];
  }

  /** Dibuja el cristal guardado (con vuelo de entrada a la órbita). Llamar después de la nave. */
  drawStored(ctx: CanvasRenderingContext2D, px: number, py: number, pr: number): void {
    const type = this.stored;
    if (!type) {
      this.orbitTrail.length = 0;
      return;
    }
    let [x, y] = this.getOrbitPos(px, py, pr);
    let scale = 1;
    if (this.flight) {
      const k = Math.min(1, this.flight.elapsed / ORBIT_FLIGHT_S);
      const e = 1 - (1 - k) * (1 - k);
      x = this.flight.x + (x - this.flight.x) * e;
      y = this.flight.y + (y - this.flight.y) * e;
      scale = 2.1 - 1.1 * e;
    }
    drawOrbitCrystal(ctx, type, x, y, this.time, this.orbitTrail, scale);
    this.orbitTrail.push([x, y]);
    if (this.orbitTrail.length > ORBIT_TRAIL) this.orbitTrail.shift();
  }

  /**
   * Recoger un cristal. LIFE se aplica siempre al instante; si no hay nada guardado,
   * el cristal pasa a orbitar (devuelve null); si ya hay uno guardado, el nuevo se activa ya.
   */
  collect(type: PowerUpType, x: number, y: number): PowerUpType | null {
    if (type.id === 'life') return type;
    if (!this.stored) {
      this.stored = type;
      this.flight = { x, y, elapsed: 0 };
      this.orbitTrail.length = 0;
      return null;
    }
    return type;
  }

  /** Saca el cristal guardado para usarlo. */
  useStored(): PowerUpType | null {
    const t = this.stored;
    this.stored = null;
    this.flight = null;
    return t;
  }

  checkCollision(x: number, y: number, radius: number): PowerUp | null {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      const dx = x - p.x;
      const dy = y - p.y;
      const r = radius + p.radius;
      if (dx * dx + dy * dy < r * r) {
        this.powerups.splice(i, 1);
        return p;
      }
    }
    return null;
  }

  onAsteroidKilled(): void {
    this.killsSinceLastSpawn++;
    if (this.killsSinceLastSpawn >= POWERUP_SPAWN_KILLS) {
      this.killsSinceLastSpawn = 0;

      if (!this.activePowerUps.life && Math.random() < POWERUP_LIFE_CHANCE) {
        this.spawn(POWERUP_TYPES.LIFE);
        return;
      }

      if (Math.random() < POWERUP_REGULAR_CHANCE) {
        this.spawnRandom();
      }
    }
  }

  spawnRandom(): void {
    // TRIPLE 40%, resto 20% cada uno.
    const weighted: [PowerUpType, number][] = [
      [POWERUP_TYPES.TRIPLE, 0.4],
      [POWERUP_TYPES.ROCKET, 0.2],
      [POWERUP_TYPES.SHIELD, 0.2],
      [POWERUP_TYPES.FREEZE, 0.2],
    ];
    let r = Math.random();
    let type = weighted[0][0];
    for (const [t, w] of weighted) {
      if (r < w) { type = t; break; }
      r -= w;
    }
    this.spawn(type);
  }

  spawn(type: PowerUpType): void {
    const x = Math.random() * (window.innerWidth - 100) + 50;
    const y = -30;
    const powerup = new PowerUp(x, y, type);
    this.powerups.push(powerup);
  }

  activate(type: PowerUpType): void {
    if (type.id === 'life') {
      this.activePowerUps.life = { type, remaining: Infinity, maxDuration: Infinity };
      return;
    }

    if (this.activePowerUps[type.id]) {
      this.activePowerUps[type.id].remaining = type.duration;
      this.activePowerUps[type.id].maxDuration = type.duration;
    } else {
      this.activePowerUps[type.id] = {
        type: type,
        remaining: type.duration,
        startTime: Date.now(),
        maxDuration: type.duration,
      };
    }
  }

  activateByShooting(bullets: PlayerBullet[]): PowerUp | null {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      const pr = p.radius;
      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const r = b.radius + pr;
        if (dx * dx + dy * dy < r * r) {
          p.hp--;
          p.hitFlash = 1;
          bullets.splice(j, 1);
          if (p.hp <= 0) {
            this.powerups.splice(i, 1);
            return p;
          }
          break;
        }
      }
    }
    return null;
  }

  updateActive(dt: number): void {
    for (const key in this.activePowerUps) {
      if (key === 'life') continue;
      const pu = this.activePowerUps[key];
      pu.remaining -= dt * 1000;
      if (pu.remaining <= 0) {
        delete this.activePowerUps[key];
      }
    }
  }

  hasActive(typeId: string): boolean {
    return typeId in this.activePowerUps;
  }

  getRemainingTime(typeId: string): number {
    if (typeId in this.activePowerUps) {
      return Math.max(0, this.activePowerUps[typeId].remaining);
    }
    return 0;
  }

  clear(): void {
    this.powerups = [];
    this.activePowerUps = {};
    this.stored = null;
    this.flight = null;
    this.orbitTrail.length = 0;
    this.killsSinceLastSpawn = 0;
  }
}
