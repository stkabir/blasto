// =====================================================
// Pantalla de perfil: nombre, #ID, marco, canje de códigos,
// juegos de la cuenta y acceso desde otros dispositivos.
// =====================================================
import { account } from '../core/account.js';
import { soundManager } from '../systems/audio.js';
import { framedShip, rewardClass, rewardTitle } from './rewards.js';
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

export interface ProfileHost {
  ship: () => { design: string; color: string };
  name: () => string;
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
}

export class ProfileScreen {
  private codeVisible = false;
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
      hint: 'Cada código sirve una sola vez y la recompensa se queda en tu cuenta.',
      submit: async (code) => (await account.create(host.name()) ? account.redeem(code) : 0),
      done: 'Recompensa agregada a tu cuenta.',
    }));
    on('signin-btn', () => this.askCode({
      title: 'Entrar con mi código',
      hint: account.profile
        ? `Este dispositivo dejará la cuenta #${account.profile.tag}. Guarda antes su código secreto o no podrás volver a entrar.`
        : 'Lo encuentras en Perfil, en tu otro dispositivo o en cualquiera de nuestros juegos.',
      submit: async (code) => {
        const status = await account.signIn(code);
        if (status === 200) host.onSync();
        return status;
      },
      done: 'Listo, ya estás en tu cuenta.',
    }));
    on('create-btn', async () => this.render(await account.create(host.name()) ? 'Cuenta creada.' : OFFLINE));
    $('code-form').addEventListener('submit', (e) => { e.preventDefault(); void this.sendCode(); });

    on('secret-show', () => { this.codeVisible = !this.codeVisible; this.render(); });
    on('secret-copy', () => void this.copyCode());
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
    bindRadioKeys($('reward-list'));
  }

  open(): void {
    this.codeVisible = false;
    this.render();
    this.screens.open('profile');
    if (account.profile) void account.refresh().then(() => { this.host.onSync(); this.render(); });
  }

  render(status: string = ''): void {
    const p = account.profile;
    const { design, color } = this.host.ship();
    const reward = account.shownReward;
    $('profile-ship').innerHTML = framedShip(design, color, reward);
    $('profile-name').textContent = this.host.name();
    $('profile-tag').textContent = p ? `#${p.tag}` : '';
    const title = $('profile-reward');
    title.textContent = rewardTitle(reward);
    title.className = rewardClass(reward);

    $('profile-status').textContent = status || (p ? '' : account.closed
      ? 'No hay una cuenta abierta en este dispositivo. Tus puntajes se envían sin #ID.'
      : 'Tu cuenta se crea sola al jugar la primera partida.');
    $('profile-access').classList.toggle('hidden', !p);
    $('delete-btn').classList.toggle('hidden', !p);
    $('erase-btn').classList.toggle('hidden', !p);
    $('profile-games').classList.toggle('hidden', !p);
    $('game-list').innerHTML = (p?.games ?? [])
      .map((g) => `<li class="${g.active ? 'on' : ''}">${g.name}<span>${g.active ? 'Activa' : 'Sin usar'}</span></li>`).join('');
    $('create-btn').classList.toggle('hidden', !account.closed);
    $('signin-btn').textContent = p ? 'Entrar a otra cuenta' : 'Entrar con mi código';
    $('secret-code').textContent = this.codeVisible ? account.code : MASK;
    $('secret-show').textContent = this.codeVisible ? 'Ocultar' : 'Ver';
    this.renderRewards();
  }

  private renderRewards(): void {
    const p = account.profile;
    $('profile-rewards').classList.toggle('hidden', !p?.rewards.length);
    if (!p) return;
    const list = $('reward-list');
    const hadFocus = list.contains(document.activeElement);
    const { design, color } = this.host.ship();
    list.innerHTML = '';
    for (const r of [null, ...p.rewards]) {
      const b = document.createElement('button');
      b.className = 'pick-card';
      b.dataset.id = r?.id ?? '';
      b.setAttribute('role', 'radio');
      b.innerHTML = framedShip(design, color, r);
      const label = document.createElement('span');
      label.textContent = r ? rewardTitle(r) || r.id : 'Sin marco';
      b.append(label);
      b.addEventListener('click', async () => {
        soundManager.play('menu_click');
        checkRadio(list, (el) => el === b);
        const status = await account.showReward(r?.id ?? null);
        this.render(status === 200 ? '' : ERRORS[status] ?? OFFLINE);
      });
      list.append(b);
    }
    checkRadio(list, (el) => el.dataset.id === (p.reward ?? ''));
    if (hadFocus) list.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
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
  }

  private ask(title: string, text: string, yes: string, action: () => void): void {
    this.confirmed = action;
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yes;
    this.screens.open('confirm');
  }

  private async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(account.code!);
      this.render('Código copiado. No lo compartas: quien lo tenga entra a tu cuenta.');
    } catch {
      this.codeVisible = true;
      this.render('No se pudo copiar. Anótalo.');
    }
  }
}
