/**
 * RICOCHET
 * Central Game Coordinator
 * Version: 0.0.2
 *
 * Match lifecycle, consistent match arenas,
 * scoring and fixed-timestep simulation.
 */

import { CONFIG } from "./config.js";

import {
  getArenaForRound,
  getSpawnPoint,
  scaleArena,
  distanceToEdge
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

const M = CONFIG.match;
const S = CONFIG.simulation;
const P = CONFIG.player;
const B = CONFIG.projectile;

// --------------------------------------------------
// Game states
// --------------------------------------------------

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

// --------------------------------------------------
// Game coordinator
// --------------------------------------------------

export class RicochetGame {

  constructor(canvas, options = {}) {

    this.canvas = canvas;

    this.state = GAME_STATES.MENU;
    this.previousState = null;

    this.settings = {
      ...CONFIG.settings,
      difficulty: CONFIG.ai.defaultDifficulty,
      ...options.settings
    };

    this.callbacks = {
      onStateChange:
        options.onStateChange ?? (() => {}),
      onUpdate:
        options.onUpdate ?? (() => {}),
      onEvent:
        options.onEvent ?? (() => {}),
      onRoundEnd:
        options.onRoundEnd ?? (() => {}),
      onMatchEnd:
        options.onMatchEnd ?? (() => {}),
      onModeChange:
        options.onModeChange ?? (() => {}),
      onError:
        options.onError ?? (() => {})
    };

    this.world = null;
    this.originalArena = null;

    // Arena selection is now match-level.
    this.matchArenaSelection = null;
    this.lastArenaSelection = null;

    this.roundNumber = 0;
    this.totalRounds = M.rounds;

    this.roundElapsed = 0;
    this.countdownRemaining = 0;

    this.suddenDeathElapsed = 0;
    this.arenaScale = 1;

    this.roundEndRemaining = 0;
    this.roundResults = [];

    this.practice = false;

    this.scores = new Map();
    this.roundWins = new Map();

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.accumulator = 0;
    this.lastFrameTime = null;
    this.frameRequest = null;

    this.running = false;
    this.destroyed = false;

    this.fps = 60;

    this.renderer = createRenderer(canvas);

    this.renderer.setReducedMotion(
      this.settings.reducedMotion
    );

    this.controls = createControls(
      canvas,
      {
        getViewport:
          () => this.renderer.getViewport(),

        onModeChange:
          mode => this.callbacks.onModeChange(mode)
      }
    );

    this.controls.setTrajectoryEnabled(
      this.settings.trajectoryEnabled
    );

    this.controls.setEnabled(false);

    this.ai = createAI(
      [],
      this.settings.difficulty
    );

    this.powerups = createPowerupManager();

    this.frameHandler =
      timestamp => this.frame(timestamp);

    this.visibilityHandler = () => {

      if (document.hidden) {

        this.pause();

        this.accumulator = 0;
        this.lastFrameTime = null;
      }
    };

    document.addEventListener(
      "visibilitychange",
      this.visibilityHandler
    );

    this.createMenuWorld();
    this.startLoop();
  }

  // ------------------------------------------------
  // State transitions
  // ------------------------------------------------

  setState(nextState) {

    if (this.state === nextState) {
      return;
    }

    const previous = this.state;

    this.state = nextState;

    const active =
      nextState === GAME_STATES.PLAYING ||
      nextState === GAME_STATES.SUDDEN_DEATH;

    this.controls.setEnabled(active);

    this.callbacks.onStateChange(
      nextState,
      previous,
      this.getSnapshot()
    );
  }

  isCombatActive() {

    return (
      this.state === GAME_STATES.PLAYING ||
      this.state === GAME_STATES.SUDDEN_DEATH
    );
  }

  getHumanPlayer() {

    return this.world?.players.find(
      player => player.human
    ) ?? null;
  }

  // ------------------------------------------------
  // Match-level arena selection
  // ------------------------------------------------

  selectMatchArena() {

    const count = Math.max(
      1,
      M.arenaRotation.length
    );

    const choices = Array.from(
      { length: count },
      (_, index) => index + 1
    );

    // Avoid repeating the previous arena
    // when alternatives are available.

    const available = choices.filter(
      selection =>
        selection !== this.lastArenaSelection
    );

    const pool = available.length
      ? available
      : choices;

    const selection = pool[
      Math.floor(Math.random() * pool.length)
    ];

    this.matchArenaSelection = selection;
    this.lastArenaSelection = selection;

    return selection;
  }

  // ------------------------------------------------
  // Menu background
  // ------------------------------------------------

  createMenuWorld() {

    const arena = getArenaForRound(
      this.lastArenaSelection ?? 1
    );

    const players = CONFIG.players.map(
      (identity, index) => {

        const player = createPlayer(
          identity,
          getSpawnPoint(arena, index)
        );

        player.protection = 0;

        return player;
      }
    );

    this.world = createPhysicsWorld(
      arena,
      players
    );

    this.originalArena = arena;
  }

  // ------------------------------------------------
  // Match initialization
  // ------------------------------------------------

  startMatch(options = {}) {

    if (this.destroyed) return false;

    this.practice = Boolean(options.practice);

    this.totalRounds = this.practice
      ? 1
      : M.rounds;

    // Select the arena once per competition.
    // Restarting a match preserves its arena.

    if (
      !options.keepArena ||
      this.matchArenaSelection === null
    ) {
      this.selectMatchArena();
    }

    this.roundNumber = 0;
    this.roundResults = [];

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.scores.clear();
    this.roundWins.clear();

    for (const identity of CONFIG.players) {

      this.scores.set(identity.id, 0);
      this.roundWins.set(identity.id, 0);
    }

    this.controls.reset();
    this.controls.setMode("move");

    this.renderer.clearEffects();

    this.powerups.resetMatch(
      this.totalRounds
    );

    this.previousState = null;

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.startNextRound();

    return true;
  }

  startPractice() {

    return this.startMatch({
      practice: true
    });
  }

  restartMatch() {

    return this.startMatch({
      practice: this.practice,
      keepArena: true
    });
  }

  // ------------------------------------------------
  // Round initialization
  // ------------------------------------------------

  startNextRound() {

    if (
      this.roundNumber >= this.totalRounds
    ) {

      this.finishMatch();
      return;
    }

    this.roundNumber++;

    this.roundElapsed = 0;
    this.suddenDeathElapsed = 0;
    this.arenaScale = 1;

    this.countdownRemaining =
      M.countdownDuration;

    this.roundEndRemaining = 0;
    this.lastRoundResult = null;

    // Every round uses a fresh copy of the
    // same arena selected for this match.

    this.originalArena = getArenaForRound(
      this.matchArenaSelection ?? 1
    );

    const players = CONFIG.players.map(
      (identity, index) => {

        const player = createPlayer(
          identity,
          getSpawnPoint(
            this.originalArena,
            index
          )
        );

        player.score =
          this.scores.get(identity.id) ?? 0;

        return player;
      }
    );

    this.world = createPhysicsWorld(
      this.originalArena,
      players
    );

    this.ai.initialize(players);

    this.powerups.startRound(
      this.world,
      this.roundNumber
    );

    this.controls.reset();
    this.controls.setMode("move");

    this.renderer.clearEffects();

    this.setState(
      GAME_STATES.COUNTDOWN
    );

    this.callbacks.onEvent({
      type: "roundStarted",
      round: this.roundNumber,
      arena: this.world.arena.name
    });
  }

  // ------------------------------------------------
  // Countdown
  // ------------------------------------------------

  updateCountdown(dt) {

    this.countdownRemaining = Math.max(
      0,
      this.countdownRemaining - dt
    );

    if (this.countdownRemaining <= 0) {

      this.setState(
        GAME_STATES.PLAYING
      );

      this.callbacks.onEvent({
        type: "combatStarted",
        round: this.roundNumber
      });
    }
  }

  // ------------------------------------------------
  // Sudden death
  // ------------------------------------------------

  beginSuddenDeath() {

    this.suddenDeathElapsed = 0;

    this.setState(
      GAME_STATES.SUDDEN_DEATH
    );

    this.callbacks.onEvent({
      type: "suddenDeath",
      round: this.roundNumber
    });
  }

  updateSuddenDeath(dt) {

    this.suddenDeathElapsed += dt;

    const progress = clamp(
      this.suddenDeathElapsed /
        Math.max(
          M.suddenDeathDuration,
          0.001
        ),
      0,
      1
    );

    this.arenaScale =
      1 -
      (1 - M.suddenDeathMinimumScale) *
      progress;

    if (this.originalArena.shrinkable) {

      this.world.arena = scaleArena(
        this.originalArena,
        this.arenaScale
      );
    }
  }

  // ------------------------------------------------
  // Combat simulation
  // ------------------------------------------------

  updateCombat(dt) {

    if (!this.world) return;

    this.roundElapsed += dt;

    if (
      this.state === GAME_STATES.SUDDEN_DEATH
    ) {
      this.updateSuddenDeath(dt);
    }

    const human = this.getHumanPlayer();

    processInputActions(
      this.controls,
      this.world,
      human,
      activatePowerup
    );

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

    if (survivors.length <= 1) {

      this.finishRound("elimination");
      return;
    }

    if (
      this.state === GAME_STATES.PLAYING &&
      this.roundElapsed >= M.roundDuration
    ) {

      if (M.suddenDeathEnabled) {

        this.beginSuddenDeath();

      } else {

        this.finishRound("timeLimit");
      }

      return;
    }

    if (
      this.state === GAME_STATES.SUDDEN_DEATH &&
      this.suddenDeathElapsed >=
        M.suddenDeathDuration
    ) {

      this.finishRound("timeLimit");
    }
  }

  // ------------------------------------------------
  // Physics event distribution
  // ------------------------------------------------

  dispatchPhysicsEvents() {

    if (!this.world) return;

    const events = drainEvents(this.world);

    if (!events.length) return;

    this.renderer.handleEvents(events);

    for (const event of events) {

      this.callbacks.onEvent(event);
    }
  }

  // ------------------------------------------------
  // Round placement
  // ------------------------------------------------

  calculatePlacements() {

    const survivors =
      getSurvivors(this.world);

    survivors.sort((a, b) => {

      const safetyA = distanceToEdge(
        this.world.arena,
        a.x,
        a.y
      );

      const safetyB = distanceToEdge(
        this.world.arena,
        b.x,
        b.y
      );

      return (
        safetyB - safetyA ||
        a.id - b.id
      );
    });

    const eliminated = this.world.players
      .filter(player => !player.alive)
      .sort((a, b) =>
        (b.eliminationTime ?? 0) -
        (a.eliminationTime ?? 0)
      );

    const ordered = [
      ...survivors,
      ...eliminated
    ];

    const results = [];

    let previous = null;
    let previousPlacement = 0;

    for (let i = 0; i < ordered.length; i++) {

      const player = ordered[i];

      let placement = i + 1;

      if (
        previous &&
        !previous.alive &&
        !player.alive &&
        Math.abs(
          previous.eliminationTime -
          player.eliminationTime
        ) < 0.000001
      ) {
        placement = previousPlacement;
      }

      const points =
        M.pointsByPlacement[
          placement - 1
        ] ?? 0;

      player.placement = placement;

      results.push({
        id: player.id,
        name: player.name,
        color: player.color,
        human: player.human,
        placement,
        points,
        alive: player.alive,
        eliminatedBy: player.eliminatedBy
      });

      previous = player;
      previousPlacement = placement;
    }

    return results;
  }

  // ------------------------------------------------
  // Finish round and award points
  // ------------------------------------------------

  finishRound(reason) {

    if (!this.isCombatActive()) {
      return;
    }

    const placements =
      this.calculatePlacements();

    for (const result of placements) {

      const score =
        (this.scores.get(result.id) ?? 0) +
        result.points;

      this.scores.set(
        result.id,
        score
      );

      if (result.placement === 1) {

        this.roundWins.set(
          result.id,
          (this.roundWins.get(result.id) ?? 0) + 1
        );
      }

      const player = this.world.players.find(
        item => item.id === result.id
      );

      if (player) {
        player.score = score;
      }

      result.totalScore = score;
    }

    const winners = placements.filter(
      result => result.placement === 1
    );

    const result = {
      round: this.roundNumber,
      arena: this.world.arena.name,
      reason,
      duration: this.roundElapsed,
      placements,
      winners
    };

    this.roundResults.push(result);

    this.lastRoundResult = result;

    this.powerups.endRound(this.world);

    this.dispatchPhysicsEvents();

    this.roundEndRemaining = 2.5;

    this.setState(
      GAME_STATES.ROUND_END
    );

    this.callbacks.onRoundEnd(result);

    this.callbacks.onEvent({
      type: "roundEnded",
      round: this.roundNumber,
      winners,
      reason
    });
  }

  // ------------------------------------------------
  // Between-round transition
  // ------------------------------------------------

  updateRoundEnd(dt) {

    this.roundEndRemaining = Math.max(
      0,
      this.roundEndRemaining - dt
    );

    for (const player of this.world.players) {

      if (!player.alive) {
        player.fallTime += dt;
      }
    }

    if (this.roundEndRemaining > 0) {
      return;
    }

    if (
      this.roundNumber >= this.totalRounds
    ) {

      this.finishMatch();

    } else {

      this.startNextRound();
    }
  }

  // ------------------------------------------------
  // Match standings
  // ------------------------------------------------

  getStandings() {

    const standings = CONFIG.players.map(
      identity => ({
        id: identity.id,
        name: identity.name,
        color: identity.color,
        human: identity.human,
        score:
          this.scores.get(identity.id) ?? 0,
        wins:
          this.roundWins.get(identity.id) ?? 0
      })
    );

    standings.sort((a, b) =>
      b.score - a.score ||
      b.wins - a.wins ||
      a.id - b.id
    );

    let previous = null;
    let previousRank = 0;

    for (let i = 0; i < standings.length; i++) {

      const player = standings[i];

      player.rank = i + 1;

      if (
        previous &&
        player.score === previous.score &&
        player.wins === previous.wins
      ) {
        player.rank = previousRank;
      }

      previous = player;
      previousRank = player.rank;
    }

    return standings;
  }

  // ------------------------------------------------
  // Finish match
  // ------------------------------------------------

  finishMatch() {

    if (
      this.state === GAME_STATES.MATCH_END
    ) {
      return;
    }

    const standings = this.getStandings();

    const winners = standings.filter(
      player => player.rank === 1
    );

    const human = standings.find(
      player => player.human
    );

    const result = {
      practice: this.practice,
      rounds: this.roundNumber,
      standings,
      winners,
      humanRank: human?.rank ?? null,
      humanWon: Boolean(
        human && human.rank === 1
      ),
      roundResults: [...this.roundResults]
    };

    this.lastMatchResult = result;

    this.setState(
      GAME_STATES.MATCH_END
    );

    this.callbacks.onMatchEnd(result);

    this.callbacks.onEvent({
      type: "matchEnded",
      winners,
      humanWon: result.humanWon
    });
  }

  // ------------------------------------------------
  // Pause and resume
  // ------------------------------------------------

  pause() {

    const allowed = [
      GAME_STATES.COUNTDOWN,
      GAME_STATES.PLAYING,
      GAME_STATES.SUDDEN_DEATH,
      GAME_STATES.ROUND_END
    ];

    if (!allowed.includes(this.state)) {
      return false;
    }

    this.previousState = this.state;

    this.controls.reset();

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.setState(
      GAME_STATES.PAUSED
    );

    return true;
  }

  resume() {

    if (
      this.state !== GAME_STATES.PAUSED ||
      !this.previousState
    ) {
      return false;
    }

    const nextState = this.previousState;

    this.previousState = null;

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.setState(nextState);

    return true;
  }

  togglePause() {

    return this.state === GAME_STATES.PAUSED
      ? this.resume()
      : this.pause();
  }

  // ------------------------------------------------
  // Return to main menu
  // ------------------------------------------------

  quitMatch() {

    this.controls.reset();

    if (this.world) {
      this.powerups.endRound(this.world);
    }

    this.renderer.clearEffects();

    this.previousState = null;

    this.roundNumber = 0;
    this.roundElapsed = 0;
    this.countdownRemaining = 0;

    this.suddenDeathElapsed = 0;
    this.arenaScale = 1;

    this.matchArenaSelection = null;

    this.scores.clear();
    this.roundWins.clear();

    this.roundResults = [];

    this.lastRoundResult = null;
    this.lastMatchResult = null;

    this.accumulator = 0;
    this.lastFrameTime = null;

    this.createMenuWorld();

    this.setState(
      GAME_STATES.MENU
    );

    return true;
  }

  // ------------------------------------------------
  // Settings
  // ------------------------------------------------

  updateSettings(settings = {}) {

    if (
      settings.difficulty &&
      CONFIG.ai.difficulties[
        settings.difficulty
      ]
    ) {

      this.settings.difficulty =
        settings.difficulty;

      this.ai.setDifficulty(
        settings.difficulty
      );
    }

    const booleanSettings = [
      "soundEnabled",
      "hapticsEnabled",
      "trajectoryEnabled",
      "reducedMotion"
    ];

    for (const key of booleanSettings) {

      if (typeof settings[key] === "boolean") {

        this.settings[key] = settings[key];
      }
    }

    if (
      Number.isFinite(settings.masterVolume)
    ) {

      this.settings.masterVolume = clamp(
        settings.masterVolume,
        0,
        1
      );
    }

    this.controls.setTrajectoryEnabled(
      this.settings.trajectoryEnabled
    );

    this.renderer.setReducedMotion(
      this.settings.reducedMotion
    );

    return { ...this.settings };
  }

  // ------------------------------------------------
  // Interface controls
  // ------------------------------------------------

  bindControlButtons(buttons) {

    this.controls.bindButtons(buttons);
  }

  setControlMode(mode) {

    return this.controls.setMode(mode);
  }

  requestPowerup() {

    return this.controls.requestPowerup();
  }

  // ------------------------------------------------
  // Interface snapshot
  // ------------------------------------------------

  getSnapshot() {

    const human = this.getHumanPlayer();

    const effectiveState =
      this.state === GAME_STATES.PAUSED
        ? this.previousState
        : this.state;

    const suddenDeath =
      effectiveState === GAME_STATES.SUDDEN_DEATH;

    const timeRemaining = suddenDeath
      ? Math.max(
          0,
          M.suddenDeathDuration -
          this.suddenDeathElapsed
        )
      : Math.max(
          0,
          M.roundDuration -
          this.roundElapsed
        );

    const movementDuration =
      P.impulseCooldown *
      (human?.cooldownMultiplier ?? 1);

    const movementCharge = human
      ? clamp(
          1 -
          human.impulseCooldown /
          Math.max(movementDuration, 0.001),
          0,
          1
        )
      : 0;

    return {

      state: this.state,

      previousState: this.previousState,

      practice: this.practice,

      round: this.roundNumber,

      totalRounds: this.totalRounds,

      arena: this.world?.arena.name ?? "",

      arenaScale: this.arenaScale,

      roundElapsed: this.roundElapsed,

      timeRemaining,

      suddenDeath,

      countdown: Math.ceil(
        this.countdownRemaining
      ),

      aliveCount: this.world
        ? getSurvivors(this.world).length
        : 0,

      players: this.world?.players.map(
        player => ({
          id: player.id,
          name: player.name,
          color: player.color,
          human: player.human,
          alive: player.alive,
          score:
            this.scores.get(player.id) ?? 0,
          placement: player.placement
        })
      ) ?? [],

      human: human ? {
        id: human.id,
        alive: human.alive,
        ammo: human.ammo,
        maxAmmo: B.maxAmmo,
        movementCharge,

        movementReady:
          human.alive &&
          human.impulseCooldown <= 0,

        fireReady:
          human.alive &&
          human.fireCooldown <= 0 &&
          human.ammo > 0,

        powerup: getPowerupStatus(human)

      } : null,

      mode: this.controls.mode,

      powerupWarning:
        this.powerups.getWarning(),

      standings: this.getStandings(),

      lastRoundResult: this.lastRoundResult,

      lastMatchResult: this.lastMatchResult,

      settings: { ...this.settings },

      fps: this.fps
    };
  }

  // ------------------------------------------------
  // Fixed simulation update
  // ------------------------------------------------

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
    }
  }

  // ------------------------------------------------
  // Render current game state
  // ------------------------------------------------

  render() {

    const options = {
      fps: this.fps,
      trajectory: null,
      dropWarning: this.powerups.getWarning(),
      countdown: null,
      announcement: null
    };

    const human = this.getHumanPlayer();

    if (this.isCombatActive()) {

      options.trajectory =
        this.controls.getTrajectory(human);
    }

    const effectiveState =
      this.state === GAME_STATES.PAUSED
        ? this.previousState
        : this.state;

    if (
      effectiveState === GAME_STATES.COUNTDOWN
    ) {

      options.countdown = Math.max(
        1,
        Math.ceil(this.countdownRemaining)
      );
    }

    if (
      effectiveState === GAME_STATES.ROUND_END &&
      this.lastRoundResult
    ) {

      const winners =
        this.lastRoundResult.winners;

      const humanWon = winners.some(
        winner => winner.human
      );

      const title = winners.length > 1
        ? "ROUND DRAW"
        : humanWon
          ? "ROUND WON"
          : `${winners[0]?.name ?? ""} WINS`;

      options.announcement = {

        title,

        subtitle:
          this.roundNumber >= this.totalRounds
            ? "MATCH COMPLETE"
            : "NEXT ROUND IN " +
              Math.ceil(this.roundEndRemaining)
      };
    }

    this.renderer.render(
      this.world,
      options
    );
  }

  // ------------------------------------------------
  // Animation loop
  // ------------------------------------------------

  startLoop() {

    if (
      this.running ||
      this.destroyed
    ) {
      return;
    }

    this.running = true;
    this.lastFrameTime = null;

    this.frameRequest =
      requestAnimationFrame(this.frameHandler);
  }

  stopLoop() {

    this.running = false;

    if (this.frameRequest !== null) {

      cancelAnimationFrame(this.frameRequest);

      this.frameRequest = null;
    }

    this.lastFrameTime = null;
    this.accumulator = 0;
  }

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
        (timestamp - this.lastFrameTime) / 1000
      );

      this.lastFrameTime = timestamp;

      const delta = Math.min(
        rawDelta,
        S.maxFrameDelta
      );

      if (rawDelta > 0) {

        this.fps =
          this.fps * 0.9 +
          (1 / rawDelta) * 0.1;
      }

      const simulationActive = [
        GAME_STATES.COUNTDOWN,
        GAME_STATES.PLAYING,
        GAME_STATES.SUDDEN_DEATH,
        GAME_STATES.ROUND_END
      ].includes(this.state);

      if (simulationActive) {

        this.accumulator += delta;

        let steps = 0;

        while (
          this.accumulator >= S.fixedTimeStep &&
          steps < S.maxSubSteps
        ) {

          this.accumulator -= S.fixedTimeStep;

          this.update(S.fixedTimeStep);

          steps++;
        }

        if (steps >= S.maxSubSteps) {
          this.accumulator = 0;
        }

        this.renderer.updateEffects(delta);

      } else {

        this.accumulator = 0;
      }

      this.render();

      this.callbacks.onUpdate(
        this.getSnapshot()
      );

    } catch (error) {

      this.stopLoop();

      this.controls.setEnabled(false);

      console.error(
        "Ricochet game loop error:",
        error
      );

      this.callbacks.onError(error);

      return;
    }

    if (
      this.running &&
      !this.destroyed
    ) {

      this.frameRequest =
        requestAnimationFrame(this.frameHandler);
    }
  }

  // ------------------------------------------------
  // Diagnostics
  // ------------------------------------------------

  getDebugState() {

    return {

      snapshot: this.getSnapshot(),

      ai: this.ai.getDebugState(),

      powerups: this.powerups.getState(),

      simulation: {

        accumulator: this.accumulator,

        fixedTimeStep: S.fixedTimeStep,

        running: this.running,

        projectiles:
          this.world?.projectiles.length ?? 0
      }
    };
  }

  // ------------------------------------------------
  // Complete resource cleanup
  // ------------------------------------------------

  destroy() {

    if (this.destroyed) return;

    this.stopLoop();

    this.destroyed = true;

    document.removeEventListener(
      "visibilitychange",
      this.visibilityHandler
    );

    this.controls.destroy();
    this.renderer.destroy();
    this.ai.destroy();
    this.powerups.destroy();

    this.world = null;
    this.originalArena = null;

    this.state = GAME_STATES.DESTROYED;
  }
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createGame(
  canvas,
  options = {}
) {

  return new RicochetGame(
    canvas,
    options
  );
}
