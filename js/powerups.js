/**
 * RICOCHET
 * Contested Power-Up System
 * Version: 0.0.1
 *
 * Match-level drop scheduling.
 * Physical collectible capsules.
 * Temporary abilities and single-use effects.
 */

import { CONFIG } from "./config.js";

import {
  createCapsule,
  emitEvent,
  applyRadialBlast
} from "./physics.js";

import {
  getPowerupPosition,
  isSafePosition
} from "./arenas.js";

const C = CONFIG.powerups;
const P = CONFIG.player;
const B = CONFIG.projectile;

// --------------------------------------------------
// Power-up catalog
// --------------------------------------------------

export const POWERUP_TYPES =
  Object.keys(C.types);

export function getPowerupDefinition(type) {

  if (
    !Object.prototype.hasOwnProperty.call(
      C.types,
      type
    )
  ) {
    return null;
  }

  return C.types[type];
}

export function getPowerupCatalog() {

  return POWERUP_TYPES.map(type => ({

    type,

    ...C.types[type]

  }));
}

export function randomPowerup(
  excluded = []
) {

  const available = POWERUP_TYPES.filter(
    type => !excluded.includes(type)
  );

  const pool = available.length
    ? available
    : POWERUP_TYPES;

  if (!pool.length) return null;

  return pool[
    Math.floor(Math.random() * pool.length)
  ];
}

// --------------------------------------------------
// Player modifier management
// --------------------------------------------------

export function resetPowerupModifiers(player) {

  player.radius =
    player.baseRadius ?? P.radius;

  player.mass =
    player.baseMass ?? P.mass;

  player.cooldownMultiplier = 1;

  player.projectileBounces =
    B.maxBounces;

  player.shieldHits = 0;
}

export function clearActivePowerup(
  world,
  player,
  reason = "expired"
) {

  const previous = player.activePowerup;

  resetPowerupModifiers(player);

  player.activePowerup = null;
  player.powerupTime = 0;

  if (previous && world) {

    emitEvent(world, "powerupEnded", {

      playerId: player.id,
      powerup: previous,
      reason

    });
  }
}

export function clearPlayerPowerups(
  world,
  player,
  reason = "reset"
) {

  clearActivePowerup(
    world,
    player,
    reason
  );

  player.powerup = null;
}

// --------------------------------------------------
// Activation eligibility
// --------------------------------------------------

export function canActivatePowerup(player) {

  return Boolean(

    C.enabled &&
    player &&
    player.alive &&
    player.powerup &&
    !player.activePowerup &&
    getPowerupDefinition(player.powerup)

  );
}

// --------------------------------------------------
// Power-up activation
// --------------------------------------------------

export function activatePowerup(
  world,
  player
) {

  if (
    !world ||
    !canActivatePowerup(player)
  ) {
    return false;
  }

  const type = player.powerup;

  const definition =
    getPowerupDefinition(type);

  // Prevent size changes from embedding
  // a player in a barrier or exposed edge.

  if (type === "giant") {

    const expandedRadius =
      player.baseRadius *
      definition.radiusMultiplier;

    if (
      !isSafePosition(
        world.arena,
        player.x,
        player.y,
        expandedRadius
      )
    ) {
      return false;
    }

    const overlaps = world.players.some(
      other =>

        other.alive &&
        other.id !== player.id &&

        Math.hypot(
          other.x - player.x,
          other.y - player.y
        ) < expandedRadius + other.radius
    );

    if (overlaps) return false;
  }

  resetPowerupModifiers(player);

  // Consume the stored capsule.

  player.powerup = null;

  emitEvent(world, "powerupActivated", {

    playerId: player.id,
    powerup: type,
    x: player.x,
    y: player.y

  });

  // Single-use shockwave.

  if (type === "blast") {

    applyRadialBlast(
      world,
      player,
      definition.radius,
      definition.strength
    );

    return true;
  }

  // Timed abilities.

  player.activePowerup = type;

  player.powerupTime =
    definition.duration ??
    C.defaultDuration;

  switch (type) {

    case "multishot":

      // Projectile count and spread
      // are handled by physics.js.

      break;

    case "heavyweight":

      player.mass =
        player.baseMass *
        definition.massMultiplier;

      break;

    case "ricochet":

      player.projectileBounces =
        definition.maxBounces;

      break;

    case "shield":

      player.shieldHits =
        definition.absorbedHits;

      break;

    case "turbo":

      player.cooldownMultiplier =
        definition.cooldownMultiplier;

      // Scale existing cooldowns so
      // activation has an immediate effect.

      player.impulseCooldown *=
        definition.cooldownMultiplier;

      player.fireCooldown *=
        definition.cooldownMultiplier;

      break;

    case "giant":

      player.radius =
        player.baseRadius *
        definition.radiusMultiplier;

      player.mass =
        player.baseMass *
        definition.massMultiplier;

      break;
  }

  return true;
}

// --------------------------------------------------
// Temporary ability updates
// --------------------------------------------------

export function updatePlayerPowerup(
  world,
  player,
  dt
) {

  if (!player.alive) {

    if (
      player.powerup ||
      player.activePowerup
    ) {

      clearPlayerPowerups(
        world,
        player,
        "eliminated"
      );
    }

    return;
  }

  if (!player.activePowerup) {
    return;
  }

  if (
    player.activePowerup === "shield" &&
    player.shieldHits <= 0
  ) {

    clearActivePowerup(
      world,
      player,
      "absorbed"
    );

    return;
  }

  player.powerupTime = Math.max(
    0,
    player.powerupTime - dt
  );

  if (player.powerupTime <= 0) {

    clearActivePowerup(
      world,
      player,
      "expired"
    );
  }
}

// --------------------------------------------------
// Power-up status for the interface
// --------------------------------------------------

export function getPowerupStatus(player) {

  if (!player || !player.alive) {

    return {

      state: "empty",
      type: null,
      name: "EMPTY",
      symbol: "--",
      color: null,
      remaining: 0,
      progress: 0,
      canActivate: false

    };
  }

  if (player.activePowerup) {

    const definition =
      getPowerupDefinition(
        player.activePowerup
      );

    if (definition) {

      const duration =
        definition.duration ??
        C.defaultDuration;

      return {

        state: "active",
        type: player.activePowerup,

        name: definition.name,
        symbol: definition.symbol,
        color: definition.color,

        remaining: player.powerupTime,

        progress: Math.max(
          0,
          Math.min(
            1,
            player.powerupTime / duration
          )
        ),

        canActivate: false

      };
    }
  }

  if (player.powerup) {

    const definition =
      getPowerupDefinition(
        player.powerup
      );

    if (definition) {

      return {

        state: "ready",
        type: player.powerup,

        name: definition.name,
        symbol: definition.symbol,
        color: definition.color,

        remaining: 0,
        progress: 1,

        canActivate:
          canActivatePowerup(player)

      };
    }
  }

  return {

    state: "empty",
    type: null,
    name: "EMPTY",
    symbol: "--",
    color: null,
    remaining: 0,
    progress: 0,
    canActivate: false

  };
}

// --------------------------------------------------
// Match-level drop management
// --------------------------------------------------

export class PowerupManager {

  constructor(options = {}) {

    this.enabled =
      options.enabled ?? C.enabled;

    this.totalRounds =
      options.totalRounds ??
      CONFIG.match.rounds;

    this.dropsPerMatch =
      Math.max(
        0,
        Math.floor(
          options.dropsPerMatch ??
          C.dropsPerMatch
        )
      );

    this.resetMatch();
  }

  // ------------------------------------------------
  // Schedule a limited number of match drops
  // ------------------------------------------------

  resetMatch(
    totalRounds = this.totalRounds
  ) {

    this.totalRounds = Math.max(
      1,
      Math.floor(totalRounds)
    );

    this.dropsUsed = 0;

    this.currentRound = 0;
    this.roundElapsed = 0;

    this.pending = null;
    this.warning = null;

    this.lastType = null;

    this.roundActive = false;

    this.schedule = [];

    if (!this.enabled) return;

    const availableRounds = Array.from(

      { length: this.totalRounds },

      (_, index) => index + 1

    );

    const count = Math.min(
      this.dropsPerMatch,
      availableRounds.length
    );

    for (let i = 0; i < count; i++) {

      const index = Math.floor(
        Math.random() *
        availableRounds.length
      );

      const round =
        availableRounds.splice(
          index,
          1
        )[0];

      const dropTime =

        C.minimumDropTime +

        Math.random() *

        Math.max(
          0,
          C.maximumDropTime -
          C.minimumDropTime
        );

      this.schedule.push({

        round,
        dropTime,
        completed: false

      });
    }

    this.schedule.sort(
      (a, b) => a.round - b.round
    );
  }

  // ------------------------------------------------
  // Start a round
  // ------------------------------------------------

  startRound(world, roundNumber) {

    this.currentRound = roundNumber;
    this.roundElapsed = 0;

    this.pending = null;
    this.warning = null;

    this.roundActive = true;

    world.capsule = null;

    for (const player of world.players) {

      clearPlayerPowerups(
        world,
        player,
        "newRound"
      );
    }

    if (
      !this.enabled ||
      this.dropsUsed >=
        this.dropsPerMatch
    ) {
      return;
    }

    const scheduled = this.schedule.find(

      item =>

        !item.completed &&
        item.round <= roundNumber

    );

    if (!scheduled) return;

    this.pending = {

      scheduleItem: scheduled,

      dropTime: scheduled.dropTime,

      type: randomPowerup(

        this.lastType
          ? [this.lastType]
          : []

      ),

      position: null

    };
  }

  // ------------------------------------------------
  // Find a valid landing position
  // ------------------------------------------------

  chooseLandingPosition(world) {

    const radius =
      C.capsuleWidth / 2;

    const candidates =
      world.arena.powerupPoints.filter(

        point => isSafePosition(

          world.arena,
          point.x,
          point.y,
          radius

        )
      );

    if (!candidates.length) {
      return null;
    }

    // Prefer unoccupied landing locations.

    const unoccupied = candidates.filter(

      point => world.players.every(

        player =>

          !player.alive ||

          Math.hypot(

            player.x - point.x,
            player.y - point.y

          ) > player.radius + radius + 15

      )
    );

    const pool = unoccupied.length
      ? unoccupied
      : candidates;

    const point = pool[

      Math.floor(
        Math.random() * pool.length
      )

    ];

    return {

      x: point.x,
      y: point.y

    };
  }

  // ------------------------------------------------
  // Incoming drop warning
  // ------------------------------------------------

  beginWarning(world) {

    if (!this.pending) return false;

    const position =
      this.chooseLandingPosition(world);

    if (!position) return false;

    this.pending.position = position;

    this.warning = {

      position: { ...position },

      remaining: Math.max(
        0,
        this.pending.dropTime -
        this.roundElapsed
      ),

      type: this.pending.type

    };

    emitEvent(world, "powerupIncoming", {

      x: position.x,
      y: position.y,

      remaining:
        this.warning.remaining

    });

    return true;
  }

  // ------------------------------------------------
  // Release the physical capsule
  // ------------------------------------------------

  releaseCapsule(world) {

    if (
      !this.pending ||
      !this.pending.type ||
      world.capsule ||
      this.dropsUsed >=
        this.dropsPerMatch
    ) {
      return false;
    }

    const position =
      this.pending.position;

    // Recheck the marked location because
    // sudden death can change arena geometry.

    if (

      !position ||

      !isSafePosition(

        world.arena,
        position.x,
        position.y,
        C.capsuleWidth / 2

      )

    ) {

      // Relocate only after giving players
      // another complete warning period.

      this.warning = null;

      this.pending.position = null;

      this.pending.dropTime =
        this.roundElapsed +
        C.warningDuration;

      return false;
    }

    world.capsule = createCapsule(

      this.pending.type,
      position

    );

    this.lastType =
      this.pending.type;

    this.pending.scheduleItem.completed =
      true;

    this.dropsUsed++;

    emitEvent(world, "powerupDropped", {

      powerup: this.pending.type,

      x: position.x,
      y: position.y

    });

    this.pending = null;
    this.warning = null;

    return true;
  }

  // ------------------------------------------------
  // Fixed-timestep update
  // ------------------------------------------------

  update(world, dt) {

    if (
      !world ||
      !this.roundActive ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    this.roundElapsed += dt;

    for (const player of world.players) {

      updatePlayerPowerup(
        world,
        player,
        dt
      );
    }

    if (
      !this.enabled ||
      !this.pending
    ) {
      return;
    }

    const survivors =
      world.players.filter(
        player => player.alive
      );

    if (survivors.length < 2) {
      return;
    }

    const warningTime =

      this.pending.dropTime -
      C.warningDuration;

    if (

      !this.warning &&

      this.roundElapsed >= warningTime

    ) {

      // Guarantee a complete warning,
      // even after a scheduling delay.

      this.pending.dropTime = Math.max(

        this.pending.dropTime,

        this.roundElapsed +
          C.warningDuration

      );

      if (!this.beginWarning(world)) {

        this.pending.dropTime =
          this.roundElapsed +
          C.warningDuration + 1;

        return;
      }
    }

    if (this.warning) {

      this.warning.remaining = Math.max(

        0,

        this.pending.dropTime -
        this.roundElapsed

      );
    }

    if (

      this.warning &&

      this.roundElapsed >=
        this.pending.dropTime

    ) {

      this.releaseCapsule(world);
    }
  }

  // ------------------------------------------------
  // Renderer interface
  // ------------------------------------------------

  getWarning() {

    if (!this.warning) return null;

    return {

      ...this.warning,

      position: {
        ...this.warning.position
      }

    };
  }

  // ------------------------------------------------
  // Round cleanup
  // ------------------------------------------------

  endRound(world) {

    this.roundActive = false;

    this.pending = null;
    this.warning = null;

    if (!world) return;

    world.capsule = null;

    for (const player of world.players) {

      clearPlayerPowerups(

        world,
        player,
        "roundEnded"

      );
    }
  }

  // ------------------------------------------------
  // Match diagnostics
  // ------------------------------------------------

  getState() {

    return {

      enabled: this.enabled,

      currentRound: this.currentRound,

      roundElapsed: this.roundElapsed,

      dropsUsed: this.dropsUsed,

      dropsRemaining: Math.max(

        0,

        this.dropsPerMatch -
        this.dropsUsed

      ),

      warning: this.getWarning(),

      schedule: this.schedule.map(
        item => ({ ...item })
      )

    };
  }

  destroy() {

    this.roundActive = false;

    this.pending = null;
    this.warning = null;
    this.schedule = [];
  }
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createPowerupManager(
  options = {}
) {

  return new PowerupManager(options);
}
