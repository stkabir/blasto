// =====================================================
// Tienda: artículos sueltos y paquetes. Aquí solo se elige;
// se paga en la página de Mercado Pago y el panel entrega la
// compra a la cuenta. Solo existe en la web (HAS_STORE).
// =====================================================
import { GAME_ID, account } from '../core/account.js';
import { fetchProducts, refreshCatalog, saving, type Product, type ProductItem } from '../core/catalog.js';
import { soundManager } from '../systems/audio.js';
import { escapeHtml } from './html.js';
import { HAS_STORE, QUALITIES, cardBackground, findItem, findSlot, framedShip } from './rewards.js';
import type { Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

/** Lo que se fue a pagar, para decir cómo quedó al regresar. */
const BUYING_KEY = 'blasto_buying';
/** Cuántos artículos de un paquete se dibujan; los demás solo se cuentan. */
const SHOWN = 4;
const OFFLINE = 'Sin conexión con la tienda. Intenta de nuevo.';
const price = (pesos: number): string => `$${pesos.toLocaleString('es-MX')}`;

const ERRORS: Record<number, string> = {
  401: 'Tu código secreto cambió o la cuenta se borró. Entra de nuevo en Perfil.',
  404: 'Ese artículo ya no está a la venta.',
  409: 'Ya lo tienes.',
  429: 'Demasiados intentos. Espera unos minutos.',
};

export interface StoreHost {
  ship: () => { design: string; color: string };
  /** Ofrece crear la cuenta y avisa al terminar. */
  onCreate: (done: () => void) => void;
  /** Abre el perfil donde se elige lo comprado. */
  onUse: (item: ProductItem) => void;
}

export class StoreScreen {
  private products: Product[] | null = null;
  private loading = false;
  private busy = false;
  private note = '';

  constructor(private readonly screens: Screens, private readonly host: StoreHost) {
    if (!HAS_STORE) {
      $('store-btn').remove();
      return;
    }
    $('store-btn').classList.remove('hidden');
    screens.add('store', { el: $('store-screen'), cover: true, focus: '#store-back', back: () => screens.close('store') });
    $('store-back').addEventListener('click', () => { soundManager.play('menu_back'); screens.back(); });
    $('store-btn').addEventListener('click', () => { soundManager.play('menu_click'); this.open(); });
    $('store-retry').addEventListener('click', () => { soundManager.play('menu_click'); void this.load(); });
    $('store-list').addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
      const product = this.products?.find((p) => p.id === button?.dataset.id);
      if (!product || this.busy) return;
      soundManager.play('menu_click');
      if (this.owned(product) === product.items.length) this.host.onUse(product.items.find((i) => i.game === GAME_ID) ?? product.items[0]);
      else void this.buy(product);
    });
    // Con el botón Atrás del navegador la página regresa como estaba, sin volver a cargar.
    window.addEventListener('pageshow', (e) => { if (e.persisted) void this.resume(); });
  }

  open(note: string = ''): void {
    this.note = note;
    this.busy = false;
    this.screens.open('store');
    void this.load();
  }

  /** Al volver de pagar: qué pasó con la compra. */
  async resume(): Promise<void> {
    const id = sessionStorage.getItem(BUYING_KEY);
    if (!HAS_STORE || !id) return;
    sessionStorage.removeItem(BUYING_KEY);
    this.open();
    await this.load();
    const product = this.products?.find((p) => p.id === id);
    if (!product) return;
    this.note = this.owned(product) === product.items.length ? `Listo: ${product.name} ya está en tu cuenta.`
      : 'Si ya pagaste, tu compra llega a tu cuenta en unos minutos.';
    this.render();
  }

  private async load(): Promise<void> {
    this.loading = true;
    this.render();
    const mine = Promise.all([refreshCatalog(), account.profile ? account.refresh() : null]);
    const products = await fetchProducts();
    this.loading = false;
    // Sin conexión se queda lo que ya se veía.
    if (products) this.products = products;
    else this.note = OFFLINE;
    this.render();
    // Lo que tiene el jugador pudo cambiar en otro dispositivo.
    await mine;
    if (!this.busy) this.render();
  }

  /** Cuántos artículos del producto tiene. De los que son de otro juego, aquí no se sabe. */
  private owned(product: Product): number {
    const mine = product.items.filter((i) => i.game === GAME_ID && account.profile?.rewards.some((r) => r.id === i.id)).length;
    // Un paquete para varios juegos se entrega completo: tener lo de este es tener todo.
    return mine > 0 && mine === product.items.filter((i) => i.game === GAME_ID).length ? product.items.length : mine;
  }

  private async buy(product: Product): Promise<void> {
    if (!account.profile) {
      this.host.onCreate(() => {
        this.note = account.profile ? 'Tu cuenta está lista. Ahora elige qué comprar.' : '';
        this.render();
      });
      return;
    }
    this.busy = true;
    this.note = 'Abriendo Mercado Pago…';
    this.render();
    const { status, url } = await account.checkout(product.id);
    if (url?.startsWith('https://')) {
      sessionStorage.setItem(BUYING_KEY, product.id);
      location.assign(url);
      return;
    }
    this.busy = false;
    this.note = ERRORS[status] ?? OFFLINE;
    if (status === 409) await account.refresh();
    this.render();
  }

  private render(): void {
    const { products } = this;
    $('store-note').textContent = this.note || (this.loading && !products ? 'Cargando…'
      : products && !products.length ? 'Todavía no hay nada a la venta. Vuelve pronto.'
      : products && !account.profile ? 'Lo que compres se guarda en tu cuenta. Si no tienes una, créala al comprar.' : '');
    $('store-retry').classList.toggle('hidden', this.loading || products !== null);
    $('store-foot').classList.toggle('hidden', !products?.length);
    $('store-list').innerHTML = (products ?? []).map((p) => this.productHtml(p, products!)).join('');
  }

  private productHtml(product: Product, all: Product[]): string {
    const total = product.items.length;
    const owned = this.owned(product);
    const saved = owned ? 0 : saving(product, all);
    const quality = Math.max(...product.items.map((i) => findItem(i.slot ?? findSlot(i.id) ?? 'frame', i.id)?.quality ?? i.quality));
    const more = total - SHOWN;
    const has = owned === total ? 'Ya lo tienes' : owned ? `Tienes ${owned} de ${total}` : saved ? `Ahorras ${price(saved)}` : '';
    return `<li class="store-item quality-${quality}${total > 1 ? ' pack' : ''}">
      <div class="store-art">${product.items.slice(0, SHOWN).map((i) => this.artHtml(i)).join('')}${more > 0 ? `<b class="store-more">+${more}</b>` : ''}</div>
      <div class="store-info">
        <h3>${escapeHtml(product.name)}</h3>
        <small class="store-quality">${total > 1 ? `Paquete de ${total}` : QUALITIES[quality - 1]}</small>
        ${product.description ? `<p>${escapeHtml(product.description)}</p>` : ''}
        ${total > 1 ? `<p>${product.items.map((i) => escapeHtml(i.name)).join(', ')}</p>` : ''}
        ${has ? `<p class="store-has${saved ? ' saving' : ''}">${has}</p>` : ''}
      </div>
      <button class="plain-btn${owned === total ? '' : ' buy'}" data-id="${escapeHtml(product.id)}"${this.busy ? ' disabled' : ''}>${owned === total ? 'Usar' : `Comprar por ${price(product.price)}`}</button>
    </li>`;
  }

  private artHtml(item: ProductItem): string {
    const { design, color } = this.host.ship();
    // Los que trae el juego llegan sin tipo: se buscan por su id.
    const slot = item.slot ?? findSlot(item.id);
    if (item.game !== GAME_ID && !item.image) return '';
    if (slot === 'card') {
      const art = item.image ? `<span class="card-bg"><i style="background:url('${escapeHtml(item.image)}') 50% / cover"></i></span>` : cardBackground(item.id);
      return `<span class="card-swatch has-card">${art}</span>`;
    }
    if (slot === 'frame' && findItem('frame', item.id)) return framedShip(design, color, { id: item.id, number: null });
    if (item.image) return `<span class="ship-frame"><img class="${slot === 'frame' ? 'frame' : 'photo'}" src="${escapeHtml(item.image)}" data-design="${escapeHtml(design)}" data-color="${escapeHtml(color)}" alt=""></span>`;
    return slot === 'avatar' ? framedShip(design, color, null, item.id) : '';
  }
}
