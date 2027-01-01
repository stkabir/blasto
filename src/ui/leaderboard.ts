import type { LeaderboardEntry } from '../core/types.js';
import { getDesignPreview } from '../entities/player-render.js';
import { formatScore } from '../core/constants.js';

const API_BASE = 'https://api.blasto.pro';
const LEADERBOARD_TIMEOUT_MS = 4000;
let cachedGlobal: { entries: LeaderboardEntry[]; at: number } | null = null;
const CACHE_TTL_MS = 60_000;

export const LOCAL_TOP_LIMIT = 5;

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

export function submitGlobalScoreAsync(name: string, score: number, designId: string, color: string): void {
  const { signal, cancel } = withTimeout(LEADERBOARD_TIMEOUT_MS);
  fetch(`${API_BASE}/api/submit-score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, score, designId, color }),
    signal,
    keepalive: true,
  })
    .then(() => cancel())
    .catch(() => cancel());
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
}

const isMine = (e: LeaderboardEntry, me: Me) => e.isMe === true || (e.name === me.name && (e.score === me.score || e.score === me.best));

function message(container: HTMLElement, text: string): void {
  container.innerHTML = `<p class="lb-empty">${text}</p>`;
}

/** `from` es la posición (desde 0) de la primera entrada dentro de la tabla completa. */
function renderRows(container: HTMLElement, entries: LeaderboardEntry[], me: Me, from: number = 0): void {
  if (entries.length === 0) {
    message(container, 'Todavía no hay puntajes. Juega una partida para estrenar la tabla.');
    return;
  }
  container.innerHTML = entries.map((entry, i) => {
    const rank = from + i + 1;
    const cls = `lb-row${rank <= 3 ? ` rank-${rank}` : ''}${isMine(entry, me) ? ' current' : ''}`;
    return `<div class="${cls}">
      <span class="lb-rank">${rank}</span>
      <span class="lb-ship">${getDesignPreview(entry.designId ?? '', entry.color || '#22d3ee')}</span>
      <span class="lb-name">${escapeHtml(entry.name)}</span>
      <span class="lb-score">${formatScore(entry.score)}</span>
    </div>`;
  }).join('');
}

export function renderLocalLeaderboard(container: HTMLElement, me: Me): void {
  renderRows(container, getLocalLeaderboard(), me);
}

export async function renderGlobalLeaderboard(container: HTMLElement, me: Me): Promise<void> {
  if (!cachedGlobal) message(container, 'Cargando…');
  const data = await fetchGlobalLeaderboard();
  if (!data) {
    message(container, 'No hay conexión con la clasificación global. Intenta más tarde.');
    return;
  }
  renderRows(container, withCurrentEntry(data, me), me);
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
  const i = list.findIndex((e) => e.isMe || (e.name === me.name && e.score === me.score));
  const from = Math.max(0, Math.min(list.length - 3, (i < 0 ? list.length : i) - 1));
  renderRows(container, list.slice(from, from + 3), me, from);
}

function withCurrentEntry(entries: LeaderboardEntry[], me: Me): LeaderboardEntry[] {
  const data = entries.slice();
  if (me.score > 0 && !data.some((e) => e.name === me.name && e.score === me.score)) {
    data.push({ name: me.name, score: me.score, designId: me.designId, color: me.color, date: Date.now(), isMe: true });
    data.sort((a, b) => b.score - a.score);
    if (data.length > 100) data.pop();
  }
  return data;
}
