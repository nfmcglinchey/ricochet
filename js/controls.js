/**
 * RICOCHET
 * Continuous Input Controller
 * Version: 0.0.3
 *
 * Multitouch joystick movement.
 * Persistent directional facing.
 * Tap and hold firing.
 * Keyboard and mouse support.
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  setPlayerFacing,
  setMovementInput,
  clearMovementInput,
  fireForward
} from "./physics.js";

const C = CONFIG.controls;

const EPSILON = 0.000001;

// ==========================================
// INPUT CONTROLLER
// ==========================================

export class InputController {

  constructor(canvas, options = {}) {
    this.canvas = canvas;

    this.options =
      typeof options === "function"
        ? { getViewport: options }
        : options ?? {};

    this.enabled = false;
    this.destroyed = false;

    this.mode = "move";

    this.actions = [];

    this.movement = {
      x: 0,
      y: 0,
      strength: 0
    };

    this.joystickPointerId = null;
    this.firePointerId = null;

    this.joystickOrigin = {
      x: 0,
      y: 0
    };

    this.joystickOffset = {
      x: 0,
      y: 0
    };

    this.fireHeld = false;
    this.keyboardFireHeld = false;

    this.keys = new Set();

    this.elements = {
      joystick: null,
      joystickKnob: null,
      fireButton: null,
      powerupButton: null,
      moveButton: null
    };

    this.listeners = [];
    this.controlListeners = [];

    this.onModeChange =
      this.options.onModeChange ??
      (() => {});

    this.bindGlobalEvents();
  }

  // ========================================
  // EVENT REGISTRATION
  // ========================================

  listen(
    target,
    type,
    handler,
    options,
    collection = this.listeners
  ) {
    if (!target) return;

    target.addEventListener(
      type,
      handler,
      options
    );

    collection.push({
      target,
      type,
      handler,
      options
    });
  }

  removeListeners(collection) {
    for (const listener of collection) {
      listener.target.removeEventListener(
        listener.type,
        listener.handler,
        listener.options
      );
    }

    collection.length = 0;
  }

  bindGlobalEvents() {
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
      "pointerup",
      event => {
        this.handleJoystickEnd(event);
        this.handleFireEnd(event);
      }
    );

    this.listen(
      window,
      "pointercancel",
      event => {
        this.handleJoystickEnd(event);
        this.handleFireEnd(event);
      }
    );

    this.listen(
      this.canvas,
      "contextmenu",
      event => event.preventDefault()
    );
  }

  // ========================================
  // CONTROL BINDING
  // ========================================

  bindButtons(buttons = {}) {
    this.reset();

    this.removeListeners(
      this.controlListeners
    );

    this.elements.joystick =
      buttons.joystick ??
      buttons.joystickBase ??
      document.getElementById(
        "joystick-base"
      );

    this.elements.joystickKnob =
      buttons.joystickKnob ??
      document.getElementById(
        "joystick-knob"
      );

    this.elements.fireButton =
      buttons.fireButton ??
      document.getElementById(
        "fire-button"
      );

    this.elements.powerupButton =
      buttons.powerupButton ??
      document.getElementById(
        "powerup-button"
      );

    this.elements.moveButton =
      buttons.moveButton ?? null;

    this.bindJoystick();
    this.bindFireButton();
    this.bindPowerupButton();

    this.updateJoystickVisual();
    this.updateFireVisual();
  }

  bindJoystick() {
    const joystick =
      this.elements.joystick;

    if (!joystick) return;

    joystick.style.touchAction = "none";

    this.listen(
      joystick,
      "pointerdown",
      event => this.handleJoystickStart(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      joystick,
      "pointermove",
      event => this.handleJoystickMove(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      joystick,
      "pointerup",
      event => this.handleJoystickEnd(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      joystick,
      "pointercancel",
      event => this.handleJoystickEnd(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      joystick,
      "lostpointercapture",
      event => this.handleJoystickEnd(event),
      undefined,
      this.controlListeners
    );

    this.listen(
      joystick,
      "contextmenu",
      event => event.preventDefault(),
      undefined,
      this.controlListeners
    );
  }

  bindFireButton() {
    const button =
      this.elements.fireButton;

    if (!button) return;

    button.style.touchAction = "none";

    this.listen(
      button,
      "pointerdown",
      event => this.handleFireStart(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      button,
      "pointerup",
      event => this.handleFireEnd(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      button,
      "pointercancel",
      event => this.handleFireEnd(event),
      { passive: false },
      this.controlListeners
    );

    this.listen(
      button,
      "lostpointercapture",
      event => this.handleFireEnd(event),
      undefined,
      this.controlListeners
    );

    // Keyboard and accessibility activation.
    // Pointer activation is handled separately
    // to avoid duplicate shots.

    this.listen(
      button,
      "click",
      event => {
        event.preventDefault();

        if (event.detail === 0) {
          this.requestFire();
        }
      },
      undefined,
      this.controlListeners
    );

    this.listen(
      button,
      "contextmenu",
      event => event.preventDefault(),
      undefined,
      this.controlListeners
    );
  }

  bindPowerupButton() {
    const button =
      this.elements.powerupButton;

    if (!button) return;

    button.style.touchAction = "manipulation";

    this.listen(
      button,
      "click",
      event => {
        event.preventDefault();

        if (
          this.enabled &&
          !button.disabled
        ) {
          this.requestPowerup();
        }
      },
      undefined,
      this.controlListeners
    );

    this.listen(
      button,
      "contextmenu",
      event => event.preventDefault(),
      undefined,
      this.controlListeners
    );
  }

  // ========================================
  // POINTER CAPTURE
  // ========================================

  capturePointer(element, pointerId) {
    try {
      element?.setPointerCapture?.(
        pointerId
      );
    } catch {
      // Global release listeners provide
      // a fallback when capture is unavailable.
    }
  }

  releasePointer(element, pointerId) {
    if (pointerId === null) return;

    try {
      if (
        element?.hasPointerCapture?.(
          pointerId
        )
      ) {
        element.releasePointerCapture(
          pointerId
        );
      }
    } catch {
      // The browser may have already
      // released the pointer.
    }
  }

  // ========================================
  // JOYSTICK GEOMETRY
  // ========================================

  getJoystickGeometry() {
    const joystick =
      this.elements.joystick;

    if (!joystick) {
      return {
        x: 0,
        y: 0,
        radius: C.joystickRadius
      };
    }

    const bounds =
      joystick.getBoundingClientRect();

    const baseRadius =
      Math.min(
        bounds.width,
        bounds.height
      ) / 2;

    const knob =
      this.elements.joystickKnob;

    const knobBounds =
      knob?.getBoundingClientRect();

    const knobRadius = knobBounds
      ? Math.min(
          knobBounds.width,
          knobBounds.height
        ) / 2
      : C.joystickKnobRadius;

    const radius = Math.max(
      12,
      baseRadius - knobRadius - 4
    );

    return {
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
      radius
    };
  }

  // ========================================
  // JOYSTICK INPUT
  // ========================================

  handleJoystickStart(event) {
    if (
      !this.enabled ||
      this.destroyed ||
      this.joystickPointerId !== null
    ) {
      return;
    }

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    event.preventDefault();

    const geometry =
      this.getJoystickGeometry();

    this.joystickPointerId =
      event.pointerId;

    this.joystickOrigin = {
      x: geometry.x,
      y: geometry.y
    };

    this.capturePointer(
      this.elements.joystick,
      event.pointerId
    );

    this.updateJoystickFromPointer(
      event.clientX,
      event.clientY
    );
  }

  handleJoystickMove(event) {
    if (
      !this.enabled ||
      event.pointerId !==
        this.joystickPointerId
    ) {
      return;
    }

    event.preventDefault();

    this.updateJoystickFromPointer(
      event.clientX,
      event.clientY
    );
  }

  updateJoystickFromPointer(x, y) {
    const geometry =
      this.getJoystickGeometry();

    const dx =
      x - this.joystickOrigin.x;

    const dy =
      y - this.joystickOrigin.y;

    const length =
      Math.hypot(dx, dy);

    const direction =
      normalize(dx, dy);

    const limitedDistance = Math.min(
      length,
      geometry.radius
    );

    this.joystickOffset = {
      x: direction.x * limitedDistance,
      y: direction.y * limitedDistance
    };

    const rawStrength = clamp(
      length / geometry.radius,
      0,
      1
    );

    const deadZone =
      C.joystickDeadZone;

    if (
      rawStrength <= deadZone ||
      length < EPSILON
    ) {
      this.movement = {
        x: 0,
        y: 0,
        strength: 0
      };
    } else {
      const strength = clamp(
        (rawStrength - deadZone) /
        (1 - deadZone),
        0,
        1
      );

      this.movement = {
        x: direction.x,
        y: direction.y,
        strength
      };
    }

    this.updateJoystickVisual();
  }

  handleJoystickEnd(event) {
    if (
      event.pointerId !==
        this.joystickPointerId
    ) {
      return;
    }

    if (event.cancelable) {
      event.preventDefault();
    }

    const pointerId =
      this.joystickPointerId;

    this.joystickPointerId = null;

    this.movement = {
      x: 0,
      y: 0,
      strength: 0
    };

    this.joystickOffset = {
      x: 0,
      y: 0
    };

    this.releasePointer(
      this.elements.joystick,
      pointerId
    );

    this.updateJoystickVisual();
  }

  // ========================================
  // JOYSTICK VISUAL STATE
  // ========================================

  updateJoystickVisual() {
    const joystick =
      this.elements.joystick;

    const knob =
      this.elements.joystickKnob;

    const active =
      this.joystickPointerId !== null;

    joystick?.classList.toggle(
      "engaged",
      active
    );

    if (knob) {
      const x = this.joystickOffset.x;
      const y = this.joystickOffset.y;

      knob.style.transform =
        `translate(-50%, -50%) translate(${x}px, ${y}px)`;
    }

    if (joystick) {
      joystick.style.setProperty(
        "--joystick-strength",
        String(this.movement.strength)
      );
    }
  }

  // ========================================
  // FIRE INPUT
  // ========================================

  handleFireStart(event) {
    if (
      !this.enabled ||
      this.destroyed ||
      this.firePointerId !== null
    ) {
      return;
    }

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    if (
      this.elements.fireButton?.disabled
    ) {
      return;
    }

    event.preventDefault();

    this.firePointerId =
      event.pointerId;

    this.fireHeld =
      C.fireOnHold !== false;

    this.capturePointer(
      this.elements.fireButton,
      event.pointerId
    );

    if (C.fireOnPress !== false) {
      this.requestFire();
    }

    this.updateFireVisual();
  }

  handleFireEnd(event) {
    if (
      event.pointerId !==
        this.firePointerId
    ) {
      return;
    }

    if (event.cancelable) {
      event.preventDefault();
    }

    const pointerId =
      this.firePointerId;

    this.firePointerId = null;
    this.fireHeld = false;

    this.releasePointer(
      this.elements.fireButton,
      pointerId
    );

    this.updateFireVisual();
  }

  updateFireVisual() {
    const button =
      this.elements.fireButton;

    if (!button) return;

    const active =
      this.fireHeld ||
      this.keyboardFireHeld ||
      this.firePointerId !== null;

    button.classList.toggle(
      "engaged",
      active
    );
  }

  isFireHeld() {
    return (
      this.enabled &&
      (
        this.fireHeld ||
        this.keyboardFireHeld
      )
    );
  }

  // ========================================
  // ACTION QUEUE
  // ========================================

  queueAction(type, data = {}) {
    if (
      !this.enabled ||
      this.destroyed
    ) {
      return false;
    }

    if (this.actions.length >= 32) {
      this.actions.shift();
    }

    this.actions.push({
      type,
      ...data
    });

    return true;
  }

  requestFire() {
    const movement =
      this.getMovement();

    // Capture facing at the instant of
    // the tap, including very quick taps.

    if (movement.strength > 0) {
      this.queueAction("face", {
        x: movement.x,
        y: movement.y
      });
    }

    return this.queueAction("fire");
  }

  requestPowerup() {
    return this.queueAction("powerup");
  }

  drainActions() {
    const actions = this.actions;

    this.actions = [];

    return actions;
  }

  // ========================================
  // KEYBOARD SUPPORT
  // ========================================

  isEditableTarget(target) {
    if (!target) return false;

    const tag =
      target.tagName?.toLowerCase();

    return (
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      target.isContentEditable
    );
  }

  isMovementKey(code) {
    return [
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD"
    ].includes(code);
  }

  isFireKey(code) {
    return (
      C.keyboardFireKeys ??
      ["Space", "KeyF"]
    ).includes(code);
  }

  handleKeyDown(event) {
    if (
      !this.enabled ||
      !C.keyboardEnabled ||
      this.isEditableTarget(event.target) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }

    const code = event.code;

    if (this.isMovementKey(code)) {
      event.preventDefault();

      this.keys.add(code);

      return;
    }

    if (this.isFireKey(code)) {
      // Allow focused buttons to retain
      // normal keyboard accessibility.

      if (
        event.target?.tagName === "BUTTON" &&
        code === "Space"
      ) {
        return;
      }

      event.preventDefault();

      this.keys.add(code);

      this.keyboardFireHeld =
        C.fireOnHold !== false;

      if (!event.repeat) {
        this.requestFire();
      }

      this.updateFireVisual();

      return;
    }

    if (
      code ===
      (C.keyboardPowerupKey ?? "KeyE")
    ) {
      event.preventDefault();

      if (!event.repeat) {
        this.requestPowerup();
      }
    }
  }

  handleKeyUp(event) {
    this.keys.delete(event.code);

    if (this.isFireKey(event.code)) {
      this.keyboardFireHeld =
        Array.from(this.keys).some(
          code => this.isFireKey(code)
        );

      this.updateFireVisual();
    }
  }

  getKeyboardMovement() {
    let x = 0;
    let y = 0;

    if (
      this.keys.has("ArrowLeft") ||
      this.keys.has("KeyA")
    ) {
      x--;
    }

    if (
      this.keys.has("ArrowRight") ||
      this.keys.has("KeyD")
    ) {
      x++;
    }

    if (
      this.keys.has("ArrowUp") ||
      this.keys.has("KeyW")
    ) {
      y--;
    }

    if (
      this.keys.has("ArrowDown") ||
      this.keys.has("KeyS")
    ) {
      y++;
    }

    const direction =
      normalize(x, y);

    return {
      x: direction.x,
      y: direction.y,

      strength:
        x !== 0 || y !== 0
          ? 1
          : 0
    };
  }

  // ========================================
  // CURRENT MOVEMENT STATE
  // ========================================

  getMovement() {
    if (!this.enabled) {
      return {
        x: 0,
        y: 0,
        strength: 0
      };
    }

    if (
      this.joystickPointerId !== null
    ) {
      return {
        ...this.movement
      };
    }

    return this.getKeyboardMovement();
  }

  getState() {
    return {
      enabled: this.enabled,

      mode: "move",

      movement: this.getMovement(),

      fireHeld: this.isFireHeld(),

      joystickActive:
        this.joystickPointerId !== null,

      fireActive:
        this.firePointerId !== null ||
        this.keyboardFireHeld
    };
  }

  // ========================================
  // ENABLE / DISABLE
  // ========================================

  setEnabled(enabled) {
    const next = Boolean(enabled);

    if (this.enabled === next) {
      return;
    }

    this.enabled = next;

    if (!next) {
      this.reset();
    }

    this.elements.joystick?.classList.toggle(
      "disabled",
      !next
    );

    this.elements.joystick?.setAttribute(
      "aria-disabled",
      String(!next)
    );
  }

  enable() {
    this.setEnabled(true);
  }

  disable() {
    this.setEnabled(false);
  }

  // ========================================
  // RESET AND INTERRUPTION
  // ========================================

  reset() {
    const joystickPointer =
      this.joystickPointerId;

    const firePointer =
      this.firePointerId;

    this.joystickPointerId = null;
    this.firePointerId = null;

    this.fireHeld = false;
    this.keyboardFireHeld = false;

    this.keys.clear();

    this.actions = [];

    this.movement = {
      x: 0,
      y: 0,
      strength: 0
    };

    this.joystickOffset = {
      x: 0,
      y: 0
    };

    this.releasePointer(
      this.elements.joystick,
      joystickPointer
    );

    this.releasePointer(
      this.elements.fireButton,
      firePointer
    );

    this.updateJoystickVisual();
    this.updateFireVisual();
  }

  cancelInput() {
    this.reset();
  }

  cancelDrag() {
    this.reset();
  }

  clearActions() {
    this.actions = [];
  }

  // ========================================
  // LEGACY COMPATIBILITY
  // ========================================

  setMode(mode) {
    this.mode = "move";

    if (mode === "fire") {
      this.requestFire();
    }

    return this.mode;
  }

  getMode() {
    return "move";
  }

  toggleMode() {
    this.requestFire();

    return "move";
  }

  setTrajectoryEnabled() {
    // Slingshot trajectory rendering
    // is no longer used.
  }

  getTrajectory() {
    return null;
  }

  setViewportProvider(provider) {
    this.options.getViewport = provider;
  }

  // ========================================
  // CLEANUP
  // ========================================

  destroy() {
    if (this.destroyed) {
      return;
    }

    this.setEnabled(false);
    this.reset();

    this.removeListeners(
      this.controlListeners
    );

    this.removeListeners(
      this.listeners
    );

    this.destroyed = true;

    this.elements = {
      joystick: null,
      joystickKnob: null,
      fireButton: null,
      powerupButton: null,
      moveButton: null
    };
  }
}

// ==========================================
// PHYSICS INPUT INTEGRATION
// ==========================================

export function processInputActions(
  controls,
  world,
  player,
  activatePowerup = null
) {
  if (!controls || !world) {
    return;
  }

  const actions =
    controls.drainActions();

  if (!player?.alive) {
    return;
  }

  if (!controls.enabled) {
    clearMovementInput(player);

    return;
  }

  const movement =
    controls.getMovement();

  // Movement is applied continuously
  // during every fixed physics step.

  if (movement.strength > 0) {
    setMovementInput(
      player,
      movement.x,
      movement.y,
      movement.strength
    );
  } else {
    clearMovementInput(player);
  }

  // Discrete actions are processed
  // in the order they were received.

  for (const action of actions) {
    switch (action.type) {

      case "face":
        setPlayerFacing(
          player,
          action.x,
          action.y
        );

        break;

      case "fire":
        fireForward(
          world,
          player
        );

        break;

      case "powerup":
        if (
          typeof activatePowerup ===
          "function"
        ) {
          activatePowerup(
            world,
            player
          );
        }

        break;

      default:
        break;
    }
  }

  // Holding FIRE automatically shoots
  // whenever ammunition and cooldown
  // permit another shot.

  if (
    C.fireOnHold !== false &&
    controls.isFireHeld()
  ) {
    fireForward(
      world,
      player
    );
  }
}

// ==========================================
// FACTORY
// ==========================================

export function createControls(
  canvas,
  options = {}
) {
  return new InputController(
    canvas,
    options
  );
}
