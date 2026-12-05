/**
 * RICOCHET
 * Application Entry Point
 * Version: 0.0.2
 *
 * Application initialization, interface integration,
 * direct combat controls, persistent settings,
 * sound effects and competition management.
 */

import { CONFIG } from "./config.js";

import {
  createGame,
  GAME_STATES
} from "./game.js";

const APP_VERSION = "0.0.2";

const STORAGE_KEY = "ricochet.settings.v1";

const DEFAULT_SETTINGS = {

  ...CONFIG.settings,

  difficulty: CONFIG.ai.defaultDifficulty

};

// --------------------------------------------------
// General utilities
// --------------------------------------------------

function requireElement(id) {

  const element = document.getElementById(id);

  if (!element) {

    throw new Error(
      `Required interface element missing: ${id}`
    );
  }

  return element;
}

function setText(element, value) {

  if (!element) return;

  const text = String(value);

  if (element.textContent !== text) {

    element.textContent = text;
  }
}

function setVisible(element, visible) {

  if (!element) return;

  element.hidden = !visible;
}

function setDisabled(element, disabled) {

  if (!element) return;

  element.disabled = Boolean(disabled);
}

function clamp(value, minimum, maximum) {

  return Math.max(
    minimum,
    Math.min(maximum, value)
  );
}

function formatTime(seconds) {

  const total = Math.max(

    0,

    Math.ceil(seconds || 0)

  );

  const minutes = Math.floor(total / 60);

  const remaining = total % 60;

  return (

    `${minutes}:` +

    String(remaining).padStart(2, "0")

  );
}

function ordinal(value) {

  const number = Number(value);

  const lastTwo = number % 100;

  if (lastTwo >= 11 && lastTwo <= 13) {

    return `${number}TH`;
  }

  switch (number % 10) {

    case 1:
      return `${number}ST`;

    case 2:
      return `${number}ND`;

    case 3:
      return `${number}RD`;

    default:
      return `${number}TH`;
  }
}

// --------------------------------------------------
// Persistent settings
// --------------------------------------------------

function validateSettings(input = {}) {

  const settings = {

    ...DEFAULT_SETTINGS

  };

  if (!input || typeof input !== "object") {

    return settings;
  }

  if (CONFIG.ai.difficulties[input.difficulty]) {

    settings.difficulty = input.difficulty;
  }

  const booleanKeys = [

    "soundEnabled",

    "hapticsEnabled",

    "trajectoryEnabled",

    "reducedMotion"

  ];

  for (const key of booleanKeys) {

    if (typeof input[key] === "boolean") {

      settings[key] = input[key];
    }
  }

  if (Number.isFinite(input.masterVolume)) {

    settings.masterVolume = clamp(

      input.masterVolume,

      0,

      1

    );
  }

  return settings;
}

function loadSettings() {

  try {

    const stored = localStorage.getItem(

      STORAGE_KEY

    );

    if (!stored) {

      return { ...DEFAULT_SETTINGS };
    }

    return validateSettings(

      JSON.parse(stored)

    );

  } catch {

    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {

  try {

    localStorage.setItem(

      STORAGE_KEY,

      JSON.stringify(settings)

    );

  } catch {

    // Gameplay remains available when
    // persistent browser storage is blocked.
  }
}

// --------------------------------------------------
// Audio engine
// --------------------------------------------------

class AudioEngine {

  constructor(settings) {

    this.settings = { ...settings };

    this.context = null;

    this.master = null;

    this.lastPlayed = new Map();

    this.unavailable = false;
  }

  async unlock() {

    if (

      this.unavailable ||

      !this.settings.soundEnabled

    ) {
      return;
    }

    try {

      if (!this.context) {

        const AudioContextClass =

          window.AudioContext ||

          window.webkitAudioContext;

        if (!AudioContextClass) {

          this.unavailable = true;

          return;
        }

        this.context = new AudioContextClass();

        this.master = this.context.createGain();

        this.master.gain.value =

          this.settings.masterVolume;

        this.master.connect(

          this.context.destination

        );
      }

      if (this.context.state === "suspended") {

        await this.context.resume();
      }

    } catch {

      // Audio failure must not stop gameplay.
    }
  }

  updateSettings(settings) {

    this.settings = { ...settings };

    if (this.master && this.context) {

      const volume = settings.soundEnabled

        ? settings.masterVolume

        : 0;

      this.master.gain.setTargetAtTime(

        volume,

        this.context.currentTime,

        0.02

      );
    }
  }

  allowSound(type, interval = 0.04) {

    if (

      !this.settings.soundEnabled ||

      !this.context ||

      !this.master ||

      this.context.state !== "running"

    ) {

      return false;
    }

    const now = this.context.currentTime;

    const previous =

      this.lastPlayed.get(type) ??

      -Infinity;

    if (now - previous < interval) {

      return false;
    }

    this.lastPlayed.set(type, now);

    return true;
  }

  tone(
    frequency,
    duration = 0.08,
    volume = 0.15,
    type = "sine",
    endFrequency = frequency,
    delay = 0
  ) {

    if (

      !this.settings.soundEnabled ||

      !this.context ||

      !this.master ||

      this.context.state !== "running"

    ) {
      return;
    }

    try {

      const now =

        this.context.currentTime + delay;

      const oscillator =

        this.context.createOscillator();

      const gain =

        this.context.createGain();

      oscillator.type = type;

      oscillator.frequency.setValueAtTime(

        Math.max(20, frequency),

        now

      );

      oscillator.frequency.exponentialRampToValueAtTime(

        Math.max(20, endFrequency),

        now + duration

      );

      gain.gain.setValueAtTime(

        0.001,

        now

      );

      gain.gain.linearRampToValueAtTime(

        Math.max(0.001, volume),

        now + 0.008

      );

      gain.gain.exponentialRampToValueAtTime(

        0.001,

        now + duration

      );

      oscillator.connect(gain);

      gain.connect(this.master);

      oscillator.start(now);

      oscillator.stop(now + duration + 0.01);

      oscillator.onended = () => {

        oscillator.disconnect();

        gain.disconnect();
      };

    } catch {

      // Ignore isolated audio errors.
    }
  }

  countdown() {

    if (!this.allowSound("countdown", 0.15)) {

      return;
    }

    this.tone(

      440,

      0.09,

      0.12,

      "sine"

    );
  }

  playEvent(event) {

    if (!event?.type) return;

    if (!this.allowSound(event.type)) return;

    switch (event.type) {

      case "launch":

        this.tone(
          160, 0.08, 0.12, "triangle", 90
        );

        break;

      case "fire":

        this.tone(
          720, 0.045, 0.09, "triangle", 230
        );

        break;

      case "collision":

        this.tone(
          115, 0.065, 0.13, "triangle", 65
        );

        break;

      case "projectileHit":

        this.tone(
          260, 0.06, 0.11, "triangle", 100
        );

        break;

      case "ricochet":

        this.tone(
          1100, 0.035, 0.05, "sine", 550
        );

        break;

      case "elimination":

        this.tone(
          320, 0.24, 0.15, "triangle", 65
        );

        break;

      case "powerupIncoming":

        this.tone(
          520, 0.10, 0.10, "sine"
        );

        this.tone(
          780, 0.12, 0.10, "sine", 780, 0.13
        );

        break;

      case "powerupCollected":

        this.tone(
          440, 0.08, 0.12, "sine"
        );

        this.tone(
          660, 0.12, 0.12, "sine", 880, 0.08
        );

        break;

      case "powerupActivated":

        this.tone(
          330, 0.20, 0.13, "triangle", 990
        );

        break;

      case "blast":

        this.tone(
          100, 0.22, 0.18, "triangle", 35
        );

        break;

      case "shield":

        this.tone(
          900, 0.12, 0.10, "sine", 400
        );

        break;

      case "combatStarted":

        this.tone(
          880, 0.15, 0.14, "triangle"
        );

        break;

      case "suddenDeath":

        this.tone(
          220, 0.30, 0.12, "triangle", 110
        );

        break;

      case "roundEnded":

        this.tone(
          330, 0.12, 0.10, "sine"
        );

        this.tone(
          495, 0.16, 0.10, "sine", 495, 0.12
        );

        break;

      case "matchEnded":

        this.tone(
          392, 0.15, 0.12, "sine"
        );

        this.tone(
          523, 0.15, 0.12, "sine", 523, 0.15
        );

        this.tone(
          659, 0.25, 0.12, "sine", 659, 0.30
        );

        break;
    }
  }

  destroy() {

    if (this.context) {

      try {

        this.context.close().catch(() => {});

      } catch {

        // Ignore cleanup errors.
      }
    }

    this.context = null;

    this.master = null;

    this.lastPlayed.clear();
  }
}

// --------------------------------------------------
// Haptic feedback
// --------------------------------------------------

function vibrate(settings, pattern) {

  if (!settings.hapticsEnabled) return;

  if (typeof navigator.vibrate !== "function") {

    return;
  }

  try {

    navigator.vibrate(pattern);

  } catch {

    // Unsupported vibration must not
    // interrupt the game.
  }
}

// --------------------------------------------------
// Main application
// --------------------------------------------------

class RicochetApp {

  constructor() {

    this.settings = loadSettings();

    this.audio = new AudioEngine(

      this.settings

    );

    this.elements = this.collectElements();

    this.lastInterfaceUpdate = 0;

    this.lastCountdown = null;

    this.announcementUntil = 0;

    this.settingsOpen = false;

    this.lastSnapshot = null;

    this.destroyed = false;

    this.game = createGame(

      this.elements.canvas,

      {

        settings: this.settings,

        onStateChange:

          (state, previous, snapshot) => {

            this.handleStateChange(

              state,

              previous,

              snapshot

            );
          },

        onUpdate:

          snapshot => {

            this.updateInterface(snapshot);
          },

        onEvent:

          event => {

            this.handleGameEvent(event);
          },

        onRoundEnd:

          result => {

            this.handleRoundEnd(result);
          },

        onMatchEnd:

          result => {

            this.handleMatchEnd(result);
          },

        onModeChange:

          () => {

            this.updateControlMode();
          },

        onError:

          error => {

            this.handleError(error);
          }

      }

    );

    this.game.updateSettings(this.settings);

    this.bindEvents();

    this.applySettingsToInterface();

    this.updateControlMode();

    this.updateInterface(

      this.game.getSnapshot(),

      true

    );

    this.showMenu();
  }

  // ------------------------------------------------
  // Interface element collection
  // ------------------------------------------------

  collectElements() {

    return {

      app: requireElement("app"),

      canvas: requireElement("game-canvas"),

      roundDisplay:

        requireElement("round-display"),

      timerDisplay:

        requireElement("timer-display"),

      pauseButton:

        requireElement("pause-button"),

      scoreboard:

        requireElement("scoreboard"),

      scores:

        CONFIG.players.map(

          player => requireElement(

            `score-${player.id}`

          )

        ),

      arenaName:

        requireElement("arena-name"),

      announcement:

        requireElement("game-announcement"),

      countdown:

        requireElement("countdown"),

      playerStatus:

        requireElement("player-status"),

      movementStatus:

        requireElement("movement-status"),

      movementMeter:

        requireElement("movement-meter"),

      ammoMeter:

        requireElement("ammo-meter"),

      ammoCount:

        requireElement("ammo-count"),

      moveButton:

        document.getElementById("move-button"),

      fireButton:

        requireElement("fire-button"),

      powerupButton:

        requireElement("powerup-button"),

      powerupSymbol:

        requireElement("powerup-symbol"),

      powerupName:

        requireElement("powerup-name"),

      controlHint:

        requireElement("control-hint"),

      menuOverlay:

        requireElement("menu-overlay"),

      startButton:

        requireElement("start-button"),

      practiceButton:

        requireElement("practice-button"),

      settingsButton:

        requireElement("settings-button"),

      pauseOverlay:

        requireElement("pause-overlay"),

      resumeButton:

        requireElement("resume-button"),

      restartButton:

        requireElement("restart-button"),

      quitButton:

        requireElement("quit-button"),

      resultsOverlay:

        requireElement("results-overlay"),

      resultsTitle:

        requireElement("results-title"),

      resultsContent:

        requireElement("results-content"),

      continueButton:

        requireElement("continue-button"),

      settingsOverlay:

        requireElement("settings-overlay"),

      difficultySelect:

        requireElement("difficulty-select"),

      soundToggle:

        requireElement("sound-toggle"),

      hapticsToggle:

        requireElement("haptics-toggle"),

      trajectoryToggle:

        requireElement("trajectory-toggle"),

      settingsBackButton:

        requireElement("settings-back-button")

    };
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  bindEvents() {

    const e = this.elements;

    this.game.bindControlButtons({

      moveButton: null,

      fireButton: e.fireButton,

      powerupButton: e.powerupButton

    });

    document.addEventListener(

      "pointerdown",

      () => {

        this.audio.unlock();
      },

      { passive: true }

    );

    e.startButton.addEventListener(

      "click",

      () => {

        this.startCompetition(false);
      }

    );

    e.practiceButton.addEventListener(

      "click",

      () => {

        this.startCompetition(true);
      }

    );

    e.pauseButton.addEventListener(

      "click",

      () => {

        this.game.togglePause();
      }

    );

    e.resumeButton.addEventListener(

      "click",

      () => {

        this.game.resume();
      }

    );

    e.restartButton.addEventListener(

      "click",

      () => {

        this.restartCompetition();
      }

    );

    e.quitButton.addEventListener(

      "click",

      () => {

        this.game.quitMatch();
      }

    );

    e.continueButton.addEventListener(

      "click",

      () => {

        this.game.quitMatch();
      }

    );

    e.settingsButton.addEventListener(

      "click",

      () => {

        this.openSettings();
      }

    );

    e.settingsBackButton.addEventListener(

      "click",

      () => {

        this.closeSettings();
      }

    );

    const settingsInputs = [

      e.difficultySelect,

      e.soundToggle,

      e.hapticsToggle,

      e.trajectoryToggle

    ];

    for (const input of settingsInputs) {

      input.addEventListener(

        "change",

        () => {

          this.readInterfaceSettings();
        }

      );
    }

    document.addEventListener(

      "keydown",

      event => {

        if (event.key !== "Escape") return;

        if (this.settingsOpen) {

          this.closeSettings();

        } else {

          this.game.togglePause();
        }
      }

    );

    window.addEventListener(

      "pagehide",

      () => {

        saveSettings(this.settings);

        const state =

          this.game.getSnapshot().state;

        if (

          state === GAME_STATES.PLAYING ||

          state === GAME_STATES.SUDDEN_DEATH ||

          state === GAME_STATES.COUNTDOWN

        ) {

          this.game.togglePause();
        }
      }

    );
  }

  // ------------------------------------------------
  // Competition management
  // ------------------------------------------------

  startCompetition(practice = false) {

    this.audio.unlock();

    this.settingsOpen = false;

    this.clearAnnouncement();

    this.lastCountdown = null;

    this.hideOverlays();

    this.game.startMatch({

      practice

    });
  }

  restartCompetition() {

    this.audio.unlock();

    this.clearAnnouncement();

    this.lastCountdown = null;

    this.hideOverlays();

    // Restart the current competition
    // using its existing arena selection.

    this.game.restartMatch();
  }

  // ------------------------------------------------
  // Overlay management
  // ------------------------------------------------

  hideOverlays() {

    const e = this.elements;

    setVisible(e.menuOverlay, false);

    setVisible(e.pauseOverlay, false);

    setVisible(e.resultsOverlay, false);

    setVisible(e.settingsOverlay, false);
  }

  showMenu() {

    this.settingsOpen = false;

    this.hideOverlays();

    this.clearAnnouncement();

    setVisible(

      this.elements.menuOverlay,

      true

    );
  }

  openSettings() {

    this.settingsOpen = true;

    this.hideOverlays();

    this.applySettingsToInterface();

    setVisible(

      this.elements.settingsOverlay,

      true

    );
  }

  closeSettings() {

    this.readInterfaceSettings();

    this.settingsOpen = false;

    this.showMenu();
  }

  // ------------------------------------------------
  // Settings integration
  // ------------------------------------------------

  applySettingsToInterface() {

    const e = this.elements;

    e.difficultySelect.value =

      this.settings.difficulty;

    e.soundToggle.checked =

      this.settings.soundEnabled;

    e.hapticsToggle.checked =

      this.settings.hapticsEnabled;

    e.trajectoryToggle.checked =

      this.settings.trajectoryEnabled;
  }

  readInterfaceSettings() {

    const e = this.elements;

    this.settings = validateSettings({

      ...this.settings,

      difficulty:

        e.difficultySelect.value,

      soundEnabled:

        e.soundToggle.checked,

      hapticsEnabled:

        e.hapticsToggle.checked,

      trajectoryEnabled:

        e.trajectoryToggle.checked

    });

    this.game.updateSettings(

      this.settings

    );

    this.audio.updateSettings(

      this.settings

    );

    if (this.settings.soundEnabled) {

      this.audio.unlock();
    }

    saveSettings(this.settings);
  }

  // ------------------------------------------------
  // Game state transitions
  // ------------------------------------------------

  handleStateChange(
    state,
    previous,
    snapshot
  ) {

    this.hideOverlays();

    switch (state) {

      case GAME_STATES.MENU:

        this.showMenu();

        break;

      case GAME_STATES.COUNTDOWN:

        this.lastCountdown = null;

        this.clearAnnouncement();

        break;

      case GAME_STATES.PLAYING:

        if (

          previous === GAME_STATES.COUNTDOWN

        ) {

          this.announce("GO!", 650);
        }

        break;

      case GAME_STATES.SUDDEN_DEATH:

        if (

          previous !== GAME_STATES.PAUSED

        ) {

          this.announce(

            "SUDDEN DEATH",

            1800

          );
        }

        break;

      case GAME_STATES.ROUND_END:

        this.clearAnnouncement();

        break;

      case GAME_STATES.PAUSED:

        setVisible(

          this.elements.pauseOverlay,

          true

        );

        break;

      case GAME_STATES.MATCH_END:

        this.clearAnnouncement();

        if (snapshot?.lastMatchResult) {

          this.showResults(

            snapshot.lastMatchResult

          );
        }

        break;
    }

    if (snapshot) {

      this.updateInterface(

        snapshot,

        true

      );
    }
  }

  // ------------------------------------------------
  // Direct control interface
  // ------------------------------------------------

  updateControlMode() {

    const e = this.elements;

    if (e.moveButton) {

      e.moveButton.hidden = true;

      e.moveButton.disabled = true;
    }

    e.fireButton.classList.remove(

      "active"

    );

    e.fireButton.removeAttribute(

      "aria-pressed"

    );

    setText(

      e.controlHint,

      "Pull back to move and aim. Tap FIRE to shoot."

    );
  }

  // ------------------------------------------------
  // Temporary announcements
  // ------------------------------------------------

  announce(message, duration = 1500) {

    setText(

      this.elements.announcement,

      message

    );

    setVisible(

      this.elements.announcement,

      true

    );

    this.announcementUntil =

      performance.now() + duration;
  }

  clearAnnouncement() {

    this.announcementUntil = 0;

    setVisible(

      this.elements.announcement,

      false

    );

    setText(

      this.elements.announcement,

      ""

    );
  }

  // ------------------------------------------------
  // Gameplay event handling
  // ------------------------------------------------

  handleGameEvent(event) {

    if (!event) return;

    this.audio.playEvent(event);

    const humanId =

      CONFIG.players.find(

        player => player.human

      )?.id ?? 0;

    const isHuman =

      event.playerId === humanId;

    switch (event.type) {

      case "launch":

        if (isHuman) {

          vibrate(this.settings, 8);
        }

        break;

      case "fire":

        if (isHuman) {

          vibrate(this.settings, 10);
        }

        break;

      case "collision":

        if (

          event.playerA === humanId ||

          event.playerB === humanId

        ) {

          vibrate(this.settings, 15);
        }

        break;

      case "projectileHit":

        if (isHuman) {

          vibrate(this.settings, 20);
        }

        break;

      case "elimination":

        if (isHuman) {

          vibrate(

            this.settings,

            [35, 25, 35]

          );

          this.announce(

            "ELIMINATED — SPECTATING",

            2000

          );
        }

        break;

      case "powerupIncoming":

        this.announce(

          "POWER-UP INCOMING",

          1800

        );

        break;

      case "powerupCollected":

        if (isHuman) {

          const definition =

            CONFIG.powerups.types[

              event.powerup

            ];

          this.announce(

            `${definition?.name ?? "POWER-UP"} READY`,

            1500

          );

          vibrate(

            this.settings,

            [15, 30, 15]

          );
        }

        break;

      case "powerupActivated":

        if (isHuman) {

          const definition =

            CONFIG.powerups.types[

              event.powerup

            ];

          this.announce(

            `${definition?.name ?? "POWER-UP"} ACTIVATED`,

            1000

          );
        }

        break;

      case "capsuleLost":

        if (event.reason !== "expired") {

          this.announce(

            "POWER-UP LOST",

            1000

          );
        }

        break;
    }
  }

  handleRoundEnd(result) {

    if (!result) return;

    this.updateInterface(

      this.game.getSnapshot(),

      true

    );
  }

  handleMatchEnd(result) {

    if (!result) return;

    this.showResults(result);
  }

  // ------------------------------------------------
  // Competition scoreboard
  // ------------------------------------------------

  updateScoreboard(players = []) {

    for (const player of players) {

      const element =

        this.elements.scores[player.id];

      if (!element) continue;

      setText(

        element,

        player.score ?? 0

      );

      const card = element.closest(

        ".player-score"

      );

      if (card) {

        card.classList.toggle(

          "eliminated",

          !player.alive

        );
      }
    }
  }

  // ------------------------------------------------
  // Movement recharge indicator
  // ------------------------------------------------

  updateMovement(human, active) {

    const e = this.elements;

    const alive = Boolean(human?.alive);

    const charge = clamp(

      human?.movementCharge ?? 0,

      0,

      1

    );

    e.movementMeter.value =

      alive ? charge * 100 : 0;

    const status = e.movementStatus;

    status.classList.remove(

      "ready",

      "recharging",

      "eliminated"

    );

    if (!alive) {

      setText(status, "OUT");

      status.classList.add(

        "eliminated"

      );

    } else if (!active) {

      setText(status, "STANDBY");

    } else if (human.movementReady) {

      setText(status, "READY");

      status.classList.add("ready");

    } else {

      setText(

        status,

        `${Math.floor(charge * 100)}%`

      );

      status.classList.add(

        "recharging"

      );
    }
  }

  // ------------------------------------------------
  // Ammunition and firing availability
  // ------------------------------------------------

  updateAmmunition(human, active) {

    const e = this.elements;

    const maximum =

      human?.maxAmmo ??

      CONFIG.projectile.maxAmmo;

    const ammunition =

      human?.ammo ?? 0;

    e.ammoMeter.max = maximum;

    e.ammoMeter.value = ammunition;

    setText(

      e.ammoCount,

      `${ammunition}/${maximum}`

    );

    const canFire = Boolean(

      active &&

      human?.alive &&

      ammunition > 0 &&

      human.fireReady

    );

    setDisabled(

      e.fireButton,

      !canFire

    );

    e.fireButton.classList.toggle(

      "recharging",

      Boolean(

        active &&

        human?.alive &&

        !human.fireReady

      )

    );
  }

  // ------------------------------------------------
  // Power-up button
  // ------------------------------------------------

  updatePowerup(human, active) {

    const e = this.elements;

    const button = e.powerupButton;

    const powerup = human?.powerup;

    button.classList.remove(

      "ready",

      "powerup-active"

    );

    button.style.removeProperty(

      "--powerup-color"

    );

    button.style.removeProperty(

      "color"

    );

    setDisabled(button, true);

    if (

      !human?.alive ||

      !powerup ||

      powerup.state === "empty"

    ) {

      setText(

        e.powerupSymbol,

        "—"

      );

      setText(

        e.powerupName,

        "POWER-UP"

      );

      return;
    }

    const definition =

      CONFIG.powerups.types[powerup.type];

    const color =

      powerup.color ??

      definition?.color ??

      CONFIG.rendering.text;

    button.style.setProperty(

      "--powerup-color",

      color

    );

    setText(

      e.powerupSymbol,

      powerup.symbol ??

      definition?.symbol ??

      "?"

    );

    const name =

      powerup.name ??

      definition?.name ??

      "POWER-UP";

    if (powerup.state === "ready") {

      button.classList.add("ready");

      setText(

        e.powerupName,

        name

      );

      setDisabled(

        button,

        !active ||

        !powerup.canActivate

      );

      return;
    }

    if (powerup.state === "active") {

      button.classList.add(

        "powerup-active"

      );

      const remaining = Math.max(

        0,

        Math.ceil(powerup.remaining ?? 0)

      );

      setText(

        e.powerupName,

        `${name} ${remaining}s`

      );
    }
  }

  // ------------------------------------------------
  // Main interface update
  // ------------------------------------------------

  updateInterface(
    snapshot,
    force = false
  ) {

    if (!snapshot || this.destroyed) {

      return;
    }

    const now = performance.now();

    this.lastSnapshot = snapshot;

    // Canvas rendering remains independent.
    // DOM updates are limited to about 30 FPS.

    if (

      !force &&

      now - this.lastInterfaceUpdate < 33

    ) {

      return;
    }

    this.lastInterfaceUpdate = now;

    const e = this.elements;

    const state = snapshot.state;

    const active =

      state === GAME_STATES.PLAYING ||

      state === GAME_STATES.SUDDEN_DEATH;

    const countdown =

      state === GAME_STATES.COUNTDOWN;

    const pausable =

      active || countdown;

    const round = Math.max(

      1,

      snapshot.round ?? 1

    );

    const totalRounds =

      snapshot.totalRounds ??

      CONFIG.match.rounds;

    setText(

      e.roundDisplay,

      snapshot.practice

        ? "PRACTICE"

        : `ROUND ${round} / ${totalRounds}`

    );

    setText(

      e.timerDisplay,

      formatTime(

        snapshot.timeRemaining ??

        CONFIG.match.roundDuration

      )

    );

    e.timerDisplay.classList.toggle(

      "urgent",

      active &&

      snapshot.timeRemaining <= 10

    );

    e.timerDisplay.classList.toggle(

      "sudden-death",

      state === GAME_STATES.SUDDEN_DEATH

    );

    setDisabled(

      e.pauseButton,

      !pausable

    );

    const arenaName =

      typeof snapshot.arena === "string"

        ? snapshot.arena

        : snapshot.arena?.name;

    setText(

      e.arenaName,

      arenaName ?? ""

    );

    this.updateScoreboard(

      snapshot.players ?? []

    );

    const human = snapshot.human;

    this.updateMovement(

      human,

      active

    );

    this.updateAmmunition(

      human,

      active

    );

    this.updatePowerup(

      human,

      active

    );

    // The renderer owns the visual countdown.

    setVisible(e.countdown, false);

    if (countdown) {

      const value = Math.max(

        1,

        Math.ceil(snapshot.countdown ?? 3)

      );

      if (value !== this.lastCountdown) {

        this.lastCountdown = value;

        this.audio.countdown();
      }

    } else {

      this.lastCountdown = null;
    }

    if (

      active &&

      human &&

      !human.alive

    ) {

      setText(

        e.controlHint,

        "ELIMINATED — SPECTATING"

      );

    } else if (countdown) {

      setText(

        e.controlHint,

        "Get ready."

      );

    } else {

      setText(

        e.controlHint,

        "Pull back to move and aim. Tap FIRE to shoot."

      );
    }

    if (

      this.announcementUntil > 0 &&

      now >= this.announcementUntil

    ) {

      this.clearAnnouncement();
    }
  }

  // ------------------------------------------------
  // Competition results
  // ------------------------------------------------

  showResults(result) {

    if (!result) return;

    const e = this.elements;

    this.hideOverlays();

    let title = "COMPETITION COMPLETE";

    if (result.practice) {

      title = "PRACTICE COMPLETE";

    } else if (result.humanWon) {

      title =

        result.winners?.length > 1

          ? "DRAW"

          : "VICTORY";

    } else if (result.humanRank) {

      title =

        `${ordinal(result.humanRank)} PLACE`;
    }

    setText(

      e.resultsTitle,

      title

    );

    e.resultsContent.replaceChildren();

    const standings =

      result.standings ?? [];

    for (const standing of standings) {

      const row =

        document.createElement("div");

      row.className = "result-row";

      const identity = CONFIG.players.find(

        player => player.id === standing.id

      );

      const human =

        standing.human ??

        identity?.human ??

        false;

      if (human) {

        row.classList.add("human");
      }

      const rank =

        document.createElement("span");

      rank.className = "result-rank";

      rank.textContent =

        ordinal(standing.rank ?? 1);

      const name =

        document.createElement("span");

      name.className = "result-name";

      name.textContent =

        standing.name ??

        identity?.name ??

        "PLAYER";

      name.style.color =

        standing.color ??

        identity?.color ??

        CONFIG.rendering.text;

      const points =

        document.createElement("span");

      points.className = "result-points";

      points.textContent =

        `${standing.score ?? standing.points ?? 0} PTS`;

      row.append(

        rank,

        name,

        points

      );

      e.resultsContent.appendChild(row);
    }

    setVisible(

      e.resultsOverlay,

      true

    );
  }

  // ------------------------------------------------
  // Error handling
  // ------------------------------------------------

  handleError(error) {

    console.error(

      "RICOCHET application error:",

      error

    );

    showFatalError(error);
  }

  destroy() {

    if (this.destroyed) return;

    this.destroyed = true;

    saveSettings(this.settings);

    this.game?.destroy();

    this.audio?.destroy();
  }
}

// --------------------------------------------------
// Fatal error display
// --------------------------------------------------

function showFatalError(error) {

  if (

    document.getElementById(

      "ricochet-fatal-error"

    )

  ) {

    return;
  }

  const overlay =

    document.createElement("section");

  overlay.id = "ricochet-fatal-error";

  overlay.className = "fatal-error";

  const title =

    document.createElement("h2");

  title.textContent = "GAME ERROR";

  const message =

    document.createElement("p");

  message.textContent =

    error?.message ??

    "The game could not be initialized.";

  message.style.color = "#929ca8";

  message.style.fontSize = "13px";

  message.style.maxWidth = "340px";

  message.style.overflowWrap = "anywhere";

  const reload =

    document.createElement("button");

  reload.className =

    "menu-button primary-button";

  reload.style.maxWidth = "280px";

  reload.textContent = "RELOAD GAME";

  reload.addEventListener(

    "click",

    () => {

      window.location.reload();
    }

  );

  overlay.append(

    title,

    message,

    reload

  );

  document.body.appendChild(overlay);
}

// --------------------------------------------------
// Application initialization
// --------------------------------------------------

function initialize() {

  try {

    const app = new RicochetApp();

    console.info(

      `RICOCHET ${APP_VERSION} initialized.`

    );

    if (CONFIG.debug.enabled) {

      window.ricochet = app;
    }

  } catch (error) {

    console.error(

      "RICOCHET initialization failed:",

      error

    );

    showFatalError(error);
  }
}

if (document.readyState === "loading") {

  document.addEventListener(

    "DOMContentLoaded",

    initialize,

    { once: true }

  );

} else {

  initialize();
}
