
/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * Combat camera, cinematic tracking,
 * elimination sequences and impact feedback.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const C = CONFIG.camera;
const W = CONFIG.world;
const F = CONFIG.falling;

export const CAMERA_MODES = Object.freeze({

    COMBAT: "combat",

    ELIMINATION: "elimination",

    IMPACT: "impact",

    RETURNING: "returning",

    OVERVIEW: "overview"

});

// =============================================
// CAMERA CONTROLLER
// =============================================

export class CameraController {

    constructor(sceneManager, arena, playerManager) {

        this.sceneManager = sceneManager;

        this.arena = arena;

        this.playerManager = playerManager;

        this.camera = sceneManager.camera;

        this.mode = CAMERA_MODES.COMBAT;

        this.followedPlayer = null;

        this.modeTime = 0;

        this.elapsed = 0;

        this.combatElevation = C.combatElevation;

        this.combatDistance = C.combatDistance;

        this.combatViewHeight = C.combatViewHeight;

        this.currentElevation = this.combatElevation;

        this.currentDistance = this.combatDistance;

        this.currentViewHeight = this.combatViewHeight;

        this.targetElevation = this.combatElevation;

        this.targetDistance = this.combatDistance;

        this.targetViewHeight = this.combatViewHeight;

        this.currentTarget = new THREE.Vector3(

            0,

            W.platformElevation,

            0

        );

        this.desiredTarget =

            this.currentTarget.clone();

        this.cameraPosition =

            new THREE.Vector3();

        this.impactPosition =

            new THREE.Vector3();

        this.shakeOffset =

            new THREE.Vector3();

        this.shakeStrength = 0;

        this.shakeRemaining = 0;

        this.shakeDuration = 0;

        this.reducedMotion = false;

        this.cinematicsEnabled = true;

        this.screenShakeEnabled =

            C.screenShakeEnabled;

        this.finalEliminationSequence = false;

        this.sequenceComplete = true;

        this.updateCamera(0);

    }

    // =========================================
    // CAMERA SETTINGS
    // =========================================

    setReducedMotion(enabled) {

        this.reducedMotion = Boolean(enabled);

        if (this.reducedMotion) {

            this.shakeStrength = 0;

            this.shakeRemaining = 0;

            this.shakeOffset.set(0, 0, 0);

        }

    }

    setCinematicsEnabled(enabled) {

        this.cinematicsEnabled = Boolean(enabled);

        if (!this.cinematicsEnabled) {

            this.returnToCombat();

        }

    }

    setScreenShakeEnabled(enabled) {

        this.screenShakeEnabled = Boolean(enabled);

        if (!this.screenShakeEnabled) {

            this.shakeRemaining = 0;

            this.shakeOffset.set(0, 0, 0);

        }

    }

    setCombatElevation(degrees) {

        if (!Number.isFinite(degrees)) return;

        this.combatElevation =

            THREE.MathUtils.clamp(

                degrees,

                35,

                85

            );

    }

    setCombatDistance(distance) {

        if (!Number.isFinite(distance)) return;

        this.combatDistance =

            THREE.MathUtils.clamp(

                distance,

                25,

                120

            );

    }

    setCombatViewHeight(height) {

        if (!Number.isFinite(height)) return;

        this.combatViewHeight =

            THREE.MathUtils.clamp(

                height,

                35,

                100

            );

    }

    // =========================================
    // CAMERA MODES
    // =========================================

    setMode(mode) {

        if (this.mode === mode) return;

        this.mode = mode;

        this.modeTime = 0;

    }

    returnToCombat() {

        this.followedPlayer = null;

        this.finalEliminationSequence = false;

        this.sequenceComplete = true;

        this.setMode(

            CAMERA_MODES.RETURNING

        );

    }

    showOverview() {

        this.followedPlayer = null;

        this.finalEliminationSequence = false;

        this.sequenceComplete = true;

        this.setMode(

            CAMERA_MODES.OVERVIEW

        );

    }

    // =========================================
    // ELIMINATION CAMERA
    // =========================================

    followElimination(

        player,

        finalElimination = false

    ) {

        if (!player || !player.falling) {

            return false;

        }

        if (

            !this.cinematicsEnabled ||

            this.reducedMotion

        ) {

            return false;

        }

        // Never interrupt active human combat
        // to follow an unrelated opponent.

        const human =

            this.playerManager.getHuman();

        if (

            !finalElimination &&

            human?.alive

        ) {

            return false;

        }

        this.followedPlayer = player;

        this.finalEliminationSequence =

            finalElimination;

        this.sequenceComplete = false;

        this.setMode(

            CAMERA_MODES.ELIMINATION

        );

        return true;

    }

    beginImpactSequence(position) {

        this.impactPosition.set(

            position.x,

            position.y,

            position.z

        );

        this.setMode(

            CAMERA_MODES.IMPACT

        );

        this.addShake(0.08, 0.18);

    }

    isCinematicActive() {

        return (

            this.mode ===

                CAMERA_MODES.ELIMINATION ||

            this.mode ===

                CAMERA_MODES.IMPACT

        );

    }

    isSequenceComplete() {

        return this.sequenceComplete;

    }

    // =========================================
    // PHYSICS EVENT INTEGRATION
    // =========================================

    handleEvents(events = []) {

        for (const event of events) {

            this.handleEvent(event);

        }

    }

    handleEvent(event) {

        if (!event || !event.type) return;

        switch (event.type) {

            case "elimination": {

                const player =

                    this.playerManager.getPlayer(

                        event.playerId

                    );

                if (!player) break;

                const finalElimination =

                    event.remainingPlayers <= 1;

                if (

                    finalElimination &&

                    C.followFinalElimination

                ) {

                    this.followElimination(

                        player,

                        true

                    );

                } else if (

                    C.followIndividualEliminations ||

                    player.human

                ) {

                    this.followElimination(

                        player,

                        false

                    );

                }

                break;

            }

            case "fallImpact": {

                if (

                    this.followedPlayer?.id ===

                    event.playerId

                ) {

                    this.beginImpactSequence({

                        x: event.x,

                        y: event.y,

                        z: event.z

                    });

                }

                break;

            }

            case "projectileHit": {

                const human =

                    this.playerManager.getHuman();

                if (event.playerId === human?.id) {

                    const strength =

                        THREE.MathUtils.clamp(

                            (event.strength || 0) /

                                1500,

                            0.025,

                            0.09

                        );

                    this.addShake(

                        strength,

                        0.12

                    );

                }

                break;

            }

            case "collision": {

                const human =

                    this.playerManager.getHuman();

                if (

                    event.playerA === human?.id ||

                    event.playerB === human?.id

                ) {

                    const strength =

                        THREE.MathUtils.clamp(

                            (event.strength || 0) /

                                4000,

                            0.015,

                            0.08

                        );

                    this.addShake(

                        strength,

                        0.10

                    );

                }

                break;

            }

            case "wallImpact": {

                const human =

                    this.playerManager.getHuman();

                if (event.playerId === human?.id) {

                    this.addShake(

                        0.025,

                        0.08

                    );

                }

                break;

            }

            case "doubleRicochet": {

                this.addShake(

                    0.035,

                    0.10

                );

                break;

            }

        }

    }

    // =========================================
    // COMBAT FRAMING
    // =========================================

    updateCombatTarget() {

        const centerX =

            this.arena.center.x;

        const centerZ =

            this.arena.center.y;

        // Keep the camera centered on the arena.
        // Do not chase individual players during
        // active combat.

        this.desiredTarget.set(

            centerX,

            W.platformElevation,

            centerZ

        );

        this.targetElevation =

            this.combatElevation;

        this.targetDistance =

            this.combatDistance;

        // Modest zoom during contraction.
        // Avoid excessive zoom that could
        // disorient the player.

        const scale =

            THREE.MathUtils.clamp(

                this.arena.scale,

                0,

                1

            );

        const zoomFactor =

            0.82 + scale * 0.18;

        this.targetViewHeight =

            this.combatViewHeight *

            zoomFactor;

    }

    // =========================================
    // CINEMATIC FALL TRACKING
    // =========================================

    updateEliminationTarget() {

        const player = this.followedPlayer;

        if (!player) {

            this.returnToCombat();

            return;

        }

        if (player.impacted) {

            this.beginImpactSequence(

                player.position

            );

            return;

        }

        // Follow the actual falling sphere.
        // No independent animation clock or
        // modification of gravitational speed.

        const height =

            player.position.y;

        const fallDistance = Math.max(

            0,

            player.fallStartHeight - height

        );

        const fallProgress =

            THREE.MathUtils.clamp(

                fallDistance /

                    W.platformElevation,

                0,

                1

            );

        // Lead the sphere slightly in its
        // direction of travel.

        const leadTime = 0.10;

        const leadX =

            THREE.MathUtils.clamp(

                player.velocity.x * leadTime,

                -2,

                2

            );

        const leadZ =

            THREE.MathUtils.clamp(

                player.velocity.z * leadTime,

                -2,

                2

            );

        this.desiredTarget.set(

            player.position.x + leadX,

            Math.max(

                F.impactElevation + 1,

                height - 1.5

            ),

            player.position.z + leadZ

        );

        // Lower the viewing angle progressively
        // to reveal the structure beneath the arena.

        this.targetElevation =

            THREE.MathUtils.lerp(

                C.cinematicElevation,

                25,

                fallProgress

            );

        this.targetDistance =

            C.cinematicDistance;

        // Keep enough surrounding architecture
        // visible to communicate height and speed.

        this.targetViewHeight =

            C.cinematicViewHeight +

            fallProgress * 4;

    }

    // =========================================
    // IMPACT FRAMING
    // =========================================

    updateImpactTarget() {

        this.desiredTarget.copy(

            this.impactPosition

        );

        this.desiredTarget.y += 1;

        this.targetElevation = 28;

        this.targetDistance =

            C.cinematicDistance;

        this.targetViewHeight =

            C.cinematicViewHeight;

        if (

            this.modeTime >=

            F.finalEliminationHold

        ) {

            this.sequenceComplete = true;

            this.returnToCombat();

        }

    }

    // =========================================
    // OVERVIEW CAMERA
    // =========================================

    updateOverviewTarget() {

        this.desiredTarget.set(

            0,

            W.platformElevation - 2,

            0

        );

        this.targetElevation = 48;

        this.targetDistance =

            this.combatDistance + 15;

        this.targetViewHeight =

            this.combatViewHeight * 1.25;

    }

    // =========================================
    // SCREEN SHAKE
    // =========================================

    addShake(strength = 0.05, duration = 0.12) {

        if (

            !this.screenShakeEnabled ||

            this.reducedMotion

        ) {

            return;

        }

        this.shakeStrength = Math.min(

            C.maximumShake,

            Math.max(

                this.shakeStrength,

                strength

            )

        );

        this.shakeDuration = Math.max(

            this.shakeRemaining,

            duration

        );

        this.shakeRemaining =

            this.shakeDuration;

    }

    updateShake(dt) {

        if (

            this.shakeRemaining <= 0 ||

            this.reducedMotion

        ) {

            this.shakeOffset.set(0, 0, 0);

            this.shakeStrength = 0;

            return;

        }

        this.shakeRemaining = Math.max(

            0,

            this.shakeRemaining - dt

        );

        const decay =

            this.shakeRemaining /

            Math.max(

                0.001,

                this.shakeDuration

            );

        const amplitude =

            this.shakeStrength *

            decay * decay;

        // Small, smooth oscillations rather
        // than abrupt random camera movement.

        this.shakeOffset.set(

            Math.sin(this.elapsed * 97) *

                amplitude,

            Math.cos(this.elapsed * 83) *

                amplitude * 0.6,

            Math.sin(this.elapsed * 71) *

                amplitude

        );

    }

    // =========================================
    // SMOOTH CAMERA TRANSITIONS
    // =========================================

    interpolateCamera(dt) {

        let response =

            4 / Math.max(

                0.1,

                C.transitionDuration

            );

        if (

            this.mode ===

            CAMERA_MODES.ELIMINATION

        ) {

            // Faster tracking during free fall
            // keeps the sphere inside the frame.

            response = 9;

        }

        if (this.reducedMotion) {

            response = 15;

        }

        const blend =

            1 - Math.exp(-response * dt);

        this.currentTarget.lerp(

            this.desiredTarget,

            blend

        );

        this.currentElevation =

            THREE.MathUtils.lerp(

                this.currentElevation,

                this.targetElevation,

                blend

            );

        this.currentDistance =

            THREE.MathUtils.lerp(

                this.currentDistance,

                this.targetDistance,

                blend

            );

        this.currentViewHeight =

            THREE.MathUtils.lerp(

                this.currentViewHeight,

                this.targetViewHeight,

                blend

            );

        if (

            this.mode ===

            CAMERA_MODES.RETURNING

        ) {

            const positionError =

                this.currentTarget.distanceTo(

                    this.desiredTarget

                );

            const angleError = Math.abs(

                this.currentElevation -

                this.targetElevation

            );

            const zoomError = Math.abs(

                this.currentViewHeight -

                this.targetViewHeight

            );

            if (

                positionError < 0.05 &&

                angleError < 0.1 &&

                zoomError < 0.1

            ) {

                this.setMode(

                    CAMERA_MODES.COMBAT

                );

            }

        }

    }

    // =========================================
    // RESPONSIVE CAMERA PROJECTION
    // =========================================

    updateProjection() {

        const width = Math.max(

            1,

            this.sceneManager.width

        );

        const height = Math.max(

            1,

            this.sceneManager.height

        );

        const aspect = width / height;

        let viewHeight =

            this.currentViewHeight;

        if (

            this.mode === CAMERA_MODES.COMBAT ||

            this.mode === CAMERA_MODES.RETURNING

        ) {

            // Ensure the entire playable arena
            // fits on narrow portrait displays.

            const arenaWidth =

                CONFIG.turbine.radiusX *

                2 *

                this.arena.scale;

            const minimumWidth =

                Math.max(

                    12,

                    arenaWidth + 5

                );

            viewHeight = Math.max(

                viewHeight,

                minimumWidth / aspect

            );

        } else {

            // Maintain sufficient horizontal
            // visibility during cinematic tracking.

            viewHeight = Math.max(

                viewHeight,

                14 / aspect

            );

        }

        const viewWidth =

            viewHeight * aspect;

        this.camera.left = -viewWidth / 2;

        this.camera.right = viewWidth / 2;

        this.camera.top = viewHeight / 2;

        this.camera.bottom = -viewHeight / 2;

        this.camera.updateProjectionMatrix();

    }

    // =========================================
    // CAMERA POSITION
    // =========================================

    updateCamera(dt) {

        const angle =

            THREE.MathUtils.degToRad(

                this.currentElevation

            );

        this.cameraPosition.set(

            this.currentTarget.x,

            this.currentTarget.y +

                Math.sin(angle) *

                this.currentDistance,

            this.currentTarget.z +

                Math.cos(angle) *

                this.currentDistance

        );

        this.cameraPosition.add(

            this.shakeOffset

        );

        this.camera.position.copy(

            this.cameraPosition

        );

        this.camera.lookAt(

            this.currentTarget

        );

        this.sceneManager.cameraTarget.copy(

            this.currentTarget

        );

        this.updateProjection();

    }

    // =========================================
    // MAIN UPDATE
    // =========================================

    update(deltaTime) {

        if (

            !Number.isFinite(deltaTime) ||

            deltaTime < 0

        ) {

            return;

        }

        const dt = Math.min(

            deltaTime,

            0.1

        );

        this.elapsed += dt;

        this.modeTime += dt;

        switch (this.mode) {

            case CAMERA_MODES.COMBAT:

            case CAMERA_MODES.RETURNING:

                this.updateCombatTarget();

                break;

            case CAMERA_MODES.ELIMINATION:

                this.updateEliminationTarget();

                break;

            case CAMERA_MODES.IMPACT:

                this.updateImpactTarget();

                break;

            case CAMERA_MODES.OVERVIEW:

                this.updateOverviewTarget();

                break;

        }

        this.interpolateCamera(dt);

        this.updateShake(dt);

        this.updateCamera(dt);

    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            mode: this.mode,

            elevation:

                this.currentElevation,

            distance:

                this.currentDistance,

            viewHeight:

                this.currentViewHeight,

            followingPlayer:

                this.followedPlayer?.id ?? null,

            cinematicActive:

                this.isCinematicActive(),

            finalElimination:

                this.finalEliminationSequence,

            sequenceComplete:

                this.sequenceComplete,

            reducedMotion:

                this.reducedMotion,

            cinematicsEnabled:

                this.cinematicsEnabled

        };

    }

    // =========================================
    // RESET
    // =========================================

    reset() {

        this.mode = CAMERA_MODES.COMBAT;

        this.modeTime = 0;

        this.elapsed = 0;

        this.followedPlayer = null;

        this.finalEliminationSequence = false;

        this.sequenceComplete = true;

        this.currentElevation =

            this.combatElevation;

        this.currentDistance =

            this.combatDistance;

        this.currentViewHeight =

            this.combatViewHeight;

        this.targetElevation =

            this.combatElevation;

        this.targetDistance =

            this.combatDistance;

        this.targetViewHeight =

            this.combatViewHeight;

        this.currentTarget.set(

            this.arena.center.x,

            W.platformElevation,

            this.arena.center.y

        );

        this.desiredTarget.copy(

            this.currentTarget

        );

        this.shakeStrength = 0;

        this.shakeRemaining = 0;

        this.shakeDuration = 0;

        this.shakeOffset.set(0, 0, 0);

        this.updateCamera(0);

    }

    dispose() {

        this.followedPlayer = null;

        this.shakeRemaining = 0;

        this.sequenceComplete = true;

    }

}

export function createCamera(

    sceneManager,

    arena,

    playerManager

) {

    return new CameraController(

        sceneManager,

        arena,

        playerManager

    );

}
