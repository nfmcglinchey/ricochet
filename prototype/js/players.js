
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * Industrial armored competitors.
 * Instanced mechanical components.
 * High-visibility identification.
 * Physical rolling and angular momentum.
 * Procedural contact shadows.
 * Directional combat indicators.
 * Electrical instability effects.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const P = CONFIG.player;
const W = CONFIG.world;
const I = CONFIG.instability;
const B = CONFIG.projectile;

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

const VISUAL = Object.freeze({

    shellMetalness: 0.68,
    shellRoughness: 0.48,

    armorMetalness: 0.78,
    armorRoughness: 0.46,

    identificationOpacity: 0.88,
    enemyIdentificationOpacity: 0.60,

    energyIntensity: 0.85,
    shellEmissiveIntensity: 0.16,

    contactShadowOpacity: 0.92,

    maximumTrailPoints: 12,

    instabilityThreshold: 75,
    highInstabilityThreshold: 125,
    criticalInstabilityThreshold: 175,

    electricalSegments: 18
});

function clamp(value, min, max) {

    return THREE.MathUtils.clamp(
        value,
        min,
        max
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

// =============================================
// PLAYER
// =============================================

export class Player {

    constructor(identity, spawn, sceneManager) {

        this.sceneManager = sceneManager;

        this.id = identity.id;
        this.name = identity.name;
        this.color = identity.color;
        this.human = identity.human;

        this.radius = P.radius;
        this.mass = P.mass;

        this.baseRadius = P.radius;
        this.baseMass = P.mass;

        this.position = new THREE.Vector3(
            spawn.x,
            spawn.y,
            spawn.z
        );

        this.previousPosition =
            this.position.clone();

        this.velocity = new THREE.Vector3();
        this.driveVelocity = new THREE.Vector3();
        this.externalVelocity = new THREE.Vector3();
        this.angularVelocity = new THREE.Vector3();

        this.input = new THREE.Vector2();
        this.inputStrength = 0;

        this.facing = new THREE.Vector3(
            -spawn.x,
            0,
            -spawn.z
        );

        if (this.facing.lengthSq() < 0.0001) {

            this.facing.set(0, 0, -1);
        }

        this.facing.normalize();

        this.alive = true;
        this.falling = false;
        this.eliminated = false;
        this.impacted = false;

        this.fallTime = 0;
        this.fallStartHeight = 0;

        this.eliminationTime = null;
        this.eliminatedBy = null;

        this.lastHitBy = null;
        this.lastHitTime = -Infinity;

        this.instability = I.initialValue;
        this.protection = P.spawnProtection;
        this.edgeProtected = false;

        this.ammo = B.maxAmmo;
        this.ammoRecharge = 0;
        this.fireCooldown = 0;

        this.score = 0;
        this.wins = 0;
        this.placement = null;

        this.shotsFired = 0;
        this.shotsHit = 0;
        this.bankShots = 0;
        this.knockouts = 0;

        this.powerup = null;
        this.activePowerup = null;
        this.powerupTime = 0;

        this.hitFlash = 0;

        this.rollAxis = new THREE.Vector3();

        this.rollQuaternion =
            new THREE.Quaternion();

        this.deltaPosition =
            new THREE.Vector3();

        this.visualTime = 0;

        this.random = createRandom(
            7919 + this.id * 104729
        );

        this.instanceMeshes = [];

        this.temporaryObject =
            new THREE.Object3D();

        this.electricalTimer = 0;

        this.disposed = false;

        this.createVisuals();
        this.updateVisuals(0);
    }

    // =========================================
    // VISUAL INITIALIZATION
    // =========================================

    createVisuals() {

        this.root = new THREE.Group();

        this.root.name =
            `Player ${this.id}: ${this.name}`;

        this.rollingBody = new THREE.Group();

        this.rollingBody.name =
            "Industrial Armored Shell";

        this.aimGroup = new THREE.Group();

        this.aimGroup.name =
            "Independent Aim Indicator";

        this.root.add(
            this.rollingBody,
            this.aimGroup
        );

        this.sceneManager.players.add(
            this.root
        );

        this.createMaterials();

        this.createSphere();
        this.createMechanicalDetails();

        this.createAimIndicator();
        this.createIdentificationRing();
        this.createGroundShadow();

        this.createInstabilityRing();
        this.createElectricalEffects();

        this.createTrail();
    }

    // =========================================
    // PROCEDURAL SURFACE TEXTURE
    // =========================================

    createSurfaceTexture() {

        const size = 128;

        const canvas =
            document.createElement("canvas");

        canvas.width = size;
        canvas.height = size;

        const context =
            canvas.getContext("2d");

        if (!context) {
            return null;
        }

        const random = createRandom(
            9713 + this.id * 101
        );

        context.fillStyle = "#bcbcbc";

        context.fillRect(
            0,
            0,
            size,
            size
        );

        // Fine variations in the metal surface.

        const image = context.getImageData(
            0,
            0,
            size,
            size
        );

        for (
            let i = 0;
            i < image.data.length;
            i += 4
        ) {

            const variation =
                (random() - 0.5) * 42;

            const value = clamp(
                190 + variation,
                0,
                255
            );

            image.data[i] = value;
            image.data[i + 1] = value;
            image.data[i + 2] = value;
            image.data[i + 3] = 255;
        }

        context.putImageData(
            image,
            0,
            0
        );

        // Directional abrasion marks.

        for (let i = 0; i < 240; i++) {

            const x = random() * size;
            const y = random() * size;

            const length =
                2 + random() * 18;

            context.strokeStyle =
                random() > 0.5
                    ? "rgba(255,255,255,0.18)"
                    : "rgba(0,0,0,0.18)";

            context.lineWidth =
                0.4 + random() * 0.8;

            context.beginPath();

            context.moveTo(x, y);

            context.lineTo(
                x + length,
                y + length * 0.15
            );

            context.stroke();
        }

        // Small patches of surface wear.

        for (let i = 0; i < 25; i++) {

            const x = random() * size;
            const y = random() * size;

            const radius =
                1 + random() * 5;

            context.fillStyle =
                "rgba(25,25,25,0.12)";

            context.beginPath();

            context.arc(
                x,
                y,
                radius,
                0,
                TAU
            );

            context.fill();
        }

        const texture =
            new THREE.CanvasTexture(canvas);

        texture.wrapS =
            THREE.RepeatWrapping;

        texture.wrapT =
            THREE.RepeatWrapping;

        texture.repeat.set(3, 2);

        texture.anisotropy = 2;

        texture.needsUpdate = true;

        return texture;
    }

    // =========================================
    // MATERIALS
    // =========================================

    createMaterials() {

        this.surfaceTexture =
            this.createSurfaceTexture();

        const identityColor =
            new THREE.Color(this.color);

        const shellColor =
            identityColor.clone();

        shellColor.multiplyScalar(0.78);

        this.materials = {

            shell: new THREE.MeshStandardMaterial({

                color: shellColor,

                metalness:
                    VISUAL.shellMetalness,

                roughness:
                    VISUAL.shellRoughness,

                bumpMap:
                    this.surfaceTexture,

                bumpScale: 0.018,

                roughnessMap:
                    this.surfaceTexture,

                emissive: identityColor,

                emissiveIntensity:
                    VISUAL.shellEmissiveIntensity
            }),

            armor: new THREE.MeshStandardMaterial({

                color: 0x303336,

                metalness:
                    VISUAL.armorMetalness,

                roughness:
                    VISUAL.armorRoughness,

                bumpMap:
                    this.surfaceTexture,

                bumpScale: 0.014
            }),

            steel: new THREE.MeshStandardMaterial({

                color: 0x9a9b97,

                metalness: 0.82,

                roughness: 0.40,

                bumpMap:
                    this.surfaceTexture,

                bumpScale: 0.009
            }),

            darkSteel: new THREE.MeshStandardMaterial({

                color: 0x202224,

                metalness: 0.72,

                roughness: 0.60
            }),

            energy: new THREE.MeshStandardMaterial({

                color: identityColor,

                emissive: identityColor,

                emissiveIntensity:
                    VISUAL.energyIntensity,

                metalness: 0.18,

                roughness: 0.45
            }),

            white: new THREE.MeshBasicMaterial({

                color: 0xf4f6f8,

                side: THREE.DoubleSide,

                toneMapped: false
            }),

            dark: new THREE.MeshBasicMaterial({

                color: 0x090b0d,

                side: THREE.DoubleSide,

                toneMapped: false
            }),

            identification:
                new THREE.MeshBasicMaterial({

                    color: identityColor,

                    transparent: true,

                    opacity: this.human
                        ? VISUAL.identificationOpacity
                        : VISUAL.enemyIdentificationOpacity,

                    depthWrite: false,

                    side: THREE.DoubleSide,

                    toneMapped: false
                }),

            instability:
                new THREE.MeshBasicMaterial({

                    color: 0xffd335,

                    transparent: true,

                    opacity: 0,

                    depthWrite: false,

                    side: THREE.DoubleSide,

                    toneMapped: false
                }),

            electricity:
                new THREE.LineBasicMaterial({

                    color: 0xffe6ad,

                    transparent: true,

                    opacity: 0.85,

                    depthWrite: false,

                    toneMapped: false
                })
        };
    }

    // =========================================
    // MAIN SHELL
    // =========================================

    createSphere() {

        const geometry =
            new THREE.SphereGeometry(

                this.radius,

                CONFIG.rendering
                    .sphereWidthSegments ?? 32,

                CONFIG.rendering
                    .sphereHeightSegments ?? 24
            );

        this.shell = new THREE.Mesh(
            geometry,
            this.materials.shell
        );

        this.shell.castShadow = false;
        this.shell.receiveShadow = false;

        this.rollingBody.add(
            this.shell
        );
    }

    // =========================================
    // INSTANCED MECHANICAL COMPONENTS
    // =========================================

    createInstances(
        geometry,
        material,
        transforms,
        parent = this.rollingBody
    ) {

        const mesh =
            new THREE.InstancedMesh(

                geometry,
                material,
                transforms.length
            );

        const object =
            this.temporaryObject;

        for (
            let i = 0;
            i < transforms.length;
            i++
        ) {

            const transform =
                transforms[i];

            object.position.set(
                0, 0, 0
            );

            object.quaternion.identity();

            object.scale.set(
                1, 1, 1
            );

            if (transform.position) {

                object.position.copy(
                    transform.position
                );
            }

            if (transform.quaternion) {

                object.quaternion.copy(
                    transform.quaternion
                );
            }

            if (transform.rotation) {

                object.rotation.set(
                    transform.rotation.x ?? 0,
                    transform.rotation.y ?? 0,
                    transform.rotation.z ?? 0
                );
            }

            if (transform.scale) {

                object.scale.copy(
                    transform.scale
                );
            }

            object.updateMatrix();

            mesh.setMatrixAt(
                i,
                object.matrix
            );
        }

        mesh.instanceMatrix.needsUpdate = true;

        mesh.castShadow = false;
        mesh.receiveShadow = false;

        mesh.computeBoundingSphere();

        parent.add(mesh);

        this.instanceMeshes.push(mesh);

        return mesh;
    }

    // =========================================
    // INDUSTRIAL ARMOR
    // =========================================

    createMechanicalDetails() {

        const r = this.radius;
        const M = this.materials;

        // Three intersecting mechanical bands.
        // All rotate with the physical shell.

        const bandGeometry =
            new THREE.TorusGeometry(
                r * 0.977,
                r * 0.047,
                6,
                32
            );

        const bandTransforms = [

            {
                rotation: {
                    x: Math.PI / 2
                }
            },

            {
                rotation: {
                    y: Math.PI / 2
                }
            },

            {
                rotation: {
                    x: 0,
                    y: 0,
                    z: 0
                }
            }
        ];

        this.createInstances(
            bandGeometry,
            M.armor,
            bandTransforms
        );

        // Recessed colored identification seams.

        const seamGeometry =
            new THREE.TorusGeometry(
                r * 1.012,
                r * 0.012,
                5,
                32
            );

        this.createInstances(
            seamGeometry,
            M.energy,
            bandTransforms
        );

        // Mechanical bearing caps.

        const directions = [

            new THREE.Vector3(1, 0, 0),
            new THREE.Vector3(-1, 0, 0),

            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, -1, 0),

            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, -1)
        ];

        const capTransforms = [];
        const insetTransforms = [];
        const boltTransforms = [];
        const coreTransforms = [];

        for (const direction of directions) {

            const orientation =
                new THREE.Quaternion()
                    .setFromUnitVectors(
                        UP,
                        direction
                    );

            capTransforms.push({

                position:
                    direction.clone()
                        .multiplyScalar(r * 0.94),

                quaternion:
                    orientation.clone()
            });

            insetTransforms.push({

                position:
                    direction.clone()
                        .multiplyScalar(r * 0.991),

                quaternion:
                    orientation.clone()
            });

            coreTransforms.push({

                position:
                    direction.clone()
                        .multiplyScalar(r * 1.009),

                quaternion:
                    orientation.clone()
            });

            // Six recessed fasteners per cap.

            for (let i = 0; i < 6; i++) {

                const angle =
                    i / 6 * TAU;

                const position =
                    new THREE.Vector3(

                        Math.cos(angle) *
                            r * 0.215,

                        r * 0.987,

                        Math.sin(angle) *
                            r * 0.215
                    );

                position.applyQuaternion(
                    orientation
                );

                boltTransforms.push({

                    position,

                    quaternion:
                        orientation.clone()
                });
            }
        }

        const capGeometry =
            new THREE.CylinderGeometry(

                r * 0.28,
                r * 0.31,
                r * 0.085,
                16
            );

        this.createInstances(
            capGeometry,
            M.steel,
            capTransforms
        );

        const insetGeometry =
            new THREE.CylinderGeometry(

                r * 0.175,
                r * 0.175,
                r * 0.028,
                16
            );

        this.createInstances(
            insetGeometry,
            M.darkSteel,
            insetTransforms
        );

        const boltGeometry =
            new THREE.CylinderGeometry(

                r * 0.025,
                r * 0.030,
                r * 0.022,
                6
            );

        this.createInstances(
            boltGeometry,
            M.darkSteel,
            boltTransforms
        );

        const coreGeometry =
            new THREE.CylinderGeometry(

                r * 0.095,
                r * 0.095,
                r * 0.018,
                12
            );

        this.createInstances(
            coreGeometry,
            M.energy,
            coreTransforms
        );
    }

    // =========================================
    // AIMING INDICATOR
    // =========================================

    createAimIndicator() {

        const r = this.radius;

        // Geometry is oriented upward.
        // Local negative Z is the firing direction.

        const shape = new THREE.Shape();

        shape.moveTo(
            0,
            r * 0.52
        );

        shape.lineTo(
            -r * 0.34,
            -r * 0.16
        );

        shape.lineTo(
            0,
            r * 0.04
        );

        shape.lineTo(
            r * 0.34,
            -r * 0.16
        );

        shape.closePath();

        const geometry =
            new THREE.ShapeGeometry(shape);

        geometry.rotateX(
            -Math.PI / 2
        );

        // Dark backing improves contrast
        // against brightly illuminated armor.

        this.aimBacking = new THREE.Mesh(
            geometry,
            this.materials.dark
        );

        this.aimBacking.scale.setScalar(
            1.30
        );

        this.aimBacking.position.set(
            0,
            r * 1.09,
            -r * 0.10
        );

        this.aimBacking.renderOrder = 3;

        this.aimGroup.add(
            this.aimBacking
        );

        this.aimArrow = new THREE.Mesh(
            geometry,
            this.materials.white
        );

        this.aimArrow.position.set(
            0,
            r * 1.12,
            -r * 0.10
        );

        this.aimArrow.renderOrder = 4;

        this.aimGroup.add(
            this.aimArrow
        );

        // Directional marker beyond the shell.

        const muzzleGeometry =
            new THREE.BoxGeometry(

                r * 0.14,
                r * 0.055,
                r * 0.30
            );

        this.muzzleMarker =
            new THREE.Mesh(

                muzzleGeometry,
                this.materials.energy
            );

        this.muzzleMarker.position.set(
            0,
            r * 0.10,
            -r * 1.24
        );

        this.aimGroup.add(
            this.muzzleMarker
        );

        this.aimGroup.visible =
            P.showFacingIndicator;
    }

    // =========================================
    // PLAYER IDENTIFICATION
    // =========================================

    createIdentificationRing() {

        const r = this.radius;

        const innerRadius = this.human
            ? r * 1.16
            : r * 1.13;

        const outerRadius = this.human
            ? r * 1.34
            : r * 1.24;

        const geometry =
            new THREE.RingGeometry(

                innerRadius,
                outerRadius,
                40
            );

        geometry.rotateX(
            -Math.PI / 2
        );

        this.identificationRing =
            new THREE.Mesh(

                geometry,
                this.materials.identification
            );

        this.identificationRing.position.y =
            -r + 0.030;

        this.identificationRing.renderOrder = 2;

        this.root.add(
            this.identificationRing
        );

        // Every competitor is identifiable.
        // The human player receives a thicker ring.

        this.identificationRing.visible = true;
    }

    // =========================================
    // PROCEDURAL CONTACT SHADOW
    // =========================================

    createGroundShadow() {

        const canvas =
            document.createElement("canvas");

        canvas.width = 64;
        canvas.height = 64;

        const context =
            canvas.getContext("2d");

        if (context) {

            const gradient =
                context.createRadialGradient(

                    32, 32, 0,

                    32, 32, 32
                );

            gradient.addColorStop(
                0,
                "rgba(0,0,0,0.94)"
            );

            gradient.addColorStop(
                0.32,
                "rgba(0,0,0,0.82)"
            );

            gradient.addColorStop(
                0.55,
                "rgba(0,0,0,0.48)"
            );

            gradient.addColorStop(
                0.80,
                "rgba(0,0,0,0.14)"
            );

            gradient.addColorStop(
                1,
                "rgba(0,0,0,0)"
            );

            context.fillStyle = gradient;

            context.fillRect(
                0,
                0,
                64,
                64
            );
        }

        this.shadowTexture =
            new THREE.CanvasTexture(canvas);

        this.shadowMaterial =
            new THREE.MeshBasicMaterial({

                map: this.shadowTexture,

                transparent: true,

                depthWrite: false,

                opacity:
                    VISUAL.contactShadowOpacity,

                toneMapped: false,

                polygonOffset: true,

                polygonOffsetFactor: -1,

                polygonOffsetUnits: -1
            });

        const size =
            this.radius * 3.1;

        const geometry =
            new THREE.PlaneGeometry(
                size,
                size
            );

        geometry.rotateX(
            -Math.PI / 2
        );

        this.groundShadow =
            new THREE.Mesh(

                geometry,
                this.shadowMaterial
            );

        this.groundShadow.position.y =
            -this.radius + 0.012;

        this.groundShadow.renderOrder = 1;

        this.root.add(
            this.groundShadow
        );
    }

    // =========================================
    // INSTABILITY INDICATOR
    // =========================================

    createInstabilityRing() {

        const geometry =
            new THREE.RingGeometry(

                this.radius * 1.43,

                this.radius * 1.57,

                40
            );

        geometry.rotateX(
            -Math.PI / 2
        );

        this.instabilityRing =
            new THREE.Mesh(

                geometry,
                this.materials.instability
            );

        this.instabilityRing.position.y =
            -this.radius + 0.045;

        this.instabilityRing.renderOrder = 3;

        this.instabilityRing.visible = false;

        this.root.add(
            this.instabilityRing
        );
    }

    // =========================================
    // ELECTRICAL INSTABILITY EFFECTS
    // =========================================

    createElectricalEffects() {

        this.electricalGeometry =
            new THREE.BufferGeometry();

        this.electricalPositions =
            new Float32Array(

                VISUAL.electricalSegments * 6
            );

        this.electricalGeometry.setAttribute(

            "position",

            new THREE.BufferAttribute(

                this.electricalPositions,

                3

            ).setUsage(
                THREE.DynamicDrawUsage
            )
        );

        this.electricalGeometry.setDrawRange(
            0,
            0
        );

        this.electricalArcs =
            new THREE.LineSegments(

                this.electricalGeometry,

                this.materials.electricity
            );

        this.electricalArcs.visible = false;

        this.electricalArcs.frustumCulled = false;

        this.rollingBody.add(
            this.electricalArcs
        );
    }

    updateElectricalEffects(deltaTime) {

        if (

            !this.alive ||

            this.falling ||

            this.instability <
                VISUAL.highInstabilityThreshold

        ) {

            this.electricalArcs.visible = false;

            return;
        }

        const critical =
            this.instability >=
                VISUAL.criticalInstabilityThreshold;

        this.electricalTimer -= deltaTime;

        if (this.electricalTimer > 0) {

            return;
        }

        // Update at a lower frequency than
        // rendering to avoid excessive work.

        this.electricalTimer = critical
            ? 0.065
            : 0.12;

        const visible =
            this.random() <
                (critical ? 0.85 : 0.40);

        this.electricalArcs.visible = visible;

        if (!visible) return;

        const r = this.radius;

        const arcCount =
            critical ? 3 : 1;

        const segmentsPerArc = 6;

        let offset = 0;

        for (
            let arc = 0;
            arc < arcCount;
            arc++
        ) {

            const startAngle =
                this.random() * TAU;

            const latitude =
                (this.random() - 0.5) * 1.5;

            const span =
                0.45 + this.random() * 0.8;

            let previousX = 0;
            let previousY = 0;
            let previousZ = 0;

            for (
                let i = 0;
                i <= segmentsPerArc;
                i++
            ) {

                const progress =
                    i / segmentsPerArc;

                const angle =
                    startAngle +
                    progress * span;

                const height =
                    latitude +
                    (this.random() - 0.5) * 0.30;

                const radius =
                    r * (
                        1.04 +
                        this.random() * 0.14
                    );

                const x =
                    Math.cos(angle) *
                    Math.cos(height) *
                    radius;

                const y =
                    Math.sin(height) *
                    radius;

                const z =
                    Math.sin(angle) *
                    Math.cos(height) *
                    radius;

                if (i > 0) {

                    this.electricalPositions[
                        offset++
                    ] = previousX;

                    this.electricalPositions[
                        offset++
                    ] = previousY;

                    this.electricalPositions[
                        offset++
                    ] = previousZ;

                    this.electricalPositions[
                        offset++
                    ] = x;

                    this.electricalPositions[
                        offset++
                    ] = y;

                    this.electricalPositions[
                        offset++
                    ] = z;
                }

                previousX = x;
                previousY = y;
                previousZ = z;
            }
        }

        this.materials.electricity.color.setHex(

            critical
                ? 0xfff0c5
                : 0xffcf65
        );

        this.materials.electricity.opacity =

            critical ? 0.90 : 0.65;

        this.electricalGeometry.attributes
            .position.needsUpdate = true;

        this.electricalGeometry.setDrawRange(

            0,

            offset / 3
        );
    }

    // =========================================
    // MOVEMENT TRAIL
    // =========================================

    createTrail() {

        this.trailPoints = [];

        this.maximumTrailPoints =
            VISUAL.maximumTrailPoints;

        this.trailGeometry =
            new THREE.BufferGeometry();

        this.trailPositions =
            new Float32Array(

                this.maximumTrailPoints * 3
            );

        this.trailColors =
            new Float32Array(

                this.maximumTrailPoints * 3
            );

        this.trailGeometry.setAttribute(

            "position",

            new THREE.BufferAttribute(

                this.trailPositions,

                3

            ).setUsage(
                THREE.DynamicDrawUsage
            )
        );

        this.trailGeometry.setAttribute(

            "color",

            new THREE.BufferAttribute(

                this.trailColors,

                3

            ).setUsage(
                THREE.DynamicDrawUsage
            )
        );

        this.trailGeometry.setDrawRange(
            0,
            0
        );

        this.trailMaterial =
            new THREE.LineBasicMaterial({

                vertexColors: true,

                transparent: true,

                opacity: 0.32,

                depthWrite: false
            });

        this.trail = new THREE.Line(

            this.trailGeometry,

            this.trailMaterial
        );

        this.trail.frustumCulled = false;

        this.sceneManager.effects.add(
            this.trail
        );

        this.trailColor =
            new THREE.Color(this.color);
    }

    clearTrail() {

        this.trailPoints.length = 0;

        this.trailGeometry.setDrawRange(
            0,
            0
        );
    }

    updateTrail() {

        if (

            !this.alive ||

            this.falling ||

            this.velocity.lengthSq() < 4

        ) {

            this.clearTrail();

            return;
        }

        const last = this.trailPoints[
            this.trailPoints.length - 1
        ];

        const y =
            W.platformElevation + 0.06;

        const distanceFromLast = last

            ? Math.hypot(

                this.position.x - last.x,

                y - last.y,

                this.position.z - last.z
            )

            : Infinity;

        if (distanceFromLast > 0.07) {

            this.trailPoints.push(

                new THREE.Vector3(

                    this.position.x,

                    y,

                    this.position.z
                )
            );
        }

        while (

            this.trailPoints.length >

            this.maximumTrailPoints

        ) {

            this.trailPoints.shift();
        }

        let distance = 0;

        for (

            let i = this.trailPoints.length - 1;

            i > 0;

            i--

        ) {

            distance +=

                this.trailPoints[i].distanceTo(

                    this.trailPoints[i - 1]
                );

            if (distance > P.trailLength) {

                this.trailPoints.splice(
                    0,
                    i
                );

                break;
            }
        }

        const count =
            this.trailPoints.length;

        for (let i = 0; i < count; i++) {

            const point =
                this.trailPoints[i];

            const index = i * 3;

            const strength =
                (i + 1) / count;

            this.trailPositions[index] =
                point.x;

            this.trailPositions[index + 1] =
                point.y;

            this.trailPositions[index + 2] =
                point.z;

            this.trailColors[index] =

                this.trailColor.r *
                strength;

            this.trailColors[index + 1] =

                this.trailColor.g *
                strength;

            this.trailColors[index + 2] =

                this.trailColor.b *
                strength;
        }

        this.trailGeometry.attributes
            .position.needsUpdate = true;

        this.trailGeometry.attributes
            .color.needsUpdate = true;

        this.trailGeometry.setDrawRange(
            0,
            count
        );
    }

    // =========================================
    // INPUT AND FACING
    // =========================================

    setInput(x, z, strength = null) {

        if (!this.alive || this.falling) {

            this.clearInput();

            return;
        }

        if (

            !Number.isFinite(x) ||

            !Number.isFinite(z)

        ) {

            this.clearInput();

            return;
        }

        const length =
            Math.hypot(x, z);

        const amount = clamp(

            strength ?? length,

            0,

            1
        );

        if (

            length < 0.0001 ||

            amount < CONFIG.controls.deadZone

        ) {

            this.clearInput();

            return;
        }

        this.input.set(

            x / length,

            z / length
        );

        this.inputStrength = amount;

        this.setFacing(x, z);
    }

    clearInput() {

        this.input.set(0, 0);

        this.inputStrength = 0;
    }

    setFacing(x, z) {

        if (

            !Number.isFinite(x) ||

            !Number.isFinite(z)

        ) {

            return;
        }

        const length =
            Math.hypot(x, z);

        if (length < 0.0001) return;

        this.facing.set(

            x / length,

            0,

            z / length
        );
    }

    getSpeed() {

        return Math.hypot(

            this.velocity.x,

            this.velocity.z
        );
    }

    getKnockbackMultiplier() {

        if (!I.enabled) return 1;

        return Math.min(

            I.maximumKnockbackMultiplier,

            1 +

            this.instability *

            I.knockbackPerPercent
        );
    }

    // =========================================
    // COMBAT FEEDBACK
    // =========================================

    registerHit(

        amount,

        attackerId = null,

        time = 0

    ) {

        if (!this.alive || this.falling) {

            return;
        }

        if (I.enabled) {

            this.instability = clamp(

                this.instability +

                    Math.max(0, amount),

                0,

                I.maximumValue
            );
        }

        if (

            attackerId !== null &&

            attackerId !== this.id

        ) {

            this.lastHitBy = attackerId;

            this.lastHitTime = time;
        }

        this.hitFlash = 0.14;
    }

    updateInstabilityVisual() {

        const material =
            this.materials.instability;

        if (

            this.falling ||

            !this.alive ||

            this.instability <
                VISUAL.instabilityThreshold

        ) {

            this.instabilityRing.visible = false;

            return;
        }

        this.instabilityRing.visible = true;

        if (

            this.instability >=

                VISUAL.criticalInstabilityThreshold

        ) {

            material.color.setHex(
                0xff495b
            );

            material.opacity =

                0.70 +

                Math.sin(
                    this.visualTime * 10
                ) * 0.20;

        } else if (

            this.instability >=

                VISUAL.highInstabilityThreshold

        ) {

            material.color.setHex(
                0xff8c42
            );

            material.opacity = 0.70;

        } else {

            material.color.setHex(
                0xffd335
            );

            material.opacity = 0.48;
        }
    }

    // =========================================
    // PHYSICAL ROLLING
    // =========================================

    updateRolling(deltaTime) {

        if (!P.physicalRolling) return;

        if (this.falling) {

            const angularSpeed =
                this.angularVelocity.length();

            if (angularSpeed > 0.0001) {

                this.rollAxis.copy(

                    this.angularVelocity

                ).normalize();

                this.rollQuaternion
                    .setFromAxisAngle(

                        this.rollAxis,

                        angularSpeed *
                            deltaTime
                    );

                this.rollingBody.quaternion

                    .premultiply(
                        this.rollQuaternion
                    )

                    .normalize();
            }

            return;
        }

        if (!this.alive) return;

        this.deltaPosition.subVectors(

            this.position,

            this.previousPosition
        );

        this.deltaPosition.y = 0;

        const distance =
            this.deltaPosition.length();

        if (distance < 0.00001) return;

        this.rollAxis.crossVectors(

            UP,

            this.deltaPosition

        ).normalize();

        const angle =
            distance / this.radius;

        this.rollQuaternion.setFromAxisAngle(

            this.rollAxis,

            angle
        );

        this.rollingBody.quaternion

            .premultiply(
                this.rollQuaternion
            )

            .normalize();

        this.angularVelocity.crossVectors(

            UP,

            this.velocity
        );

        this.angularVelocity.divideScalar(
            this.radius
        );
    }

    // =========================================
    // FALLING AND ELIMINATION
    // =========================================

    beginFall(

        time = 0,

        attackerId = null

    ) {

        if (

            this.falling ||

            this.eliminated

        ) {

            return false;
        }

        this.alive = false;

        this.falling = true;

        this.eliminated = true;

        this.impacted = false;

        this.fallTime = 0;

        this.fallStartHeight =
            this.position.y;

        this.eliminationTime = time;

        this.eliminatedBy = attackerId;

        this.clearInput();

        // Preserve horizontal and rotational
        // momentum during elimination.

        this.velocity.y = 0;

        this.angularVelocity.crossVectors(

            UP,

            this.velocity
        );

        this.angularVelocity.divideScalar(
            this.radius
        );

        this.aimGroup.visible = false;

        this.identificationRing.visible = false;

        this.instabilityRing.visible = false;

        this.groundShadow.visible = false;

        this.electricalArcs.visible = false;

        this.clearTrail();

        return true;
    }

    completeFall() {

        if (!this.falling) return false;

        this.falling = false;

        this.impacted = true;

        this.velocity.set(0, 0, 0);

        this.angularVelocity.set(0, 0, 0);

        this.root.visible = false;

        return true;
    }

    // =========================================
    // FRAME UPDATE
    // =========================================

    updateVisuals(deltaTime) {

        if (

            this.disposed ||

            !Number.isFinite(deltaTime) ||

            deltaTime < 0

        ) {

            return;
        }

        this.visualTime += deltaTime;

        this.updateRolling(deltaTime);

        this.root.position.copy(
            this.position
        );

        // Independent aim indicator.

        this.aimGroup.rotation.y =
            Math.atan2(

                -this.facing.x,

                -this.facing.z
            );

        if (this.hitFlash > 0) {

            this.hitFlash = Math.max(

                0,

                this.hitFlash -
                    deltaTime
            );
        }

        const flash =
            this.hitFlash / 0.14;

        this.materials.shell.emissiveIntensity =

            VISUAL.shellEmissiveIntensity +

            flash * 1.2;

        let energyIntensity =
            VISUAL.energyIntensity;

        // Spawn protection feedback.

        if (

            this.protection > 0 &&

            this.alive

        ) {

            energyIntensity +=

                Math.sin(
                    this.visualTime * 18
                ) * 0.35;
        }

        // Increased electrical activity
        // as the shell becomes unstable.

        if (

            this.alive &&

            this.instability >=
                VISUAL.highInstabilityThreshold

        ) {

            energyIntensity +=

                Math.sin(
                    this.visualTime * 12
                ) * 0.18;
        }

        energyIntensity += flash * 0.65;

        this.materials.energy.emissiveIntensity =

            Math.max(
                0,
                energyIntensity
            );

        // Keep identification independent
        // of arena lighting and shell rotation.

        this.identificationRing.visible =
            this.alive && !this.falling;

        this.materials.identification.opacity =

            this.human

                ? VISUAL.identificationOpacity

                : VISUAL.enemyIdentificationOpacity;

        this.updateInstabilityVisual();

        this.updateElectricalEffects(
            deltaTime
        );

        this.updateTrail();

        this.previousPosition.copy(
            this.position
        );
    }

    // =========================================
    // RESET
    // =========================================

    reset(spawn, preserveScore = true) {

        this.position.set(

            spawn.x,

            spawn.y,

            spawn.z
        );

        this.previousPosition.copy(
            this.position
        );

        this.velocity.set(0, 0, 0);

        this.driveVelocity.set(0, 0, 0);

        this.externalVelocity.set(0, 0, 0);

        this.angularVelocity.set(0, 0, 0);

        this.clearInput();

        this.setFacing(

            -spawn.x,

            -spawn.z
        );

        this.radius = this.baseRadius;

        this.mass = this.baseMass;

        this.alive = true;

        this.falling = false;

        this.eliminated = false;

        this.impacted = false;

        this.fallTime = 0;

        this.fallStartHeight = 0;

        this.eliminationTime = null;

        this.eliminatedBy = null;

        this.lastHitBy = null;

        this.lastHitTime = -Infinity;

        this.instability = I.initialValue;

        this.protection = P.spawnProtection;

        this.edgeProtected = false;

        this.ammo = B.maxAmmo;

        this.ammoRecharge = 0;

        this.fireCooldown = 0;

        this.placement = null;

        this.powerup = null;

        this.activePowerup = null;

        this.powerupTime = 0;

        this.hitFlash = 0;

        this.visualTime = 0;

        this.electricalTimer = 0;

        this.random = createRandom(

            7919 + this.id * 104729
        );

        if (!preserveScore) {

            this.score = 0;

            this.wins = 0;

            this.shotsFired = 0;

            this.shotsHit = 0;

            this.bankShots = 0;

            this.knockouts = 0;
        }

        this.rollingBody.quaternion.identity();

        this.root.scale.setScalar(1);

        this.root.visible = true;

        this.aimGroup.visible =
            P.showFacingIndicator;

        this.identificationRing.visible = true;

        this.groundShadow.visible = true;

        this.instabilityRing.visible = false;

        this.electricalArcs.visible = false;

        this.electricalGeometry.setDrawRange(
            0,
            0
        );

        this.clearTrail();

        this.updateVisuals(0);
    }

    // =========================================
    // RESOURCE CLEANUP
    // =========================================

    dispose() {

        if (this.disposed) return;

        this.disposed = true;

        const geometries = new Set();

        const materials = new Set();

        const textures = new Set();

        this.root.traverse(object => {

            if (object.geometry) {

                geometries.add(
                    object.geometry
                );
            }

            if (object.material) {

                const list = Array.isArray(
                    object.material
                )

                    ? object.material

                    : [object.material];

                for (const material of list) {

                    materials.add(material);
                }
            }
        });

        for (

            const material of

            Object.values(this.materials)

        ) {

            materials.add(material);
        }

        geometries.add(
            this.trailGeometry
        );

        materials.add(
            this.trailMaterial
        );

        materials.add(
            this.shadowMaterial
        );

        if (this.shadowTexture) {

            textures.add(
                this.shadowTexture
            );
        }

        if (this.surfaceTexture) {

            textures.add(
                this.surfaceTexture
            );
        }

        for (const mesh of this.instanceMeshes) {

            mesh.dispose?.();
        }

        for (const geometry of geometries) {

            geometry.dispose();
        }

        for (const material of materials) {

            material.dispose();
        }

        for (const texture of textures) {

            texture.dispose();
        }

        this.root.removeFromParent();

        this.trail.removeFromParent();

        this.root.clear();

        this.trailPoints.length = 0;

        this.instanceMeshes.length = 0;
    }
}

// =============================================
// PLAYER MANAGER
// =============================================

export class PlayerManager {

    constructor(sceneManager, arena) {

        this.sceneManager = sceneManager;

        this.arena = arena;

        this.players = [];

        this.createPlayers();
    }

    createPlayers() {

        const spawns =
            this.arena.getSpawnPoints();

        for (

            let i = 0;

            i < CONFIG.players.length;

            i++

        ) {

            const identity =
                CONFIG.players[i];

            const spawn =
                spawns[i];

            const player = new Player(

                identity,

                spawn,

                this.sceneManager
            );

            this.players.push(player);
        }
    }

    getHuman() {

        return this.players.find(

            player => player.human
        );
    }

    getPlayer(id) {

        return this.players.find(

            player => player.id === id
        );
    }

    getSurvivors() {

        return this.players.filter(

            player => player.alive
        );
    }

    getFallingPlayers() {

        return this.players.filter(

            player => player.falling
        );
    }

    updateVisuals(deltaTime) {

        for (const player of this.players) {

            player.updateVisuals(
                deltaTime
            );
        }
    }

    reset(preserveScore = true) {

        const spawns =
            this.arena.getSpawnPoints();

        for (

            let i = 0;

            i < this.players.length;

            i++

        ) {

            this.players[i].reset(

                spawns[i],

                preserveScore
            );
        }
    }

    dispose() {

        for (const player of this.players) {

            player.dispose();
        }

        this.players.length = 0;
    }
}

// =============================================
// FACTORY
// =============================================

export function createPlayers(

    sceneManager,

    arena

) {

    return new PlayerManager(

        sceneManager,

        arena
    );
}
