import { getDesignPreview } from '../entities/player-render.js';
export function hexToRgb(hex: string): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
    : '255, 255, 255';
}

/** Miniatura de la nave (imagen renderizada con el mismo dibujo del juego). */
export function getDesignSVG(designId: string, color: string): string {
  return getDesignPreview(designId, color);
}
