
/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * Player geometry, visual rolling,
 * aiming indicators and elimination effects.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const P = CONFIG.player;
const W = CONFIG.world;
const I = CONFIG.instability;
const B = CONFIG.projectile;

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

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

        this.driveVelocity =
            new THREE.Vector3();

        this.externalVelocity =
            new THREE.Vector3();

        this.angularVelocity =
            new THREE.Vector3();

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

        this.createVisuals();

        this.updateVisuals(0);

    }

    // =========================================
    // PLAYER GEOMETRY
    // =========================================

    createVisuals() {

        this.root = new THREE.Group();

        this.root.name =
            `Player ${this.id}: ${this.name}`;

        // Rotating mechanical shell.

        this.rollingBody = new THREE.Group();

        this.rollingBody.name = "Rolling Shell";

        // Independent directional indicator.

        this.aimGroup = new THREE.Group();

        this.aimGroup.name = "Aim Indicator";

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

        this.createTrail();

    }

    createMaterials() {

        this.materials = {

            shell: new THREE.MeshStandardMaterial({

                color: this.color,

                metalness: 0.48,

                roughness: 0.28,

                emissive: this.color,

                emissiveIntensity: 0.08

            }),

            armor: new THREE.MeshStandardMaterial({

                color: 0x283447,

                metalness: 0.72,

                roughness: 0.34

            }),

            steel: new THREE.MeshStandardMaterial({

                color: 0xaebbd0,

                metalness: 0.65,

                roughness: 0.28

            }),

            energy: new THREE.MeshStandardMaterial({

                color: this.color,

                emissive: this.color,

                emissiveIntensity: 1.6,

                metalness: 0.15,

                roughness: 0.3

            }),

            white: new THREE.MeshBasicMaterial({

                color: 0xf2f7ff

            }),

            dark: new THREE.MeshBasicMaterial({

                color: 0x111827

            }),

            identification: new THREE.MeshBasicMaterial({

                color: this.color,

                transparent: true,

                opacity: 0.85,

                depthWrite: false

            }),

            instability: new THREE.MeshBasicMaterial({

                color: 0xffd335,

                transparent: true,

                opacity: 0,

                depthWrite: false

            })

        };

    }

    createSphere() {

        const geometry = new THREE.SphereGeometry(

            this.radius,

            CONFIG.rendering.sphereWidthSegments,

            CONFIG.rendering.sphereHeightSegments

        );

        this.shell = new THREE.Mesh(

            geometry,

            this.materials.shell

        );

        this.shell.castShadow = true;

        this.shell.receiveShadow = true;

        this.rollingBody.add(this.shell);

    }

    // =========================================
    // MECHANICAL SHELL DETAILS
    // =========================================

    createMechanicalDetails() {

        const r = this.radius;
        const M = this.materials;

        // Recessed mechanical bands.
        // These rotate with the sphere.

        const bandGeometry =
            new THREE.TorusGeometry(

                r * 0.985,

                r * 0.055,

                8,

                48

            );

        const bandA = new THREE.Mesh(

            bandGeometry,

            M.armor

        );

        bandA.rotation.x = Math.PI / 2;

        this.rollingBody.add(bandA);

        const bandB = new THREE.Mesh(

            bandGeometry,

            M.armor

        );

        bandB.rotation.y = Math.PI / 2;

        this.rollingBody.add(bandB);

        // Thin illuminated shell seams.

        const seamGeometry =
            new THREE.TorusGeometry(

                r * 0.998,

                r * 0.015,

                6,

                48

            );

        const seamA = new THREE.Mesh(

            seamGeometry,

            M.energy

        );

        seamA.rotation.x = Math.PI / 2;

        this.rollingBody.add(seamA);

        const seamB = new THREE.Mesh(

            seamGeometry,

            M.energy

        );

        seamB.rotation.y = Math.PI / 2;

        this.rollingBody.add(seamB);

        // Mechanical circular end caps.

        const capGeometry =
            new THREE.CylinderGeometry(

                r * 0.29,

                r * 0.32,

                r * 0.09,

                24

            );

        const insetGeometry =
            new THREE.CylinderGeometry(

                r * 0.19,

                r * 0.19,

                r * 0.025,

                24

            );

        const directions = [

            new THREE.Vector3(1, 0, 0),

            new THREE.Vector3(-1, 0, 0),

            new THREE.Vector3(0, 1, 0),

            new THREE.Vector3(0, -1, 0),

            new THREE.Vector3(0, 0, 1),

            new THREE.Vector3(0, 0, -1)

        ];

        for (const direction of directions) {

            const cap = new THREE.Mesh(

                capGeometry,

                M.steel

            );

            cap.position.copy(direction)
                .multiplyScalar(r * 0.94);

            cap.quaternion.setFromUnitVectors(

                UP,

                direction

            );

            this.rollingBody.add(cap);

            const inset = new THREE.Mesh(

                insetGeometry,

                M.armor

            );

            inset.position.copy(direction)
                .multiplyScalar(r * 0.995);

            inset.quaternion.setFromUnitVectors(

                UP,

                direction

            );

            this.rollingBody.add(inset);

        }

    }

    // =========================================
    // AIMING INDICATOR
    // =========================================

    createAimIndicator() {

        const r = this.radius;

        // Arrow points along local negative Z.
        // It does not rotate with the shell.

        const shape = new THREE.Shape();

        shape.moveTo(0, -r * 0.48);

        shape.lineTo(r * 0.29, r * 0.12);

        shape.lineTo(0, -r * 0.02);

        shape.lineTo(-r * 0.29, r * 0.12);

        shape.closePath();

        const geometry =
            new THREE.ShapeGeometry(shape);

        geometry.rotateX(Math.PI / 2);

        // White chevron remains readable
        // regardless of shell rotation.

        this.aimArrow = new THREE.Mesh(

            geometry,

            this.materials.white

        );

        this.aimArrow.position.y =
            r * 1.10;

        this.aimArrow.renderOrder = 3;

        this.aimGroup.add(this.aimArrow);

        // Small directional firing marker.

        const muzzleGeometry =
            new THREE.BoxGeometry(

                r * 0.10,

                r * 0.06,

                r * 0.22

            );

        this.muzzleMarker = new THREE.Mesh(

            muzzleGeometry,

            this.materials.energy

        );

        this.muzzleMarker.position.set(

            0,

            r * 0.15,

            -r * 1.15

        );

        this.aimGroup.add(this.muzzleMarker);

        this.aimGroup.visible =
            P.showFacingIndicator;

    }

    // =========================================
    // PLAYER IDENTIFICATION
    // =========================================

    createIdentificationRing() {

        const r = this.radius;

        const geometry =
            new THREE.RingGeometry(

                r * 1.18,

                r * 1.25,

                48

            );

        geometry.rotateX(-Math.PI / 2);

        this.identificationRing =
            new THREE.Mesh(

                geometry,

                this.materials.identification

            );

        this.identificationRing.position.y =
            -r + 0.025;

        this.root.add(

            this.identificationRing

        );

        // Only the human player receives
        // the persistent outer identification ring.

        this.identificationRing.visible =
            this.human;

    }

    // =========================================
    // CONTACT SHADOW
    // =========================================

    createGroundShadow() {

        const canvas =
            document.createElement("canvas");

        canvas.width = 64;
        canvas.height = 64;

        const context =
            canvas.getContext("2d");

        const gradient =
            context.createRadialGradient(

                32, 32, 0,

                32, 32, 32

            );

        gradient.addColorStop(

            0,

            "rgba(0,0,0,0.65)"

        );

        gradient.addColorStop(

            0.45,

            "rgba(0,0,0,0.38)"

        );

        gradient.addColorStop(

            1,

            "rgba(0,0,0,0)"

        );

        context.fillStyle = gradient;

        context.fillRect(0, 0, 64, 64);

        this.shadowTexture =
            new THREE.CanvasTexture(canvas);

        this.shadowMaterial =
            new THREE.MeshBasicMaterial({

                map: this.shadowTexture,

                transparent: true,

                depthWrite: false,

                opacity: 0.8

            });

        const size = this.radius * 3.2;

        const geometry =
            new THREE.PlaneGeometry(size, size);

        geometry.rotateX(-Math.PI / 2);

        this.groundShadow = new THREE.Mesh(

            geometry,

            this.shadowMaterial

        );

        this.groundShadow.position.y =
            -this.radius + 0.012;

        this.root.add(this.groundShadow);

    }

    // =========================================
    // INSTABILITY FEEDBACK
    // =========================================

    createInstabilityRing() {

        const geometry =
            new THREE.RingGeometry(

                this.radius * 1.34,

                this.radius * 1.43,

                48

            );

        geometry.rotateX(-Math.PI / 2);

        this.instabilityRing = new THREE.Mesh(

            geometry,

            this.materials.instability

        );

        this.instabilityRing.position.y =
            -this.radius + 0.035;

        this.instabilityRing.visible = false;

        this.root.add(this.instabilityRing);

    }

    // =========================================
    // SHORT MOVEMENT TRAIL
    // =========================================

    createTrail() {

        this.trailPoints = [];

        this.maximumTrailPoints = 12;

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

        this.trailGeometry.setDrawRange(0, 0);

        this.trailMaterial =
            new THREE.LineBasicMaterial({

                vertexColors: true,

                transparent: true,

                opacity: 0.35,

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

    updateTrail() {

        if (

            !this.alive ||

            this.falling ||

            this.velocity.lengthSq() < 4

        ) {

            this.trailPoints.length = 0;

            this.trailGeometry.setDrawRange(

                0, 0

            );

            return;

        }

        const point = this.position.clone();

        point.y =

            W.platformElevation + 0.06;

        const last = this.trailPoints[

            this.trailPoints.length - 1

        ];

        if (

            !last ||

            last.distanceTo(point) > 0.07

        ) {

            this.trailPoints.push(point);

        }

        while (

            this.trailPoints.length >

                this.maximumTrailPoints

        ) {

            this.trailPoints.shift();

        }

        // Limit the trail by actual distance,
        // rather than only by frame count.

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

                this.trailPoints.splice(0, i);

                break;

            }

        }

        const count = this.trailPoints.length;

        for (let i = 0; i < count; i++) {

            const p = this.trailPoints[i];

            const index = i * 3;

            const strength =

                (i + 1) / count;

            this.trailPositions[index] = p.x;

            this.trailPositions[index + 1] = p.y;

            this.trailPositions[index + 2] = p.z;

            this.trailColors[index] =

                this.trailColor.r * strength;

            this.trailColors[index + 1] =

                this.trailColor.g * strength;

            this.trailColors[index + 2] =

                this.trailColor.b * strength;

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

        const length = Math.hypot(x, z);

        const amount = THREE.MathUtils.clamp(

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

        const length = Math.hypot(x, z);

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

            this.instability =

                THREE.MathUtils.clamp(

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

            this.instability < 75

        ) {

            this.instabilityRing.visible = false;

            return;

        }

        this.instabilityRing.visible = true;

        if (this.instability >= 175) {

            material.color.setHex(0xff495b);

            material.opacity =

                0.55 +

                Math.sin(this.visualTime * 10) *

                0.2;

        } else if (this.instability >= 125) {

            material.color.setHex(0xff8c42);

            material.opacity = 0.65;

        } else {

            material.color.setHex(0xffd335);

            material.opacity = 0.45;

        }

    }

    // =========================================
    // PHYSICAL VISUAL ROLLING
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

                        angularSpeed * deltaTime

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

        // Rolling without slipping:
        //
        // Angular displacement = distance / radius
        //
        // Rotation axis = surface normal
        //                 cross movement direction.

        this.rollAxis.crossVectors(

            UP,

            this.deltaPosition

        ).normalize();

        const angle = distance / this.radius;

        this.rollQuaternion.setFromAxisAngle(

            this.rollAxis,

            angle

        );

        this.rollingBody.quaternion

            .premultiply(this.rollQuaternion)

            .normalize();

        // Preserve rotational momentum
        // when leaving the platform.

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

        // Retain current horizontal momentum.
        // Gravity is applied by physics.js.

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

        this.trailPoints.length = 0;

        this.trailGeometry.setDrawRange(

            0, 0

        );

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

        // The arrow remains independent
        // of the rotating mechanical shell.

        this.aimGroup.rotation.y =

            Math.atan2(

                -this.facing.x,

                -this.facing.z

            );

        if (this.hitFlash > 0) {

            this.hitFlash = Math.max(

                0,

                this.hitFlash - deltaTime

            );

        }

        const flash = this.hitFlash / 0.14;

        this.materials.shell.emissiveIntensity =

            0.08 + flash * 1.2;

        // Subtle spawn protection pulse.

        if (

            this.protection > 0 &&

            this.alive

        ) {

            this.materials.energy

                .emissiveIntensity =

                    1.6 +

                    Math.sin(

                        this.visualTime * 18

                    ) * 0.65;

        } else {

            this.materials.energy

                .emissiveIntensity = 1.6;

        }

        this.updateInstabilityVisual();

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

        this.identificationRing.visible =

            this.human;

        this.groundShadow.visible = true;

        this.instabilityRing.visible = false;

        this.trailPoints.length = 0;

        this.trailGeometry.setDrawRange(

            0, 0

        );

        this.updateVisuals(0);

    }

    // =========================================
    // RESOURCE CLEANUP
    // =========================================

    dispose() {

        const geometries = new Set();

        const materials = new Set();

        this.root.traverse(object => {

            if (object.geometry) {

                geometries.add(object.geometry);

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

        for (const material of Object.values(

            this.materials

        )) {

            materials.add(material);

        }

        geometries.add(this.trailGeometry);

        materials.add(this.trailMaterial);

        materials.add(this.shadowMaterial);

        for (const geometry of geometries) {

            geometry.dispose();

        }

        for (const material of materials) {

            material.dispose();

        }

        this.shadowTexture.dispose();

        this.root.removeFromParent();

        this.trail.removeFromParent();

        this.root.clear();

        this.trailPoints.length = 0;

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

            const identity = CONFIG.players[i];

            const spawn = spawns[i];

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

            player.updateVisuals(deltaTime);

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

export function createPlayers(

    sceneManager,

    arena

) {

    return new PlayerManager(

        sceneManager,

        arena

    );

}
