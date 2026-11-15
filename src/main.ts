import { GAME_CONFIG, PLAYER_DESIGNS, POWERUP_TYPES, DEFAULT_DESIGN_ID, formatScore, SAVE_KEY } from './core/constants.js';
import { setupInput } from './core/input.js';
import { PerformanceProfiler } from './core/performance.js';
import { setQualityTier, getQualitySettings } from './core/quality.js';
import { setScreenSize } from './core/screen.js';
import { Player } from './entities/player.js';
import { AsteroidManager } from './entities/asteroid.js';
import { BossManager } from './entities/boss.js';
import { PowerUpManager } from './entities/powerup.js';
import { soundManager } from './systems/audio.js';
import { createBackgroundState, updateBackground, drawBackground, invalidateBackgroundCache, BACKGROUNDS, type BackgroundState } from './background.js';
import {
  createEffectsState,
  addTrailParticle,
  updateTrail,
  drawTrail,
  updateExplosions,
  drawExplosions,
  updateShockwaves,
  drawShockwaves,
  updateFloatingTexts,
  drawFloatingTexts,
  updateAnnouncements,
  drawAnnouncements,
  updateShake,
  updateFlash,
  announce,
  triggerShake,
  triggerFlash,
  updateSpeedLines,
  drawSpeedLines,
  createExplosion,
  addShockwave,
} from './systems/effects.js';
import { checkAllCollisions, updateRockets, type ComboState } from './systems/collision.js';
import { saveLocalScore, renderLocalLeaderboard, renderGlobalLeaderboard, renderGlobalLeaderboardFromCache, submitGlobalScoreAsync } from './ui/leaderboard.js';
import {
  createCustomizeList,
  selectDesign,
  selectColor,
  selectBulletStyle,
  selectBackground,
  type CustomizationState,
} from './ui/customization.js';
import { createPowerUpIcon, updatePowerUpIconStyles } from './ui/powerup-indicator.js';
import { getWordmarkSVG, getSplashLogoSVG } from './ui/logo.js';
import type { GameState, GameInput, Rocket, ActivePowerUp, BossTypeKey } from './core/types.js';
import { runStats } from './systems/stats.js';
import { DifficultyDirector } from './systems/difficulty.js';
import { DEBUG_ENABLED, debugFlags, initDebug, drawDebugOverlay } from './core/debug.js';
import { initAds, showRewardAd, showBanner, hideBanner, isNative } from './monetization/ads.js';

class Game {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  scoreEl: HTMLElement;
  highEl: HTMLElement;
  powerupIndicator: HTMLElement;
  startScreen: HTMLElement;
  gameOverScreen: HTMLElement;
  pauseScreen: HTMLElement;
  instructionsScreen: HTMLElement;
  customizeScreen: HTMLElement;
  leaderboardScreen: HTMLElement;
  playerInfo: HTMLElement;
  playerNameDisplay: HTMLElement;
  finalScoreEl: HTMLElement;
  resumeBtn: HTMLElement;
  startBtn: HTMLElement;
  hud: HTMLElement;
  gameoverNameInput: HTMLInputElement;

  playerName: string;
  keys: GameInput;
  state: GameState;
  score: number;
  high: number;

  player: Player | null = null;
  asteroidManager: AsteroidManager | null = null;
  bossManager: BossManager | null = null;
  powerUpManager: PowerUpManager | null = null;
  rockets: Rocket[] = [];
  background: BackgroundState;

  effects = createEffectsState();
  combo: ComboState = { count: 0, lastHitTime: 0 };
  powerUpIcons: Record<string, HTMLElement> = {};

  lastTime = 0;
  acc = 0;

  customization: CustomizationState;
  _savedBackground: string = 'starfield';
  bossActive: boolean = false;

  lives: number = 3;
  reviveRequested: boolean = false;
  revivesUsed: number = 0;
  /** Debug: tipo de jefe forzado para el próximo spawn. */
  debugBossType: BossTypeKey | undefined = undefined;
  director: DifficultyDirector = new DifficultyDirector();
  scoreSubmitted: boolean = true;

  starSpeedMult: number = 1.0;
  targetStarSpeedMult: number = 1.0;
  currentTier: number = 0;

  lastShootSound = 0;
  /** Cámara lenta breve al derrotar un jefe (performance.now() hasta cuando dura). */
  slowMoUntil = 0;
  wasAutoPaused: boolean = false;
  lastPowerUpIconUpdate = 0;
  profiler = new PerformanceProfiler();
  frameCount = 0;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.scoreEl = document.getElementById('score')!;
    this.highEl = document.getElementById('high')!;
    this.powerupIndicator = document.getElementById('powerup-indicator')!;
    this.startScreen = document.getElementById('start-screen')!;
    this.gameOverScreen = document.getElementById('game-over-screen')!;
    this.pauseScreen = document.getElementById('pause-screen')!;
    this.instructionsScreen = document.getElementById('instructions-screen')!;
    this.customizeScreen = document.getElementById('customize-screen')!;
    this.leaderboardScreen = document.getElementById('leaderboard-screen')!;
    this.playerInfo = document.getElementById('player-info')!;
    this.playerNameDisplay = document.getElementById('player-name-display')!;
    this.finalScoreEl = document.getElementById('final-score')!;
    this.hud = document.getElementById('hud')!;
    this.gameoverNameInput = document.getElementById('gameover-name-input') as HTMLInputElement;
    this.resumeBtn = document.getElementById('resume-btn')!;
    this.startBtn = document.getElementById('start-btn')!;

    this.playerName = localStorage.getItem('blasto_playerName') || 'Player 1';
    this.playerNameDisplay.textContent = this.playerName;
    const startNameDisplay = document.getElementById('start-name-display');
    if (startNameDisplay) startNameDisplay.textContent = this.playerName;

    this.updateStartButtons();

    // Diseños eliminados (triangle, phoenix, …) caen al diseño por defecto.
    let savedDesign = localStorage.getItem('blasto_playerDesign') || DEFAULT_DESIGN_ID;
    if (!PLAYER_DESIGNS[savedDesign]) {
      savedDesign = DEFAULT_DESIGN_ID;
      localStorage.setItem('blasto_playerDesign', savedDesign);
    }
    this.customization = {
      playerDesign: savedDesign,
      playerColor: localStorage.getItem('blasto_playerColor') || PLAYER_DESIGNS[savedDesign].color,
      bulletStyle: localStorage.getItem('blasto_bulletStyle') || 'dual',
      background: localStorage.getItem('blasto_background') || 'starfield',
    };

    this.state = 'start';
    this.score = 0;
    this.high = parseInt(localStorage.getItem('blasto_high') || '0');
    this.highEl.textContent = formatScore(this.high);

    this.background = createBackgroundState();

    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.handleVisibilityChange());

    this.initSplash();
    this.initLogo();

    const reviveAdBtn = document.getElementById('revive-ad-btn');
    if (reviveAdBtn) {
      reviveAdBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.tryReviveWithAd();
      });
      reviveAdBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.tryReviveWithAd();
      }, { passive: false });
    }

    this.keys = setupInput({
      onTogglePause: () => this.togglePause(),
      onStartGame: () => this.startGame(),
      onResumeGame: () => this.resumeGame(),
      onRestart: () => this.restart(),
      onShowInstructions: () => this.showInstructions(),
      onHideInstructions: () => this.hideInstructions(),
      onShowLeaderboard: () => this.showLeaderboard(),
      onHideLeaderboard: () => this.hideLeaderboard(),
      onShowCustomize: () => this.showCustomize(),
      onHideCustomize: () => this.hideCustomize(),
      onBackToMenu: () => this.backToMenu(),
      getState: () => this.state,
    });

    initAds();

    if (isNative()) {
      showBanner();
      const dl = document.getElementById('download-apk');
      if (dl) dl.style.display = 'none';
    }

    initDebug({
      isPlaying: () => this.state === 'playing',
      nextWave: () => {
        if (!this.asteroidManager) return;
        if (this.bossManager) this.bossManager.boss = null;
        this.bossActive = false;
        runStats.phaseEnded(this.director.factor);
        this.asteroidManager.jumpToWave(this.asteroidManager.currentWave + 1);
      },
      forceBoss: (type) => {
        if (!this.asteroidManager) return;
        runStats.phaseEnded(this.director.factor);
        this.debugBossType = type;
        this.asteroidManager.debugForceBoss();
      },
      killAll: () => {
        if (this.asteroidManager) {
          this.asteroidManager.asteroids = [];
          this.asteroidManager.cancelPendingSpawns();
        }
        if (this.bossManager) this.bossManager.boss = null;
      },
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    setScreenSize(this.canvas.width, this.canvas.height);
    if (this.background) invalidateBackgroundCache(this.background);
  }

  initSplash(): void {
    const splash = document.getElementById('splash-screen');
    const splashLogo = document.getElementById('splash-logo');
    if (splashLogo) splashLogo.innerHTML = getSplashLogoSVG(120);
    if (splash) {
      setTimeout(() => {
        splash.classList.add('hidden');
        setTimeout(() => { splash.style.display = 'none'; }, 400);
      }, 800);
    }
  }

  initLogo(): void {
    const container = document.getElementById('logo-container');
    if (container) container.innerHTML = getWordmarkSVG();
  }

  togglePause(): void {
    if (this.state === 'playing') {
      this.setPaused(true);
    } else if (this.state === 'paused') {
      this.setPaused(false);
    }
  }

  private setPaused(paused: boolean): void {
    if (paused) {
      this.state = 'paused';
      this.pauseScreen.classList.remove('hidden');
      this.playerInfo.classList.add('paused');
      soundManager.suspend();
    } else {
      this.state = 'playing';
      this.pauseScreen.classList.add('hidden');
      this.playerInfo.classList.remove('paused');
      soundManager.resume();
      this.lastTime = performance.now();
      this.acc = 0;
    }
  }

  private handleVisibilityChange(): void {
    if (document.hidden && this.state === 'gameover') this.finalizeScore();
    if (document.hidden) {
      if (this.state === 'playing') {
        this.wasAutoPaused = true;
        this.setPaused(true);
      }
    } else {
      if (this.wasAutoPaused && this.state === 'paused') {
        // Volvemos de background; mantenemos pausa para que el usuario decida continuar.
        // Resetear acumuladores para evitar salto de frames al reanudar.
        this.lastTime = performance.now();
        this.acc = 0;
        this.wasAutoPaused = false;
      }
    }
  }

  showInstructions(): void {
    this.state = 'instructions';
    this.startScreen.classList.add('hidden');
    this.instructionsScreen.classList.remove('hidden');
  }

  hideInstructions(): void {
    this.instructionsScreen.classList.add('hidden');
    this.startScreen.classList.remove('hidden');
    this.state = 'start';
  }

  showCustomize(): void {
    this._savedBackground = this.customization.background;
    this.state = 'customize';
    this.startScreen.classList.add('hidden');
    this.customizeScreen.classList.remove('hidden');
    this.renderCustomizeList();
  }

  hideCustomize(): void {
    this.customizeScreen.classList.add('hidden');
    this.startScreen.classList.remove('hidden');
    this.state = 'start';
    this.updateStartButtons();
  }

  showLeaderboard(): void {
    this.state = 'leaderboard';
    this.startScreen.classList.add('hidden');
    this.leaderboardScreen.classList.remove('hidden');
    renderLocalLeaderboard(
      document.getElementById('lb-local-list')!,
      this.playerName,
      this.score,
    );
    renderGlobalLeaderboard(
      document.getElementById('lb-global-list')!,
      this.playerName,
      this.score,
      this.customization.playerDesign,
      this.customization.playerColor,
    );
    const localTab = this.leaderboardScreen.querySelector('[data-tab="local"]');
    const globalTab = this.leaderboardScreen.querySelector('[data-tab="global"]');
    localTab?.classList.add('active');
    globalTab?.classList.remove('active');
    document.getElementById('lb-local-tab')!.classList.remove('hidden');
    document.getElementById('lb-global-tab')!.classList.add('hidden');
  }

  hideLeaderboard(): void {
    this.leaderboardScreen.classList.add('hidden');
    this.startScreen.classList.remove('hidden');
    this.state = 'start';
  }

  backToMenu(): void {
    if (this.state === 'paused') {
      this.saveGameState();
    }
    if (this.state === 'gameover') this.finalizeScore();
    for (const id in this.powerUpIcons) {
      if (this.powerUpIcons[id].parentNode) {
        this.powerUpIcons[id].parentNode.removeChild(this.powerUpIcons[id]);
      }
    }
    this.powerUpIcons = {};
    if (this.powerUpManager) this.powerUpManager.activePowerUps = {};
    this.gameOverScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.playerInfo.classList.remove('paused');
    this.hud.classList.add('hidden');
    this.startScreen.classList.remove('hidden');
    this.updateStartButtons();
    this.starSpeedMult = 1.0;
    this.targetStarSpeedMult = 1.0;
    this.currentTier = 0;
    showBanner();
    this.state = 'start';
  }

  saveGameState(): void {
    if (!this.asteroidManager || !this.powerUpManager) return;
    const save = {
      score: this.score,
      wave: this.asteroidManager.currentWave,
      killsSinceLastSpawn: this.powerUpManager.killsSinceLastSpawn,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  }

  hasSavedGame(): boolean {
    try {
      const data = localStorage.getItem(SAVE_KEY);
      if (!data) return false;
      const save = JSON.parse(data);
      return typeof save.score === 'number' && typeof save.wave === 'number';
    } catch {
      return false;
    }
  }

  // ---------------- Ola inicial (saltar olas) ----------------
  private static readonly START_WAVES = [1, 6, 11, 16, 21, 26];

  private getBestWave(): number {
    return parseInt(localStorage.getItem('blasto_bestWave') || '0', 10) || 0;
  }

  /** Olas de inicio desbloqueadas: el comienzo de cada bloque que el jugador ya alcanzó. */
  private getUnlockedStartWaves(): number[] {
    const best = this.getBestWave();
    return Game.START_WAVES.filter((w) => w === 1 || best >= w);
  }

  private getStartWave(): number {
    const saved = parseInt(localStorage.getItem('blasto_startWave') || '1', 10) || 1;
    return this.getUnlockedStartWaves().includes(saved) ? saved : 1;
  }

  /** Selector de ola inicial (pestaña AJUSTES de Personalizar). Las olas no alcanzadas salen bloqueadas. */
  private renderStartWaveChips(): void {
    const list = document.getElementById('start-wave-chips');
    const lockedHint = document.getElementById('start-wave-locked');
    if (!list) return;
    const unlocked = this.getUnlockedStartWaves();
    const current = this.getStartWave();
    const nextLocked = Game.START_WAVES.find((w) => !unlocked.includes(w));
    if (lockedHint) {
      lockedHint.textContent = nextLocked
        ? `Alcanza la ola ${nextLocked} para desbloquearla.`
        : 'Todas las olas de inicio desbloqueadas.';
    }
    list.innerHTML = '';
    for (const w of Game.START_WAVES) {
      const chip = document.createElement('button');
      const isUnlocked = unlocked.includes(w);
      chip.className = 'wave-chip' + (w === current ? ' selected' : '');
      chip.textContent = isUnlocked ? String(w) : `🔒 ${w}`;
      chip.setAttribute('aria-pressed', String(w === current));
      if (!isUnlocked) {
        chip.disabled = true;
        chip.title = `Alcanza la ola ${w}`;
        list.appendChild(chip);
        continue;
      }
      const pick = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        localStorage.setItem('blasto_startWave', String(w));
        soundManager.play('menu_click');
        this.renderStartWaveChips();
      };
      chip.addEventListener('click', pick);
      chip.addEventListener('touchstart', pick, { passive: false });
      list.appendChild(chip);
    }
  }

  updateStartButtons(): void {
    const hasSave = this.hasSavedGame();
    const startWave = this.getStartWave();
    this.resumeBtn.classList.toggle('hidden', !hasSave);
    if (hasSave) {
      this.startBtn.textContent = startWave > 1 ? `Nueva partida · ola ${startWave}` : 'Nueva partida';
      this.startBtn.classList.remove('primary-btn');
      this.startBtn.classList.add('secondary-btn');
    } else {
      this.startBtn.textContent = startWave > 1 ? `Iniciar · ola ${startWave}` : 'Iniciar';
      this.startBtn.classList.add('primary-btn');
      this.startBtn.classList.remove('secondary-btn');
    }
  }

  /** Estado común de una partida nueva o reanudada. */
  private setupRun(): void {
    this.state = 'playing';
    this.displayScore = this.score;
    this.scoreEl.textContent = formatScore(this.score);
    this.setWaveLabel(1, 1);
    hideBanner();
    this.startScreen.classList.add('hidden');
    this.gameOverScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.lives = 3;
    this.profiler.reset();
    this.revivesUsed = 0;
    this.scoreSubmitted = false;

    this.effects = createEffectsState();
    this.combo = { count: 0, lastHitTime: 0 };
    for (const id in this.powerUpIcons) {
      if (this.powerUpIcons[id].parentNode) {
        this.powerUpIcons[id].parentNode.removeChild(this.powerUpIcons[id]);
      }
    }
    this.powerUpIcons = {};
    this.bossActive = false;

    this.starSpeedMult = 1.0;
    this.targetStarSpeedMult = 1.0;

    this.player = new Player(this.canvas.width / 2, this.canvas.height - 150);
    this.player.setDesign(this.customization.playerDesign);
    this.player.setColor(this.customization.playerColor);
    this.player.setBulletStyle(this.customization.bulletStyle);

    this.director = new DifficultyDirector();
    this.asteroidManager = new AsteroidManager();
    this.asteroidManager.difficulty = this.director.factor;
    this.asteroidManager.onWarmupComplete = () => {
      this.asteroidManager!.startWaveSystem();
    };
    this.asteroidManager.onPhaseStart = (wave: number, phase: number) => {
      runStats.phaseStarted(wave, phase, this.asteroidManager?.queuedCount ?? 0);
      this.setWaveLabel(wave, phase);
      this.targetStarSpeedMult = 1.0 + this.currentTier * 0.4;
      const tier = Math.min(4, Math.floor((wave - 1) / 5));
      if (tier > this.currentTier && wave > 1) {
        this.currentTier = tier;
        this.score += 10000;
        this.updateHUD();
        triggerShake(this.effects, 8, 400);
        triggerFlash(this.effects, 0.5);
      }
    };
    this.asteroidManager.onPauseStart = (isWaveEnd: boolean, duration: number, waveBeforePause: number) => {
      const rec = runStats.phaseEnded(this.director.factor);
      if (rec) this.director.onPhaseEnd(rec);
      if (this.asteroidManager) this.asteroidManager.difficulty = this.director.factor;
      const completedPhase = isWaveEnd ? 3 : ((waveBeforePause - 1) % 3) + 1;
      const upcomingPhase = isWaveEnd ? 1 : (completedPhase % 3) + 1;
      const positiveTexts = ['¡Bien hecho!', '¡Sigue así!', '¡Impecable!', '¡Perfecto!', '¡Eso es!', '¡Impresionante!'];
      const phaseTexts: Record<number, string[]> = {
        1: ['Prepárate...', 'Vienen más...', 'Allá van...'],
        2: ['Se acercan...', 'No te confíes...', 'Cuidado...'],
        3: ['¡Agárrate!', '¡Resiste!', '¡No cedas!'],
      };
      const phaseColors: Record<number, string> = { 1: '#22d3ee', 2: '#facc15', 3: '#f43f5e' };

      let txt: string;
      let color: string;

      if (Math.random() < 0.3) {
        txt = positiveTexts[Math.floor(Math.random() * positiveTexts.length)];
        color = '#34d399';
      } else {
        const opts = phaseTexts[upcomingPhase];
        txt = opts[Math.floor(Math.random() * opts.length)];
        color = phaseColors[upcomingPhase];
      }

      if (completedPhase === 3) {
        this.targetStarSpeedMult = 4.0;
      }

      if (!isWaveEnd) {
        this.score += 3000;
        this.updateHUD();
      }

      announce(this.effects.announcements, this.canvas.height, this.canvas.width, txt, {
        color,
        fontSize: 42,
        duration,
      });
    };
    this.asteroidManager.onWaveComplete = (wave: number) => {
      if (wave > this.getBestWave()) localStorage.setItem('blasto_bestWave', String(wave));
      this.targetStarSpeedMult = 4.0;
      this.score += 3000;
      this.updateHUD();
    };
    this.asteroidManager.onBossWave = (wave: number) => {
      if (this.bossManager) {
        runStats.phaseStarted(wave, 3, 0, true);
        this.setWaveLabel(wave, 3, true);
        this.bossManager.spawn(wave, this.debugBossType, this.director.factor);
        this.debugBossType = undefined;
        const boss = this.bossManager.boss;
        if (boss) {
          boss.spawnAsteroidCb = (x, y) => {
            this.asteroidManager!.spawnFromBoss(x, y);
          };
          boss.onPartDestroyed = (x, y) => {
            this.effects.explosions.push(createExplosion(x, y, boss.getExplosionColor(), 1.2));
            addShockwave(this.effects, x, y, '#fbbf24', 90);
            triggerShake(this.effects, 8, 200);
            soundManager.play('explode');
          };
          boss.onPhaseChange = () => {
            soundManager.play('phase_up');
            triggerFlash(this.effects, 0.35);
            triggerShake(this.effects, 10, 350);
            announce(this.effects.announcements, this.canvas.height, this.canvas.width, '¡FURIA!', { color: boss.getExplosionColor(), fontSize: 64 });
          };
        }
        this.bossActive = true;
        triggerShake(this.effects, 10, 300);
        const ac = this.bossManager.boss!.getAnnouncementConfig();
        announce(this.effects.announcements, this.canvas.height, this.canvas.width, ac.text, { color: ac.color, fontSize: ac.fontSize });
      }
    };
    this.bossManager = new BossManager();
    this.bossManager.onDeathBurst = (x, y, color, scale) => {
      this.effects.explosions.push(createExplosion(x, y, color, scale));
      addShockwave(this.effects, x, y, color, 60 * scale);
      triggerShake(this.effects, 5, 90);
      soundManager.play('explode');
    };

    this.powerUpManager = new PowerUpManager();
    this.rockets = [];
  }

  private playEntryTransition(): void {
    this.canvas.style.transform = 'scale(1.25)';
    this.canvas.style.opacity = '0';
    this.canvas.style.transition = 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.3s ease-out';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.canvas.style.transform = 'scale(1)';
        this.canvas.style.opacity = '1';
      });
    });
    this.updateHUD();
  }

  resumeGame(): void {
    this.setupRun();
    const am = this.asteroidManager!;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const save = JSON.parse(raw);
        this.score = save.score;
        am.jumpToWave(save.wave);
        runStats.startRun(save.wave);
        this.powerUpManager!.killsSinceLastSpawn = save.killsSinceLastSpawn ?? 0;
        this.currentTier = Math.min(4, Math.floor((save.wave - 1) / 5));
      }
    } catch {
      am.jumpToWave(0);
      this.currentTier = 0;
    }
    this.playEntryTransition();
  }

  renderCustomizeList(): void {
    createCustomizeList(
      this.customization,
      'customize-design-list',
      (id) => selectDesign(this.customization, id),
      (color) => selectColor(this.customization, color),
      (id) => selectBulletStyle(this.customization, id),
      (id) => selectBackground(this.customization, id),
    );
    this.renderStartWaveChips();
  }

  startGame(): void {
    localStorage.removeItem(SAVE_KEY);
    this.playerName = localStorage.getItem('blasto_playerName') || 'Player 1';
    localStorage.setItem('blasto_playerName', this.playerName);
    this.playerNameDisplay.textContent = this.playerName;
    this.score = 0;
    const startWave = this.getStartWave();
    this.currentTier = Math.min(4, Math.floor((startWave - 1) / 5));
    this.setupRun();
    runStats.startRun(startWave);
    if (startWave > 1) {
      // Saltar olas: puntaje desde 0 (sin los bonos de las olas saltadas) y triple disparo de arranque.
      this.asteroidManager!.jumpToWave(startWave);
      this.powerUpManager!.activate(POWERUP_TYPES.TRIPLE);
      announce(this.effects.announcements, this.canvas.height, this.canvas.width, `OLA ${startWave}`, { color: '#22d3ee', fontSize: 56 });
    } else {
      this.asteroidManager!.spawnInitial();
    }
    triggerShake(this.effects, 5, 100);
    this.playEntryTransition();
  }

  restart(): void {
    const newName = this.gameoverNameInput.value.trim();
    if (newName) {
      this.playerName = newName;
      localStorage.setItem('blasto_playerName', this.playerName);
      this.playerNameDisplay.textContent = this.playerName;
    }
    this.finalizeScore();
    this.startGame();
  }

  update(dt: number): void {
    if (this.effects.hitStopMs > 0) {
      // Hit-stop: congela la simulación unos ms para dar peso al impacto.
      this.effects.hitStopMs -= dt * 1000;
      return;
    }
    this.starSpeedMult += (this.targetStarSpeedMult - this.starSpeedMult) * dt * 1.5;
    updateBackground(this.background, dt, this.state === 'playing', this.starSpeedMult, this.customization.background);
    const tierBase = 1.0 + this.currentTier * 0.4;
    const excessSpeed = Math.max(0, this.starSpeedMult - tierBase);
    updateSpeedLines(this.effects, dt, excessSpeed, this.canvas.width, this.canvas.height);
    updateShake(this.effects, dt);
    updateFlash(this.effects, dt);
    updateTrail(this.effects, dt);
    updateShockwaves(this.effects, dt);
    updateFloatingTexts(this.effects.floatingTexts, dt);
    updateAnnouncements(this.effects.announcements, dt);

    if (this.state !== 'playing') return;
    if (!this.player || !this.asteroidManager || !this.bossManager || !this.powerUpManager) return;
    runStats.tick(dt * 1000);

    const frozen = this.powerUpManager.hasActive('freeze');
    const hasTriple = this.powerUpManager.hasActive('triple');

    this.player.update(dt, this.keys, frozen, hasTriple);

    const now = Date.now();
    if (now - this.player.lastFireTime < 20 && now - this.lastShootSound > 100) {
      this.lastShootSound = now;
      soundManager.play('shoot');
    }

    this.asteroidManager.update(dt, frozen);
    this.bossManager.update(dt, this.player);
    this.powerUpManager.update(dt, frozen);
    this.powerUpManager.updateActive(dt);

    updateRockets(this.rockets, dt, frozen, this.canvas.height);

    const result = checkAllCollisions(
      this.player,
      this.asteroidManager,
      this.bossManager,
      this.powerUpManager,
      this.rockets,
      this.effects,
      this.combo,
      this.canvas,
    );

    if (result === -1) {
      if (DEBUG_ENABLED && debugFlags.god) {
        this.player.invulnerableUntil = Date.now() + 1000;
      } else {
        this.playerDied();
        return;
      }
    }

    if (this.bossActive && this.asteroidManager && this.bossManager && !this.bossManager.boss) {
      this.bossActive = false;
      this.slowMoUntil = performance.now() + 550;
      this.asteroidManager.notifyBossDefeated();
    }

    const mult = 1 + (this.asteroidManager?.currentWave ?? 0) * 0.05;
    this.score += Math.floor(Math.max(0, result) * mult);
    if (result > 0) this.updateHUD();

    updateExplosions(this.effects.explosions, dt);
    this.updatePowerUpIndicator();

    if (now - this.lastPowerUpIconUpdate > 100) {
      this.lastPowerUpIconUpdate = now;
      updatePowerUpIconStyles(this.powerUpIcons, this.powerUpManager.activePowerUps, now);
    }

    addTrailParticle(this.effects, this.player);
  }

  playerDied(): void {
    this.gameOver();
  }

  async gameOver(): Promise<void> {
    this.state = 'gameover';
    localStorage.removeItem(SAVE_KEY);
    soundManager.play('gameover');
    triggerFlash(this.effects, 0.6);
    triggerShake(this.effects, 12, 300);

    if (this.score > this.high) {
      this.high = this.score;
      localStorage.setItem('blasto_high', String(this.high));
    }

    if (this.powerUpManager) {
      this.powerUpManager.activePowerUps = {};
    }

    for (const id in this.powerUpIcons) {
      if (this.powerUpIcons[id].parentNode) {
        this.powerUpIcons[id].parentNode.removeChild(this.powerUpIcons[id]);
      }
    }
    this.powerUpIcons = {};

    this.finalScoreEl.style.opacity = '0';
    this.finalScoreEl.style.transform = 'scale(0.8)';
    this.finalScoreEl.style.transition = 'none';

    this.gameOverScreen.style.display = '';
    this.gameOverScreen.classList.remove('hidden');
    this.gameOverScreen.style.opacity = '0';
    this.gameOverScreen.style.transform = 'scale(0.9)';
    this.gameOverScreen.style.transition = 'opacity 0.4s ease-out, transform 0.4s ease-out';

    const canRevive = this.revivesUsed === 0;
    const reviveBtn = document.getElementById('revive-ad-btn') as HTMLElement;
    if (reviveBtn) {
      reviveBtn.classList.toggle('hidden', !canRevive);
      reviveBtn.textContent = this.reviveLabel();
    }

    this.highEl.textContent = formatScore(this.high);
    this.playerInfo.classList.remove('paused');
    this.hud.classList.add('hidden');

    // Con "continuar" disponible, el score se envía al salir de esta pantalla
    // (reiniciar, menú o app en segundo plano), no en cada muerte.
    if (!canRevive) this.finalizeScore();
    this.gameoverNameInput.value = this.playerName;

    // Mostrar leaderboard global desde cache inmediatamente; refrescar en background.
    const gameoverLocalLb = document.getElementById('gameover-local-lb')!;
    renderGlobalLeaderboardFromCache(
      gameoverLocalLb,
      this.playerName,
      this.score,
      this.customization.playerDesign,
      this.customization.playerColor,
    );
    renderGlobalLeaderboard(
      gameoverLocalLb,
      this.playerName,
      this.score,
      this.customization.playerDesign,
      this.customization.playerColor,
    ).catch(() => {
      gameoverLocalLb.innerHTML = '<div class="lb-empty">No disponible</div>';
    });

    setTimeout(() => {
      this.finalScoreEl.textContent = formatScore(this.score);
      this.finalScoreEl.style.opacity = '1';
      this.finalScoreEl.style.transform = 'scale(1)';
      this.finalScoreEl.style.transition = 'opacity 0.4s ease-out, transform 0.4s ease-out';
    }, 500);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.gameOverScreen.style.opacity = '1';
        this.gameOverScreen.style.transform = 'scale(1)';
      });
    });
  }

  private reviveLabel(): string {
    return isNative() ? 'Ver anuncio para continuar' : 'Continuar';
  }

  /** Guarda y envía la puntuación de la partida actual una sola vez. */
  private finalizeScore(): void {
    if (this.scoreSubmitted) return;
    this.scoreSubmitted = true;
    runStats.endRun(this.asteroidManager?.currentWave ?? 0, this.score);
    this.director.persist();
    if (this.score <= 0) return;
    saveLocalScore(this.playerName, this.score, this.customization.playerDesign, this.customization.playerColor);
    submitGlobalScoreAsync(this.playerName, this.score, this.customization.playerDesign, this.customization.playerColor);
  }

  tryReviveWithAd(): void {
    if (this.state !== 'gameover' || this.revivesUsed > 0) return;
    if (!isNative()) {
      this.revivesUsed++;
      this.revivePlayer();
      return;
    }

    const reviveBtn = document.getElementById('revive-ad-btn') as HTMLElement;
    if (reviveBtn) {
      reviveBtn.textContent = 'Cargando...';
      reviveBtn.classList.add('hidden');
    }

    showRewardAd((result) => {
      if (result.rewarded) {
        this.revivesUsed++;
        this.revivePlayer();
      } else {
        if (reviveBtn) {
          reviveBtn.textContent = this.reviveLabel();
          reviveBtn.classList.remove('hidden');
        }
      }
    });
  }

  revivePlayer(): void {
    this.director.onRevive();
    if (this.asteroidManager) this.asteroidManager.difficulty = this.director.factor;
    this.state = 'playing';
    hideBanner();
    this.gameOverScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');

    if (this.player) {
      this.player.reset(this.canvas.width / 2, this.canvas.height - 150);
      this.player.setDesign(this.customization.playerDesign);
      this.player.setColor(this.customization.playerColor);
      this.player.setBulletStyle(this.customization.bulletStyle);
      this.player.invulnerableUntil = Date.now() + 4000;
    }

    this.canvas.style.transform = 'scale(1.05)';
    this.canvas.style.opacity = '0';
    this.canvas.style.transition = 'transform 0.3s ease-out, opacity 0.2s ease-out';

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.canvas.style.transform = 'scale(1)';
        this.canvas.style.opacity = '1';
      });
    });

    this.updateHUD();
  }

  /** Puntaje mostrado: sube animado hacia el real (count-up). */
  displayScore = 0;

  updateHUD(): void {
    if (this.score < this.displayScore) this.displayScore = this.score;
  }

  private tickScoreDisplay(): void {
    if (this.displayScore === this.score) return;
    const diff = this.score - this.displayScore;
    this.displayScore += diff > 0 ? Math.max(1, Math.ceil(diff * 0.18)) : diff;
    this.scoreEl.textContent = formatScore(this.displayScore);
  }

  private setWaveLabel(wave: number, phase: number, boss: boolean = false): void {
    const el = document.getElementById('wave-label');
    if (el) el.textContent = boss ? `OLA ${wave} · JEFE` : `OLA ${wave} · ${phase}/3`;
  }

  updatePowerUpIndicator(): void {
    if (!this.powerUpManager) return;
    const activeCount = Object.keys(this.powerUpManager.activePowerUps).length;
    if (activeCount === 0) return;

    for (const [id, pu] of Object.entries(this.powerUpManager.activePowerUps)) {
      if (pu.remaining <= 0 && id !== 'life') continue;

      if (!this.powerUpIcons[id]) {
        this.powerUpIcons[id] = createPowerUpIcon(id, pu, this.powerupIndicator);
      } else {
        delete this.powerUpIcons[id].dataset.fading;
        this.powerUpIcons[id].style.opacity = '1';
      }
    }
  }

  draw(): void {
    this.tickScoreDisplay();
    let offsetX = 0, offsetY = 0;
    if (this.effects.shakeIntensity > 0) {
      offsetX = (Math.random() - 0.5) * this.effects.shakeIntensity * 2;
      offsetY = (Math.random() - 0.5) * this.effects.shakeIntensity * 2;
    }

    this.ctx.save();
    this.ctx.translate(offsetX, offsetY);

    const theme = BACKGROUNDS.find(b => b.id === this.customization.background) ?? BACKGROUNDS[0];
    this.ctx.fillStyle = theme.base;
    this.ctx.fillRect(-10, -10, this.canvas.width + 20, this.canvas.height + 20);

    drawBackground(this.ctx, this.background, this.customization.background);
    drawSpeedLines(this.ctx, this.effects);
    drawTrail(this.ctx, this.effects);

    if (this.state === 'playing') {
      if (this.powerUpManager) this.powerUpManager.draw(this.ctx);
      if (this.asteroidManager) this.asteroidManager.draw(this.ctx);
      if (this.bossManager) this.bossManager.draw(this.ctx);
      if (this.player) this.player.draw(this.ctx, this.powerUpManager?.hasActive('shield') ?? false);
      this.drawRockets();
      drawShockwaves(this.ctx, this.effects);
      drawExplosions(this.ctx, this.effects.explosions);
      drawFloatingTexts(this.ctx, this.effects.floatingTexts);
      drawAnnouncements(this.ctx, this.effects.announcements);
    }

    this.ctx.restore();

    if (this.effects.flashAlpha > 0) {
      this.ctx.fillStyle = `rgba(255, 255, 255, ${this.effects.flashAlpha})`;
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    if (DEBUG_ENABLED && this.state === 'playing' && this.asteroidManager) {
      const boss = this.bossManager?.boss;
      drawDebugOverlay(this.ctx, {
        wave: this.asteroidManager.currentWave,
        phase: this.asteroidManager.currentPhase,
        phaseElapsedMs: runStats.phaseElapsedMs,
        alive: this.asteroidManager.asteroids.length,
        queued: this.asteroidManager.queuedCount,
        dps: runStats.getDps(),
        dda: this.director.factor,
        hitsTaken: runStats.hitsTaken,
        escaped: runStats.escaped,
        tier: this.profiler.tier,
        bossName: boss?.config.name,
        bossHp: boss?.hp,
        bossMaxHp: boss?.maxHp,
      });
    }
  }

  drawRockets(): void {
    this.ctx.fillStyle = '#f59e0b';
    for (const r of this.rockets) {
      this.ctx.beginPath();
      this.ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }

  private _boundLoop = (t: number) => this.loop(t);

  loop(timestamp: number): void {
    const frameDt = (timestamp - this.lastTime) / 1000;
    this.lastTime = timestamp;
    this.frameCount++;

    const settings = this.profiler.getSettings();
    setQualityTier(this.profiler.tier);

    // Protección contra gaps grandes (background, lag, cambio de pestaña).
    // Si el gap supera 250 ms, descartamos el tiempo acumulado para evitar
    // saltos bruscos o simulación en cámara lenta.
    if (frameDt > 0.25) {
      this.acc = 0;
    } else {
      this.acc += frameDt * 1000;
    }

    let steps = 0;
    while (this.acc >= GAME_CONFIG.stepMs && steps < 5) {
      const timeScale = performance.now() < this.slowMoUntil ? 0.4 : 1;
      this.update((GAME_CONFIG.stepMs / 1000) * timeScale);
      this.acc -= GAME_CONFIG.stepMs;
      steps++;
    }
    if (steps === 5) this.acc = 0;

    // Frame skip para ahorrar batería en gama baja (30 fps efectivos).
    const shouldRender = settings.targetFps === 60 || this.frameCount % 2 === 0;
    if (shouldRender) {
      this.profiler.recordFrame(frameDt * 1000);
      this.draw();
    }
    requestAnimationFrame(this._boundLoop);
  }
}

window.addEventListener('load', () => {
  new Game();
});
