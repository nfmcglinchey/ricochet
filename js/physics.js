/**
 * RICOCHET
 * Physics and Combat Engine
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  isOnPlatform,
  distanceToEdge,
  closestPointOnSegment,
  getInwardDirection
} from "./arenas.js";

const P = CONFIG.player;
const M = CONFIG.movement;
const B = CONFIG.projectile;
const I = CONFIG.instability;
const R = CONFIG.ricochet;
const C = CONFIG.contraction;
const U = CONFIG.powerups;

const EPSILON = 0.000001;

// ==========================================
// VECTOR UTILITIES
// ==========================================

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function magnitude(x, y) {
  return Math.hypot(x, y);
}

export function normalize(x, y) {
  const length = Math.hypot(x, y);

  if (length < EPSILON) {
    return { x: 0, y: 0 };
  }

  return {
    x: x / length,
    y: y / length
  };
}

export function distance(a, b) {
  return Math.hypot(
    a.x - b.x,
    a.y - b.y
  );
}

export function rotateVector(x, y, angle) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);

  return {
    x: x * cosine - y * sine,
    y: x * sine + y * cosine
  };
}

export function limitSpeed(body, maximum) {
  const speed = Math.hypot(
    body.vx,
    body.vy
  );

  if (speed > maximum && speed > EPSILON) {
    const ratio = maximum / speed;

    body.vx *= ratio;
    body.vy *= ratio;
  }
}

function limitVector(x, y, maximum) {
  const speed = Math.hypot(x, y);

  if (speed <= maximum || speed < EPSILON) {
    return { x, y };
  }

  const ratio = maximum / speed;

  return {
    x: x * ratio,
    y: y * ratio
  };
}

function isValidVector(x, y) {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y)
  );
}

// ==========================================
// PLAYER CREATION
// ==========================================

export function createPlayer(identity, spawn) {
  const facing = normalize(
    CONFIG.world.centerX - spawn.x,
    CONFIG.world.centerY - spawn.y
  );

  return {
    id: identity.id,
    name: identity.name,
    color: identity.color,
    human: Boolean(identity.human),

    x: spawn.x,
    y: spawn.y,

    vx: 0,
    vy: 0,

    driveVX: 0,
    driveVY: 0,

    externalVX: 0,
    externalVY: 0,

    inputX: 0,
    inputY: 0,
    inputStrength: 0,

    facingX: facing.x || 0,
    facingY: facing.y || 0,

    facingAngle: Math.atan2(
      facing.y,
      facing.x
    ),

    radius: P.radius,
    baseRadius: P.radius,

    mass: P.mass,
    baseMass: P.mass,

    alive: true,
    eliminated: false,

    eliminationTime: null,
    eliminatedBy: null,

    lastHitBy: null,
    lastHitTime: -Infinity,

    instability: I.initialValue,

    impactRecovery: 0,
    stationaryTime: 0,

    edgeProtected: false,

    impulseCooldown: 0,
    fireCooldown: 0,

    ammo: B.maxAmmo,
    ammoRecharge: 0,

    protection: P.spawnProtection,

    powerup: null,
    activePowerup: null,
    powerupTime: 0,

    shieldHits: 0,

    cooldownMultiplier: 1,
    accelerationMultiplier: 1,
    speedMultiplier: 1,

    projectileBounces: B.maxBounces,

    fallTime: 0,
    trail: [],

    score: 0,
    placement: null,

    shotsFired: 0,
    shotsHit: 0,
    bankShots: 0,
    knockouts: 0
  };
}

// ==========================================
// WORLD CREATION
// ==========================================

export function createPhysicsWorld(arena, players) {
  return {
    arena,
    previousArena: arena,

    players,
    projectiles: [],

    capsule: null,

    time: 0,
    nextProjectileId: 1,

    events: [],
    eliminationOrder: [],

    collisionDamageTimes: new Map()
  };
}

export function emitEvent(world, type, data = {}) {
  world.events.push({
    type,
    time: world.time,
    ...data
  });
}

export function drainEvents(world) {
  const events = world.events;

  world.events = [];

  return events;
}

export function getSurvivors(world) {
  return world.players.filter(
    player => player.alive
  );
}

function getPlayer(world, id) {
  return world.players.find(
    player => player.id === id
  );
}

// ==========================================
// FACING AND MOVEMENT INPUT
// ==========================================

export function setPlayerFacing(player, x, y) {
  if (!isValidVector(x, y)) {
    return false;
  }

  const direction = normalize(x, y);

  if (
    direction.x === 0 &&
    direction.y === 0
  ) {
    return false;
  }

  player.facingX = direction.x;
  player.facingY = direction.y;

  player.facingAngle = Math.atan2(
    direction.y,
    direction.x
  );

  return true;
}

export function getPlayerFacing(player) {
  const direction = normalize(
    player.facingX ?? 0,
    player.facingY ?? -1
  );

  if (
    direction.x === 0 &&
    direction.y === 0
  ) {
    return { x: 0, y: -1 };
  }

  return direction;
}

export function setMovementInput(
  player,
  x,
  y,
  strength = null
) {
  if (
    !player?.alive ||
    !isValidVector(x, y)
  ) {
    return false;
  }

  const length = Math.hypot(x, y);

  const amount = clamp(
    strength === null ? length : strength,
    0,
    1
  );

  if (
    length < EPSILON ||
    amount < M.minimumInput
  ) {
    clearMovementInput(player);

    return false;
  }

  const direction = normalize(x, y);

  player.inputX = direction.x;
  player.inputY = direction.y;
  player.inputStrength = amount;

  if (M.facingFollowsInput) {
    setPlayerFacing(
      player,
      direction.x,
      direction.y
    );
  }

  return true;
}

export function clearMovementInput(player) {
  if (!player) return;

  player.inputX = 0;
  player.inputY = 0;
  player.inputStrength = 0;
}

export function stopPlayerMovement(player) {
  clearMovementInput(player);

  player.driveVX = 0;
  player.driveVY = 0;

  synchronizeVelocity(player);
}

function synchronizeVelocity(player) {
  player.vx =
    player.driveVX +
    player.externalVX;

  player.vy =
    player.driveVY +
    player.externalVY;
}

function limitPlayerVelocity(player) {
  const speed = Math.hypot(
    player.vx,
    player.vy
  );

  if (
    speed > M.maximumTotalSpeed &&
    speed > EPSILON
  ) {
    const ratio =
      M.maximumTotalSpeed / speed;

    player.driveVX *= ratio;
    player.driveVY *= ratio;

    player.externalVX *= ratio;
    player.externalVY *= ratio;

    synchronizeVelocity(player);
  }
}

// ==========================================
// INSTABILITY
// ==========================================

export function getInstabilityMultiplier(player) {
  if (!I.enabled) {
    return 1;
  }

  return clamp(
    1 +
      (player.instability ?? 0) *
      I.knockbackPerPercent,

    1,
    I.maximumKnockbackMultiplier
  );
}

export function addInstability(
  world,
  player,
  amount,
  attackerId = null
) {
  if (
    !I.enabled ||
    !player.alive ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return 0;
  }

  const previous =
    player.instability ?? 0;

  player.instability = clamp(
    previous + amount,
    0,
    I.maximumValue
  );

  const added =
    player.instability - previous;

  if (added > 0) {
    emitEvent(world, "instability", {
      playerId: player.id,
      attackerId,

      amount: added,
      instability: player.instability,

      x: player.x,
      y: player.y
    });
  }

  return added;
}

// ==========================================
// IMPULSES AND KNOCKBACK
// ==========================================

export function applyImpulse(body, ix, iy) {
  if (
    !isValidVector(ix, iy) ||
    !Number.isFinite(body.mass) ||
    body.mass <= EPSILON
  ) {
    return false;
  }

  if (
    Number.isFinite(body.externalVX) &&
    Number.isFinite(body.driveVX)
  ) {
    body.driveVX += ix / body.mass;
    body.driveVY += iy / body.mass;

    synchronizeVelocity(body);
    limitPlayerVelocity(body);
  } else {
    body.vx += ix / body.mass;
    body.vy += iy / body.mass;
  }

  return true;
}

function applyExternalImpulse(
  player,
  ix,
  iy
) {
  if (
    !isValidVector(ix, iy) ||
    player.mass <= EPSILON
  ) {
    return false;
  }

  player.externalVX += ix / player.mass;
  player.externalVY += iy / player.mass;

  const limited = limitVector(
    player.externalVX,
    player.externalVY,
    P.maximumImpactSpeed
  );

  player.externalVX = limited.x;
  player.externalVY = limited.y;

  player.impactRecovery =
    M.impactRecoveryDuration;

  synchronizeVelocity(player);
  limitPlayerVelocity(player);

  return true;
}

function recordHit(world, player, attackerId) {
  if (
    attackerId === null ||
    attackerId === undefined ||
    attackerId === player.id
  ) {
    return;
  }

  player.lastHitBy = attackerId;
  player.lastHitTime = world.time;
}

function absorbShield(world, player) {
  if (player.shieldHits <= 0) {
    return false;
  }

  player.shieldHits--;

  if (
    player.shieldHits <= 0 &&
    player.activePowerup === "shield"
  ) {
    player.activePowerup = null;
    player.powerupTime = 0;
  }

  emitEvent(world, "shield", {
    playerId: player.id,
    x: player.x,
    y: player.y
  });

  return true;
}

export function applyKnockback(
  world,
  player,
  ix,
  iy,
  attackerId = null,
  instabilityAmount = 0
) {
  if (
    !player.alive ||
    !isValidVector(ix, iy)
  ) {
    return false;
  }

  if (player.protection > 0) {
    return false;
  }

  if (absorbShield(world, player)) {
    return false;
  }

  const multiplier =
    getInstabilityMultiplier(player);

  applyExternalImpulse(
    player,
    ix * multiplier,
    iy * multiplier
  );

  recordHit(
    world,
    player,
    attackerId
  );

  addInstability(
    world,
    player,
    instabilityAmount,
    attackerId
  );

  return true;
}

// ==========================================
// LEGACY MOVEMENT COMPATIBILITY
// ==========================================

export function launchPlayer(
  world,
  player,
  directionX,
  directionY,
  strength = 1
) {
  if (
    !player.alive ||
    !Number.isFinite(strength)
  ) {
    return false;
  }

  return setMovementInput(
    player,
    directionX,
    directionY,
    strength
  );
}

// ==========================================
// CONTINUOUS ACCELERATION
// ==========================================

function updateDriveVelocity(player, dt) {
  const active =
    player.inputStrength >= M.minimumInput;

  let acceleration =
    M.acceleration;

  let maximumSpeed =
    M.maximumDriveSpeed;

  if (player.activePowerup === "turbo") {
    acceleration *=
      U.types.turbo.accelerationMultiplier;

    maximumSpeed *=
      U.types.turbo.speedMultiplier;
  }

  if (player.impactRecovery > 0) {
    acceleration *=
      M.impactControlReduction;
  }

  const friction = active
    ? M.activeFriction
    : M.coastFriction;

  const damping = Math.exp(
    -friction * dt
  );

  player.driveVX *= damping;
  player.driveVY *= damping;

  if (active) {
    const strength = Math.pow(
      player.inputStrength,
      M.responseExponent
    );

    player.driveVX +=
      player.inputX *
      acceleration *
      strength *
      dt;

    player.driveVY +=
      player.inputY *
      acceleration *
      strength *
      dt;
  }

  const limited = limitVector(
    player.driveVX,
    player.driveVY,
    maximumSpeed
  );

  player.driveVX = limited.x;
  player.driveVY = limited.y;

  if (
    !active &&
    Math.hypot(
      player.driveVX,
      player.driveVY
    ) < P.minimumSpeed
  ) {
    player.driveVX = 0;
    player.driveVY = 0;
  }
}

function updateExternalVelocity(
  player,
  arena,
  dt
) {
  const friction =
    M.impactFriction *
    (arena.frictionMultiplier ?? 1);

  const damping = Math.exp(
    -friction * dt
  );

  player.externalVX *= damping;
  player.externalVY *= damping;

  if (
    Math.hypot(
      player.externalVX,
      player.externalVY
    ) < P.minimumSpeed
  ) {
    player.externalVX = 0;
    player.externalVY = 0;
  }
}

// ==========================================
// EDGE PROTECTION
// ==========================================

function edgeProtectionEnabled(arena) {
  if (!M.edgeProtectionEnabled) {
    return false;
  }

  if (
    arena.contracting &&
    C.disableEdgeProtection
  ) {
    return false;
  }

  return true;
}

function movementPositionAllowed(
  arena,
  x,
  y,
  clearance
) {
  if (!isOnPlatform(arena, x, y)) {
    return false;
  }

  return (
    clearance <= 0 ||
    distanceToEdge(arena, x, y) >=
      clearance - EPSILON
  );
}

function protectedDisplacement(
  arena,
  player,
  dx,
  dy
) {
  const startX = player.x;
  const startY = player.y;

  if (
    !isOnPlatform(
      arena,
      startX,
      startY
    )
  ) {
    return;
  }

  const currentClearance =
    distanceToEdge(
      arena,
      startX,
      startY
    );

  const desiredClearance =
    player.radius +
    M.edgeSafetyMargin;

  const clearance = Math.min(
    currentClearance,
    desiredClearance
  );

  const targetX = startX + dx;
  const targetY = startY + dy;

  if (
    movementPositionAllowed(
      arena,
      targetX,
      targetY,
      clearance
    )
  ) {
    player.x = targetX;
    player.y = targetY;

    return;
  }

  player.edgeProtected = true;

  let low = 0;
  let high = 1;

  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;

    if (
      movementPositionAllowed(
        arena,
        startX + dx * middle,
        startY + dy * middle,
        clearance
      )
    ) {
      low = middle;
    } else {
      high = middle;
    }
  }

  player.x = startX + dx * low;
  player.y = startY + dy * low;

  const inward = getInwardDirection(
    arena,
    player.x,
    player.y
  );

  const normalVelocity =
    player.driveVX * inward.x +
    player.driveVY * inward.y;

  if (normalVelocity < 0) {
    player.driveVX -=
      normalVelocity * inward.x;

    player.driveVY -=
      normalVelocity * inward.y;
  }

  if (M.boundarySlideEnabled) {
    const remaining = 1 - low;

    const slideX =
      player.x +
      (
        dx -
        (dx * inward.x + dy * inward.y) *
        inward.x
      ) * remaining;

    const slideY =
      player.y +
      (
        dy -
        (dx * inward.x + dy * inward.y) *
        inward.y
      ) * remaining;

    if (
      movementPositionAllowed(
        arena,
        slideX,
        slideY,
        clearance
      )
    ) {
      player.x = slideX;
      player.y = slideY;
    }
  }
}

function movePlayer(world, player, dt) {
  const arena = world.arena;

  player.edgeProtected = false;

  if (
    !isOnPlatform(
      arena,
      player.x,
      player.y
    )
  ) {
    eliminatePlayer(world, player);

    return;
  }

  updateDriveVelocity(player, dt);

  updateExternalVelocity(
    player,
    arena,
    dt
  );

  synchronizeVelocity(player);
  limitPlayerVelocity(player);

  const driveX = player.driveVX * dt;
  const driveY = player.driveVY * dt;

  if (
    edgeProtectionEnabled(arena) &&
    M.protectSelfMovement
  ) {
    protectedDisplacement(
      arena,
      player,
      driveX,
      driveY
    );
  } else {
    player.x += driveX;
    player.y += driveY;
  }

  // External momentum is deliberately
  // not protected by the platform edge.

  player.x += player.externalVX * dt;
  player.y += player.externalVY * dt;

  synchronizeVelocity(player);

  if (
    !isOnPlatform(
      arena,
      player.x,
      player.y
    )
  ) {
    eliminatePlayer(world, player);
  }
}

// ==========================================
// AMMUNITION
// ==========================================

function rechargeAmmo(player, amount) {
  if (player.ammo >= B.maxAmmo) {
    player.ammoRecharge = 0;

    return;
  }

  player.ammoRecharge += amount;

  while (
    player.ammoRecharge >=
      B.ammoRechargeInterval &&
    player.ammo < B.maxAmmo
  ) {
    player.ammo++;

    player.ammoRecharge -=
      B.ammoRechargeInterval;
  }

  if (player.ammo >= B.maxAmmo) {
    player.ammoRecharge = 0;
  }
}

function rewardSuccessfulHit(
  player,
  bounces = 0
) {
  if (!player?.alive) {
    return;
  }

  let bonus =
    B.successfulHitRechargeBonus;

  if (R.enabled && bounces > 0) {
    bonus +=
      bounces *
      R.rechargeBonusPerBounce;
  }

  rechargeAmmo(player, bonus);
}

// ==========================================
// PROJECTILE CREATION
// ==========================================

function createProjectile(
  world,
  player,
  directionX,
  directionY
) {
  const direction = normalize(
    directionX,
    directionY
  );

  const offset =
    player.radius +
    B.radius +
    2;

  return {
    id: world.nextProjectileId++,

    ownerId: player.id,

    x: player.x + direction.x * offset,
    y: player.y + direction.y * offset,

    vx: direction.x * B.speed,
    vy: direction.y * B.speed,

    radius: B.radius,
    mass: B.mass,

    alive: true,

    age: 0,
    lifetime: B.lifetime,

    bounces: 0,

    maxBounces:
      player.projectileBounces ??
      B.maxBounces,

    trail: [],

    lastBarrier: null,
    bounceCooldown: 0
  };
}

export function fireProjectile(
  world,
  player,
  directionX,
  directionY
) {
  if (
    !player?.alive ||
    player.fireCooldown > EPSILON ||
    player.ammo <= 0 ||
    !isValidVector(
      directionX,
      directionY
    )
  ) {
    return false;
  }

  const direction = normalize(
    directionX,
    directionY
  );

  if (
    direction.x === 0 &&
    direction.y === 0
  ) {
    return false;
  }

  const multishot =
    player.activePowerup === "multishot";

  const count = multishot
    ? U.types.multishot.projectileCount
    : 1;

  if (
    world.projectiles.length + count >
    CONFIG.simulation.maxProjectiles
  ) {
    return false;
  }

  setPlayerFacing(
    player,
    direction.x,
    direction.y
  );

  for (let i = 0; i < count; i++) {
    const angle = multishot
      ? (
          i - (count - 1) / 2
        ) * U.types.multishot.spreadAngle
      : 0;

    const shot = rotateVector(
      direction.x,
      direction.y,
      angle
    );

    const projectile = createProjectile(
      world,
      player,
      shot.x,
      shot.y
    );

    // Start at the player's center if
    // the muzzle overlaps an obstacle.

    for (const wall of world.arena.barriers) {
      const closest = closestPointOnSegment(
        projectile.x,
        projectile.y,
        wall.x1,
        wall.y1,
        wall.x2,
        wall.y2
      );

      if (
        Math.hypot(
          projectile.x - closest.x,
          projectile.y - closest.y
        ) <
        projectile.radius +
        wall.thickness / 2
      ) {
        projectile.x = player.x;
        projectile.y = player.y;

        break;
      }
    }

    world.projectiles.push(projectile);
  }

  // Recoil belongs to self-controlled
  // momentum, not opponent knockback.

  applyImpulse(
    player,
    -direction.x * B.recoilStrength,
    -direction.y * B.recoilStrength
  );

  player.ammo--;

  player.fireCooldown =
    B.fireCooldown *
    player.cooldownMultiplier;

  player.shotsFired++;

  emitEvent(world, "fire", {
    playerId: player.id,

    x: player.x,
    y: player.y,

    directionX: direction.x,
    directionY: direction.y,

    multishot
  });

  return true;
}

export function fireForward(world, player) {
  const direction =
    getPlayerFacing(player);

  return fireProjectile(
    world,
    player,
    direction.x,
    direction.y
  );
}

// ==========================================
// CIRCLE COLLISION SOLVER
// ==========================================

export function resolveCircleCollision(
  a,
  b,
  restitution = P.restitution
) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;

  let length = Math.hypot(dx, dy);

  const combinedRadius =
    a.radius + b.radius;

  if (length >= combinedRadius) {
    return 0;
  }

  let nx;
  let ny;

  if (length < EPSILON) {
    const relative = normalize(
      a.vx - b.vx,
      a.vy - b.vy
    );

    nx = relative.x || 1;
    ny = relative.y || 0;

    length = 0;
  } else {
    nx = dx / length;
    ny = dy / length;
  }

  const inverseA =
    a.mass > EPSILON
      ? 1 / a.mass
      : 0;

  const inverseB =
    b.mass > EPSILON
      ? 1 / b.mass
      : 0;

  const inverseTotal =
    inverseA + inverseB;

  if (inverseTotal <= EPSILON) {
    return 0;
  }

  const overlap =
    combinedRadius - length;

  const correction =
    Math.max(0, overlap - 0.01) /
    inverseTotal;

  a.x -= nx * correction * inverseA;
  a.y -= ny * correction * inverseA;

  b.x += nx * correction * inverseB;
  b.y += ny * correction * inverseB;

  const relativeVX = b.vx - a.vx;
  const relativeVY = b.vy - a.vy;

  const normalVelocity =
    relativeVX * nx +
    relativeVY * ny;

  if (normalVelocity >= 0) {
    return 0;
  }

  const impulse =
    -(1 + restitution) *
    normalVelocity /
    inverseTotal;

  a.vx -= nx * impulse * inverseA;
  a.vy -= ny * impulse * inverseA;

  b.vx += nx * impulse * inverseB;
  b.vy += ny * impulse * inverseB;

  return impulse;
}

// ==========================================
// PLAYER COLLISIONS
// ==========================================

function collisionKey(a, b) {
  return a.id < b.id
    ? `${a.id}:${b.id}`
    : `${b.id}:${a.id}`;
}

function resolvePlayerCollision(world, a, b) {
  if (!a.alive || !b.alive) {
    return;
  }

  if (
    distance(a, b) >=
    a.radius + b.radius
  ) {
    return;
  }

  const previousA = {
    x: a.x,
    y: a.y,
    vx: a.vx,
    vy: a.vy
  };

  const previousB = {
    x: b.x,
    y: b.y,
    vx: b.vx,
    vy: b.vy
  };

  const impulse = resolveCircleCollision(
    a,
    b,
    P.restitution
  );

  const deltaA = {
    x: a.vx - previousA.vx,
    y: a.vy - previousA.vy
  };

  const deltaB = {
    x: b.vx - previousB.vx,
    y: b.vy - previousB.vy
  };

  synchronizeVelocity(a);
  synchronizeVelocity(b);

  if (impulse <= EPSILON) {
    return;
  }

  const key = collisionKey(a, b);

  const previousDamage =
    world.collisionDamageTimes.get(key) ??
    -Infinity;

  const canDamage =
    impulse >= I.minimumCollisionStrength &&
    world.time - previousDamage >=
      I.collisionDamageCooldown;

  const instabilityAmount = canDamage
    ? (
        impulse >= I.heavyCollisionThreshold
          ? I.heavyCollisionHit
          : I.collisionHit
      )
    : 0;

  if (canDamage) {
    world.collisionDamageTimes.set(
      key,
      world.time
    );
  }

  const hitA = applyKnockback(
    world,
    a,
    deltaA.x * a.mass,
    deltaA.y * a.mass,
    b.id,
    instabilityAmount
  );

  const hitB = applyKnockback(
    world,
    b,
    deltaB.x * b.mass,
    deltaB.y * b.mass,
    a.id,
    instabilityAmount
  );

  if (
    !hitA &&
    !isOnPlatform(world.arena, a.x, a.y)
  ) {
    a.x = previousA.x;
    a.y = previousA.y;
  }

  if (
    !hitB &&
    !isOnPlatform(world.arena, b.x, b.y)
  ) {
    b.x = previousB.x;
    b.y = previousB.y;
  }

  if (
    impulse >= I.minimumCollisionStrength
  ) {
    emitEvent(world, "collision", {
      playerA: a.id,
      playerB: b.id,

      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,

      strength: impulse
    });
  }
}

// ==========================================
// BARRIER COLLISIONS
// ==========================================

export function resolveBarrierCollision(
  body,
  wall,
  restitution = P.wallRestitution
) {
  const closest = closestPointOnSegment(
    body.x,
    body.y,
    wall.x1,
    wall.y1,
    wall.x2,
    wall.y2
  );

  const dx = body.x - closest.x;
  const dy = body.y - closest.y;

  const length = Math.hypot(dx, dy);

  const requiredDistance =
    body.radius +
    wall.thickness / 2;

  if (length >= requiredDistance) {
    return false;
  }

  let nx;
  let ny;

  if (length < EPSILON) {
    const normal = normalize(
      -(wall.y2 - wall.y1),
      wall.x2 - wall.x1
    );

    nx = normal.x;
    ny = normal.y;

    if (
      body.vx * nx +
      body.vy * ny > 0
    ) {
      nx = -nx;
      ny = -ny;
    }
  } else {
    nx = dx / length;
    ny = dy / length;
  }

  const correction =
    requiredDistance - length + 0.01;

  body.x += nx * correction;
  body.y += ny * correction;

  const normalVelocity =
    body.vx * nx +
    body.vy * ny;

  if (normalVelocity >= 0) {
    return false;
  }

  body.vx -=
    (1 + restitution) *
    normalVelocity *
    nx;

  body.vy -=
    (1 + restitution) *
    normalVelocity *
    ny;

  return true;
}

function resolvePlayerBarrier(
  world,
  player,
  wall
) {
  const previousX = player.x;
  const previousY = player.y;

  const previousVX = player.vx;
  const previousVY = player.vy;

  const bounced = resolveBarrierCollision(
    player,
    wall,
    P.wallRestitution
  );

  if (bounced) {
    const closest = closestPointOnSegment(
      player.x,
      player.y,
      wall.x1,
      wall.y1,
      wall.x2,
      wall.y2
    );

    const normal = normalize(
      player.x - closest.x,
      player.y - closest.y
    );

    const driveNormal =
      player.driveVX * normal.x +
      player.driveVY * normal.y;

    const impactNormal =
      player.externalVX * normal.x +
      player.externalVY * normal.y;

    if (driveNormal < 0) {
      player.driveVX -=
        (1 + P.wallRestitution) *
        driveNormal *
        normal.x;

      player.driveVY -=
        (1 + P.wallRestitution) *
        driveNormal *
        normal.y;
    }

    if (impactNormal < 0) {
      player.externalVX -=
        (1 + P.wallRestitution) *
        impactNormal *
        normal.x;

      player.externalVY -=
        (1 + P.wallRestitution) *
        impactNormal *
        normal.y;
    }

    synchronizeVelocity(player);

    const strength = Math.hypot(
      player.vx - previousVX,
      player.vy - previousVY
    );

    if (strength > 100) {
      emitEvent(world, "wallImpact", {
        playerId: player.id,
        x: player.x,
        y: player.y,
        strength
      });
    }
  }

  if (
    edgeProtectionEnabled(world.arena) &&
    !isOnPlatform(
      world.arena,
      player.x,
      player.y
    )
  ) {
    player.x = previousX;
    player.y = previousY;
  }
}

// ==========================================
// PROJECTILE HIT DETECTION
// ==========================================

function segmentCircleHit(
  x1,
  y1,
  x2,
  y2,
  body,
  radius
) {
  const closest = closestPointOnSegment(
    body.x,
    body.y,
    x1,
    y1,
    x2,
    y2
  );

  return (
    Math.hypot(
      body.x - closest.x,
      body.y - closest.y
    ) <= radius
  );
}

function handleProjectileHit(
  world,
  projectile,
  player
) {
  projectile.alive = false;

  const owner = getPlayer(
    world,
    projectile.ownerId
  );

  if (player.id === projectile.ownerId) {
    if (!B.selfRicochetDamage) {
      return;
    }

    applyImpulse(
      player,
      projectile.vx *
        projectile.mass *
        B.impactMultiplier,

      projectile.vy *
        projectile.mass *
        B.impactMultiplier
    );

    return;
  }

  const bankShot =
    R.enabled &&
    projectile.bounces >=
      R.minimumBouncesForBonus;

  const bonus = bankShot
    ? Math.min(
        projectile.bounces *
          R.impactBonusPerBounce,

        R.maximumImpactBonus
      )
    : 0;

  const instabilityBonus = bankShot
    ? Math.min(
        projectile.bounces *
          R.instabilityBonusPerBounce,

        R.maximumInstabilityBonus
      )
    : 0;

  const direction = normalize(
    projectile.vx,
    projectile.vy
  );

  const speed = Math.hypot(
    projectile.vx,
    projectile.vy
  );

  const strength = Math.max(
    B.minimumImpactStrength,

    speed *
      projectile.mass *
      B.impactMultiplier
  ) * (1 + bonus);

  const hit = applyKnockback(
    world,
    player,

    direction.x * strength,
    direction.y * strength,

    projectile.ownerId,

    I.projectileHit +
      instabilityBonus
  );

  if (!hit) {
    return;
  }

  if (owner) {
    owner.shotsHit++;

    rewardSuccessfulHit(
      owner,
      projectile.bounces
    );
  }

  emitEvent(world, "projectileHit", {
    playerId: player.id,
    attackerId: projectile.ownerId,

    x: player.x,
    y: player.y,

    strength,
    instability: player.instability,

    bounces: projectile.bounces,
    bankShot
  });

  if (bankShot) {
    if (owner) {
      owner.bankShots++;
    }

    emitEvent(
      world,

      projectile.bounces >= 2
        ? "doubleRicochet"
        : "bankShot",

      {
        playerId: projectile.ownerId,
        targetId: player.id,

        x: player.x,
        y: player.y,

        bounces: projectile.bounces,
        strength
      }
    );
  }
}

// ==========================================
// PROJECTILE SIMULATION
// ==========================================

function updateProjectile(
  world,
  projectile,
  dt
) {
  projectile.age += dt;

  projectile.bounceCooldown = Math.max(
    0,
    projectile.bounceCooldown - dt
  );

  if (
    projectile.age >= projectile.lifetime
  ) {
    projectile.alive = false;

    return;
  }

  const travel =
    Math.hypot(
      projectile.vx,
      projectile.vy
    ) * dt;

  const steps = Math.max(
    1,
    Math.ceil(travel / 2)
  );

  const substep = dt / steps;

  for (
    let step = 0;
    step < steps && projectile.alive;
    step++
  ) {
    const previousX = projectile.x;
    const previousY = projectile.y;

    projectile.x +=
      projectile.vx * substep;

    projectile.y +=
      projectile.vy * substep;

    for (
      let i = 0;
      i < world.arena.barriers.length;
      i++
    ) {
      const wall =
        world.arena.barriers[i];

      const bounced =
        resolveBarrierCollision(
          projectile,
          wall,
          B.restitution
        );

      if (!bounced) {
        continue;
      }

      const repeatedBounce =
        projectile.lastBarrier === i &&
        projectile.bounceCooldown > 0;

      if (!repeatedBounce) {
        projectile.bounces++;

        projectile.lastBarrier = i;
        projectile.bounceCooldown = 0.025;

        emitEvent(world, "ricochet", {
          playerId: projectile.ownerId,

          x: projectile.x,
          y: projectile.y,

          bounces: projectile.bounces
        });
      }

      if (
        projectile.bounces >
        projectile.maxBounces
      ) {
        projectile.alive = false;

        break;
      }
    }

    if (!projectile.alive) {
      break;
    }

    if (
      !isOnPlatform(
        world.arena,
        projectile.x,
        projectile.y
      )
    ) {
      projectile.alive = false;

      break;
    }

    for (const player of world.players) {
      if (!player.alive) {
        continue;
      }

      if (
        player.id === projectile.ownerId &&
        (
          projectile.age <
            B.ownerImmunityDuration ||
          projectile.bounces === 0
        )
      ) {
        continue;
      }

      if (
        segmentCircleHit(
          previousX,
          previousY,

          projectile.x,
          projectile.y,

          player,

          player.radius +
          projectile.radius
        )
      ) {
        handleProjectileHit(
          world,
          projectile,
          player
        );

        break;
      }
    }

    if (!projectile.alive) {
      break;
    }

    const capsule = world.capsule;

    if (
      capsule?.alive &&
      segmentCircleHit(
        previousX,
        previousY,

        projectile.x,
        projectile.y,

        capsule,

        capsule.radius +
        projectile.radius
      )
    ) {
      applyImpulse(
        capsule,

        projectile.vx *
          projectile.mass,

        projectile.vy *
          projectile.mass
      );

      projectile.alive = false;

      emitEvent(world, "capsuleHit", {
        x: capsule.x,
        y: capsule.y
      });
    }
  }
}

// ==========================================
// POWER-UP CAPSULE
// ==========================================

export function createCapsule(type, position) {
  return {
    type,

    x: position.x,
    y: position.y,

    vx: 0,
    vy: 0,

    radius: U.capsuleWidth / 2,
    mass: U.capsuleMass,

    age: 0,
    alive: true
  };
}

function updateCapsule(world, dt) {
  const capsule = world.capsule;

  if (!capsule?.alive) {
    return;
  }

  capsule.age += dt;

  if (capsule.age >= U.capsuleLifetime) {
    capsule.alive = false;

    emitEvent(world, "capsuleLost", {
      reason: "expired",
      x: capsule.x,
      y: capsule.y
    });

    return;
  }

  const damping = Math.exp(-2 * dt);

  capsule.vx *= damping;
  capsule.vy *= damping;

  capsule.x += capsule.vx * dt;
  capsule.y += capsule.vy * dt;

  for (const wall of world.arena.barriers) {
    resolveBarrierCollision(
      capsule,
      wall,
      0.7
    );
  }

  if (
    !isOnPlatform(
      world.arena,
      capsule.x,
      capsule.y
    )
  ) {
    capsule.alive = false;

    emitEvent(world, "capsuleLost", {
      reason: "ringout",
      x: capsule.x,
      y: capsule.y
    });

    return;
  }

  for (const player of world.players) {
    if (!player.alive) {
      continue;
    }

    const pickupDistance =
      player.radius +
      U.pickupRadius;

    if (
      distance(player, capsule) >
      pickupDistance
    ) {
      continue;
    }

    if (
      !player.powerup &&
      !player.activePowerup
    ) {
      player.powerup = capsule.type;

      capsule.alive = false;

      emitEvent(
        world,
        "powerupCollected",
        {
          playerId: player.id,
          powerup: capsule.type,

          x: player.x,
          y: player.y
        }
      );

      return;
    }

    const previousX = player.x;
    const previousY = player.y;

    const previousVX = player.vx;
    const previousVY = player.vy;

    resolveCircleCollision(
      player,
      capsule,
      0.65
    );

    player.driveVX +=
      player.vx - previousVX;

    player.driveVY +=
      player.vy - previousVY;

    synchronizeVelocity(player);

    if (
      edgeProtectionEnabled(world.arena) &&
      !isOnPlatform(
        world.arena,
        player.x,
        player.y
      )
    ) {
      player.x = previousX;
      player.y = previousY;
    }
  }
}

// ==========================================
// RADIAL BLAST
// ==========================================

export function applyRadialBlast(
  world,
  source,
  radius,
  strength
) {
  if (!source?.alive) {
    return;
  }

  for (const player of world.players) {
    if (
      !player.alive ||
      player.id === source.id
    ) {
      continue;
    }

    const dx = player.x - source.x;
    const dy = player.y - source.y;

    const length = Math.hypot(dx, dy);

    if (length >= radius) {
      continue;
    }

    const direction = length < EPSILON
      ? { x: 1, y: 0 }
      : normalize(dx, dy);

    const falloff = clamp(
      1 - length / radius,
      0,
      1
    );

    const force =
      strength * falloff;

    applyKnockback(
      world,
      player,

      direction.x * force,
      direction.y * force,

      source.id,

      I.blastHit * falloff
    );
  }

  emitEvent(world, "blast", {
    playerId: source.id,

    x: source.x,
    y: source.y,

    radius,
    strength
  });
}

// ==========================================
// PLAYER RESOURCES
// ==========================================

function updateResources(
  world,
  player,
  dt
) {
  player.impulseCooldown = 0;

  player.fireCooldown = Math.max(
    0,
    player.fireCooldown - dt
  );

  player.protection = Math.max(
    0,
    player.protection - dt
  );

  player.impactRecovery = Math.max(
    0,
    player.impactRecovery - dt
  );

  const multiplier = Math.max(
    0.1,
    player.cooldownMultiplier
  );

  rechargeAmmo(
    player,
    dt / multiplier
  );

  if (
    I.passiveDecayEnabled &&
    world.time - player.lastHitTime > 2
  ) {
    player.instability = Math.max(
      0,

      player.instability -
        I.passiveDecayRate * dt
    );
  }

  const speed = Math.hypot(
    player.vx,
    player.vy
  );

  if (
    speed <
    CONFIG.antiCamping.stationarySpeedThreshold
  ) {
    player.stationaryTime += dt;
  } else {
    player.stationaryTime = 0;
  }
}

// ==========================================
// ELIMINATION
// ==========================================

export function eliminatePlayer(
  world,
  player,
  reason = null
) {
  if (!player.alive) {
    return false;
  }

  if (
    CONFIG.debug.invinciblePlayer &&
    player.human
  ) {
    return false;
  }

  player.alive = false;
  player.eliminated = true;

  player.eliminationTime = world.time;
  player.fallTime = 0;

  clearMovementInput(player);

  const recentHit =
    world.time - player.lastHitTime <= 4;

  const attackerId = recentHit
    ? player.lastHitBy
    : null;

  player.eliminatedBy = attackerId;

  world.eliminationOrder.push(
    player.id
  );

  const attacker = getPlayer(
    world,
    attackerId
  );

  if (
    attacker &&
    attacker.id !== player.id
  ) {
    attacker.knockouts++;
  }

  emitEvent(world, "elimination", {
    playerId: player.id,
    attackerId,

    x: player.x,
    y: player.y,

    instability: player.instability,

    reason:
      reason ??
      (
        world.arena.fullyCollapsed
          ? "collapse"
          : attackerId !== null
            ? "knockout"
            : "ringout"
      )
  });

  return true;
}

// ==========================================
// TRAILS
// ==========================================

function updateTrail(body, maximumLength) {
  if (!Array.isArray(body.trail)) {
    body.trail = [];
  }

  const previous =
    body.trail[body.trail.length - 1];

  if (
    !previous ||
    Math.hypot(
      body.x - previous.x,
      body.y - previous.y
    ) >= 2
  ) {
    body.trail.push({
      x: body.x,
      y: body.y
    });
  } else if (
    Math.hypot(body.vx, body.vy) < 5
  ) {
    body.trail.shift();
  }

  while (
    body.trail.length > maximumLength
  ) {
    body.trail.shift();
  }
}

// ==========================================
// MAIN PHYSICS STEP
// ==========================================

export function stepPhysics(
  world,
  dt = CONFIG.simulation.fixedTimeStep
) {
  if (
    !world ||
    !Number.isFinite(dt) ||
    dt <= 0
  ) {
    return;
  }

  world.time += dt;

  // Full collapse eliminates every
  // remaining player in the same step.

  if (world.arena.fullyCollapsed) {
    for (const player of world.players) {
      if (player.alive) {
        eliminatePlayer(
          world,
          player,
          "collapse"
        );
      } else {
        player.fallTime += dt;
      }
    }

    world.projectiles = [];
    world.capsule = null;

    world.previousArena = world.arena;

    return;
  }

  // Update resources and movement.

  for (const player of world.players) {
    if (!player.alive) {
      player.fallTime += dt;

      continue;
    }

    updateResources(
      world,
      player,
      dt
    );

    movePlayer(
      world,
      player,
      dt
    );
  }

  // Resolve player and barrier contacts.

  const iterations =
    CONFIG.simulation.collisionIterations;

  for (
    let iteration = 0;
    iteration < iterations;
    iteration++
  ) {
    for (
      let i = 0;
      i < world.players.length;
      i++
    ) {
      const a = world.players[i];

      if (!a.alive) {
        continue;
      }

      for (
        let j = i + 1;
        j < world.players.length;
        j++
      ) {
        const b = world.players[j];

        if (b.alive) {
          resolvePlayerCollision(
            world,
            a,
            b
          );
        }
      }

      for (const wall of world.arena.barriers) {
        resolvePlayerBarrier(
          world,
          a,
          wall
        );
      }
    }

    for (const player of world.players) {
      if (
        player.alive &&
        !isOnPlatform(
          world.arena,
          player.x,
          player.y
        )
      ) {
        eliminatePlayer(
          world,
          player
        );
      }
    }
  }

  // Simulate projectiles.

  for (const projectile of world.projectiles) {
    if (!projectile.alive) {
      continue;
    }

    updateProjectile(
      world,
      projectile,
      dt
    );

    if (projectile.alive) {
      updateTrail(
        projectile,

        CONFIG.rendering.projectileTrailLength
      );
    }
  }

  world.projectiles =
    world.projectiles.filter(
      projectile => projectile.alive
    );

  // Simulate the contested capsule.

  updateCapsule(world, dt);

  if (
    world.capsule &&
    !world.capsule.alive
  ) {
    world.capsule = null;
  }

  // Final validation and visual trails.

  for (const player of world.players) {
    if (!player.alive) {
      continue;
    }

    if (
      !isValidVector(
        player.x,
        player.y
      ) ||
      !isValidVector(
        player.vx,
        player.vy
      )
    ) {
      eliminatePlayer(
        world,
        player,
        "invalidPhysics"
      );

      continue;
    }

    if (
      !isOnPlatform(
        world.arena,
        player.x,
        player.y
      )
    ) {
      eliminatePlayer(
        world,
        player
      );

      continue;
    }

    synchronizeVelocity(player);

    limitPlayerVelocity(player);

    updateTrail(
      player,

      CONFIG.rendering.playerTrailLength
    );
  }

  world.previousArena = world.arena;
}
