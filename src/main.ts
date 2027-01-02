import { GAME_CONFIG, PLAYER_DESIGNS, POWERUP_TYPES, DEFAULT_DESIGN_ID, formatScore, SAVE_KEY } from './core/constants.js';
import { setupInput } from './core/input.js';
import { PerformanceProfiler } from './core/performance.js';
import { setQualityTier, getQualityTier, getQualitySettings } from './core/quality.js';
import { fitCanvas, getRenderScale, getScreenHeight, getScreenWidth } from './core/screen.js';
import { Player } from './entities/player.js';
import { AsteroidManager } from './entities/asteroid.js';
import { BossManager } from './entities/boss.js';
import { PowerUpManager } from './entities/powerup.js';
import { soundManager } from './systems/audio.js';
import { createBackgroundState, updateBackground, drawBackground, type BackgroundState } from './background.js';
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
import { checkAllCollisions, updateRockets, applyPowerUp } from './systems/collision.js';
import { saveLocalScore, renderLocalLeaderboard, renderGlobalLeaderboard, renderNearbyGlobal, submitGlobalScoreAsync, type Me } from './ui/leaderboard.js';
import { selectDesign, selectColor, SettingsLists, type CustomizationState } from './ui/customization.js';
import { Screens } from './ui/screens.js';
import { ProfileScreen } from './ui/profile.js';
import { findSlot, replaceBroken } from './ui/rewards.js';
import { StoreScreen } from './ui/store.js';
import { PlayerSheet } from './ui/player-card.js';
import { WelcomeSheet } from './ui/welcome.js';
import { DEFAULT_NAME, account, cleanName } from './core/account.js';
import { refreshCatalog } from './core/catalog.js';
import { drawRocket, drawFreezeVignette } from './entities/powerup-render.js';
import { getWordmarkSVG, getSplashLogoSVG } from './ui/logo.js';
import { Hangar } from './ui/hangar.js';
import { icon, paintIcons } from './ui/icons.js';
import { preloadCore } from './core/sprites.js';
import type { GameState, GameInput, Rocket, BossTypeKey } from './core/types.js';
import { runStats } from './systems/stats.js';
import { DifficultyDirector } from './systems/difficulty.js';
import { DEBUG_ENABLED, debugFlags, initDebug, drawDebugOverlay } from './core/debug.js';

const $ = (id: string) => document.getElementById(id)!;

/** Duración de cada número de la cuenta regresiva. */
const COUNT_MS = 650;

class Game {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  scoreEl: HTMLElement;
  startScreen: HTMLElement;
  hud: HTMLElement;
  waveEl: HTMLElement;
  recordEl: HTMLElement;
  nameInput: HTMLInputElement;
  screens: Screens;
  settings: SettingsLists;
  profile!: ProfileScreen;
  store!: StoreScreen;
  welcome!: WelcomeSheet;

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
  private debugPowerUpIdx = -1;
  background: BackgroundState;

  effects = createEffectsState();

  lastTime = 0;
  acc = 0;

  customization: CustomizationState;
  hangar: Hangar;
  bossActive: boolean = false;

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
  profiler = new PerformanceProfiler();
  /** Cuadros de la pantalla desde el último dibujo. */
  private framesSinceDraw = 0;
  /** La partida avanzó (o el canvas se borró) desde el último dibujo. */
  private dirty = true;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.scoreEl = document.getElementById('score')!;
    this.startScreen = $('start-screen');
    this.hud = $('hud');
    this.waveEl = $('hud-wave');
    this.recordEl = $('hud-record');
    this.nameInput = $('gameover-name-input') as HTMLInputElement;

    this.playerName = cleanName(localStorage.getItem('blasto_playerName') ?? '') || DEFAULT_NAME;
    $('start-name-display').textContent = this.playerName;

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

    this.background = createBackgroundState();

    paintIcons();
    this.hangar = new Hangar({
      get: () => ({ design: this.customization.playerDesign, color: this.customization.playerColor }),
      setDesign: (id) => selectDesign(this.customization, id),
      setColor: (color) => selectColor(this.customization, color),
    });
    this.settings = new SettingsLists(this.customization);
    this.screens = new Screens((e) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') this.pause();
    });
    this.keys = setupInput(() => this.state === 'playing');
    this.setSound(localStorage.getItem('blasto_soundEnabled') !== 'false');
    this.initScreens();
    this.updateStartButtons();
    this.screens.open('hangar', false);
    // También en un dispositivo que ya tenía nombre: la cuenta puede existir en otro, así que nunca se crea sin preguntar.
    if (!account.profile && !account.closed) this.welcome.open(() => undefined, true);
    else void this.store.resume();

    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.handleVisibilityChange());

    this.initSplash();
    this.initLogo();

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
      die: () => this.gameOver(),
      spawnPowerUp: () => {
        if (!this.powerUpManager) return;
        const types = Object.values(POWERUP_TYPES);
        this.debugPowerUpIdx = (this.debugPowerUpIdx + 1) % types.length;
        this.powerUpManager.spawn(types[this.debugPowerUpIdx]);
      },
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  resize(): void {
    fitCanvas(this.canvas, this.profiler.getSettings().maxDpr);
    this.dirty = true;
    // Cambiar el tamaño borra el canvas; en pausa nadie más lo repinta.
    if (this.state === 'paused' || this.state === 'countdown') this.draw();
  }

  initSplash(): void {
    const splash = document.getElementById('splash-screen');
    const splashLogo = document.getElementById('splash-logo');
    if (splashLogo) splashLogo.innerHTML = getSplashLogoSVG(120);
    if (!splash) return;
    const errorBox = document.getElementById('splash-error')!;
    const minTime = new Promise((r) => setTimeout(r, 800));
    const load = () => {
      errorBox.classList.add('hidden');
      const fonts = Promise.all([document.fonts.load('700 20px Tektur'), document.fonts.load('900 20px Tektur')]).catch(() => undefined);
      Promise.all([preloadCore(this.customization.playerDesign, this.customization.background), this.hangar.preload(), fonts, minTime]).then(
        () => {
          splash.classList.add('leaving');
          setTimeout(() => { splash.style.display = 'none'; }, 400);
        },
        () => errorBox.classList.remove('hidden'),
      );
    };
    document.getElementById('splash-retry')!.addEventListener('click', load);
    load();
  }

  initLogo(): void {
    const container = document.getElementById('logo-container');
    if (container) container.innerHTML = getWordmarkSVG();
  }

  /** Botones y pantallas. Cada botón tiene un solo manejador de clic, con su sonido. */
  private initScreens(): void {
    const on = (id: string, fn: () => void, sound: 'menu_click' | 'menu_back' = 'menu_click') =>
      $(id).addEventListener('click', () => { soundManager.play(sound); fn(); });
    const s = this.screens;

    s.add('hangar', {
      el: this.startScreen, cover: true, focus: this.readSavedGame() ? '#resume-btn' : '#start-btn', back: () => undefined,
      keys: (e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (dir) this.hangar.step(dir);
        // Sin un botón enfocado, Enter y Espacio empiezan a jugar.
        else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) $('start-btn').click();
        else return false;
        return true;
      },
    });
    on('start-btn', () => this.startGame());
    on('resume-btn', () => this.resumeGame());

    s.addSheet('waves', 'wave-sheet', '.wave-chip.selected');
    on('start-wave-btn', () => { this.renderStartWaveChips(); s.open('waves'); });
    on('wave-sheet-close', () => s.back());

    this.profile = new ProfileScreen(s, {
      ship: () => ({ design: this.customization.playerDesign, color: this.customization.playerColor }),
      name: () => this.playerName,
      best: () => this.high,
      onCreate: () => this.welcome.open(() => this.profile.render()),
      onStore: () => this.store.open(),
      onSync: () => this.syncAccount(),
      onErase: () => this.eraseProgress(),
    });
    this.welcome = new WelcomeSheet(s, this.profile, { name: () => this.playerName, setName: (name) => this.setName(name) });
    this.store = new StoreScreen(s, {
      ship: () => ({ design: this.customization.playerDesign, color: this.customization.playerColor }),
      onCreate: (done) => this.welcome.open(() => { this.syncAccount(); done(); }),
      onUse: (item) => {
        s.close('store');
        // Si la tienda se abrió desde el perfil, ese es el que se usa.
        s.close('profile');
        this.profile.openLooks(findSlot(item.id) ?? 'avatar', item.id);
      },
    });
    void refreshCatalog();
    void account.refresh().then(() => this.syncAccount());
    // Estos errores no suben por la página, pero se pueden capturar.
    document.addEventListener('error', (e) => replaceBroken(e.target), true);
    on('profile-btn', () => this.profile.open());

    s.addSheet('name', 'name-sheet', 'input');
    const field = $('name-input') as HTMLInputElement;
    on('profile-rename', () => { field.value = this.playerName; s.open('name'); field.select(); });
    on('name-cancel', () => s.back(), 'menu_back');
    $('name-form').addEventListener('submit', (e) => {
      e.preventDefault();
      soundManager.play('menu_click');
      this.setName(field.value);
      s.close('name');
      this.profile.render();
    });

    s.add('settings', { el: $('settings-screen'), cover: true, focus: '#settings-back', back: () => s.close('settings') });
    on('settings-btn', () => { this.settings.refresh(); s.open('settings'); });
    on('settings-back', () => s.back(), 'menu_back');
    on('settings-sound', () => this.setSound(!this.soundOn));

    const tabs = Array.from($('leaderboard-screen').querySelectorAll<HTMLElement>('.lb-tab'));
    const showTab = (tab: HTMLElement) => {
      for (const t of tabs) {
        t.setAttribute('aria-selected', String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
        $(t.dataset.list!).classList.toggle('hidden', t !== tab);
      }
    };
    s.add('leaderboard', {
      el: $('leaderboard-screen'), cover: true, focus: '#leaderboard-back', back: () => s.close('leaderboard'),
      keys: (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
        const next = tabs.find((t) => t.getAttribute('aria-selected') !== 'true')!;
        next.click();
        next.focus();
        return true;
      },
    });
    for (const tab of tabs) on(tab.id, () => showTab(tab));
    const playerSheet = new PlayerSheet(s);
    on('leaderboard-btn', () => {
      renderLocalLeaderboard($('lb-local-list'), this.me());
      void renderGlobalLeaderboard($('lb-global-list'), this.me(), (entry) => {
        soundManager.play('menu_click');
        void playerSheet.open(entry);
      });
      showTab(tabs[0]);
      s.open('leaderboard');
    });
    on('leaderboard-back', () => s.back(), 'menu_back');

    s.add('pause', {
      el: $('pause-screen'), focus: '#pause-resume', back: () => this.startCountdown(),
      keys: (e) => {
        if (e.key !== 'p' && e.key !== 'P') return false;
        this.startCountdown();
        return true;
      },
    });
    on('pause-btn', () => this.pause());
    on('pause-resume', () => this.startCountdown());
    on('pause-sound', () => this.setSound(!this.soundOn));
    on('pause-exit', () => this.backToMenu(), 'menu_back');

    s.add('gameover', { el: $('game-over-screen'), focus: '.play-btn:not(.hidden)', armMs: 700, back: () => this.backToMenu() });
    on('revive-btn', () => this.revive());
    on('go-again', () => this.restart());
    on('go-menu', () => this.backToMenu(), 'menu_back');
    on('go-account', () => {
      this.setName(this.nameInput.value);
      this.welcome.open(() => {
        this.nameInput.value = this.playerName;
        this.inviteToAccount();
        renderNearbyGlobal($('go-board'), this.me());
      });
    });
    this.nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.nameInput.blur(); });

    // Botón Atrás de Android (MainActivity). En el Hangar no hace nada aquí: la app pasa al fondo.
    (window as unknown as { blastoBack: () => boolean }).blastoBack = () => {
      if (this.state === 'playing' || this.state === 'countdown') {
        this.pause();
        return true;
      }
      return s.top !== 'hangar' && s.back();
    };
  }

  private soundOn = true;

  private setSound(enabled: boolean): void {
    this.soundOn = enabled;
    localStorage.setItem('blasto_soundEnabled', String(enabled));
    soundManager.setEnabled(enabled);
    for (const id of ['pause-sound', 'settings-sound']) $(id).setAttribute('aria-checked', String(enabled));
    $('pause-sound-icon').innerHTML = icon(enabled ? 'sound' : 'mute');
  }

  private setName(raw: string): void {
    const name = cleanName(raw);
    if (!name) return;
    this.playerName = name;
    localStorage.setItem('blasto_playerName', name);
    $('start-name-display').textContent = name;
    void account.rename(name);
  }

  /** Aplica el nombre y el récord de la cuenta, que pudieron cambiar en otro dispositivo o juego. */
  private syncAccount(): void {
    const p = account.profile;
    if (!p) return;
    this.setName(p.name);
    if (p.best > this.high) {
      this.high = p.best;
      localStorage.setItem('blasto_high', String(p.best));
    }
    if (this.state === 'start') this.updateStartButtons();
  }

  /** Empieza de cero en este dispositivo. Se conservan la nave, los colores y los ajustes. */
  private eraseProgress(): void {
    for (const key of ['high', 'leaderboard', 'bestWave', 'startWave', 'skill', 'playtest']) localStorage.removeItem(`blasto_${key}`);
    localStorage.removeItem(SAVE_KEY);
    this.high = 0;
    this.score = 0;
    this.updateStartButtons();
  }

  private me(): Me {
    return {
      name: this.playerName, score: this.score, best: this.high,
      designId: this.customization.playerDesign, color: this.customization.playerColor,
      tag: account.profile?.tag, reward: account.shownReward,
      avatar: account.profile?.avatar ?? undefined, avatarImage: account.profile?.customAvatar.image, card: account.profile?.card ?? undefined,
    };
  }

  /** Partida abierta en el servidor, que comprueba el puntaje con su duración. Sin conexión, `id` queda en null. */
  private run: { id: string | null } = { id: null };

  private openRun(): void {
    const run: { id: string | null } = { id: null };
    this.run = run;
    void account.startRun(this.playerName).then((id) => { run.id = id; });
  }

  // ---------------- Pausa ----------------
  /** Momento en que se congeló la partida: lo que se mide con reloj se recorre al reanudar. */
  private frozenAt = 0;
  private countTimer = 0;

  pause(): void {
    if (this.state !== 'playing' && this.state !== 'countdown') return;
    window.clearTimeout(this.countTimer);
    $('countdown').classList.add('hidden');
    if (this.state === 'playing') this.frozenAt = Date.now();
    this.state = 'paused';
    $('pause-info').textContent = `Ola ${this.waveNumber()} · ${formatScore(this.score)} pts`;
    this.screens.open('pause');
  }

  /** 3, 2, 1 sobre la partida congelada, para dar tiempo de colocar el dedo. */
  private startCountdown(): void {
    this.screens.reset();
    this.state = 'countdown';
    const el = $('countdown');
    const step = (n: number) => {
      if (n === 0) {
        el.classList.add('hidden');
        this.unfreeze();
        return;
      }
      el.innerHTML = `<b>${n}</b>`;
      soundManager.play('menu_click');
      this.countTimer = window.setTimeout(() => step(n - 1), COUNT_MS);
    };
    el.classList.remove('hidden');
    step(3);
  }

  private unfreeze(): void {
    const ms = Date.now() - this.frozenAt;
    if (this.player) this.player.invulnerableUntil += ms;
    this.slowMoUntil += ms;
    this.keys.useStored = false;
    this.state = 'playing';
    this.lastTime = performance.now();
    this.acc = 0;
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      if (this.state === 'gameover') this.finalizeScore();
      this.pause();
      soundManager.suspend();
    } else {
      soundManager.resume();
      this.lastTime = performance.now();
      this.acc = 0;
    }
  }

  private waveNumber(): number {
    return Math.max(1, this.asteroidManager?.currentWave ?? 1);
  }

  backToMenu(): void {
    if (this.state === 'paused') this.saveGameState();
    if (this.state === 'gameover') {
      this.setName(this.nameInput.value);
      this.finalizeScore();
    }
    if (this.powerUpManager) this.powerUpManager.activePowerUps = {};
    this.hud.classList.add('hidden');
    this.starSpeedMult = 1.0;
    this.targetStarSpeedMult = 1.0;
    this.currentTier = 0;
    this.state = 'start';
    this.updateStartButtons();
    this.hangar.resume();
    this.screens.reset('hangar');
  }

  saveGameState(): void {
    if (!this.asteroidManager || !this.powerUpManager) return;
    const save = {
      score: this.score,
      wave: this.asteroidManager.currentWave,
      killsSinceLastSpawn: this.powerUpManager.killsSinceLastSpawn,
      storedPowerUp: this.powerUpManager.stored?.id ?? null,
      runId: this.run.id,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  }

  private readSavedGame(): { score: number; wave: number } | null {
    try {
      const save = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      return save && typeof save.score === 'number' && typeof save.wave === 'number' ? save : null;
    } catch {
      return null;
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

  /** Selector de ola inicial. Las olas no alcanzadas salen bloqueadas. */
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
      chip.innerHTML = isUnlocked ? String(w) : `${icon('lock')}${w}`;
      chip.setAttribute('aria-pressed', String(w === current));
      if (!isUnlocked) {
        chip.disabled = true;
        chip.title = `Alcanza la ola ${w}`;
        list.appendChild(chip);
        continue;
      }
      const pick = () => {
        localStorage.setItem('blasto_startWave', String(w));
        soundManager.play('menu_click');
        this.renderStartWaveChips();
        this.updateStartButtons();
        list.querySelector<HTMLElement>('.selected')?.focus();
      };
      chip.addEventListener('click', pick);
      list.appendChild(chip);
    }
  }

  updateStartButtons(): void {
    const save = this.readSavedGame();
    $('resume-btn').classList.toggle('hidden', !save);
    if (save) $('resume-btn').textContent = `Continuar · ola ${Math.max(1, save.wave)}`;
    document.getElementById('start-wave-label')!.textContent = `Desde la ola ${this.getStartWave()}`;
    document.getElementById('hangar-record-value')!.textContent = formatScore(this.high);
    this.hangar.refresh();
  }

  /** Estado común de una partida nueva o reanudada. */
  private setupRun(): void {
    this.state = 'playing';
    this.displayScore = this.score;
    this.scoreEl.textContent = formatScore(this.score);
    this.screens.reset();
    this.hangar.release();
    this.hud.classList.remove('hidden');
    this.recordEl.classList.add('hidden');
    this.hudWave = 0;
    this.profiler.reset();
    this.revivesUsed = 0;
    this.scoreSubmitted = false;

    this.effects = createEffectsState();
    this.bossActive = false;

    this.starSpeedMult = 1.0;
    this.targetStarSpeedMult = 1.0;

    this.player = new Player(getScreenWidth() / 2, getScreenHeight() - 150);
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

      announce(this.effects.announcements, getScreenHeight(), getScreenWidth(), txt, {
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
            announce(this.effects.announcements, getScreenHeight(), getScreenWidth(), '¡FURIA!', { color: boss.getExplosionColor(), fontSize: 64 });
          };
        }
        this.bossActive = true;
        triggerShake(this.effects, 10, 300);
        const ac = this.bossManager.boss!.getAnnouncementConfig();
        announce(this.effects.announcements, getScreenHeight(), getScreenWidth(), ac.text, { color: ac.color, fontSize: ac.fontSize });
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
    this.run = { id: null };
    const am = this.asteroidManager!;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const save = JSON.parse(raw);
        this.score = save.score;
        this.run = { id: save.runId ?? null };
        am.jumpToWave(save.wave);
        runStats.startRun(save.wave);
        this.powerUpManager!.killsSinceLastSpawn = save.killsSinceLastSpawn ?? 0;
        const stored = Object.values(POWERUP_TYPES).find(t => t.id === save.storedPowerUp && t.id !== 'life');
        if (stored) this.powerUpManager!.stored = stored;
        this.currentTier = Math.min(4, Math.floor((save.wave - 1) / 5));
      }
    } catch {
      am.jumpToWave(0);
      this.currentTier = 0;
    }
    this.playEntryTransition();
  }

  startGame(): void {
    localStorage.removeItem(SAVE_KEY);
    localStorage.setItem('blasto_playerName', this.playerName);
    this.score = 0;
    const startWave = this.getStartWave();
    this.currentTier = Math.min(4, Math.floor((startWave - 1) / 5));
    this.setupRun();
    this.openRun();
    runStats.startRun(startWave);
    if (startWave > 1) {
      // Saltar olas: puntaje desde 0 (sin los bonos de las olas saltadas) y triple disparo de arranque.
      this.asteroidManager!.jumpToWave(startWave);
      this.powerUpManager!.activate(POWERUP_TYPES.TRIPLE);
      announce(this.effects.announcements, getScreenHeight(), getScreenWidth(), `OLA ${startWave}`, { color: '#22d3ee', fontSize: 56 });
    } else {
      this.asteroidManager!.spawnInitial();
    }
    triggerShake(this.effects, 5, 100);
    this.playEntryTransition();
  }

  restart(): void {
    this.setName(this.nameInput.value);
    this.finalizeScore();
    this.startGame();
  }

  update(dt: number): void {
    if (this.state === 'paused' || this.state === 'countdown') return;
    if (this.effects.hitStopMs > 0) {
      // Hit-stop: congela la simulación unos ms para dar peso al impacto.
      this.effects.hitStopMs -= dt * 1000;
      return;
    }
    this.starSpeedMult += (this.targetStarSpeedMult - this.starSpeedMult) * dt * 1.5;
    if (this.state !== 'gameover') updateBackground(this.background, dt, this.state === 'playing', this.starSpeedMult);
    const tierBase = 1.0 + this.currentTier * 0.4;
    const excessSpeed = Math.max(0, this.starSpeedMult - tierBase);
    updateSpeedLines(this.effects, dt, excessSpeed, getScreenWidth(), getScreenHeight());
    updateShake(this.effects, dt);
    updateFlash(this.effects, dt);
    updateTrail(this.effects, dt);
    updateShockwaves(this.effects, dt);
    updateFloatingTexts(this.effects.floatingTexts, dt);
    updateAnnouncements(this.effects.announcements, dt);
    updateExplosions(this.effects.explosions, dt);

    if (this.state !== 'playing') return;
    if (!this.player || !this.asteroidManager || !this.bossManager || !this.powerUpManager) return;
    runStats.tick(dt * 1000);

    const frozen = this.powerUpManager.hasActive('freeze');
    const hasTriple = this.powerUpManager.hasActive('triple');

    this.player.update(dt, this.keys, frozen, hasTriple);

    if (this.keys.useStored) {
      this.keys.useStored = false;
      const stored = this.powerUpManager.stored;
      if (stored) {
        const [ox, oy] = this.powerUpManager.getOrbitPos(this.player.x, this.player.y, this.player.radius);
        this.powerUpManager.useStored();
        applyPowerUp(stored, ox, oy, this.player, this.asteroidManager, this.powerUpManager, this.rockets, this.effects);
      }
    }

    const now = Date.now();
    if (now - this.player.lastFireTime < 20 && now - this.lastShootSound > 100) {
      this.lastShootSound = now;
      soundManager.play('shoot');
    }

    this.asteroidManager.update(dt, frozen);
    this.bossManager.update(dt, this.player);
    this.powerUpManager.update(dt, frozen);
    this.powerUpManager.updateActive(dt);

    updateRockets(this.rockets, dt, frozen, getScreenWidth(), getScreenHeight(), this.asteroidManager);

    const result = checkAllCollisions(
      this.player,
      this.asteroidManager,
      this.bossManager,
      this.powerUpManager,
      this.rockets,
      this.effects,
    );

    if (result === -1) {
      if (DEBUG_ENABLED && debugFlags.god) {
        this.player.invulnerableUntil = Date.now() + 1000;
      } else {
        this.gameOver();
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

    addTrailParticle(this.effects, this.player);
  }

  gameOver(): void {
    this.state = 'gameover';
    localStorage.removeItem(SAVE_KEY);
    soundManager.play('gameover');
    triggerFlash(this.effects, 0.6);
    triggerShake(this.effects, 12, 300);
    if (this.player) {
      const { x, y } = this.player;
      this.effects.explosions.push(createExplosion(x, y, this.customization.playerColor, 1.8));
      addShockwave(this.effects, x, y, this.customization.playerColor, 120);
    }

    const isRecord = this.score > this.high;
    if (isRecord) {
      this.high = this.score;
      localStorage.setItem('blasto_high', String(this.high));
    }
    if (this.powerUpManager) this.powerUpManager.activePowerUps = {};

    // Con "continuar" disponible, el puntaje se envía al salir de esta pantalla
    // (otra partida, menú o app en segundo plano), no en cada muerte.
    // Sin cuenta también espera: si la crea aquí, el puntaje queda en ella.
    const canRevive = this.revivesUsed === 0;
    if (!canRevive && account.profile) this.finalizeScore();

    this.hud.classList.add('hidden');
    $('go-record').classList.toggle('hidden', !isRecord);
    $('final-score').textContent = formatScore(this.score);
    $('go-info').textContent = `Ola ${this.waveNumber()}${isRecord ? '' : ` · Récord ${formatScore(this.high)}`}`;
    // El nombre viaja con el puntaje: ya enviado, no tiene caso editarlo aquí.
    $('go-name').classList.toggle('hidden', this.scoreSubmitted);
    this.nameInput.value = this.playerName;
    this.setReviveButton(canRevive);
    this.inviteToAccount();
    renderNearbyGlobal($('go-board'), this.me());
    this.screens.open('gameover');
  }

  /** Invita a crear la cuenta, o a guardar el código de una que se creó sola. */
  private inviteToAccount(): void {
    const btn = $('go-account');
    btn.textContent = account.profile ? 'Guarda tu código secreto' : 'Crear cuenta';
    btn.classList.toggle('hidden', account.codeSeen);
  }

  /** "Continuar" es la acción principal mientras quede; después lo es "Jugar otra vez". */
  private setReviveButton(available: boolean): void {
    $('revive-btn').classList.toggle('hidden', !available);
    $('go-again').className = available ? 'plain-btn' : 'play-btn';
  }

  /** Guarda y envía la puntuación de la partida actual una sola vez. */
  private finalizeScore(): void {
    if (this.scoreSubmitted) return;
    this.scoreSubmitted = true;
    runStats.endRun(this.asteroidManager?.currentWave ?? 0, this.score);
    this.director.persist();
    if (this.score <= 0) return;
    saveLocalScore(this.playerName, this.score, this.customization.playerDesign, this.customization.playerColor);
    submitGlobalScoreAsync(this.playerName, this.score, this.customization.playerDesign, this.customization.playerColor, this.run.id);
  }

  /** Continúa la partida, una sola vez. */
  revive(): void {
    if (this.state !== 'gameover' || this.revivesUsed > 0) return;
    this.revivesUsed++;
    this.revivePlayer();
  }

  revivePlayer(): void {
    this.director.onRevive();
    if (this.asteroidManager) this.asteroidManager.difficulty = this.director.factor;
    this.hud.classList.remove('hidden');

    if (this.player) {
      this.player.reset(getScreenWidth() / 2, getScreenHeight() - 150);
      this.player.setDesign(this.customization.playerDesign);
      this.player.setColor(this.customization.playerColor);
      this.player.setBulletStyle(this.customization.bulletStyle);
      this.player.invulnerableUntil = Date.now() + 4000;
    }

    // La escena nueva se pinta una vez y queda quieta durante la cuenta.
    this.frozenAt = Date.now();
    this.startCountdown();
    this.draw();
  }

  /** Puntaje mostrado: sube animado hacia el real (count-up). */
  displayScore = 0;

  updateHUD(): void {
    if (this.score < this.displayScore) this.displayScore = this.score;
  }

  private hudWave = 0;

  private tickHud(): void {
    if (this.state === 'start') return;
    const wave = this.waveNumber();
    if (wave !== this.hudWave) {
      this.hudWave = wave;
      this.waveEl.textContent = `Ola ${wave}`;
    }
    if (this.high > 0 && this.score > this.high) this.recordEl.classList.remove('hidden');
    if (this.displayScore === this.score) return;
    const diff = this.score - this.displayScore;
    this.displayScore += diff > 0 ? Math.max(1, Math.ceil(diff * 0.18)) : diff;
    this.scoreEl.textContent = formatScore(this.displayScore);
  }

  draw(): void {
    this.tickHud();
    let offsetX = 0, offsetY = 0;
    if (this.effects.shakeIntensity > 0) {
      offsetX = (Math.random() - 0.5) * this.effects.shakeIntensity * 2;
      offsetY = (Math.random() - 0.5) * this.effects.shakeIntensity * 2;
    }

    const dpr = getRenderScale();
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.save();
    this.ctx.translate(offsetX, offsetY);

    drawBackground(this.ctx, this.background, this.customization.background, offsetX !== 0 || offsetY !== 0);
    drawSpeedLines(this.ctx, this.effects);
    drawTrail(this.ctx, this.effects);

    const inRun = this.state !== 'start';
    const frost = inRun ? this.getFreezeIntensity() : 0;
    if (inRun) {
      const pum = this.powerUpManager;
      if (pum) pum.draw(this.ctx);
      if (this.asteroidManager) this.asteroidManager.draw(this.ctx, frost);
      if (this.bossManager) this.bossManager.draw(this.ctx);
      if (this.player && this.state !== 'gameover') {
        this.player.draw(this.ctx, {
          shield: pum?.getRemainingTime('shield') ?? 0,
          triple: pum?.getRemainingTime('triple') ?? 0,
          life: pum?.hasActive('life') ?? false,
        });
        pum?.drawStored(this.ctx, this.player.x, this.player.y, this.player.radius);
      }
      this.drawRockets();
      drawShockwaves(this.ctx, this.effects);
      drawExplosions(this.ctx, this.effects.explosions);
      drawFloatingTexts(this.ctx, this.effects.floatingTexts);
      drawAnnouncements(this.ctx, this.effects.announcements);
    }

    this.ctx.restore();

    if (frost > 0.01) drawFreezeVignette(this.ctx, getScreenWidth(), getScreenHeight(), frost, Date.now() / 1000);

    if (this.effects.flashAlpha > 0) {
      this.ctx.fillStyle = `rgba(255, 255, 255, ${this.effects.flashAlpha})`;
      this.ctx.fillRect(0, 0, getScreenWidth(), getScreenHeight());
    }

    if (DEBUG_ENABLED && inRun && this.asteroidManager) {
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
    if (this.rockets.length === 0) return;
    const t = Date.now() / 1000;
    for (const r of this.rockets) drawRocket(this.ctx, r, t);
  }

  /** 0..1: entra en 0.3 s y se desvanece en el último segundo del FREEZE. */
  getFreezeIntensity(): number {
    const pu = this.powerUpManager?.activePowerUps.freeze;
    if (!pu) return 0;
    const fadeIn = Math.min(1, (pu.maxDuration - pu.remaining) / 300);
    const fadeOut = Math.min(1, pu.remaining / 1000);
    return Math.max(0, Math.min(fadeIn, fadeOut));
  }

  private _boundLoop = (t: number) => this.loop(t);

  loop(timestamp: number): void {
    const frameDt = (timestamp - this.lastTime) / 1000;
    this.lastTime = timestamp;
    this.framesSinceDraw++;

    const settings = this.profiler.getSettings();
    if (getQualityTier() !== this.profiler.tier) {
      setQualityTier(this.profiler.tier);
      document.body.classList.toggle('low-fx', this.profiler.tier === 'low');
      this.resize();
    }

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
      this.dirty = true;
    }
    if (steps === 5) this.acc = 0;

    // La partida avanza a 60 pasos por segundo: en pantallas de 90 o 120 Hz, los cuadros
    // sin un paso nuevo repetirían la misma imagen y no se dibujan.
    // En gama baja se dibuja uno de cada dos cuadros (30 fps efectivos a 60 Hz).
    // En pausa el canvas conserva la última imagen: no se vuelve a dibujar.
    const frozen = this.state === 'paused' || this.state === 'countdown';
    if (!frozen) this.profiler.recordFrame(frameDt * 1000);
    if (!frozen && this.dirty && (settings.targetFps === 60 || this.framesSinceDraw >= 2)) {
      this.dirty = false;
      this.framesSinceDraw = 0;
      this.draw();
    }
    // La nave del menú siempre va a la frecuencia de la pantalla, también en gama baja.
    if (this.state === 'start') this.hangar.draw(timestamp);
    requestAnimationFrame(this._boundLoop);
  }
}

window.addEventListener('load', () => {
  new Game();
});
