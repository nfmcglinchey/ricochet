/**
 * RICOCHET
 * Arena and Combat Rendering Engine
 * Version: 0.0.3
 */

import { CONFIG } from "./config.js";

import {
  getBoundarySegments
} from "./arenas.js";

const W = CONFIG.world;
const R = CONFIG.rendering;

const COLORS = {
  background: "#101318",
  platform: "#29343e",
  platformEdge: "#8295a5",
  floorGrid: "#35414c",
  barrier: "#aab8c4",
  barrierDark: "#53616e",
  hazard: "#e16b58",
  warning: "#e5bd55",
  text: "#eef1f4",
  muted: "#929ca8"
};

const FONT =
  "system-ui, -apple-system, sans-serif";

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mix(a, b, amount) {
  return a + (b - a) * amount;
}

function instabilityColor(value) {
  if (value >= 175) return "#ef6262";
  if (value >= 125) return "#ed9454";
  if (value >= 75) return "#e5bd55";

  return "#eef1f4";
}

// ==========================================
// RENDERER
// ==========================================

export class Renderer {

  constructor(canvas) {
    if (!canvas) {
      throw new Error("Missing game canvas.");
    }

    this.canvas = canvas;

    this.ctx = canvas.getContext("2d", {
      alpha: false
    });

    if (!this.ctx) {
      throw new Error(
        "Canvas rendering is unavailable."
      );
    }

    this.viewport = {
      width: 1,
      height: 1,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      dpr: 1
    };

    this.particles = [];
    this.rings = [];
    this.combatText = [];
    this.flashes = [];

    this.maximumParticles = 100;
    this.maximumRings = 24;
    this.maximumCombatText = 12;

    this.reducedMotion =
      CONFIG.settings.reducedMotion ?? false;

    this.clock = 0;
    this.destroyed = false;

    this.arenaCache = null;

    this.resizeHandler =
      () => this.resize();

    window.addEventListener(
      "resize",
      this.resizeHandler
    );

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver =
        new ResizeObserver(
          this.resizeHandler
        );

      this.resizeObserver.observe(
        this.canvas
      );
    }

    this.resize();
  }

  // ========================================
  // RESPONSIVE VIEWPORT
  // ========================================

  resize() {
    if (this.destroyed) return;

    const bounds =
      this.canvas.getBoundingClientRect();

    const width = Math.max(
      1,
      bounds.width
    );

    const height = Math.max(
      1,
      bounds.height
    );

    const dpr = Math.min(
      window.devicePixelRatio || 1,
      CONFIG.simulation.maxDevicePixelRatio
    );

    const pixelWidth =
      Math.round(width * dpr);

    const pixelHeight =
      Math.round(height * dpr);

    if (this.canvas.width !== pixelWidth) {
      this.canvas.width = pixelWidth;
    }

    if (this.canvas.height !== pixelHeight) {
      this.canvas.height = pixelHeight;
    }

    const scale = Math.min(
      width / W.width,
      height / W.height
    );

    this.viewport = {
      width,
      height,
      dpr,
      scale,

      offsetX:
        (width - W.width * scale) / 2,

      offsetY:
        (height - W.height * scale) / 2
    };
  }

  getViewport() {
    return { ...this.viewport };
  }

  setReducedMotion(enabled) {
    this.reducedMotion = Boolean(enabled);

    if (this.reducedMotion) {
      this.particles.length = 0;
      this.rings.length = 0;
    }
  }

  beginFrame() {
    const ctx = this.ctx;
    const v = this.viewport;

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.globalAlpha = 1;

    ctx.globalCompositeOperation =
      "source-over";

    ctx.fillStyle = COLORS.background;

    ctx.fillRect(
      0,
      0,
      this.canvas.width,
      this.canvas.height
    );

    ctx.setTransform(
      v.scale * v.dpr,
      0,
      0,
      v.scale * v.dpr,
      v.offsetX * v.dpr,
      v.offsetY * v.dpr
    );

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  // ========================================
  // GEOMETRY
  // ========================================

  traceShape(shape) {
    const ctx = this.ctx;

    if (shape.type === "circle") {
      if (shape.radius <= 0) return;

      ctx.moveTo(
        shape.x + shape.radius,
        shape.y
      );

      ctx.arc(
        shape.x,
        shape.y,
        shape.radius,
        0,
        Math.PI * 2
      );

      ctx.closePath();

      return;
    }

    if (shape.type === "rectangle") {
      ctx.rect(
        shape.x,
        shape.y,
        shape.width,
        shape.height
      );

      return;
    }

    if (
      shape.type === "polygon" &&
      shape.points?.length
    ) {
      ctx.moveTo(
        shape.points[0].x,
        shape.points[0].y
      );

      for (
        let i = 1;
        i < shape.points.length;
        i++
      ) {
        ctx.lineTo(
          shape.points[i].x,
          shape.points[i].y
        );
      }

      ctx.closePath();
    }
  }

  fillShape(shape, color) {
    const ctx = this.ctx;

    ctx.beginPath();

    this.traceShape(shape);

    ctx.fillStyle = color;
    ctx.fill();
  }

  traceSurfaces(arena) {
    const ctx = this.ctx;

    ctx.beginPath();

    for (const surface of arena.surfaces) {
      this.traceShape(surface);
    }
  }

  traceBoundary(arena) {
    const ctx = this.ctx;

    ctx.beginPath();

    if (arena.surfaces.length === 1) {
      this.traceShape(arena.surfaces[0]);

      for (const hole of arena.holes) {
        this.traceShape(hole);
      }

      return;
    }

    for (
      const edge of getBoundarySegments(arena)
    ) {
      ctx.moveTo(edge.x1, edge.y1);
      ctx.lineTo(edge.x2, edge.y2);
    }
  }

  // ========================================
  // BACKGROUND
  // ========================================

  drawBackground() {
    const ctx = this.ctx;

    ctx.save();

    ctx.strokeStyle = "#1b222a";
    ctx.lineWidth = 1;

    const spacing = 48;

    ctx.beginPath();

    for (
      let x = 0;
      x <= W.width;
      x += spacing
    ) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, W.height);
    }

    for (
      let y = 0;
      y <= W.height;
      y += spacing
    ) {
      ctx.moveTo(0, y);
      ctx.lineTo(W.width, y);
    }

    ctx.stroke();

    ctx.restore();
  }

  // ========================================
  // PLATFORM SURFACE
  // ========================================

  drawPlatform(arena) {
    if (
      arena.fullyCollapsed ||
      !arena.surfaces.length
    ) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    this.traceSurfaces(arena);

    ctx.fillStyle =
      R.platformColor ??
      COLORS.platform;

    ctx.fill();

    ctx.clip();

    this.drawFloorDetails(arena);
    this.drawArenaMarkings(arena);

    ctx.restore();

    // Holes are explicitly painted using
    // the background color.

    for (const hole of arena.holes) {
      this.fillShape(
        hole,
        COLORS.background
      );
    }

    this.drawTileDetails(arena);
    this.drawPlatformEdges(arena);
  }

  drawFloorDetails(arena) {
    const ctx = this.ctx;

    ctx.save();

    ctx.strokeStyle = COLORS.floorGrid;
    ctx.lineWidth = 0.8;

    const spacing = 52;

    ctx.beginPath();

    for (
      let x = 0;
      x <= W.width;
      x += spacing
    ) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, W.height);
    }

    for (
      let y = 0;
      y <= W.height;
      y += spacing
    ) {
      ctx.moveTo(0, y);
      ctx.lineTo(W.width, y);
    }

    ctx.stroke();

    // Small architectural intersections.

    if ((arena.scale ?? 1) > 0.55) {
      ctx.fillStyle = "#43515d";

      for (
        let x = spacing;
        x < W.width;
        x += spacing
      ) {
        for (
          let y = spacing;
          y < W.height;
          y += spacing
        ) {
          ctx.fillRect(
            x - 1,
            y - 1,
            2,
            2
          );
        }
      }
    }

    ctx.restore();
  }

  drawArenaMarkings(arena) {
    const ctx = this.ctx;

    const center =
      arena.safeZoneCenter ??
      {
        x: W.centerX,
        y: W.centerY
      };

    const scale = arena.scale ?? 1;

    if (scale < 0.25) return;

    ctx.save();

    ctx.translate(center.x, center.y);

    ctx.strokeStyle = "#45535f";
    ctx.lineWidth = 1.5;

    const size = 30 * scale;

    ctx.beginPath();

    ctx.moveTo(-size, 0);
    ctx.lineTo(-size * 0.4, 0);

    ctx.moveTo(size * 0.4, 0);
    ctx.lineTo(size, 0);

    ctx.moveTo(0, -size);
    ctx.lineTo(0, -size * 0.4);

    ctx.moveTo(0, size * 0.4);
    ctx.lineTo(0, size);

    ctx.stroke();

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      70 * scale,
      0,
      Math.PI * 2
    );

    ctx.setLineDash([4, 10]);
    ctx.stroke();

    ctx.setLineDash([]);

    ctx.restore();
  }

  // ========================================
  // PLATFORM EDGES
  // ========================================

  drawPlatformEdges(arena) {
    const ctx = this.ctx;

    ctx.save();

    this.traceBoundary(arena);

    ctx.strokeStyle =
      arena.contracting
        ? COLORS.hazard
        : COLORS.platformEdge;

    ctx.lineWidth =
      arena.contracting ? 3 : 2;

    ctx.stroke();

    if (
      arena.contractionWarning &&
      !arena.contracting
    ) {
      const pulse = this.reducedMotion
        ? 0.8
        : 0.55 +
          Math.sin(this.clock * 7) * 0.25;

      ctx.globalAlpha = pulse;
      ctx.strokeStyle = COLORS.warning;
      ctx.lineWidth = 3;

      ctx.stroke();
    }

    ctx.restore();
  }

  // ========================================
  // COLLAPSING FLOOR TILES
  // ========================================

  drawTileDetails(arena) {
    if (!arena.tiles?.length) return;

    const ctx = this.ctx;

    for (const tile of arena.tiles) {
      if (tile.collapsed) continue;

      ctx.save();

      ctx.strokeStyle = "#52606b";
      ctx.lineWidth = 1.2;

      ctx.strokeRect(
        tile.x + 1,
        tile.y + 1,
        Math.max(0, tile.width - 2),
        Math.max(0, tile.height - 2)
      );

      if (tile.warning) {
        this.drawWarningTile(tile);
      }

      ctx.restore();
    }
  }

  drawWarningTile(tile) {
    const ctx = this.ctx;

    const pulse = this.reducedMotion
      ? 0.2
      : 0.18 +
        Math.sin(this.clock * 10) * 0.08;

    ctx.save();

    ctx.fillStyle =
      `rgba(225,107,88,${pulse})`;

    ctx.fillRect(
      tile.x,
      tile.y,
      tile.width,
      tile.height
    );

    ctx.beginPath();

    ctx.rect(
      tile.x,
      tile.y,
      tile.width,
      tile.height
    );

    ctx.clip();

    ctx.strokeStyle =
      "rgba(225,107,88,0.55)";

    ctx.lineWidth = 3;

    const spacing = 14;

    for (
      let x = -tile.height;
      x < tile.width;
      x += spacing
    ) {
      ctx.beginPath();

      ctx.moveTo(
        tile.x + x,
        tile.y + tile.height
      );

      ctx.lineTo(
        tile.x + x + tile.height,
        tile.y
      );

      ctx.stroke();
    }

    ctx.strokeStyle = COLORS.hazard;
    ctx.lineWidth = 3;

    ctx.strokeRect(
      tile.x + 2,
      tile.y + 2,
      Math.max(0, tile.width - 4),
      Math.max(0, tile.height - 4)
    );

    if (
      tile.width > 36 &&
      tile.height > 36
    ) {
      ctx.fillStyle = COLORS.text;

      ctx.font =
        `700 22px ${FONT}`;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillText(
        "!",
        tile.x + tile.width / 2,
        tile.y + tile.height / 2
      );
    }

    ctx.restore();
  }

  // ========================================
  // BARRIERS
  // ========================================

  drawBarrier(wall) {
    const ctx = this.ctx;

    ctx.save();

    ctx.lineCap = "butt";

    ctx.beginPath();

    ctx.moveTo(wall.x1, wall.y1);
    ctx.lineTo(wall.x2, wall.y2);

    ctx.strokeStyle =
      COLORS.barrierDark;

    ctx.lineWidth =
      wall.thickness + 3;

    ctx.stroke();

    ctx.strokeStyle =
      wall.dynamic
        ? "#c6b27a"
        : COLORS.barrier;

    ctx.lineWidth =
      wall.thickness;

    ctx.stroke();

    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;

    const length = Math.hypot(dx, dy);

    if (length > 0) {
      const nx = -dy / length;
      const ny = dx / length;

      const offset =
        wall.thickness * 0.25;

      ctx.beginPath();

      ctx.moveTo(
        wall.x1 + nx * offset,
        wall.y1 + ny * offset
      );

      ctx.lineTo(
        wall.x2 + nx * offset,
        wall.y2 + ny * offset
      );

      ctx.strokeStyle =
        "rgba(255,255,255,0.22)";

      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    this.drawBarrierEnd(
      wall.x1,
      wall.y1,
      wall.thickness
    );

    this.drawBarrierEnd(
      wall.x2,
      wall.y2,
      wall.thickness
    );

    ctx.restore();
  }

  drawBarrierEnd(x, y, thickness) {
    const ctx = this.ctx;

    const size = thickness + 2;

    ctx.fillStyle = COLORS.barrierDark;

    ctx.fillRect(
      x - size / 2,
      y - size / 2,
      size,
      size
    );

    ctx.fillStyle = "#d3dae0";

    ctx.fillRect(
      x - 2,
      y - 2,
      4,
      4
    );
  }

  drawArena(arena) {
    if (!arena) return;

    this.drawBackground();
    this.drawPlatform(arena);

    for (const wall of arena.barriers) {
      this.drawBarrier(wall);
    }
  }

  // ========================================
  // MOTION TRAILS
  // ========================================

  drawTrail(
    body,
    color,
    maximumDistance = 20,
    opacity = 0.25
  ) {
    if (
      this.reducedMotion ||
      !body.trail?.length
    ) {
      return;
    }

    const ctx = this.ctx;

    const points = [
      ...body.trail,
      { x: body.x, y: body.y }
    ];

    let remaining = maximumDistance;

    ctx.save();

    ctx.strokeStyle = color;

    for (
      let i = points.length - 1;
      i > 0 && remaining > 0;
      i--
    ) {
      const a = points[i];
      const b = points[i - 1];

      const length = Math.hypot(
        b.x - a.x,
        b.y - a.y
      );

      if (length < 0.01) continue;

      const amount = Math.min(
        1,
        remaining / length
      );

      const progress =
        remaining / maximumDistance;

      ctx.globalAlpha =
        opacity * progress;

      ctx.lineWidth = Math.max(
        1,
        body.radius * 0.8 * progress
      );

      ctx.beginPath();

      ctx.moveTo(a.x, a.y);

      ctx.lineTo(
        mix(a.x, b.x, amount),
        mix(a.y, b.y, amount)
      );

      ctx.stroke();

      remaining -= length;
    }

    ctx.restore();
  }

  // ========================================
  // PLAYER RENDERING
  // ========================================

  drawPlayer(player) {
    if (!player.alive) return;

    const ctx = this.ctx;

    const radius = player.radius;

    this.drawTrail(
      player,
      player.color,
      24,
      0.24
    );

    ctx.save();

    ctx.translate(
      player.x,
      player.y
    );

    // Human-player identification ring.

    if (player.human) {
      ctx.beginPath();

      ctx.arc(
        0,
        0,
        radius + 4,
        0,
        Math.PI * 2
      );

      ctx.strokeStyle =
        "rgba(238,241,244,0.85)";

      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Flat player body.

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      radius,
      0,
      Math.PI * 2
    );

    ctx.fillStyle = player.color;
    ctx.fill();

    ctx.strokeStyle = "#101318";

    ctx.lineWidth =
      R.playerOutlineWidth ?? 1.5;

    ctx.stroke();

    // Directional chevron.

    this.drawFacingIndicator(player);

    // Temporary impact flash.

    const flash = this.flashes.find(
      item => item.playerId === player.id
    );

    if (flash) {
      ctx.beginPath();

      ctx.arc(
        0,
        0,
        radius,
        0,
        Math.PI * 2
      );

      ctx.fillStyle =
        `rgba(255,255,255,${flash.life / flash.duration * 0.5})`;

      ctx.fill();
    }

    this.drawPlayerProtection(player);
    this.drawActivePowerup(player);

    ctx.restore();

    this.drawPlayerLabel(player);
    this.drawPlayerAmmo(player);
  }

  drawFacingIndicator(player) {
    const ctx = this.ctx;

    const radius = player.radius;

    const angle =
      Number.isFinite(player.facingAngle)
        ? player.facingAngle
        : Math.atan2(
            player.facingY ?? -1,
            player.facingX ?? 0
          );

    ctx.save();

    ctx.rotate(angle);

    // Dark outline preserves contrast
    // on every player color.

    ctx.beginPath();

    ctx.moveTo(
      -radius * 0.28,
      -radius * 0.43
    );

    ctx.lineTo(
      radius * 0.49,
      0
    );

    ctx.lineTo(
      -radius * 0.28,
      radius * 0.43
    );

    ctx.strokeStyle = "#18222c";

    ctx.lineWidth =
      Math.max(3, radius * 0.32);

    ctx.stroke();

    ctx.strokeStyle = "#f5f7fa";

    ctx.lineWidth =
      Math.max(1.8, radius * 0.18);

    ctx.stroke();

    ctx.restore();
  }

  drawPlayerProtection(player) {
    const ctx = this.ctx;

    if (player.protection > 0) {
      ctx.beginPath();

      ctx.arc(
        0,
        0,
        player.radius + 7,
        0,
        Math.PI * 2
      );

      ctx.strokeStyle =
        "rgba(238,241,244,0.45)";

      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (player.shieldHits > 0) {
      ctx.beginPath();

      ctx.arc(
        0,
        0,
        player.radius + 8,
        0,
        Math.PI * 2
      );

      ctx.strokeStyle = "#65c5a3";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    if (player.edgeProtected) {
      ctx.beginPath();

      ctx.arc(
        0,
        0,
        player.radius + 5,
        0,
        Math.PI * 2
      );

      ctx.strokeStyle =
        "rgba(229,189,85,0.65)";

      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  drawActivePowerup(player) {
    if (!player.activePowerup) return;

    const definition =
      CONFIG.powerups.types[
        player.activePowerup
      ];

    if (!definition) return;

    const ctx = this.ctx;

    const duration =
      definition.duration ??
      CONFIG.powerups.defaultDuration;

    const progress = clamp(
      player.powerupTime /
      Math.max(0.01, duration),
      0,
      1
    );

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      player.radius + 10,
      -Math.PI / 2,
      -Math.PI / 2 +
        Math.PI * 2 * progress
    );

    ctx.strokeStyle = definition.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  drawPlayerLabel(player) {
    const ctx = this.ctx;

    const instability = Math.round(
      player.instability ?? 0
    );

    const fontSize = player.human
      ? 18
      : 16;

    const y =
      player.y - player.radius - 13;

    ctx.save();

    ctx.font =
      `800 ${fontSize}px ${FONT}`;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.lineWidth = 4;
    ctx.strokeStyle = "#101318";

    const label = `${instability}%`;

    ctx.strokeText(
      label,
      player.x,
      y
    );

    ctx.fillStyle =
      instabilityColor(instability);

    ctx.fillText(
      label,
      player.x,
      y
    );

    if (player.human) {
      ctx.font = `700 10px ${FONT}`;

      ctx.strokeText(
        "YOU",
        player.x,
        y - 16
      );

      ctx.fillStyle = "#dce8f3";

      ctx.fillText(
        "YOU",
        player.x,
        y - 16
      );
    }

    ctx.restore();
  }

  drawPlayerAmmo(player) {
    // Opponent ammunition is not displayed
    // to avoid unnecessary arena clutter.

    if (!player.human) return;

    const ctx = this.ctx;

    const maximum =
      CONFIG.projectile.maxAmmo;

    const width = 5;
    const gap = 2;

    const total =
      maximum * width +
      (maximum - 1) * gap;

    const startX =
      player.x - total / 2;

    const y =
      player.y + player.radius + 8;

    ctx.save();

    for (let i = 0; i < maximum; i++) {
      ctx.fillStyle =
        i < player.ammo
          ? player.color
          : "#46515c";

      ctx.fillRect(
        startX + i * (width + gap),
        y,
        width,
        3
      );
    }

    ctx.restore();
  }

  // ========================================
  // FALL ANIMATION
  // ========================================

  drawFallingPlayer(player) {
    if (player.alive) return;

    const duration =
      CONFIG.player.fallAnimationDuration ??
      0.35;

    const progress = clamp(
      player.fallTime / duration,
      0,
      1
    );

    if (progress >= 1) return;

    const ctx = this.ctx;

    const radius =
      player.radius *
      (1 - progress * 0.75);

    ctx.save();

    ctx.globalAlpha = 1 - progress;

    ctx.beginPath();

    ctx.arc(
      player.x,
      player.y + progress * 10,
      Math.max(0.1, radius),
      0,
      Math.PI * 2
    );

    ctx.fillStyle = player.color;
    ctx.fill();

    ctx.restore();
  }

  // ========================================
  // PROJECTILES
  // ========================================

  drawProjectile(projectile, world) {
    if (!projectile.alive) return;

    const ctx = this.ctx;

    const owner = world.players.find(
      player =>
        player.id === projectile.ownerId
    );

    const banked =
      projectile.bounces > 0;

    const color = banked
      ? "#f4d279"
      : owner?.color ??
        COLORS.text;

    this.drawTrail(
      projectile,
      color,
      banked ? 25 : 17,
      banked ? 0.5 : 0.32
    );

    ctx.save();

    ctx.beginPath();

    ctx.arc(
      projectile.x,
      projectile.y,
      projectile.radius,
      0,
      Math.PI * 2
    );

    ctx.fillStyle = color;
    ctx.fill();

    if (banked) {
      ctx.beginPath();

      ctx.arc(
        projectile.x,
        projectile.y,
        projectile.radius + 1.8,
        0,
        Math.PI * 2
      );

      ctx.strokeStyle = "#f4d279";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();
  }

  // ========================================
  // POWER-UP CAPSULE
  // ========================================

  drawCapsule(capsule) {
    if (!capsule?.alive) return;

    const definition =
      CONFIG.powerups.types[
        capsule.type
      ];

    const color =
      definition?.color ??
      COLORS.warning;

    const symbol =
      definition?.symbol ?? "?";

    const width =
      CONFIG.powerups.capsuleWidth;

    const height =
      CONFIG.powerups.capsuleHeight;

    const ctx = this.ctx;

    ctx.save();

    ctx.translate(
      capsule.x,
      capsule.y
    );

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      width * 0.8,
      0,
      Math.PI * 2
    );

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    ctx.setLineDash([3, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#151c24";

    ctx.fillRect(
      -width / 2,
      -height / 2,
      width,
      height
    );

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;

    ctx.strokeRect(
      -width / 2,
      -height / 2,
      width,
      height
    );

    ctx.font =
      `800 ${Math.max(10, height - 1)}px ${FONT}`;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = COLORS.text;

    ctx.fillText(symbol, 0, 0);

    ctx.restore();
  }

  drawDropWarning(warning) {
    if (!warning?.position) return;

    const ctx = this.ctx;

    const { x, y } =
      warning.position;

    const pulse = this.reducedMotion
      ? 0.8
      : 0.7 +
        Math.sin(this.clock * 8) * 0.2;

    ctx.save();

    ctx.translate(x, y);
    ctx.globalAlpha = pulse;

    ctx.strokeStyle = COLORS.warning;
    ctx.lineWidth = 2;

    ctx.setLineDash([5, 5]);

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      25,
      0,
      Math.PI * 2
    );

    ctx.stroke();

    ctx.setLineDash([]);

    ctx.beginPath();

    ctx.moveTo(-34, 0);
    ctx.lineTo(-18, 0);

    ctx.moveTo(18, 0);
    ctx.lineTo(34, 0);

    ctx.moveTo(0, -34);
    ctx.lineTo(0, -18);

    ctx.moveTo(0, 18);
    ctx.lineTo(0, 34);

    ctx.stroke();

    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = "center";

    ctx.fillStyle = COLORS.warning;

    ctx.fillText(
      "POWER-UP",
      0,
      -42
    );

    if (Number.isFinite(warning.remaining)) {
      ctx.font = `700 15px ${FONT}`;

      ctx.fillText(
        Math.max(
          1,
          Math.ceil(warning.remaining)
        ),
        0,
        5
      );
    }

    ctx.restore();
  }

  // ========================================
  // PARTICLE EFFECTS
  // ========================================

  addParticles(
    x,
    y,
    color,
    count = 5,
    speed = 90
  ) {
    if (this.reducedMotion) return;

    for (let i = 0; i < count; i++) {
      if (
        this.particles.length >=
        this.maximumParticles
      ) {
        this.particles.shift();
      }

      const angle =
        Math.random() * Math.PI * 2;

      const velocity =
        speed * (0.4 + Math.random() * 0.6);

      const duration =
        0.12 + Math.random() * 0.15;

      this.particles.push({
        x,
        y,

        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,

        size: 1.5 + Math.random() * 2,

        color,

        life: duration,
        duration
      });
    }
  }

  addRing(
    x,
    y,
    color,
    radius = 30,
    duration = 0.25
  ) {
    if (this.reducedMotion) return;

    if (
      this.rings.length >=
      this.maximumRings
    ) {
      this.rings.shift();
    }

    this.rings.push({
      x,
      y,
      color,
      radius,
      duration,
      life: duration
    });
  }

  addFlash(playerId) {
    if (
      playerId === null ||
      playerId === undefined
    ) {
      return;
    }

    this.flashes = this.flashes.filter(
      flash => flash.playerId !== playerId
    );

    this.flashes.push({
      playerId,
      duration: 0.1,
      life: 0.1
    });
  }

  addCombatText(
    x,
    y,
    label,
    color = COLORS.text,
    size = 18,
    duration = 0.75
  ) {
    if (
      this.combatText.length >=
      this.maximumCombatText
    ) {
      this.combatText.shift();
    }

    this.combatText.push({
      x,
      y,
      label,
      color,
      size,
      duration,
      life: duration
    });
  }

  // ========================================
  // COMBAT EVENT HANDLING
  // ========================================

  handleEvents(events = []) {
    for (const event of events) {
      const x = event.x;
      const y = event.y;

      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        continue;
      }

      switch (event.type) {

        case "fire":
          this.addParticles(
            x + (event.directionX ?? 0) * 12,
            y + (event.directionY ?? 0) * 12,
            "#d9dee4",
            3,
            45
          );

          break;

        case "collision":
          this.addParticles(
            x,
            y,
            "#c5d0d9",
            5,
            100
          );

          this.addRing(
            x,
            y,
            "#c5d0d9",
            22,
            0.18
          );

          break;

        case "projectileHit":
          this.addFlash(event.playerId);

          this.addParticles(
            x,
            y,
            event.bankShot
              ? "#f4d279"
              : "#eef1f4",
            event.bankShot ? 8 : 5,
            110
          );

          this.addRing(
            x,
            y,
            event.bankShot
              ? "#f4d279"
              : "#eef1f4",
            25,
            0.2
          );

          break;

        case "instability":
          if (
            event.amount >= 1 &&
            !event.bankShot
          ) {
            this.addCombatText(
              x + 12,
              y - 8,
              `+${Math.round(event.amount)}%`,
              instabilityColor(
                event.instability ?? 0
              ),
              13,
              0.45
            );
          }

          break;

        case "ricochet":
          this.addParticles(
            x,
            y,
            "#f4d279",
            4,
            75
          );

          break;

        case "bankShot":
          this.addCombatText(
            x,
            y - 30,
            "BANK SHOT",
            "#f4d279",
            20,
            0.85
          );

          break;

        case "doubleRicochet":
          this.addCombatText(
            x,
            y - 30,
            event.bounces >= 3
              ? `${event.bounces}x RICOCHET`
              : "DOUBLE RICOCHET",
            "#f4d279",
            20,
            1
          );

          break;

        case "wallImpact":
          this.addParticles(
            x,
            y,
            "#aab8c4",
            3,
            60
          );

          break;

        case "elimination":
          this.addRing(
            x,
            y,
            "#ef6262",
            42,
            0.4
          );

          this.addParticles(
            x,
            y,
            "#ef6262",
            10,
            120
          );

          this.addCombatText(
            x,
            y - 15,
            event.reason === "collapse"
              ? "COLLAPSED"
              : "KNOCKOUT",
            "#eef1f4",
            20,
            0.9
          );

          break;

        case "shield":
          this.addRing(
            x,
            y,
            "#65c5a3",
            32,
            0.35
          );

          this.addCombatText(
            x,
            y - 25,
            "BLOCKED",
            "#65c5a3",
            15,
            0.65
          );

          break;

        case "blast":
          this.addRing(
            x,
            y,
            "#e5bd55",
            event.radius ?? 100,
            0.4
          );

          break;

        case "capsuleHit":
          this.addParticles(
            x,
            y,
            "#e5bd55",
            4,
            65
          );

          break;

        case "powerupCollected":
          this.addCombatText(
            x,
            y - 30,
            "POWER-UP",
            "#e5bd55",
            18,
            0.8
          );

          break;

        case "powerupActivated":
          this.addRing(
            x,
            y,
            CONFIG.powerups.types[
              event.powerup
            ]?.color ?? "#e5bd55",
            35,
            0.3
          );

          break;

        default:
          break;
      }
    }
  }

  // ========================================
  // EFFECT SIMULATION
  // ========================================

  updateEffects(dt) {
    if (
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    this.clock += dt;

    for (const particle of this.particles) {
      particle.life -= dt;

      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;

      const damping = Math.exp(-5 * dt);

      particle.vx *= damping;
      particle.vy *= damping;
    }

    for (const ring of this.rings) {
      ring.life -= dt;
    }

    for (const item of this.combatText) {
      item.life -= dt;
    }

    for (const flash of this.flashes) {
      flash.life -= dt;
    }

    this.particles =
      this.particles.filter(
        item => item.life > 0
      );

    this.rings =
      this.rings.filter(
        item => item.life > 0
      );

    this.combatText =
      this.combatText.filter(
        item => item.life > 0
      );

    this.flashes =
      this.flashes.filter(
        item => item.life > 0
      );
  }

  drawEffects() {
    const ctx = this.ctx;

    ctx.save();

    for (const particle of this.particles) {
      const progress =
        particle.life /
        particle.duration;

      ctx.globalAlpha = progress;

      ctx.fillStyle = particle.color;

      const size =
        particle.size * progress;

      ctx.fillRect(
        particle.x - size / 2,
        particle.y - size / 2,
        size,
        size
      );
    }

    for (const ring of this.rings) {
      const progress =
        1 - ring.life / ring.duration;

      ctx.globalAlpha =
        (1 - progress) * 0.65;

      ctx.beginPath();

      ctx.arc(
        ring.x,
        ring.y,
        Math.max(
          1,
          ring.radius * progress
        ),
        0,
        Math.PI * 2
      );

      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  drawCombatText() {
    const ctx = this.ctx;

    ctx.save();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const item of this.combatText) {
      const progress =
        1 - item.life / item.duration;

      const alpha = clamp(
        item.life / 0.2,
        0,
        1
      );

      const x = clamp(
        item.x,
        65,
        W.width - 65
      );

      const y = clamp(
        item.y -
          (
            this.reducedMotion
              ? 0
              : progress * 30
          ),
        20,
        W.height - 20
      );

      ctx.globalAlpha = alpha;

      ctx.font =
        `800 ${item.size}px ${FONT}`;

      ctx.lineWidth = 4;
      ctx.strokeStyle = "#101318";

      ctx.strokeText(
        item.label,
        x,
        y
      );

      ctx.fillStyle = item.color;

      ctx.fillText(
        item.label,
        x,
        y
      );
    }

    ctx.restore();
  }

  clearEffects() {
    this.particles = [];
    this.rings = [];
    this.combatText = [];
    this.flashes = [];
  }

  // ========================================
  // CONTRACTION STATUS
  // ========================================

  drawContractionStatus(arena) {
    if (
      !arena.contractionWarning &&
      !arena.contracting
    ) {
      return;
    }

    const ctx = this.ctx;

    let label = "ARENA CONTRACTING";

    let color = COLORS.warning;

    if (
      arena.contractionPhase === "accelerated"
    ) {
      label = "RAPID CONTRACTION";
      color = COLORS.hazard;
    }

    if (
      arena.contractionPhase === "final"
    ) {
      label = "FINAL COLLAPSE";
      color = COLORS.hazard;
    }

    if (!arena.contracting) {
      label = "CONTRACTION IMMINENT";
    }

    ctx.save();

    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const width =
      ctx.measureText(label).width + 28;

    const x = W.centerX;
    const y = 15;

    ctx.fillStyle = "#101318";

    ctx.fillRect(
      x - width / 2,
      y - 11,
      width,
      22
    );

    ctx.fillStyle = color;

    ctx.fillText(
      label,
      x,
      y
    );

    ctx.restore();
  }

  // ========================================
  // ROUND COUNTDOWN
  // ========================================

  drawCountdown(countdown) {
    if (
      countdown === null ||
      countdown === undefined
    ) {
      return;
    }

    const value =
      Math.ceil(Number(countdown));

    if (!Number.isFinite(value)) {
      return;
    }

    const ctx = this.ctx;

    const label =
      value > 0 ? String(value) : "GO";

    ctx.save();

    ctx.fillStyle =
      "rgba(16,19,24,0.25)";

    ctx.fillRect(
      0,
      0,
      W.width,
      W.height
    );

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = `900 96px ${FONT}`;

    ctx.strokeStyle = "#101318";
    ctx.lineWidth = 8;

    ctx.strokeText(
      label,
      W.centerX,
      W.centerY
    );

    ctx.fillStyle =
      value > 0
        ? COLORS.text
        : "#65c5a3";

    ctx.fillText(
      label,
      W.centerX,
      W.centerY
    );

    ctx.font = `700 15px ${FONT}`;

    ctx.fillStyle = COLORS.muted;

    ctx.fillText(
      value > 0
        ? "GET READY"
        : "FIGHT",
      W.centerX,
      W.centerY + 65
    );

    ctx.restore();
  }

  // ========================================
  // ROUND RESULT ANNOUNCEMENTS
  // ========================================

  drawAnnouncement(announcement) {
    if (!announcement) return;

    const ctx = this.ctx;

    const title =
      typeof announcement === "string"
        ? announcement
        : announcement.title ?? "";

    const subtitle =
      typeof announcement === "object"
        ? announcement.subtitle ?? ""
        : "";

    if (!title) return;

    ctx.save();

    ctx.fillStyle =
      "rgba(16,19,24,0.72)";

    ctx.fillRect(
      0,
      W.centerY - 60,
      W.width,
      120
    );

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = `900 32px ${FONT}`;

    ctx.fillStyle = COLORS.text;

    ctx.fillText(
      title,
      W.centerX,
      W.centerY - 12,
      W.width - 40
    );

    if (subtitle) {
      ctx.font = `600 18px ${FONT}`;

      ctx.fillStyle = COLORS.muted;

      ctx.fillText(
        subtitle,
        W.centerX,
        W.centerY + 25,
        W.width - 40
      );
    }

    ctx.restore();
  }

  // ========================================
  // LEGACY TRAJECTORY COMPATIBILITY
  // ========================================

  drawTrajectory() {
    // Movement is now joystick-controlled.
    // Slingshot trajectory dots are obsolete.
  }

  // ========================================
  // DEBUG VISUALIZATIONS
  // ========================================

  drawDebug(world, options) {
    if (!CONFIG.debug.enabled) return;

    const ctx = this.ctx;

    ctx.save();

    if (CONFIG.debug.showCollisionBounds) {
      ctx.strokeStyle = "#f4d279";
      ctx.lineWidth = 1;

      for (const player of world.players) {
        if (!player.alive) continue;

        ctx.beginPath();

        ctx.arc(
          player.x,
          player.y,
          player.radius,
          0,
          Math.PI * 2
        );

        ctx.stroke();
      }
    }

    if (CONFIG.debug.showVelocityVectors) {
      for (const player of world.players) {
        if (!player.alive) continue;

        ctx.beginPath();

        ctx.moveTo(player.x, player.y);

        ctx.lineTo(
          player.x + player.vx * 0.15,
          player.y + player.vy * 0.15
        );

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    if (CONFIG.debug.showArenaGeometry) {
      ctx.strokeStyle = "#65c5a3";
      ctx.lineWidth = 1;

      for (
        const edge of
        getBoundarySegments(world.arena)
      ) {
        const x =
          (edge.x1 + edge.x2) / 2;

        const y =
          (edge.y1 + edge.y2) / 2;

        ctx.beginPath();

        ctx.moveTo(x, y);

        ctx.lineTo(
          x + edge.inwardX * 12,
          y + edge.inwardY * 12
        );

        ctx.stroke();
      }
    }

    if (
      CONFIG.debug.showFPS &&
      Number.isFinite(options.fps)
    ) {
      ctx.font = `600 12px ${FONT}`;

      ctx.textAlign = "left";
      ctx.fillStyle = "#65c5a3";

      ctx.fillText(
        `${Math.round(options.fps)} FPS`,
        8,
        15
      );
    }

    ctx.restore();
  }

  // ========================================
  // MAIN RENDERING PIPELINE
  // ========================================

  render(world, options = {}) {
    if (this.destroyed) return;

    this.beginFrame();

    if (!world?.arena) return;

    // Layer 1: environment.

    this.drawArena(world.arena);

    // Layer 2: incoming power-up.

    this.drawDropWarning(
      options.dropWarning
    );

    // Layer 3: contested capsule.

    if (world.capsule?.alive) {
      this.drawCapsule(world.capsule);
    }

    // Layer 4: projectile trails and shots.

    for (const projectile of world.projectiles) {
      this.drawProjectile(
        projectile,
        world
      );
    }

    // Layer 5: eliminated players.

    for (const player of world.players) {
      if (!player.alive) {
        this.drawFallingPlayer(player);
      }
    }

    // Layer 6: active competitors.

    for (const player of world.players) {
      if (
        player.alive &&
        !player.human
      ) {
        this.drawPlayer(player);
      }
    }

    // Human player renders last for clarity.

    for (const player of world.players) {
      if (
        player.alive &&
        player.human
      ) {
        this.drawPlayer(player);
      }
    }

    // Layer 7: combat feedback.

    this.drawEffects();
    this.drawCombatText();

    // Layer 8: environmental warnings.

    this.drawContractionStatus(
      world.arena
    );

    // Layer 9: announcements.

    if (
      options.countdown !== undefined &&
      options.countdown !== null
    ) {
      this.drawCountdown(
        options.countdown
      );
    }

    if (options.announcement) {
      this.drawAnnouncement(
        options.announcement
      );
    }

    this.drawDebug(world, options);
  }

  // ========================================
  // CLEANUP
  // ========================================

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;

    window.removeEventListener(
      "resize",
      this.resizeHandler
    );

    this.resizeObserver?.disconnect();

    this.clearEffects();

    this.arenaCache = null;
  }
}

// ==========================================
// FACTORY
// ==========================================

export function createRenderer(canvas) {
  return new Renderer(canvas);
}
