/**
 * RICOCHET
 * Unified Input and Control System
 * Version: 0.0.1
 *
 * Supports touch, mouse, stylus and keyboard.
 * Input is separated from physics and rendering.
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  launchPlayer,
  fireProjectile
} from "./physics.js";

const C = CONFIG.controls;

// --------------------------------------------------
// Input controller
// --------------------------------------------------

export class InputController {

  constructor(canvas, options = {}) {

    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error(
        "InputController requires a canvas."
      );
    }

    this.canvas = canvas;

    this.mode = C.defaultMode;
    this.enabled = true;

    this.pointerId = null;
    this.dragging = false;

    this.start = null;
    this.current = null;

    this.actions = [];
    this.keys = new Set();

    this.maximumQueuedActions = 8;

    this.trajectoryEnabled =
      CONFIG.settings.trajectoryEnabled;

    this.onModeChange =
      options.onModeChange ?? (() => {});

    this.onInput =
      options.onInput ?? (() => {});

    this.getViewport =
      options.getViewport ??
      (() => this.defaultViewport());

    this.previousTouchAction =
      canvas.style.touchAction;

    this.previousUserSelect =
      canvas.style.userSelect;

    this.canvas.style.touchAction = "none";
    this.canvas.style.userSelect = "none";

    this.listeners = [];

    this.bindEvents();
  }

  // ------------------------------------------------
  // Coordinate conversion
  // ------------------------------------------------

  defaultViewport() {
    const rect =
      this.canvas.getBoundingClientRect();

    const scale = Math.min(
      rect.width / CONFIG.world.width,
      rect.height / CONFIG.world.height
    );

    return {
      scale,
      offsetX:
        (rect.width -
          CONFIG.world.width * scale) / 2,

      offsetY:
        (rect.height -
          CONFIG.world.height * scale) / 2
    };
  }

  screenToWorld(clientX, clientY) {
    const rect =
      this.canvas.getBoundingClientRect();

    const viewport = this.getViewport();

    const scale =
      Math.max(viewport.scale, 0.0001);

    return {
      x:
        (clientX - rect.left -
          viewport.offsetX) / scale,

      y:
        (clientY - rect.top -
          viewport.offsetY) / scale
    };
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  listen(target, type, handler, options) {
    target.addEventListener(
      type,
      handler,
      options
    );

    this.listeners.push({
      target,
      type,
      handler,
      options
    });
  }

  bindEvents() {

    this.listen(
      this.canvas,
      "pointerdown",
      event => this.handlePointerDown(event),
      { passive: false }
    );

    this.listen(
      this.canvas,
      "pointermove",
      event => this.handlePointerMove(event),
      { passive: false }
    );

    this.listen(
      this.canvas,
      "pointerup",
      event => this.handlePointerUp(event),
      { passive: false }
    );

    this.listen(
      this.canvas,
      "pointercancel",
      event => this.handlePointerCancel(event)
    );

    this.listen(
      this.canvas,
      "lostpointercapture",
      event => {
        if (
          event.pointerId === this.pointerId
        ) {
          this.cancelGesture();
        }
      }
    );

    this.listen(
      this.canvas,
      "contextmenu",
      event => event.preventDefault()
    );

    this.listen(
      window,
      "keydown",
      event => this.handleKeyDown(event)
    );

    this.listen(
      window,
      "keyup",
      event => this.handleKeyUp(event)
    );

    this.listen(
      window,
      "blur",
      () => this.reset()
    );

    this.listen(
      document,
      "visibilitychange",
      () => {
        if (document.hidden) {
          this.reset();
        }
      }
    );

    this.listen(
      window,
      "resize",
      () => this.cancelGesture()
    );
  }

  // ------------------------------------------------
  // Pointer gestures
  // ------------------------------------------------

  handlePointerDown(event) {

    if (!this.enabled ||
        this.pointerId !== null) {
      return;
    }

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    event.preventDefault();

    const position = this.screenToWorld(
      event.clientX,
      event.clientY
    );

    this.pointerId = event.pointerId;
    this.dragging = true;

    this.start = position;
    this.current = { ...position };

    try {
      this.canvas.setPointerCapture(
        event.pointerId
      );
    } catch {
      // Cancel if reliable capture is unavailable.
      this.cancelGesture();
    }
  }

  handlePointerMove(event) {

    if (!this.enabled ||
        !this.dragging ||
        event.pointerId !== this.pointerId) {
      return;
    }

    event.preventDefault();

    this.current = this.screenToWorld(
      event.clientX,
      event.clientY
    );
  }

  handlePointerUp(event) {

    if (
      event.pointerId !== this.pointerId
    ) {
      return;
    }

    event.preventDefault();

    if (this.enabled && this.dragging) {

      this.current = this.screenToWorld(
        event.clientX,
        event.clientY
      );

      const aim = this.getAim();

      if (aim && aim.valid) {

        this.enqueueAction({
          type: this.mode,
          directionX: aim.directionX,
          directionY: aim.directionY,
          strength: aim.strength
        });
      }
    }

    this.cancelGesture();
  }

  handlePointerCancel(event) {

    if (
      event.pointerId === this.pointerId
    ) {
      this.cancelGesture();
    }
  }

  cancelGesture() {

    const previousId = this.pointerId;

    this.pointerId = null;
    this.dragging = false;

    this.start = null;
    this.current = null;

    if (previousId !== null) {
      try {
        if (
          this.canvas.hasPointerCapture(
            previousId
          )
        ) {
          this.canvas.releasePointerCapture(
            previousId
          );
        }
      } catch {
        // Pointer may already be released.
      }
    }
  }

  // ------------------------------------------------
  // Aim and launch strength
  // ------------------------------------------------

  getAim() {

    if (!this.dragging ||
        !this.start ||
        !this.current) {
      return null;
    }

    let dx =
      this.current.x - this.start.x;

    let dy =
      this.current.y - this.start.y;

    const dragDistance = Math.hypot(dx, dy);

    if (C.invertDrag) {
      dx *= -1;
      dy *= -1;
    }

    const direction = normalize(dx, dy);

    const valid =
      dragDistance >= C.minimumDragDistance;

    const strength = valid
      ? clamp(
          dragDistance /
            C.maximumDragDistance,
          CONFIG.player.minimumImpulse,
          1
        )
      : 0;

    return {
      valid,
      mode: this.mode,

      directionX: direction.x,
      directionY: direction.y,

      strength,
      dragDistance,

      start: { ...this.start },
      current: { ...this.current }
    };
  }

  // ------------------------------------------------
  // Trajectory preview
  // ------------------------------------------------

  getTrajectory(player) {

    if (!this.trajectoryEnabled ||
        !C.showTrajectory ||
        !player ||
        !player.alive) {
      return null;
    }

    const aim = this.getAim();

    if (!aim || !aim.valid) {
      return null;
    }

    const ready = this.mode === "move"
      ? player.impulseCooldown <= 0
      : player.fireCooldown <= 0 &&
        player.ammo > 0;

    const length = this.mode === "move"
      ? C.trajectoryLength * aim.strength
      : C.trajectoryLength;

    const dots = [];

    for (
      let i = 1;
      i <= C.trajectoryDots;
      i++
    ) {

      const progress =
        i / C.trajectoryDots;

      const offset =
        player.radius + 5 +
        length * progress;

      dots.push({
        x:
          player.x +
          aim.directionX * offset,

        y:
          player.y +
          aim.directionY * offset,

        opacity:
          1 - progress * 0.65
      });
    }

    return {
      mode: this.mode,
      ready,
      strength: aim.strength,
      directionX: aim.directionX,
      directionY: aim.directionY,
      dots
    };
  }

  // ------------------------------------------------
  // Mode selection
  // ------------------------------------------------

  setMode(mode) {

    if (mode !== "move" &&
        mode !== "fire") {
      return false;
    }

    if (this.mode === mode) {
      return true;
    }

    this.cancelGesture();

    this.mode = mode;

    this.onModeChange(mode);

    return true;
  }

  toggleMode() {

    return this.setMode(
      this.mode === "move"
        ? "fire"
        : "move"
    );
  }

  setEnabled(enabled) {

    this.enabled = Boolean(enabled);

    if (!this.enabled) {
      this.reset();
    }
  }

  setTrajectoryEnabled(enabled) {

    this.trajectoryEnabled =
      Boolean(enabled);
  }

  // ------------------------------------------------
  // Power-up activation
  // ------------------------------------------------

  requestPowerup() {

    if (!this.enabled) {
      return false;
    }

    return this.enqueueAction({
      type: "powerup"
    });
  }

  // ------------------------------------------------
  // Action queue
  // ------------------------------------------------

  enqueueAction(action) {

    if (!this.enabled) {
      return false;
    }

    if (
      this.actions.length >=
      this.maximumQueuedActions
    ) {
      return false;
    }

    this.actions.push(action);

    this.onInput(action);

    return true;
  }

  consumeActions() {

    const actions = this.actions;

    this.actions = [];

    return actions;
  }

  // ------------------------------------------------
  // Keyboard support
  // ------------------------------------------------

  handleKeyDown(event) {

    if (!this.enabled ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey) {
      return;
    }

    const target = event.target;

    if (
      target instanceof HTMLElement &&
      (
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON"]
          .includes(target.tagName)
      )
    ) {
      return;
    }

    const key = event.key.toLowerCase();

    const supported = [
      "arrowup",
      "arrowdown",
      "arrowleft",
      "arrowright",
      "w",
      "a",
      "s",
      "d",
      " ",
      "q",
      "e",
      "1",
      "2"
    ];

    if (!supported.includes(key)) {
      return;
    }

    event.preventDefault();

    this.keys.add(key);

    if (event.repeat) {
      return;
    }

    if (key === "1") {
      this.setMode("move");
      return;
    }

    if (key === "2") {
      this.setMode("fire");
      return;
    }

    if (key === "q") {
      this.toggleMode();
      return;
    }

    if (key === "e") {
      this.requestPowerup();
      return;
    }

    if (key === " ") {

      const direction =
        this.getKeyboardDirection();

      if (
        direction.x !== 0 ||
        direction.y !== 0
      ) {

        this.enqueueAction({
          type: this.mode,
          directionX: direction.x,
          directionY: direction.y,
          strength: 1
        });
      }
    }
  }

  handleKeyUp(event) {

    this.keys.delete(
      event.key.toLowerCase()
    );
  }

  getKeyboardDirection() {

    let x = 0;
    let y = 0;

    if (
      this.keys.has("a") ||
      this.keys.has("arrowleft")
    ) {
      x--;
    }

    if (
      this.keys.has("d") ||
      this.keys.has("arrowright")
    ) {
      x++;
    }

    if (
      this.keys.has("w") ||
      this.keys.has("arrowup")
    ) {
      y--;
    }

    if (
      this.keys.has("s") ||
      this.keys.has("arrowdown")
    ) {
      y++;
    }

    return normalize(x, y);
  }

  // ------------------------------------------------
  // Optional interface button binding
  // ------------------------------------------------

  bindButtons({
    moveButton,
    fireButton,
    powerupButton
  } = {}) {

    if (moveButton) {
      this.listen(
        moveButton,
        "click",
        () => this.setMode("move")
      );
    }

    if (fireButton) {
      this.listen(
        fireButton,
        "click",
        () => this.setMode("fire")
      );
    }

    if (powerupButton) {
      this.listen(
        powerupButton,
        "click",
        () => this.requestPowerup()
      );
    }
  }

  // ------------------------------------------------
  // Reset and cleanup
  // ------------------------------------------------

  reset() {

    this.cancelGesture();

    this.keys.clear();

    this.actions = [];
  }

  destroy() {

    this.setEnabled(false);

    for (const listener of this.listeners) {

      listener.target.removeEventListener(
        listener.type,
        listener.handler,
        listener.options
      );
    }

    this.listeners = [];

    this.canvas.style.touchAction =
      this.previousTouchAction;

    this.canvas.style.userSelect =
      this.previousUserSelect;
  }
}

// --------------------------------------------------
// Physics action execution
// --------------------------------------------------

export function processInputActions(
  controller,
  world,
  player,
  activatePowerup = null
) {

  const actions = controller.consumeActions();

  if (!player ||
      !player.alive ||
      !controller.enabled) {
    return [];
  }

  const results = [];

  for (const action of actions) {

    let success = false;

    switch (action.type) {

      case "move":

        success = launchPlayer(
          world,
          player,
          action.directionX,
          action.directionY,
          action.strength
        );

        break;

      case "fire":

        success = fireProjectile(
          world,
          player,
          action.directionX,
          action.directionY
        );

        break;

      case "powerup":

        if (
          typeof activatePowerup === "function"
        ) {
          success = Boolean(
            activatePowerup(world, player)
          );
        }

        break;
    }

    results.push({
      type: action.type,
      success
    });
  }

  return results;
}

// --------------------------------------------------
// Factory
// --------------------------------------------------

export function createControls(
  canvas,
  options = {}
) {

  return new InputController(
    canvas,
    options
  );
}
