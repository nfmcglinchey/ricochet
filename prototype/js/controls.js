/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * Analog joystick, multitouch, keyboard,
 * firing controls and input management.
 */

import { CONFIG } from "./config.js";

const C = CONFIG.controls;

export class InputController {

    constructor(options = {}) {

        this.enabled = false;

        this.destroyed = false;

        this.joystickBase = null;
        this.joystickKnob = null;
        this.fireButton = null;

        this.joystickPointerId = null;
        this.firePointerId = null;

        this.movement = {
            x: 0,
            z: 0,
            strength: 0
        };

        this.keys = new Set();

        this.fireHeld = false;
        this.fireRequested = false;

        this.powerupRequested = false;

        this.leftHanded = true;
        try {
            this.leftHanded = localStorage.getItem("ricochet.joystickPosition") !== "left";
        } catch { /* Storage may be unavailable. */ }

        this.autoFire = C.holdToFire;

        this.listeners = [];

        this.onPause =
            options.onPause || null;

        this.onReset =
            options.onReset || null;

        this.onTestElimination =
            options.onTestElimination || null;

        this.onCameraToggle =
            options.onCameraToggle || null;

        this.bindGlobalEvents();

    }

    // =========================================
    // EVENT LISTENER MANAGEMENT
    // =========================================

    listen(target, type, handler, options) {

        if (!target) return;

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

    // =========================================
    // CONTROL BINDING
    // =========================================

    bindButtons(buttons = {}) {

        if (this.buttonsBound) return;

        this.joystickBase =

            buttons.joystickBase ||

            document.getElementById(
                "joystick-base"
            );

        this.joystickKnob =

            buttons.joystickKnob ||

            document.getElementById(
                "joystick-knob"
            );

        this.fireButton =

            buttons.fireButton ||

            document.getElementById(
                "fire-button"
            );

        this.powerupButton =

            buttons.powerupButton ||

            document.getElementById(
                "powerup-button"
            );

        this.pauseButton =

            buttons.pauseButton ||

            document.getElementById(
                "pause-button"
            );

        this.controlsContainer =

            buttons.controlsContainer ||

            document.getElementById(
                "game-controls"
            );

        this.bindJoystick();

        this.bindFireButton();

        this.bindUtilityButtons();

        this.buttonsBound = true;
        this.setLeftHanded(this.leftHanded);

        this.updateButtonStates();

    }

    // =========================================
    // ANALOG JOYSTICK
    // =========================================

    bindJoystick() {

        if (

            !this.joystickBase ||

            !this.joystickKnob

        ) {

            return;

        }

        this.joystickBase.style.touchAction =
            "none";

        this.joystickBase.style.userSelect =
            "none";

        this.joystickKnob.style.pointerEvents =
            "none";

        this.listen(

            this.joystickBase,

            "pointerdown",

            event => this.onJoystickDown(event),

            { passive: false }

        );

        this.listen(

            this.joystickBase,

            "pointermove",

            event => this.onJoystickMove(event),

            { passive: false }

        );

        for (const type of [

            "pointerup",

            "pointercancel",

            "lostpointercapture"

        ]) {

            this.listen(

                this.joystickBase,

                type,

                event => this.onJoystickUp(event)

            );

        }

        this.listen(

            this.joystickBase,

            "contextmenu",

            event => event.preventDefault()

        );

    }

    onJoystickDown(event) {

        if (!this.enabled) return;

        if (this.joystickPointerId !== null) {

            return;

        }

        if (

            event.pointerType === "mouse" &&

            event.button !== 0

        ) {

            return;

        }

        event.preventDefault();

        this.joystickPointerId =
            event.pointerId;

        try {

            this.joystickBase.setPointerCapture(

                event.pointerId

            );

        } catch {

            // Global pointer listeners provide
            // a fallback if capture is unavailable.

        }

        this.joystickBase.classList.add(
            "engaged"
        );

        this.updateJoystick(

            event.clientX,

            event.clientY

        );

    }

    onJoystickMove(event) {

        if (!this.enabled) return;

        if (

            event.pointerId !==

            this.joystickPointerId

        ) {

            return;

        }

        event.preventDefault();

        this.updateJoystick(

            event.clientX,

            event.clientY

        );

    }

    onJoystickUp(event) {

        if (

            event.pointerId !==

            this.joystickPointerId

        ) {

            return;

        }

        this.releaseJoystick();

    }

    updateJoystick(clientX, clientY) {

        const bounds =

            this.joystickBase
                .getBoundingClientRect();

        const knobBounds =

            this.joystickKnob
                .getBoundingClientRect();

        const centerX =

            bounds.left + bounds.width / 2;

        const centerY =

            bounds.top + bounds.height / 2;

        const radius = Math.max(

            12,

            Math.min(

                bounds.width,

                bounds.height

            ) / 2 -

            knobBounds.width / 2 -

            4

        );

        let dx = clientX - centerX;
        let dy = clientY - centerY;

        const distance = Math.hypot(dx, dy);

        const normalizedDistance =

            Math.min(

                1,

                distance / radius

            );

        if (distance > radius) {

            const ratio = radius / distance;

            dx *= ratio;
            dy *= ratio;

        }

        this.joystickKnob.style.transform =

            `translate(-50%, -50%) ` +

            `translate(${dx}px, ${dy}px)`;

        if (

            normalizedDistance <= C.deadZone ||

            distance < 0.0001

        ) {

            this.movement.x = 0;

            this.movement.z = 0;

            this.movement.strength = 0;

        } else {

            // Remap the dead zone so movement
            // increases continuously from zero.

            const strength =

                (normalizedDistance - C.deadZone) /

                (1 - C.deadZone);

            const length = Math.hypot(dx, dy);

            this.movement.x = dx / length;

            // Screen down corresponds to
            // positive world Z.

            this.movement.z = dy / length;

            this.movement.strength = Math.min(

                1,

                strength

            );

        }

        this.joystickBase.style.setProperty(

            "--joystick-strength",

            String(this.movement.strength)

        );

    }

    releaseJoystick() {

        const pointerId =
            this.joystickPointerId;

        this.joystickPointerId = null;

        this.movement.x = 0;
        this.movement.z = 0;
        this.movement.strength = 0;

        if (this.joystickBase) {

            this.joystickBase.classList.remove(

                "engaged"

            );

            this.joystickBase.style.setProperty(

                "--joystick-strength",

                "0"

            );

            if (pointerId !== null) {

                try {

                    if (

                        this.joystickBase
                            .hasPointerCapture(pointerId)

                    ) {

                        this.joystickBase
                            .releasePointerCapture(pointerId);

                    }

                } catch {

                    // Pointer may already be released.

                }

            }

        }

        if (this.joystickKnob) {

            this.joystickKnob.style.transform =

                "translate(-50%, -50%)";

        }

    }

    // =========================================
    // FIRING CONTROLS
    // =========================================

    bindFireButton() {

        if (!this.fireButton) return;

        this.fireButton.style.touchAction =
            "none";

        this.fireButton.style.userSelect =
            "none";

        this.listen(

            this.fireButton,

            "pointerdown",

            event => this.onFireDown(event),

            { passive: false }

        );

        for (const type of [

            "pointerup",

            "pointercancel",

            "lostpointercapture"

        ]) {

            this.listen(

                this.fireButton,

                type,

                event => this.onFireUp(event)

            );

        }

        // Support keyboard and accessibility
        // activation without duplicating touch shots.

        this.listen(

            this.fireButton,

            "click",

            event => {

                if (

                    this.enabled &&

                    event.detail === 0

                ) {

                    this.fireRequested = true;

                }

            }

        );

        this.listen(

            this.fireButton,

            "contextmenu",

            event => event.preventDefault()

        );

    }

    onFireDown(event) {

        if (!this.enabled) return;

        if (this.firePointerId !== null) {

            return;

        }

        if (

            event.pointerType === "mouse" &&

            event.button !== 0

        ) {

            return;

        }

        event.preventDefault();

        this.firePointerId = event.pointerId;

        this.fireHeld = true;

        this.fireRequested = true;

        this.fireButton.classList.add(

            "engaged"

        );

        try {

            this.fireButton.setPointerCapture(

                event.pointerId

            );

        } catch {

            // Global pointer listeners remain active.

        }

    }

    onFireUp(event) {

        if (

            event.pointerId !==

            this.firePointerId

        ) {

            return;

        }

        this.releaseFire();

    }

    releaseFire() {

        const pointerId = this.firePointerId;

        this.firePointerId = null;

        this.fireHeld = false;

        if (!this.fireButton) return;

        this.fireButton.classList.remove(

            "engaged"

        );

        if (pointerId !== null) {

            try {

                if (

                    this.fireButton
                        .hasPointerCapture(pointerId)

                ) {

                    this.fireButton
                        .releasePointerCapture(pointerId);

                }

            } catch {

                // Pointer may already be released.

            }

        }

    }

    requestFire() {

        if (!this.enabled) return;

        this.fireRequested = true;

    }

    // =========================================
    // UTILITY BUTTONS
    // =========================================

    bindUtilityButtons() {

        this.listen(

            this.powerupButton,

            "click",

            () => {

                if (this.enabled) {

                    this.powerupRequested = true;

                }

            }

        );

        this.listen(

            this.pauseButton,

            "click",

            () => {

                this.onPause?.();

            }

        );

    }

    consumePowerupRequest() {

        const requested =

            this.powerupRequested;

        this.powerupRequested = false;

        return requested;

    }

    // =========================================
    // GLOBAL EVENTS
    // =========================================

    bindGlobalEvents() {

        this.listen(

            window,

            "keydown",

            event => this.onKeyDown(event)

        );

        this.listen(

            window,

            "keyup",

            event => this.onKeyUp(event)

        );

        this.listen(

            window,

            "pointermove",

            event => {

                // Fallback when pointer capture
                // is unavailable.

                if (

                    event.pointerId ===

                    this.joystickPointerId &&

                    this.enabled &&

                    this.joystickBase &&

                    !this.joystickBase
                        .hasPointerCapture(event.pointerId)

                ) {

                    this.onJoystickMove(event);

                }

            },

            { passive: false }

        );

        for (const type of [

            "pointerup",

            "pointercancel"

        ]) {

            this.listen(

                window,

                type,

                event => {

                    this.onJoystickUp(event);

                    this.onFireUp(event);

                }

            );

        }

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

            "pagehide",

            () => this.reset()

        );

    }

    // =========================================
    // KEYBOARD CONTROLS
    // =========================================

    isEditableTarget(target) {

        if (!target) return false;

        return (

            target.isContentEditable ||

            [

                "INPUT",

                "TEXTAREA",

                "SELECT",

                "BUTTON"

            ].includes(target.tagName)

        );

    }

    onKeyDown(event) {

        if (!C.keyboardEnabled) return;

        if (this.isEditableTarget(event.target)) {

            return;

        }

        const code = event.code;

        if (code === "Escape") {

            event.preventDefault();

            if (!event.repeat) {

                this.onPause?.();

            }

            return;

        }

        if (CONFIG.debug.enabled) {

            if (

                code === "KeyR" &&

                !event.repeat

            ) {

                this.onReset?.();

                return;

            }

            if (

                code === "KeyK" &&

                !event.repeat

            ) {

                this.onTestElimination?.();

                return;

            }

            if (

                code === "KeyC" &&

                !event.repeat

            ) {

                this.onCameraToggle?.();

                return;

            }

        }

        if (!this.enabled) return;

        const supportedKeys = [

            "KeyW",

            "KeyA",

            "KeyS",

            "KeyD",

            "ArrowUp",

            "ArrowDown",

            "ArrowLeft",

            "ArrowRight",

            "Space",

            "KeyF",

            "KeyE"

        ];

        if (!supportedKeys.includes(code)) {

            return;

        }

        event.preventDefault();

        this.keys.add(code);

        if (

            (code === "Space" || code === "KeyF") &&

            !event.repeat

        ) {

            this.fireRequested = true;

        }

        if (

            code === "KeyE" &&

            !event.repeat

        ) {

            this.powerupRequested = true;

        }

    }

    onKeyUp(event) {

        this.keys.delete(event.code);

    }

    getKeyboardMovement() {

        let x = 0;
        let z = 0;

        if (

            this.keys.has("KeyA") ||

            this.keys.has("ArrowLeft")

        ) {

            x -= 1;

        }

        if (

            this.keys.has("KeyD") ||

            this.keys.has("ArrowRight")

        ) {

            x += 1;

        }

        if (

            this.keys.has("KeyW") ||

            this.keys.has("ArrowUp")

        ) {

            z -= 1;

        }

        if (

            this.keys.has("KeyS") ||

            this.keys.has("ArrowDown")

        ) {

            z += 1;

        }

        const length = Math.hypot(x, z);

        if (length < 0.0001) {

            return {

                x: 0,

                z: 0,

                strength: 0

            };

        }

        return {

            x: x / length,

            z: z / length,

            strength: 1

        };

    }

    // =========================================
    // INPUT STATE
    // =========================================

    getMovement() {

        if (!this.enabled) {

            return {

                x: 0,

                z: 0,

                strength: 0

            };

        }

        if (this.joystickPointerId !== null) {

            return {

                x: this.movement.x,

                z: this.movement.z,

                strength: this.movement.strength

            };

        }

        return this.getKeyboardMovement();

    }

    isFireHeld() {

        return (

            this.enabled &&

            (

                this.fireHeld ||

                this.keys.has("Space") ||

                this.keys.has("KeyF")

            )

        );

    }

    consumeFireRequest() {

        const requested =

            this.fireRequested;

        this.fireRequested = false;

        return requested;

    }

    // =========================================
    // PHYSICS INTEGRATION
    // =========================================

    applyToPlayer(player, physics) {

        if (!player) return;

        if (

            !this.enabled ||

            !player.alive ||

            player.falling

        ) {

            player.clearInput();

            this.fireRequested = false;

            this.powerupRequested = false;

            return;

        }

        const movement = this.getMovement();

        // Movement is applied before firing so
        // the shot follows the current facing.

        if (movement.strength > 0) {

            player.setInput(

                movement.x,

                movement.z,

                movement.strength

            );

            // Preserve continuous response just
            // above the joystick's physical dead zone.
            // Player.setInput applies its own threshold.

            if (

                movement.strength < C.deadZone

            ) {

                player.input.set(

                    movement.x,

                    movement.z

                );

                player.inputStrength =

                    movement.strength;

                player.setFacing(

                    movement.x,

                    movement.z

                );

            }

        } else {

            player.clearInput();

        }

        const requested =

            this.consumeFireRequest();

        const held =

            this.autoFire &&

            this.isFireHeld();

        if (requested || held) {

            physics.fireForward(player);

        }

    }

    // =========================================
    // PLAYER PREFERENCES
    // =========================================

    setAutoFire(enabled) {

        this.autoFire = Boolean(enabled);

    }

    setJoystickPosition(position) {
        if (position !== "left" && position !== "right") return;
        this.setLeftHanded(position === "right");
    }

    setLeftHanded(enabled) {

        const next = Boolean(enabled);
        if (next !== this.leftHanded) this.reset();
        this.leftHanded = next;
        try {
            localStorage.setItem("ricochet.joystickPosition", next ? "right" : "left");
        } catch { /* Keep the session preference. */ }

        this.controlsContainer?.classList.toggle(

            "left-handed",

            this.leftHanded

        );

    }

    // =========================================
    // CONTROL ENABLE / DISABLE
    // =========================================

    setEnabled(enabled) {

        const next = Boolean(enabled);

        if (next === this.enabled) return;

        this.enabled = next;

        if (!this.enabled) {

            this.reset();

        }

        this.updateButtonStates();

    }

    enable() {

        this.setEnabled(true);

    }

    disable() {

        this.setEnabled(false);

    }

    updateButtonStates() {

        this.joystickBase?.classList.toggle(

            "disabled",

            !this.enabled

        );

        if (this.fireButton) {

            this.fireButton.disabled =

                !this.enabled;

        }

        if (this.powerupButton) {

            this.powerupButton.disabled = true;

        }

    }

    // =========================================
    // AMMUNITION FEEDBACK
    // =========================================

    updateAmmo(player) {

        if (!this.fireButton || !player) {

            return;

        }

        const maximum =

            CONFIG.projectile.maxAmmo;

        const ammo = Math.max(

            0,

            Math.min(maximum, player.ammo)

        );

        const recharge = Math.max(

            0,

            Math.min(

                1,

                player.ammoRecharge /

                CONFIG.projectile.rechargeInterval

            )

        );

        this.fireButton.style.setProperty(

            "--ammo-ratio",

            String(ammo / maximum)

        );

        this.fireButton.style.setProperty(

            "--recharge-progress",

            String(recharge)

        );

        this.fireButton.classList.toggle(

            "empty",

            ammo === 0

        );

        this.fireButton.classList.toggle(

            "cooldown",

            player.fireCooldown > 0

        );

        const segments =

            this.fireButton.querySelectorAll(

                ".ammo-segment"

            );

        segments.forEach((segment, index) => {

            segment.classList.toggle(

                "loaded",

                index < ammo

            );

            segment.classList.toggle(

                "recharging",

                index === ammo &&

                ammo < maximum

            );

        });

        const count =

            this.fireButton.querySelector(

                ".ammo-count"

            );

        if (count) {

            count.textContent = String(ammo);

        }

        // Do not disable the button when empty.
        // Holding fire must resume automatically
        // when ammunition becomes available.

    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            enabled: this.enabled,

            movement: this.getMovement(),

            joystickActive:

                this.joystickPointerId !== null,

            fireActive: this.isFireHeld(),

            autoFire: this.autoFire,

            leftHanded: this.leftHanded,
            joystickPosition: this.leftHanded ? "right" : "left",

            powerupRequested:

                this.powerupRequested

        };

    }

    // =========================================
    // RESET AND CLEANUP
    // =========================================

    reset() {

        this.releaseJoystick();

        this.releaseFire();

        this.keys.clear();

        this.fireRequested = false;

        this.powerupRequested = false;

    }

    dispose() {

        if (this.destroyed) return;

        this.disable();

        this.reset();

        for (const listener of this.listeners) {

            listener.target.removeEventListener(

                listener.type,

                listener.handler,

                listener.options

            );

        }

        this.listeners.length = 0;

        this.destroyed = true;

    }

}

export function createControls(options = {}) {

    return new InputController(options);

}