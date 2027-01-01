// =====================================================
// Hangar (pantalla de inicio): nave en vista 3/4, cambio
// por deslizamiento, flechas o teclado, y selector de color.
// =====================================================
import { PLAYER_DESIGNS, SHIP_COLORS } from '../core/constants.js';
import { HANGAR_SPRITES } from '../assets/manifest.js';
import { dropSheets, getSheet, loadSheet, newTinted, shipThumb, tintInto, type Sheet, type Tinted } from '../core/sprites.js';
import { withAlpha } from '../systems/glow.js';
import { soundManager } from '../systems/audio.js';
import { bindRadioKeys, checkRadio } from './screens.js';

const { size: FRAME, cols: COLS, frames: FRAMES, tilt: TILT, yaw: YAW, bank: BANK } = HANGAR_SPRITES;
const ROWS = FRAMES / COLS;
/** Parte del intervalo entre dos poses que dura el fundido. */
const FADE = 0.3;
/** Con poca memoria solo se tiene decodificada la nave visible; las vecinas se cargan al elegirlas. */
const KEEP_NEIGHBORS = ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) > 2;

const sheetPath = (id: string) => `sprites/hangar-${id}`;

/** Proyección del plano de la nave en la pose k (-1..1): [ux, uy, vx, vy], con y hacia arriba. */
function pose(k: number): [number, number, number, number] {
  const a = k * YAW, b = k * BANK;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), ct = Math.cos(TILT), st = Math.sin(TILT);
  return [cb * ca, sa * ct - sb * ca * st, -cb * sa, ca * ct + sb * sa * st];
}

const SWIPE_PX = 36;
const SLIDE_MS = 260;

const COLOR_NAMES: Record<string, string> = {
  '#22d3ee': 'Cian', '#e879f9': 'Fucsia', '#a3e635': 'Lima', '#818cf8': 'Índigo', '#facc15': 'Amarillo',
  '#fb923c': 'Naranja', '#f43f5e': 'Rojo', '#cbd5e1': 'Plata', '#10b981': 'Esmeralda', '#8b5cf6': 'Violeta',
};

export interface HangarHooks {
  get: () => { design: string; color: string };
  setDesign: (id: string) => void;
  setColor: (color: string) => void;
}

export class Hangar {
  private readonly stage = document.getElementById('hangar-stage')!;
  private readonly canvas = document.getElementById('hangar-canvas') as HTMLCanvasElement;
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly nameEl = document.getElementById('hangar-ship-name')!;
  private readonly dots = document.getElementById('hangar-dots')!;
  private readonly colors = document.getElementById('hangar-colors')!;
  private readonly ids = Object.keys(PLAYER_DESIGNS);
  /** Cuadros ya teñidos de la nave y color actuales. */
  private readonly tinted: Tinted[] = [];
  private readonly ready = new Set<number>();
  private tintedKey = '';
  private thumb: { key: string; img: HTMLCanvasElement } | null = null;
  private slideAt = -1e9;
  private slideDir = 0;
  private dragX: number | null = null;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly hooks: HangarHooks) {
    document.getElementById('hangar-prev')!.addEventListener('click', () => this.step(-1));
    document.getElementById('hangar-next')!.addEventListener('click', () => this.step(1));
    this.buildColors();
    this.ids.forEach(() => this.dots.appendChild(document.createElement('i')));

    this.stage.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.dragX = e.clientX;
      this.stage.setPointerCapture(e.pointerId);
    });
    this.stage.addEventListener('pointerup', (e) => {
      if (this.dragX === null) return;
      const dx = e.clientX - this.dragX;
      this.dragX = null;
      if (Math.abs(dx) > SWIPE_PX) this.step(dx < 0 ? 1 : -1);
    });
    this.stage.addEventListener('pointercancel', () => { this.dragX = null; });
    this.refresh();
  }

  /** Cambia de nave; da la vuelta al llegar al final. */
  step(dir: number): void {
    const i = this.ids.indexOf(this.hooks.get().design);
    this.hooks.setDesign(this.ids[(i + dir + this.ids.length) % this.ids.length]);
    this.slideAt = performance.now();
    this.slideDir = dir;
    soundManager.play('menu_click');
    this.refresh();
    void this.prefetch();
  }

  private buildColors(): void {
    for (const color of SHIP_COLORS) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.color = color;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', COLOR_NAMES[color] ?? color);
      b.style.setProperty('--c', color);
      b.addEventListener('click', () => {
        this.hooks.setColor(color);
        soundManager.play('menu_click');
        this.refresh();
      });
      this.colors.appendChild(b);
    }
    bindRadioKeys(this.colors);
  }

  refresh(): void {
    const { design, color } = this.hooks.get();
    this.nameEl.textContent = PLAYER_DESIGNS[design].name;
    const i = this.ids.indexOf(design);
    Array.from(this.dots.children).forEach((d, n) => d.classList.toggle('on', n === i));
    checkRadio(this.colors, (el) => el.dataset.color === color);
    this.colors.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    document.documentElement.style.setProperty('--accent', color);
  }

  /** Carga la secuencia de la nave actual. Si falla no estorba: queda la miniatura. */
  async preload(): Promise<void> {
    await loadSheet(sheetPath(this.hooks.get().design)).catch(() => undefined);
    void this.prefetch();
  }

  /** Nave actual, su hoja de juego y las vecinas, para que deslizar no tenga que esperar. */
  private async prefetch(): Promise<void> {
    const { design } = this.hooks.get();
    const i = this.ids.indexOf(design), n = this.ids.length;
    const near = KEEP_NEIGHBORS ? [this.ids[(i + 1) % n], this.ids[(i - 1 + n) % n]] : [];
    const keep = [design, ...near].map(sheetPath);
    dropSheets('sprites/hangar-', keep);
    for (const path of [keep[0], `sprites/ship-${design}`, ...keep.slice(1)]) {
      await loadSheet(path).catch(() => undefined);
      // Se eligió otra nave, o empezó la partida, mientras cargaba.
      if (!this.active || this.hooks.get().design !== design) {
        if (!this.active) dropSheets('sprites/hangar-');
        return;
      }
    }
  }

  private active = true;

  /** Al volver al menú. */
  resume(): void {
    this.active = true;
    void this.prefetch();
  }

  /** Libera lo que solo usa el menú y las naves que no se eligieron. */
  release(): void {
    this.active = false;
    this.tintedKey = '';
    this.ready.clear();
    this.tinted.length = 0;
    dropSheets('sprites/hangar-');
    dropSheets('sprites/ship-', ['sprites/ship-thumbs', `sprites/ship-${this.hooks.get().design}`]);
  }

  /** Se llama en cada cuadro mientras el menú está visible. */
  draw(now: number): void {
    const size = this.canvas.clientWidth;
    if (!size) return;
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    const g = this.ctx;
    const { design, color } = this.hooks.get();
    const t = this.calm.matches ? 0 : now / 1000;
    g.setTransform(px / 100, 0, 0, px / 100, 0, 0);
    g.clearRect(0, 0, 100, 100);
    this.drawPad(g, color, t);

    // La nave entra desde el lado hacia el que se deslizó.
    const k = Math.min(1, (now - this.slideAt) / SLIDE_MS);
    const ease = 1 - Math.pow(1 - k, 3);
    const x = 50 + (this.calm.matches ? 0 : (1 - ease) * 40 * this.slideDir);
    const y = 45 + Math.sin(t * 1.3) * 1.1;
    g.globalAlpha = 0.15 + 0.85 * ease;
    if (!this.drawTurntable(g, design, color, t, x, y)) this.drawStill(g, design, color, x, y);
    g.globalAlpha = 1;
  }

  /** Plataforma: anillos en perspectiva con marcas que giran. */
  private drawPad(g: CanvasRenderingContext2D, color: string, t: number): void {
    g.save();
    g.translate(50, 72);
    g.scale(1, 0.3);
    const light = g.createRadialGradient(0, 0, 0, 0, 0, 46);
    light.addColorStop(0, withAlpha(color, 0.34));
    light.addColorStop(1, withAlpha(color, 0));
    g.fillStyle = light;
    g.fillRect(-50, -50, 100, 100);
    g.strokeStyle = withAlpha(color, 0.5);
    g.lineWidth = 0.5;
    g.beginPath();
    g.arc(0, 0, 40, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = withAlpha(color, 0.9);
    g.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const a = t * 0.35 + (i / 3) * Math.PI * 2;
      g.beginPath();
      g.arc(0, 0, 40, a, a + 0.5);
      g.stroke();
    }
    g.strokeStyle = withAlpha(color, 0.3);
    g.lineWidth = 2.4;
    g.beginPath();
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2 - t * 0.1;
      g.moveTo(Math.cos(a) * 31, Math.sin(a) * 31);
      g.lineTo(Math.cos(a) * 33.5, Math.sin(a) * 33.5);
    }
    g.lineWidth = 0.7;
    g.stroke();
    g.restore();
  }

  /**
   * Giro continuo con pocas poses: los dos cuadros vecinos se deforman hasta la pose
   * exacta (la nave es casi plana, así que una transformación afín basta) y se funden.
   */
  private drawTurntable(g: CanvasRenderingContext2D, id: string, color: string, t: number, x: number, y: number): boolean {
    const sheet = getSheet(sheetPath(id));
    if (!sheet) return false;
    const key = `${id}|${color}`;
    if (key !== this.tintedKey) {
      this.tintedKey = key;
      this.ready.clear();
    }
    const at = ((Math.sin(t * 0.75 - 0.4) + 1) / 2) * (FRAMES - 1);
    const f = Math.min(FRAMES - 2, Math.floor(at));
    // Cada pose se ve sola casi todo el tiempo; el fundido solo suaviza el cambio de luces.
    const mix = Math.min(1, Math.max(0, (at - f - 0.5) / FADE + 0.5));
    const k = (at / (FRAMES - 1)) * 2 - 1;
    const a = this.frame(sheet, f, color), b = this.frame(sheet, f + 1, color);
    const alpha = g.globalAlpha;
    g.imageSmoothingQuality = 'high';
    this.drawPose(g, a.hull, f, k, x, y);
    g.globalAlpha = alpha * mix;
    this.drawPose(g, b.hull, f + 1, k, x, y);
    g.globalCompositeOperation = 'lighter';
    this.drawPose(g, b.glow, f + 1, k, x, y);
    g.globalAlpha = alpha * (1 - mix);
    this.drawPose(g, a.glow, f, k, x, y);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = alpha;
    return true;
  }

  private frame(sheet: Sheet, f: number, color: string): Tinted {
    const t = (this.tinted[f] ??= newTinted(FRAME, FRAME));
    if (!this.ready.has(f)) {
      tintInto(t, sheet, (f % COLS) * FRAME, Math.floor(f / COLS) * FRAME, FRAME, FRAME, ROWS * FRAME, color);
      this.ready.add(f);
    }
    return t;
  }

  /** Dibuja el cuadro `f` llevado a la pose k: matriz = pose(k) · pose(f)⁻¹. */
  private drawPose(g: CanvasRenderingContext2D, img: HTMLCanvasElement, f: number, k: number, x: number, y: number): void {
    const [ax, ay, bx, by] = pose((f / (FRAMES - 1)) * 2 - 1);
    const [cx, cy, dx, dy] = pose(k);
    const det = ax * by - bx * ay;
    const m11 = (cx * by - dx * ay) / det, m12 = (dx * ax - cx * bx) / det;
    const m21 = (cy * by - dy * ay) / det, m22 = (dy * ax - cy * bx) / det;
    const s = 92;
    g.save();
    // En el canvas la y crece hacia abajo: cambian de signo los términos cruzados.
    g.transform(m11, -m21, -m12, m22, x, y);
    g.drawImage(img, -s / 2, -s / 2, s, s);
    g.restore();
  }

  /** Mientras carga la secuencia: miniatura tenue, como holograma. */
  private drawStill(g: CanvasRenderingContext2D, id: string, color: string, x: number, y: number): void {
    const key = `${id}|${color}`;
    if (this.thumb?.key !== key) {
      const img = shipThumb(id, color);
      this.thumb = img ? { key, img } : null;
    }
    if (!this.thumb) return;
    g.save();
    g.translate(x, y);
    g.scale(1, 0.72);
    g.globalAlpha *= 0.4;
    g.drawImage(this.thumb.img, -46, -46, 92, 92);
    g.restore();
  }
}
