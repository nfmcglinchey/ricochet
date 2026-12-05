
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * INDUSTRIAL ENVIRONMENT ENGINE
 *
 * Physically based environment reflections.
 * Atmospheric lighting.
 * Industrial emergency lighting.
 * Deterministic electrical fluctuations.
 *
 * No external HDR or image dependencies.
 */

import * as THREE from "../vendor/three.module.js";

// =============================================
// ENVIRONMENT CONFIGURATION
// =============================================

const DEFAULTS = Object.freeze({

    backgroundColor: 0x181a1b,

    fogColor: 0x242321,

    fogNear: 45,

    fogFar: 135,

    exposure: 1.15,

    environmentIntensity: 0.85,

    ambientIntensity: 0.22,

    hemisphereIntensity: 0.75,

    keyIntensity: 3.4,

    fillIntensity: 1.15,

    emergencyIntensity: 8,

    reactorIntensity: 18,

    shadowMapSize: 1024,

    platformElevation: 20,

    maximumEmergencyLights: 4,

    flickerEnabled: true,

    seed: 481725
});

// =============================================
// ARENA LIGHTING PROFILES
// =============================================

export const ENVIRONMENT_PROFILES = Object.freeze({

    turbine: Object.freeze({

        backgroundColor: 0x181a1b,

        fogColor: 0x292723,

        skyColor: 0xa7b0b4,

        groundColor: 0x514333,

        keyColor: 0xffe0b5,

        fillColor: 0x9aabb8,

        reactorColor: 0xff8a35,

        emergencyColor: 0xd52d18,

        environmentIntensity: 0.85,

        exposure: 1.15
    }),

    foundry: Object.freeze({

        backgroundColor: 0x201512,

        fogColor: 0x39251b,

        skyColor: 0xb5a69b,

        groundColor: 0x66331c,

        keyColor: 0xffc78c,

        fillColor: 0x98918b,

        reactorColor: 0xff6018,

        emergencyColor: 0xff3520,

        environmentIntensity: 0.75,

        exposure: 1.10
    }),

    divide: Object.freeze({

        backgroundColor: 0x172022,

        fogColor: 0x293536,

        skyColor: 0xb1c4c7,

        groundColor: 0x35413b,

        keyColor: 0xd5e3e1,

        fillColor: 0x829ba7,

        reactorColor: 0x8ab7b8,

        emergencyColor: 0xc58b30,

        environmentIntensity: 0.95,

        exposure: 1.15
    }),

    fracture: Object.freeze({

        backgroundColor: 0x20272c,

        fogColor: 0x3b454b,

        skyColor: 0xc5d8e4,

        groundColor: 0x454b50,

        keyColor: 0xe2eaf0,

        fillColor: 0x9ab5cb,

        reactorColor: 0x9cc8de,

        emergencyColor: 0xcf4b24,

        environmentIntensity: 1.0,

        exposure: 1.20
    })
});

// =============================================
// UTILITIES
// =============================================

function clamp(value, minimum, maximum) {

    return Math.max(
        minimum,
        Math.min(maximum, value)
    );
}

function createRandom(seed) {

    let state = seed >>> 0;

    return function random() {

        state = (
            Math.imul(state, 1664525) +
            1013904223
        ) >>> 0;

        return state / 4294967296;
    };
}

function setPosition(object, position) {

    if (position?.isVector3) {

        object.position.copy(position);

    } else {

        object.position.set(
            position?.x ?? 0,
            position?.y ?? 0,
            position?.z ?? 0
        );
    }
}

// =============================================
// INDUSTRIAL ENVIRONMENT ENGINE
// =============================================

export class IndustrialEnvironment {

    constructor(sceneManager, options = {}) {

        if (
            !sceneManager?.scene ||
            !sceneManager?.renderer
        ) {

            throw new Error(
                "Industrial environment requires a scene manager."
            );
        }

        this.sceneManager = sceneManager;

        this.scene = sceneManager.scene;

        this.renderer = sceneManager.renderer;

        this.settings = {
            ...DEFAULTS,
            ...options
        };

        this.profileName =
            options.profile ?? "turbine";

        this.profile = {

            ...ENVIRONMENT_PROFILES.turbine,

            ...ENVIRONMENT_PROFILES[
                this.profileName
            ]
        };

        this.random = createRandom(
            this.settings.seed
        );

        this.elapsed = 0;

        this.enabled = true;

        this.disposed = false;

        this.warningActive = false;

        this.quality = "HIGH";

        this.root = new THREE.Group();

        this.root.name =
            "Industrial Environment Lighting";

        this.emergencyLights = [];

        this.originalLights = [];

        this.environmentTarget = null;

        this.pmremGenerator = null;

        this.previousState = null;

        this.ambientLight = null;

        this.hemisphereLight = null;

        this.keyLight = null;

        this.fillLight = null;

        this.reactorLight = null;

        this.reactorBaseIntensity =
            this.settings.reactorIntensity;

        this.reactorPosition =
            new THREE.Vector3(
                0,
                this.settings.platformElevation - 2,
                0
            );

        this.initialized = false;
    }

    // =========================================
    // INITIALIZATION
    // =========================================

    initialize() {

        if (this.disposed) {

            throw new Error(
                "Industrial environment disposed."
            );
        }

        if (this.initialized) {

            return this;
        }

        this.capturePreviousState();

        this.scene.add(this.root);

        try {

            this.disableOriginalLights();

            this.applyAtmosphere();

            this.createEnvironmentMap();

            this.createLighting();

            this.initialized = true;

            return this;

        } catch (error) {

            this.dispose();

            throw error;
        }
    }

    // =========================================
    // PRESERVE ORIGINAL SCENE SETTINGS
    // =========================================

    capturePreviousState() {

        this.previousState = {

            background:
                this.scene.background,

            fog:
                this.scene.fog,

            environment:
                this.scene.environment,

            environmentIntensity:
                this.scene.environmentIntensity,

            exposure:
                this.renderer.toneMappingExposure
        };
    }

    disableOriginalLights() {

        this.originalLights.length = 0;

        this.scene.traverse(object => {

            if (!object.isLight) return;

            let parent = object;

            while (parent) {

                if (parent === this.root) {

                    return;
                }

                parent = parent.parent;
            }

            this.originalLights.push({

                light: object,

                visible: object.visible
            });

            object.visible = false;
        });
    }

    restoreOriginalLights() {

        for (const entry of this.originalLights) {

            entry.light.visible = entry.visible;
        }

        this.originalLights.length = 0;
    }

    // =========================================
    // ATMOSPHERE
    // =========================================

    applyAtmosphere() {

        this.scene.background = new THREE.Color(

            this.profile.backgroundColor ??
            this.settings.backgroundColor
        );

        this.scene.fog = new THREE.Fog(

            this.profile.fogColor ??
            this.settings.fogColor,

            this.settings.fogNear,

            this.settings.fogFar
        );

        this.renderer.toneMappingExposure =

            this.profile.exposure ??
            this.settings.exposure;
    }

    // =========================================
    // PROCEDURAL HDR ENVIRONMENT
    // =========================================

    createEnvironmentMap() {

        const studio = new THREE.Scene();

        studio.background = new THREE.Color(
            0x77736c
        );

        const resources = [];

        const addPanel = (
            width,
            height,
            position,
            color,
            intensity
        ) => {

            const geometry =
                new THREE.PlaneGeometry(
                    width,
                    height
                );

            const material =
                new THREE.MeshBasicMaterial({

                    color,

                    side: THREE.DoubleSide,

                    toneMapped: false
                });

            material.color.multiplyScalar(
                intensity
            );

            const panel = new THREE.Mesh(
                geometry,
                material
            );

            setPosition(panel, position);

            panel.lookAt(0, 0, 0);

            studio.add(panel);

            resources.push(
                geometry,
                material
            );

            return panel;
        };

        try {

            // Large overhead industrial opening.

            addPanel(

                14,
                22,

                { x: -3, y: 14, z: 1 },

                this.profile.skyColor,

                2.4
            );

            // Warm side opening.

            addPanel(

                8,
                15,

                { x: -13, y: 4, z: 3 },

                this.profile.keyColor,

                1.5
            );

            // Cool reflected daylight.

            addPanel(

                10,
                18,

                { x: 14, y: 3, z: -5 },

                this.profile.fillColor,

                0.8
            );

            // Dim structural surfaces.

            addPanel(

                22,
                20,

                { x: 0, y: 0, z: -15 },

                0x55514b,

                0.40
            );

            // Dark floor reflection.

            addPanel(

                30,
                30,

                { x: 0, y: -12, z: 0 },

                this.profile.groundColor,

                0.30
            );

            // Narrow industrial overhead strips.

            for (let i = 0; i < 3; i++) {

                addPanel(

                    0.7,
                    12,

                    {
                        x: -7 + i * 7,
                        y: 10,
                        z: -2
                    },

                    0xffe8ce,

                    3.5
                );
            }

            if (!this.pmremGenerator) {

                this.pmremGenerator =
                    new THREE.PMREMGenerator(
                        this.renderer
                    );
            }

            const target =
                this.pmremGenerator.fromScene(
                    studio,
                    0.04,
                    0.1,
                    100
                );

            const previousTarget =
                this.environmentTarget;

            this.environmentTarget = target;

            this.scene.environment =
                target.texture;

            this.scene.environmentIntensity =

                this.profile.environmentIntensity ??
                this.settings.environmentIntensity;

            previousTarget?.dispose();

        } finally {

            for (const resource of resources) {

                resource.dispose();
            }

            studio.clear();
        }
    }

    // =========================================
    // PRIMARY LIGHTING
    // =========================================

    createLighting() {

        const elevation =
            this.settings.platformElevation;

        // Low ambient illumination.

        this.ambientLight =
            new THREE.AmbientLight(

                0xd1cbc1,

                this.settings.ambientIntensity
            );

        this.root.add(
            this.ambientLight
        );

        // Indirect illumination from the
        // surrounding industrial structure.

        this.hemisphereLight =
            new THREE.HemisphereLight(

                this.profile.skyColor,

                this.profile.groundColor,

                this.settings.hemisphereIntensity
            );

        this.root.add(
            this.hemisphereLight
        );

        // Dominant overhead light.

        this.keyLight =
            new THREE.DirectionalLight(

                this.profile.keyColor,

                this.settings.keyIntensity
            );

        this.keyLight.position.set(

            -24,

            elevation + 35,

            16
        );

        this.keyLight.target.position.set(

            0,

            elevation,

            0
        );

        this.keyLight.castShadow =
            this.renderer.shadowMap.enabled;

        const shadow =
            this.keyLight.shadow;

        shadow.mapSize.set(

            this.settings.shadowMapSize,

            this.settings.shadowMapSize
        );

        shadow.camera.left = -30;

        shadow.camera.right = 30;

        shadow.camera.top = 30;

        shadow.camera.bottom = -30;

        shadow.camera.near = 0.5;

        shadow.camera.far = 110;

        shadow.bias = -0.0002;

        shadow.normalBias = 0.035;

        shadow.radius = 2;

        shadow.camera.updateProjectionMatrix();

        this.root.add(
            this.keyLight,
            this.keyLight.target
        );

        // Opposing fill light prevents
        // competitors from becoming unreadable.

        this.fillLight =
            new THREE.DirectionalLight(

                this.profile.fillColor,

                this.settings.fillIntensity
            );

        this.fillLight.position.set(

            18,

            elevation + 14,

            -24
        );

        this.fillLight.target.position.set(

            0,

            elevation,

            0
        );

        this.fillLight.castShadow = false;

        this.root.add(
            this.fillLight,
            this.fillLight.target
        );

        // Local reactor illumination.

        this.reactorLight =
            new THREE.PointLight(

                this.profile.reactorColor,

                this.reactorBaseIntensity,

                18,

                2
            );

        this.reactorLight.position.copy(
            this.reactorPosition
        );

        this.reactorLight.castShadow = false;

        this.root.add(
            this.reactorLight
        );
    }

    // =========================================
    // EMERGENCY LIGHT SOURCES
    // =========================================

    addEmergencyLight(
        position,
        options = {}
    ) {

        if (this.disposed) {

            return null;
        }

        if (
            this.emergencyLights.length >=
            this.settings.maximumEmergencyLights
        ) {

            return null;
        }

        const intensity =

            options.intensity ??
            this.settings.emergencyIntensity;

        const color =

            options.color ??
            this.profile.emergencyColor;

        const light = new THREE.PointLight(

            color,

            intensity,

            options.distance ?? 9,

            2
        );

        setPosition(light, position);

        light.castShadow = false;

        this.root.add(light);

        const entry = {

            light,

            baseIntensity: intensity,

            phase:
                this.random() * Math.PI * 2,

            flicker:
                options.flicker ?? true,

            warningOnly:
                options.warningOnly ?? false,

            malfunctioning:
                options.malfunctioning ?? false,

            blackoutRemaining: 0,

            nextFailure:
                3 + this.random() * 12,

            enabled: true
        };

        this.emergencyLights.push(entry);

        if (
            entry.warningOnly &&
            !this.warningActive
        ) {

            light.intensity = 0;
        }

        return light;
    }

    removeEmergencyLight(light) {

        const index =
            this.emergencyLights.findIndex(

                entry => entry.light === light
            );

        if (index < 0) {

            return false;
        }

        const entry =
            this.emergencyLights[index];

        this.root.remove(entry.light);

        entry.light.dispose?.();

        this.emergencyLights.splice(
            index,
            1
        );

        return true;
    }

    clearEmergencyLights() {

        for (const entry of this.emergencyLights) {

            this.root.remove(entry.light);

            entry.light.dispose?.();
        }

        this.emergencyLights.length = 0;
    }

    // =========================================
    // REACTOR LIGHT CONTROL
    // =========================================

    setReactorPosition(x, y, z) {

        this.reactorPosition.set(
            x,
            y,
            z
        );

        this.reactorLight?.position.copy(
            this.reactorPosition
        );
    }

    setReactorIntensity(value) {

        this.reactorBaseIntensity =
            Math.max(0, value);

        if (this.reactorLight) {

            this.reactorLight.intensity =
                this.reactorBaseIntensity;
        }
    }

    setReactorColor(color) {

        this.reactorLight?.color.set(
            color
        );
    }

    // =========================================
    // WARNING STATE
    // =========================================

    setWarning(active) {

        this.warningActive = Boolean(active);
    }

    setFlickerEnabled(enabled) {

        this.settings.flickerEnabled =
            Boolean(enabled);
    }

    // =========================================
    // QUALITY MANAGEMENT
    // =========================================

    setQuality(quality) {

        const normalized =
            String(quality).toUpperCase();

        if (
            !["LOW", "MEDIUM", "HIGH"]
                .includes(normalized)
        ) {

            return;
        }

        this.quality = normalized;

        if (this.keyLight) {

            this.keyLight.castShadow =

                normalized !== "LOW" &&

                this.renderer.shadowMap.enabled;
        }
    }

    getLightBudget() {

        switch (this.quality) {

            case "LOW":

                return 1;

            case "MEDIUM":

                return 2;

            default:

                return this.settings
                    .maximumEmergencyLights;
        }
    }

    // =========================================
    // PROFILE MANAGEMENT
    // =========================================

    setProfile(name) {

        const profile =
            ENVIRONMENT_PROFILES[name];

        if (!profile) {

            throw new Error(
                `Unknown environment profile: ${name}`
            );
        }

        if (name === this.profileName) {

            return;
        }

        this.profileName = name;

        this.profile = {
            ...profile
        };

        if (!this.initialized) {

            return;
        }

        this.applyAtmosphere();

        this.createEnvironmentMap();

        this.hemisphereLight?.color.set(
            profile.skyColor
        );

        this.hemisphereLight?.groundColor.set(
            profile.groundColor
        );

        this.keyLight?.color.set(
            profile.keyColor
        );

        this.fillLight?.color.set(
            profile.fillColor
        );

        this.reactorLight?.color.set(
            profile.reactorColor
        );
    }

    // =========================================
    // ELECTRICAL FLUCTUATIONS
    // =========================================

    updateEmergencyLight(entry, dt) {

        if (
            !entry.enabled ||
            (
                entry.warningOnly &&
                !this.warningActive
            )
        ) {

            entry.light.intensity = 0;

            return;
        }

        if (
            !this.settings.flickerEnabled ||
            !entry.flicker
        ) {

            entry.light.intensity =
                entry.baseIntensity;

            return;
        }

        let multiplier = 1;

        // Slow fluctuations in electrical power.

        multiplier +=

            Math.sin(
                this.elapsed * 1.8 +
                entry.phase
            ) * 0.055;

        multiplier +=

            Math.sin(
                this.elapsed * 5.2 +
                entry.phase
            ) * 0.025;

        // Occasional damaged-light failures.

        if (entry.malfunctioning) {

            entry.nextFailure -= dt;

            if (entry.nextFailure <= 0) {

                entry.blackoutRemaining =
                    0.15 +
                    this.random() * 0.55;

                entry.nextFailure =
                    5 + this.random() * 15;
            }

            if (entry.blackoutRemaining > 0) {

                entry.blackoutRemaining -= dt;

                multiplier *= 0.12;
            }
        }

        // Arena contraction warning.

        if (this.warningActive) {

            const pulse =

                0.5 +
                Math.sin(
                    this.elapsed * 3.5 +
                    entry.phase
                ) * 0.5;

            multiplier *=
                0.65 + pulse * 0.70;
        }

        entry.light.intensity =

            entry.baseIntensity *

            clamp(
                multiplier,
                0,
                1.6
            );
    }

    // =========================================
    // FRAME UPDATE
    // =========================================

    update(deltaTime) {

        if (
            !this.enabled ||
            !this.initialized ||
            this.disposed
        ) {

            return;
        }

        const dt = clamp(

            Number.isFinite(deltaTime)
                ? deltaTime
                : 0,

            0,

            0.1
        );

        this.elapsed += dt;

        // Synchronize with adaptive rendering.

        const currentQuality =
            this.sceneManager.getQuality?.();

        if (
            typeof currentQuality === "string" &&
            currentQuality.toUpperCase() !==
                this.quality
        ) {

            this.setQuality(currentQuality);
        }

        if (this.keyLight) {

            this.keyLight.castShadow =

                this.quality !== "LOW" &&

                this.renderer.shadowMap.enabled;
        }

        // Subtle reactor power variation.

        if (this.reactorLight) {

            const pulse =

                this.settings.flickerEnabled

                    ? 1 +
                      Math.sin(
                          this.elapsed * 1.4
                      ) * 0.08 +
                      Math.sin(
                          this.elapsed * 3.7
                      ) * 0.035

                    : 1;

            this.reactorLight.intensity =

                this.reactorBaseIntensity *
                pulse;
        }

        const budget =
            this.getLightBudget();

        for (
            let i = 0;
            i < this.emergencyLights.length;
            i++
        ) {

            const entry =
                this.emergencyLights[i];

            entry.light.visible =
                i < budget;

            if (entry.light.visible) {

                this.updateEmergencyLight(
                    entry,
                    dt
                );
            }
        }
    }

    // =========================================
    // RESET
    // =========================================

    reset() {

        this.elapsed = 0;

        this.warningActive = false;

        this.random = createRandom(
            this.settings.seed
        );

        for (const entry of this.emergencyLights) {

            entry.blackoutRemaining = 0;

            entry.nextFailure =
                5 + this.random() * 15;

            entry.light.intensity =

                entry.warningOnly

                    ? 0

                    : entry.baseIntensity;
        }

        if (this.reactorLight) {

            this.reactorLight.intensity =
                this.reactorBaseIntensity;
        }
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            initialized:
                this.initialized,

            profile:
                this.profileName,

            enabled:
                this.enabled,

            quality:
                this.quality,

            warningActive:
                this.warningActive,

            environmentReady:
                Boolean(this.environmentTarget),

            emergencyLights:
                this.emergencyLights.length,

            activeEmergencyLights:

                this.emergencyLights.filter(
                    entry =>
                        entry.light.visible &&
                        entry.light.intensity > 0
                ).length,

            reactorIntensity:
                this.reactorLight?.intensity ?? 0,

            shadowsEnabled:
                this.keyLight?.castShadow ?? false,

            exposure:
                this.renderer.toneMappingExposure,

            flickerEnabled:
                this.settings.flickerEnabled
        };
    }

    // =========================================
    // CLEANUP
    // =========================================

    dispose() {

        if (this.disposed) {

            return;
        }

        this.disposed = true;

        this.enabled = false;

        this.clearEmergencyLights();

        this.keyLight?.shadow?.dispose();

        this.root.traverse(object => {

            if (object.isLight) {

                object.dispose?.();
            }
        });

        this.scene.remove(
            this.root
        );

        this.root.clear();

        // Restore the original environment.

        if (this.previousState) {

            this.scene.background =
                this.previousState.background;

            this.scene.fog =
                this.previousState.fog;

            this.scene.environment =
                this.previousState.environment;

            this.scene.environmentIntensity =
                this.previousState.environmentIntensity;

            this.renderer.toneMappingExposure =
                this.previousState.exposure;
        }

        this.restoreOriginalLights();

        this.environmentTarget?.dispose();

        this.pmremGenerator?.dispose();

        this.environmentTarget = null;

        this.pmremGenerator = null;

        this.initialized = false;
    }
}

// =============================================
// FACTORY
// =============================================

export function createIndustrialEnvironment(
    sceneManager,
    options = {}
) {

    const environment =
        new IndustrialEnvironment(
            sceneManager,
            options
        );

    return environment.initialize();
}
