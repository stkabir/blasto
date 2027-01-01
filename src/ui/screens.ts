// =====================================================
// Pila de pantallas del menú. Solo la de arriba recibe
// entrada; Escape y el botón Atrás de Android cierran esa.
// =====================================================

export interface ScreenDef {
  el: HTMLElement;
  /** Tapa por completo lo que hay debajo (una hoja o un panel no lo hace). */
  cover?: boolean;
  /** Selector del elemento que toma el foco al abrir. */
  focus?: string;
  /** Ms sin aceptar entrada al abrir, contra toques que venían de la partida. */
  armMs?: number;
  back: () => void;
  /** Teclas propias; devuelve true si usó la tecla. */
  keys?: (e: KeyboardEvent) => boolean;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled)';

export class Screens {
  private readonly defs = new Map<string, ScreenDef>();
  private stack: { name: string; opener: HTMLElement | null }[] = [];
  private armed = 0;

  /** `onGameKey` recibe el teclado cuando no hay ninguna pantalla abierta. */
  constructor(private readonly onGameKey: (e: KeyboardEvent) => void) {
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  add(name: string, def: ScreenDef): void {
    this.defs.set(name, def);
  }

  /** Hoja que también se cierra al tocar fuera. */
  addSheet(name: string, id: string, focus: string): void {
    const el = document.getElementById(id)!;
    const back = () => this.close(name);
    this.add(name, { el, focus, back });
    el.addEventListener('click', (e) => { if (e.target === el) back(); });
  }

  get top(): string | null {
    return this.stack[this.stack.length - 1]?.name ?? null;
  }

  /** `focus: false` deja el foco libre: al cargar la página nada debe salir resaltado. */
  open(name: string, focus: boolean = true): void {
    if (this.stack.some((s) => s.name === name)) return;
    const active = document.activeElement;
    this.stack.push({ name, opener: active instanceof HTMLElement && active !== document.body ? active : null });
    const def = this.defs.get(name)!;
    window.clearTimeout(this.armed);
    this.armed = 0;
    if (def.armMs) {
      this.armed = window.setTimeout(() => { this.armed = 0; this.sync(); this.focusDefault(); }, def.armMs);
    }
    this.sync();
    if (focus) this.focusDefault();
  }

  /** Cierra la pantalla y las que estén encima; el foco regresa a quien la abrió. */
  close(name: string): void {
    const i = this.stack.findIndex((s) => s.name === name);
    if (i < 0) return;
    const { opener } = this.stack[i];
    this.stack.length = i;
    this.sync();
    if (opener?.isConnected) opener.focus();
  }

  /** Deja abierta solo esta pantalla (o ninguna). */
  reset(name?: string): void {
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.stack = [];
    if (name) this.open(name);
    else this.sync();
  }

  /** Atrás. Devuelve false si no había nada que cerrar. */
  back(): boolean {
    const top = this.top;
    if (!top) return false;
    if (!this.armed) this.defs.get(top)!.back();
    return true;
  }

  private sync(): void {
    const last = this.stack.length - 1;
    let firstVisible = 0;
    this.stack.forEach((s, i) => { if (this.defs.get(s.name)!.cover) firstVisible = i; });
    for (const [name, def] of this.defs) {
      const i = this.stack.findIndex((s) => s.name === name);
      def.el.classList.toggle('hidden', i < firstVisible || i < 0);
      def.el.inert = i !== last || this.armed !== 0;
    }
  }

  private focusDefault(): void {
    const top = this.top;
    const def = top ? this.defs.get(top)! : null;
    if (def?.focus && !def.el.inert) def.el.querySelector<HTMLElement>(def.focus)?.focus({ preventScroll: true });
  }

  private onKey(e: KeyboardEvent): void {
    const top = this.top;
    if (!top) { this.onGameKey(e); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.back();
      return;
    }
    const def = this.defs.get(top)!;
    const target = e.target as HTMLElement;
    if (def.el.inert || target.tagName === 'INPUT') return;
    if (def.keys?.(e)) { e.preventDefault(); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.moveFocus(def, e.key === 'ArrowDown' ? 1 : -1);
    }
  }

  private moveFocus(def: ScreenDef, dir: number): void {
    const items = Array.from(def.el.querySelectorAll<HTMLElement>(FOCUSABLE))
      .filter((el) => el.tabIndex >= 0 && el.offsetParent !== null);
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0 && def.focus) {
      const first = def.el.querySelector<HTMLElement>(def.focus);
      if (first && items.includes(first)) { first.focus(); return; }
    }
    items[(i + dir + items.length) % items.length].focus();
  }
}

/** Patrón de radiogroup: una sola parada de tabulador y las flechas izquierda y derecha eligen. */
export function bindRadioKeys(group: HTMLElement): void {
  group.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const all = Array.from(group.querySelectorAll<HTMLElement>('[role=radio]'));
    const next = all[(all.indexOf(e.target as HTMLElement) + dir + all.length) % all.length];
    next.click();
    next.focus();
  });
}

/** Marca la opción elegida de un radiogroup. */
export function checkRadio(group: HTMLElement, isOn: (el: HTMLElement) => boolean): void {
  group.querySelectorAll<HTMLElement>('[role=radio]').forEach((el) => {
    const on = isOn(el);
    el.setAttribute('aria-checked', String(on));
    el.tabIndex = on ? 0 : -1;
  });
}
