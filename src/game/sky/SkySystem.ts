import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { GRAPHICS_PRESETS, GraphicsQuality } from "../engine/graphicsQuality";
import { clamp, lerp } from "../terrain/noise";

export interface SkyConfig {
  elevationDeg: number; // 2 (dawn/dusk) to 65 (noon)
  azimuthDeg: number; // -180 to 180
}

const SHADOW_FRUSTUM = 64;

export class SkySystem {
  public sky: Sky;
  public sunDirection = new THREE.Vector3(0, 1, 0);
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public ambientLight: THREE.AmbientLight;
  public cloudMesh: THREE.Mesh;
  public sunDiscMesh: THREE.Mesh;

  private pmremGenerator: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private envSky: Sky;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private fog: THREE.FogExp2;
  private cloudUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
  };

  private lastEnvUpdateElevation = -999;
  private lastEnvUpdateAzimuth = -999;
  private shadowMapRes = 4096;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Main sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(12000);
    scene.add(this.sky);

    const skyUniforms = this.sky.material.uniforms;
    skyUniforms["turbidity"].value = 3.4;
    skyUniforms["rayleigh"].value = 1.75;
    skyUniforms["mieCoefficient"].value = 0.0014;
    skyUniforms["mieDirectionalG"].value = 0.78;

    // Separate mini scene for baking clean PMREM sky environment reflections
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);

    // Primary Sun DirectionalLight with ultra-sharp 4096x4096 texel-snapped shadows
    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 3.15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(4096, 4096);
    this.sunLight.shadow.camera.left = -SHADOW_FRUSTUM;
    this.sunLight.shadow.camera.right = SHADOW_FRUSTUM;
    this.sunLight.shadow.camera.top = SHADOW_FRUSTUM;
    this.sunLight.shadow.camera.bottom = -SHADOW_FRUSTUM;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.bias = -0.00022;
    this.sunLight.shadow.normalBias = 0.015;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Muted cool sky-fill light so shadows are rich, cool, and clearly defined
    this.hemiLight = new THREE.HemisphereLight(0x5a8fd6, 0x161d12, 0.24);
    scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xbcd3f5, 0.02);
    scene.add(this.ambientLight);

    // Atmospheric distance fog
    this.fog = new THREE.FogExp2(0xbad6eb, 0.0024);
    scene.fog = this.fog;

    // Procedural high-altitude realistic cloud layer
    this.cloudUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(0xfff4e0) },
      uSkyColor: { value: new THREE.Color(0x8ab8e6) },
    };

    const cloudGeo = new THREE.PlaneGeometry(3600, 3600, 1, 1);
    cloudGeo.rotateX(Math.PI / 2);
    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.cloudUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.02;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec2 uv = vWorldPos.xz * 0.00078 + vec2(uTime * 0.0055, uTime * 0.0022);
          float d1 = fbm(uv);
          float d2 = fbm(uv * 2.1 - vec2(uTime * 0.003, 0.0));
          float density = smoothstep(0.49, 0.78, d1 * 0.75 + d2 * 0.25);

          // Fade smoothly toward horizon so there's no hard plane cutoff
          float dist = length(vWorldPos.xz);
          float horizonFade = 1.0 - smoothstep(650.0, 1650.0, dist);
          float alpha = density * horizonFade * 0.76;
          if (alpha < 0.01) discard;

          // Self-shadowing approximation toward sun
          vec2 sunOffset = normalize(uSunDir.xz + vec2(0.0001)) * 0.035;
          float dShadow = fbm(uv + sunOffset);
          float lit = clamp(1.0 - (dShadow - d1) * 2.6, 0.35, 1.0);

          // Silver lining near sun direction
          vec3 viewDir = normalize(vWorldPos - cameraPosition);
          float sunAlign = max(dot(viewDir, normalize(uSunDir)), 0.0);
          float forwardScatter = pow(sunAlign, 10.0) * 0.38 * (1.0 - density * 0.5);

          vec3 shadowCol = mix(uSkyColor * 0.68, vec3(0.55, 0.60, 0.68), 0.5);
          vec3 brightCol = mix(vec3(0.98, 0.99, 1.0), uSunColor, 0.32);
          vec3 col = mix(shadowCol, brightCol, lit) + uSunColor * forwardScatter;

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.cloudMesh.position.y = 320;
    this.cloudMesh.frustumCulled = false;
    scene.add(this.cloudMesh);

    // Subtle photographic Solar Disc + soft Mie atmospheric aureole (visible, never blinding)
    const sunDiscGeo = new THREE.PlaneGeometry(125, 125);
    const sunDiscMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunColor: this.cloudUniforms.uSunColor,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          // Crisp compact solar photosphere + subtle limb darkening & delicate aureole
          float disc = 1.0 - smoothstep(0.022, 0.036, d);
          float limb = mix(1.0, 0.82, smoothstep(0.0, 0.026, d));
          float innerGlow = exp(-d * 18.0) * 0.14;
          float outerHalo = exp(-d * 6.5) * 0.018;
          float alpha = clamp(disc * 0.88 + innerGlow + outerHalo, 0.0, 0.90) * (1.0 - smoothstep(0.55, 1.0, d));
          vec3 col = mix(uSunColor, vec3(1.0, 0.985, 0.93), disc * 0.8) * (disc * limb * 1.05 + innerGlow + outerHalo);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.sunDiscMesh = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    this.sunDiscMesh.frustumCulled = false;
    scene.add(this.sunDiscMesh);

    this.updateSun(scene, { elevationDeg: 28, azimuthDeg: 82 });
  }

  public updateSun(scene: THREE.Scene, config: SkyConfig): void {
    const elev = clamp(config.elevationDeg, 2, 78);
    const phi = THREE.MathUtils.degToRad(90 - elev);
    const theta = THREE.MathUtils.degToRad(config.azimuthDeg);

    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();

    // Update sky shader
    const u = this.sky.material.uniforms;
    u["sunPosition"].value.copy(this.sunDirection);

    const goldenFactor = 1 - clamp((elev - 4) / 28, 0, 1);
    u["turbidity"].value = lerp(1.75, 5.2, goldenFactor);
    u["rayleigh"].value = lerp(1.35, 2.35, goldenFactor);
    u["mieCoefficient"].value = lerp(0.0009, 0.0022, goldenFactor);
    u["mieDirectionalG"].value = lerp(0.76, 0.84, goldenFactor);

    // High-contrast sunlit key light vs muted cool shadows
    const noonColor = new THREE.Color(0xfff4e0);
    const goldenColor = new THREE.Color(0xffa956);
    const sunColor = noonColor.clone().lerp(goldenColor, goldenFactor * 0.85);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = lerp(3.25, 2.35, goldenFactor);

    // Muted cool shadow fill ("sombras apagadas y que se noten")
    const skyFill = new THREE.Color(0x5b8ed4).lerp(new THREE.Color(0xc48263), goldenFactor * 0.6);
    const groundBounce = new THREE.Color(0x161e12).lerp(new THREE.Color(0x241912), goldenFactor * 0.5);
    this.hemiLight.color.copy(skyFill);
    this.hemiLight.groundColor.copy(groundBounce);
    this.hemiLight.intensity = lerp(0.24, 0.18, goldenFactor);
    this.ambientLight.intensity = 0.02;

    const fogColor = new THREE.Color(0x96bede).lerp(new THREE.Color(0xc9936e), goldenFactor * 0.72);
    this.fog.color.copy(fogColor);
    this.fog.density = lerp(0.00055, 0.0009, goldenFactor);

    this.cloudUniforms.uSunDir.value.copy(this.sunDirection);
    this.cloudUniforms.uSunColor.value.copy(sunColor);
    this.cloudUniforms.uSkyColor.value.copy(skyFill);

    if (
      Math.abs(elev - this.lastEnvUpdateElevation) > 1.5 ||
      Math.abs(config.azimuthDeg - this.lastEnvUpdateAzimuth) > 3.0
    ) {
      const eu = this.envSky.material.uniforms;
      eu["turbidity"].value = u["turbidity"].value;
      eu["rayleigh"].value = u["rayleigh"].value;
      eu["mieCoefficient"].value = u["mieCoefficient"].value;
      eu["mieDirectionalG"].value = u["mieDirectionalG"].value;
      eu["sunPosition"].value.copy(this.sunDirection);

      this.envRenderTarget?.dispose();
      this.envRenderTarget = this.pmremGenerator.fromScene(this.envScene, 0.02);
      scene.environment = this.envRenderTarget.texture;
      scene.environmentIntensity = lerp(0.18, 0.14, goldenFactor);

      this.lastEnvUpdateElevation = elev;
      this.lastEnvUpdateAzimuth = config.azimuthDeg;
    }
  }

  /**
   * Keeps the 4096x4096 shadow frustum snapped to shadow texels around the player
   * and orients the solar disc toward the focus point.
   */
  public update(elapsedTime: number, focusPos: THREE.Vector3): void {
    this.cloudUniforms.uTime.value = elapsedTime;
    this.cloudMesh.position.x = focusPos.x;
    this.cloudMesh.position.z = focusPos.z;

    this.sunDiscMesh.position
      .copy(focusPos)
      .addScaledVector(this.sunDirection, 2400);
    this.sunDiscMesh.lookAt(focusPos);

    const worldUnitsPerTexel = (SHADOW_FRUSTUM * 2) / this.shadowMapRes;
    const snapX = Math.round(focusPos.x / worldUnitsPerTexel) * worldUnitsPerTexel;
    const snapZ = Math.round(focusPos.z / worldUnitsPerTexel) * worldUnitsPerTexel;
    const snapY = Math.round(focusPos.y / worldUnitsPerTexel) * worldUnitsPerTexel;

    this.sunLight.target.position.set(snapX, snapY, snapZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position
      .copy(this.sunLight.target.position)
      .addScaledVector(this.sunDirection, 185);
  }

  public setQuality(quality: GraphicsQuality, renderer: THREE.WebGLRenderer): void {
    const preset = GRAPHICS_PRESETS[quality];
    this.cloudMesh.visible = preset.cloudsVisible;
    this.sunLight.castShadow = preset.shadowsEnabled;

    if (preset.shadowsEnabled && this.shadowMapRes !== preset.shadowMapSize) {
      this.shadowMapRes = preset.shadowMapSize;
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.envRenderTarget?.dispose();
    this.pmremGenerator.dispose();
  }
}
