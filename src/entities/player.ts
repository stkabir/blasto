import { PLAYER_CONFIG, PLAYER_DESIGNS, BULLET_STYLES, DEFAULT_DESIGN_ID } from '../core/constants.js';
import type { PlayerBullet, Rocket, GameInput } from '../core/types.js';
import { getScreenWidth, getScreenHeight } from '../core/screen.js';
import type { AsteroidManager } from './asteroid.js';
import { drawShip, drawPlayerBullets } from './player-render.js';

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

    this.fireNormal();

    if (hasTripleActive) {
      this.fireTriple();
    }
  }

  fireNormal(): void {
    const b = acquireBullet();
    resetBullet(b, this.x, this.y, 0, -PLAYER_CONFIG.bulletSpeed, 8);
    this.bullets.push(b);
  }

  fireTriple(): void {
    const baseAngle = -Math.PI / 2;
    const angles = [
      baseAngle - Math.PI / 15,
      baseAngle,
      baseAngle + Math.PI / 15,
    ];
    const speed = PLAYER_CONFIG.bulletSpeed;

    for (const angle of angles) {
      const b = acquireBullet();
      resetBullet(b, this.x, this.y, Math.cos(angle) * speed, Math.sin(angle) * speed, 6);
      this.bullets.push(b);
    }
  }

  fireRocket(asteroidManager: AsteroidManager | null): Rocket | null {
    const largest = asteroidManager?.getLargestAsteroid();
    if (!largest) return null;

    return {
      x: this.x,
      y: this.y,
      target: largest,
      speed: 400,
      damage: largest.hp,
      radius: 8,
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

  draw(ctx: CanvasRenderingContext2D, hasShieldActive: boolean): void {
    // Balas debajo de la nave: salen del centro y no deben taparla.
    drawPlayerBullets(ctx, this.bullets, this.bulletStyle, this.color);
    drawShip(ctx, this, hasShieldActive, this.isInvulnerable());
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
