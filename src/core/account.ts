// =====================================================
// Cuenta del jugador. Se crea sola en la primera partida.
// El código secreto es la única llave: quien lo tiene entra
// desde cualquier dispositivo. El #ID público no da acceso.
// =====================================================

// ?api=local usa la API del propio equipo. Solo acepta ese valor: una dirección
// libre en el enlace permitiría mandar el código secreto a otro servidor.
export const API_BASE = new URLSearchParams(location.search).get('api') === 'local'
  ? 'http://localhost:3000'
  : 'https://api.blasto.pro';

const KEY = 'blasto_account';
/** La cuenta se cerró aquí (código cambiado o cuenta borrada): no se crea otra sin que lo pidan. */
const CLOSED_KEY = 'blasto_accountClosed';
const TIMEOUT_MS = 6000;

export interface OwnedReward {
  id: string;
  number: number | null;
}

export interface Profile {
  tag: string;
  name: string;
  best: number;
  /** Recompensa que se muestra en la tabla. */
  reward: string | null;
  rewards: OwnedReward[];
}

interface Account {
  code: string;
  profile: Profile;
}

/** `status` 0 = sin conexión. */
interface Reply<T> {
  status: number;
  data: T | null;
}

class AccountStore {
  private account: Account | null;
  private creating: Promise<boolean> | null = null;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Account | null;
      this.account = saved?.code && saved.profile?.tag ? saved : null;
    } catch {
      this.account = null;
    }
  }

  get profile(): Profile | null { return this.account?.profile ?? null; }
  get code(): string | null { return this.account?.code ?? null; }
  get closed(): boolean { return !this.account && localStorage.getItem(CLOSED_KEY) !== null; }

  /** Recompensa visible, con su número. */
  get shownReward(): OwnedReward | undefined {
    const p = this.profile;
    return p?.rewards.find((r) => r.id === p.reward);
  }

  /** Crea la cuenta si falta. Devuelve false si no se pudo. */
  create(name: string): Promise<boolean> {
    if (this.account) return Promise.resolve(true);
    this.creating ??= this.request<{ code: string; player: Profile }>('POST', '/players', { name }).then(({ data }) => {
      this.creating = null;
      // Mientras respondía se pudo entrar con un código: esa cuenta manda.
      if (data && !this.account) this.save({ code: data.code, profile: data.player });
      return this.account !== null;
    });
    return this.creating;
  }

  async refresh(): Promise<void> {
    this.update(await this.request<{ player: Profile }>('GET', '/me'));
  }

  /** Entra con el código de otra cuenta. Devuelve el status HTTP. */
  async signIn(code: string): Promise<number> {
    const { status, data } = await this.request<{ player: Profile }>('GET', '/me', undefined, code);
    if (data) this.save({ code: code.trim().toUpperCase(), profile: data.player });
    return status;
  }

  async renewCode(): Promise<boolean> {
    const { data } = await this.request<{ code: string }>('POST', '/me/code');
    if (!data || !this.account) return false;
    this.save({ ...this.account, code: data.code });
    return true;
  }

  async redeem(code: string): Promise<number> {
    return this.update(await this.request<{ player: Profile }>('POST', '/redeem', { code }));
  }

  async showReward(reward: string | null): Promise<number> {
    return this.update(await this.request<{ player: Profile }>('POST', '/me/reward', { reward }));
  }

  async remove(): Promise<boolean> {
    const { status } = await this.request('DELETE', '/me');
    if (status === 200) this.close();
    return status === 200;
  }

  /** Abre una partida en el servidor, que mide su duración. null = sin conexión o sin cuenta. */
  async startRun(name: string): Promise<string | null> {
    if (this.closed || !(await this.create(name))) return null;
    return (await this.request<{ runId: string }>('POST', '/runs')).data?.runId ?? null;
  }

  close(): void {
    this.account = null;
    localStorage.removeItem(KEY);
    localStorage.setItem(CLOSED_KEY, '1');
  }

  private save(account: Account): void {
    this.account = account;
    localStorage.setItem(KEY, JSON.stringify(account));
    localStorage.removeItem(CLOSED_KEY);
  }

  private update({ status, data }: Reply<{ player: Profile }>): number {
    if (data && this.account) this.save({ ...this.account, profile: data.player });
    return status;
  }

  private async request<T>(method: string, path: string, body?: unknown, code: string | null = this.code): Promise<Reply<T>> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(code && { Authorization: `Bearer ${code}` }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      // El código guardado dejó de servir: alguien lo cambió desde otro dispositivo.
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
