import * as THREE from "three";
import { Water } from "three/examples/jsm/objects/Water.js";
import { GameTextures } from "../textures/loadTextures";
import {
  LAGOON_CENTER,
  UPPER_WATER_LEVEL,
  WATER_LEVEL,
  WATERFALL_POS,
  WORLD_SIZE,
} from "../terrain/worldData";

export class WaterSystem {
  public mainWater: Water;
  public upperRiverWater: Water;
  public waterfallGroup: THREE.Group;

  private waterfallUniforms: {
    uTime: { value: number };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
  };
  private splashRingMat: THREE.ShaderMaterial;
  private mistPoints: THREE.Points;
  private mistPositions: Float32Array;
  private mistVelocities: Float32Array;
  private mistAges: Float32Array;
  private readonly mistCount = 260;

  constructor(
    scene: THREE.Scene,
    textures: GameTextures,
    sunDirection: THREE.Vector3,
    terrainDataTexture: THREE.DataTexture
  ) {
    // 1. Main Lagoon + Eastern Lake + Outflow River Pure Crystal Azure Water Surface
    const waterGeo = new THREE.PlaneGeometry(740, 740);
    this.mainWater = new Water(waterGeo, {
      textureWidth: 1024,
      textureHeight: 1024,
      waterNormals: textures.waterNormal,
      sunDirection: sunDirection.clone(),
      sunColor: 0xfff5e4,
      waterColor: 0x0b6fa4,
      distortionScale: 1.05,
      fog: true,
    });
    this.mainWater.rotation.x = -Math.PI / 2;
    this.mainWater.position.set(55, WATER_LEVEL, 85);
    this.mainWater.material.uniforms["size"].value = 1.85;
    this.enhanceCrystalWater(this.mainWater, terrainDataTexture);
    scene.add(this.mainWater);

    // 2. Upper Highland River feeding the waterfall lip
    const upperGeo = new THREE.PlaneGeometry(70, 260);
    this.upperRiverWater = new Water(upperGeo, {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: textures.waterNormal,
      sunDirection: sunDirection.clone(),
      sunColor: 0xfff5e4,
      waterColor: 0x0d78ad,
      distortionScale: 0.9,
      fog: true,
    });
    this.upperRiverWater.rotation.x = -Math.PI / 2;
    this.upperRiverWater.position.set(0, UPPER_WATER_LEVEL - 0.45, -195);
    this.upperRiverWater.material.uniforms["size"].value = 2.4;
    this.enhanceCrystalWater(this.upperRiverWater, terrainDataTexture);
    scene.add(this.upperRiverWater);

    // 3. Multi-layered Waterfall Cascade + Plunge Foam + Mist Particles
    this.waterfallGroup = new THREE.Group();
    scene.add(this.waterfallGroup);

    this.waterfallUniforms = {
      uTime: { value: 0 },
      uSunColor: { value: new THREE.Color(0xfff4e0) },
      uSkyColor: { value: new THREE.Color(0x8ec8ff) },
    };

    const fallHeight = WATERFALL_POS.topY - WATERFALL_POS.bottomY + 1.2;
    const fallGeo = new THREE.PlaneGeometry(WATERFALL_POS.width, fallHeight, 24, 36);
    const pos = fallGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      // t = 0 at top lip, 1 at bottom plunge
      const t = 1 - (ly + fallHeight / 2) / fallHeight;
      // Parabolic ballistic water arc forward (+Z) as water pours over the cliff edge
      const arcZ = Math.pow(t, 0.72) * 5.2 + Math.sin(lx * 0.55) * 0.45;
      // Slight widening near plunge pool
      const spreadX = lx * (1 + t * 0.24);
      pos.setX(i, spreadX);
      pos.setZ(i, arcZ);
    }
    fallGeo.computeVertexNormals();

    const waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.waterfallUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return s;
        }

        void main() {
          // Accelerated falling UV flow
          float fallT = 1.0 - vUv.y;
          vec2 flowUv1 = vec2(vUv.x * 7.5, vUv.y * 5.0 + uTime * 2.55);
          vec2 flowUv2 = vec2(vUv.x * 13.0 + 1.3, vUv.y * 8.5 + uTime * 3.85);

          float n1 = fbm(flowUv1);
          float n2 = fbm(flowUv2);
          float streak = smoothstep(0.32, 0.78, n1 * 0.6 + n2 * 0.4);

          // Extra aeration foam at top lip and bottom plunge
          float lipFoam = smoothstep(0.18, 0.0, fallT) * 0.45;
          float plungeFoam = smoothstep(0.68, 1.0, fallT) * 0.65;
          float foam = clamp(streak + lipFoam + plungeFoam, 0.0, 1.0);

          // Soft side feathering
          float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float edgeY = smoothstep(0.0, 0.06, fallT) * smoothstep(1.0, 0.92, fallT);

          vec3 waterTint = mix(uSkyColor * 0.65, vec3(0.18, 0.45, 0.52), 0.55);
          vec3 foamCol = mix(vec3(0.84, 0.93, 0.97), uSunColor, 0.25);
          vec3 col = mix(waterTint, foamCol, foam);

          float alpha = edgeX * edgeY * mix(0.42, 0.94, foam);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const fallMesh = new THREE.Mesh(fallGeo, waterfallMat);
    fallMesh.position.set(
      WATERFALL_POS.x,
      WATERFALL_POS.bottomY + fallHeight / 2 - 0.5,
      WATERFALL_POS.z
    );
    this.waterfallGroup.add(fallMesh);

    // Expanding foam plunge ring on lagoon surface at waterfall impact point
    const ringGeo = new THREE.PlaneGeometry(24, 18);
    ringGeo.rotateX(-Math.PI / 2);
    this.splashRingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunColor: { value: new THREE.Color(0xfff4e0) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(vec2(p.x * 0.85, p.y * 1.15));
          float ring1 = sin((d * 10.0) - uTime * 4.5) * 0.5 + 0.5;
          float core = 1.0 - smoothstep(0.15, 0.72, d);
          float ripples = ring1 * (1.0 - smoothstep(0.25, 0.95, d)) * 0.55;
          float alpha = clamp(core * 0.82 + ripples, 0.0, 0.9) * (1.0 - smoothstep(0.75, 1.0, d));
          vec3 col = mix(vec3(0.82, 0.93, 0.97), uSunColor, 0.22);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const splashRing = new THREE.Mesh(ringGeo, this.splashRingMat);
    splashRing.position.set(WATERFALL_POS.x, WATER_LEVEL + 0.06, WATERFALL_POS.z + 5.2);
    this.waterfallGroup.add(splashRing);

    // 4. Mist & Spray Particle System around Waterfall Plunge Pool
    this.mistPositions = new Float32Array(this.mistCount * 3);
    this.mistVelocities = new Float32Array(this.mistCount * 3);
    this.mistAges = new Float32Array(this.mistCount);

    for (let i = 0; i < this.mistCount; i++) {
      this.resetMistParticle(i, true);
    }

    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute("position", new THREE.BufferAttribute(this.mistPositions, 3));
    mistGeo.setAttribute("aAge", new THREE.BufferAttribute(this.mistAges, 1));

    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSunColor: { value: new THREE.Color(0xfff4e0) },
      },
      vertexShader: /* glsl */ `
        attribute float aAge;
        varying float vAlpha;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float life = clamp(aAge, 0.0, 1.0);
          vAlpha = sin(life * 3.14159) * 0.36;
          gl_PointSize = mix(28.0, 88.0, life) * (120.0 / max(-mvPos.z, 1.0));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float soft = pow(max(0.0, 1.0 - d), 1.8);
          vec3 col = mix(vec3(0.86, 0.94, 0.98), uSunColor, 0.25);
          gl_FragColor = vec4(col, soft * vAlpha);
        }
      `,
    });

    this.mistPoints = new THREE.Points(mistGeo, mistMat);
    this.mistPoints.frustumCulled = false;
    this.waterfallGroup.add(this.mistPoints);

    void LAGOON_CENTER;
  }

  /**
   * Upgrades Three.js Water shader from opaque metallic mirror to pure crystal-clear
   * azure alpine water with depth-based transparency, shoreline foam, and crisp sky/sun reflections.
   */
  private enhanceCrystalWater(
    water: Water,
    terrainDataTexture: THREE.DataTexture
  ): void {
    const mat = water.material;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.uniforms.uTerrainData = { value: terrainDataTexture };
    mat.uniforms.uWorldSize = { value: WORLD_SIZE };

    mat.fragmentShader = mat.fragmentShader
      .replace(
        "uniform vec3 waterColor;",
        /* glsl */ `
        uniform vec3 waterColor;
        uniform sampler2D uTerrainData;
        uniform float uWorldSize;
        `
      )
      .replace(
        "vec4 noise = getNoise( worldPosition.xz * size );",
        /* glsl */ `
        vec4 noise = getNoise( worldPosition.xz * size ) * 0.72 + getNoise( worldPosition.xz * size * 3.1 + vec2(time * 0.8, -time * 0.6) ) * 0.28;
        `
      )
      .replace(
        "sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );",
        "sunLight( surfaceNormal, eyeDirection, 260.0, 2.25, 0.45, diffuseLight, specularLight );"
      )
      .replace(
        /float theta = max\( dot\( eyeDirection, surfaceNormal \), 0\.0 \);[\s\S]*?gl_FragColor = vec4\( outgoingLight, alpha \);/,
        /* glsl */ `
        vec2 terrainUV = (worldPosition.xz / uWorldSize) + 0.5;
        float groundY = texture2D(uTerrainData, clamp(terrainUV, 0.001, 0.999)).r;
        float waterDepth = max(0.0, worldPosition.y - groundY);
        if (waterDepth <= 0.004) discard;

        float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );
        float rf0 = 0.04;
        float fresnel = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 4.0 );
        // Rich, clear planar reflections blended with pure alpine sapphire-turquoise water
        float reflectance = clamp(0.06 + fresnel * 0.68, 0.06, 0.72);

        vec3 shallowCol = vec3(0.09, 0.64, 0.80);
        vec3 deepCol = vec3(0.02, 0.24, 0.54);
        vec3 pureBody = mix(shallowCol, deepCol, smoothstep(0.25, 3.2, waterDepth));

        // Subtle animated underwater sun caustics in clear shallows
        float causticWave = sin(worldPosition.x * 2.4 + noise.x * 4.5 + time * 1.9) * cos(worldPosition.z * 2.4 - noise.z * 4.5 - time * 1.6);
        float caustics = pow(max(0.0, causticWave), 3.0) * (1.0 - smoothstep(0.15, 2.4, waterDepth)) * 0.35;

        float sunThrough = pow(max(dot(-eyeDirection, sunDirection), 0.0), 3.0) * 0.32;
        vec3 waterLit = pureBody * (0.65 + 0.45 * max(dot(surfaceNormal, sunDirection), 0.0))
          + vec3(0.14, 0.62, 0.78) * caustics * sunColor
          + vec3(0.08, 0.48, 0.62) * sunThrough * sunColor;

        // Crisp crystalline shoreline foam
        float shoreFoam = smoothstep(0.24, 0.02, waterDepth) * smoothstep(0.15, 0.72, noise.y * 0.5 + 0.62);
        vec3 foamCol = mix(vec3(0.88, 0.96, 1.0), sunColor, 0.16);

        // Preserve crisp mirror reflections of sky/trees/buildings with subtle cool azure tint
        vec3 cleanReflection = mix(reflectionSample, reflectionSample * vec3(0.76, 0.94, 1.12), 0.32);
        vec3 albedo = mix(waterLit, cleanReflection, reflectance) + specularLight * 0.95;
        albedo = mix(albedo, foamCol, shoreFoam * 0.7);

        float outAlpha = mix(0.36, 0.92, smoothstep(0.05, 2.1, waterDepth));
        outAlpha = max(outAlpha, shoreFoam * 0.76);
        outAlpha = clamp(outAlpha, 0.0, 0.95);

        gl_FragColor = vec4( albedo, outAlpha );
        `
      );
    mat.needsUpdate = true;
  }

  private resetMistParticle(i: number, randomAge = false): void {
    const idx = i * 3;
    const spreadX = (Math.random() - 0.5) * WATERFALL_POS.width * 1.15;
    const spreadZ = (Math.random() - 0.5) * 4.5;
    this.mistPositions[idx] = WATERFALL_POS.x + spreadX;
    this.mistPositions[idx + 1] = WATER_LEVEL + 0.3 + Math.random() * 1.6;
    this.mistPositions[idx + 2] = WATERFALL_POS.z + 4.8 + spreadZ;

    this.mistVelocities[idx] = (Math.random() - 0.5) * 2.6;
    this.mistVelocities[idx + 1] = 1.8 + Math.random() * 2.8;
    this.mistVelocities[idx + 2] = 0.8 + Math.random() * 2.5;

    this.mistAges[i] = randomAge ? Math.random() : 0;
  }

  public update(dt: number, elapsed: number, sunDirection: THREE.Vector3, sunColor: THREE.Color, skyColor: THREE.Color): void {
    // Update Water shader time & sun reflection direction/color
    const mu = this.mainWater.material.uniforms;
    mu["time"].value += dt * 0.55;
    mu["sunDirection"].value.copy(sunDirection);
    mu["sunColor"].value.copy(sunColor);

    const uu = this.upperRiverWater.material.uniforms;
    uu["time"].value += dt * 0.85;
    uu["sunDirection"].value.copy(sunDirection);
    uu["sunColor"].value.copy(sunColor);

    this.waterfallUniforms.uTime.value = elapsed;
    this.waterfallUniforms.uSunColor.value.copy(sunColor);
    this.waterfallUniforms.uSkyColor.value.copy(skyColor);
    this.splashRingMat.uniforms.uTime.value = elapsed;
    this.splashRingMat.uniforms.uSunColor.value.copy(sunColor);

    // Update waterfall mist particles
    for (let i = 0; i < this.mistCount; i++) {
      this.mistAges[i] += dt * 0.38;
      if (this.mistAges[i] >= 1.0) {
        this.resetMistParticle(i, false);
        continue;
      }
      const idx = i * 3;
      this.mistPositions[idx] += this.mistVelocities[idx] * dt;
      this.mistPositions[idx + 1] += this.mistVelocities[idx + 1] * dt;
      this.mistPositions[idx + 2] += this.mistVelocities[idx + 2] * dt;
      // Gentle buoyancy deceleration
      this.mistVelocities[idx + 1] *= 1 - dt * 0.45;
    }
    this.mistPoints.geometry.attributes.position.needsUpdate = true;
    this.mistPoints.geometry.attributes.aAge.needsUpdate = true;
  }
}
