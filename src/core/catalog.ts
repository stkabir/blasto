// =====================================================
// Marcos, avatares y fondos que se agregan desde el panel,
// sin publicar otra versión, y los productos de la tienda.
// Del catálogo se guarda la última copia, para tenerlo sin
// conexión.
// =====================================================
import type { Slot } from './account.js';

const PANEL = 'https://panel.bibi.staytruemx.com';
const STORE = `${PANEL}/tienda/blasto`;
const KEY = 'blasto_catalog';
const TIMEOUT_MS = 6000;
const SLOTS: readonly Slot[] = ['frame', 'avatar', 'card'];

export interface RemoteItem {
  id: string;
  slot: Slot;
  name: string;
  quality: 1 | 2 | 3;
  /** Puntaje que lo desbloquea: 0 es para todos y null no se gana jugando. */
  points: number | null;
  /** A la venta en este momento. */
  store: boolean;
  image: string;
}

/** Algo de lo que trae un producto. Lo que un juego incluye en su código llega sin imagen. */
export interface ProductItem {
  game: string;
  id: string;
  name: string;
  slot: Slot | null;
  quality: 1 | 2 | 3;
  image: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  /** Pesos mexicanos. */
  price: number;
  items: ProductItem[];
}

type Raw = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const isQuality = (value: unknown): value is 1 | 2 | 3 => value === 1 || value === 2 || value === 3;

/** La dirección de una imagen del panel, lista para usarse en HTML y CSS. null si es de otro lado. */
export function panelImage(raw: unknown, folder: 'arte' | 'avatares'): string | null {
  try {
    const url = new URL(raw as string);
    return url.origin === PANEL && url.pathname.startsWith(`/tienda/${folder}/`) ? url.href.replace(/'/g, '%27') : null;
  } catch {
    return null;
  }
}

/** null para lo que esta versión no sabe mostrar. */
function parseItem(raw: unknown): RemoteItem | null {
  const { id, slot: place, name, quality, points, store, image } = (raw ?? {}) as Raw;
  const slot = SLOTS.find((s) => s === place);
  // El prefijo evita que uno remoto tape a los que trae el juego.
  if (!slot || typeof id !== 'string' || id.length > 32 || !/^[a-z0-9-]+$/.test(id) || !id.startsWith(`${slot}-`)) return null;
  if (!text(name) || !isQuality(quality)) return null;
  if (points !== null && !(Number.isInteger(points) && (points as number) >= 0)) return null;
  const url = panelImage(image, 'arte');
  return url === null ? null : { id, slot, name: text(name), quality, points: points as number | null, store: store === true, image: url };
}

/** null si esto no es un catálogo. */
export function parseCatalog(raw: unknown): RemoteItem[] | null {
  const list = (raw as Raw | null)?.items;
  if (!Array.isArray(list)) return null;
  const found = new Map<string, RemoteItem>();
  for (const item of list.map(parseItem)) if (item && !found.has(item.id)) found.set(item.id, item);
  return [...found.values()];
}

function parseProduct(raw: unknown): Product | null {
  const { id, name, description, price, items: list } = (raw ?? {}) as Raw;
  if (typeof id !== 'string' || !id || !text(name) || !Number.isInteger(price) || (price as number) <= 0 || !Array.isArray(list) || !list.length) return null;
  const parsed = (list as Raw[]).map((i): ProductItem => ({
    game: text(i?.game), id: text(i?.id), name: text(i?.name),
    slot: SLOTS.find((s) => s === i?.slot) ?? null,
    quality: isQuality(i?.quality) ? i.quality : 1,
    image: panelImage(i?.image, 'arte'),
  }));
  return parsed.every((i) => i.game && i.id) ? { id, name: text(name), description: text(description), price: price as number, items: parsed } : null;
}

export function parseProducts(raw: unknown): Product[] | null {
  const list = (raw as Raw | null)?.products;
  return Array.isArray(list) ? list.map(parseProduct).filter((p) => p !== null) : null;
}

/** Cuánto menos cuesta el paquete que comprar por separado todo lo que trae. 0 si algo no se vende suelto. */
export function saving(pack: Product, products: Product[]): number {
  if (pack.items.length < 2) return 0;
  let apart = 0;
  for (const { game, id } of pack.items) {
    const prices = products.filter((p) => p.items.length === 1 && p.items[0].game === game && p.items[0].id === id).map((p) => p.price);
    if (!prices.length) return 0;
    apart += Math.min(...prices);
  }
  return Math.max(0, apart - pack.price);
}

async function read(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function saved(): RemoteItem[] {
  try {
    return parseCatalog({ items: JSON.parse(localStorage.getItem(KEY) ?? 'null') }) ?? [];
  } catch {
    return [];
  }
}

let items = saved();

export const remoteItems = (): readonly RemoteItem[] => items;
export const remoteItem = (id?: string | null): RemoteItem | undefined => items.find((i) => i.id === id);

/** Trae el catálogo actual. Si no se puede, queda el último. */
export async function refreshCatalog(): Promise<void> {
  const next = parseCatalog(await read(`${STORE}/articulos`));
  if (!next) return;
  items = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* Sin espacio: se vuelve a pedir la próxima vez. */ }
}

/** Lo que hay a la venta, o null sin conexión. */
export const fetchProducts = async (): Promise<Product[] | null> => parseProducts(await read(STORE));
