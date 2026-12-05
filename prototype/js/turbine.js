
/**
 * RICOCHET
 * Version 0.0.4 - Physical World
 *
 * The Turbine
 * Three-dimensional reactor arena.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const T = CONFIG.turbine;
const W = CONFIG.world;
const TAU = Math.PI * 2;

export class TurbineArena {

    constructor(sceneManager) {

        this.sceneManager = sceneManager;

        this.root = new THREE.Group();
        this.root.name = "Turbine Arena";

        this.platform = new THREE.Group();
        this.platform.name = "Combat Platform";

        this.environment = new THREE.Group();
        this.environment.name = "Reactor Chamber";

        this.rotor = new THREE.Group();
        this.rotor.name = "Rotating Barriers";

        this.reactor = new THREE.Group();
        this.reactor.name = "Reactor Core";

        this.platform.position.y =
            W.platformElevation;

        this.root.add(
            this.platform,
            this.environment
        );

        this.platform.add(
            this.rotor,
            this.reactor
        );

        this.sceneManager.arena.add(this.root);

        this.elapsed = 0;
        this.angle = 0;
        this.scale = 1;

        this.center = new THREE.Vector2(0, 0);

        this.rotationDirection =
            T.reverseRotation ? -1 : 1;

        this.barriers = [];
        this.energyRings = [];
        this.warningLights = [];

        this.createMaterials();
        this.createPlatform();
        this.createFloorDetails();
        this.createReactor();
        this.createRotor();
        this.createEnvironment();

        this.updateBarriers();

    }

    // =========================================
    // MATERIALS
    // =========================================

    createMaterials() {

        const standard = options =>
            new THREE.MeshStandardMaterial(options);

        this.materials = {

            floor: standard({
                color: 0x34394f,
                metalness: 0.65,
                roughness: 0.48
            }),

            floorDark: standard({
                color: 0x22283c,
                metalness: 0.55,
                roughness: 0.55
            }),

            steel: standard({
                color: 0x77839e,
                metalness: 0.75,
                roughness: 0.3
            }),

            darkSteel: standard({
                color: 0x171d30,
                metalness: 0.7,
                roughness: 0.42
            }),

            armor: standard({
                color: 0x45435f,
                metalness: 0.65,
                roughness: 0.36
            }),

            purple: standard({
                color: 0x6245cf,
                emissive: 0x6245ff,
                emissiveIntensity: 1.8,
                metalness: 0.35,
                roughness: 0.3
            }),

            cyan: standard({
                color: 0x35bfff,
                emissive: 0x159fff,
                emissiveIntensity: 2.2,
                metalness: 0.25,
                roughness: 0.25
            }),

            whiteLight: standard({
                color: 0xcdeaff,
                emissive: 0x9acfff,
                emissiveIntensity: 2
            }),

            warning: standard({
                color: 0xff673c,
                emissive: 0xff3410,
                emissiveIntensity: 1.5,
                roughness: 0.5
            }),

            hazard: standard({
                color: 0xe6ad38,
                metalness: 0.2,
                roughness: 0.65
            }),

            seam: new THREE.MeshBasicMaterial({
                color: 0x13192a
            }),

            chamber: standard({
                color: 0x101526,
                metalness: 0.4,
                roughness: 0.7
            })

        };

    }

    // =========================================
    // GEOMETRY HELPERS
    // =========================================

    mesh(geometry, material, parent, position) {

        const object = new THREE.Mesh(
            geometry,
            material
        );

        if (position) {

            object.position.set(
                position[0],
                position[1],
                position[2]
            );

        }

        object.castShadow = true;
        object.receiveShadow = true;

        parent.add(object);

        return object;

    }

    box(
        parent,
        width,
        height,
        depth,
        material,
        x = 0,
        y = 0,
        z = 0
    ) {

        return this.mesh(

            new THREE.BoxGeometry(
                width,
                height,
                depth
            ),

            material,

            parent,

            [x, y, z]

        );

    }

    cylinder(
        parent,
        radiusTop,
        radiusBottom,
        height,
        material,
        x = 0,
        y = 0,
        z = 0,
        segments = 48
    ) {

        return this.mesh(

            new THREE.CylinderGeometry(
                radiusTop,
                radiusBottom,
                height,
                segments
            ),

            material,

            parent,

            [x, y, z]

        );

    }

    createEllipseShape(rx, rz, holeRadius = 0) {

        const shape = new THREE.Shape();

        shape.absellipse(
            0,
            0,
            rx,
            rz,
            0,
            TAU,
            false
        );

        if (holeRadius > 0) {

            const hole = new THREE.Path();

            hole.absarc(
                0,
                0,
                holeRadius,
                0,
                TAU,
                true
            );

            shape.holes.push(hole);

        }

        return shape;

    }

    ellipseSlab(
        parent,
        rx,
        rz,
        thickness,
        material,
        topY = 0,
        holeRadius = 0
    ) {

        const shape = this.createEllipseShape(
            rx,
            rz,
            holeRadius
        );

        const geometry =
            new THREE.ExtrudeGeometry(shape, {

                depth: thickness,

                bevelEnabled: false,

                curveSegments: 48,

                steps: 1

            });

        geometry.rotateX(-Math.PI / 2);

        geometry.translate(
            0,
            topY - thickness,
            0
        );

        return this.mesh(
            geometry,
            material,
            parent
        );

    }

    ellipseRing(
        parent,
        rx,
        rz,
        y,
        thickness,
        material
    ) {

        const points = [];

        const segments = 96;

        for (let i = 0; i < segments; i++) {

            const angle =
                (i / segments) * TAU;

            points.push(

                new THREE.Vector3(

                    Math.cos(angle) * rx,

                    y,

                    Math.sin(angle) * rz

                )

            );

        }

        const curve =
            new THREE.CatmullRomCurve3(
                points,
                true
            );

        const geometry =
            new THREE.TubeGeometry(
                curve,
                128,
                thickness,
                6,
                true
            );

        const ring = this.mesh(
            geometry,
            material,
            parent
        );

        ring.castShadow = false;

        return ring;

    }

    circleRing(
        parent,
        radius,
        tubeRadius,
        material,
        y = 0
    ) {

        const ring = this.mesh(

            new THREE.TorusGeometry(
                radius,
                tubeRadius,
                8,
                64
            ),

            material,

            parent,

            [0, y, 0]

        );

        ring.rotation.x = -Math.PI / 2;

        ring.castShadow = false;

        return ring;

    }

    // =========================================
    // MAIN PLATFORM
    // =========================================

    createPlatform() {

        const M = this.materials;

        // Main load-bearing platform.
        // The central opening is real geometry.

        this.ellipseSlab(

            this.platform,

            T.radiusX,
            T.radiusZ,

            W.platformThickness,

            M.floor,

            0,

            T.coreRadius

        );

        // Reinforced underside.

        this.ellipseSlab(

            this.platform,

            T.radiusX - 0.35,
            T.radiusZ - 0.35,

            0.65,

            M.darkSteel,

            -W.platformThickness,

            T.coreRadius + 0.2

        );

        // Lower architectural trim.

        this.ellipseRing(

            this.platform,

            T.radiusX - 0.2,
            T.radiusZ - 0.2,

            -0.72,

            0.13,

            M.steel

        );

        // Illuminated perimeter.
        // No raised outer collision wall.

        this.edgeRing = this.ellipseRing(

            this.platform,

            T.radiusX - 0.14,
            T.radiusZ - 0.14,

            -0.015,

            0.045,

            M.cyan

        );

        this.ellipseRing(

            this.platform,

            T.radiusX - 0.1,
            T.radiusZ - 0.1,

            -0.48,

            0.055,

            M.purple

        );

        // Segmented exterior armor panels.

        const panelCount = 48;

        for (let i = 0; i < panelCount; i++) {

            const angle =
                (i / panelCount) * TAU;

            const x =
                Math.cos(angle) *
                (T.radiusX - 0.18);

            const z =
                Math.sin(angle) *
                (T.radiusZ - 0.18);

            const panel = this.box(

                this.platform,

                1.3,
                0.52,
                0.16,

                i % 4 === 0
                    ? M.steel
                    : M.armor,

                x,
                -0.39,
                z

            );

            const tangentX =
                -T.radiusX * Math.sin(angle);

            const tangentZ =
                T.radiusZ * Math.cos(angle);

            panel.rotation.y =
                -Math.atan2(
                    tangentZ,
                    tangentX
                );

        }

    }

    // =========================================
    // FLOOR DETAILS
    // =========================================

    createFloorDetails() {

        const M = this.materials;

        const floorGroup = new THREE.Group();

        floorGroup.name = "Floor Details";

        this.platform.add(floorGroup);

        // Concentric architectural seams.

        for (const scale of [0.35, 0.58, 0.8]) {

            this.ellipseRing(

                floorGroup,

                T.radiusX * scale,
                T.radiusZ * scale,

                0.006,

                0.022,

                M.seam

            );

        }

        // Radial floor panel seams.

        for (let i = 0; i < 16; i++) {

            const angle = i * TAU / 16;

            const dx = Math.cos(angle);
            const dz = Math.sin(angle);

            const outer = 1 / Math.sqrt(

                (dx * dx) /
                    (T.radiusX * T.radiusX)

                +

                (dz * dz) /
                    (T.radiusZ * T.radiusZ)

            );

            const start = T.coreRadius + 0.4;

            const end = outer - 0.35;

            const length = end - start;

            const middle = (start + end) / 2;

            const seam = this.box(

                floorGroup,

                length,
                0.008,
                0.045,

                M.seam,

                dx * middle,
                0.005,
                dz * middle

            );

            seam.rotation.y = -angle;

            seam.castShadow = false;

        }

        // Embedded floor lighting.

        for (let i = 0; i < 24; i++) {

            const angle = i * TAU / 24;

            const x =
                Math.cos(angle) *
                (T.radiusX - 0.8);

            const z =
                Math.sin(angle) *
                (T.radiusZ - 0.8);

            const light = this.box(

                floorGroup,

                0.7,
                0.018,
                0.09,

                i % 3 === 0
                    ? M.purple
                    : M.cyan,

                x,
                0.012,
                z

            );

            light.rotation.y =
                -Math.atan2(

                    T.radiusZ *
                        Math.cos(angle),

                    -T.radiusX *
                        Math.sin(angle)

                );

            light.castShadow = false;

        }

        // Central opening warning markings.

        for (let i = 0; i < 20; i++) {

            const angle = i * TAU / 20;

            const radius = T.coreRadius + 0.3;

            const stripe = this.box(

                floorGroup,

                0.22,
                0.012,
                0.36,

                i % 2 === 0
                    ? M.hazard
                    : M.darkSteel,

                Math.cos(angle) * radius,

                0.008,

                Math.sin(angle) * radius

            );

            stripe.rotation.y = -angle;

            stripe.castShadow = false;

        }

    }

    // =========================================
    // CENTRAL REACTOR
    // =========================================

    createReactor() {

        const M = this.materials;

        // Opening reinforcement.

        this.circleRing(

            this.reactor,

            T.coreRadius + 0.035,

            0.075,

            M.steel,

            -0.065

        );

        this.circleRing(

            this.reactor,

            T.coreRadius - 0.06,

            0.035,

            M.purple,

            -0.3

        );

        // Reactor machinery remains below
        // the playable surface.

        this.cylinder(

            this.reactor,

            1.2,
            1.45,

            T.coreDepth,

            M.darkSteel,

            0,
            -T.coreDepth / 2 - 0.8,
            0

        );

        this.energyMaterial =
            new THREE.MeshStandardMaterial({

                color: 0x9975ff,

                emissive: 0x7445ff,

                emissiveIntensity: 3,

                metalness: 0.15,

                roughness: 0.25

            });

        this.energyCore = this.cylinder(

            this.reactor,

            0.62,
            0.9,

            3.8,

            this.energyMaterial,

            0,
            -2.7,
            0,

            32

        );

        // Mechanical containment rings.

        for (let i = 0; i < 6; i++) {

            const y = -0.6 - i * 0.7;

            this.circleRing(

                this.reactor,

                1.32,

                0.12,

                M.steel,

                y

            );

            const energyRing = this.circleRing(

                this.reactor,

                1.1,

                0.045,

                i % 2 === 0
                    ? M.purple
                    : M.cyan,

                y - 0.16

            );

            this.energyRings.push(energyRing);

        }

        // Vertical containment ribs.

        for (let i = 0; i < 8; i++) {

            const angle = i * TAU / 8;

            const rib = this.box(

                this.reactor,

                0.16,
                4.6,
                0.25,

                M.armor,

                Math.cos(angle) * 1.4,

                -2.9,

                Math.sin(angle) * 1.4

            );

            rib.rotation.y = -angle;

        }

    }

    // =========================================
    // ROTATING MECHANICAL BARRIERS
    // =========================================

    createRotor() {

        const M = this.materials;

        const armLength =
            T.armOuterRadius -
            T.armInnerRadius;

        const armMiddle =
            T.armInnerRadius +
            armLength / 2;

        this.armMeshes = [];

        for (let i = 0; i < T.armCount; i++) {

            const arm = new THREE.Group();

            arm.name = `Rotor Arm ${i + 1}`;

            arm.rotation.y =
                -i * TAU / T.armCount;

            this.rotor.add(arm);

            // Main collision body.

            this.box(

                arm,

                armLength,

                T.armHeight,

                T.armWidth,

                M.armor,

                armMiddle,

                T.armHeight / 2,

                0

            );

            // Upper metallic armor.

            this.box(

                arm,

                armLength - 0.12,

                0.1,

                T.armWidth - 0.08,

                M.steel,

                armMiddle,

                T.armHeight - 0.05,

                0

            );

            // Lower structural reinforcement.

            this.box(

                arm,

                armLength - 0.1,

                0.16,

                T.armWidth - 0.04,

                M.darkSteel,

                armMiddle,

                0.12,

                0

            );

            // Embedded energy strips.

            for (const side of [-1, 1]) {

                const strip = this.box(

                    arm,

                    armLength - 0.4,

                    0.065,

                    0.012,

                    M.cyan,

                    armMiddle,

                    T.armHeight * 0.7,

                    side * T.armWidth / 2

                );

                strip.castShadow = false;

            }

            // Segmented top armor.

            const sections = 6;

            for (let j = 0; j < sections; j++) {

                const x =

                    T.armInnerRadius +

                    (j + 0.5) *

                    armLength / sections;

                this.box(

                    arm,

                    armLength / sections - 0.07,

                    0.045,

                    T.armWidth - 0.16,

                    j % 3 === 0
                        ? M.darkSteel
                        : M.armor,

                    x,

                    T.armHeight - 0.0225,

                    0

                );

            }

            // Outer tip illumination.

            const tip = this.box(

                arm,

                0.035,

                T.armHeight * 0.55,

                T.armWidth * 0.7,

                M.purple,

                T.armOuterRadius - 0.0175,

                T.armHeight * 0.5,

                0

            );

            tip.castShadow = false;

            this.armMeshes.push(arm);

        }

    }

    // =========================================
    // SURROUNDING REACTOR CHAMBER
    // =========================================

    createEnvironment() {

        const M = this.materials;

        // Chamber floor, twenty meters below
        // the playable surface.

        this.ellipseSlab(

            this.environment,

            32,
            38,

            1.5,

            M.chamber,

            0

        );

        // Large illuminated floor rings.

        for (let i = 0; i < 5; i++) {

            this.ellipseRing(

                this.environment,

                7 + i * 4.8,

                9 + i * 5.5,

                0.025,

                0.09,

                i % 2 === 0
                    ? M.purple
                    : M.cyan

            );

        }

        // Reactor base machinery.

        this.cylinder(

            this.environment,

            3.5,
            5,

            2,

            M.darkSteel,

            0,
            1,
            0

        );

        this.circleRing(

            this.environment,

            3.7,

            0.12,

            M.purple,

            0.9

        );

        // Vertical structural supports.

        for (let i = 0; i < 8; i++) {

            const angle = i * TAU / 8;

            const x =
                Math.cos(angle) *
                T.radiusX * 0.68;

            const z =
                Math.sin(angle) *
                T.radiusZ * 0.68;

            const height =
                W.platformElevation - 1.5;

            this.box(

                this.environment,

                1.5,

                height,

                1.5,

                M.darkSteel,

                x,

                height / 2,

                z

            );

            // Illuminated vertical conduits.

            this.box(

                this.environment,

                0.12,

                height - 2,

                0.08,

                M.purple,

                x,

                height / 2,

                z + 0.78

            );

            // Support footing.

            this.box(

                this.environment,

                2.5,
                0.8,
                2.5,

                M.armor,

                x,
                0.4,
                z

            );

        }

        // Outer chamber machinery.

        for (let i = 0; i < 16; i++) {

            const angle = i * TAU / 16;

            const x = Math.cos(angle) * 27;
            const z = Math.sin(angle) * 33;

            const machine = new THREE.Group();

            machine.position.set(x, 0, z);

            machine.rotation.y = -angle;

            this.environment.add(machine);

            this.box(

                machine,

                3.2,
                11,
                4.5,

                M.darkSteel,

                0,
                5.5,
                0

            );

            this.box(

                machine,

                3.4,
                0.6,
                4.7,

                M.steel,

                0,
                11,
                0

            );

            for (let j = 0; j < 3; j++) {

                this.box(

                    machine,

                    0.08,
                    7.5,
                    0.35,

                    M.purple,

                    -1.63,

                    5.5,

                    -1.2 + j * 1.2

                );

            }

            const warning = this.box(

                machine,

                0.4,
                0.18,
                0.4,

                M.warning,

                0,
                11.4,
                0

            );

            this.warningLights.push(warning);

        }

        // Lower chamber lighting.

        const lowerLight = new THREE.PointLight(

            0x6b35ff,

            100,

            60,

            2

        );

        lowerLight.position.set(0, 5, 0);

        this.environment.add(lowerLight);

    }

    // =========================================
    // ANIMATION
    // =========================================

    update(deltaTime) {

        if (
            !Number.isFinite(deltaTime) ||
            deltaTime <= 0
        ) {
            return;
        }

        this.elapsed += deltaTime;

        this.angle = (

            this.angle +

            T.angularVelocity *

            this.rotationDirection *

            deltaTime

        ) % TAU;

        // Three.js Y-axis rotation is opposite
        // our X/Z planar angle convention.

        this.rotor.rotation.y = -this.angle;

        // Slow reactor energy pulse.

        this.energyMaterial.emissiveIntensity =

            2.6 +

            Math.sin(this.elapsed * 1.8) * 0.5;

        this.energyCore.rotation.y +=

            deltaTime * 0.35;

        this.sceneManager.reactorLight.intensity =

            CONFIG.lighting.reactorIntensity *

            (

                1 +

                Math.sin(this.elapsed * 1.8) *

                0.15

            );

        // Subtle chamber warning lights.

        this.materials.warning.emissiveIntensity =

            1.2 +

            Math.sin(this.elapsed * 2) * 0.45;

        this.updateBarriers();

    }

    // =========================================
    // PHYSICS GEOMETRY
    // =========================================

    updateBarriers() {

        this.barriers.length = 0;

        for (let i = 0; i < T.armCount; i++) {

            const angle =

                this.angle +

                i * TAU / T.armCount;

            const dx = Math.cos(angle);
            const dz = Math.sin(angle);

            // Shorten centerlines so capsule
            // collision bounds match the visible
            // ends of the rectangular arms.

            const halfWidth = T.armWidth / 2;

            const inner =

                (T.armInnerRadius + halfWidth) *

                this.scale;

            const outer =

                (T.armOuterRadius - halfWidth) *

                this.scale;

            this.barriers.push({

                id: i,

                x1: this.center.x + dx * inner,

                z1: this.center.y + dz * inner,

                x2: this.center.x + dx * outer,

                z2: this.center.y + dz * outer,

                thickness:
                    T.armWidth * this.scale,

                height: T.armHeight,

                angularVelocity:

                    T.angularVelocity *

                    this.rotationDirection,

                centerX: this.center.x,

                centerZ: this.center.y,

                dynamic: true

            });

        }

    }

    getBarriers() {

        return this.barriers;

    }

    isOnPlatform(x, z) {

        if (this.scale <= 0) return false;

        const localX =
            (x - this.center.x) / this.scale;

        const localZ =
            (z - this.center.y) / this.scale;

        const ellipse =

            (localX * localX) /
                (T.radiusX * T.radiusX)

            +

            (localZ * localZ) /
                (T.radiusZ * T.radiusZ);

        const coreDistance =
            Math.hypot(localX, localZ);

        return (

            ellipse <= 1 &&

            coreDistance >= T.coreRadius

        );

    }

    getBoundaryDistance(x, z) {

        if (!this.isOnPlatform(x, z)) {

            return 0;

        }

        const px =
            (x - this.center.x) / this.scale;

        const pz =
            (z - this.center.y) / this.scale;

        // Approximate the nearest elliptical
        // boundary using Newton iteration.

        const ax = Math.abs(px);
        const az = Math.abs(pz);

        let angle = Math.atan2(

            az * T.radiusX,

            ax * T.radiusZ

        );

        for (let i = 0; i < 8; i++) {

            const sin = Math.sin(angle);
            const cos = Math.cos(angle);

            const ex = T.radiusX * cos;
            const ez = T.radiusZ * sin;

            const dx = -T.radiusX * sin;
            const dz = T.radiusZ * cos;

            const ddx = -T.radiusX * cos;
            const ddz = -T.radiusZ * sin;

            const f =

                (ex - ax) * dx +

                (ez - az) * dz;

            const derivative =

                dx * dx +

                dz * dz +

                (ex - ax) * ddx +

                (ez - az) * ddz;

            if (Math.abs(derivative) < 1e-8) {

                break;

            }

            angle = THREE.MathUtils.clamp(

                angle - f / derivative,

                0,

                Math.PI / 2

            );

        }

        const outerDistance = Math.min(

            Math.hypot(

                T.radiusX * Math.cos(angle) - ax,

                T.radiusZ * Math.sin(angle) - az

            ),

            Math.hypot(T.radiusX - ax, az),

            Math.hypot(ax, T.radiusZ - az)

        );

        const innerDistance =

            Math.hypot(px, pz) -

            T.coreRadius;

        return Math.max(

            0,

            Math.min(

                outerDistance,

                innerDistance

            ) * this.scale

        );

    }

    isSafePosition(

        x,

        z,

        radius = CONFIG.player.radius

    ) {

        return (

            this.isOnPlatform(x, z) &&

            this.getBoundaryDistance(x, z) >=

                radius +

                CONFIG.player.edgeSafetyMargin

        );

    }

    getSpawnPoints() {

        const positions = [

            { x: 0, z: -15.75 },

            { x: 8.75, z: -4 },

            { x: 0, z: 15.75 },

            { x: -8.75, z: 4 }

        ];

        return positions.map(position => ({

            x:

                this.center.x +

                position.x * this.scale,

            y:

                W.platformElevation +

                CONFIG.player.radius,

            z:

                this.center.y +

                position.z * this.scale

        }));

    }

    // =========================================
    // ARENA CONTRACTION
    // =========================================

    setScale(scale, centerX = 0, centerZ = 0) {

        this.scale = THREE.MathUtils.clamp(

            scale,

            0,

            1

        );

        this.center.set(centerX, centerZ);

        this.platform.scale.set(

            this.scale,

            1,

            this.scale

        );

        this.platform.position.set(

            centerX,

            W.platformElevation,

            centerZ

        );

        this.platform.visible =

            this.scale > 0.001;

        this.updateBarriers();

    }

    setWarning(active) {

        this.materials.cyan.emissive.setHex(

            active

                ? 0xff391a

                : 0x159fff

        );

        this.materials.cyan.emissiveIntensity =

            active ? 3 : 2.2;

    }

    reverseRotation() {

        this.rotationDirection *= -1;

        this.updateBarriers();

    }

    reset() {

        this.elapsed = 0;
        this.angle = 0;

        this.rotor.rotation.y = 0;

        this.rotationDirection =

            T.reverseRotation ? -1 : 1;

        this.setScale(1, 0, 0);

        this.setWarning(false);

        this.updateBarriers();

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

        for (const geometry of geometries) {

            geometry.dispose();

        }

        for (const material of materials) {

            material.dispose();

        }

        this.root.removeFromParent();

        this.root.clear();

        this.barriers.length = 0;

        this.energyRings.length = 0;

        this.warningLights.length = 0;

    }

}

export function createTurbine(sceneManager) {

    return new TurbineArena(sceneManager);

}
