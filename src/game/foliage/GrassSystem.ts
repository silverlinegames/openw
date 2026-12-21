import * as THREE from "three";
import { GRAPHICS_PRESETS, GraphicsQuality } from "../engine/graphicsQuality";
import { mulberry32 } from "../terrain/noise";
import {
  HALF_WORLD,
  WATER_LEVEL,
  WORLD_SIZE,
} from "../terrain/worldData";

const TILE_SIZE = 36;
const GRID_RADIUS = 1; // 3x3 tiles = 108m x 108m active grass zone around player
const BLADES_PER_TILE = 11200; // 9 * 11200 = 100,800 taller fine 3D blades around player

export interface BuildFootprint {
  x: number;
  z: number;
  rotY: number;
  hx: number;
  hz: number;
}

const MASK_RES = 512;

export class GrassSystem {
  private group = new THREE.Group();
  private tiles: {
    mesh: THREE.InstancedMesh;
    gx: number;
    gz: number;
  }[] = [];

  private buildMaskData = new Uint8Array(MASK_RES * MASK_RES);
  private buildMaskTexture: THREE.DataTexture;

  private uniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uTerrainData: { value: null as THREE.DataTexture | null },
    uBuildMask: { value: null as THREE.DataTexture | null },
    uWorldSize: { value: WORLD_SIZE },
    uWaterLevel: { value: WATER_LEVEL },
  };

  constructor(scene: THREE.Scene, terrainDataTexture: THREE.DataTexture) {
    scene.add(this.group);
    this.uniforms.uTerrainData.value = terrainDataTexture;

    this.buildMaskTexture = new THREE.DataTexture(
      this.buildMaskData,
      MASK_RES,
      MASK_RES,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    this.buildMaskTexture.magFilter = THREE.LinearFilter;
    this.buildMaskTexture.minFilter = THREE.LinearFilter;
    this.buildMaskTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.buildMaskTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.buildMaskTexture.needsUpdate = true;
    this.uniforms.uBuildMask.value = this.buildMaskTexture;

    // 2. Build a crisp 3-segment tapered 3D grass blade geometry (7 vertices, 5 triangles)
    const bladeGeo = this.createGrassBladeGeometry();

    // 3. PBR Grass Material with GPU toroidal world placement, wind waves, player bending & translucency
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.uniforms.uPlayerPos = this.uniforms.uPlayerPos;
      shader.uniforms.uSunDir = this.uniforms.uSunDir;
      shader.uniforms.uSunColor = this.uniforms.uSunColor;
      shader.uniforms.uTerrainData = this.uniforms.uTerrainData;
      shader.uniforms.uBuildMask = this.uniforms.uBuildMask;
      shader.uniforms.uWorldSize = this.uniforms.uWorldSize;
      shader.uniforms.uWaterLevel = this.uniforms.uWaterLevel;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform vec3 uPlayerPos;
          uniform sampler2D uTerrainData;
          uniform sampler2D uBuildMask;
          uniform float uWorldSize;
          uniform float uWaterLevel;

          attribute vec3 aBladeOffset; // (localX, localZ, seed)
          varying float vBladeH;
          varying float vTipGlow;
          varying vec3 vBladeTint;

          float hash12(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          `
        )
        .replace(
          "#include <beginnormal_vertex>",
          /* glsl */ `
          #include <beginnormal_vertex>
          // Smooth upward-biased normal so fine blades light softly without harsh polygon facets
          objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.65));
          `
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>

          // Compute exact world XZ of this blade instance inside the tile
          vec4 tileOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec2 bladeXZ = tileOrigin.xz + aBladeOffset.xy;

          // Sample terrain height, slope, and grass biome weight
          vec2 terrainUV = (bladeXZ / uWorldSize) + 0.5;
          vec4 tData = texture2D(uTerrainData, clamp(terrainUV, 0.001, 0.999));
          float groundY = tData.r;
          float slopeY = tData.g;
          float grassWeight = tData.b;

          // Deterministic per-world-blade hash for organic variation
          float hRand = hash12(floor(bladeXZ * 5.0));
          float hRand2 = hash12(floor(bladeXZ * 5.0) + 17.3);

          // Hide blades underwater, on steep rocky cliffs, outside grass biomes, or under buildings
          float buildMask = texture2D(uBuildMask, clamp(terrainUV, 0.001, 0.999)).r;
          float validBuild = 1.0 - smoothstep(0.05, 0.42, buildMask);
          float validHeight = smoothstep(uWaterLevel + 0.18, uWaterLevel + 0.85, groundY);
          float validSlope = smoothstep(0.79, 0.90, slopeY);
          float validBiome = smoothstep(0.24, 0.52, grassWeight);

          // Fade cleanly near outer grass radius (46m..54m from player)
          float distToPlayer = length(bladeXZ - uPlayerPos.xz);
          float distFade = 1.0 - smoothstep(42.0, 54.0, distToPlayer);

          float bladeScale = validHeight * validSlope * validBiome * validBuild * distFade;
          // Thin out slightly on sparse patches
          if (hRand > grassWeight * 1.15 + 0.12) bladeScale = 0.0;

          float tY = clamp(position.y / 1.08, 0.0, 1.0); // 0 at root, 1 at tip
          vBladeH = tY;

          float heightMult = mix(0.64, 1.28, hRand2) * bladeScale;
          float widthMult = mix(0.85, 1.25, hRand);

          // Rotate blade around Y by seed
          float yaw = aBladeOffset.z * 6.2831853;
          float cy = cos(yaw);
          float sy = sin(yaw);

          vec3 localP = vec3(
            position.x * widthMult,
            position.y * heightMult,
            position.z
          );

          // Natural graceful arch forward as taller blade rises
          float curve = tY * tY * (0.20 + hRand * 0.18) * heightMult;
          localP.z += curve;

          // Wind gust waves across the valley
          float gust1 = sin(bladeXZ.x * 0.18 + bladeXZ.y * 0.11 + uTime * 2.15);
          float gust2 = cos(bladeXZ.x * 0.07 - bladeXZ.y * 0.14 + uTime * 1.15);
          float flutter = sin(bladeXZ.x * 0.9 + uTime * 4.8 + yaw) * 0.035;
          float windPush = (gust1 * 0.14 + gust2 * 0.09 + 0.06 + flutter) * (tY * tY) * bladeScale;

          // Rotate local blade
          vec3 rotP = vec3(
            localP.x * cy - localP.z * sy,
            localP.y,
            localP.x * sy + localP.z * cy
          );

          rotP.x += windPush * 0.85;
          rotP.z += windPush * 0.48;
          rotP.y -= abs(windPush) * 0.18;

          // Interactive player foot grass bending!
          vec2 fromPlayer = bladeXZ - uPlayerPos.xz;
          float pDist = length(fromPlayer);
          float pushRadius = 1.65;
          if (pDist < pushRadius && bladeScale > 0.01) {
            float pushStrength = (1.0 - pDist / pushRadius);
            pushStrength = pushStrength * pushStrength * tY;
            vec2 pushDir = pDist > 0.001 ? fromPlayer / pDist : vec2(1.0, 0.0);
            rotP.x += pushDir.x * pushStrength * 0.85;
            rotP.z += pushDir.y * pushStrength * 0.85;
            rotP.y *= (1.0 - pushStrength * 0.45);
          }

          // Translate into tile-local space so tile modelMatrix puts it at worldPos
          transformed = vec3(aBladeOffset.x + rotP.x, groundY + rotP.y - 0.03, aBladeOffset.y + rotP.z);

          // Color tint variation (rich deep forest-meadow green to sunlit warm olive tips)
          vec3 baseGreen = mix(vec3(0.06, 0.16, 0.03), vec3(0.11, 0.24, 0.05), hRand);
          vec3 tipGreen = mix(vec3(0.22, 0.42, 0.09), vec3(0.36, 0.50, 0.12), hRand2);
          vBladeTint = mix(baseGreen, tipGreen, tY);
          vTipGlow = pow(tY, 1.8) * (0.5 + 0.5 * gust1);
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          varying float vBladeH;
          varying float vTipGlow;
          varying vec3 vBladeTint;
          `
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          #include <color_fragment>
          // Deeper ground ambient occlusion at root so tree & building shadows pop cleanly
          float rootAO = mix(0.22, 1.0, smoothstep(0.0, 0.65, vBladeH));
          diffuseColor.rgb *= vBladeTint * rootAO;
          `
        )
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `
          #include <lights_fragment_end>
          // Subtle sunlit blade translucency when looking toward the sun
          vec3 viewW = normalize(vViewPosition);
          float backLight = pow(max(dot(-viewW, normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0), 3.5);
          reflectedLight.directDiffuse += vBladeTint * uSunColor * (0.06 * vTipGlow + 0.11 * backLight * vBladeH);
          `
        );
    };

    // 4. Create 3x3 reusable tiles of instanced grass blades
    const rng = mulberry32(9911);
    const dummy = new THREE.Object3D();

    for (let tz = -GRID_RADIUS; tz <= GRID_RADIUS; tz++) {
      for (let tx = -GRID_RADIUS; tx <= GRID_RADIUS; tx++) {
        const instGeo = bladeGeo.clone();
        const offsets = new Float32Array(BLADES_PER_TILE * 3);

        for (let i = 0; i < BLADES_PER_TILE; i++) {
          offsets[i * 3 + 0] = rng() * TILE_SIZE;
          offsets[i * 3 + 1] = rng() * TILE_SIZE;
          offsets[i * 3 + 2] = rng();
        }

        instGeo.setAttribute(
          "aBladeOffset",
          new THREE.InstancedBufferAttribute(offsets, 3)
        );
        // Generous bounding sphere for frustum culling (covers 36x36m tile across all terrain heights)
        instGeo.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(TILE_SIZE * 0.5, 16, TILE_SIZE * 0.5),
          52
        );

        const mesh = new THREE.InstancedMesh(instGeo, mat, BLADES_PER_TILE);
        mesh.receiveShadow = true;
        mesh.castShadow = false; // Grass receives crisp shadows from trees/cliffs/player without self-shadow aliasing
        mesh.frustumCulled = true;

        // Identity instance matrices (placement handled in vertex shader via aBladeOffset)
        for (let i = 0; i < BLADES_PER_TILE; i++) {
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;

        this.group.add(mesh);
        this.tiles.push({ mesh, gx: tx, gz: tz });
      }
    }

    void HALF_WORLD;
  }

  public setQuality(quality: GraphicsQuality): void {
    const preset = GRAPHICS_PRESETS[quality];
    const targetCount = Math.max(1, Math.round(BLADES_PER_TILE * preset.grassDensity));
    for (const tile of this.tiles) {
      tile.mesh.count = targetCount;
      tile.mesh.receiveShadow = preset.grassReceiveShadow;
    }
  }

  private createGrassBladeGeometry(): THREE.BufferGeometry {
    // Tapered 4-segment taller blade of height ~1.08m, base width ~0.048m
    const positions = new Float32Array([
      -0.024, 0.0, 0.0,
      0.024, 0.0, 0.0,
      -0.020, 0.28, 0.0,
      0.020, 0.28, 0.0,
      -0.015, 0.56, 0.0,
      0.015, 0.56, 0.0,
      -0.008, 0.84, 0.0,
      0.008, 0.84, 0.0,
      0.0, 1.08, 0.0,
    ]);
    const normals = new Float32Array([
      0, 0.25, 1,
      0, 0.25, 1,
      0, 0.32, 1,
      0, 0.32, 1,
      0, 0.42, 1,
      0, 0.42, 1,
      0, 0.55, 1,
      0, 0.55, 1,
      0, 0.72, 1,
    ]);
    const indices = [
      0, 1, 2, 1, 3, 2,
      2, 3, 4, 3, 5, 4,
      4, 5, 6, 5, 7, 6,
      6, 7, 8,
    ];

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geo.setIndex(indices);
    return geo;
  }

  /**
   * Rasterizes all player-built structures into the 512x512 GPU build mask
   * so 3D grass never pokes through floors, walls, ramps, or foundations.
   */
  public syncBuildMask(footprints: BuildFootprint[]): void {
    this.buildMaskData.fill(0);
    const texelSize = WORLD_SIZE / MASK_RES;
    const margin = 0.65;

    for (const fp of footprints) {
      const hx = fp.hx + margin;
      const hz = fp.hz + margin;
      const cosA = Math.cos(-fp.rotY);
      const sinA = Math.sin(-fp.rotY);
      const boundR = Math.hypot(hx, hz) + texelSize;

      const minI = Math.max(0, Math.floor(((fp.x - boundR) / WORLD_SIZE + 0.5) * MASK_RES));
      const maxI = Math.min(MASK_RES - 1, Math.ceil(((fp.x + boundR) / WORLD_SIZE + 0.5) * MASK_RES));
      const minJ = Math.max(0, Math.floor(((fp.z - boundR) / WORLD_SIZE + 0.5) * MASK_RES));
      const maxJ = Math.min(MASK_RES - 1, Math.ceil(((fp.z + boundR) / WORLD_SIZE + 0.5) * MASK_RES));

      for (let j = minJ; j <= maxJ; j++) {
        const wz = (j / (MASK_RES - 1) - 0.5) * WORLD_SIZE - fp.z;
        for (let i = minI; i <= maxI; i++) {
          const wx = (i / (MASK_RES - 1) - 0.5) * WORLD_SIZE - fp.x;
          const lx = wx * cosA - wz * sinA;
          const lz = wx * sinA + wz * cosA;
          if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) {
            this.buildMaskData[j * MASK_RES + i] = 255;
          }
        }
      }
    }

    this.buildMaskTexture.needsUpdate = true;
  }

  public update(
    elapsed: number,
    playerPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color
  ): void {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uPlayerPos.value.copy(playerPos);
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uSunColor.value.copy(sunColor);

    const centerCellX = Math.floor(playerPos.x / TILE_SIZE);
    const centerCellZ = Math.floor(playerPos.z / TILE_SIZE);

    let idx = 0;
    for (let dz = -GRID_RADIUS; dz <= GRID_RADIUS; dz++) {
      for (let dx = -GRID_RADIUS; dx <= GRID_RADIUS; dx++) {
        const tile = this.tiles[idx++];
        const nx = centerCellX + dx;
        const nz = centerCellZ + dz;
        if (tile.gx !== nx || tile.gz !== nz) {
          tile.gx = nx;
          tile.gz = nz;
          tile.mesh.position.set(nx * TILE_SIZE, 0, nz * TILE_SIZE);
          tile.mesh.updateMatrixWorld();
        }
      }
    }
  }
}
