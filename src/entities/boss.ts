import { BOSS_TYPES } from '../core/constants.js';
import { BOSS_TUNING, getBossHp } from '../systems/difficulty.js';
import type { BossTypeConfig } from '../core/constants.js';
import type { BossTypeKey, BossBullet, PlayerBullet } from '../core/types.js';
import type { Player } from './player.js';
import { drawBoss, drawBossBullets } from './boss-render.js';
import { getScreenWidth, getScreenHeight } from '../core/screen.js';

const BOSS_ANNOUNCEMENTS: Record<BossTypeKey, { text: string; color: string; fontSize: number }> = {
  horizontal:        { text: '¡JEFE!', color: '#ef4444', fontSize: 80 },
  asteroid_spawner:  { text: '¡JEFE!', color: '#ef4444', fontSize: 80 },
  pattern:           { text: '¡JEFE!', color: '#ef4444', fontSize: 80 },
  serpent:           { text: '¡JEFE!', color: '#ef4444', fontSize: 80 },
};

const ENTRY_SECONDS = 1.2;
const ENTRY_DROP = 180;
/** Duración de la secuencia de muerte (explosiones encadenadas). */
export const BOSS_DEATH_SECONDS = 1.2;

// ---- Serpiente ----
export const SERPENT = {
  segments: 9,
  headRadius: 18,
  segmentRadius: 13,
  /** Distancia entre partes sobre el rastro de la cabeza. */
  spacing: 26,
  /** Reparto del HP total: cabeza 40 %, el resto entre los segmentos. */
  headShare: 0.4,
  /** Amplitud del zigzag como fracción del ancho de pantalla. */
  amplitude: 0.38,
  waveSpeed: 1.1,
  waveSpeedPhase2: 1.5,
  descendSpeed: 35,
  minY: 140,
  maxYFraction: 0.55,
  /** Aceleración por cada segmento destruido. */
  speedPerLostSegment: 0.06,
  dropIntervalMs: 2400,
  dropIntervalPhase2Ms: 1600,
  dropSpeed: 140,
};

export interface SerpentPart {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** ms restantes del destello por impacto. */
  flash: number;
  alive: boolean;
}

export class Boss {
  type: BossTypeKey;
  x!: number;
  y!: number;
  width: number;
  height: number;
  direction: number;
  hp: number;
  maxHp: number;
  /** Tiempo de juego (ms) acumulado desde el último disparo/spawn; no avanza en pausa. */
  lastFireTime: number;
  lastSpawnTime: number;
  /** Multiplicador DDA: >1 dispara más seguido. */
  difficulty: number = 1;
  /** Fase 2: por debajo del 50 % de HP cambia de patrón. */
  phase2: boolean = false;
  onPhaseChange: (() => void) | null = null;

  // ---- Estado visual (lo lee boss-render.ts) ----
  /** Segundos desde que apareció. */
  anim: number = 0;
  /** Progreso de la entrada 0..1; no dispara hasta terminarla. */
  entryT: number = 0;
  private baseY: number = 0;
  /** ms restantes del flash blanco por impacto. */
  hitFlash: number = 0;
  aimX: number = 0;
  aimY: number = 0;
  bullets: BossBullet[];
  active: boolean;
  spawnAsteroidCb: ((x: number, y: number) => void) | null = null;
  private wobblePhase: number;
  // Geometría cacheada para asteroid_spawner.
  spawnerOuterPath: Path2D | null = null;
  spawnerInnerPath: Path2D | null = null;
  spawnerRays: number[] | null = null;
  spawnerRadius: number = 0;

  // ---- Serpiente ----
  head: SerpentPart = { x: 0, y: 0, hp: 0, maxHp: 0, flash: 0, alive: true };
  segments: SerpentPart[] = [];
  /** Posiciones recientes de la cabeza (la más nueva primero). */
  private trail: { x: number; y: number }[] = [];
  private serpentT: number = 0;
  private serpentDir: number = 1;
  private dropTimer: number = 0;
  /** Se dispara al destruir un segmento de la serpiente. */
  onPartDestroyed: ((x: number, y: number) => void) | null = null;

  constructor(type: BossTypeKey, wave: number, difficulty: number = 1) {
    const config = BOSS_TYPES[type];
    this.type = type;
    this.width = config.width;
    this.height = config.height;
    this.direction = 1;
    this.difficulty = difficulty;
    this.hp = getBossHp(type, wave, difficulty);
    this.maxHp = this.hp;
    this.lastFireTime = 0;
    this.lastSpawnTime = 0;
    this.bullets = [];
    this.active = true;
    this.spawnAsteroidCb = null;
    this.wobblePhase = Math.random() * Math.PI * 2;

    switch (type) {
      case 'horizontal':
      case 'pattern':
        this.x = -this.width;
        this.y = 124;
        break;
      case 'asteroid_spawner':
        this.x = window.innerWidth / 2 - this.width / 2;
        this.y = window.innerHeight / 2 - this.height / 2;
        this.buildSpawnerGeometry(config.radius || 60);
        break;
      case 'serpent':
        this.x = window.innerWidth / 2 - this.width / 2;
        this.y = SERPENT.minY - this.height / 2;
        this.initSerpent();
        break;
    }
    this.baseY = this.y;
    this.y = this.baseY - ENTRY_DROP;
    if (type === 'serpent') this.syncSerpentHead();
  }

  private buildSpawnerGeometry(r: number): void {
    const points = 20;
    const jag = 0.06;
    const outer = new Path2D();
    const inner = new Path2D();
    for (let i = 0; i < points; i++) {
      const angle = (i / points) * Math.PI * 2;
      const seed = Math.sin(i * 7.3 + 2.1) * 0.5 + 0.5;
      const rr = r * (1 - jag + seed * jag * 2);
      const ox = Math.cos(angle) * rr;
      const oy = Math.sin(angle) * rr;
      const ix = ox * 0.6 + r * 0.15;
      const iy = oy * 0.6 + r * 0.15;
      if (i === 0) {
        outer.moveTo(ox, oy);
        inner.moveTo(ix, iy);
      } else {
        outer.lineTo(ox, oy);
        inner.lineTo(ix, iy);
      }
    }
    outer.closePath();
    inner.closePath();
    this.spawnerOuterPath = outer;
    this.spawnerInnerPath = inner;
    this.spawnerRays = [];
    for (let i = 0; i < 5; i++) {
      this.spawnerRays.push(Math.PI * 0.25 + i * Math.PI * 0.4);
    }
    this.spawnerRadius = r;
  }

  // ---------------- Serpiente ----------------

  private initSerpent(): void {
    const total = this.maxHp;
    const headHp = Math.round(total * SERPENT.headShare);
    const segHp = Math.max(1, Math.round((total - headHp) / SERPENT.segments));
    this.head = { x: 0, y: 0, hp: headHp, maxHp: headHp, flash: 0, alive: true };
    this.segments = [];
    for (let i = 0; i < SERPENT.segments; i++) {
      this.segments.push({ x: 0, y: 0, hp: segHp, maxHp: segHp, flash: 0, alive: true });
    }
    this.maxHp = headHp + segHp * SERPENT.segments;
    this.hp = this.maxHp;
  }

  /** Cabeza = centro de la caja del jefe. Inicializa el rastro estirado hacia arriba. */
  private syncSerpentHead(): void {
    this.head.x = this.x + this.width / 2;
    this.head.y = this.y + this.height / 2;
    this.trail = [];
    const needed = (SERPENT.segments + 2) * SERPENT.spacing;
    for (let d = 0; d <= needed; d += 4) {
      this.trail.push({ x: this.head.x, y: this.head.y - d });
    }
    this.layoutSegments();
  }

  get lostSegments(): number {
    let n = 0;
    for (const s of this.segments) if (!s.alive) n++;
    return n;
  }

  /** Coloca los segmentos vivos sobre el rastro; los muertos dejan de ocupar lugar. */
  private layoutSegments(): void {
    const trail = this.trail;
    let slot = 1;
    let idx = 0;
    let acc = 0;
    let prev = trail[0];
    for (const seg of this.segments) {
      if (!seg.alive) continue;
      const target = slot * SERPENT.spacing;
      while (idx < trail.length - 1) {
        const next = trail[idx + 1];
        const d = Math.hypot(next.x - prev.x, next.y - prev.y);
        if (acc + d >= target) {
          const t = d > 0 ? (target - acc) / d : 0;
          seg.x = prev.x + (next.x - prev.x) * t;
          seg.y = prev.y + (next.y - prev.y) * t;
          break;
        }
        acc += d;
        idx++;
        prev = next;
      }
      if (idx >= trail.length - 1) {
        const last = trail[trail.length - 1];
        seg.x = last.x;
        seg.y = last.y - (target - acc);
      }
      slot++;
    }
  }

  private pushTrail(): void {
    const last = this.trail[0];
    if (!last || Math.hypot(this.head.x - last.x, this.head.y - last.y) >= 2) {
      this.trail.unshift({ x: this.head.x, y: this.head.y });
    }
    // Recortar el rastro a lo necesario.
    const needed = (SERPENT.segments + 2) * SERPENT.spacing;
    let len = 0;
    for (let i = 1; i < this.trail.length; i++) {
      len += Math.hypot(this.trail[i].x - this.trail[i - 1].x, this.trail[i].y - this.trail[i - 1].y);
      if (len > needed) {
        this.trail.length = i + 1;
        break;
      }
    }
  }

  private updateSerpent(dt: number, w: number, h: number): void {
    const speedMult = 1 + SERPENT.speedPerLostSegment * this.lostSegments;
    const wave = this.phase2 ? SERPENT.waveSpeedPhase2 : SERPENT.waveSpeed;
    this.serpentT += dt * wave * speedMult;
    const amp = w * SERPENT.amplitude;
    this.head.x = w / 2 + Math.sin(this.serpentT) * amp;
    this.head.y += this.serpentDir * SERPENT.descendSpeed * speedMult * dt;
    if (this.head.y > h * SERPENT.maxYFraction) this.serpentDir = -1;
    else if (this.head.y < SERPENT.minY) this.serpentDir = 1;
  }

  private tickSerpentParts(dt: number): void {
    const ms = dt * 1000;
    if (this.head.flash > 0) this.head.flash = Math.max(0, this.head.flash - ms);
    for (const s of this.segments) if (s.flash > 0) s.flash = Math.max(0, s.flash - ms);
    this.pushTrail();
    this.layoutSegments();
    this.x = this.head.x - this.width / 2;
    this.y = this.head.y - this.height / 2;
  }

  /** Un segmento vivo al azar suelta una bala lenta hacia abajo. */
  private serpentDrop(dt: number): void {
    this.dropTimer += dt * 1000;
    const interval = (this.phase2 ? SERPENT.dropIntervalPhase2Ms : SERPENT.dropIntervalMs) / this.difficulty;
    if (this.dropTimer < interval) return;
    this.dropTimer = 0;
    const alive = this.segments.filter((s) => s.alive);
    if (alive.length === 0) return;
    const s = alive[Math.floor(Math.random() * alive.length)];
    this.bullets.push({ x: s.x, y: s.y + SERPENT.segmentRadius, vx: 0, vy: SERPENT.dropSpeed, targetX: s.x, targetY: s.y + 400, radius: 6 });
  }

  /** Parte de la serpiente tocada por un punto (cabeza primero). */
  private serpentPartAt(px: number, py: number, extra: number = 0): SerpentPart | null {
    const hr = SERPENT.headRadius + extra;
    if (this.head.alive && (px - this.head.x) ** 2 + (py - this.head.y) ** 2 < hr * hr) return this.head;
    const sr = SERPENT.segmentRadius + extra;
    for (const s of this.segments) {
      if (!s.alive) continue;
      if ((px - s.x) ** 2 + (py - s.y) ** 2 < sr * sr) return s;
    }
    return null;
  }

  // ---------------- Común ----------------

  get config(): BossTypeConfig {
    return BOSS_TYPES[this.type];
  }

  update(dt: number, player: Player | null): void {
    const config = this.config;
    const w = getScreenWidth();
    const h = getScreenHeight();

    this.anim += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 1000);
    if (player) {
      this.aimX = player.x;
      this.aimY = player.y;
    }

    if (this.entryT < 1) {
      this.entryT = Math.min(1, this.entryT + dt / ENTRY_SECONDS);
      const e = 1 - Math.pow(1 - this.entryT, 3);
      this.y = this.baseY - (1 - e) * ENTRY_DROP;
      if (this.type === 'horizontal' || this.type === 'pattern') {
        this.x += config.speed * this.direction * dt;
      }
      if (this.type === 'serpent') {
        this.head.y = this.y + this.height / 2;
        this.tickSerpentParts(dt);
      }
      this.updateBullets(dt, w, h);
      return;
    }

    switch (this.type) {
      case 'horizontal':
      case 'pattern':
        this.x += config.speed * this.direction * dt;
        if (this.x > w + this.width) {
          this.direction = -1;
          this.x = w + this.width;
        } else if (this.x < -this.width * 2) {
          this.direction = 1;
          this.x = -this.width * 2;
        }
        break;

      case 'asteroid_spawner':
        this.y += this.direction * config.speed * dt;
        this.wobblePhase += dt * 1.5;
        this.x += Math.sin(this.wobblePhase) * 15 * dt;
        if (this.y + this.height > h * 0.6) {
          this.direction = -1;
        } else if (this.y < 50) {
          this.direction = 1;
        }
        break;

      case 'serpent':
        this.updateSerpent(dt, w, h);
        this.tickSerpentParts(dt);
        this.serpentDrop(dt);
        break;
    }

    this.updateBullets(dt, w, h);

    if (this.type !== 'asteroid_spawner') {
      this.lastFireTime += dt * 1000;
      if (this.lastFireTime > this.fireIntervalMs) {
        this.fire(player);
        this.lastFireTime = 0;
      }
    }

    if (this.type === 'asteroid_spawner' && this.spawnAsteroidCb) {
      this.lastSpawnTime += dt * 1000;
      if (this.lastSpawnTime > this.spawnIntervalMs) {
        const cx = this.x + this.width / 2;
        const cy = this.y + this.height / 2;
        this.spawnAsteroidCb(cx, cy);
        this.lastSpawnTime = 0;
      }
    }
  }

  get spawnIntervalMs(): number {
    return (this.phase2 ? 1400 : 2000) / this.difficulty;
  }

  /** 0..1: cuánto falta para la próxima ráfaga/spawn (para el aviso visual). */
  get chargeProgress(): number {
    if (this.entryT < 1) return 0;
    if (this.type === 'asteroid_spawner') return this.lastSpawnTime / this.spawnIntervalMs;
    return this.lastFireTime / this.fireIntervalMs;
  }

  private updateBullets(dt: number, w: number, h: number): void {
    const config = this.config;
    const bullets = this.bullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      if (b.vx !== undefined && b.vy !== undefined) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      } else {
        b.y += config.bulletSpeed * dt;
      }
      if (b.y > h + 20 || b.x < -20 || b.x > w + 20) {
        bullets[i] = bullets[bullets.length - 1];
        bullets.pop();
      }
    }
  }

  /** Ángulos de la próxima ráfaga (0 = hacia abajo). */
  getVolleyAngles(): number[] {
    switch (this.type) {
      case 'horizontal':
        return this.phase2 ? [-0.12, 0.12] : [0];
      case 'pattern':
        return this.phase2 ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.35, 0, 0.35];
      case 'serpent':
        return this.phase2 ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.3, 0, 0.3];
      default:
        return [];
    }
  }

  /** Punto de salida de las balas, en coordenadas de pantalla. */
  getMuzzle(): { x: number; y: number } {
    if (this.type === 'serpent') return { x: this.head.x, y: this.head.y + SERPENT.headRadius * 0.8 };
    return { x: this.x + this.width / 2, y: this.y + this.height };
  }

  fire(player: Player | null): void {
    if (!player) return;
    const config = this.config;
    const { x: cx, y: cy } = this.getMuzzle();
    const radius = this.type === 'pattern' ? 5 : 6;
    for (const angle of this.getVolleyAngles()) {
      this.bullets.push({
        x: cx, y: cy,
        vx: Math.sin(angle) * config.bulletSpeed,
        vy: Math.cos(angle) * config.bulletSpeed,
        targetX: player.x, targetY: player.y,
        radius,
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    drawBoss(ctx, this);
    drawBossBullets(ctx, this);
  }

  get fireIntervalMs(): number {
    const haste = this.phase2 ? BOSS_TUNING.phase2Haste : 1;
    return (this.config.fireInterval * haste) / this.difficulty;
  }

  /** ¿Una bala del jugador en (bx, by) toca al jefe? */
  hitTest(bx: number, by: number): boolean {
    if (this.type === 'serpent') return this.serpentPartAt(bx, by, 3) !== null;
    const r = this.config.radius;
    if (r) {
      const dx = bx - (this.x + this.width / 2);
      const dy = by - (this.y + this.height / 2);
      return dx * dx + dy * dy < r * r;
    }
    return bx > this.x && bx < this.x + this.width && by > this.y && by < this.y + this.height;
  }

  /** Impacto en un punto. En la serpiente daña la parte tocada; muere al caer la cabeza. */
  hitAt(bx: number, by: number, damage: number): boolean {
    if (this.type === 'serpent') {
      const part = this.serpentPartAt(bx, by, 3);
      if (!part) return false;
      const d = Math.min(damage, part.hp);
      part.hp -= d;
      part.flash = 70;
      const killed = this.hit(d);
      if (part.hp <= 0 && part !== this.head) {
        part.alive = false;
        this.onPartDestroyed?.(part.x, part.y);
      }
      if (part === this.head && part.hp <= 0) {
        part.alive = false;
        this.active = false;
        return true;
      }
      return killed;
    }
    return this.hit(damage);
  }

  hit(damage: number): boolean {
    this.hp -= damage;
    this.hitFlash = 70;
    if (!this.phase2 && this.hp > 0 && this.hp <= this.maxHp / 2) {
      this.phase2 = true;
      if (this.onPhaseChange) this.onPhaseChange();
    }
    if (this.hp <= 0) {
      this.active = false;
      return true;
    }
    return false;
  }

  checkPlayerCollision(player: Player): boolean {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const dx = b.x - player.x;
      const dy = b.y - player.y;
      const r = player.radius + b.radius;
      if (dx * dx + dy * dy < r * r) {
        this.bullets.splice(i, 1);
        return true;
      }
    }

    if (this.type === 'serpent') {
      return this.entryT >= 1 && this.serpentPartAt(player.x, player.y, player.radius) !== null;
    }

    if (this.config.radius) {
      const cx = this.x + this.width / 2;
      const cy = this.y + this.height / 2;
      const dx = player.x - cx;
      const dy = player.y - cy;
      const r = player.radius + this.config.radius;
      if (dx * dx + dy * dy < r * r) return true;
    } else {
      if (player.x > this.x && player.x < this.x + this.width &&
          player.y > this.y && player.y < this.y + this.height) {
        return true;
      }
    }

    return false;
  }

  /** Punto al azar sobre el cuerpo, para las explosiones de la secuencia de muerte. */
  getDeathBurstPoint(): { x: number; y: number } {
    if (this.type === 'serpent') {
      const parts = [this.head, ...this.segments.filter((s) => s.alive)];
      const p = parts[Math.floor(Math.random() * parts.length)];
      return { x: p.x, y: p.y };
    }
    return {
      x: this.x + this.width * (0.15 + Math.random() * 0.7),
      y: this.y + this.height * (0.15 + Math.random() * 0.7),
    };
  }

  getCenter(): { x: number; y: number } {
    return {
      x: this.x + this.width / 2,
      y: this.y + this.height / 2,
    };
  }

  getAnnouncementConfig(): { text: string; color: string; fontSize: number } {
    return BOSS_ANNOUNCEMENTS[this.type];
  }

  getExplosionColor(): string {
    switch (this.type) {
      case 'horizontal': return '#ef4444';
      case 'pattern':    return '#a855f7';
      case 'asteroid_spawner': return '#6b7280';
      case 'serpent': return '#10b981';
      default: return '#ef4444';
    }
  }
}

export class BossManager {
  boss: Boss | null;
  private lastBossType: BossTypeKey | null = null;
  /** Jefe derrotado mostrando su secuencia de muerte (ya no colisiona ni dispara). */
  dying: { boss: Boss; t: number; nextBurst: number } | null = null;
  /** Explosión de la secuencia de muerte: (x, y, color, escala). */
  onDeathBurst: ((x: number, y: number, color: string, scale: number) => void) | null = null;

  constructor() {
    this.boss = null;
    this.lastBossType = null;
  }

  update(dt: number, player: Player | null): void {
    if (this.boss && this.boss.active) {
      this.boss.update(dt, player);
    }
    if (this.dying) {
      const d = this.dying;
      d.t += dt;
      d.boss.anim += dt;
      if (d.t >= d.nextBurst && d.t < BOSS_DEATH_SECONDS) {
        d.nextBurst += 0.14;
        const p = d.boss.getDeathBurstPoint();
        this.onDeathBurst?.(p.x, p.y, d.boss.getExplosionColor(), 0.8 + Math.random() * 0.6);
      }
      if (d.t >= BOSS_DEATH_SECONDS) this.dying = null;
    }
  }

  /** Pasa el jefe actual a la secuencia de muerte. Sus balas desaparecen. */
  killBoss(): Boss | null {
    const b = this.boss;
    if (!b) return null;
    b.bullets.length = 0;
    this.dying = { boss: b, t: 0, nextBurst: 0 };
    this.boss = null;
    return b;
  }

  spawn(wave: number, forcedType?: BossTypeKey, difficulty: number = 1): void {
    const intro = BOSS_TUNING.introOrder;
    const bossIndex = Math.floor(wave / 5) - 1;
    let type: BossTypeKey;
    if (forcedType) {
      type = forcedType;
    } else if (bossIndex >= 0 && bossIndex < intro.length) {
      type = intro[bossIndex];
    } else {
      const available = this.lastBossType ? intro.filter(t => t !== this.lastBossType) : intro;
      type = available[Math.floor(Math.random() * available.length)];
    }
    this.lastBossType = type;
    this.boss = new Boss(type, wave, difficulty);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.dying) {
      const d = this.dying;
      const k = d.t / BOSS_DEATH_SECONDS;
      // Parpadeo y temblor crecientes antes de desaparecer.
      if (Math.floor(d.t * 20) % 2 === 0 || k < 0.4) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - k * k);
        ctx.translate((Math.random() - 0.5) * 8 * k, (Math.random() - 0.5) * 8 * k);
        d.boss.hitFlash = 70;
        drawBoss(ctx, d.boss);
        ctx.restore();
      }
    }
    if (this.boss && this.boss.active) {
      this.boss.draw(ctx);
    }
  }

  checkBulletCollision(bullets: PlayerBullet[]): { boss: Boss; bullet: PlayerBullet } | null {
    if (!this.boss || !this.boss.active) return null;
    const boss = this.boss;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      if (boss.hitTest(bullet.x, bullet.y)) {
        bullets.splice(i, 1);
        return { boss, bullet };
      }
    }
    return null;
  }

  checkPlayerCollision(player: Player): boolean {
    if (this.boss && this.boss.active) {
      return this.boss.checkPlayerCollision(player);
    }
    return false;
  }
}
