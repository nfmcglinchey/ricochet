/**
 * RICOCHET
 * Arena Geometry and Environment Engine
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

const W = CONFIG.world;
const E = CONFIG.environment;
const C = CONFIG.contraction;

const EPSILON = 0.000001;

// ==========================================
// GENERAL UTILITIES
// ==========================================

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, amount) {
  return a + (b - a) * amount;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function point(x, y) {
  return { x, y };
}

function circle(x, y, radius) {
  return {
    type: "circle",
    x,
    y,
    radius
  };
}

function rectangle(x, y, width, height) {
  return {
    type: "rectangle",
    x,
    y,
    width,
    height
  };
}

function polygon(coordinates) {
  return {
    type: "polygon",
    points: coordinates.map(
      ([x, y]) => point(x, y)
    )
  };
}

function ellipse(x, y, rx, ry, segments = 64) {
  const points = [];

  for (let i = 0; i < segments; i++) {
    const angle =
      i / segments * Math.PI * 2;

    points.push([
      x + Math.cos(angle) * rx,
      y + Math.sin(angle) * ry
    ]);
  }

  return polygon(points);
}

function barrier(
  x1,
  y1,
  x2,
  y2,
  thickness = 8,
  extra = {}
) {
  return {
    x1,
    y1,
    x2,
    y2,
    thickness,
    ...extra
  };
}

function rotatingBarrier(
  x1,
  y1,
  x2,
  y2,
  speed,
  thickness = 9
) {
  return barrier(
    x1,
    y1,
    x2,
    y2,
    thickness,
    {
      motion: {
        type: "rotate",
        centerX: W.centerX,
        centerY: W.centerY,
        speed
      }
    }
  );
}

function movingBarrier(
  x1,
  y1,
  x2,
  y2,
  axis,
  amplitude,
  speed,
  phase = 0
) {
  return barrier(
    x1,
    y1,
    x2,
    y2,
    9,
    {
      motion: {
        type: "translate",
        axis,
        amplitude,
        speed,
        phase
      }
    }
  );
}

// ==========================================
// FRACTURE TILE GENERATION
// ==========================================

function createFractureTiles() {
  const tiles = [];

  const columns = 5;
  const rows = 7;

  const tileWidth = 108;
  const tileHeight = 110;

  const originX = 30;
  const originY = 40;

  const missingCorners = new Set([
    "0:0",
    "4:0",
    "0:6",
    "4:6"
  ]);

  for (let row = 0; row < rows; row++) {
    for (
      let column = 0;
      column < columns;
      column++
    ) {
      const id = `${column}:${row}`;

      if (missingCorners.has(id)) {
        continue;
      }

      const outer =
        column === 0 ||
        column === columns - 1;

      const upperOrLower =
        row === 1 ||
        row === rows - 2;

      let collapseTime = null;

      if (outer && upperOrLower) {
        collapseTime =
          10 + (row + column) * 0.65;
      }

      tiles.push({
        id,
        column,
        row,
        x: originX + column * tileWidth,
        y: originY + row * tileHeight,
        width: tileWidth,
        height: tileHeight,
        collapseTime,
        warning: false,
        collapsed: false
      });
    }
  }

  return tiles;
}

function tileToSurface(tile) {
  return rectangle(
    tile.x,
    tile.y,
    tile.width,
    tile.height
  );
}

const FRACTURE_TILES =
  createFractureTiles();

// ==========================================
// ARENA DEFINITIONS
// ==========================================

export const ARENAS = {

  // ----------------------------------------
  // THE FOUNDRY
  // ----------------------------------------

  foundry: {
    id: "foundry",
    name: "THE FOUNDRY",

    description:
      "Industrial corridors with staggered ricochet barriers.",

    surfaces: [
      polygon([
        [100, 25],
        [500, 25],
        [580, 105],
        [580, 745],
        [500, 825],
        [100, 825],
        [20, 745],
        [20, 105]
      ])
    ],

    holes: [],

    barriers: [
      barrier(80, 235, 355, 235, 10),

      movingBarrier(
        240,
        425,
        440,
        425,
        "x",
        55,
        0.8
      ),

      barrier(245, 615, 520, 615, 10),

      barrier(130, 345, 130, 485, 9),

      barrier(470, 365, 470, 505, 9)
    ],

    spawnPoints: [
      point(300, 105),
      point(510, 325),
      point(300, 745),
      point(90, 525)
    ],

    powerupPoints: [
      point(300, 340),
      point(300, 510),
      point(180, 150),
      point(420, 700)
    ],

    safeZoneTargets: [
      point(300, 425),
      point(240, 355),
      point(360, 495),
      point(250, 490),
      point(350, 350)
    ],

    frictionMultiplier: 1,
    shrinkable: true,
    environmentType: "moving"
  },

  // ----------------------------------------
  // THE DIVIDE
  // ----------------------------------------

  divide: {
    id: "divide",
    name: "THE DIVIDE",

    description:
      "Two combat platforms connected by narrow bridges.",

    surfaces: [
      polygon([
        [80, 30],
        [520, 30],
        [575, 85],
        [575, 350],
        [520, 350],
        [520, 500],
        [575, 500],
        [575, 765],
        [520, 820],
        [80, 820],
        [25, 765],
        [25, 500],
        [80, 500],
        [80, 350],
        [25, 350],
        [25, 85]
      ])
    ],

    holes: [
      rectangle(
        190,
        350,
        220,
        150
      )
    ],

    barriers: [
      barrier(205, 180, 395, 180, 10),

      barrier(205, 670, 395, 670, 10),

      barrier(115, 260, 115, 310, 8),

      barrier(485, 540, 485, 590, 8)
    ],

    spawnPoints: [
      point(135, 110),
      point(465, 110),
      point(465, 740),
      point(135, 740)
    ],

    powerupPoints: [
      point(300, 270),
      point(300, 580),
      point(135, 425),
      point(465, 425)
    ],

    safeZoneTargets: [
      point(135, 425),
      point(465, 425),
      point(300, 265),
      point(300, 585)
    ],

    frictionMultiplier: 1,
    shrinkable: true,
    environmentType: "static"
  },

  // ----------------------------------------
  // THE TURBINE
  // ----------------------------------------

  turbine: {
    id: "turbine",
    name: "THE TURBINE",

    description:
      "Rotating barriers continuously change firing angles.",

    surfaces: [
      ellipse(
        300,
        425,
        275,
        395
      )
    ],

    holes: [
      circle(300, 425, 32)
    ],

    barriers: [
      rotatingBarrier(
        300, 220,
        300, 355,
        0.45
      ),

      rotatingBarrier(
        300, 495,
        300, 630,
        0.45
      ),

      rotatingBarrier(
        95, 425,
        230, 425,
        0.45
      ),

      rotatingBarrier(
        370, 425,
        505, 425,
        0.45
      )
    ],

    spawnPoints: [
      point(300, 110),
      point(500, 425),
      point(300, 740),
      point(100, 425)
    ].map((spawn, index) => {
      if (index === 1) {
        return point(475, 345);
      }

      if (index === 3) {
        return point(125, 505);
      }

      return spawn;
    }),

    powerupPoints: [
      point(205, 305),
      point(395, 305),
      point(205, 545),
      point(395, 545)
    ],

    safeZoneTargets: [
      point(230, 355),
      point(370, 355),
      point(230, 495),
      point(370, 495)
    ],

    frictionMultiplier: 0.95,
    shrinkable: true,
    environmentType: "rotating"
  },

  // ----------------------------------------
  // THE FRACTURE
  // ----------------------------------------

  fracture: {
    id: "fracture",
    name: "THE FRACTURE",

    description:
      "A modular platform with progressively collapsing tiles.",

    surfaces:
      FRACTURE_TILES.map(tileToSurface),

    holes: [],

    tiles: FRACTURE_TILES,

    barriers: [
      barrier(185, 260, 415, 260, 9),

      barrier(185, 590, 415, 590, 9),

      barrier(138, 370, 138, 480, 8),

      barrier(462, 370, 462, 480, 8)
    ],

    spawnPoints: [
      point(300, 95),
      point(510, 425),
      point(300, 755),
      point(90, 425)
    ],

    powerupPoints: [
      point(300, 425),
      point(245, 370),
      point(355, 480),
      point(300, 150),
      point(300, 700)
    ],

    safeZoneTargets: [
      point(300, 425),
      point(245, 370),
      point(355, 480),
      point(355, 370),
      point(245, 480)
    ],

    frictionMultiplier: 1.05,
    shrinkable: true,
    environmentType: "collapsing"
  }
};

// ==========================================
// GEOMETRY HELPERS
// ==========================================

export function closestPointOnSegment(
  px,
  py,
  x1,
  y1,
  x2,
  y2
) {
  const dx = x2 - x1;
  const dy = y2 - y1;

  const lengthSquared =
    dx * dx + dy * dy;

  if (lengthSquared < EPSILON) {
    return point(x1, y1);
  }

  const t = clamp(
    (
      (px - x1) * dx +
      (py - y1) * dy
    ) / lengthSquared,
    0,
    1
  );

  return point(
    x1 + dx * t,
    y1 + dy * t
  );
}

function distanceToSegment(
  x,
  y,
  x1,
  y1,
  x2,
  y2
) {
  const closest =
    closestPointOnSegment(
      x,
      y,
      x1,
      y1,
      x2,
      y2
    );

  return Math.hypot(
    x - closest.x,
    y - closest.y
  );
}

function getShapePoints(shape) {
  if (shape.type === "polygon") {
    return shape.points;
  }

  if (shape.type === "rectangle") {
    const {
      x,
      y,
      width,
      height
    } = shape;

    return [
      point(x, y),
      point(x + width, y),
      point(x + width, y + height),
      point(x, y + height)
    ];
  }

  return [];
}

export function pointInShape(x, y, shape) {
  if (!shape) return false;

  if (shape.type === "circle") {
    if (shape.radius <= EPSILON) {
      return false;
    }

    const dx = x - shape.x;
    const dy = y - shape.y;

    return (
      dx * dx + dy * dy <=
      shape.radius * shape.radius
    );
  }

  if (shape.type === "rectangle") {
    if (
      shape.width <= EPSILON ||
      shape.height <= EPSILON
    ) {
      return false;
    }

    return (
      x >= shape.x &&
      x <= shape.x + shape.width &&
      y >= shape.y &&
      y <= shape.y + shape.height
    );
  }

  if (shape.type === "polygon") {
    const points = shape.points;

    if (!points || points.length < 3) {
      return false;
    }

    let inside = false;

    for (
      let i = 0, j = points.length - 1;
      i < points.length;
      j = i++
    ) {
      const a = points[i];
      const b = points[j];

      if (
        distanceToSegment(
          x, y,
          a.x, a.y,
          b.x, b.y
        ) < EPSILON
      ) {
        return true;
      }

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

  return false;
}

// ==========================================
// PLATFORM MEMBERSHIP
// ==========================================

export function isOnPlatform(arena, x, y) {
  if (
    !arena ||
    arena.fullyCollapsed ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return false;
  }

  const onSurface =
    arena.surfaces.some(
      shape => pointInShape(x, y, shape)
    );

  if (!onSurface) {
    return false;
  }

  const inHole =
    arena.holes.some(
      shape => pointInShape(x, y, shape)
    );

  return !inHole;
}

export function distanceToShapeEdge(
  x,
  y,
  shape
) {
  if (!shape) return Infinity;

  if (shape.type === "circle") {
    return Math.abs(
      Math.hypot(
        x - shape.x,
        y - shape.y
      ) - shape.radius
    );
  }

  const points = getShapePoints(shape);

  let minimum = Infinity;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];

    const b =
      points[(i + 1) % points.length];

    minimum = Math.min(
      minimum,
      distanceToSegment(
        x, y,
        a.x, a.y,
        b.x, b.y
      )
    );
  }

  return minimum;
}

// ==========================================
// EXPOSED PLATFORM BOUNDARIES
// ==========================================

function buildBoundarySegments(arena) {
  const segments = [];

  const shapes = [
    ...arena.surfaces,
    ...arena.holes
  ];

  for (const shape of shapes) {
    let points;

    if (shape.type === "circle") {
      points = [];

      const count = 64;

      for (let i = 0; i < count; i++) {
        const angle =
          i / count * Math.PI * 2;

        points.push(
          point(
            shape.x +
              Math.cos(angle) *
              shape.radius,

            shape.y +
              Math.sin(angle) *
              shape.radius
          )
        );
      }
    } else {
      points = getShapePoints(shape);
    }

    for (
      let i = 0;
      i < points.length;
      i++
    ) {
      const a = points[i];

      const b =
        points[(i + 1) % points.length];

      const dx = b.x - a.x;
      const dy = b.y - a.y;

      const length = Math.hypot(dx, dy);

      if (length < EPSILON) {
        continue;
      }

      const nx = -dy / length;
      const ny = dx / length;

      // Subdivision prevents shared tile
      // boundaries from becoming false edges.

      const divisions =
        Math.max(1, Math.ceil(length / 20));

      for (
        let j = 0;
        j < divisions;
        j++
      ) {
        const start = j / divisions;

        const end =
          (j + 1) / divisions;

        const x1 = lerp(a.x, b.x, start);
        const y1 = lerp(a.y, b.y, start);

        const x2 = lerp(a.x, b.x, end);
        const y2 = lerp(a.y, b.y, end);

        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;

        const sampleDistance =
          Math.max(
            0.1,
            (arena.scale ?? 1) * 0.5
          );

        const sideA = isOnPlatform(
          arena,
          mx + nx * sampleDistance,
          my + ny * sampleDistance
        );

        const sideB = isOnPlatform(
          arena,
          mx - nx * sampleDistance,
          my - ny * sampleDistance
        );

        if (sideA !== sideB) {
          segments.push({
            x1,
            y1,
            x2,
            y2,

            inwardX: sideA ? nx : -nx,
            inwardY: sideA ? ny : -ny
          });
        }
      }
    }
  }

  return segments;
}

export function getBoundarySegments(arena) {
  if (!arena) return [];

  if (!arena.boundarySegments) {
    arena.boundarySegments =
      buildBoundarySegments(arena);
  }

  return arena.boundarySegments;
}

export function distanceToEdge(arena, x, y) {
  if (!isOnPlatform(arena, x, y)) {
    return 0;
  }

  let minimum = Infinity;

  if (arena.surfaces.length === 1) {
    minimum = distanceToShapeEdge(
      x,
      y,
      arena.surfaces[0]
    );

    for (const hole of arena.holes) {
      minimum = Math.min(
        minimum,
        distanceToShapeEdge(x, y, hole)
      );
    }

    return minimum;
  }

  for (
    const edge of getBoundarySegments(arena)
  ) {
    minimum = Math.min(
      minimum,
      distanceToSegment(
        x,
        y,
        edge.x1,
        edge.y1,
        edge.x2,
        edge.y2
      )
    );
  }

  return Number.isFinite(minimum)
    ? minimum
    : 0;
}

export function getNearestBoundary(
  arena,
  x,
  y
) {
  let nearest = null;

  let minimum = Infinity;

  for (
    const edge of getBoundarySegments(arena)
  ) {
    const closest =
      closestPointOnSegment(
        x,
        y,
        edge.x1,
        edge.y1,
        edge.x2,
        edge.y2
      );

    const distance = Math.hypot(
      x - closest.x,
      y - closest.y
    );

    if (distance < minimum) {
      minimum = distance;

      nearest = {
        ...closest,
        distance,
        inwardX: edge.inwardX,
        inwardY: edge.inwardY
      };
    }
  }

  return nearest;
}

export function getInwardDirection(
  arena,
  x,
  y
) {
  const nearest =
    getNearestBoundary(arena, x, y);

  if (nearest) {
    return {
      x: nearest.inwardX,
      y: nearest.inwardY
    };
  }

  const center =
    arena?.safeZoneCenter ??
    point(W.centerX, W.centerY);

  const dx = center.x - x;
  const dy = center.y - y;

  const length = Math.hypot(dx, dy);

  if (length < EPSILON) {
    return point(0, 0);
  }

  return point(
    dx / length,
    dy / length
  );
}

// ==========================================
// POSITION SAFETY
// ==========================================

export function isClearOfBarriers(
  arena,
  x,
  y,
  radius = 0
) {
  for (const wall of arena.barriers) {
    const clearance =
      radius + wall.thickness / 2;

    const distance =
      distanceToSegment(
        x,
        y,
        wall.x1,
        wall.y1,
        wall.x2,
        wall.y2
      );

    if (distance < clearance) {
      return false;
    }
  }

  return true;
}

export function isSafePosition(
  arena,
  x,
  y,
  radius = CONFIG.player.radius
) {
  return (
    isOnPlatform(arena, x, y) &&
    distanceToEdge(arena, x, y) >= radius &&
    isClearOfBarriers(arena, x, y, radius)
  );
}

export function isPathOnPlatform(
  arena,
  x1,
  y1,
  x2,
  y2,
  radius = 0
) {
  const length = Math.hypot(
    x2 - x1,
    y2 - y1
  );

  const steps =
    Math.max(1, Math.ceil(length / 6));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    const x = lerp(x1, x2, t);
    const y = lerp(y1, y2, t);

    if (!isOnPlatform(arena, x, y)) {
      return false;
    }

    if (
      radius > 0 &&
      distanceToEdge(arena, x, y) < radius
    ) {
      return false;
    }
  }

  return true;
}

export function hasClearShot(
  arena,
  x1,
  y1,
  x2,
  y2,
  radius = CONFIG.projectile.radius
) {
  const length = Math.hypot(
    x2 - x1,
    y2 - y1
  );

  const steps =
    Math.max(1, Math.ceil(length / 4));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    const x = lerp(x1, x2, t);
    const y = lerp(y1, y2, t);

    if (
      !isOnPlatform(arena, x, y) ||
      !isClearOfBarriers(
        arena,
        x,
        y,
        radius
      )
    ) {
      return false;
    }
  }

  return true;
}

// ==========================================
// ARENA VALIDATION
// ==========================================

export function validateArena(arena) {
  const errors = [];

  if (!arena?.id) {
    errors.push("Missing arena identifier.");
  }

  if (!arena?.name) {
    errors.push("Missing arena name.");
  }

  if (
    !Array.isArray(arena?.surfaces) ||
    arena.surfaces.length === 0
  ) {
    errors.push("Missing arena surfaces.");
  }

  if (!Array.isArray(arena?.holes)) {
    errors.push("Missing holes array.");
  }

  if (!Array.isArray(arena?.barriers)) {
    errors.push("Missing barriers array.");
  }

  if (
    !Array.isArray(arena?.spawnPoints) ||
    arena.spawnPoints.length <
      CONFIG.match.playerCount
  ) {
    errors.push("Insufficient spawn points.");
  }

  if (
    !Array.isArray(arena?.powerupPoints) ||
    arena.powerupPoints.length === 0
  ) {
    errors.push("Missing power-up points.");
  }

  if (errors.length) {
    return errors;
  }

  const radius = CONFIG.player.radius;

  for (
    let i = 0;
    i < arena.spawnPoints.length;
    i++
  ) {
    const spawn = arena.spawnPoints[i];

    if (
      !isSafePosition(
        arena,
        spawn.x,
        spawn.y,
        radius
      )
    ) {
      errors.push(
        `Unsafe spawn point ${i + 1}.`
      );
    }

    for (
      let j = i + 1;
      j < arena.spawnPoints.length;
      j++
    ) {
      const other = arena.spawnPoints[j];

      if (
        Math.hypot(
          spawn.x - other.x,
          spawn.y - other.y
        ) < radius * 2
      ) {
        errors.push(
          `Overlapping spawns ${i + 1} and ${j + 1}.`
        );
      }
    }
  }

  const capsuleRadius =
    CONFIG.powerups.capsuleWidth / 2;

  const safePowerupPoints =
    arena.powerupPoints.filter(
      position =>
        isSafePosition(
          arena,
          position.x,
          position.y,
          capsuleRadius
        )
    );

  if (!safePowerupPoints.length) {
    errors.push(
      "No safe power-up landing positions."
    );
  }

  return errors;
}

// ==========================================
// ARENA CREATION
// ==========================================

export function createArena(id = "foundry") {
  const definition = ARENAS[id];

  if (!definition) {
    throw new Error(
      `Unknown arena: ${id}`
    );
  }

  const arena = clone(definition);

  arena.scale = 1;
  arena.elapsed = 0;
  arena.fullyCollapsed = false;

  arena.contracting = false;
  arena.contractionWarning = false;
  arena.contractionPhase = "normal";

  arena.safeZoneCenter = point(
    W.centerX,
    W.centerY
  );

  arena.boundarySegments = null;

  const errors = validateArena(arena);

  if (errors.length) {
    throw new Error(
      `${arena.name}: ${errors.join(" ")}`
    );
  }

  return arena;
}

export function getArenaCatalog() {
  return Object.values(ARENAS).map(
    arena => ({
      id: arena.id,
      name: arena.name,
      description: arena.description,
      environmentType: arena.environmentType
    })
  );
}

export function getArenaForRound(
  roundNumber = 1
) {
  const rotation =
    CONFIG.match.arenaRotation;

  const number = Math.max(
    1,
    Math.floor(roundNumber)
  );

  const index =
    (number - 1) % rotation.length;

  return createArena(rotation[index]);
}

export function selectRandomArena(
  excludedId = null
) {
  let choices =
    CONFIG.match.arenaRotation.filter(
      id => id !== excludedId
    );

  if (!choices.length) {
    choices = [
      ...CONFIG.match.arenaRotation
    ];
  }

  const index = Math.floor(
    Math.random() * choices.length
  );

  return createArena(choices[index]);
}

export function getSpawnPoint(
  arena,
  playerIndex
) {
  const spawn =
    arena.spawnPoints[
      playerIndex %
      arena.spawnPoints.length
    ];

  return { ...spawn };
}

export function getPowerupPosition(arena) {
  const radius =
    CONFIG.powerups.capsuleWidth / 2;

  const candidates =
    arena.powerupPoints.filter(
      position =>
        isSafePosition(
          arena,
          position.x,
          position.y,
          radius
        )
    );

  if (!candidates.length) {
    return null;
  }

  const index = Math.floor(
    Math.random() * candidates.length
  );

  return {
    ...candidates[index]
  };
}

// ==========================================
// SAFE ZONE SELECTION
// ==========================================

export function selectSafeZoneCenter(
  arena,
  previousCenter = null
) {
  const targets =
    arena.safeZoneTargets ??
    [point(W.centerX, W.centerY)];

  let candidates = targets.filter(
    target =>
      isOnPlatform(
        arena,
        target.x,
        target.y
      )
  );

  if (
    previousCenter &&
    candidates.length > 1
  ) {
    candidates = candidates.filter(
      target =>
        Math.hypot(
          target.x - previousCenter.x,
          target.y - previousCenter.y
        ) > 25
    );
  }

  if (!candidates.length) {
    return point(
      W.centerX,
      W.centerY
    );
  }

  const target =
    candidates[
      Math.floor(
        Math.random() * candidates.length
      )
    ];

  const dx = target.x - W.centerX;
  const dy = target.y - W.centerY;

  const distance = Math.hypot(dx, dy);

  const maximum =
    C.maximumCenterShift;

  if (
    distance > maximum &&
    distance > EPSILON
  ) {
    const ratio = maximum / distance;

    return point(
      W.centerX + dx * ratio,
      W.centerY + dy * ratio
    );
  }

  return { ...target };
}

// ==========================================
// CONTRACTION TIMELINE
// ==========================================

export function getContractionState(
  elapsed = 0
) {
  const time = Math.max(0, elapsed);

  if (!C.enabled) {
    return {
      phase: "normal",
      scale: 1,
      progress: 0,
      warning: false,
      contracting: false,
      collapsed: false
    };
  }

  if (time < C.startTime) {
    return {
      phase: "normal",
      scale: 1,
      progress: 0,

      warning:
        time >=
        C.startTime - C.warningDuration,

      contracting: false,
      collapsed: false
    };
  }

  if (time < C.accelerationTime) {
    const progress = clamp(
      (time - C.startTime) /
      (
        C.accelerationTime -
        C.startTime
      ),
      0,
      1
    );

    return {
      phase: "contracting",

      scale: lerp(
        1,
        C.intermediateScale,
        progress
      ),

      progress,
      warning: true,
      contracting: true,
      collapsed: false
    };
  }

  if (time < C.finalPhaseTime) {
    const progress = clamp(
      (time - C.accelerationTime) /
      (
        C.finalPhaseTime -
        C.accelerationTime
      ),
      0,
      1
    );

    return {
      phase: "accelerated",

      scale: lerp(
        C.intermediateScale,
        C.finalPhaseScale,
        progress
      ),

      progress,
      warning: true,
      contracting: true,
      collapsed: false
    };
  }

  const progress = clamp(
    (time - C.finalPhaseTime) /
    (
      C.collapseTime -
      C.finalPhaseTime
    ),
    0,
    1
  );

  const minimum =
    C.finalCollapseEnabled
      ? C.minimumScale
      : 0.08;

  const scale = lerp(
    C.finalPhaseScale,
    minimum,
    progress
  );

  return {
    phase: "final",
    scale,
    progress,
    warning: true,
    contracting: true,

    collapsed:
      C.finalCollapseEnabled &&
      scale <= EPSILON
  };
}

// ==========================================
// GEOMETRY TRANSFORMATION
// ==========================================

function transformPoint(
  x,
  y,
  scale,
  center
) {
  return point(
    center.x +
      (x - W.centerX) * scale,

    center.y +
      (y - W.centerY) * scale
  );
}

function transformShape(
  shape,
  scale,
  center
) {
  if (shape.type === "circle") {
    const position = transformPoint(
      shape.x,
      shape.y,
      scale,
      center
    );

    return {
      ...shape,
      ...position,
      radius: shape.radius * scale
    };
  }

  if (shape.type === "rectangle") {
    const position = transformPoint(
      shape.x,
      shape.y,
      scale,
      center
    );

    return {
      ...shape,
      ...position,
      width: shape.width * scale,
      height: shape.height * scale
    };
  }

  if (shape.type === "polygon") {
    return {
      ...shape,

      points: shape.points.map(
        position =>
          transformPoint(
            position.x,
            position.y,
            scale,
            center
          )
      )
    };
  }

  throw new Error(
    `Unsupported shape: ${shape.type}`
  );
}

function rotatePoint(
  x,
  y,
  centerX,
  centerY,
  angle
) {
  const dx = x - centerX;
  const dy = y - centerY;

  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);

  return point(
    centerX + dx * cosine - dy * sine,
    centerY + dx * sine + dy * cosine
  );
}

// ==========================================
// DYNAMIC BARRIERS
// ==========================================

function animateBarrier(wall, elapsed) {
  const result = { ...wall };

  if (!E.enabled || !wall.motion) {
    return result;
  }

  const motion = wall.motion;

  if (
    motion.type === "rotate" &&
    E.rotatingBarriers
  ) {
    const angle =
      elapsed * motion.speed;

    const a = rotatePoint(
      wall.x1,
      wall.y1,
      motion.centerX,
      motion.centerY,
      angle
    );

    const b = rotatePoint(
      wall.x2,
      wall.y2,
      motion.centerX,
      motion.centerY,
      angle
    );

    result.x1 = a.x;
    result.y1 = a.y;
    result.x2 = b.x;
    result.y2 = b.y;

    result.dynamic = true;
  }

  if (
    motion.type === "translate" &&
    E.movingBarriers
  ) {
    const offset =
      Math.sin(
        elapsed * motion.speed +
        (motion.phase ?? 0)
      ) * motion.amplitude;

    if (motion.axis === "x") {
      result.x1 += offset;
      result.x2 += offset;
    } else {
      result.y1 += offset;
      result.y2 += offset;
    }

    result.dynamic = true;
  }

  return result;
}

function transformBarrier(
  wall,
  scale,
  center
) {
  const a = transformPoint(
    wall.x1,
    wall.y1,
    scale,
    center
  );

  const b = transformPoint(
    wall.x2,
    wall.y2,
    scale,
    center
  );

  return {
    ...wall,

    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,

    thickness: Math.max(
      2,
      wall.thickness * scale
    )
  };
}

function barrierIsUsable(arena, wall) {
  const length = Math.hypot(
    wall.x2 - wall.x1,
    wall.y2 - wall.y1
  );

  if (length < 10) {
    return false;
  }

  const samples =
    Math.max(2, Math.ceil(length / 12));

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;

    const x = lerp(wall.x1, wall.x2, t);
    const y = lerp(wall.y1, wall.y2, t);

    if (!isOnPlatform(arena, x, y)) {
      return false;
    }
  }

  return true;
}

// ==========================================
// COLLAPSING TILE ENVIRONMENT
// ==========================================

function updateTiles(
  originalTiles,
  elapsed,
  scale,
  center
) {
  if (!originalTiles) {
    return null;
  }

  return originalTiles.map(tile => {
    const collapseEnabled =
      E.enabled &&
      E.collapsingSections &&
      Number.isFinite(tile.collapseTime);

    const collapsed =
      collapseEnabled &&
      elapsed >= tile.collapseTime;

    const warning =
      collapseEnabled &&
      !collapsed &&
      elapsed >=
        tile.collapseTime -
        E.collapseWarningDuration;

    const position = transformPoint(
      tile.x,
      tile.y,
      scale,
      center
    );

    return {
      ...tile,
      ...position,

      width: tile.width * scale,
      height: tile.height * scale,

      collapsed,
      warning
    };
  });
}

// ==========================================
// ARENA SCALING
// ==========================================

export function scaleArena(
  original,
  requestedScale = 1,
  options = {}
) {
  const scale = clamp(
    requestedScale,
    0,
    1
  );

  const elapsed = Math.max(
    0,
    options.elapsed ??
    original.elapsed ??
    0
  );

  const target =
    options.safeZoneCenter ??
    point(W.centerX, W.centerY);

  const shiftProgress = 1 - scale;

  const center = point(
    lerp(
      W.centerX,
      target.x,
      shiftProgress
    ),

    lerp(
      W.centerY,
      target.y,
      shiftProgress
    )
  );

  const arena = {
    ...original,

    scale,
    elapsed,

    safeZoneCenter: center,

    contracting:
      options.contracting ??
      scale < 1,

    contractionWarning:
      options.warning ?? false,

    contractionPhase:
      options.phase ?? "normal",

    fullyCollapsed:
      scale <= EPSILON,

    boundarySegments: null
  };

  if (arena.fullyCollapsed) {
    arena.surfaces = [];
    arena.holes = [];
    arena.barriers = [];
    arena.tiles = [];
    arena.powerupPoints = [];

    return arena;
  }

  arena.tiles = updateTiles(
    original.tiles,
    elapsed,
    scale,
    center
  );

  if (arena.tiles) {
    arena.surfaces = arena.tiles
      .filter(tile => !tile.collapsed)
      .map(tileToSurface);
  } else {
    arena.surfaces =
      original.surfaces.map(
        shape =>
          transformShape(
            shape,
            scale,
            center
          )
      );
  }

  arena.holes =
    original.holes.map(
      shape =>
        transformShape(
          shape,
          scale,
          center
        )
    );

  arena.barriers =
    original.barriers.map(wall => {
      const animated =
        animateBarrier(wall, elapsed);

      return transformBarrier(
        animated,
        scale,
        center
      );
    });

  // Remove barriers that no longer belong
  // to the surviving platform.

  if (C.removeObsoleteBarriers) {
    arena.barriers =
      arena.barriers.filter(
        wall => barrierIsUsable(
          arena,
          wall
        )
      );
  }

  // Clear obstacles in the final phase
  // to prevent indefinite stalemates.

  if (scale < 0.28) {
    arena.barriers = [];
  }

  arena.spawnPoints =
    original.spawnPoints.map(
      position =>
        transformPoint(
          position.x,
          position.y,
          scale,
          center
        )
    );

  arena.powerupPoints =
    original.powerupPoints.map(
      position =>
        transformPoint(
          position.x,
          position.y,
          scale,
          center
        )
    );

  return arena;
}

// ==========================================
// LIVE ENVIRONMENT UPDATE
// ==========================================

export function updateArena(
  original,
  elapsed,
  options = {}
) {
  const contraction =
    getContractionState(elapsed);

  const target =
    C.shiftingCenter
      ? (
          options.safeZoneCenter ??
          point(W.centerX, W.centerY)
        )
      : point(W.centerX, W.centerY);

  const scale =
    original.shrinkable
      ? contraction.scale
      : 1;

  const arena = scaleArena(
    original,
    scale,
    {
      elapsed,
      safeZoneCenter: target,

      contracting:
        contraction.contracting,

      warning:
        contraction.warning,

      phase:
        contraction.phase
    }
  );

  arena.contractionProgress =
    contraction.progress;

  return arena;
}

// ==========================================
// SAFE POSITION SEARCH
// ==========================================

export function findNearestSafePosition(
  arena,
  x,
  y,
  radius = CONFIG.player.radius
) {
  if (
    isSafePosition(
      arena,
      x,
      y,
      radius
    )
  ) {
    return point(x, y);
  }

  const step = Math.max(8, radius);

  const maximumDistance = Math.hypot(
    W.width,
    W.height
  );

  for (
    let distance = step;
    distance <= maximumDistance;
    distance += step
  ) {
    const samples = 24;

    for (
      let i = 0;
      i < samples;
      i++
    ) {
      const angle =
        i / samples * Math.PI * 2;

      const candidateX =
        x + Math.cos(angle) * distance;

      const candidateY =
        y + Math.sin(angle) * distance;

      if (
        isSafePosition(
          arena,
          candidateX,
          candidateY,
          radius
        )
      ) {
        return point(
          candidateX,
          candidateY
        );
      }
    }
  }

  return null;
}

// ==========================================
// ARENA BOUNDS
// ==========================================

export function getArenaBounds(arena) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const shape of arena.surfaces) {
    if (shape.type === "circle") {
      minX = Math.min(
        minX,
        shape.x - shape.radius
      );

      maxX = Math.max(
        maxX,
        shape.x + shape.radius
      );

      minY = Math.min(
        minY,
        shape.y - shape.radius
      );

      maxY = Math.max(
        maxY,
        shape.y + shape.radius
      );

      continue;
    }

    for (
      const position of getShapePoints(shape)
    ) {
      minX = Math.min(minX, position.x);
      minY = Math.min(minY, position.y);
      maxX = Math.max(maxX, position.x);
      maxY = Math.max(maxY, position.y);
    }
  }

  if (!Number.isFinite(minX)) {
    return null;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,

    width: maxX - minX,
    height: maxY - minY,

    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2
  };
}
