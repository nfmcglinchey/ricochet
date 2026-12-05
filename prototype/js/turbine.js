
/**
 * RICOCHET
 * Version 0.0.4 - Industrial
 *
 * TURBINE
 *
 * Deteriorating industrial reactor facility.
 *
 * Architectural reconstruction:
 * - Corroded steel platform
 * - Segmented industrial decking
 * - Exposed structural framework
 * - Heavy rotating machinery
 * - Mechanical reactor shaft
 * - Industrial warning markings
 * - Hydraulic and electrical infrastructure
 *
 * Existing gameplay dimensions and collision
 * interfaces are preserved.
 */

import { THREE } from "./scene.js";
import { CONFIG } from "./config.js";

const T = CONFIG.turbine;
const W = CONFIG.world;

const TAU = Math.PI * 2;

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

// =============================================
// TURBINE ARENA
// =============================================

export class TurbineArena {

    constructor(sceneManager) {

        this.sceneManager = sceneManager;

        this.elapsed = 0;

        this.angle = 0;

        this.scale = 1;

        this.center = new THREE.Vector2();

        this.rotationDirection =
            T.reverseRotation ? -1 : 1;

        this.barriers = [];

        this.warningActive = false;

        this.random = createRandom(847291);

        this.geometries = new Set();

        this.ownedMaterials = new Set();

        this.emergencyLights = [];

        this.geometryCache = new Map();

        this.warningFixtures = [];

        this.disposed = false;

        // =====================================
        // SCENE HIERARCHY
        // =====================================

        this.root = new THREE.Group();

        this.root.name =
            "Turbine Industrial Facility";

        this.environment = new THREE.Group();

        this.environment.name =
            "Static Reactor Infrastructure";

        this.platform = new THREE.Group();

        this.platform.name =
            "Contracting Combat Platform";

        this.platform.position.y =
            W.platformElevation;

        this.rotor = new THREE.Group();

        this.rotor.name =
            "Rotating Industrial Machinery";

        this.reactor = new THREE.Group();

        this.reactor.name =
            "Reactor Shaft";

        this.root.add(
            this.environment,
            this.platform
        );

        this.platform.add(
            this.rotor,
            this.reactor
        );

        this.sceneManager.arena.add(
            this.root
        );

        this.createMaterials();

        this.createChamber();

        this.createPlatform();

        this.createPlatformStructure();

        this.createReactor();

        this.createRotor();

        this.createWarningLights();

        this.updateBarriers();
    }

    // =========================================
    // MATERIALS
    // =========================================

    createMaterials() {

        const material = (
            name,
            options = {}
        ) => {

            return this.sceneManager.getMaterial(
                name,
                options
            );
        };

        this.materials = {

            deck: material(
                "steel",
                {
                    repeatX: 0.5,
                    repeatY: 0.5,
                    bumpScale: 0.035,
                    color: 0xc5c2b9
                }
            ),

            darkSteel: material(
                "darkSteel",
                {
                    repeatX: 2,
                    repeatY: 2
                }
            ),

            rust: material(
                "rustedIron",
                {
                    repeatX: 2,
                    repeatY: 2
                }
            ),

            concrete: material(
                "concrete",
                {
                    repeatX: 5,
                    repeatY: 5
                }
            ),

            armor: material(
                "armor",
                {
                    repeatX: 2,
                    repeatY: 1
                }
            ),

            burnt: material(
                "burntMetal"
            ),

            hazard: material(
                "hazard",
                {
                    repeatX: 1,
                    repeatY: 1
                }
            ),

            copper: material(
                "copper"
            ),

            rubber: material(
                "rubber"
            )
        };

        this.materials.seam =
            this.createOwnedMaterial({

                color: 0x161715,

                metalness: 0.35,

                roughness: 0.95
            });

        this.materials.bolt =
            this.createOwnedMaterial({

                color: 0x79766d,

                metalness: 0.85,

                roughness: 0.65
            });

        this.materials.reactorGlow =
            this.createOwnedMaterial({

                color: 0x8b3d12,

                emissive: 0xff6818,

                emissiveIntensity: 2.2,

                metalness: 0.1,

                roughness: 0.8
            });

        this.materials.warningGlow =
            this.createOwnedMaterial({

                color: 0x9d571e,

                emissive: 0xff8c25,

                emissiveIntensity: 1.1,

                metalness: 0,

                roughness: 0.6
            });

        this.materials.edgeMarking =
            this.createOwnedMaterial({

                color: 0x9e8b57,

                metalness: 0.15,

                roughness: 0.92
            });
    }

    createOwnedMaterial(options) {

        const material =
            new THREE.MeshStandardMaterial(
                options
            );

        this.ownedMaterials.add(material);

        return material;
    }

    // =========================================
    // GEOMETRY HELPERS
    // =========================================

    ownGeometry(geometry) {

        this.geometries.add(geometry);

        return geometry;
    }

    getBoxGeometry(width, height, depth) {

        const key =
            `box:${width}:${height}:${depth}`;

        if (!this.geometryCache.has(key)) {

            this.geometryCache.set(

                key,

                this.ownGeometry(
                    new THREE.BoxGeometry(
                        width,
                        height,
                        depth
                    )
                )
            );
        }

        return this.geometryCache.get(key);
    }

    getCylinderGeometry(
        top,
        bottom,
        height,
        segments = 24
    ) {

        const key =
            `cylinder:${top}:${bottom}:${height}:${segments}`;

        if (!this.geometryCache.has(key)) {

            this.geometryCache.set(

                key,

                this.ownGeometry(
                    new THREE.CylinderGeometry(
                        top,
                        bottom,
                        height,
                        segments
                    )
                )
            );
        }

        return this.geometryCache.get(key);
    }

    addMesh(
        parent,
        geometry,
        material,
        x = 0,
        y = 0,
        z = 0,
        shadows = true
    ) {

        const mesh = new THREE.Mesh(
            geometry,
            material
        );

        mesh.position.set(x, y, z);

        mesh.castShadow = shadows;

        mesh.receiveShadow = true;

        parent.add(mesh);

        return mesh;
    }

    box(
        parent,
        width,
        height,
        depth,
        material,
        x = 0,
        y = 0,
        z = 0,
        shadows = true
    ) {

        return this.addMesh(

            parent,

            this.getBoxGeometry(
                width,
                height,
                depth
            ),

            material,

            x,
            y,
            z,

            shadows
        );
    }

    cylinder(
        parent,
        top,
        bottom,
        height,
        material,
        x = 0,
        y = 0,
        z = 0,
        segments = 24,
        shadows = true
    ) {

        return this.addMesh(

            parent,

            this.getCylinderGeometry(
                top,
                bottom,
                height,
                segments
            ),

            material,

            x,
            y,
            z,

            shadows
        );
    }

    beam(
        parent,
        start,
        end,
        width,
        depth,
        material,
        shadows = true
    ) {

        const a = new THREE.Vector3(
            ...start
        );

        const b = new THREE.Vector3(
            ...end
        );

        const direction =
            b.clone().sub(a);

        const length =
            direction.length();

        if (length < 0.001) {

            return null;
        }

        const geometry =
            this.getBoxGeometry(
                width,
                1,
                depth
            );

        const mesh = this.addMesh(

            parent,

            geometry,

            material,

            0,
            0,
            0,

            shadows
        );

        mesh.position.copy(
            a.clone().add(b)
                .multiplyScalar(0.5)
        );

        mesh.scale.y = length;

        mesh.quaternion.setFromUnitVectors(

            new THREE.Vector3(0, 1, 0),

            direction.normalize()
        );

        return mesh;
    }

    pipe(
        parent,
        start,
        end,
        radius,
        material,
        segments = 12
    ) {

        const a = new THREE.Vector3(
            ...start
        );

        const b = new THREE.Vector3(
            ...end
        );

        const direction =
            b.clone().sub(a);

        const length =
            direction.length();

        if (length < 0.001) {

            return null;
        }

        const mesh = this.cylinder(

            parent,

            radius,
            radius,

            1,

            material,

            0,
            0,
            0,

            segments,

            false
        );

        mesh.position.copy(
            a.clone().add(b)
                .multiplyScalar(0.5)
        );

        mesh.scale.y = length;

        mesh.quaternion.setFromUnitVectors(

            new THREE.Vector3(0, 1, 0),

            direction.normalize()
        );

        return mesh;
    }

    // =========================================
    // ELLIPTICAL PLATFORM GEOMETRY
    // =========================================

    createEllipticalSlab(
        radiusX,
        radiusZ,
        holeRadius,
        thickness
    ) {

        const shape = new THREE.Shape();

        shape.absellipse(

            0,
            0,

            radiusX,
            radiusZ,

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

        const geometry =
            new THREE.ExtrudeGeometry(

                shape,

                {

                    depth: thickness,

                    bevelEnabled: false,

                    curveSegments: 64,

                    steps: 1
                }
            );

        geometry.rotateX(
            -Math.PI / 2
        );

        geometry.translate(
            0,
            -thickness,
            0
        );

        geometry.computeVertexNormals();

        return this.ownGeometry(geometry);
    }

    // =========================================
    // FLAT ELLIPTICAL RINGS
    // =========================================

    createRing(
        parent,
        outerX,
        outerZ,
        innerX,
        innerZ,
        y,
        material,
        segments = 96
    ) {

        const positions = [];

        const normals = [];

        const uvs = [];

        const indices = [];

        for (let i = 0; i <= segments; i++) {

            const angle =
                i / segments * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            positions.push(

                c * outerX,
                y,
                s * outerZ,

                c * innerX,
                y,
                s * innerZ
            );

            normals.push(
                0, 1, 0,
                0, 1, 0
            );

            uvs.push(

                i / segments,
                1,

                i / segments,
                0
            );
        }

        for (let i = 0; i < segments; i++) {

            const a = i * 2;

            const b = a + 1;

            const c = a + 2;

            const d = a + 3;

            indices.push(

                a, b, c,

                b, d, c
            );
        }

        const geometry =
            new THREE.BufferGeometry();

        geometry.setAttribute(

            "position",

            new THREE.Float32BufferAttribute(
                positions,
                3
            )
        );

        geometry.setAttribute(

            "normal",

            new THREE.Float32BufferAttribute(
                normals,
                3
            )
        );

        geometry.setAttribute(

            "uv",

            new THREE.Float32BufferAttribute(
                uvs,
                2
            )
        );

        geometry.setIndex(indices);

        geometry.computeBoundingSphere();

        this.ownGeometry(geometry);

        return this.addMesh(

            parent,

            geometry,

            material,

            0,
            0,
            0,

            false
        );
    }

    // =========================================
    // INSTANCED DETAIL HELPERS
    // =========================================

    createInstances(
        parent,
        geometry,
        material,
        transforms,
        shadows = false
    ) {

        if (!transforms.length) {

            return null;
        }

        const mesh = new THREE.InstancedMesh(

            geometry,

            material,

            transforms.length
        );

        const dummy =
            new THREE.Object3D();

        transforms.forEach(
            (transform, index) => {

                dummy.position.set(

                    transform.x ?? 0,

                    transform.y ?? 0,

                    transform.z ?? 0
                );

                dummy.rotation.set(

                    transform.rx ?? 0,

                    transform.ry ?? 0,

                    transform.rz ?? 0
                );

                dummy.scale.set(

                    transform.sx ?? 1,

                    transform.sy ?? 1,

                    transform.sz ?? 1
                );

                dummy.updateMatrix();

                mesh.setMatrixAt(
                    index,
                    dummy.matrix
                );
            }
        );

        mesh.instanceMatrix.needsUpdate = true;

        mesh.castShadow = shadows;

        mesh.receiveShadow = true;

        mesh.computeBoundingSphere();

        parent.add(mesh);

        return mesh;
    }

    // =========================================
    // COMBAT PLATFORM
    // =========================================

    createPlatform() {

        const M = this.materials;

        const geometry =
            this.createEllipticalSlab(

                T.radiusX,

                T.radiusZ,

                T.coreRadius,

                W.platformThickness
            );

        const deck = this.addMesh(

            this.platform,

            geometry,

            [
                M.deck,
                M.darkSteel
            ]
        );

        deck.name =
            "Industrial Steel Combat Deck";

        // Heavy outer retaining flange.
        // Remains below the playable surface.

        this.createRing(

            this.platform,

            T.radiusX,

            T.radiusZ,

            T.radiusX - 0.38,

            T.radiusZ - 0.38,

            0.006,

            M.rust
        );

        // Structural panel seams.

        for (const fraction of [0.42, 0.70]) {

            this.createRing(

                this.platform,

                T.radiusX * fraction + 0.018,

                T.radiusZ * fraction + 0.018,

                T.radiusX * fraction - 0.018,

                T.radiusZ * fraction - 0.018,

                0.009,

                M.seam
            );
        }

        const seamTransforms = [];

        const boltTransforms = [];

        const markingTransforms = [];

        // Radial steel plate joints.

        for (let i = 0; i < 12; i++) {

            const angle =
                i / 12 * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            const outerDistance =
                1 / Math.sqrt(

                    c * c /
                    (T.radiusX * T.radiusX) +

                    s * s /
                    (T.radiusZ * T.radiusZ)
                );

            const inner =
                T.coreRadius + 0.48;

            const outer =
                outerDistance - 0.45;

            const length =
                outer - inner;

            const midpoint =
                (inner + outer) / 2;

            seamTransforms.push({

                x: c * midpoint,

                y: 0.008,

                z: s * midpoint,

                ry: -angle,

                sx: length,

                sy: 1,

                sz: 1
            });

            for (
                let distance = inner + 0.5;
                distance < outer;
                distance += 1.65
            ) {

                boltTransforms.push({

                    x:
                        c * distance -
                        s * 0.09,

                    y: 0.016,

                    z:
                        s * distance +
                        c * 0.09
                });

                boltTransforms.push({

                    x:
                        c * distance +
                        s * 0.09,

                    y: 0.016,

                    z:
                        s * distance -
                        c * 0.09
                });
            }
        }

        this.createInstances(

            this.platform,

            this.getBoxGeometry(
                1,
                0.012,
                0.032
            ),

            M.seam,

            seamTransforms
        );

        // Outer-edge fasteners and warning marks.

        for (let i = 0; i < 72; i++) {

            const angle =
                i / 72 * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            boltTransforms.push({

                x:
                    c * (T.radiusX - 0.21),

                y: 0.018,

                z:
                    s * (T.radiusZ - 0.21)
            });

            if (i % 3 === 0) {

                const tangentX =
                    -T.radiusX * s;

                const tangentZ =
                    T.radiusZ * c;

                markingTransforms.push({

                    x:
                        c * (T.radiusX - 0.65),

                    y: 0.014,

                    z:
                        s * (T.radiusZ - 0.65),

                    ry:
                        -Math.atan2(
                            tangentZ,
                            tangentX
                        )
                });
            }
        }

        this.createInstances(

            this.platform,

            this.getCylinderGeometry(

                0.045,

                0.055,

                0.025,

                6
            ),

            M.bolt,

            boltTransforms
        );

        this.createInstances(

            this.platform,

            this.getBoxGeometry(

                0.52,

                0.012,

                0.16
            ),

            M.edgeMarking,

            markingTransforms
        );

        // High-visibility reactor danger zone.
        // No physical railing is added.

        this.createRing(

            this.platform,

            T.coreRadius + 0.42,

            T.coreRadius + 0.42,

            T.coreRadius + 0.08,

            T.coreRadius + 0.08,

            0.014,

            M.hazard,

            64
        );
    }

    // =========================================
    // PLATFORM UNDERSIDE
    // =========================================

    createPlatformStructure() {

        const M = this.materials;

        const count = 20;

        const braces = [];

        for (let i = 0; i < count; i++) {

            const angle =
                i / count * TAU;

            const x =
                Math.cos(angle) *
                (T.radiusX - 0.9);

            const z =
                Math.sin(angle) *
                (T.radiusZ - 0.9);

            this.beam(

                this.platform,

                [
                    Math.cos(angle) * 2.4,
                    -1.5,
                    Math.sin(angle) * 2.4
                ],

                [
                    x,
                    -1.05,
                    z
                ],

                0.36,

                0.52,

                M.darkSteel,

                false
            );

            braces.push({

                x,

                y: -1.15,

                z,

                ry: -angle
            });
        }

        this.createInstances(

            this.platform,

            this.getBoxGeometry(
                0.72,
                0.82,
                0.45
            ),

            M.rust,

            braces
        );

        const lowerFlange =
            this.createEllipticalSlab(

                T.radiusX - 0.22,

                T.radiusZ - 0.22,

                T.coreRadius + 0.25,

                0.18
            );

        this.addMesh(

            this.platform,

            lowerFlange,

            M.rust,

            0,

            -W.platformThickness,

            0,

            false
        );
    }

    // =========================================
    // REACTOR SHAFT
    // =========================================

    createReactor() {

        const M = this.materials;

        // Hollow reactor casing.
        // The central hole remains open.

        const casing =
            this.ownGeometry(

                new THREE.CylinderGeometry(

                    T.coreRadius,

                    T.coreRadius,

                    T.coreDepth,

                    48,

                    1,

                    true
                )
            );

        const interiorMaterial =
            M.burnt.clone();

        interiorMaterial.side =
            THREE.DoubleSide;

        this.ownedMaterials.add(
            interiorMaterial
        );

        this.addMesh(

            this.reactor,

            casing,

            interiorMaterial,

            0,

            -T.coreDepth / 2,

            0
        );

        // Reinforced shaft collars.

        for (const depth of [

            -0.35,

            -1.35,

            -2.35,

            -3.65,

            -4.75

        ]) {

            const geometry =
                this.ownGeometry(

                    new THREE.TorusGeometry(

                        T.coreRadius - 0.08,

                        0.095,

                        8,

                        48
                    )
                );

            const ring = this.addMesh(

                this.reactor,

                geometry,

                M.armor,

                0,

                depth,

                0,

                false
            );

            ring.rotation.x =
                Math.PI / 2;
        }

        // Internal heat source below the shaft.
        // Decorative only; no collision surface.

        this.cylinder(

            this.reactor,

            1.05,

            1.05,

            0.12,

            M.reactorGlow,

            0,

            -T.coreDepth - 0.1,

            0,

            32,

            false
        );

        const bolts = [];

        for (let i = 0; i < 24; i++) {

            const angle =
                i / 24 * TAU;

            bolts.push({

                x:
                    Math.cos(angle) *
                    (T.coreRadius + 0.27),

                y: 0.025,

                z:
                    Math.sin(angle) *
                    (T.coreRadius + 0.27)
            });
        }

        this.createInstances(

            this.reactor,

            this.getCylinderGeometry(

                0.065,

                0.075,

                0.035,

                6
            ),

            M.bolt,

            bolts
        );

        // Heavy bearing assembly beneath
        // the playable surface.

        this.cylinder(

            this.reactor,

            2.35,

            2.65,

            0.75,

            M.rust,

            0,

            -1.55,

            0,

            48
        );

        this.cylinder(

            this.reactor,

            2.15,

            2.15,

            0.35,

            M.armor,

            0,

            -2.1,

            0,

            48
        );

        const gearTeeth = [];

        for (let i = 0; i < 32; i++) {

            const angle =
                i / 32 * TAU;

            gearTeeth.push({

                x:
                    Math.cos(angle) * 2.35,

                y: -1.65,

                z:
                    Math.sin(angle) * 2.35,

                ry: -angle
            });
        }

        this.createInstances(

            this.reactor,

            this.getBoxGeometry(

                0.48,

                0.42,

                0.25
            ),

            M.darkSteel,

            gearTeeth,

            true
        );
    }

    // =========================================
    // ROTATING COMBAT BARRIERS
    // =========================================

    createRotor() {

        const M = this.materials;

        const armLength =
            T.armOuterRadius -
            T.armInnerRadius;

        const midpoint =

            T.armInnerRadius +

            armLength / 2;

        for (let i = 0; i < T.armCount; i++) {

            const angle =
                i / T.armCount * TAU;

            const arm = new THREE.Group();

            arm.name =
                `Industrial Rotor Arm ${i + 1}`;

            arm.rotation.y = -angle;

            this.rotor.add(arm);

            // Main collision envelope.
            // Dimensions remain unchanged.

            this.box(

                arm,

                armLength,

                T.armHeight,

                T.armWidth,

                M.darkSteel,

                midpoint,

                T.armHeight / 2,

                0
            );

            // Upper armored cap.

            this.box(

                arm,

                armLength - 0.12,

                0.12,

                T.armWidth - 0.035,

                M.armor,

                midpoint,

                T.armHeight - 0.06,

                0
            );

            // Side reinforcement plates.
            // All details remain inside the
            // original barrier dimensions.

            const sideOffset =
                T.armWidth / 2 - 0.025;

            for (const side of [-1, 1]) {

                this.box(

                    arm,

                    armLength - 0.35,

                    0.12,

                    0.05,

                    M.rust,

                    midpoint,

                    0.19,

                    side * sideOffset
                );

                this.box(

                    arm,

                    armLength - 0.35,

                    0.12,

                    0.05,

                    M.armor,

                    midpoint,

                    T.armHeight - 0.20,

                    side * sideOffset
                );
            }

            // Armored end plates.

            for (const x of [

                T.armInnerRadius + 0.07,

                T.armOuterRadius - 0.07

            ]) {

                this.box(

                    arm,

                    0.14,

                    T.armHeight - 0.04,

                    T.armWidth - 0.02,

                    M.hazard,

                    x,

                    T.armHeight / 2,

                    0
                );
            }

            // Recessed hydraulic sections.

            const details = [];

            for (let j = 0; j < 6; j++) {

                const x =

                    T.armInnerRadius +

                    0.6 +

                    j * (armLength - 1.2) / 5;

                for (const side of [-1, 1]) {

                    details.push({

                        x,

                        y: 0.43,

                        z:
                            side *
                            (T.armWidth / 2 - 0.04),

                        rz: -0.28
                    });
                }
            }

            this.createInstances(

                arm,

                this.getBoxGeometry(

                    0.12,

                    0.42,

                    0.065
                ),

                M.rust,

                details
            );

            // Mechanical fasteners.

            const fasteners = [];

            for (let j = 0; j < 7; j++) {

                const x =

                    T.armInnerRadius +

                    0.35 +

                    j * (armLength - 0.7) / 6;

                for (const z of [

                    -T.armWidth * 0.32,

                    T.armWidth * 0.32

                ]) {

                    fasteners.push({

                        x,

                        y: T.armHeight - 0.008,

                        z
                    });
                }
            }

            this.createInstances(

                arm,

                this.getCylinderGeometry(

                    0.045,

                    0.055,

                    0.015,

                    6
                ),

                M.bolt,

                fasteners
            );
        }

        // Rotating drive mechanism below
        // the combat deck.

        this.cylinder(

            this.rotor,

            2.85,

            2.85,

            0.32,

            M.armor,

            0,

            -2.55,

            0,

            48,

            false
        );

        const teeth = [];

        for (let i = 0; i < 40; i++) {

            const angle =
                i / 40 * TAU;

            teeth.push({

                x:
                    Math.cos(angle) * 2.85,

                y: -2.55,

                z:
                    Math.sin(angle) * 2.85,

                ry: -angle
            });
        }

        this.createInstances(

            this.rotor,

            this.getBoxGeometry(

                0.38,

                0.32,

                0.22
            ),

            M.rust,

            teeth
        );
    }

    // =========================================
    // STATIC REACTOR CHAMBER
    // =========================================

    createChamber() {

        const M = this.materials;

        // Large concrete foundation.

        this.box(

            this.environment,

            100,

            0.8,

            110,

            M.concrete,

            0,

            -0.4,

            0,

            false
        );

        // Central machinery foundation.

        this.cylinder(

            this.environment,

            9,

            10.5,

            2,

            M.concrete,

            0,

            1,

            0,

            48
        );

        this.cylinder(

            this.environment,

            5.8,

            6.4,

            3,

            M.rust,

            0,

            3.5,

            0,

            32
        );

        this.cylinder(

            this.environment,

            3.8,

            4.6,

            9,

            M.darkSteel,

            0,

            9.5,

            0,

            32
        );

        this.cylinder(

            this.environment,

            4.5,

            4.5,

            0.8,

            M.armor,

            0,

            14.2,

            0,

            32
        );

        // Heavy structural columns.
        // All remain below the combat deck.

        const supportCount = 8;

        const supportTop =
            W.platformElevation - 2.2;

        for (
            let i = 0;
            i < supportCount;
            i++
        ) {

            const angle =
                i / supportCount * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            const x =
                c * (T.radiusX - 3.0);

            const z =
                s * (T.radiusZ - 3.0);

            const column = new THREE.Group();

            column.position.set(
                x,
                0,
                z
            );

            column.rotation.y = -angle;

            this.environment.add(column);

            this.box(

                column,

                2.3,

                0.8,

                2.3,

                M.concrete,

                0,

                0.4,

                0
            );

            this.box(

                column,

                1.1,

                supportTop - 0.8,

                0.38,

                M.rust,

                0,

                (supportTop + 0.8) / 2,

                0
            );

            for (const side of [-1, 1]) {

                this.box(

                    column,

                    0.24,

                    supportTop - 0.8,

                    1.1,

                    M.darkSteel,

                    side * 0.46,

                    (supportTop + 0.8) / 2,

                    0
                );
            }

            this.box(

                column,

                1.65,

                0.45,

                1.65,

                M.armor,

                0,

                supportTop,

                0
            );

            // Diagonal bracing to the reactor.

            this.beam(

                this.environment,

                [
                    x,
                    4,
                    z
                ],

                [
                    c * 4.2,
                    13.8,
                    s * 4.2
                ],

                0.48,

                0.48,

                M.rust
            );

            this.beam(

                this.environment,

                [
                    c * 4.2,
                    4,
                    s * 4.2
                ],

                [
                    x,
                    supportTop - 1,
                    z
                ],

                0.38,

                0.38,

                M.darkSteel
            );
        }

        this.createChamberPipes();

        this.createServiceTowers();

        this.createBackgroundArchitecture();
    }

    // =========================================
    // INDUSTRIAL PIPEWORK
    // =========================================

    createChamberPipes() {

        const M = this.materials;

        for (let i = 0; i < 8; i++) {

            const angle =
                i / 8 * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            const inner = [
                c * 4.6,
                3.2,
                s * 4.6
            ];

            const outer = [
                c * 15.5,
                3.2,
                s * 15.5
            ];

            const upper = [
                c * 15.5,
                12.5,
                s * 15.5
            ];

            this.pipe(

                this.environment,

                inner,

                outer,

                0.42,

                M.rust
            );

            this.pipe(

                this.environment,

                outer,

                upper,

                0.42,

                M.darkSteel
            );

            this.addMesh(

                this.environment,

                this.ownGeometry(

                    new THREE.SphereGeometry(

                        0.46,

                        12,

                        8
                    )
                ),

                M.rust,

                ...outer,

                false
            );

            for (const height of [

                4.2,

                7.0,

                9.8,

                12.2

            ]) {

                this.cylinder(

                    this.environment,

                    0.56,

                    0.56,

                    0.16,

                    M.armor,

                    outer[0],

                    height,

                    outer[2],

                    16,

                    false
                );
            }

            // Smaller parallel utility line.

            this.pipe(

                this.environment,

                [
                    c * 5.5,
                    5.0,
                    s * 5.5
                ],

                [
                    c * 15.5 - s * 0.8,
                    5.0,
                    s * 15.5 + c * 0.8
                ],

                0.12,

                M.copper,

                8
            );
        }
    }

    // =========================================
    // SERVICE TOWERS
    // =========================================

    createServiceTowers() {

        const M = this.materials;

        const towerCount = 8;

        for (let i = 0; i < towerCount; i++) {

            const angle =
                (i + 0.5) /
                towerCount * TAU;

            const x =
                Math.cos(angle) *
                (T.radiusX + 5.5);

            const z =
                Math.sin(angle) *
                (T.radiusZ + 5.5);

            const height =
                10 + this.random() * 4;

            const tower = new THREE.Group();

            tower.position.set(
                x,
                0,
                z
            );

            tower.rotation.y = -angle;

            this.environment.add(tower);

            // Heavy concrete base.

            this.box(

                tower,

                3.8,

                0.7,

                3.8,

                M.concrete,

                0,

                0.35,

                0
            );

            // Machinery housing.

            this.box(

                tower,

                2.6,

                height,

                2.6,

                M.burnt,

                0,

                height / 2,

                0
            );

            // Reinforced steel corner members.

            for (const dx of [-1, 1]) {

                for (const dz of [-1, 1]) {

                    this.box(

                        tower,

                        0.28,

                        height,

                        0.28,

                        M.rust,

                        dx * 1.35,

                        height / 2,

                        dz * 1.35
                    );
                }
            }

            // Upper service deck.

            this.box(

                tower,

                3.2,

                0.32,

                3.2,

                M.armor,

                0,

                height + 0.15,

                0
            );

            // Recessed ventilation panel.

            this.box(

                tower,

                1.9,

                3.8,

                0.1,

                M.seam,

                0,

                height * 0.63,

                1.34
            );

            const vents = [];

            for (let j = 0; j < 10; j++) {

                vents.push({

                    x: 0,

                    y:
                        height * 0.63 -
                        1.55 +
                        j * 0.34,

                    z: 1.43,

                    rx: -0.22
                });
            }

            this.createInstances(

                tower,

                this.getBoxGeometry(

                    1.85,

                    0.15,

                    0.18
                ),

                M.darkSteel,

                vents
            );

            // External utility conduits.

            for (const side of [-1, 1]) {

                this.pipe(

                    tower,

                    [
                        side * 0.85,
                        1.1,
                        -1.48
                    ],

                    [
                        side * 0.85,
                        height - 0.4,
                        -1.48
                    ],

                    0.11,

                    M.copper,

                    8
                );
            }

            // Small amber warning fixture.

            this.box(

                tower,

                0.48,

                0.12,

                0.48,

                M.darkSteel,

                0,

                height + 0.38,

                0
            );

            const fixture = this.box(

                tower,

                0.27,

                0.19,

                0.27,

                M.warningGlow,

                0,

                height + 0.53,

                0,

                false
            );

            this.warningFixtures.push(fixture);
        }
    }

    // =========================================
    // DISTANT FACTORY ARCHITECTURE
    // =========================================

    createBackgroundArchitecture() {

        const M = this.materials;

        // Rear wall and side infrastructure.
        // No structures are placed directly
        // in front of the combat camera.

        const rearZ = -42;

        this.box(

            this.environment,

            84,

            30,

            2,

            M.concrete,

            0,

            15,

            rearZ,

            false
        );

        // Large recessed factory bays.

        for (let i = 0; i < 7; i++) {

            const x =
                -33 + i * 11;

            this.box(

                this.environment,

                7.8,

                20,

                0.35,

                M.burnt,

                x,

                12,

                rearZ + 1.2,

                false
            );

            this.box(

                this.environment,

                1.25,

                31,

                1.6,

                M.rust,

                x - 4.8,

                15.5,

                rearZ + 1.7,

                false
            );

            this.box(

                this.environment,

                8.8,

                0.8,

                1.5,

                M.darkSteel,

                x,

                23,

                rearZ + 1.7,

                false
            );

            // Diagonal structural cross-braces.

            this.beam(

                this.environment,

                [
                    x - 3.6,
                    5,
                    rearZ + 2.0
                ],

                [
                    x + 3.6,
                    21,
                    rearZ + 2.0
                ],

                0.45,

                0.45,

                M.rust,

                false
            );

            this.beam(

                this.environment,

                [
                    x + 3.6,
                    5,
                    rearZ + 2.0
                ],

                [
                    x - 3.6,
                    21,
                    rearZ + 2.0
                ],

                0.35,

                0.35,

                M.darkSteel,

                false
            );
        }

        // Overhead rear service beam.

        this.box(

            this.environment,

            82,

            1.4,

            1.5,

            M.darkSteel,

            0,

            29,

            rearZ + 3,

            false
        );

        // Large industrial exhaust stacks.

        for (const side of [-1, 1]) {

            for (let i = 0; i < 3; i++) {

                const x =
                    side * (31 + i * 3.5);

                const z =
                    -25 - i * 4;

                const height =
                    22 + i * 3;

                this.cylinder(

                    this.environment,

                    1.15,

                    1.45,

                    height,

                    M.rust,

                    x,

                    height / 2,

                    z,

                    16,

                    false
                );

                this.cylinder(

                    this.environment,

                    1.45,

                    1.45,

                    0.45,

                    M.darkSteel,

                    x,

                    height,

                    z,

                    16,

                    false
                );

                for (const fraction of [

                    0.25,

                    0.55,

                    0.82

                ]) {

                    this.cylinder(

                        this.environment,

                        1.48,

                        1.48,

                        0.18,

                        M.armor,

                        x,

                        height * fraction,

                        z,

                        16,

                        false
                    );
                }
            }
        }

        // Low side retaining structures.

        for (const side of [-1, 1]) {

            this.box(

                this.environment,

                3,

                12,

                65,

                M.concrete,

                side * 37,

                6,

                -8,

                false
            );

            this.box(

                this.environment,

                3.4,

                0.45,

                65,

                M.rust,

                side * 37,

                12.2,

                -8,

                false
            );
        }
    }

    // =========================================
    // ENVIRONMENT LIGHTING
    // =========================================

    createWarningLights() {

        const environment =
            this.sceneManager.industrialEnvironment;

        if (!environment) {

            return;
        }

        environment.setReactorPosition(

            0,

            W.platformElevation - 2,

            0
        );

        environment.setReactorColor(
            0xff792b
        );

        environment.setReactorIntensity(
            22
        );

        const positions = [

            {
                x: -16,
                y: 13,
                z: -12
            },

            {
                x: 16,
                y: 13,
                z: -12
            },

            {
                x: 0,
                y: 18,
                z: -26
            }
        ];

        for (let i = 0; i < positions.length; i++) {

            const light =
                environment.addEmergencyLight(

                    positions[i],

                    {

                        color:
                            i === 2
                                ? 0xd93818
                                : 0xffa35c,

                        intensity:
                            i === 2 ? 12 : 9,

                        distance: 16,

                        flicker: true,

                        malfunctioning:
                            i === 1,

                        warningOnly:
                            i === 2
                    }
                );

            if (light) {

                this.emergencyLights.push(
                    light
                );
            }
        }
    }

    // =========================================
    // SIMULATION UPDATE
    // =========================================

    update(deltaTime) {

        if (this.disposed) {

            return;
        }

        const dt = Math.max(

            0,

            Number.isFinite(deltaTime)
                ? deltaTime
                : 0
        );

        this.elapsed += dt;

        this.angle +=

            T.angularVelocity *

            this.rotationDirection *

            dt;

        this.angle %= TAU;

        this.rotor.rotation.y =
            -this.angle;

        // Slow reactor heat fluctuation.

        this.materials.reactorGlow
            .emissiveIntensity =

                2.2 +

                Math.sin(
                    this.elapsed * 1.6
                ) * 0.25;

        // Subtle emergency warning pulse.

        this.materials.warningGlow
            .emissiveIntensity =

                this.warningActive

                    ? 1.5 +
                      Math.sin(
                          this.elapsed * 3
                      ) * 0.6

                    : 1.1;

        this.updateBarriers();
    }

    // =========================================
    // COLLISION GEOMETRY
    // =========================================

    updateBarriers() {

        this.barriers.length = 0;

        if (this.scale <= 0) {

            return;
        }

        const halfWidth =
            T.armWidth / 2;

        const inner =

            (T.armInnerRadius + halfWidth) *

            this.scale;

        const outer =

            (T.armOuterRadius - halfWidth) *

            this.scale;

        for (let i = 0; i < T.armCount; i++) {

            const angle =

                this.angle +

                i / T.armCount * TAU;

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            this.barriers.push({

                id: i,

                x1:
                    this.center.x +
                    c * inner,

                z1:
                    this.center.y +
                    s * inner,

                x2:
                    this.center.x +
                    c * outer,

                z2:
                    this.center.y +
                    s * outer,

                thickness:
                    T.armWidth * this.scale,

                height:
                    T.armHeight,

                angularVelocity:
                    T.angularVelocity *
                    this.rotationDirection,

                centerX:
                    this.center.x,

                centerZ:
                    this.center.y,

                dynamic: true
            });
        }
    }

    getBarriers() {

        return this.barriers;
    }

    // =========================================
    // PLATFORM BOUNDARIES
    // =========================================

    isOnPlatform(x, z) {

        if (this.scale <= 0) {

            return false;
        }

        const localX =
            (x - this.center.x) /
            this.scale;

        const localZ =
            (z - this.center.y) /
            this.scale;

        const ellipse =

            localX * localX /
            (T.radiusX * T.radiusX) +

            localZ * localZ /
            (T.radiusZ * T.radiusZ);

        const coreDistance =
            Math.hypot(
                localX,
                localZ
            );

        return (

            ellipse <= 1 &&

            coreDistance >= T.coreRadius
        );
    }

    getBoundaryDistance(x, z) {

        if (!this.isOnPlatform(x, z)) {

            return 0;
        }

        const localX =
            Math.abs(
                (x - this.center.x) /
                this.scale
            );

        const localZ =
            Math.abs(
                (z - this.center.y) /
                this.scale
            );

        const a = T.radiusX;

        const b = T.radiusZ;

        // Find the nearest point on the ellipse.
        // Sample first to establish a stable
        // starting point for refinement.

        let bestAngle = 0;

        let bestDistance = Infinity;

        const samples = 24;

        for (let i = 0; i <= samples; i++) {

            const angle =
                i / samples * Math.PI / 2;

            const dx =
                a * Math.cos(angle) -
                localX;

            const dz =
                b * Math.sin(angle) -
                localZ;

            const distance =
                dx * dx + dz * dz;

            if (distance < bestDistance) {

                bestDistance = distance;

                bestAngle = angle;
            }
        }

        // Refine the nearest boundary point.

        let angle = bestAngle;

        for (let i = 0; i < 8; i++) {

            const c = Math.cos(angle);

            const s = Math.sin(angle);

            const derivative =

                (b * b - a * a) * s * c +

                a * localX * s -

                b * localZ * c;

            const secondDerivative =

                (b * b - a * a) *
                (c * c - s * s) +

                a * localX * c +

                b * localZ * s;

            if (
                Math.abs(secondDerivative) <
                0.000001
            ) {

                break;
            }

            const next = clamp(

                angle -
                derivative / secondDerivative,

                0,

                Math.PI / 2
            );

            if (
                Math.abs(next - angle) <
                0.000001
            ) {

                angle = next;

                break;
            }

            angle = next;
        }

        const refinedDistance =

            Math.pow(
                a * Math.cos(angle) -
                localX,
                2
            ) +

            Math.pow(
                b * Math.sin(angle) -
                localZ,
                2
            );

        const outerDistance =

            Math.sqrt(
                Math.min(
                    bestDistance,
                    refinedDistance
                )
            );

        const innerDistance =

            Math.hypot(
                localX,
                localZ
            ) -

            T.coreRadius;

        return Math.max(

            0,

            Math.min(
                outerDistance,
                innerDistance
            ) *

            this.scale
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

    // =========================================
    // SPAWN LOCATIONS
    // =========================================

    getSpawnPoints() {

        const points = [

            {
                x: 0,
                z: -15.75
            },

            {
                x: 8.75,
                z: -4
            },

            {
                x: 0,
                z: 15.75
            },

            {
                x: -8.75,
                z: 4
            }
        ];

        return points.map(point => ({

            x:
                this.center.x +
                point.x * this.scale,

            y:
                W.platformElevation +
                CONFIG.player.radius,

            z:
                this.center.y +
                point.z * this.scale
        }));
    }

    // =========================================
    // ARENA CONTRACTION
    // =========================================

    setScale(
        scale,
        centerX = 0,
        centerZ = 0
    ) {

        this.scale = clamp(

            Number.isFinite(scale)
                ? scale
                : 1,

            0,

            1
        );

        this.center.set(

            Number.isFinite(centerX)
                ? centerX
                : 0,

            Number.isFinite(centerZ)
                ? centerZ
                : 0
        );

        this.platform.scale.set(

            Math.max(this.scale, 0.0001),

            1,

            Math.max(this.scale, 0.0001)
        );

        this.platform.position.set(

            this.center.x,

            W.platformElevation,

            this.center.y
        );

        this.platform.visible =
            this.scale > 0;

        this.sceneManager.industrialEnvironment
            ?.setReactorPosition(

                this.center.x,

                W.platformElevation - 2,

                this.center.y
            );

        this.updateBarriers();
    }

    // =========================================
    // WARNING STATE
    // =========================================

    setWarning(active) {

        const next = Boolean(active);

        if (next === this.warningActive) {

            return;
        }

        this.warningActive = next;

        this.materials.warningGlow
            .emissive.setHex(

                next

                    ? 0xff3518

                    : 0xff8c25
            );

        this.materials.warningGlow
            .color.setHex(

                next

                    ? 0x9f2618

                    : 0x9d571e
            );

        this.materials.edgeMarking
            .color.setHex(

                next

                    ? 0xc4572c

                    : 0x9e8b57
            );

        this.sceneManager
            .setEnvironmentWarning(next);
    }

    // =========================================
    // ROTATION CONTROL
    // =========================================

    reverseRotation() {

        this.rotationDirection *= -1;

        this.updateBarriers();
    }

    // =========================================
    // ROUND RESET
    // =========================================

    reset() {

        this.elapsed = 0;

        this.angle = 0;

        this.rotationDirection =
            T.reverseRotation ? -1 : 1;

        this.rotor.rotation.y = 0;

        this.setScale(
            1,
            0,
            0
        );

        this.setWarning(false);

        this.materials.reactorGlow
            .emissiveIntensity = 2.2;

        this.materials.warningGlow
            .emissiveIntensity = 1.1;

        this.sceneManager.industrialEnvironment
            ?.reset();

        this.updateBarriers();
    }

    // =========================================
    // DIAGNOSTICS
    // =========================================

    getState() {

        return {

            arena: "Turbine",

            theme: "Industrial",

            scale: this.scale,

            centerX: this.center.x,

            centerZ: this.center.y,

            angle: this.angle,

            rotationDirection:
                this.rotationDirection,

            rotationPeriod:
                T.rotationPeriod,

            warningActive:
                this.warningActive,

            barriers:
                this.barriers.length,

            geometries:
                this.geometries.size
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

        const environment =
            this.sceneManager.industrialEnvironment;

        for (const light of this.emergencyLights) {

            environment?.removeEmergencyLight(
                light
            );
        }

        this.emergencyLights.length = 0;

        this.root.traverse(object => {

            if (object.isInstancedMesh) {

                object.dispose();
            }
        });

        this.sceneManager.arena.remove(
            this.root
        );

        this.root.clear();

        for (const geometry of this.geometries) {

            geometry.dispose();
        }

        for (const material of this.ownedMaterials) {

            material.dispose();
        }

        // Shared industrial materials belong
        // to the scene manager and must not
        // be disposed by individual arenas.

        this.geometries.clear();

        this.ownedMaterials.clear();

        this.geometryCache.clear();

        this.barriers.length = 0;

        this.warningFixtures.length = 0;
    }
}

// =============================================
// FACTORY
// =============================================

export function createTurbine(sceneManager) {

    return new TurbineArena(
        sceneManager
    );
}
