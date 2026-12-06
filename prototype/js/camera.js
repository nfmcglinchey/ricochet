
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * Cinematic perspective camera.
 * Orientation-aware arena framing.
 * Mobile portrait optimization.
 * Physical elimination tracking.
 * Adjustable camera projection.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const C = CONFIG.camera;
const W = CONFIG.world;
const F = CONFIG.falling;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const radians = THREE.MathUtils.degToRad;
const degrees = THREE.MathUtils.radToDeg;

// =============================================
// RESPONSIVE CAMERA SETTINGS
// =============================================

const RESPONSIVE = Object.freeze({

    portraitAspect: 0.85,

    portraitElevation: 45,

    portraitMinimumFOV: 45,

    portraitMaximumFOV: 65,

    portraitHorizontalFOV: 36,

    portraitFramingPadding: 1.08,

    portraitCinematicDistanceMultiplier: 1.15

});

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

        this.portraitElevation =
            RESPONSIVE.portraitElevation;

        this.fieldOfView = C.fieldOfView ?? 35;

        this.autoFrame = C.autoFrameArena ?? true;

        this.combatAzimuth = 0;

        this.viewportAspect = 1;

        this.portraitMode = false;

        this.viewportKey = "";

        this.effectiveFieldOfView =
            this.fieldOfView;

        this.currentElevation =
            this.combatElevation;

        this.currentDistance =
            this.combatDistance;

        this.currentViewHeight =
            this.combatViewHeight;

        this.currentAzimuth =
            this.combatAzimuth;

        this.targetElevation =
            this.combatElevation;

        this.targetDistance =
            this.combatDistance;

        this.targetViewHeight =
            this.combatViewHeight;

        this.targetAzimuth =
            this.combatAzimuth;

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

        this.frameCache = {
            key: "",
            distance: 0
        };

        this.refreshViewport(true);

        this.reset();
    }

    // =========================================
    // RESPONSIVE VIEWPORT
    // =========================================

    refreshViewport(force = false) {

        const width = Math.max(
            1,
            this.sceneManager.width
        );

        const height = Math.max(
            1,
            this.sceneManager.height
        );

        const key = `${width}:${height}`;

        if (!force && key === this.viewportKey) {

            return false;
        }

        this.viewportKey = key;

        this.viewportAspect =
            width / height;

        this.portraitMode =
            this.viewportAspect <
            RESPONSIVE.portraitAspect;

        this.effectiveFieldOfView =
            this.calculateEffectiveFOV();

        this.sceneManager.setCameraFieldOfView(
            this.effectiveFieldOfView
        );

        this.invalidateFraming();

        return true;
    }

    calculateEffectiveFOV() {

        if (!this.portraitMode) {

            return this.fieldOfView;
        }

        // Preserve a useful horizontal viewing
        // angle on narrow portrait displays.
        //
        // This prevents the camera from moving
        // excessively far away from the arena.

        const horizontalFOV = Math.max(

            RESPONSIVE.portraitHorizontalFOV,

            this.fieldOfView
        );

        const horizontalHalfAngle =
            radians(horizontalFOV / 2);

        const verticalHalfAngle =
            Math.atan(

                Math.tan(horizontalHalfAngle) /

                Math.max(
                    0.01,
                    this.viewportAspect
                )
            );

        const verticalFOV =
            degrees(verticalHalfAngle * 2);

        return clamp(

            verticalFOV,

            RESPONSIVE.portraitMinimumFOV,

            Math.min(
                RESPONSIVE.portraitMaximumFOV,
                C.maximumFieldOfView ?? 65
            )
        );
    }

    getEffectiveCombatElevation() {

        return this.portraitMode

            ? this.portraitElevation

            : this.combatElevation;
    }

    getEffectiveFieldOfView() {

        return this.effectiveFieldOfView;
    }

    getFramingPadding() {

        return this.portraitMode

            ? RESPONSIVE.portraitFramingPadding

            : C.framingPadding ?? 1.12;
    }

    // =========================================
    // CAMERA SETTINGS
    // =========================================

    setReducedMotion(enabled) {

        this.reducedMotion = Boolean(enabled);

        if (this.reducedMotion) {

            this.clearShake();

            if (this.isCinematicActive()) {

                this.returnToCombat();
            }
        }
    }

    setCinematicsEnabled(enabled) {

        this.cinematicsEnabled =
            Boolean(enabled);

        if (
            !this.cinematicsEnabled &&
            this.isCinematicActive()
        ) {

            this.returnToCombat();
        }
    }

    setScreenShakeEnabled(enabled) {

        this.screenShakeEnabled =
            Boolean(enabled);

        if (!this.screenShakeEnabled) {

            this.clearShake();
        }
    }

    setCombatElevation(value) {

        if (!Number.isFinite(value)) return;

        const elevation = clamp(

            value,

            C.minimumElevation ?? 15,

            C.maximumElevation ?? 85
        );

        // Debug angle adjustments affect the
        // active orientation without changing
        // the other orientation's settings.

        if (this.portraitMode) {

            this.portraitElevation = elevation;

        } else {

            this.combatElevation = elevation;
        }

        this.invalidateFraming();
    }

    setPortraitElevation(value) {

        if (!Number.isFinite(value)) return;

        this.portraitElevation = clamp(

            value,

            C.minimumElevation ?? 15,

            C.maximumElevation ?? 85
        );

        this.invalidateFraming();
    }

    setCombatDistance(distance) {

        if (!Number.isFinite(distance)) return;

        this.combatDistance = clamp(

            distance,

            C.minimumDistance ?? 20,

            C.maximumDistance ?? 180
        );

        this.invalidateFraming();
    }

    setCombatViewHeight(height) {

        if (!Number.isFinite(height)) return;

        this.combatViewHeight = clamp(
            height,
            25,
            100
        );

        this.invalidateFraming();
    }

    setFieldOfView(value) {

        if (!Number.isFinite(value)) return;

        this.fieldOfView = clamp(

            value,

            C.minimumFieldOfView ?? 20,

            C.maximumFieldOfView ?? 65
        );

        this.refreshViewport(true);

        this.invalidateFraming();
    }

    setCombatFieldOfView(value) {

        this.setFieldOfView(value);
    }

    setProjection(type) {

        this.camera =
            this.sceneManager.setCameraProjection(
                type
            );

        this.refreshViewport(true);

        this.invalidateFraming();

        this.updateCamera(0);
    }

    setCameraProjection(type) {

        this.setProjection(type);
    }

    getProjection() {

        return this.sceneManager
            .getCameraProjection();
    }

    setAutoFrame(enabled) {

        this.autoFrame = Boolean(enabled);

        this.invalidateFraming();
    }

    resetCameraSettings() {

        this.combatElevation =
            C.combatElevation;

        this.portraitElevation =
            RESPONSIVE.portraitElevation;

        this.combatDistance =
            C.combatDistance;

        this.combatViewHeight =
            C.combatViewHeight;

        this.autoFrame =
            C.autoFrameArena ?? true;

        this.setFieldOfView(
            C.fieldOfView ?? 35
        );

        this.setProjection(
            C.type ?? "perspective"
        );

        this.invalidateFraming();

        this.reset();
    }

    // =========================================
    // FRAMING CACHE
    // =========================================

    invalidateFraming() {

        this.frameCache.key = "";
    }

    getCombatFrameDistance() {

        if (!this.autoFrame) {

            return this.combatDistance;
        }

        const width = Math.max(
            1,
            this.sceneManager.width
        );

        const height = Math.max(
            1,
            this.sceneManager.height
        );

        const elevation =
            this.getEffectiveCombatElevation();

        const fieldOfView =
            this.getEffectiveFieldOfView();

        const padding =
            this.getFramingPadding();

        const key = [

            width,

            height,

            elevation,

            fieldOfView,

            padding,

            this.combatViewHeight,

            this.combatDistance

        ].join(":");

        if (key === this.frameCache.key) {

            return this.frameCache.distance;
        }

        const minimumDistance =
            this.sceneManager.getArenaFrameDistance(

                elevation,

                fieldOfView,

                padding
            );

        const zoomFactor =
            this.combatViewHeight /
            C.combatViewHeight;

        const distanceFactor =
            this.combatDistance /
            C.combatDistance;

        const requestedDistance =
            minimumDistance *
            zoomFactor *
            distanceFactor;

        // Never crop the playable arena while
        // automatic framing is enabled.

        const distance = Math.max(

            minimumDistance,

            requestedDistance
        );

        this.frameCache.key = key;

        this.frameCache.distance = distance;

        return distance;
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
    // ANGULAR INTERPOLATION
    // =========================================

    shortestAngleDifference(from, to) {

        return Math.atan2(

            Math.sin(to - from),

            Math.cos(to - from)
        );
    }

    interpolateAngle(from, to, blend) {

        return from +

            this.shortestAngleDifference(
                from,
                to
            ) * blend;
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

        if (
            !position ||
            !this.cinematicsEnabled ||
            this.reducedMotion
        ) {

            this.returnToCombat();

            return;
        }

        this.impactPosition.set(

            position.x,

            position.y,

            position.z
        );

        this.setMode(
            CAMERA_MODES.IMPACT
        );

        this.addShake(
            0.10,
            0.22
        );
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

                    const strength = clamp(

                        (event.strength || 0) / 1500,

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

                    const strength = clamp(

                        (event.strength || 0) / 4000,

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
    // COMBAT CAMERA
    // =========================================

    updateCombatTarget() {

        this.desiredTarget.set(

            0,

            W.platformElevation,

            0
        );

        this.targetElevation =
            this.getEffectiveCombatElevation();

        this.targetAzimuth =
            this.combatAzimuth;

        this.targetViewHeight =
            this.combatViewHeight;

        if (this.camera.isPerspectiveCamera) {

            this.targetDistance =
                this.getCombatFrameDistance();

        } else {

            this.targetDistance =
                this.combatDistance;
        }
    }

    // =========================================
    // CINEMATIC TRACKING
    // =========================================

    updateEliminationTarget() {

        const player =
            this.followedPlayer;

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

        if (!player.falling) {

            this.returnToCombat();

            return;
        }

        const position =
            player.position;

        const centerX =
            this.arena.center.x;

        const centerZ =
            this.arena.center.y;

        const relativeX =
            position.x - centerX;

        const relativeZ =
            position.z - centerZ;

        const radialDistance =
            Math.hypot(
                relativeX,
                relativeZ
            );

        this.desiredTarget.set(

            position.x,

            position.y + 0.5,

            position.z
        );

        this.targetElevation =
            C.cinematicElevation ?? 22;

        this.targetDistance =
            C.cinematicDistance;

        this.targetViewHeight =
            C.cinematicViewHeight;

        // Approach falling competitors from
        // the exterior side of the arena.

        if (radialDistance > 2.5) {

            this.targetAzimuth =
                Math.atan2(
                    relativeX,
                    relativeZ
                );

        } else {

            this.targetAzimuth =
                this.currentAzimuth;
        }

        if (
            this.camera.isPerspectiveCamera &&
            this.portraitMode
        ) {

            this.targetDistance *=
                RESPONSIVE
                    .portraitCinematicDistanceMultiplier;
        }
    }

    // =========================================
    // IMPACT CAMERA
    // =========================================

    updateImpactTarget() {

        this.desiredTarget.set(

            this.impactPosition.x,

            this.impactPosition.y + 1,

            this.impactPosition.z
        );

        this.targetElevation =
            C.cinematicElevation ?? 22;

        this.targetDistance =
            C.cinematicDistance;

        this.targetViewHeight =
            C.cinematicViewHeight;

        if (
            this.camera.isPerspectiveCamera &&
            this.portraitMode
        ) {

            this.targetDistance *=
                RESPONSIVE
                    .portraitCinematicDistanceMultiplier;
        }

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

        this.targetElevation = 45;

        this.targetAzimuth =
            this.combatAzimuth;

        this.targetViewHeight =
            this.combatViewHeight * 1.25;

        if (this.camera.isPerspectiveCamera) {

            this.targetDistance = Math.max(

                this.getCombatFrameDistance() * 1.2,

                this.sceneManager.getArenaFrameDistance(

                    45,

                    this.getEffectiveFieldOfView(),

                    1.3
                )
            );

        } else {

            this.targetDistance =
                this.combatDistance + 15;
        }
    }

    // =========================================
    // SCREEN SHAKE
    // =========================================

    clearShake() {

        this.shakeStrength = 0;

        this.shakeRemaining = 0;

        this.shakeDuration = 0;

        this.shakeOffset.set(
            0,
            0,
            0
        );
    }

    addShake(
        strength = 0.05,
        duration = 0.12
    ) {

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

            this.reducedMotion ||

            !this.screenShakeEnabled
        ) {

            this.clearShake();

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
            decay *
            decay;

        this.shakeOffset.set(

            Math.sin(
                this.elapsed * 97
            ) * amplitude,

            Math.cos(
                this.elapsed * 83
            ) * amplitude * 0.6,

            Math.sin(
                this.elapsed * 71
            ) * amplitude
        );
    }

    // =========================================
    // CAMERA TRANSITIONS
    // =========================================

    interpolateCamera(dt) {

        let response =

            4 /

            Math.max(
                0.1,
                C.transitionDuration
            );

        if (
            this.mode ===
            CAMERA_MODES.ELIMINATION
        ) {

            response = 9;
        }

        if (this.reducedMotion) {

            response = 15;
        }

        const blend =
            1 - Math.exp(
                -response * dt
            );

        this.currentTarget.lerp(

            this.desiredTarget,

            blend
        );

        this.currentElevation = lerp(

            this.currentElevation,

            this.targetElevation,

            blend
        );

        this.currentDistance = lerp(

            this.currentDistance,

            this.targetDistance,

            blend
        );

        this.currentViewHeight = lerp(

            this.currentViewHeight,

            this.targetViewHeight,

            blend
        );

        this.currentAzimuth =
            this.interpolateAngle(

                this.currentAzimuth,

                this.targetAzimuth,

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

            const elevationError =
                Math.abs(

                    this.currentElevation -

                    this.targetElevation
                );

            const distanceError =
                Math.abs(

                    this.currentDistance -

                    this.targetDistance
                );

            const azimuthError =
                Math.abs(

                    this.shortestAngleDifference(

                        this.currentAzimuth,

                        this.targetAzimuth
                    )
                );

            const zoomError =
                Math.abs(

                    this.currentViewHeight -

                    this.targetViewHeight
                );

            if (

                positionError < 0.05 &&

                elevationError < 0.1 &&

                distanceError < 0.1 &&

                azimuthError < 0.005 &&

                zoomError < 0.1
            ) {

                this.snapToTarget();

                this.setMode(
                    CAMERA_MODES.COMBAT
                );
            }
        }
    }

    snapToTarget() {

        this.currentTarget.copy(
            this.desiredTarget
        );

        this.currentElevation =
            this.targetElevation;

        this.currentDistance =
            this.targetDistance;

        this.currentViewHeight =
            this.targetViewHeight;

        this.currentAzimuth =
            this.targetAzimuth;
    }

    // =========================================
    // RESPONSIVE CAMERA PROJECTION
    // =========================================

    updateProjection() {

        this.camera =
            this.sceneManager.camera;

        const width = Math.max(

            1,

            this.sceneManager.width
        );

        const height = Math.max(

            1,

            this.sceneManager.height
        );

        const aspect =
            width / height;

        // Perspective projection.

        if (this.camera.isPerspectiveCamera) {

            const effectiveFOV =
                this.getEffectiveFieldOfView();

            if (

                this.camera.aspect !== aspect ||

                this.camera.fov !== effectiveFOV
            ) {

                this.camera.aspect =
                    aspect;

                this.camera.fov =
                    effectiveFOV;

                this.camera.updateProjectionMatrix();
            }

            return;
        }

        // Orthographic comparison mode.

        let viewHeight =
            this.currentViewHeight;

        if (

            this.mode === CAMERA_MODES.COMBAT ||

            this.mode === CAMERA_MODES.RETURNING
        ) {

            const minimumWidth =
                CONFIG.turbine.radiusX * 2 + 5;

            viewHeight = Math.max(

                viewHeight,

                minimumWidth / aspect
            );

        } else {

            viewHeight = Math.max(

                viewHeight,

                14 / aspect
            );
        }

        const viewWidth =
            viewHeight * aspect;

        const left =
            -viewWidth / 2;

        const right =
            viewWidth / 2;

        const top =
            viewHeight / 2;

        const bottom =
            -viewHeight / 2;

        if (

            this.camera.left !== left ||

            this.camera.right !== right ||

            this.camera.top !== top ||

            this.camera.bottom !== bottom
        ) {

            this.camera.left = left;

            this.camera.right = right;

            this.camera.top = top;

            this.camera.bottom = bottom;

            this.camera.updateProjectionMatrix();
        }
    }

    // =========================================
    // CAMERA POSITION
    // =========================================

    updateCamera(dt) {

        this.camera =
            this.sceneManager.camera;

        const elevation =
            radians(
                this.currentElevation
            );

        const horizontalDistance =
            Math.cos(elevation) *
            this.currentDistance;

        const verticalDistance =
            Math.sin(elevation) *
            this.currentDistance;

        this.cameraPosition.set(

            this.currentTarget.x +

                Math.sin(
                    this.currentAzimuth
                ) * horizontalDistance,

            this.currentTarget.y +

                verticalDistance,

            this.currentTarget.z +

                Math.cos(
                    this.currentAzimuth
                ) * horizontalDistance
        );

        this.cameraPosition.add(
            this.shakeOffset
        );

        this.camera.position.copy(
            this.cameraPosition
        );

        // Maintain a level camera without
        // roll or Dutch-angle distortion.

        this.camera.up.set(
            0,
            1,
            0
        );

        this.camera.lookAt(
            this.currentTarget
        );

        this.camera.updateMatrixWorld(
            true
        );

        this.sceneManager.cameraTarget.copy(
            this.currentTarget
        );

        this.sceneManager.cameraElevation =
            this.currentElevation;

        this.sceneManager.cameraDistance =
            this.currentDistance;

        this.sceneManager.cameraViewHeight =
            this.currentViewHeight;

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

        this.camera =
            this.sceneManager.camera;

        const viewportChanged =
            this.refreshViewport();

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

            default:

                this.returnToCombat();

                this.updateCombatTarget();

                break;
        }

        // Immediately restore safe framing after
        // a viewport change during active combat.
        //
        // Preserve smooth cinematic transitions
        // during elimination and impact sequences.

        if (

            viewportChanged &&

            this.mode === CAMERA_MODES.COMBAT
        ) {

            this.snapToTarget();

        } else {

            this.interpolateCamera(dt);
        }

        this.updateShake(dt);

        this.updateCamera(dt);
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            mode:
                this.mode,

            projection:
                this.getProjection(),

            orientation:
                this.portraitMode
                    ? "portrait"
                    : "landscape",

            viewportWidth:
                this.sceneManager.width,

            viewportHeight:
                this.sceneManager.height,

            aspect:
                this.viewportAspect,

            elevation:
                this.currentElevation,

            combatElevation:
                this.getEffectiveCombatElevation(),

            desktopElevation:
                this.combatElevation,

            portraitElevation:
                this.portraitElevation,

            distance:
                this.currentDistance,

            viewHeight:
                this.currentViewHeight,

            fieldOfView:
                this.getEffectiveFieldOfView(),

            fov:
                this.getEffectiveFieldOfView(),

            baseFieldOfView:
                this.fieldOfView,

            framingPadding:
                this.getFramingPadding(),

            autoFrame:
                this.autoFrame,

            azimuth:
                degrees(
                    this.currentAzimuth
                ),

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
                this.cinematicsEnabled,

            screenShakeEnabled:
                this.screenShakeEnabled
        };
    }

    // =========================================
    // RESET
    // =========================================

    reset() {

        this.camera =
            this.sceneManager.camera;

        this.mode =
            CAMERA_MODES.COMBAT;

        this.modeTime = 0;

        this.elapsed = 0;

        this.followedPlayer = null;

        this.finalEliminationSequence = false;

        this.sequenceComplete = true;

        this.refreshViewport(true);

        this.invalidateFraming();

        this.currentTarget.set(

            0,

            W.platformElevation,

            0
        );

        this.desiredTarget.copy(
            this.currentTarget
        );

        this.updateCombatTarget();

        this.snapToTarget();

        this.clearShake();

        this.updateCamera(0);
    }

    // =========================================
    // CLEANUP
    // =========================================

    dispose() {

        this.followedPlayer = null;

        this.sequenceComplete = true;

        this.clearShake();
    }
}

// =============================================
// FACTORY
// =============================================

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
