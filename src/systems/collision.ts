import { PLAYER_CONFIG, LIFE_INVULNERABILITY_DURATION, BOSS_POINTS_BONUS } from '../core/constants.js';
import type { Player } from '../entities/player.js';
import { soundManager } from './audio.js';
import type { Asteroid } from '../entities/asteroid.js';
import type { AsteroidManager } from '../entities/asteroid.js';
import type { BossManager } from '../entities/boss.js';
import type { PowerUpManager, PowerUp } from '../entities/powerup.js';
import type { Rocket, PowerUpType } from '../core/types.js';
import { getScreenHeight, getScreenWidth } from '../core/screen.js';
import { SpatialGrid } from './spatial-grid.js';
import {
  addFloatingText,
  createExplosion,
  addShockwave,
  triggerShake,
  triggerFlash,
} from './effects.js';
import type { EffectsState } from './effects.js';
import { runStats } from './stats.js';

let grid: SpatialGrid | null = null;
let gridWidth = 0;
let gridHeight = 0;

function ensureGrid(width: number, height: number): SpatialGrid {
  if (!grid || gridWidth !== width || gridHeight !== height) {
    grid = new SpatialGrid(width, height, 120);
    gridWidth = width;
    gridHeight = height;
  }
  return grid;
}

function destroyAsteroid(
  asteroid: Asteroid,
  index: number,
  asteroidManager: AsteroidManager,
  powerUpManager: PowerUpManager,
  effects: EffectsState,
  scoreRef: { value: number },
): void {
  scoreRef.value += asteroid.type.hp * 3;
  powerUpManager.onAsteroidKilled();
  soundManager.play('explode');
  const shakeIntensity = asteroid.type.level <= 2 ? 4 : asteroid.type.level <= 3 ? 6 : 10;
  triggerShake(effects, shakeIntensity, 100);
  const scale = 0.7 + asteroid.type.level * 0.25;
  effects.explosions.push(createExplosion(asteroid.x, asteroid.y, asteroid.type.color, scale));
  addShockwave(effects, asteroid.x, asteroid.y, asteroid.type.color, asteroid.radius * 3.5);
  if (asteroid.type.level >= 4) {
    triggerFlash(effects, 0.18);
    effects.hitStopMs = Math.max(effects.hitStopMs, 45);
  }
  const children = asteroid.split();
  asteroidManager.remove(index);
  for (const child of children) {
    asteroidManager.asteroids.push(child);
  }
}

export function checkAllCollisions(
  player: Player,
  asteroidManager: AsteroidManager,
  bossManager: BossManager,
  powerUpManager: PowerUpManager,
  rockets: Rocket[],
  effects: EffectsState,
): number {
  let scoreIncrement = 0;
  const scoreRef = { value: 0 };

  const asteroids = asteroidManager.asteroids;
  const asteroidsLen = asteroids.length;

  // Construir grilla espacial para colisiones con asteroides.
  const g = ensureGrid(getScreenWidth(), getScreenHeight());
  g.clear();
  for (let i = 0; i < asteroidsLen; i++) {
    g.insert(asteroids[i]);
  }

  const bullets = player.bullets;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let hit = false;
    g.query(b.x, b.y, b.radius, (a) => {
      if (a.hp <= 0) return false;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rr = a.radius + b.radius;
      if (dx * dx + dy * dy < rr * rr) {
        const destroyed = a.hit(PLAYER_CONFIG.bulletDamage);
        scoreIncrement += PLAYER_CONFIG.bulletDamage;
        runStats.addDamage(PLAYER_CONFIG.bulletDamage);
        soundManager.play('hit');

        addFloatingText(effects.floatingTexts, a.x, a.y - a.radius, `+${PLAYER_CONFIG.bulletDamage}`);

        if (destroyed) {
          const idx = asteroidManager.asteroids.indexOf(a);
          if (idx > -1) {
            destroyAsteroid(a, idx, asteroidManager, powerUpManager, effects, scoreRef);
            scoreIncrement += scoreRef.value;
            scoreRef.value = 0;
          }
        }

        hit = true;
        return true;
      }
      return false;
    });
    if (hit) {
      // swap-and-pop sobre bullets (pool release ocurre en player.updateBullets,
      // aquí solo necesitamos remover de la lista activa).
      bullets[i] = bullets[bullets.length - 1];
      bullets.pop();
    }
  }

  // Balas vs boss.
  const bossHit = bossManager.checkBulletCollision(player.bullets);
  if (bossHit && bossManager.boss) {
    const destroyed = bossManager.boss.hitAt(bossHit.bullet.x, bossHit.bullet.y, PLAYER_CONFIG.bulletDamage);
    scoreIncrement += PLAYER_CONFIG.bulletDamage;
    runStats.addDamage(PLAYER_CONFIG.bulletDamage);
    soundManager.play('hit');
    if (Math.random() < 0.3) {
      effects.explosions.push(createExplosion(bossHit.bullet.x, bossHit.bullet.y, bossManager.boss.getExplosionColor(), 0.22));
    }
    addFloatingText(
      effects.floatingTexts,
      bossManager.boss.x + bossManager.boss.width / 2,
      bossManager.boss.y,
      `+${PLAYER_CONFIG.bulletDamage}`
    );
    if (destroyed) {
      scoreIncrement += BOSS_POINTS_BONUS;
      const bossType = bossManager.boss.type;
      const explosionColor = bossManager.boss.getExplosionColor();
      const shockwaveColor = bossType === 'asteroid_spawner' ? '#9ca3af' : explosionColor;
      soundManager.play('explode');
      triggerShake(effects, 12, 200);
      const bx = bossManager.boss.x + bossManager.boss.width / 2;
      const by = bossManager.boss.y + bossManager.boss.height / 2;
      effects.explosions.push(createExplosion(bx, by, explosionColor, 2.5));
      addShockwave(effects, bx, by, shockwaveColor, 240);
      addShockwave(effects, bx, by, '#fbbf24', 180);
      triggerFlash(effects, 0.5);
      bossManager.killBoss();
    }
  }

  // Balas vs powerups (pocos powerups, chequeo directo).
  const shotCrystal = powerUpManager.activateByShooting(player.bullets);
  if (shotCrystal) handlePickup(shotCrystal, player, asteroidManager, powerUpManager, rockets, effects);

  // Rockets vs asteroides (un solo objetivo por rocket; impacto letal).
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    const t = r.target;
    if (!t || t.hp <= 0) continue;
    const dx = r.x - t.x;
    const dy = r.y - t.y;
    const rr = t.radius + r.radius;
    if (dx * dx + dy * dy < rr * rr) {
      const dealt = Math.max(r.damage, t.hp);
      scoreIncrement += t.hp;
      runStats.addDamage(t.hp);
      t.hp -= dealt;
      addShockwave(effects, r.x, r.y, '#f59e0b', t.radius * 4.5);
      effects.explosions.push(createExplosion(r.x, r.y, '#f59e0b', 1.1));
      triggerShake(effects, 9, 180);
      triggerFlash(effects, 0.12);
      const idx = asteroidManager.asteroids.indexOf(t);
      if (idx > -1) {
        destroyAsteroid(t, idx, asteroidManager, powerUpManager, effects, scoreRef);
        scoreIncrement += scoreRef.value;
        scoreRef.value = 0;
      }
      rockets[i] = rockets[rockets.length - 1];
      rockets.pop();
    }
  }

  // Player vs asteroides (también usa grilla).
  let playerDied = false;
  g.query(player.x, player.y, player.radius, (a) => {
    if (a.hp <= 0) return false;
    const dx = player.x - a.x;
    const dy = player.y - a.y;
    const r = player.radius + a.radius;
    if (dx * dx + dy * dy < r * r) {
      if (powerUpManager.hasActive('shield')) return false;
      if (player.isInvulnerable()) return false;
      if (powerUpManager.hasActive('life')) {
        delete powerUpManager.activePowerUps.life;
        player.invulnerableUntil = Date.now() + LIFE_INVULNERABILITY_DURATION;
        soundManager.play('life');
        runStats.addHitTaken();
        return true;
      }
      playerDied = true;
      runStats.addHitTaken();
      return true;
    }
    return false;
  });

  if (playerDied) return -1;

  if (bossManager.checkPlayerCollision(player)) {
    if (powerUpManager.hasActive('shield')) return scoreIncrement;
    if (player.isInvulnerable()) return scoreIncrement;
    if (powerUpManager.hasActive('life')) {
      delete powerUpManager.activePowerUps.life;
      player.invulnerableUntil = Date.now() + LIFE_INVULNERABILITY_DURATION;
      soundManager.play('life');
      runStats.addHitTaken();
      return scoreIncrement;
    }
    runStats.addHitTaken();
    return -1;
  }

  const touchedCrystal = powerUpManager.checkCollision(player.x, player.y, player.radius);
  if (touchedCrystal) handlePickup(touchedCrystal, player, asteroidManager, powerUpManager, rockets, effects);

  return scoreIncrement;
}

/** Cristal recogido: se guarda en órbita si el espacio está libre; si no (o es LIFE), se aplica ya. */
function handlePickup(
  crystal: PowerUp,
  player: Player,
  asteroidManager: AsteroidManager,
  powerUpManager: PowerUpManager,
  rockets: Rocket[],
  effects: EffectsState,
): void {
  const now = powerUpManager.collect(crystal.type, crystal.x, crystal.y);
  if (now) {
    applyPowerUp(now, crystal.x, crystal.y, player, asteroidManager, powerUpManager, rockets, effects);
  } else {
    soundManager.play('menu_click');
    effects.explosions.push(createExplosion(crystal.x, crystal.y, crystal.type.color, 0.45));
  }
}

/** Activa un power-up; (x, y) = donde se rompe el cristal (efecto de esquirlas). */
export function applyPowerUp(
  type: PowerUpType,
  x: number,
  y: number,
  player: Player,
  asteroidManager: AsteroidManager,
  powerUpManager: PowerUpManager,
  rockets: Rocket[],
  effects: EffectsState,
): void {
  if (type.id === 'rocket') {
    const rocket = player.fireRocket(asteroidManager);
    if (rocket) rockets.push(rocket);
  } else {
    powerUpManager.activate(type);
  }
  soundManager.play('powerup');
  effects.explosions.push(createExplosion(x, y, type.color, 0.6));
  addShockwave(effects, player.x, player.y, type.color, player.radius * 4);
}

const ROCKET_MAX_SPEED = 560;
const ROCKET_ACCEL = 900;
const ROCKET_TRAIL_MAX = 26;

/** Vuelo teledirigido: acelera y gira con límite (más agresivo con la edad). El impacto se resuelve en checkAllCollisions. */
export function updateRockets(rockets: Rocket[], dt: number, frozen: boolean, canvasWidth: number, canvasHeight: number, asteroidManager: AsteroidManager | null): void {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.age += dt;

    // Estela (en tiempo de juego).
    for (let j = r.trail.length - 1; j >= 0; j--) {
      r.trail[j].life -= dt * 2.4;
      if (r.trail[j].life <= 0) r.trail.splice(j, 1);
    }
    r.trailTimer -= dt;
    if (r.trailTimer <= 0) {
      r.trailTimer = 0.016;
      const len = Math.hypot(r.vx, r.vy) || 1;
      const tail = r.radius * 1.4;
      if (r.trail.length >= ROCKET_TRAIL_MAX) r.trail.shift();
      r.trail.push({ x: r.x - (r.vx / len) * tail, y: r.y - (r.vy / len) * tail, life: 1 });
    }

    // Objetivo perdido (destruido o fuera del manager): buscar otro.
    const t0 = r.target;
    if (!t0 || t0.hp <= 0 || !asteroidManager || asteroidManager.asteroids.indexOf(t0) === -1) {
      r.target = asteroidManager?.getLargestAsteroid() ?? null;
      if (r.target) r.damage = r.target.hp;
    }

    r.speed = Math.min(ROCKET_MAX_SPEED, r.speed + ROCKET_ACCEL * dt);
    let heading = Math.atan2(r.vy, r.vx);
    const t = r.target;
    if (t) {
      const desired = Math.atan2(t.y - r.y, t.x - r.x);
      let diff = desired - heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const maxTurn = (4 + r.age * 10) * dt;
      heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
    }
    const speedMod = frozen ? 0.5 : 1;
    r.vx = Math.cos(heading) * r.speed;
    r.vy = Math.sin(heading) * r.speed;
    r.x += r.vx * speedMod * dt;
    r.y += r.vy * speedMod * dt;

    if (r.y > canvasHeight + 40 || r.y < -80 || r.x < -80 || r.x > canvasWidth + 80) {
      rockets[i] = rockets[rockets.length - 1];
      rockets.pop();
    }
  }
}
