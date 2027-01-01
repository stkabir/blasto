// =====================================================
// Medallas: los tres lugares del perfil, la hoja para elegir
// la de cada lugar, y la pantalla que explica cómo se ganan.
// =====================================================
import { account, type Progress } from '../core/account.js';
import { formatScore } from '../core/constants.js';
import { soundManager } from '../systems/audio.js';
import { icon } from './icons.js';
import { LEVELS, MEDALS, medalImage } from './medals.js';
import type { Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

/** Lugares en el perfil; la API aplica el mismo límite. */
const SLOTS = 3;

type Medal = { id: string } & Progress;
/** Una por lugar; null = vacío. */
type Shown = (string | null)[];

/** Las que conoce esta versión. Sin cuenta, todas en cero. */
function allMedals(): Medal[] {
  const own = account.profile?.medals ?? [];
  return Object.entries(MEDALS).map(([id, m]) => own.find((o) => o.id === id) ?? { id, value: 0, level: 0, levels: m.levels });
}

/** Los millones no caben enteros debajo de cada nivel. */
const short = (n: number): string => (n >= 1e6 ? `${formatScore(n / 1e6)} M` : formatScore(n));

const levelOf = (m: Progress): number => Math.min(m.level, LEVELS.length);

const earnedMedals = (): Medal[] => allMedals().filter((m) => m.level > 0);

/** Lo que va en cada lugar. Si nunca eligió, las de mayor nivel. */
function shownMedals(): Shown {
  const earned = earnedMedals();
  const list: Shown = account.profile?.shownMedals ?? earned.sort((a, b) => b.level - a.level).map((m) => m.id);
  return Array.from({ length: SLOTS }, (_, i) => (earned.some((m) => m.id === list[i]) ? list[i] : null));
}

export class Medals {
  /** Lo que se ve mientras el servidor guarda. */
  private draft: Shown | null = null;
  private saving = false;
  /** Lugar que se está llenando. */
  private slot = 0;

  constructor(private readonly screens: Screens) {
    const on = (id: string, fn: () => void, sound: 'menu_click' | 'menu_back' = 'menu_click') =>
      $(id).addEventListener('click', () => { soundManager.play(sound); fn(); });

    screens.add('medals', { el: $('medals-screen'), cover: true, focus: '#medals-back', back: () => screens.close('medals') });
    on('medals-back', () => screens.back(), 'menu_back');
    on('medals-btn', () => { this.renderAll(); screens.open('medals'); });

    screens.addSheet('medal', 'medal-sheet', '[data-medal], #medal-cancel');
    on('medal-cancel', () => screens.back(), 'menu_back');
    on('medal-clear', () => this.put(null));
    $('medal-list').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-place]');
      if (!b) return;
      soundManager.play('menu_click');
      this.choose(Number(b.dataset.place));
    });
    $('medal-picks').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-medal]');
      if (!b) return;
      soundManager.play('menu_click');
      this.put(b.dataset.medal!);
    });
  }

  /** Los tres lugares del perfil y, si está abierta, la pantalla Medallas. */
  render(error = ''): void {
    if (!$('medals-screen').classList.contains('hidden')) this.renderAll();
    const list = $('medal-list');
    const active = document.activeElement as HTMLElement | null;
    const focused = active && list.contains(active) ? active.dataset.place : undefined;
    const medals = allMedals();
    list.innerHTML = (this.draft ?? shownMedals()).map((id, i) => {
      const m = medals.find((o) => o.id === id);
      if (!m) return `<button class="medal-slot empty" data-place="${i}" aria-label="Lugar ${i + 1}, vacío">${icon('plus')}</button>`;
      const level = LEVELS[levelOf(m) - 1].name;
      return `<button class="medal-slot" data-place="${i}" aria-label="Lugar ${i + 1}, ${MEDALS[m.id].name}, ${level}">${medalImage(m.id, levelOf(m))}<b>${MEDALS[m.id].name}</b><small>${level}</small></button>`;
    }).join('');
    $('medal-note').textContent = error;
    if (focused !== undefined) list.querySelector<HTMLElement>(`[data-place="${focused}"]`)?.focus({ preventScroll: true });
  }

  /** Abre la hoja con las medallas ganadas. */
  private choose(slot: number): void {
    this.slot = slot;
    const current = (this.draft ?? shownMedals())[slot];
    const earned = earnedMedals();
    $('medal-picks').innerHTML = earned.map((m) => `<button data-medal="${m.id}" aria-label="${MEDALS[m.id].name}, ${LEVELS[levelOf(m) - 1].name}"${m.id === current ? ' aria-current="true"' : ''}>${medalImage(m.id, levelOf(m))}</button>`).join('');
    $('medal-none').textContent = earned.length ? '' : account.profile ? 'Todavía no ganas medallas.' : 'Crea tu cuenta para ganar medallas.';
    $('medal-clear').classList.toggle('hidden', !current);
    this.screens.open('medal');
  }

  /** Pone la medalla en el lugar elegido. Si ya estaba en otro, cambian de lugar. */
  private put(id: string | null): void {
    this.screens.close('medal');
    const list = [...(this.draft ?? shownMedals())];
    if (list[this.slot] === id) return;
    const from = id === null ? -1 : list.indexOf(id);
    if (from >= 0) list[from] = list[this.slot];
    list[this.slot] = id;
    this.draft = list;
    this.render();
    void this.save();
  }

  /** Un envío a la vez: si se sigue cambiando, al terminar manda lo último. */
  private async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    let status = 200;
    for (let sent: Shown | null = null; status === 200 && this.draft && sent !== this.draft;) {
      sent = this.draft;
      status = await account.setShownMedals(sent);
    }
    this.saving = false;
    this.draft = null;
    this.render(status === 200 ? '' : status === 0 ? 'Sin conexión con el servidor. Intenta de nuevo.' : 'No se pudo guardar. Intenta de nuevo.');
  }

  private renderAll(): void {
    $('medals-note').textContent = account.profile ? '' : 'Crea tu cuenta para ganar medallas.';
    $('medals-all').innerHTML = allMedals().map((m) => this.row(m)).join('');
  }

  private row(m: Medal): string {
    const { name, how, progress, step } = MEDALS[m.id];
    const level = levelOf(m);
    const last = Math.min(m.levels.length, LEVELS.length);
    const next = level < last ? m.levels[level] : undefined;
    const text = progress ? progress(m.value, account.profile?.runs ?? 0)
      : next ? `${formatScore(m.value)} de ${formatScore(next)} para ${LEVELS[level].name}` : `${formatScore(m.value)}. Nivel máximo`;
    const bar = progress ? '' : `<span class="medal-bar" aria-hidden="true"><i style="width:${next ? Math.min(100, (m.value / next) * 100) : 100}%"></i></span>`;
    const steps = LEVELS.slice(0, last).map((l, i) => `<li class="${i < level ? 'on' : ''}">${medalImage(m.id, i + 1, false)}<small>${l.name}</small><small>${step ? step[i] : short(m.levels[i])}</small></li>`).join('');
    return `<li class="medal-row"><div class="medal-head">${medalImage(m.id, level)}<div><b>${name}</b><p>${how}</p></div></div>
      ${bar}<p class="medal-next">${text}</p><ol class="medal-steps" style="--steps:${last}">${steps}</ol></li>`;
  }
}
