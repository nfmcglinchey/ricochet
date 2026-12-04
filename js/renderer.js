/**
 * RICOCHET
 * Canvas Rendering Engine
 * Version: 0.0.1
 *
 * Flat, architectural visual design.
 * Resolution-independent canvas rendering.
 * No external rendering dependencies.
 */

import { CONFIG } from "./config.js";

const R = CONFIG.rendering;
const W = CONFIG.world;

// --------------------------------------------------
// Geometry drawing utilities
// --------------------------------------------------

function traceShape(ctx, shape) {

  switch (shape.type) {

    case "circle":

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

      break;

    case "rectangle":

      ctx.rect(
        shape.x,
        shape.y,
        shape.width,
        shape.height
      );

      break;

    case "polygon":

      if (!shape.points.length) return;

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

      break;
  }
}

function drawCircle(
  ctx,
  x,
  y,
  radius,
  fill,
  stroke = null,
  lineWidth = 1
) {

  ctx.beginPath();

  ctx.arc(
    x,
    y,
    Math.max(0, radius),
    0,
    Math.PI * 2
  );

  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }

  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawLine(
  ctx,
  x1,
  y1,
  x2,
  y2,
  color,
  width = 1
) {

  ctx.beginPath();

  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);

  ctx.strokeStyle = color;
  ctx.lineWidth = width;

  ctx.stroke();
}

function drawText(
  ctx,
  text,
  x,
  y,
  size = 12,
  color = R.text,
  weight = 500
) {

  ctx.font =
    `${weight} ${size}px system-ui, sans-serif`;

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillText(text, x, y);
}

// --------------------------------------------------
// Renderer
// --------------------------------------------------

export class Renderer {

  constructor(canvas) {

    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error(
        "Renderer requires a canvas."
      );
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
      width: 0,
      height: 0,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      dpr: 1
    };

    this.particles = [];
    this.rings = [];

    this.maximumParticles = 100;
    this.maximumRings = 20;

    this.reducedMotion =
      CONFIG.settings.reducedMotion;

    this.resizeHandler =
      () => this.resize();

    window.addEventListener(
      "resize",
      this.resizeHandler
    );

    this.resizeObserver = null;

    if (
      typeof ResizeObserver !== "undefined"
    ) {

      this.resizeObserver =
        new ResizeObserver(
          () => this.resize()
        );

      this.resizeObserver.observe(canvas);
    }

    this.resize();
  }

  // ------------------------------------------------
  // Resolution and viewport
  // ------------------------------------------------

  resize() {

    const rect =
      this.canvas.getBoundingClientRect();

    if (
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return;
    }

    const dpr = Math.min(
      window.devicePixelRatio || 1,
      CONFIG.simulation.maxDevicePixelRatio
    );

    const width = Math.max(
      1,
      Math.round(rect.width * dpr)
    );

    const height = Math.max(
      1,
      Math.round(rect.height * dpr)
    );

    if (this.canvas.width !== width) {
      this.canvas.width = width;
    }

    if (this.canvas.height !== height) {
      this.canvas.height = height;
    }

    const scale = Math.min(
      rect.width / W.width,
      rect.height / W.height
    );

    this.viewport = {

      width: rect.width,
      height: rect.height,

      scale,

      offsetX:
        (rect.width - W.width * scale) / 2,

      offsetY:
        (rect.height - W.height * scale) / 2,

      dpr
    };
  }

  getViewport() {
    return { ...this.viewport };
  }

  // ------------------------------------------------
  // Frame preparation
  // ------------------------------------------------

  beginFrame() {

    const ctx = this.ctx;
    const v = this.viewport;

    ctx.setTransform(
      1, 0, 0, 1, 0, 0
    );

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation =
      "source-over";

    ctx.fillStyle = R.background;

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

    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";

    ctx.setLineDash([]);
  }

  // ------------------------------------------------
  // Arena surfaces
  // ------------------------------------------------

  drawArena(arena) {

    if (!arena) return;

    const ctx = this.ctx;

    ctx.save();

    // Combine all supported surfaces.

    ctx.beginPath();

    for (const shape of arena.surfaces) {
      traceShape(ctx, shape);
    }

    ctx.fillStyle = R.platform;
    ctx.fill();

    // Remove interior holes.

    ctx.globalCompositeOperation =
      "destination-out";

    ctx.beginPath();

    for (const hole of arena.holes) {
      traceShape(ctx, hole);
    }

    ctx.fill();

    // Restore the background inside holes.

    ctx.globalCompositeOperation =
      "destination-over";

    ctx.fillStyle = R.background;

    ctx.fillRect(
      0,
      0,
      W.width,
      W.height
    );

    ctx.globalCompositeOperation =
      "source-over";

    // Crisp platform boundaries.

    ctx.strokeStyle = R.platformEdge;
    ctx.lineWidth = R.platformEdgeWidth;

    for (const shape of arena.surfaces) {

      ctx.beginPath();
      traceShape(ctx, shape);
      ctx.stroke();
    }

    // Interior drop-offs.

    for (const hole of arena.holes) {

      ctx.beginPath();
      traceShape(ctx, hole);
      ctx.stroke();
    }

    ctx.restore();

    this.drawBarriers(arena.barriers);
  }

  // ------------------------------------------------
  // Solid barriers
  // ------------------------------------------------

  drawBarriers(barriers = []) {

    const ctx = this.ctx;

    ctx.save();

    ctx.lineCap = "round";

    for (const wall of barriers) {

      drawLine(
        ctx,
        wall.x1,
        wall.y1,
        wall.x2,
        wall.y2,
        R.barrier,
        wall.thickness
      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Short motion trails
  // ------------------------------------------------

  drawTrail(body, color, maximumDistance) {

    if (
      this.reducedMotion ||
      !body.trail ||
      body.trail.length < 2
    ) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    let accumulatedDistance = 0;

    let previous = {
      x: body.x,
      y: body.y
    };

    for (
      let i = body.trail.length - 1;
      i >= 0;
      i--
    ) {

      const point = body.trail[i];

      const segmentLength = Math.hypot(
        previous.x - point.x,
        previous.y - point.y
      );

      if (segmentLength < 0.01) {
        continue;
      }

      const remaining =
        maximumDistance -
        accumulatedDistance;

      if (remaining <= 0) break;

      const ratio = Math.min(
        1,
        remaining / segmentLength
      );

      const endX =
        previous.x +
        (point.x - previous.x) * ratio;

      const endY =
        previous.y +
        (point.y - previous.y) * ratio;

      ctx.globalAlpha =
        R.trailOpacity *
        (1 -
          accumulatedDistance /
          maximumDistance);

      drawLine(
        ctx,
        previous.x,
        previous.y,
        endX,
        endY,
        color,
        Math.max(1, body.radius * 0.4)
      );

      accumulatedDistance +=
        segmentLength * ratio;

      previous = point;
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Player rendering
  // ------------------------------------------------

  drawPlayer(player) {

    const ctx = this.ctx;

    if (!player.alive) {
      this.drawFallingPlayer(player);
      return;
    }

    ctx.save();

    this.drawTrail(
      player,
      player.color,
      18
    );

    // Flat player body.

    drawCircle(
      ctx,
      player.x,
      player.y,
      player.radius,
      player.color,
      player.human
        ? "#e0e8ef"
        : "#20262d",
      R.playerOutlineWidth
    );

    // Human player identification.

    if (player.human) {

      drawText(
        ctx,
        "YOU",
        player.x,
        player.y + player.radius + 13,
        10,
        R.text,
        600
      );
    }

    // Temporary spawn protection.

    if (player.protection > 0) {

      ctx.globalAlpha = 0.5;

      drawCircle(
        ctx,
        player.x,
        player.y,
        player.radius + 4,
        null,
        R.text,
        1
      );

      ctx.globalAlpha = 1;
    }

    // Shield indicator.

    if (player.shieldHits > 0) {

      drawCircle(
        ctx,
        player.x,
        player.y,
        player.radius + 5,
        null,
        CONFIG.powerups.types.shield.color,
        2
      );
    }

    // Active power-up indicator.

    if (
      player.activePowerup &&
      player.activePowerup !== "shield"
    ) {

      const power =
        CONFIG.powerups.types[
          player.activePowerup
        ];

      if (power) {

        drawCircle(
          ctx,
          player.x,
          player.y,
          player.radius + 4,
          null,
          power.color,
          1.5
        );
      }
    }

    // Movement recharge arc.

    if (player.impulseCooldown > 0) {

      const duration =
        CONFIG.player.impulseCooldown *
        player.cooldownMultiplier;

      const progress = Math.max(
        0,
        Math.min(
          1,
          1 -
          player.impulseCooldown /
          Math.max(duration, 0.001)
        )
      );

      ctx.beginPath();

      ctx.arc(
        player.x,
        player.y,
        player.radius + 3,
        -Math.PI / 2,
        -Math.PI / 2 +
          Math.PI * 2 * progress
      );

      ctx.strokeStyle = player.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Ring-out animation
  // ------------------------------------------------

  drawFallingPlayer(player) {

    const duration =
      CONFIG.player.fallAnimationDuration;

    if (
      this.reducedMotion ||
      player.fallTime >= duration
    ) {
      return;
    }

    const progress = Math.max(
      0,
      Math.min(
        1,
        player.fallTime / duration
      )
    );

    const ctx = this.ctx;

    ctx.save();

    ctx.globalAlpha = 1 - progress;

    drawCircle(
      ctx,
      player.x +
        player.vx * player.fallTime * 0.25,

      player.y +
        player.vy * player.fallTime * 0.25,

      player.radius *
        (1 - progress * 0.8),

      player.color
    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Projectiles
  // ------------------------------------------------

  drawProjectile(projectile) {

    if (!projectile.alive) return;

    this.drawTrail(
      projectile,
      R.projectile,
      12
    );

    drawCircle(
      this.ctx,
      projectile.x,
      projectile.y,
      projectile.radius,
      R.projectile
    );
  }

  // ------------------------------------------------
  // Power-up capsule
  // ------------------------------------------------

  drawCapsule(capsule) {

    if (!capsule || !capsule.alive) {
      return;
    }

    const power =
      CONFIG.powerups.types[capsule.type];

    if (!power) return;

    const ctx = this.ctx;

    const width =
      CONFIG.powerups.capsuleWidth;

    const height =
      CONFIG.powerups.capsuleHeight;

    ctx.save();

    ctx.translate(
      capsule.x,
      capsule.y
    );

    ctx.fillStyle = power.color;

    ctx.fillRect(
      -width / 2,
      -height / 2,
      width,
      height
    );

    ctx.strokeStyle = R.text;
    ctx.lineWidth = 0.75;

    ctx.strokeRect(
      -width / 2,
      -height / 2,
      width,
      height
    );

    drawText(
      ctx,
      power.symbol,
      0,
      0,
      10,
      R.background,
      800
    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Incoming power-up warning
  // ------------------------------------------------

  drawDropWarning(warning) {

    if (
      !warning ||
      !warning.position
    ) {
      return;
    }

    const ctx = this.ctx;

    const { x, y } = warning.position;

    ctx.save();

    ctx.setLineDash([4, 4]);

    drawCircle(
      ctx,
      x,
      y,
      22,
      null,
      "#d3a04e",
      1.5
    );

    ctx.setLineDash([]);

    drawLine(
      ctx,
      x - 5,
      y,
      x + 5,
      y,
      "#d3a04e"
    );

    drawLine(
      ctx,
      x,
      y - 5,
      x,
      y + 5,
      "#d3a04e"
    );

    drawText(
      ctx,
      "INCOMING",
      x,
      y - 34,
      10,
      "#d3a04e",
      600
    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Aiming guide
  // ------------------------------------------------

  drawTrajectory(trajectory, player) {

    if (
      !trajectory ||
      !trajectory.dots ||
      !player ||
      !player.alive
    ) {
      return;
    }

    const ctx = this.ctx;

    const color = trajectory.ready
      ? trajectory.mode === "move"
        ? player.color
        : R.projectile
      : R.mutedText;

    ctx.save();

    for (const dot of trajectory.dots) {

      ctx.globalAlpha =
        dot.opacity *
        (trajectory.ready ? 1 : 0.35);

      drawCircle(
        ctx,
        dot.x,
        dot.y,
        2,
        color
      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Minimal impact effects
  // ------------------------------------------------

  addImpact(x, y, color, strength = 1) {

    if (this.reducedMotion) return;

    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      return;
    }

    const count = Math.min(
      R.impactParticles,
      this.maximumParticles -
        this.particles.length
    );

    for (let i = 0; i < count; i++) {

      const angle =
        Math.random() * Math.PI * 2;

      const speed =
        (25 + Math.random() * 45) *
        Math.min(2, strength);

      this.particles.push({

        x,
        y,

        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,

        color,
        age: 0,

        lifetime:
          R.impactParticleLifetime
      });
    }
  }

  addRing(x, y, radius, color) {

    if (
      this.reducedMotion ||
      this.rings.length >=
        this.maximumRings
    ) {
      return;
    }

    this.rings.push({
      x,
      y,
      radius,
      color,
      age: 0,
      lifetime: 0.3
    });
  }

  handleEvents(events = []) {

    for (const event of events) {

      switch (event.type) {

        case "collision":

          this.addImpact(
            event.x,
            event.y,
            R.text,
            Math.max(
              0.5,
              Math.min(
                2,
                event.strength / 150
              )
            )
          );

          break;

        case "projectileHit":

          this.addImpact(
            event.x,
            event.y,
            R.projectile
          );

          break;

        case "ricochet":

          this.addImpact(
            event.x,
            event.y,
            R.barrier,
            0.5
          );

          break;

        case "shield":

          this.addRing(
            event.x,
            event.y,
            25,
            CONFIG.powerups.types.shield.color
          );

          break;

        case "blast":

          this.addRing(
            event.x,
            event.y,
            event.radius,
            "#d3a04e"
          );

          break;

        case "capsuleHit":

          this.addImpact(
            event.x,
            event.y,
            "#d3a04e"
          );

          break;
      }
    }
  }

  updateEffects(dt) {

    if (
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    for (const particle of this.particles) {

      particle.age += dt;

      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }

    this.particles =
      this.particles.filter(
        particle =>
          particle.age < particle.lifetime
      );

    for (const ring of this.rings) {
      ring.age += dt;
    }

    this.rings = this.rings.filter(
      ring => ring.age < ring.lifetime
    );
  }

  drawEffects() {

    const ctx = this.ctx;

    ctx.save();

    for (const particle of this.particles) {

      ctx.globalAlpha =
        1 -
        particle.age / particle.lifetime;

      ctx.fillStyle = particle.color;

      ctx.fillRect(
        particle.x - 1,
        particle.y - 1,
        2,
        2
      );
    }

    for (const ring of this.rings) {

      const progress =
        ring.age / ring.lifetime;

      ctx.globalAlpha = 1 - progress;

      drawCircle(
        ctx,
        ring.x,
        ring.y,
        ring.radius * progress,
        null,
        ring.color,
        1.5
      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Round countdown
  // ------------------------------------------------

  drawCountdown(value) {

    const ctx = this.ctx;

    ctx.save();

    drawText(
      ctx,
      String(value),
      W.centerX,
      W.centerY,
      56,
      R.text,
      700
    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Round announcements
  // ------------------------------------------------

  drawAnnouncement(
    title,
    subtitle = ""
  ) {

    const ctx = this.ctx;

    ctx.save();

    ctx.fillStyle =
      "rgba(16, 19, 24, 0.9)";

    ctx.fillRect(
      30,
      W.centerY - 45,
      W.width - 60,
      90
    );

    drawText(
      ctx,
      title,
      W.centerX,
      W.centerY - 8,
      25,
      R.text,
      700
    );

    if (subtitle) {

      drawText(
        ctx,
        subtitle,
        W.centerX,
        W.centerY + 22,
        13,
        R.mutedText,
        500
      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Optional development diagnostics
  // ------------------------------------------------

  drawDebug(world, fps) {

    if (!CONFIG.debug.enabled) return;

    const ctx = this.ctx;

    ctx.save();

    if (CONFIG.debug.showFPS) {

      drawText(
        ctx,
        `${Math.round(fps || 0)} FPS`,
        45,
        15,
        12,
        "#59b88b"
      );
    }

    for (const player of world.players) {

      if (!player.alive) continue;

      if (
        CONFIG.debug.showCollisionBounds
      ) {

        drawCircle(
          ctx,
          player.x,
          player.y,
          player.radius,
          null,
          "#ff5555",
          0.75
        );
      }

      if (
        CONFIG.debug.showVelocityVectors
      ) {

        drawLine(
          ctx,
          player.x,
          player.y,
          player.x + player.vx * 0.15,
          player.y + player.vy * 0.15,
          "#59b88b",
          1
        );
      }
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Main render pipeline
  // ------------------------------------------------

  render(world, options = {}) {

    this.beginFrame();

    if (!world || !world.arena) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    this.drawArena(world.arena);

    this.drawDropWarning(
      options.dropWarning
    );

    this.drawCapsule(world.capsule);

    for (const projectile of world.projectiles) {
      this.drawProjectile(projectile);
    }

    for (const player of world.players) {

      if (!player.alive) {
        this.drawPlayer(player);
      }
    }

    for (const player of world.players) {

      if (player.alive) {
        this.drawPlayer(player);
      }
    }

    const human = world.players.find(
      player => player.human
    );

    this.drawTrajectory(
      options.trajectory,
      human
    );

    this.drawEffects();

    this.drawDebug(
      world,
      options.fps
    );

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
        options.announcement.title,
        options.announcement.subtitle
      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Accessibility and cleanup
  // ------------------------------------------------

  setReducedMotion(enabled) {

    this.reducedMotion = Boolean(enabled);

    if (this.reducedMotion) {
      this.clearEffects();
    }
  }

  clearEffects() {

    this.particles = [];
    this.rings = [];
  }

  destroy() {

    window.removeEventListener(
      "resize",
      this.resizeHandler
    );

    if (this.resizeObserver) {

      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.clearEffects();
  }
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createRenderer(canvas) {

  return new Renderer(canvas);
}
