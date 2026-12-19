import { PLAYER_CONFIG, PLAYER_DESIGNS, BULLET_STYLES, DEFAULT_DESIGN_ID } from '../core/constants.js';
import type { PlayerBullet, Rocket, GameInput } from '../core/types.js';
import { getScreenWidth, getScreenHeight } from '../core/screen.js';
import type { AsteroidManager } from './asteroid.js';
import { drawShip, drawPlayerBullets, getWingMounts, type ShipFx } from './player-render.js';

const BULLET_POOL_CAPACITY = 80;
const bulletPool: PlayerBullet[] = [];

function createBullet(): PlayerBullet {
  return { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
}

function acquireBullet(): PlayerBullet {
  return bulletPool.pop() ?? createBullet();
}

function releaseBullet(b: PlayerBullet): void {
  if (bulletPool.length < BULLET_POOL_CAPACITY) {
    bulletPool.push(b);
  }
}

function resetBullet(b: PlayerBullet, x: number, y: number, vx: number, vy: number, radius: number): void {
  b.x = x;
  b.y = y;
  b.vx = vx;
  b.vy = vy;
  b.radius = radius;
  b.triple = false;
}

export class Player {
  x: number;
  y: number;
  radius: number;
  targetX: number;
  aimAngle: number;
  lastFireTime: number;
  bullets: PlayerBullet[];
  designId: string;
  color: string;
  bulletStyle: string;
  invulnerableUntil: number = 0;
  /** -1..1: inclinación visual según el movimiento lateral. */
  bank: number = 0;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.radius = PLAYER_CONFIG.radius;
    this.targetX = x;
    this.aimAngle = -Math.PI / 2;
    this.lastFireTime = 0;
    this.bullets = [];
    this.designId = DEFAULT_DESIGN_ID;
    this.color = PLAYER_DESIGNS[DEFAULT_DESIGN_ID].color;
    this.bulletStyle = 'dual';
  }

  setDesign(id: string): void {
    if (PLAYER_DESIGNS[id]) {
      this.designId = id;
      this.color = PLAYER_DESIGNS[id].color;
    }
  }

  setColor(color: string): void {
    this.color = color;
  }

  setBulletStyle(id: string): void {
    if (BULLET_STYLES[id]) {
      this.bulletStyle = id;
    }
  }

  isInvulnerable(): boolean {
    return Date.now() < this.invulnerableUntil;
  }

  update(dt: number, keys: GameInput, frozen: boolean, hasTripleActive: boolean): void {
    const speed = PLAYER_CONFIG.speed;
    const w = getScreenWidth();
    const prevX = this.x;

    if (keys.touchX !== null) {
      this.x = Math.max(this.radius, Math.min(w - this.radius, keys.touchX));
    } else {
      if (keys.left) {
        this.x -= speed * dt;
      }
      if (keys.right) {
        this.x += speed * dt;
      }
      this.x = Math.max(this.radius, Math.min(w - this.radius, this.x));
    }

    this.targetX = this.x;
    if (dt > 0) {
      const targetBank = Math.max(-1, Math.min(1, (this.x - prevX) / dt / speed));
      this.bank += (targetBank - this.bank) * Math.min(1, dt * 12);
    }

    this.tryFire(hasTripleActive);
    this.updateBullets(dt);
  }

  tryFire(hasTripleActive: boolean): void {
    const now = Date.now();
    if (now - this.lastFireTime < PLAYER_CONFIG.fireRate) return;
    this.lastFireTime = now;

    if (hasTripleActive) {
      this.fireTriple();
    } else {
      this.fireNormal();
    }
  }

  fireNormal(): void {
    const b = acquireBullet();
    resetBullet(b, this.x, this.y, 0, -PLAYER_CONFIG.bulletSpeed, 8);
    this.bullets.push(b);
  }

  /** Bala central + dos laterales en abanico (±12°) desde las puntas de las alas. */
  fireTriple(): void {
    this.fireNormal();
    const speed = PLAYER_CONFIG.bulletSpeed;
    const design = PLAYER_DESIGNS[this.designId] || PLAYER_DESIGNS[DEFAULT_DESIGN_ID];
    const [lx, ly, rx, ry] = getWingMounts(design.tips);
    const r = this.radius;
    const spread = (12 * Math.PI) / 180;
    for (const [mx, my, side] of [[lx, ly, -1], [rx, ry, 1]] as const) {
      const a = -Math.PI / 2 + side * spread;
      const b = acquireBullet();
      resetBullet(b, this.x + mx * r, this.y + my * r, Math.cos(a) * speed, Math.sin(a) * speed, 6);
      b.triple = true;
      this.bullets.push(b);
    }
  }

  fireRocket(asteroidManager: AsteroidManager | null): Rocket | null {
    const largest = asteroidManager?.getLargestAsteroid();
    if (!largest) return null;

    // Sale de la nariz con un empuje lateral hacia el lado del objetivo; luego curva hacia él.
    const side = largest.x < this.x ? -1 : 1;
    const a = -Math.PI / 2 + side * 0.6;
    const speed = 170;
    return {
      x: this.x,
      y: this.y - this.radius,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      target: largest,
      speed,
      damage: largest.hp,
      radius: 12,
      age: 0,
      trail: [],
      trailTimer: 0,
    };
  }

  updateBullets(dt: number): void {
    const bullets = this.bullets;
    const w = getScreenWidth();
    const h = getScreenHeight();
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y < -20 || b.y > h + 20 ||
          b.x < -20 || b.x > w + 20) {
        bullets[i] = bullets[bullets.length - 1];
        bullets.pop();
        releaseBullet(b);
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, fx?: ShipFx): void {
    // Balas debajo de la nave: salen del centro y no deben taparla.
    drawPlayerBullets(ctx, this.bullets, this.bulletStyle, this.color);
    drawShip(ctx, this, this.isInvulnerable(), fx);
  }

  reset(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.targetX = x;
    this.bullets = [];
    this.aimAngle = -Math.PI / 2;
    this.invulnerableUntil = 0;
    this.bank = 0;
  }
}
