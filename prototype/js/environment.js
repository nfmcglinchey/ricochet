
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * INDUSTRIAL ENVIRONMENT ENGINE
 *
 * Concentrated arena illumination.
 * Dark industrial surroundings.
 * Improved competitor visibility.
 * Procedural environment reflections.
 * Adaptive emergency lighting.
 * No real-time shadows.
 */

import * as THREE from "../vendor/three.module.js";

const DEFAULTS = Object.freeze({
    backgroundColor: 0x0c0e10,
    fogColor: 0x17191b,
    fogNear: 45,
    fogFar: 135,
    exposure: 1.15,
    environmentIntensity: 0.48,
    ambientIntensity: 0.12,
    hemisphereIntensity: 0.32,
    keyIntensity: 8500,
    fillIntensity: 4200,
    emergencyIntensity: 8,
    reactorIntensity: 18,
    shadowMapSize: 1024,
    platformElevation: 20,
    maximumEmergencyLights: 4,
    flickerEnabled: true,
    seed: 481725
});

export const ENVIRONMENT_PROFILES = Object.freeze({

    turbine: Object.freeze({
        backgroundColor: 0x0c0e10,
        fogColor: 0x17191b,
        skyColor: 0xb8c2cb,
        groundColor: 0x302c27,
        keyColor: 0xfff2df,
        fillColor: 0xd7e7ff,
        reactorColor: 0xff8a35,
        emergencyColor: 0xd52d18,
        environmentIntensity: 0.48,
        exposure: 1.15
    }),

    foundry: Object.freeze({
        backgroundColor: 0x140d0b,
        fogColor: 0x281a14,
        skyColor: 0xb5a69b,
        groundColor: 0x66331c,
        keyColor: 0xffdfbd,
        fillColor: 0xbcc6d0,
        reactorColor: 0xff6018,
        emergencyColor: 0xff3520,
        environmentIntensity: 0.45,
        exposure: 1.12
    }),

    divide: Object.freeze({
        backgroundColor: 0x0d1416,
        fogColor: 0x202b2d,
        skyColor: 0xb1c4c7,
        groundColor: 0x35413b,
        keyColor: 0xe5efee,
        fillColor: 0xb8d0df,
        reactorColor: 0x8ab7b8,
        emergencyColor: 0xc58b30,
        environmentIntensity: 0.55,
        exposure: 1.15
    }),

    fracture: Object.freeze({
        backgroundColor: 0x11181e,
        fogColor: 0x29333c,
        skyColor: 0xc5d8e4,
        groundColor: 0x454b50,
        keyColor: 0xf0f5fa,
        fillColor: 0xb4d1eb,
        reactorColor: 0x9cc8de,
        emergencyColor: 0xcf4b24,
        environmentIntensity: 0.60,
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
// INDUSTRIAL ENVIRONMENT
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
            ...ENVIRONMENT_PROFILES[this.profileName]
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
        this.root.name = "Industrial Environment Lighting";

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

        this.reactorPosition = new THREE.Vector3(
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
            this.disableRealtimeShadows();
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

    capturePreviousState() {

        this.previousState = {
            background: this.scene.background,
            fog: this.scene.fog,
            environment: this.scene.environment,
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

                if (parent === this.root) return;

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

    disableRealtimeShadows() {

        if (this.renderer.shadowMap) {

            this.renderer.shadowMap.enabled = false;
            this.renderer.shadowMap.autoUpdate = false;
            this.renderer.shadowMap.needsUpdate = false;
        }

        this.root.traverse(object => {

            if (object.isLight) {
                object.castShadow = false;
            }
        });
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
    // PROCEDURAL ENVIRONMENT REFLECTIONS
    // =========================================

    createEnvironmentMap() {

        const studio = new THREE.Scene();

        studio.background = new THREE.Color(
            0x24272a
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

            // Bright overhead industrial fixtures.

            addPanel(
                14,
                22,
                { x: -3, y: 14, z: 1 },
                this.profile.skyColor,
                3.2
            );

            // Warm reflected steel.

            addPanel(
                8,
                15,
                { x: -13, y: 4, z: 3 },
                this.profile.keyColor,
                0.85
            );

            // Cool competitor rim reflections.

            addPanel(
                10,
                18,
                { x: 14, y: 3, z: -5 },
                this.profile.fillColor,
                1.4
            );

            // Dark structural surroundings.

            addPanel(
                22,
                20,
                { x: 0, y: 0, z: -15 },
                0x343331,
                0.18
            );

            // Minimal floor reflection.

            addPanel(
                30,
                30,
                { x: 0, y: -12, z: 0 },
                this.profile.groundColor,
                0.10
            );

            // Narrow highlights for mechanical surfaces.

            for (let i = 0; i < 3; i++) {

                addPanel(
                    0.7,
                    12,
                    {
                        x: -7 + i * 7,
                        y: 10,
                        z: -2
                    },
                    0xfff2df,
                    4.5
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

        // Low global illumination.
        // Structural surfaces remain visible,
        // but no longer compete with the arena.

        this.ambientLight =
            new THREE.AmbientLight(
                0xd5dce4,
                Math.min(
                    this.settings.ambientIntensity,
                    0.15
                )
            );

        this.root.add(this.ambientLight);

        this.hemisphereLight =
            new THREE.HemisphereLight(
                this.profile.skyColor,
                this.profile.groundColor,
                Math.min(
                    this.settings.hemisphereIntensity,
                    0.40
                )
            );

        this.root.add(this.hemisphereLight);

        // Main arena floodlight.
        // Localized illumination replaces
        // the previous global directional light.
        //
        // Distance attenuation reduces lighting
        // on the floor and surrounding facility.

        const keyIntensity =
            this.settings.keyIntensity > 100
                ? this.settings.keyIntensity
                : this.settings.keyIntensity * 2500;

        this.keyLight = new THREE.SpotLight(
            this.profile.keyColor,
            keyIntensity,
            85,
            Math.PI / 4,
            0.45,
            2
        );

        this.keyLight.position.set(
            -8,
            elevation + 35,
            5
        );

        this.keyLight.target.position.set(
            0,
            elevation,
            0
        );

        this.keyLight.castShadow = false;

        this.root.add(
            this.keyLight,
            this.keyLight.target
        );

        // Opposing floodlight.
        // Neutral illumination preserves
        // player identification colors.

        const fillIntensity =
            this.settings.fillIntensity > 100
                ? this.settings.fillIntensity
                : this.settings.fillIntensity * 3650;

        this.fillLight = new THREE.SpotLight(
            this.profile.fillColor,
            fillIntensity,
            65,
            Math.PI / 3.5,
            0.55,
            2
        );

        this.fillLight.position.set(
            7,
            elevation + 25,
            -10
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

        // Reactor glow beneath the arena.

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

        this.root.add(this.reactorLight);

        this.disableRealtimeShadows();
    }

    // =========================================
    // EMERGENCY LIGHTS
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
            phase: this.random() * Math.PI * 2,
            flicker: options.flicker ?? true,
            warningOnly: options.warningOnly ?? false,
            malfunctioning:
                options.malfunctioning ?? false,
            blackoutRemaining: 0,
            nextFailure: 3 + this.random() * 12,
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

        if (!Number.isFinite(value)) return;

        this.reactorBaseIntensity =
            Math.max(0, value);

        if (this.reactorLight) {

            this.reactorLight.intensity =
                this.reactorBaseIntensity;
        }
    }

    setReactorColor(color) {

        this.reactorLight?.color.set(color);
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

        this.disableRealtimeShadows();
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

        this.disableRealtimeShadows();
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
            clamp(multiplier, 0, 1.6);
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

        const currentQuality =
            this.sceneManager.getQuality?.();

        if (
            typeof currentQuality === "string" &&
            currentQuality.toUpperCase() !==
                this.quality
        ) {
            this.setQuality(currentQuality);
        }

        // Never permit the adaptive quality
        // system to reactivate real-time shadows.

        if (this.renderer.shadowMap.enabled) {
            this.disableRealtimeShadows();
        }

        if (this.keyLight) {
            this.keyLight.castShadow = false;
        }

        if (this.fillLight) {
            this.fillLight.castShadow = false;
        }

        // Keep primary arena lighting stable.
        // Only environmental fixtures fluctuate.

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

        this.disableRealtimeShadows();
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {
            initialized: this.initialized,
            profile: this.profileName,
            enabled: this.enabled,
            quality: this.quality,
            warningActive: this.warningActive,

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

            shadowsEnabled: false,

            exposure:
                this.renderer.toneMappingExposure,

            flickerEnabled:
                this.settings.flickerEnabled,

            lightingMode:
                "LOCALIZED_INDUSTRIAL",

            keyIntensity:
                this.keyLight?.intensity ?? 0,

            fillIntensity:
                this.fillLight?.intensity ?? 0,

            environmentIntensity:
                this.scene.environmentIntensity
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

        this.root.traverse(object => {

            if (object.isLight) {

                object.shadow?.dispose?.();

                object.dispose?.();
            }
        });

        this.scene.remove(this.root);

        this.root.clear();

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
