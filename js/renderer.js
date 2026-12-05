/**
 * RICOCHET
 * Canvas Renderer
 * Version: 0.0.2
 *
 * Flat architectural visuals, directional
 * facing indicators, motion trails,
 * impact effects and responsive rendering.
 */

import { CONFIG } from "./config.js";

const R = CONFIG.rendering;
const W = CONFIG.world;
const P = CONFIG.player;
const C = CONFIG.powerups;

const TAU = Math.PI * 2;

export class Renderer {

  constructor(canvas) {

    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Renderer requires a canvas.");
    }

    this.canvas = canvas;

    this.ctx = canvas.getContext("2d", {
      alpha: false
    });

    if (!this.ctx) {
      throw new Error("Canvas rendering unavailable.");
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

    this.maxParticles = 100;
    this.maxRings = 20;

    this.reducedMotion =
      CONFIG.settings.reducedMotion;

    this.resizeHandler = () => this.resize();

    window.addEventListener(
      "resize",
      this.resizeHandler
    );

    this.resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(this.resizeHandler)
        : null;

    this.resizeObserver?.observe(canvas);

    this.resize();
  }

  // ------------------------------------------------
  // Responsive canvas
  // ------------------------------------------------

  resize() {

    const rectangle =
      this.canvas.getBoundingClientRect();

    const width = Math.max(
      1,
      rectangle.width
    );

    const height = Math.max(
      1,
      rectangle.height
    );

    const dpr = Math.min(
      window.devicePixelRatio || 1,
      CONFIG.simulation.maxDevicePixelRatio
    );

    const scale = Math.min(
      width / W.width,
      height / W.height
    );

    const backingWidth =
      Math.round(width * dpr);

    const backingHeight =
      Math.round(height * dpr);

    if (this.canvas.width !== backingWidth) {
      this.canvas.width = backingWidth;
    }

    if (this.canvas.height !== backingHeight) {
      this.canvas.height = backingHeight;
    }

    this.viewport = {

      width,
      height,
      scale,
      dpr,

      offsetX:
        (width - W.width * scale) / 2,

      offsetY:
        (height - W.height * scale) / 2

    };
  }

  getViewport() {

    return { ...this.viewport };
  }

  // ------------------------------------------------
  // Frame initialization
  // ------------------------------------------------

  beginFrame() {

    const ctx = this.ctx;

    const {
      dpr,
      scale,
      offsetX,
      offsetY
    } = this.viewport;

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

      scale * dpr,
      0,
      0,
      scale * dpr,

      offsetX * dpr,
      offsetY * dpr

    );

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  // ------------------------------------------------
  // Arena geometry
  // ------------------------------------------------

  traceShape(shape) {

    const ctx = this.ctx;

    ctx.beginPath();

    switch (shape.type) {

      case "circle":

        ctx.arc(
          shape.x,
          shape.y,
          shape.radius,
          0,
          TAU
        );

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

        if (!shape.points.length) {
          return;
        }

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

  drawArena(arena) {

    if (!arena) return;

    const ctx = this.ctx;

    ctx.save();

    // Platform surfaces.

    ctx.fillStyle = R.platform;

    for (const surface of arena.surfaces) {

      this.traceShape(surface);

      ctx.fill();
    }

    // Interior holes use the same color
    // as the surrounding background.

    ctx.fillStyle = R.background;

    for (const hole of arena.holes) {

      this.traceShape(hole);

      ctx.fill();
    }

    // Architectural edge outlines.

    ctx.strokeStyle = R.platformEdge;

    ctx.lineWidth = R.platformEdgeWidth;

    for (const surface of arena.surfaces) {

      this.traceShape(surface);

      ctx.stroke();
    }

    for (const hole of arena.holes) {

      this.traceShape(hole);

      ctx.stroke();
    }

    // Solid barriers.

    ctx.strokeStyle = R.barrier;

    for (const wall of arena.barriers) {

      ctx.lineWidth = wall.thickness;

      ctx.beginPath();

      ctx.moveTo(wall.x1, wall.y1);

      ctx.lineTo(wall.x2, wall.y2);

      ctx.stroke();
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Restrained motion trails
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

    const points = [
      ...body.trail,
      { x: body.x, y: body.y }
    ];

    let remaining = maximumDistance;

    ctx.save();

    ctx.strokeStyle = color;

    ctx.lineWidth = Math.max(
      1,
      body.radius * 0.3
    );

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

      if (length < 0.001) continue;

      const fraction = Math.min(
        1,
        remaining / length
      );

      ctx.globalAlpha =

        R.trailOpacity *

        remaining / maximumDistance;

      ctx.beginPath();

      ctx.moveTo(a.x, a.y);

      ctx.lineTo(

        a.x + (b.x - a.x) * fraction,

        a.y + (b.y - a.y) * fraction

      );

      ctx.stroke();

      remaining -= length;
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Persistent directional facing
  // ------------------------------------------------

  drawFacingIndicator(player) {

    const ctx = this.ctx;

    const angle = Number.isFinite(
      player.facingAngle
    )

      ? player.facingAngle

      : Math.atan2(

          player.facingY ?? 1,

          player.facingX ?? 0

        );

    const radius = player.radius;

    ctx.save();

    ctx.translate(
      player.x,
      player.y
    );

    ctx.rotate(angle);

    // Internal directional chevron.

    ctx.strokeStyle = R.background;

    ctx.lineWidth = Math.max(
      1.5,
      radius * 0.22
    );

    ctx.beginPath();

    ctx.moveTo(
      -radius * 0.30,
      -radius * 0.44
    );

    ctx.lineTo(
      radius * 0.42,
      0
    );

    ctx.lineTo(
      -radius * 0.30,
      radius * 0.44
    );

    ctx.stroke();

    // External directional marker.
    // The human marker is slightly larger.

    const offset = radius + 4;

    const markerSize = player.human
      ? 5
      : 3.5;

    ctx.strokeStyle = player.color;

    ctx.lineWidth = player.human
      ? 2.2
      : 1.6;

    ctx.globalAlpha = player.human
      ? 1
      : 0.85;

    ctx.beginPath();

    ctx.moveTo(
      offset,
      -markerSize * 0.65
    );

    ctx.lineTo(
      offset + markerSize,
      0
    );

    ctx.lineTo(
      offset,
      markerSize * 0.65
    );

    ctx.stroke();

    ctx.restore();
  }

  // ------------------------------------------------
  // Player rendering
  // ------------------------------------------------

  drawPlayer(player) {

    if (!player.alive) return;

    const ctx = this.ctx;

    this.drawTrail(
      player,
      player.color,
      18
    );

    ctx.save();

    // Spawn protection ring.

    if (player.protection > 0) {

      ctx.strokeStyle = player.color;

      ctx.globalAlpha = 0.35;

      ctx.lineWidth = 1.5;

      ctx.beginPath();

      ctx.arc(

        player.x,

        player.y,

        player.radius + 5,

        0,

        TAU

      );

      ctx.stroke();

      ctx.globalAlpha = 1;
    }

    // Active power-up ring.

    if (player.activePowerup) {

      const definition =
        C.types[player.activePowerup];

      ctx.strokeStyle =

        definition?.color ??

        player.color;

      ctx.lineWidth =

        player.shieldHits > 0

          ? 2.5

          : 1.5;

      ctx.beginPath();

      ctx.arc(

        player.x,

        player.y,

        player.radius + 3,

        0,

        TAU

      );

      ctx.stroke();
    }

    // Flat ball body.

    ctx.fillStyle = player.color;

    ctx.beginPath();

    ctx.arc(

      player.x,

      player.y,

      player.radius,

      0,

      TAU

    );

    ctx.fill();

    ctx.strokeStyle = R.text;

    ctx.globalAlpha = player.human
      ? 0.9
      : 0.55;

    ctx.lineWidth = R.playerOutlineWidth;

    ctx.stroke();

    ctx.globalAlpha = 1;

    // Directional facing marker.

    this.drawFacingIndicator(player);

    // Movement recharge arc.

    const duration = Math.max(

      0.001,

      P.impulseCooldown *

      (player.cooldownMultiplier ?? 1)

    );

    const charge = Math.max(

      0,

      Math.min(

        1,

        1 - player.impulseCooldown / duration

      )

    );

    if (charge < 1) {

      ctx.strokeStyle = R.text;

      ctx.globalAlpha = 0.65;

      ctx.lineWidth = 1.3;

      ctx.beginPath();

      ctx.arc(

        player.x,

        player.y,

        player.radius + 2,

        -Math.PI / 2,

        -Math.PI / 2 + TAU * charge

      );

      ctx.stroke();

      ctx.globalAlpha = 1;
    }

    // Human player identification.

    if (player.human) {

      ctx.fillStyle = R.text;

      ctx.font =

        "600 10px system-ui, sans-serif";

      ctx.textAlign = "center";

      ctx.textBaseline = "top";

      ctx.fillText(

        "YOU",

        player.x,

        player.y + player.radius + 11

      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Ring-out animation
  // ------------------------------------------------

  drawFallingPlayer(player) {

    if (player.alive) return;

    const progress = Math.min(

      1,

      player.fallTime /

      Math.max(

        0.001,

        P.fallAnimationDuration

      )

    );

    if (
      progress >= 1 ||
      this.reducedMotion
    ) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    ctx.globalAlpha = 1 - progress;

    ctx.fillStyle = player.color;

    ctx.beginPath();

    ctx.arc(

      player.x,

      player.y,

      Math.max(

        0.1,

        player.radius * (1 - progress * 0.8)

      ),

      0,

      TAU

    );

    ctx.fill();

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

    const ctx = this.ctx;

    ctx.save();

    ctx.fillStyle = R.projectile;

    ctx.beginPath();

    ctx.arc(

      projectile.x,

      projectile.y,

      projectile.radius,

      0,

      TAU

    );

    ctx.fill();

    ctx.restore();
  }

  // ------------------------------------------------
  // Contested power-up capsule
  // ------------------------------------------------

  drawCapsule(capsule) {

    if (!capsule?.alive) return;

    const ctx = this.ctx;

    const definition =

      C.types[capsule.type];

    const width = C.capsuleWidth;

    const height = C.capsuleHeight;

    ctx.save();

    ctx.translate(

      capsule.x,

      capsule.y

    );

    ctx.fillStyle =

      definition?.color ??

      R.mutedText;

    ctx.fillRect(

      -width / 2,

      -height / 2,

      width,

      height

    );

    ctx.strokeStyle = R.text;

    ctx.lineWidth = 1;

    ctx.strokeRect(

      -width / 2,

      -height / 2,

      width,

      height

    );

    ctx.fillStyle = R.background;

    ctx.font =

      "700 10px system-ui, sans-serif";

    ctx.textAlign = "center";

    ctx.textBaseline = "middle";

    ctx.fillText(

      definition?.symbol ?? "?",

      0,

      0

    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Incoming power-up warning
  // ------------------------------------------------

  drawDropWarning(warning) {

    if (!warning?.position) return;

    const ctx = this.ctx;

    const { x, y } = warning.position;

    ctx.save();

    ctx.strokeStyle = R.text;

    ctx.globalAlpha = 0.65;

    ctx.lineWidth = 1.5;

    ctx.setLineDash([4, 4]);

    ctx.beginPath();

    ctx.arc(x, y, 22, 0, TAU);

    ctx.stroke();

    ctx.setLineDash([]);

    ctx.beginPath();

    ctx.moveTo(x - 28, y);
    ctx.lineTo(x - 16, y);

    ctx.moveTo(x + 16, y);
    ctx.lineTo(x + 28, y);

    ctx.moveTo(x, y - 28);
    ctx.lineTo(x, y - 16);

    ctx.moveTo(x, y + 16);
    ctx.lineTo(x, y + 28);

    ctx.stroke();

    ctx.fillStyle = R.text;

    ctx.font =

      "600 10px system-ui, sans-serif";

    ctx.textAlign = "center";

    ctx.textBaseline = "bottom";

    ctx.fillText(

      "INCOMING",

      x,

      y - 32

    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Movement trajectory
  // ------------------------------------------------

  drawTrajectory(trajectory, player) {

    if (
      !trajectory ||
      !player?.alive
    ) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    ctx.fillStyle = player.color;

    for (const dot of trajectory.dots) {

      ctx.globalAlpha =

        Math.max(

          0,

          Math.min(

            1,

            dot.opacity * 0.75

          )

        );

      ctx.beginPath();

      ctx.arc(

        dot.x,

        dot.y,

        trajectory.ready ? 2 : 1.5,

        0,

        TAU

      );

      ctx.fill();
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Impact particles
  // ------------------------------------------------

  addParticles(
    x,
    y,
    color,
    count = R.impactParticles
  ) {

    if (
      this.reducedMotion ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      return;
    }

    for (let i = 0; i < count; i++) {

      if (
        this.particles.length >=
        this.maxParticles
      ) {
        break;
      }

      const angle = Math.random() * TAU;

      const speed =

        25 + Math.random() * 65;

      const lifetime =

        R.impactParticleLifetime;

      this.particles.push({

        x,
        y,

        vx: Math.cos(angle) * speed,

        vy: Math.sin(angle) * speed,

        color,

        radius: 1 + Math.random(),

        age: 0,

        lifetime

      });
    }
  }

  addRing(
    x,
    y,
    color,
    radius = 20,
    lifetime = 0.2
  ) {

    if (
      this.reducedMotion ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      this.rings.length >= this.maxRings
    ) {
      return;
    }

    this.rings.push({

      x,
      y,
      color,
      radius,
      lifetime,

      age: 0

    });
  }

  // ------------------------------------------------
  // Physics event visualization
  // ------------------------------------------------

  handleEvents(events = []) {

    for (const event of events) {

      switch (event.type) {

        case "collision":

          this.addParticles(

            event.x,

            event.y,

            R.mutedText

          );

          break;

        case "projectileHit":

          this.addParticles(

            event.x,

            event.y,

            R.projectile

          );

          break;

        case "ricochet":

          this.addParticles(

            event.x,

            event.y,

            R.barrier,

            3

          );

          break;

        case "shield":

          this.addRing(

            event.x,

            event.y,

            C.types.shield.color,

            22

          );

          break;

        case "blast":

          this.addRing(

            event.x,

            event.y,

            C.types.blast.color,

            event.radius ?? 100,

            0.3

          );

          break;

        case "capsuleHit":

          this.addParticles(

            event.x,

            event.y,

            R.text,

            3

          );

          break;

        case "edgeProtected":

          // Subtle confirmation that the
          // soft boundary stopped movement.

          this.addRing(

            event.x,

            event.y,

            R.mutedText,

            15,

            0.15

          );

          break;
      }
    }
  }

  // ------------------------------------------------
  // Effects simulation
  // ------------------------------------------------

  updateEffects(dt) {

    for (const particle of this.particles) {

      particle.age += dt;

      particle.x += particle.vx * dt;

      particle.y += particle.vy * dt;
    }

    this.particles = this.particles.filter(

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

      ctx.globalAlpha = Math.max(

        0,

        1 - particle.age / particle.lifetime

      );

      ctx.fillStyle = particle.color;

      ctx.beginPath();

      ctx.arc(

        particle.x,

        particle.y,

        particle.radius,

        0,

        TAU

      );

      ctx.fill();
    }

    for (const ring of this.rings) {

      const progress =

        ring.age / ring.lifetime;

      ctx.globalAlpha =

        (1 - progress) * 0.65;

      ctx.strokeStyle = ring.color;

      ctx.lineWidth = 1.5;

      ctx.beginPath();

      ctx.arc(

        ring.x,

        ring.y,

        Math.max(

          0.1,

          ring.radius * progress

        ),

        0,

        TAU

      );

      ctx.stroke();
    }

    ctx.restore();
  }

  clearEffects() {

    this.particles = [];

    this.rings = [];
  }

  setReducedMotion(enabled) {

    this.reducedMotion = Boolean(enabled);

    if (this.reducedMotion) {

      this.clearEffects();
    }
  }

  // ------------------------------------------------
  // Countdown
  // ------------------------------------------------

  drawCountdown(countdown) {

    if (
      countdown === null ||
      countdown === undefined
    ) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();

    ctx.fillStyle = R.background;

    ctx.globalAlpha = 0.85;

    ctx.fillRect(

      W.centerX - 48,

      W.centerY - 48,

      96,

      96

    );

    ctx.globalAlpha = 1;

    ctx.fillStyle = R.text;

    ctx.font =

      "700 64px system-ui, sans-serif";

    ctx.textAlign = "center";

    ctx.textBaseline = "middle";

    ctx.fillText(

      String(countdown),

      W.centerX,

      W.centerY

    );

    ctx.restore();
  }

  // ------------------------------------------------
  // Round announcements
  // ------------------------------------------------

  drawAnnouncement(announcement) {

    if (!announcement?.title) return;

    const ctx = this.ctx;

    ctx.save();

    ctx.fillStyle = R.background;

    ctx.globalAlpha = 0.9;

    ctx.fillRect(

      W.centerX - 160,

      W.centerY - 42,

      320,

      84

    );

    ctx.globalAlpha = 1;

    ctx.fillStyle = R.text;

    ctx.font =

      "700 27px system-ui, sans-serif";

    ctx.textAlign = "center";

    ctx.textBaseline = "middle";

    ctx.fillText(

      announcement.title,

      W.centerX,

      W.centerY - 10,

      300

    );

    if (announcement.subtitle) {

      ctx.fillStyle = R.mutedText;

      ctx.font =

        "500 12px system-ui, sans-serif";

      ctx.fillText(

        announcement.subtitle,

        W.centerX,

        W.centerY + 19,

        300

      );
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Debug overlays
  // ------------------------------------------------

  drawDebug(world, options) {

    if (!CONFIG.debug.enabled) return;

    const ctx = this.ctx;

    ctx.save();

    if (CONFIG.debug.showFPS) {

      ctx.fillStyle = R.text;

      ctx.font = "12px monospace";

      ctx.textAlign = "left";

      ctx.textBaseline = "top";

      ctx.fillText(

        `FPS: ${Math.round(options.fps ?? 0)}`,

        8,

        8

      );
    }

    for (const player of world.players) {

      if (!player.alive) continue;

      if (CONFIG.debug.showCollisionBounds) {

        ctx.strokeStyle = "#ffffff";

        ctx.lineWidth = 0.8;

        ctx.beginPath();

        ctx.arc(

          player.x,

          player.y,

          player.radius,

          0,

          TAU

        );

        ctx.stroke();
      }

      if (CONFIG.debug.showVelocityVectors) {

        ctx.strokeStyle = "#ffffff";

        ctx.lineWidth = 1;

        ctx.beginPath();

        ctx.moveTo(player.x, player.y);

        ctx.lineTo(

          player.x + player.vx * 0.15,

          player.y + player.vy * 0.15

        );

        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // ------------------------------------------------
  // Complete render pipeline
  // ------------------------------------------------

  render(world, options = {}) {

    this.beginFrame();

    if (!world) return;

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

        this.drawFallingPlayer(player);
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

    this.drawDebug(world, options);

    this.drawCountdown(
      options.countdown
    );

    this.drawAnnouncement(
      options.announcement
    );
  }

  // ------------------------------------------------
  // Resource cleanup
  // ------------------------------------------------

  destroy() {

    window.removeEventListener(

      "resize",

      this.resizeHandler

    );

    this.resizeObserver?.disconnect();

    this.clearEffects();
  }
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createRenderer(canvas) {

  return new Renderer(canvas);
}
