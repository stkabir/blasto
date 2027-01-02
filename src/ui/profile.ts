// =====================================================
// Pantalla de perfil: tarjeta con rango y datos, medallas,
// marco, avatar y fondo, canje de códigos, juegos de la cuenta
// y acceso desde otros dispositivos.
// =====================================================
import { Capacitor } from '@capacitor/core';
import { account, CUSTOM_AVATAR, GAME_ID, type Slot } from '../core/account.js';
import { refreshCatalog } from '../core/catalog.js';
import { formatScore } from '../core/constants.js';
import { squarePhoto } from '../core/photo.js';
import { soundManager } from '../systems/audio.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { LEVELS } from './medals.js';
import { Medals } from './medals-screen.js';
import { monthYear, rankHtml, statsHtml, type Stat } from './player-card.js';
import { HAS_STORE, QUALITIES, cardBackground, findItem, framedShip, itemsOf, requirement, rewardTitle } from './rewards.js';
import { bindRadioKeys, checkRadio, type Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

// Las webs de los otros juegos pueden tener tienda, y Google Play prohíbe llevar de la app
// a un pago externo.
const LINK_GAMES = !Capacitor.isNativePlatform();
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

/** La primera opción de cada lista: no elegir nada. */
const NONE: Record<Slot, string> = { frame: 'Sin marco', avatar: 'Tu nave', card: 'Liso' };

/** Por qué no se pudo cambiar la imagen del jugador. */
const PHOTO_ERRORS: Record<number, string> = {
  403: 'Necesitas tener este artículo para subir tu imagen.',
  413: 'No pudimos usar esa imagen. Prueba con otra.',
  422: 'No pudimos usar esa imagen. Prueba con otra.',
  429: 'Demasiados cambios seguidos. Espera unos minutos.',
};

export interface ProfileHost {
  ship: () => { design: string; color: string };
  name: () => string;
  /** Récord de este dispositivo. */
  best: () => number;
  /** Abre la tienda. */
  onStore: () => void;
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
  private slot: Slot = 'avatar';
  private readonly medals: Medals;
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
    this.medals = new Medals(screens);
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
      'Se borran tus puntajes globales, tus recompensas y el progreso de este dispositivo. Los códigos ya canjeados y lo que compraste no se recuperan. Tu cuenta y los demás juegos siguen igual. No se puede deshacer.',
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
    on('look-store', () => host.onStore());
    on('photo-btn', () => this.choosePhoto());
    on('photo-remove', () => this.ask(
      'Quitar tu imagen',
      'Se borra de tu perfil y de nuestro servidor. Puedes subir otra cuando quieras.',
      'Quitar',
      async () => { this.note = PHOTO_ERRORS[await account.removePhoto()] ?? ''; this.render(); },
    ));
    $('photo-file').addEventListener('change', () => void this.sendPhoto());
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

  open(slot: Slot = 'avatar'): void {
    this.codeVisible = false;
    this.trying = {};
    this.note = '';
    this.slot = slot;
    this.render();
    this.screens.open('profile');
    void refreshCatalog().then(() => this.renderLooks());
    if (account.profile) void account.refresh().then(() => { this.host.onSync(); this.render(); });
  }

  /** Abre el perfil con este artículo a la vista o, si es la imagen del jugador, con el botón para subirla. */
  openLooks(slot: Slot, id: string): void {
    this.open(slot);
    const option = $('look-list').querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    (id === CUSTOM_AVATAR ? $('photo-tools') : option ?? $('looks-title')).scrollIntoView({ block: 'center' });
  }

  render(status: string = ''): void {
    const p = account.profile;
    this.renderCard();
    this.medals.render();
    $('profile-status').textContent = status || (p ? ''
      : 'Crea tu cuenta para tener tu #ID en la clasificación y entrar en otros dispositivos y juegos. No pide correo ni contraseña.');
    $('profile-access').classList.toggle('hidden', !p);
    $('delete-btn').classList.toggle('hidden', !p);
    $('erase-btn').classList.toggle('hidden', !p);
    $('profile-games').classList.toggle('hidden', !p);
    $('game-list').innerHTML = (p?.games ?? [])
      .map((g) => `<li class="${g.active ? 'on' : ''}">${LINK_GAMES && g.url && g.id !== GAME_ID ? `<a href="${g.url}" target="_blank" rel="noopener">${g.name}</a>` : g.name}<span>${g.active ? 'Activa' : 'Sin usar'}</span></li>`).join('');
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
    const item = findItem(slot, id);
    return !item || !requirement(item) || p.rewards.some((r) => r.id === id);
  }

  /** La imagen del jugador o, si no ha subido una, la de muestra. */
  private photo(avatar: string | null): string | null {
    return avatar === CUSTOM_AVATAR ? account.photo ?? (this.trying.avatar === avatar ? findItem('avatar', avatar)?.image ?? null : null) : null;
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
    $('profile-ship').innerHTML = framedShip(design, color, this.frameRef(this.shown('frame')), this.shown('avatar'), this.photo(this.shown('avatar')));
    $('profile-name').textContent = this.host.name();
    $('profile-tag').textContent = p ? `#${p.tag}` : '';

    const rank = p?.rank;
    $('profile-rank').innerHTML = rankHtml(rank?.level ?? 0);
    const stats: Stat[] = [['Récord', formatScore(Math.max(p?.best ?? 0, this.host.best()))]];
    if (p) stats.push(['Partidas', formatScore(p.runs)]);
    if (p?.since) stats.push(['Desde', monthYear(p.since)]);
    if (rank && rank.level < Math.min(rank.levels.length, LEVELS.length)) {
      stats.push([`Para ${LEVELS[rank.level].name}`, formatScore(rank.levels[rank.level])]);
    }
    $('profile-stats').innerHTML = statsHtml(stats);
  }

  /** Qué se está probando y qué falta para tenerlo. */
  private tryingText(): string {
    const id = this.trying[this.slot];
    if (!id || this.owns(this.slot, id)) return '';
    const item = findItem(this.slot, id);
    if (!item) return '';
    return `Vista previa de ${item.name}. ${requirement(item) || 'Crea tu cuenta para usarlo'}.`;
  }

  private renderLooks(): void {
    for (const tab of $('look-tabs').querySelectorAll<HTMLElement>('.lb-tab')) {
      const on = tab.dataset.slot === this.slot;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    const slot = this.slot;
    const { design, color } = this.host.ship();
    const list = $('look-list');
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    list.innerHTML = '';
    for (const id of [null, ...itemsOf(slot, account.profile?.rewards.map((r) => r.id) ?? [])]) {
      const item = id === null ? null : findItem(slot, id);
      const quality = item?.quality ?? 1;
      const owned = this.owns(slot, id);
      const need = item && !owned ? requirement(item) : '';
      const name = item ? (slot === 'frame' && rewardTitle(this.frameRef(id))) || item.name : NONE[slot];
      const b = document.createElement('button');
      b.className = `pick-card look-card quality-${quality}${id !== null && this.trying[slot] === id ? ' trying' : ''}`;
      b.dataset.id = id ?? '';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', [name, QUALITIES[quality - 1], need].filter(Boolean).join('. '));
      b.innerHTML = (slot === 'card' ? `<span class="card-swatch has-card">${cardBackground(id)}</span>`
        : framedShip(design, color, slot === 'frame' ? this.frameRef(id) : null, slot === 'avatar' ? id : null, id === CUSTOM_AVATAR ? account.photo ?? item?.image : null))
        + `<span>${escapeHtml(name)}</span>${need ? icon('lock') : icon('check')}`;
      b.classList.toggle('locked', need !== '');
      b.addEventListener('click', () => { soundManager.play('menu_click'); void this.pick(slot, id); });
      list.append(b);
    }
    checkRadio(list, (el) => el.dataset.id === (this.active(slot) ?? ''));
    this.renderTools();
    if (focused !== undefined) list.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  }

  /** Lo que va debajo de la lista: la imagen del jugador o el camino a la tienda. */
  private renderTools(): void {
    const trying = this.trying[this.slot];
    const item = trying && !this.owns(this.slot, trying) ? findItem(this.slot, trying) : null;
    $('look-store').classList.toggle('hidden', !HAS_STORE || !item?.event || !item.image);
    const mine = this.slot === 'avatar' && account.profile?.rewards.some((r) => r.id === CUSTOM_AVATAR) === true;
    const status = account.profile?.customAvatar.status ?? null;
    $('photo-tools').classList.toggle('hidden', !mine);
    $('photo-status').textContent = this.sending ? 'Subiendo tu imagen…'
      : status === 'pending' ? 'Tu imagen está en revisión. Por ahora solo tú la ves.'
      : status === 'rejected' ? 'Tu última imagen no se aprobó. Puedes subir otra.'
      : status === 'approved' ? '' : 'Sube la imagen que quieras usar de avatar. La revisamos antes de mostrarla a los demás.';
    const change = $('photo-btn') as HTMLButtonElement;
    change.textContent = status ? 'Cambiar imagen' : 'Subir imagen';
    change.disabled = this.sending;
    $('photo-remove').classList.toggle('hidden', !status || this.sending);
  }

  private sending = false;

  private choosePhoto(): void {
    if (!this.sending) ($('photo-file') as HTMLInputElement).click();
  }

  private async sendPhoto(): Promise<void> {
    const input = $('photo-file') as HTMLInputElement;
    const file = input.files?.[0];
    // Vacío, para que elegir otra vez el mismo archivo también cuente.
    input.value = '';
    if (!file || this.sending) return;
    this.sending = true;
    this.note = '';
    this.renderLooks();
    const image = await squarePhoto(file);
    const status = image ? await account.uploadPhoto(image) : 422;
    this.sending = false;
    delete this.trying.avatar;
    if (status !== 200) this.note = PHOTO_ERRORS[status] ?? OFFLINE;
    this.render();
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
    // Todavía no hay imagen que poner.
    if (id === CUSTOM_AVATAR && !account.photo) return this.choosePhoto();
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
