/**
 * RICOCHET
 * Data-Driven Arena System
 * Version: 0.0.1
 *
 * Coordinates use logical world units.
 * Arena definitions contain serializable data only.
 */

import { CONFIG } from "./config.js";

const CX = CONFIG.world.centerX;
const CY = CONFIG.world.centerY;

// Reusable geometry constructors

function circle(x, y, radius) {
  return { type: "circle", x, y, radius };
}

function rectangle(x, y, width, height) {
  return { type: "rectangle", x, y, width, height };
}

function polygon(points) {
  return {
    type: "polygon",
    points: points.map(([x, y]) => ({ x, y }))
  };
}

function barrier(x1, y1, x2, y2, thickness = 8) {
  return { x1, y1, x2, y2, thickness };
}

function spawn(x, y) {
  return { x, y };
}

// Arena definitions

export const ARENAS = {

  island: {
    id: "island",
    name: "THE ISLAND",
    description: "Open combat with exposed edges.",

    surfaces: [
      circle(CX, CY, 250)
    ],

    holes: [],

    barriers: [
      barrier(195, 255, 195, 345),
      barrier(405, 255, 405, 345)
    ],

    spawnPoints: [
      spawn(300, 120),
      spawn(480, 300),
      spawn(300, 480),
      spawn(120, 300)
    ],

    powerupPoints: [
      spawn(300, 300),
      spawn(300, 200),
      spawn(300, 400)
    ],

    frictionMultiplier: 1,
    shrinkable: true
  },

  cross: {
    id: "cross",
    name: "THE CROSS",
    description: "Four exposed arms and a contested center.",

    surfaces: [
      polygon([
        [215, 50],
        [385, 50],
        [385, 215],
        [550, 215],
        [550, 385],
        [385, 385],
        [385, 550],
        [215, 550],
        [215, 385],
        [50, 385],
        [50, 215],
        [215, 215]
      ])
    ],

    holes: [],

    barriers: [
      barrier(270, 270, 330, 270),
      barrier(270, 330, 330, 330)
    ],

    spawnPoints: [
      spawn(300, 120),
      spawn(480, 300),
      spawn(300, 480),
      spawn(120, 300)
    ],

    powerupPoints: [
      spawn(300, 300),
      spawn(300, 190),
      spawn(410, 300),
      spawn(300, 410),
      spawn(190, 300)
    ],

    frictionMultiplier: 1,
    shrinkable: true
  },

  donut: {
    id: "donut",
    name: "THE DONUT",
    description: "Dangerous inner and outer boundaries.",

    surfaces: [
      circle(CX, CY, 250)
    ],

    holes: [
      circle(CX, CY, 105)
    ],

    barriers: [
      barrier(170, 170, 215, 215),
      barrier(430, 170, 385, 215),
      barrier(430, 430, 385, 385),
      barrier(170, 430, 215, 385)
    ],

    spawnPoints: [
      spawn(300, 120),
      spawn(480, 300),
      spawn(300, 480),
      spawn(120, 300)
    ],

    powerupPoints: [
      spawn(300, 125),
      spawn(475, 300),
      spawn(300, 475),
      spawn(125, 300)
    ],

    frictionMultiplier: 1,
    shrinkable: true
  }

};

// Geometry utilities

function pointInPolygon(x, y, points) {
  let inside = false;

  for (
    let i = 0, j = points.length - 1;
    i < points.length;
    j = i++
  ) {
    const a = points[i];
    const b = points[j];

    const intersects =
      ((a.y > y) !== (b.y > y)) &&
      (
        x <
        (b.x - a.x) *
        (y - a.y) /
        (b.y - a.y) +
        a.x
      );

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

export function pointInShape(x, y, shape) {
  switch (shape.type) {

    case "circle": {
      const dx = x - shape.x;
      const dy = y - shape.y;

      return (
        dx * dx + dy * dy <=
        shape.radius * shape.radius
      );
    }

    case "rectangle":
      return (
        x >= shape.x &&
        x <= shape.x + shape.width &&
        y >= shape.y &&
        y <= shape.y + shape.height
      );

    case "polygon":
      return pointInPolygon(x, y, shape.points);

    default:
      return false;
  }
}

// Determine whether a position is supported.

export function isOnPlatform(arena, x, y) {
  if (!arena) return false;

  const supported = arena.surfaces.some(
    shape => pointInShape(x, y, shape)
  );

  if (!supported) return false;

  const insideHole = arena.holes.some(
    shape => pointInShape(x, y, shape)
  );

  return !insideHole;
}

// Closest point on a barrier or edge.

export function closestPointOnSegment(
  px, py, x1, y1, x2, y2
) {
  const dx = x2 - x1;
  const dy = y2 - y1;

  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    return { x: x1, y: y1 };
  }

  const projection =
    ((px - x1) * dx + (py - y1) * dy) /
    lengthSquared;

  const t = Math.max(0, Math.min(1, projection));

  return {
    x: x1 + t * dx,
    y: y1 + t * dy
  };
}

// Distance to a shape boundary.

export function distanceToShapeEdge(x, y, shape) {
  if (shape.type === "circle") {
    return Math.abs(
      Math.hypot(x - shape.x, y - shape.y) -
      shape.radius
    );
  }

  let points;

  if (shape.type === "rectangle") {
    points = [
      { x: shape.x, y: shape.y },
      { x: shape.x + shape.width, y: shape.y },
      {
        x: shape.x + shape.width,
        y: shape.y + shape.height
      },
      { x: shape.x, y: shape.y + shape.height }
    ];
  } else if (shape.type === "polygon") {
    points = shape.points;
  } else {
    return Infinity;
  }

  let minimum = Infinity;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];

    const closest = closestPointOnSegment(
      x, y, a.x, a.y, b.x, b.y
    );

    minimum = Math.min(
      minimum,
      Math.hypot(x - closest.x, y - closest.y)
    );
  }

  return minimum;
}

// Conservative edge clearance for AI navigation.

export function distanceToEdge(arena, x, y) {
  if (!isOnPlatform(arena, x, y)) {
    return 0;
  }

  const shapes = [
    ...arena.surfaces,
    ...arena.holes
  ];

  let minimum = Infinity;

  for (const shape of shapes) {
    minimum = Math.min(
      minimum,
      distanceToShapeEdge(x, y, shape)
    );
  }

  return minimum;
}

// Check clearance from solid barriers.

export function isClearOfBarriers(
  arena, x, y, radius = 0
) {
  return arena.barriers.every(wall => {
    const closest = closestPointOnSegment(
      x, y,
      wall.x1, wall.y1,
      wall.x2, wall.y2
    );

    const distance = Math.hypot(
      x - closest.x,
      y - closest.y
    );

    return distance >= radius + wall.thickness / 2;
  });
}

export function isSafePosition(
  arena, x, y, radius = CONFIG.player.radius
) {
  return (
    isOnPlatform(arena, x, y) &&
    distanceToEdge(arena, x, y) >= radius &&
    isClearOfBarriers(arena, x, y, radius)
  );
}

// Arena validation

export function validateArena(arena) {
  const errors = [];

  if (!arena || typeof arena !== "object") {
    return ["Invalid arena definition."];
  }

  if (!arena.id || !arena.name) {
    errors.push("Arena requires an ID and name.");
  }

  if (
    !Array.isArray(arena.surfaces) ||
    arena.surfaces.length === 0
  ) {
    errors.push("Arena requires at least one surface.");
  }

  for (const key of [
    "holes",
    "barriers",
    "spawnPoints",
    "powerupPoints"
  ]) {
    if (!Array.isArray(arena[key])) {
      errors.push(`Missing array: ${key}`);
    }
  }

  if (errors.length) return errors;

  if (
    arena.spawnPoints.length <
    CONFIG.match.playerCount
  ) {
    errors.push("Insufficient player spawn points.");
  }

  arena.spawnPoints.forEach((point, index) => {
    if (!isSafePosition(arena, point.x, point.y)) {
      errors.push(`Unsafe spawn point: ${index}`);
    }

    for (let j = 0; j < index; j++) {
      const other = arena.spawnPoints[j];

      if (
        Math.hypot(
          point.x - other.x,
          point.y - other.y
        ) < CONFIG.player.radius * 2
      ) {
        errors.push(`Overlapping spawn point: ${index}`);
      }
    }
  });

  arena.powerupPoints.forEach((point, index) => {
    if (
      !isSafePosition(
        arena,
        point.x,
        point.y,
        CONFIG.powerups.capsuleWidth / 2
      )
    ) {
      errors.push(`Unsafe power-up point: ${index}`);
    }
  });

  return errors;
}

// Independent arena instances

export function createArena(id = "island") {
  const definition = ARENAS[id];

  if (!definition) {
    throw new Error(`Unknown arena: ${id}`);
  }

  const arena = JSON.parse(
    JSON.stringify(definition)
  );

  const errors = validateArena(arena);

  if (errors.length) {
    throw new Error(
      `Invalid arena ${id}: ${errors.join("; ")}`
    );
  }

  return arena;
}

// Round-based arena rotation

export function getArenaForRound(roundNumber) {
  const rotation = CONFIG.match.arenaRotation;

  const index =
    (Math.max(1, roundNumber) - 1) %
    rotation.length;

  return createArena(rotation[index]);
}

// Spawn position retrieval

export function getSpawnPoint(arena, playerIndex) {
  const point =
    arena.spawnPoints[
      playerIndex % arena.spawnPoints.length
    ];

  return { x: point.x, y: point.y };
}

// Power-up landing selection

export function getPowerupPosition(arena) {
  const points = arena.powerupPoints.filter(
    point => isSafePosition(
      arena,
      point.x,
      point.y,
      CONFIG.powerups.capsuleWidth / 2
    )
  );

  if (!points.length) {
    return null;
  }

  const point =
    points[Math.floor(Math.random() * points.length)];

  return { x: point.x, y: point.y };
}

// Sudden-death geometry

function scalePoint(point, scale) {
  return {
    x: CX + (point.x - CX) * scale,
    y: CY + (point.y - CY) * scale
  };
}

function scaleShape(shape, scale) {
  if (shape.type === "polygon") {
    return {
      ...shape,
      points: shape.points.map(
        point => scalePoint(point, scale)
      )
    };
  }

  const position = scalePoint(shape, scale);

  if (shape.type === "circle") {
    return {
      ...shape,
      ...position,
      radius: shape.radius * scale
    };
  }

  return {
    ...shape,
    ...position,
    width: shape.width * scale,
    height: shape.height * scale
  };
}

export function scaleArena(original, scale) {
  const factor = Math.max(
    CONFIG.match.suddenDeathMinimumScale,
    Math.min(1, scale)
  );

  if (!original.shrinkable) {
    return original;
  }

  return {
    ...original,

    surfaces: original.surfaces.map(
      shape => scaleShape(shape, factor)
    ),

    holes: original.holes.map(
      shape => scaleShape(shape, factor)
    ),

    barriers: original.barriers.map(wall => {
      const a = scalePoint(
        { x: wall.x1, y: wall.y1 },
        factor
      );

      const b = scalePoint(
        { x: wall.x2, y: wall.y2 },
        factor
      );

      return {
        ...wall,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        thickness: wall.thickness * factor
      };
    }),

    spawnPoints: original.spawnPoints.map(
      point => scalePoint(point, factor)
    ),

    powerupPoints: original.powerupPoints.map(
      point => scalePoint(point, factor)
    )
  };
}

// Arena catalog for future menus and editor.

export function getArenaCatalog() {
  return Object.values(ARENAS).map(arena => ({
    id: arena.id,
    name: arena.name,
    description: arena.description
  }));
}
