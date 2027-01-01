// =====================================================
// Hoja de bienvenida: crea la cuenta a la vista del jugador.
// Se abre mientras el jugador no decida si quiere cuenta, y
// desde las invitaciones del Perfil y del fin de partida.
// También muestra el código de una cuenta que se creó sola.
// =====================================================
import { DEFAULT_NAME, account, cleanName } from '../core/account.js';
import { soundManager } from '../systems/audio.js';
import type { ProfileScreen } from './profile.js';
import type { Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

type Step = 'name' | 'account' | 'later';

export interface WelcomeHost {
  /** Nombre que aparece escrito al abrir. */
  name: () => string;
  setName: (name: string) => void;
}

export class WelcomeSheet {
  private step: Step = 'name';
  private first = false;
  private busy = false;
  /** Nombre que ya usa otra cuenta: se avisó, y volver a enviarlo la crea de todos modos. */
  private taken = '';
  private done: () => void = () => undefined;

  constructor(private readonly screens: Screens, private readonly profile: ProfileScreen, private readonly host: WelcomeHost) {
    const on = (id: string, fn: () => void, sound: 'menu_click' | 'menu_back' = 'menu_click') =>
      $(id).addEventListener('click', () => { soundManager.play(sound); fn(); });

    screens.add('welcome', { el: $('welcome-sheet'), focus: 'input:not(.hidden), #welcome-send', back: () => this.close() });
    on('welcome-skip', () => this.close(), 'menu_back');
    on('welcome-signin', () => this.profile.askSignIn(() => this.close()));
    on('welcome-copy', async () => { $('welcome-note').textContent = await this.profile.copyCode(); });
    $('welcome-form').addEventListener('submit', (e) => {
      e.preventDefault();
      soundManager.play('menu_click');
      if (this.step === 'name') void this.create();
      else this.close();
    });
  }

  /** `first`: salir sin cuenta significa que el jugador no la quiere por ahora. */
  open(done: () => void, first: boolean = false): void {
    this.first = first;
    this.done = done;
    this.taken = '';
    const name = this.host.name();
    ($('welcome-name') as HTMLInputElement).value = first && name === DEFAULT_NAME ? '' : name;
    this.show(account.profile ? 'account' : 'name');
    // La primera vez sin foco: el teclado taparía la explicación.
    this.screens.open('welcome', !first);
  }

  private close(): void {
    if (this.busy) return;
    if (this.first && !account.profile && this.step !== 'later') account.decline();
    this.screens.close('welcome');
    this.done();
  }

  private show(step: Step, error: string = ''): void {
    this.step = step;
    const p = account.profile;
    const named = step === 'name';
    const taken = named && this.taken !== '';
    $('welcome-title').textContent = taken ? '¿Ya tienes cuenta?' : named ? (this.first ? '¡Te damos la bienvenida!' : 'Crea tu cuenta')
      : step === 'account' ? `${p!.name} #${p!.tag}` : 'Sin conexión';
    $('welcome-hint').textContent = taken
      ? `Ya hay una cuenta con el nombre ${this.taken}. Si es tuya, entra con tu código: está en Perfil, en tu otro dispositivo. Si no, usa otro nombre, porque en la clasificación compartirían lugar.`
      : named
      ? 'Con tu nombre se crea tu cuenta. Sirve en todos nuestros juegos y no pide correo ni contraseña.'
      : step === 'account'
        ? 'Este es tu código secreto. Guárdalo: es la única forma de recuperar tu cuenta o de entrar en otro dispositivo. No lo compartas.'
        : 'No pudimos crear tu cuenta ahora. Puedes jugar: se creará en tu próxima partida con conexión.';
    $('welcome-note').textContent = '';
    $('welcome-error').textContent = error;
    $('welcome-skip').textContent = this.first ? 'Jugar sin cuenta' : 'Ahora no';
    $('welcome-send').textContent = taken ? 'Crear cuenta nueva' : named ? 'Crear cuenta' : step === 'account' ? 'Listo' : 'Jugar';
    // Si ya hay una con ese nombre, lo más probable es que sea suya.
    $('welcome-signin').classList.toggle('strong', taken);
    $('welcome-send').classList.toggle('strong', !taken);
    for (const id of ['welcome-name', 'welcome-signin', 'welcome-skip']) $(id).classList.toggle('hidden', !named);
    // Oculto y obligatorio, el campo impediría enviar el formulario.
    ($('welcome-name') as HTMLInputElement).disabled = !named;
    $('welcome-code').textContent = step === 'account' ? account.code : '';
    for (const id of ['welcome-code', 'welcome-copy']) $(id).classList.toggle('hidden', step !== 'account');
    if (step === 'account') account.markCodeSeen();
  }

  private async create(): Promise<void> {
    if (this.busy) return;
    const name = cleanName(($('welcome-name') as HTMLInputElement).value);
    if (!name) { this.show('name', 'Usa letras o números.'); return; }
    this.busy = true;
    const buttons = Array.from($('welcome-form').querySelectorAll('button'));
    for (const b of buttons) b.disabled = true;
    const taken = name !== this.taken && await account.nameTaken(name);
    if (!taken) this.host.setName(name);
    const ok = !taken && await account.open(name);
    for (const b of buttons) b.disabled = false;
    this.busy = false;
    this.taken = taken ? name : '';
    if (taken) this.show('name');
    else if (ok) this.show('account');
    else if (this.first) this.show('later');
    else this.show('name', 'No pudimos crear tu cuenta. Revisa tu conexión e intenta de nuevo.');
  }
}
