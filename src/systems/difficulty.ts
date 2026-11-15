// =====================================================
// Difficulty curve: wave budgets, spawn pressure and
// asteroid composition. All tuning knobs live in CURVE.
//
// Budgets are measured in "effective HP": the total
// damage needed to clear an asteroid including the
// children it splits into.
// =====================================================
import { ASTEROID_TYPES, SPLIT_MAP } from '../core/constants.js';
import type { AsteroidTypeKey, BossTypeKey } from '../core/types.js';

export const CURVE = {
  /** Measured DPS with a single cannon (effective cadence 33 ms at 60 Hz). */
  dpsRef: 30,
  /** Effective HP of wave 1, phase 1. */
  baseBudget: 90,
  phaseMult: [1.0, 1.3, 1.6],
  /** Sawtooth: +60 % per 5-wave block, +10 % per wave inside a block. */
  blockGrowth: 0.6,
  waveGrowth: 0.1,
  /** Incoming effective HP per second as a fraction of dpsRef. */
  pressureStart: 0.55,
  pressurePerWave: 0.025,
  pressureMax: 1.0,
  minSpawnGapMs: 250,
  maxSpawnGapMs: 2500,
  unlockWave: { LIGHT: 1, MED: 1, BLUE: 3, PURPLE: 7, RED: 12 } as Record<AsteroidTypeKey, number>,
  earlyWaves: 3,
  phasePauseEarlyMs: 600,
  phasePauseMs: 1000,
  wavePauseMs: 1500,
};

const TYPE_KEYS: AsteroidTypeKey[] = ['LIGHT', 'MED', 'BLUE', 'PURPLE', 'RED'];

const effectiveHpCache = new Map<AsteroidTypeKey, number>();

/** HP of the asteroid plus everything it splits into. */
export function getEffectiveHP(key: AsteroidTypeKey): number {
  const cached = effectiveHpCache.get(key);
  if (cached !== undefined) return cached;
  const type = ASTEROID_TYPES[key];
  const child = SPLIT_MAP[type.level];
  const value = type.hp + (child ? 2 * getEffectiveHP(child) : 0);
  effectiveHpCache.set(key, value);
  return value;
}

/** Sawtooth multiplier: grows inside each 5-wave block, block starts give relief later on. */
export function getWaveMultiplier(wave: number): number {
  const w = Math.max(1, wave);
  const block = Math.floor((w - 1) / 5);
  const pos = (w - 1) % 5;
  return (1 + CURVE.blockGrowth * block) * (1 + CURVE.waveGrowth * pos);
}

export function getPhaseBudget(wave: number, phase: number, dda: number = 1): number {
  const pm = CURVE.phaseMult[Math.max(0, Math.min(2, phase - 1))];
  return CURVE.baseBudget * getWaveMultiplier(wave) * pm * dda;
}

export function getPressure(wave: number, dda: number = 1): number {
  const p = CURVE.pressureStart + CURVE.pressurePerWave * (Math.max(1, wave) - 1);
  return Math.min(CURVE.pressureMax, p) * dda;
}

/** Gap after spawning an asteroid so incoming HP/s matches the target pressure. */
export function getSpawnGapMs(key: AsteroidTypeKey, wave: number, dda: number = 1): number {
  const hpPerSec = getPressure(wave, dda) * CURVE.dpsRef;
  const gap = (getEffectiveHP(key) / hpPerSec) * 1000;
  return Math.max(CURVE.minSpawnGapMs, Math.min(CURVE.maxSpawnGapMs, gap));
}

export function getPhasePauseMs(wave: number): number {
  return wave <= CURVE.earlyWaves ? CURVE.phasePauseEarlyMs : CURVE.phasePauseMs;
}

function typeWeight(key: AsteroidTypeKey, wave: number): number {
  switch (key) {
    case 'LIGHT': return 1.0;
    case 'MED': return 0.9;
    case 'BLUE': return 0.5 + 0.03 * wave;
    case 'PURPLE': return 0.2 + 0.025 * wave;
    case 'RED': return 0.1 + 0.02 * wave;
  }
}

/**
 * Fills the phase budget with a weighted random mix of unlocked types.
 * Phase 1 never uses the heaviest unlocked type so each wave opens softly.
 */
export function composePhase(wave: number, phase: number, dda: number = 1): AsteroidTypeKey[] {
  let unlocked = TYPE_KEYS.filter((k) => wave >= CURVE.unlockWave[k]);
  if (phase === 1 && unlocked.length > 1) unlocked = unlocked.slice(0, -1);

  let remaining = getPhaseBudget(wave, phase, dda);
  const out: AsteroidTypeKey[] = [];
  const minHp = getEffectiveHP('LIGHT');

  while (remaining >= minHp * 0.5) {
    const fits = unlocked.filter((k) => getEffectiveHP(k) <= Math.max(remaining * 1.15, minHp));
    const total = fits.reduce((s, k) => s + typeWeight(k, wave), 0);
    let r = Math.random() * total;
    let pick: AsteroidTypeKey = fits[0];
    for (const k of fits) {
      r -= typeWeight(k, wave);
      if (r <= 0) { pick = k; break; }
    }
    out.push(pick);
    remaining -= getEffectiveHP(pick);
  }
  return out;
}

// =====================================================
// Dynamic difficulty (DDA)
// =====================================================

const SKILL_KEY = 'blasto_skill';

export const DDA = {
  min: 0.8,
  max: 1.3,
  /** Max change per phase so adjustments are never felt as a jump. */
  maxStep: 0.05,
  emaAlpha: 0.35,
  revivePenalty: 0.1,
  /** Next run starts from the saved skill, clamped to this range. */
  startMin: 0.85,
  startMax: 1.15,
};

export interface PhaseOutcome {
  wave: number;
  phase: number;
  boss: boolean;
  spawned: number;
  durationMs: number;
  hitsTaken: number;
  escaped: number;
}

/** Time a phase takes at base difficulty: spawn schedule plus a clearing tail. */
export function getExpectedPhaseMs(wave: number, phase: number): number {
  const budget = getPhaseBudget(wave, phase, 1);
  return (budget / (getPressure(wave, 1) * CURVE.dpsRef)) * 1000 + 3000;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class DifficultyDirector {
  factor: number;
  private ema: number;

  constructor() {
    let saved = 1;
    try {
      const raw = parseFloat(localStorage.getItem(SKILL_KEY) || '1');
      if (Number.isFinite(raw)) saved = raw;
    } catch { /* storage unavailable */ }
    this.factor = clamp(saved, DDA.startMin, DDA.startMax);
    this.ema = this.factor;
  }

  /**
   * Performance in [-1, 1]: a clean phase (no hits, few escapes, on time)
   * scores +0.6 and pushes difficulty up; hits, escapes and lag push it down.
   */
  static scorePhase(o: PhaseOutcome): number {
    const escapeRate = o.spawned > 0 ? Math.min(1, o.escaped / o.spawned) : 0;
    const lag = o.durationMs / getExpectedPhaseMs(o.wave, o.phase);
    const perf = 0.6
      + Math.max(0, 0.9 - lag) * 1.0      // clears faster than the schedule
      - 3 * escapeRate
      - 0.8 * o.hitsTaken
      - Math.max(0, lag - 1.1) * 1.5;     // falls behind
    return clamp(perf, -1, 1);
  }

  onPhaseEnd(o: PhaseOutcome): void {
    if (o.boss) {
      // Boss fights only lower difficulty when the player got hit.
      if (o.hitsTaken === 0) return;
    }
    const target = clamp(1 + 0.3 * DifficultyDirector.scorePhase(o), DDA.min, DDA.max);
    this.ema = this.ema + DDA.emaAlpha * (target - this.ema);
    const step = clamp(this.ema - this.factor, -DDA.maxStep, DDA.maxStep);
    this.factor = clamp(this.factor + step, DDA.min, DDA.max);
  }

  onRevive(): void {
    this.factor = clamp(this.factor - DDA.revivePenalty, DDA.min, DDA.max);
    this.ema = this.factor;
  }

  persist(): void {
    try {
      localStorage.setItem(SKILL_KEY, this.factor.toFixed(3));
    } catch { /* optional */ }
  }
}

// =====================================================
// Boss tuning: HP derives from a target time-to-kill
// (TTK) at the reference DPS, so bosses scale with the
// player's damage instead of an arbitrary HP table.
// =====================================================


export const BOSS_TUNING = {
  ttkStart: 12,
  ttkEnd: 25,
  /** Waves from the first boss (wave 5) until ttkEnd is reached. */
  rampWaves: 25,
  /**
   * Fraction of time the boss can actually be hit (moving bosses leave the
   * screen or the player's column), so HP is lowered to keep the real TTK.
   */
  hitFactor: {
    horizontal: 0.7,
    pattern: 0.75,
    asteroid_spawner: 0.9,
    serpent: 0.8,
  } as Record<BossTypeKey, number>,
  /** First appearances go easiest → hardest; afterwards random without repeats. */
  introOrder: ['horizontal', 'pattern', 'asteroid_spawner', 'serpent'] as BossTypeKey[],
  /** Phase 2 (below 50 % HP) fires this much faster. */
  phase2Haste: 0.85,
};

export function getBossTtk(wave: number): number {
  const t = Math.max(0, Math.min(1, (wave - 5) / BOSS_TUNING.rampWaves));
  return BOSS_TUNING.ttkStart + (BOSS_TUNING.ttkEnd - BOSS_TUNING.ttkStart) * t;
}

export function getBossHp(type: BossTypeKey, wave: number, dda: number = 1): number {
  return Math.round(CURVE.dpsRef * getBossTtk(wave) * BOSS_TUNING.hitFactor[type] * dda);
}
