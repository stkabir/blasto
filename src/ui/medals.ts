// =====================================================
// Medallas del perfil. La API calcula el avance y manda
// los límites de cada nivel; aquí solo su dibujo.
// El rango usa los mismos niveles y vive en ranks.ts.
// Otro nivel = otra entrada en LEVELS (y su número en la API).
// =====================================================
import { shine, svgUrl } from './shine.js';

interface Level {
  name: string;
  light: string;
  mid: string;
  dark: string;
}

export const LEVELS: Level[] = [
  { name: 'Bronce', light: '#f4b884', mid: '#b9693a', dark: '#4a2413' },
  { name: 'Plata', light: '#f5f9ff', mid: '#93a4b8', dark: '#2c3847' },
  { name: 'Oro', light: '#fff0a8', mid: '#e9a31b', dark: '#5a3404' },
  { name: 'Platino', light: '#e6fffb', mid: '#4fc4c0', dark: '#0d3f49' },
  { name: 'Diamante', light: '#ffffff', mid: '#9b7bff', dark: '#2a1670' },
];

interface MedalLook {
  name: string;
  /** Cómo se gana. */
  how: string;
  /** Solo para mostrarlos sin cuenta: con cuenta mandan los de la API. */
  levels: number[];
  /** Centrado en 0,0, dentro de ±8. */
  icon: string;
  /** Para las que no se miden como "10 de 50": qué decir del avance y debajo de cada nivel. */
  progress?: (value: number, runs: number) => string;
  step?: string[];
}

/** La API manda 31 menos el lugar, para que un número mayor sea mejor. */
const FIRST = 30;

export const MEDALS: Record<string, MedalLook> = {
  joined: {
    name: 'Recluta',
    how: 'Crea tu cuenta y termina tu primera partida. Sube de nivel con el tiempo.',
    levels: [1, 30, 365],
    // El logo del juego, con sus colores.
    icon: '<g transform="scale(.2) translate(-50 -48)" stroke="#06222c" stroke-width="2.5" stroke-linejoin="round"><path d="M50 4v59H33L6 78z" fill="#38cfe8"/><path d="M50 4v59h17l27 15z" fill="#0c7d96"/><path d="M50 4l17 59-17 21-17-21z" fill="#a5f3fc"/><circle cx="50" cy="38" r="4.5" fill="#fff" stroke="none"/></g>',
    progress: (days) => (!days ? 'Te falta terminar tu primera partida con conexión.' : days >= 365 ? 'Nivel máximo' : `Día ${days} desde tu primera partida`),
    step: ['1.ª partida', '30 días', '1 año'],
  },
  first30: {
    name: `Primeros ${FIRST}`,
    how: `Limitada: solo para los primeros ${FIRST} jugadores que terminaron una partida con su cuenta.`,
    levels: [1, 11, 21],
    // Un 30 en bloques: los SVG en imagen no pueden usar la tipografía del juego.
    icon: '<path d="M-9-6.5h8v13h-8v-3h5v-2.2h-4v-2.6h4v-2.2h-5zM1-6.5h8v13H1zM4-3.5v7h2v-7z" fill-rule="evenodd"/>',
    progress: (value, runs) => (value ? `Fuiste el jugador ${FIRST + 1 - value}` : runs ? 'Los lugares ya se ocuparon.' : 'Termina una partida con conexión para saber tu lugar.'),
    step: ['21 al 30', '11 al 20', '1 al 10'],
  },
  runs: {
    name: 'Veterano',
    how: 'Termina partidas con conexión.',
    levels: [10, 50, 200, 500, 1000],
    icon: '<path d="M0-8.5l2.6 7L8 4v3L2.6 5 0 7.5-2.6 5-8 7V4l5.4-5.5z"/>',
  },
  days: {
    name: 'Constancia',
    how: 'Juega en días distintos. No tienen que ser seguidos.',
    levels: [3, 10, 30, 100, 365],
    icon: '<path d="M.8-9C1.5-4.5 6.3-2.5 6.3 2.2A6.2 6.2 0 0 1 0 8.3a6.2 6.2 0 0 1-6.3-6.1c0-2.7 1.5-4.4 2.7-6 .3 1.7.9 2.6 2 3.1C-2.2-3.5-1.3-6.5.8-9z"/>',
  },
  streak: {
    name: 'Racha',
    how: 'Juega varios días seguidos. Cuenta tu racha más larga.',
    levels: [2, 5, 10, 20, 50],
    icon: '<path d="M2.5-9L-6.5 1.5h5L-3 9 6.5-2.5h-5z"/>',
  },
  total: {
    name: 'Artillero',
    how: 'Suma puntos entre todas tus partidas con conexión.',
    levels: [250_000, 1_000_000, 5_000_000, 20_000_000, 50_000_000],
    icon: '<path d="M-7.5 7v-7q0-4 2-6 2 2 2 6v7zM-2 7v-9.5q0-4 2-6 2 2 2 6V7zM3.5 7v-7q0-4 2-6 2 2 2 6v7z"/>',
  },
  ships: {
    name: 'Piloto de hangar',
    how: 'Termina partidas con naves distintas.',
    levels: [2, 3, 4, 5, 6],
    icon: '<path d="M0-9l2 5.5L6.5.5v3L2 2 0 4.5-2 2l-4.5 1.5v-3L-2-3.5zM-9 8.5L-6 5l3 3.5zM3 8.5L6 5l3 3.5z"/>',
  },
  items: {
    name: 'Coleccionista',
    how: 'Desbloquea marcos y fondos. Los gratuitos no cuentan.',
    levels: [1, 2, 4, 8, 15],
    icon: '<path d="M-4.5-7h9L8.5-2.5 0 8l-8.5-10.5z"/><path d="M-8.5-2.5h17M-3-2.5L0 8 3-2.5 0-7z" fill="none" stroke="#000" stroke-opacity=".45"/>',
  },
};

const star = (points: number, outer: number, inner: number, turn = 0): string => {
  const p: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2 + turn;
    const r = i % 2 ? inner : outer;
    p.push(`${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`);
  }
  return `<path d="M${p.join('L')}z"/>`;
};

const WING = '<path d="M14 9C24 8 29 2 31-9 25-7 20-5 16-1zM13 14c8 1 14-3 17-11-6 1-11 2-15 5zM10 19c7 2 13 0 17-6-6 0-10 0-14 2z"/>';
const wings = `${WING}<g transform="scale(-1 1)">${WING}</g>`;

/** Lo que cada nivel pone detrás del disco. */
const BACK = [
  '',
  star(16, 20.5, 18),
  star(8, 25, 17.5),
  wings + star(8, 24, 17.5),
  wings + star(12, 27, 17, Math.PI / 12) + star(4, 31, 9),
];
const CROWN = '<path d="M-7-19.5l-2.5-9 5.5 3.5L0-31l4 6 5.5-3.5-2.5 9z"/>';

const cache = new Map<string, string>();

function medalSvg(type: string, level: number): string {
  const key = `${type}|${level}`;
  let svg = cache.get(key);
  if (!svg) {
    const l = LEVELS[Math.max(0, level - 1)];
    const top = level === LEVELS.length;
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -32 64 64">'
      + `<defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l.light}"/><stop offset=".5" stop-color="${l.mid}"/><stop offset=".75" stop-color="${l.light}"/><stop offset="1" stop-color="${l.mid}"/></linearGradient>`
      + `<radialGradient id="f" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="${l.mid}"/><stop offset="1" stop-color="${l.dark}"/></radialGradient></defs>`
      + `<g fill="url(#m)" stroke="${l.dark}" stroke-width="1" stroke-linejoin="round">${BACK[level - 1] ?? ''}<circle r="18"/>${top ? CROWN : ''}</g>`
      + `<circle r="13.5" fill="url(#f)" stroke="${l.dark}"/>`
      + `<g fill="${l.light}">${MEDALS[type].icon}</g></svg>`;
    cache.set(key, svg);
  }
  return svg;
}

/** `level` 0 = todavía sin medalla: se ve la silueta del primer nivel. */
export function medalImage(type: string, level: number, animated = true): string {
  const n = Math.min(level, LEVELS.length);
  const svg = medalSvg(type, n);
  return `<span class="medal level-${n}${animated ? '' : ' still'}"><img src="${svgUrl(svg)}" alt="">${animated && n >= 3 ? shine(svg) : ''}</span>`;
}
