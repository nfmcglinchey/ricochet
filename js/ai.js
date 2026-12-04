/**
 * RICOCHET
 * Computer-Controlled Opponents
 * Version: 0.0.1
 *
 * Predictive movement, edge avoidance,
 * tactical combat and power-up competition.
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  distance,
  rotateVector,
  launchPlayer,
  fireProjectile
} from "./physics.js";

import {
  isOnPlatform,
  distanceToEdge,
  closestPointOnSegment
} from "./arenas.js";

const A = CONFIG.ai;
const P = CONFIG.player;
const B = CONFIG.projectile;

// --------------------------------------------------
// Opponent personalities
// --------------------------------------------------

export const PERSONALITIES = {

  aggressive: {
    aggression: 1.25,
    caution: 0.85,
    shooting: 0.9,
    powerupInterest: 0.85
  },

  tactical: {
    aggression: 0.9,
    caution: 1.2,
    shooting: 1.3,
    powerupInterest: 1
  },

  opportunistic: {
    aggression: 1,
    caution: 1,
    shooting: 1,
    powerupInterest: 1.4
  }
};

const PERSONALITY_ORDER = [
  "aggressive",
  "tactical",
  "opportunistic"
];

// --------------------------------------------------
// Navigation utilities
// --------------------------------------------------

function clearance(arena, x, y) {

  if (!isOnPlatform(arena, x, y)) {
    return -1;
  }

  return distanceToEdge(arena, x, y);
}

function barrierClearance(arena, x, y) {

  let minimum = Infinity;

  for (const wall of arena.barriers || []) {

    const point = closestPointOnSegment(
      x,
      y,
      wall.x1,
      wall.y1,
      wall.x2,
      wall.y2
    );

    const gap =
      Math.hypot(
        x - point.x,
        y - point.y
      ) - wall.thickness / 2;

    minimum = Math.min(minimum, gap);
  }

  return minimum;
}

function pathIsClear(
  arena,
  start,
  end,
  radius = 0,
  requirePlatform = true
) {

  const length = distance(start, end);

  const steps = Math.max(
    1,
    Math.ceil(length / 8)
  );

  for (let i = 1; i <= steps; i++) {

    const t = i / steps;

    const x =
      start.x + (end.x - start.x) * t;

    const y =
      start.y + (end.y - start.y) * t;

    if (
      requirePlatform &&
      clearance(arena, x, y) < radius
    ) {
      return false;
    }

    if (
      barrierClearance(arena, x, y) < radius
    ) {
      return false;
    }
  }

  return true;
}

// --------------------------------------------------
// Momentum prediction
// --------------------------------------------------

function predictMotion(
  arena,
  player,
  impulseX = 0,
  impulseY = 0,
  horizon = 0.8
) {

  const mass = Math.max(
    player.mass,
    0.001
  );

  let vx =
    player.vx + impulseX / mass;

  let vy =
    player.vy + impulseY / mass;

  const speed = Math.hypot(vx, vy);

  if (speed > P.maxSpeed) {

    vx *= P.maxSpeed / speed;
    vy *= P.maxSpeed / speed;
  }

  let x = player.x;
  let y = player.y;

  let minimumClearance =
    clearance(arena, x, y);

  let safe = true;
  let blocked = false;

  const friction =
    P.friction *
    (arena.frictionMultiplier ?? 1);

  const steps = Math.max(
    1,
    Math.ceil(horizon / 0.025)
  );

  const dt = horizon / steps;

  for (let i = 0; i < steps; i++) {

    const drag = Math.exp(-friction * dt);

    vx *= drag;
    vy *= drag;

    const nextX = x + vx * dt;
    const nextY = y + vy * dt;

    const edge =
      clearance(arena, nextX, nextY);

    minimumClearance = Math.min(
      minimumClearance,
      edge
    );

    if (edge < 0) {

      safe = false;

      x = nextX;
      y = nextY;

      break;
    }

    if (
      barrierClearance(
        arena,
        nextX,
        nextY
      ) < player.radius
    ) {

      blocked = true;
      break;
    }

    x = nextX;
    y = nextY;
  }

  return {
    x,
    y,
    vx,
    vy,
    safe,
    blocked,
    minimumClearance,

    finalClearance:
      clearance(arena, x, y)
  };
}

// --------------------------------------------------
// Tactical target selection
// --------------------------------------------------

function selectTarget(
  world,
  player,
  personality
) {

  let bestTarget = null;
  let bestScore = -Infinity;

  for (const opponent of world.players) {

    if (
      !opponent.alive ||
      opponent.id === player.id
    ) {
      continue;
    }

    const gap = distance(
      player,
      opponent
    );

    const edge = clearance(
      world.arena,
      opponent.x,
      opponent.y
    );

    const vulnerability = clamp(
      1 - edge / 100,
      0,
      1
    );

    let score =
      100 -
      gap * 0.22 +
      vulnerability *
        65 *
        personality.aggression;

    if (opponent.protection > 0) {
      score -= 100;
    }

    if (opponent.shieldHits > 0) {
      score -= 30;
    }

    if (
      pathIsClear(
        world.arena,
        player,
        opponent,
        B.radius,
        false
      )
    ) {
      score += 15;
    }

    if (opponent.impulseCooldown > 0.4) {
      score += 12;
    }

    if (score > bestScore) {

      bestScore = score;
      bestTarget = opponent;
    }
  }

  return bestTarget;
}

// --------------------------------------------------
// Safer movement selection
// --------------------------------------------------

function chooseMovement(
  world,
  player,
  goal,
  difficulty,
  personality,
  emergency = false
) {

  if (player.impulseCooldown > 0) {
    return null;
  }

  const arena = world.arena;

  const desired = normalize(
    goal.x - player.x,
    goal.y - player.y
  );

  const baseAngle = Math.atan2(
    desired.y,
    desired.x
  );

  const aimOffset = emergency
    ? 0
    : (Math.random() * 2 - 1) *
      difficulty.aimError;

  const strengths = [
    0.25,
    0.5,
    0.75,
    1
  ];

  let best = null;
  let bestScore = -Infinity;

  const currentDistance =
    distance(player, goal);

  const horizon = Math.max(
    0.8,
    P.impulseCooldown *
      player.cooldownMultiplier
  );

  const coast = predictMotion(
    arena,
    player,
    0,
    0,
    horizon
  );

  for (let i = 0; i < 16; i++) {

    const angle =
      baseAngle +
      aimOffset +
      i * Math.PI / 8;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    for (const candidate of strengths) {

      const strength = clamp(
        candidate *
          difficulty.impulseMultiplier,
        P.minimumImpulse,
        1
      );

      const impulse =
        P.impulseStrength * strength;

      const prediction = predictMotion(
        arena,
        player,
        dx * impulse,
        dy * impulse,
        horizon
      );

      if (!prediction.safe) {
        continue;
      }

      const progress =
        currentDistance -
        distance(prediction, goal);

      const safety = Math.min(
        prediction.finalClearance,
        A.edgeAvoidanceDistance
      );

      let score =
        progress +
        safety *
          personality.caution *
          (emergency ? 3 : 0.65);

      if (prediction.blocked) {
        score -= 80;
      }

      if (
        prediction.minimumClearance <
        player.radius
      ) {
        score -= 35;
      }

      score -= strength * 5;

      if (score > bestScore) {

        bestScore = score;

        best = {
          x: dx,
          y: dy,
          strength,
          prediction
        };
      }
    }
  }

  if (!best) return null;

  if (!emergency && coast.safe) {

    const improvement =
      distance(coast, goal) -
      distance(best.prediction, goal);

    if (
      improvement < 8 &&
      coast.finalClearance >
        A.edgeAvoidanceDistance
    ) {
      return null;
    }
  }

  return best;
}

// --------------------------------------------------
// Find a recovery destination
// --------------------------------------------------

function findSafePosition(
  arena,
  player
) {

  let best = {
    x: player.x,
    y: player.y
  };

  let bestScore = -Infinity;

  const distances = [
    40,
    80,
    120,
    160
  ];

  for (const radius of distances) {

    for (let i = 0; i < 16; i++) {

      const angle =
        i * Math.PI / 8;

      const x =
        player.x +
        Math.cos(angle) * radius;

      const y =
        player.y +
        Math.sin(angle) * radius;

      const edge =
        clearance(arena, x, y);

      if (edge < player.radius) {
        continue;
      }

      if (
        barrierClearance(arena, x, y) <
        player.radius + 4
      ) {
        continue;
      }

      if (
        !pathIsClear(
          arena,
          player,
          { x, y },
          0
        )
      ) {
        continue;
      }

      const score =
        Math.min(edge, 100) -
        radius * 0.18;

      if (score > bestScore) {

        bestScore = score;
        best = { x, y };
      }
    }
  }

  return best;
}

// --------------------------------------------------
// Projectile aiming
// --------------------------------------------------

function calculateShot(
  player,
  target,
  difficulty
) {

  const dx = target.x - player.x;
  const dy = target.y - player.y;

  // Account for inherited projectile velocity.

  const vx = target.vx - player.vx;
  const vy = target.vy - player.vy;

  const a =
    vx * vx +
    vy * vy -
    B.speed * B.speed;

  const b =
    2 * (dx * vx + dy * vy);

  const c = dx * dx + dy * dy;

  let time =
    Math.sqrt(c) / B.speed;

  if (Math.abs(a) > 0.000001) {

    const discriminant =
      b * b - 4 * a * c;

    if (discriminant >= 0) {

      const root =
        Math.sqrt(discriminant);

      const times = [
        (-b - root) / (2 * a),
        (-b + root) / (2 * a)
      ].filter(t => t > 0);

      if (times.length) {
        time = Math.min(...times);
      }
    }
  }

  time = clamp(time, 0, 0.6);

  const direction = normalize(
    dx + vx * time,
    dy + vy * time
  );

  const error =
    (Math.random() * 2 - 1) *
    difficulty.aimError;

  return rotateVector(
    direction.x,
    direction.y,
    error
  );
}

// --------------------------------------------------
// Safe projectile firing
// --------------------------------------------------

function attemptShot(
  world,
  player,
  target,
  difficulty
) {

  if (
    player.fireCooldown > 0 ||
    player.ammo < 1 ||
    !target ||
    target.protection > 0
  ) {
    return false;
  }

  if (
    distance(player, target) >
    A.projectileAttackDistance
  ) {
    return false;
  }

  const direction = calculateShot(
    player,
    target,
    difficulty
  );

  const recoil = predictMotion(
    world.arena,
    player,
    -direction.x * B.recoilStrength,
    -direction.y * B.recoilStrength
  );

  if (!recoil.safe || recoil.blocked) {
    return false;
  }

  const gap = distance(player, target);

  const projectileDirection = normalize(
    direction.x * B.speed + player.vx,
    direction.y * B.speed + player.vy
  );

  const endpoint = {

    x:
      player.x +
      projectileDirection.x * gap,

    y:
      player.y +
      projectileDirection.y * gap
  };

  if (
    !pathIsClear(
      world.arena,
      player,
      endpoint,
      B.radius,
      false
    )
  ) {
    return false;
  }

  return fireProjectile(
    world,
    player,
    direction.x,
    direction.y
  );
}

// --------------------------------------------------
// Attack positioning
// --------------------------------------------------

function attackPosition(
  world,
  player,
  target
) {

  const arena = world.arena;

  const direction = normalize(
    target.x - player.x,
    target.y - player.y
  );

  // Search for a position behind the target
  // relative to a nearby exposed edge.

  let outward = direction;
  let lowestClearance = Infinity;

  for (let i = 0; i < 8; i++) {

    const angle = i * Math.PI / 4;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    const edge = clearance(
      arena,
      target.x + dx * 45,
      target.y + dy * 45
    );

    if (edge < lowestClearance) {

      lowestClearance = edge;
      outward = { x: dx, y: dy };
    }
  }

  const gap = distance(player, target);

  // Commit to contact when already aligned.

  const alignment =
    direction.x * outward.x +
    direction.y * outward.y;

  if (
    gap < A.preferredAttackDistance &&
    alignment > 0.35
  ) {

    return {
      x: target.x + target.vx * 0.15,
      y: target.y + target.vy * 0.15
    };
  }

  const flank = {

    x: target.x - outward.x * 45,
    y: target.y - outward.y * 45
  };

  if (
    clearance(arena, flank.x, flank.y) >
      player.radius &&
    barrierClearance(
      arena,
      flank.x,
      flank.y
    ) > player.radius
  ) {
    return flank;
  }

  return {
    x: target.x,
    y: target.y
  };
}

// --------------------------------------------------
// Individual opponent controller
// --------------------------------------------------

export class AIController {

  constructor(
    playerId,
    difficulty = A.defaultDifficulty,
    personality = "tactical"
  ) {

    this.playerId = playerId;

    this.setDifficulty(difficulty);

    this.personality =
      PERSONALITIES[personality] ??
      PERSONALITIES.tactical;

    this.personalityName = personality;

    this.reactionTimer =
      Math.random() *
      this.difficulty.reactionInterval;

    this.targetId = null;
    this.goal = null;
    this.state = "position";
  }

  setDifficulty(difficulty) {

    this.difficultyName =
      A.difficulties[difficulty]
        ? difficulty
        : A.defaultDifficulty;

    this.difficulty =
      A.difficulties[this.difficultyName];
  }

  reset() {

    this.reactionTimer =
      Math.random() *
      this.difficulty.reactionInterval;

    this.targetId = null;
    this.goal = null;
    this.state = "position";
  }

  update(
    world,
    dt,
    activatePowerup = null
  ) {

    if (
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    const player = world.players.find(
      p => p.id === this.playerId
    );

    if (
      !player ||
      !player.alive ||
      player.human
    ) {
      return;
    }

    this.reactionTimer -= dt;

    if (this.reactionTimer > 0) {
      return;
    }

    this.reactionTimer =
      this.difficulty.reactionInterval *
      (0.85 + Math.random() * 0.3);

    this.think(
      world,
      player,
      activatePowerup
    );
  }

  think(
    world,
    player,
    activatePowerup
  ) {

    const arena = world.arena;
    const D = this.difficulty;
    const personality = this.personality;

    const coast = predictMotion(
      arena,
      player,
      0,
      0,
      Math.max(
        0.8,
        player.impulseCooldown + 0.15
      )
    );

    const currentClearance = clearance(
      arena,
      player.x,
      player.y
    );

    const danger =
      !coast.safe ||
      coast.minimumClearance <
        player.radius ||
      currentClearance <
        A.edgeAvoidanceDistance *
        personality.caution * 0.5;

    // Survival takes priority over attacking.

    if (danger) {

      this.state = "recover";

      this.goal = findSafePosition(
        arena,
        player
      );

      const move = chooseMovement(
        world,
        player,
        this.goal,
        D,
        personality,
        true
      );

      if (move) {

        launchPlayer(
          world,
          player,
          move.x,
          move.y,
          move.strength
        );

        return;
      }

      // Emergency recoil recovery.

      if (
        player.ammo > 0 &&
        player.fireCooldown <= 0
      ) {

        const direction = normalize(
          this.goal.x - player.x,
          this.goal.y - player.y
        );

        const recoil = predictMotion(
          arena,
          player,
          direction.x * B.recoilStrength,
          direction.y * B.recoilStrength
        );

        if (
          recoil.safe &&
          !recoil.blocked &&
          (
            !coast.safe ||
            recoil.finalClearance >
              coast.finalClearance + 8
          )
        ) {

          fireProjectile(
            world,
            player,
            -direction.x,
            -direction.y
          );
        }
      }

      return;
    }

    const target = selectTarget(
      world,
      player,
      personality
    );

    this.targetId =
      target ? target.id : null;

    // Use collected power-ups intelligently.

    if (
      player.powerup &&
      !player.activePowerup &&
      typeof activatePowerup === "function"
    ) {

      const power = player.powerup;

      const nearby = world.players.some(
        opponent =>
          opponent.alive &&
          opponent.id !== player.id &&
          distance(player, opponent) <
            CONFIG.powerups.types.blast.radius
      );

      if (
        (power === "blast" && nearby) ||
        (
          power !== "blast" &&
          (
            target ||
            currentClearance < 65
          )
        )
      ) {

        activatePowerup(world, player);
      }
    }

    // Contest the occasional capsule.

    const capsule = world.capsule;

    if (
      capsule &&
      capsule.alive &&
      !player.powerup &&
      !player.activePowerup &&
      distance(player, capsule) <
        220 * personality.powerupInterest &&
      clearance(
        arena,
        capsule.x,
        capsule.y
      ) > player.radius
    ) {

      this.state = "contest";

      this.goal = {
        x: capsule.x,
        y: capsule.y
      };

      const move = chooseMovement(
        world,
        player,
        this.goal,
        D,
        personality
      );

      if (move) {

        launchPlayer(
          world,
          player,
          move.x,
          move.y,
          move.strength
        );

        return;
      }
    }

    if (!target) return;

    const aggression = clamp(
      D.aggression *
        personality.aggression,
      0,
      1
    );

    const targetDistance =
      distance(player, target);

    // Prefer shooting at exposed opponents.

    const targetEdge = clearance(
      arena,
      target.x,
      target.y
    );

    const shotChance = clamp(
      aggression *
        personality.shooting *
        (targetEdge < 60 ? 1.3 : 0.8),
      0,
      0.95
    );

    if (
      targetDistance <
        A.projectileAttackDistance &&
      Math.random() < shotChance
    ) {

      if (
        attemptShot(
          world,
          player,
          target,
          D
        )
      ) {

        this.state = "fire";
        return;
      }
    }

    // Move into a useful attacking position.

    this.state = "attack";

    this.goal = attackPosition(
      world,
      player,
      target
    );

    const move = chooseMovement(
      world,
      player,
      this.goal,
      D,
      personality
    );

    if (move) {

      launchPlayer(
        world,
        player,
        move.x,
        move.y,
        move.strength
      );

      return;
    }

    // Avoid remaining idle when ammunition
    // is available and movement is recharging.

    if (
      player.ammo > 1 &&
      targetDistance <
        A.projectileAttackDistance &&
      Math.random() < aggression * 0.5
    ) {

      attemptShot(
        world,
        player,
        target,
        D
      );
    }
  }

  getDebugState() {

    return {
      playerId: this.playerId,
      personality: this.personalityName,
      difficulty: this.difficultyName,
      state: this.state,
      targetId: this.targetId,
      goal: this.goal
        ? { ...this.goal }
        : null
    };
  }
}

// --------------------------------------------------
// Opponent management
// --------------------------------------------------

export class AIManager {

  constructor(
    difficulty = A.defaultDifficulty
  ) {

    this.difficulty = difficulty;
    this.controllers = [];
  }

  initialize(players) {

    this.controllers = players
      .filter(player => !player.human)
      .map((player, index) => {

        const personality =
          PERSONALITY_ORDER[
            index %
            PERSONALITY_ORDER.length
          ];

        return new AIController(
          player.id,
          this.difficulty,
          personality
        );
      });
  }

  update(
    world,
    dt,
    activatePowerup = null
  ) {

    if (!world || !world.arena) {
      return;
    }

    for (const controller of this.controllers) {

      controller.update(
        world,
        dt,
        activatePowerup
      );
    }
  }

  setDifficulty(difficulty) {

    if (!A.difficulties[difficulty]) {
      return false;
    }

    this.difficulty = difficulty;

    for (const controller of this.controllers) {

      controller.setDifficulty(
        difficulty
      );
    }

    return true;
  }

  reset() {

    for (const controller of this.controllers) {
      controller.reset();
    }
  }

  getDebugState() {

    return this.controllers.map(
      controller =>
        controller.getDebugState()
    );
  }

  destroy() {
    this.controllers = [];
  }
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createAI(
  players = [],
  difficulty = A.defaultDifficulty
) {

  const manager =
    new AIManager(difficulty);

  manager.initialize(players);

  return manager;
}
