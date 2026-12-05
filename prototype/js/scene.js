
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * Three.js rendering infrastructure.
 * Industrial material integration.
 * Atmospheric environment lighting.
 * Cinematic perspective camera.
 * Responsive viewport.
 * Adaptive rendering quality.
 * Optimized shadow-free rendering.
 */

import * as THREE from "../vendor/three.module.js";

import { CONFIG } from "./config.js";

import {
    createIndustrialMaterials
} from "./materials.js";

import {
    createIndustrialEnvironment
} from "./environment.js";

export { THREE };

// =============================================
// SCENE MANAGER
// =============================================

export class SceneManager {

    constructor(container) {

        if (!container) {
            throw new Error(
                "Rendering container not found."
            );
        }

        this.container = container;

        this.width = 1;
        this.height = 1;

        this.fps = 60;
        this.frameCount = 0;
        this.frameTime = 0;

        this.lowFPSDuration = 0;
        this.highFPSDuration = 0;

        this.disposed = false;
        this.contextLost = false;

        this.materials = null;
        this.industrialEnvironment = null;

        // Real-time shadow rendering is disabled
        // at every quality level.
        //
        // Industrial architecture, materials,
        // reflections and lighting remain enabled.

        this.qualityLevels = [
            {
                pixelRatio: 1,
                shadows: false,
                name: "LOW"
            },
            {
                pixelRatio: 1.25,
                shadows: false,
                name: "MEDIUM"
            },
            {
                pixelRatio:
                    CONFIG.rendering.maximumPixelRatio,

                shadows: false,
                name: "HIGH"
            }
        ];

        this.qualityIndex = 2;

        this.createScene();
        this.createRenderer();
        this.createCamera();
        this.createMaterials();
        this.createLighting();
        this.applyQuality();
        this.bindEvents();
        this.resize();
    }

    // =========================================
    // SCENE
    // =========================================

    createScene() {

        this.scene = new THREE.Scene();

        this.scene.background =
            new THREE.Color(
                CONFIG.rendering.backgroundColor
            );

        this.scene.fog =
            new THREE.Fog(
                CONFIG.rendering.fogColor,
                CONFIG.rendering.fogNear,
                CONFIG.rendering.fogFar
            );

        this.environment = new THREE.Group();
        this.environment.name = "Environment";

        this.arena = new THREE.Group();
        this.arena.name = "Arena";

        this.players = new THREE.Group();
        this.players.name = "Players";

        this.projectiles = new THREE.Group();
        this.projectiles.name = "Projectiles";

        this.effects = new THREE.Group();
        this.effects.name = "Effects";

        this.scene.add(
            this.environment,
            this.arena,
            this.players,
            this.projectiles,
            this.effects
        );
    }

    // =========================================
    // RENDERER
    // =========================================

    createRenderer() {

        this.renderer =
            new THREE.WebGLRenderer({

                antialias:
                    CONFIG.rendering.antialias,

                alpha: false,

                powerPreference:
                    "high-performance",

                stencil: false,

                depth: true
            });

        this.renderer.outputColorSpace =
            THREE.SRGBColorSpace;

        this.renderer.toneMapping =
            THREE.ACESFilmicToneMapping;

        this.renderer.toneMappingExposure =
            CONFIG.rendering.toneMappingExposure;

        // Prevent expensive shadow-map passes.

        this.renderer.shadowMap.enabled = false;

        this.renderer.shadowMap.type =
            THREE.PCFSoftShadowMap;

        this.renderer.shadowMap.autoUpdate = false;

        this.renderer.shadowMap.needsUpdate = false;

        this.renderer.setClearColor(
            CONFIG.rendering.backgroundColor,
            1
        );

        const canvas =
            this.renderer.domElement;

        canvas.id =
            "ricochet-3d-canvas";

        canvas.style.display =
            "block";

        canvas.style.width =
            "100%";

        canvas.style.height =
            "100%";

        canvas.style.touchAction =
            "none";

        this.container.appendChild(canvas);
    }

    // =========================================
    // SHADOW OPTIMIZATION
    // =========================================

    disableRealtimeShadows() {

        if (!this.renderer) {
            return;
        }

        this.renderer.shadowMap.enabled = false;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = false;

        // The industrial environment can change
        // light settings when quality or profiles
        // change. Prevent those settings from
        // restoring real-time shadow rendering.

        this.scene.traverse(object => {

            if (object.isLight) {
                object.castShadow = false;
            }
        });
    }

    // =========================================
    // INDUSTRIAL MATERIAL ENGINE
    // =========================================

    createMaterials() {

        this.materials =
            createIndustrialMaterials(

                this.renderer,

                {
                    textureSize: 512,
                    seed: 728491
                }
            );

        // Materials are generated on demand.
        // Avoid generating unused textures
        // during initial application startup.
    }

    getMaterial(name, options = {}) {

        return this.materials.get(
            name,
            options
        );
    }

    getLightMaterial(
        color = 0xffb45c,
        intensity = 2
    ) {

        return this.materials.getLightMaterial(
            color,
            intensity
        );
    }

    getMaterialStats() {

        return this.materials?.getStats() ?? null;
    }

    // =========================================
    // CAMERA CREATION
    // =========================================

    createCamera() {

        this.cameraTarget =
            new THREE.Vector3(
                0,
                CONFIG.world.platformElevation,
                0
            );

        this.cameraElevation =
            CONFIG.camera.combatElevation;

        this.cameraDistance =
            CONFIG.camera.combatDistance;

        this.cameraFieldOfView =
            CONFIG.camera.fieldOfView ?? 35;

        this.cameraViewHeight =
            CONFIG.camera.combatViewHeight;

        this.camera = this.buildCamera(
            CONFIG.camera.type
        );

        this.setCameraElevation(
            this.cameraElevation,
            this.cameraDistance
        );
    }

    buildCamera(type) {

        const aspect = Math.max(
            0.01,
            this.width / this.height
        );

        if (type === "orthographic") {

            const viewHeight =
                this.cameraViewHeight;

            const viewWidth =
                viewHeight * aspect;

            const camera =
                new THREE.OrthographicCamera(
                    -viewWidth / 2,
                    viewWidth / 2,
                    viewHeight / 2,
                    -viewHeight / 2,
                    CONFIG.camera.near,
                    CONFIG.camera.far
                );

            camera.name =
                "Orthographic Camera";

            return camera;
        }

        const camera =
            new THREE.PerspectiveCamera(
                this.cameraFieldOfView,
                aspect,
                CONFIG.camera.near,
                CONFIG.camera.far
            );

        camera.name =
            "Cinematic Perspective Camera";

        return camera;
    }

    // =========================================
    // CAMERA PROJECTION
    // =========================================

    setCameraProjection(type) {

        const nextType =
            type === "orthographic"
                ? "orthographic"
                : "perspective";

        if (
            nextType === "perspective" &&
            this.camera.isPerspectiveCamera
        ) {
            return this.camera;
        }

        if (
            nextType === "orthographic" &&
            this.camera.isOrthographicCamera
        ) {
            return this.camera;
        }

        const previous =
            this.camera;

        const next =
            this.buildCamera(nextType);

        next.position.copy(
            previous.position
        );

        next.quaternion.copy(
            previous.quaternion
        );

        next.up.copy(
            previous.up
        );

        next.layers.mask =
            previous.layers.mask;

        next.updateMatrixWorld(true);

        this.camera = next;

        this.resize();

        return this.camera;
    }

    getCameraProjection() {

        return this.camera.isPerspectiveCamera
            ? "perspective"
            : "orthographic";
    }

    // =========================================
    // CAMERA ELEVATION
    // =========================================

    setCameraElevation(
        degrees,
        distance = this.cameraDistance
    ) {

        if (!Number.isFinite(degrees)) {
            return;
        }

        const minimum =
            CONFIG.camera.minimumElevation ?? 15;

        const maximum =
            CONFIG.camera.maximumElevation ?? 85;

        this.cameraElevation =
            THREE.MathUtils.clamp(
                degrees,
                minimum,
                maximum
            );

        this.cameraDistance =
            THREE.MathUtils.clamp(

                Number.isFinite(distance)
                    ? distance
                    : CONFIG.camera.combatDistance,

                CONFIG.camera.minimumDistance ?? 20,

                CONFIG.camera.maximumDistance ?? 180
            );

        const angle =
            THREE.MathUtils.degToRad(
                this.cameraElevation
            );

        this.camera.position.set(

            this.cameraTarget.x,

            this.cameraTarget.y +
                Math.sin(angle) *
                this.cameraDistance,

            this.cameraTarget.z +
                Math.cos(angle) *
                this.cameraDistance
        );

        this.camera.up.set(
            0,
            1,
            0
        );

        this.camera.lookAt(
            this.cameraTarget
        );

        this.camera.updateMatrixWorld(true);
    }

    // =========================================
    // FIELD OF VIEW
    // =========================================

    setCameraFieldOfView(degrees) {

        if (!Number.isFinite(degrees)) {
            return;
        }

        this.cameraFieldOfView =
            THREE.MathUtils.clamp(

                degrees,

                CONFIG.camera.minimumFieldOfView ?? 20,

                CONFIG.camera.maximumFieldOfView ?? 65
            );

        if (this.camera.isPerspectiveCamera) {

            this.camera.fov =
                this.cameraFieldOfView;

            this.camera.updateProjectionMatrix();
        }
    }

    setCameraViewHeight(height) {

        if (
            !Number.isFinite(height) ||
            height <= 0
        ) {
            return;
        }

        this.cameraViewHeight = height;

        if (this.camera.isOrthographicCamera) {

            this.updateProjection();
        }
    }

    // =========================================
    // CAMERA FRAMING
    // =========================================

    getArenaFrameDistance(

        elevation = this.cameraElevation,

        fieldOfView = this.cameraFieldOfView,

        padding = CONFIG.camera.framingPadding ?? 1.12

    ) {

        const aspect = Math.max(
            0.01,
            this.width / this.height
        );

        const verticalHalfFov =
            THREE.MathUtils.degToRad(
                fieldOfView / 2
            );

        const tanVertical =
            Math.tan(verticalHalfFov);

        const tanHorizontal =
            tanVertical * aspect;

        const angle =
            THREE.MathUtils.degToRad(
                elevation
            );

        const sinAngle =
            Math.sin(angle);

        const cosAngle =
            Math.cos(angle);

        const radiusX =
            CONFIG.turbine.radiusX;

        const radiusZ =
            CONFIG.turbine.radiusZ;

        const extra =
            CONFIG.player.radius + 0.75;

        const arenaRadiusX =
            (radiusX + extra) * padding;

        const arenaRadiusZ =
            (radiusZ + extra) * padding;

        let requiredDistance = 0;

        const samples = 64;

        for (let i = 0; i < samples; i++) {

            const theta =
                (i / samples) * Math.PI * 2;

            const x =
                Math.cos(theta) *
                arenaRadiusX;

            const z =
                Math.sin(theta) *
                arenaRadiusZ;

            const y =
                CONFIG.player.radius * 2;

            const depthOffset =
                z * cosAngle +
                y * sinAngle;

            const verticalOffset =
                y * cosAngle -
                z * sinAngle;

            const horizontalDistance =
                Math.abs(x) /
                Math.max(
                    0.001,
                    tanHorizontal
                );

            const verticalDistance =
                Math.abs(verticalOffset) /
                Math.max(
                    0.001,
                    tanVertical
                );

            requiredDistance = Math.max(
                requiredDistance,
                depthOffset + horizontalDistance,
                depthOffset + verticalDistance
            );
        }

        return Math.max(
            CONFIG.camera.minimumDistance ?? 20,
            requiredDistance + 1
        );
    }

    // =========================================
    // CAMERA PROJECTION UPDATE
    // =========================================

    updateProjection() {

        if (!this.camera) {
            return;
        }

        const aspect = Math.max(
            0.01,
            this.width / this.height
        );

        if (this.camera.isPerspectiveCamera) {

            this.camera.aspect =
                aspect;

            this.camera.fov =
                this.cameraFieldOfView;

        } else {

            const minimumWidth =
                CONFIG.world.width + 5;

            const viewHeight = Math.max(
                this.cameraViewHeight,
                minimumWidth / aspect
            );

            const viewWidth =
                viewHeight * aspect;

            this.camera.left =
                -viewWidth / 2;

            this.camera.right =
                viewWidth / 2;

            this.camera.top =
                viewHeight / 2;

            this.camera.bottom =
                -viewHeight / 2;
        }

        this.camera.updateProjectionMatrix();
    }

    // =========================================
    // INDUSTRIAL LIGHTING
    // =========================================

    createLighting() {

        this.industrialEnvironment =
            createIndustrialEnvironment(

                this,

                {
                    profile: "turbine",

                    platformElevation:
                        CONFIG.world.platformElevation,

                    shadowMapSize:
                        CONFIG.rendering.shadowMapSize,

                    maximumEmergencyLights: 4,

                    flickerEnabled: true
                }
            );

        // Preserve existing public light references.

        this.ambientLight =
            this.industrialEnvironment.ambientLight;

        this.hemisphereLight =
            this.industrialEnvironment.hemisphereLight;

        this.keyLight =
            this.industrialEnvironment.keyLight;

        this.fillLight =
            this.industrialEnvironment.fillLight;

        this.reactorLight =
            this.industrialEnvironment.reactorLight;

        this.accentLight =
            this.industrialEnvironment.addEmergencyLight(

                {
                    x: 0,

                    y: CONFIG.world.platformElevation - 2,

                    z: 8
                },

                {
                    color: 0xff9a48,
                    intensity: 5,
                    distance: 14,
                    flicker: false
                }
            );

        this.disableRealtimeShadows();
    }

    // =========================================
    // ENVIRONMENT CONTROLS
    // =========================================

    setEnvironmentProfile(name) {

        this.industrialEnvironment?.setProfile(
            name
        );

        this.disableRealtimeShadows();
    }

    setEnvironmentWarning(active) {

        this.industrialEnvironment?.setWarning(
            active
        );
    }

    setEnvironmentFlicker(enabled) {

        this.industrialEnvironment?.setFlickerEnabled(
            enabled
        );
    }

    getEnvironmentState() {

        return this.industrialEnvironment
            ?.getState() ?? null;
    }

    addEmergencyLight(
        position,
        options = {}
    ) {

        const light =
            this.industrialEnvironment
                ?.addEmergencyLight(
                    position,
                    options
                ) ?? null;

        this.disableRealtimeShadows();

        return light;
    }

    // =========================================
    // RESPONSIVE VIEWPORT
    // =========================================

    resize() {

        if (this.disposed) {
            return;
        }

        const bounds =
            this.container.getBoundingClientRect();

        this.width = Math.max(
            1,
            Math.floor(bounds.width)
        );

        this.height = Math.max(
            1,
            Math.floor(bounds.height)
        );

        this.updateProjection();

        this.renderer.setSize(
            this.width,
            this.height,
            false
        );
    }

    getViewport() {

        return {

            width:
                this.width,

            height:
                this.height,

            aspect:
                this.width / this.height
        };
    }

    // =========================================
    // GRAPHICS QUALITY
    // =========================================

    applyQuality() {

        const quality =
            this.qualityLevels[
                this.qualityIndex
            ];

        const pixelRatio = Math.min(
            window.devicePixelRatio || 1,
            quality.pixelRatio
        );

        this.renderer.setPixelRatio(
            pixelRatio
        );

        const shadowsChanged =
            this.renderer.shadowMap.enabled;

        // Apply environmental quality settings
        // before enforcing the shadow policy.

        this.industrialEnvironment?.setQuality(
            quality.name
        );

        this.disableRealtimeShadows();

        if (shadowsChanged) {

            this.scene.traverse(object => {

                if (!object.material) {
                    return;
                }

                const materials =
                    Array.isArray(object.material)
                        ? object.material
                        : [object.material];

                for (const material of materials) {

                    material.needsUpdate = true;
                }
            });
        }

        this.resize();
    }

    setQuality(level) {

        if (!Number.isFinite(level)) {
            return;
        }

        const next =
            THREE.MathUtils.clamp(
                Math.round(level),
                0,
                this.qualityLevels.length - 1
            );

        if (next === this.qualityIndex) {
            return;
        }

        this.qualityIndex = next;

        this.lowFPSDuration = 0;
        this.highFPSDuration = 0;

        this.applyQuality();
    }

    getQuality() {

        return this.qualityLevels[
            this.qualityIndex
        ].name;
    }

    // =========================================
    // PERFORMANCE MONITORING
    // =========================================

    updatePerformance(deltaTime) {

        if (
            !Number.isFinite(deltaTime) ||
            deltaTime <= 0 ||
            deltaTime > 0.25
        ) {
            return;
        }

        this.frameCount++;

        this.frameTime += deltaTime;

        if (this.frameTime >= 0.5) {

            const measuredFPS =
                this.frameCount /
                this.frameTime;

            this.fps =
                THREE.MathUtils.lerp(
                    this.fps,
                    measuredFPS,
                    0.35
                );

            this.frameCount = 0;
            this.frameTime = 0;
        }

        if (!CONFIG.rendering.adaptiveQuality) {
            return;
        }

        if (this.fps < 42) {

            this.lowFPSDuration +=
                deltaTime;

            this.highFPSDuration = 0;

        } else if (this.fps > 58) {

            this.highFPSDuration +=
                deltaTime;

            this.lowFPSDuration = 0;

        } else {

            this.lowFPSDuration = 0;
            this.highFPSDuration = 0;
        }

        if (
            this.lowFPSDuration >= 3 &&
            this.qualityIndex > 0
        ) {

            this.setQuality(
                this.qualityIndex - 1
            );
        }

        if (
            this.highFPSDuration >= 15 &&
            this.qualityIndex <
                this.qualityLevels.length - 1
        ) {

            this.setQuality(
                this.qualityIndex + 1
            );
        }
    }

    getPerformance() {

        const info =
            this.renderer.info;

        return {

            fps:
                Math.round(this.fps),

            quality:
                this.getQuality(),

            pixelRatio:
                this.renderer.getPixelRatio(),

            shadowsEnabled:
                this.renderer.shadowMap.enabled,

            shadowAutoUpdate:
                this.renderer.shadowMap.autoUpdate,

            shadowMode:
                "DISABLED",

            drawCalls:
                info.render.calls,

            triangles:
                info.render.triangles,

            geometries:
                info.memory.geometries,

            textures:
                info.memory.textures,

            projection:
                this.getCameraProjection(),

            industrialMaterials:
                this.getMaterialStats(),

            industrialEnvironment:
                this.getEnvironmentState()
        };
    }

    // =========================================
    // FRAME RENDERING
    // =========================================

    render(deltaTime = 1 / 60) {

        if (
            this.disposed ||
            this.contextLost
        ) {
            return;
        }

        this.updatePerformance(
            deltaTime
        );

        this.industrialEnvironment?.update(
            deltaTime
        );

        // Final lightweight safeguard.
        // Do not traverse the scene every frame.
        // Prevent shadow rendering even if another
        // component attempts to enable it.

        this.renderer.shadowMap.enabled = false;

        this.renderer.shadowMap.autoUpdate = false;

        this.renderer.shadowMap.needsUpdate = false;

        this.renderer.render(
            this.scene,
            this.camera
        );
    }

    // =========================================
    // EVENT HANDLING
    // =========================================

    bindEvents() {

        this.handleResize = () => {

            this.resize();
        };

        this.handleContextLost = event => {

            event.preventDefault();

            this.contextLost = true;

            console.warn(
                "Ricochet: WebGL context lost."
            );
        };

        this.handleContextRestored = () => {

            try {

                // Rebuild the procedural reflection
                // map after GPU context recovery.

                this.industrialEnvironment
                    ?.createEnvironmentMap();

                this.contextLost = false;

                this.applyQuality();

                console.info(
                    "Ricochet: WebGL context restored."
                );

            } catch (error) {

                this.contextLost = true;

                console.error(
                    "Ricochet: WebGL recovery failed.",
                    error
                );
            }
        };

        window.addEventListener(
            "resize",
            this.handleResize
        );

        if (
            typeof ResizeObserver !==
                "undefined"
        ) {

            this.resizeObserver =
                new ResizeObserver(
                    this.handleResize
                );

            this.resizeObserver.observe(
                this.container
            );
        }

        const canvas =
            this.renderer.domElement;

        canvas.addEventListener(
            "webglcontextlost",
            this.handleContextLost
        );

        canvas.addEventListener(
            "webglcontextrestored",
            this.handleContextRestored
        );
    }

    // =========================================
    // CLEANUP
    // =========================================

    dispose() {

        if (this.disposed) {
            return;
        }

        this.disposed = true;

        window.removeEventListener(
            "resize",
            this.handleResize
        );

        this.resizeObserver?.disconnect();

        const canvas =
            this.renderer.domElement;

        canvas.removeEventListener(
            "webglcontextlost",
            this.handleContextLost
        );

        canvas.removeEventListener(
            "webglcontextrestored",
            this.handleContextRestored
        );

        // Dispose the reflection render target
        // and lighting resources first.

        this.industrialEnvironment?.dispose();

        const geometries = new Set();
        const materials = new Set();
        const textures = new Set();

        // Identify resources owned by the
        // industrial material library.

        const sharedMaterials = new Set(
            this.materials
                ?.materialCache.values() ?? []
        );

        const sharedTextures =
            this.materials?.ownedTextures ??
            new Set();

        this.scene.traverse(object => {

            if (object.geometry) {

                geometries.add(
                    object.geometry
                );
            }

            if (!object.material) {
                return;
            }

            const list =
                Array.isArray(object.material)
                    ? object.material
                    : [object.material];

            for (const material of list) {

                if (!sharedMaterials.has(material)) {

                    materials.add(material);
                }

                for (
                    const value of
                    Object.values(material)
                ) {

                    if (
                        value?.isTexture &&
                        !sharedTextures.has(value)
                    ) {

                        textures.add(value);
                    }
                }
            }
        });

        if (
            this.scene.background?.isTexture &&
            !sharedTextures.has(
                this.scene.background
            )
        ) {

            textures.add(
                this.scene.background
            );
        }

        if (
            this.scene.environment?.isTexture &&
            !sharedTextures.has(
                this.scene.environment
            )
        ) {

            textures.add(
                this.scene.environment
            );
        }

        for (const geometry of geometries) {

            geometry.dispose();
        }

        for (const texture of textures) {

            texture.dispose();
        }

        for (const material of materials) {

            material.dispose();
        }

        this.materials?.dispose();

        this.scene.clear();

        this.renderer.dispose();

        canvas.remove();

        this.materials = null;
        this.industrialEnvironment = null;
    }
}

// =============================================
// FACTORY
// =============================================

export function createScene(container) {

    return new SceneManager(container);
}
