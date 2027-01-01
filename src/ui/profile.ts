// =====================================================
// Pantalla de perfil: tarjeta con rango y datos, medallas,
// marco, avatar y fondo, canje de códigos, juegos de la cuenta
// y acceso desde otros dispositivos.
// =====================================================
import { account, GAME_ID, type Progress, type Slot } from '../core/account.js';
import { formatScore } from '../core/constants.js';
import { soundManager } from '../systems/audio.js';
import { AVATARS } from './avatars.js';
import { icon } from './icons.js';
import { LEVELS, MEDALS, medalImage } from './medals.js';
import { rankImage } from './ranks.js';
import { CARDS, FRAMES, QUALITIES, cardBackground, framedShip, requirement, rewardTitle, type Item } from './rewards.js';
import { bindRadioKeys, checkRadio, type Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

const MASK = '••••-••••-••••';
const OFFLINE = 'Sin conexión con el servidor. Intenta de nuevo.';

const ERRORS: Record<number, string> = {
  0: OFFLINE,
  401: 'Ese código no existe. Revísalo y vuelve a escribirlo.',
  503: OFFLINE,
  404: 'Ese código no es válido o ya se usó.',
  409: 'Ya tienes esta recompensa. Tu código sigue sin usar.',
  429: 'Demasiados intentos. Espera 15 minutos.',
};

/** Todo lo que se puede mostrar, lo tenga o no el jugador. La primera opción de cada uno es no elegir nada. */
const LOOKS: Record<Slot, { none: string; items: Record<string, Item> }> = {
  frame: { none: 'Sin marco', items: FRAMES },
  avatar: { none: 'Tu nave', items: AVATARS },
  card: { none: 'Liso', items: CARDS },
};

const monthYear = (date: string) => new Date(date).toLocaleDateString('es-MX', { month: 'short', year: 'numeric' });

export interface ProfileHost {
  ship: () => { design: string; color: string };
  name: () => string;
  /** Récord de este dispositivo. */
  best: () => number;
  /** El jugador pidió crear su cuenta. */
  onCreate: () => void;
  /** Hay datos nuevos de la cuenta: su nombre y su récord. */
  onSync: () => void;
  /** Se borraron los datos de Blasto: falta el progreso de este dispositivo. */
  onErase: () => void;
}

interface CodeForm {
  title: string;
  hint: string;
  submit: (code: string) => Promise<number>;
  done: string;
  /** Después de cerrar la hoja, si todo salió bien. */
  then?: () => void;
}

export class ProfileScreen {
  private codeVisible = false;
  private slot: Slot = 'frame';
  /** Lo que se está probando sin tenerlo. Solo se ve aquí: no se guarda ni se envía. */
  private trying: Partial<Record<Slot, string>> = {};
  /** Aviso en la tarjeta: por qué no se pudo cambiar algo. */
  private note = '';
  private codeForm: CodeForm | null = null;
  private confirmed: (() => void) | null = null;

  constructor(private readonly screens: Screens, private readonly host: ProfileHost) {
    const on = (id: string, fn: () => void, sound: 'menu_click' | 'menu_back' = 'menu_click') =>
      $(id).addEventListener('click', () => { soundManager.play(sound); fn(); });

    screens.add('profile', { el: $('profile-screen'), cover: true, focus: '#profile-back', back: () => screens.close('profile') });
    screens.addSheet('code', 'code-sheet', 'input');
    screens.addSheet('confirm', 'confirm-sheet', '#confirm-no');
    on('profile-back', () => screens.back(), 'menu_back');
    on('code-cancel', () => screens.back(), 'menu_back');
    on('confirm-no', () => screens.back(), 'menu_back');
    on('confirm-yes', () => { screens.close('confirm'); this.confirmed?.(); });

    on('redeem-btn', () => this.askCode({
      title: 'Canjear código',
      hint: `Cada código sirve una sola vez y la recompensa se queda en tu cuenta.${account.profile ? '' : ' Como no tienes una, se creará con tu nombre.'}`,
      submit: async (code) => (await account.create(host.name()) ? account.redeem(code) : 0),
      done: 'Recompensa agregada a tu cuenta.',
    }));
    on('signin-btn', () => this.askSignIn());
    on('create-btn', () => host.onCreate());
    $('code-form').addEventListener('submit', (e) => { e.preventDefault(); void this.sendCode(); });

    on('secret-show', () => { this.codeVisible = !this.codeVisible; this.render(); });
    on('secret-copy', async () => {
      const status = await this.copyCode();
      // Si no se pudo copiar, queda a la vista.
      if (!account.codeSeen) this.codeVisible = true;
      this.render(status);
    });
    on('secret-renew', () => this.ask(
      'Cambiar código secreto',
      'El código actual dejará de servir y se cerrará tu cuenta en los demás dispositivos y juegos.',
      'Cambiar',
      async () => {
        const ok = await account.renewCode();
        this.codeVisible = ok;
        this.render(ok ? 'Código nuevo. Guárdalo.' : OFFLINE);
      },
    ));
    on('erase-btn', () => this.ask(
      'Borrar datos de Blasto',
      'Se borran tus puntajes globales, tus recompensas y el progreso de este dispositivo. Los códigos ya canjeados no se recuperan. Tu cuenta y los demás juegos siguen igual. No se puede deshacer.',
      'Borrar datos',
      async () => {
        const ok = await account.eraseGame();
        if (ok) host.onErase();
        this.render(ok ? 'Datos de Blasto borrados.' : OFFLINE);
      },
    ));
    on('delete-btn', () => this.ask(
      'Borrar cuenta',
      `Se borran tu #ID y tus datos en línea de todos los juegos: ${account.profile?.games.filter((g) => g.active).map((g) => g.name).join(', ') || 'ninguno todavía'}. No se puede deshacer.`,
      'Borrar cuenta',
      async () => this.render(await account.remove() ? 'Cuenta borrada.' : OFFLINE),
    ));
    bindRadioKeys($('look-list'));
    const tabs = Array.from($('look-tabs').querySelectorAll<HTMLElement>('.lb-tab'));
    for (const tab of tabs) on(tab.id, () => { this.slot = tab.dataset.slot as Slot; this.note = ''; this.renderCard(); this.renderLooks(); });
    $('look-tabs').addEventListener('keydown', (e) => {
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const next = tabs[(tabs.indexOf(e.target as HTMLElement) + dir + tabs.length) % tabs.length];
      next.click();
      next.focus();
    });
  }

  open(): void {
    this.codeVisible = false;
    this.trying = {};
    this.note = '';
    this.slot = 'frame';
    this.render();
    this.screens.open('profile');
    if (account.profile) void account.refresh().then(() => { this.host.onSync(); this.render(); });
  }

  render(status: string = ''): void {
    const p = account.profile;
    this.renderCard();
    this.renderMedals();
    $('profile-status').textContent = status || (p ? ''
      : 'Crea tu cuenta para tener tu #ID en la clasificación y entrar en otros dispositivos y juegos. No pide correo ni contraseña.');
    $('profile-access').classList.toggle('hidden', !p);
    $('delete-btn').classList.toggle('hidden', !p);
    $('erase-btn').classList.toggle('hidden', !p);
    $('profile-games').classList.toggle('hidden', !p);
    $('game-list').innerHTML = (p?.games ?? [])
      .map((g) => `<li class="${g.active ? 'on' : ''}">${g.url && g.id !== GAME_ID ? `<a href="${g.url}" target="_blank" rel="noopener">${g.name}</a>` : g.name}<span>${g.active ? 'Activa' : 'Sin usar'}</span></li>`).join('');
    $('create-btn').classList.toggle('hidden', !!p);
    $('signin-btn').textContent = p ? 'Entrar a otra cuenta' : 'Ya tengo un código';
    $('secret-code').textContent = this.codeVisible ? account.code : MASK;
    if (this.codeVisible) account.markCodeSeen();
    $('secret-show').textContent = this.codeVisible ? 'Ocultar' : 'Ver';
    this.renderLooks();
  }

  /** Lo activo, con lo que se esté probando encima. */
  private shown(slot: Slot): string | null {
    return this.trying[slot] ?? this.active(slot);
  }

  private active(slot: Slot): string | null {
    const p = account.profile;
    return p ? (slot === 'frame' ? p.reward : p[slot]) : null;
  }

  private owns(slot: Slot, id: string | null): boolean {
    const p = account.profile;
    if (!p) return false;
    return id === null || !requirement(LOOKS[slot].items[id]) || p.rewards.some((r) => r.id === id);
  }

  /** Un marco numerado lleva su número solo si es del jugador. */
  private frameRef(id: string | null): { id: string; number: number | null } | null {
    return id ? account.profile?.rewards.find((r) => r.id === id) ?? { id, number: null } : null;
  }

  private renderCard(): void {
    const p = account.profile;
    const { design, color } = this.host.ship();
    const note = this.note || this.tryingText();
    $('profile-note').textContent = note;
    $('profile-card').classList.toggle('noted', note !== '');
    $('profile-bg').innerHTML = cardBackground(this.shown('card'));
    $('profile-ship').innerHTML = framedShip(design, color, this.frameRef(this.shown('frame')), this.shown('avatar'));
    $('profile-name').textContent = this.host.name();
    $('profile-tag').textContent = p ? `#${p.tag}` : '';

    const rank = p?.rank;
    $('profile-rank').innerHTML = rank?.level ? `${rankImage(rank.level)}<small>${LEVELS[Math.min(rank.level, LEVELS.length) - 1].name}</small>` : '';
    const stats: [string, string][] = [['Récord', formatScore(Math.max(p?.best ?? 0, this.host.best()))]];
    if (p) stats.push(['Partidas', formatScore(p.runs)]);
    if (p?.since) stats.push(['Desde', monthYear(p.since)]);
    if (rank && rank.level < Math.min(rank.levels.length, LEVELS.length)) {
      stats.push([`Para ${LEVELS[rank.level].name}`, formatScore(rank.levels[rank.level])]);
    }
    $('profile-stats').innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }

  private renderMedals(): void {
    const medals = (account.profile?.medals ?? []).filter((m) => Object.prototype.hasOwnProperty.call(MEDALS, m.id));
    $('profile-medals').classList.toggle('hidden', medals.length === 0);
    $('medal-list').innerHTML = medals.map((m) => {
      const level = Math.min(m.level, LEVELS.length);
      return `<li>${medalImage(m.id, level)}<b>${MEDALS[m.id].name}</b><small>${level ? LEVELS[level - 1].name : 'Sin nivel'}</small>${this.progressBar(m)}</li>`;
    }).join('');
  }

  private progressBar(m: Progress): string {
    const next = m.levels[m.level];
    return `<span class="medal-bar" aria-hidden="true"><i style="width:${next ? Math.min(100, (m.value / next) * 100) : 100}%"></i></span>`
      + `<small>${next ? `${formatScore(m.value)} de ${formatScore(next)}` : formatScore(m.value)}</small>`;
  }

  /** Qué se está probando y qué falta para tenerlo. */
  private tryingText(): string {
    const id = this.trying[this.slot];
    if (!id || this.owns(this.slot, id)) return '';
    const item = LOOKS[this.slot].items[id];
    return `Vista previa de ${item.name}. ${requirement(item) || 'Crea tu cuenta para usarlo'}.`;
  }

  private renderLooks(): void {
    for (const tab of $('look-tabs').querySelectorAll<HTMLElement>('.lb-tab')) {
      const on = tab.dataset.slot === this.slot;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    const slot = this.slot;
    const { none, items } = LOOKS[slot];
    const { design, color } = this.host.ship();
    const list = $('look-list');
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    list.innerHTML = '';
    for (const id of [null, ...Object.keys(items)]) {
      const item = id === null ? null : items[id];
      const quality = item?.quality ?? 1;
      const owned = this.owns(slot, id);
      const need = item && !owned ? requirement(item) : '';
      const name = item ? (slot === 'frame' && rewardTitle(this.frameRef(id))) || item.name : none;
      const b = document.createElement('button');
      b.className = `pick-card look-card quality-${quality}${id !== null && this.trying[slot] === id ? ' trying' : ''}`;
      b.dataset.id = id ?? '';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', [name, QUALITIES[quality - 1], need].filter(Boolean).join('. '));
      b.innerHTML = (slot === 'card' ? `<span class="card-swatch has-card">${cardBackground(id)}</span>`
        : framedShip(design, color, slot === 'frame' ? this.frameRef(id) : null, slot === 'avatar' ? id : null))
        + `<span>${name}</span>${need ? icon('lock') : icon('check')}`;
      b.classList.toggle('locked', need !== '');
      b.addEventListener('click', () => { soundManager.play('menu_click'); void this.pick(slot, id); });
      list.append(b);
    }
    checkRadio(list, (el) => el.dataset.id === (this.active(slot) ?? ''));
    if (focused !== undefined) list.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  }

  /** Activa lo que el jugador tiene; lo demás solo se prueba en su tarjeta. */
  private async pick(slot: Slot, id: string | null): Promise<void> {
    this.note = '';
    if (!this.owns(slot, id)) {
      if (id === null) delete this.trying[slot];
      else this.trying[slot] = id;
      this.render();
      return;
    }
    // Se ve de inmediato, mientras responde el servidor.
    if (id === null) delete this.trying[slot];
    else this.trying[slot] = id;
    this.renderCard();
    const status = await account.setLook(slot, id);
    if (this.trying[slot] === (id ?? undefined)) delete this.trying[slot];
    if (status !== 200) this.note = status === 0 ? OFFLINE : 'No se pudo cambiar. Intenta de nuevo.';
    this.render();
  }

  /** Pide el código de una cuenta que ya existe. */
  askSignIn(then?: () => void): void {
    this.askCode({
      title: 'Entra a tu cuenta',
      hint: account.profile
        ? `Este dispositivo dejará la cuenta #${account.profile.tag}. Guarda antes su código secreto o no podrás volver a entrar.`
        : 'Encuentras tu código en Perfil, en tu otro dispositivo o en cualquiera de nuestros juegos.',
      submit: async (code) => {
        const status = await account.signIn(code);
        if (status === 200) this.host.onSync();
        return status;
      },
      done: 'Listo, ya estás en tu cuenta.',
      then,
    });
  }

  private askCode(form: CodeForm): void {
    this.codeForm = form;
    $('code-title').textContent = form.title;
    $('code-hint').textContent = form.hint;
    $('code-error').textContent = '';
    ($('code-input') as HTMLInputElement).value = '';
    this.screens.open('code');
  }

  private async sendCode(): Promise<void> {
    const form = this.codeForm;
    const send = $('code-send') as HTMLButtonElement;
    if (!form || send.disabled) return;
    soundManager.play('menu_click');
    send.disabled = true;
    const status = await form.submit(($('code-input') as HTMLInputElement).value);
    send.disabled = false;
    if (status !== 200) {
      $('code-error').textContent = ERRORS[status] ?? OFFLINE;
      this.render();
      return;
    }
    this.codeVisible = false;
    this.screens.close('code');
    this.render(form.done);
    form.then?.();
  }

  private ask(title: string, text: string, yes: string, action: () => void): void {
    this.confirmed = action;
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yes;
    this.screens.open('confirm');
  }

  /** Copia el código secreto y devuelve qué decirle al jugador. */
  async copyCode(): Promise<string> {
    try {
      await navigator.clipboard.writeText(account.code!);
      account.markCodeSeen();
      return 'Código copiado. No lo compartas: quien lo tenga entra a tu cuenta.';
    } catch {
      return 'No se pudo copiar. Anótalo.';
    }
  }
}
