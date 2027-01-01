// =====================================================
// Ajustes: sonido, disparos y fondo. La nave y su color
// se eligen en el Hangar y comparten el mismo estado.
// =====================================================
import { BULLET_STYLES, GAME_VERSION } from '../core/constants.js';
import { shotStrip } from '../core/sprites.js';
import { BACKGROUNDS } from '../background.js';
import { soundManager } from '../systems/audio.js';
import { bindRadioKeys, checkRadio } from './screens.js';

export interface CustomizationState {
  playerDesign: string;
  playerColor: string;
  bulletStyle: string;
  background: string;
}

export function selectDesign(state: CustomizationState, id: string): void {
  state.playerDesign = id;
  localStorage.setItem('blasto_playerDesign', id);
}

export function selectColor(state: CustomizationState, color: string): void {
  state.playerColor = color;
  localStorage.setItem('blasto_playerColor', color);
}

function card(list: HTMLElement, id: string, name: string, preview: HTMLElement, pick: () => void): void {
  const b = document.createElement('button');
  b.className = 'pick-card';
  b.dataset.id = id;
  b.setAttribute('role', 'radio');
  const label = document.createElement('span');
  label.textContent = name;
  b.append(preview, label);
  b.addEventListener('click', () => {
    pick();
    checkRadio(list, (el) => el.dataset.id === id);
    soundManager.play('menu_click');
  });
  list.appendChild(b);
}

/** Construye las listas una vez; `refresh` repinta los disparos con el color de la nave. */
export class SettingsLists {
  private readonly shots = document.getElementById('shot-list')!;
  private readonly skies = document.getElementById('sky-list')!;

  constructor(private readonly state: CustomizationState) {
    for (const s of Object.values(BULLET_STYLES)) {
      const box = document.createElement('div');
      box.className = 'shot-preview';
      box.appendChild(document.createElement('canvas'));
      card(this.shots, s.id, s.name, box, () => {
        state.bulletStyle = s.id;
        localStorage.setItem('blasto_bulletStyle', s.id);
      });
    }
    for (const bg of BACKGROUNDS) {
      const img = new Image();
      img.className = 'sky-preview';
      img.alt = '';
      img.loading = 'lazy';
      img.src = `assets/bg/${bg.id}-thumb.webp?v=${GAME_VERSION}`;
      card(this.skies, bg.id, bg.name, img, () => {
        state.background = bg.id;
        localStorage.setItem('blasto_background', bg.id);
      });
    }
    bindRadioKeys(this.shots);
    bindRadioKeys(this.skies);
  }

  refresh(): void {
    this.shots.querySelectorAll<HTMLElement>('.pick-card').forEach((el) => {
      const strip = shotStrip(el.dataset.id!, this.state.playerColor);
      const c = el.querySelector('canvas')!;
      if (!strip) return;
      c.width = strip.width;
      c.height = strip.height;
      c.getContext('2d')!.drawImage(strip, 0, 0);
    });
    checkRadio(this.shots, (el) => el.dataset.id === this.state.bulletStyle);
    checkRadio(this.skies, (el) => el.dataset.id === this.state.background);
  }
}
