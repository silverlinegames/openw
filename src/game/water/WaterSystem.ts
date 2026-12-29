import * as THREE from "three";
import { Water } from "three/examples/jsm/objects/Water.js";
import { GRAPHICS_PRESETS, GraphicsQuality } from "../engine/graphicsQuality";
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

  // Dynamic interactive ripples & 3D splash droplets
  private ripples: THREE.Vector4[] = Array.from(
    { length: 12 },
    () => new THREE.Vector4(0, 0, -999, 0)
  );
  private rippleCursor = 0;
  private rippleElapsed = 0;
  private splashPoints!: THREE.Points;
  private splashPositions!: Float32Array;
  private splashVelocities!: Float32Array;
  private splashAges!: Float32Array;
  private splashCursor = 0;
  private readonly splashCount = 180;
  private mainOrigBeforeRender: THREE.Object3D["onBeforeRender"];
  private upperOrigBeforeRender: THREE.Object3D["onBeforeRender"];
  private reflectionFrame = 0;
  private hiddenDuringReflection: THREE.Object3D[] = [];

  constructor(
    scene: THREE.Scene,
    textures: GameTextures,
    sunDirection: THREE.Vector3,
    terrainDataTexture: THREE.DataTexture
  ) {
    // 1. Main Lagoon + Eastern Lake + Outflow River Deep Reflective Water Surface
    const waterGeo = new THREE.PlaneGeometry(740, 740, 96, 96);
    this.mainWater = new Water(waterGeo, {
      textureWidth: 768,
      textureHeight: 768,
      waterNormals: textures.waterNormal,
      sunDirection: sunDirection.clone(),
      sunColor: 0xfff6e8,
      waterColor: 0x053452,
      distortionScale: 1.48,
      fog: true,
    });
    this.mainWater.rotation.x = -Math.PI / 2;
    this.mainWater.position.set(55, WATER_LEVEL, 85);
    this.mainWater.material.uniforms["size"].value = 2.55;
    this.mainOrigBeforeRender = this.mainWater.onBeforeRender;
    this.enhanceCrystalWater(this.mainWater, terrainDataTexture);
    scene.add(this.mainWater);

    // 2. Upper Highland River feeding the waterfall lip
    const upperGeo = new THREE.PlaneGeometry(70, 260, 20, 48);
    this.upperRiverWater = new Water(upperGeo, {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: textures.waterNormal,
      sunDirection: sunDirection.clone(),
      sunColor: 0xfff5e4,
      waterColor: 0x063d5e,
      distortionScale: 1.45,
      fog: true,
    });
    this.upperRiverWater.rotation.x = -Math.PI / 2;
    this.upperRiverWater.position.set(0, UPPER_WATER_LEVEL - 0.45, -195);
    this.upperRiverWater.material.uniforms["size"].value = 2.8;
    this.upperOrigBeforeRender = this.upperRiverWater.onBeforeRender;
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

    const fallHeight = WATERFALL_POS.topY - WATERFALL_POS.bottomY + 1.4;

    const makeCascadeGeo = (w: number, arcScale: number, spread: number, zOff: number, bulge: number) => {
      const geo = new THREE.PlaneGeometry(w, fallHeight, 32, 44);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const ly = pos.getY(i);
        const t = 1 - (ly + fallHeight / 2) / fallHeight; // 0 top lip -> 1 bottom plunge
        // Tuck top lip cleanly back over cliff edge, curve gracefully outward then drop steeply
        const topTuck = -Math.pow(Math.max(0, 0.14 - t) / 0.14, 2.0) * 2.6;
        const arcZ =
          topTuck +
          Math.pow(t, 0.58) * arcScale +
          Math.sin((lx / Math.max(1, w)) * Math.PI * 2.0) * 0.45 +
          Math.cos((lx / w) * Math.PI) * bulge +
          zOff;
        const spreadX = lx * (1 + t * spread);
        pos.setX(i, spreadX);
        pos.setZ(i, arcZ);
      }
      geo.computeVertexNormals();
      return geo;
    };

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
          // 2-octave fast turbulent flow (2× faster GPU shader, crisp streaks!)
          float s = noise(p) * 0.65;
          s += noise(p * 2.15 + vec2(1.7, 3.1)) * 0.35;
          return s;
        }

        void main() {
          float fallT = 1.0 - vUv.y; // 0.0 at top cliff lip -> 1.0 at bottom plunge

          // CONSTANT downward scroll speeds (vUv.y + uTime * const moves strictly DOWN toward y=0!)
          // Never multiply uTime by fallT — that caused the horizontal zebra stripes rising upward!
          // High X frequency vs low Y frequency creates long silky vertical falling water ribbons.
          vec2 uvA = vec2(vUv.x * 14.0, vUv.y * 1.45 + uTime * 1.35);
          vec2 uvB = vec2(vUv.x * 26.0 + 3.7, vUv.y * 2.35 + uTime * 2.05);
          vec2 uvC = vec2(vUv.x * 7.5 - 1.4, vUv.y * 0.95 + uTime * 0.92);

          float n1 = fbm(uvA);
          float n2 = fbm(uvB);
          float n3 = noise(uvC);

          // Combine into crisp elongated vertical chutes & frothy falling streaks
          float ribbon = smoothstep(0.30, 0.76, n1 * 0.52 + n2 * 0.34 + n3 * 0.14);
          float chutes = 0.72 + 0.28 * sin(vUv.x * 15.7 + n3 * 1.6);

          // White churning crest over the lip + aerated whitewater buildup near bottom plunge
          float lipFoam = smoothstep(0.16, 0.0, fallT) * 0.68;
          float plungeFoam = smoothstep(0.62, 1.0, fallT) * 0.76;
          float foam = clamp(ribbon * chutes + lipFoam + plungeFoam, 0.0, 1.0);

          // Soft organic side breakup so edges look like wild water, not a hard rectangle
          float edgeNoise = (n3 - 0.5) * 0.10;
          float edgeX = smoothstep(0.0, 0.13, vUv.x + edgeNoise) * smoothstep(1.0, 0.87, vUv.x - edgeNoise);
          float edgeY = smoothstep(0.0, 0.05, fallT) * smoothstep(1.0, 0.91, fallT);

          // Deep glacial sapphire-teal core blending into sparkling white falling ribbons
          vec3 deepCore = mix(vec3(0.04, 0.28, 0.46), uSkyColor * 0.52, 0.42);
          vec3 midTurq = vec3(0.22, 0.60, 0.76);
          vec3 waterTint = mix(deepCore, midTurq, smoothstep(0.22, 0.78, n1));
          vec3 foamCol = mix(vec3(0.90, 0.96, 1.0), uSunColor, 0.14);
          vec3 col = mix(waterTint, foamCol, foam);

          float alpha = edgeX * edgeY * mix(0.62, 0.96, foam);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // Outer spray curtain shader (lighter, faster white veil)
    const veilMat = waterfallMat.clone();
    veilMat.uniforms = this.waterfallUniforms;
    veilMat.fragmentShader = waterfallMat.fragmentShader
      .replace(
        "float alpha = edgeX * edgeY * mix(0.62, 0.96, foam);",
        "float alpha = edgeX * edgeY * smoothstep(0.32, 0.88, foam) * 0.56;"
      )
      .replace(
        "vec3 col = mix(waterTint, foamCol, foam);",
        "vec3 col = mix(vec3(0.76, 0.90, 0.98), foamCol, 0.78);"
      );

    // Layer 1: Wide thick inner deep-water cascade
    const mainFall = new THREE.Mesh(
      makeCascadeGeo(WATERFALL_POS.width, 5.2, 0.28, 0.0, 0.75),
      waterfallMat
    );
    mainFall.position.set(WATERFALL_POS.x, WATERFALL_POS.bottomY + fallHeight / 2 - 0.5, WATERFALL_POS.z);
    this.waterfallGroup.add(mainFall);

    // Layer 2: Forward billowing white-water veil for 3D parallax depth
    const outerVeil = new THREE.Mesh(
      makeCascadeGeo(WATERFALL_POS.width * 1.12, 6.4, 0.36, 1.35, 1.15),
      veilMat
    );
    outerVeil.position.set(WATERFALL_POS.x, WATERFALL_POS.bottomY + fallHeight / 2 - 0.6, WATERFALL_POS.z);
    this.waterfallGroup.add(outerVeil);

    // Layer 3: Flanking rocky side spillover streams for a dramatic wide waterfall
    const leftSpill = new THREE.Mesh(
      makeCascadeGeo(5.6, 4.6, 0.32, -0.5, 0.3),
      veilMat
    );
    leftSpill.position.set(WATERFALL_POS.x - WATERFALL_POS.width * 0.52, WATERFALL_POS.bottomY + fallHeight / 2 - 0.9, WATERFALL_POS.z + 0.6);
    this.waterfallGroup.add(leftSpill);

    const rightSpill = new THREE.Mesh(
      makeCascadeGeo(6.2, 4.9, 0.34, -0.4, 0.35),
      veilMat
    );
    rightSpill.position.set(WATERFALL_POS.x + WATERFALL_POS.width * 0.54, WATERFALL_POS.bottomY + fallHeight / 2 - 0.8, WATERFALL_POS.z + 0.4);
    this.waterfallGroup.add(rightSpill);

    // Wide boiling foam plunge pool ring
    const ringGeo = new THREE.PlaneGeometry(36, 24);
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
          float d = length(vec2(p.x * 0.80, p.y * 1.15));
          float ring1 = sin((d * 11.0) - uTime * 4.8) * 0.5 + 0.5;
          float ring2 = sin((d * 19.0) - uTime * 6.5 + p.x * 2.4) * 0.5 + 0.5;
          float core = 1.0 - smoothstep(0.12, 0.68, d);
          float ripples = (ring1 * 0.65 + ring2 * 0.35) * (1.0 - smoothstep(0.20, 0.96, d)) * 0.62;
          float alpha = clamp(core * 0.72 + ripples, 0.0, 0.82) * (1.0 - smoothstep(0.70, 1.0, d));
          vec3 col = mix(vec3(0.84, 0.94, 0.98), uSunColor, 0.16);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const splashRing = new THREE.Mesh(ringGeo, this.splashRingMat);
    splashRing.position.set(WATERFALL_POS.x, WATER_LEVEL + 0.06, WATERFALL_POS.z + 5.8);
    this.waterfallGroup.add(splashRing);

    // 4. Soft Translucent Mist & Spray (replaces the old harsh opaque snowball!)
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
          // Delicate airy waterfall spray — translucent, never a solid white ball
          vAlpha = sin(life * 3.14159) * 0.13;
          gl_PointSize = mix(36.0, 110.0, life) * (105.0 / max(-mvPos.z, 1.0));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float soft = pow(max(0.0, 1.0 - d), 2.4);
          vec3 col = mix(vec3(0.84, 0.94, 0.98), uSunColor, 0.18);
          gl_FragColor = vec4(col, soft * vAlpha);
        }
      `,
    });

    this.mistPoints = new THREE.Points(mistGeo, mistMat);
    this.mistPoints.frustumCulled = false;
    this.waterfallGroup.add(this.mistPoints);

    // 5. Dynamic 3D Splash Droplets for player, car, and thrown objects
    this.splashPositions = new Float32Array(this.splashCount * 3);
    this.splashVelocities = new Float32Array(this.splashCount * 3);
    this.splashAges = new Float32Array(this.splashCount);
    for (let i = 0; i < this.splashCount; i++) {
      this.splashAges[i] = 99;
      this.splashPositions[i * 3 + 1] = -999;
    }

    const splashGeo = new THREE.BufferGeometry();
    splashGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.splashPositions, 3)
    );
    splashGeo.setAttribute(
      "aAge",
      new THREE.BufferAttribute(this.splashAges, 1)
    );
    const splashMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aAge;
        varying float vAlpha;
        void main() {
          vAlpha = clamp(1.0 - aAge / 0.85, 0.0, 1.0);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = mix(10.0, 22.0, vAlpha) * (55.0 / max(-mvPos.z, 1.0));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float core = smoothstep(1.0, 0.15, d);
          gl_FragColor = vec4(0.86, 0.95, 1.0, core * vAlpha * 0.88);
        }
      `,
    });
    this.splashPoints = new THREE.Points(splashGeo, splashMat);
    this.splashPoints.frustumCulled = false;
    scene.add(this.splashPoints);

    void LAGOON_CENTER;
  }

  /**
   * Triggers expanding concentric water ripples + ballistic 3D water droplets at (x, z).
   */
  public spawnSplash(x: number, z: number, strength = 1.0): void {
    const s = Math.max(0.25, Math.min(2.2, strength));
    this.ripples[this.rippleCursor % this.ripples.length].set(
      x,
      z,
      this.rippleElapsed,
      s
    );
    this.rippleCursor++;

    const count = Math.min(24, Math.round(7 + s * 9));
    for (let k = 0; k < count; k++) {
      const idx = this.splashCursor % this.splashCount;
      this.splashCursor++;
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * 0.45 * s;
      const spd = (1.1 + Math.random() * 2.6) * s;

      this.splashPositions[idx * 3] = x + Math.cos(ang) * rad;
      this.splashPositions[idx * 3 + 1] = WATER_LEVEL + 0.08;
      this.splashPositions[idx * 3 + 2] = z + Math.sin(ang) * rad;

      this.splashVelocities[idx * 3] = Math.cos(ang) * spd;
      this.splashVelocities[idx * 3 + 1] = (2.4 + Math.random() * 2.6) * Math.sqrt(s);
      this.splashVelocities[idx * 3 + 2] = Math.sin(ang) * spd;

      this.splashAges[idx] = 0;
    }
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
    mat.uniforms.uRipples = { value: this.ripples };
    mat.uniforms.uRippleTime = { value: 0 };
    mat.uniforms.uUseReflection = { value: 1.0 };

    mat.vertexShader = mat.vertexShader
      .replace(
        "uniform float time;",
        /* glsl */ `
        uniform float time;
        uniform vec4 uRipples[12];
        uniform float uRippleTime;
        uniform float uUseReflection;
        `
      )
      .replace(
        "mirrorCoord = modelMatrix * vec4( position, 1.0 );",
        /* glsl */ `
        vec4 wPosPre = modelMatrix * vec4( position, 1.0 );
        float rippleDisp = 0.0;
        for (int i = 0; i < 12; i++) {
          float age = uRippleTime - uRipples[i].z;
          if (age >= 0.0 && age < 3.6 && uRipples[i].w > 0.01) {
            float d = length(wPosPre.xz - uRipples[i].xy);
            float front = age * 4.8;
            float env = exp(-abs(d - front) * 0.72) * exp(-age * 0.95) * uRipples[i].w;
            rippleDisp += sin((d - front) * 4.2) * env * 0.14;
          }
        }
        float waveH = sin(wPosPre.x * 0.36 + time * 1.9) * 0.075
                    + cos(wPosPre.z * 0.44 - time * 1.55) * 0.065
                    + sin((wPosPre.x + wPosPre.z) * 0.72 + time * 2.45) * 0.04
                    + rippleDisp;
        vec3 wavePos = vec3(position.x, position.y, position.z + waveH);
        mirrorCoord = modelMatrix * vec4( wavePos, 1.0 );
        `
      )
      .replace(
        "vec4 mvPosition =  modelViewMatrix * vec4( position, 1.0 );",
        "vec4 mvPosition =  modelViewMatrix * vec4( wavePos, 1.0 );"
      );

    mat.fragmentShader = mat.fragmentShader
      .replace(
        "uniform vec3 waterColor;",
        /* glsl */ `
        uniform vec3 waterColor;
        uniform sampler2D uTerrainData;
        uniform float uWorldSize;
        uniform vec4 uRipples[12];
        uniform float uRippleTime;
        uniform float uUseReflection;
        `
      )
      .replace(
        "vec4 noise = getNoise( worldPosition.xz * size );",
        /* glsl */ `
        vec4 noise = getNoise( worldPosition.xz * size ) * 0.62
                   + getNoise( worldPosition.xz * size * 2.7 + vec2(time * 0.9, -time * 0.7) ) * 0.26
                   + getNoise( worldPosition.xz * size * 5.2 - vec2(time * 1.3, time * 1.1) ) * 0.12;
        `
      )
      .replace(
        "vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );",
        /* glsl */ `
        vec2 rippleSlope = vec2(0.0);
        float rippleFoam = 0.0;
        for (int i = 0; i < 12; i++) {
          float age = uRippleTime - uRipples[i].z;
          if (age >= 0.0 && age < 3.8 && uRipples[i].w > 0.01) {
            vec2 diff = worldPosition.xz - uRipples[i].xy;
            float d = length(diff) + 0.001;
            float front = age * 4.8;
            float band = exp(-abs(d - front) * 0.75) * exp(-age * 0.92) * uRipples[i].w;
            float wave = cos((d - front) * 5.4);
            rippleSlope += (diff / d) * wave * band * 0.55;
            rippleFoam += max(0.0, wave) * band * 0.75;
          }
        }
        vec3 surfaceNormal = normalize( vec3(noise.x * 2.4 + rippleSlope.x, noise.z, noise.y * 2.4 + rippleSlope.y) );
        `
      )
      .replace(
        "sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );",
        "sunLight( surfaceNormal, eyeDirection, 240.0, 2.35, 0.42, diffuseLight, specularLight );"
      )
      .replace(
        /float theta = max\( dot\( eyeDirection, surfaceNormal \), 0\.0 \);[\s\S]*?gl_FragColor = vec4\( outgoingLight, alpha \);/,
        /* glsl */ `
        vec2 terrainUV = (worldPosition.xz / uWorldSize) + 0.5;
        float groundY = texture2D(uTerrainData, clamp(terrainUV, 0.001, 0.999)).r;
        float waterDepth = max(0.0, worldPosition.y - groundY);
        if (waterDepth <= 0.004) discard;

        float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );
        // Physically-based Schlick Fresnel for water (IOR = 1.333 -> F0 = 0.0204), balanced so water preserves rich alpine depth & crisp reflections without turning white
        float rf0 = 0.0204;
        float fresnel = rf0 + ( 1.0 - rf0 ) * pow( clamp( 1.0 - theta, 0.0, 1.0 ), 4.2 );
        float reflectance = clamp( mix(0.05, 0.72, fresnel), 0.05, 0.72 );

        // Rich darker sapphire-teal alpine water palette
        vec3 shallowCol = vec3(0.04, 0.34, 0.46);
        vec3 deepCol = vec3(0.01, 0.10, 0.25);
        vec3 pureBody = mix(shallowCol, deepCol, smoothstep(0.22, 3.0, waterDepth));

        // Subtle animated underwater sun caustics in clear shallows
        float causticWave = sin(worldPosition.x * 2.4 + noise.x * 4.5 + time * 1.9) * cos(worldPosition.z * 2.4 - noise.z * 4.5 - time * 1.6);
        float caustics = pow(max(0.0, causticWave), 3.0) * (1.0 - smoothstep(0.15, 2.1, waterDepth)) * 0.25;

        float sunThrough = pow(max(dot(-eyeDirection, sunDirection), 0.0), 3.0) * 0.22;
        vec3 waterLit = pureBody * (0.52 + 0.45 * max(dot(surfaceNormal, sunDirection), 0.0))
          + vec3(0.08, 0.42, 0.54) * caustics * sunColor
          + vec3(0.04, 0.30, 0.44) * sunThrough * sunColor;

        // Crisp animated shoreline wave surge breaking against the bank + dynamic ripple foam
        float shoreWave = sin(time * 2.7 - waterDepth * 8.5 + noise.x * 2.2) * 0.5 + 0.5;
        float shoreBand = smoothstep(0.42, 0.02, waterDepth);
        float shoreEdge = smoothstep(0.16, 0.015, waterDepth);
        float shoreFoam = clamp(
          shoreEdge * (0.55 + 0.45 * shoreWave) + shoreBand * smoothstep(0.55, 0.95, shoreWave) * 0.55,
          0.0,
          1.0
        );
        float combinedFoam = clamp(shoreFoam + clamp(rippleFoam, 0.0, 0.9), 0.0, 1.0);
        vec3 foamCol = mix(vec3(0.84, 0.93, 0.98), sunColor, 0.14);

        // True-color planar mirror reflections of cliffs, trees, cabin & sky with soft HDR highlight rolloff
        vec3 clampedRefl = reflectionSample / (vec3(1.0) + max(reflectionSample, vec3(0.0)) * 0.42);
        vec3 skyFallback = mix(vec3(0.14, 0.36, 0.56), vec3(0.46, 0.66, 0.86), clamp(1.0 - theta, 0.0, 1.0));
        vec3 mirrorCol = mix(clampedRefl * vec3(0.76, 0.84, 0.92), skyFallback, pow(clamp(1.0 - theta, 0.0, 1.0), 6.0) * 0.14);
        vec3 cleanReflection = mix(skyFallback, mirrorCol, uUseReflection);
        vec3 albedo = mix(waterLit, cleanReflection, reflectance) + specularLight * 0.95;
        albedo = mix(albedo, foamCol, combinedFoam * 0.74);

        float outAlpha = mix(0.48, 0.96, smoothstep(0.04, 1.8, waterDepth));
        outAlpha = max(outAlpha, reflectance * 0.70);
        outAlpha = max(outAlpha, combinedFoam * 0.80);
        outAlpha = clamp(outAlpha, 0.0, 0.96);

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
    this.rippleElapsed = elapsed;

    // Update Water shader time & sun reflection direction/color
    const mu = this.mainWater.material.uniforms;
    mu["time"].value += dt * 0.55;
    mu["uRippleTime"].value = elapsed;
    mu["sunDirection"].value.copy(sunDirection);
    mu["sunColor"].value.copy(sunColor);

    const uu = this.upperRiverWater.material.uniforms;
    uu["time"].value += dt * 0.85;
    uu["uRippleTime"].value = elapsed;
    uu["sunDirection"].value.copy(sunDirection);
    uu["sunColor"].value.copy(sunColor);

    // Integrate ballistic splash droplets
    let anySplashUpdated = false;
    for (let i = 0; i < this.splashCount; i++) {
      if (this.splashAges[i] > 0.85) continue;
      anySplashUpdated = true;
      this.splashAges[i] += dt;
      const idx = i * 3;
      this.splashVelocities[idx + 1] -= 14.5 * dt;
      this.splashPositions[idx] += this.splashVelocities[idx] * dt;
      this.splashPositions[idx + 1] += this.splashVelocities[idx + 1] * dt;
      this.splashPositions[idx + 2] += this.splashVelocities[idx + 2] * dt;
      if (this.splashPositions[idx + 1] < WATER_LEVEL - 0.15) {
        this.splashAges[i] = 99;
      }
    }
    if (anySplashUpdated) {
      this.splashPoints.geometry.attributes.position.needsUpdate = true;
      this.splashPoints.geometry.attributes.aAge.needsUpdate = true;
    }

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

  public setHiddenDuringReflection(objects: THREE.Object3D[]): void {
    this.hiddenDuringReflection = objects;
  }

  public setQuality(quality: GraphicsQuality): void {
    const mode = GRAPHICS_PRESETS[quality].waterReflection;
    const useMainRefl = mode === "off" ? 0.0 : 1.0;

    this.mainWater.material.uniforms.uUseReflection.value = useMainRefl;
    // Upper elevated river always uses crisp procedural sky Fresnel (avoids an entire redundant scene pass)
    this.upperRiverWater.material.uniforms.uUseReflection.value = 0.0;
    this.upperRiverWater.onBeforeRender = () => {};
    void this.upperOrigBeforeRender;

    const runMainWithCull: THREE.Object3D["onBeforeRender"] = (
      renderer,
      scene,
      camera,
      geometry,
      material,
      group
    ) => {
      const prevVis = this.hiddenDuringReflection.map((o) => o.visible);
      for (const o of this.hiddenDuringReflection) o.visible = false;
      this.mainOrigBeforeRender.call(
        this.mainWater,
        renderer,
        scene,
        camera,
        geometry,
        material,
        group
      );
      for (let i = 0; i < this.hiddenDuringReflection.length; i++) {
        this.hiddenDuringReflection[i].visible = prevVis[i];
      }
    };

    if (mode === "full") {
      this.mainWater.onBeforeRender = runMainWithCull;
    } else if (mode === "throttled") {
      const stepSkip = quality === "high" ? 2 : 3;
      this.mainWater.onBeforeRender = (
        renderer,
        scene,
        camera,
        geometry,
        material,
        group
      ) => {
        this.reflectionFrame++;
        if (this.reflectionFrame % stepSkip === 0) {
          runMainWithCull.call(
            this.mainWater,
            renderer,
            scene,
            camera,
            geometry,
            material,
            group
          );
        }
      };
    } else {
      this.mainWater.onBeforeRender = () => {};
    }
  }
}
