/**
 * RICOCHET
 * Application Controller
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  createGame,
  GAME_STATES
} from "./game.js";

const APP_VERSION = "0.0.3";
const SETTINGS_KEY = "ricochet.settings";

const $ = id => document.getElementById(id);

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

const DEFAULT_SETTINGS = {
  ...CONFIG.settings,

  difficulty: CONFIG.ai.defaultDifficulty,

  autoFire: true,

  leftHandedControls: false
};

// ==========================================
// DOM REFERENCES
// ==========================================

const ui = {
  app: $("app"),

  canvas: $("game-canvas"),

  round: $("round-display"),
  remaining: $("remaining-display"),
  timer: $("timer-display"),

  pauseButton: $("pause-button"),

  scoreboard: $("scoreboard"),

  arenaName: $("arena-name"),

  announcement: $("game-announcement"),
  announcementTitle: $("announcement-title"),
  announcementSubtitle: $("announcement-subtitle"),

  countdown: $("countdown"),

  spectator: $("spectator-banner"),

  contraction: $("contraction-banner"),
  contractionLabel: $("contraction-label"),

  playerStatus: $("player-status"),
  instabilityValue: $("instability-value"),
  instabilityMeter: $("instability-meter"),
  instabilityFill: $("instability-fill"),
  playerCondition: $("player-condition"),

  controls: $("game-controls"),

  joystick: $("joystick-base") || $("joystick"),
  joystickKnob: $("joystick-knob"),

  fireButton: $("fire-button"),

  powerupButton: $("powerup-button"),
  powerupSymbol: $("powerup-symbol"),
  powerupName: $("powerup-name"),
  powerupTime: $("powerup-time"),
  powerupProgress: $("powerup-progress"),

  ammoMeter: $("ammo-meter"),
  ammoCount: $("ammo-count"),

  menu: $("menu-overlay"),
  tutorial: $("tutorial-overlay"),
  pause: $("pause-overlay"),
  results: $("results-overlay"),
  settings: $("settings-overlay"),
  error: $("error-overlay"),
  loading: $("loading-overlay"),

  startButton: $("start-button"),
  practiceButton: $("practice-button"),

  tutorialButton: $("how-to-play-button"),
  tutorialBack: $("tutorial-back-button"),

  settingsButton: $("settings-button"),
  pauseSettingsButton: $("pause-settings-button"),
  settingsBack: $("settings-back-button"),

  resumeButton: $("resume-button"),
  restartButton: $("restart-button"),
  quitButton: $("quit-button"),

  rematchButton: $("rematch-button"),
  newMatchButton: $("new-match-button"),
  continueButton: $("continue-button"),

  resultsTitle: $("results-title"),
  resultsSubtitle: $("results-subtitle"),
  resultsEyebrow: $("results-eyebrow"),
  resultsContent: $("results-content"),
  roundHistory: $("round-history"),

  difficulty: $("difficulty-select"),
  sound: $("sound-toggle"),
  haptics: $("haptics-toggle"),
  volume: $("volume-slider"),
  reducedMotion: $("reduced-motion-toggle"),
  autoFire: $("auto-fire-toggle"),
  leftHanded: $("left-handed-toggle"),

  installSection: $("install-section"),
  installButton: $("install-button"),
  installHint: $("install-hint"),

  version: $("version-display"),

  errorMessage: $("error-message"),
  reloadButton: $("reload-button")
};

const overlays = [
  ui.menu,
  ui.tutorial,
  ui.pause,
  ui.results,
  ui.settings,
  ui.error,
  ui.loading
].filter(Boolean);

const ammoPips = Array.from(
  document.querySelectorAll(".ammo-pip")
);

const scoreCards = CONFIG.players.map(
  player => ({
    id: player.id,

    element: $(`score-${player.id}`),

    lastScore: 0
  })
);

// ==========================================
// APPLICATION STATE
// ==========================================

let game = null;

let settings = loadSettings();

let latestSnapshot = null;

let settingsReturnTo = "menu";

let announcementTimeout = null;

let arenaNameTimeout = null;

let installPrompt = null;

let fatalError = false;

let lastCountdown = null;

let lastAliveCount = null;

let lastRound = null;

let lastBankAnnouncement = 0;

let lastKnockoutTime = 0;

let knockoutChain = 0;

let lastHapticTime = 0;

let lastState = null;

let previousPowerupState = "";

// ==========================================
// DOM UTILITIES
// ==========================================

function show(element, visible = true) {
  if (!element) return;

  element.hidden = !visible;

  element.classList.toggle(
    "active",
    visible
  );
}

function setText(element, value) {
  if (!element) return;

  const text = String(value ?? "");

  if (element.textContent !== text) {
    element.textContent = text;
  }
}

function bind(element, event, handler) {
  if (!element) return;

  element.addEventListener(
    event,
    handler
  );
}

function createElement(
  tag,
  className,
  text = null
) {
  const element =
    document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== null) {
    element.textContent = text;
  }

  return element;
}

function showOverlay(element = null) {
  for (const overlay of overlays) {
    show(
      overlay,
      overlay === element
    );
  }
}

function formatTime(seconds) {
  const total = Math.max(
    0,
    Math.ceil(seconds || 0)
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

function formatPlacement(rank) {
  switch (rank) {
    case 1:
      return "1ST";

    case 2:
      return "2ND";

    case 3:
      return "3RD";

    case 4:
      return "4TH";

    default:
      return `${rank ?? "-"}TH`;
  }
}

function isCombatState(state) {
  return (
    state === GAME_STATES.PLAYING ||
    state === GAME_STATES.SUDDEN_DEATH
  );
}

// ==========================================
// SETTINGS STORAGE
// ==========================================

function loadSettings() {
  let saved = {};

  try {
    const raw =
      localStorage.getItem(
        SETTINGS_KEY
      );

    if (raw) {
      saved = JSON.parse(raw) || {};
    }

  } catch (error) {
    console.warn(
      "Settings could not be loaded.",
      error
    );
  }

  const result = {
    ...DEFAULT_SETTINGS
  };

  for (
    const key of
    Object.keys(DEFAULT_SETTINGS)
  ) {
    if (
      typeof DEFAULT_SETTINGS[key] ===
      "boolean"
    ) {
      if (
        typeof saved[key] === "boolean"
      ) {
        result[key] = saved[key];
      }
    }
  }

  if (
    CONFIG.ai.difficulties[
      saved.difficulty
    ]
  ) {
    result.difficulty =
      saved.difficulty;
  }

  if (
    Number.isFinite(
      saved.masterVolume
    )
  ) {
    result.masterVolume = clamp(
      saved.masterVolume,
      0,
      1
    );
  }

  return result;
}

function saveSettings() {
  try {
    localStorage.setItem(
      SETTINGS_KEY,

      JSON.stringify(settings)
    );

  } catch (error) {
    console.warn(
      "Settings could not be saved.",
      error
    );
  }
}

function synchronizeSettings() {
  if (ui.difficulty) {
    ui.difficulty.value =
      settings.difficulty;
  }

  if (ui.sound) {
    ui.sound.checked =
      settings.soundEnabled;
  }

  if (ui.haptics) {
    ui.haptics.checked =
      settings.hapticsEnabled;
  }

  if (ui.volume) {
    ui.volume.value = Math.round(
      settings.masterVolume * 100
    );
  }

  if (ui.reducedMotion) {
    ui.reducedMotion.checked =
      settings.reducedMotion;
  }

  if (ui.autoFire) {
    ui.autoFire.checked =
      settings.autoFire;
  }

  if (ui.leftHanded) {
    ui.leftHanded.checked =
      settings.leftHandedControls;
  }
}

function applySettings() {
  if (ui.app) {
    ui.app.classList.toggle(
      "left-handed",
      settings.leftHandedControls
    );

    ui.app.classList.toggle(
      "reduced-motion",
      settings.reducedMotion
    );
  }

  audio.configure(
    settings.soundEnabled,
    settings.masterVolume
  );

  if (game) {
    game.updateSettings(settings);

    game.controls?.updateSettings?.(
      settings
    );

    if (
      game.controls &&
      !settings.autoFire
    ) {
      game.controls.fireHeld = false;

      game.controls.keyboardFireHeld =
        false;
    }
  }

  synchronizeSettings();

  saveSettings();
}

function updateSetting(key, value) {
  settings[key] = value;

  applySettings();
}

// ==========================================
// AUDIO ENGINE
// ==========================================

class AudioEngine {

  constructor() {
    this.context = null;

    this.master = null;

    this.enabled = true;

    this.volume = 0.5;

    this.lastPlayed = new Map();

    this.noiseBuffer = null;
  }

  configure(enabled, volume) {
    this.enabled = Boolean(enabled);

    this.volume = clamp(
      volume,
      0,
      1
    );

    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,

        this.context.currentTime,

        0.02
      );
    }
  }

  async unlock() {
    if (!this.enabled) return;

    try {
      if (!this.context) {
        const AudioContextClass =
          window.AudioContext ||
          window.webkitAudioContext;

        if (!AudioContextClass) {
          return;
        }

        this.context =
          new AudioContextClass();

        this.master =
          this.context.createGain();

        this.master.gain.value =
          this.volume;

        this.master.connect(
          this.context.destination
        );

        this.createNoiseBuffer();
      }

      if (
        this.context.state ===
        "suspended"
      ) {
        await this.context.resume();
      }

    } catch (error) {
      console.warn(
        "Audio unavailable.",
        error
      );
    }
  }

  createNoiseBuffer() {
    if (!this.context) return;

    const length = Math.floor(
      this.context.sampleRate * 0.2
    );

    const buffer =
      this.context.createBuffer(
        1,
        length,
        this.context.sampleRate
      );

    const data =
      buffer.getChannelData(0);

    for (
      let index = 0;
      index < length;
      index++
    ) {
      data[index] =
        Math.random() * 2 - 1;
    }

    this.noiseBuffer = buffer;
  }

  canPlay() {
    return (
      this.enabled &&
      this.volume > 0 &&
      this.context &&
      this.master &&
      this.context.state === "running"
    );
  }

  throttle(name, interval) {
    const now = performance.now();

    const previous =
      this.lastPlayed.get(name) ??
      -Infinity;

    if (now - previous < interval) {
      return false;
    }

    this.lastPlayed.set(name, now);

    return true;
  }

  tone({
    frequency = 440,
    endFrequency = frequency,
    duration = 0.08,
    gain = 0.1,
    type = "sine",
    delay = 0
  } = {}) {
    if (!this.canPlay()) return;

    const context = this.context;

    const start =
      context.currentTime + delay;

    const end =
      start + duration;

    const oscillator =
      context.createOscillator();

    const envelope =
      context.createGain();

    oscillator.type = type;

    oscillator.frequency.setValueAtTime(
      Math.max(1, frequency),
      start
    );

    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(1, endFrequency),
      end
    );

    envelope.gain.setValueAtTime(
      0.0001,
      start
    );

    envelope.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, gain),

      start + Math.min(
        0.008,
        duration / 3
      )
    );

    envelope.gain.exponentialRampToValueAtTime(
      0.0001,
      end
    );

    oscillator.connect(envelope);

    envelope.connect(this.master);

    oscillator.start(start);

    oscillator.stop(end + 0.01);

    oscillator.onended = () => {
      oscillator.disconnect();

      envelope.disconnect();
    };
  }

  noise({
    duration = 0.05,
    gain = 0.08,
    frequency = 1200
  } = {}) {
    if (
      !this.canPlay() ||
      !this.noiseBuffer
    ) {
      return;
    }

    const context = this.context;

    const start = context.currentTime;

    const source =
      context.createBufferSource();

    const filter =
      context.createBiquadFilter();

    const envelope =
      context.createGain();

    source.buffer =
      this.noiseBuffer;

    filter.type = "lowpass";

    filter.frequency.value =
      frequency;

    envelope.gain.setValueAtTime(
      gain,
      start
    );

    envelope.gain.exponentialRampToValueAtTime(
      0.0001,

      start + duration
    );

    source.connect(filter);

    filter.connect(envelope);

    envelope.connect(this.master);

    source.start(start);

    source.stop(start + duration);

    source.onended = () => {
      source.disconnect();

      filter.disconnect();

      envelope.disconnect();
    };
  }

  play(name, intensity = 1) {
    if (!this.canPlay()) return;

    const strength = clamp(
      intensity,
      0.2,
      1.5
    );

    switch (name) {

      case "button":
        this.tone({
          frequency: 520,
          endFrequency: 420,
          duration: 0.045,
          gain: 0.08,
          type: "triangle"
        });
        break;

      case "fire":
        if (
          !this.throttle("fire", 45)
        ) return;

        this.tone({
          frequency: 620,
          endFrequency: 190,
          duration: 0.055,
          gain: 0.12 * strength,
          type: "triangle"
        });
        break;

      case "hit":
        if (
          !this.throttle("hit", 45)
        ) return;

        this.tone({
          frequency: 180,
          endFrequency: 65,
          duration: 0.09,
          gain: 0.17 * strength,
          type: "triangle"
        });

        this.noise({
          duration: 0.04,
          gain: 0.05 * strength,
          frequency: 1000
        });
        break;

      case "collision":
        if (
          !this.throttle(
            "collision",
            75
          )
        ) return;

        this.tone({
          frequency: 140,
          endFrequency: 55,
          duration: 0.07,
          gain: 0.10 * strength
        });
        break;

      case "ricochet":
        if (
          !this.throttle(
            "ricochet",
            45
          )
        ) return;

        this.tone({
          frequency: 1250,
          endFrequency: 700,
          duration: 0.045,
          gain: 0.055 * strength
        });
        break;

      case "bankShot":
        this.tone({
          frequency: 740,
          duration: 0.07,
          gain: 0.12,
          type: "triangle"
        });

        this.tone({
          frequency: 1100,
          duration: 0.10,
          gain: 0.12,
          type: "triangle",
          delay: 0.055
        });
        break;

      case "knockout":
        this.tone({
          frequency: 220,
          endFrequency: 40,
          duration: 0.22,
          gain: 0.20,
          type: "triangle"
        });

        this.noise({
          duration: 0.12,
          gain: 0.10,
          frequency: 500
        });
        break;

      case "countdown":
        this.tone({
          frequency: 440,
          duration: 0.09,
          gain: 0.13
        });
        break;

      case "go":
        this.tone({
          frequency: 880,
          endFrequency: 1100,
          duration: 0.16,
          gain: 0.15,
          type: "triangle"
        });
        break;

      case "warning":
        this.tone({
          frequency: 300,
          duration: 0.13,
          gain: 0.12,
          type: "triangle"
        });

        this.tone({
          frequency: 300,
          duration: 0.13,
          gain: 0.12,
          type: "triangle",
          delay: 0.19
        });
        break;

      case "powerup":
        [523, 659, 784].forEach(
          (frequency, index) => {
            this.tone({
              frequency,
              duration: 0.11,
              gain: 0.11,
              type: "triangle",
              delay: index * 0.065
            });
          }
        );
        break;

      case "blast":
        this.tone({
          frequency: 100,
          endFrequency: 30,
          duration: 0.25,
          gain: 0.22,
          type: "triangle"
        });

        this.noise({
          duration: 0.15,
          gain: 0.12,
          frequency: 600
        });
        break;

      case "shield":
        this.tone({
          frequency: 900,
          endFrequency: 450,
          duration: 0.12,
          gain: 0.13
        });
        break;

      case "victory":
        [523, 659, 784, 1047].forEach(
          (frequency, index) => {
            this.tone({
              frequency,
              duration: 0.19,
              gain: 0.13,
              type: "triangle",
              delay: index * 0.10
            });
          }
        );
        break;

      case "defeat":
        [440, 349, 262].forEach(
          (frequency, index) => {
            this.tone({
              frequency,
              duration: 0.16,
              gain: 0.09,
              type: "triangle",
              delay: index * 0.10
            });
          }
        );
        break;

      default:
        break;
    }
  }
}

const audio = new AudioEngine();

// ==========================================
// HAPTIC FEEDBACK
// ==========================================

function vibrate(pattern = 15) {
  if (
    !settings.hapticsEnabled ||
    typeof navigator.vibrate !==
      "function"
  ) {
    return;
  }

  const now = performance.now();

  if (now - lastHapticTime < 55) {
    return;
  }

  lastHapticTime = now;

  try {
    navigator.vibrate(pattern);

  } catch {
    // Unsupported devices simply
    // omit vibration.
  }
}

// ==========================================
// CONTROL ALIGNMENT
// ==========================================

function prepareControls() {
  if (ui.joystick) {
    ui.joystick.id = "joystick-base";

    ui.joystick.style.touchAction =
      "none";
  }

  if (ui.joystickKnob) {
    ui.joystickKnob.style.margin = "0";

    ui.joystickKnob.style.transform =
      "translate(-50%, -50%)";
  }

  if (ui.fireButton) {
    ui.fireButton.style.touchAction =
      "none";
  }
}

function bindGameControls() {
  if (!game) return;

  game.bindControlButtons({
    joystick: ui.joystick,

    joystickBase: ui.joystick,

    joystickKnob: ui.joystickKnob,

    fireButton: ui.fireButton,

    powerupButton: ui.powerupButton
  });

  // Prevent a long press from opening
  // the browser's contextual menu.

  bind(
    ui.controls,

    "contextmenu",

    event => event.preventDefault()
  );

  // A single press must still fire when
  // continuous firing is turned off.

  const stopContinuousFire = () => {
    if (
      !settings.autoFire &&
      game?.controls
    ) {
      game.controls.fireHeld = false;

      game.controls.keyboardFireHeld =
        false;
    }
  };

  bind(
    ui.fireButton,
    "pointerdown",
    stopContinuousFire
  );

  document.addEventListener(
    "keydown",

    stopContinuousFire
  );
}

// ==========================================
// COMBAT ANNOUNCEMENTS
// ==========================================

function clearAnnouncement() {
  if (announcementTimeout !== null) {
    clearTimeout(
      announcementTimeout
    );

    announcementTimeout = null;
  }

  show(ui.announcement, false);
}

function announce(
  title,
  subtitle = "",
  options = {}
) {
  if (
    !ui.announcement ||
    fatalError
  ) {
    return;
  }

  clearAnnouncement();

  setText(
    ui.announcementTitle,
    title
  );

  setText(
    ui.announcementSubtitle,
    subtitle
  );

  if (ui.announcementTitle) {
    ui.announcementTitle.style.color =
      options.color || "#e5bd55";
  }

  show(ui.announcement);

  announcementTimeout = setTimeout(
    () => {
      show(
        ui.announcement,
        false
      );

      announcementTimeout = null;
    },

    options.duration ?? 950
  );
}

function displayArenaName(name) {
  if (arenaNameTimeout !== null) {
    clearTimeout(
      arenaNameTimeout
    );
  }

  setText(
    ui.arenaName,

    String(name || "").toUpperCase()
  );

  show(ui.arenaName);

  arenaNameTimeout = setTimeout(
    () => {
      show(ui.arenaName, false);

      arenaNameTimeout = null;
    },

    (
      CONFIG.interface
        .arenaNameDuration ?? 1.8
    ) * 1000
  );
}

// ==========================================
// SCOREBOARD
// ==========================================

function updateScoreboard(snapshot) {
  const players =
    snapshot.players || [];

  const highestScore = Math.max(
    0,

    ...players.map(
      player => player.score || 0
    )
  );

  for (const card of scoreCards) {
    const player = players.find(
      item => item.id === card.id
    );

    if (
      !player ||
      !card.element
    ) {
      continue;
    }

    const element = card.element;

    const score = player.score || 0;

    setText(
      element.querySelector(
        ".score-name"
      ),

      player.name
    );

    setText(
      element.querySelector(
        ".score-value"
      ),

      score
    );

    element.style.setProperty(
      "--player-color",

      player.color
    );

    element.classList.toggle(
      "eliminated",

      !player.alive
    );

    element.classList.toggle(
      "leader",

      score > 0 &&
      score === highestScore
    );

    if (score > card.lastScore) {
      element.classList.remove(
        "scored"
      );

      void element.offsetWidth;

      element.classList.add(
        "scored"
      );
    }

    card.lastScore = score;
  }
}

// ==========================================
// HEADER
// ==========================================

function updateHeader(snapshot) {
  const round = Math.max(
    1,
    snapshot.round || 1
  );

  setText(
    ui.round,

    snapshot.practice
      ? "PRACTICE"
      : `ROUND ${round}/${snapshot.totalRounds}`
  );

  setText(
    ui.remaining,

    `${snapshot.aliveCount ?? 4} REMAIN`
  );

  setText(
    ui.timer,

    formatTime(
      snapshot.timeRemaining
    )
  );

  if (ui.timer) {
    ui.timer.classList.toggle(
      "warning",

      Boolean(
        snapshot.contraction?.warning
      )
    );

    ui.timer.classList.toggle(
      "danger",

      Boolean(
        snapshot.contraction?.active
      )
    );
  }

  if (ui.pauseButton) {
    ui.pauseButton.disabled = !(
      isCombatState(snapshot.state) ||
      snapshot.state ===
        GAME_STATES.COUNTDOWN
    );
  }
}

// ==========================================
// INSTABILITY METER
// ==========================================

function updateInstability(human) {
  const maximum =
    CONFIG.instability.maximumValue;

  const value = clamp(
    Math.round(
      human?.instability || 0
    ),

    0,

    maximum
  );

  setText(
    ui.instabilityValue,

    `${value}%`
  );

  if (ui.instabilityFill) {
    ui.instabilityFill.style.width =
      `${value / maximum * 100}%`;
  }

  if (ui.instabilityMeter) {
    ui.instabilityMeter.setAttribute(
      "aria-valuenow",

      String(value)
    );
  }

  let condition = "STABLE";

  let severity = "";

  if (
    value >=
    CONFIG.instability.criticalThreshold
  ) {
    condition = "CRITICAL";

    severity = "critical";

  } else if (
    value >=
    CONFIG.instability.dangerThreshold
  ) {
    condition = "DANGER";

    severity = "danger";

  } else if (
    value >=
    CONFIG.instability.warningThreshold
  ) {
    condition = "UNSTABLE";

    severity = "warning";
  }

  if (human && !human.alive) {
    condition = "OUT";

    severity = "critical";
  }

  setText(
    ui.playerCondition,

    condition
  );

  if (ui.playerStatus) {
    for (
      const name of
      ["warning", "danger", "critical"]
    ) {
      ui.playerStatus.classList.toggle(
        name,

        name === severity
      );
    }
  }
}

// ==========================================
// AMMUNITION
// ==========================================

function updateAmmo(human) {
  const maximum =
    human?.maxAmmo ??
    CONFIG.projectile.maxAmmo;

  const ammo = clamp(
    Math.floor(human?.ammo ?? maximum),

    0,

    maximum
  );

  const rechargeInterval =
    CONFIG.projectile
      .ammoRechargeInterval || 1;

  const rechargeProgress = clamp(
    (
      human?.ammoRecharge || 0
    ) / rechargeInterval,

    0,

    1
  );

  for (
    let index = 0;
    index < ammoPips.length;
    index++
  ) {
    const pip = ammoPips[index];

    const filled = index < ammo;

    const recharging =
      !filled &&
      index === ammo &&
      ammo < maximum;

    pip.classList.toggle(
      "filled",
      filled
    );

    pip.classList.toggle(
      "empty",
      !filled
    );

    pip.classList.toggle(
      "recharging",
      recharging
    );

    pip.style.setProperty(
      "--recharge-progress",

      `${rechargeProgress * 100}%`
    );
  }

  setText(
    ui.ammoCount,

    `${ammo}/${maximum}`
  );

  if (ui.ammoMeter) {
    ui.ammoMeter.setAttribute(
      "aria-label",

      `${ammo} of ${maximum} ammunition`
    );
  }

  if (ui.fireButton) {
    ui.fireButton.classList.toggle(
      "empty",

      ammo === 0
    );

    ui.fireButton.classList.toggle(
      "firing",

      Boolean(
        game?.controls?.fireHeld
      )
    );
  }

  // Do not disable the fire button
  // while recharging. Holding it
  // must allow firing to resume.
}

// ==========================================
// POWER-UP DISPLAY
// ==========================================

function updatePowerup(human) {
  const powerup = human?.powerup;

  const state =
    powerup?.state || "empty";

  const visible = Boolean(
    human?.alive &&
    powerup &&
    state !== "empty"
  );

  show(
    ui.powerupButton,
    visible
  );

  show(
    ui.powerupName,
    visible
  );

  if (!visible) {
    show(ui.powerupTime, false);

    previousPowerupState = "";

    return;
  }

  const definition =
    CONFIG.powerups.types[
      powerup.type
    ] || {};

  const color =
    powerup.color ||
    definition.color ||
    "#e5bd55";

  const name =
    powerup.name ||
    definition.name ||
    "POWER-UP";

  const symbol =
    powerup.symbol ||
    definition.symbol ||
    "P";

  if (ui.powerupButton) {
    ui.powerupButton.style.setProperty(
      "--powerup-color",

      color
    );

    ui.powerupButton.classList.toggle(
      "ready",

      state === "ready"
    );

    ui.powerupButton.classList.toggle(
      "active",

      state === "active"
    );

    ui.powerupButton.disabled =
      state !== "ready";
  }

  if (ui.powerupName) {
    ui.powerupName.style.setProperty(
      "--powerup-color",

      color
    );
  }

  setText(
    ui.powerupSymbol,

    symbol
  );

  setText(
    ui.powerupName,

    name
  );

  const active =
    state === "active";

  show(
    ui.powerupTime,

    active
  );

  if (active) {
    setText(
      ui.powerupTime,

      `${Math.ceil(powerup.remaining || 0)}s`
    );
  }

  const progress = active
    ? clamp(
        powerup.progress ?? 0,

        0,

        1
      )
    : 0;

  if (ui.powerupProgress) {
    ui.powerupProgress.style.height =
      `${progress * 100}%`;
  }

  if (
    state === "ready" &&
    previousPowerupState !== "ready"
  ) {
    vibrate(25);
  }

  previousPowerupState = state;
}

// ==========================================
// CONTRACTION DISPLAY
// ==========================================

function updateContraction(snapshot) {
  const contraction =
    snapshot.contraction;

  const combat =
    isCombatState(snapshot.state);

  const visible = Boolean(
    combat &&
    (
      contraction?.active ||
      contraction?.warning
    )
  );

  show(
    ui.contraction,

    visible
  );

  if (!visible) return;

  let label = "ARENA CONTRACTING";

  if (contraction.warning) {
    label = "CONTRACTION IMMINENT";

  } else if (
    contraction.phase === "final"
  ) {
    label = "FINAL COLLAPSE";

  } else if (
    contraction.phase ===
    "accelerated"
  ) {
    label = "RAPID CONTRACTION";
  }

  setText(
    ui.contractionLabel,

    label
  );

  ui.contraction?.classList.toggle(
    "warning",

    Boolean(contraction.warning)
  );
}

// ==========================================
// COUNTDOWN
// ==========================================

function updateCountdown(snapshot) {
  const countingDown =
    snapshot.state ===
    GAME_STATES.COUNTDOWN;

  // The renderer already draws the
  // countdown. Keep the HTML version
  // hidden to prevent duplicate text.

  show(ui.countdown, false);

  if (!countingDown) {
    lastCountdown = null;

    return;
  }

  const number = Math.max(
    1,

    Math.ceil(snapshot.countdown)
  );

  if (number !== lastCountdown) {
    lastCountdown = number;

    audio.play("countdown");
  }
}

// ==========================================
// MAIN INTERFACE UPDATE
// ==========================================

function updateInterface(snapshot) {
  if (
    !snapshot ||
    fatalError
  ) {
    return;
  }

  latestSnapshot = snapshot;

  const combat =
    isCombatState(snapshot.state);

  const human = snapshot.human;

  const active = Boolean(
    combat &&
    human?.alive
  );

  updateHeader(snapshot);

  updateScoreboard(snapshot);

  updateInstability(human);

  updateAmmo(human);

  updatePowerup(human);

  updateContraction(snapshot);

  updateCountdown(snapshot);

  ui.controls?.classList.toggle(
    "disabled",

    !active
  );

  if (ui.fireButton) {
    ui.fireButton.disabled =
      !active;
  }

  show(
    ui.spectator,

    combat &&
    Boolean(human) &&
    !human.alive
  );

  if (
    combat &&
    snapshot.aliveCount === 2 &&
    lastAliveCount > 2
  ) {
    announce(
      "FINAL TWO",

      "LAST SURVIVOR WINS",

      {
        color: "#eef1f4",

        duration: 850
      }
    );
  }

  lastAliveCount =
    snapshot.aliveCount;

  if (
    snapshot.round !== lastRound
  ) {
    lastRound = snapshot.round;

    previousPowerupState = "";

    knockoutChain = 0;

    lastKnockoutTime = 0;
  }

  if (
    !settings.autoFire &&
    game?.controls
  ) {
    game.controls.fireHeld = false;

    game.controls.keyboardFireHeld =
      false;
  }
}

// ==========================================
// GAME STATE CHANGES
// ==========================================

function handleStateChange(
  state,
  previous,
  snapshot
) {
  if (fatalError) return;

  lastState = state;

  clearAnnouncement();

  switch (state) {

    case GAME_STATES.MENU:

      showOverlay(ui.menu);

      show(ui.arenaName, false);

      show(ui.spectator, false);

      break;

    case GAME_STATES.COUNTDOWN:

      showOverlay(null);

      lastCountdown = null;

      lastAliveCount =
        CONFIG.match.playerCount;

      displayArenaName(
        snapshot.arena
      );

      break;

    case GAME_STATES.PLAYING:

      showOverlay(null);

      if (
        previous ===
        GAME_STATES.COUNTDOWN
      ) {
        audio.play("go");

        vibrate(15);
      }

      break;

    case GAME_STATES.SUDDEN_DEATH:

      showOverlay(null);

      if (
        previous !==
        GAME_STATES.PAUSED
      ) {
        announce(
          "SUDDEN DEATH",

          "THE ARENA IS CONTRACTING",

          {
            color: "#df6262",

            duration: 1100
          }
        );
      }

      break;

    case GAME_STATES.ROUND_END:

      showOverlay(null);

      show(ui.spectator, false);

      show(ui.contraction, false);

      break;

    case GAME_STATES.PAUSED:

      showOverlay(ui.pause);

      break;

    case GAME_STATES.MATCH_END:

      renderResults(
        snapshot.lastMatchResult
      );

      showOverlay(ui.results);

      break;

    default:
      break;
  }

  updateInterface(snapshot);
}

// ==========================================
// GAME EVENT HANDLER
// ==========================================

function handleGameEvent(event) {
  if (!event || fatalError) return;

  const humanId =
    latestSnapshot?.human?.id ?? 0;

  const humanInvolved =
    event.playerId === humanId ||
    event.attackerId === humanId;

  switch (event.type) {

    case "fire":

      audio.play(
        "fire",

        event.playerId === humanId
          ? 1
          : 0.35
      );

      break;

    case "projectileHit":

      audio.play(
        "hit",

        humanInvolved
          ? 1
          : 0.55
      );

      if (humanInvolved) {
        vibrate(
          event.playerId === humanId
            ? 25
            : 10
        );
      }

      break;

    case "collision":

      audio.play(
        "collision",

        clamp(
          (event.strength || 50) / 150,

          0.3,

          1.3
        )
      );

      break;

    case "wallImpact":

      audio.play(
        "collision",
        0.4
      );

      break;

    case "ricochet":

      audio.play(
        "ricochet",

        event.playerId === humanId
          ? 1
          : 0.4
      );

      break;

    case "bankShot":

    case "doubleRicochet": {

      if (
        event.playerId !== humanId
      ) {
        break;
      }

      const now = performance.now();

      if (
        now - lastBankAnnouncement <
        750
      ) {
        break;
      }

      lastBankAnnouncement = now;

      audio.play("bankShot");

      announce(
        event.type === "doubleRicochet"
          ? "DOUBLE RICOCHET"
          : "BANK SHOT",

        "BONUS KNOCKBACK"
      );

      vibrate(20);

      break;
    }

    case "elimination": {

      audio.play("knockout");

      if (
        event.playerId === humanId
      ) {
        vibrate([40, 30, 40]);

        announce(
          "KNOCKED OUT",

          "WATCH THE REMAINING COMPETITORS",

          {
            color: "#df6262",

            duration: 1100
          }
        );

      } else if (
        event.attackerId === humanId
      ) {
        const now = performance.now();

        if (
          now - lastKnockoutTime <
          1000
        ) {
          knockoutChain++;

        } else {
          knockoutChain = 1;
        }

        lastKnockoutTime = now;

        announce(
          knockoutChain > 1
            ? "DOUBLE KNOCKOUT"
            : "KNOCKOUT",

          "",

          {
            duration: 1000
          }
        );

        vibrate(35);
      }

      break;
    }

    case "powerupWarning":

    case "powerupIncoming":

    case "capsuleWarning":

      announce(
        "POWER-UP INCOMING",

        "CONTEST THE DROP",

        {
          color: "#e5bd55",

          duration: 1000
        }
      );

      audio.play("warning");

      break;

    case "powerupCollected":

      audio.play(
        "powerup"
      );

      if (
        event.playerId === humanId
      ) {
        const definition =
          CONFIG.powerups.types[
            event.powerup
          ];

        announce(
          definition?.name ||
            "POWER-UP COLLECTED",

          "TAP TO ACTIVATE",

          {
            color:
              definition?.color ||
              "#e5bd55"
          }
        );
      }

      break;

    case "powerupActivated":

      audio.play("powerup");

      if (
        event.playerId === humanId
      ) {
        const definition =
          CONFIG.powerups.types[
            event.powerup
          ];

        announce(
          definition?.name ||
            "POWER-UP ACTIVE",

          "",

          {
            color:
              definition?.color ||
              "#e5bd55"
          }
        );
      }

      break;

    case "blast":

      audio.play("blast");

      if (humanInvolved) {
        vibrate(45);
      }

      break;

    case "shield":

      audio.play("shield");

      break;

    case "contractionWarning":

      audio.play("warning");

      vibrate(20);

      break;

    case "contractionPhase":

      if (event.phase === "final") {
        audio.play("warning");

        announce(
          "FINAL COLLAPSE",

          "KEEP MOVING",

          {
            color: "#df6262"
          }
        );
      }

      break;

    default:
      break;
  }
}

// ==========================================
// ROUND RESULTS
// ==========================================

function handleRoundEnd(result) {
  if (!result) return;

  const human =
    result.placements?.find(
      player => player.human
    );

  if (
    human?.placement === 1 &&
    !result.draw
  ) {
    audio.play("victory");

    vibrate([25, 30, 25]);

  } else if (!result.draw) {
    audio.play("defeat");
  }

  // Round placement is drawn by the
  // renderer. No blocking overlay.
}

// ==========================================
// MATCH RESULTS
// ==========================================

function renderResults(result) {
  if (!result) return;

  let title = "COMPETITION COMPLETE";

  if (result.humanWon) {
    title = "VICTORY";

  } else if (result.humanTied) {
    title = "TIED FOR FIRST";

  } else if (
    result.humanRank
  ) {
    title =
      `${formatPlacement(result.humanRank)} PLACE`;
  }

  setText(
    ui.resultsTitle,

    title
  );

  ui.resultsTitle?.classList.toggle(
    "victory",

    Boolean(result.humanWon)
  );

  setText(
    ui.resultsEyebrow,

    result.practice
      ? "PRACTICE COMPLETE"
      : "COMPETITION COMPLETE"
  );

  const roundLabel =
    result.rounds === 1
      ? "ROUND"
      : "ROUNDS";

  setText(
    ui.resultsSubtitle,

    `${String(result.arena || "").toUpperCase()} · ${result.rounds} ${roundLabel}`
  );

  if (ui.resultsContent) {
    ui.resultsContent.replaceChildren();

    for (
      const player of
      result.standings || []
    ) {
      const row = createElement(
        "div",

        "result-row"
      );

      row.style.setProperty(
        "--player-color",

        player.color
      );

      row.classList.toggle(
        "human",

        Boolean(player.human)
      );

      row.classList.toggle(
        "winner",

        player.rank === 1
      );

      row.append(
        createElement(
          "span",

          "result-rank",

          `#${player.rank}`
        ),

        createElement(
          "span",

          "result-name",

          player.name
        ),

        createElement(
          "span",

          "result-score",

          player.score
        ),

        createElement(
          "span",

          "result-wins",

          `${player.wins}W`
        )
      );

      ui.resultsContent.append(row);
    }
  }

  if (ui.roundHistory) {
    ui.roundHistory.replaceChildren();

    for (
      const round of
      result.roundResults || []
    ) {
      const human =
        round.placements?.find(
          player => player.human
        );

      const item = createElement(
        "div",

        "round-history-item"
      );

      item.classList.toggle(
        "won",

        human?.placement === 1
      );

      item.append(
        createElement(
          "span",

          "",

          `R${round.round}`
        ),

        createElement(
          "strong",

          "",

          human
            ? formatPlacement(
                human.placement
              )
            : "-"
        )
      );

      ui.roundHistory.append(item);
    }
  }
}

function handleMatchEnd(result) {
  renderResults(result);

  showOverlay(ui.results);

  if (result?.humanWon) {
    audio.play("victory");

    vibrate([40, 50, 40]);

  } else {
    audio.play("defeat");
  }
}

// ==========================================
// SETTINGS NAVIGATION
// ==========================================

function openSettings(source = "menu") {
  settingsReturnTo = source;

  synchronizeSettings();

  showOverlay(ui.settings);
}

function closeSettings() {
  saveSettings();

  if (
    settingsReturnTo === "pause" &&
    game?.state === GAME_STATES.PAUSED
  ) {
    showOverlay(ui.pause);

  } else {
    showOverlay(ui.menu);
  }
}

// ==========================================
// BUTTON HANDLERS
// ==========================================

function runButtonAction(action) {
  return () => {
    if (fatalError) return;

    audio.unlock();

    audio.play("button");

    try {
      action();

    } catch (error) {
      handleFatalError(error);
    }
  };
}

function bindMenuButtons() {
  bind(
    ui.startButton,

    "click",

    runButtonAction(
      () => game.startMatch()
    )
  );

  bind(
    ui.practiceButton,

    "click",

    runButtonAction(
      () => game.startPractice()
    )
  );

  bind(
    ui.pauseButton,

    "click",

    runButtonAction(
      () => game.pause()
    )
  );

  bind(
    ui.resumeButton,

    "click",

    runButtonAction(
      () => game.resume()
    )
  );

  bind(
    ui.restartButton,

    "click",

    runButtonAction(
      () => game.restartMatch()
    )
  );

  bind(
    ui.quitButton,

    "click",

    runButtonAction(
      () => game.quitMatch()
    )
  );

  bind(
    ui.rematchButton,

    "click",

    runButtonAction(
      () => game.restartMatch()
    )
  );

  bind(
    ui.newMatchButton,

    "click",

    runButtonAction(
      () => game.startMatch()
    )
  );

  bind(
    ui.continueButton,

    "click",

    runButtonAction(
      () => game.quitMatch()
    )
  );

  bind(
    ui.tutorialButton,

    "click",

    runButtonAction(
      () => showOverlay(ui.tutorial)
    )
  );

  bind(
    ui.tutorialBack,

    "click",

    runButtonAction(
      () => showOverlay(ui.menu)
    )
  );

  bind(
    ui.settingsButton,

    "click",

    runButtonAction(
      () => openSettings("menu")
    )
  );

  bind(
    ui.pauseSettingsButton,

    "click",

    runButtonAction(
      () => openSettings("pause")
    )
  );

  bind(
    ui.settingsBack,

    "click",

    runButtonAction(
      closeSettings
    )
  );

  bind(
    ui.reloadButton,

    "click",

    () => window.location.reload()
  );
}

// ==========================================
// SETTINGS EVENT HANDLERS
// ==========================================

function bindSettings() {
  bind(
    ui.difficulty,

    "change",

    () => updateSetting(
      "difficulty",

      ui.difficulty.value
    )
  );

  bind(
    ui.sound,

    "change",

    () => {
      updateSetting(
        "soundEnabled",

        ui.sound.checked
      );

      if (ui.sound.checked) {
        audio.unlock();
      }
    }
  );

  bind(
    ui.haptics,

    "change",

    () => {
      updateSetting(
        "hapticsEnabled",

        ui.haptics.checked
      );

      if (ui.haptics.checked) {
        vibrate(20);
      }
    }
  );

  bind(
    ui.volume,

    "input",

    () => updateSetting(
      "masterVolume",

      Number(ui.volume.value) / 100
    )
  );

  bind(
    ui.reducedMotion,

    "change",

    () => updateSetting(
      "reducedMotion",

      ui.reducedMotion.checked
    )
  );

  bind(
    ui.autoFire,

    "change",

    () => updateSetting(
      "autoFire",

      ui.autoFire.checked
    )
  );

  bind(
    ui.leftHanded,

    "change",

    () => updateSetting(
      "leftHandedControls",

      ui.leftHanded.checked
    )
  );
}

// ==========================================
// KEYBOARD SHORTCUTS
// ==========================================

function bindKeyboard() {
  document.addEventListener(
    "keydown",

    event => {
      if (
        fatalError ||
        event.repeat
      ) {
        return;
      }

      if (event.code === "Escape") {
        event.preventDefault();

        if (
          ui.settings &&
          !ui.settings.hidden
        ) {
          closeSettings();

          return;
        }

        if (
          ui.tutorial &&
          !ui.tutorial.hidden
        ) {
          showOverlay(ui.menu);

          return;
        }

        game?.togglePause();
      }
    }
  );
}

// ==========================================
// INSTALLATION SUPPORT
// ==========================================

function isInstalled() {
  return Boolean(
    window.matchMedia(
      "(display-mode: standalone)"
    ).matches ||

    navigator.standalone
  );
}

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(
      navigator.userAgent
    ) ||

    (
      navigator.platform ===
        "MacIntel" &&

      navigator.maxTouchPoints > 1
    )
  );
}

function updateInstallSection() {
  const available =
    !isInstalled() &&
    (
      Boolean(installPrompt) ||
      isIOS()
    );

  show(
    ui.installSection,

    available
  );
}

function bindInstallation() {
  window.addEventListener(
    "beforeinstallprompt",

    event => {
      event.preventDefault();

      installPrompt = event;

      updateInstallSection();
    }
  );

  window.addEventListener(
    "appinstalled",

    () => {
      installPrompt = null;

      show(
        ui.installSection,

        false
      );
    }
  );

  bind(
    ui.installButton,

    "click",

    async () => {
      if (installPrompt) {
        const prompt =
          installPrompt;

        installPrompt = null;

        try {
          await prompt.prompt();

          await prompt.userChoice;

        } catch (error) {
          console.warn(
            "Installation prompt unavailable.",
            error
          );
        }

        updateInstallSection();

      } else if (isIOS()) {
        setText(
          ui.installHint,

          "In Safari, tap Share, then Add to Home Screen. Open Ricochet from your Home Screen to play without the browser toolbar."
        );

        show(ui.installHint);
      }
    }
  );

  updateInstallSection();
}

// ==========================================
// SERVICE WORKER
// ==========================================

async function registerServiceWorker() {
  if (
    !CONFIG.pwa.enabled ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  try {
    const url = new URL(
      "../sw.js",

      import.meta.url
    );

    const registration =
      await navigator.serviceWorker.register(
        url.href
      );

    console.info(
      "Ricochet service worker registered.",

      registration.scope
    );

    registration.update().catch(
      () => {}
    );

  } catch (error) {
    // Online play remains available
    // if offline installation fails.

    console.warn(
      "Offline support unavailable.",

      error
    );
  }
}

// ==========================================
// BROWSER BEHAVIOR
// ==========================================

function bindBrowserBehavior() {
  const unlockAudio = () => {
    audio.unlock();
  };

  document.addEventListener(
    "pointerdown",

    unlockAudio,

    {
      passive: true
    }
  );

  document.addEventListener(
    "keydown",

    unlockAudio
  );

  document.addEventListener(
    "gesturestart",

    event => event.preventDefault(),

    {
      passive: false
    }
  );

  document.addEventListener(
    "gesturechange",

    event => event.preventDefault(),

    {
      passive: false
    }
  );

  window.addEventListener(
    "pagehide",

    () => {
      game?.pause();

      saveSettings();
    }
  );

  window.addEventListener(
    "resize",

    () => {
      game?.renderer?.resize?.();
    }
  );

  window.visualViewport?.addEventListener(
    "resize",

    () => {
      game?.renderer?.resize?.();
    }
  );

  window.addEventListener(
    "error",

    event => {
      if (event.error) {
        handleFatalError(
          event.error
        );
      }
    }
  );
}

// ==========================================
// ERROR RECOVERY
// ==========================================

function handleFatalError(error) {
  if (fatalError) return;

  fatalError = true;

  console.error(
    "Ricochet application error:",

    error
  );

  try {
    game?.stopLoop?.();

    game?.controls?.setEnabled?.(
      false
    );

  } catch {
    // Continue displaying the error.
  }

  clearAnnouncement();

  const message =
    error?.message ||
    String(error) ||
    "Unknown application error.";

  setText(
    ui.errorMessage,

    message
  );

  showOverlay(ui.error);
}

// ==========================================
// INITIALIZATION
// ==========================================

function initialize() {
  try {
    if (!ui.canvas) {
      throw new Error(
        "Game canvas was not found."
      );
    }

    showOverlay(ui.loading);

    prepareControls();

    setText(
      ui.version,

      `v${APP_VERSION}`
    );

    game = createGame(
      ui.canvas,

      {
        settings,

        onStateChange:
          handleStateChange,

        onUpdate:
          updateInterface,

        onEvent:
          handleGameEvent,

        onRoundEnd:
          handleRoundEnd,

        onMatchEnd:
          handleMatchEnd,

        onError:
          handleFatalError
      }
    );

    bindGameControls();

    bindMenuButtons();

    bindSettings();

    bindKeyboard();

    bindInstallation();

    bindBrowserBehavior();

    applySettings();

    updateInterface(
      game.getSnapshot()
    );

    showOverlay(ui.menu);

    registerServiceWorker();

    // Diagnostic access for testing.
    // Does not expose personal data.

    window.Ricochet = {
      version: APP_VERSION,

      get game() {
        return game;
      },

      get settings() {
        return {
          ...settings
        };
      },

      getSnapshot() {
        return game?.getSnapshot();
      },

      getDebugState() {
        return game?.getDebugState();
      },

      resetSettings() {
        settings = {
          ...DEFAULT_SETTINGS
        };

        applySettings();

        return {
          ...settings
        };
      }
    };

    console.info(
      `Ricochet v${APP_VERSION} initialized.`
    );

  } catch (error) {
    handleFatalError(error);
  }
}

// ==========================================
// APPLICATION ENTRY POINT
// ==========================================

if (
  document.readyState === "loading"
) {
  document.addEventListener(
    "DOMContentLoaded",

    initialize,

    {
      once: true
    }
  );

} else {
  initialize();
}
