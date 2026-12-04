/**
 * RICOCHET
 * Core Physics Engine
 * Version: 0.0.1
 *
 * Fixed-timestep, circular-body simulation.
 * Rendering and input are handled separately.
 */

import { CONFIG } from "./config.js";

import {
  isOnPlatform,
  closestPointOnSegment
} from "./arenas.js";

const P = CONFIG.player;
const B = CONFIG.projectile;
const EPSILON = 0.000001;

// --------------------------------------------------
// Mathematical utilities
// --------------------------------------------------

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
  const speed = Math.hypot(body.vx, body.vy);

  if (speed > maximum && speed > EPSILON) {
    const scale = maximum / speed;

    body.vx *= scale;
    body.vy *= scale;
  }
}

// --------------------------------------------------
// Player creation
// --------------------------------------------------

export function createPlayer(identity, spawn) {
  return {
    id: identity.id,
    name: identity.name,
    color: identity.color,
    human: identity.human,

    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,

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

    fallTime: 0,
    trail: [],

    score: 0,
    placement: null
  };
}

// --------------------------------------------------
// Physics world
// --------------------------------------------------

export function createPhysicsWorld(arena, players) {
  return {
    arena,
    players,
    projectiles: [],
    capsule: null,

    time: 0,
    nextProjectileId: 1,

    events: [],
    eliminationOrder: []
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

// --------------------------------------------------
// Movement and impulses
// --------------------------------------------------

export function applyImpulse(body, ix, iy) {
  if (!Number.isFinite(ix) ||
      !Number.isFinite(iy)) {
    return false;
  }

  if (body.mass <= EPSILON) {
    return false;
  }

  body.vx += ix / body.mass;
  body.vy += iy / body.mass;

  return true;
}

export function launchPlayer(
  world,
  player,
  directionX,
  directionY,
  strength = 1
) {
  if (!player.alive ||
      player.impulseCooldown > 0) {
    return false;
  }

  if (!Number.isFinite(strength)) {
    return false;
  }

  const direction = normalize(
    directionX,
    directionY
  );

  if (direction.x === 0 &&
      direction.y === 0) {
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

  limitSpeed(player, P.maxSpeed);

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
// Projectile creation and firing
// --------------------------------------------------

function createProjectile(
  world,
  player,
  direction,
  maxBounces
) {
  const offset =
    player.radius + B.radius + 2;

  return {
    id: world.nextProjectileId++,
    ownerId: player.id,

    x: player.x + direction.x * offset,
    y: player.y + direction.y * offset,

    vx: direction.x * B.speed + player.vx,
    vy: direction.y * B.speed + player.vy,

    radius: B.radius,
    mass: B.mass,

    alive: true,
    age: 0,
    lifetime: B.lifetime,

    bounces: 0,
    maxBounces,

    trail: []
  };
}

export function fireProjectile(
  world,
  player,
  directionX,
  directionY
) {
  if (!player.alive ||
      player.fireCooldown > 0 ||
      player.ammo < 1) {
    return false;
  }

  const direction = normalize(
    directionX,
    directionY
  );

  if (direction.x === 0 &&
      direction.y === 0) {
    return false;
  }

  let count = 1;
  let spread = 0;

  if (player.activePowerup === "multishot") {
    const power =
      CONFIG.powerups.types.multishot;

    count = power.projectileCount;
    spread = power.spreadAngle;
  }

  if (
    world.projectiles.length + count >
    CONFIG.simulation.maxProjectiles
  ) {
    return false;
  }

  for (let i = 0; i < count; i++) {
    const angle =
      (i - (count - 1) / 2) * spread;

    const shotDirection = rotateVector(
      direction.x,
      direction.y,
      angle
    );

    const projectile = createProjectile(
      world,
      player,
      shotDirection,
      player.projectileBounces
    );

    world.projectiles.push(projectile);
  }

  // Shooting creates opposite momentum.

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

// --------------------------------------------------
// Circular-body collision resolution
// --------------------------------------------------

export function resolveCircleCollision(
  a,
  b,
  restitution = 0.85
) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;

  const minimumDistance =
    a.radius + b.radius;

  let separation = Math.hypot(dx, dy);

  if (separation >= minimumDistance) {
    return 0;
  }

  if (separation < EPSILON) {
    dx = 1;
    dy = 0;
    separation = EPSILON;
  }

  const normal = normalize(dx, dy);

  const nx = normal.x;
  const ny = normal.y;

  const inverseMassA = 1 / a.mass;
  const inverseMassB = 1 / b.mass;

  const totalInverseMass =
    inverseMassA + inverseMassB;

  // Correct overlapping positions.

  const penetration =
    minimumDistance - separation;

  const correction =
    Math.max(penetration - 0.01, 0) *
    0.85 / totalInverseMass;

  a.x -= nx * correction * inverseMassA;
  a.y -= ny * correction * inverseMassA;

  b.x += nx * correction * inverseMassB;
  b.y += ny * correction * inverseMassB;

  // Relative velocity along collision normal.

  const relativeVX = b.vx - a.vx;
  const relativeVY = b.vy - a.vy;

  const velocityAlongNormal =
    relativeVX * nx + relativeVY * ny;

  // Do not apply another impulse if separating.

  if (velocityAlongNormal >= 0) {
    return 0;
  }

  const impulse =
    -(1 + restitution) *
    velocityAlongNormal /
    totalInverseMass;

  a.vx -= impulse * nx * inverseMassA;
  a.vy -= impulse * ny * inverseMassA;

  b.vx += impulse * nx * inverseMassB;
  b.vy += impulse * ny * inverseMassB;

  return impulse;
}

// --------------------------------------------------
// Solid barrier collisions
// --------------------------------------------------

export function resolveBarrierCollision(
  body,
  wall,
  restitution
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

  const separation = Math.hypot(dx, dy);

  const minimumDistance =
    body.radius + wall.thickness / 2;

  if (separation >= minimumDistance) {
    return false;
  }

  let normal;

  if (separation < EPSILON) {
    normal = normalize(
      -(wall.y2 - wall.y1),
      wall.x2 - wall.x1
    );

    if (normal.x === 0 && normal.y === 0) {
      normal = { x: 1, y: 0 };
    }

    if (
      body.vx * normal.x +
      body.vy * normal.y > 0
    ) {
      normal.x *= -1;
      normal.y *= -1;
    }
  } else {
    normal = {
      x: dx / separation,
      y: dy / separation
    };
  }

  const penetration =
    minimumDistance - separation;

  body.x += normal.x * (penetration + 0.01);
  body.y += normal.y * (penetration + 0.01);

  const velocityAlongNormal =
    body.vx * normal.x +
    body.vy * normal.y;

  if (velocityAlongNormal >= 0) {
    return false;
  }

  body.vx -=
    (1 + restitution) *
    velocityAlongNormal *
    normal.x;

  body.vy -=
    (1 + restitution) *
    velocityAlongNormal *
    normal.y;

  return true;
}

// --------------------------------------------------
// Shield and hit attribution
// --------------------------------------------------

function absorbShield(world, player) {
  if (player.shieldHits <= 0) {
    return false;
  }

  player.shieldHits--;

  if (player.shieldHits === 0 &&
      player.activePowerup === "shield") {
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

function recordHit(world, target, attackerId) {
  if (target.id === attackerId) {
    return;
  }

  target.lastHitBy = attackerId;
  target.lastHitTime = world.time;
}

// --------------------------------------------------
// Player-to-player collisions
// --------------------------------------------------

function resolvePlayerCollisions(world) {
  const players = world.players;

  for (let i = 0; i < players.length; i++) {
    const a = players[i];

    if (!a.alive) continue;

    for (
      let j = i + 1;
      j < players.length;
      j++
    ) {
      const b = players[j];

      if (!b.alive) continue;

      const previousA = {
        vx: a.vx,
        vy: a.vy
      };

      const previousB = {
        vx: b.vx,
        vy: b.vy
      };

      const impulse = resolveCircleCollision(
        a,
        b,
        P.restitution
      );

      if (impulse < 1) continue;

      if (
        a.protection > 0 ||
        absorbShield(world, a)
      ) {
        a.vx = previousA.vx;
        a.vy = previousA.vy;
      } else {
        recordHit(world, a, b.id);
      }

      if (
        b.protection > 0 ||
        absorbShield(world, b)
      ) {
        b.vx = previousB.vx;
        b.vy = previousB.vy;
      } else {
        recordHit(world, b, a.id);
      }

      emitEvent(world, "collision", {
        playerA: a.id,
        playerB: b.id,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        strength: impulse
      });
    }
  }
}

// --------------------------------------------------
// Swept projectile collision detection
// --------------------------------------------------

function segmentCircleHit(
  x1, y1, x2, y2,
  cx, cy, radius
) {
  const dx = x2 - x1;
  const dy = y2 - y1;

  const fx = x1 - cx;
  const fy = y1 - cy;

  const a = dx * dx + dy * dy;

  const c =
    fx * fx + fy * fy -
    radius * radius;

  if (c <= 0) return 0;
  if (a < EPSILON) return null;

  const b = 2 * (fx * dx + fy * dy);

  const discriminant =
    b * b - 4 * a * c;

  if (discriminant < 0) {
    return null;
  }

  const t =
    (-b - Math.sqrt(discriminant)) /
    (2 * a);

  return t >= 0 && t <= 1 ? t : null;
}

// --------------------------------------------------
// Projectile impacts
// --------------------------------------------------

function hitPlayer(world, projectile, player) {
  projectile.alive = false;

  if (player.protection > 0) {
    return;
  }

  if (absorbShield(world, player)) {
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

  limitSpeed(player, P.maxSpeed);

  recordHit(
    world,
    player,
    projectile.ownerId
  );

  emitEvent(world, "projectileHit", {
    playerId: player.id,
    attackerId: projectile.ownerId,
    x: projectile.x,
    y: projectile.y
  });
}

// --------------------------------------------------
// Physical power-up capsule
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

    radius:
      CONFIG.powerups.capsuleWidth / 2,

    mass: CONFIG.powerups.capsuleMass,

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
    capsule.age >=
    CONFIG.powerups.capsuleLifetime
  ) {
    capsule.alive = false;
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

  if (!isOnPlatform(
    world.arena,
    capsule.x,
    capsule.y
  )) {
    capsule.alive = false;

    emitEvent(world, "capsuleLost");

    return;
  }

  for (const player of world.players) {
    if (!player.alive) continue;

    if (
      distance(player, capsule) <=
      player.radius + capsule.radius
    ) {
      if (!player.powerup &&
          !player.activePowerup) {
        player.powerup = capsule.type;
        capsule.alive = false;

        emitEvent(world, "powerupCollected", {
          playerId: player.id,
          powerup: capsule.type
        });

        return;
      }

      resolveCircleCollision(
        player,
        capsule,
        0.6
      );
    }
  }
}

// --------------------------------------------------
// Projectile simulation
// --------------------------------------------------

function updateProjectiles(world, dt) {
  for (const projectile of world.projectiles) {
    if (!projectile.alive) continue;

    projectile.age += dt;

    if (
      projectile.age >= projectile.lifetime
    ) {
      projectile.alive = false;
      continue;
    }

    const travel =
      Math.hypot(
        projectile.vx,
        projectile.vy
      ) * dt;

    // Subdivide fast projectile movement
    // to reduce tunneling through barriers.

    const steps = Math.max(
      1,
      Math.ceil(travel / 2)
    );

    const stepTime = dt / steps;

    for (
      let step = 0;
      step < steps && projectile.alive;
      step++
    ) {
      const oldX = projectile.x;
      const oldY = projectile.y;

      projectile.x +=
        projectile.vx * stepTime;

      projectile.y +=
        projectile.vy * stepTime;

      let bounced = false;

      for (const wall of world.arena.barriers) {
        if (
          resolveBarrierCollision(
            projectile,
            wall,
            B.restitution
          )
        ) {
          bounced = true;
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

      const startX =
        bounced ? projectile.x : oldX;

      const startY =
        bounced ? projectile.y : oldY;

      let closestTarget = null;
      let closestTime = Infinity;

      for (const player of world.players) {
        if (!player.alive) continue;

        if (
          player.id === projectile.ownerId &&
          projectile.age <
          B.ownerImmunityDuration
        ) {
          continue;
        }

        const hitTime = segmentCircleHit(
          startX,
          startY,
          projectile.x,
          projectile.y,
          player.x,
          player.y,
          player.radius + projectile.radius
        );

        if (
          hitTime !== null &&
          hitTime < closestTime
        ) {
          closestTarget = player;
          closestTime = hitTime;
        }
      }

      const capsule = world.capsule;

      if (capsule && capsule.alive) {
        const hitTime = segmentCircleHit(
          startX,
          startY,
          projectile.x,
          projectile.y,
          capsule.x,
          capsule.y,
          capsule.radius + projectile.radius
        );

        if (
          hitTime !== null &&
          hitTime < closestTime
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

          break;
        }
      }

      if (closestTarget) {
        hitPlayer(
          world,
          projectile,
          closestTarget
        );

        break;
      }

      // Projectiles disappear over open edges.

      if (!isOnPlatform(
        world.arena,
        projectile.x,
        projectile.y
      )) {
        projectile.alive = false;
      }
    }
  }

  world.projectiles =
    world.projectiles.filter(
      projectile => projectile.alive
    );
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
    player.ammoRecharge = 0;
    return;
  }

  player.ammoRecharge +=
    dt / Math.max(
      player.cooldownMultiplier,
      0.1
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
// Player movement
// --------------------------------------------------

function updatePlayerMovement(world, player, dt) {
  if (!player.alive) {
    player.fallTime += dt;
    return;
  }

  updateResources(player, dt);

  const friction =
    P.friction *
    (world.arena.frictionMultiplier ?? 1);

  const damping = Math.exp(-friction * dt);

  player.vx *= damping;
  player.vy *= damping;

  limitSpeed(player, P.maxSpeed);

  if (
    Math.hypot(player.vx, player.vy) <
    P.minimumSpeed
  ) {
    player.vx = 0;
    player.vy = 0;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;
}

// --------------------------------------------------
// Ring-out elimination
// --------------------------------------------------

export function eliminatePlayer(world, player) {
  if (!player.alive) return false;

  player.alive = false;
  player.eliminated = true;
  player.eliminationTime = world.time;
  player.fallTime = 0;

  player.eliminatedBy =
    world.time - player.lastHitTime <= 4
      ? player.lastHitBy
      : null;

  world.eliminationOrder.push(player.id);

  emitEvent(world, "elimination", {
    playerId: player.id,
    attackerId: player.eliminatedBy,
    x: player.x,
    y: player.y
  });

  return true;
}

function checkRingOuts(world) {
  for (const player of world.players) {
    if (!player.alive) continue;

    if (!isOnPlatform(
      world.arena,
      player.x,
      player.y
    )) {
      eliminatePlayer(world, player);
    }
  }
}

export function getSurvivors(world) {
  return world.players.filter(
    player => player.alive
  );
}

// --------------------------------------------------
// Short visual motion trails
// --------------------------------------------------

function updateTrail(body, maximumLength) {
  const previous =
    body.trail[body.trail.length - 1];

  if (
    previous &&
    Math.hypot(
      body.x - previous.x,
      body.y - previous.y
    ) < 2
  ) {
    return;
  }

  body.trail.push({
    x: body.x,
    y: body.y
  });

  while (
    body.trail.length > maximumLength
  ) {
    body.trail.shift();
  }
}

// --------------------------------------------------
// Radial blast support
// --------------------------------------------------

export function applyRadialBlast(
  world,
  source,
  radius,
  strength
) {
  for (const player of world.players) {
    if (!player.alive ||
        player.id === source.id) {
      continue;
    }

    const dx = player.x - source.x;
    const dy = player.y - source.y;

    const separation = Math.hypot(dx, dy);

    if (separation > radius) continue;

    if (
      player.protection > 0 ||
      absorbShield(world, player)
    ) {
      continue;
    }

    const direction =
      separation < EPSILON
        ? { x: 1, y: 0 }
        : normalize(dx, dy);

    const falloff =
      1 - separation / radius;

    applyImpulse(
      player,
      direction.x * strength * falloff,
      direction.y * strength * falloff
    );

    limitSpeed(player, P.maxSpeed);

    recordHit(world, player, source.id);
  }

  emitEvent(world, "blast", {
    playerId: source.id,
    x: source.x,
    y: source.y,
    radius
  });
}

// --------------------------------------------------
// Fixed-timestep physics update
// --------------------------------------------------

export function stepPhysics(
  world,
  dt = CONFIG.simulation.fixedTimeStep
) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  world.time += dt;

  for (const player of world.players) {
    updatePlayerMovement(
      world,
      player,
      dt
    );
  }

  // Multiple solver passes reduce overlapping
  // bodies during crowded collisions.

  for (
    let iteration = 0;
    iteration <
      CONFIG.simulation.collisionIterations;
    iteration++
  ) {
    resolvePlayerCollisions(world);

    for (const player of world.players) {
      if (!player.alive) continue;

      for (const wall of world.arena.barriers) {
        resolveBarrierCollision(
          player,
          wall,
          P.wallRestitution
        );
      }

      limitSpeed(player, P.maxSpeed);
    }
  }

  checkRingOuts(world);

  updateProjectiles(world, dt);
  updateCapsule(world, dt);

  for (const player of world.players) {
    if (player.alive) {
      updateTrail(
        player,
        CONFIG.rendering.playerTrailLength
      );
    }
  }

  for (const projectile of world.projectiles) {
    updateTrail(
      projectile,
      CONFIG.rendering.projectileTrailLength
    );
  }

  if (world.capsule &&
      !world.capsule.alive) {
    world.capsule = null;
  }
}
