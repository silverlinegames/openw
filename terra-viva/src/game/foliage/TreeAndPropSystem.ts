import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32 } from "../terrain/noise";
import {
  BRIDGE_POS,
  getForestDensity,
  getTerrainHeight,
  getTerrainNormal,
  HALF_WORLD,
  WATER_LEVEL,
} from "../terrain/worldData";
import { GameTextures } from "../textures/loadTextures";

export interface ColliderBoxSpec {
  type: "box";
  hx: number;
  hy: number;
  hz: number;
  position: THREE.Vector3;
  rotationY?: number;
}

export interface ColliderCylinderSpec {
  type: "cylinder";
  halfHeight: number;
  radius: number;
  position: THREE.Vector3;
  treeRef?: {
    kind: "oak" | "pine";
    index: number;
  };
}

export interface ColliderSphereSpec {
  type: "sphere";
  radius: number;
  position: THREE.Vector3;
}

export type StaticColliderSpec =
  | ColliderBoxSpec
  | ColliderCylinderSpec
  | ColliderSphereSpec;

export class TreeAndPropSystem {
  public group = new THREE.Group();
  public staticColliders: StaticColliderSpec[] = [];

  private oakTrunkMesh: THREE.InstancedMesh | null = null;
  private oakFoliageMesh: THREE.InstancedMesh | null = null;
  private pineTrunkMesh: THREE.InstancedMesh | null = null;
  private pineFoliageMesh: THREE.InstancedMesh | null = null;
  private oakHp: number[] = [];
  private pineHp: number[] = [];

  private leafUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
  };

  constructor(scene: THREE.Scene, textures: GameTextures) {
    scene.add(this.group);

    const leafMat = this.createFoliageMaterial(textures.leafCluster, 0.42);
    const pineMat = this.createFoliageMaterial(textures.pineBranch, 0.36);
    const leafDepthMat = this.createFoliageDepthMaterial(textures.leafCluster, 0.42);
    const pineDepthMat = this.createFoliageDepthMaterial(textures.pineBranch, 0.36);

    const barkMat = new THREE.MeshStandardMaterial({
      map: textures.treeBark,
      normalMap: textures.treeBarkNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.92,
      metalness: 0.0,
    });

    const rockMat = new THREE.MeshStandardMaterial({
      map: textures.cliffRock,
      normalMap: textures.cliffRockNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.84,
      metalness: 0.04,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodPlanks,
      normalMap: textures.woodPlanksNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.82,
      metalness: 0.02,
    });

    this.scatterForest(barkMat, leafMat, leafDepthMat, pineMat, pineDepthMat);
    this.scatterBoulders(rockMat);
    this.buildWoodenBridge(woodMat, barkMat);
  }

  private createFoliageMaterial(
    map: THREE.Texture,
    alphaTest: number
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map,
      alphaTest,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.leafUniforms.uTime;
      shader.uniforms.uSunDir = this.leafUniforms.uSunDir;
      shader.uniforms.uSunColor = this.leafUniforms.uSunColor;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform float uTime;
          varying vec3 vLeafWorldPos;
          `
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 leafWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          #else
            vec4 leafWp = modelMatrix * vec4(transformed, 1.0);
          #endif
          // Gentle multi-frequency leaf flutter & canopy sway
          float sway = sin(uTime * 1.45 + leafWp.x * 0.25 + leafWp.z * 0.22) * 0.14;
          float flutter = cos(uTime * 3.6 + leafWp.x * 1.9 + leafWp.y * 2.1) * 0.045;
          float heightFactor = smoothstep(1.5, 8.0, leafWp.y);
          transformed.x += (sway + flutter) * heightFactor;
          transformed.z += (sway * 0.65 - flutter) * heightFactor;
          vLeafWorldPos = leafWp.xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          varying vec3 vLeafWorldPos;
          `
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `
          #include <lights_fragment_end>
          // Realistic leaf subsurface translucency when backlit by the sun
          vec3 viewDirW = normalize(cameraPosition - vLeafWorldPos);
          float backLit = pow(max(dot(-viewDirW, normalize(uSunDir)), 0.0), 2.5);
          reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * (0.42 * backLit);
          `
        );
    };
    return mat;
  }

  private createFoliageDepthMaterial(
    map: THREE.Texture,
    alphaTest: number
  ): THREE.MeshDepthMaterial {
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map,
      alphaTest,
    });

    depthMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.leafUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform float uTime;
          `
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 leafWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          #else
            vec4 leafWp = modelMatrix * vec4(transformed, 1.0);
          #endif
          float sway = sin(uTime * 1.45 + leafWp.x * 0.25 + leafWp.z * 0.22) * 0.14;
          float flutter = cos(uTime * 3.6 + leafWp.x * 1.9 + leafWp.y * 2.1) * 0.045;
          float heightFactor = smoothstep(1.5, 8.0, leafWp.y);
          transformed.x += (sway + flutter) * heightFactor;
          transformed.z += (sway * 0.65 - flutter) * heightFactor;
          `
        );
    };
    return depthMat;
  }

  /**
   * Builds one rich Oak tree geometry pair: { trunkGeo, foliageGeo }
   * using a single continuous organically tapered trunk, aligned limbs, and 57 foliage cards.
   */
  private buildOakPrototypes(seed: number): {
    trunk: THREE.BufferGeometry;
    foliage: THREE.BufferGeometry;
  } {
    const rng = mulberry32(seed);
    const barkParts: THREE.BufferGeometry[] = [];
    const leafParts: THREE.BufferGeometry[] = [];

    // Single continuous trunk with organic root flare (zero breaks or seams)
    const trunkH = 5.8;
    const trunk = new THREE.CylinderGeometry(0.19, 0.52, trunkH, 10, 8);
    trunk.translate(0, trunkH * 0.5, 0);
    const tPos = trunk.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const y = tPos.getY(i);
      const z = tPos.getZ(i);
      const hFrac = y / trunkH;
      // Gentle flared buttress roots near base + slight natural organic bow
      const flare = 1.0 + Math.pow(Math.max(0, 1 - hFrac * 4.5), 2) * 0.48;
      const bowX = Math.sin(hFrac * Math.PI) * 0.14;
      const bowZ = Math.sin(hFrac * Math.PI * 1.1) * 0.08;
      tPos.setXYZ(i, x * flare + bowX, y, z * flare + bowZ);
    }
    trunk.computeVertexNormals();
    barkParts.push(trunk);

    const up = new THREE.Vector3(0, 1, 0);

    // 5 primary spreading limbs anchored strictly on the trunk centerline
    const limbCount = 5;
    for (let i = 0; i < limbCount; i++) {
      const ang = (i / limbCount) * Math.PI * 2 + rng() * 0.42;
      const tilt = 0.58 + rng() * 0.28;
      const len = 2.7 + rng() * 1.1;
      const startFrac = 0.56 + rng() * 0.26;
      const startY = trunkH * startFrac;
      const startX = Math.sin(startFrac * Math.PI) * 0.14;
      const startZ = Math.sin(startFrac * Math.PI * 1.1) * 0.08;

      const limbDir = new THREE.Vector3(
        Math.sin(tilt) * Math.cos(ang),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(ang)
      ).normalize();

      const limb = new THREE.CylinderGeometry(0.08, 0.21, len, 7, 2);
      limb.translate(0, len * 0.5, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(up, limbDir);
      limb.applyQuaternion(q);
      limb.translate(startX, startY, startZ);
      barkParts.push(limb);

      // Exact tip position along limbDir
      const tipX = startX + limbDir.x * len;
      const tipY = startY + limbDir.y * len;
      const tipZ = startZ + limbDir.z * len;

      // 9 crossed foliage cards centered around exact limb tip
      for (let c = 0; c < 9; c++) {
        const cardSize = 2.35 + rng() * 1.2;
        const card = new THREE.PlaneGeometry(cardSize, cardSize);
        card.rotateX((rng() - 0.5) * 1.15);
        card.rotateY(rng() * Math.PI * 2);
        card.rotateZ((rng() - 0.5) * 0.7);
        card.translate(
          tipX + (rng() - 0.5) * 1.9,
          tipY + (rng() - 0.25) * 1.45,
          tipZ + (rng() - 0.5) * 1.9
        );
        leafParts.push(card);
      }
    }

    // Crown apex leaf cluster
    for (let c = 0; c < 12; c++) {
      const cardSize = 2.5 + rng() * 1.1;
      const card = new THREE.PlaneGeometry(cardSize, cardSize);
      card.rotateX((rng() - 0.5) * 1.0);
      card.rotateY(rng() * Math.PI * 2);
      card.translate(
        (rng() - 0.5) * 2.2,
        trunkH + 1.0 + rng() * 1.5,
        (rng() - 0.5) * 2.2
      );
      leafParts.push(card);
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(leafParts, false),
    };
  }

  /**
   * Builds a tall Alpine/Mountain Pine prototype with tiered radiating branch cards.
   */
  private buildPinePrototype(seed: number): {
    trunk: THREE.BufferGeometry;
    foliage: THREE.BufferGeometry;
  } {
    const rng = mulberry32(seed);
    const barkParts: THREE.BufferGeometry[] = [];
    const needleParts: THREE.BufferGeometry[] = [];

    const height = 10.5;
    const trunk = new THREE.CylinderGeometry(0.11, 0.42, height, 8, 3);
    trunk.translate(0, height * 0.5, 0);
    barkParts.push(trunk);

    const tiers = 7;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1); // 0 bottom, 1 top
      const y = 2.4 + frac * (height - 2.6);
      const radius = (1 - frac * 0.75) * 3.1;
      const cardsInTier = t < 4 ? 6 : 4;

      for (let k = 0; k < cardsInTier; k++) {
        const ang = (k / cardsInTier) * Math.PI * 2 + t * 0.55 + rng() * 0.25;
        const cardW = radius * 1.15;
        const cardH = radius * 1.05;
        const card = new THREE.PlaneGeometry(cardW, cardH);
        // Angle slightly downward like real pine boughs
        card.translate(0, cardH * 0.45, 0);
        card.rotateX(Math.PI * 0.36 + rng() * 0.14);
        card.rotateY(ang);
        card.translate(0, y, 0);
        needleParts.push(card);
      }
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(needleParts, false),
    };
  }

  private scatterForest(
    barkMat: THREE.Material,
    leafMat: THREE.Material,
    leafDepthMat: THREE.Material,
    pineMat: THREE.Material,
    pineDepthMat: THREE.Material
  ): void {
    const rng = mulberry32(7331);
    const oakProto = this.buildOakPrototypes(501);
    const pineProto = this.buildPinePrototype(602);

    const oakTransforms: THREE.Matrix4[] = [];
    const pineTransforms: THREE.Matrix4[] = [];
    const bushTransforms: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    // Candidate tree positions using stratified jittered grid across expanded 840x840m world
    const step = 9.2;
    for (let gx = -HALF_WORLD + 24; gx < HALF_WORLD - 24; gx += step) {
      for (let gz = -HALF_WORLD + 24; gz < HALF_WORLD - 24; gz += step) {
        const x = gx + (rng() - 0.5) * step * 0.88;
        const z = gz + (rng() - 0.5) * step * 0.88;
        const density = getForestDensity(x, z);
        if (density <= 0.05) continue;
        if (rng() > density * 0.78) continue;

        const y = getTerrainHeight(x, z);
        const isPine = y > 13.5 ? rng() < 0.78 : rng() < 0.35;
        const scale = isPine ? 0.85 + rng() * 0.55 : 0.82 + rng() * 0.48;

        dummy.position.set(x, y - 0.25, z);
        dummy.rotation.set(
          (rng() - 0.5) * 0.025,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.025
        );
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();

        let treeRef: { kind: "oak" | "pine"; index: number };
        if (isPine) {
          treeRef = { kind: "pine", index: pineTransforms.length };
          pineTransforms.push(dummy.matrix.clone());
          this.pineHp.push(2);
        } else {
          treeRef = { kind: "oak", index: oakTransforms.length };
          oakTransforms.push(dummy.matrix.clone());
          this.oakHp.push(2);
        }

        // Physics trunk collider linked to tree instance for interactive chopping
        this.staticColliders.push({
          type: "cylinder",
          halfHeight: 3.5 * scale,
          radius: (isPine ? 0.42 : 0.5) * scale,
          position: new THREE.Vector3(x, y + 3.5 * scale - 0.15, z),
          treeRef,
        });

        // Undergrowth shrubs near some trees
        if (rng() < 0.55) {
          const bx = x + (rng() - 0.5) * 4.5;
          const bz = z + (rng() - 0.5) * 4.5;
          const by = getTerrainHeight(bx, bz);
          if (by > WATER_LEVEL + 0.6) {
            dummy.position.set(bx, by + 0.45, bz);
            dummy.rotation.set(0, rng() * Math.PI * 2, 0);
            dummy.scale.setScalar(0.7 + rng() * 0.6);
            dummy.updateMatrix();
            bushTransforms.push(dummy.matrix.clone());
          }
        }
      }
    }

    const addInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      depthMat?: THREE.Material
    ): THREE.InstancedMesh | null => {
      if (matrices.length === 0) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (depthMat) mesh.customDepthMaterial = depthMat;
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
      return mesh;
    };

    this.oakTrunkMesh = addInstanced(oakProto.trunk, barkMat, oakTransforms);
    this.oakFoliageMesh = addInstanced(oakProto.foliage, leafMat, oakTransforms, leafDepthMat);
    this.pineTrunkMesh = addInstanced(pineProto.trunk, barkMat, pineTransforms);
    this.pineFoliageMesh = addInstanced(pineProto.foliage, pineMat, pineTransforms, pineDepthMat);

    // Shrubs using crossed leaf cluster cards
    const bushGeoA = new THREE.PlaneGeometry(1.7, 1.45);
    const bushGeoB = bushGeoA.clone().rotateY(Math.PI / 2);
    const bushGeoC = bushGeoA.clone().rotateY(Math.PI / 4).rotateX(0.25);
    const bushGeo = mergeGeometries([bushGeoA, bushGeoB, bushGeoC], false);
    addInstanced(bushGeo, leafMat, bushTransforms, leafDepthMat);
  }

  private scatterBoulders(rockMat: THREE.Material): void {
    const rng = mulberry32(8842);
    // Build 3 sculpted rock prototypes
    const baseRock = new THREE.IcosahedronGeometry(1.0, 2);
    const pos = baseRock.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        1.0 +
        0.22 * Math.sin(vx * 3.1 + vy * 2.3) +
        0.14 * Math.cos(vz * 4.2 - vx * 2.1);
      pos.setXYZ(i, vx * n, vy * n * 0.78, vz * n);
    }
    baseRock.computeVertexNormals();

    const rockMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    // 1. Place dramatic boulders grounded around the waterfall plunge pool shoreline
    const waterfallRocks = [
      [-10.5, -51, 2.3],
      [11.2, -50, 2.6],
      [-14.5, -44, 1.9],
      [14.0, -43, 2.1],
      [-8.5, -55, 1.8],
      [8.8, -55, 1.9],
    ];
    for (const [rx, rz, rScale] of waterfallRocks) {
      const ry = Math.max(WATER_LEVEL - 0.6, getTerrainHeight(rx, rz));
      dummy.position.set(rx, ry - rScale * 0.1, rz);
      dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6);
      dummy.scale.set(rScale * 1.2, rScale * 0.9, rScale * 1.1);
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());
      this.staticColliders.push({
        type: "sphere",
        radius: rScale * 0.95,
        position: dummy.position.clone(),
      });
    }

    // 2. Scatter boulders across forest clearings, river shores & mountain slopes
    for (let i = 0; i < 260; i++) {
      const x = (rng() - 0.5) * (HALF_WORLD * 1.82);
      const z = (rng() - 0.5) * (HALF_WORLD * 1.82);
      if (Math.hypot(x, z - 62) < 18) continue;
      if (Math.hypot(x - BRIDGE_POS.x, z - BRIDGE_POS.z) < 11) continue;
      const y = getTerrainHeight(x, z);
      const [, ny] = getTerrainNormal(x, z);
      if (y < WATER_LEVEL - 0.8 || ny < 0.68) continue;

      const s = 0.65 + rng() * 1.9;
      dummy.position.set(x, y + s * 0.28, z);
      dummy.rotation.set(rng() * 1.2, rng() * Math.PI * 2, rng() * 1.2);
      dummy.scale.set(s * (0.9 + rng() * 0.4), s * (0.65 + rng() * 0.35), s * (0.9 + rng() * 0.4));
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());

      if (s > 1.0) {
        this.staticColliders.push({
          type: "sphere",
          radius: s * 0.78,
          position: dummy.position.clone(),
        });
      }
    }

    const rockMesh = new THREE.InstancedMesh(baseRock, rockMat, rockMatrices.length);
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    rockMatrices.forEach((m, i) => rockMesh.setMatrixAt(i, m));
    rockMesh.instanceMatrix.needsUpdate = true;
    this.group.add(rockMesh);
  }

  private buildWoodenBridge(woodMat: THREE.Material, barkMat: THREE.Material): void {
    const bridge = new THREE.Group();
    const deckY = WATER_LEVEL + 1.55;
    bridge.position.set(BRIDGE_POS.x, deckY, BRIDGE_POS.z);
    bridge.rotation.y = BRIDGE_POS.rotationY;

    const length = 22;
    const width = 3.8;
    const plankCount = 28;
    const plankGeo = new THREE.BoxGeometry(width, 0.16, length / plankCount - 0.08);

    for (let i = 0; i < plankCount; i++) {
      const z = -length / 2 + (i + 0.5) * (length / plankCount);
      // Slight arched bridge camber
      const arch = Math.cos((z / (length / 2)) * (Math.PI * 0.45)) * 0.55;
      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(0, arch, z);
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridge.add(plank);
    }

    // Side beams & handrails
    const railGeo = new THREE.BoxGeometry(0.16, 0.14, length);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, woodMat);
      rail.position.set(side * (width * 0.46), 1.15, 0);
      rail.castShadow = true;
      bridge.add(rail);

      const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8);
      for (let p = -2; p <= 2; p++) {
        const post = new THREE.Mesh(postGeo, barkMat);
        post.position.set(side * (width * 0.46), -0.45, p * 5.0);
        post.castShadow = true;
        post.receiveShadow = true;
        bridge.add(post);
      }
    }

    this.group.add(bridge);

    // Physics collider for walkable bridge deck + approach ramps
    this.staticColliders.push({
      type: "box",
      hx: width * 0.5,
      hy: 0.25,
      hz: length * 0.52,
      position: new THREE.Vector3(BRIDGE_POS.x, deckY + 0.12, BRIDGE_POS.z),
      rotationY: BRIDGE_POS.rotationY,
    });
  }

  /**
   * Damages/chops a tree instance. Returns wood gained and whether it was felled.
   */
  public damageTree(
    kind: "oak" | "pine",
    index: number
  ): { felled: boolean; woodGained: number } {
    const hpArr = kind === "oak" ? this.oakHp : this.pineHp;
    if (index < 0 || index >= hpArr.length || hpArr[index] <= 0) {
      return { felled: false, woodGained: 0 };
    }
    hpArr[index] -= 1;
    if (hpArr[index] <= 0) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const trunk = kind === "oak" ? this.oakTrunkMesh : this.pineTrunkMesh;
      const foliage = kind === "oak" ? this.oakFoliageMesh : this.pineFoliageMesh;
      if (trunk) {
        trunk.setMatrixAt(index, zero);
        trunk.instanceMatrix.needsUpdate = true;
      }
      if (foliage) {
        foliage.setMatrixAt(index, zero);
        foliage.instanceMatrix.needsUpdate = true;
      }
      return { felled: true, woodGained: 14 };
    }
    return { felled: false, woodGained: 4 };
  }

  public update(elapsed: number, sunDir: THREE.Vector3, sunColor: THREE.Color): void {
    this.leafUniforms.uTime.value = elapsed;
    this.leafUniforms.uSunDir.value.copy(sunDir);
    this.leafUniforms.uSunColor.value.copy(sunColor);
  }
}
