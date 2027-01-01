// Página de generación. Node llama a window.bakeJob(id) y guarda los archivos devueltos.
import * as THREE from 'three';
import { Baker, type Layer, type Shot } from './render.js';
import { SHIPS } from './ships.js';
import { ROCKS, rock } from './rocks.js';
import { BOSSES } from './bosses.js';
import { GEMS, missile } from './gems.js';
import { SHOT_FRAMES, SHOT_H, SHOT_STYLES, SHOT_W, shots } from './shots.js';
import { PLANETS, SKIES, planet, sky } from './space.js';

interface OutFile { path: string; data: string }
interface Result { files: OutFile[]; meta?: unknown }

const baker = new Baker();

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};
const webp = (c: HTMLCanvasElement, q = 0.9) => c.toDataURL('image/webp', q);
/** Baja la calidad hasta caber en el presupuesto de peso. */
const webpUnder = (c: HTMLCanvasElement, kb: number, q = 0.8) => {
  let data = webp(c, q);
  while (data.length * 0.75 > kb * 1024 && q > 0.4) data = webp(c, (q -= 0.06));
  return data;
};
const scaled = (src: CanvasImageSource, w: number, h: number) => {
  const [c, g] = canvas(w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return c;
};

/** Junta base + emisión en un solo sprite con alfa (el halo queda como color semitransparente). */
function merge(base: HTMLCanvasElement, glow: HTMLCanvasElement, k = 1): HTMLCanvasElement {
  const s = base.width;
  const [c, g] = canvas(s, s);
  const a = base.getContext('2d')!.getImageData(0, 0, s, s), b = glow.getContext('2d')!.getImageData(0, 0, s, s);
  const o = g.createImageData(s, s);
  for (let i = 0; i < a.data.length; i += 4) {
    const al = a.data[i + 3] / 255;
    const e = [0, 1, 2].map((j) => (b.data[i + j] / 255) * k);
    const peak = Math.min(1, Math.max(e[0], e[1], e[2]));
    const oa = Math.max(al, peak);
    // La emisión tapa la roca en vez de sumarse: así conserva la saturación.
    for (let j = 0; j < 3; j++) o.data[i + j] = oa > 0 ? Math.min(255, (((a.data[i + j] / 255) * al * (1 - peak * 0.85) + e[j]) / oa) * 255) : 0;
    o.data[i + 3] = oa * 255;
  }
  g.putImageData(o, 0, 0);
  return c;
}

const LAYERS: Layer[] = ['base', 'paint', 'glow'];

/** Capa de nave. El brillo sale con alfa = intensidad para poder sumarse también sobre un canvas transparente. */
function shipLayer(root: THREE.Object3D, layer: Layer, shot: Shot, step = 4): HTMLCanvasElement {
  const c = baker.shoot(root, layer, shot);
  if (layer !== 'glow') return c;
  const g = c.getContext('2d')!, img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const peak = Math.max(d[i], d[i + 1], d[i + 2]);
    // Las luces son grises: basta blanco con alfa. Menos niveles de alfa = archivo mucho menor.
    d[i] = d[i + 1] = d[i + 2] = 255;
    d[i + 3] = Math.min(255, Math.round(peak / step) * step);
  }
  g.putImageData(img, 0, 0);
  return c;
}
export const BANK_FRAMES = 9;
/**
 * Secuencia del Hangar. El juego deforma cada cuadro entre poses, por eso bastan pocas.
 * La inclinación va en contra del giro a propósito: compensa casi todo el desfase de las
 * partes altas al deformar (error por unidad de altura = bank + yaw · tan(tilt)).
 */
const HANGAR = { size: 352, cols: 4, frames: 12, half: 1.28, tilt: 0.78, yaw: 0.55, bank: -0.4 };

function shipJob(id: string): Result {
  const { model, engines, tips } = SHIPS[id]();
  const S = 192;
  const pivot = new THREE.Group();
  pivot.add(model.root);
  const [sheet, g] = canvas(S * BANK_FRAMES, S * 3);
  for (let f = 0; f < BANK_FRAMES; f++) {
    pivot.rotation.set(0, ((f / (BANK_FRAMES - 1)) * 2 - 1) * 0.62, 0);
    LAYERS.forEach((l, i) => g.drawImage(shipLayer(pivot, l, { size: S, half: 1.5 }), f * S, i * S));
  }
  return { files: [{ path: `sprites/ship-${id}.webp`, data: webp(sheet, 0.92) }], meta: { engines, tips } };
}

/** Miniaturas de todas las naves (3 filas: casco, pintura, brillo) para menús y clasificación. */
function thumbsJob(): Result {
  const S = 128, ids = Object.keys(SHIPS);
  const [sheet, g] = canvas(S * ids.length, S * 3);
  ids.forEach((id, n) => LAYERS.forEach((l, i) => g.drawImage(shipLayer(SHIPS[id]().model.root, l, { size: S, half: 1.25 }), n * S, i * S)));
  return { files: [{ path: 'sprites/ship-thumbs.webp', data: webp(sheet, 0.9) }], meta: { ids } };
}

function hangarJob(id: string): Result {
  const { model } = SHIPS[id]();
  const { size: S, cols, frames, half, tilt, yaw, bank } = HANGAR, rows = frames / cols;
  const pivot = new THREE.Group();
  pivot.add(model.root);
  const [sheet, g] = canvas(S * cols, S * rows * 3);
  const shot: Shot = { size: S, half, tilt, samples: 56, exposure: 1.1 };
  for (let f = 0; f < frames; f++) {
    const k = (f / (frames - 1)) * 2 - 1;
    pivot.rotation.set(0, k * bank, k * yaw);
    LAYERS.forEach((l, i) => g.drawImage(shipLayer(pivot, l, shot, 8), (f % cols) * S, (Math.floor(f / cols) + i * rows) * S));
  }
  return { files: [{ path: `sprites/hangar-${id}.webp`, data: webpUnder(sheet, 300) }], meta: HANGAR };
}

const VARIANTS = 3, DAMAGE = 3;
const ROCK_SIZE: Record<string, number> = { LIGHT: 128, MED: 176, BLUE: 192, PURPLE: 240, RED: 288 };

function rockJob(id: string): Result {
  const S = ROCK_SIZE[id];
  const [sheet, g] = canvas(S * DAMAGE, S * VARIANTS);
  for (let v = 0; v < VARIANTS; v++) for (let d = 0; d < DAMAGE; d++) {
    const spec = { ...ROCKS[id], seed: ROCKS[id].seed + v * 31 };
    const m = rock(spec, d / (DAMAGE - 1));
    const shot: Shot = { size: S, half: 1.5, key: [0, 0, 1], exposure: 1, bloom: 0.45 };
    g.drawImage(merge(baker.shoot(m, 'base', shot), baker.shoot(m, 'glow', shot)), d * S, v * S);
  }
  return { files: [{ path: `sprites/rock-${id.toLowerCase()}.webp`, data: webp(sheet, 0.9) }], meta: { size: S } };
}

/** Jefe: una columna por pieza o cuadro; fila 0 casco, fila 1 luces (color propio, alfa = intensidad). */
function bossJob(id: string): Result {
  const b = BOSSES[id]();
  const S = b.size, cols = Math.min(7, b.frames.length), rows = Math.ceil(b.frames.length / cols);
  const [sheet, g] = canvas(S * cols, S * rows * 2);
  b.frames.forEach((build, f) => {
    const root = new THREE.Group();
    root.add(build());
    const shot: Shot = { size: S, half: b.half, tilt: b.tilt, key: b.flat ? [0, 0.15, 1] : undefined, bloom: b.bloom ?? 0.8, samples: 64, exposure: 1.1 };
    const x = (f % cols) * S, y = Math.floor(f / cols) * S;
    g.drawImage(baker.shoot(root, 'base', shot), x, y);
    const c = baker.shoot(root, 'glow', shot), k = c.getContext('2d')!, img = k.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const peak = Math.max(d[i], d[i + 1], d[i + 2]);
      for (let j = 0; j < 3; j++) d[i + j] = peak ? (d[i + j] / peak) * 255 : 0;
      d[i + 3] = Math.min(255, Math.round(peak / 4) * 4);
    }
    k.putImageData(img, 0, 0);
    g.drawImage(c, x, y + rows * S);
  });
  return { files: [{ path: `sprites/boss-${id.replace('_', '-')}.webp`, data: webpUnder(sheet, 260, 0.9) }], meta: { size: S, half: b.half, cols, rows } };
}

const GEM_FRAMES = 24;

/** Cristales (una fila por tipo) y, en la última fila, el misil. */
function gemsJob(): Result {
  const S = 112, ids = Object.keys(GEMS);
  const [sheet, g] = canvas(S * GEM_FRAMES, S * (ids.length + 1));
  const shot: Shot = { size: S, half: 1.5, samples: 48, bloom: 0.5, exposure: 1.15 };
  const put = (root: THREE.Object3D, x: number, y: number, s: Shot) => g.drawImage(merge(baker.shoot(root, 'base', s), baker.shoot(root, 'glow', s)), x * S, y * S);
  ids.forEach((id, row) => {
    const spin = new THREE.Group(), view = new THREE.Group();
    spin.add(GEMS[id].build());
    view.add(spin);
    view.rotation.x = 0.28;
    for (let f = 0; f < GEM_FRAMES; f++) {
      const t = (f / GEM_FRAMES) * Math.PI * 2;
      spin.rotation.y = GEMS[id].swing ? Math.sin(t) * 0.95 : t;
      put(view, f, row, shot);
    }
  });
  const m = new THREE.Group();
  m.add(missile());
  put(m, 0, ids.length, { ...shot, half: 1.25, key: [-0.3, 0.2, 1], samples: 72 });
  return { files: [{ path: 'sprites/powerups.webp', data: webpUnder(sheet, 260, 0.9) }], meta: { ids } };
}

/** Disparos: mitad superior = cuerpo que se tiñe, mitad inferior = núcleo. Blanco con alfa = intensidad. */
function shotsJob(): Result {
  const src = shots(), w = src.width, h = src.height;
  const px = src.getContext('2d')!.getImageData(0, 0, w, h);
  const [sheet, g] = canvas(w, h * 2);
  for (const ch of [0, 1]) {
    const o = g.createImageData(w, h);
    for (let i = 0; i < o.data.length; i += 4) {
      o.data[i] = o.data[i + 1] = o.data[i + 2] = 255;
      o.data[i + 3] = px.data[i + ch];
    }
    g.putImageData(o, 0, ch * h);
  }
  return { files: [{ path: 'sprites/shots.webp', data: webp(sheet, 0.9) }], meta: { styles: SHOT_STYLES, w: SHOT_W, h: SHOT_H, frames: SHOT_FRAMES } };
}

function skyJob(id: string): Result {
  const far = sky(SKIES[id]);
  const files: OutFile[] = [
    { path: `bg/${id}.webp`, data: webp(far, 0.82) },
    { path: `bg/${id}-thumb.webp`, data: webp(scaled(far, 96, 192), 0.8) },
  ];
  if (PLANETS[id]) files.push({ path: `bg/${id}-body.webp`, data: webp(planet(PLANETS[id]), 0.88) });
  return { files, meta: { body: id in PLANETS } };
}

const JOBS: Record<string, [string[], (id: string) => Result]> = {
  ship: [Object.keys(SHIPS), shipJob],
  thumbs: [['all'], thumbsJob],
  hangar: [Object.keys(SHIPS), hangarJob],
  rock: [Object.keys(ROCKS), rockJob],
  boss: [Object.keys(BOSSES), bossJob],
  powerups: [['all'], gemsJob],
  shots: [['all'], shotsJob],
  sky: [Object.keys(SKIES), skyJob],
};

Object.assign(window, {
  listJobs: () => Object.entries(JOBS).flatMap(([k, [ids]]) => ids.map((i) => `${k}:${i}`)),
  bakeJob: (job: string) => {
    const [k, id] = job.split(':');
    return JOBS[k][1](id);
  },
});
