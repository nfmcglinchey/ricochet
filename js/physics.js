/**
 * RICOCHET
 * Physics Engine
 * Version: 0.0.2
 *
 * Fixed-timestep movement, collisions,
 * projectiles, recoil, edge protection,
 * persistent facing and physical capsules.
 */

import { CONFIG } from "./config.js";

import {
  isOnPlatform,
  distanceToEdge,
  closestPointOnSegment
} from "./arenas.js";

const P = CONFIG.player;
const B = CONFIG.projectile;
const S = CONFIG.simulation;
const C = CONFIG.powerups;
const R = CONFIG.rendering;

const EPSILON = 0.000001;

const EDGE = Object.freeze({

  // Minimum supported portion of a ball.
  supportFraction: 0.35,

  // External momentum below this threshold
  // no longer permits a competitive ring-out.
  minimumExternalSpeed: 8,

  // Minimum outward impact speed.
  minimumKnockoutSpeed: 12,

  // Accuracy of edge boundary searches.
  searchIterations: 14,

  // Maximum collision correction per pass.
  maximumCorrection: 20

});

// --------------------------------------------------
// Mathematical utilities
// --------------------------------------------------

export function clamp(value, minimum, maximum) {

  return Math.max(
    minimum,
    Math.min(maximum, value)
  );
}

export function magnitude(x, y) {

  return Math.hypot(x, y);
}

export function normalize(x, y) {

  const length = magnitude(x, y);

  if (length < EPSILON) {

    return { x: 0, y: 0 };
  }

  return {

    x: x / length,
    y: y / length

  };
}

export function distance(a, b) {

  return magnitude(
    b.x - a.x,
    b.y - a.y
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

  const speed = magnitude(
    body.vx,
    body.vy
  );

  if (
    speed > maximum &&
    speed > EPSILON
  ) {

    const scale = maximum / speed;

    body.vx *= scale;
    body.vy *= scale;

    if (body.externalVX !== undefined) {

      body.externalVX *= scale;
      body.externalVY *= scale;
    }
  }
}

// --------------------------------------------------
// Persistent directional facing
// --------------------------------------------------

export function setPlayerFacing(
  player,
  directionX,
  directionY
) {

  if (
    !player ||
    !player.alive ||
    !Number.isFinite(directionX) ||
    !Number.isFinite(directionY)
  ) {
    return false;
  }

  const direction = normalize(
    directionX,
    directionY
  );

  if (
    magnitude(
      direction.x,
      direction.y
    ) < EPSILON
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

    player?.facingX ?? 0,

    player?.facingY ?? 1

  );

  if (
    magnitude(
      direction.x,
      direction.y
    ) < EPSILON
  ) {

    return { x: 0, y: 1 };
  }

  return direction;
}

// --------------------------------------------------
// Player creation
// --------------------------------------------------

export function createPlayer(
  identity,
  spawn
) {

  const facing = normalize(

    CONFIG.world.centerX - spawn.x,

    CONFIG.world.centerY - spawn.y

  );

  return {

    id: identity.id,
    name: identity.name,
    color: identity.color,
    human: identity.human,

    x: spawn.x,
    y: spawn.y,

    vx: 0,
    vy: 0,

    // Momentum received from external impacts.
    externalVX: 0,
    externalVY: 0,

    facingX: facing.x,
    facingY: facing.y,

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

    projectileBounces: B.maxBounces,

    edgeProtected: false,

    fallTime: 0,

    trail: [],

    score: 0,
    placement: null

  };
}

// --------------------------------------------------
// Physics world
// --------------------------------------------------

export function createPhysicsWorld(
  arena,
  players
) {

  return {

    arena,
    players,

    projectiles: [],

    capsule: null,

    time: 0,

    nextProjectileId: 1,

    events: [],

    eliminationOrder: [],

    previousArena: arena

  };
}

// --------------------------------------------------
// Event management
// --------------------------------------------------

export function emitEvent(
  world,
  type,
  data = {}
) {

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

// --------------------------------------------------
// Impulse management
// --------------------------------------------------

export function applyImpulse(
  body,
  impulseX,
  impulseY
) {

  if (
    !body ||
    !Number.isFinite(impulseX) ||
    !Number.isFinite(impulseY) ||
    !Number.isFinite(body.mass) ||
    body.mass <= EPSILON
  ) {
    return false;
  }

  body.vx += impulseX / body.mass;
  body.vy += impulseY / body.mass;

  return true;
}

function recordExternalVelocity(
  player,
  velocityX,
  velocityY
) {

  player.externalVX =
    (player.externalVX ?? 0) + velocityX;

  player.externalVY =
    (player.externalVY ?? 0) + velocityY;
}

export function applyExternalImpulse(
  world,
  player,
  impulseX,
  impulseY,
  attackerId = null
) {

  if (!player.alive) return false;

  if (!applyImpulse(
    player,
    impulseX,
    impulseY
  )) {
    return false;
  }

  recordExternalVelocity(

    player,

    impulseX / player.mass,

    impulseY / player.mass

  );

  if (
    attackerId !== null &&
    attackerId !== player.id
  ) {

    player.lastHitBy = attackerId;
    player.lastHitTime = world.time;
  }

  limitSpeed(player, P.maxSpeed);

  return true;
}

// --------------------------------------------------
// Player-controlled movement
// --------------------------------------------------

export function launchPlayer(
  world,
  player,
  directionX,
  directionY,
  strength = 1
) {

  if (
    !player ||
    !player.alive ||
    !Number.isFinite(strength)
  ) {
    return false;
  }

  const direction = normalize(
    directionX,
    directionY
  );

  if (
    !Number.isFinite(direction.x) ||
    !Number.isFinite(direction.y) ||
    magnitude(
      direction.x,
      direction.y
    ) < EPSILON
  ) {
    return false;
  }

  // Facing can change even when movement
  // is still recharging.

  setPlayerFacing(

    player,

    direction.x,

    direction.y

  );

  if (player.impulseCooldown > 0) {
    return false;
  }

  const power = clamp(

    strength,

    P.minimumImpulse,

    1

  );

  const impulse =
    P.impulseStrength * power;

  applyImpulse(

    player,

    direction.x * impulse,

    direction.y * impulse

  );

  limitSpeed(
    player,
    P.maxSpeed
  );

  player.impulseCooldown =

    P.impulseCooldown *

    player.cooldownMultiplier;

  emitEvent(world, "launch", {

    playerId: player.id,

    x: player.x,
    y: player.y

  });

  return true;
}

// --------------------------------------------------
// Platform edge protection
// --------------------------------------------------

function supportedPosition(
  arena,
  player,
  x,
  y
) {

  if (!isOnPlatform(arena, x, y)) {
    return false;
  }

  return (

    distanceToEdge(arena, x, y) >=

    player.radius * EDGE.supportFraction

  );
}

function signedClearance(arena, x, y) {

  if (!isOnPlatform(arena, x, y)) {
    return -1;
  }

  return distanceToEdge(arena, x, y);
}

function inwardDirection(
  arena,
  x,
  y,
  fallbackX = 0,
  fallbackY = 0
) {

  let best = null;
  let bestClearance = -Infinity;

  const probe = 3;

  for (let i = 0; i < 16; i++) {

    const angle = i * Math.PI / 8;

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    const clearance = signedClearance(

      arena,

      x + dx * probe,

      y + dy * probe

    );

    if (clearance > bestClearance) {

      bestClearance = clearance;

      best = { x: dx, y: dy };
    }
  }

  if (best && bestClearance >= 0) {
    return best;
  }

  return normalize(
    fallbackX,
    fallbackY
  );
}

function findSupportedBoundary(
  arena,
  player,
  startX,
  startY,
  endX,
  endY
) {

  let low = 0;
  let high = 1;

  for (
    let i = 0;
    i < EDGE.searchIterations;
    i++
  ) {

    const middle = (low + high) / 2;

    const x =

      startX +

      (endX - startX) * middle;

    const y =

      startY +

      (endY - startY) * middle;

    if (
      supportedPosition(
        arena,
        player,
        x,
        y
      )
    ) {

      low = middle;

    } else {

      high = middle;
    }
  }

  return {

    x: startX + (endX - startX) * low,

    y: startY + (endY - startY) * low

  };
}

function removeOutwardVelocity(
  player,
  inward
) {

  const totalProjection =

    player.vx * inward.x +

    player.vy * inward.y;

  if (totalProjection < 0) {

    player.vx -=
      totalProjection * inward.x;

    player.vy -=
      totalProjection * inward.y;
  }

  const externalProjection =

    player.externalVX * inward.x +

    player.externalVY * inward.y;

  if (externalProjection < 0) {

    player.externalVX -=
      externalProjection * inward.x;

    player.externalVY -=
      externalProjection * inward.y;
  }
}

function constrainPlayerMovement(
  world,
  player,
  startX,
  startY
) {

  const arena = world.arena;

  if (!player.alive) return;

  if (
    supportedPosition(
      arena,
      player,
      player.x,
      player.y
    )
  ) {

    player.edgeProtected = false;

    return;
  }

  // A player overtaken by sudden death
  // is not rescued by edge protection.

  if (
    !isOnPlatform(
      arena,
      startX,
      startY
    )
  ) {
    return;
  }

  const inward = inwardDirection(

    arena,

    startX,
    startY,

    startX - player.x,
    startY - player.y

  );

  const outwardExternalSpeed = -(

    player.externalVX * inward.x +

    player.externalVY * inward.y

  );

  const outwardTotalSpeed = -(

    player.vx * inward.x +

    player.vy * inward.y

  );

  // Only sufficient outward momentum
  // received from an external impact
  // can bypass the soft edge protection.

  const competitiveKnockout =

    outwardExternalSpeed >=
      EDGE.minimumKnockoutSpeed &&

    outwardTotalSpeed > 0;

  if (competitiveKnockout) {

    player.edgeProtected = false;

    return;
  }

  if (
    supportedPosition(
      arena,
      player,
      startX,
      startY
    )
  ) {

    const boundary = findSupportedBoundary(

      arena,

      player,

      startX,
      startY,

      player.x,
      player.y

    );

    player.x = boundary.x;
    player.y = boundary.y;

  } else {

    // Permit movement back toward safety
    // when a player is already near an edge.

    const previousClearance = signedClearance(

      arena,
      startX,
      startY

    );

    const currentClearance = signedClearance(

      arena,
      player.x,
      player.y

    );

    if (currentClearance > previousClearance) {

      player.edgeProtected = false;

      return;
    }

    player.x = startX;
    player.y = startY;
  }

  removeOutwardVelocity(
    player,
    inward
  );

  if (!player.edgeProtected) {

    emitEvent(world, "edgeProtected", {

      playerId: player.id,

      x: player.x,
      y: player.y

    });
  }

  player.edgeProtected = true;
}

// --------------------------------------------------
// Projectile creation
// --------------------------------------------------

function createProjectile(
  world,
  player,
  directionX,
  directionY
) {

  const offset =

    player.radius +

    B.radius +

    2;

  return {

    id: world.nextProjectileId++,

    ownerId: player.id,

    x: player.x + directionX * offset,

    y: player.y + directionY * offset,

    vx: directionX * B.speed + player.vx,

    vy: directionY * B.speed + player.vy,

    radius: B.radius,
    mass: B.mass,

    alive: true,

    age: 0,
    lifetime: B.lifetime,

    bounces: 0,

    maxBounces:
      player.projectileBounces ??
      B.maxBounces,

    trail: []

  };
}

// --------------------------------------------------
// Directional firing
// --------------------------------------------------

export function fireProjectile(
  world,
  player,
  directionX,
  directionY
) {

  if (
    !player ||
    !player.alive ||
    player.fireCooldown > 0 ||
    player.ammo < 1
  ) {
    return false;
  }

  let direction;

  if (

    Number.isFinite(directionX) &&

    Number.isFinite(directionY)

  ) {

    direction = normalize(
      directionX,
      directionY
    );

  } else {

    direction = getPlayerFacing(player);
  }

  if (
    magnitude(
      direction.x,
      direction.y
    ) < EPSILON
  ) {
    return false;
  }

  const multishot =

    player.activePowerup === "multishot";

  const count = multishot

    ? C.types.multishot.projectileCount

    : 1;

  if (

    world.projectiles.length + count >

    S.maxProjectiles

  ) {
    return false;
  }

  setPlayerFacing(

    player,

    direction.x,

    direction.y

  );

  const spread = multishot

    ? C.types.multishot.spreadAngle

    : 0;

  for (let i = 0; i < count; i++) {

    const angle =

      (i - (count - 1) / 2) *

      spread;

    const shot = rotateVector(

      direction.x,

      direction.y,

      angle

    );

    world.projectiles.push(

      createProjectile(

        world,

        player,

        shot.x,

        shot.y

      )

    );
  }

  // Recoil is self-generated momentum.
  // It does not grant ring-out permission.

  applyImpulse(

    player,

    -direction.x * B.recoilStrength,

    -direction.y * B.recoilStrength

  );

  limitSpeed(player, P.maxSpeed);

  player.ammo--;

  player.fireCooldown =

    B.fireCooldown *

    player.cooldownMultiplier;

  emitEvent(world, "fire", {

    playerId: player.id,

    x: player.x,
    y: player.y

  });

  return true;
}

export function fireForward(
  world,
  player
) {

  const facing = getPlayerFacing(player);

  return fireProjectile(

    world,

    player,

    facing.x,

    facing.y

  );
}

// --------------------------------------------------
// Circle collision resolution
// --------------------------------------------------

export function resolveCircleCollision(
  a,
  b,
  restitution = P.restitution
) {

  let dx = b.x - a.x;
  let dy = b.y - a.y;

  let length = magnitude(dx, dy);

  const combinedRadius =

    a.radius + b.radius;

  if (length >= combinedRadius) {
    return 0;
  }

  if (length < EPSILON) {

    dx = 1;
    dy = 0;

    length = 1;
  }

  const nx = dx / length;
  const ny = dy / length;

  const inverseA = 1 / a.mass;
  const inverseB = 1 / b.mass;

  const inverseSum =
    inverseA + inverseB;

  if (inverseSum <= EPSILON) {
    return 0;
  }

  const overlap = Math.min(

    combinedRadius - length,

    EDGE.maximumCorrection

  );

  const correction =

    Math.max(overlap - 0.01, 0) *

    0.85 /

    inverseSum;

  a.x -= correction * inverseA * nx;
  a.y -= correction * inverseA * ny;

  b.x += correction * inverseB * nx;
  b.y += correction * inverseB * ny;

  const relativeVX = b.vx - a.vx;
  const relativeVY = b.vy - a.vy;

  const closingSpeed =

    relativeVX * nx +

    relativeVY * ny;

  if (closingSpeed >= 0) {
    return 0;
  }

  const impulse =

    -(1 + restitution) *

    closingSpeed /

    inverseSum;

  const impulseX = impulse * nx;
  const impulseY = impulse * ny;

  a.vx -= impulseX * inverseA;
  a.vy -= impulseY * inverseA;

  b.vx += impulseX * inverseB;
  b.vy += impulseY * inverseB;

  return impulse;
}

// --------------------------------------------------
// Architectural barrier collisions
// --------------------------------------------------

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

  let dx = body.x - closest.x;
  let dy = body.y - closest.y;

  let length = magnitude(dx, dy);

  const minimumDistance =

    body.radius +

    wall.thickness / 2;

  if (length >= minimumDistance) {
    return false;
  }

  if (length < EPSILON) {

    const perpendicular = normalize(

      -(wall.y2 - wall.y1),

      wall.x2 - wall.x1

    );

    dx = perpendicular.x;
    dy = perpendicular.y;

    length = 1;

    if (
      body.vx * dx +
      body.vy * dy > 0
    ) {

      dx *= -1;
      dy *= -1;
    }
  }

  const nx = dx / length;
  const ny = dy / length;

  body.x =

    closest.x +

    nx * (minimumDistance + 0.01);

  body.y =

    closest.y +

    ny * (minimumDistance + 0.01);

  const projection =

    body.vx * nx +

    body.vy * ny;

  if (projection >= 0) {
    return false;
  }

  body.vx -=

    (1 + restitution) *

    projection * nx;

  body.vy -=

    (1 + restitution) *

    projection * ny;

  // Reflect the external momentum component
  // without creating new external momentum.

  if (body.externalVX !== undefined) {

    const externalProjection =

      body.externalVX * nx +

      body.externalVY * ny;

    body.externalVX -=

      (1 + restitution) *

      externalProjection * nx;

    body.externalVY -=

      (1 + restitution) *

      externalProjection * ny;
  }

  return true;
}

// --------------------------------------------------
// Shield handling
// --------------------------------------------------

function absorbShield(world, player) {

  if (player.shieldHits <= 0) {
    return false;
  }

  player.shieldHits--;

  if (player.shieldHits <= 0) {

    player.shieldHits = 0;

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

// --------------------------------------------------
// Player collision handling
// --------------------------------------------------

function collidePlayers(world, a, b) {

  if (!a.alive || !b.alive) {
    return;
  }

  const beforeA = {

    x: a.x,
    y: a.y,

    vx: a.vx,
    vy: a.vy

  };

  const beforeB = {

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

  if (impulse > EPSILON) {

    const protectedA =

      a.protection > 0 ||

      absorbShield(world, a);

    const protectedB =

      b.protection > 0 ||

      absorbShield(world, b);

    if (protectedA) {

      a.vx = beforeA.vx;
      a.vy = beforeA.vy;

    } else {

      recordExternalVelocity(

        a,

        a.vx - beforeA.vx,

        a.vy - beforeA.vy

      );

      a.lastHitBy = b.id;
      a.lastHitTime = world.time;
    }

    if (protectedB) {

      b.vx = beforeB.vx;
      b.vy = beforeB.vy;

    } else {

      recordExternalVelocity(

        b,

        b.vx - beforeB.vx,

        b.vy - beforeB.vy

      );

      b.lastHitBy = a.id;
      b.lastHitTime = world.time;
    }

    limitSpeed(a, P.maxSpeed);
    limitSpeed(b, P.maxSpeed);

    emitEvent(world, "collision", {

      playerA: a.id,
      playerB: b.id,

      x: (a.x + b.x) / 2,

      y: (a.y + b.y) / 2,

      strength: impulse

    });
  }

  constrainPlayerMovement(

    world,

    a,

    beforeA.x,
    beforeA.y

  );

  constrainPlayerMovement(

    world,

    b,

    beforeB.x,
    beforeB.y

  );
}

// --------------------------------------------------
// Swept projectile collision detection
// --------------------------------------------------

function segmentCircleHit(
  startX,
  startY,
  endX,
  endY,
  body,
  radius
) {

  const dx = endX - startX;
  const dy = endY - startY;

  const fx = startX - body.x;
  const fy = startY - body.y;

  const combinedRadius =

    body.radius + radius;

  const a = dx * dx + dy * dy;

  const b =

    2 * (fx * dx + fy * dy);

  const c =

    fx * fx +

    fy * fy -

    combinedRadius * combinedRadius;

  if (c <= 0) return 0;

  if (a < EPSILON) return null;

  const discriminant =

    b * b - 4 * a * c;

  if (discriminant < 0) {
    return null;
  }

  const root = Math.sqrt(discriminant);

  const t1 = (-b - root) / (2 * a);

  const t2 = (-b + root) / (2 * a);

  if (t1 >= 0 && t1 <= 1) {
    return t1;
  }

  if (t2 >= 0 && t2 <= 1) {
    return t2;
  }

  return null;
}

// --------------------------------------------------
// Projectile impact
// --------------------------------------------------

function hitPlayer(
  world,
  projectile,
  player
) {

  projectile.alive = false;

  if (
    player.protection > 0 ||
    absorbShield(world, player)
  ) {
    return;
  }

  const impulseX =

    projectile.vx *

    projectile.mass *

    B.impactMultiplier;

  const impulseY =

    projectile.vy *

    projectile.mass *

    B.impactMultiplier;

  // A reflected projectile hitting its own
  // shooter remains self-generated momentum.

  if (projectile.ownerId === player.id) {

    applyImpulse(
      player,
      impulseX,
      impulseY
    );

    limitSpeed(
      player,
      P.maxSpeed
    );

  } else {

    applyExternalImpulse(

      world,

      player,

      impulseX,

      impulseY,

      projectile.ownerId

    );
  }

  emitEvent(world, "projectileHit", {

    playerId: player.id,

    attackerId: projectile.ownerId,

    x: projectile.x,

    y: projectile.y

  });
}

function hitCapsule(
  world,
  projectile,
  capsule
) {

  applyImpulse(

    capsule,

    projectile.vx * projectile.mass,

    projectile.vy * projectile.mass

  );

  projectile.alive = false;

  emitEvent(world, "capsuleHit", {

    x: capsule.x,

    y: capsule.y

  });
}

// --------------------------------------------------
// Projectile simulation
// --------------------------------------------------

function updateProjectile(
  world,
  projectile,
  dt
) {

  if (!projectile.alive) return;

  projectile.age += dt;

  if (
    projectile.age >=
    projectile.lifetime
  ) {

    projectile.alive = false;

    return;
  }

  const travel = magnitude(

    projectile.vx * dt,

    projectile.vy * dt

  );

  const steps = Math.max(

    1,

    Math.ceil(travel / 2)

  );

  const substep = dt / steps;

  for (let i = 0; i < steps; i++) {

    if (!projectile.alive) break;

    const startX = projectile.x;
    const startY = projectile.y;

    projectile.x +=

      projectile.vx * substep;

    projectile.y +=

      projectile.vy * substep;

    for (const wall of world.arena.barriers) {

      if (
        resolveBarrierCollision(

          projectile,

          wall,

          B.restitution

        )
      ) {

        projectile.bounces++;

        emitEvent(world, "ricochet", {

          x: projectile.x,

          y: projectile.y

        });

        if (

          projectile.bounces >

          projectile.maxBounces

        ) {

          projectile.alive = false;

          break;
        }
      }
    }

    if (!projectile.alive) break;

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

    let target = null;
    let targetType = null;
    let earliest = Infinity;

    for (const player of world.players) {

      if (!player.alive) continue;

      if (

        player.id === projectile.ownerId &&

        projectile.age <
          B.ownerImmunityDuration

      ) {
        continue;
      }

      const hit = segmentCircleHit(

        startX,
        startY,

        projectile.x,
        projectile.y,

        player,

        projectile.radius

      );

      if (hit !== null && hit < earliest) {

        earliest = hit;

        target = player;

        targetType = "player";
      }
    }

    const capsule = world.capsule;

    if (capsule && capsule.alive) {

      const hit = segmentCircleHit(

        startX,
        startY,

        projectile.x,
        projectile.y,

        capsule,

        projectile.radius

      );

      if (hit !== null && hit < earliest) {

        earliest = hit;

        target = capsule;

        targetType = "capsule";
      }
    }

    if (target) {

      projectile.x =

        startX +

        (projectile.x - startX) *

        earliest;

      projectile.y =

        startY +

        (projectile.y - startY) *

        earliest;

      if (targetType === "player") {

        hitPlayer(
          world,
          projectile,
          target
        );

      } else {

        hitCapsule(
          world,
          projectile,
          target
        );
      }
    }
  }
}

// --------------------------------------------------
// Physical power-up capsules
// --------------------------------------------------

export function createCapsule(
  type,
  position
) {

  return {

    type,

    x: position.x,
    y: position.y,

    vx: 0,
    vy: 0,

    radius: C.capsuleWidth / 2,

    mass: C.capsuleMass,

    age: 0,

    alive: true

  };
}

function updateCapsule(world, dt) {

  const capsule = world.capsule;

  if (!capsule || !capsule.alive) {
    return;
  }

  capsule.age += dt;

  if (
    capsule.age >= C.capsuleLifetime
  ) {

    capsule.alive = false;

    emitEvent(world, "capsuleLost", {

      x: capsule.x,

      y: capsule.y,

      reason: "expired"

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

      P.wallRestitution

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

      x: capsule.x,

      y: capsule.y,

      reason: "ringOut"

    });

    return;
  }

  for (const player of world.players) {

    if (!player.alive) continue;

    const gap = distance(
      player,
      capsule
    );

    const pickupDistance =

      player.radius +

      C.pickupRadius;

    if (

      gap <= pickupDistance &&

      !player.powerup &&

      !player.activePowerup

    ) {

      player.powerup = capsule.type;

      capsule.alive = false;

      emitEvent(world, "powerupCollected", {

        playerId: player.id,

        powerup: capsule.type

      });

      return;
    }

    const before = {

      x: player.x,

      y: player.y,

      vx: player.vx,

      vy: player.vy

    };

    const impulse = resolveCircleCollision(

      player,

      capsule,

      P.restitution

    );

    if (impulse > EPSILON) {

      recordExternalVelocity(

        player,

        player.vx - before.vx,

        player.vy - before.vy

      );
    }

    constrainPlayerMovement(

      world,

      player,

      before.x,

      before.y

    );
  }
}

// --------------------------------------------------
// Resource recharge
// --------------------------------------------------

function updateResources(player, dt) {

  player.impulseCooldown = Math.max(

    0,

    player.impulseCooldown - dt

  );

  player.fireCooldown = Math.max(

    0,

    player.fireCooldown - dt

  );

  player.protection = Math.max(

    0,

    player.protection - dt

  );

  if (player.ammo >= B.maxAmmo) {

    player.ammo = B.maxAmmo;

    player.ammoRecharge = 0;

    return;
  }

  player.ammoRecharge +=

    dt /

    Math.max(

      player.cooldownMultiplier,

      EPSILON

    );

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

// --------------------------------------------------
// Player movement integration
// --------------------------------------------------

function updatePlayer(
  world,
  player,
  dt
) {

  if (!player.alive) {

    player.fallTime += dt;

    return;
  }

  updateResources(player, dt);

  const startX = player.x;
  const startY = player.y;

  const friction =

    P.friction *

    (world.arena.frictionMultiplier ?? 1);

  const damping = Math.exp(

    -friction * dt

  );

  player.vx *= damping;
  player.vy *= damping;

  player.externalVX *= damping;
  player.externalVY *= damping;

  if (

    magnitude(

      player.externalVX,

      player.externalVY

    ) < EDGE.minimumExternalSpeed

  ) {

    player.externalVX = 0;
    player.externalVY = 0;
  }

  if (

    magnitude(

      player.vx,

      player.vy

    ) < P.minimumSpeed

  ) {

    player.vx = 0;
    player.vy = 0;
  }

  limitSpeed(
    player,
    P.maxSpeed
  );

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  constrainPlayerMovement(

    world,

    player,

    startX,

    startY

  );
}

// --------------------------------------------------
// Elimination
// --------------------------------------------------

export function eliminatePlayer(
  world,
  player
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

  player.eliminatedBy =

    world.time - player.lastHitTime <= 4

      ? player.lastHitBy

      : null;

  world.eliminationOrder.push(
    player.id
  );

  emitEvent(world, "elimination", {

    playerId: player.id,

    attackerId: player.eliminatedBy,

    x: player.x,

    y: player.y

  });

  return true;
}

export function getSurvivors(world) {

  return world.players.filter(

    player => player.alive

  );
}

// --------------------------------------------------
// Radial blast power-up
// --------------------------------------------------

export function applyRadialBlast(
  world,
  source,
  radius,
  strength
) {

  for (const player of world.players) {

    if (

      !player.alive ||

      player.id === source.id

    ) {
      continue;
    }

    const gap = distance(
      source,
      player
    );

    if (gap >= radius) continue;

    if (

      player.protection > 0 ||

      absorbShield(world, player)

    ) {
      continue;
    }

    let direction = normalize(

      player.x - source.x,

      player.y - source.y

    );

    if (gap < EPSILON) {

      direction = getPlayerFacing(source);
    }

    const impulse =

      strength *

      (1 - gap / radius);

    applyExternalImpulse(

      world,

      player,

      direction.x * impulse,

      direction.y * impulse,

      source.id

    );
  }

  emitEvent(world, "blast", {

    playerId: source.id,

    x: source.x,

    y: source.y,

    radius

  });
}

// --------------------------------------------------
// Motion trails
// --------------------------------------------------

function updateTrail(body, maximumLength) {

  if (!body.trail) {
    body.trail = [];
  }

  const last =

    body.trail[body.trail.length - 1];

  if (

    !last ||

    Math.hypot(

      body.x - last.x,

      body.y - last.y

    ) >= 2

  ) {

    body.trail.push({

      x: body.x,

      y: body.y

    });
  }

  while (

    body.trail.length >

    maximumLength

  ) {

    body.trail.shift();
  }
}

// --------------------------------------------------
// Arena contraction
// --------------------------------------------------

function checkArenaContraction(world) {

  if (

    world.previousArena ===

    world.arena

  ) {
    return;
  }

  for (const player of world.players) {

    if (!player.alive) continue;

    // A shrinking platform can eliminate
    // a player without an external impact.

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
    }
  }

  world.previousArena = world.arena;
}

// --------------------------------------------------
// Ring-out detection
// --------------------------------------------------

function checkRingOuts(world) {

  for (const player of world.players) {

    if (!player.alive) continue;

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
    }
  }
}

// --------------------------------------------------
// Fixed-timestep physics update
// --------------------------------------------------

export function stepPhysics(
  world,
  dt = S.fixedTimeStep
) {

  if (

    !world ||

    !Number.isFinite(dt) ||

    dt <= 0

  ) {
    return;
  }

  world.time += dt;

  checkArenaContraction(world);

  // Integrate player movement.

  for (const player of world.players) {

    updatePlayer(

      world,

      player,

      dt

    );
  }

  // Resolve physical collisions.

  for (

    let iteration = 0;

    iteration < S.collisionIterations;

    iteration++

  ) {

    for (const player of world.players) {

      if (!player.alive) continue;

      const startX = player.x;
      const startY = player.y;

      for (const wall of world.arena.barriers) {

        resolveBarrierCollision(

          player,

          wall,

          P.wallRestitution

        );
      }

      constrainPlayerMovement(

        world,

        player,

        startX,

        startY

      );
    }

    for (

      let i = 0;

      i < world.players.length;

      i++

    ) {

      for (

        let j = i + 1;

        j < world.players.length;

        j++

      ) {

        collidePlayers(

          world,

          world.players[i],

          world.players[j]

        );
      }
    }
  }

  checkRingOuts(world);

  // Update all active projectiles.

  for (const projectile of world.projectiles) {

    updateProjectile(

      world,

      projectile,

      dt

    );

    if (projectile.alive) {

      updateTrail(

        projectile,

        R.projectileTrailLength

      );
    }
  }

  world.projectiles =

    world.projectiles.filter(

      projectile => projectile.alive

    );

  // Update the contested power-up capsule.

  updateCapsule(world, dt);

  if (

    world.capsule &&

    !world.capsule.alive

  ) {

    world.capsule = null;
  }

  checkRingOuts(world);

  // Maintain short, restrained motion trails.

  for (const player of world.players) {

    if (!player.alive) continue;

    updateTrail(

      player,

      R.playerTrailLength

    );
  }
}
