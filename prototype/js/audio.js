
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * Recorded spatial audio engine.
 *
 * Features:
 * - Recorded sound asset library
 * - Randomized sound variations
 * - Spatial positioning
 * - Doppler processing
 * - Industrial environmental ambience
 * - Mobile audio recovery
 * - Round-independent audio lifecycle
 * - Dynamic impact intensity
 * - Automatic resource cleanup
 * - Graceful missing-asset handling
 */

import { CONFIG } from "./config.js";

const A = CONFIG.audio;
const F = CONFIG.falling;
const W = CONFIG.world;

const SPEED_OF_SOUND = 343;

const AUDIO_ROOT = new URL(
    "../assets/audio/",
    import.meta.url
);

const SETTINGS = Object.freeze({

    maximumActiveSounds: 32,

    maximumFallingVoices: 4,

    referenceDistance: 18,

    maximumDistance: 150,

    rolloffFactor: 0.65,

    recoveryInterval: 1,

    listenerUpdateInterval: 1 / 30,

    masterFade: 0.035,

    ambienceFade: 0.8,

    maximumAssetBytes: 12 * 1024 * 1024,

    fetchTimeout: 12000,

    loadingConcurrency: 4
});

// =============================================
// RECORDED SOUND LIBRARY
// =============================================

export const AUDIO_LIBRARY = Object.freeze({

    fire: [

        "weapons/fire-01.mp3",
        "weapons/fire-02.mp3",
        "weapons/fire-03.mp3",
        "weapons/fire-04.mp3"
    ],

    collision: [

        "impacts/metal-01.mp3",
        "impacts/metal-02.mp3",
        "impacts/metal-03.mp3",
        "impacts/metal-04.mp3"
    ],

    projectileHit: [

        "impacts/projectile-01.mp3",
        "impacts/projectile-02.mp3",
        "impacts/projectile-03.mp3"
    ],

    ricochet: [

        "impacts/ricochet-01.mp3",
        "impacts/ricochet-02.mp3",
        "impacts/ricochet-03.mp3",
        "impacts/ricochet-04.mp3"
    ],

    fallImpact: [

        "impacts/heavy-01.mp3",
        "impacts/heavy-02.mp3",
        "impacts/heavy-03.mp3"
    ],

    scream: [

        "voices/fall-01.mp3",
        "voices/fall-02.mp3",
        "voices/fall-03.mp3",
        "voices/fall-04.mp3",
        "voices/fall-05.mp3",
        "voices/fall-06.mp3"
    ],

    ambience: [

        "environment/reactor-loop.mp3"
    ],

    countdown: [

        "interface/countdown.mp3"
    ],

    start: [

        "interface/start.mp3"
    ],

    win: [

        "interface/victory.mp3"
    ],

    loss: [

        "interface/defeat.mp3"
    ],

    protectedHit: [

        "interface/protected.mp3"
    ],

    bankShot: [

        "interface/bank-shot.mp3"
    ],

    doubleRicochet: [

        "interface/double-ricochet.mp3"
    ]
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

function random(minimum, maximum) {

    return minimum +
        Math.random() * (maximum - minimum);
}

function number(value, fallback = 0) {

    const result = Number(value);

    return Number.isFinite(result)
        ? result
        : fallback;
}

function volume(value, fallback = 1) {

    return clamp(
        number(value, fallback),
        0,
        1
    );
}

function disconnect(node) {

    try {
        node?.disconnect();
    } catch {}
}

function stop(source, time) {

    try {

        if (time === undefined) {
            source?.stop();
        } else {
            source?.stop(time);
        }

    } catch {}
}

function positionOf(position) {

    return {

        x: number(position?.x),

        y: number(
            position?.y,
            W.platformElevation
        ),

        z: number(position?.z)
    };
}

// =============================================
// AUDIO ENGINE
// =============================================

export class AudioEngine {

    constructor(sceneManager, playerManager) {

        this.sceneManager = sceneManager;

        this.playerManager = playerManager;

        this.context = null;

        this.initialized = false;

        this.initializing = null;

        this.recovering = null;

        this.disposed = false;

        this.enabled = A.enabled !== false;

        this.muted = false;

        this.paused = false;

        this.masterVolume =
            volume(A.masterVolume, 0.65);

        this.effectsVolume =
            volume(A.effectsVolume, 0.8);

        this.environmentVolume =
            volume(A.environmentVolume, 0.3);

        this.voiceVolume =
            volume(A.voiceVolume, 0.8);

        this.spatialAudio =
            A.spatialAudio !== false;

        this.dopplerEnabled =
            A.dopplerEffect !== false;

        this.maximumActiveSounds =
            SETTINGS.maximumActiveSounds;

        this.activeSounds = new Set();

        this.fallingVoices = new Map();

        this.completedVoices = new Set();

        this.lastSoundTimes = new Map();

        this.lastVariants = new Map();

        this.buffers = new Map();

        this.failedAssets = new Set();

        this.assetErrors = new Map();

        this.assetControllers = new Set();

        this.loadingPromise = null;

        this.assetsLoaded = false;

        this.assetsLoading = false;

        this.ambience = null;

        this.listeners = [];

        this.previousListenerPosition = null;

        this.listenerPosition = {

            x: 0,

            y: W.platformElevation,

            z: 0
        };

        this.listenerVelocity = {

            x: 0,

            y: 0,

            z: 0
        };

        this.recoveryTimer = 0;

        this.listenerTimer = 0;

        this.roundGeneration = 0;

        this.playedSoundCount = 0;

        this.droppedSoundCount = 0;

        this.missingSoundCount = 0;

        this.recoveryCount = 0;

        this.lastError = null;

        this.bindUnlockEvents();
    }

    // =========================================
    // EVENT LISTENERS
    // =========================================

    listen(target, type, handler, options) {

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

    bindUnlockEvents() {

        this.unlockHandler = () => {

            if (!this.enabled || this.disposed) {
                return;
            }

            if (
                !this.context ||
                this.context.state !== "running"
            ) {

                this.unlock().catch(error => {

                    this.recordError(error);
                });
            }
        };

        for (const type of [

            "pointerdown",

            "pointerup",

            "touchend",

            "keydown",

            "click"

        ]) {

            this.listen(

                document,

                type,

                this.unlockHandler,

                {
                    passive: true,
                    capture: true
                }
            );
        }

        this.visibilityHandler = () => {

            if (this.disposed) return;

            if (document.hidden) {

                this.stopAllEffects();

                this.stopFallingVoices();

                this.stopAmbience();

                this.previousListenerPosition = null;

                if (
                    this.context?.state === "running"
                ) {

                    this.context.suspend()
                        .catch(() => {});
                }

            } else {

                this.recoveryTimer = 0;

                this.recoverAudio()
                    .catch(() => {});
            }
        };

        this.listen(

            document,

            "visibilitychange",

            this.visibilityHandler
        );

        this.listen(

            window,

            "pageshow",

            () => {

                this.recoveryTimer = 0;

                this.recoverAudio()
                    .catch(() => {});
            }
        );

        this.listen(

            window,

            "focus",

            () => {

                this.recoverAudio()
                    .catch(() => {});
            }
        );
    }

    recordError(error) {

        this.lastError =

            error?.message ||

            String(error);

        console.warn(

            "Ricochet audio:",

            this.lastError
        );
    }

    // =========================================
    // INITIALIZATION
    // =========================================

    async unlock() {

        if (
            this.disposed ||
            !this.enabled
        ) {

            return false;
        }

        if (this.initializing) {

            return this.initializing;
        }

        const pending =
            this.initializeAudio();

        this.initializing = pending;

        try {

            return await pending;

        } finally {

            if (this.initializing === pending) {

                this.initializing = null;
            }
        }
    }

    async initializeAudio() {

        if (this.disposed) return false;

        if (
            !this.context ||
            this.context.state === "closed"
        ) {

            const AudioContextClass =

                window.AudioContext ||

                window.webkitAudioContext;

            if (!AudioContextClass) {

                this.lastError =
                    "Web Audio unavailable.";

                return false;
            }

            try {

                this.context =
                    new AudioContextClass({

                        latencyHint: "interactive"
                    });

            } catch {

                this.context =
                    new AudioContextClass();
            }

            this.createAudioGraph();

            this.bindContextEvents();

            this.buffers.clear();

            this.failedAssets.clear();

            this.assetErrors.clear();

            this.assetsLoaded = false;
        }

        if (
            this.context.state !== "running"
        ) {

            try {

                await this.context.resume();

            } catch (error) {

                this.recordError(error);

                return false;
            }
        }

        if (this.disposed) return false;

        this.initialized =

            this.context.state === "running";

        this.updateVolumes();

        if (this.initialized) {

            this.updateListener(0);

            this.loadAssets()
                .catch(error => {

                    this.recordError(error);
                });

            if (!this.paused) {

                this.startAmbience();
            }
        }

        return this.initialized;
    }

    bindContextEvents() {

        const context = this.context;

        context.onstatechange = () => {

            if (
                this.disposed ||
                this.context !== context
            ) {

                return;
            }

            this.initialized =

                context.state === "running";

            if (this.initialized) {

                this.updateVolumes();

                this.previousListenerPosition = null;

                if (!this.paused) {

                    this.startAmbience();
                }

            } else {

                this.recoveryTimer = 0;
            }
        };
    }

    async recoverAudio() {

        if (
            this.disposed ||
            !this.enabled ||
            this.paused ||
            document.hidden ||
            !this.context
        ) {

            return false;
        }

        if (
            this.context.state === "running"
        ) {

            this.initialized = true;

            this.updateVolumes();

            this.startAmbience();

            return true;
        }

        if (this.recovering) {

            return this.recovering;
        }

        const pending = (async () => {

            try {

                const ready =
                    await this.unlock();

                if (ready) {

                    this.recoveryCount++;

                    this.updateVolumes();

                    this.startAmbience();
                }

                return ready;

            } catch {

                return false;
            }
        })();

        this.recovering = pending;

        try {

            return await pending;

        } finally {

            if (this.recovering === pending) {

                this.recovering = null;
            }
        }
    }

    isReady() {

        return (

            !this.disposed &&

            this.enabled &&

            this.context?.state === "running" &&

            Boolean(this.masterGain)
        );
    }

    // =========================================
    // AUDIO GRAPH
    // =========================================

    createAudioGraph() {

        const ctx = this.context;

        this.masterGain = ctx.createGain();

        this.effectsGain = ctx.createGain();

        this.environmentGain = ctx.createGain();

        this.voiceGain = ctx.createGain();

        this.compressor =
            ctx.createDynamicsCompressor();

        this.limiter =
            ctx.createDynamicsCompressor();

        this.masterGain.gain.value = 0;

        this.compressor.threshold.value = -18;

        this.compressor.knee.value = 15;

        this.compressor.ratio.value = 3;

        this.compressor.attack.value = 0.004;

        this.compressor.release.value = 0.18;

        this.limiter.threshold.value = -2;

        this.limiter.knee.value = 0;

        this.limiter.ratio.value = 20;

        this.limiter.attack.value = 0.001;

        this.limiter.release.value = 0.08;

        this.effectsGain.connect(
            this.masterGain
        );

        this.environmentGain.connect(
            this.masterGain
        );

        this.voiceGain.connect(
            this.masterGain
        );

        this.masterGain.connect(
            this.compressor
        );

        this.compressor.connect(
            this.limiter
        );

        this.limiter.connect(
            ctx.destination
        );

        this.updateVolumes();
    }

    setGain(node, value, fade = 0.035) {

        if (
            !node ||
            !this.context ||
            this.context.state === "closed"
        ) {

            return;
        }

        const now =
            this.context.currentTime;

        const parameter = node.gain;

        parameter.cancelScheduledValues(now);

        parameter.setTargetAtTime(

            Math.max(0, value),

            now,

            Math.max(0.001, fade)
        );
    }

    updateVolumes() {

        if (!this.masterGain) return;

        const audible =

            this.enabled &&

            !this.muted &&

            !this.paused &&

            !document.hidden;

        this.setGain(

            this.masterGain,

            audible
                ? this.masterVolume
                : 0,

            SETTINGS.masterFade
        );

        this.setGain(

            this.effectsGain,

            this.effectsVolume
        );

        this.setGain(

            this.environmentGain,

            this.environmentVolume
        );

        this.setGain(

            this.voiceGain,

            this.voiceVolume
        );
    }

    setMasterVolume(value) {

        this.masterVolume = volume(value, 0);

        this.updateVolumes();
    }

    setEffectsVolume(value) {

        this.effectsVolume = volume(value, 0);

        this.updateVolumes();
    }

    setEnvironmentVolume(value) {

        this.environmentVolume = volume(value, 0);

        this.updateVolumes();
    }

    setVoiceVolume(value) {

        this.voiceVolume = volume(value, 0);

        this.updateVolumes();
    }

    setMuted(muted) {

        this.muted = Boolean(muted);

        this.updateVolumes();

        if (this.muted) {

            this.stopAllEffects();

            this.stopFallingVoices();

        } else {

            this.recoverAudio()
                .catch(() => {});
        }
    }

    toggleMute() {

        this.setMuted(!this.muted);

        return this.muted;
    }

    setEnabled(enabled) {

        this.enabled = Boolean(enabled);

        this.updateVolumes();

        if (!this.enabled) {

            this.stopAllEffects();

            this.stopFallingVoices();

            this.stopAmbience();

        } else {

            this.recoverAudio()
                .catch(() => {});
        }
    }

    setPaused(paused) {

        this.paused = Boolean(paused);

        this.updateVolumes();

        if (this.paused) {

            this.stopAllEffects();

            this.stopFallingVoices();

            this.stopAmbience();

        } else {

            this.previousListenerPosition = null;

            this.recoveryTimer = 0;

            this.recoverAudio()
                .catch(() => {});
        }
    }

    // =========================================
    // RECORDED ASSET LOADING
    // =========================================

    async loadAsset(path) {

        if (this.disposed) return null;

        if (this.buffers.has(path)) {

            return this.buffers.get(path);
        }

        if (this.failedAssets.has(path)) {

            return null;
        }

        const context = this.context;

        const controller =
            new AbortController();

        this.assetControllers.add(
            controller
        );

        const timeout = setTimeout(

            () => controller.abort(),

            SETTINGS.fetchTimeout
        );

        try {

            const url =
                new URL(path, AUDIO_ROOT);

            const response = await fetch(

                url,

                {
                    signal: controller.signal,
                    cache: "force-cache"
                }
            );

            if (!response.ok) {

                throw new Error(
                    `HTTP ${response.status}`
                );
            }

            const contentLength = number(

                response.headers.get(
                    "content-length"
                )
            );

            if (
                contentLength >
                SETTINGS.maximumAssetBytes
            ) {

                throw new Error(
                    "Audio asset exceeds size limit."
                );
            }

            const data =
                await response.arrayBuffer();

            if (
                data.byteLength >
                SETTINGS.maximumAssetBytes
            ) {

                throw new Error(
                    "Audio asset exceeds size limit."
                );
            }

            if (
                this.disposed ||
                this.context !== context
            ) {

                return null;
            }

            const buffer =
                await context.decodeAudioData(
                    data
                );

            if (
                this.disposed ||
                this.context !== context
            ) {

                return null;
            }

            this.buffers.set(path, buffer);

            return buffer;

        } catch (error) {

            if (
                !this.disposed &&
                this.context === context
            ) {

                this.failedAssets.add(path);

                this.assetErrors.set(

                    path,

                    error?.message ||
                    String(error)
                );
            }

            return null;

        } finally {

            clearTimeout(timeout);

            this.assetControllers.delete(
                controller
            );
        }
    }

    async loadAssets() {

        if (
            this.disposed ||
            !this.context
        ) {

            return false;
        }

        if (this.assetsLoaded) {

            return true;
        }

        if (this.loadingPromise) {

            return this.loadingPromise;
        }

        const paths = [

            ...new Set(

                Object.values(
                    AUDIO_LIBRARY
                ).flat()
            )
        ];

        this.assetsLoading = true;

        const context = this.context;

        const pending = (async () => {

            let index = 0;

            const worker = async () => {

                while (

                    index < paths.length &&

                    !this.disposed &&

                    this.context === context

                ) {

                    const path = paths[index++];

                    await this.loadAsset(path);

                    if (

                        AUDIO_LIBRARY.ambience
                            .includes(path)

                    ) {

                        this.startAmbience();
                    }
                }
            };

            await Promise.all(

                Array.from(

                    {
                        length:
                            SETTINGS.loadingConcurrency
                    },

                    () => worker()
                )
            );

            if (

                this.disposed ||

                this.context !== context

            ) {

                return false;
            }

            this.assetsLoaded = true;

            this.assetsLoading = false;

            if (this.failedAssets.size > 0) {

                console.info(

                    "Ricochet audio library:",

                    `${this.buffers.size} loaded, ` +

                    `${this.failedAssets.size} unavailable.`
                );
            }

            this.startAmbience();

            return true;
        })();

        this.loadingPromise = pending;

        try {

            return await pending;

        } finally {

            if (this.loadingPromise === pending) {

                this.loadingPromise = null;

                this.assetsLoading = false;
            }
        }
    }

    async reloadAssets() {

        if (this.loadingPromise) {

            await this.loadingPromise;
        }

        this.failedAssets.clear();

        this.assetErrors.clear();

        this.assetsLoaded = false;

        return this.loadAssets();
    }

    getAvailableVariants(category) {

        const paths =
            AUDIO_LIBRARY[category] || [];

        return paths.filter(

            path => this.buffers.has(path)
        );
    }

    selectBuffer(category, fixedIndex = null) {

        const available =
            this.getAvailableVariants(category);

        if (available.length === 0) {

            return null;
        }

        let selected;

        if (fixedIndex !== null) {

            selected = available[

                Math.abs(
                    Math.floor(fixedIndex)
                ) % available.length
            ];

        } else {

            const previous =
                this.lastVariants.get(category);

            const choices =

                available.length > 1

                    ? available.filter(

                        path => path !== previous
                    )

                    : available;

            selected = choices[

                Math.floor(
                    Math.random() * choices.length
                )
            ];
        }

        this.lastVariants.set(

            category,

            selected
        );

        return {

            path: selected,

            buffer: this.buffers.get(selected)
        };
    }

    // =========================================
    // SPATIAL AUDIO
    // =========================================

    createSpatialNode(

        position,

        destination,

        options = {}

    ) {

        if (

            !this.spatialAudio ||

            !position ||

            options.spatial === false

        ) {

            return {

                input: destination,

                panner: null
            };
        }

        const panner =
            this.context.createPanner();

        // Equal-power positioning is less
        // computationally expensive on mobile
        // than full HRTF processing.

        panner.panningModel =
            options.hrtf
                ? "HRTF"
                : "equalpower";

        panner.distanceModel = "inverse";

        panner.refDistance =

            options.referenceDistance ??

            SETTINGS.referenceDistance;

        panner.maxDistance =

            SETTINGS.maximumDistance;

        panner.rolloffFactor =

            options.rolloffFactor ??

            SETTINGS.rolloffFactor;

        panner.coneInnerAngle = 360;

        panner.coneOuterAngle = 360;

        panner.coneOuterGain = 1;

        this.setPannerPosition(

            panner,

            position,

            true
        );

        panner.connect(destination);

        return {

            input: panner,

            panner
        };
    }

    setPannerPosition(

        panner,

        position,

        immediate = false

    ) {

        if (
            !panner ||
            !position ||
            !this.context
        ) {

            return;
        }

        const p = positionOf(position);

        const now =
            this.context.currentTime;

        if (panner.positionX) {

            const coordinates = [

                [panner.positionX, p.x],

                [panner.positionY, p.y],

                [panner.positionZ, p.z]
            ];

            for (const [parameter, value] of coordinates) {

                if (immediate) {

                    parameter.setValueAtTime(

                        value,

                        now
                    );

                } else {

                    parameter.setTargetAtTime(

                        value,

                        now,

                        0.025
                    );
                }
            }

        } else {

            panner.setPosition(

                p.x,

                p.y,

                p.z
            );
        }
    }

    updateListener(dt) {

        if (!this.isReady()) return;

        const camera =
            this.sceneManager.camera;

        if (!camera) return;

        const listener =
            this.context.listener;

        const position =
            camera.position;

        const direction =
            camera.position.clone();

        camera.getWorldDirection(direction);

        const up = camera.up.clone()

            .applyQuaternion(
                camera.quaternion
            )

            .normalize();

        // The audio listener follows the camera's
        // horizontal orientation but remains closer
        // to the combat platform.
        //
        // This prevents portrait camera framing
        // from making the entire game nearly silent.

        const combatHeight =
            W.platformElevation + 8;

        const distance = Math.hypot(

            position.x,

            position.z
        );

        const horizontalScale =

            distance > 22

                ? 22 / distance

                : 1;

        const effectivePosition = {

            x: position.x * horizontalScale,

            y: clamp(

                position.y,

                combatHeight - 8,

                combatHeight + 10
            ),

            z: position.z * horizontalScale
        };

        const now =
            this.context.currentTime;

        if (listener.positionX) {

            const values = [

                [
                    listener.positionX,
                    effectivePosition.x
                ],

                [
                    listener.positionY,
                    effectivePosition.y
                ],

                [
                    listener.positionZ,
                    effectivePosition.z
                ],

                [
                    listener.forwardX,
                    direction.x
                ],

                [
                    listener.forwardY,
                    direction.y
                ],

                [
                    listener.forwardZ,
                    direction.z
                ],

                [
                    listener.upX,
                    up.x
                ],

                [
                    listener.upY,
                    up.y
                ],

                [
                    listener.upZ,
                    up.z
                ]
            ];

            for (const [parameter, value] of values) {

                parameter.setValueAtTime(

                    value,

                    now
                );
            }

        } else {

            listener.setPosition(

                effectivePosition.x,

                effectivePosition.y,

                effectivePosition.z
            );

            listener.setOrientation(

                direction.x,

                direction.y,

                direction.z,

                up.x,

                up.y,

                up.z
            );
        }

        if (

            this.previousListenerPosition &&

            dt > 0

        ) {

            const previous =
                this.previousListenerPosition;

            for (const axis of ["x", "y", "z"]) {

                this.listenerVelocity[axis] =

                    clamp(

                        (
                            effectivePosition[axis] -

                            previous[axis]
                        ) / dt,

                        -35,

                        35
                    );
            }

        } else {

            this.listenerVelocity.x = 0;

            this.listenerVelocity.y = 0;

            this.listenerVelocity.z = 0;
        }

        this.listenerPosition =

            effectivePosition;

        this.previousListenerPosition = {

            ...effectivePosition
        };
    }

    getDopplerMultiplier(

        position,

        velocity

    ) {

        if (

            !this.dopplerEnabled ||

            !this.spatialAudio ||

            !position ||

            !velocity

        ) {

            return 1;
        }

        const listener =
            this.listenerPosition;

        const dx =
            listener.x - position.x;

        const dy =
            listener.y - position.y;

        const dz =
            listener.z - position.z;

        const distance =
            Math.hypot(dx, dy, dz);

        if (distance < 0.01) return 1;

        const nx = dx / distance;

        const ny = dy / distance;

        const nz = dz / distance;

        const sourceApproach =

            number(velocity.x) * nx +

            number(velocity.y) * ny +

            number(velocity.z) * nz;

        const listenerApproach = -(

            this.listenerVelocity.x * nx +

            this.listenerVelocity.y * ny +

            this.listenerVelocity.z * nz
        );

        const denominator = Math.max(

            SPEED_OF_SOUND * 0.5,

            SPEED_OF_SOUND - sourceApproach
        );

        return clamp(

            (
                SPEED_OF_SOUND +
                listenerApproach
            ) / denominator,

            0.80,

            1.25
        );
    }

    // =========================================
    // SOUND LIFECYCLE
    // =========================================

    canPlay(

        key = null,

        interval = 0,

        priority = 1

    ) {

        if (

            !this.isReady() ||

            this.muted ||

            this.paused ||

            document.hidden

        ) {

            return false;
        }

        if (key !== null) {

            const now =
                this.context.currentTime;

            const last =

                this.lastSoundTimes.get(key) ??

                -Infinity;

            if (now - last < interval) {

                return false;
            }
        }

        if (

            this.activeSounds.size >=

            this.maximumActiveSounds

        ) {

            let candidate = null;

            for (const sound of this.activeSounds) {

                if (

                    sound.priority < priority &&

                    (
                        !candidate ||

                        sound.priority <
                            candidate.priority ||

                        (
                            sound.priority ===
                                candidate.priority &&

                            sound.started <
                                candidate.started
                        )
                    )

                ) {

                    candidate = sound;
                }
            }

            if (!candidate) {

                this.droppedSoundCount++;

                return false;
            }

            this.stopSound(candidate);
        }

        if (key !== null) {

            this.lastSoundTimes.set(

                key,

                this.context.currentTime
            );
        }

        return true;
    }

    trackSound(

        sources,

        nodes,

        endTime = null,

        options = {}

    ) {

        const sound = {

            sources,

            nodes,

            priority:
                options.priority ?? 1,

            started:
                this.context.currentTime,

            generation:
                this.roundGeneration,

            cleaned: false,

            cleanup: null
        };

        this.activeSounds.add(sound);

        let remaining = sources.length;

        sound.cleanup = () => {

            if (sound.cleaned) return;

            sound.cleaned = true;

            for (const source of sources) {

                source.onended = null;

                disconnect(source);
            }

            for (const node of nodes) {

                disconnect(node);
            }

            this.activeSounds.delete(sound);
        };

        for (const source of sources) {

            source.onended = () => {

                remaining--;

                if (remaining <= 0) {

                    sound.cleanup();
                }
            };

            if (endTime !== null) {

                stop(source, endTime);
            }
        }

        return sound;
    }

    stopSound(sound) {

        if (!sound || sound.cleaned) {

            return;
        }

        for (const source of sound.sources) {

            stop(source);
        }

        sound.cleanup?.();
    }

    stopAllEffects() {

        for (const sound of [

            ...this.activeSounds

        ]) {

            this.stopSound(sound);
        }
    }

    // =========================================
    // RECORDED SAMPLE PLAYBACK
    // =========================================

    playSample(

        category,

        position = null,

        options = {}

    ) {

        if (

            !this.isReady() ||

            this.muted ||

            this.paused

        ) {

            return null;
        }

        const selection = this.selectBuffer(

            category,

            options.fixedIndex ?? null
        );

        if (!selection) {

            this.missingSoundCount++;

            return null;
        }

        if (!this.canPlay(

            options.key ?? category,

            options.interval ?? 0,

            options.priority ?? 1

        )) {

            return null;
        }

        const ctx = this.context;

        const now =
            ctx.currentTime +

            Math.max(0, options.delay ?? 0);

        const source =
            ctx.createBufferSource();

        source.buffer =
            selection.buffer;

        const pitch = clamp(

            options.pitch ??

            random(

                options.minimumPitch ?? 0.96,

                options.maximumPitch ?? 1.04
            ),

            0.5,

            2
        );

        source.playbackRate.value = pitch;

        const gain = ctx.createGain();

        gain.gain.value =

            clamp(

                options.volume ?? 0.8,

                0,

                1.5
            );

        const destination =

            options.bus === "voice"

                ? this.voiceGain

                : options.bus === "environment"

                    ? this.environmentGain

                    : this.effectsGain;

        const spatial =
            this.createSpatialNode(

                position,

                destination,

                options
            );

        const nodes = [

            gain,

            spatial.panner

        ].filter(Boolean);

        if (options.lowpass) {

            const filter =
                ctx.createBiquadFilter();

            filter.type = "lowpass";

            filter.frequency.value =
                options.lowpass;

            filter.Q.value = 0.4;

            source.connect(filter);

            filter.connect(gain);

            nodes.push(filter);

        } else {

            source.connect(gain);
        }

        gain.connect(spatial.input);

        const sound = this.trackSound(

            [source],

            nodes,

            null,

            options
        );

        try {

            source.start(now);

            this.playedSoundCount++;

        } catch (error) {

            sound.cleanup();

            this.recordError(error);

            return null;
        }

        return {

            ...sound,

            source,

            gain,

            panner: spatial.panner,

            pitch,

            path: selection.path
        };
    }

    // =========================================
    // WEAPON DISCHARGE
    // =========================================

    playFire(position, playerId = 0) {

        const human =
            this.playerManager.getHuman?.();

        const isHuman =
            human?.id === playerId;

        this.playSample(

            "fire",

            position,

            {

                key: `fire:${playerId}`,

                interval: 0.045,

                priority: isHuman ? 3 : 2,

                volume: isHuman ? 1 : 0.75,

                minimumPitch: 0.91,

                maximumPitch: 1.05,

                referenceDistance: 20
            }
        );
    }

    // =========================================
    // METAL COLLISIONS
    // =========================================

    playCollision(position, strength = 50) {

        const intensity = clamp(

            number(strength, 50) / 180,

            0.12,

            1
        );

        this.playSample(

            "collision",

            position,

            {

                interval: 0.055,

                priority: 1,

                volume:

                    0.15 +

                    Math.sqrt(intensity) * 0.8,

                minimumPitch:

                    1.04 - intensity * 0.24,

                maximumPitch:

                    1.15 - intensity * 0.15,

                lowpass:

                    3500 + intensity * 6500
            }
        );
    }

    // =========================================
    // PROJECTILE IMPACT
    // =========================================

    playProjectileHit(

        position,

        strength = 40

    ) {

        const intensity = clamp(

            number(strength, 40) / 100,

            0.25,

            1
        );

        this.playSample(

            "projectileHit",

            position,

            {

                interval: 0.035,

                priority: 3,

                volume:

                    0.35 + intensity * 0.65,

                minimumPitch:

                    0.95 - intensity * 0.12,

                maximumPitch: 1.06,

                referenceDistance: 20
            }
        );
    }

    // =========================================
    // RICOCHETS
    // =========================================

    playRicochet(position, bounces = 1) {

        const count = clamp(

            number(bounces, 1),

            1,

            3
        );

        this.playSample(

            "ricochet",

            position,

            {

                interval: 0.025,

                priority: 2,

                volume:

                    0.55 + count * 0.08,

                minimumPitch:

                    0.94 + count * 0.025,

                maximumPitch:

                    1.05 + count * 0.035
            }
        );
    }

    // =========================================
    // RECORDED FALLING VOCALIZATIONS
    // =========================================

    startFallingVoice(player) {

        if (

            !player ||

            !player.falling ||

            !F.screamEnabled ||

            !this.isReady() ||

            this.paused ||

            this.muted ||

            this.completedVoices.has(player.id) ||

            this.fallingVoices.has(player.id) ||

            this.fallingVoices.size >=

                SETTINGS.maximumFallingVoices

        ) {

            return;
        }

        const selection = this.selectBuffer(

            "scream",

            A.randomizedScreams === false

                ? player.id

                : null
        );

        if (!selection) return;

        const ctx = this.context;

        const source =
            ctx.createBufferSource();

        source.buffer =
            selection.buffer;

        const basePitch =

            A.randomizedScreams === false

                ? 1

                : random(0.92, 1.08);

        source.playbackRate.value =
            basePitch;

        const gain =
            ctx.createGain();

        gain.gain.value = 0.95;

        const spatial =
            this.createSpatialNode(

                player.position,

                this.voiceGain,

                {

                    referenceDistance: 22,

                    rolloffFactor: 0.45,

                    hrtf: false
                }
            );

        source.connect(gain);

        gain.connect(spatial.input);

        const voice = {

            player,

            playerId: player.id,

            source,

            gain,

            panner: spatial.panner,

            basePitch,

            started: ctx.currentTime,

            generation:
                this.roundGeneration,

            cleaned: false
        };

        voice.cleanup = () => {

            if (voice.cleaned) return;

            voice.cleaned = true;

            source.onended = null;

            disconnect(source);

            disconnect(gain);

            disconnect(spatial.panner);

            if (

                this.fallingVoices.get(
                    player.id
                ) === voice

            ) {

                this.fallingVoices.delete(
                    player.id
                );
            }
        };

        source.onended = () => {

            if (

                voice.generation ===

                this.roundGeneration

            ) {

                this.completedVoices.add(
                    player.id
                );
            }

            voice.cleanup();
        };

        this.fallingVoices.set(

            player.id,

            voice
        );

        try {

            // Resume partway through the sample
            // if a browser interruption occurred.

            const offset = clamp(

                number(player.fallTime) * basePitch,

                0,

                Math.max(

                    0,

                    selection.buffer.duration - 0.05
                )
            );

            source.start(

                ctx.currentTime,

                offset
            );

            this.playedSoundCount++;

        } catch (error) {

            voice.cleanup();

            this.recordError(error);
        }
    }

    updateFallingVoices() {

        if (!this.isReady()) return;

        const now =
            this.context.currentTime;

        for (const [id, voice] of this.fallingVoices) {

            const player =
                voice.player;

            if (

                !player.falling ||

                player.impacted ||

                voice.generation !==

                    this.roundGeneration ||

                now - voice.started > 8

            ) {

                this.stopFallingVoice(id);

                continue;
            }

            this.setPannerPosition(

                voice.panner,

                player.position
            );

            const doppler =
                this.getDopplerMultiplier(

                    player.position,

                    player.velocity
                );

            voice.source.playbackRate

                .setTargetAtTime(

                    voice.basePitch * doppler,

                    now,

                    0.045
                );
        }
    }

    stopFallingVoice(playerId) {

        const voice =
            this.fallingVoices.get(playerId);

        if (!voice) return;

        this.fallingVoices.delete(playerId);

        stop(voice.source);

        voice.cleanup?.();
    }

    stopFallingVoices() {

        for (const id of [

            ...this.fallingVoices.keys()

        ]) {

            this.stopFallingVoice(id);
        }
    }

    // =========================================
    // HEAVY ENVIRONMENTAL IMPACT
    // =========================================

    playFallImpact(

        position,

        kineticEnergy = 5000

    ) {

        const intensity = clamp(

            number(kineticEnergy, 5000) /

                8000,

            0.35,

            1
        );

        this.playSample(

            "fallImpact",

            position,

            {

                interval: 0.035,

                priority: 5,

                volume:

                    0.65 + intensity * 0.5,

                minimumPitch:

                    0.92 - intensity * 0.16,

                maximumPitch: 1,

                referenceDistance: 28,

                rolloffFactor: 0.40
            }
        );
    }

    // =========================================
    // INDUSTRIAL AMBIENCE
    // =========================================

    startAmbience() {

        if (

            !this.isReady() ||

            this.paused ||

            this.ambience ||

            document.hidden

        ) {

            return;
        }

        const selection =
            this.selectBuffer("ambience");

        if (!selection) return;

        const ctx = this.context;

        const source =
            ctx.createBufferSource();

        source.buffer =
            selection.buffer;

        source.loop = true;

        const gain =
            ctx.createGain();

        gain.gain.value = 0;

        source.connect(gain);

        gain.connect(
            this.environmentGain
        );

        const ambience = {

            sources: [source],

            nodes: [gain],

            source,

            gain
        };

        this.ambience = ambience;

        source.onended = () => {

            if (this.ambience === ambience) {

                this.ambience = null;
            }

            disconnect(source);

            disconnect(gain);
        };

        try {

            source.start();

            this.setGain(

                gain,

                0.65,

                SETTINGS.ambienceFade
            );

        } catch (error) {

            this.stopAmbience();

            this.recordError(error);
        }
    }

    stopAmbience() {

        if (!this.ambience) return;

        const ambience =
            this.ambience;

        this.ambience = null;

        for (const source of ambience.sources) {

            source.onended = null;

            stop(source);

            disconnect(source);
        }

        for (const node of ambience.nodes) {

            disconnect(node);
        }
    }

    // =========================================
    // INTERFACE FEEDBACK
    // =========================================

    playTone(

        frequency,

        duration = 0.15,

        level = 0.2,

        delay = 0

    ) {

        // Compatibility method.
        //
        // Intentionally disabled: the previous
        // synthesized arcade tones are being
        // replaced with recorded interface audio.

        return null;
    }

    playCountdown(number) {

        const starting = number <= 0;

        this.playSample(

            starting
                ? "start"
                : "countdown",

            null,

            {

                spatial: false,

                interval: 0.1,

                priority: 4,

                volume: starting ? 0.9 : 0.65,

                pitch: 1
            }
        );
    }

    playRoundWin() {

        this.playSample(

            "win",

            null,

            {

                spatial: false,

                priority: 5,

                volume: 0.85,

                pitch: 1
            }
        );
    }

    playRoundLoss() {

        this.playSample(

            "loss",

            null,

            {

                spatial: false,

                priority: 5,

                volume: 0.75,

                pitch: 1
            }
        );
    }

    // =========================================
    // PHYSICS EVENT INTEGRATION
    // =========================================

    handleEvents(events = []) {

        if (!this.isReady()) return;

        for (const event of events) {

            try {

                this.handleEvent(event);

            } catch (error) {

                this.recordError(error);
            }
        }
    }

    handleEvent(event) {

        if (!event?.type) return;

        const position = positionOf(event);

        switch (event.type) {

            case "fire":

                this.playFire(

                    position,

                    event.playerId
                );

                break;

            case "collision":

            case "wallImpact":

                this.playCollision(

                    position,

                    event.strength
                );

                break;

            case "projectileHit":

                this.playProjectileHit(

                    position,

                    event.strength
                );

                break;

            case "ricochet":

                this.playRicochet(

                    position,

                    event.bounces
                );

                break;

            case "protectedHit":

                this.playSample(

                    "protectedHit",

                    position,

                    {

                        interval: 0.08,

                        priority: 1,

                        volume: 0.45
                    }
                );

                break;

            case "bankShot":

                this.playSample(

                    "bankShot",

                    null,

                    {

                        spatial: false,

                        priority: 3,

                        volume: 0.65
                    }
                );

                break;

            case "doubleRicochet":

                this.playSample(

                    "doubleRicochet",

                    null,

                    {

                        spatial: false,

                        priority: 4,

                        volume: 0.8
                    }
                );

                break;

            case "elimination": {

                const player =

                    this.playerManager.getPlayer(

                        event.playerId
                    );

                if (player?.falling) {

                    this.startFallingVoice(
                        player
                    );
                }

                break;
            }

            case "fallImpact":

                this.stopFallingVoice(

                    event.playerId
                );

                this.completedVoices.add(

                    event.playerId
                );

                this.playFallImpact(

                    position,

                    event.kineticEnergy
                );

                break;
        }
    }

    // =========================================
    // FRAME UPDATE
    // =========================================

    update(deltaTime) {

        if (

            this.disposed ||

            !this.enabled ||

            document.hidden

        ) {

            return;
        }

        const dt = clamp(

            number(deltaTime),

            0,

            0.1
        );

        // Recover interrupted audio independently
        // of the current match or round number.

        if (!this.isReady()) {

            if (

                this.context &&

                !this.paused

            ) {

                this.recoveryTimer += dt;

                if (

                    this.recoveryTimer >=

                    SETTINGS.recoveryInterval

                ) {

                    this.recoveryTimer = 0;

                    this.recoverAudio()

                        .catch(() => {});
                }
            }

            return;
        }

        if (this.paused) return;

        this.recoveryTimer = 0;

        this.listenerTimer += dt;

        if (

            this.listenerTimer >=

            SETTINGS.listenerUpdateInterval

        ) {

            const elapsed =
                this.listenerTimer;

            this.listenerTimer = 0;

            this.updateListener(elapsed);
        }

        if (!this.ambience) {

            this.startAmbience();
        }

        if (

            !this.muted &&

            F.screamEnabled

        ) {

            const fallingPlayers =

                this.playerManager

                    .getFallingPlayers();

            for (const player of fallingPlayers) {

                if (

                    !this.fallingVoices.has(

                        player.id

                    ) &&

                    !this.completedVoices.has(

                        player.id
                    )

                ) {

                    this.startFallingVoice(
                        player
                    );
                }
            }
        }

        this.updateFallingVoices();

        // Secondary cleanup protects against
        // browser-specific missing ended events.

        const now =
            this.context.currentTime;

        for (const sound of this.activeSounds) {

            if (

                now - sound.started > 30 ||

                sound.generation !==

                    this.roundGeneration

            ) {

                this.stopSound(sound);
            }
        }
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        const categories = {};

        for (const category of Object.keys(

            AUDIO_LIBRARY

        )) {

            categories[category] =

                this.getAvailableVariants(

                    category

                ).length;
        }

        return {

            supported: Boolean(

                window.AudioContext ||

                window.webkitAudioContext
            ),

            initialized:
                this.initialized,

            contextState:

                this.context?.state ||

                "inactive",

            enabled:
                this.enabled,

            muted:
                this.muted,

            paused:
                this.paused,

            spatialAudio:
                this.spatialAudio,

            dopplerEnabled:
                this.dopplerEnabled,

            activeSounds:
                this.activeSounds.size,

            fallingVoices:
                this.fallingVoices.size,

            ambienceActive:
                Boolean(this.ambience),

            masterVolume:
                this.masterVolume,

            effectsVolume:
                this.effectsVolume,

            environmentVolume:
                this.environmentVolume,

            voiceVolume:
                this.voiceVolume,

            actualMasterGain:

                this.masterGain?.gain.value ?? 0,

            audioMode:
                "RECORDED_SPATIAL",

            assetsLoading:
                this.assetsLoading,

            assetsLoaded:
                this.assetsLoaded,

            loadedAssets:
                this.buffers.size,

            missingAssets:
                this.failedAssets.size,

            assetCategories:
                categories,

            failedAssetPaths:

                [...this.failedAssets],

            playedSounds:
                this.playedSoundCount,

            droppedSounds:
                this.droppedSoundCount,

            missingSoundRequests:
                this.missingSoundCount,

            recoveryCount:
                this.recoveryCount,

            roundGeneration:
                this.roundGeneration,

            lastError:
                this.lastError
        };
    }

    // =========================================
    // ROUND RESET
    // =========================================

    reset() {

        this.roundGeneration++;

        this.stopFallingVoices();

        this.stopAllEffects();

        this.completedVoices.clear();

        this.lastSoundTimes.clear();

        this.previousListenerPosition = null;

        this.listenerVelocity = {

            x: 0,

            y: 0,

            z: 0
        };

        this.listenerTimer = 0;

        this.recoveryTimer = 0;

        // Round transitions must not inherit
        // a muted master gain caused by pause.

        this.paused = false;

        this.updateVolumes();

        // Keep decoded audio assets and ambience
        // alive across rounds. Never recreate the
        // AudioContext just because a round ended.

        if (

            !this.disposed &&

            this.enabled &&

            this.context

        ) {

            this.recoverAudio()

                .catch(() => {});
        }
    }

    // =========================================
    // RESOURCE CLEANUP
    // =========================================

    dispose() {

        if (this.disposed) return;

        this.disposed = true;

        this.enabled = false;

        this.stopAllEffects();

        this.stopFallingVoices();

        this.stopAmbience();

        for (const controller of this.assetControllers) {

            controller.abort();
        }

        this.assetControllers.clear();

        for (const listener of this.listeners) {

            listener.target.removeEventListener(

                listener.type,

                listener.handler,

                listener.options
            );
        }

        this.listeners.length = 0;

        for (const node of [

            this.masterGain,

            this.effectsGain,

            this.environmentGain,

            this.voiceGain,

            this.compressor,

            this.limiter

        ]) {

            disconnect(node);
        }

        if (this.context) {

            this.context.onstatechange = null;

            if (

                this.context.state !== "closed"

            ) {

                this.context.close()

                    .catch(() => {});
            }
        }

        this.buffers.clear();

        this.failedAssets.clear();

        this.assetErrors.clear();

        this.lastVariants.clear();

        this.lastSoundTimes.clear();

        this.completedVoices.clear();

        this.initialized = false;

        this.assetsLoaded = false;

        this.assetsLoading = false;

        this.context = null;
    }
}

// =============================================
// FACTORY
// =============================================

export function createAudio(

    sceneManager,

    playerManager

) {

    return new AudioEngine(

        sceneManager,

        playerManager
    );
}
