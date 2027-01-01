import type { GameInput } from '../core/types.js';

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 60;

/** Controles de la partida. Los menús se manejan en ui/screens.ts. */
export function setupInput(isPlaying: () => boolean): GameInput {
  const keys: GameInput = { touchX: null, touchY: null, left: false, right: false, useStored: false };
  const canvas = document.getElementById('game') as HTMLCanvasElement;

  // Doble toque = usar el power-up guardado.
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const useStored = () => { if (isPlaying()) keys.useStored = true; };
  const release = () => { keys.touchX = null; };

  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    keys.touchX = touch.clientX;
    const now = performance.now();
    if (now - lastTapTime < DOUBLE_TAP_MS && Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY) < DOUBLE_TAP_PX) {
      useStored();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
      lastTapX = touch.clientX;
      lastTapY = touch.clientY;
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    keys.touchX = e.touches[0].clientX;
  }, { passive: false });

  canvas.addEventListener('touchend', release);
  canvas.addEventListener('touchcancel', release);

  canvas.addEventListener('mousedown', (e) => { keys.touchX = e.clientX; });
  canvas.addEventListener('mousemove', (e) => { if (e.buttons === 1) keys.touchX = e.clientX; });
  canvas.addEventListener('mouseup', release);
  canvas.addEventListener('mouseleave', release);
  canvas.addEventListener('dblclick', useStored);
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    useStored();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') keys.left = true;
    if (e.key === 'ArrowRight') keys.right = true;
    if (e.key === ' ' && isPlaying()) {
      e.preventDefault();
      keys.useStored = true;
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft') keys.left = false;
    if (e.key === 'ArrowRight') keys.right = false;
  });

  return keys;
}
