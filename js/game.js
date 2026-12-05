/**
 * RICOCHET
 * Central Game Engine
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  getArenaForRound,
  getSpawnPoint,
  scaleArena,
  updateArena
} from "./arenas.js";

import {
  createPlayer,
  createPhysicsWorld,
  stepPhysics,
  drainEvents,
  getSurvivors,
  clamp
} from "./physics.js";

import {
  createControls,
  processInputActions
} from "./controls.js";

import {
  createRenderer
} from "./renderer.js";

import {
  createAI
} from "./ai.js";

import {
  createPowerupManager,
  activatePowerup,
  getPowerupStatus
} from "./powerups.js";

const S = CONFIG.simulation;
const M = CONFIG.match;

export const GAME_STATES = Object.freeze({
  MENU: "menu",
  COUNTDOWN: "countdown",
  PLAYING: "playing",
  SUDDEN_DEATH: "suddenDeath",
  ROUND_END: "roundEnd",
  PAUSED: "paused",
  MATCH_END: "matchEnd",
  DESTROYED: "destroyed"
});

const TIMING = Object.freeze({
  contractionStart: 15,
  acceleratedContraction: 30,
  finalContraction: 45,
  finalCollapse: 65,
  contractionWarning: 3,
  roundEndDuration: 2.5
});

function noop() {}

function copy(value) {
  return JSON.parse(
    JSON.stringify(value)
  );
}

function interpolate(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

function formatPlacement(placement) {
  if (placement === 1) return "1ST";
  if (placement === 2) return "2ND";
  if (placement === 3) return "3RD";

  return `${placement}TH`;
}

// ==========================================
// CENTRAL GAME ENGINE
// ==========================================

export class RicochetGame {

  constructor(canvas, options = {}) {
    if (!canvas) {
      throw new Error("Game canvas is required.");
    }

    this.canvas = canvas;

    this.state = GAME_STATES.MENU;
    this.previousState = null;

    this.settings = {
      ...CONFIG.settings,

      difficulty:
        CONFIG.ai.defaultDifficulty,

      ...(options.settings ?? {})
    };

    this.callbacks = {
      onStateChange:
        options.onStateChange ?? noop,

      onUpdate:
        options.onUpdate ?? noop,

      onEvent:
        options.onEvent ?? noop,

      onRoundEnd:
        options.onRoundEnd ?? noop,

      onMatchEnd:
        options.onMatchEnd ?? noop,

      onModeChange:
        options.onModeChange ?? noop,

      onError:
        options.onError ?? noop
    };

    this.renderer = createRenderer(canvas);

    this.controls = createControls(
      canvas,
      () => this.renderer.getViewport(),
      {
        enabled: false,

        onModeChange: mode => {
          this.callbacks.onModeChange(mode);
        }
      }
    );

    this.ai = createAI(
      [],
      this.settings.difficulty
    );

    this.powerups = createPowerupManager();

    this.practice = false;

    this.round = 0;
    this.totalRounds = M.rounds;

    this.roundElapsed = 0;
    this.countdown = 0;
    this.roundEndRemaining = 0;

    this.arenaScale = 1;

    this.originalArena = null;

    this.matchArenaSelection = null;
    this.lastArenaSelection = null;

    this.matchArenaTemplate = null;

    this.scores = new Map();
    this.wins = new Map();

    this.roundResults = [];

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.world = null;

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.animationFrame = null;

    this.running = false;
    this.destroyed = false;

    this.fps = 60;

    this.lastUpdateTime = 0;

    this.frameHandler =
      time => this.frame(time);

    this.visibilityHandler = () => {
      if (
        document.hidden &&
        (
          this.isCombatActive() ||
          this.state === GAME_STATES.COUNTDOWN
        )
      ) {
        this.pause();
      }
    };

    document.addEventListener(
      "visibilitychange",
      this.visibilityHandler
    );

    this.createMenuWorld();

    this.controls.setEnabled?.(false);

    this.renderer.setReducedMotion(
      this.settings.reducedMotion
    );

    this.startLoop();
  }

  // ========================================
  // STATE MANAGEMENT
  // ========================================

  isCombatActive() {
    return (
      this.state === GAME_STATES.PLAYING ||
      this.state === GAME_STATES.SUDDEN_DEATH
    );
  }

  setState(nextState) {
    if (this.destroyed) return;

    if (this.state === nextState) {
      return;
    }

    const previous = this.state;

    this.state = nextState;

    const active =
      this.isCombatActive();

    this.controls.setEnabled?.(active);

    if (!active) {
      this.resetInput();
    }

    this.callbacks.onStateChange(
      nextState,
      previous,
      this.getSnapshot()
    );
  }

  resetInput() {
    this.controls.reset?.();
    this.controls.clear?.();
    this.controls.clearActions?.();
    this.controls.cancelInput?.();

    if (this.world) {
      for (const player of this.world.players) {
        player.inputX = 0;
        player.inputY = 0;
        player.inputStrength = 0;

        player.moveX = 0;
        player.moveY = 0;
        player.moveStrength = 0;
      }
    }
  }

  emit(type, data = {}) {
    const event = {
      type,

      time: this.world?.time ?? 0,

      round: this.round,

      ...data
    };

    this.callbacks.onEvent(event);

    return event;
  }

  dispatchPhysicsEvents() {
    if (!this.world) return;

    const events = drainEvents(this.world);

    if (!events.length) return;

    this.renderer.handleEvents(events);

    for (const event of events) {
      this.callbacks.onEvent(event);
    }
  }

  // ========================================
  // PLAYER CREATION
  // ========================================

  createPlayers(arena) {
    return CONFIG.players.map(
      (identity, index) => {
        const spawn = getSpawnPoint(
          arena,
          index
        );

        const player = createPlayer(
          identity,
          spawn
        );

        player.score =
          this.scores.get(player.id) ?? 0;

        player.placement = null;

        return player;
      }
    );
  }

  getHumanPlayer() {
    return this.world?.players.find(
      player => player.human
    ) ?? null;
  }

  // ========================================
  // MENU WORLD
  // ========================================

  createMenuWorld() {
    const arena = getArenaForRound(1);

    const players =
      this.createPlayers(arena);

    this.world = createPhysicsWorld(
      arena,
      players
    );

    this.originalArena = copy(arena);

    this.arenaScale = 1;

    this.renderer.clearEffects();
  }

  // ========================================
  // MATCH ARENA SELECTION
  // ========================================

  selectMatchArena() {
    const rotation =
      M.arenaRotation ?? [];

    const count = Math.max(
      1,
      rotation.length
    );

    let available = Array.from(
      { length: count },
      (_, index) => index + 1
    );

    if (
      available.length > 1 &&
      this.lastArenaSelection !== null
    ) {
      available = available.filter(
        selection =>
          selection !== this.lastArenaSelection
      );
    }

    const selection =
      available[
        Math.floor(
          Math.random() * available.length
        )
      ];

    this.lastArenaSelection = selection;

    return selection;
  }

  // ========================================
  // START MATCH
  // ========================================

  startMatch(options = {}) {
    if (this.destroyed) return;

    this.practice =
      Boolean(options.practice);

    this.totalRounds =
      this.practice ? 1 : M.rounds;

    this.round = 0;

    this.roundElapsed = 0;
    this.countdown = 0;
    this.roundEndRemaining = 0;

    this.roundResults = [];

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.previousState = null;

    this.scores.clear();
    this.wins.clear();

    for (const identity of CONFIG.players) {
      this.scores.set(identity.id, 0);
      this.wins.set(identity.id, 0);
    }

    if (
      !options.keepArena ||
      !this.matchArenaTemplate
    ) {
      this.matchArenaSelection =
        this.selectMatchArena();

      this.matchArenaTemplate = copy(
        getArenaForRound(
          this.matchArenaSelection
        )
      );
    }

    this.powerups.resetMatch(
      this.totalRounds
    );

    this.resetInput();

    this.renderer.clearEffects();

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.startNextRound();
  }

  startPractice() {
    this.startMatch({
      practice: true
    });
  }

  restartMatch() {
    this.startMatch({
      practice: this.practice,
      keepArena: true
    });
  }

  // ========================================
  // ROUND INITIALIZATION
  // ========================================

  startNextRound() {
    if (this.destroyed) return;

    if (this.round >= this.totalRounds) {
      this.finishMatch();

      return;
    }

    this.round++;

    this.roundElapsed = 0;

    this.countdown =
      M.countdownDuration ?? 3;

    this.roundEndRemaining = 0;

    this.arenaScale = 1;

    this.originalArena = copy(
      this.matchArenaTemplate
    );

    const arena = copy(
      this.originalArena
    );

    arena.scale = 1;
    arena.contracting = false;
    arena.contractionWarning = false;
    arena.contractionPhase = "normal";
    arena.fullyCollapsed = false;

    const players =
      this.createPlayers(arena);

    this.world = createPhysicsWorld(
      arena,
      players
    );

    this.ai.initialize(players);

    this.powerups.startRound(
      this.world,
      this.round
    );

    this.resetInput();

    this.renderer.clearEffects();

    this.setState(
      GAME_STATES.COUNTDOWN
    );

    this.emit("roundStarted", {
      arena: arena.name,

      arenaId: arena.id,

      totalRounds: this.totalRounds
    });
  }

  // ========================================
  // COUNTDOWN
  // ========================================

  updateCountdown(dt) {
    this.countdown = Math.max(
      0,
      this.countdown - dt
    );

    if (this.countdown > 0) {
      return;
    }

    this.roundElapsed = 0;

    this.world.time = 0;

    this.resetInput();

    this.setState(
      GAME_STATES.PLAYING
    );

    this.emit("combatStarted", {
      arena: this.world.arena.name
    });
  }

  // ========================================
  // ARENA CONTRACTION
  // ========================================

  getContractionScale(elapsed) {
    if (
      elapsed < TIMING.contractionStart
    ) {
      return 1;
    }

    if (
      elapsed <
      TIMING.acceleratedContraction
    ) {
      const progress =
        (
          elapsed -
          TIMING.contractionStart
        ) /
        (
          TIMING.acceleratedContraction -
          TIMING.contractionStart
        );

      return interpolate(
        1,
        0.78,
        progress
      );
    }

    if (
      elapsed <
      TIMING.finalContraction
    ) {
      const progress =
        (
          elapsed -
          TIMING.acceleratedContraction
        ) /
        (
          TIMING.finalContraction -
          TIMING.acceleratedContraction
        );

      return interpolate(
        0.78,
        0.32,
        progress
      );
    }

    if (
      elapsed <
      TIMING.finalCollapse
    ) {
      const progress =
        (
          elapsed -
          TIMING.finalContraction
        ) /
        (
          TIMING.finalCollapse -
          TIMING.finalContraction
        );

      return interpolate(
        0.32,
        0.015,
        progress
      );
    }

    return 0;
  }

  getContractionPhase(elapsed) {
    if (
      elapsed < TIMING.contractionStart
    ) {
      return "normal";
    }

    if (
      elapsed <
      TIMING.acceleratedContraction
    ) {
      return "gradual";
    }

    if (
      elapsed <
      TIMING.finalContraction
    ) {
      return "accelerated";
    }

    return "final";
  }

  beginSuddenDeath() {
    if (
      this.state ===
      GAME_STATES.SUDDEN_DEATH
    ) {
      return;
    }

    this.setState(
      GAME_STATES.SUDDEN_DEATH
    );

    this.emit("suddenDeath", {
      elapsed: this.roundElapsed
    });
  }

  updateArenaGeometry(dt) {
    if (!this.world?.arena) return;

    const elapsed = this.roundElapsed;

    const phase =
      this.getContractionPhase(elapsed);

    const scale =
      this.getContractionScale(elapsed);

    const contracting =
      elapsed >= TIMING.contractionStart;

    const warning =
      elapsed >=
        TIMING.contractionStart -
        TIMING.contractionWarning &&
      !contracting;

    const previousPhase =
      this.world.arena.contractionPhase ??
      "normal";

    const previousWarning =
      this.world.arena.contractionWarning;

    if (
      warning &&
      !previousWarning
    ) {
      this.emit("contractionWarning", {
        remaining:
          TIMING.contractionStart -
          elapsed
      });
    }

    if (
      contracting &&
      this.state === GAME_STATES.PLAYING
    ) {
      this.beginSuddenDeath();
    }

    if (phase !== previousPhase) {
      this.emit("contractionPhase", {
        phase,
        scale
      });
    }

    this.arenaScale = scale;

    // Preserve the original arena as the
    // source of every contraction step.
    // Never scale an already-scaled arena.

    let arena;

    if (scale <= 0) {
      arena = {
        ...this.world.arena,

        surfaces: [],
        holes: [],
        barriers: [],
        powerupPoints: [],

        tiles: (
          this.world.arena.tiles ?? []
        ).map(tile => ({
          ...tile,

          collapsed: true,
          warning: false
        })),

        scale: 0,

        fullyCollapsed: true
      };
    } else {
      arena = contracting
        ? scaleArena(
            this.originalArena,
            scale
          )
        : this.world.arena;

      // Update moving barriers and other
      // arena-specific environmental features.

      const updated = updateArena(
        arena,
        elapsed,
        dt
      );

      if (
        updated &&
        Array.isArray(updated.surfaces)
      ) {
        arena = updated;
      }
    }

    arena.scale = scale;

    arena.contracting = contracting;

    arena.contractionWarning = warning;

    arena.contractionPhase = phase;

    arena.fullyCollapsed =
      scale <= 0 ||
      Boolean(arena.fullyCollapsed);

    this.world.arena = arena;
  }

  // ========================================
  // ACTIVE COMBAT
  // ========================================

  updateCombat(dt) {
    if (!this.world) return;

    this.roundElapsed += dt;

    this.updateArenaGeometry(dt);

    const human =
      this.getHumanPlayer();

    if (human?.alive) {
      processInputActions(
        this.controls,
        this.world,
        human,
        activatePowerup
      );
    }

    this.ai.update(
      this.world,
      dt,
      activatePowerup
    );

    this.powerups.update(
      this.world,
      dt
    );

    stepPhysics(
      this.world,
      dt
    );

    this.dispatchPhysicsEvents();

    const survivors =
      getSurvivors(this.world);

    if (survivors.length === 1) {
      this.finishRound(
        "lastSurvivor"
      );

      return;
    }

    if (survivors.length === 0) {
      this.finishRound(
        "simultaneousElimination"
      );

      return;
    }

    // No distance-to-center tiebreaker.
    // No timer-based winner selection.
    // Combat continues until elimination.
  }

  // ========================================
  // ROUND PLACEMENTS
  // ========================================

  calculatePlacements() {
    const players =
      this.world.players;

    const survivors = players.filter(
      player => player.alive
    );

    const eliminated = players
      .filter(player => !player.alive)
      .sort(
        (a, b) =>
          (
            b.eliminationTime ??
            this.world.time
          ) -
          (
            a.eliminationTime ??
            this.world.time
          )
      );

    const ordered = [
      ...survivors,
      ...eliminated
    ];

    const placements = [];

    let previousPlayer = null;
    let previousPlacement = 0;

    const tieTolerance =
      S.fixedTimeStep * 1.01;

    for (
      let index = 0;
      index < ordered.length;
      index++
    ) {
      const player = ordered[index];

      let placement = index + 1;

      if (previousPlayer) {
        const simultaneous =
          !player.alive &&
          !previousPlayer.alive &&
          Math.abs(
            (
              player.eliminationTime ??
              this.world.time
            ) -
            (
              previousPlayer.eliminationTime ??
              this.world.time
            )
          ) <= tieTolerance;

        if (
          simultaneous ||
          (
            player.alive &&
            previousPlayer.alive
          )
        ) {
          placement = previousPlacement;
        }
      }

      const points =
        M.pointsByPlacement[
          placement - 1
        ] ?? 0;

      player.placement = placement;

      placements.push({
        id: player.id,

        name: player.name,
        color: player.color,
        human: player.human,

        placement,
        points,

        alive: player.alive,

        instability:
          Math.round(
            player.instability ?? 0
          ),

        eliminatedBy:
          player.eliminatedBy ?? null,

        eliminationTime:
          player.eliminationTime ?? null
      });

      previousPlayer = player;

      previousPlacement = placement;
    }

    return placements;
  }

  // ========================================
  // ROUND COMPLETION
  // ========================================

  finishRound(reason) {
    if (!this.isCombatActive()) {
      return;
    }

    const placements =
      this.calculatePlacements();

    const winners = placements.filter(
      player => player.placement === 1
    );

    const draw = winners.length !== 1;

    for (const result of placements) {
      const score =
        this.scores.get(result.id) ?? 0;

      this.scores.set(
        result.id,
        score + result.points
      );

      if (
        result.placement === 1 &&
        !draw
      ) {
        this.wins.set(
          result.id,

          (
            this.wins.get(result.id) ?? 0
          ) + 1
        );
      }

      const player =
        this.world.players.find(
          item => item.id === result.id
        );

      if (player) {
        player.score =
          this.scores.get(result.id);
      }
    }

    const result = {
      round: this.round,

      arena: this.world.arena.name,

      arenaId: this.world.arena.id,

      reason,

      duration: this.roundElapsed,

      placements,

      winners,

      draw
    };

    this.lastRoundResult = result;

    this.roundResults.push(result);

    this.powerups.endRound(
      this.world
    );

    this.dispatchPhysicsEvents();

    this.resetInput();

    this.roundEndRemaining =
      TIMING.roundEndDuration;

    this.setState(
      GAME_STATES.ROUND_END
    );

    this.emit("roundEnded", {
      result
    });

    this.callbacks.onRoundEnd(result);
  }

  // ========================================
  // BETWEEN ROUNDS
  // ========================================

  updateRoundEnd(dt) {
    this.roundEndRemaining -= dt;

    for (const player of this.world.players) {
      if (!player.alive) {
        player.fallTime =
          (player.fallTime ?? 0) + dt;
      }
    }

    if (this.roundEndRemaining > 0) {
      return;
    }

    if (this.round >= this.totalRounds) {
      this.finishMatch();
    } else {
      this.startNextRound();
    }
  }

  // ========================================
  // MATCH STANDINGS
  // ========================================

  getStandings() {
    const standings =
      CONFIG.players.map(identity => ({
        id: identity.id,

        name: identity.name,
        color: identity.color,
        human: identity.human,

        score:
          this.scores.get(identity.id) ?? 0,

        wins:
          this.wins.get(identity.id) ?? 0,

        rank: 0
      }));

    standings.sort(
      (a, b) =>
        b.score - a.score ||
        b.wins - a.wins ||
        a.id - b.id
    );

    for (
      let index = 0;
      index < standings.length;
      index++
    ) {
      const current = standings[index];

      const previous =
        standings[index - 1];

      if (
        previous &&
        current.score === previous.score &&
        current.wins === previous.wins
      ) {
        current.rank = previous.rank;
      } else {
        current.rank = index + 1;
      }
    }

    return standings;
  }

  // ========================================
  // MATCH COMPLETION
  // ========================================

  finishMatch() {
    if (
      this.state === GAME_STATES.MATCH_END
    ) {
      return;
    }

    const standings =
      this.getStandings();

    const winners = standings.filter(
      player => player.rank === 1
    );

    const human = standings.find(
      player => player.human
    );

    const result = {
      practice: this.practice,

      rounds: this.round,

      arena:
        this.matchArenaTemplate?.name ??
        this.world?.arena?.name,

      standings,

      winners,

      draw: winners.length > 1,

      humanRank: human?.rank ?? null,

      humanWon:
        human?.rank === 1 &&
        winners.length === 1,

      humanTied:
        human?.rank === 1 &&
        winners.length > 1,

      roundResults: [
        ...this.roundResults
      ]
    };

    this.lastMatchResult = result;

    this.resetInput();

    this.setState(
      GAME_STATES.MATCH_END
    );

    this.emit("matchEnded", {
      result
    });

    this.callbacks.onMatchEnd(result);
  }

  // ========================================
  // PAUSE AND RESUME
  // ========================================

  pause() {
    if (
      !this.isCombatActive() &&
      this.state !== GAME_STATES.COUNTDOWN
    ) {
      return false;
    }

    this.previousState = this.state;

    this.resetInput();

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.setState(
      GAME_STATES.PAUSED
    );

    return true;
  }

  resume() {
    if (
      this.state !== GAME_STATES.PAUSED
    ) {
      return false;
    }

    const nextState =
      this.previousState ??
      GAME_STATES.PLAYING;

    this.previousState = null;

    this.resetInput();

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.setState(nextState);

    return true;
  }

  togglePause() {
    if (
      this.state === GAME_STATES.PAUSED
    ) {
      return this.resume();
    }

    return this.pause();
  }

  // ========================================
  // RETURN TO MENU
  // ========================================

  quitMatch() {
    if (this.world) {
      this.powerups.endRound(
        this.world
      );
    }

    this.resetInput();

    this.round = 0;

    this.roundElapsed = 0;

    this.countdown = 0;

    this.previousState = null;

    this.matchArenaSelection = null;
    this.matchArenaTemplate = null;

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.roundResults = [];

    this.scores.clear();
    this.wins.clear();

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.createMenuWorld();

    this.setState(
      GAME_STATES.MENU
    );
  }

  // ========================================
  // SETTINGS
  // ========================================

  updateSettings(updates = {}) {
    const next = {
      ...this.settings
    };

    const difficulty =
      updates.difficulty;

    if (
      difficulty &&
      CONFIG.ai.difficulties[difficulty]
    ) {
      next.difficulty = difficulty;
    }

    const booleanSettings = [
      "soundEnabled",
      "hapticsEnabled",
      "trajectoryEnabled",
      "reducedMotion",
      "autoFire"
    ];

    for (const key of booleanSettings) {
      if (
        typeof updates[key] === "boolean"
      ) {
        next[key] = updates[key];
      }
    }

    if (
      Number.isFinite(
        updates.masterVolume
      )
    ) {
      next.masterVolume = clamp(
        updates.masterVolume,
        0,
        1
      );
    }

    this.settings = next;

    this.ai.setDifficulty(
      next.difficulty
    );

    this.renderer.setReducedMotion(
      next.reducedMotion
    );

    this.controls.updateSettings?.(
      next
    );

    this.controls.setTrajectoryEnabled?.(
      next.trajectoryEnabled
    );

    return {
      ...this.settings
    };
  }

  // ========================================
  // CONTROL BINDINGS
  // ========================================

  bindControlButtons(buttons = {}) {
    this.controls.bindButtons?.(
      buttons
    );
  }

  bindJoystick(elements = {}) {
    this.controls.bindJoystick?.(
      elements
    );
  }

  setControlMode(mode) {
    this.controls.setMode?.(mode);
  }

  requestFire() {
    if (!this.isCombatActive()) {
      return false;
    }

    this.controls.requestFire?.();

    return true;
  }

  requestPowerup() {
    if (!this.isCombatActive()) {
      return false;
    }

    const human =
      this.getHumanPlayer();

    if (!human?.alive) {
      return false;
    }

    return activatePowerup(
      this.world,
      human
    );
  }

  // ========================================
  // ROUND TIMER
  // ========================================

  getTimeRemaining() {
    if (
      this.state === GAME_STATES.MENU
    ) {
      return TIMING.finalCollapse;
    }

    return Math.max(
      0,
      TIMING.finalCollapse -
      this.roundElapsed
    );
  }

  getContractionStatus() {
    const arena =
      this.world?.arena;

    return {
      active:
        Boolean(arena?.contracting),

      warning:
        Boolean(
          arena?.contractionWarning
        ),

      phase:
        arena?.contractionPhase ??
        "normal",

      scale: this.arenaScale,

      nextPhaseIn: Math.max(
        0,

        (
          this.roundElapsed <
            TIMING.contractionStart

            ? TIMING.contractionStart

            : this.roundElapsed <
                TIMING.acceleratedContraction

              ? TIMING.acceleratedContraction

              : this.roundElapsed <
                  TIMING.finalContraction

                ? TIMING.finalContraction

                : TIMING.finalCollapse
        ) - this.roundElapsed
      )
    };
  }

  // ========================================
  // INTERFACE SNAPSHOT
  // ========================================

  getSnapshot() {
    const human =
      this.getHumanPlayer();

    const players =
      this.world?.players ?? [];

    const humanStatus = human
      ? {
          id: human.id,

          alive: human.alive,

          ammo: human.ammo,

          maxAmmo:
            CONFIG.projectile.maxAmmo,

          instability:
            Math.round(
              human.instability ?? 0
            ),

          fireReady:
            human.alive &&
            human.ammo > 0 &&
            human.fireCooldown <= 0,

          fireCooldown:
            human.fireCooldown ?? 0,

          ammoRecharge:
            human.ammoRecharge ?? 0,

          movementCharge: 1,

          movementReady:
            human.alive,

          facingAngle:
            human.facingAngle ?? 0,

          speed:
            Math.hypot(
              human.vx ?? 0,
              human.vy ?? 0
            ),

          powerup:
            getPowerupStatus(human)
        }
      : null;

    return {
      state: this.state,

      previousState:
        this.previousState,

      practice: this.practice,

      round: this.round,

      totalRounds:
        this.totalRounds,

      arena:
        this.world?.arena?.name ??
        "",

      arenaId:
        this.world?.arena?.id ??
        null,

      arenaScale:
        this.arenaScale,

      roundElapsed:
        this.roundElapsed,

      timeRemaining:
        this.getTimeRemaining(),

      suddenDeath:
        this.state ===
        GAME_STATES.SUDDEN_DEATH,

      contraction:
        this.getContractionStatus(),

      countdown:
        this.countdown,

      aliveCount:
        players.filter(
          player => player.alive
        ).length,

      players: players.map(player => ({
        id: player.id,

        name: player.name,
        color: player.color,
        human: player.human,

        alive: player.alive,

        score:
          this.scores.get(player.id) ?? 0,

        wins:
          this.wins.get(player.id) ?? 0,

        instability:
          Math.round(
            player.instability ?? 0
          ),

        placement:
          player.placement ?? null
      })),

      human: humanStatus,

      mode: "move",

      powerupWarning:
        this.powerups.getWarning(),

      standings:
        this.getStandings(),

      lastRoundResult:
        this.lastRoundResult,

      lastMatchResult:
        this.lastMatchResult,

      settings: {
        ...this.settings
      },

      fps: this.fps
    };
  }

  // ========================================
  // ROUND ANNOUNCEMENTS
  // ========================================

  getRoundAnnouncement() {
    if (
      this.state !== GAME_STATES.ROUND_END ||
      !this.lastRoundResult
    ) {
      return null;
    }

    const result =
      this.lastRoundResult;

    const human =
      result.placements.find(
        player => player.human
      );

    let title;

    if (result.draw) {
      title = "ROUND DRAW";
    } else if (
      result.winners[0]?.human
    ) {
      title = "ROUND WON";
    } else {
      title =
        `${result.winners[0]?.name ?? "OPPONENT"} WINS`;
    }

    let subtitle = "";

    if (human) {
      subtitle =
        `${formatPlacement(human.placement)} PLACE` +
        `  ·  +${human.points} PTS`;
    }

    return {
      title,
      subtitle
    };
  }

  // ========================================
  // RENDERING
  // ========================================

  render() {
    if (!this.world) return;

    this.renderer.render(
      this.world,
      {
        fps: this.fps,

        dropWarning:
          this.powerups.getWarning(),

        countdown:
          this.state === GAME_STATES.COUNTDOWN
            ? this.countdown
            : null,

        announcement:
          this.getRoundAnnouncement()
      }
    );
  }

  // ========================================
  // FIXED TIMESTEP SIMULATION
  // ========================================

  update(dt) {
    switch (this.state) {

      case GAME_STATES.COUNTDOWN:
        this.updateCountdown(dt);
        break;

      case GAME_STATES.PLAYING:

      case GAME_STATES.SUDDEN_DEATH:
        this.updateCombat(dt);
        break;

      case GAME_STATES.ROUND_END:
        this.updateRoundEnd(dt);
        break;

      default:
        break;
    }
  }

  // ========================================
  // MAIN ANIMATION LOOP
  // ========================================

  frame(timestamp) {
    if (
      !this.running ||
      this.destroyed
    ) {
      return;
    }

    try {
      if (this.lastFrameTime === null) {
        this.lastFrameTime = timestamp;
      }

      const rawDelta = Math.max(
        0,

        (
          timestamp -
          this.lastFrameTime
        ) / 1000
      );

      this.lastFrameTime = timestamp;

      const delta = Math.min(
        rawDelta,
        S.maxFrameDelta
      );

      if (
        rawDelta > 0 &&
        rawDelta < 0.5
      ) {
        const currentFPS =
          1 / rawDelta;

        this.fps =
          this.fps * 0.92 +
          currentFPS * 0.08;
      }

      const simulationActive =
        this.isCombatActive() ||
        this.state === GAME_STATES.COUNTDOWN ||
        this.state === GAME_STATES.ROUND_END;

      if (simulationActive) {
        this.accumulator += delta;

        let steps = 0;

        while (
          this.accumulator >=
            S.fixedTimeStep &&
          steps < S.maxSubSteps
        ) {
          this.update(
            S.fixedTimeStep
          );

          this.accumulator -=
            S.fixedTimeStep;

          steps++;

          if (
            this.state === GAME_STATES.PAUSED ||
            this.state === GAME_STATES.MENU ||
            this.state === GAME_STATES.MATCH_END
          ) {
            this.accumulator = 0;

            break;
          }
        }

        if (
          steps >= S.maxSubSteps
        ) {
          this.accumulator = Math.min(
            this.accumulator,
            S.fixedTimeStep
          );
        }
      } else {
        this.accumulator = 0;
      }

      if (
        this.state !== GAME_STATES.PAUSED
      ) {
        this.renderer.updateEffects(
          delta
        );
      }

      this.render();

      // Limit interface updates to 30 Hz.
      // Canvas rendering remains independent.

      if (
        timestamp -
        this.lastUpdateTime >= 33
      ) {
        this.lastUpdateTime =
          timestamp;

        this.callbacks.onUpdate(
          this.getSnapshot()
        );
      }

      if (
        this.running &&
        !this.destroyed
      ) {
        this.animationFrame =
          requestAnimationFrame(
            this.frameHandler
          );
      }

    } catch (error) {
      this.stopLoop();

      this.controls.setEnabled?.(
        false
      );

      console.error(
        "Ricochet game engine error:",
        error
      );

      this.callbacks.onError(error);
    }
  }

  // ========================================
  // LOOP CONTROL
  // ========================================

  startLoop() {
    if (
      this.running ||
      this.destroyed
    ) {
      return;
    }

    this.running = true;

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.animationFrame =
      requestAnimationFrame(
        this.frameHandler
      );
  }

  stopLoop() {
    this.running = false;

    if (
      this.animationFrame !== null
    ) {
      cancelAnimationFrame(
        this.animationFrame
      );
    }

    this.animationFrame = null;

    this.accumulator = 0;
    this.lastFrameTime = null;
  }

  // ========================================
  // DIAGNOSTICS
  // ========================================

  getDebugState() {
    return {
      snapshot:
        this.getSnapshot(),

      arena:
        this.world?.arena,

      originalArena:
        this.originalArena,

      matchArenaSelection:
        this.matchArenaSelection,

      world:
        this.world,

      ai:
        this.ai.getDebugState(),

      powerups:
        this.powerups.getState(),

      accumulator:
        this.accumulator,

      running:
        this.running,

      fps:
        this.fps
    };
  }

  // ========================================
  // CLEANUP
  // ========================================

  destroy() {
    if (this.destroyed) return;

    this.stopLoop();

    this.resetInput();

    document.removeEventListener(
      "visibilitychange",
      this.visibilityHandler
    );

    this.controls.destroy?.();

    this.renderer.destroy();

    this.ai.destroy();

    this.powerups.destroy();

    this.world = null;

    this.originalArena = null;

    this.matchArenaTemplate = null;

    this.state =
      GAME_STATES.DESTROYED;

    this.destroyed = true;
  }
}

// ==========================================
// FACTORY
// ==========================================

export function createGame(
  canvas,
  options = {}
) {
  return new RicochetGame(
    canvas,
    options
  );
}
