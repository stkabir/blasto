// =====================================================
// Avatares del perfil: la nave del jugador, un jefe o un
// cristal. Se componen con las hojas que ya carga el juego.
// Para agregar otro: una entrada aquí y su id en la API.
// =====================================================
import { CUSTOM_AVATAR } from '../core/account.js';
import { remoteItem } from '../core/catalog.js';
import { drawBossPart, drawGem, drawRockShade } from '../core/sprites.js';
import { getDesignPreview } from '../entities/player-render.js';
import { drawGlow } from '../systems/glow.js';
import { escapeHtml } from './html.js';
import type { Item } from './rewards.js';

interface AvatarLook extends Item {
  glow: string;
  /** Dibuja centrado en 0,0 dentro de un cuadro de ±64. */
  draw: (g: CanvasRenderingContext2D) => void;
}

const at = (g: CanvasRenderingContext2D, x: number, y: number, fn: () => void): void => {
  g.save();
  g.translate(x, y);
  fn();
  g.restore();
};

const SIDES = [-1, 1];

export const AVATARS: Record<string, AvatarLook> = {
  boss_alien: {
    name: 'Jefe Alien',
    quality: 2,
    glow: '#ef4444',
    draw: (g) => {
      drawBossPart(g, 'horizontal', 0, 54, 1.1, 0);
      at(g, 0, -9, () => drawBossPart(g, 'horizontal', 12, 54, 1, 0));
    },
  },
  boss_assault: {
    name: 'Nave de Asalto',
    quality: 2,
    glow: '#a855f7',
    draw: (g) => {
      drawBossPart(g, 'pattern', 0, 48, 1.1, 0);
      for (const s of SIDES) {
        at(g, s * 39, -4, () => {
          g.rotate(Math.PI);
          drawBossPart(g, 'pattern', 1, 60, 1, 0);
        });
      }
    },
  },
  boss_mother: {
    name: 'Asteroide Madre',
    quality: 2,
    glow: '#f97316',
    draw: (g) => {
      drawBossPart(g, 'asteroid_spawner', 1, 54, 1, 0);
      drawRockShade(g, 54);
    },
  },
  boss_serpent: {
    name: 'Serpiente',
    quality: 2,
    glow: '#10b981',
    draw: (g) => {
      const u = 46;
      for (const s of SIDES) {
        at(g, s * u * 0.3, u * -0.45, () => {
          g.scale(s, 1);
          g.rotate(0.3);
          drawBossPart(g, 'serpent', 1, u, 1, 0);
        });
      }
      at(g, 0, u * 0.1, () => {
        drawBossPart(g, 'serpent', 0, u, 1.1, 0);
        g.fillStyle = '#120a02';
        for (const s of SIDES) {
          g.beginPath();
          g.ellipse(s * u * 0.42, u * -0.3, u * 0.035, u * 0.11, 0, 0, Math.PI * 2);
          g.fill();
        }
      });
    },
  },
  gem_triple: { name: 'Cristal triple', quality: 1, glow: '#22d3ee', draw: (g) => drawGem(g, 'triple', 46, 0) },
  gem_shield: { name: 'Cristal escudo', quality: 1, glow: '#2fe0a0', draw: (g) => drawGem(g, 'shield', 46, 0.06) },
  gem_freeze: { name: 'Cristal de hielo', quality: 1, glow: '#a78bfa', draw: (g) => drawGem(g, 'freeze', 46, 0.06) },
};

const cache = new Map<string, string>();

/** Una imagen del panel. Si no carga, `replaceBroken` (rewards.ts) pone la nave en su lugar. */
const picture = (url: string, designId: string, color: string): string =>
  `<img class="ship-preview photo" src="${escapeHtml(url)}" data-design="${escapeHtml(designId)}" data-color="${escapeHtml(color)}" alt="">`;

/**
 * <img> del avatar. Sin avatar, o si esta versión no lo conoce, la nave del jugador. `photo` es la
 * imagen que subió, si la usa.
 */
export function avatarImage(avatar: string | null | undefined, designId: string, color: string, photo?: string | null): string {
  if (avatar === CUSTOM_AVATAR) return photo ? picture(photo, designId, color) : getDesignPreview(designId, color);
  const remote = remoteItem(avatar);
  if (remote?.slot === 'avatar') return picture(remote.image, designId, color);
  const look = avatar && Object.prototype.hasOwnProperty.call(AVATARS, avatar) ? AVATARS[avatar] : null;
  if (!look) return getDesignPreview(designId, color);
  let url = cache.get(avatar!);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.translate(64, 64);
    drawGlow(g, 0, 0, 64, look.glow, 0.4);
    look.draw(g);
    url = c.toDataURL('image/png');
    cache.set(avatar!, url);
  }
  return `<img class="ship-preview" src="${url}" alt="">`;
}
