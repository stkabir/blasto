// =====================================================
// Marcos y fondos del perfil. Un marco también da un título.
// La API guarda quién tiene cada uno; aquí solo su aspecto.
// Para agregar otro: una entrada aquí, su color o fondo en
// styles.css (`.reward-<id>`, `.card-<id>`) y su id en la API.
// Los que se agregan desde el panel llegan como imagen: core/catalog.ts.
// =====================================================
import { Capacitor } from '@capacitor/core';
import { CUSTOM_AVATAR, type Slot } from '../core/account.js';
import { panelImage, remoteItem, remoteItems } from '../core/catalog.js';
import { AVATARS, avatarImage } from './avatars.js';
import { escapeHtml } from './html.js';
import { formatScore } from '../core/constants.js';
import { shine, svgUrl } from './shine.js';
import type { RewardRef } from '../core/types.js';
import { getDesignPreview } from '../entities/player-render.js';

/** 1 normal, 2 élite, 3 legendario. */
export type Quality = 1 | 2 | 3;
export const QUALITIES = ['Normal', 'Élite', 'Legendario'];

export interface Item {
  name: string;
  quality: Quality;
  /** Puntaje que lo desbloquea. */
  points?: number;
  /** Viene de un evento: qué decirle a quien no lo tiene. */
  event?: string;
  /** Dibujo de los que vienen del panel. */
  image?: string;
}

interface FrameLook extends Item {
  /** Halo y luz que recorre el marco. Los legendarios siempre los llevan. */
  animated?: boolean;
  /** Tamaño de la serie en los numerados: "Sage 03/15". */
  total?: number;
  /** Interior de un SVG de 48×48; el avatar ocupa el centro. Los del panel usan `image`. */
  frame?: string;
}

const EVENT = 'Se consigue en un evento';

const SAGE = '<path class="plate" d="M13 4h22l9 9v22l-9 9H13l-9-9V13z"/>'
  + '<path d="M17 4h-4l-9 9v22l9 9h4M31 4h4l9 9v22l-9 9h-4"/>'
  + '<path class="thin" d="M14.5 7.5l-7 7v19l7 7M33.5 7.5l7 7v19l-7 7"/>'
  + '<path class="solid" d="M24-1l6 5-6 5-6-5zM24 39l6 5-6 5-6-5zM-1 24l5-6v12zM49 24l-5-6v12z"/>';

// El de Sage partido en dos colores, con la cuña de Stay True en lugar de los rombos.
const WING = '<g class="left"><path class="plate" d="M24 4H13l-9 9v22l9 9h11z"/><path d="M17 4h-4l-9 9v22l9 9h4"/>'
  + '<path class="thin" d="M14.5 7.5l-7 7v19l7 7"/><path class="solid" d="M17-1l7 2.6v4.8L17 9zM17 39l7 2.6v4.8L17 49zM-1 24l5-6v12z"/></g>'
  + '<g class="right"><path class="plate" d="M24 4h11l9 9v22l-9 9H24z"/><path d="M31 4h4l9 9v22l-9 9h-4"/>'
  + '<path class="thin" d="M33.5 7.5l7 7v19l-7 7"/><path class="solid" d="M31-1l-7 2.6v4.8L31 9zM31 39l-7 2.6v4.8L31 49zM49 24l-5-6v12z"/></g>';

export const FRAMES: Record<string, FrameLook> = {
  pilot: {
    name: 'Piloto',
    quality: 1,
    points: 75_000,
    frame: '<path class="plate" d="M9 4h30l5 5v30l-5 5H9l-5-5V9z"/>'
      + '<path d="M4 15V9l5-5h6M33 4h6l5 5v6M44 33v6l-5 5h-6M15 44H9l-5-5v-6"/>'
      + '<path class="solid" d="M20 3h8v2h-8zM20 43h8v2h-8z"/>',
  },
  ace: {
    name: 'As',
    quality: 2,
    points: 200_000,
    frame: '<path class="plate" d="M24 2l19 11v22L24 46 5 35V13z"/>'
      + '<path d="M30 5.5L43 13v22L24 46 5 35V13l13-7.5"/>'
      + '<path class="thin" d="M39.5 20v13L24 42 8.5 33V20"/>'
      + '<path class="solid" d="M24-3l2.2 4.7 5.1.6-3.8 3.5 1 5.1L24 8.4l-4.5 2.5 1-5.1-3.8-3.5 5.1-.6z"/>',
  },
  // Para los primeros 50 jugadores. Al jugador solo se le dice que es de un evento.
  pioneer: {
    name: 'Pionero',
    quality: 2,
    event: EVENT,
    frame: '<circle class="plate" cx="24" cy="24" r="20"/>'
      + '<path d="M30 4.9A20 20 0 0 1 43.1 18M43.1 30A20 20 0 0 1 30 43.1M18 43.1A20 20 0 0 1 4.9 30M4.9 18A20 20 0 0 1 18 4.9"/>'
      + '<path class="thin" d="M35.7 12.3l4-4M35.7 35.7l4 4M12.3 35.7l-4 4M12.3 12.3l-4-4"/>'
      // Rosa de los vientos.
      + '<path class="solid" d="M24-4l4 9-4 3-4-3zM24 52l4-9-4-3-4 3zM-4 24l9-4 3 4-3 4zM52 24l-9-4-3 4 3 4z"/>',
  },
  // Los de los testers: uno por grupo y uno con los colores de ambos.
  founder: {
    name: 'Sage',
    quality: 2,
    event: EVENT,
    animated: true,
    total: 15,
    frame: SAGE,
  },
  founder2: {
    name: 'Sage',
    quality: 2,
    event: EVENT,
    animated: true,
    total: 15,
    frame: SAGE,
  },
  wing: {
    name: 'Wing',
    quality: 2,
    event: EVENT,
    animated: true,
    total: 3,
    frame: WING,
  },
  legend: {
    name: 'Leyenda',
    quality: 3,
    points: 500_000,
    frame: '<circle class="plate" cx="24" cy="24" r="20"/>'
      + '<path d="M33 6a20 20 0 0 1 0 36M15 6a20 20 0 0 0 0 36M17 42.8a20 20 0 0 0 14 0"/>'
      + '<path class="thin" d="M37 14a16.5 16.5 0 0 1 0 20M11 14a16.5 16.5 0 0 0 0 20"/>'
      // Corona.
      + '<path class="solid" d="M15-3.5l4.8 4L24-5.5l4.2 6 4.8-4-2 11.5H17z"/>'
      // Tres plumas por lado.
      + '<path class="solid" d="M3.5 30C-1 28-4 23-4.5 17 0 19 3 22 3.6 26zM5.5 36C1 35.5-2.5 32-4 27.5 1 28.5 4 30.5 5.3 33.5zM9.5 41C5 41.5 1 39.5-1.5 36 3 36 7 37 9 39z"/>'
      + '<path class="solid" d="M44.5 30C49 28 52 23 52.5 17 48 19 45 22 44.4 26zM42.5 36C47 35.5 50.5 32 52 27.5 47 28.5 44 30.5 42.7 33.5zM38.5 41C43 41.5 47 39.5 49.5 36 45 36 41 37 39 39z"/>',
  },
};

export const CARDS: Record<string, Item> = {
  nebula: { name: 'Nebulosa', quality: 1 },
  orbit: { name: 'Órbita', quality: 2 },
  aurora: { name: 'Aurora', quality: 3, points: 300_000 },
};

// Un id que esta versión no conoce (o heredado, como "constructor") se trata como sin recompensa.
const own = <T>(list: Record<string, T>, id?: string | null): T | null =>
  id && Object.prototype.hasOwnProperty.call(list, id) ? list[id] : null;

/** Lo que falta para tenerlo; vacío si es para todos. */
export function requirement(item: Item): string {
  if (item.points) return `Llega a ${formatScore(item.points)} puntos en una partida`;
  return item.event ?? '';
}

/** La tienda solo existe en la web. Google Play prohíbe llevar de la app a un pago externo: ahí solo se menciona. */
export const HAS_STORE = !Capacitor.isNativePlatform();

const remote = (slot: Slot, id?: string | null): Item | null => {
  const item = remoteItem(id);
  return item?.slot === slot ? {
    name: item.name, quality: item.quality, image: item.image, points: item.points || undefined,
    event: item.points !== null ? undefined : HAS_STORE ? 'Está en la tienda' : 'Disponible en la tienda de nuestro sitio web',
  } : null;
};

const ITEMS: Record<Slot, Record<string, Item>> = { frame: FRAMES, avatar: AVATARS, card: CARDS };

export const findItem = (slot: Slot, id?: string | null): Item | null => own(ITEMS[slot], id) ?? remote(slot, id);

/** De qué tipo es un artículo, si esta versión lo conoce. */
export const findSlot = (id: string): Slot | null => (Object.keys(ITEMS) as Slot[]).find((slot) => findItem(slot, id)) ?? null;

/** Lo que un jugador puede ver. Lo que no se gana ni está a la venta solo aparece a quien lo tiene. */
export const itemsOf = (slot: Slot, owned: string[]): string[] => [
  ...Object.keys(ITEMS[slot]),
  ...remoteItems().filter((i) => i.slot === slot && (i.points !== null || i.store || owned.includes(i.id))).map((i) => i.id),
];

const look = (reward?: RewardRef | null): FrameLook | null => own(FRAMES, reward?.id) ?? remote('frame', reward?.id);

export function rewardTitle(reward?: RewardRef | null): string {
  const r = look(reward);
  if (!r) return '';
  if (!reward!.number) return r.name;
  const n = String(Number(reward!.number)).padStart(2, '0');
  return r.total ? `${r.name} ${n}/${r.total}` : `${r.name} ${n}`;
}

export const rewardClass = (reward?: RewardRef | null): string => {
  const r = look(reward);
  return !r ? '' : r.image ? `reward-quality-${r.quality}` : `reward-${reward!.id}`;
};

/** Solo los trazos del marco, para que el brillo no pinte el avatar. */
const strokes = (frame: string): string => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 60 60" fill="none" stroke="#000" stroke-width="2">'
  + `${frame.replace(/class="plate"/g, 'opacity="0"').replace(/class="solid"/g, 'fill="#000" stroke="none"').replace(/class="thin"/g, 'stroke-width="1" opacity=".5"')}</svg>`;

/** La imagen que subió un jugador, si la usa y es del panel. */
export const playerPhoto = (who: { avatar?: string | null; avatarImage?: string | null }): string | null =>
  (who.avatar === CUSTOM_AVATAR ? panelImage(who.avatarImage, 'avatares') : null);

/** El avatar (o la nave, si no eligió uno) con su marco, si tiene. `photo`: la imagen que subió. */
export function framedShip(designId: string, color: string, reward?: RewardRef | null, avatar?: string | null, photo?: string | null): string {
  const r = look(reward);
  const animated = r?.animated || r?.quality === 3;
  const art = !r ? '' : r.image ? `<img class="frame" src="${escapeHtml(r.image)}" alt="">` : `<svg viewBox="0 0 48 48" aria-hidden="true">${r.frame}</svg>`;
  const frame = r && animated ? art + shine(r.image ?? svgUrl(strokes(r.frame!))) : art;
  return `<span class="ship-frame ${rewardClass(reward)}${animated ? ' animated' : ''}">${frame}${avatarImage(avatar, designId, color, photo)}</span>`;
}

/** Una imagen del panel que no cargó: la nave en lugar del avatar, o sin marco. */
export function replaceBroken(target: EventTarget | null): void {
  if (!(target instanceof HTMLImageElement) || !target.matches('.ship-frame img')) return;
  if (target.matches('.photo')) {
    target.outerHTML = getDesignPreview(target.dataset.design ?? '', target.dataset.color ?? '');
  } else if (target.matches('.frame')) {
    target.parentElement!.querySelector('.shine')?.remove();
    target.parentElement!.classList.remove('animated');
    target.remove();
  }
}

/** Fondo de la tarjeta del perfil o del renglón. Va como primer hijo de un elemento `.has-card`. */
export function cardBackground(card?: string | null): string {
  const item = findItem('card', card);
  if (!item) return '';
  return item.image ? `<span class="card-bg" aria-hidden="true"><i style="background:url('${escapeHtml(item.image)}') 50% / cover"></i></span>`
    : `<span class="card-bg card-${card}" aria-hidden="true"><i></i><i></i></span>`;
}
