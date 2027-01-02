// =====================================================
// Cuenta del jugador, compartida con los demás juegos.
// Nombre, #ID y código viven en el servicio de cuentas;
// récord y recompensas, en la API de Blasto.
// El código secreto es la única llave. El #ID no da acceso.
// =====================================================
import { dataUrl } from './photo.js';
import type { RewardRef } from './types.js';

// ?api=local usa las API del propio equipo. Solo acepta ese valor: una dirección
// libre en el enlace permitiría mandar el código secreto a otro servidor.
const LOCAL = new URLSearchParams(location.search).get('api') === 'local';
export const API_BASE = LOCAL ? 'http://localhost:3000' : 'https://api.blasto.pro';
const ACCOUNTS_BASE = LOCAL ? 'http://localhost:3001' : 'https://cuentas.staytruemx.com';
export const GAME_ID = 'blasto';
/** El nombre de quien nunca escribió uno. */
export const DEFAULT_NAME = 'Jugador 1';

const KEY = 'blasto_account';
/** Sin cuenta a propósito (no la quiso, cambió el código o la borró): no se crea otra sin que la pidan. */
const CLOSED_KEY = 'blasto_accountClosed';
/** Copia de la imagen en revisión: solo la ve quien la subió, y el servidor no la entrega. */
const PHOTO_KEY = 'blasto_photo';
const TIMEOUT_MS = 6000;
const UPLOAD_TIMEOUT_MS = 30_000;
/** En el lugar del avatar significa "la imagen del jugador". */
export const CUSTOM_AVATAR = 'avatar-propio';

export interface OwnedReward {
  id: string;
  number: number | null;
}

interface Identity {
  tag: string;
  name: string;
  /** Todos los juegos; `active` si la cuenta ya se usó en ese. */
  games: { id: string; name: string; url?: string; active: boolean }[];
}

/** Avance hacia el siguiente nivel: `levels[level]` es lo que pide. */
export interface Progress {
  value: number;
  level: number;
  levels: number[];
}

/** Lo que pertenece solo a Blasto. */
interface GameData {
  best: number;
  /** Marco, avatar y fondo elegidos. */
  reward: string | null;
  avatar: string | null;
  card: string | null;
  /** Lo que ya tiene. Lo gratuito no viene aquí. */
  rewards: OwnedReward[];
  /** Partidas comprobadas por el servidor. */
  runs: number;
  since: string | null;
  rank: Progress | null;
  medals: ({ id: string } & Progress)[];
  /** Las de cada lugar del perfil (null = vacío), o null si nunca eligió. */
  shownMedals: (string | null)[] | null;
  customAvatar: CustomAvatar;
}

export interface CustomAvatar {
  /** La aprobada, que ven todos. */
  image: string | null;
  /** En qué va la última que subió. */
  status: 'pending' | 'approved' | 'rejected' | null;
}

/** Lo que cualquiera puede ver de un jugador. */
export interface PublicPlayer {
  tag: string;
  name: string;
  best: number;
  runs: number;
  since: string;
  reward: RewardRef | null;
  avatar: string | null;
  avatarImage?: string | null;
  card: string | null;
  /** Nivel del rango; 0 = todavía ninguno. */
  rank: number;
  /** Solo las que muestra, en orden. */
  medals: { id: string; level: number }[];
}

export type Slot = 'frame' | 'avatar' | 'card';

export type Profile = Identity & GameData;

interface Account {
  code: string;
  profile: Profile;
  /** Nombre cambiado aquí que el servicio de cuentas aún no recibe. */
  renamed?: boolean;
  /** El jugador ya vio su código: no hace falta recordárselo. */
  codeSeen?: boolean;
}

/** `status` 0 = sin conexión. */
interface Reply<T> {
  status: number;
  data: T | null;
}

const NO_DATA: GameData = { best: 0, reward: null, avatar: null, card: null, rewards: [], runs: 0, since: null, rank: null, medals: [], shownMedals: null, customAvatar: { image: null, status: null } };

/** Deja solo lo que aceptan todos los juegos: 12 letras, números, espacios y . _ - */
export function cleanName(raw: string): string {
  return [...raw.replace(/[^\p{L}\p{N} ._-]/gu, '').trim()].slice(0, 12).join('').trim();
}

class AccountStore {
  private account: Account | null;
  private creating: Promise<boolean> | null = null;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Account | null;
      // Lo guardado por una versión anterior no trae todos los campos.
      this.account = saved?.code && saved.profile?.games ? { ...saved, profile: { ...NO_DATA, ...saved.profile } } : null;
    } catch {
      this.account = null;
    }
  }

  get profile(): Profile | null { return this.account?.profile ?? null; }
  get code(): string | null { return this.account?.code ?? null; }
  get codeSeen(): boolean { return this.account?.codeSeen === true; }
  get closed(): boolean { return !this.account && localStorage.getItem(CLOSED_KEY) !== null; }

  /** Termina cuando el último puntaje llegó al servidor o falló: antes, las medallas saldrían atrasadas. */
  scoreSent: Promise<void> = Promise.resolve();

  /** Recompensa visible, con su número. */
  get shownReward(): OwnedReward | undefined {
    const p = this.profile;
    return p?.rewards.find((r) => r.id === p.reward);
  }

  /** La imagen que subió, como la ve el jugador: la que está en revisión va antes que la aprobada. */
  get photo(): string | null {
    const p = this.profile;
    if (!p) return null;
    if (p.customAvatar.status === 'pending') {
      try {
        const copy = JSON.parse(localStorage.getItem(PHOTO_KEY) ?? 'null') as { tag: string; image: string } | null;
        if (copy?.tag === p.tag && copy.image.startsWith('data:image/')) return copy.image;
      } catch { /* Queda la aprobada. */ }
    }
    return p.customAvatar.image;
  }

  /** Crea la cuenta si falta. Devuelve false si no se pudo. */
  create(name: string): Promise<boolean> {
    if (this.account) return Promise.resolve(true);
    this.creating ??= this.accounts<{ code: string; account: Identity }>('POST', '/accounts', { name }).then(({ data }) => {
      this.creating = null;
      // Mientras respondía se pudo entrar con un código: esa cuenta manda.
      if (data && !this.account) this.save({ code: data.code, profile: { ...data.account, ...NO_DATA } });
      return this.account !== null;
    });
    return this.creating;
  }

  /** ¿Otra cuenta de Blasto usa ese nombre? Sin conexión no se sabe y no estorba. */
  async nameTaken(name: string): Promise<boolean> {
    return (await this.game<{ exists: boolean }>('GET', `/players/exists?name=${encodeURIComponent(name)}`)).data?.exists === true;
  }

  /** Perfil público de otro jugador. Va sin el código secreto: no hace falta. */
  viewPlayer(tag: string): Promise<Reply<{ player: PublicPlayer }>> {
    return this.request(API_BASE, 'GET', `/players/${encodeURIComponent(tag)}`, undefined, null);
  }

  /** Crea la cuenta porque el jugador lo pidió, y la deja activa en Blasto. */
  async open(name: string): Promise<boolean> {
    if (!(await this.create(name))) return false;
    await this.loadGame();
    await this.refresh();
    return true;
  }

  markCodeSeen(): void {
    if (this.account && !this.account.codeSeen) this.save({ ...this.account, codeSeen: true });
  }

  /** El jugador prefiere seguir sin cuenta. */
  decline(): void {
    if (!this.account) localStorage.setItem(CLOSED_KEY, '1');
  }

  /** Trae los cambios hechos en otros dispositivos y juegos. */
  async refresh(): Promise<void> {
    await this.scoreSent;
    if (!this.account) return;
    if (this.account.renamed) await this.sendName();
    const { data } = await this.accounts<{ account: Identity }>('GET', '/me');
    // Con un nombre sin enviar, el del servidor es el viejo.
    if (!data || this.account?.renamed) return;
    this.merge(data.account);
    // Consultar los datos del juego activa la cuenta en él: no se hace si el jugador los borró.
    if (data.account.games.some((g) => g.id === GAME_ID && g.active)) await this.loadGame();
  }

  /** Entra con el código de otra cuenta. Devuelve el status HTTP. */
  async signIn(code: string): Promise<number> {
    const { status, data } = await this.accounts<{ account: Identity }>('GET', '/me', undefined, code);
    if (!data) return status;
    this.save({ code: code.trim().toUpperCase(), codeSeen: true, profile: { ...data.account, ...NO_DATA } });
    await this.loadGame();
    await this.refresh();
    return status;
  }

  async rename(name: string): Promise<void> {
    if (!this.account || this.account.profile.name === name) return;
    this.save({ ...this.account, renamed: true, profile: { ...this.account.profile, name } });
    await this.sendName();
  }

  async renewCode(): Promise<boolean> {
    const { data } = await this.accounts<{ code: string }>('POST', '/me/code');
    if (!data || !this.account) return false;
    this.save({ ...this.account, code: data.code });
    return true;
  }

  async redeem(code: string): Promise<number> {
    return this.update(await this.game<{ player: GameData }>('POST', '/redeem', { code }));
  }

  /** Cambia el marco, el avatar o el fondo. null = ninguno. */
  async setLook(slot: Slot, id: string | null): Promise<number> {
    return this.update(await this.game<{ player: GameData }>('POST', '/me/look', { slot, id }));
  }

  /** Medallas del perfil, una por lugar. */
  async setShownMedals(medals: (string | null)[]): Promise<number> {
    return this.update(await this.game<{ player: GameData }>('POST', '/me/medals', { medals }));
  }

  /** Sube la imagen, ya recortada, y la pone de avatar. Los demás la ven cuando se aprueba. */
  async uploadPhoto(image: Blob): Promise<number> {
    const tag = this.profile?.tag;
    const reply = await this.game<{ player: GameData }>('PUT', '/me/avatar', image);
    if (reply.data) {
      try {
        localStorage.setItem(PHOTO_KEY, JSON.stringify({ tag, image: await dataUrl(image) }));
      } catch { /* Sin espacio: la verá cuando se apruebe. */ }
    }
    return this.update(reply);
  }

  async removePhoto(): Promise<number> {
    const status = this.update(await this.game<{ player: GameData }>('DELETE', '/me/avatar'));
    if (status === 200) localStorage.removeItem(PHOTO_KEY);
    return status;
  }

  /** Avisa de una imagen inapropiada. Va sin el código secreto: no hace falta tener cuenta. */
  async reportPhoto(image: string): Promise<number> {
    return (await this.request(API_BASE, 'POST', '/avatars/report', { image }, null)).status;
  }

  /** Abre el cobro de un producto. `url` es la página donde se paga. */
  async checkout(product: string): Promise<{ status: number; url: string | null }> {
    const { status, data } = await this.game<{ url: string }>('POST', '/store/checkout', { product });
    return { status, url: data?.url ?? null };
  }

  /** Borra los datos en línea de Blasto. La cuenta y los demás juegos siguen igual. */
  async eraseGame(): Promise<boolean> {
    const { status } = await this.game('DELETE', '/me');
    if (status !== 200 || !this.account) return false;
    const games = this.account.profile.games.map((g) => (g.id === GAME_ID ? { ...g, active: false } : g));
    this.merge({ ...NO_DATA, games });
    return true;
  }

  /** Borra la cuenta y sus datos en todos los juegos. */
  async remove(): Promise<boolean> {
    const { status } = await this.accounts('DELETE', '/me');
    if (status === 200) this.close();
    return status === 200;
  }

  /** Abre una partida en el servidor, que mide su duración. null = sin conexión o sin cuenta. */
  async startRun(name: string): Promise<string | null> {
    if (this.closed || !(await this.create(name))) return null;
    return (await this.game<{ runId: string }>('POST', '/runs')).data?.runId ?? null;
  }

  close(): void {
    this.account = null;
    localStorage.removeItem(KEY);
    localStorage.removeItem(PHOTO_KEY);
    localStorage.setItem(CLOSED_KEY, '1');
  }

  private async sendName(): Promise<void> {
    const name = this.account!.profile.name;
    const { status } = await this.accounts('PATCH', '/me', { name });
    if (status === 200 && this.account?.profile.name === name) this.save({ ...this.account, renamed: false });
  }

  private async loadGame(): Promise<void> {
    this.update(await this.game<{ player: GameData }>('GET', '/me'));
  }

  private update({ status, data }: Reply<{ player: GameData }>): number {
    if (data) {
      // El nombre y el #ID también vienen, pero manda el servicio de cuentas.
      const { best, reward, avatar, card, rewards, runs, since, rank, medals, shownMedals, customAvatar } = { ...NO_DATA, ...data.player };
      this.merge({ best, reward, avatar, card, rewards, runs, since, rank, medals, shownMedals, customAvatar });
    }
    return status;
  }

  private merge(changes: Partial<Profile>): void {
    if (this.account) this.save({ ...this.account, profile: { ...this.account.profile, ...changes } });
  }

  private save(account: Account): void {
    this.account = account;
    localStorage.setItem(KEY, JSON.stringify(account));
    localStorage.removeItem(CLOSED_KEY);
  }

  private accounts<T>(method: string, path: string, body?: unknown, code?: string): Promise<Reply<T>> {
    return this.request(ACCOUNTS_BASE, method, path, body, code);
  }

  private game<T>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
    return this.request(API_BASE, method, path, body);
  }

  private async request<T>(base: string, method: string, path: string, body?: unknown, code: string | null = this.code): Promise<Reply<T>> {
    const controller = new AbortController();
    const file = body instanceof Blob;
    const timer = window.setTimeout(() => controller.abort(), file ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/api${path}`, {
        method,
        headers: { 'Content-Type': file ? body.type : 'application/json', ...(code && { Authorization: `Bearer ${code}` }) },
        body: body === undefined ? undefined : file ? body : JSON.stringify(body),
        signal: controller.signal,
      });
      // El código guardado dejó de servir: alguien lo cambió, o borró la cuenta, desde otro lado.
      if (res.status === 401 && code === this.code) this.close();
      return { status: res.status, data: res.ok ? await res.json() as T : null };
    } catch {
      return { status: 0, data: null };
    } finally {
      window.clearTimeout(timer);
    }
  }
}

export const account = new AccountStore();
