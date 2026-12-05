
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * INDUSTRIAL MATERIAL ENGINE
 *
 * Procedural physically based materials.
 * Deterministic texture generation.
 * Shared texture and material caching.
 *
 * No external texture dependencies.
 */

import { THREE } from "./scene.js";

const SETTINGS = Object.freeze({
    textureSize: 1024,
    maximumAnisotropy: 8,
    defaultSeed: 728491
});

// =============================================
// MATERIAL DEFINITIONS
// =============================================

const DEFINITIONS = Object.freeze({

    steel: {
        color: "#55595b",
        rust: "#70402b",
        dirt: "#242321",
        metalness: 0.85,
        roughness: 0.68,
        rustAmount: 0.18,
        dirtAmount: 0.28,
        scratchAmount: 0.85,
        bumpScale: 0.035
    },

    darkSteel: {
        color: "#303638",
        rust: "#603d2b",
        dirt: "#151615",
        metalness: 0.78,
        roughness: 0.78,
        rustAmount: 0.22,
        dirtAmount: 0.35,
        scratchAmount: 0.65,
        bumpScale: 0.045
    },

    rustedIron: {
        color: "#45413a",
        rust: "#92502c",
        dirt: "#27221d",
        metalness: 0.48,
        roughness: 0.92,
        rustAmount: 0.75,
        dirtAmount: 0.35,
        scratchAmount: 0.35,
        bumpScale: 0.075
    },

    concrete: {
        color: "#77736b",
        rust: "#655447",
        dirt: "#302d28",
        metalness: 0,
        roughness: 0.98,
        rustAmount: 0.08,
        dirtAmount: 0.45,
        scratchAmount: 0.05,
        bumpScale: 0.095
    },

    burntMetal: {
        color: "#373432",
        rust: "#67452f",
        dirt: "#100e0d",
        metalness: 0.65,
        roughness: 0.85,
        rustAmount: 0.35,
        dirtAmount: 0.65,
        scratchAmount: 0.40,
        bumpScale: 0.055
    },

    oilySteel: {
        color: "#393d3b",
        rust: "#5b3824",
        dirt: "#101411",
        metalness: 0.82,
        roughness: 0.42,
        rustAmount: 0.12,
        dirtAmount: 0.55,
        scratchAmount: 0.70,
        bumpScale: 0.025
    },

    armor: {
        color: "#626664",
        rust: "#65412d",
        dirt: "#262927",
        metalness: 0.88,
        roughness: 0.52,
        rustAmount: 0.08,
        dirtAmount: 0.20,
        scratchAmount: 0.95,
        bumpScale: 0.025
    },

    hazard: {
        color: "#b18a35",
        rust: "#76452a",
        dirt: "#292720",
        metalness: 0.32,
        roughness: 0.84,
        rustAmount: 0.16,
        dirtAmount: 0.38,
        scratchAmount: 0.80,
        bumpScale: 0.035,
        pattern: "hazard"
    },

    diamondPlate: {
        color: "#505452",
        rust: "#71442d",
        dirt: "#242523",
        metalness: 0.82,
        roughness: 0.75,
        rustAmount: 0.18,
        dirtAmount: 0.30,
        scratchAmount: 0.70,
        bumpScale: 0.055,
        pattern: "diamond"
    },

    rubber: {
        color: "#242524",
        rust: "#3b332b",
        dirt: "#141513",
        metalness: 0,
        roughness: 0.96,
        rustAmount: 0,
        dirtAmount: 0.28,
        scratchAmount: 0.15,
        bumpScale: 0.025
    },

    copper: {
        color: "#865d45",
        rust: "#4e695d",
        dirt: "#292721",
        metalness: 0.88,
        roughness: 0.67,
        rustAmount: 0.28,
        dirtAmount: 0.25,
        scratchAmount: 0.55,
        bumpScale: 0.035
    }
});

// =============================================
// DETERMINISTIC RANDOM GENERATOR
// =============================================

function createRandom(seed) {

    let state = seed >>> 0;

    return function random() {

        state += 0x6D2B79F5;

        let value = state;

        value = Math.imul(
            value ^ (value >>> 15),
            value | 1
        );

        value ^= value + Math.imul(
            value ^ (value >>> 7),
            value | 61
        );

        return (
            (value ^ (value >>> 14)) >>> 0
        ) / 4294967296;
    };
}

function hashString(value) {

    let hash = 2166136261;

    for (let i = 0; i < value.length; i++) {

        hash ^= value.charCodeAt(i);

        hash = Math.imul(
            hash,
            16777619
        );
    }

    return hash >>> 0;
}

function mix(a, b, amount) {

    return a + (b - a) * amount;
}

function clamp(value, minimum, maximum) {

    return Math.max(
        minimum,
        Math.min(maximum, value)
    );
}

function smooth(value) {

    return value * value * (3 - 2 * value);
}

function hexToRGB(hex) {

    const value = parseInt(
        hex.replace("#", ""),
        16
    );

    return [
        (value >> 16) & 255,
        (value >> 8) & 255,
        value & 255
    ];
}

// =============================================
// TILEABLE MULTISCALE SURFACE NOISE
// =============================================

function createNoiseField(resolution, random) {

    const values = new Float32Array(
        resolution * resolution
    );

    for (let i = 0; i < values.length; i++) {

        values[i] = random();
    }

    return {

        sample(u, v) {

            const x = u * resolution;
            const y = v * resolution;

            const floorX = Math.floor(x);
            const floorY = Math.floor(y);

            const x0 =
                ((floorX % resolution) + resolution) %
                resolution;

            const y0 =
                ((floorY % resolution) + resolution) %
                resolution;

            const x1 = (x0 + 1) % resolution;
            const y1 = (y0 + 1) % resolution;

            const tx = smooth(x - floorX);
            const ty = smooth(y - floorY);

            const a = values[
                y0 * resolution + x0
            ];

            const b = values[
                y0 * resolution + x1
            ];

            const c = values[
                y1 * resolution + x0
            ];

            const d = values[
                y1 * resolution + x1
            ];

            return mix(
                mix(a, b, tx),
                mix(c, d, tx),
                ty
            );
        }
    };
}

// =============================================
// CANVAS UTILITIES
// =============================================

function createCanvas(size) {

    const canvas =
        document.createElement("canvas");

    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext("2d");

    if (!context) {

        throw new Error(
            "Industrial material canvas unavailable."
        );
    }

    return {
        canvas,
        context
    };
}

function makeTexture(
    canvas,
    colorSpace,
    anisotropy
) {

    const texture =
        new THREE.CanvasTexture(canvas);

    texture.colorSpace = colorSpace;

    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;

    texture.magFilter = THREE.LinearFilter;

    texture.minFilter =
        THREE.LinearMipmapLinearFilter;

    texture.generateMipmaps = true;

    texture.anisotropy = anisotropy;

    texture.needsUpdate = true;

    return texture;
}

// =============================================
// INDUSTRIAL SURFACE GENERATION
// =============================================

function generateSurface(
    definition,
    size,
    seed
) {

    const random = createRandom(seed);

    const colorSurface = createCanvas(size);
    const bumpSurface = createCanvas(size);
    const roughnessSurface = createCanvas(size);
    const metalnessSurface = createCanvas(size);

    const colorImage =
        colorSurface.context.createImageData(
            size,
            size
        );

    const bumpImage =
        bumpSurface.context.createImageData(
            size,
            size
        );

    const roughnessImage =
        roughnessSurface.context.createImageData(
            size,
            size
        );

    const metalnessImage =
        metalnessSurface.context.createImageData(
            size,
            size
        );

    const broadNoise =
        createNoiseField(8, random);

    const mediumNoise =
        createNoiseField(32, random);

    const fineNoise =
        createNoiseField(128, random);

    const rustNoise =
        createNoiseField(18, random);

    const base = hexToRGB(definition.color);
    const rust = hexToRGB(definition.rust);
    const dirt = hexToRGB(definition.dirt);

    for (let y = 0; y < size; y++) {

        const v = y / size;

        for (let x = 0; x < size; x++) {

            const u = x / size;

            const index =
                (y * size + x) * 4;

            const broad =
                broadNoise.sample(u, v);

            const medium =
                mediumNoise.sample(u, v);

            const fine =
                fineNoise.sample(u, v);

            const grain =
                random() - 0.5;

            const corrosion =
                rustNoise.sample(u, v) * 0.6 +
                medium * 0.3 +
                fine * 0.1;

            const rustThreshold =
                0.85 -
                definition.rustAmount * 0.55;

            const rustMask = clamp(
                (corrosion - rustThreshold) * 4,
                0,
                1
            );

            const dirtMask = clamp(
                (broad * 0.65 + medium * 0.35) *
                definition.dirtAmount * 1.8,
                0,
                0.85
            );

            let patternShade = 1;

            let patternHeight = 0;

            // Chipped industrial warning stripes.

            if (definition.pattern === "hazard") {

                const stripe = Math.floor(
                    (u + v) * 6
                ) % 2;

                patternShade =
                    stripe === 0 ? 1 : 0.20;

                const chip = clamp(
                    (fine - 0.73) * 5,
                    0,
                    1
                );

                patternShade = mix(
                    patternShade,
                    0.52,
                    chip
                );
            }

            // Raised diamond-pattern tread plate.

            if (definition.pattern === "diamond") {

                const cellX = u * 16;
                const cellY = v * 16;

                const column = Math.floor(cellX);
                const row = Math.floor(cellY);

                let dx =
                    cellX - column - 0.5;

                let dy =
                    cellY - row - 0.5;

                const direction =
                    (column + row) % 2 === 0
                        ? 1
                        : -1;

                const rotatedX =
                    (dx + dy * direction) *
                    Math.SQRT1_2;

                const rotatedY =
                    (dy - dx * direction) *
                    Math.SQRT1_2;

                const diamond =
                    Math.abs(rotatedX) / 0.36 +
                    Math.abs(rotatedY) / 0.10;

                if (diamond < 1) {

                    patternHeight =
                        smooth(1 - diamond) * 0.42;

                    patternShade =
                        1 + patternHeight * 0.40;
                }
            }

            const variation =
                (broad - 0.5) * 30 +
                (medium - 0.5) * 24 +
                (fine - 0.5) * 18 +
                grain * 14;

            for (
                let channel = 0;
                channel < 3;
                channel++
            ) {

                let color =
                    base[channel] *
                    patternShade;

                color = mix(
                    color,
                    rust[channel],
                    rustMask
                );

                color = mix(
                    color,
                    dirt[channel],
                    dirtMask
                );

                colorImage.data[
                    index + channel
                ] = clamp(
                    color + variation,
                    0,
                    255
                );
            }

            colorImage.data[index + 3] = 255;

            // Surface height for simulated
            // dents, corrosion and roughness.

            const height = clamp(
                128 +
                (broad - 0.5) * 20 +
                (medium - 0.5) * 30 +
                (fine - 0.5) * 22 +
                grain * 9 -
                rustMask * 24 +
                patternHeight * 130,
                0,
                255
            );

            // Roughness varies according to
            // corrosion and accumulated dirt.

            const roughness = clamp(
                definition.roughness +
                rustMask * 0.20 +
                dirtMask * 0.10 +
                (medium - 0.5) * 0.15,
                0.08,
                1
            ) * 255;

            // Corroded areas are less metallic
            // than exposed bare metal.

            const metalness = clamp(
                definition.metalness *
                (1 - rustMask * 0.85) *
                (1 - dirtMask * 0.35),
                0,
                1
            ) * 255;

            for (
                let channel = 0;
                channel < 3;
                channel++
            ) {

                bumpImage.data[
                    index + channel
                ] = height;

                roughnessImage.data[
                    index + channel
                ] = roughness;

                metalnessImage.data[
                    index + channel
                ] = metalness;
            }

            bumpImage.data[index + 3] = 255;
            roughnessImage.data[index + 3] = 255;
            metalnessImage.data[index + 3] = 255;
        }
    }

    colorSurface.context.putImageData(
        colorImage,
        0,
        0
    );

    bumpSurface.context.putImageData(
        bumpImage,
        0,
        0
    );

    roughnessSurface.context.putImageData(
        roughnessImage,
        0,
        0
    );

    metalnessSurface.context.putImageData(
        metalnessImage,
        0,
        0
    );

    addScratches(
        colorSurface.context,
        bumpSurface.context,
        roughnessSurface.context,
        metalnessSurface.context,
        definition,
        size,
        random
    );

    addWear(
        colorSurface.context,
        definition,
        size,
        random
    );

    return {
        color: colorSurface.canvas,
        bump: bumpSurface.canvas,
        roughness: roughnessSurface.canvas,
        metalness: metalnessSurface.canvas
    };
}

// =============================================
// METAL SCRATCHES AND GOUGES
// =============================================

function addScratches(
    color,
    bump,
    roughness,
    metalness,
    definition,
    size,
    random
) {

    const count = Math.floor(
        1800 * definition.scratchAmount
    );

    const scale = size / 1024;

    for (let i = 0; i < count; i++) {

        const x = random() * size;
        const y = random() * size;

        const length =
            (2 + Math.pow(random(), 3) * 90) *
            scale;

        const angle =
            random() * Math.PI * 2;

        const endX =
            x + Math.cos(angle) * length;

        const endY =
            y + Math.sin(angle) * length;

        const width =
            (0.3 + random() * 1.4) *
            scale;

        const opacity =
            0.05 + random() * 0.18;

        const highlight =
            random() > 0.35;

        const stroke = (
            context,
            style,
            lineWidth
        ) => {

            context.strokeStyle = style;
            context.lineWidth = lineWidth;
            context.lineCap = "round";

            // Wrap scratches across texture
            // boundaries to prevent visible seams.

            for (let ox = -1; ox <= 1; ox++) {

                for (let oy = -1; oy <= 1; oy++) {

                    context.beginPath();

                    context.moveTo(
                        x + ox * size,
                        y + oy * size
                    );

                    context.lineTo(
                        endX + ox * size,
                        endY + oy * size
                    );

                    context.stroke();
                }
            }
        };

        stroke(
            color,

            highlight
                ? `rgba(210,215,210,${opacity})`
                : `rgba(12,12,10,${opacity})`,

            width
        );

        stroke(
            bump,
            "rgba(20,20,20,0.22)",
            width
        );

        stroke(
            roughness,
            "rgba(100,100,100,0.18)",
            width
        );

        if (definition.metalness > 0.2) {

            stroke(
                metalness,
                "rgba(230,230,230,0.12)",
                width
            );
        }
    }
}

// =============================================
// GRIME AND SURFACE WEAR
// =============================================

function addWear(
    context,
    definition,
    size,
    random
) {

    const count = Math.floor(
        definition.dirtAmount * 100
    );

    for (let i = 0; i < count; i++) {

        const x = random() * size;
        const y = random() * size;

        const radius =
            size * (0.008 + random() * 0.065);

        const opacity =
            0.02 + random() * 0.07;

        for (let ox = -1; ox <= 1; ox++) {

            for (let oy = -1; oy <= 1; oy++) {

                const cx = x + ox * size;
                const cy = y + oy * size;

                const gradient =
                    context.createRadialGradient(
                        cx,
                        cy,
                        0,
                        cx,
                        cy,
                        radius
                    );

                gradient.addColorStop(
                    0,
                    `rgba(12,10,8,${opacity})`
                );

                gradient.addColorStop(
                    1,
                    "rgba(12,10,8,0)"
                );

                context.fillStyle = gradient;

                context.fillRect(
                    cx - radius,
                    cy - radius,
                    radius * 2,
                    radius * 2
                );
            }
        }
    }
}

// =============================================
// MATERIAL LIBRARY
// =============================================

export class IndustrialMaterialLibrary {

    constructor(renderer = null, options = {}) {

        this.renderer = renderer;

        this.textureSize = Math.round(
            clamp(
                options.textureSize ??
                SETTINGS.textureSize,
                128,
                2048
            )
        );

        this.seed =
            options.seed ??
            SETTINGS.defaultSeed;

        this.anisotropy = Math.min(

            SETTINGS.maximumAnisotropy,

            renderer?.capabilities
                ?.getMaxAnisotropy?.() ?? 1
        );

        this.surfaceCache = new Map();

        this.materialCache = new Map();

        this.ownedTextures = new Set();

        this.disposed = false;
    }

    // =========================================
    // GENERATE AND CACHE TEXTURES
    // =========================================

    getSurface(name) {

        if (this.disposed) {

            throw new Error(
                "Industrial material library disposed."
            );
        }

        if (this.surfaceCache.has(name)) {

            return this.surfaceCache.get(name);
        }

        const definition = DEFINITIONS[name];

        if (!definition) {

            throw new Error(
                `Unknown industrial material: ${name}`
            );
        }

        const seed =
            (this.seed ^ hashString(name)) >>> 0;

        const canvases = generateSurface(
            definition,
            this.textureSize,
            seed
        );

        const surface = {

            color: makeTexture(
                canvases.color,
                THREE.SRGBColorSpace,
                this.anisotropy
            ),

            bump: makeTexture(
                canvases.bump,
                THREE.NoColorSpace,
                this.anisotropy
            ),

            roughness: makeTexture(
                canvases.roughness,
                THREE.NoColorSpace,
                this.anisotropy
            ),

            metalness: makeTexture(
                canvases.metalness,
                THREE.NoColorSpace,
                this.anisotropy
            )
        };

        for (const texture of Object.values(surface)) {

            this.ownedTextures.add(texture);
        }

        this.surfaceCache.set(
            name,
            surface
        );

        return surface;
    }

    // =========================================
    // TEXTURE VARIANTS
    // =========================================

    createTextureVariant(
        source,
        repeatX,
        repeatY,
        rotation = 0
    ) {

        if (
            repeatX === 1 &&
            repeatY === 1 &&
            rotation === 0
        ) {

            return source;
        }

        const texture = source.clone();

        texture.repeat.set(
            repeatX,
            repeatY
        );

        texture.center.set(
            0.5,
            0.5
        );

        texture.rotation = rotation;

        texture.needsUpdate = true;

        this.ownedTextures.add(texture);

        return texture;
    }

    // =========================================
    // CREATE SHARED PBR MATERIAL
    // =========================================

    get(name, options = {}) {

        if (this.disposed) {

            throw new Error(
                "Industrial material library disposed."
            );
        }

        const definition = DEFINITIONS[name];

        if (!definition) {

            throw new Error(
                `Unknown industrial material: ${name}`
            );
        }

        const settings = {

            repeatX: options.repeatX ?? 1,

            repeatY: options.repeatY ?? 1,

            rotation: options.rotation ?? 0,

            color: options.color ?? 0xffffff,

            bumpScale:
                options.bumpScale ??
                definition.bumpScale,

            roughness:
                options.roughness ?? 1,

            metalness:
                options.metalness ?? 1,

            emissive:
                options.emissive ?? 0x000000,

            emissiveIntensity:
                options.emissiveIntensity ?? 0,

            side:
                options.side ?? THREE.FrontSide
        };

        const key = JSON.stringify([
            name,
            settings
        ]);

        if (this.materialCache.has(key)) {

            return this.materialCache.get(key);
        }

        const surface = this.getSurface(name);

        const variant = texture => {

            return this.createTextureVariant(
                texture,
                settings.repeatX,
                settings.repeatY,
                settings.rotation
            );
        };

        const material =
            new THREE.MeshStandardMaterial({

                name: `Industrial: ${name}`,

                color: settings.color,

                map: variant(
                    surface.color
                ),

                bumpMap: variant(
                    surface.bump
                ),

                bumpScale:
                    settings.bumpScale,

                roughnessMap: variant(
                    surface.roughness
                ),

                roughness:
                    settings.roughness,

                metalnessMap: variant(
                    surface.metalness
                ),

                metalness:
                    settings.metalness,

                emissive:
                    settings.emissive,

                emissiveIntensity:
                    settings.emissiveIntensity,

                side:
                    settings.side
            });

        this.materialCache.set(
            key,
            material
        );

        return material;
    }

    // =========================================
    // INDUSTRIAL LIGHT SOURCES
    // =========================================

    getLightMaterial(
        color = 0xffb45c,
        intensity = 2
    ) {

        if (this.disposed) {

            throw new Error(
                "Industrial material library disposed."
            );
        }

        const key =
            `light:${color}:${intensity}`;

        if (this.materialCache.has(key)) {

            return this.materialCache.get(key);
        }

        const material =
            new THREE.MeshStandardMaterial({

                name: "Industrial light emitter",

                color,

                emissive: color,

                emissiveIntensity: intensity,

                metalness: 0,

                roughness: 0.5
            });

        this.materialCache.set(
            key,
            material
        );

        return material;
    }

    // =========================================
    // PRELOAD SELECTED MATERIALS
    // =========================================

    preload(names = []) {

        for (const name of names) {

            this.getSurface(name);
        }
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getAvailableMaterials() {

        return Object.keys(DEFINITIONS);
    }

    getStats() {

        return {

            textureSize:
                this.textureSize,

            generatedSurfaces:
                this.surfaceCache.size,

            cachedMaterials:
                this.materialCache.size,

            textureObjects:
                this.ownedTextures.size,

            anisotropy:
                this.anisotropy
        };
    }

    // =========================================
    // RESOURCE CLEANUP
    // =========================================

    dispose() {

        if (this.disposed) return;

        this.disposed = true;

        for (
            const material of
            this.materialCache.values()
        ) {

            material.dispose();
        }

        for (const texture of this.ownedTextures) {

            texture.dispose();
        }

        this.materialCache.clear();

        this.surfaceCache.clear();

        this.ownedTextures.clear();
    }
}

// =============================================
// FACTORY
// =============================================

export function createIndustrialMaterials(
    renderer = null,
    options = {}
) {

    return new IndustrialMaterialLibrary(
        renderer,
        options
    );
}
