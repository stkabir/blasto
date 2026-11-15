// =====================================================
// Run statistics: feeds the debug overlay, the playtest
// log and (later) dynamic difficulty.
// =====================================================

export interface PhaseRecord {
  wave: number;
  phase: number;
  boss: boolean;
  spawned: number;
  durationMs: number;
  hitsTaken: number;
  escaped: number;
  damage: number;
  dda: number;
}

export interface RunRecord {
  startedAt: number;
  startWave: number;
  endWave: number;
  score: number;
  durationMs: number;
  phases: PhaseRecord[];
}

const PLAYTEST_KEY = 'blasto_playtest';
const MAX_RUNS = 20;
const DPS_WINDOW_MS = 5000;

class RunStats {
  /** Game time (ms) since the run started; advances only while playing. */
  time = 0;
  damageTotal = 0;
  hitsTaken = 0;
  escaped = 0;

  private damageEvents: { t: number; amount: number }[] = [];
  private phaseStart = 0;
  private phaseDamage = 0;
  private phaseHits = 0;
  private phaseEscaped = 0;
  private phaseOpen = false;
  private currentWave = 0;
  private currentPhase = 0;
  private currentBoss = false;
  private currentSpawned = 0;
  private run: RunRecord | null = null;

  startRun(startWave: number): void {
    this.time = 0;
    this.damageTotal = 0;
    this.hitsTaken = 0;
    this.escaped = 0;
    this.damageEvents.length = 0;
    this.phaseOpen = false;
    this.run = { startedAt: Date.now(), startWave, endWave: startWave, score: 0, durationMs: 0, phases: [] };
  }

  tick(dtMs: number): void {
    this.time += dtMs;
  }

  addDamage(amount: number): void {
    this.damageTotal += amount;
    this.phaseDamage += amount;
    this.damageEvents.push({ t: this.time, amount });
    const cutoff = this.time - DPS_WINDOW_MS;
    while (this.damageEvents.length > 0 && this.damageEvents[0].t < cutoff) this.damageEvents.shift();
  }

  addHitTaken(): void {
    this.hitsTaken++;
    this.phaseHits++;
  }

  addEscaped(count: number = 1): void {
    this.escaped += count;
    this.phaseEscaped += count;
  }

  /** Damage per second over the last 5 s of game time. */
  getDps(): number {
    const cutoff = this.time - DPS_WINDOW_MS;
    let sum = 0;
    for (const e of this.damageEvents) if (e.t >= cutoff) sum += e.amount;
    const window = Math.min(DPS_WINDOW_MS, Math.max(1000, this.time));
    return sum / (window / 1000);
  }

  phaseStarted(wave: number, phase: number, spawned: number, boss: boolean = false): void {
    this.currentWave = wave;
    this.currentPhase = phase;
    this.currentSpawned = spawned;
    this.currentBoss = boss;
    this.phaseStart = this.time;
    this.phaseDamage = 0;
    this.phaseHits = 0;
    this.phaseEscaped = 0;
    this.phaseOpen = true;
  }

  /** Closes the open phase and returns its record (null if none was open). */
  phaseEnded(dda: number): PhaseRecord | null {
    if (!this.phaseOpen) return null;
    this.phaseOpen = false;
    const rec: PhaseRecord = {
      wave: this.currentWave,
      phase: this.currentPhase,
      boss: this.currentBoss,
      spawned: this.currentSpawned,
      durationMs: Math.round(this.time - this.phaseStart),
      hitsTaken: this.phaseHits,
      escaped: this.phaseEscaped,
      damage: this.phaseDamage,
      dda: Math.round(dda * 100) / 100,
    };
    this.run?.phases.push(rec);
    return rec;
  }

  get phaseElapsedMs(): number {
    return this.phaseOpen ? this.time - this.phaseStart : 0;
  }

  endRun(endWave: number, score: number): void {
    if (!this.run) return;
    this.run.endWave = endWave;
    this.run.score = score;
    this.run.durationMs = Math.round(this.time);
    savePlaytestRun(this.run);
    this.run = null;
  }
}

export const runStats = new RunStats();

function loadPlaytestLog(): RunRecord[] {
  try {
    const raw = localStorage.getItem(PLAYTEST_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function savePlaytestRun(run: RunRecord): void {
  try {
    const log = loadPlaytestLog();
    log.push(run);
    while (log.length > MAX_RUNS) log.shift();
    localStorage.setItem(PLAYTEST_KEY, JSON.stringify(log));
  } catch {
    // storage full or unavailable: the log is optional
  }
}

export function getPlaytestLogJson(): string {
  return JSON.stringify(loadPlaytestLog(), null, 1);
}
