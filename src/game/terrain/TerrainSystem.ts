import * as THREE from "three";
import { GameTextures } from "../textures/loadTextures";
import {
  getBiomeWeights,
  getTerrainHeight,
  getTerrainNormal,
  getTrailFactor,
  HALF_WORLD,
  TERRAIN_SEGMENTS,
  WATER_LEVEL,
  WATERFALL_POS,
  WORLD_SIZE,
} from "./worldData";

export class TerrainSystem {
  public mesh: THREE.Mesh;
  public heightGrid: Float32Array;
  public terrainDataTexture: THREE.DataTexture;
  public readonly segments = TERRAIN_SEGMENTS;
  public readonly worldSize = WORLD_SIZE;

  constructor(textures: GameTextures) {
    const segs = this.segments;
    const vertsPerSide = segs + 1;
    const geo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;
    const splatArray = new Float32Array(posAttr.count * 3);
    const wetnessArray = new Float32Array(posAttr.count);

    // Heightfield buffer for Rapier3D: column-major [col * vertsPerSide + row]
    // where row maps X from -HALF_WORLD..+HALF_WORLD, col maps Z from -HALF_WORLD..+HALF_WORLD.
    this.heightGrid = new Float32Array(vertsPerSide * vertsPerSide);

    for (let iz = 0; iz < vertsPerSide; iz++) {
      for (let ix = 0; ix < vertsPerSide; ix++) {
        // PlaneGeometry rotated -PI/2 around X:
        // vertex index = iz * vertsPerSide + ix
        // x goes -HALF_WORLD -> +HALF_WORLD, z goes -HALF_WORLD -> +HALF_WORLD
        const idx = iz * vertsPerSide + ix;
        const x = posAttr.getX(idx);
        const z = posAttr.getZ(idx);

        const h = getTerrainHeight(x, z);
        posAttr.setY(idx, h);

        // Rapier heightfield is indexed as heights[col * (nrows + 1) + row] -> X is row, Z is col
        this.heightGrid[ix * vertsPerSide + iz] = h;

        const [nx, ny, nz] = getTerrainNormal(x, z);
        normAttr.setXYZ(idx, nx, ny, nz);

        const w = getBiomeWeights(x, z, h, ny);
        splatArray[idx * 3 + 0] = w.grass;
        splatArray[idx * 3 + 1] = w.rock;
        splatArray[idx * 3 + 2] = w.soil;

        // Wetness near lagoon/river shoreline and waterfall splash zone
        const shoreWet = 1 - THREE.MathUtils.smoothstep(h, WATER_LEVEL - 0.3, WATER_LEVEL + 1.35);
        const distWaterfall = Math.hypot(x - WATERFALL_POS.x, z - WATERFALL_POS.z);
        const cascadeSpray =
          (1 - THREE.MathUtils.smoothstep(distWaterfall, 6, 22)) *
          THREE.MathUtils.smoothstep(h, 1.5, 27);
        wetnessArray[idx] = Math.min(1, Math.max(shoreWet, cascadeSpray * 0.9));
      }
    }

    geo.setAttribute("aSplat", new THREE.BufferAttribute(splatArray, 3));
    geo.setAttribute("aWetness", new THREE.BufferAttribute(wetnessArray, 1));
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassMap = { value: textures.meadowGrass };
      shader.uniforms.uGrassNormal = { value: textures.meadowGrassNormal };
      shader.uniforms.uRockMap = { value: textures.cliffRock };
      shader.uniforms.uRockNormal = { value: textures.cliffRockNormal };
      shader.uniforms.uSoilMap = { value: textures.forestSoil };
      shader.uniforms.uSoilNormal = { value: textures.forestSoilNormal };

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          attribute vec3 aSplat;
          attribute float aWetness;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying vec3 vSplat;
          varying float vWetness;
          `
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          vec4 terrainWp = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWp.xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          vSplat = aSplat;
          vWetness = aWetness;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          uniform sampler2D uGrassMap;
          uniform sampler2D uGrassNormal;
          uniform sampler2D uRockMap;
          uniform sampler2D uRockNormal;
          uniform sampler2D uSoilMap;
          uniform sampler2D uSoilNormal;

          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying vec3 vSplat;
          varying float vWetness;

          // Triplanar sampling so steep cliff faces have crisp horizontal/vertical rock strata
          vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wn, float scale) {
            vec3 blend = abs(wn);
            blend = pow(blend, vec3(4.0));
            blend /= max(blend.x + blend.y + blend.z, 0.0001);
            vec3 cx = texture2D(tex, wp.zy * scale).rgb;
            vec3 cy = texture2D(tex, wp.xz * scale).rgb;
            vec3 cz = texture2D(tex, wp.xy * scale).rgb;
            return cx * blend.x + cy * blend.y + cz * blend.z;
          }
          `
        )
        .replace(
          "#include <map_fragment>",
          /* glsl */ `
          vec3 splatW = normalize(vSplat + vec3(0.0001));
          splatW /= (splatW.x + splatW.y + splatW.z);

          vec2 uvGrass = vTerrainWorldPos.xz * 0.14;
          vec3 grassCol = vec3(0.0);
          if (splatW.x > 0.015) {
            grassCol = mix(
              texture2D(uGrassMap, uvGrass).rgb,
              texture2D(uGrassMap, vTerrainWorldPos.xz * 0.037).rgb,
              0.35
            );
          }
          vec3 rockCol = splatW.y > 0.015
            ? sampleTriplanar(uRockMap, vTerrainWorldPos, vTerrainWorldNormal, 0.075)
            : vec3(0.0);
          vec3 soilCol = splatW.z > 0.015
            ? texture2D(uSoilMap, vTerrainWorldPos.xz * 0.16).rgb
            : vec3(0.0);

          vec3 albedo = grassCol * splatW.x + rockCol * splatW.y + soilCol * splatW.z;

          // Subtle macro hue variation across plains so large fields feel organic
          float macroVar = sin(vTerrainWorldPos.x * 0.035) * cos(vTerrainWorldPos.z * 0.032);
          albedo *= mix(0.92, 1.08, macroVar * 0.5 + 0.5);

          // Wet shore & waterfall spray darkening
          albedo *= mix(1.0, 0.56, vWetness * 0.85);

          diffuseColor.rgb *= albedo;
          `
        )
        .replace(
          "#include <roughnessmap_fragment>",
          /* glsl */ `
          float roughnessFactor = roughness;
          vec3 rw = vSplat / max(vSplat.x + vSplat.y + vSplat.z, 0.001);
          float biomeRough = rw.x * 0.92 + rw.y * 0.78 + rw.z * 0.86;
          // Wet stones & wet shoreline catch realistic sun reflections
          roughnessFactor = mix(biomeRough, 0.18, vWetness * 0.88);
          `
        )
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `
          float camDistT = length(cameraPosition - vTerrainWorldPos);
          if (camDistT < 135.0) {
            vec3 nw = vSplat / max(vSplat.x + vSplat.y + vSplat.z, 0.001);
            vec3 nGrass = nw.x > 0.02 ? texture2D(uGrassNormal, vTerrainWorldPos.xz * 0.14).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
            vec3 nRock = nw.y > 0.02 ? sampleTriplanar(uRockNormal, vTerrainWorldPos, vTerrainWorldNormal, 0.075) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
            vec3 nSoil = nw.z > 0.02 ? texture2D(uSoilNormal, vTerrainWorldPos.xz * 0.16).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
            vec3 blendedN = normalize(nGrass * nw.x + nRock * nw.y + nSoil * nw.z);
            float fadeN = 1.0 - smoothstep(95.0, 135.0, camDistT);
            normal = normalize(normal + vec3(blendedN.x, blendedN.y, 0.0) * (0.34 * fadeN));
          }
          `
        );
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false; // Terrain should never self-cast shadows (massive perf win + zero acne)

    // Shared 512x512 RGBA Float DataTexture (R: height, G: slopeY, B: grassWeight)
    const texSize = 512;
    const data = new Float32Array(texSize * texSize * 4);
    for (let j = 0; j < texSize; j++) {
      const z = (j / (texSize - 1) - 0.5) * WORLD_SIZE;
      for (let i = 0; i < texSize; i++) {
        const x = (i / (texSize - 1) - 0.5) * WORLD_SIZE;
        const h = getTerrainHeight(x, z);
        const [, ny] = getTerrainNormal(x, z);
        const w = getBiomeWeights(x, z, h, ny);

        const idx = (j * texSize + i) * 4;
        data[idx + 0] = h;
        data[idx + 1] = ny;
        data[idx + 2] = w.grass;
        data[idx + 3] = getTrailFactor(x, z); // Pack dirt road mask in alpha (zero extra GPU lookup!)
      }
    }

    const dataTex = new THREE.DataTexture(
      data,
      texSize,
      texSize,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    dataTex.magFilter = THREE.LinearFilter;
    dataTex.minFilter = THREE.LinearFilter;
    dataTex.wrapS = THREE.ClampToEdgeWrapping;
    dataTex.wrapT = THREE.ClampToEdgeWrapping;
    dataTex.needsUpdate = true;
    this.terrainDataTexture = dataTex;
  }
}
