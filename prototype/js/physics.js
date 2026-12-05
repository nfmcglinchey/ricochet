
/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * Fixed-timestep physics simulation.
 *
 * Distance: meters
 * Mass: kilograms
 * Time: seconds
 * Force: newtons
 * Impulse: newton-seconds
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const P = CONFIG.player;
const B = CONFIG.projectile;
const I = CONFIG.instability;
const S = CONFIG.simulation;
const W = CONFIG.world;
const F = CONFIG.falling;

const EPSILON = 0.000001;

// =============================================
// VECTOR UTILITIES
// =============================================

function clamp(value, minimum, maximum) {

    return Math.max(
        minimum,
        Math.min(maximum, value)
    );

}

function horizontalLength(vector) {

    return Math.hypot(vector.x, vector.z);

}

function limitHorizontalSpeed(vector, maximum) {

    const speed = horizontalLength(vector);

    if (speed > maximum && speed > EPSILON) {

        const ratio = maximum / speed;

        vector.x *= ratio;
        vector.z *= ratio;

    }

}

function approachVector(vector, target, maximumChange) {

    const dx = target.x - vector.x;
    const dz = target.z - vector.z;

    const distance = Math.hypot(dx, dz);

    if (distance <= maximumChange) {

        vector.x = target.x;
        vector.z = target.z;

        return;

    }

    if (distance > EPSILON) {

        vector.x += dx / distance * maximumChange;
        vector.z += dz / distance * maximumChange;

    }

}

function closestPointOnSegment(x, z, barrier) {

    const dx = barrier.x2 - barrier.x1;
    const dz = barrier.z2 - barrier.z1;

    const lengthSquared = dx * dx + dz * dz;

    if (lengthSquared < EPSILON) {

        return {
            x: barrier.x1,
            z: barrier.z1
        };

    }

    const t = clamp(

        (
            (x - barrier.x1) * dx +
            (z - barrier.z1) * dz
        ) / lengthSquared,

        0,
        1

    );

    return {

        x: barrier.x1 + dx * t,
        z: barrier.z1 + dz * t

    };

}

function getBarrierVelocity(barrier, x, z) {

    const angularVelocity =
        barrier.angularVelocity || 0;

    const rx = x - (barrier.centerX || 0);
    const rz = z - (barrier.centerZ || 0);

    return {

        x: -angularVelocity * rz,
        z: angularVelocity * rx

    };

}

// =============================================
// PHYSICS WORLD
// =============================================

export class PhysicsWorld {

    constructor(sceneManager, arena, playerManager) {

        this.sceneManager = sceneManager;
        this.arena = arena;
        this.playerManager = playerManager;

        this.players = playerManager.players;

        this.projectiles = [];
        this.events = [];

        this.time = 0;
        this.accumulator = 0;

        this.nextProjectileId = 1;

        this.collisionDamageTimes = new Map();

        this.maximumProjectiles = 80;

        this.enabled = true;

        // Initial gameplay tuning.
        // External momentum decays gradually.

        this.externalDrag = 0.85;

        this.collisionDamageCooldown = 0.35;

        this.knockoutCreditDuration = 5;

        this.projectileGeometry =
            new THREE.SphereGeometry(
                B.radius,
                12,
                8
            );

        this.projectileMaterials = new Map();

        this.bankShotMaterial =
            new THREE.MeshBasicMaterial({
                color: 0xffd45c
            });

    }

    // =========================================
    // EVENT SYSTEM
    // =========================================

    emit(type, data = {}) {

        this.events.push({

            type,

            time: this.time,

            ...data

        });

    }

    drainEvents() {

        const events = this.events;

        this.events = [];

        return events;

    }

    // =========================================
    // FIXED TIMESTEP
    // =========================================

    update(deltaTime, beforeStep = null) {

        if (!this.enabled) return 0;

        if (
            !Number.isFinite(deltaTime) ||
            deltaTime <= 0
        ) {
            return 0;
        }

        this.accumulator += Math.min(
            deltaTime,
            S.maxFrameDelta
        );

        let steps = 0;

        while (

            this.accumulator >= S.fixedTimeStep &&

            steps < S.maxSubSteps

        ) {

            if (beforeStep) {

                beforeStep(S.fixedTimeStep);

            }

            this.step(S.fixedTimeStep);

            this.accumulator -= S.fixedTimeStep;

            steps++;

        }

        // Prevent an excessive simulation backlog
        // after browser stalls or suspended tabs.

        if (steps >= S.maxSubSteps) {

            this.accumulator %= S.fixedTimeStep;

        }

        return steps;

    }

    step(dt = S.fixedTimeStep) {

        if (!this.enabled) return;

        this.time += dt;

        this.arena.update(dt);

        for (const player of this.players) {

            if (player.falling) {

                this.updateFallingPlayer(player, dt);

                continue;

            }

            if (!player.alive) continue;

            this.updateResources(player, dt);

            this.updateDrive(player, dt);

            this.movePlayer(player, dt);

        }

        // Resolve contacts iteratively to reduce
        // overlapping bodies and unstable collisions.

        for (
            let iteration = 0;
            iteration < S.collisionIterations;
            iteration++
        ) {

            this.resolvePlayerCollisions();

            this.resolveBarrierCollisions();

        }

        this.updateProjectiles(dt);

        for (const player of this.players) {

            if (!player.alive) continue;

            this.synchronizeVelocity(player);

            this.checkRingOut(player);

        }

    }

    // =========================================
    // PLAYER RESOURCES
    // =========================================

    updateResources(player, dt) {

        player.protection = Math.max(
            0,
            player.protection - dt
        );

        player.fireCooldown = Math.max(
            0,
            player.fireCooldown - dt
        );

        if (player.ammo < B.maxAmmo) {

            player.ammoRecharge += dt;

            while (

                player.ammoRecharge >= B.rechargeInterval &&

                player.ammo < B.maxAmmo

            ) {

                player.ammo++;

                player.ammoRecharge -= B.rechargeInterval;

            }

        } else {

            player.ammoRecharge = 0;

        }

    }

    // =========================================
    // POWERED MOVEMENT
    // =========================================

    updateDrive(player, dt) {

        const strength = clamp(
            player.inputStrength,
            0,
            1
        );

        const response = Math.pow(

            strength,

            CONFIG.controls.responseExponent

        );

        const target = {

            x: player.input.x *
                P.maxDriveSpeed *
                response,

            z: player.input.y *
                P.maxDriveSpeed *
                response

        };

        const currentSpeed =
            horizontalLength(player.driveVelocity);

        const targetSpeed =
            Math.hypot(target.x, target.z);

        const acceleration =

            targetSpeed < currentSpeed

                ? P.brakingAcceleration

                : P.acceleration;

        approachVector(

            player.driveVelocity,

            target,

            acceleration * dt

        );

        // Rolling resistance gradually removes
        // residual movement when input is released.

        if (strength < CONFIG.controls.deadZone) {

            const speed =
                horizontalLength(player.driveVelocity);

            if (speed > EPSILON) {

                const reducedSpeed = Math.max(

                    0,

                    speed - P.rollingResistance * dt

                );

                player.driveVelocity.multiplyScalar(

                    reducedSpeed / speed

                );

            }

        }

        // External impulses are independent
        // of powered movement.

        const drag = Math.exp(
            -this.externalDrag * dt
        );

        player.externalVelocity.x *= drag;
        player.externalVelocity.z *= drag;

        limitHorizontalSpeed(
            player.driveVelocity,
            P.maxDriveSpeed
        );

        limitHorizontalSpeed(
            player.externalVelocity,
            P.maxImpactSpeed
        );

        this.synchronizeVelocity(player);

    }

    synchronizeVelocity(player) {

        if (player.falling) return;

        player.velocity.x =

            player.driveVelocity.x +

            player.externalVelocity.x;

        player.velocity.z =

            player.driveVelocity.z +

            player.externalVelocity.z;

        player.velocity.y = 0;

        limitHorizontalSpeed(

            player.velocity,

            P.maxImpactSpeed

        );

    }

    // =========================================
    // VOLUNTARY EDGE PROTECTION
    // =========================================

    isDrivePositionAllowed(player, x, z) {

        if (!this.arena.isOnPlatform(x, z)) {

            return false;

        }

        const requiredDistance =

            player.radius +

            P.edgeSafetyMargin;

        const currentDistance =

            this.arena.getBoundaryDistance(

                player.position.x,

                player.position.z

            );

        const nextDistance =

            this.arena.getBoundaryDistance(x, z);

        if (nextDistance >= requiredDistance) {

            return true;

        }

        // A player already near an edge may
        // move inward to recover.

        if (

            P.allowEdgeRecovery &&

            currentDistance < requiredDistance &&

            nextDistance > currentDistance + EPSILON

        ) {

            return true;

        }

        return false;

    }

    findSafeDriveFraction(player, dx, dz) {

        const x = player.position.x;
        const z = player.position.z;

        let low = 0;
        let high = 1;

        for (let i = 0; i < 12; i++) {

            const middle = (low + high) / 2;

            if (

                this.isDrivePositionAllowed(

                    player,

                    x + dx * middle,

                    z + dz * middle

                )

            ) {

                low = middle;

            } else {

                high = middle;

            }

        }

        return low;

    }

    getInwardNormal(x, z) {

        const h = 0.025;

        const distanceAt = (px, pz) =>

            this.arena.getBoundaryDistance(px, pz);

        const dx =

            distanceAt(x + h, z) -

            distanceAt(x - h, z);

        const dz =

            distanceAt(x, z + h) -

            distanceAt(x, z - h);

        const length = Math.hypot(dx, dz);

        if (length < EPSILON) {

            return null;

        }

        return {

            x: dx / length,

            z: dz / length

        };

    }

    movePlayer(player, dt) {

        player.edgeProtected = false;

        if (

            !this.arena.isOnPlatform(

                player.position.x,

                player.position.z

            )

        ) {

            this.eliminatePlayer(

                player,

                "platformCollapse"

            );

            return;

        }

        let dx = player.driveVelocity.x * dt;
        let dz = player.driveVelocity.z * dt;

        if (

            P.preventVoluntaryRingOut &&

            Math.hypot(dx, dz) > EPSILON

        ) {

            const nextX = player.position.x + dx;
            const nextZ = player.position.z + dz;

            if (

                !this.isDrivePositionAllowed(

                    player,

                    nextX,

                    nextZ

                )

            ) {

                player.edgeProtected = true;

                const fraction =

                    this.findSafeDriveFraction(

                        player,

                        dx,

                        dz

                    );

                player.position.x += dx * fraction;
                player.position.z += dz * fraction;

                const normal = this.getInwardNormal(

                    player.position.x,

                    player.position.z

                );

                if (normal) {

                    const outwardSpeed =

                        player.driveVelocity.x * normal.x +

                        player.driveVelocity.z * normal.z;

                    if (outwardSpeed < 0) {

                        player.driveVelocity.x -=

                            outwardSpeed * normal.x;

                        player.driveVelocity.z -=

                            outwardSpeed * normal.z;

                    }

                    // Permit tangential sliding
                    // along the platform boundary.

                    dx = player.driveVelocity.x *
                        dt * (1 - fraction);

                    dz = player.driveVelocity.z *
                        dt * (1 - fraction);

                    if (

                        this.isDrivePositionAllowed(

                            player,

                            player.position.x + dx,

                            player.position.z + dz

                        )

                    ) {

                        player.position.x += dx;
                        player.position.z += dz;

                    }

                } else {

                    player.driveVelocity.set(0, 0, 0);

                }

            } else {

                player.position.x = nextX;
                player.position.z = nextZ;

            }

        } else {

            player.position.x += dx;
            player.position.z += dz;

        }

        // External impacts are NOT protected.
        // Opponents can knock a player over an edge.

        player.position.x +=

            player.externalVelocity.x * dt;

        player.position.z +=

            player.externalVelocity.z * dt;

        player.position.y =

            W.platformElevation +

            player.radius;

        this.synchronizeVelocity(player);

        this.checkRingOut(player);

    }

    // =========================================
    // IMPULSES AND KNOCKBACK
    // =========================================

    applyImpulse(

        player,

        impulseX,

        impulseZ,

        attackerId = null,

        damage = 0,

        amplify = true

    ) {

        if (!player.alive || player.falling) {

            return false;

        }

        if (player.protection > 0) {

            return false;

        }

        const multiplier = amplify

            ? player.getKnockbackMultiplier()

            : 1;

        player.externalVelocity.x +=

            impulseX / player.mass * multiplier;

        player.externalVelocity.z +=

            impulseZ / player.mass * multiplier;

        limitHorizontalSpeed(

            player.externalVelocity,

            P.maxImpactSpeed

        );

        if (damage > 0) {

            player.registerHit(

                damage,

                attackerId,

                this.time

            );

        }

        this.synchronizeVelocity(player);

        return true;

    }

    // =========================================
    // PLAYER-TO-PLAYER COLLISIONS
    // =========================================

    resolvePlayerCollisions() {

        for (let i = 0; i < this.players.length; i++) {

            const a = this.players[i];

            if (!a.alive) continue;

            for (

                let j = i + 1;

                j < this.players.length;

                j++

            ) {

                const b = this.players[j];

                if (!b.alive) continue;

                this.resolvePlayerContact(a, b);

            }

        }

    }

    resolvePlayerContact(a, b) {

        let dx = b.position.x - a.position.x;
        let dz = b.position.z - a.position.z;

        let distance = Math.hypot(dx, dz);

        const minimumDistance = a.radius + b.radius;

        if (distance >= minimumDistance) return;

        if (distance < EPSILON) {

            dx = 1;
            dz = 0;
            distance = 1;

        }

        const nx = dx / distance;
        const nz = dz / distance;

        const inverseMassA = 1 / a.mass;
        const inverseMassB = 1 / b.mass;

        const inverseMassSum =

            inverseMassA + inverseMassB;

        // Separate overlapping spheres.

        const overlap = minimumDistance -

            Math.hypot(

                b.position.x - a.position.x,

                b.position.z - a.position.z

            );

        const correction =

            Math.max(overlap - 0.001, 0) *

            0.8 / inverseMassSum;

        a.position.x -= nx * correction * inverseMassA;
        a.position.z -= nz * correction * inverseMassA;

        b.position.x += nx * correction * inverseMassB;
        b.position.z += nz * correction * inverseMassB;

        this.synchronizeVelocity(a);
        this.synchronizeVelocity(b);

        const relativeX = b.velocity.x - a.velocity.x;
        const relativeZ = b.velocity.z - a.velocity.z;

        const normalSpeed =

            relativeX * nx +

            relativeZ * nz;

        // Already separating.

        if (normalSpeed >= 0) return;

        const impulse =

            -(1 + P.restitution) *

            normalSpeed /

            inverseMassSum;

        const ix = nx * impulse;
        const iz = nz * impulse;

        const impactSpeed = -normalSpeed;

        const key = `${a.id}:${b.id}`;

        const lastDamage =

            this.collisionDamageTimes.get(key) ??

            -Infinity;

        let damage = 0;

        if (

            impactSpeed >= 1.75 &&

            this.time - lastDamage >=

                this.collisionDamageCooldown

        ) {

            damage = impactSpeed >= 7.5

                ? I.heavyCollisionHit

                : I.collisionHit;

            this.collisionDamageTimes.set(

                key,

                this.time

            );

        }

        this.applyImpulse(

            a,

            -ix,

            -iz,

            b.id,

            damage,

            true

        );

        this.applyImpulse(

            b,

            ix,

            iz,

            a.id,

            damage,

            true

        );

        if (impactSpeed >= 1.75) {

            this.emit("collision", {

                playerA: a.id,

                playerB: b.id,

                x: (a.position.x + b.position.x) / 2,

                y: W.platformElevation + P.radius,

                z: (a.position.z + b.position.z) / 2,

                strength: impulse,

                impactSpeed

            });

        }

    }

    // =========================================
    // ROTATING BARRIER COLLISIONS
    // =========================================

    resolveBarrierCollisions() {

        const barriers = this.arena.getBarriers();

        for (const player of this.players) {

            if (!player.alive) continue;

            for (const barrier of barriers) {

                this.resolveBarrierContact(

                    player,

                    barrier

                );

            }

        }

    }

    resolveBarrierContact(player, barrier) {

        const point = closestPointOnSegment(

            player.position.x,

            player.position.z,

            barrier

        );

        let dx = player.position.x - point.x;
        let dz = player.position.z - point.z;

        let distance = Math.hypot(dx, dz);

        const minimumDistance =

            player.radius +

            barrier.thickness / 2;

        if (distance >= minimumDistance) return;

        let nx;
        let nz;

        if (distance < EPSILON) {

            const bx = barrier.x2 - barrier.x1;
            const bz = barrier.z2 - barrier.z1;

            const length = Math.hypot(bx, bz) || 1;

            nx = -bz / length;
            nz = bx / length;

            distance = 0;

        } else {

            nx = dx / distance;
            nz = dz / distance;

        }

        const overlap = minimumDistance - distance;

        player.position.x += nx * (overlap + 0.001);
        player.position.z += nz * (overlap + 0.001);

        const wallVelocity = getBarrierVelocity(

            barrier,

            point.x,

            point.z

        );

        this.synchronizeVelocity(player);

        const relativeX =

            player.velocity.x - wallVelocity.x;

        const relativeZ =

            player.velocity.z - wallVelocity.z;

        const normalSpeed =

            relativeX * nx +

            relativeZ * nz;

        if (normalSpeed >= 0) return;

        // Remove powered movement directed into
        // the barrier to prevent repeated pushing.

        const driveNormal =

            player.driveVelocity.x * nx +

            player.driveVelocity.z * nz;

        if (driveNormal < 0) {

            player.driveVelocity.x -= driveNormal * nx;
            player.driveVelocity.z -= driveNormal * nz;

        }

        // Reflect external momentum independently.

        const externalNormal =

            player.externalVelocity.x * nx +

            player.externalVelocity.z * nz;

        if (externalNormal < 0) {

            player.externalVelocity.x -=

                (1 + P.wallRestitution) *

                externalNormal * nx;

            player.externalVelocity.z -=

                (1 + P.wallRestitution) *

                externalNormal * nz;

        }

        // Moving barriers can push the sphere,
        // but cannot behave like a high-speed bat.

        const wallNormal =

            wallVelocity.x * nx +

            wallVelocity.z * nz;

        if (wallNormal > 0) {

            const impulse = Math.min(

                wallNormal * player.mass,

                CONFIG.turbine.maximumContactImpulse

            );

            player.externalVelocity.x +=

                impulse / player.mass * nx;

            player.externalVelocity.z +=

                impulse / player.mass * nz;

        }

        this.synchronizeVelocity(player);

        if (-normalSpeed > 3) {

            this.emit("wallImpact", {

                playerId: player.id,

                x: player.position.x,

                y: player.position.y,

                z: player.position.z,

                strength: -normalSpeed * player.mass

            });

        }

    }

    // =========================================
    // PROJECTILE CREATION
    // =========================================

    getProjectileMaterial(color) {

        if (!this.projectileMaterials.has(color)) {

            this.projectileMaterials.set(

                color,

                new THREE.MeshBasicMaterial({

                    color

                })

            );

        }

        return this.projectileMaterials.get(color);

    }

    fire(player, direction = null) {

        if (

            !player ||

            !player.alive ||

            player.falling ||

            player.fireCooldown > 0 ||

            player.ammo <= 0 ||

            this.projectiles.length >=

                this.maximumProjectiles

        ) {

            return false;

        }

        const facing = direction

            ? new THREE.Vector3(

                direction.x,

                0,

                direction.z

            )

            : player.facing.clone();

        if (facing.lengthSq() < EPSILON) {

            return false;

        }

        facing.normalize();

        player.setFacing(facing.x, facing.z);

        const muzzleDistance =

            player.radius + B.radius + 0.04;

        const position = player.position.clone()

            .addScaledVector(

                facing,

                muzzleDistance

            );

        // Prevent firing through a nearby barrier.

        for (const barrier of this.arena.getBarriers()) {

            const point = closestPointOnSegment(

                position.x,

                position.z,

                barrier

            );

            if (

                Math.hypot(

                    position.x - point.x,

                    position.z - point.z

                ) < barrier.thickness / 2 + B.radius

            ) {

                return false;

            }

        }

        const velocity = facing.clone()

            .multiplyScalar(B.speed);

        if (B.inheritPlayerVelocity) {

            velocity.x += player.velocity.x;
            velocity.z += player.velocity.z;

        }

        const mesh = new THREE.Mesh(

            this.projectileGeometry,

            this.getProjectileMaterial(player.color)

        );

        mesh.position.copy(position);

        this.sceneManager.projectiles.add(mesh);

        const projectile = {

            id: this.nextProjectileId++,

            ownerId: player.id,

            position,

            velocity,

            radius: B.radius,

            mass: B.mass,

            age: 0,

            bounces: 0,

            maxBounces: B.maxBounces,

            alive: true,

            lastBarrier: null,

            lastBounceTime: -Infinity,

            mesh

        };

        this.projectiles.push(projectile);

        player.ammo--;

        player.fireCooldown = B.fireCooldown;

        player.shotsFired++;

        // Recoil follows conservation of momentum,
        // but remains subject to voluntary edge protection.

        if (B.recoilEnabled) {

            const recoil =

                B.mass * B.speed / player.mass;

            player.driveVelocity.x -= facing.x * recoil;
            player.driveVelocity.z -= facing.z * recoil;

        }

        this.emit("fire", {

            playerId: player.id,

            projectileId: projectile.id,

            x: position.x,

            y: position.y,

            z: position.z,

            directionX: facing.x,

            directionZ: facing.z

        });

        return true;

    }

    fireForward(player) {

        return this.fire(player);

    }

    // =========================================
    // PROJECTILE SIMULATION
    // =========================================

    updateProjectiles(dt) {

        for (const projectile of this.projectiles) {

            if (!projectile.alive) continue;

            projectile.age += dt;

            if (projectile.age >= B.lifetime) {

                projectile.alive = false;

                continue;

            }

            const travelDistance =

                horizontalLength(projectile.velocity) *

                dt;

            // Smaller movement increments prevent
            // fast projectiles tunneling through targets.

            const subSteps = Math.max(

                1,

                Math.ceil(

                    travelDistance /

                    (projectile.radius * 0.65)

                )

            );

            const subDt = dt / subSteps;

            for (let i = 0; i < subSteps; i++) {

                if (!projectile.alive) break;

                projectile.position.addScaledVector(

                    projectile.velocity,

                    subDt

                );

                this.resolveProjectileBarriers(

                    projectile

                );

                if (!projectile.alive) break;

                this.resolveProjectilePlayers(

                    projectile

                );

                // Projectiles leaving the playable
                // surface are removed from combat.

                if (

                    !this.arena.isOnPlatform(

                        projectile.position.x,

                        projectile.position.z

                    )

                ) {

                    projectile.alive = false;

                }

            }

            projectile.mesh.position.copy(

                projectile.position

            );

        }

        for (

            let i = this.projectiles.length - 1;

            i >= 0;

            i--

        ) {

            const projectile = this.projectiles[i];

            if (!projectile.alive) {

                projectile.mesh.removeFromParent();

                this.projectiles.splice(i, 1);

            }

        }

    }

    // =========================================
    // PROJECTILE RICOCHETS
    // =========================================

    resolveProjectileBarriers(projectile) {

        for (const barrier of this.arena.getBarriers()) {

            const point = closestPointOnSegment(

                projectile.position.x,

                projectile.position.z,

                barrier

            );

            const dx = projectile.position.x - point.x;
            const dz = projectile.position.z - point.z;

            const distance = Math.hypot(dx, dz);

            const minimumDistance =

                projectile.radius +

                barrier.thickness / 2;

            if (distance >= minimumDistance) continue;

            let nx;
            let nz;

            if (distance < EPSILON) {

                const speed =

                    horizontalLength(projectile.velocity) ||

                    1;

                nx = -projectile.velocity.x / speed;
                nz = -projectile.velocity.z / speed;

            } else {

                nx = dx / distance;
                nz = dz / distance;

            }

            projectile.position.x =

                point.x + nx * (minimumDistance + 0.002);

            projectile.position.z =

                point.z + nz * (minimumDistance + 0.002);

            const wallVelocity = getBarrierVelocity(

                barrier,

                point.x,

                point.z

            );

            const relativeX =

                projectile.velocity.x - wallVelocity.x;

            const relativeZ =

                projectile.velocity.z - wallVelocity.z;

            const normalSpeed =

                relativeX * nx +

                relativeZ * nz;

            if (normalSpeed >= 0) continue;

            projectile.velocity.x -=

                (1 + B.restitution) * normalSpeed * nx;

            projectile.velocity.z -=

                (1 + B.restitution) * normalSpeed * nz;

            limitHorizontalSpeed(

                projectile.velocity,

                B.speed + P.maxImpactSpeed

            );

            const repeatedContact =

                projectile.lastBarrier === barrier.id &&

                this.time - projectile.lastBounceTime < 0.025;

            if (!repeatedContact) {

                projectile.bounces++;

                projectile.lastBarrier = barrier.id;

                projectile.lastBounceTime = this.time;

                projectile.mesh.material =

                    this.bankShotMaterial;

                this.emit("ricochet", {

                    playerId: projectile.ownerId,

                    projectileId: projectile.id,

                    x: projectile.position.x,

                    y: projectile.position.y,

                    z: projectile.position.z,

                    bounces: projectile.bounces

                });

            }

            if (

                projectile.bounces >

                projectile.maxBounces

            ) {

                projectile.alive = false;

                return;

            }

        }

    }

    // =========================================
    // PROJECTILE IMPACTS
    // =========================================

    resolveProjectilePlayers(projectile) {

        for (const player of this.players) {

            if (!player.alive) continue;

            // No self-inflicted projectile damage.

            if (player.id === projectile.ownerId) {

                continue;

            }

            const dx =

                player.position.x -

                projectile.position.x;

            const dz =

                player.position.z -

                projectile.position.z;

            const minimumDistance =

                player.radius +

                projectile.radius;

            if (

                dx * dx + dz * dz >

                minimumDistance * minimumDistance

            ) {

                continue;

            }

            projectile.alive = false;

            if (player.protection > 0) {

                this.emit("protectedHit", {

                    playerId: player.id,

                    x: player.position.x,

                    y: player.position.y,

                    z: player.position.z

                });

                return;

            }

            const speed =

                horizontalLength(projectile.velocity);

            if (speed < EPSILON) return;

            const nx = projectile.velocity.x / speed;
            const nz = projectile.velocity.z / speed;

            const relativeSpeed = Math.max(

                0,

                (

                    projectile.velocity.x -

                    player.velocity.x

                ) * nx +

                (

                    projectile.velocity.z -

                    player.velocity.z

                ) * nz

            );

            const reducedMass =

                projectile.mass * player.mass /

                (projectile.mass + player.mass);

            const physicalImpulse =

                (1 + B.restitution) *

                reducedMass *

                relativeSpeed;

            const bankMultiplier =

                1 + Math.min(

                    projectile.bounces,

                    3

                ) * B.ricochetBonus;

            // Deliberate arcade combat amplification.
            // Pure physical projectile momentum would
            // make ring-outs much harder to achieve.

            const impulse =

                physicalImpulse *

                B.impactMultiplier *

                bankMultiplier;

            const damage =

                I.projectileHit +

                Math.min(projectile.bounces, 3) * 4;

            this.applyImpulse(

                player,

                nx * impulse,

                nz * impulse,

                projectile.ownerId,

                damage,

                true

            );

            const owner = this.playerManager.getPlayer(

                projectile.ownerId

            );

            if (owner) {

                owner.shotsHit++;

                owner.ammoRecharge += 0.25;

                if (projectile.bounces > 0) {

                    owner.bankShots++;

                    owner.ammoRecharge +=

                        projectile.bounces * 0.1;

                }

            }

            this.emit("projectileHit", {

                playerId: player.id,

                attackerId: projectile.ownerId,

                x: player.position.x,

                y: player.position.y,

                z: player.position.z,

                strength: impulse,

                instability: player.instability,

                bounces: projectile.bounces

            });

            if (projectile.bounces > 0) {

                this.emit(

                    projectile.bounces >= 2

                        ? "doubleRicochet"

                        : "bankShot",

                    {

                        playerId: projectile.ownerId,

                        targetId: player.id,

                        x: player.position.x,

                        y: player.position.y,

                        z: player.position.z,

                        bounces: projectile.bounces

                    }

                );

            }

            return;

        }

    }

    // =========================================
    // RING-OUT DETECTION
    // =========================================

    checkRingOut(player) {

        if (!player.alive) return;

        if (

            !this.arena.isOnPlatform(

                player.position.x,

                player.position.z

            )

        ) {

            this.eliminatePlayer(

                player,

                this.arena.scale <= 0.001

                    ? "platformCollapse"

                    : "ringOut"

            );

        }

    }

    eliminatePlayer(

        player,

        reason = "ringOut",

        attackerId = null

    ) {

        if (!player || !player.alive) {

            return false;

        }

        if (

            attackerId === null &&

            player.lastHitBy !== null &&

            this.time - player.lastHitTime <=

                this.knockoutCreditDuration

        ) {

            attackerId = player.lastHitBy;

        }

        this.synchronizeVelocity(player);

        const started = player.beginFall(

            this.time,

            attackerId

        );

        if (!started) return false;

        if (attackerId !== null) {

            const attacker =

                this.playerManager.getPlayer(attackerId);

            if (attacker) {

                attacker.knockouts++;

            }

        }

        this.emit("elimination", {

            playerId: player.id,

            attackerId,

            reason,

            x: player.position.x,

            y: player.position.y,

            z: player.position.z,

            velocityX: player.velocity.x,

            velocityZ: player.velocity.z,

            remainingPlayers:

                this.playerManager.getSurvivors().length

        });

        return true;

    }

    // =========================================
    // REAL GRAVITY AND FREE FALL
    // =========================================

    updateFallingPlayer(player, dt) {

        if (!player.falling) return;

        const gravity = F.gravity;

        const impactHeight =

            F.impactElevation + player.radius;

        const currentHeight =

            player.position.y - impactHeight;

        const initialVerticalSpeed =

            player.velocity.y;

        // Exact constant-acceleration displacement:
        //
        // y = y0 + v0*t - 0.5*g*t^2
        //
        // v = v0 - g*t

        const nextHeight =

            player.position.y +

            initialVerticalSpeed * dt -

            0.5 * gravity * dt * dt;

        let travelTime = dt;

        const willImpact =

            nextHeight <= impactHeight;

        if (willImpact) {

            // Solve the exact impact time within
            // the current simulation step.

            const discriminant =

                initialVerticalSpeed *

                initialVerticalSpeed +

                2 * gravity *

                Math.max(0, currentHeight);

            travelTime = clamp(

                (

                    initialVerticalSpeed +

                    Math.sqrt(discriminant)

                ) / gravity,

                0,

                dt

            );

        }

        if (F.preserveHorizontalMomentum) {

            player.position.x +=

                player.velocity.x * travelTime;

            player.position.z +=

                player.velocity.z * travelTime;

        } else {

            player.velocity.x = 0;
            player.velocity.z = 0;

        }

        player.position.y +=

            initialVerticalSpeed * travelTime -

            0.5 * gravity * travelTime * travelTime;

        player.velocity.y -=

            gravity * travelTime;

        player.fallTime += travelTime;

        if (!F.preserveAngularMomentum) {

            player.angularVelocity.set(0, 0, 0);

        }

        if (willImpact) {

            player.position.y = impactHeight;

            const impactSpeed =

                player.velocity.length();

            const verticalImpactSpeed =

                Math.abs(player.velocity.y);

            const kineticEnergy =

                0.5 * player.mass *

                impactSpeed * impactSpeed;

            this.emit("fallImpact", {

                playerId: player.id,

                x: player.position.x,

                y: F.impactElevation,

                z: player.position.z,

                fallTime: player.fallTime,

                impactSpeed,

                verticalImpactSpeed,

                kineticEnergy

            });

            player.completeFall();

        }

    }

    // =========================================
    // DEBUG ELIMINATION
    // =========================================

    testElimination(playerId = 0) {

        if (!CONFIG.debug.allowTestElimination) {

            return false;

        }

        const player =

            this.playerManager.getPlayer(playerId);

        if (!player || !player.alive) {

            return false;

        }

        const direction = new THREE.Vector3(

            player.position.x - this.arena.center.x,

            0,

            player.position.z - this.arena.center.y

        );

        if (direction.lengthSq() < EPSILON) {

            direction.set(0, 0, 1);

        }

        direction.normalize();

        player.driveVelocity.set(0, 0, 0);

        player.externalVelocity.copy(direction)

            .multiplyScalar(7);

        this.synchronizeVelocity(player);

        // The debug control launches the player
        // toward the edge rather than teleporting it.

        return true;

    }

    // =========================================
    // STATE MANAGEMENT
    // =========================================

    getSurvivors() {

        return this.playerManager.getSurvivors();

    }

    getFallingPlayers() {

        return this.playerManager.getFallingPlayers();

    }

    getState() {

        return {

            time: this.time,

            enabled: this.enabled,

            activePlayers:

                this.getSurvivors().length,

            fallingPlayers:

                this.getFallingPlayers().length,

            projectiles:

                this.projectiles.length,

            gravity:

                F.gravity,

            fixedTimeStep:

                S.fixedTimeStep

        };

    }

    clearProjectiles() {

        for (const projectile of this.projectiles) {

            projectile.mesh.removeFromParent();

        }

        this.projectiles.length = 0;

    }

    setEnabled(enabled) {

        this.enabled = Boolean(enabled);

        this.accumulator = 0;

    }

    reset() {

        this.clearProjectiles();

        this.events.length = 0;

        this.collisionDamageTimes.clear();

        this.time = 0;

        this.accumulator = 0;

        this.nextProjectileId = 1;

        this.enabled = true;

    }

    // =========================================
    // RESOURCE CLEANUP
    // =========================================

    dispose() {

        this.enabled = false;

        this.clearProjectiles();

        this.projectileGeometry.dispose();

        for (

            const material of

            this.projectileMaterials.values()

        ) {

            material.dispose();

        }

        this.projectileMaterials.clear();

        this.bankShotMaterial.dispose();

        this.collisionDamageTimes.clear();

        this.events.length = 0;

    }

}

export function createPhysics(

    sceneManager,

    arena,

    playerManager

) {

    return new PhysicsWorld(

        sceneManager,

        arena,

        playerManager

    );

}
