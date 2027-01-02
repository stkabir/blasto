// =====================================================
// Perfil público: la hoja que se abre al tocar a un jugador
// en la clasificación. Comparte las piezas de la tarjeta con
// la pantalla Perfil.
// =====================================================
import { account, type PublicPlayer } from '../core/account.js';
import { formatScore } from '../core/constants.js';
import type { LeaderboardEntry, RewardRef } from '../core/types.js';
import { soundManager } from '../systems/audio.js';
import { LEVELS, MEDALS, medalImage } from './medals.js';
import { rankImage } from './ranks.js';
import { cardBackground, framedShip, playerPhoto, rewardTitle } from './rewards.js';
import type { Screens } from './screens.js';

const $ = (id: string) => document.getElementById(id)!;

export type Stat = [label: string, value: string];

export const monthYear = (date: string): string => new Date(date).toLocaleDateString('es-MX', { month: 'short', year: 'numeric' });

export const statsHtml = (stats: Stat[]): string => stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

/** Emblema del rango con su nombre, o nada si todavía no llega al primero. */
export const rankHtml = (level: number): string =>
  (level > 0 ? `${rankImage(level)}<small>${LEVELS[Math.min(level, LEVELS.length) - 1].name}</small>` : '');

/** Las que esta versión conoce: la API puede tener medallas más nuevas. */
const medalsHtml = (medals: PublicPlayer['medals']): string => medals
  .filter((m) => Object.prototype.hasOwnProperty.call(MEDALS, m.id) && m.level > 0)
  .map((m) => `<div class="medal-slot">${medalImage(m.id, m.level)}<b>${MEDALS[m.id].name}</b><small>${LEVELS[Math.min(m.level, LEVELS.length) - 1].name}</small></div>`)
  .join('');

/** Lo que dicen de un jugador tanto el renglón como su perfil. */
interface Look {
  name: string;
  reward?: RewardRef | null;
  avatar?: string | null;
  avatarImage?: string | null;
  card?: string | null;
}

export class PlayerSheet {
  /** Jugador que se está viendo: una respuesta tardía de otro se descarta. */
  private current: LeaderboardEntry | null = null;
  /** La imagen que subió, si la usa. */
  private photo: string | null = null;

  constructor(private readonly screens: Screens) {
    screens.addSheet('player', 'player-sheet', '#player-close');
    $('player-report').addEventListener('click', () => { soundManager.play('menu_click'); void this.report(); });
    $('player-close').addEventListener('click', () => { soundManager.play('menu_back'); screens.back(); });
  }

  /** Pide que se revise otra vez la imagen que subió este jugador. */
  private async report(): Promise<void> {
    const button = $('player-report') as HTMLButtonElement;
    const { photo } = this;
    if (!photo || button.disabled) return;
    button.disabled = true;
    const status = await account.reportPhoto(photo);
    if (this.photo !== photo) return;
    button.disabled = status === 200;
    button.textContent = status === 200 ? 'Gracias. Vamos a revisarla.'
      : status === 429 ? 'Ya reportaste varias. Espera unos minutos.' : 'No se pudo enviar. Intenta de nuevo.';
  }

  /** Muestra de inmediato lo que ya trae el renglón y pide el resto. */
  async open(entry: LeaderboardEntry): Promise<void> {
    this.current = entry;
    this.renderLook(entry, entry);
    $('player-rank').innerHTML = '';
    $('player-stats').innerHTML = statsHtml([['Récord', formatScore(entry.score)]]);
    $('player-medals').innerHTML = '';
    $('player-note').textContent = 'Cargando…';
    this.screens.open('player');

    const { status, data } = await account.viewPlayer(entry.tag!);
    if (this.current !== entry) return;
    if (!data) {
      $('player-note').textContent = status === 404 ? 'Este jugador ya no tiene perfil.'
        : status === 429 ? 'Viste muchos perfiles seguidos. Espera unos minutos.'
        : 'Sin conexión con el servidor. Intenta de nuevo.';
      return;
    }
    const p = data.player;
    this.renderLook(entry, p);
    $('player-rank').innerHTML = rankHtml(p.rank);
    // El renglón puede traer un puntaje mayor, enviado sin cuenta o desde otra con el mismo nombre.
    $('player-stats').innerHTML = statsHtml([
      ['Récord', formatScore(Math.max(p.best, entry.score))],
      ['Partidas', formatScore(p.runs)],
      ['Desde', monthYear(p.since)],
    ]);
    const medals = medalsHtml(p.medals);
    $('player-medals').innerHTML = medals;
    $('player-note').textContent = medals ? '' : 'Todavía no muestra medallas.';
  }

  private renderLook(entry: LeaderboardEntry, who: Look): void {
    const { name, reward, avatar, card } = who;
    this.photo = playerPhoto(who);
    $('player-photo').classList.toggle('hidden', !this.photo);
    if (this.photo) ($('player-photo-img') as HTMLImageElement).src = this.photo;
    ($('player-report') as HTMLButtonElement).disabled = false;
    $('player-report').textContent = 'Reportar imagen';
    $('player-bg').innerHTML = cardBackground(card);
    $('player-ship').innerHTML = framedShip(entry.designId ?? '', entry.color || '#22d3ee', reward, avatar, this.photo);
    $('player-name').textContent = name;
    $('player-tag').textContent = [`#${entry.tag}`, rewardTitle(reward)].filter(Boolean).join(' · ');
  }
}
