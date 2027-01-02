import type { LeaderboardEntry, RewardRef } from '../core/types.js';
import { API_BASE, DEFAULT_NAME, account } from '../core/account.js';
import { formatScore } from '../core/constants.js';
import { cardBackground, framedShip, rewardClass, rewardTitle } from './rewards.js';

const LEADERBOARD_TIMEOUT_MS = 4000;
let cachedGlobal: { entries: LeaderboardEntry[]; at: number } | null = null;
const CACHE_TTL_MS = 60_000;

export const LOCAL_TOP_LIMIT = 5;
/** Puntajes por jugador en la tabla global; la API aplica el mismo límite. */
const GLOBAL_PER_PLAYER = 1;

export function getLocalLeaderboard(): LeaderboardEntry[] {
  try {
    return JSON.parse(localStorage.getItem('blasto_leaderboard') || '[]');
  } catch {
    return [];
  }
}

export function saveLocalScore(name: string, score: number, designId: string, color: string): LeaderboardEntry[] {
  const lb = getLocalLeaderboard();
  lb.push({ name, score, designId, color, date: Date.now() });
  lb.sort((a, b) => b.score - a.score);
  const trimmed = lb.slice(0, LOCAL_TOP_LIMIT);
  localStorage.setItem('blasto_leaderboard', JSON.stringify(trimmed));
  return trimmed;
}

function withTimeout(ms: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => window.clearTimeout(id) };
}

export async function fetchGlobalLeaderboard(force: boolean = false): Promise<LeaderboardEntry[] | null> {
  if (!force && cachedGlobal && Date.now() - cachedGlobal.at < CACHE_TTL_MS) {
    return cachedGlobal.entries;
  }
  const { signal, cancel } = withTimeout(LEADERBOARD_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/api/get-leaderboard?limit=100`, { signal });
    cancel();
    if (!res.ok) throw new Error('Failed');
    const data = await res.json() as LeaderboardEntry[];
    cachedGlobal = { entries: data, at: Date.now() };
    return data;
  } catch {
    cancel();
    return null;
  }
}

export function submitGlobalScoreAsync(name: string, score: number, designId: string, color: string, runId: string | null): void {
  const { signal, cancel } = withTimeout(LEADERBOARD_TIMEOUT_MS);
  const code = account.code;
  account.scoreSent = fetch(`${API_BASE}/api/submit-score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(code && { Authorization: `Bearer ${code}` }) },
    body: JSON.stringify({ name, score, designId, color, runId }),
    signal,
    keepalive: true,
  })
    .then(async (res) => {
      cachedGlobal = null;
      if (!res.ok) return;
      // Sin `player`, el servidor no pudo comprobar el código.
      const data = await res.json() as { player?: boolean };
      // El código se cambió desde otro dispositivo: el puntaje quedó guardado sin cuenta.
      if (code && data.player === false && account.code === code) account.close();
    })
    .catch(() => undefined)
    .finally(cancel);
}

function escapeHtml(str: string): string {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/** Quién es el jugador en la lista: su nombre con el puntaje de la partida actual o su récord. */
export interface Me {
  name: string;
  score: number;
  best: number;
  designId: string;
  color: string;
  tag?: string;
  reward?: RewardRef;
  avatar?: string;
  card?: string;
}

/** La tabla global junta por nombre, así que el renglón puede llevar el #ID de otra cuenta del jugador. */
function isMine(e: LeaderboardEntry, me: Me): boolean {
  if (e.isMe || (e.tag && e.tag === me.tag)) return true;
  // Con el nombre de fábrica, dos cuentas son dos personas.
  return e.name.toLowerCase() === me.name.toLowerCase() && !(e.tag && e.name === DEFAULT_NAME);
}

const isCurrentRun = (e: LeaderboardEntry, me: Me) => e.isMe === true
  || (e.score === me.score && isMine(e, me));

function message(container: HTMLElement, text: string): void {
  container.innerHTML = `<p class="lb-empty">${text}</p>`;
}

interface RowOptions {
  /** Posición (desde 0) de la primera entrada dentro de la tabla completa. */
  from?: number;
  mine?: (e: LeaderboardEntry, me: Me) => boolean;
  /** Abre el perfil de un jugador. Solo se puede tocar a quien tiene cuenta. */
  onPlayer?: (e: LeaderboardEntry) => void;
}

function renderRows(container: HTMLElement, entries: LeaderboardEntry[], me: Me, { from = 0, mine = isMine, onPlayer }: RowOptions = {}): void {
  container.onclick = onPlayer ? (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('button[data-i]');
    if (row) onPlayer(entries[Number(row.dataset.i)]);
  } : null;
  if (entries.length === 0) {
    message(container, 'Todavía no hay puntajes. Juega una partida para estrenar la tabla.');
    return;
  }
  const hint = onPlayer && entries.some((e) => e.tag) ? '<p class="lb-hint">Toca a un jugador para ver su perfil.</p>' : '';
  container.innerHTML = hint + entries.map((entry, i) => {
    const rank = from + i + 1;
    const cls = `lb-row has-card${rank <= 3 ? ` rank-${rank}` : ''}${mine(entry, me) ? ' current' : ''} ${rewardClass(entry.reward)}`;
    const details = [rewardTitle(entry.reward), entry.tag ? `#${entry.tag}` : ''].filter(Boolean).join(' · ');
    const [open, close] = onPlayer && entry.tag ? [`button data-i="${i}" aria-haspopup="dialog"`, 'button'] : ['div', 'div'];
    return `<${open} class="${cls}">${cardBackground(entry.card)}
      <span class="lb-rank">${rank}</span>
      ${framedShip(entry.designId ?? '', entry.color || '#22d3ee', entry.reward, entry.avatar)}
      <span class="lb-who"><span class="lb-name">${escapeHtml(entry.name)}</span>${details ? `<small>${escapeHtml(details)}</small>` : ''}</span>
      <span class="lb-score">${formatScore(entry.score)}</span>
    </${close}>`;
  }).join('');
}

export function renderLocalLeaderboard(container: HTMLElement, me: Me): void {
  // Aquí casi todo es del mismo jugador: solo resalta su última partida y su récord.
  renderRows(container, getLocalLeaderboard(), me, { mine: (e) => e.name === me.name && (e.score === me.score || e.score === me.best) });
}

export async function renderGlobalLeaderboard(container: HTMLElement, me: Me, onPlayer: (e: LeaderboardEntry) => void): Promise<void> {
  if (!cachedGlobal) message(container, 'Cargando…');
  const data = await fetchGlobalLeaderboard();
  if (!data) {
    message(container, 'No hay conexión con la clasificación global. Intenta más tarde.');
    return;
  }
  renderRows(container, withCurrentEntry(data, me, GLOBAL_PER_PLAYER), me, { onPlayer });
}

/** Tres renglones de la tabla global: el del jugador y sus vecinos. */
export async function renderNearbyGlobal(container: HTMLElement, me: Me): Promise<void> {
  if (!cachedGlobal) message(container, 'Cargando…');
  const data = await fetchGlobalLeaderboard();
  if (!data) {
    message(container, 'Sin conexión con la clasificación global.');
    return;
  }
  const list = withCurrentEntry(data, me);
  const i = list.findIndex((e) => isCurrentRun(e, me));
  const from = Math.max(0, Math.min(list.length - 3, (i < 0 ? list.length : i) - 1));
  renderRows(container, list.slice(from, from + 3), me, { from });
}

/** Agrega la partida actual si la API aún no la trae. Con `limit`, respeta el máximo por jugador. */
function withCurrentEntry(entries: LeaderboardEntry[], me: Me, limit: number = Infinity): LeaderboardEntry[] {
  const data = entries.slice();
  if (me.score > 0 && !data.some((e) => isCurrentRun(e, me))) {
    const mine = data.filter((e) => isMine(e, me));
    if (mine.length >= limit) {
      const lowest = mine[mine.length - 1];
      if (lowest.score >= me.score) return data;
      data.splice(data.indexOf(lowest), 1);
    }
    data.push({
      name: me.name, score: me.score, designId: me.designId, color: me.color, date: Date.now(), isMe: true,
      tag: me.tag, reward: me.reward, avatar: me.avatar, card: me.card,
    });
    data.sort((a, b) => b.score - a.score);
    if (data.length > 100) data.pop();
  }
  return data;
}
