/**
 * RICOCHET
 * Central Configuration
 * Version: 0.0.3
 *
 * Continuous momentum movement.
 * Progressive instability.
 * Portrait combat arenas.
 * Elimination-based competition.
 */

export const VERSION = "0.0.3";

export const CONFIG = {

  // ==========================================
  // SIMULATION
  // ==========================================

  simulation: {
    fixedTimeStep: 1 / 120,
    targetFPS: 60,
    maxFrameDelta: 0.1,
    maxSubSteps: 12,
    collisionIterations: 4,
    maxDevicePixelRatio: 2,
    maxProjectiles: 100,
    maxEffects: 100
  },

  // ==========================================
  // PORTRAIT WORLD
  // ==========================================

  world: {
    width: 600,
    height: 850,
    centerX: 300,
    centerY: 425,
    arenaPadding: 20
  },

  // ==========================================
  // COMPETITION
  // ==========================================

  match: {
    playerCount: 4,
    rounds: 5,
    roundDuration: 45,
    countdownDuration: 3,
    roundEndDuration: 1.8,
    pointsByPlacement: [3, 2, 1, 0],

    lastSurvivorWins: true,
    allowDraws: true,
    centerDistanceTiebreaker: false,

    suddenDeathEnabled: true,
    suddenDeathDuration: 15,
    suddenDeathMinimumScale: 0,

    arenaRotation: [
      "foundry",
      "divide",
      "turbine",
      "fracture"
    ]
  },

  // ==========================================
  // ARENA CONTRACTION
  // ==========================================

  contraction: {
    enabled: true,

    startTime: 15,
    accelerationTime: 30,
    finalPhaseTime: 45,
    collapseTime: 60,

    initialScale: 1,
    intermediateScale: 0.72,
    finalPhaseScale: 0.32,
    minimumScale: 0,

    warningDuration: 3,

    shiftingCenter: true,
    maximumCenterShift: 85,

    disableEdgeProtection: true,
    removeObsoleteBarriers: true,

    finalCollapseEnabled: true,
    simultaneousEliminationWindow: 0.025
  },

  // ==========================================
  // PLAYER PHYSICS
  // ==========================================

  player: {
    radius: 11,
    mass: 1,

    maxSpeed: 520,
    maximumImpactSpeed: 1000,

    friction: 1.6,
    restitution: 0.88,
    wallRestitution: 0.82,
    minimumSpeed: 2,

    spawnProtection: 0.75,
    ringOutMargin: 0,
    fallAnimationDuration: 0.3,

    // Legacy movement compatibility.
    impulseStrength: 320,
    impulseCooldown: 0.8,
    minimumImpulse: 0.2
  },

  // ==========================================
  // CONTINUOUS MOVEMENT
  // ==========================================

  movement: {
    enabled: true,

    acceleration: 1250,
    maximumDriveSpeed: 340,
    maximumTotalSpeed: 1000,

    activeFriction: 3.2,
    coastFriction: 2.6,
    impactFriction: 1.35,

    minimumInput: 0.08,
    responseExponent: 1.15,

    movementCooldown: 0,

    facingFollowsInput: true,
    preserveFacingOnRelease: true,
    preserveFacingOnImpact: true,

    impactControlReduction: 0.45,
    impactRecoveryDuration: 0.22,

    edgeProtectionEnabled: true,
    edgeSafetyMargin: 3,

    protectSelfMovement: true,
    protectSelfRecoil: true,
    protectAgainstOpponentHits: false,

    boundarySlideEnabled: true
  },

  // ==========================================
  // PLAYER IDENTITIES
  // ==========================================

  players: [
    {
      id: 0,
      name: "YOU",
      color: "#4b9fe8",
      human: true
    },
    {
      id: 1,
      name: "RED",
      color: "#df6262",
      human: false
    },
    {
      id: 2,
      name: "YELLOW",
      color: "#e5bd55",
      human: false
    },
    {
      id: 3,
      name: "GREEN",
      color: "#59b88b",
      human: false
    }
  ],

  // ==========================================
  // PROGRESSIVE INSTABILITY
  // ==========================================

  instability: {
    enabled: true,

    initialValue: 0,
    maximumValue: 250,

    projectileHit: 12,
    collisionHit: 8,
    heavyCollisionHit: 16,
    blastHit: 25,

    minimumCollisionStrength: 35,
    heavyCollisionThreshold: 150,
    collisionDamageCooldown: 0.3,

    knockbackPerPercent: 0.01,
    maximumKnockbackMultiplier: 3.5,

    passiveDecayEnabled: false,
    passiveDecayRate: 0,

    warningThreshold: 75,
    dangerThreshold: 125,
    criticalThreshold: 175,

    resetEveryRound: true,

    colors: {
      stable: "#eef1f4",
      warning: "#e5bd55",
      danger: "#ed9454",
      critical: "#df6262"
    }
  },

  // ==========================================
  // PROJECTILES
  // ==========================================

  projectile: {
    radius: 3.5,
    mass: 0.12,

    speed: 850,
    restitution: 0.94,

    lifetime: 2.8,
    maxBounces: 3,

    recoilStrength: 55,
    impactMultiplier: 2.0,

    fireCooldown: 0.22,
    ownerImmunityDuration: 0.15,

    maxAmmo: 5,
    ammoRechargeInterval: 1.0,

    inheritPlayerVelocity: false,
    fireAlongFacing: true,

    holdToFire: true,
    automaticFire: true,

    successfulHitRechargeBonus: 0.25,

    minimumImpactStrength: 80,

    selfRicochetDamage: false
  },

  // ==========================================
  // BANK SHOT REWARDS
  // ==========================================

  ricochet: {
    enabled: true,

    minimumBouncesForBonus: 1,

    impactBonusPerBounce: 0.20,
    maximumImpactBonus: 0.60,

    instabilityBonusPerBounce: 4,
    maximumInstabilityBonus: 12,

    rechargeBonusPerBounce: 0.10,

    announceBankShots: true,
    announceDoubleRicochets: true,

    announcementCooldown: 1.2,

    bankShotColor: "#e5bd55",
    doubleRicochetColor: "#eef1f4"
  },

  // ==========================================
  // ANTI-CAMPING
  // ==========================================

  antiCamping: {
    enabled: true,

    stationarySpeedThreshold: 18,
    stationaryWarningTime: 4,

    directStationaryPenalty: false,

    prioritizeStationaryTargets: true,
    stationaryTargetBonus: 35,

    shiftingSafeZone: true,

    rewardSuccessfulHits: true
  },

  // ==========================================
  // INPUT AND JOYSTICK
  // ==========================================

  controls: {
    defaultMode: "move",

    joystickEnabled: true,
    joystickRadius: 48,
    joystickKnobRadius: 19,

    joystickDeadZone: 0.10,
    joystickResponseExponent: 1.15,

    joystickFloating: false,
    joystickReturnToCenter: true,

    simultaneousMovementAndFire: true,

    fireOnPress: true,
    fireOnHold: true,

    cancelOnPointerLoss: true,

    keyboardEnabled: true,
    keyboardFireKeys: ["Space", "KeyF"],
    keyboardPowerupKey: "KeyE",

    // Legacy drag compatibility.
    minimumDragDistance: 8,
    maximumDragDistance: 120,
    invertDrag: true,
    showTrajectory: false,
    trajectoryLength: 65,
    trajectoryDots: 7
  },

  // ==========================================
  // CONTESTED POWER-UPS
  // ==========================================

  powerups: {
    enabled: true,

    dropsPerMatch: 1,

    minimumDropTime: 5,
    maximumDropTime: 12,

    warningDuration: 2,

    capsuleWidth: 24,
    capsuleHeight: 12,
    capsuleMass: 0.5,
    capsuleLifetime: 12,

    pickupRadius: 17,
    defaultDuration: 6,

    types: {

      multishot: {
        symbol: "M",
        name: "MULTISHOT",
        color: "#c45b58",
        duration: 6,
        projectileCount: 3,
        spreadAngle: 0.18
      },

      heavyweight: {
        symbol: "H",
        name: "HEAVYWEIGHT",
        color: "#8494a6",
        duration: 6,
        massMultiplier: 2
      },

      ricochet: {
        symbol: "R",
        name: "RICOCHET",
        color: "#5498cc",
        duration: 6,
        maxBounces: 7
      },

      shield: {
        symbol: "S",
        name: "SHIELD",
        color: "#65a888",
        duration: 8,
        absorbedHits: 1
      },

      blast: {
        symbol: "B",
        name: "BLAST",
        color: "#d3a04e",
        singleUse: true,
        radius: 115,
        strength: 420
      },

      turbo: {
        symbol: "T",
        name: "TURBO",
        color: "#9c80bf",
        duration: 6,
        cooldownMultiplier: 0.5,
        accelerationMultiplier: 1.5,
        speedMultiplier: 1.25
      },

      giant: {
        symbol: "G",
        name: "GIANT",
        color: "#b66e9c",
        duration: 6,
        radiusMultiplier: 1.6,
        massMultiplier: 1.5
      }
    }
  },

  // ==========================================
  // COMPUTER OPPONENTS
  // ==========================================

  ai: {
    defaultDifficulty: "normal",

    edgeAvoidanceDistance: 50,
    preferredAttackDistance: 115,
    projectileAttackDistance: 310,

    movementUpdateInterval: 0.05,
    predictionHorizon: 0.45,

    targetInstabilityWeight: 0.35,
    stationaryTargetWeight: 0.4,

    dodgeProjectiles: true,
    recoverFromImpacts: true,
    attemptBankShots: true,

    minimumAimTime: 0.06,
    maximumAimTime: 0.25,

    difficulties: {

      easy: {
        reactionInterval: 0.55,
        aimError: 0.30,
        aggression: 0.40,
        impulseMultiplier: 0.75,
        movementMultiplier: 0.75,
        dodgeProbability: 0.25,
        bankShotProbability: 0.05
      },

      normal: {
        reactionInterval: 0.25,
        aimError: 0.12,
        aggression: 0.70,
        impulseMultiplier: 1,
        movementMultiplier: 0.95,
        dodgeProbability: 0.55,
        bankShotProbability: 0.25
      },

      hard: {
        reactionInterval: 0.12,
        aimError: 0.04,
        aggression: 0.90,
        impulseMultiplier: 1,
        movementMultiplier: 1,
        dodgeProbability: 0.85,
        bankShotProbability: 0.55
      }
    }
  },

  // ==========================================
  // ARENA ENVIRONMENT
  // ==========================================

  environment: {
    enabled: true,

    movingBarriers: true,
    rotatingBarriers: true,
    collapsingSections: true,

    conveyorSurfaces: false,

    collapseWarningDuration: 2,

    movingBarrierSpeed: 35,
    rotatingBarrierSpeed: 0.45,

    maximumBarrierImpact: 120,

    preserveSpawnSafety: true
  },

  // ==========================================
  // VISUAL DESIGN
  // ==========================================

  rendering: {
    background: "#101318",

    platform: "#29343e",
    platformEdge: "#8295a5",

    platformDetail: "#35434f",
    platformDetailOpacity: 0.45,

    barrier: "#aab8c4",
    hazard: "#df6262",

    projectile: "#eef1f4",
    bankShotProjectile: "#e5bd55",

    text: "#eef1f4",
    mutedText: "#929ca8",

    platformEdgeWidth: 1.5,
    playerOutlineWidth: 1.2,

    playerTrailLength: 10,
    projectileTrailLength: 8,

    maximumPlayerTrailDistance: 22,
    maximumProjectileTrailDistance: 16,

    trailOpacity: 0.22,

    impactParticles: 6,
    impactParticleLifetime: 0.18,

    screenShakeEnabled: true,
    maximumScreenShake: 2.5,
    screenShakeDuration: 0.10,

    shadowsEnabled: false,
    glowEnabled: false,
    gradientsEnabled: false,

    architecturalDetailsEnabled: true,
    surfaceGridEnabled: true,
    surfaceGridSpacing: 48,

    showFacingIndicator: true,
    showExternalFacingMarker: false,

    showInstability: true,
    instabilityFontSize: 12,

    showHumanLabel: false,

    contractionWarningColor: "#df6262",
    contractionWarningWidth: 2,

    edgeWarningOpacity: 0.65
  },

  // ==========================================
  // COMPACT HEADS-UP DISPLAY
  // ==========================================

  interface: {
    compactScoreboard: true,

    showMovementMeter: false,
    showAmmoMeter: true,
    segmentedAmmo: true,

    showPersistentArenaName: false,
    arenaNameDuration: 1.8,

    circularControls: true,
    contextualPowerupButton: true,

    hideInstructionsDuringCombat: true,

    showRoundTimer: true,
    showRemainingPlayers: true,

    instantRematchEnabled: true,

    showInstallPrompt: true,

    combatAnnouncements: true,
    announcementDuration: 0.9
  },

  // ==========================================
  // COMBAT FEEDBACK
  // ==========================================

  feedback: {
    enabled: true,

    bankShotAnnouncement: "BANK SHOT",
    doubleRicochetAnnouncement: "DOUBLE RICOCHET",
    doubleKnockoutAnnouncement: "DOUBLE KNOCKOUT",
    reversalAnnouncement: "REVERSAL",
    finalTwoAnnouncement: "FINAL TWO",

    multiKnockoutWindow: 1.0,

    impactSoundEnabled: true,
    distinctBankShotSound: true,

    hitConfirmationEnabled: true,

    knockoutFreezeDuration: 0.06,
    maximumHitStopDuration: 0.08
  },

  // ==========================================
  // PLAYER PREFERENCES
  // ==========================================

  settings: {
    soundEnabled: true,
    hapticsEnabled: true,
    trajectoryEnabled: false,

    masterVolume: 0.5,
    reducedMotion: false,

    screenShakeEnabled: true,
    leftHandedControls: false
  },

  // ==========================================
  // PROGRESSIVE WEB APP
  // ==========================================

  pwa: {
    enabled: true,

    name: "Ricochet",
    shortName: "Ricochet",

    display: "standalone",
    orientation: "portrait",

    themeColor: "#101318",
    backgroundColor: "#101318",

    offlineEnabled: true,

    cacheVersion: "ricochet-v003"
  },

  // ==========================================
  // DEVELOPMENT DIAGNOSTICS
  // ==========================================

  debug: {
    enabled: false,

    showFPS: false,
    showCollisionBounds: false,
    showVelocityVectors: false,
    showAITargets: false,
    showArenaGeometry: false,

    showDriveVelocity: false,
    showImpactVelocity: false,

    showContractionBounds: false,

    invinciblePlayer: false
  }
};
