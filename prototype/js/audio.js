
/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * Procedural spatial audio engine.
 *
 * Includes:
 * - Reactor ambience
 * - Projectile discharge
 * - Metallic collisions
 * - Ricochet sounds
 * - Randomized falling vocalizations
 * - Environmental impacts
 * - Distance attenuation
 * - Simulated Doppler effect
 * - Mobile audio initialization
 */

import { CONFIG } from "./config.js";

const A = CONFIG.audio;
const F = CONFIG.falling;
const W = CONFIG.world;

const SPEED_OF_SOUND = 343;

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

        this.disposed = false;

        this.enabled = A.enabled;

        this.muted = false;

        this.paused = false;

        this.masterVolume = A.masterVolume;

        this.effectsVolume = A.effectsVolume;

        this.environmentVolume =
            A.environmentVolume;

        this.voiceVolume = A.voiceVolume;

        this.spatialAudio = A.spatialAudio;

        this.dopplerEnabled = A.dopplerEffect;

        this.activeSounds = new Set();

        this.fallingVoices = new Map();

        this.ambience = null;

        this.noiseBuffer = null;

        this.maximumActiveSounds = 32;

        this.lastSoundTimes = new Map();

        this.listeners = [];

        this.previousListenerPosition = null;

        this.listenerVelocity = {

            x: 0,

            y: 0,

            z: 0

        };

        this.bindUnlockEvents();

    }

    // =========================================
    // MOBILE AUDIO INITIALIZATION
    // =========================================

    bindUnlockEvents() {

        this.unlockHandler = () => {

            if (this.enabled && !this.disposed) {

                this.unlock().catch(error => {

                    console.warn(

                        "Ricochet audio:",

                        error

                    );

                });

            }

        };

        for (const type of [

            "pointerdown",

            "touchend",

            "keydown"

        ]) {

            document.addEventListener(

                type,

                this.unlockHandler,

                { passive: true }

            );

            this.listeners.push({

                target: document,

                type,

                handler: this.unlockHandler

            });

        }

        this.visibilityHandler = () => {

            if (document.hidden) {

                this.stopFallingVoices();

                this.context?.suspend().catch(() => {});

            }

        };

        document.addEventListener(

            "visibilitychange",

            this.visibilityHandler

        );

        this.listeners.push({

            target: document,

            type: "visibilitychange",

            handler: this.visibilityHandler

        });

    }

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

        this.initializing =

            this.initializeAudio();

        try {

            return await this.initializing;

        } finally {

            this.initializing = null;

        }

    }

    async initializeAudio() {

        if (!this.context) {

            const AudioContextClass =

                window.AudioContext ||

                window.webkitAudioContext;

            if (!AudioContextClass) {

                console.warn(

                    "Web Audio is unavailable."

                );

                return false;

            }

            this.context = new AudioContextClass();

            this.createAudioGraph();

            this.createNoiseBuffer();

        }

        if (this.context.state !== "running") {

            await this.context.resume();

        }

        if (this.disposed) return false;

        this.initialized =

            this.context.state === "running";

        if (this.initialized) {

            this.updateVolumes();

            if (!this.paused) {

                this.startAmbience();

            }

        }

        return this.initialized;

    }

    isReady() {

        return (

            !this.disposed &&

            this.enabled &&

            this.initialized &&

            this.context?.state === "running"

        );

    }

    // =========================================
    // AUDIO ROUTING
    // =========================================

    createAudioGraph() {

        const ctx = this.context;

        this.masterGain = ctx.createGain();

        this.effectsGain = ctx.createGain();

        this.environmentGain = ctx.createGain();

        this.voiceGain = ctx.createGain();

        this.compressor =

            ctx.createDynamicsCompressor();

        this.compressor.threshold.value = -18;

        this.compressor.knee.value = 20;

        this.compressor.ratio.value = 4;

        this.compressor.attack.value = 0.003;

        this.compressor.release.value = 0.18;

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

            ctx.destination

        );

        this.updateVolumes();

    }

    updateVolumes() {

        if (!this.context || !this.masterGain) {

            return;

        }

        const now = this.context.currentTime;

        const master =

            this.enabled &&

            !this.muted &&

            !this.paused

                ? this.masterVolume

                : 0;

        this.masterGain.gain.setTargetAtTime(

            master,

            now,

            0.035

        );

        this.effectsGain.gain.setTargetAtTime(

            this.effectsVolume,

            now,

            0.035

        );

        this.environmentGain.gain.setTargetAtTime(

            this.environmentVolume,

            now,

            0.035

        );

        this.voiceGain.gain.setTargetAtTime(

            this.voiceVolume,

            now,

            0.035

        );

    }

    setMasterVolume(value) {

        this.masterVolume = clamp(

            Number(value) || 0,

            0,

            1

        );

        this.updateVolumes();

    }

    setEffectsVolume(value) {

        this.effectsVolume = clamp(

            Number(value) || 0,

            0,

            1

        );

        this.updateVolumes();

    }

    setEnvironmentVolume(value) {

        this.environmentVolume = clamp(

            Number(value) || 0,

            0,

            1

        );

        this.updateVolumes();

    }

    setVoiceVolume(value) {

        this.voiceVolume = clamp(

            Number(value) || 0,

            0,

            1

        );

        this.updateVolumes();

    }

    setMuted(muted) {

        this.muted = Boolean(muted);

        this.updateVolumes();

    }

    toggleMute() {

        this.setMuted(!this.muted);

        return this.muted;

    }

    setEnabled(enabled) {

        this.enabled = Boolean(enabled);

        this.updateVolumes();

        if (!this.enabled) {

            this.stopFallingVoices();

            this.stopAmbience();

        } else if (this.isReady()) {

            this.startAmbience();

        }

    }

    setPaused(paused) {

        this.paused = Boolean(paused);

        this.updateVolumes();

        if (this.paused) {

            this.stopFallingVoices();

        } else if (this.isReady()) {

            this.startAmbience();

        }

    }

    // =========================================
    // PROCEDURAL NOISE
    // =========================================

    createNoiseBuffer() {

        const ctx = this.context;

        const length = ctx.sampleRate * 2;

        this.noiseBuffer = ctx.createBuffer(

            1,

            length,

            ctx.sampleRate

        );

        const data =

            this.noiseBuffer.getChannelData(0);

        for (let i = 0; i < length; i++) {

            data[i] = Math.random() * 2 - 1;

        }

    }

    createNoiseSource() {

        const source =

            this.context.createBufferSource();

        source.buffer = this.noiseBuffer;

        return source;

    }

    // =========================================
    // SPATIAL SOUND
    // =========================================

    createSpatialNode(position, destination) {

        if (!this.spatialAudio || !position) {

            return {

                input: destination,

                panner: null

            };

        }

        const panner =

            this.context.createPanner();

        panner.panningModel = "HRTF";

        panner.distanceModel = "inverse";

        panner.refDistance =

            A.referenceDistance;

        panner.maxDistance =

            A.maximumDistance;

        panner.rolloffFactor = 0.8;

        panner.coneInnerAngle = 360;

        panner.coneOuterAngle = 360;

        panner.coneOuterGain = 1;

        this.setPannerPosition(

            panner,

            position

        );

        panner.connect(destination);

        return {

            input: panner,

            panner

        };

    }

    setPannerPosition(panner, position) {

        if (!panner || !position) return;

        const now = this.context.currentTime;

        const x = position.x || 0;

        const y = position.y || 0;

        const z = position.z || 0;

        if (panner.positionX) {

            panner.positionX.setTargetAtTime(

                x, now, 0.015

            );

            panner.positionY.setTargetAtTime(

                y, now, 0.015

            );

            panner.positionZ.setTargetAtTime(

                z, now, 0.015

            );

        } else {

            panner.setPosition(x, y, z);

        }

    }

    updateListener(dt) {

        if (!this.isReady()) return;

        const camera = this.sceneManager.camera;

        const listener = this.context.listener;

        const position = camera.position;

        const direction = camera.position.clone();

        camera.getWorldDirection(direction);

        const up = camera.up.clone()

            .applyQuaternion(camera.quaternion)

            .normalize();

        const now = this.context.currentTime;

        if (listener.positionX) {

            listener.positionX.setValueAtTime(

                position.x, now

            );

            listener.positionY.setValueAtTime(

                position.y, now

            );

            listener.positionZ.setValueAtTime(

                position.z, now

            );

            listener.forwardX.setValueAtTime(

                direction.x, now

            );

            listener.forwardY.setValueAtTime(

                direction.y, now

            );

            listener.forwardZ.setValueAtTime(

                direction.z, now

            );

            listener.upX.setValueAtTime(

                up.x, now

            );

            listener.upY.setValueAtTime(

                up.y, now

            );

            listener.upZ.setValueAtTime(

                up.z, now

            );

        } else {

            listener.setPosition(

                position.x,

                position.y,

                position.z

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

            this.listenerVelocity.x = clamp(

                (position.x - previous.x) / dt,

                -50,

                50

            );

            this.listenerVelocity.y = clamp(

                (position.y - previous.y) / dt,

                -50,

                50

            );

            this.listenerVelocity.z = clamp(

                (position.z - previous.z) / dt,

                -50,

                50

            );

        }

        this.previousListenerPosition = {

            x: position.x,

            y: position.y,

            z: position.z

        };

    }

    // =========================================
    // DOPPLER EFFECT
    // =========================================

    getDopplerMultiplier(position, velocity) {

        if (

            !this.dopplerEnabled ||

            !this.spatialAudio ||

            !position ||

            !velocity

        ) {

            return 1;

        }

        const listenerPosition =

            this.sceneManager.camera.position;

        const dx = listenerPosition.x - position.x;

        const dy = listenerPosition.y - position.y;

        const dz = listenerPosition.z - position.z;

        const distance = Math.hypot(dx, dy, dz);

        if (distance < 0.01) return 1;

        const nx = dx / distance;

        const ny = dy / distance;

        const nz = dz / distance;

        const sourceApproach =

            velocity.x * nx +

            velocity.y * ny +

            velocity.z * nz;

        const listenerApproach = -(

            this.listenerVelocity.x * nx +

            this.listenerVelocity.y * ny +

            this.listenerVelocity.z * nz

        );

        const multiplier =

            (SPEED_OF_SOUND + listenerApproach) /

            (SPEED_OF_SOUND - sourceApproach);

        return clamp(

            multiplier,

            0.75,

            1.3

        );

    }

    // =========================================
    // SOUND LIFECYCLE
    // =========================================

    canPlay(key = null, interval = 0) {

        if (

            !this.isReady() ||

            this.muted ||

            this.paused ||

            this.activeSounds.size >=

                this.maximumActiveSounds

        ) {

            return false;

        }

        if (key !== null) {

            const now = this.context.currentTime;

            const last =

                this.lastSoundTimes.get(key) ??

                -Infinity;

            if (now - last < interval) {

                return false;

            }

            this.lastSoundTimes.set(key, now);

        }

        return true;

    }

    trackSound(sources, nodes, endTime) {

        const sound = {

            sources,

            nodes,

            cleaned: false

        };

        this.activeSounds.add(sound);

        const cleanup = () => {

            if (sound.cleaned) return;

            sound.cleaned = true;

            for (const source of sources) {

                try {

                    source.disconnect();

                } catch {}

            }

            for (const node of nodes) {

                try {

                    node.disconnect();

                } catch {}

            }

            this.activeSounds.delete(sound);

        };

        sound.cleanup = cleanup;

        let remaining = sources.length;

        for (const source of sources) {

            source.onended = () => {

                remaining--;

                if (remaining <= 0) {

                    cleanup();

                }

            };

            try {

                source.stop(endTime);

            } catch {}

        }

        return sound;

    }

    stopSound(sound) {

        if (!sound) return;

        for (const source of sound.sources) {

            try {

                source.stop();

            } catch {}

        }

        sound.cleanup?.();

    }

    // =========================================
    // PROJECTILE DISCHARGE
    // =========================================

    playFire(position, playerId = 0) {

        if (!this.canPlay(

            `fire:${playerId}`,

            0.07

        )) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const duration = 0.11;

        const spatial = this.createSpatialNode(

            position,

            this.effectsGain

        );

        const oscillator = ctx.createOscillator();

        const gain = ctx.createGain();

        oscillator.type = "triangle";

        oscillator.frequency.setValueAtTime(

            random(650, 850),

            now

        );

        oscillator.frequency

            .exponentialRampToValueAtTime(

                110,

                now + duration

            );

        gain.gain.setValueAtTime(

            0.0001,

            now

        );

        gain.gain.exponentialRampToValueAtTime(

            0.32,

            now + 0.006

        );

        gain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + duration

        );

        oscillator.connect(gain);

        gain.connect(spatial.input);

        const noise = this.createNoiseSource();

        const filter = ctx.createBiquadFilter();

        const noiseGain = ctx.createGain();

        filter.type = "bandpass";

        filter.frequency.value = 2400;

        filter.Q.value = 0.8;

        noiseGain.gain.setValueAtTime(

            0.14,

            now

        );

        noiseGain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.045

        );

        noise.connect(filter);

        filter.connect(noiseGain);

        noiseGain.connect(spatial.input);

        oscillator.start(now);

        noise.start(now, random(0, 1));

        this.trackSound(

            [oscillator, noise],

            [

                gain,

                filter,

                noiseGain,

                spatial.panner

            ].filter(Boolean),

            now + duration + 0.02

        );

    }

    // =========================================
    // METALLIC COLLISION
    // =========================================

    playCollision(position, strength = 50) {

        if (!this.canPlay("collision", 0.055)) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const intensity = clamp(

            strength / 300,

            0.15,

            1

        );

        const duration =

            0.12 + intensity * 0.18;

        const spatial = this.createSpatialNode(

            position,

            this.effectsGain

        );

        const sources = [];

        const nodes = [];

        const frequencies = [

            180,

            437,

            913,

            1740

        ];

        frequencies.forEach((frequency, index) => {

            const oscillator =

                ctx.createOscillator();

            const gain = ctx.createGain();

            oscillator.type = "sine";

            oscillator.frequency.value =

                frequency * random(0.92, 1.08);

            gain.gain.setValueAtTime(

                intensity * 0.25 / (index + 1),

                now

            );

            gain.gain.exponentialRampToValueAtTime(

                0.0001,

                now + duration / (1 + index * 0.25)

            );

            oscillator.connect(gain);

            gain.connect(spatial.input);

            oscillator.start(now);

            sources.push(oscillator);

            nodes.push(gain);

        });

        const noise = this.createNoiseSource();

        const filter = ctx.createBiquadFilter();

        const gain = ctx.createGain();

        filter.type = "bandpass";

        filter.frequency.value = 1800;

        filter.Q.value = 0.7;

        gain.gain.setValueAtTime(

            intensity * 0.18,

            now

        );

        gain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.08

        );

        noise.connect(filter);

        filter.connect(gain);

        gain.connect(spatial.input);

        noise.start(now, random(0, 1));

        sources.push(noise);

        nodes.push(filter, gain);

        if (spatial.panner) {

            nodes.push(spatial.panner);

        }

        this.trackSound(

            sources,

            nodes,

            now + duration + 0.02

        );

    }

    // =========================================
    // PROJECTILE HIT
    // =========================================

    playProjectileHit(position, strength = 40) {

        if (!this.canPlay("projectileHit", 0.045)) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const intensity = clamp(

            strength / 100,

            0.25,

            1

        );

        const spatial = this.createSpatialNode(

            position,

            this.effectsGain

        );

        const oscillator = ctx.createOscillator();

        const gain = ctx.createGain();

        oscillator.type = "triangle";

        oscillator.frequency.setValueAtTime(

            210,

            now

        );

        oscillator.frequency

            .exponentialRampToValueAtTime(

                55,

                now + 0.12

            );

        gain.gain.setValueAtTime(

            intensity * 0.55,

            now

        );

        gain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.16

        );

        oscillator.connect(gain);

        gain.connect(spatial.input);

        oscillator.start(now);

        this.trackSound(

            [oscillator],

            [

                gain,

                spatial.panner

            ].filter(Boolean),

            now + 0.18

        );

    }

    // =========================================
    // RICOCHET SOUND
    // =========================================

    playRicochet(position, bounces = 1) {

        if (!this.canPlay("ricochet", 0.035)) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const spatial = this.createSpatialNode(

            position,

            this.effectsGain

        );

        const oscillator = ctx.createOscillator();

        const gain = ctx.createGain();

        const pitch =

            1200 + Math.min(bounces, 3) * 250;

        oscillator.type = "sine";

        oscillator.frequency.setValueAtTime(

            pitch,

            now

        );

        oscillator.frequency

            .exponentialRampToValueAtTime(

                pitch * 0.55,

                now + 0.12

            );

        gain.gain.setValueAtTime(

            0.28,

            now

        );

        gain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.22

        );

        oscillator.connect(gain);

        gain.connect(spatial.input);

        oscillator.start(now);

        this.trackSound(

            [oscillator],

            [

                gain,

                spatial.panner

            ].filter(Boolean),

            now + 0.24

        );

    }

    // =========================================
    // COMICAL FALLING VOCALIZATIONS
    // =========================================

    startFallingVoice(player) {

        if (

            !player ||

            !F.screamEnabled ||

            !this.canPlay(

                `voice:${player.id}`,

                0.5

            )

        ) {

            return;

        }

        this.stopFallingVoice(player.id);

        const ctx = this.context;

        const now = ctx.currentTime;

        const spatial = this.createSpatialNode(

            player.position,

            this.voiceGain

        );

        // Distinct synthesized vocal profiles.
        // These are intentionally exaggerated
        // mechanical character vocalizations.

        const profiles = [

            {

                pitch: 240,

                formant1: 800,

                formant2: 1250,

                vibrato: 8,

                depth: 18

            },

            {

                pitch: 330,

                formant1: 950,

                formant2: 1700,

                vibrato: 11,

                depth: 24

            },

            {

                pitch: 165,

                formant1: 650,

                formant2: 1100,

                vibrato: 6,

                depth: 12

            },

            {

                pitch: 420,

                formant1: 1100,

                formant2: 1900,

                vibrato: 13,

                depth: 28

            }

        ];

        const profile = profiles[

            A.randomizedScreams

                ? Math.floor(

                    Math.random() * profiles.length

                )

                : player.id % profiles.length

        ];

        const pitch = profile.pitch *

            random(0.92, 1.08);

        const oscillator = ctx.createOscillator();

        oscillator.type = "sawtooth";

        oscillator.frequency.value = pitch;

        const vibrato = ctx.createOscillator();

        vibrato.type = "sine";

        vibrato.frequency.value =

            profile.vibrato;

        const vibratoGain = ctx.createGain();

        vibratoGain.gain.value =

            profile.depth;

        vibrato.connect(vibratoGain);

        vibratoGain.connect(

            oscillator.frequency

        );

        // Formant filters approximate
        // resonances of a vocal tract.

        const formant1 =

            ctx.createBiquadFilter();

        formant1.type = "bandpass";

        formant1.frequency.value =

            profile.formant1;

        formant1.Q.value = 5;

        const formant2 =

            ctx.createBiquadFilter();

        formant2.type = "bandpass";

        formant2.frequency.value =

            profile.formant2;

        formant2.Q.value = 7;

        const voiceGain = ctx.createGain();

        voiceGain.gain.setValueAtTime(

            0.0001,

            now

        );

        voiceGain.gain.exponentialRampToValueAtTime(

            0.32,

            now + 0.07

        );

        oscillator.connect(formant1);

        oscillator.connect(formant2);

        formant1.connect(voiceGain);

        formant2.connect(voiceGain);

        voiceGain.connect(spatial.input);

        oscillator.start(now);

        vibrato.start(now);

        const voice = {

            playerId: player.id,

            player,

            pitch,

            profile,

            oscillator,

            vibrato,

            vibratoGain,

            formant1,

            formant2,

            gain: voiceGain,

            panner: spatial.panner,

            started: now,

            stopping: false

        };

        this.fallingVoices.set(

            player.id,

            voice

        );

    }

    updateFallingVoices() {

        if (!this.isReady()) return;

        const now = this.context.currentTime;

        for (const [id, voice] of this.fallingVoices) {

            const player = voice.player;

            if (

                !player.falling ||

                player.impacted ||

                now - voice.started > 6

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

            const progress = clamp(

                player.fallTime / 2,

                0,

                1

            );

            // The vocalization changes pitch
            // as the sphere accelerates downward.

            const expression =

                1 +

                Math.sin(progress * Math.PI) *

                    0.22 -

                progress * 0.18;

            const frequency =

                voice.pitch *

                expression *

                doppler;

            voice.oscillator.frequency

                .setTargetAtTime(

                    frequency,

                    now,

                    0.035

                );

            voice.formant1.frequency

                .setTargetAtTime(

                    voice.profile.formant1 *

                        (1 - progress * 0.12),

                    now,

                    0.06

                );

            voice.formant2.frequency

                .setTargetAtTime(

                    voice.profile.formant2 *

                        (1 + progress * 0.08),

                    now,

                    0.06

                );

        }

    }

    stopFallingVoice(playerId) {

        const voice =

            this.fallingVoices.get(playerId);

        if (!voice || voice.stopping) return;

        voice.stopping = true;

        this.fallingVoices.delete(playerId);

        const now = this.context.currentTime;

        voice.gain.gain.cancelScheduledValues(now);

        voice.gain.gain.setTargetAtTime(

            0.0001,

            now,

            0.015

        );

        const cleanup = () => {

            for (const node of [

                voice.oscillator,

                voice.vibrato,

                voice.vibratoGain,

                voice.formant1,

                voice.formant2,

                voice.gain,

                voice.panner

            ]) {

                try {

                    node?.disconnect();

                } catch {}

            }

        };

        voice.oscillator.onended = cleanup;

        try {

            voice.oscillator.stop(now + 0.07);

            voice.vibrato.stop(now + 0.07);

        } catch {

            cleanup();

        }

    }

    stopFallingVoices() {

        for (const id of [

            ...this.fallingVoices.keys()

        ]) {

            this.stopFallingVoice(id);

        }

    }

    // =========================================
    // ENVIRONMENTAL IMPACT
    // =========================================

    playFallImpact(position, kineticEnergy = 5000) {

        if (!this.canPlay("fallImpact", 0.08)) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const intensity = clamp(

            kineticEnergy / 8000,

            0.35,

            1

        );

        const spatial = this.createSpatialNode(

            position,

            this.effectsGain

        );

        // Deep structural impact.

        const bass = ctx.createOscillator();

        const bassGain = ctx.createGain();

        bass.type = "sine";

        bass.frequency.setValueAtTime(

            85,

            now

        );

        bass.frequency

            .exponentialRampToValueAtTime(

                27,

                now + 0.4

            );

        bassGain.gain.setValueAtTime(

            intensity * 0.8,

            now

        );

        bassGain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.55

        );

        bass.connect(bassGain);

        bassGain.connect(spatial.input);

        // Metallic debris and structural resonance.

        const noise = this.createNoiseSource();

        const filter = ctx.createBiquadFilter();

        const noiseGain = ctx.createGain();

        filter.type = "lowpass";

        filter.frequency.setValueAtTime(

            2400,

            now

        );

        filter.frequency

            .exponentialRampToValueAtTime(

                180,

                now + 0.6

            );

        noiseGain.gain.setValueAtTime(

            intensity * 0.55,

            now

        );

        noiseGain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.7

        );

        noise.connect(filter);

        filter.connect(noiseGain);

        noiseGain.connect(spatial.input);

        const metal = ctx.createOscillator();

        const metalGain = ctx.createGain();

        metal.type = "triangle";

        metal.frequency.value =

            random(135, 180);

        metalGain.gain.setValueAtTime(

            intensity * 0.2,

            now

        );

        metalGain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + 0.85

        );

        metal.connect(metalGain);

        metalGain.connect(spatial.input);

        bass.start(now);

        noise.start(now, random(0, 1));

        metal.start(now);

        this.trackSound(

            [bass, noise, metal],

            [

                bassGain,

                filter,

                noiseGain,

                metalGain,

                spatial.panner

            ].filter(Boolean),

            now + 0.9

        );

    }

    // =========================================
    // REACTOR AMBIENCE
    // =========================================

    startAmbience() {

        if (

            !this.isReady() ||

            this.ambience ||

            this.paused

        ) {

            return;

        }

        const ctx = this.context;

        const now = ctx.currentTime;

        const gain = ctx.createGain();

        gain.gain.setValueAtTime(

            0.0001,

            now

        );

        gain.gain.setTargetAtTime(

            0.18,

            now,

            0.8

        );

        gain.connect(this.environmentGain);

        const sources = [];

        const nodes = [gain];

        // Low reactor machinery frequencies.

        for (const frequency of [

            48,

            72,

            96

        ]) {

            const oscillator =

                ctx.createOscillator();

            const oscillatorGain =

                ctx.createGain();

            oscillator.type = "sine";

            oscillator.frequency.value =

                frequency;

            oscillatorGain.gain.value =

                frequency === 48 ? 0.6 : 0.15;

            oscillator.connect(oscillatorGain);

            oscillatorGain.connect(gain);

            oscillator.start(now);

            sources.push(oscillator);

            nodes.push(oscillatorGain);

        }

        // Subtle ventilation and mechanical noise.

        const noise = this.createNoiseSource();

        noise.loop = true;

        const filter = ctx.createBiquadFilter();

        filter.type = "lowpass";

        filter.frequency.value = 260;

        const noiseGain = ctx.createGain();

        noiseGain.gain.value = 0.18;

        noise.connect(filter);

        filter.connect(noiseGain);

        noiseGain.connect(gain);

        noise.start(now);

        sources.push(noise);

        nodes.push(filter, noiseGain);

        // Slow reactor pulsing.

        const pulse = ctx.createOscillator();

        const pulseGain = ctx.createGain();

        pulse.type = "sine";

        pulse.frequency.value = 0.3;

        pulseGain.gain.value = 0.025;

        pulse.connect(pulseGain);

        pulseGain.connect(gain.gain);

        pulse.start(now);

        sources.push(pulse);

        nodes.push(pulseGain);

        this.ambience = {

            sources,

            nodes,

            gain

        };

    }

    stopAmbience() {

        if (!this.ambience) return;

        const ambience = this.ambience;

        this.ambience = null;

        for (const source of ambience.sources) {

            try {

                source.stop();

                source.disconnect();

            } catch {}

        }

        for (const node of ambience.nodes) {

            try {

                node.disconnect();

            } catch {}

        }

    }

    // =========================================
    // COUNTDOWN AND ROUND FEEDBACK
    // =========================================

    playTone(

        frequency,

        duration = 0.15,

        volume = 0.2,

        delay = 0

    ) {

        if (!this.canPlay()) return;

        const ctx = this.context;

        const now = ctx.currentTime + delay;

        const oscillator = ctx.createOscillator();

        const gain = ctx.createGain();

        oscillator.type = "sine";

        oscillator.frequency.value = frequency;

        gain.gain.setValueAtTime(

            0.0001,

            now

        );

        gain.gain.exponentialRampToValueAtTime(

            Math.max(0.0001, volume),

            now + 0.012

        );

        gain.gain.exponentialRampToValueAtTime(

            0.0001,

            now + duration

        );

        oscillator.connect(gain);

        gain.connect(this.effectsGain);

        oscillator.start(now);

        this.trackSound(

            [oscillator],

            [gain],

            now + duration + 0.02

        );

    }

    playCountdown(number) {

        this.playTone(

            number > 0 ? 440 : 880,

            number > 0 ? 0.13 : 0.28,

            0.25

        );

    }

    playRoundWin() {

        const notes = [

            523.25,

            659.25,

            783.99,

            1046.50

        ];

        notes.forEach((frequency, index) => {

            this.playTone(

                frequency,

                0.24,

                0.18,

                index * 0.09

            );

        });

    }

    playRoundLoss() {

        this.playTone(

            330,

            0.22,

            0.15

        );

        this.playTone(

            220,

            0.35,

            0.15,

            0.16

        );

    }

    // =========================================
    // PHYSICS EVENT INTEGRATION
    // =========================================

    handleEvents(events = []) {

        if (!this.isReady()) return;

        for (const event of events) {

            this.handleEvent(event);

        }

    }

    handleEvent(event) {

        if (!event || !event.type) return;

        const position = {

            x: event.x || 0,

            y: event.y ?? W.platformElevation,

            z: event.z || 0

        };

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

                this.playTone(

                    1100,

                    0.07,

                    0.06

                );

                break;

            case "bankShot":

                this.playTone(

                    880,

                    0.12,

                    0.12

                );

                break;

            case "doubleRicochet":

                this.playTone(

                    1046.5,

                    0.15,

                    0.15

                );

                this.playTone(

                    1318.5,

                    0.15,

                    0.12,

                    0.08

                );

                break;

            case "elimination": {

                const player =

                    this.playerManager.getPlayer(

                        event.playerId

                    );

                if (player?.falling) {

                    this.startFallingVoice(player);

                }

                break;

            }

            case "fallImpact":

                this.stopFallingVoice(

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

            !this.isReady() ||

            this.paused

        ) {

            return;

        }

        const dt = clamp(

            Number(deltaTime) || 0,

            0,

            0.1

        );

        this.updateListener(dt);

        // Resume vocalizations if a player
        // is still falling after an interruption.

        if (!this.muted && F.screamEnabled) {

            for (const player of

                this.playerManager.getFallingPlayers()

            ) {

                if (

                    !this.fallingVoices.has(player.id)

                ) {

                    this.startFallingVoice(player);

                }

            }

        }

        this.updateFallingVoices();

    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            supported: Boolean(

                window.AudioContext ||

                window.webkitAudioContext

            ),

            initialized: this.initialized,

            contextState:

                this.context?.state || "inactive",

            enabled: this.enabled,

            muted: this.muted,

            paused: this.paused,

            spatialAudio: this.spatialAudio,

            dopplerEnabled: this.dopplerEnabled,

            activeSounds: this.activeSounds.size,

            fallingVoices: this.fallingVoices.size,

            ambienceActive: Boolean(this.ambience),

            masterVolume: this.masterVolume,

            effectsVolume: this.effectsVolume,

            environmentVolume: this.environmentVolume,

            voiceVolume: this.voiceVolume

        };

    }

    // =========================================
    // RESET AND CLEANUP
    // =========================================

    reset() {

        this.stopFallingVoices();

        for (const sound of [

            ...this.activeSounds

        ]) {

            this.stopSound(sound);

        }

        this.lastSoundTimes.clear();

        this.previousListenerPosition = null;

        this.listenerVelocity = {

            x: 0,

            y: 0,

            z: 0

        };

    }

    dispose() {

        if (this.disposed) return;

        this.disposed = true;

        this.reset();

        this.stopAmbience();

        for (const listener of this.listeners) {

            listener.target.removeEventListener(

                listener.type,

                listener.handler

            );

        }

        this.listeners.length = 0;

        for (const node of [

            this.masterGain,

            this.effectsGain,

            this.environmentGain,

            this.voiceGain,

            this.compressor

        ]) {

            try {

                node?.disconnect();

            } catch {}

        }

        if (

            this.context &&

            this.context.state !== "closed"

        ) {

            this.context.close().catch(() => {});

        }

        this.initialized = false;

        this.noiseBuffer = null;

    }

}

export function createAudio(

    sceneManager,

    playerManager

) {

    return new AudioEngine(

        sceneManager,

        playerManager

    );

}
