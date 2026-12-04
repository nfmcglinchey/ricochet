/**
 * RICOCHET
 * Application Entry Point
 * Version: 0.0.1
 *
 * Interface binding, persistent settings,
 * audio, haptics and application startup.
 */

import { CONFIG, VERSION } from "./config.js";

import {
  createGame,
  GAME_STATES
} from "./game.js";

const SETTINGS_KEY = "ricochet.settings.v1";

// --------------------------------------------------
// Persistent settings
// --------------------------------------------------

function loadSettings() {

  const defaults = {

    ...CONFIG.settings,

    difficulty:
      CONFIG.ai.defaultDifficulty

  };

  try {

    const raw =
      localStorage.getItem(SETTINGS_KEY);

    if (!raw) return defaults;

    const saved = JSON.parse(raw);

    if (!saved || typeof saved !== "object") {
      return defaults;
    }

    const settings = { ...defaults };

    for (const key of Object.keys(defaults)) {

      if (
        typeof saved[key] ===
        typeof defaults[key]
      ) {

        settings[key] = saved[key];
      }
    }

    if (
      !CONFIG.ai.difficulties[
        settings.difficulty
      ]
    ) {

      settings.difficulty =
        CONFIG.ai.defaultDifficulty;
    }

    settings.masterVolume = Math.max(

      0,

      Math.min(
        1,
        settings.masterVolume
      )

    );

    return settings;

  } catch {

    return defaults;
  }
}

function saveSettings(settings) {

  try {

    localStorage.setItem(

      SETTINGS_KEY,

      JSON.stringify(settings)

    );

  } catch {

    // Storage may be unavailable
    // in private browsing environments.

  }
}

// --------------------------------------------------
// Audio engine
// --------------------------------------------------

class AudioEngine {

  constructor(settings) {

    this.settings = settings;

    this.context = null;
    this.master = null;

    this.lastSound = new Map();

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

        this.context =
          new AudioContextClass();

        this.master =
          this.context.createGain();

        this.master.gain.value =
          this.settings.masterVolume;

        this.master.connect(
          this.context.destination
        );
      }

      if (
        this.context.state === "suspended"
      ) {

        await this.context.resume();
      }

    } catch {

      // Retry on a subsequent user gesture.

    }
  }

  updateSettings(settings) {

    this.settings = settings;

    if (this.master && this.context) {

      this.master.gain.setTargetAtTime(

        settings.soundEnabled

          ? settings.masterVolume

          : 0,

        this.context.currentTime,

        0.02

      );
    }
  }

  tone({

    frequency = 220,

    endFrequency = frequency,

    duration = 0.08,

    volume = 0.12,

    type = "sine"

  } = {}) {

    if (

      !this.settings.soundEnabled ||

      !this.context ||

      this.context.state !== "running" ||

      !this.master

    ) {
      return;
    }

    try {

      const now =
        this.context.currentTime;

      const oscillator =
        this.context.createOscillator();

      const gain =
        this.context.createGain();

      oscillator.type = type;

      oscillator.frequency.setValueAtTime(
        frequency,
        now
      );

      oscillator.frequency.exponentialRampToValueAtTime(

        Math.max(1, endFrequency),

        now + duration

      );

      gain.gain.setValueAtTime(
        0.001,
        now
      );

      gain.gain.exponentialRampToValueAtTime(

        Math.max(0.001, volume),

        now + 0.005

      );

      gain.gain.exponentialRampToValueAtTime(

        0.001,

        now + duration

      );

      oscillator.connect(gain);

      gain.connect(this.master);

      oscillator.start(now);

      oscillator.stop(
        now + duration + 0.01
      );

      oscillator.onended = () => {

        oscillator.disconnect();
        gain.disconnect();
      };

    } catch {

      // Audio failure must not stop gameplay.

    }
  }

  allowSound(name, interval = 40) {

    const now = performance.now();

    const previous =
      this.lastSound.get(name) ??
      -Infinity;

    if (now - previous < interval) {
      return false;
    }

    this.lastSound.set(name, now);

    return true;
  }

  play(event) {

    if (!this.settings.soundEnabled) {
      return;
    }

    if (!this.allowSound(event.type)) {
      return;
    }

    switch (event.type) {

      case "launch":

        this.tone({

          frequency: 180,
          endFrequency: 95,
          duration: 0.09,
          volume: 0.09

        });

        break;

      case "fire":

        this.tone({

          frequency: 720,
          endFrequency: 180,
          duration: 0.055,
          volume: 0.07,
          type: "triangle"

        });

        break;

      case "collision":

        this.tone({

          frequency: 110,
          endFrequency: 65,
          duration: 0.065,
          volume: 0.12,
          type: "triangle"

        });

        break;

      case "projectileHit":

        this.tone({

          frequency: 250,
          endFrequency: 90,
          duration: 0.07,
          volume: 0.1

        });

        break;

      case "ricochet":

        this.tone({

          frequency: 850,
          endFrequency: 520,
          duration: 0.045,
          volume: 0.045

        });

        break;

      case "elimination":

        this.tone({

          frequency: 300,
          endFrequency: 55,
          duration: 0.24,
          volume: 0.15,
          type: "triangle"

        });

        break;

      case "powerupIncoming":

        this.tone({

          frequency: 440,
          endFrequency: 660,
          duration: 0.2,
          volume: 0.09

        });

        break;

      case "powerupCollected":

        this.tone({

          frequency: 440,
          endFrequency: 880,
          duration: 0.18,
          volume: 0.12

        });

        break;

      case "powerupActivated":

        this.tone({

          frequency: 220,
          endFrequency: 880,
          duration: 0.22,
          volume: 0.13,
          type: "triangle"

        });

        break;

      case "blast":

        this.tone({

          frequency: 90,
          endFrequency: 35,
          duration: 0.3,
          volume: 0.2,
          type: "triangle"

        });

        break;

      case "shield":

        this.tone({

          frequency: 900,
          endFrequency: 300,
          duration: 0.12,
          volume: 0.08

        });

        break;

      case "combatStarted":

        this.tone({

          frequency: 520,
          endFrequency: 780,
          duration: 0.18,
          volume: 0.12

        });

        break;

      case "suddenDeath":

        this.tone({

          frequency: 180,
          endFrequency: 360,
          duration: 0.35,
          volume: 0.13,
          type: "triangle"

        });

        break;

      case "roundEnded":

      case "matchEnded":

        this.tone({

          frequency: 330,
          endFrequency: 660,
          duration: 0.3,
          volume: 0.12

        });

        break;
    }
  }

  destroy() {

    if (this.context) {

      this.context.close().catch(
        () => {}
      );
    }

    this.context = null;
    this.master = null;
  }
}

// --------------------------------------------------
// Haptic feedback
// --------------------------------------------------

function vibrate(pattern, settings) {

  if (
    !settings.hapticsEnabled ||
    typeof navigator.vibrate !== "function"
  ) {
    return;
  }

  try {

    navigator.vibrate(pattern);

  } catch {

    // Haptics are optional.

  }
}

// --------------------------------------------------
// DOM utilities
// --------------------------------------------------

function requireElement(id) {

  const element =
    document.getElementById(id);

  if (!element) {

    throw new Error(
      `Missing interface element: ${id}`
    );
  }

  return element;
}

function setText(element, value) {

  const text = String(value);

  if (element.textContent !== text) {

    element.textContent = text;
  }
}

function setVisible(element, visible) {

  element.hidden = !visible;
}

function setDisabled(element, disabled) {

  if (element.disabled !== disabled) {

    element.disabled = disabled;
  }
}

function formatTime(seconds) {

  const total = Math.max(

    0,

    Math.ceil(seconds)

  );

  const minutes =
    Math.floor(total / 60);

  const remainder =
    total % 60;

  return (

    `${minutes}:` +

    String(remainder).padStart(2, "0")

  );
}

function ordinal(value) {

  const remainder = value % 100;

  if (
    remainder >= 11 &&
    remainder <= 13
  ) {

    return `${value}th`;
  }

  const suffix = {

    1: "st",
    2: "nd",
    3: "rd"

  }[value % 10] ?? "th";

  return `${value}${suffix}`;
}

// --------------------------------------------------
// Application interface
// --------------------------------------------------

class RicochetApp {

  constructor() {

    this.settings = loadSettings();

    this.audio =
      new AudioEngine(this.settings);

    this.settingsOpen = false;

    this.announcementUntil = 0;

    this.lastCountdown = null;

    this.lastInterfaceUpdate = 0;

    this.listeners = [];

    this.destroyed = false;

    this.elements = this.collectElements();

    this.game = createGame(

      this.elements.canvas,

      {

        settings: this.settings,

        onStateChange:

          (state, previous, snapshot) =>

            this.handleStateChange(
              state,
              previous,
              snapshot
            ),

        onUpdate:

          snapshot =>
            this.updateInterface(snapshot),

        onEvent:

          event =>
            this.handleGameEvent(event),

        onRoundEnd:

          result =>
            this.handleRoundEnd(result),

        onMatchEnd:

          result =>
            this.showResults(result),

        onModeChange:

          mode =>
            this.updateControlMode(mode),

        onError:

          error =>
            this.showError(error)

      }
    );

    this.bindEvents();

    this.applySettingsToInterface();

    this.updateControlMode("move");

    this.updateInterface(
      this.game.getSnapshot(),
      true
    );

    this.showMenu();

    console.info(
      `Ricochet ${VERSION} initialized.`
    );
  }

  // ------------------------------------------------
  // Interface elements
  // ------------------------------------------------

  collectElements() {

    return {

      app:
        requireElement("app"),

      canvas:
        requireElement("game-canvas"),

      roundDisplay:
        requireElement("round-display"),

      timerDisplay:
        requireElement("timer-display"),

      pauseButton:
        requireElement("pause-button"),

      arenaName:
        requireElement("arena-name"),

      announcement:
        requireElement("game-announcement"),

      countdown:
        requireElement("countdown"),

      playerStatus:
        requireElement("player-status"),

      movementMeter:
        requireElement("movement-meter"),

      ammoMeter:
        requireElement("ammo-meter"),

      ammoCount:
        requireElement("ammo-count"),

      moveButton:
        requireElement("move-button"),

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
        requireElement("settings-back-button"),

      scores:

        CONFIG.players.map(
          player =>
            requireElement(`score-${player.id}`)
        )

    };
  }

  // ------------------------------------------------
  // Event binding
  // ------------------------------------------------

  listen(target, type, handler, options) {

    target.addEventListener(
      type,
      handler,
      options
    );

    this.listeners.push({

      target,
      type,
      handler,
      options

    });
  }

  bindEvents() {

    const E = this.elements;

    this.game.bindControlButtons({

      moveButton: E.moveButton,

      fireButton: E.fireButton,

      powerupButton: E.powerupButton

    });

    this.listen(

      document,

      "pointerdown",

      () => this.audio.unlock(),

      { passive: true }

    );

    this.listen(

      E.startButton,

      "click",

      () => {

        this.audio.unlock();

        this.settingsOpen = false;

        this.game.startMatch();

      }
    );

    this.listen(

      E.practiceButton,

      "click",

      () => {

        this.audio.unlock();

        this.settingsOpen = false;

        this.game.startPractice();

      }
    );

    this.listen(

      E.pauseButton,

      "click",

      () => this.game.togglePause()

    );

    this.listen(

      E.resumeButton,

      "click",

      () => {

        this.audio.unlock();

        this.game.resume();

      }
    );

    this.listen(

      E.restartButton,

      "click",

      () => this.game.restartMatch()

    );

    this.listen(

      E.quitButton,

      "click",

      () => this.game.quitMatch()

    );

    this.listen(

      E.continueButton,

      "click",

      () => this.game.quitMatch()

    );

    this.listen(

      E.settingsButton,

      "click",

      () => this.openSettings()

    );

    this.listen(

      E.settingsBackButton,

      "click",

      () => this.closeSettings()

    );

    const settingsChanged =
      () => this.readInterfaceSettings();

    this.listen(

      E.difficultySelect,

      "change",

      settingsChanged

    );

    this.listen(

      E.soundToggle,

      "change",

      settingsChanged

    );

    this.listen(

      E.hapticsToggle,

      "change",

      settingsChanged

    );

    this.listen(

      E.trajectoryToggle,

      "change",

      settingsChanged

    );

    this.listen(

      window,

      "keydown",

      event => {

        if (event.key !== "Escape") {
          return;
        }

        if (this.settingsOpen) {

          this.closeSettings();

        } else {

          this.game.togglePause();
        }

      }
    );

    this.listen(

      window,

      "pagehide",

      () => {

        this.game.pause();

        saveSettings(this.settings);

      }
    );
  }

  // ------------------------------------------------
  // Overlay management
  // ------------------------------------------------

  hideOverlays() {

    const E = this.elements;

    setVisible(E.menuOverlay, false);

    setVisible(E.pauseOverlay, false);

    setVisible(E.resultsOverlay, false);

    setVisible(E.settingsOverlay, false);
  }

  showMenu() {

    this.settingsOpen = false;

    this.hideOverlays();

    setVisible(
      this.elements.menuOverlay,
      true
    );

    this.clearAnnouncement();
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
  // Settings interface
  // ------------------------------------------------

  applySettingsToInterface() {

    const E = this.elements;

    E.difficultySelect.value =
      this.settings.difficulty;

    E.soundToggle.checked =
      this.settings.soundEnabled;

    E.hapticsToggle.checked =
      this.settings.hapticsEnabled;

    E.trajectoryToggle.checked =
      this.settings.trajectoryEnabled;
  }

  readInterfaceSettings() {

    const E = this.elements;

    this.settings =

      this.game.updateSettings({

        difficulty:
          E.difficultySelect.value,

        soundEnabled:
          E.soundToggle.checked,

        hapticsEnabled:
          E.hapticsToggle.checked,

        trajectoryEnabled:
          E.trajectoryToggle.checked

      });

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

    const E = this.elements;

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
          previous ===
          GAME_STATES.COUNTDOWN
        ) {

          this.announce(
            "GO",
            700
          );
        }

        break;

      case GAME_STATES.SUDDEN_DEATH:

        this.announce(
          "SUDDEN DEATH",
          1800
        );

        break;

      case GAME_STATES.PAUSED:

        setVisible(
          E.pauseOverlay,
          true
        );

        break;

      case GAME_STATES.ROUND_END:

        this.clearAnnouncement();

        break;

      case GAME_STATES.MATCH_END:

        setVisible(
          E.resultsOverlay,
          true
        );

        break;
    }

    this.updateInterface(
      snapshot,
      true
    );
  }

  // ------------------------------------------------
  // Control mode
  // ------------------------------------------------

  updateControlMode(mode) {

    const E = this.elements;

    const moving = mode === "move";

    E.moveButton.classList.toggle(

      "active",

      moving

    );

    E.fireButton.classList.toggle(

      "active",

      !moving

    );

    E.moveButton.setAttribute(

      "aria-pressed",

      String(moving)

    );

    E.fireButton.setAttribute(

      "aria-pressed",

      String(!moving)

    );

    setText(

      E.controlHint,

      moving

        ? "Pull back and release to move"

        : "Pull back and release to fire"

    );
  }

  // ------------------------------------------------
  // Announcements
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

    setText(
      this.elements.announcement,
      ""
    );

    setVisible(
      this.elements.announcement,
      false
    );

    this.announcementUntil = 0;
  }

  // ------------------------------------------------
  // Game events
  // ------------------------------------------------

  handleGameEvent(event) {

    this.audio.play(event);

    const humanId =

      this.game.getHumanPlayer()?.id;

    switch (event.type) {

      case "launch":

        if (event.playerId === humanId) {

          vibrate(
            12,
            this.settings
          );
        }

        break;

      case "fire":

        if (event.playerId === humanId) {

          vibrate(
            8,
            this.settings
          );
        }

        break;

      case "projectileHit":

        if (event.playerId === humanId) {

          vibrate(
            25,
            this.settings
          );
        }

        break;

      case "elimination":

        if (event.playerId === humanId) {

          this.announce(

            "ELIMINATED",

            1500

          );

          vibrate(

            [35, 30, 35],

            this.settings

          );
        }

        break;

      case "powerupIncoming":

        this.announce(

          "POWER-UP INCOMING",

          1600

        );

        break;

      case "powerupCollected":

        if (event.playerId === humanId) {

          this.announce(

            "POWER-UP READY",

            1200

          );

          vibrate(

            [15, 30, 15],

            this.settings

          );
        }

        break;

      case "powerupActivated":

        if (event.playerId === humanId) {

          const power =

            CONFIG.powerups.types[
              event.powerup
            ];

          this.announce(

            power?.name ?? "POWER-UP",

            1000

          );

          vibrate(
            30,
            this.settings
          );
        }

        break;

      case "capsuleLost":

        this.announce(

          "POWER-UP LOST",

          1000

        );

        break;
    }
  }

  // ------------------------------------------------
  // Scoreboard
  // ------------------------------------------------

  updateScoreboard(snapshot) {

    for (const player of snapshot.players) {

      const element =

        this.elements.scores[player.id];

      if (!element) continue;

      setText(
        element,
        player.score
      );

      const container =

        element.closest(".player-score");

      if (container) {

        container.classList.toggle(

          "eliminated",

          !player.alive

        );
      }
    }
  }

  // ------------------------------------------------
  // Power-up interface
  // ------------------------------------------------

  updatePowerup(snapshot, active) {

    const E = this.elements;

    const power =
      snapshot.human?.powerup;

    const available = Boolean(

      active &&

      snapshot.human?.alive &&

      power?.canActivate

    );

    setDisabled(

      E.powerupButton,

      !available

    );

    setText(

      E.powerupSymbol,

      power?.symbol ?? "--"

    );

    let name = "EMPTY";

    if (power?.state === "ready") {

      name = power.name;

    } else if (power?.state === "active") {

      name =

        power.name +

        " " +

        Math.ceil(power.remaining) +

        "s";
    }

    setText(
      E.powerupName,
      name
    );

    E.powerupButton.classList.toggle(

      "ready",

      available

    );

    E.powerupButton.classList.toggle(

      "powerup-active",

      power?.state === "active"

    );

    E.powerupSymbol.style.color =

      power?.color ?? "";
  }

  // ------------------------------------------------
  // Main interface update
  // ------------------------------------------------

  updateInterface(
    snapshot,
    force = false
  ) {

    if (!snapshot) return;

    const now = performance.now();

    // Limit DOM updates to approximately
    // 30 per second. Canvas rendering remains
    // independent of this interface limit.

    if (

      !force &&

      now - this.lastInterfaceUpdate < 33

    ) {
      return;
    }

    this.lastInterfaceUpdate = now;

    const E = this.elements;

    const active =

      snapshot.state ===
        GAME_STATES.PLAYING ||

      snapshot.state ===
        GAME_STATES.SUDDEN_DEATH;

    const alive = Boolean(
      snapshot.human?.alive
    );

    const inMenu =

      snapshot.state ===
        GAME_STATES.MENU;

    const inCountdown =

      snapshot.state ===
        GAME_STATES.COUNTDOWN;

    setText(

      E.roundDisplay,

      inMenu

        ? "RICOCHET"

        : `ROUND ${snapshot.round}/${snapshot.totalRounds}`

    );

    setText(

      E.timerDisplay,

      formatTime(snapshot.timeRemaining)

    );

    E.timerDisplay.classList.toggle(

      "urgent",

      snapshot.suddenDeath ||

      snapshot.timeRemaining <= 10

    );

    setText(

      E.arenaName,

      snapshot.arena

    );

    setText(

      E.playerStatus,

      inMenu

        ? "READY"

        : alive

          ? `${snapshot.aliveCount} ALIVE`

          : "SPECTATING"

    );

    this.updateScoreboard(snapshot);

    E.movementMeter.max = 100;

    E.movementMeter.value =

      Math.round(

        (snapshot.human?.movementCharge ?? 0)

        * 100

      );

    E.ammoMeter.max =

      snapshot.human?.maxAmmo ??

      CONFIG.projectile.maxAmmo;

    E.ammoMeter.value =

      snapshot.human?.ammo ?? 0;

    setText(

      E.ammoCount,

      `${snapshot.human?.ammo ?? 0}/${E.ammoMeter.max}`

    );

    setDisabled(

      E.moveButton,

      !active || !alive

    );

    setDisabled(

      E.fireButton,

      !active || !alive

    );

    setDisabled(

      E.pauseButton,

      inMenu ||

      snapshot.state ===
        GAME_STATES.MATCH_END

    );

    this.updatePowerup(
      snapshot,
      active
    );

    // Countdown is rendered on the canvas.
    // Hide the duplicate HTML countdown.

    setVisible(
      E.countdown,
      false
    );

    if (

      inCountdown &&

      snapshot.countdown !==
        this.lastCountdown

    ) {

      this.lastCountdown =
        snapshot.countdown;

      this.audio.tone({

        frequency: 350,

        duration: 0.08,

        volume: 0.08

      });
    }

    if (

      this.announcementUntil > 0 &&

      now >= this.announcementUntil

    ) {

      this.clearAnnouncement();
    }
  }

  // ------------------------------------------------
  // Round results
  // ------------------------------------------------

  handleRoundEnd(result) {

    const human = result.placements.find(

      player => player.human

    );

    if (human?.placement === 1) {

      vibrate(

        [20, 40, 20],

        this.settings

      );
    }
  }

  // ------------------------------------------------
  // Final results
  // ------------------------------------------------

  showResults(result) {

    const E = this.elements;

    this.hideOverlays();

    const sharedWin =

      result.humanWon &&

      result.winners.length > 1;

    let title;

    if (sharedWin) {

      title = "MATCH DRAW";

    } else if (result.humanWon) {

      title = result.practice

        ? "PRACTICE WON"

        : "VICTORY";

    } else {

      title = result.practice

        ? "PRACTICE COMPLETE"

        : `${ordinal(result.humanRank).toUpperCase()} PLACE`;
    }

    setText(
      E.resultsTitle,
      title
    );

    E.resultsContent.replaceChildren();

    const summary =
      document.createElement("p");

    summary.textContent =

      result.practice

        ? "Practice results"

        : `${result.rounds} rounds complete`;

    summary.style.opacity = "0.7";

    summary.style.marginBottom = "16px";

    E.resultsContent.append(summary);

    for (const player of result.standings) {

      const row =
        document.createElement("div");

      row.className = "result-row";

      Object.assign(row.style, {

        display: "grid",

        gridTemplateColumns:
          "36px 1fr auto",

        alignItems: "center",

        gap: "12px",

        padding: "12px 8px",

        borderBottom:
          "1px solid rgba(128,128,128,0.2)"

      });

      const rank =
        document.createElement("span");

      rank.textContent =
        ordinal(player.rank);

      rank.style.opacity = "0.7";

      const name =
        document.createElement("span");

      name.textContent =
        player.name;

      name.style.color =
        player.color;

      name.style.fontWeight = "600";

      const score =
        document.createElement("strong");

      score.textContent =
        `${player.score} PTS`;

      if (player.human) {

        row.style.background =
          "rgba(75,159,232,0.08)";
      }

      row.append(
        rank,
        name,
        score
      );

      E.resultsContent.append(row);
    }

    setVisible(
      E.resultsOverlay,
      true
    );
  }

  // ------------------------------------------------
  // Error handling
  // ------------------------------------------------

  showError(error) {

    console.error(
      "Ricochet application error:",
      error
    );

    this.hideOverlays();

    showFatalError(error);
  }

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

  destroy() {

    if (this.destroyed) return;

    this.destroyed = true;

    saveSettings(this.settings);

    for (const listener of this.listeners) {

      listener.target.removeEventListener(

        listener.type,

        listener.handler,

        listener.options

      );
    }

    this.listeners = [];

    this.game.destroy();

    this.audio.destroy();
  }
}

// --------------------------------------------------
// Fatal startup error
// --------------------------------------------------

function showFatalError(error) {

  const existing =

    document.getElementById(
      "ricochet-fatal-error"
    );

  if (existing) existing.remove();

  const overlay =
    document.createElement("div");

  overlay.id =
    "ricochet-fatal-error";

  overlay.setAttribute(
    "role",
    "alert"
  );

  Object.assign(overlay.style, {

    position: "fixed",

    inset: "0",

    zIndex: "99999",

    background: "#101318",

    color: "#eef1f4",

    display: "flex",

    flexDirection: "column",

    alignItems: "center",

    justifyContent: "center",

    padding: "24px",

    textAlign: "center",

    fontFamily: "system-ui, sans-serif"

  });

  const title =
    document.createElement("h2");

  title.textContent =
    "RICOCHET";

  const message =
    document.createElement("p");

  message.textContent =
    "The game encountered an error.";

  const details =
    document.createElement("p");

  details.textContent =

    error instanceof Error

      ? error.message

      : String(error);

  details.style.color = "#929ca8";

  details.style.fontSize = "13px";

  details.style.overflowWrap = "anywhere";

  const button =
    document.createElement("button");

  button.textContent =
    "RELOAD GAME";

  Object.assign(button.style, {

    padding: "14px 24px",

    marginTop: "20px",

    background: "#4b9fe8",

    color: "#101318",

    border: "0",

    borderRadius: "6px",

    fontWeight: "700",

    cursor: "pointer"

  });

  button.addEventListener(

    "click",

    () => window.location.reload()

  );

  overlay.append(

    title,

    message,

    details,

    button

  );

  document.body.append(overlay);
}

// --------------------------------------------------
// Application startup
// --------------------------------------------------

function initialize() {

  try {

    const app = new RicochetApp();

    // Development diagnostics.

    if (CONFIG.debug.enabled) {

      window.ricochet = {

        version: VERSION,

        app,

        game: app.game,

        getState:

          () => app.game.getDebugState()

      };
    }

  } catch (error) {

    console.error(
      "Ricochet startup failed:",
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
