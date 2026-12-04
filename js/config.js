/**
 * RICOCHET
 * Central Gameplay Configuration
 * Version: 0.0.1
 *
 * World units: logical pixels
 * Time units: seconds
 * Velocity units: world units per second
 *
 * All gameplay values are provisional.
 */

export const VERSION = "0.0.1";

export const CONFIG = {

  // Simulation and performance
  simulation: {
    fixedTimeStep: 1 / 120,
    targetFPS: 60,
    maxFrameDelta: 0.1,
    maxSubSteps: 12,
    collisionIterations: 4,
    maxDevicePixelRatio: 2,
    maxProjectiles: 100
  },

  // Logical arena coordinate system
  world: {
    width: 600,
    height: 600,
    centerX: 300,
    centerY: 300,
    arenaPadding: 40
  },

  // Match rules
  match: {
    playerCount: 4,
    rounds: 5,
    roundDuration: 45,
    countdownDuration: 3,
    pointsByPlacement: [3, 2, 1, 0],
    suddenDeathEnabled: true,
    suddenDeathDuration: 15,
    suddenDeathMinimumScale: 0.45,
    arenaRotation: [
      "island",
      "cross",
      "donut"
    ]
  },

  // Player physics
  player: {
    radius: 10,
    mass: 1,
    maxSpeed: 550,
    friction: 1.6,
    restitution: 0.85,
    wallRestitution: 0.8,
    minimumSpeed: 2,
    impulseStrength: 320,
    impulseCooldown: 0.8,
    minimumImpulse: 0.2,
    spawnProtection: 0.75,
    ringOutMargin: 0,
    fallAnimationDuration: 0.35
  },

  // Player identities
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

  // Projectile physics
  projectile: {
    radius: 3,
    mass: 0.12,
    speed: 720,
    restitution: 0.85,
    lifetime: 2.5,
    maxBounces: 2,
    recoilStrength: 85,
    impactMultiplier: 1.5,
    fireCooldown: 0.25,
    ownerImmunityDuration: 0.12,
    maxAmmo: 5,
    ammoRechargeInterval: 1.2
  },

  // Touch and mouse controls
  controls: {
    defaultMode: "move",
    minimumDragDistance: 8,
    maximumDragDistance: 120,
    invertDrag: true,
    showTrajectory: true,
    trajectoryLength: 65,
    trajectoryDots: 7,
    cancelOnPointerLoss: true
  },

  // Contested power-up drops
  powerups: {
    enabled: true,
    dropsPerMatch: 1,
    minimumDropTime: 8,
    maximumDropTime: 18,
    warningDuration: 3,
    capsuleWidth: 24,
    capsuleHeight: 12,
    capsuleMass: 0.5,
    capsuleLifetime: 15,
    pickupRadius: 16,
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
        maxBounces: 6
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
        radius: 100,
        strength: 380
      },

      turbo: {
        symbol: "T",
        name: "TURBO",
        color: "#9c80bf",
        duration: 6,
        cooldownMultiplier: 0.5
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

  // Computer-controlled opponents
  ai: {
    defaultDifficulty: "normal",
    edgeAvoidanceDistance: 55,
    preferredAttackDistance: 100,
    projectileAttackDistance: 220,

    difficulties: {
      easy: {
        reactionInterval: 0.9,
        aimError: 0.35,
        aggression: 0.35,
        impulseMultiplier: 0.75
      },

      normal: {
        reactionInterval: 0.45,
        aimError: 0.15,
        aggression: 0.65,
        impulseMultiplier: 1
      },

      hard: {
        reactionInterval: 0.2,
        aimError: 0.06,
        aggression: 0.85,
        impulseMultiplier: 1
      }
    }
  },

  // Flat, minimalist visual design
  rendering: {
    background: "#101318",
    platform: "#424a54",
    platformEdge: "#929ca8",
    barrier: "#aab2bc",
    hazard: "#b85d50",
    projectile: "#d9dee4",
    text: "#eef1f4",
    mutedText: "#929ca8",

    platformEdgeWidth: 1.5,
    playerOutlineWidth: 1.5,
    playerTrailLength: 12,
    projectileTrailLength: 8,
    trailOpacity: 0.2,

    impactParticles: 5,
    impactParticleLifetime: 0.15,
    screenShakeEnabled: false,
    shadowsEnabled: false,
    glowEnabled: false,
    gradientsEnabled: false
  },

  // Audio and accessibility
  settings: {
    soundEnabled: true,
    hapticsEnabled: true,
    trajectoryEnabled: true,
    masterVolume: 0.5,
    reducedMotion: false
  },

  // Development tools
  debug: {
    enabled: false,
    showFPS: false,
    showCollisionBounds: false,
    showVelocityVectors: false,
    showAITargets: false,
    showArenaGeometry: false,
    invinciblePlayer: false
  }

};
