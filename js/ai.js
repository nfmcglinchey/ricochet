/**
 * RICOCHET
 * Artificial Intelligence
 * Version: 0.0.2
 *
 * Tactical movement, directional combat,
 * edge recovery, opponent targeting,
 * power-up competition and difficulty.
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  distance,
  magnitude,
  rotateVector,
  launchPlayer,
  setPlayerFacing,
  getPlayerFacing,
  fireForward
} from "./physics.js";

import {
  isOnPlatform,
  distanceToEdge,
  closestPointOnSegment
} from "./arenas.js";

const A = CONFIG.ai;
const P = CONFIG.player;
const B = CONFIG.projectile;
const W = CONFIG.world;
const C = CONFIG.powerups;

const TAU = Math.PI * 2;
const EPSILON = 0.000001;

// --------------------------------------------------
// Opponent personalities
// --------------------------------------------------

export const PERSONALITIES = Object.freeze({

  aggressive: {

    aggression: 1.25,
    caution: 0.85,
    shooting: 0.90,
    powerupInterest: 0.85

  },

  tactical: {

    aggression: 0.90,
    caution: 1.20,
    shooting: 1.30,
    powerupInterest: 1.00

  },

  opportunistic: {

    aggression: 1.00,
    caution: 1.00,
    shooting: 1.00,
    powerupInterest: 1.40

  }

});

const TACTICS = Object.freeze({

  movementDirections: 16,

  movementStrengths: [
    0.25,
    0.50,
    0.75,
    1.00
  ],

  predictionStep: 0.025,

  minimumPredictionTime: 0.8,

  recoveryDistance: 65,

  criticalEdgeDistance: 22,

  targetMemoryDuration: 1.2,

  minimumAimTime: 0.08,

  maximumAimTime: 0.30,

  safeExternalSpeed: 12

});

// --------------------------------------------------
// Geometry utilities
// --------------------------------------------------

function clearance(arena, x, y) {

  if (!isOnPlatform(arena, x, y)) {

    return -1;
  }

  return distanceToEdge(
    arena,
    x,
    y
  );
}

function barrierClearance(arena, x, y) {

  let minimum = Infinity;

  for (const wall of arena.barriers) {

    const point = closestPointOnSegment(

      x,
      y,

      wall.x1,
      wall.y1,

      wall.x2,
      wall.y2

    );

    const gap = Math.hypot(

      x - point.x,

      y - point.y

    ) - wall.thickness / 2;

    minimum = Math.min(
      minimum,
      gap
    );
  }

  return minimum;
}

function pathIsClear(
  arena,
  startX,
  startY,
  endX,
  endY,
  radius = 0,
  requirePlatform = true
) {

  const length = Math.hypot(

    endX - startX,

    endY - startY

  );

  const steps = Math.max(

    1,

    Math.ceil(length / 6)

  );

  for (let i = 0; i <= steps; i++) {

    const progress = i / steps;

    const x =

      startX +

      (endX - startX) * progress;

    const y =

      startY +

      (endY - startY) * progress;

    if (

      requirePlatform &&

      !isOnPlatform(arena, x, y)

    ) {

      return false;
    }

    if (

      barrierClearance(arena, x, y) <

      radius

    ) {

      return false;
    }
  }

  return true;
}

// --------------------------------------------------
// Find direction toward safer terrain
// --------------------------------------------------

function findInwardDirection(
  arena,
  player
) {

  let bestDirection = null;

  let bestScore = -Infinity;

  const probeDistances = [
    15,
    35,
    60
  ];

  for (let i = 0; i < 16; i++) {

    const angle = i * TAU / 16;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let score = 0;

    for (const probe of probeDistances) {

      const x = player.x + dx * probe;
      const y = player.y + dy * probe;

      const edge = clearance(
        arena,
        x,
        y
      );

      if (edge < 0) {

        score -= 100;

      } else {

        score += edge;
      }

      if (

        barrierClearance(arena, x, y) <

        player.radius

      ) {

        score -= 80;
      }
    }

    if (score > bestScore) {

      bestScore = score;

      bestDirection = {

        x: dx,

        y: dy

      };
    }
  }

  return bestDirection ?? normalize(

    W.centerX - player.x,

    W.centerY - player.y

  );
}

// --------------------------------------------------
// Motion prediction
// --------------------------------------------------

function predictMotion(
  arena,
  player,
  directionX = 0,
  directionY = 0,
  strength = 0,
  horizon = TACTICS.minimumPredictionTime
) {

  let x = player.x;
  let y = player.y;

  let vx = player.vx;
  let vy = player.vy;

  let externalVX =
    player.externalVX ?? 0;

  let externalVY =
    player.externalVY ?? 0;

  const impulse =

    P.impulseStrength *

    strength /

    Math.max(player.mass, EPSILON);

  vx += directionX * impulse;
  vy += directionY * impulse;

  const speed = magnitude(vx, vy);

  if (speed > P.maxSpeed) {

    const scale = P.maxSpeed / speed;

    vx *= scale;
    vy *= scale;

    externalVX *= scale;
    externalVY *= scale;
  }

  let minimumClearance = clearance(
    arena,
    x,
    y
  );

  let blocked = false;

  let edgeStopped = false;

  let safe = true;

  const friction =

    P.friction *

    (arena.frictionMultiplier ?? 1);

  const steps = Math.max(

    1,

    Math.ceil(

      horizon /

      TACTICS.predictionStep

    )

  );

  const dt = horizon / steps;

  const damping = Math.exp(
    -friction * dt
  );

  for (let i = 0; i < steps; i++) {

    vx *= damping;
    vy *= damping;

    externalVX *= damping;
    externalVY *= damping;

    const nextX = x + vx * dt;
    const nextY = y + vy * dt;

    const edge = clearance(

      arena,

      nextX,

      nextY

    );

    if (edge < player.radius * 0.35) {

      const inward = findInwardDirection(

        arena,

        { ...player, x, y }

      );

      const externalOutward = -(

        externalVX * inward.x +

        externalVY * inward.y

      );

      const totalOutward = -(

        vx * inward.x +

        vy * inward.y

      );

      if (

        externalOutward >=

          TACTICS.safeExternalSpeed &&

        totalOutward > 0

      ) {

        if (edge < 0) {

          safe = false;

          minimumClearance = -1;

          x = nextX;
          y = nextY;

          break;
        }

      } else {

        edgeStopped = true;

        const projection =

          vx * inward.x +

          vy * inward.y;

        if (projection < 0) {

          vx -= projection * inward.x;

          vy -= projection * inward.y;
        }

        break;
      }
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

    minimumClearance = Math.min(

      minimumClearance,

      edge

    );
  }

  return {

    x,
    y,

    vx,
    vy,

    safe,

    blocked,

    edgeStopped,

    minimumClearance,

    finalClearance: clearance(

      arena,

      x,

      y

    )

  };
}

// --------------------------------------------------
// Select a safe recovery position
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

  for (const range of distances) {

    for (let i = 0; i < 16; i++) {

      const angle = i * TAU / 16;

      const x =

        player.x +

        Math.cos(angle) * range;

      const y =

        player.y +

        Math.sin(angle) * range;

      const edge = clearance(
        arena,
        x,
        y
      );

      if (

        edge <

        player.radius + 5

      ) {
        continue;
      }

      if (

        barrierClearance(arena, x, y) <

        player.radius + 3

      ) {
        continue;
      }

      if (

        !pathIsClear(

          arena,

          player.x,

          player.y,

          x,

          y,

          player.radius,

          true

        )

      ) {
        continue;
      }

      const score =

        edge * 1.4 -

        range * 0.18;

      if (score > bestScore) {

        bestScore = score;

        best = { x, y };
      }
    }
  }

  if (bestScore === -Infinity) {

    const inward = findInwardDirection(

      arena,

      player

    );

    best = {

      x:

        player.x +

        inward.x * 50,

      y:

        player.y +

        inward.y * 50

    };
  }

  return best;
}

// --------------------------------------------------
// Opponent targeting
// --------------------------------------------------

function selectTarget(
  world,
  player,
  personality,
  previousTargetId = null
) {

  let best = null;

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

    const vulnerability =

      1 - clamp(

        edge /

        A.edgeAvoidanceDistance,

        0,

        1

      );

    let score =

      150 -

      gap * 0.40;

    score +=

      vulnerability *

      100 *

      personality.aggression;

    if (

      opponent.impulseCooldown > 0

    ) {

      score += 12;
    }

    if (opponent.protection > 0) {

      score -= 120;
    }

    if (opponent.shieldHits > 0) {

      score -= 35;
    }

    if (

      pathIsClear(

        world.arena,

        player.x,

        player.y,

        opponent.x,

        opponent.y,

        B.radius,

        true

      )

    ) {

      score += 25;
    }

    if (

      opponent.id ===

      previousTargetId

    ) {

      score += 15;
    }

    if (score > bestScore) {

      bestScore = score;

      best = opponent;
    }
  }

  return best;
}

// --------------------------------------------------
// Movement candidate evaluation
// --------------------------------------------------

function chooseMovement(
  world,
  player,
  destination,
  difficulty,
  personality,
  recovery = false
) {

  if (player.impulseCooldown > 0) {

    return null;
  }

  const arena = world.arena;

  const horizon = Math.max(

    TACTICS.minimumPredictionTime,

    P.impulseCooldown *

    player.cooldownMultiplier

  );

  const currentDistance = distance(

    player,

    destination

  );

  const coast = predictMotion(

    arena,

    player,

    0,

    0,

    0,

    horizon

  );

  function scorePrediction(
    prediction,
    strength
  ) {

    if (!prediction.safe) {

      return -100000;
    }

    const finalDistance = distance(

      prediction,

      destination

    );

    const progress =

      currentDistance -

      finalDistance;

    const safety = clamp(

      prediction.finalClearance,

      0,

      100

    );

    const minimumSafety = clamp(

      prediction.minimumClearance,

      0,

      60

    );

    let score =

      progress *

      (recovery ? 1.2 : 1.5);

    score +=

      safety *

      personality.caution *

      (recovery ? 1.5 : 0.55);

    score +=

      minimumSafety *

      (recovery ? 0.8 : 0.25);

    if (prediction.blocked) {

      score -= 70;
    }

    if (prediction.edgeStopped) {

      score -= recovery ? 100 : 25;
    }

    if (

      prediction.finalClearance <

      TACTICS.criticalEdgeDistance

    ) {

      score -= recovery ? 100 : 30;
    }

    score -= strength * 5;

    return score;
  }

  let bestScore = scorePrediction(

    coast,

    0

  );

  let best = null;

  const direct = normalize(

    destination.x - player.x,

    destination.y - player.y

  );

  const baseAngle = Math.atan2(

    direct.y,

    direct.x

  );

  for (

    let i = 0;

    i < TACTICS.movementDirections;

    i++

  ) {

    const angle =

      baseAngle +

      i * TAU /

      TACTICS.movementDirections;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    for (

      const candidateStrength of

      TACTICS.movementStrengths

    ) {

      const strength = clamp(

        candidateStrength *

        difficulty.impulseMultiplier,

        P.minimumImpulse,

        1

      );

      const prediction = predictMotion(

        arena,

        player,

        dx,

        dy,

        strength,

        horizon

      );

      const score = scorePrediction(

        prediction,

        strength

      );

      if (score > bestScore + 2) {

        bestScore = score;

        best = {

          directionX: dx,

          directionY: dy,

          strength,

          prediction

        };
      }
    }
  }

  return best;
}

// --------------------------------------------------
// Tactical attack positioning
// --------------------------------------------------

function attackPosition(
  world,
  player,
  target
) {

  const inward = findInwardDirection(

    world.arena,

    target

  );

  const desiredDistance =

    A.preferredAttackDistance * 0.65;

  const desired = {

    x:

      target.x +

      inward.x * desiredDistance,

    y:

      target.y +

      inward.y * desiredDistance

  };

  if (

    clearance(

      world.arena,

      desired.x,

      desired.y

    ) >= player.radius + 8 &&

    barrierClearance(

      world.arena,

      desired.x,

      desired.y

    ) >= player.radius

  ) {

    return desired;
  }

  const direction = normalize(

    player.x - target.x,

    player.y - target.y

  );

  const fallback = {

    x:

      target.x +

      direction.x * desiredDistance,

    y:

      target.y +

      direction.y * desiredDistance

  };

  if (

    clearance(

      world.arena,

      fallback.x,

      fallback.y

    ) >= player.radius + 5

  ) {

    return fallback;
  }

  return findSafePosition(

    world.arena,

    player

  );
}

// --------------------------------------------------
// Projectile interception
// --------------------------------------------------

function calculateShot(
  player,
  target,
  aimError = 0
) {

  const dx = target.x - player.x;
  const dy = target.y - player.y;

  // Projectiles inherit the shooter's
  // existing movement velocity.

  const vx = target.vx - player.vx;
  const vy = target.vy - player.vy;

  const a =

    vx * vx +

    vy * vy -

    B.speed * B.speed;

  const b =

    2 * (dx * vx + dy * vy);

  const c =

    dx * dx +

    dy * dy;

  let time =

    Math.sqrt(c) /

    B.speed;

  if (Math.abs(a) > EPSILON) {

    const discriminant =

      b * b - 4 * a * c;

    if (discriminant >= 0) {

      const root = Math.sqrt(

        discriminant

      );

      const t1 =

        (-b - root) / (2 * a);

      const t2 =

        (-b + root) / (2 * a);

      const valid = [t1, t2].filter(

        value =>

          value > 0 &&

          Number.isFinite(value)

      );

      if (valid.length) {

        time = Math.min(...valid);
      }
    }

  } else if (Math.abs(b) > EPSILON) {

    const solution = -c / b;

    if (solution > 0) {

      time = solution;
    }
  }

  time = clamp(

    time,

    0,

    B.lifetime

  );

  const direction = normalize(

    dx + vx * time,

    dy + vy * time

  );

  const error =

    (Math.random() * 2 - 1) *

    aimError;

  return rotateVector(

    direction.x,

    direction.y,

    error

  );
}

// --------------------------------------------------
// Evaluate firing recoil
// --------------------------------------------------

function recoilIsSafe(
  world,
  player,
  direction
) {

  const simulated = {

    ...player,

    vx:

      player.vx -

      direction.x *

      B.recoilStrength /

      player.mass,

    vy:

      player.vy -

      direction.y *

      B.recoilStrength /

      player.mass

  };

  const prediction = predictMotion(

    world.arena,

    simulated,

    0,

    0,

    0,

    0.5

  );

  return prediction.safe;
}

// --------------------------------------------------
// Verify projectile trajectory
// --------------------------------------------------

function shotPathIsClear(
  world,
  player,
  direction,
  target
) {

  const velocity = {

    x:

      direction.x * B.speed +

      player.vx,

    y:

      direction.y * B.speed +

      player.vy

  };

  const speed = magnitude(

    velocity.x,

    velocity.y

  );

  if (speed < EPSILON) {

    return false;
  }

  const gap = distance(

    player,

    target

  );

  const travelTime =

    gap / speed;

  const offset =

    player.radius +

    B.radius +

    2;

  const startX =

    player.x +

    direction.x * offset;

  const startY =

    player.y +

    direction.y * offset;

  return pathIsClear(

    world.arena,

    startX,

    startY,

    startX + velocity.x * travelTime,

    startY + velocity.y * travelTime,

    B.radius,

    true

  );
}

// --------------------------------------------------
// Individual AI controller
// --------------------------------------------------

export class AIController {

  constructor(
    playerId,
    difficulty = A.defaultDifficulty,
    personality = PERSONALITIES.tactical
  ) {

    this.playerId = playerId;

    this.personality = personality;

    this.difficultyName = difficulty;

    this.difficulty =

      A.difficulties[difficulty] ??

      A.difficulties[A.defaultDifficulty];

    this.reactionTimer =

      Math.random() *

      this.difficulty.reactionInterval;

    this.targetId = null;

    this.destination = null;

    this.pendingShot = null;

    this.behavior = "idle";
  }

  // ------------------------------------------------
  // Difficulty adjustment
  // ------------------------------------------------

  setDifficulty(difficulty) {

    if (!A.difficulties[difficulty]) {

      return false;
    }

    this.difficultyName = difficulty;

    this.difficulty =

      A.difficulties[difficulty];

    this.pendingShot = null;

    return true;
  }

  reset() {

    this.reactionTimer =

      Math.random() *

      this.difficulty.reactionInterval;

    this.targetId = null;

    this.destination = null;

    this.pendingShot = null;

    this.behavior = "idle";
  }

  // ------------------------------------------------
  // Fixed-step AI update
  // ------------------------------------------------

  update(
    world,
    dt,
    activatePowerup = null
  ) {

    const player = world.players.find(

      item => item.id === this.playerId

    );

    if (!player?.alive) {

      this.pendingShot = null;

      this.behavior = "eliminated";

      return;
    }

    // Complete a previously aimed shot.

    if (this.pendingShot) {

      this.pendingShot.remaining -= dt;

      if (

        this.pendingShot.remaining <= 0

      ) {

        this.completeShot(

          world,

          player

        );
      }
    }

    this.reactionTimer -= dt;

    if (this.reactionTimer > 0) {

      return;
    }

    const variation =

      0.85 + Math.random() * 0.30;

    this.reactionTimer =

      this.difficulty.reactionInterval *

      variation;

    this.think(

      world,

      player,

      activatePowerup

    );
  }

  // ------------------------------------------------
  // Determine whether recovery is needed
  // ------------------------------------------------

  needsRecovery(world, player) {

    const edge = clearance(

      world.arena,

      player.x,

      player.y

    );

    const prediction = predictMotion(

      world.arena,

      player,

      0,

      0,

      0,

      0.65

    );

    const externalSpeed = magnitude(

      player.externalVX ?? 0,

      player.externalVY ?? 0

    );

    if (!prediction.safe) {

      return true;
    }

    if (

      edge <

      TACTICS.criticalEdgeDistance

    ) {

      return true;
    }

    return (

      externalSpeed >

        TACTICS.safeExternalSpeed &&

      prediction.finalClearance <

        TACTICS.recoveryDistance

    );
  }

  // ------------------------------------------------
  // Emergency recovery
  // ------------------------------------------------

  recover(world, player) {

    this.behavior = "recovering";

    this.pendingShot = null;

    const destination = findSafePosition(

      world.arena,

      player

    );

    this.destination = destination;

    const movement = chooseMovement(

      world,

      player,

      destination,

      this.difficulty,

      this.personality,

      true

    );

    if (movement) {

      return launchPlayer(

        world,

        player,

        movement.directionX,

        movement.directionY,

        movement.strength

      );
    }

    // Firing recoil can provide emergency
    // movement while the launch is recharging.

    if (

      player.ammo > 0 &&

      player.fireCooldown <= 0

    ) {

      const inward = findInwardDirection(

        world.arena,

        player

      );

      const externalOutward = -(

        (player.externalVX ?? 0) *

          inward.x +

        (player.externalVY ?? 0) *

          inward.y

      );

      if (

        externalOutward >=

        TACTICS.safeExternalSpeed

      ) {

        setPlayerFacing(

          player,

          -inward.x,

          -inward.y

        );

        return fireForward(

          world,

          player

        );
      }
    }

    return false;
  }

  // ------------------------------------------------
  // Power-up activation
  // ------------------------------------------------

  attemptPowerup(
    world,
    player,
    target,
    activatePowerup
  ) {

    if (

      !player.powerup ||

      typeof activatePowerup !== "function"

    ) {

      return false;
    }

    const type = player.powerup;

    if (type === "blast") {

      const radius =

        C.types.blast.radius;

      const nearby = world.players.some(

        opponent =>

          opponent.alive &&

          opponent.id !== player.id &&

          opponent.protection <= 0 &&

          distance(player, opponent) <

            radius * 0.8

      );

      if (!nearby) {

        return false;
      }
    }

    if (

      type === "multishot" ||

      type === "ricochet"

    ) {

      if (

        !target ||

        player.ammo < 2 ||

        distance(player, target) >

          A.projectileAttackDistance

      ) {

        return false;
      }
    }

    if (type === "shield") {

      const danger =

        target &&

        distance(player, target) < 140;

      if (

        !danger &&

        !this.needsRecovery(world, player)

      ) {

        return false;
      }
    }

    return activatePowerup(

      world,

      player

    );
  }

  // ------------------------------------------------
  // Contest incoming power-ups
  // ------------------------------------------------

  attemptCapsule(world, player) {

    const capsule = world.capsule;

    if (

      !capsule?.alive ||

      player.powerup ||

      player.activePowerup

    ) {

      return false;
    }

    const gap = distance(

      player,

      capsule

    );

    const interest =

      this.personality.powerupInterest;

    if (gap > 230 * interest) {

      return false;
    }

    if (

      clearance(

        world.arena,

        capsule.x,

        capsule.y

      ) < player.radius + 5

    ) {

      return false;
    }

    const destination = {

      x: capsule.x,

      y: capsule.y

    };

    const movement = chooseMovement(

      world,

      player,

      destination,

      this.difficulty,

      this.personality

    );

    if (!movement) {

      return false;
    }

    this.pendingShot = null;

    this.behavior = "powerup";

    this.destination = destination;

    return launchPlayer(

      world,

      player,

      movement.directionX,

      movement.directionY,

      movement.strength

    );
  }

  // ------------------------------------------------
  // Aim before firing
  // ------------------------------------------------

  attemptShot(
    world,
    player,
    target
  ) {

    if (

      this.pendingShot ||

      !target?.alive ||

      target.protection > 0 ||

      player.ammo < 1 ||

      player.fireCooldown > 0

    ) {

      return false;
    }

    const gap = distance(

      player,

      target

    );

    if (

      gap >

      A.projectileAttackDistance

    ) {

      return false;
    }

    const direction = calculateShot(

      player,

      target,

      this.difficulty.aimError

    );

    if (

      !shotPathIsClear(

        world,

        player,

        direction,

        target

      )

    ) {

      return false;
    }

    if (

      !recoilIsSafe(

        world,

        player,

        direction

      )

    ) {

      return false;
    }

    const shootingProbability = clamp(

      this.difficulty.aggression *

      this.personality.shooting,

      0.15,

      1

    );

    if (

      Math.random() >

      shootingProbability

    ) {

      return false;
    }

    setPlayerFacing(

      player,

      direction.x,

      direction.y

    );

    const aimTime = clamp(

      this.difficulty.reactionInterval *

      0.30,

      TACTICS.minimumAimTime,

      TACTICS.maximumAimTime

    );

    this.pendingShot = {

      targetId: target.id,

      directionX: direction.x,

      directionY: direction.y,

      remaining: aimTime

    };

    this.behavior = "aiming";

    return true;
  }

  // ------------------------------------------------
  // Complete directional shot
  // ------------------------------------------------

  completeShot(world, player) {

    const shot = this.pendingShot;

    this.pendingShot = null;

    if (!shot) return false;

    const target = world.players.find(

      opponent =>

        opponent.id === shot.targetId

    );

    if (

      !target?.alive ||

      target.protection > 0 ||

      player.fireCooldown > 0 ||

      player.ammo < 1

    ) {

      return false;
    }

    if (this.needsRecovery(world, player)) {

      return false;
    }

    const facing = getPlayerFacing(

      player

    );

    const alignment =

      facing.x * shot.directionX +

      facing.y * shot.directionY;

    // Cancel if the opponent changed
    // direction before the shot.

    if (alignment < 0.98) {

      return false;
    }

    if (

      !shotPathIsClear(

        world,

        player,

        facing,

        target

      )

    ) {

      return false;
    }

    if (

      !recoilIsSafe(

        world,

        player,

        facing

      )

    ) {

      return false;
    }

    const fired = fireForward(

      world,

      player

    );

    if (fired) {

      this.behavior = "firing";
    }

    return fired;
  }

  // ------------------------------------------------
  // Tactical movement
  // ------------------------------------------------

  attemptMovement(
    world,
    player,
    target
  ) {

    if (

      !target ||

      player.impulseCooldown > 0

    ) {

      return false;
    }

    const gap = distance(

      player,

      target

    );

    let destination;

    const targetEdge = clearance(

      world.arena,

      target.x,

      target.y

    );

    const vulnerable =

      targetEdge <

      A.edgeAvoidanceDistance;

    const aggressive =

      this.difficulty.aggression *

      this.personality.aggression;

    const ram =

      target.protection <= 0 &&

      gap < 160 &&

      Math.random() <

        clamp(

          aggressive *

          (vulnerable ? 1.0 : 0.45),

          0,

          1

        );

    if (ram) {

      // Aim slightly ahead of a moving
      // opponent when attempting a ram.

      destination = {

        x:

          target.x +

          target.vx * 0.15,

        y:

          target.y +

          target.vy * 0.15

      };

      this.behavior = "ramming";

    } else {

      destination = attackPosition(

        world,

        player,

        target

      );

      this.behavior = "positioning";
    }

    this.destination = destination;

    const movement = chooseMovement(

      world,

      player,

      destination,

      this.difficulty,

      this.personality

    );

    if (!movement) {

      return false;
    }

    this.pendingShot = null;

    return launchPlayer(

      world,

      player,

      movement.directionX,

      movement.directionY,

      movement.strength

    );
  }

  // ------------------------------------------------
  // Main tactical decision
  // ------------------------------------------------

  think(
    world,
    player,
    activatePowerup
  ) {

    if (!player.alive) return;

    const target = selectTarget(

      world,

      player,

      this.personality,

      this.targetId

    );

    this.targetId =

      target?.id ?? null;

    // Survival takes priority over attack.

    if (this.needsRecovery(world, player)) {

      this.attemptPowerup(

        world,

        player,

        target,

        activatePowerup

      );

      this.recover(

        world,

        player

      );

      return;
    }

    // Activate collected power-ups.

    this.attemptPowerup(

      world,

      player,

      target,

      activatePowerup

    );

    // Finish aiming before choosing
    // another movement action.

    if (this.pendingShot) {

      return;
    }

    // Contest available power-ups.

    if (

      this.attemptCapsule(

        world,

        player

      )

    ) {

      return;
    }

    if (!target) {

      this.behavior = "idle";

      return;
    }

    // Fire when a viable shot exists.

    if (

      this.attemptShot(

        world,

        player,

        target

      )

    ) {

      return;
    }

    // Otherwise move into a better
    // attacking position.

    if (

      this.attemptMovement(

        world,

        player,

        target

      )

    ) {

      return;
    }

    // Maintain directional awareness
    // while movement is recharging.

    const direction = normalize(

      target.x - player.x,

      target.y - player.y

    );

    setPlayerFacing(

      player,

      direction.x,

      direction.y

    );

    this.behavior = "tracking";
  }

  // ------------------------------------------------
  // Diagnostics
  // ------------------------------------------------

  getDebugState() {

    return {

      playerId: this.playerId,

      difficulty: this.difficultyName,

      behavior: this.behavior,

      targetId: this.targetId,

      destination: this.destination

        ? { ...this.destination }

        : null,

      pendingShot: this.pendingShot

        ? { ...this.pendingShot }

        : null,

      reactionTimer: this.reactionTimer

    };
  }
}

// --------------------------------------------------
// AI manager
// --------------------------------------------------

export class AIManager {

  constructor(
    difficulty = A.defaultDifficulty
  ) {

    this.difficulty =

      A.difficulties[difficulty]

        ? difficulty

        : A.defaultDifficulty;

    this.controllers = [];
  }

  // ------------------------------------------------
  // Create computer opponents
  // ------------------------------------------------

  initialize(players = []) {

    this.controllers = [];

    const personalities = [

      PERSONALITIES.aggressive,

      PERSONALITIES.tactical,

      PERSONALITIES.opportunistic

    ];

    const opponents = players.filter(

      player => !player.human

    );

    for (

      let i = 0;

      i < opponents.length;

      i++

    ) {

      const personality =

        personalities[

          i % personalities.length

        ];

      this.controllers.push(

        new AIController(

          opponents[i].id,

          this.difficulty,

          personality

        )

      );
    }
  }

  // ------------------------------------------------
  // Update all computer opponents
  // ------------------------------------------------

  update(
    world,
    dt,
    activatePowerup = null
  ) {

    if (!world) return;

    for (

      const controller of

      this.controllers

    ) {

      controller.update(

        world,

        dt,

        activatePowerup

      );
    }
  }

  // ------------------------------------------------
  // Change difficulty
  // ------------------------------------------------

  setDifficulty(difficulty) {

    if (!A.difficulties[difficulty]) {

      return false;
    }

    this.difficulty = difficulty;

    for (

      const controller of

      this.controllers

    ) {

      controller.setDifficulty(

        difficulty

      );
    }

    return true;
  }

  // ------------------------------------------------
  // Reset opponent behavior
  // ------------------------------------------------

  reset() {

    for (

      const controller of

      this.controllers

    ) {

      controller.reset();
    }
  }

  // ------------------------------------------------
  // Diagnostics
  // ------------------------------------------------

  getDebugState() {

    return {

      difficulty: this.difficulty,

      opponents: this.controllers.map(

        controller =>

          controller.getDebugState()

      )

    };
  }

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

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

  const manager = new AIManager(

    difficulty

  );

  manager.initialize(players);

  return manager;
}
