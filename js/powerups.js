/**
 * RICOCHET
 * Contested Power-Up System
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  createCapsule,
  applyRadialBlast,
  emitEvent,
  distance,
  clamp
} from "./physics.js";

import {
  isOnPlatform,
  isSafePosition
} from "./arenas.js";

const P = CONFIG.powerups;

export const POWERUP_TYPES = Object.freeze(
  Object.keys(P.types)
);

// ==========================================
// POWER-UP DEFINITIONS
// ==========================================

export function getPowerupDefinition(type) {
  return P.types[type] ?? null;
}

export function getPowerupCatalog() {
  return POWERUP_TYPES.map(type => ({
    ...P.types[type],
    type
  }));
}

export function randomPowerup(excluded = []) {
  const available = POWERUP_TYPES.filter(
    type => !excluded.includes(type)
  );

  if (!available.length) {
    return null;
  }

  return available[
    Math.floor(Math.random() * available.length)
  ];
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

// ==========================================
// PLAYER MODIFIERS
// ==========================================

export function resetPowerupModifiers(player) {
  if (!player) return;

  player.radius =
    player.baseRadius ?? CONFIG.player.radius;

  player.mass =
    player.baseMass ?? CONFIG.player.mass;

  player.cooldownMultiplier = 1;
  player.accelerationMultiplier = 1;
  player.speedMultiplier = 1;

  player.projectileBounces =
    CONFIG.projectile.maxBounces;

  player.shieldHits = 0;
}

export function clearActivePowerup(
  world,
  player,
  reason = "expired"
) {
  if (!player) return false;

  const previous = player.activePowerup;

  player.activePowerup = null;
  player.powerupTime = 0;

  resetPowerupModifiers(player);

  if (previous && world) {
    emitEvent(world, "powerupEnded", {
      playerId: player.id,
      powerup: previous,
      reason,
      x: player.x,
      y: player.y
    });
  }

  return Boolean(previous);
}

export function clearPlayerPowerups(
  world,
  player,
  reason = "reset"
) {
  if (!player) return;

  player.powerup = null;

  clearActivePowerup(
    world,
    player,
    reason
  );
}

// ==========================================
// ACTIVATION VALIDATION
// ==========================================

export function canActivatePowerup(player) {
  return Boolean(
    player?.alive &&
    player.powerup &&
    !player.activePowerup &&
    getPowerupDefinition(player.powerup)
  );
}

function canExpandPlayer(
  world,
  player,
  radius
) {
  if (
    !isSafePosition(
      world.arena,
      player.x,
      player.y,
      radius
    )
  ) {
    return false;
  }

  for (const other of world.players) {
    if (
      !other.alive ||
      other.id === player.id
    ) {
      continue;
    }

    if (
      distance(player, other) <
      radius + other.radius
    ) {
      return false;
    }
  }

  return true;
}

// ==========================================
// POWER-UP ACTIVATION
// ==========================================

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

  if (!definition) return false;

  if (type === "giant") {
    const radius =
      player.baseRadius *
      (definition.radiusMultiplier ?? 1.6);

    if (
      !canExpandPlayer(
        world,
        player,
        radius
      )
    ) {
      emitEvent(world, "powerupBlocked", {
        playerId: player.id,
        powerup: type,
        reason: "insufficientSpace",
        x: player.x,
        y: player.y
      });

      return false;
    }
  }

  resetPowerupModifiers(player);

  player.powerup = null;

  emitEvent(world, "powerupActivated", {
    playerId: player.id,
    powerup: type,
    x: player.x,
    y: player.y
  });

  // Single-use radial blast.

  if (type === "blast") {
    applyRadialBlast(
      world,
      player,
      definition.radius ?? 100,
      definition.strength ?? 380
    );

    return true;
  }

  // Temporary abilities.

  player.activePowerup = type;

  player.powerupTime =
    definition.duration ??
    P.defaultDuration ??
    6;

  switch (type) {

    case "multishot":
      // Projectile count and spread are
      // handled directly by physics.js.
      break;

    case "heavyweight":
      player.mass =
        player.baseMass *
        (definition.massMultiplier ?? 2);

      break;

    case "ricochet":
      player.projectileBounces =
        definition.maxBounces ?? 6;

      break;

    case "shield":
      player.shieldHits =
        definition.absorbedHits ?? 1;

      break;

    case "turbo":
      player.accelerationMultiplier =
        definition.accelerationMultiplier ??
        1.4;

      player.speedMultiplier =
        definition.speedMultiplier ??
        1.25;

      player.cooldownMultiplier =
        definition.cooldownMultiplier ??
        1;

      player.fireCooldown *=
        player.cooldownMultiplier;

      break;

    case "giant":
      player.radius =
        player.baseRadius *
        (definition.radiusMultiplier ?? 1.6);

      player.mass =
        player.baseMass *
        (definition.massMultiplier ?? 1.5);

      break;

    default:
      clearActivePowerup(
        world,
        player,
        "unsupported"
      );

      player.powerup = type;

      return false;
  }

  return true;
}

// ==========================================
// ACTIVE POWER-UP TIMERS
// ==========================================

export function updatePlayerPowerup(
  world,
  player,
  dt
) {
  if (!player) return;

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

  player.powerupTime = Math.max(
    0,
    player.powerupTime - dt
  );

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

  if (player.powerupTime <= 0) {
    clearActivePowerup(
      world,
      player,
      "expired"
    );
  }
}

// ==========================================
// INTERFACE STATUS
// ==========================================

export function getPowerupStatus(player) {
  const empty = {
    state: "empty",
    type: null,
    name: "POWER-UP",
    symbol: null,
    color: null,
    remaining: 0,
    progress: 0,
    canActivate: false
  };

  if (!player?.alive) {
    return empty;
  }

  if (player.activePowerup) {
    const definition =
      getPowerupDefinition(
        player.activePowerup
      );

    if (!definition) return empty;

    const duration =
      definition.duration ??
      P.defaultDuration ??
      6;

    return {
      state: "active",

      type: player.activePowerup,

      name: definition.name,
      symbol: definition.symbol,
      color: definition.color,

      remaining: Math.max(
        0,
        player.powerupTime
      ),

      progress: clamp(
        player.powerupTime /
        Math.max(0.01, duration),
        0,
        1
      ),

      canActivate: false
    };
  }

  if (player.powerup) {
    const definition =
      getPowerupDefinition(
        player.powerup
      );

    if (!definition) return empty;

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

  return empty;
}

// ==========================================
// POWER-UP MANAGER
// ==========================================

export class PowerupManager {

  constructor(options = {}) {
    this.enabled =
      options.enabled ??
      P.enabled ??
      true;

    this.totalRounds =
      options.totalRounds ??
      CONFIG.match.rounds;

    this.dropsPerMatch =
      options.dropsPerMatch ??
      P.dropsPerMatch ??
      1;

    this.dropsUsed = 0;

    this.schedule = [];
    this.pending = null;
    this.warning = null;

    this.roundNumber = 0;
    this.roundActive = false;

    this.destroyed = false;

    this.lastDroppedType = null;
  }

  // ========================================
  // MATCH SCHEDULING
  // ========================================

  resetMatch(
    totalRounds = CONFIG.match.rounds
  ) {
    this.totalRounds = Math.max(
      1,
      Math.floor(totalRounds)
    );

    this.dropsUsed = 0;

    this.schedule = [];
    this.pending = null;
    this.warning = null;

    this.roundNumber = 0;
    this.roundActive = false;

    if (!this.enabled) return;

    const count = clamp(
      Math.floor(this.dropsPerMatch),
      0,
      this.totalRounds
    );

    const availableRounds =
      Array.from(
        { length: this.totalRounds },
        (_, index) => index + 1
      );

    for (let i = 0; i < count; i++) {
      const index = Math.floor(
        Math.random() *
        availableRounds.length
      );

      const round =
        availableRounds.splice(index, 1)[0];

      const minimum =
        P.minimumDropTime ?? 8;

      const maximum = Math.max(
        minimum,
        P.maximumDropTime ?? 18
      );

      this.schedule.push({
        round,

        dropTime: randomBetween(
          minimum,
          maximum
        ),

        completed: false
      });
    }

    this.schedule.sort(
      (a, b) => a.round - b.round
    );
  }

  // ========================================
  // ROUND INITIALIZATION
  // ========================================

  startRound(world, roundNumber) {
    if (
      this.destroyed ||
      !world
    ) {
      return;
    }

    this.roundNumber = roundNumber;
    this.roundActive = true;

    this.pending = null;
    this.warning = null;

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
      this.dropsUsed >= this.dropsPerMatch
    ) {
      return;
    }

    // An undelivered drop carries forward
    // when a previous round ends too early.

    const item = this.schedule.find(
      entry =>
        !entry.completed &&
        entry.round <= roundNumber
    );

    if (!item) return;

    const deferred =
      item.round < roundNumber;

    const finalRound =
      roundNumber === this.totalRounds;

    let dropTime = item.dropTime;

    const warningDuration =
      P.warningDuration ?? 3;

    if (deferred || finalRound) {
      dropTime = Math.min(
        dropTime,
        warningDuration + 4
      );
    }

    const excluded =
      this.lastDroppedType &&
      POWERUP_TYPES.length > 1
        ? [this.lastDroppedType]
        : [];

    const type =
      randomPowerup(excluded);

    if (!type) return;

    this.pending = {
      scheduleItem: item,

      type,

      dropTime: Math.max(
        warningDuration + 0.5,
        dropTime
      ),

      position: null,
      warningStarted: false
    };
  }

  // ========================================
  // LANDING POSITION VALIDATION
  // ========================================

  isValidLandingPosition(
    world,
    position
  ) {
    if (!position) return false;

    const radius =
      P.capsuleWidth / 2;

    if (
      !isSafePosition(
        world.arena,
        position.x,
        position.y,
        radius + 4
      )
    ) {
      return false;
    }

    if (world.arena.tiles?.length) {
      for (const tile of world.arena.tiles) {
        if (
          !tile.warning &&
          !tile.collapsed
        ) {
          continue;
        }

        const overlaps =
          position.x + radius >= tile.x &&
          position.x - radius <=
            tile.x + tile.width &&
          position.y + radius >= tile.y &&
          position.y - radius <=
            tile.y + tile.height;

        if (overlaps) {
          return false;
        }
      }
    }

    return true;
  }

  // ========================================
  // FAIR DROP POSITION SELECTION
  // ========================================

  chooseLandingPosition(world) {
    const arena = world.arena;

    const candidates = [
      ...(arena.powerupPoints ?? [])
    ];

    const center =
      arena.safeZoneCenter ?? {
        x: CONFIG.world.centerX,
        y: CONFIG.world.centerY
      };

    const scale = arena.scale ?? 1;

    // Additional candidate positions
    // support irregular and shrinking arenas.

    for (const radius of [0, 45, 90, 135]) {
      const count = radius === 0 ? 1 : 8;

      for (let i = 0; i < count; i++) {
        const angle =
          i / count * Math.PI * 2;

        candidates.push({
          x:
            center.x +
            Math.cos(angle) *
            radius *
            scale,

          y:
            center.y +
            Math.sin(angle) *
            radius *
            scale
        });
      }
    }

    const survivors =
      world.players.filter(
        player => player.alive
      );

    let best = null;
    let bestScore = -Infinity;

    for (const position of candidates) {
      if (
        !this.isValidLandingPosition(
          world,
          position
        )
      ) {
        continue;
      }

      const distances =
        survivors.map(
          player =>
            distance(player, position)
        );

      if (!distances.length) continue;

      const nearest =
        Math.min(...distances);

      const farthest =
        Math.max(...distances);

      const average =
        distances.reduce(
          (sum, value) => sum + value,
          0
        ) / distances.length;

      // Prefer contested positions rather
      // than dropping directly on a player.

      let score =
        -average * 0.25 -
        (farthest - nearest) * 0.65;

      if (nearest < 45) {
        score -= (45 - nearest) * 4;
      }

      if (nearest > 75) {
        score += 15;
      }

      score += randomBetween(-12, 12);

      if (score > bestScore) {
        bestScore = score;

        best = {
          x: position.x,
          y: position.y
        };
      }
    }

    return best;
  }

  // ========================================
  // INCOMING DROP WARNING
  // ========================================

  beginWarning(world) {
    if (!this.pending) {
      return false;
    }

    const position =
      this.chooseLandingPosition(world);

    if (!position) {
      this.pending.dropTime =
        world.time +
        (P.warningDuration ?? 3) +
        1;

      return false;
    }

    this.pending.position = position;
    this.pending.warningStarted = true;

    this.pending.dropTime = Math.max(
      this.pending.dropTime,
      world.time +
      (P.warningDuration ?? 3)
    );

    this.warning = {
      position: { ...position },

      type: this.pending.type,

      remaining: Math.max(
        0,
        this.pending.dropTime - world.time
      )
    };

    emitEvent(world, "powerupIncoming", {
      powerup: this.pending.type,

      x: position.x,
      y: position.y,

      remaining: this.warning.remaining
    });

    return true;
  }

  // ========================================
  // WARNING RELOCATION
  // ========================================

  relocateWarning(world) {
    if (!this.pending) return;

    this.warning = null;

    this.pending.position = null;
    this.pending.warningStarted = false;

    this.pending.dropTime =
      world.time +
      (P.warningDuration ?? 3) +
      0.25;

    this.beginWarning(world);
  }

  // ========================================
  // CAPSULE RELEASE
  // ========================================

  releaseCapsule(world) {
    if (
      !this.pending ||
      world.capsule?.alive ||
      this.dropsUsed >= this.dropsPerMatch
    ) {
      return false;
    }

    const position =
      this.pending.position;

    if (
      !this.isValidLandingPosition(
        world,
        position
      )
    ) {
      this.relocateWarning(world);

      return false;
    }

    const type = this.pending.type;

    world.capsule = createCapsule(
      type,
      position
    );

    this.pending.scheduleItem.completed =
      true;

    this.dropsUsed++;

    this.lastDroppedType = type;

    this.pending = null;
    this.warning = null;

    emitEvent(world, "powerupDropped", {
      powerup: type,

      x: position.x,
      y: position.y
    });

    return true;
  }

  // ========================================
  // CONTINUOUS UPDATE
  // ========================================

  update(world, dt) {
    if (
      this.destroyed ||
      !this.roundActive ||
      !world ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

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

    if (world.arena.fullyCollapsed) {
      this.warning = null;

      return;
    }

    const warningDuration =
      P.warningDuration ?? 3;

    const remaining =
      this.pending.dropTime - world.time;

    if (
      !this.pending.warningStarted &&
      remaining <= warningDuration
    ) {
      this.beginWarning(world);
    }

    if (!this.warning) return;

    if (
      !this.isValidLandingPosition(
        world,
        this.warning.position
      )
    ) {
      this.relocateWarning(world);

      return;
    }

    this.warning.remaining = Math.max(
      0,
      this.pending.dropTime - world.time
    );

    if (
      world.time >= this.pending.dropTime
    ) {
      this.releaseCapsule(world);
    }
  }

  // ========================================
  // WARNING STATE
  // ========================================

  getWarning() {
    if (!this.warning) return null;

    return {
      ...this.warning,

      position: {
        ...this.warning.position
      }
    };
  }

  // ========================================
  // ROUND CLEANUP
  // ========================================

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

  // ========================================
  // DIAGNOSTICS
  // ========================================

  getState() {
    return {
      enabled: this.enabled,

      totalRounds: this.totalRounds,

      dropsPerMatch: this.dropsPerMatch,
      dropsUsed: this.dropsUsed,

      dropsRemaining: Math.max(
        0,
        this.dropsPerMatch - this.dropsUsed
      ),

      roundNumber: this.roundNumber,
      roundActive: this.roundActive,

      schedule: this.schedule.map(
        item => ({ ...item })
      ),

      pending: this.pending
        ? {
            type: this.pending.type,

            dropTime:
              this.pending.dropTime,

            position:
              this.pending.position
                ? { ...this.pending.position }
                : null,

            warningStarted:
              this.pending.warningStarted
          }
        : null,

      warning: this.getWarning()
    };
  }

  // ========================================
  // CLEANUP
  // ========================================

  destroy() {
    this.destroyed = true;

    this.roundActive = false;

    this.schedule = [];
    this.pending = null;
    this.warning = null;
  }
}

// ==========================================
// FACTORY
// ==========================================

export function createPowerupManager(
  options = {}
) {
  return new PowerupManager(options);
}
