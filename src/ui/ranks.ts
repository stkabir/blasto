// =====================================================
// Emblema del rango, que sale del mejor puntaje. Metal
// biselado con luz desde arriba a la izquierda, como las naves.
// Cada nivel cambia de silueta y de símbolo, no solo de color.
// =====================================================
import { LEVELS } from './medals.js';
import { shine, svgUrl } from './shine.js';

type Pt = [number, number];

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Tono del metal: 0 sombra, 0.5 color propio, 1 reflejo. */
function metal(level: number): (t: number) => string {
  const { light, mid, dark } = LEVELS[level - 1];
  const [d, m, l] = [dark, mid, light].map(rgb);
  return (t) => {
    const k = Math.max(0, Math.min(1, t));
    const [a, b, f] = k < 0.5 ? [d, m, k * 2] : [m, l, k * 2 - 1];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(' ')})`;
  };
}

const d = (pts: Pt[]): string => `M${pts.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L')}z`;
const face = (pts: Pt[], fill: string): string => `<path d="${d(pts)}" fill="${fill}" stroke="${fill}" stroke-width=".3"/>`;
const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y]);

/** Placa con bisel: cada canto se ilumina según hacia dónde mira. */
function plate(pts: Pt[], inner: number, tone: (t: number) => string, center: string): string {
  const small = pts.map(([x, y]) => [x * inner, y * inner] as Pt);
  const edges = pts.map((p, i) => {
    const j = (i + 1) % pts.length, q = pts[j];
    const nx = q[1] - p[1], ny = p[0] - q[0];
    const lit = (-0.55 * nx - 0.83 * ny) / Math.hypot(nx, ny);
    return face([p, q, small[j], small[i]], tone(0.5 + lit * 0.5));
  });
  return edges.join('') + `<path d="${d(small)}" fill="${center}"/>`;
}

/** Cuchilla de ala: una arista la divide en cara clara y cara oscura. */
function blade(top: Pt, tip: Pt, bottom: Pt, tone: (t: number) => string): string {
  const mid: Pt = [(top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2];
  const up = [top, tip, mid], low = [mid, tip, bottom];
  return face(mirror(up), tone(1)) + face(mirror(low), tone(0.38)) + face(up, tone(0.82)) + face(low, tone(0.22));
}

const chevron = (y: number, w: number, tone: (t: number) => string): string => {
  const right: Pt[] = [[0, y], [w, y + w * 0.5], [w, y + w * 0.5 + 4.4], [0, y + 4.4]];
  return face(mirror(right), tone(1)) + face(right, tone(0.68));
};

/** Figura facetada desde el centro: cada triángulo con su tono. */
const facets = (pts: Pt[], tones: number[], tone: (t: number) => string, cx = 0, cy = 0): string => pts
  .map((p, i) => face([[cx, cy], p, pts[(i + 1) % pts.length]], tone(tones[i % tones.length]))).join('');

/** Todas las placas son más anchas que altas. */
const BODY: Pt[][] = [
  [[-13, -13], [13, -13], [19, -3], [11, 11], [0, 15], [-11, 11], [-19, -3]],
  [[-17, -15], [-6, -15], [0, -12], [6, -15], [17, -15], [20, -2], [12, 11], [0, 17], [-12, 11], [-20, -2]],
  [[-17, -13], [-7, -13], [0, -19], [7, -13], [17, -13], [20, -1], [12, 12], [0, 18], [-12, 12], [-20, -1]],
  [[-16, -13], [-7, -14], [0, -22], [7, -14], [16, -13], [19, 0], [11, 12], [0, 20], [-11, 12], [-19, 0]],
  [[-16, -12], [-8, -14], [0, -18], [8, -14], [16, -12], [19, 1], [11, 13], [0, 21], [-11, 13], [-19, 1]],
];

/** Alas por nivel, lado derecho: [arriba, punta, abajo]. */
const BLADES: [Pt, Pt, Pt][][] = [
  [],
  [[[16, -8], [27, -9], [17, 2]]],
  [[[15, -11], [31, -16], [18, -2]], [[17, -3], [28, -3], [14, 7]]],
  [[[14, -11], [34, -22], [18, -4]], [[17, -5], [34, -9], [17, 3]], [[16, 2], [29, 4], [12, 11]]],
  [[[13, -10], [32, -29], [18, -6]], [[16, -7], [37, -17], [19, 0]], [[17, -1], [36, -3], [16, 7]], [[15, 5], [30, 10], [10, 14]]],
];

function symbol(level: number, tone: (t: number) => string): string {
  if (level === 1) return chevron(-4.5, 8, tone);
  if (level === 2) return chevron(-7.5, 8.5, tone) + chevron(-0.5, 8.5, tone);
  if (level === 3) return chevron(-10.5, 8.5, tone) + chevron(-4, 8.5, tone) + chevron(2.5, 8.5, tone);
  if (level === 4) {
    const star: Pt[] = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 4 : 12;
      return [Math.cos(a) * r, Math.sin(a) * r - 1];
    });
    return facets(star, [0.65, 0.3, 0.55, 0.35, 0.95, 0.5, 1, 0.8], tone, 0, -1);
  }
  const gem: Pt[] = [[-6, -9], [6, -9], [11.5, -3], [0, 13], [-11.5, -3]];
  return facets(gem, [1, 0.72, 0.42, 0.66, 0.9], tone, 0, -2.5)
    + face([[-6, -9], [6, -9], [4, -3.5], [-4, -3.5]], '#fff');
}

/** Tres picos con gema sobre la placa. Solo en el último nivel. */
const crown = (tone: (t: number) => string): string => face([[-9, -16], [-12, -27], [-5, -22], [0, -19]], tone(0.95))
  + face([[9, -16], [12, -27], [5, -22], [0, -19]], tone(0.45))
  + face([[-5, -19], [0, -32], [0, -16]], tone(1)) + face([[5, -19], [0, -32], [0, -16]], tone(0.6));

const cache = new Map<number, string>();

function rankSvg(level: number): string {
  let svg = cache.get(level);
  if (!svg) {
    const tone = metal(level), { mid, dark } = LEVELS[level - 1];
    const body = BODY[level - 1];
    const wings = BLADES[level - 1].map(([a, b, c]) => blade(a, b, c, tone)).reverse().join('');
    const top = level === LEVELS.length ? crown(tone) : '';
    const outline = [body, ...BLADES[level - 1].flatMap((b) => [b, mirror(b)])].map(d).join('');
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-38 -32 76 56">'
      + `<defs><linearGradient id="c" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${mid}"/><stop offset=".45" stop-color="${dark}"/><stop offset=".55" stop-color="${mid}" stop-opacity=".9"/><stop offset=".62" stop-color="${dark}"/></linearGradient></defs>`
      + `<path d="${outline}" fill="${dark}" stroke="#05080d" stroke-width="2.4" stroke-linejoin="round"/>`
      + `${wings}${top}<path d="${d(body)}" fill="#05080d" stroke="#05080d" stroke-width="1.6"/>`
      + `${plate(body, 0.8, tone, dark)}<path d="${d(body.map(([x, y]) => [x * 0.8, y * 0.8]))}" fill="url(#c)" opacity=".75"/>${symbol(level, tone)}</svg>`;
    cache.set(level, svg);
  }
  return svg;
}

/** Emblema del rango, o nada si todavía no llega al primero. */
export function rankImage(level: number): string {
  if (level < 1) return '';
  const n = Math.min(level, LEVELS.length);
  const svg = rankSvg(n);
  return `<span class="rank-badge level-${n}"><img src="${svgUrl(svg)}" alt="">${shine(svgUrl(svg))}</span>`;
}
