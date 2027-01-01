// =====================================================
// Balance/debug tooling. Only active with ?debug=1.
// Keys: N next wave · B force boss (1-4 picks type) ·
//       G god mode · K kill everything on screen ·
//       U next power-up · X die
// =====================================================
import type { BossTypeKey } from './types.js';
import { getScreenHeight } from './screen.js';
import { getPlaytestLogJson } from '../systems/stats.js';

export const DEBUG_ENABLED: boolean = (() => {
  try {
    return new URLSearchParams(window.location.search).has('debug');
  } catch {
    return false;
  }
})();

export const debugFlags = {
  god: false,
  bossType: 'horizontal' as BossTypeKey,
};

const BOSS_KEYS: Record<string, BossTypeKey> = {
  '1': 'horizontal',
  '2': 'pattern',
  '3': 'asteroid_spawner',
  '4': 'serpent',
};

export interface DebugActions {
  nextWave(): void;
  forceBoss(type: BossTypeKey): void;
  killAll(): void;
  /** Suelta el siguiente tipo de power-up (cicla). */
  spawnPowerUp(): void;
  die(): void;
  isPlaying(): boolean;
}

export interface DebugSnapshot {
  wave: number;
  phase: number;
  phaseElapsedMs: number;
  alive: number;
  queued: number;
  dps: number;
  dda: number;
  hitsTaken: number;
  escaped: number;
  tier: string;
  bossName?: string;
  bossHp?: number;
  bossMaxHp?: number;
}

let lastFrame = 0;
let fps = 0;

export function initDebug(actions: DebugActions): void {
  if (!DEBUG_ENABLED) return;

  window.addEventListener('keydown', (e) => {
    if (!actions.isPlaying()) return;
    const k = e.key.toLowerCase();
    if (k in BOSS_KEYS) {
      debugFlags.bossType = BOSS_KEYS[k];
    } else if (k === 'n') {
      actions.nextWave();
    } else if (k === 'b') {
      actions.forceBoss(debugFlags.bossType);
    } else if (k === 'g') {
      debugFlags.god = !debugFlags.god;
    } else if (k === 'k') {
      actions.killAll();
    } else if (k === 'u') {
      actions.spawnPowerUp();
    } else if (k === 'x') {
      actions.die();
    }
  });

  const btn = document.createElement('button');
  btn.textContent = 'Copiar log';
  btn.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:10000;font:12px monospace;padding:6px 10px;background:#0f172a;color:#22d3ee;border:1px solid #22d3ee;border-radius:6px;opacity:.85;';
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const json = getPlaytestLogJson();
    try {
      await navigator.clipboard.writeText(json);
      btn.textContent = 'Copiado ✓';
    } catch {
      const ta = document.createElement('textarea');
      ta.value = json;
      ta.style.cssText = 'position:fixed;inset:10%;z-index:10001;font:11px monospace;';
      document.body.appendChild(ta);
      ta.select();
      ta.addEventListener('blur', () => ta.remove());
      btn.textContent = 'Selecciona y copia';
    }
    setTimeout(() => { btn.textContent = 'Copiar log'; }, 1500);
  });
  document.body.appendChild(btn);
}

export function drawDebugOverlay(ctx: CanvasRenderingContext2D, snap: DebugSnapshot): void {
  if (!DEBUG_ENABLED) return;

  const now = performance.now();
  if (lastFrame > 0) {
    const inst = 1000 / Math.max(1, now - lastFrame);
    fps = fps * 0.9 + inst * 0.1;
  }
  lastFrame = now;

  const lines = [
    `Ola ${snap.wave} · fase ${snap.phase} · ${(snap.phaseElapsedMs / 1000).toFixed(1)}s`,
    `Asteroides ${snap.alive} vivos · ${snap.queued} en cola`,
    `DPS ${snap.dps.toFixed(1)} · DDA ${snap.dda.toFixed(2)}`,
    `Golpes ${snap.hitsTaken} · escapados ${snap.escaped}`,
    `FPS ${fps.toFixed(0)} · tier ${snap.tier}`,
  ];
  if (snap.bossName && snap.bossHp !== undefined && snap.bossMaxHp) {
    const ttk = snap.dps > 0 ? (snap.bossHp / snap.dps).toFixed(1) + 's' : '∞';
    lines.push(`${snap.bossName} ${snap.bossHp}/${snap.bossMaxHp} · TTK ${ttk}`);
  }
  lines.push(`[N] ola [B] jefe:${debugFlags.bossType} [1-4] [G] dios:${debugFlags.god ? 'ON' : 'off'} [K] matar [U] cristal [X] morir`);

  ctx.save();
  ctx.font = '12px monospace';
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
  const h = lines.length * 16 + 10;
  const x = 8;
  const y = getScreenHeight() - h - 52;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.75)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#a5f3fc';
  lines.forEach((l, i) => ctx.fillText(l, x + 8, y + 18 + i * 16));
  ctx.restore();
}
