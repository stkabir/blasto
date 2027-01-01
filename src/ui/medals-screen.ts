// =====================================================
// Pantalla de medallas: cómo se gana cada una, el avance y
// cuáles tres se muestran en el perfil, en qué orden.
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

/** Las que conoce esta versión. Sin cuenta, todas en cero. */
function allMedals(): Medal[] {
  const own = account.profile?.medals ?? [];
  return Object.entries(MEDALS).map(([id, m]) => own.find((o) => o.id === id) ?? { id, value: 0, level: 0, levels: m.levels });
}

/** Los millones no caben enteros debajo de cada nivel. */
const short = (n: number): string => (n >= 1e6 ? `${formatScore(n / 1e6)} M` : formatScore(n));

const levelOf = (m: Progress): number => Math.min(m.level, LEVELS.length);

/** Las elegidas, en orden. Si nunca eligió, las de mayor nivel. */
function shownMedals(): string[] {
  const earned = allMedals().filter((m) => m.level > 0);
  const chosen = account.profile?.shownMedals;
  if (chosen) return chosen.filter((id) => earned.some((m) => m.id === id));
  return earned.sort((a, b) => b.level - a.level).slice(0, SLOTS).map((m) => m.id);
}

const tile = (m: Medal): string => `${medalImage(m.id, levelOf(m))}<b>${MEDALS[m.id].name}</b><small>${LEVELS[levelOf(m) - 1].name}</small>`;

/** Las tres del perfil. */
export function renderShownMedals(): void {
  const medals = allMedals();
  const shown = shownMedals();
  $('medal-list').innerHTML = shown.map((id) => `<li>${tile(medals.find((m) => m.id === id)!)}</li>`).join('');
  const earned = medals.some((m) => m.level > 0);
  $('medal-empty').textContent = shown.length ? '' : earned ? 'No elegiste ninguna para tu perfil.'
    : account.profile ? 'Todavía no ganas ninguna.' : 'Crea tu cuenta para ganarlas.';
}

export class MedalsScreen {
  /** Lo que se ve mientras el servidor guarda. */
  private draft: string[] | null = null;
  private saving = false;

  constructor(private readonly screens: Screens) {
    screens.add('medals', { el: $('medals-screen'), cover: true, focus: '#medals-back', back: () => screens.close('medals') });
    $('medals-back').addEventListener('click', () => { soundManager.play('menu_back'); screens.back(); });
    $('medals-btn').addEventListener('click', () => { soundManager.play('menu_click'); this.open(); });
    $('medals-screen').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!b) return;
      soundManager.play('menu_click');
      this.act(b.dataset.act!, b.dataset.id!);
    });
  }

  private open(): void {
    this.render();
    this.screens.open('medals');
  }

  private act(act: string, id: string): void {
    const list = [...(this.draft ?? shownMedals())];
    const i = list.indexOf(id);
    if (act === 'add' && i < 0 && list.length < SLOTS) list.push(id);
    else if (act === 'remove' && i >= 0) list.splice(i, 1);
    else if ((act === 'left' || act === 'right') && i >= 0) {
      const j = i + (act === 'left' ? -1 : 1);
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
    } else return;
    this.draft = list;
    this.render('', `${act}:${id}`);
    void this.save();
  }

  /** Un envío a la vez: si se sigue cambiando, al terminar manda lo último. */
  private async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    let status = 200;
    for (let sent: string[] | null = null; status === 200 && this.draft && sent !== this.draft;) {
      sent = this.draft;
      status = await account.setShownMedals(sent);
    }
    this.saving = false;
    this.draft = null;
    renderShownMedals();
    this.render(status === 200 ? '' : status === 0 ? 'Sin conexión con el servidor. Intenta de nuevo.' : 'No se pudo guardar. Intenta de nuevo.');
  }

  private render(error = '', used = ''): void {
    const active = document.activeElement as HTMLElement | null;
    const focus = used || (active?.dataset.act && $('medals-screen').contains(active) ? `${active.dataset.act}:${active.dataset.id}` : '');
    const medals = allMedals();
    const shown = this.draft ?? shownMedals();
    const earned = medals.some((m) => m.level > 0);

    $('medals-note').textContent = error || (!account.profile ? 'Crea tu cuenta para ganar medallas.'
      : !earned ? 'Cuando ganes una medalla podrás mostrarla en tu perfil.'
        : shown.length === SLOTS ? 'Ya elegiste tres. Quita una para poner otra.' : 'Elige hasta tres medallas.');
    $('medals-note').classList.toggle('error', error !== '');
    $('medals-shown').classList.toggle('hidden', !earned);
    $('medal-slots').innerHTML = Array.from({ length: SLOTS }, (_, i) => {
      const m = medals.find((o) => o.id === shown[i]);
      if (!m) return '<li class="empty"><small>Vacío</small></li>';
      const arrow = (act: 'left' | 'right', off: boolean) => `<button class="icon-btn" data-act="${act}" data-id="${m.id}" aria-label="Mover ${MEDALS[m.id].name} a la ${act === 'left' ? 'izquierda' : 'derecha'}"${off ? ' disabled' : ''}>${icon(act === 'left' ? 'prev' : 'next')}</button>`;
      return `<li>${tile(m)}<span class="slot-move">${arrow('left', i === 0)}${arrow('right', i === shown.length - 1)}</span></li>`;
    }).join('');
    $('medals-all').innerHTML = medals.map((m) => this.row(m, shown)).join('');

    if (!focus) return;
    const [act, id] = focus.split(':');
    const find = (a: string) => $('medals-screen').querySelector<HTMLElement>(`button[data-act="${a}"][data-id="${id}"]:not(:disabled)`);
    // El botón usado pudo cambiar: de mostrar a quitar, o llegó a la orilla.
    (find(act) ?? find({ add: 'remove', remove: 'add', left: 'right', right: 'left' }[act]!))?.focus({ preventScroll: true });
  }

  private row(m: Medal, shown: string[]): string {
    const { name, how } = MEDALS[m.id];
    const level = levelOf(m);
    const next = level < LEVELS.length ? m.levels[level] : undefined;
    const on = shown.includes(m.id);
    const button = level === 0 ? '' : on ? `<button class="plain-btn" data-act="remove" data-id="${m.id}" aria-label="Quitar ${name} del perfil">Quitar del perfil</button>`
      : `<button class="plain-btn strong" data-act="add" data-id="${m.id}" aria-label="Mostrar ${name} en el perfil"${shown.length >= SLOTS ? ' disabled' : ''}>Mostrar en el perfil</button>`;
    const steps = LEVELS.slice(0, m.levels.length).map((l, i) => `<li class="${i < level ? 'on' : ''}">${medalImage(m.id, i + 1, false)}<small>${l.name}</small><small>${short(m.levels[i])}</small></li>`).join('');
    return `<li class="medal-row"><div class="medal-head">${medalImage(m.id, level)}<div><b>${name}</b><p>${how}</p></div></div>
      <span class="medal-bar" aria-hidden="true"><i style="width:${next ? Math.min(100, (m.value / next) * 100) : 100}%"></i></span>
      <p class="medal-next">${next ? `${formatScore(m.value)} de ${formatScore(next)} para ${LEVELS[level].name}` : `${formatScore(m.value)}. Nivel máximo`}</p>
      <ol class="medal-steps">${steps}</ol>${button}</li>`;
  }
}
