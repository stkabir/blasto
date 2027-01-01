let width = 0;
let height = 0;
let scale = 1;

export function setScreenSize(w: number, h: number): void {
  width = w;
  height = h;
}

export function getScreenWidth(): number {
  return width || window.innerWidth;
}

export function getScreenHeight(): number {
  return height || window.innerHeight;
}

/**
 * Ajusta el canvas a la pantalla. Todo el juego trabaja en píxeles CSS; solo el
 * búfer del canvas usa la densidad real (limitada por el nivel de calidad).
 */
export function fitCanvas(canvas: HTMLCanvasElement, maxDpr: number): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  scale = Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  setScreenSize(w, h);
}

/** Píxeles reales del canvas por cada píxel CSS. */
export function getRenderScale(): number {
  return scale;
}
