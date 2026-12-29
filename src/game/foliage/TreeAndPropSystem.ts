import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32 } from "../terrain/noise";
import {
  BRIDGE_POS,
  getForestDensity,
  getJungleFactor,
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

  public oakTrunkMesh: THREE.InstancedMesh | null = null;
  public oakFoliageMesh: THREE.InstancedMesh | null = null;
  public pineTrunkMesh: THREE.InstancedMesh | null = null;
  public pineFoliageMesh: THREE.InstancedMesh | null = null;
  public bushMesh: THREE.InstancedMesh | null = null;
  private oakHp: number[] = [];
  private pineHp: number[] = [];

  private leafUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uFocusPos: { value: new THREE.Vector3() },
  };

  constructor(scene: THREE.Scene, textures: GameTextures) {
    scene.add(this.group);

    const leafMat = this.createFoliageMaterial(textures.leafCluster, 0.34);
    const pineMat = this.createFoliageMaterial(textures.pineBranch, 0.28);
    const leafDepthMat = this.createFoliageDepthMaterial(textures.leafCluster, 0.38);
    const pineDepthMat = this.createFoliageDepthMaterial(textures.pineBranch, 0.32);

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
          float sway = sin(uTime * 1.35 + leafWp.x * 0.22 + leafWp.z * 0.19) * 0.11;
          float flutter = cos(uTime * 3.1 + leafWp.x * 1.6 + leafWp.y * 1.8) * 0.032;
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
          "#include <normal_fragment_begin>",
          /* glsl */ `
          #include <normal_fragment_begin>
          // Softly bias foliage normals upward so crossed cards blend seamlessly like a solid plush crown
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.58));
          `
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `
          #include <lights_fragment_end>
          // Soft natural leaf subsurface translucency when backlit by the sun
          vec3 viewDirW = normalize(cameraPosition - vLeafWorldPos);
          float backLit = pow(max(dot(-viewDirW, normalize(uSunDir)), 0.0), 2.5);
          reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * (0.34 * backLit);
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
      shader.uniforms.uFocusPos = this.leafUniforms.uFocusPos;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform vec3 uFocusPos;
          `
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 instCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            if (length(instCenter.xz - uFocusPos.xz) > 68.0) {
              transformed = vec3(0.0);
            } else {
              vec4 leafWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
              float sway = sin(uTime * 1.45 + leafWp.x * 0.25 + leafWp.z * 0.22) * 0.14;
              float heightFactor = smoothstep(1.5, 8.0, leafWp.y);
              transformed.x += sway * heightFactor;
              transformed.z += sway * 0.65 * heightFactor;
            }
          #else
            vec4 leafWp = modelMatrix * vec4(transformed, 1.0);
            float sway = sin(uTime * 1.45 + leafWp.x * 0.25 + leafWp.z * 0.22) * 0.14;
            float heightFactor = smoothstep(1.5, 8.0, leafWp.y);
            transformed.x += sway * heightFactor;
            transformed.z += sway * 0.65 * heightFactor;
          #endif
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

    // 7 primary spreading limbs + secondary upper forks for a dense, rounded oak silhouette
    const limbCount = 7;
    for (let i = 0; i < limbCount; i++) {
      const ang = (i / limbCount) * Math.PI * 2 + rng() * 0.35;
      const tilt = 0.52 + rng() * 0.34;
      const len = 2.65 + rng() * 1.15;
      const startFrac = 0.52 + rng() * 0.30;
      const startY = trunkH * startFrac;
      const startX = Math.sin(startFrac * Math.PI) * 0.14;
      const startZ = Math.sin(startFrac * Math.PI * 1.1) * 0.08;

      const limbDir = new THREE.Vector3(
        Math.sin(tilt) * Math.cos(ang),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(ang)
      ).normalize();

      const limb = new THREE.CylinderGeometry(0.075, 0.21, len, 7, 2);
      limb.translate(0, len * 0.5, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(up, limbDir);
      limb.applyQuaternion(q);
      limb.translate(startX, startY, startZ);
      barkParts.push(limb);

      // Mid-limb & exact tip positions along limbDir
      const midX = startX + limbDir.x * (len * 0.58);
      const midY = startY + limbDir.y * (len * 0.58);
      const midZ = startZ + limbDir.z * (len * 0.58);

      const tipX = startX + limbDir.x * len;
      const tipY = startY + limbDir.y * len;
      const tipZ = startZ + limbDir.z * len;

      // Secondary side fork near upper limb
      if (i % 2 === 0) {
        const subLen = 1.45 + rng() * 0.45;
        const subAng = ang + (rng() > 0.5 ? 0.65 : -0.65);
        const subDir = new THREE.Vector3(
          Math.sin(0.65) * Math.cos(subAng),
          Math.cos(0.65),
          Math.sin(0.65) * Math.sin(subAng)
        ).normalize();
        const subLimb = new THREE.CylinderGeometry(0.04, 0.09, subLen, 5, 1);
        subLimb.translate(0, subLen * 0.5, 0);
        subLimb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, subDir));
        subLimb.translate(midX, midY, midZ);
        barkParts.push(subLimb);

        for (let s = 0; s < 2; s++) {
          const cardSize = 2.95 + rng() * 1.05;
          const card = new THREE.PlaneGeometry(cardSize, cardSize);
          card.rotateX((rng() - 0.5) * 1.1);
          card.rotateY(rng() * Math.PI * 2);
          card.rotateZ((rng() - 0.5) * 0.6);
          card.translate(
            midX + subDir.x * subLen + (rng() - 0.5) * 1.15,
            midY + subDir.y * subLen + (rng() - 0.25) * 0.95,
            midZ + subDir.z * subLen + (rng() - 0.5) * 1.15
          );
          leafParts.push(card);
        }
      }

      // Inner bridging foliage cards along the mid-limb to prevent hollow gaps
      for (let m = 0; m < 2; m++) {
        const cardSize = 2.9 + rng() * 0.95;
        const card = new THREE.PlaneGeometry(cardSize, cardSize);
        card.rotateX((rng() - 0.5) * 1.15);
        card.rotateY(rng() * Math.PI * 2);
        card.translate(
          midX + (rng() - 0.5) * 1.25,
          midY + (rng() - 0.2) * 0.95,
          midZ + (rng() - 0.5) * 1.25
        );
        leafParts.push(card);
      }

      // 8 larger overlapping foliage cards clustered around exact limb tip (full silhouette, low overdraw)
      for (let c = 0; c < 8; c++) {
        const cardSize = 2.95 + rng() * 1.2;
        const card = new THREE.PlaneGeometry(cardSize, cardSize);
        card.rotateX((rng() - 0.5) * 1.2);
        card.rotateY(rng() * Math.PI * 2);
        card.rotateZ((rng() - 0.5) * 0.7);
        card.translate(
          tipX + (rng() - 0.5) * 1.9,
          tipY + (rng() - 0.28) * 1.4,
          tipZ + (rng() - 0.5) * 1.9
        );
        leafParts.push(card);
      }
    }

    // Lush crown apex dome (14 wide overlapping cards)
    for (let c = 0; c < 14; c++) {
      const cardSize = 3.1 + rng() * 1.25;
      const card = new THREE.PlaneGeometry(cardSize, cardSize);
      card.rotateX((rng() - 0.5) * 1.1);
      card.rotateY(rng() * Math.PI * 2);
      card.rotateZ((rng() - 0.5) * 0.65);
      card.translate(
        (rng() - 0.5) * 2.55,
        trunkH + 0.6 + rng() * 2.1,
        (rng() - 0.5) * 2.55
      );
      leafParts.push(card);
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(leafParts, false),
    };
  }

  /**
   * Builds a tall Alpine/Mountain Pine prototype with 9 dense tiered radiating bough layers.
   */
  private buildPinePrototype(seed: number): {
    trunk: THREE.BufferGeometry;
    foliage: THREE.BufferGeometry;
  } {
    const rng = mulberry32(seed);
    const barkParts: THREE.BufferGeometry[] = [];
    const needleParts: THREE.BufferGeometry[] = [];

    const height = 10.8;
    const trunk = new THREE.CylinderGeometry(0.10, 0.43, height, 8, 3);
    trunk.translate(0, height * 0.5, 0);
    barkParts.push(trunk);

    const tiers = 8;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1); // 0 bottom, 1 top
      const y = 2.15 + frac * (height - 2.3);
      const radius = (1 - frac * 0.76) * 3.4;
      const cardsInTier = t < 4 ? 6 : 4;

      for (let k = 0; k < cardsInTier; k++) {
        const ang = (k / cardsInTier) * Math.PI * 2 + t * 0.52 + rng() * 0.25;
        const cardW = radius * 1.48;
        const cardH = radius * 1.24;

        // Primary outward sloping bough card
        const card = new THREE.PlaneGeometry(cardW, cardH);
        card.translate(0, cardH * 0.44, 0);
        card.rotateX(Math.PI * 0.37 + rng() * 0.14);
        card.rotateY(ang);
        card.translate(0, y, 0);
        needleParts.push(card);

        // Occasional lower cross-bough card for 3D fullness without excess overdraw
        if (t < 4 && k % 3 === 0) {
          const vCard = new THREE.PlaneGeometry(cardW * 0.85, cardH * 0.75);
          vCard.translate(0, cardH * 0.36, 0);
          vCard.rotateZ((rng() - 0.5) * 0.4);
          vCard.rotateX(Math.PI * 0.27 + rng() * 0.12);
          vCard.rotateY(ang + 0.32);
          vCard.translate(0, y + 0.15, 0);
          needleParts.push(vCard);
        }
      }
    }

    // Crisp crown spire needle cluster
    for (let a = 0; a < 3; a++) {
      const spire = new THREE.PlaneGeometry(1.25, 1.85);
      spire.rotateX((rng() - 0.5) * 0.32);
      spire.rotateY((a / 3) * Math.PI * 2);
      spire.translate(0, height + 0.2, 0);
      needleParts.push(spire);
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(needleParts, false),
    };
  }

  /**
   * Builds a tall graceful curved Jungle Palm prototype with arched radiating fronds.
   */
  private buildPalmPrototype(seed: number): {
    trunk: THREE.BufferGeometry;
    foliage: THREE.BufferGeometry;
  } {
    const rng = mulberry32(seed);
    const barkParts: THREE.BufferGeometry[] = [];
    const frondParts: THREE.BufferGeometry[] = [];

    const height = 10.6;
    const curve = 1.65;
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const y0 = t0 * height;
      const y1 = t1 * height;
      const x0 = Math.pow(t0, 1.55) * curve;
      const x1 = Math.pow(t1, 1.55) * curve;
      const rTop = 0.22 - t1 * 0.08;
      const rBot = 0.24 - t0 * 0.08;
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.14;
      const seg = new THREE.CylinderGeometry(rTop, rBot, segLen, 7, 1);
      seg.rotateZ(-Math.atan2(x1 - x0, y1 - y0));
      seg.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
      barkParts.push(seg);
    }

    const crownX = curve;
    const crownY = height - 0.15;
    const frondCount = 9;
    for (let k = 0; k < frondCount; k++) {
      const ang = (k / frondCount) * Math.PI * 2 + rng() * 0.25;
      const fLen = 3.8 + rng() * 0.85;
      const fW = 1.45 + rng() * 0.35;
      const frond = new THREE.PlaneGeometry(fW, fLen, 1, 4);
      const fp = frond.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fp.count; i++) {
        const ly = fp.getY(i) + fLen * 0.5;
        const frac = ly / fLen;
        // Graceful palm arch up then drooping gracefully down
        const archY = Math.sin(frac * Math.PI * 0.82) * 1.15 - frac * frac * 1.35;
        fp.setXYZ(i, fp.getX(i) * (1 - frac * 0.35), archY, ly);
      }
      frond.computeVertexNormals();
      frond.rotateY(ang);
      frond.translate(crownX, crownY, 0);
      frondParts.push(frond);
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(frondParts, false),
    };
  }

  /**
   * Builds a giant flat-topped Tropical Jungle Canopy Tree prototype.
   */
  private buildCanopyPrototype(seed: number): {
    trunk: THREE.BufferGeometry;
    foliage: THREE.BufferGeometry;
  } {
    const rng = mulberry32(seed);
    const barkParts: THREE.BufferGeometry[] = [];
    const leafParts: THREE.BufferGeometry[] = [];

    const height = 11.4;
    const trunk = new THREE.CylinderGeometry(0.28, 0.72, height, 8, 3);
    trunk.translate(0, height * 0.5, 0);
    barkParts.push(trunk);

    const limbs = 5;
    for (let i = 0; i < limbs; i++) {
      const ang = (i / limbs) * Math.PI * 2 + rng() * 0.3;
      const len = 4.2 + rng() * 1.0;
      const limb = new THREE.CylinderGeometry(0.11, 0.25, len, 6, 1);
      limb.translate(0, len * 0.5, 0);
      limb.rotateZ(0.88);
      limb.rotateY(ang);
      limb.translate(0, height * 0.72, 0);
      barkParts.push(limb);

      const tx = Math.cos(-ang) * len * 0.76;
      const tz = Math.sin(-ang) * len * 0.76;
      const ty = height * 0.72 + len * 0.58;
      for (let c = 0; c < 6; c++) {
        const s = 3.4 + rng() * 1.3;
        const card = new THREE.PlaneGeometry(s, s);
        card.rotateX(Math.PI * 0.42 + (rng() - 0.5) * 0.38);
        card.rotateY(rng() * Math.PI * 2);
        card.translate(
          tx + (rng() - 0.5) * 2.2,
          ty + (rng() - 0.3) * 0.9,
          tz + (rng() - 0.5) * 2.2
        );
        leafParts.push(card);
      }
    }

    // Wide umbrella top cap
    for (let c = 0; c < 10; c++) {
      const s = 3.9 + rng() * 1.4;
      const card = new THREE.PlaneGeometry(s, s);
      card.rotateX(Math.PI * 0.45 + (rng() - 0.5) * 0.25);
      card.rotateY(rng() * Math.PI * 2);
      card.translate((rng() - 0.5) * 4.2, height + 1.05 + rng() * 0.85, (rng() - 0.5) * 4.2);
      leafParts.push(card);
    }

    return {
      trunk: mergeGeometries(barkParts, false),
      foliage: mergeGeometries(leafParts, false),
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
    const palmProto = this.buildPalmPrototype(703);
    const canopyProto = this.buildCanopyPrototype(804);

    const oakTransforms: THREE.Matrix4[] = [];
    const pineTransforms: THREE.Matrix4[] = [];
    const palmTransforms: THREE.Matrix4[] = [];
    const canopyTransforms: THREE.Matrix4[] = [];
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
        const jungle = getJungleFactor(x, z);
        const nearLagoonShore = y < WATER_LEVEL + 3.2 && x > 18 && z > -15 && z < 72;

        let species: "oak" | "pine" | "palm" | "canopy";
        if (jungle > 0.35 || (nearLagoonShore && rng() < 0.35)) {
          species = rng() < 0.52 ? "palm" : "canopy";
        } else if (y > 13.5 ? rng() < 0.78 : rng() < 0.35) {
          species = "pine";
        } else {
          species = "oak";
        }
        const scale =
          species === "canopy"
            ? 0.92 + rng() * 0.45
            : species === "palm"
            ? 0.88 + rng() * 0.48
            : species === "pine"
            ? 0.85 + rng() * 0.55
            : 0.82 + rng() * 0.48;

        dummy.position.set(x, y - 0.25, z);
        dummy.rotation.set(
          (rng() - 0.5) * 0.025,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.025
        );
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();

        let treeRef: { kind: "oak" | "pine"; index: number } | undefined;
        if (species === "pine") {
          treeRef = { kind: "pine", index: pineTransforms.length };
          pineTransforms.push(dummy.matrix.clone());
          this.pineHp.push(2);
        } else if (species === "oak") {
          treeRef = { kind: "oak", index: oakTransforms.length };
          oakTransforms.push(dummy.matrix.clone());
          this.oakHp.push(2);
        } else if (species === "palm") {
          palmTransforms.push(dummy.matrix.clone());
        } else {
          canopyTransforms.push(dummy.matrix.clone());
        }

        // Physics trunk collider linked to tree instance for interactive chopping
        this.staticColliders.push({
          type: "cylinder",
          halfHeight: 3.5 * scale,
          radius: (species === "pine" ? 0.42 : species === "palm" ? 0.32 : species === "canopy" ? 0.65 : 0.5) * scale,
          position: new THREE.Vector3(x, y + 3.5 * scale - 0.15, z),
          treeRef,
        });

        // Undergrowth shrubs near some trees (fewer, larger, no shadow casting)
        if (rng() < 0.34) {
          const bx = x + (rng() - 0.5) * 4.5;
          const bz = z + (rng() - 0.5) * 4.5;
          const by = getTerrainHeight(bx, bz);
          if (by > WATER_LEVEL + 0.6) {
            dummy.position.set(bx, by + 0.45, bz);
            dummy.rotation.set(0, rng() * Math.PI * 2, 0);
            dummy.scale.setScalar(0.8 + rng() * 0.65);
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
      depthMat?: THREE.Material,
      tintFoliage = false,
      castShadow = true
    ): THREE.InstancedMesh | null => {
      if (matrices.length === 0) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (depthMat && castShadow) mesh.customDepthMaterial = depthMat;
      const tint = new THREE.Color();
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        if (tintFoliage) {
          // Subtle warm-olive to deep-emerald natural variation per tree
          const hShift = ((i * 37) % 100) / 100;
          tint.setRGB(
            0.84 + hShift * 0.22,
            0.90 + ((i * 53) % 100) / 100 * 0.18,
            0.76 + ((i * 19) % 100) / 100 * 0.20
          );
          mesh.setColorAt(i, tint);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
      return mesh;
    };

    this.oakTrunkMesh = addInstanced(oakProto.trunk, barkMat, oakTransforms);
    this.oakFoliageMesh = addInstanced(oakProto.foliage, leafMat, oakTransforms, leafDepthMat, true);
    this.pineTrunkMesh = addInstanced(pineProto.trunk, barkMat, pineTransforms);
    this.pineFoliageMesh = addInstanced(pineProto.foliage, pineMat, pineTransforms, pineDepthMat, true);
    addInstanced(palmProto.trunk, barkMat, palmTransforms);
    addInstanced(palmProto.foliage, pineMat, palmTransforms, pineDepthMat, true);
    addInstanced(canopyProto.trunk, barkMat, canopyTransforms);
    addInstanced(canopyProto.foliage, leafMat, canopyTransforms, leafDepthMat, true);

    // Shrubs using optimized 3-card crossed leaf clusters (no shadow pass, hidden in water reflection)
    const bushGeoA = new THREE.PlaneGeometry(2.15, 1.75);
    const bushGeoB = bushGeoA.clone().rotateY(Math.PI / 2);
    const bushGeoC = bushGeoA.clone().rotateY(Math.PI / 4).rotateX(0.25);
    const bushGeo = mergeGeometries([bushGeoA, bushGeoB, bushGeoC], false);
    this.bushMesh = addInstanced(bushGeo, leafMat, bushTransforms, undefined, true, false);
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

  public update(
    elapsed: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    focusPos?: THREE.Vector3
  ): void {
    this.leafUniforms.uTime.value = elapsed;
    this.leafUniforms.uSunDir.value.copy(sunDir);
    this.leafUniforms.uSunColor.value.copy(sunColor);
    if (focusPos) this.leafUniforms.uFocusPos.value.copy(focusPos);
  }
}
