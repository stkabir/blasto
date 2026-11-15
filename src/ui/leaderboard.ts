import type { LeaderboardEntry } from '../core/types.js';
import { getDesignSVG } from '../core/utils.js';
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

function renderLeaderboardRows(
  container: HTMLElement,
  entries: LeaderboardEntry[],
  currentName: string,
  currentScore: number,
  showShip: boolean,
): void {
  container.innerHTML = '';
  if (!entries || entries.length === 0) {
    container.innerHTML = '<div class="lb-empty">Sin puntuaciones aún</div>';
    return;
  }
  entries.forEach((entry, i) => {
    const row = document.createElement('div');
    row.className = 'lb-row';
    const isCurrent = entry.isMe === true || (entry.name === currentName && entry.score === currentScore);
    if (isCurrent) row.classList.add('current');
    if (i === 0) row.classList.add('rank-1');
    else if (i === 1) row.classList.add('rank-2');
    else if (i === 2) row.classList.add('rank-3');
    else if (i <= 4) row.classList.add('rank-top5');
    else if (i <= 9) row.classList.add('rank-top10');
    else if (i <= 19) row.classList.add('rank-top20');
    else if (i <= 49) row.classList.add('rank-top50');
    else if (i <= 99) row.classList.add('rank-top100');
    let shipHtml = '';
    if (showShip && entry.designId) {
      const color = entry.color || '#22d3ee';
      shipHtml = `<span class="lb-ship">${getDesignSVG(entry.designId, color)}</span>`;
    }
    const medals = ['🥇', '🥈', '🥉'];
    const rankDisplay = i < 3 ? medals[i] : String(i + 1);
    row.innerHTML = `
      <span class="lb-rank">${rankDisplay}</span>
      ${shipHtml}
      <span class="lb-name">${escapeHtml(entry.name)}</span>
      <span class="lb-score">${formatScore(entry.score)}</span>
    `;
    container.appendChild(row);
  });
}

export function renderLocalLeaderboard(container: HTMLElement, currentName: string, currentScore: number): void {
  const lb = getLocalLeaderboard();
  renderLeaderboardRows(container, lb, currentName, currentScore, true);
}

export async function renderGlobalLeaderboard(
  container: HTMLElement,
  currentName: string,
  currentScore: number,
  currentDesignId: string,
  currentColor: string,
): Promise<void> {
  container.innerHTML = '<div class="lb-loading">Cargando...</div>';
  const data = await fetchGlobalLeaderboard();
  if (!data) {
    container.innerHTML = '<div class="lb-empty">No disponible</div>';
    return;
  }

  renderLeaderboardRows(container, withCurrentEntry(data, currentName, currentScore, currentDesignId, currentColor), currentName, currentScore, true);
}

export function renderGlobalLeaderboardFromCache(
  container: HTMLElement,
  currentName: string,
  currentScore: number,
  currentDesignId: string,
  currentColor: string,
): void {
  if (!cachedGlobal) {
    container.innerHTML = '<div class="lb-loading">Cargando...</div>';
    return;
  }
  const data = withCurrentEntry(cachedGlobal.entries, currentName, currentScore, currentDesignId, currentColor);
  renderLeaderboardRows(container, data, currentName, currentScore, true);
}

function withCurrentEntry(
  entries: LeaderboardEntry[],
  currentName: string,
  currentScore: number,
  currentDesignId: string,
  currentColor: string,
): LeaderboardEntry[] {
  const data = entries.slice();
  const found = data.some((e) => e.name === currentName && e.score === currentScore);
  if (!found && currentScore > 0) {
    data.push({ name: currentName, score: currentScore, designId: currentDesignId, color: currentColor, date: Date.now(), isMe: true });
    data.sort((a, b) => b.score - a.score);
    if (data.length > 100) data.pop();
  }
  return data;
}
