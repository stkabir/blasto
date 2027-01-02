import { SHIP_SPRITES } from '../assets/manifest.js';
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

/** Tamaño del modelo respecto del radio de colisión. Las toberas, puntas y efectos parten de él. */
export const SHIP_SCALE = 1.5;
/** Aumento en la partida de la nave con todo lo que lleva encima. El radio de colisión no cambia. */
export const SHIP_ZOOM = 1.3;

/** Toberas y puntas del modelo 3D, a la escala a la que se dibuja la nave. */
function design(id: string, name: string, color: string): PlayerDesign {
  const scale = (pts: [number, number][]) => pts.map(([x, y]) => [x * SHIP_SCALE, y * SHIP_SCALE] as [number, number]);
  const { engines, tips } = SHIP_SPRITES[id];
  return { id, name, color, engines: scale(engines), tips: scale(tips) };
}

/** Diseño por defecto y de respaldo para ids que ya no existen. */
export const DEFAULT_DESIGN_ID = 'wing';

export const PLAYER_DESIGNS: Record<string, PlayerDesign> = {
  wing: design('wing', 'Ala', '#a3e635'),
  crescent: design('crescent', 'Media Luna', '#cbd5e1'),
  interceptor: design('interceptor', 'Interceptor', '#22d3ee'),
  raptor: design('raptor', 'Raptor', '#f43f5e'),
  titan: design('titan', 'Titán', '#f59e0b'),
  mantis: design('mantis', 'Mantis', '#e879f9'),
};

export const GAME_VERSION = '2.2.2';

export const BULLET_STYLES: Record<string, BulletStyle> = {
  glow:      { id: 'glow',      name: 'Brillo' },
  elongated: { id: 'elongated', name: 'Alargado' },
  dual:      { id: 'dual',      name: 'Doble' },
  beam:      { id: 'beam',      name: 'Láser' },
  spark:     { id: 'spark',     name: 'Chispa' },
  vortex:    { id: 'vortex',    name: 'Vórtice' },
  plasma:    { id: 'plasma',    name: 'Plasma' },
};
