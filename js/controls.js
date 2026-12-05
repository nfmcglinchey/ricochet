/**
 * RICOCHET
 * Input Controller
 * Version: 0.0.2
 *
 * Direct movement, persistent directional aiming,
 * instant forward firing and independent recharge.
 */

import { CONFIG } from "./config.js";

import {
  clamp,
  normalize,
  magnitude,
  launchPlayer,
  setPlayerFacing,
  fireForward
} from "./physics.js";

const C = CONFIG.controls;
const W = CONFIG.world;

const MAX_QUEUED_ACTIONS = 16;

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

    this.enabled = true;

    // Retained for compatibility with the
    // existing game coordinator and interface.

    this.mode = "move";

    this.pointerId = null;

    this.dragging = false;

    this.start = null;
    this.current = null;

    this.actions = [];

    this.keys = new Set();

    this.buttonBindings = [];

    this.trajectoryEnabled =
      CONFIG.settings.trajectoryEnabled;

    this.onModeChange =
      options.onModeChange ?? (() => {});

    this.onInput =
      options.onInput ?? (() => {});

    this.getViewport =
      options.getViewport ??
      (() => this.defaultViewport());

    this.handlers = {

      pointerdown:
        event => this.handlePointerDown(event),

      pointermove:
        event => this.handlePointerMove(event),

      pointerup:
        event => this.handlePointerUp(event),

      pointercancel:
        event => this.handlePointerCancel(event),

      lostpointercapture:
        event => this.handleLostCapture(event),

      contextmenu:
        event => event.preventDefault(),

      keydown:
        event => this.handleKeyDown(event),

      keyup:
        event => this.handleKeyUp(event),

      blur:
        () => this.reset(),

      resize:
        () => this.reset(),

      visibilitychange:
        () => {

          if (document.hidden) {
            this.reset();
          }
        }
    };

    this.bindEvents();
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  bindEvents() {

    const pointerEvents = [

      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
      "contextmenu"

    ];

    for (const type of pointerEvents) {

      this.canvas.addEventListener(

        type,

        this.handlers[type],

        { passive: false }

      );
    }

    window.addEventListener(
      "keydown",
      this.handlers.keydown
    );

    window.addEventListener(
      "keyup",
      this.handlers.keyup
    );

    window.addEventListener(
      "blur",
      this.handlers.blur
    );

    window.addEventListener(
      "resize",
      this.handlers.resize
    );

    document.addEventListener(

      "visibilitychange",

      this.handlers.visibilitychange

    );

    this.canvas.style.touchAction = "none";
  }

  // ------------------------------------------------
  // Viewport conversion
  // ------------------------------------------------

  defaultViewport() {

    const rectangle =
      this.canvas.getBoundingClientRect();

    const width = rectangle.width;
    const height = rectangle.height;

    const scale = Math.min(

      width / W.width,

      height / W.height

    );

    return {

      width,

      height,

      scale,

      offsetX:
        (width - W.width * scale) / 2,

      offsetY:
        (height - W.height * scale) / 2

    };
  }

  screenToWorld(clientX, clientY) {

    const rectangle =
      this.canvas.getBoundingClientRect();

    const viewport = this.getViewport();

    const scale = Math.max(

      viewport.scale,

      0.000001

    );

    return {

      x: (

        clientX -

        rectangle.left -

        viewport.offsetX

      ) / scale,

      y: (

        clientY -

        rectangle.top -

        viewport.offsetY

      ) / scale

    };
  }

  // ------------------------------------------------
  // Pointer gesture initialization
  // ------------------------------------------------

  handlePointerDown(event) {

    if (!this.enabled) return;

    if (this.pointerId !== null) return;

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

      // Pointer capture may be unavailable
      // on certain browsers or devices.
    }
  }

  // ------------------------------------------------
  // Live directional aiming
  // ------------------------------------------------

  handlePointerMove(event) {

    if (

      !this.enabled ||

      !this.dragging ||

      event.pointerId !== this.pointerId

    ) {
      return;
    }

    event.preventDefault();

    this.current = this.screenToWorld(

      event.clientX,

      event.clientY

    );

    const aim = this.getAim();

    if (!aim || !aim.valid) return;

    // Update facing during the drag.
    // No movement cooldown is required.

    this.enqueueAction({

      type: "face",

      directionX: aim.directionX,

      directionY: aim.directionY

    });
  }

  // ------------------------------------------------
  // Release gesture
  // ------------------------------------------------

  handlePointerUp(event) {

    if (

      !this.dragging ||

      event.pointerId !== this.pointerId

    ) {
      return;
    }

    event.preventDefault();

    this.current = this.screenToWorld(

      event.clientX,

      event.clientY

    );

    const aim = this.getAim();

    if (

      this.enabled &&

      aim &&

      aim.valid

    ) {

      this.enqueueAction({

        type: "move",

        directionX: aim.directionX,

        directionY: aim.directionY,

        strength: aim.strength

      });
    }

    this.cancelGesture();
  }

  // ------------------------------------------------
  // Gesture cancellation
  // ------------------------------------------------

  handlePointerCancel(event) {

    if (event.pointerId !== this.pointerId) {
      return;
    }

    this.cancelGesture();
  }

  handleLostCapture(event) {

    if (event.pointerId !== this.pointerId) {
      return;
    }

    this.cancelGesture(false);
  }

  cancelGesture(releaseCapture = true) {

    const pointerId = this.pointerId;

    this.pointerId = null;

    this.dragging = false;

    this.start = null;
    this.current = null;

    if (

      releaseCapture &&

      pointerId !== null

    ) {

      try {

        if (

          this.canvas.hasPointerCapture(

            pointerId

          )

        ) {

          this.canvas.releasePointerCapture(

            pointerId

          );
        }

      } catch {

        // The browser may already have
        // released the pointer.
      }
    }
  }

  // ------------------------------------------------
  // Calculate drag direction and strength
  // ------------------------------------------------

  getAim() {

    if (

      !this.dragging ||

      !this.start ||

      !this.current

    ) {
      return null;
    }

    let dx =

      this.current.x - this.start.x;

    let dy =

      this.current.y - this.start.y;

    const dragDistance = magnitude(dx, dy);

    if (C.invertDrag) {

      dx *= -1;
      dy *= -1;
    }

    const direction = normalize(dx, dy);

    const strength = clamp(

      dragDistance /

      Math.max(

        C.maximumDragDistance,

        0.000001

      ),

      CONFIG.player.minimumImpulse,

      1

    );

    return {

      valid:

        dragDistance >=

        C.minimumDragDistance,

      mode: "move",

      directionX: direction.x,

      directionY: direction.y,

      strength,

      dragDistance,

      start: { ...this.start },

      current: { ...this.current }

    };
  }

  // ------------------------------------------------
  // Movement trajectory preview
  // ------------------------------------------------

  getTrajectory(player) {

    if (

      !this.enabled ||

      !this.trajectoryEnabled ||

      !player ||

      !player.alive

    ) {
      return null;
    }

    const aim = this.getAim();

    if (!aim || !aim.valid) {
      return null;
    }

    const ready =

      player.impulseCooldown <= 0;

    const length =

      C.trajectoryLength *

      aim.strength;

    const count = Math.max(

      1,

      C.trajectoryDots

    );

    const offset = player.radius + 5;

    const dots = [];

    for (let i = 0; i < count; i++) {

      const progress =

        count > 1

          ? i / (count - 1)

          : 0;

      const distance =

        offset +

        length * progress;

      dots.push({

        x:

          player.x +

          aim.directionX * distance,

        y:

          player.y +

          aim.directionY * distance,

        opacity:

          (1 - progress * 0.75) *

          (ready ? 1 : 0.35)

      });
    }

    return {

      mode: "move",

      ready,

      strength: aim.strength,

      directionX: aim.directionX,

      directionY: aim.directionY,

      dots

    };
  }

  // ------------------------------------------------
  // Immediate forward firing
  // ------------------------------------------------

  requestFire() {

    if (!this.enabled) return false;

    // If a movement gesture is in progress,
    // use its current facing before firing.

    const aim = this.getAim();

    if (aim && aim.valid) {

      this.enqueueAction({

        type: "face",

        directionX: aim.directionX,

        directionY: aim.directionY

      });
    }

    return this.enqueueAction({

      type: "fire"

    });
  }

  // ------------------------------------------------
  // Power-up activation
  // ------------------------------------------------

  requestPowerup() {

    if (!this.enabled) return false;

    return this.enqueueAction({

      type: "powerup"

    });
  }

  // ------------------------------------------------
  // Legacy mode compatibility
  // ------------------------------------------------

  setMode(mode) {

    if (mode === "fire") {

      return this.requestFire();
    }

    if (mode !== "move") {

      return false;
    }

    const changed =

      this.mode !== "move";

    this.mode = "move";

    if (changed) {

      this.onModeChange("move");
    }

    return true;
  }

  toggleMode() {

    // Movement is always active.
    // There is no separate firing mode.

    return this.requestFire();
  }

  // ------------------------------------------------
  // Enable and disable input
  // ------------------------------------------------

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
  // Input action queue
  // ------------------------------------------------

  enqueueAction(action) {

    if (!this.enabled || !action) {

      return false;
    }

    // Replace consecutive facing updates
    // rather than accumulating pointer events.

    if (action.type === "face") {

      const last =

        this.actions[

          this.actions.length - 1

        ];

      if (last?.type === "face") {

        this.actions[

          this.actions.length - 1

        ] = action;

        this.onInput(action);

        return true;
      }
    }

    if (

      this.actions.length >=

      MAX_QUEUED_ACTIONS

    ) {

      // Discard a redundant facing update
      // before discarding an intentional action.

      const index = this.actions.findIndex(

        item => item.type === "face"

      );

      if (index >= 0) {

        this.actions.splice(index, 1);

      } else {

        return false;
      }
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

  getKeyboardDirection() {

    let x = 0;
    let y = 0;

    if (

      this.keys.has("arrowleft") ||

      this.keys.has("a")

    ) {
      x--;
    }

    if (

      this.keys.has("arrowright") ||

      this.keys.has("d")

    ) {
      x++;
    }

    if (

      this.keys.has("arrowup") ||

      this.keys.has("w")

    ) {
      y--;
    }

    if (

      this.keys.has("arrowdown") ||

      this.keys.has("s")

    ) {
      y++;
    }

    return normalize(x, y);
  }

  isEditableTarget(target) {

    if (!target) return false;

    return Boolean(

      target.isContentEditable ||

      target.tagName === "INPUT" ||

      target.tagName === "SELECT" ||

      target.tagName === "TEXTAREA"

    );
  }

  handleKeyDown(event) {

    if (

      !this.enabled ||

      this.isEditableTarget(event.target)

    ) {
      return;
    }

    const key = event.key.toLowerCase();

    const directionKeys = [

      "arrowup",
      "arrowdown",
      "arrowleft",
      "arrowright",

      "w",
      "a",
      "s",
      "d"

    ];

    if (directionKeys.includes(key)) {

      event.preventDefault();

      this.keys.add(key);

      const direction =

        this.getKeyboardDirection();

      if (

        magnitude(

          direction.x,

          direction.y

        ) > 0

      ) {

        this.enqueueAction({

          type: "face",

          directionX: direction.x,

          directionY: direction.y

        });
      }

      return;
    }

    if (event.repeat) return;

    // Space: move in the selected direction.

    if (key === " ") {

      event.preventDefault();

      const direction =

        this.getKeyboardDirection();

      if (

        magnitude(

          direction.x,

          direction.y

        ) > 0

      ) {

        this.enqueueAction({

          type: "move",

          directionX: direction.x,

          directionY: direction.y,

          strength: 1

        });
      }

      return;
    }

    // F or Enter: immediately fire forward.

    if (

      key === "f" ||

      key === "enter" ||

      key === "2"

    ) {

      event.preventDefault();

      this.requestFire();

      return;
    }

    // E: activate the collected power-up.

    if (key === "e") {

      event.preventDefault();

      this.requestPowerup();
    }
  }

  handleKeyUp(event) {

    this.keys.delete(

      event.key.toLowerCase()

    );
  }

  // ------------------------------------------------
  // Interface button registration
  // ------------------------------------------------

  bindButtons({

    moveButton = null,

    fireButton = null,

    powerupButton = null

  } = {}) {

    this.unbindButtons();

    const bind = (element, handler) => {

      if (!element) return;

      element.addEventListener(

        "click",

        handler

      );

      this.buttonBindings.push({

        element,

        handler

      });
    };

    // The old movement button is retained
    // temporarily until the interface update.

    bind(moveButton, event => {

      event.preventDefault();

      this.setMode("move");
    });

    bind(fireButton, event => {

      event.preventDefault();

      this.requestFire();
    });

    bind(powerupButton, event => {

      event.preventDefault();

      this.requestPowerup();
    });

    if (fireButton) {

      fireButton.style.touchAction =

        "manipulation";

      fireButton.setAttribute(

        "aria-label",

        "Fire forward"

      );
    }

    if (powerupButton) {

      powerupButton.style.touchAction =

        "manipulation";
    }
  }

  unbindButtons() {

    for (const binding of this.buttonBindings) {

      binding.element.removeEventListener(

        "click",

        binding.handler

      );
    }

    this.buttonBindings = [];
  }

  // ------------------------------------------------
  // Reset transient input state
  // ------------------------------------------------

  reset() {

    this.cancelGesture();

    this.actions = [];

    this.keys.clear();

    this.mode = "move";
  }

  // ------------------------------------------------
  // Complete input cleanup
  // ------------------------------------------------

  destroy() {

    this.enabled = false;

    this.reset();

    this.unbindButtons();

    const pointerEvents = [

      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
      "contextmenu"

    ];

    for (const type of pointerEvents) {

      this.canvas.removeEventListener(

        type,

        this.handlers[type]

      );
    }

    window.removeEventListener(

      "keydown",

      this.handlers.keydown

    );

    window.removeEventListener(

      "keyup",

      this.handlers.keyup

    );

    window.removeEventListener(

      "blur",

      this.handlers.blur

    );

    window.removeEventListener(

      "resize",

      this.handlers.resize

    );

    document.removeEventListener(

      "visibilitychange",

      this.handlers.visibilitychange

    );
  }
}

// --------------------------------------------------
// Input processing
// --------------------------------------------------

export function processInputActions(

  controller,

  world,

  player,

  activatePowerup = null

) {

  if (!controller) return [];

  const actions =

    controller.consumeActions();

  if (

    !controller.enabled ||

    !world ||

    !player ||

    !player.alive

  ) {
    return [];
  }

  const results = [];

  for (const action of actions) {

    let success = false;

    switch (action.type) {

      // Facing is independent of movement
      // and projectile recharge.

      case "face":

        success = setPlayerFacing(

          player,

          action.directionX,

          action.directionY

        );

        break;

      // Launch movement if charged.
      // Facing still updates if not charged.

      case "move":

        setPlayerFacing(

          player,

          action.directionX,

          action.directionY

        );

        success = launchPlayer(

          world,

          player,

          action.directionX,

          action.directionY,

          action.strength

        );

        break;

      // Always fire in the player's
      // current facing direction.

      case "fire":

        success = fireForward(

          world,

          player

        );

        break;

      case "powerup":

        if (

          typeof activatePowerup ===

          "function"

        ) {

          success = activatePowerup(

            world,

            player

          );
        }

        break;
    }

    results.push({

      type: action.type,

      success: Boolean(success)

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
