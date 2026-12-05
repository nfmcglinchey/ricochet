
/*
 * RICOCHET
 * Version 0.0.4 — Physical World
 * Main application controller
 */

import { CONFIG, VERSION } from "./config.js";
import { createScene } from "./scene.js";
import { createTurbine } from "./turbine.js";
import { createPlayers } from "./players.js";
import { createPhysics } from "./physics.js";
import { createCamera } from "./camera.js";
import { createControls } from "./controls.js";
import { createAudio } from "./audio.js";

const $ = id => document.getElementById(id);

const clamp = (value, min, max) =>
    Math.max(min, Math.min(max, value));

const lerp = (a, b, t) => a + (b - a) * t;

const STATES = Object.freeze({
    READY: "ready",
    COUNTDOWN: "countdown",
    PLAYING: "playing",
    ELIMINATION: "elimination",
    PAUSED: "paused",
    ROUND_END: "round-end",
    MATCH_END: "match-end",
    ERROR: "error"
});

class RicochetGame {

    constructor() {
        this.state = STATES.READY;
        this.previousState = STATES.READY;

        this.round = 1;
        this.roundTime = 0;
        this.countdown = CONFIG.match.countdownDuration;
        this.lastCountdown = null;
        this.resultTimer = 0;
        this.eliminationTimer = 0;

        this.aiEnabled = true;
        this.overviewEnabled = false;
        this.eliminationOrder = [];
        this.roundScored = false;

        this.eventTimer = 0;
        this.lastFrameTime = 0;
        this.frameRequest = null;
        this.running = false;
        this.debugVisible = false;

        this.aiStates = new Map();

        this.scene = createScene($("game-viewport"));
        this.arena = createTurbine(this.scene);

        this.players = createPlayers(
            this.scene,
            this.arena
        );

        this.physics = createPhysics(
            this.scene,
            this.arena,
            this.players
        );

        this.camera = createCamera(
            this.scene,
            this.arena,
            this.players
        );

        this.audio = createAudio(
            this.scene,
            this.players
        );

        this.controls = createControls({
            onPause: () => this.togglePause(),
            onReset: () => this.startMatch(),
            onTestElimination: () => this.testElimination(),
            onCameraToggle: () => this.toggleOverview()
        });

        this.initializePreferences();
        this.bindInterface();
        this.returnToMenu();
        this.startLoop();
    }

    // =========================================
    // PERSISTENT PREFERENCES
    // =========================================

    readPreference(key, fallback) {
        try {
            return localStorage.getItem(
                `ricochet.${key}`
            ) ?? fallback;
        } catch {
            return fallback;
        }
    }

    writePreference(key, value) {
        try {
            localStorage.setItem(
                `ricochet.${key}`,
                String(value)
            );
        } catch {
            // Storage may be unavailable.
        }
    }

    initializePreferences() {
        const position = this.readPreference(
            "joystickPosition",
            "right"
        );

        this.setJoystickPosition(position);

        const autoFire = this.readPreference(
            "autoFire",
            "true"
        ) === "true";

        const cinematics = this.readPreference(
            "cinematics",
            "true"
        ) === "true";

        const savedVolume = Number(
            this.readPreference("volume", "65")
        );

        const volume = Number.isFinite(savedVolume)
            ? clamp(savedVolume, 0, 100)
            : 65;

        const muted = this.readPreference(
            "muted",
            "false"
        ) === "true";

        this.controls.setAutoFire(autoFire);
        this.camera.setCinematicsEnabled(cinematics);
        this.audio.setMasterVolume(volume / 100);
        this.audio.setMuted(muted);

        if ($("autofire-toggle")) {
            $("autofire-toggle").checked = autoFire;
        }

        if ($("cinematics-toggle")) {
            $("cinematics-toggle").checked = cinematics;
        }

        if ($("volume-slider")) {
            $("volume-slider").value = volume;
        }

        this.updateMuteButton();
    }

    setJoystickPosition(position) {
        const right = position !== "left";
        const selected = right ? "right" : "left";

        if (
            typeof this.controls.setJoystickPosition ===
            "function"
        ) {
            this.controls.setJoystickPosition(selected);
        } else {
            this.controls.setLeftHanded(right);
        }

        this.writePreference(
            "joystickPosition",
            selected
        );

        if ($("left-handed-toggle")) {
            $("left-handed-toggle").checked = right;
        }

        if ($("joystick-position")) {
            $("joystick-position").value = selected;
        }

        const controls = $("game-controls");

        if (controls) {
            controls.dataset.joystickPosition = selected;
            controls.classList.toggle(
                "left-handed",
                right
            );
        }
    }

    updateMuteButton() {
        const button = $("mute-button");

        if (button) {
            button.textContent =
                this.audio.getState().muted
                    ? "Sound Off"
                    : "Sound On";
        }
    }

    // =========================================
    // INTERFACE EVENTS
    // =========================================

    bindInterface() {
        const bind = (id, event, callback) => {
            $(id)?.addEventListener(event, callback);
        };

        bind("start-button", "click", () => {
            this.startMatch();
        });

        bind("resume-button", "click", () => {
            this.resume();
        });

        bind("restart-button", "click", () => {
            this.startMatch();
        });

        bind("menu-button", "click", () => {
            this.returnToMenu();
        });

        bind("play-again-button", "click", () => {
            this.startMatch();
        });

        bind("match-menu-button", "click", () => {
            this.returnToMenu();
        });

        bind("debug-toggle", "click", () => {
            this.toggleDebug();
        });

        bind("debug-reset-button", "click", () => {
            this.startMatch();
        });

        bind("test-elimination-button", "click", () => {
            this.testElimination();
        });

        bind("camera-toggle-button", "click", () => {
            this.toggleOverview();
        });

        bind("left-handed-toggle", "change", event => {
            this.setJoystickPosition(
                event.target.checked ? "right" : "left"
            );
        });

        bind("joystick-position", "change", event => {
            this.setJoystickPosition(event.target.value);
        });

        bind("autofire-toggle", "change", event => {
            const enabled = event.target.checked;

            this.controls.setAutoFire(enabled);
            this.writePreference("autoFire", enabled);
        });

        bind("cinematics-toggle", "change", event => {
            const enabled = event.target.checked;

            this.camera.setCinematicsEnabled(enabled);
            this.writePreference("cinematics", enabled);
        });

        bind("volume-slider", "input", event => {
            const volume = clamp(
                Number(event.target.value),
                0,
                100
            );

            this.audio.setMasterVolume(volume / 100);
            this.writePreference("volume", volume);
        });

        bind("mute-button", "click", () => {
            this.audio.toggleMute();

            this.writePreference(
                "muted",
                this.audio.getState().muted
            );

            this.updateMuteButton();
        });

        bind("camera-angle-slider", "input", event => {
            const value = Number(event.target.value);

            this.camera.setCombatElevation(
                clamp(value, 30, 89)
            );

            this.setText(
                "camera-angle-value",
                `${value}°`
            );
        });

        bind("camera-zoom-slider", "input", event => {
            this.camera.setCombatViewHeight(
                Number(event.target.value)
            );
        });

        bind("ai-toggle", "change", event => {
            this.aiEnabled = event.target.checked;

            if (!this.aiEnabled) {
                for (const player of this.players.players) {
                    if (!player.human) {
                        player.clearInput();
                    }
                }
            }
        });

        document.addEventListener(
            "visibilitychange",
            () => {
                if (document.hidden) {
                    this.pause();
                    this.controls.reset();
                }

                this.lastFrameTime = 0;
            }
        );
    }

    // =========================================
    // GAME STATE
    // =========================================

    setState(state) {
        this.state = state;
        document.body.dataset.gameState = state;

        const overlays = {
            "start-overlay": STATES.READY,
            "countdown-overlay": STATES.COUNTDOWN,
            "pause-overlay": STATES.PAUSED,
            "round-overlay": STATES.ROUND_END,
            "match-overlay": STATES.MATCH_END,
            "error-overlay": STATES.ERROR
        };

        for (const [id, visibleState] of Object.entries(
            overlays
        )) {
            const element = $(id);

            if (element) {
                element.hidden = state !== visibleState;
            }
        }

        const controlsVisible =
            state === STATES.PLAYING ||
            state === STATES.COUNTDOWN;

        if ($("game-controls")) {
            $("game-controls").hidden = !controlsVisible;
        }

        this.controls.setEnabled(
            state === STATES.PLAYING
        );

        if ($("debug-panel")) {
            $("debug-panel").hidden =
                !this.debugVisible ||
                state === STATES.READY ||
                state === STATES.ERROR;
        }

        if (
            state !== STATES.PLAYING &&
            $("contraction-warning")
        ) {
            $("contraction-warning").hidden = true;
        }

        this.setText(
            "game-status",
            state.toUpperCase()
        );
    }

    // =========================================
    // MATCH MANAGEMENT
    // =========================================

    startMatch() {
        this.round = 1;

        for (const player of this.players.players) {
            player.score = 0;
            player.wins = 0;
        }

        this.audio.setPaused(false);

        Promise.resolve(this.audio.unlock())
            .catch(console.warn);

        this.prepareRound();
    }

    prepareRound() {
        this.physics.reset();
        this.arena.reset();
        this.players.reset(true);
        this.camera.reset();
        this.audio.reset();
        this.controls.reset();

        this.audio.setPaused(false);

        this.roundTime = 0;
        this.countdown = CONFIG.match.countdownDuration;
        this.lastCountdown = null;
        this.resultTimer = 0;
        this.eliminationTimer = 0;

        this.eliminationOrder = [];
        this.roundScored = false;
        this.overviewEnabled = false;
        this.eventTimer = 0;

        this.aiStates.clear();

        for (const player of this.players.players) {
            this.aiStates.set(player.id, {
                decisionTimer: 0,
                fireTimer: 0.5 + Math.random(),
                strafeDirection:
                    Math.random() < 0.5 ? -1 : 1,
                targetId: null,
                moveX: 0,
                moveZ: 0
            });
        }

        this.physics.setEnabled(false);

        this.setText("event-message", "");

        this.setText(
            "countdown-number",
            Math.ceil(this.countdown)
        );

        this.setState(STATES.COUNTDOWN);
        this.updateHUD();
    }

    beginRound() {
        this.roundTime = 0;

        this.physics.setEnabled(true);
        this.setState(STATES.PLAYING);

        this.audio.startAmbience();

        this.showEvent("COMBAT STARTED", 1.2);
    }

    returnToMenu() {
        this.physics.reset();
        this.arena.reset();
        this.players.reset(false);
        this.camera.reset();
        this.controls.reset();
        this.audio.reset();

        this.audio.setPaused(false);
        this.physics.setEnabled(false);

        this.round = 1;
        this.roundTime = 0;
        this.roundScored = false;
        this.eliminationOrder = [];
        this.overviewEnabled = false;
        this.eventTimer = 0;

        this.setText("event-message", "");

        this.setState(STATES.READY);
        this.updateHUD();
    }

    // =========================================
    // PAUSE MANAGEMENT
    // =========================================

    pause() {
        const pausable = [
            STATES.COUNTDOWN,
            STATES.PLAYING,
            STATES.ELIMINATION,
            STATES.ROUND_END
        ];

        if (!pausable.includes(this.state)) {
            return;
        }

        this.previousState = this.state;

        this.controls.reset();
        this.physics.setEnabled(false);
        this.audio.setPaused(true);

        this.setState(STATES.PAUSED);
    }

    resume() {
        if (this.state !== STATES.PAUSED) {
            return;
        }

        const state = this.previousState;

        this.controls.reset();
        this.audio.setPaused(false);

        this.physics.setEnabled(
            state === STATES.PLAYING ||
            state === STATES.ELIMINATION
        );

        this.setState(state);
        this.lastFrameTime = 0;
    }

    togglePause() {
        if (this.state === STATES.PAUSED) {
            this.resume();
        } else {
            this.pause();
        }
    }

    // =========================================
    // ARENA CONTRACTION
    // =========================================

    updateContraction() {
        const config = CONFIG.contraction;

        if (!config.enabled) {
            return;
        }

        const time = this.roundTime;

        let scale = config.initialScale;

        if (time >= config.collapseTime) {
            scale = 0;

        } else if (time >= config.finalPhaseTime) {
            const progress = clamp(
                (time - config.finalPhaseTime) /
                (
                    config.collapseTime -
                    config.finalPhaseTime
                ),
                0,
                1
            );

            scale = lerp(
                config.finalPhaseScale,
                0,
                progress
            );

        } else if (time >= config.accelerationTime) {
            const progress = clamp(
                (time - config.accelerationTime) /
                (
                    config.finalPhaseTime -
                    config.accelerationTime
                ),
                0,
                1
            );

            scale = lerp(
                config.intermediateScale,
                config.finalPhaseScale,
                progress
            );

        } else if (time >= config.startTime) {
            const progress = clamp(
                (time - config.startTime) /
                (
                    config.accelerationTime -
                    config.startTime
                ),
                0,
                1
            );

            scale = lerp(
                config.initialScale,
                config.intermediateScale,
                progress
            );
        }

        let centerX = 0;
        let centerZ = 0;

        if (config.shiftingCenter) {
            const shift =
                (1 - scale) *
                config.maximumCenterShift;

            centerX = Math.sin(time * 0.12) * shift;
            centerZ = Math.cos(time * 0.09) * shift;
        }

        this.arena.setScale(
            scale,
            centerX,
            centerZ
        );

        const warning =
            time >= config.startTime -
                config.warningDuration;

        this.arena.setWarning(warning);

        const element = $("contraction-warning");

        if (element) {
            element.hidden = !warning;

            if (time >= config.finalPhaseTime) {
                element.textContent =
                    "CRITICAL — PLATFORM COLLAPSING";

            } else if (time >= config.startTime) {
                element.textContent =
                    "ARENA CONTRACTING";

            } else {
                element.textContent =
                    "CONTRACTION IMMINENT";
            }
        }
    }

    // =========================================
    // AI TARGET SELECTION
    // =========================================

    findNearestOpponent(player) {
        let nearest = null;
        let nearestDistance = Infinity;

        for (const opponent of this.players.players) {
            if (
                opponent.id === player.id ||
                !opponent.alive
            ) {
                continue;
            }

            const distance = Math.hypot(
                opponent.position.x - player.position.x,
                opponent.position.z - player.position.z
            );

            if (distance < nearestDistance) {
                nearest = opponent;
                nearestDistance = distance;
            }
        }

        return {
            player: nearest,
            distance: nearestDistance
        };
    }

    isMovementSafe(player, x, z, distance = 1.6) {
        return this.arena.isSafePosition(
            player.position.x + x * distance,
            player.position.z + z * distance,
            player.radius
        );
    }

    chooseSafeDirection(player, x, z) {
        const magnitude = Math.hypot(x, z);

        if (magnitude < 0.001) {
            return { x: 0, z: 0 };
        }

        const angle = Math.atan2(z, x);

        const offsets = [
            0,
            Math.PI / 6,
            -Math.PI / 6,
            Math.PI / 3,
            -Math.PI / 3,
            Math.PI / 2,
            -Math.PI / 2,
            Math.PI
        ];

        for (const offset of offsets) {
            const directionX =
                Math.cos(angle + offset);

            const directionZ =
                Math.sin(angle + offset);

            if (
                this.isMovementSafe(
                    player,
                    directionX,
                    directionZ
                )
            ) {
                return {
                    x: directionX,
                    z: directionZ
                };
            }
        }

        return { x: 0, z: 0 };
    }

    // =========================================
    // AI LINE OF SIGHT
    // =========================================

    hasClearShot(player, target) {
        const dx =
            target.position.x - player.position.x;

        const dz =
            target.position.z - player.position.z;

        const distance = Math.hypot(dx, dz);

        if (distance < 0.001) {
            return false;
        }

        const steps = Math.max(
            2,
            Math.ceil(distance / 0.5)
        );

        const barriers = this.arena.getBarriers();

        for (let i = 1; i < steps; i++) {
            const t = i / steps;

            const x = player.position.x + dx * t;
            const z = player.position.z + dz * t;

            if (!this.arena.isOnPlatform(x, z)) {
                return false;
            }

            for (const barrier of barriers) {
                const bx = barrier.x2 - barrier.x1;
                const bz = barrier.z2 - barrier.z1;

                const lengthSquared = bx * bx + bz * bz;

                const projection = lengthSquared > 0
                    ? clamp(
                        (
                            (x - barrier.x1) * bx +
                            (z - barrier.z1) * bz
                        ) / lengthSquared,
                        0,
                        1
                    )
                    : 0;

                const closestX =
                    barrier.x1 + bx * projection;

                const closestZ =
                    barrier.z1 + bz * projection;

                const clearance =
                    barrier.thickness / 2 +
                    CONFIG.projectile.radius;

                if (
                    Math.hypot(
                        x - closestX,
                        z - closestZ
                    ) < clearance
                ) {
                    return false;
                }
            }
        }

        return true;
    }

    // =========================================
    // AI MOVEMENT AND COMBAT
    // =========================================

    updateAI(dt) {
        for (const player of this.players.players) {
            if (player.human || !player.alive) {
                continue;
            }

            if (!this.aiEnabled) {
                player.clearInput();
                continue;
            }

            const ai = this.aiStates.get(player.id);

            if (!ai) {
                continue;
            }

            ai.decisionTimer -= dt;
            ai.fireTimer -= dt;

            const nearest =
                this.findNearestOpponent(player);

            const target = nearest.player;

            if (!target) {
                player.clearInput();
                continue;
            }

            const dx =
                target.position.x - player.position.x;

            const dz =
                target.position.z - player.position.z;

            const distance = Math.max(
                0.001,
                nearest.distance
            );

            const nx = dx / distance;
            const nz = dz / distance;

            if (ai.decisionTimer <= 0) {
                ai.decisionTimer =
                    0.18 + Math.random() * 0.25;

                if (Math.random() < 0.12) {
                    ai.strafeDirection *= -1;
                }

                let moveX;
                let moveZ;

                if (distance > 9) {
                    moveX = nx;
                    moveZ = nz;

                } else if (distance < 3) {
                    moveX = -nx;
                    moveZ = -nz;

                } else {
                    moveX =
                        -nz * ai.strafeDirection +
                        nx * 0.2;

                    moveZ =
                        nx * ai.strafeDirection +
                        nz * 0.2;
                }

                const safe = this.chooseSafeDirection(
                    player,
                    moveX,
                    moveZ
                );

                ai.moveX = safe.x;
                ai.moveZ = safe.z;
                ai.targetId = target.id;
            }

            const strength =
                distance > 9 ? 0.9 : 0.65;

            player.setInput(
                ai.moveX,
                ai.moveZ,
                strength
            );

            if (
                ai.fireTimer <= 0 &&
                player.ammo > 0 &&
                player.fireCooldown <= 0 &&
                distance < 22
            ) {
                ai.fireTimer = 0.12;

                if (!this.hasClearShot(player, target)) {
                    continue;
                }

                const travelTime =
                    distance / CONFIG.projectile.speed;

                const aimX =
                    dx +
                    target.velocity.x *
                    travelTime * 0.65;

                const aimZ =
                    dz +
                    target.velocity.z *
                    travelTime * 0.65;

                const error =
                    (Math.random() - 0.5) * 0.16;

                const angle =
                    Math.atan2(aimZ, aimX) + error;

                this.physics.fire(player, {
                    x: Math.cos(angle),
                    z: Math.sin(angle)
                });

                ai.fireTimer =
                    0.4 + Math.random() * 0.65;
            }
        }
    }

    // =========================================
    // PHYSICS EVENTS
    // =========================================

    processEvents() {
        const events = this.physics.drainEvents();

        if (events.length === 0) {
            return;
        }

        this.camera.handleEvents(events);
        this.audio.handleEvents(events);

        for (const event of events) {
            switch (event.type) {

                case "elimination":
                    this.handleElimination(event);
                    break;

                case "bankShot":
                    if (event.playerId === 0) {
                        this.showEvent("BANK SHOT", 1.5);
                    }
                    break;

                case "doubleRicochet":
                    if (event.playerId === 0) {
                        this.showEvent(
                            "DOUBLE RICOCHET",
                            1.8
                        );
                    }
                    break;

                case "projectileHit":
                    if (event.attackerId === 0) {
                        this.showEvent("DIRECT HIT", 0.7);
                    }
                    break;
            }
        }
    }

    handleElimination(event) {
        if (
            !this.eliminationOrder.includes(
                event.playerId
            )
        ) {
            this.eliminationOrder.push(event.playerId);
        }

        const player = this.players.getPlayer(
            event.playerId
        );

        if (player) {
            this.showEvent(
                `${player.name} ELIMINATED`,
                1.5
            );
        }

        if (
            event.remainingPlayers <= 1 &&
            this.state === STATES.PLAYING
        ) {
            this.beginEliminationSequence();
        }
    }

    beginEliminationSequence() {
        this.eliminationTimer = 0;

        this.controls.reset();

        for (const player of this.players.players) {
            player.clearInput();
        }

        this.physics.clearProjectiles();

        this.setState(STATES.ELIMINATION);
    }

    // =========================================
    // ROUND SCORING
    // =========================================

    calculateRoundStandings() {
        const survivors = this.players.getSurvivors();

        const ranked = [
            ...survivors,
            ...this.eliminationOrder
                .slice()
                .reverse()
                .map(id => this.players.getPlayer(id))
                .filter(Boolean)
        ];

        for (const player of this.players.players) {
            if (!ranked.includes(player)) {
                ranked.push(player);
            }
        }

        return ranked;
    }

    finishRound() {
        if (this.roundScored) {
            return;
        }

        this.roundScored = true;

        this.physics.setEnabled(false);
        this.controls.reset();

        const survivors = this.players.getSurvivors();

        const winner =
            survivors.length === 1
                ? survivors[0]
                : null;

        const standings =
            this.calculateRoundStandings();

        standings.forEach((player, index) => {
            player.placement = index + 1;

            player.score +=
                CONFIG.match.pointsByPlacement[index] ?? 0;
        });

        if (winner) {
            winner.wins += 1;
        }

        const humanWon = winner?.human === true;

        if (humanWon) {
            this.audio.playRoundWin();
        } else {
            this.audio.playRoundLoss();
        }

        this.camera.returnToCombat();

        this.setText(
            "round-result-title",
            !winner
                ? "ROUND DRAW"
                : humanWon
                    ? "ROUND WON"
                    : `${winner.name} WINS`
        );

        this.setText(
            "round-result-subtitle",
            `ROUND ${this.round} OF ${CONFIG.match.rounds}`
        );

        this.renderStandings(
            "round-standings",
            standings
        );

        this.resultTimer = 4;

        this.setState(STATES.ROUND_END);
        this.updateHUD();
    }

    // =========================================
    // MATCH RESULTS
    // =========================================

    finishMatch() {
        const standings = [...this.players.players]
            .sort((a, b) =>
                b.score - a.score ||
                b.wins - a.wins
            );

        const winner = standings[0];

        const tied = standings.filter(player =>
            player.score === winner.score &&
            player.wins === winner.wins
        );

        this.setText(
            "match-result-title",
            tied.length > 1
                ? "MATCH DRAW"
                : winner.human
                    ? "VICTORY"
                    : `${winner.name} WINS`
        );

        this.setText(
            "match-result-subtitle",
            `${CONFIG.match.rounds} ROUNDS COMPLETE`
        );

        this.renderStandings(
            "match-standings",
            standings
        );

        this.physics.setEnabled(false);
        this.audio.stopAmbience();

        this.setState(STATES.MATCH_END);
    }

    renderStandings(id, standings) {
        const container = $(id);

        if (!container) {
            return;
        }

        container.replaceChildren();

        standings.forEach((player, index) => {
            const row = document.createElement("div");

            row.className =
                "standing-row" +
                (player.human ? " human" : "");

            const color = `#${Number(player.color)
                .toString(16)
                .padStart(6, "0")}`;

            row.style.setProperty(
                "--player-color",
                color
            );

            const fields = [
                ["standing-rank", `#${index + 1}`],
                ["standing-name", player.name],
                ["standing-wins", `${player.wins} W`],
                ["standing-points", `${player.score} PTS`]
            ];

            for (const [className, text] of fields) {
                const span =
                    document.createElement("span");

                span.className = className;
                span.textContent = text;

                row.appendChild(span);
            }

            container.appendChild(row);
        });
    }

    // =========================================
    // HUD
    // =========================================

    setText(id, value) {
        const element = $(id);

        if (element) {
            const text = String(value);

            if (element.textContent !== text) {
                element.textContent = text;
            }
        }
    }

    showEvent(message, duration = 1.5) {
        this.setText("event-message", message);
        this.eventTimer = duration;
    }

    updateHUD() {
        const human = this.players.getHuman();

        this.setText(
            "round-label",
            `${this.round} / ${CONFIG.match.rounds}`
        );

        this.setText(
            "survivor-count",
            `${this.players.getSurvivors().length} / ` +
            `${CONFIG.match.playerCount}`
        );

        this.setText(
            "match-time",
            this.roundTime.toFixed(1)
        );

        this.setText("version-label", VERSION);

        for (const player of this.players.players) {
            const indicator = $(
                `player-indicator-${player.id}`
            );

            if (!indicator) {
                continue;
            }

            indicator.classList.toggle(
                "eliminated",
                !player.alive
            );

            indicator.classList.toggle(
                "falling",
                player.falling
            );

            const score = indicator.querySelector(
                ".indicator-score"
            );

            if (score) {
                score.textContent = player.score;
            }
        }

        if (human) {
            this.setText(
                "instability-value",
                `${Math.round(human.instability)}%`
            );

            const fill = $("instability-fill");

            if (fill) {
                fill.style.width = `${clamp(
                    human.instability /
                    CONFIG.instability.maximumValue * 100,
                    0,
                    100
                )}%`;
            }

            this.setText("player-score", human.score);

            this.controls.updateAmmo(human);

            this.setText("ammo-count", human.ammo);

            this.setText(
                "ammo-max",
                CONFIG.projectile.maxAmmo
            );

            for (
                let i = 0;
                i < CONFIG.projectile.maxAmmo;
                i++
            ) {
                const segment = $(`ammo-segment-${i}`);

                if (!segment) {
                    continue;
                }

                segment.classList.toggle(
                    "loaded",
                    i < human.ammo
                );

                segment.classList.toggle(
                    "recharging",
                    i === human.ammo &&
                    human.ammo <
                        CONFIG.projectile.maxAmmo
                );
            }
        }

        const performance =
            this.scene.getPerformance();

        this.setText(
            "fps-value",
            Math.round(performance.fps)
        );

        if (this.debugVisible) {
            this.updateDiagnostics(performance);
        }
    }

    // =========================================
    // DEVELOPER DIAGNOSTICS
    // =========================================

    updateDiagnostics(performance) {
        const human = this.players.getHuman();
        const camera = this.camera.getState();
        const audio = this.audio.getState();

        this.setText(
            "debug-fps",
            performance.fps.toFixed(1)
        );

        this.setText(
            "debug-state",
            this.state
        );

        this.setText(
            "debug-speed",
            `${human.getSpeed().toFixed(2)} m/s`
        );

        this.setText(
            "debug-position",
            [
                human.position.x,
                human.position.y,
                human.position.z
            ].map(value => value.toFixed(1)).join(", ")
        );

        this.setText(
            "debug-projectiles",
            this.physics.projectiles.length
        );

        this.setText(
            "debug-gravity",
            `${CONFIG.falling.gravity} m/s²`
        );

        this.setText(
            "debug-arena-scale",
            this.arena.scale.toFixed(3)
        );

        this.setText(
            "arena-size",
            `${Math.round(this.arena.scale * 100)}%`
        );

        this.setText(
            "debug-audio",
            audio.initialized
                ? audio.muted
                    ? "Muted"
                    : audio.contextState || "Ready"
                : "Locked"
        );

        this.setText(
            "debug-camera",
            camera.mode
        );
    }

    toggleDebug() {
        this.debugVisible = !this.debugVisible;

        if ($("debug-panel")) {
            $("debug-panel").hidden =
                !this.debugVisible;
        }
    }

    toggleOverview() {
        if (this.state !== STATES.PLAYING) {
            return;
        }

        this.overviewEnabled =
            !this.overviewEnabled;

        if (this.overviewEnabled) {
            this.camera.showOverview();
        } else {
            this.camera.returnToCombat();
        }
    }

    testElimination() {
        if (this.state !== STATES.PLAYING) {
            return;
        }

        const player = this.players.getHuman();

        if (!player?.alive) {
            return;
        }

        player.clearInput();
        player.driveVelocity.set(0, 0, 0);

        const dx =
            player.position.x - this.arena.center.x;

        const dz =
            player.position.z - this.arena.center.y;

        const magnitude = Math.hypot(dx, dz);

        const nx = magnitude > 0.001
            ? dx / magnitude
            : 1;

        const nz = magnitude > 0.001
            ? dz / magnitude
            : 0;

        player.velocity.set(
            nx * 7,
            0,
            nz * 7
        );

        player.externalVelocity.copy(
            player.velocity
        );

        this.physics.eliminatePlayer(
            player,
            "debug",
            null
        );

        this.processEvents();
    }

    // =========================================
    // COUNTDOWN
    // =========================================

    updateCountdown(dt) {
        this.countdown -= dt;

        const number = Math.max(
            0,
            Math.ceil(this.countdown)
        );

        if (number !== this.lastCountdown) {
            this.lastCountdown = number;

            this.setText(
                "countdown-number",
                number > 0 ? number : "GO"
            );

            this.audio.playCountdown(number);
        }

        if (this.countdown <= 0) {
            this.beginRound();
        }
    }

    // =========================================
    // ACTIVE GAMEPLAY
    // =========================================

    updatePlaying(dt) {
        const human = this.players.getHuman();

        this.physics.update(dt, step => {
            if (this.state !== STATES.PLAYING) {
                return;
            }

            if (this.players.getSurvivors().length <= 1) {
                return;
            }

            this.roundTime += step;

            this.updateContraction();

            if (human?.alive) {
                this.controls.applyToPlayer(
                    human,
                    this.physics
                );
            }

            this.updateAI(step);
        });

        // Physics owns arena.update().
        // Never update the rotor twice per frame.

        this.processEvents();

        if (
            this.state === STATES.PLAYING &&
            this.players.getSurvivors().length <= 1
        ) {
            this.beginEliminationSequence();
        }
    }

    // =========================================
    // FINAL ELIMINATION SEQUENCE
    // =========================================

    updateElimination(dt) {
        this.eliminationTimer += dt;

        this.physics.update(dt);
        this.processEvents();

        const falling =
            this.players.getFallingPlayers();

        const complete =
            this.camera.isSequenceComplete();

        const cameraFinished =
            complete ||
            !this.camera.isCinematicActive();

        const minimumHold =
            CONFIG.falling.finalEliminationHold;

        if (
            falling.length === 0 &&
            this.eliminationTimer >= minimumHold &&
            (
                cameraFinished ||
                this.eliminationTimer >= 8
            )
        ) {
            this.finishRound();
        }
    }

    // =========================================
    // BETWEEN ROUNDS
    // =========================================

    updateRoundResults(dt) {
        this.resultTimer -= dt;

        const seconds = Math.max(
            0,
            Math.ceil(this.resultTimer)
        );

        this.setText(
            "next-round-countdown",
            this.round >= CONFIG.match.rounds
                ? `FINAL RESULTS IN ${seconds}`
                : `NEXT ROUND IN ${seconds}`
        );

        if (this.resultTimer <= 0) {
            if (this.round >= CONFIG.match.rounds) {
                this.finishMatch();
            } else {
                this.round += 1;
                this.prepareRound();
            }
        }
    }

    // =========================================
    // APPLICATION LOOP
    // =========================================

    startLoop() {
        if (this.running) {
            return;
        }

        this.running = true;

        const frame = timestamp => {
            if (!this.running) {
                return;
            }

            try {
                const dt = this.lastFrameTime > 0
                    ? clamp(
                        (timestamp - this.lastFrameTime) /
                        1000,
                        0,
                        CONFIG.simulation.maxFrameDelta
                    )
                    : 1 / 60;

                this.lastFrameTime = timestamp;

                this.update(dt);

                this.frameRequest =
                    requestAnimationFrame(frame);

            } catch (error) {
                this.handleError(error);
            }
        };

        this.frameRequest =
            requestAnimationFrame(frame);
    }

    update(dt) {
        switch (this.state) {

            case STATES.READY:
                this.arena.update(dt);
                break;

            case STATES.COUNTDOWN:
                this.updateCountdown(dt);
                break;

            case STATES.PLAYING:
                this.updatePlaying(dt);
                break;

            case STATES.ELIMINATION:
                this.updateElimination(dt);
                break;

            case STATES.ROUND_END:
                this.updateRoundResults(dt);
                break;
        }

        if (this.state !== STATES.PAUSED) {
            this.players.updateVisuals(dt);
            this.camera.update(dt);
            this.audio.update(dt);

            if (this.eventTimer > 0) {
                this.eventTimer -= dt;

                if (this.eventTimer <= 0) {
                    this.setText("event-message", "");
                }
            }
        }

        this.scene.render(dt);
        this.updateHUD();
    }

    // =========================================
    // ERROR HANDLING
    // =========================================

    handleError(error) {
        console.error(
            "Ricochet runtime error:",
            error
        );

        this.running = false;

        if (this.frameRequest !== null) {
            cancelAnimationFrame(
                this.frameRequest
            );
        }

        this.physics.setEnabled(false);
        this.controls.disable();
        this.audio.setPaused(true);

        this.setState(STATES.ERROR);

        this.setText(
            "error-message",
            error.stack ||
            error.message ||
            String(error)
        );
    }

    // =========================================
    // CLEANUP
    // =========================================

    dispose() {
        this.running = false;

        if (this.frameRequest !== null) {
            cancelAnimationFrame(
                this.frameRequest
            );
        }

        this.controls.dispose();
        this.audio.dispose();
        this.camera.dispose();
        this.physics.dispose();
        this.players.dispose();
        this.arena.dispose();
        this.scene.dispose();
    }
}

// =============================================
// APPLICATION INITIALIZATION
// =============================================

function initialize() {
    try {
        window.ricochet = new RicochetGame();

        console.info(
            `RICOCHET ${VERSION} initialized`
        );

        console.info(
            "Physical World — Turbine prototype"
        );

    } catch (error) {
        console.error(
            "Ricochet initialization failed:",
            error
        );

        document.body.dataset.gameState = "error";

        const overlay = $("error-overlay");
        const message = $("error-message");

        if (overlay) {
            overlay.hidden = false;
        }

        if (message) {
            message.textContent =
                error.stack ||
                error.message ||
                String(error);
        }
    }
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initialize,
        { once: true }
    );
} else {
    initialize();
}
