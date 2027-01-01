// =====================================================
// Recompensas del perfil: un marco para la nave y un título.
// La API guarda quién tiene cada una; aquí solo su aspecto.
// Para agregar otra: una entrada aquí y su color en styles.css
// (`.reward-<id>`).
// =====================================================
import { getDesignPreview } from '../entities/player-render.js';
import type { RewardRef } from '../core/types.js';

interface RewardLook {
  name: string;
  /** Tamaño de la serie en las numeradas: "Fundador 03/12". */
  total?: number;
  /** Interior de un SVG de 48×48; la nave ocupa el centro. */
  frame: string;
}

const REWARDS: Record<string, RewardLook> = {
  founder: {
    name: 'Fundador',
    total: 12,
    frame: '<path class="plate" d="M13 4h22l9 9v22l-9 9H13l-9-9V13z"/>'
      + '<path d="M17 4h-4l-9 9v22l9 9h4M31 4h4l9 9v22l-9 9h-4"/>'
      + '<path class="solid" d="M24 0l5 4-5 4-5-4zM24 40l5 4-5 4-5-4zM0 24l4-5v10zM48 24l-4-5v10z"/>',
  },
};

// Un id que esta versión no conoce (o heredado, como "constructor") se trata como sin recompensa.
const look = (reward?: RewardRef | null): RewardLook | null =>
  reward && Object.prototype.hasOwnProperty.call(REWARDS, reward.id) ? REWARDS[reward.id] : null;

export function rewardTitle(reward?: RewardRef | null): string {
  const r = look(reward);
  if (!r) return '';
  if (!reward!.number) return r.name;
  const n = String(Number(reward!.number)).padStart(2, '0');
  return r.total ? `${r.name} ${n}/${r.total}` : `${r.name} ${n}`;
}

export const rewardClass = (reward?: RewardRef | null): string => (look(reward) ? `reward-${reward!.id}` : '');

/** La nave con su marco, si tiene. */
export function framedShip(designId: string, color: string, reward?: RewardRef | null): string {
  const r = look(reward);
  return `<span class="ship-frame ${rewardClass(reward)}">${r ? `<svg viewBox="0 0 48 48" aria-hidden="true">${r.frame}</svg>` : ''}${getDesignPreview(designId, color)}</span>`;
}
