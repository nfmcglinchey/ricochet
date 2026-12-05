/**
 * RICOCHET
 * Adaptive Computer Opponents
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  distance,
  rotateVector,
  setMovementInput,
  clearMovementInput,
  setPlayerFacing,
  fireProjectile
} from "./physics.js";

import {
  isOnPlatform,
  distanceToEdge,
  closestPointOnSegment
} from "./arenas.js";

const A = CONFIG.ai;
const M = CONFIG.movement;
const B = CONFIG.projectile;
const P = CONFIG.powerups;

const TAU = Math.PI * 2;
const EPSILON = 0.000001;

// ==========================================
// OPPONENT PERSONALITIES
// ==========================================

export const PERSONALITIES = {
  aggressive: {
    aggression: 1.35,
    caution: 0.85,
    shooting: 1.15,
    powerupInterest: 0.85,
    bankShotInterest: 0.75,
    preferredDistance: 0.75
  },

  tactical: {
    aggression: 1.0,
    caution: 1.25,
    shooting: 1.25,
    powerupInterest: 1.0,
    bankShotInterest: 1.4,
    preferredDistance: 1.2
  },

  opportunistic: {
    aggression: 1.1,
    caution: 1.1,
    shooting: 1.0,
    powerupInterest: 1.5,
    bankShotInterest: 1.0,
    preferredDistance: 1.0
  }
};

const PERSONALITY_ORDER = [
  "aggressive",
  "tactical",
  "opportunistic"
];

const DIFFICULTY_DEFAULTS = {
  easy: {
    reactionInterval: 0.65,
    aimError: 0.22,
    aggression: 0.55,
    movementStrength: 0.78,
    dodgeProbability: 0.4,
    bankShotProbability: 0.15
  },

  normal: {
    reactionInterval: 0.32,
    aimError: 0.09,
    aggression: 0.8,
    movementStrength: 0.94,
    dodgeProbability: 0.75,
    bankShotProbability: 0.55
  },

  hard: {
    reactionInterval: 0.16,
    aimError: 0.035,
    aggression: 1.0,
    movementStrength: 1.0,
    dodgeProbability: 0.95,
    bankShotProbability: 0.85
  }
};

// ==========================================
// GENERAL UTILITIES
// ==========================================

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function length(x, y) {
  return Math.hypot(x, y);
}

function getDifficulty(name) {
  const valid = DIFFICULTY_DEFAULTS[name]
    ? name
    : "normal";

  return {
    ...DIFFICULTY_DEFAULTS[valid],
    ...(A.difficulties?.[valid] ?? {})
  };
}

function getPlayer(world, id) {
  return world.players.find(
    player => player.id === id
  );
}

function getOpponents(world, player) {
  return world.players.filter(
    other =>
      other.alive &&
      other.id !== player.id
  );
}

function clearance(arena, x, y) {
  if (!isOnPlatform(arena, x, y)) {
    return -1;
  }

  return distanceToEdge(arena, x, y);
}

function barrierClearance(arena, x, y) {
  let minimum = Infinity;

  for (const wall of arena.barriers) {
    const closest = closestPointOnSegment(
      x,
      y,
      wall.x1,
      wall.y1,
      wall.x2,
      wall.y2
    );

    minimum = Math.min(
      minimum,

      Math.hypot(
        x - closest.x,
        y - closest.y
      ) - wall.thickness / 2
    );
  }

  return minimum;
}

function positionIsSafe(
  arena,
  x,
  y,
  radius = 0
) {
  return (
    isOnPlatform(arena, x, y) &&
    clearance(arena, x, y) >= radius &&
    barrierClearance(arena, x, y) >= radius
  );
}

// ==========================================
// LINE OF SIGHT
// ==========================================

function pathIsClear(
  arena,
  start,
  end,
  radius = 0,
  ignoredWall = null,
  requirePlatform = true
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  const total = Math.hypot(dx, dy);

  const steps = Math.max(
    1,
    Math.ceil(total / 5)
  );

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    const x = start.x + dx * t;
    const y = start.y + dy * t;

    if (
      requirePlatform &&
      !isOnPlatform(arena, x, y)
    ) {
      return false;
    }

    for (const wall of arena.barriers) {
      if (wall === ignoredWall) {
        continue;
      }

      const closest = closestPointOnSegment(
        x,
        y,
        wall.x1,
        wall.y1,
        wall.x2,
        wall.y2
      );

      if (
        Math.hypot(
          x - closest.x,
          y - closest.y
        ) <
        radius + wall.thickness / 2
      ) {
        return false;
      }
    }
  }

  return true;
}

// ==========================================
// MOVEMENT PREDICTION
// ==========================================

function predictMotion(
  world,
  player,
  direction,
  strength,
  horizon = A.predictionHorizon ?? 0.45
) {
  let x = player.x;
  let y = player.y;

  let driveVX = player.driveVX ?? player.vx;
  let driveVY = player.driveVY ?? player.vy;

  let externalVX = player.externalVX ?? 0;
  let externalVY = player.externalVY ?? 0;

  const dt = 0.05;

  const steps = Math.max(
    1,
    Math.ceil(horizon / dt)
  );

  const active =
    strength >= M.minimumInput;

  let acceleration = M.acceleration;
  let maximumSpeed = M.maximumDriveSpeed;

  if (player.activePowerup === "turbo") {
    acceleration *=
      P.types.turbo.accelerationMultiplier ?? 1;

    maximumSpeed *=
      P.types.turbo.speedMultiplier ?? 1;
  }

  const friction = active
    ? M.activeFriction
    : M.coastFriction;

  const driveDamping =
    Math.exp(-friction * dt);

  const impactDamping =
    Math.exp(
      -M.impactFriction *
      (world.arena.frictionMultiplier ?? 1) *
      dt
    );

  const response = Math.pow(
    strength,
    M.responseExponent
  );

  let minimumClearance = Infinity;
  let blocked = false;

  for (let i = 0; i < steps; i++) {
    driveVX *= driveDamping;
    driveVY *= driveDamping;

    externalVX *= impactDamping;
    externalVY *= impactDamping;

    let effectiveAcceleration = acceleration;

    if (
      (player.impactRecovery ?? 0) >
      i * dt
    ) {
      effectiveAcceleration *=
        M.impactControlReduction;
    }

    if (active) {
      driveVX +=
        direction.x *
        effectiveAcceleration *
        response *
        dt;

      driveVY +=
        direction.y *
        effectiveAcceleration *
        response *
        dt;
    }

    const speed = Math.hypot(
      driveVX,
      driveVY
    );

    if (speed > maximumSpeed) {
      const ratio = maximumSpeed / speed;

      driveVX *= ratio;
      driveVY *= ratio;
    }

    const nextX =
      x + (driveVX + externalVX) * dt;

    const nextY =
      y + (driveVY + externalVY) * dt;

    if (
      !isOnPlatform(
        world.arena,
        nextX,
        nextY
      )
    ) {
      return {
        x: nextX,
        y: nextY,
        safe: false,
        blocked,
        minimumClearance: -1,
        finalClearance: -1
      };
    }

    if (
      barrierClearance(
        world.arena,
        nextX,
        nextY
      ) < player.radius
    ) {
      blocked = true;
      break;
    }

    x = nextX;
    y = nextY;

    minimumClearance = Math.min(
      minimumClearance,
      clearance(world.arena, x, y)
    );
  }

  const finalClearance =
    clearance(world.arena, x, y);

  return {
    x,
    y,

    vx: driveVX + externalVX,
    vy: driveVY + externalVY,

    safe: finalClearance >= 0,
    blocked,

    minimumClearance: Math.min(
      minimumClearance,
      finalClearance
    ),

    finalClearance
  };
}

// ==========================================
// COLLAPSING FLOOR AWARENESS
// ==========================================

function getTileRisk(arena, x, y) {
  if (!arena.tiles?.length) {
    return 0;
  }

  let risk = 0;

  for (const tile of arena.tiles) {
    if (
      x < tile.x ||
      x > tile.x + tile.width ||
      y < tile.y ||
      y > tile.y + tile.height
    ) {
      continue;
    }

    if (tile.collapsed) {
      return 1000;
    }

    if (tile.warning) {
      risk = Math.max(risk, 180);
    }
  }

  return risk;
}

function getDesiredClearance(world, player) {
  const normal =
    A.edgeAvoidanceDistance ?? 50;

  if (!world.arena.contracting) {
    return Math.max(
      player.radius + 8,
      normal
    );
  }

  const scale =
    world.arena.scale ?? 1;

  return Math.max(
    player.radius * 0.5,
    normal * scale
  );
}

// ==========================================
// PROJECTILE THREAT DETECTION
// ==========================================

function getProjectileThreat(
  world,
  player,
  projectile,
  horizon = 0.4
) {
  if (!projectile.alive) {
    return null;
  }

  if (
    projectile.ownerId === player.id &&
    !B.selfRicochetDamage
  ) {
    return null;
  }

  const dx = projectile.x - player.x;
  const dy = projectile.y - player.y;

  const vx =
    projectile.vx - player.vx;

  const vy =
    projectile.vy - player.vy;

  const speedSquared =
    vx * vx + vy * vy;

  if (speedSquared < EPSILON) {
    return null;
  }

  const time =
    -(dx * vx + dy * vy) /
    speedSquared;

  if (
    time < 0 ||
    time > horizon
  ) {
    return null;
  }

  const missDistance = Math.hypot(
    dx + vx * time,
    dy + vy * time
  );

  const dangerRadius =
    player.radius +
    projectile.radius +
    14;

  if (missDistance > dangerRadius) {
    return null;
  }

  return {
    projectile,
    time,
    missDistance,

    urgency:
      (1 - time / horizon) *
      (1 - missDistance / dangerRadius)
  };
}

function findIncomingThreat(world, player) {
  let best = null;

  for (const projectile of world.projectiles) {
    const threat = getProjectileThreat(
      world,
      player,
      projectile
    );

    if (
      threat &&
      (
        !best ||
        threat.urgency > best.urgency
      )
    ) {
      best = threat;
    }
  }

  return best;
}

function projectileRisk(world, player, prediction) {
  let risk = 0;

  const horizon =
    A.predictionHorizon ?? 0.45;

  for (const projectile of world.projectiles) {
    if (
      !projectile.alive ||
      (
        projectile.ownerId === player.id &&
        !B.selfRicochetDamage
      )
    ) {
      continue;
    }

    const dx = prediction.x - player.x;
    const dy = prediction.y - player.y;

    const relativeX =
      projectile.x - player.x;

    const relativeY =
      projectile.y - player.y;

    const relativeVX =
      projectile.vx - dx / horizon;

    const relativeVY =
      projectile.vy - dy / horizon;

    const speedSquared =
      relativeVX * relativeVX +
      relativeVY * relativeVY;

    if (speedSquared < EPSILON) {
      continue;
    }

    const time = clamp(
      -(
        relativeX * relativeVX +
        relativeY * relativeVY
      ) / speedSquared,

      0,
      horizon
    );

    const separation = Math.hypot(
      relativeX + relativeVX * time,
      relativeY + relativeVY * time
    );

    const safeDistance =
      player.radius +
      projectile.radius +
      18;

    if (separation < safeDistance) {
      risk +=
        100 *
        (1 - separation / safeDistance);
    }
  }

  return risk;
}

// ==========================================
// TARGET SELECTION
// ==========================================

function scoreTarget(
  world,
  player,
  target,
  personality
) {
  const separation =
    distance(player, target);

  let score =
    100 -
    separation * 0.14;

  score +=
    (target.instability ?? 0) *
    (A.targetInstabilityWeight ?? 0.35);

  const edgeDistance =
    clearance(
      world.arena,
      target.x,
      target.y
    );

  score +=
    Math.max(
      0,
      70 - edgeDistance
    ) * 0.7;

  if (
    CONFIG.antiCamping.enabled &&
    CONFIG.antiCamping.prioritizeStationaryTargets
  ) {
    const stationary =
      target.stationaryTime ?? 0;

    const warningTime =
      CONFIG.antiCamping.stationaryWarningTime;

    score +=
      Math.min(
        2,
        stationary /
        Math.max(0.1, warningTime)
      ) *
      CONFIG.antiCamping.stationaryTargetBonus;
  }

  if (
    pathIsClear(
      world.arena,
      player,
      target,
      B.radius
    )
  ) {
    score += 24;
  }

  if (target.protection > 0) {
    score -= 90;
  }

  if (target.shieldHits > 0) {
    score -= 25;
  }

  if (target.ammo === 0) {
    score += 12;
  }

  if (
    target.activePowerup === "heavyweight"
  ) {
    score -= 15;
  }

  return score * personality.aggression;
}

function selectTarget(
  world,
  player,
  personality,
  previousTargetId
) {
  let best = null;
  let bestScore = -Infinity;

  for (
    const target of getOpponents(world, player)
  ) {
    let score = scoreTarget(
      world,
      player,
      target,
      personality
    );

    // Prevent constant target switching.

    if (target.id === previousTargetId) {
      score += 12;
    }

    // A small amount of variation prevents
    // all opponents making identical choices.

    score += randomBetween(-5, 5);

    if (score > bestScore) {
      bestScore = score;
      best = target;
    }
  }

  return best;
}

// ==========================================
// SAFE POSITION SEARCH
// ==========================================

function findSafePosition(
  world,
  player,
  desiredClearance
) {
  const arena = world.arena;

  let best = {
    x: player.x,
    y: player.y
  };

  let bestScore = -Infinity;

  const radii = [
    25,
    50,
    85,
    130,
    190
  ];

  for (const radius of radii) {
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * TAU;

      const x =
        player.x +
        Math.cos(angle) * radius;

      const y =
        player.y +
        Math.sin(angle) * radius;

      if (
        !positionIsSafe(
          arena,
          x,
          y,
          player.radius * 0.5
        )
      ) {
        continue;
      }

      const edge =
        clearance(arena, x, y);

      const wall =
        barrierClearance(arena, x, y);

      let score =
        Math.min(
          edge,
          desiredClearance * 1.5
        ) * 2;

      score +=
        Math.min(wall, 40) * 0.3;

      score -= radius * 0.2;

      score -= getTileRisk(
        arena,
        x,
        y
      );

      if (
        pathIsClear(
          arena,
          player,
          { x, y },
          player.radius * 0.7
        )
      ) {
        score += 30;
      }

      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }

  return best;
}

// ==========================================
// ATTACK POSITIONING
// ==========================================

function getAttackPosition(
  world,
  player,
  target,
  personality
) {
  const separation =
    distance(player, target);

  const preferredDistance =
    (A.preferredAttackDistance ?? 115) *
    personality.preferredDistance;

  const toward = normalize(
    target.x - player.x,
    target.y - player.y
  );

  const targetEdge =
    clearance(
      world.arena,
      target.x,
      target.y
    );

  // Aggressive opponents close in when
  // the target is vulnerable to a knockout.

  if (
    personality.aggression > 1.2 &&
    (
      targetEdge < 45 ||
      target.instability > 125
    )
  ) {
    return {
      x: target.x + target.vx * 0.12,
      y: target.y + target.vy * 0.12
    };
  }

  if (
    separation >
    preferredDistance * 1.25
  ) {
    return {
      x: target.x + target.vx * 0.18,
      y: target.y + target.vy * 0.18
    };
  }

  // Find a firing position that pushes
  // the target toward an exposed edge.

  let best = null;
  let bestScore = -Infinity;

  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * TAU;

    const x =
      target.x +
      Math.cos(angle) * preferredDistance;

    const y =
      target.y +
      Math.sin(angle) * preferredDistance;

    if (
      !positionIsSafe(
        world.arena,
        x,
        y,
        player.radius + 5
      )
    ) {
      continue;
    }

    const firingDirection = normalize(
      target.x - x,
      target.y - y
    );

    const projectedX =
      target.x +
      firingDirection.x * 80;

    const projectedY =
      target.y +
      firingDirection.y * 80;

    const projectedClearance =
      clearance(
        world.arena,
        projectedX,
        projectedY
      );

    let score =
      (targetEdge - projectedClearance) *
      0.8;

    score +=
      Math.min(
        clearance(world.arena, x, y),
        70
      ) * 0.5;

    score -=
      Math.hypot(
        x - player.x,
        y - player.y
      ) * 0.35;

    score -= getTileRisk(
      world.arena,
      x,
      y
    );

    if (
      pathIsClear(
        world.arena,
        { x, y },
        target,
        B.radius
      )
    ) {
      score += 35;
    }

    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }

  if (best) return best;

  return {
    x:
      target.x -
      toward.x * preferredDistance,

    y:
      target.y -
      toward.y * preferredDistance
  };
}

// ==========================================
// MOVEMENT PLANNING
// ==========================================

function chooseMovement(
  world,
  player,
  destination,
  difficulty,
  personality,
  options = {}
) {
  const desiredClearance =
    getDesiredClearance(world, player);

  const currentDistance =
    distance(player, destination);

  const direct = normalize(
    destination.x - player.x,
    destination.y - player.y
  );

  const directAngle =
    Math.atan2(direct.y, direct.x);

  const maximumStrength = clamp(
    difficulty.movementStrength ??
    difficulty.impulseMultiplier ??
    1,

    0.3,
    1
  );

  const strengths = [
    maximumStrength,
    maximumStrength * 0.55
  ];

  let best = null;
  let bestScore = -Infinity;

  const directions = [];

  for (let i = 0; i < 12; i++) {
    const angle =
      directAngle + i / 12 * TAU;

    directions.push({
      x: Math.cos(angle),
      y: Math.sin(angle)
    });
  }

  const candidates = [];

  for (const direction of directions) {
    for (const strength of strengths) {
      candidates.push({
        direction,
        strength
      });
    }
  }

  candidates.push({
    direction: { x: 0, y: 0 },
    strength: 0
  });

  for (const candidate of candidates) {
    const prediction = predictMotion(
      world,
      player,
      candidate.direction,
      candidate.strength
    );

    if (!prediction.safe) {
      continue;
    }

    const remainingDistance =
      distance(prediction, destination);

    let score =
      (currentDistance - remainingDistance) *
      1.6;

    const safetyDeficit = Math.max(
      0,
      desiredClearance -
      prediction.minimumClearance
    );

    score -=
      safetyDeficit *
      personality.caution *
      (options.recovery ? 4 : 1.6);

    if (options.recovery) {
      score +=
        prediction.finalClearance * 2;
    }

    if (prediction.blocked) {
      score -= 90;
    }

    score -= getTileRisk(
      world.arena,
      prediction.x,
      prediction.y
    );

    if (options.dodge) {
      score -= projectileRisk(
        world,
        player,
        prediction
      ) * 2.5;
    }

    if (
      candidate.strength === 0 &&
      currentDistance > 25
    ) {
      score -= 18;
    }

    // Favor useful movement over camping.

    if (
      candidate.strength === 0 &&
      (player.stationaryTime ?? 0) > 1.5
    ) {
      score -= 30;
    }

    if (score > bestScore) {
      bestScore = score;

      best = {
        x: candidate.direction.x,
        y: candidate.direction.y,
        strength: candidate.strength
      };
    }
  }

  if (best) return best;

  // Emergency fallback when every
  // predicted route has some risk.

  const safe = findSafePosition(
    world,
    player,
    desiredClearance
  );

  const direction = normalize(
    safe.x - player.x,
    safe.y - player.y
  );

  return {
    x: direction.x,
    y: direction.y,
    strength: maximumStrength
  };
}

// ==========================================
// INTERCEPT AIMING
// ==========================================

function calculateIntercept(
  shooter,
  target,
  speed = B.speed
) {
  const dx = target.x - shooter.x;
  const dy = target.y - shooter.y;

  // Projectiles do not inherit
  // the shooter's movement velocity.

  const vx = target.vx ?? 0;
  const vy = target.vy ?? 0;

  const a =
    vx * vx +
    vy * vy -
    speed * speed;

  const b =
    2 * (dx * vx + dy * vy);

  const c =
    dx * dx + dy * dy;

  let time = 0;

  if (Math.abs(a) < EPSILON) {
    if (Math.abs(b) > EPSILON) {
      time = -c / b;
    }
  } else {
    const discriminant =
      b * b - 4 * a * c;

    if (discriminant >= 0) {
      const root =
        Math.sqrt(discriminant);

      const t1 =
        (-b - root) / (2 * a);

      const t2 =
        (-b + root) / (2 * a);

      const positive = [t1, t2].filter(
        value => value > 0
      );

      if (positive.length) {
        time = Math.min(...positive);
      }
    }
  }

  time = clamp(
    time,
    0,
    Math.min(B.lifetime, 0.75)
  );

  return {
    x: target.x + vx * time,
    y: target.y + vy * time,
    time
  };
}

// ==========================================
// INTENTIONAL BANK SHOTS
// ==========================================

function reflectPointAcrossLine(
  point,
  x1,
  y1,
  x2,
  y2
) {
  const dx = x2 - x1;
  const dy = y2 - y1;

  const squared =
    dx * dx + dy * dy;

  if (squared < EPSILON) {
    return null;
  }

  const t =
    (
      (point.x - x1) * dx +
      (point.y - y1) * dy
    ) / squared;

  const px = x1 + dx * t;
  const py = y1 + dy * t;

  return {
    x: 2 * px - point.x,
    y: 2 * py - point.y
  };
}

function lineIntersection(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;

  const sx = d.x - c.x;
  const sy = d.y - c.y;

  const denominator =
    cross(rx, ry, sx, sy);

  if (
    Math.abs(denominator) <
    EPSILON
  ) {
    return null;
  }

  const qx = c.x - a.x;
  const qy = c.y - a.y;

  const t =
    cross(qx, qy, sx, sy) /
    denominator;

  const u =
    cross(qx, qy, rx, ry) /
    denominator;

  return {
    x: a.x + rx * t,
    y: a.y + ry * t,
    t,
    u
  };
}

function findBankShot(
  world,
  shooter,
  target
) {
  let best = null;
  let bestScore = -Infinity;

  for (const wall of world.arena.barriers) {
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;

    const wallLength =
      Math.hypot(dx, dy);

    if (wallLength < 12) {
      continue;
    }

    let nx = -dy / wallLength;
    let ny = dx / wallLength;

    const side = dot(
      shooter.x - wall.x1,
      shooter.y - wall.y1,
      nx,
      ny
    );

    if (side < 0) {
      nx = -nx;
      ny = -ny;
    }

    const offset =
      wall.thickness / 2 +
      B.radius;

    const start = {
      x: wall.x1 + nx * offset,
      y: wall.y1 + ny * offset
    };

    const end = {
      x: wall.x2 + nx * offset,
      y: wall.y2 + ny * offset
    };

    let predictedTarget =
      calculateIntercept(
        shooter,
        target
      );

    let bounce = null;
    let totalDistance = 0;

    // Refine the predicted target position
    // using the longer reflected shot path.

    for (let iteration = 0; iteration < 3; iteration++) {
      const targetSide = dot(
        predictedTarget.x - start.x,
        predictedTarget.y - start.y,
        nx,
        ny
      );

      if (targetSide <= 0) {
        bounce = null;
        break;
      }

      const reflected =
        reflectPointAcrossLine(
          predictedTarget,
          start.x,
          start.y,
          end.x,
          end.y
        );

      if (!reflected) {
        bounce = null;
        break;
      }

      bounce = lineIntersection(
        shooter,
        reflected,
        start,
        end
      );

      if (
        !bounce ||
        bounce.t <= 0 ||
        bounce.t >= 1 ||
        bounce.u < 0.08 ||
        bounce.u > 0.92
      ) {
        bounce = null;
        break;
      }

      const firstLeg =
        distance(shooter, bounce);

      const secondLeg =
        distance(bounce, predictedTarget);

      totalDistance =
        firstLeg + secondLeg;

      if (iteration < 2) {
        const flightTime =
          firstLeg / B.speed +
          secondLeg /
          (B.speed * B.restitution);

        predictedTarget = {
          x:
            target.x +
            target.vx * flightTime,

          y:
            target.y +
            target.vy * flightTime
        };
      }
    }

    if (!bounce) continue;

    if (
      totalDistance >
      (A.projectileAttackDistance ?? 310) * 1.8
    ) {
      continue;
    }

    if (
      !isOnPlatform(
        world.arena,
        predictedTarget.x,
        predictedTarget.y
      )
    ) {
      continue;
    }

    const direction = normalize(
      bounce.x - shooter.x,
      bounce.y - shooter.y
    );

    const incidence =
      Math.abs(
        dot(
          direction.x,
          direction.y,
          nx,
          ny
        )
      );

    if (incidence < 0.2) {
      continue;
    }

    if (
      !pathIsClear(
        world.arena,
        shooter,
        bounce,
        B.radius,
        wall
      )
    ) {
      continue;
    }

    if (
      !pathIsClear(
        world.arena,
        bounce,
        predictedTarget,
        B.radius,
        wall
      )
    ) {
      continue;
    }

    const score =
      100 -
      totalDistance * 0.12 +
      incidence * 15;

    if (score > bestScore) {
      bestScore = score;

      best = {
        direction,
        bounce,
        target: predictedTarget,
        totalDistance,
        bankShot: true
      };
    }
  }

  return best;
}

// ==========================================
// FIRING SAFETY
// ==========================================

function recoilIsSafe(
  world,
  player,
  direction
) {
  if (
    !world.arena.contracting &&
    M.protectSelfRecoil
  ) {
    return true;
  }

  const recoil =
    B.recoilStrength /
    Math.max(0.1, player.mass);

  const horizon = 0.25;

  const predictedX =
    player.x +
    (
      player.vx -
      direction.x * recoil
    ) * horizon;

  const predictedY =
    player.y +
    (
      player.vy -
      direction.y * recoil
    ) * horizon;

  return isOnPlatform(
    world.arena,
    predictedX,
    predictedY
  );
}

function attemptShot(
  world,
  player,
  target,
  difficulty,
  personality
) {
  if (
    !target?.alive ||
    player.ammo <= 0 ||
    player.fireCooldown > EPSILON ||
    target.protection > 0
  ) {
    return null;
  }

  const separation =
    distance(player, target);

  if (
    separation >
    (A.projectileAttackDistance ?? 310) * 1.5
  ) {
    return null;
  }

  let shot = null;

  const intercept =
    calculateIntercept(
      player,
      target
    );

  if (
    separation <=
      (A.projectileAttackDistance ?? 310) &&
    isOnPlatform(
      world.arena,
      intercept.x,
      intercept.y
    ) &&
    pathIsClear(
      world.arena,
      player,
      intercept,
      B.radius
    )
  ) {
    shot = {
      direction: normalize(
        intercept.x - player.x,
        intercept.y - player.y
      ),

      target: intercept,
      bankShot: false
    };
  }

  const bankProbability = clamp(
    difficulty.bankShotProbability *
    personality.bankShotInterest,

    0,
    1
  );

  if (
    A.attemptBankShots &&
    (
      !shot ||
      Math.random() < bankProbability * 0.3
    ) &&
    Math.random() < bankProbability
  ) {
    const bank = findBankShot(
      world,
      player,
      target
    );

    if (bank) {
      shot = bank;
    }
  }

  if (!shot) return null;

  const aggression = clamp(
    difficulty.aggression *
    personality.shooting,

    0.15,
    1
  );

  if (Math.random() > aggression) {
    return null;
  }

  const error =
    randomBetween(
      -difficulty.aimError,
      difficulty.aimError
    ) *
    (shot.bankShot ? 0.65 : 1);

  const direction = rotateVector(
    shot.direction.x,
    shot.direction.y,
    error
  );

  if (
    !recoilIsSafe(
      world,
      player,
      direction
    )
  ) {
    return null;
  }

  setPlayerFacing(
    player,
    direction.x,
    direction.y
  );

  const fired = fireProjectile(
    world,
    player,
    direction.x,
    direction.y
  );

  if (!fired) return null;

  return {
    ...shot,
    direction
  };
}

// ==========================================
// POWER-UP DECISIONS
// ==========================================

function shouldActivatePowerup(
  world,
  player,
  target,
  threat
) {
  if (
    !player.powerup ||
    player.activePowerup
  ) {
    return false;
  }

  const opponents =
    getOpponents(world, player);

  const separation = target
    ? distance(player, target)
    : Infinity;

  switch (player.powerup) {
    case "blast": {
      const radius =
        P.types.blast.radius;

      return opponents.some(
        opponent =>
          opponent.protection <= 0 &&
          distance(player, opponent) <
          radius * 0.75
      );
    }

    case "shield":
      return (
        Boolean(threat) ||
        separation < 100 ||
        player.instability > 100
      );

    case "multishot":
      return (
        player.ammo >= 2 &&
        separation < 220
      );

    case "ricochet":
      return (
        player.ammo >= 2 &&
        separation < 280 &&
        world.arena.barriers.length > 0
      );

    case "heavyweight":
      return (
        separation < 150 ||
        player.instability > 90
      );

    case "turbo":
      return (
        world.arena.contracting ||
        separation < 240
      );

    case "giant":
      return (
        separation < 140 &&
        clearance(
          world.arena,
          player.x,
          player.y
        ) > player.radius * 2
      );

    default:
      return false;
  }
}

function shouldContestCapsule(
  world,
  player,
  personality
) {
  const capsule = world.capsule;

  if (
    !capsule?.alive ||
    player.powerup ||
    player.activePowerup
  ) {
    return false;
  }

  if (
    !positionIsSafe(
      world.arena,
      capsule.x,
      capsule.y,
      player.radius
    )
  ) {
    return false;
  }

  const separation =
    distance(player, capsule);

  const maximumDistance =
    220 * personality.powerupInterest;

  return separation < maximumDistance;
}

// ==========================================
// INDIVIDUAL AI CONTROLLER
// ==========================================

export class AIController {

  constructor(
    playerId,
    difficulty = A.defaultDifficulty,
    personality = "tactical"
  ) {
    this.playerId = playerId;

    this.personalityName =
      typeof personality === "string"
        ? personality
        : "tactical";

    this.personality = {
      ...PERSONALITIES.tactical,

      ...(
        typeof personality === "object"
          ? personality
          : PERSONALITIES[personality]
      )
    };

    this.difficultyName = difficulty;

    this.difficulty =
      getDifficulty(difficulty);

    this.reactionTimer =
      randomBetween(0.05, 0.2);

    this.movementTimer = 0;

    this.targetId = null;
    this.destination = null;

    this.movement = {
      x: 0,
      y: 0,
      strength: 0
    };

    this.behavior = "searching";

    this.lastShot = null;
    this.lastThreat = null;

    this.dodging = false;
    this.recovering = false;

    this.strafeDirection =
      Math.random() < 0.5 ? -1 : 1;

    this.strafeTimer =
      randomBetween(0.8, 1.8);
  }

  setDifficulty(difficulty) {
    this.difficultyName = difficulty;

    this.difficulty =
      getDifficulty(difficulty);
  }

  reset() {
    this.reactionTimer =
      randomBetween(0.05, 0.2);

    this.movementTimer = 0;

    this.targetId = null;
    this.destination = null;

    this.movement = {
      x: 0,
      y: 0,
      strength: 0
    };

    this.behavior = "searching";

    this.lastShot = null;
    this.lastThreat = null;

    this.dodging = false;
    this.recovering = false;
  }

  // ========================================
  // CONTINUOUS UPDATE
  // ========================================

  update(
    world,
    dt,
    activatePowerup = null
  ) {
    const player = getPlayer(
      world,
      this.playerId
    );

    if (!player?.alive) {
      return;
    }

    this.reactionTimer -= dt;
    this.movementTimer -= dt;
    this.strafeTimer -= dt;

    if (this.strafeTimer <= 0) {
      this.strafeDirection *= -1;

      this.strafeTimer =
        randomBetween(0.8, 1.8);
    }

    const shouldThink =
      this.reactionTimer <= 0;

    if (shouldThink) {
      this.reactionTimer =
        this.difficulty.reactionInterval *
        randomBetween(0.85, 1.15);

      this.think(
        world,
        player,
        activatePowerup
      );
    }

    if (this.movementTimer <= 0) {
      this.movementTimer =
        Math.max(
          A.movementUpdateInterval ?? 0.05,
          0.1
        );

      this.updateMovement(
        world,
        player
      );
    }

    if (this.movement.strength > 0) {
      setMovementInput(
        player,
        this.movement.x,
        this.movement.y,
        this.movement.strength
      );
    } else {
      clearMovementInput(player);
    }

    // Fire only after movement has been
    // applied so the facing indicator
    // agrees with the projectile direction.

    if (
      shouldThink &&
      !this.recovering &&
      !this.dodging
    ) {
      const target = getPlayer(
        world,
        this.targetId
      );

      const shot = attemptShot(
        world,
        player,
        target,
        this.difficulty,
        this.personality
      );

      if (shot) {
        this.lastShot = {
          ...shot,
          time: world.time
        };

        this.behavior = shot.bankShot
          ? "bankShot"
          : "firing";
      }
    }
  }

  // ========================================
  // TACTICAL DECISION MAKING
  // ========================================

  think(
    world,
    player,
    activatePowerup
  ) {
    const target = selectTarget(
      world,
      player,
      this.personality,
      this.targetId
    );

    this.targetId =
      target?.id ?? null;

    this.dodging = false;
    this.recovering = false;

    const desiredClearance =
      getDesiredClearance(
        world,
        player
      );

    const currentClearance =
      clearance(
        world.arena,
        player.x,
        player.y
      );

    const projectedX =
      player.x + player.vx * 0.25;

    const projectedY =
      player.y + player.vy * 0.25;

    const projectedClearance =
      clearance(
        world.arena,
        projectedX,
        projectedY
      );

    const impactSpeed =
      Math.hypot(
        player.externalVX ?? 0,
        player.externalVY ?? 0
      );

    const threat =
      A.dodgeProjectiles
        ? findIncomingThreat(
            world,
            player
          )
        : null;

    this.lastThreat = threat;

    if (
      typeof activatePowerup === "function" &&
      shouldActivatePowerup(
        world,
        player,
        target,
        threat
      )
    ) {
      activatePowerup(
        world,
        player
      );
    }

    // Priority 1: avoid elimination.

    const endangered =
      projectedClearance < 0 ||
      (
        currentClearance <
          desiredClearance * 0.6 &&
        impactSpeed > 50
      ) ||
      getTileRisk(
        world.arena,
        player.x,
        player.y
      ) > 0;

    if (endangered) {
      this.recovering = true;
      this.behavior = "recovering";

      this.destination =
        findSafePosition(
          world,
          player,
          desiredClearance
        );

      this.movementTimer = 0;

      return;
    }

    // Priority 2: evade incoming fire.

    if (
      threat &&
      Math.random() <
        this.difficulty.dodgeProbability
    ) {
      this.dodging = true;
      this.behavior = "dodging";

      const direction = normalize(
        threat.projectile.vx,
        threat.projectile.vy
      );

      const left = {
        x: -direction.y,
        y: direction.x
      };

      const right = {
        x: direction.y,
        y: -direction.x
      };

      const leftPrediction =
        predictMotion(
          world,
          player,
          left,
          1
        );

      const rightPrediction =
        predictMotion(
          world,
          player,
          right,
          1
        );

      const leftScore =
        leftPrediction.safe
          ? leftPrediction.finalClearance -
            projectileRisk(
              world,
              player,
              leftPrediction
            )
          : -Infinity;

      const rightScore =
        rightPrediction.safe
          ? rightPrediction.finalClearance -
            projectileRisk(
              world,
              player,
              rightPrediction
            )
          : -Infinity;

      if (
        leftScore === -Infinity &&
        rightScore === -Infinity
      ) {
        this.destination =
          findSafePosition(
            world,
            player,
            desiredClearance
          );
      } else {
        const dodge =
          leftScore >= rightScore
            ? left
            : right;

        this.destination = {
          x: player.x + dodge.x * 100,
          y: player.y + dodge.y * 100
        };
      }

      this.movementTimer = 0;

      return;
    }

    // Priority 3: contest the power-up.

    if (
      shouldContestCapsule(
        world,
        player,
        this.personality
      )
    ) {
      this.behavior = "contesting";

      this.destination = {
        x: world.capsule.x,
        y: world.capsule.y
      };

      this.movementTimer = 0;

      return;
    }

    // Priority 4: maintain combat pressure.

    if (target) {
      this.behavior = "attacking";

      this.destination =
        getAttackPosition(
          world,
          player,
          target,
          this.personality
        );

      // When already in firing range,
      // strafe rather than remain stationary.

      if (
        distance(
          player,
          this.destination
        ) < 25
      ) {
        const direction = normalize(
          target.x - player.x,
          target.y - player.y
        );

        const strafe = {
          x:
            player.x -
            direction.y *
            this.strafeDirection *
            60,

          y:
            player.y +
            direction.x *
            this.strafeDirection *
            60
        };

        if (
          positionIsSafe(
            world.arena,
            strafe.x,
            strafe.y,
            player.radius + 5
          )
        ) {
          this.destination = strafe;

          this.behavior = "strafing";
        }
      }

      this.movementTimer = 0;

      return;
    }

    // No active opponent.

    this.behavior = "searching";

    this.destination =
      findSafePosition(
        world,
        player,
        desiredClearance
      );

    this.movementTimer = 0;
  }

  // ========================================
  // SHORT-INTERVAL MOVEMENT PLANNING
  // ========================================

  updateMovement(world, player) {
    if (!this.destination) {
      this.movement = {
        x: 0,
        y: 0,
        strength: 0
      };

      return;
    }

    this.movement =
      chooseMovement(
        world,
        player,
        this.destination,
        this.difficulty,
        this.personality,
        {
          recovery: this.recovering,
          dodge: this.dodging
        }
      );
  }

  // ========================================
  // DIAGNOSTICS
  // ========================================

  getDebugState() {
    return {
      playerId: this.playerId,

      personality:
        this.personalityName,

      difficulty:
        this.difficultyName,

      behavior: this.behavior,

      targetId: this.targetId,

      destination:
        this.destination
          ? { ...this.destination }
          : null,

      movement: {
        ...this.movement
      },

      recovering: this.recovering,
      dodging: this.dodging,

      lastShot: this.lastShot
    };
  }
}

// ==========================================
// AI MANAGER
// ==========================================

export class AIManager {

  constructor(
    difficulty = A.defaultDifficulty
  ) {
    this.difficulty = difficulty;

    this.controllers = [];

    this.destroyed = false;
  }

  initialize(players = []) {
    this.controllers = [];

    let index = 0;

    for (const player of players) {
      if (player.human) {
        continue;
      }

      const personality =
        PERSONALITY_ORDER[
          index % PERSONALITY_ORDER.length
        ];

      this.controllers.push(
        new AIController(
          player.id,
          this.difficulty,
          personality
        )
      );

      index++;
    }

    return this.controllers;
  }

  update(
    world,
    dt,
    activatePowerup = null
  ) {
    if (
      this.destroyed ||
      !world ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    for (
      const controller of this.controllers
    ) {
      controller.update(
        world,
        dt,
        activatePowerup
      );
    }
  }

  setDifficulty(difficulty) {
    this.difficulty = difficulty;

    for (
      const controller of this.controllers
    ) {
      controller.setDifficulty(
        difficulty
      );
    }
  }

  reset() {
    for (
      const controller of this.controllers
    ) {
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

    this.destroyed = true;
  }
}

// ==========================================
// FACTORY
// ==========================================

export function createAI(
  players = [],
  difficulty = A.defaultDifficulty
) {
  const manager =
    new AIManager(difficulty);

  manager.initialize(players);

  return manager;
}
