
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * Central application configuration.
 */

export const VERSION = "0.0.4-industrial";

export const CONFIG = {

    // =========================================
    // SIMULATION
    // =========================================

    simulation: {

        gravity: 9.81,

        fixedTimeStep: 1 / 120,

        maxFrameDelta: 0.1,

        maxSubSteps: 12,

        collisionIterations: 6,

        targetFPS: 60
    },

    // =========================================
    // WORLD
    // =========================================

    world: {

        width: 30,

        length: 42.5,

        platformElevation: 20,

        platformThickness: 0.8,

        airResistance: 0
    },

    // =========================================
    // PLAYER PHYSICS
    // =========================================

    player: {

        radius: 0.55,

        mass: 25,

        maxDriveSpeed: 12,

        maxImpactSpeed: 40,

        acceleration: 8,

        brakingAcceleration: 12,

        rollingResistance: 0.8,

        restitution: 0.78,

        wallRestitution: 0.72,

        surfaceFriction: 0.35,

        preventVoluntaryRingOut: true,

        edgeSafetyMargin: 0.08,

        allowEdgeRecovery: true,

        physicalRolling: true,

        showFacingIndicator: true,

        trailLength: 0.8,

        spawnProtection: 0.75
    },

    // =========================================
    // PROJECTILES
    // =========================================

    projectile: {

        radius: 0.175,

        mass: 0.3,

        speed: 32,

        restitution: 0.88,

        lifetime: 3,

        maxBounces: 3,

        maxAmmo: 5,

        rechargeInterval: 1,

        fireCooldown: 0.25,

        recoilEnabled: true,

        inheritPlayerVelocity: true,

        impactMultiplier: 2,

        ricochetBonus: 0.2
    },

    // =========================================
    // INSTABILITY
    // =========================================

    instability: {

        enabled: true,

        initialValue: 0,

        maximumValue: 250,

        projectileHit: 12,

        collisionHit: 8,

        heavyCollisionHit: 16,

        knockbackPerPercent: 0.01,

        maximumKnockbackMultiplier: 3.5
    },

    // =========================================
    // TURBINE ARENA
    // =========================================

    turbine: {

        radiusX: 13.75,

        radiusZ: 19.75,

        coreRadius: 1.6,

        coreDepth: 5,

        armCount: 4,

        armInnerRadius: 3.5,

        armOuterRadius: 10.25,

        armWidth: 0.65,

        armHeight: 0.85,

        rotationPeriod: 60,

        angularVelocity: Math.PI * 2 / 60,

        maximumContactImpulse: 80,

        reverseRotation: false,

        accelerateDuringSuddenDeath: false
    },

    // =========================================
    // CAMERA
    // =========================================

    camera: {

        type: "perspective",

        // Approved combat camera elevation.
        combatElevation: 15,

        cinematicElevation: 22,

        fieldOfView: 35,

        minimumFieldOfView: 20,

        maximumFieldOfView: 65,

        combatDistance: 65,

        combatViewHeight: 49,

        cinematicDistance: 22,

        cinematicViewHeight: 30,

        autoFrameArena: true,

        framingPadding: 1.12,

        minimumElevation: 15,

        maximumElevation: 85,

        minimumDistance: 20,

        maximumDistance: 180,

        near: 0.1,

        far: 300,

        transitionDuration: 0.8,

        followFinalElimination: true,

        followIndividualEliminations: false,

        screenShakeEnabled: true,

        maximumShake: 0.12
    },

    // =========================================
    // FALLING AND ELIMINATION
    // =========================================

    falling: {

        gravity: 9.81,

        preserveHorizontalMomentum: true,

        preserveAngularMomentum: true,

        impactElevation: 0,

        screamEnabled: true,

        spatialAudioEnabled: true,

        impactEffectsEnabled: true,

        finalEliminationHold: 0.6
    },

    // =========================================
    // ARENA CONTRACTION
    // =========================================

    contraction: {

        enabled: true,

        startTime: 15,

        accelerationTime: 30,

        finalPhaseTime: 45,

        collapseTime: 60,

        initialScale: 1,

        intermediateScale: 0.72,

        finalPhaseScale: 0.32,

        warningDuration: 3,

        shiftingCenter: true,

        maximumCenterShift: 4.25,

        preserveVoluntaryEdgeProtection: true
    },

    // =========================================
    // MATCH RULES
    // =========================================

    match: {

        playerCount: 4,

        rounds: 5,

        countdownDuration: 3,

        pointsByPlacement: [3, 2, 1, 0],

        sameArenaEveryRound: true,

        lastSurvivorWins: true,

        allowDraws: true
    },

    // =========================================
    // COMPETITORS
    // =========================================

    players: [

        {
            id: 0,
            name: "YOU",
            color: 0x38b8f6,
            human: true
        },

        {
            id: 1,
            name: "RED",
            color: 0xff495b,
            human: false
        },

        {
            id: 2,
            name: "YELLOW",
            color: 0xffd335,
            human: false
        },

        {
            id: 3,
            name: "GREEN",
            color: 0x35e894,
            human: false
        }
    ],

    // =========================================
    // RENDERING
    // =========================================

    rendering: {

        antialias: true,

        maximumPixelRatio: 1.75,

        shadowsEnabled: true,

        shadowMapSize: 1024,

        toneMappingExposure: 1.15,

        backgroundColor: 0x080b19,

        fogColor: 0x080b19,

        fogNear: 65,

        fogFar: 150,

        sphereWidthSegments: 32,

        sphereHeightSegments: 24,

        adaptiveQuality: true,

        minimumAcceptableFPS: 30,

        showFPS: true
    },

    // =========================================
    // LIGHTING
    // =========================================

    lighting: {

        ambientIntensity: 0.65,

        keyLightColor: 0xdde5ff,

        keyLightIntensity: 3,

        reactorColor: 0x7357ff,

        reactorIntensity: 12,

        accentColor: 0x20bfff,

        accentIntensity: 6
    },

    // =========================================
    // AUDIO
    // =========================================

    audio: {

        enabled: true,

        masterVolume: 0.65,

        effectsVolume: 0.8,

        environmentVolume: 0.3,

        voiceVolume: 0.8,

        spatialAudio: true,

        dopplerEffect: true,

        randomizedScreams: true,

        referenceDistance: 5,

        maximumDistance: 100
    },

    // =========================================
    // CONTROLS
    // =========================================

    controls: {

        joystickEnabled: true,

        joystickRadius: 52,

        deadZone: 0.1,

        responseExponent: 1.2,

        keyboardEnabled: true,

        holdToFire: true,

        preserveFacingOnRelease: true
    },

    // =========================================
    // DEVELOPER DIAGNOSTICS
    // =========================================

    debug: {

        enabled: true,

        showFPS: true,

        showCameraControls: true,

        showPhysicsControls: true,

        showCollisionGeometry: false,

        showVelocityVectors: false,

        allowTestElimination: true
    }
};
