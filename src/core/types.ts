export interface Vec2 {
  x: number;
  y: number;
}

export interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
}

export interface AsteroidType {
  level: number;
  color: string;
  hp: number;
  radius: number;
  fallSpeed: number;
}

export interface PowerUpType {
  id: string;
  name: string;
  duration: number;
  color: string;
  icon: string;
}

export interface ActivePowerUp {
  type: PowerUpType;
  remaining: number;
  startTime?: number;
  maxDuration: number;
}

export interface PlayerDesign {
  id: string;
  name: string;
  color: string;
  /** Toberas de motor, en unidades de radio (y positivo = hacia atrás). */
  engines: [number, number][];
  /** Luces de navegación en las puntas de las alas, en unidades de radio. */
  tips: [number, number][];
}

export interface BulletStyle {
  id: string;
  name: string;
}

export interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Bala lateral del power-up TRIPLE (halo extra al dibujar). */
  triple?: boolean;
}

export interface RocketTrailPoint {
  x: number;
  y: number;
  life: number;
}

export interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  target: Asteroid | null;
  /** Velocidad actual (acelera hasta el máximo). */
  speed: number;
  damage: number;
  radius: number;
  /** Segundos desde el lanzamiento (el giro máximo crece con la edad). */
  age: number;
  trail: RocketTrailPoint[];
  trailTimer: number;
}

export interface ExplosionParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  color: string;
  rotation?: number;
  rotSpeed?: number;
  shape?: 'dot' | 'chunk' | 'spark';
  decay?: number;
}

export interface Explosion {
  particles: ExplosionParticle[];
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

export interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  size: number;
  color: string;
}

export interface SpeedLine {
  x: number;
  y: number;
  vx: number;
  alpha: number;
  length: number;
  fromRight: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  alpha: number;
  vy: number;
  life: number;
}

export interface Announcement {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  fontSize: number;
  duration: number;
  elapsed: number;
  strokeColor: string;
  strokeWidth: number;
  scale: number;
  alpha: number;
}

/** Recompensa mostrada junto a un jugador; su aspecto está en ui/rewards.ts. */
export interface RewardRef {
  id: string;
  number?: number | null;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  designId?: string;
  color?: string;
  date?: number;
  isMe?: boolean;
  /** #ID público; falta en los puntajes sin cuenta. */
  tag?: string;
  reward?: RewardRef;
  avatar?: string;
  /** La imagen que subió el jugador, ya aprobada y solo mientras la usa. */
  avatarImage?: string | null;
  card?: string;
}

export interface BossBullet {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  radius: number;
  vx?: number;
  vy?: number;
}

export type BossTypeKey = 'horizontal' | 'asteroid_spawner' | 'pattern' | 'serpent';

export interface GameInput {
  touchX: number | null;
  touchY: number | null;
  left: boolean;
  right: boolean;
  /** Pedido de un solo uso: activar el power-up guardado (doble toque / Espacio / clic derecho). */
  useStored: boolean;
}

export type GameState = 'start' | 'playing' | 'paused' | 'countdown' | 'gameover';

export type AsteroidTypeKey = 'LIGHT' | 'MED' | 'BLUE' | 'PURPLE' | 'RED';

import type { Asteroid } from '../entities/asteroid.js';
import type { Player } from '../entities/player.js';
