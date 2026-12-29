import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { WATER_LEVEL, WATERFALL_POS } from "../terrain/worldData";

/**
 * Physically-motivated Volumetric Light Pass combining:
 * 1) Jittered raymarching against the DirectionalLight's single-channel DepthTexture shadow map
 *    (real 3D sunbeams & occluded shafts through trees, cliffs, and buildings).
 * 2) Screen-space crepuscular rays past distant mountain ridges outside the shadow frustum.
 * 3) Height-attenuated atmospheric scattering & waterfall mist illumination.
 */
export class VolumetricLightPass extends Pass {
  private fsQuad: FullScreenQuad;
  private material: THREE.ShaderMaterial;

  public steps = 22;
  public intensity = 0.42;

  private sunScreenPos = new THREE.Vector3();
  private camForward = new THREE.Vector3();

  constructor() {
    super();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tShadowMap: { value: null },
        uHasShadowMap: { value: 0.0 },
        uShadowMatrix: { value: new THREE.Matrix4() },
        uInvProjection: { value: new THREE.Matrix4() },
        uCameraMatrixWorld: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(0xfff5e6) },
        uSkyColor: { value: new THREE.Color(0x5f94d8) },
        uSunScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
        uSunVisibleInFront: { value: 0.0 },
        uWaterLevel: { value: WATER_LEVEL },
        uWaterfallPos: {
          value: new THREE.Vector3(
            WATERFALL_POS.x,
            WATER_LEVEL + 6.0,
            WATERFALL_POS.z + 5.0
          ),
        },
        uSteps: { value: 20 },
        uIntensity: { value: 0.72 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tShadowMap;
        uniform float uHasShadowMap;
        uniform mat4 uShadowMatrix;
        uniform mat4 uInvProjection;
        uniform mat4 uCameraMatrixWorld;
        uniform vec3 uCameraPos;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec2 uSunScreenPos;
        uniform float uSunVisibleInFront;
        uniform float uWaterLevel;
        uniform vec3 uWaterfallPos;
        uniform int uSteps;
        uniform float uIntensity;
        uniform float uTime;

        varying vec2 vUv;

        const float PI = 3.14159265359;

        // Interleaved Gradient Noise for banding-free smooth raymarching
        float ign(vec2 pixel) {
          return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
        }

        // Henyey-Greenstein phase function for realistic Mie forward sun scattering
        float phaseHG(float cosTheta, float g) {
          float g2 = g * g;
          float denom = max(0.001, 1.0 + g2 - 2.0 * g * cosTheta);
          return (1.0 - g2) / (4.0 * PI * pow(denom, 1.5));
        }

        vec3 reconstructWorldPos(vec2 uv, float depth) {
          vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec4 viewPos = uInvProjection * ndc;
          viewPos /= viewPos.w;
          return (uCameraMatrixWorld * viewPos).xyz;
        }

        float sampleShadowVisibility(vec3 worldPos) {
          if (uHasShadowMap < 0.5) return 0.72;
          vec4 shadowCoord = uShadowMatrix * vec4(worldPos, 1.0);
          vec3 proj = shadowCoord.xyz / shadowCoord.w;

          if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
            return 0.72;
          }

          float edgeX = min(proj.x, 1.0 - proj.x);
          float edgeY = min(proj.y, 1.0 - proj.y);
          float edgeFade = smoothstep(0.0, 0.08, min(edgeX, edgeY));

          // Three.js WebGL2 PCFSoftShadowMap writes raw linear/NDC [0..1] depth into depthTexture.r
          float mapDepth = texture2D(tShadowMap, proj.xy).r;
          float lit = (proj.z - 0.0006 <= mapDepth) ? 1.0 : 0.0;
          return mix(0.72, lit, edgeFade);
        }

        void main() {
          vec4 baseColor = texture2D(tDiffuse, vUv);
          float depth = texture2D(tDepth, vUv).r;

          vec3 worldPos = reconstructWorldPos(vUv, depth);
          vec3 rayVec = worldPos - uCameraPos;
          float sceneDist = length(rayVec);
          vec3 rayDir = rayVec / max(sceneDist, 0.0001);

          bool isSky = depth >= 0.9999;
          float maxMarchDist = isSky ? 135.0 : min(sceneDist, 135.0);

          float cosTheta = dot(rayDir, normalize(uSunDir));
          // Smooth restrained Mie forward-scatter lobe (avoid blinding whiteout cone near sun)
          float phase = phaseHG(cosTheta, 0.56) * 0.65 + phaseHG(cosTheta, 0.20) * 0.35;

          float dither = ign(gl_FragCoord.xy + fract(uTime * 1.3) * 19.0);
          float stepSize = maxMarchDist / float(uSteps);

          float sunAccum = 0.0;
          float skyAccum = 0.0;
          float opticalDepth = 0.0;

          for (int i = 0; i < 24; i++) {
            if (i >= uSteps) break;
            float t = (float(i) + dither) * stepSize;
            vec3 p = uCameraPos + rayDir * t;

            // Delicate morning air density + illuminated waterfall spray mist
            float heightAboveWater = max(0.0, p.y - uWaterLevel);
            float baseDensity = 0.0012 * exp(-heightAboveWater * 0.042);

            float distToFall = length(p - uWaterfallPos);
            float mistBoost = 0.0052 * exp(-distToFall * distToFall / 460.0);
            float density = baseDensity + mistBoost;

            float vis = sampleShadowVisibility(p);
            float stepScatter = density * stepSize;

            sunAccum += vis * stepScatter;
            skyAccum += stepScatter * 0.08;
            opticalDepth += stepScatter;
          }

          // Subtle crepuscular god rays through mountain gaps & tree crowns (never washes out terrain/sky)
          float crepuscular = 0.0;
          if (uSunVisibleInFront > 0.01) {
            vec2 deltaUv = (vUv - uSunScreenPos) * (0.62 / 12.0);
            vec2 sampleUv = vUv - deltaUv * (0.4 + dither * 0.6);
            float illumDecay = 1.0;
            float occCount = 0.0;
            for (int j = 0; j < 12; j++) {
              sampleUv -= deltaUv;
              if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
              float d = texture2D(tDepth, sampleUv).r;
              float skyMask = smoothstep(0.994, 0.9999, d);
              crepuscular += skyMask * illumDecay;
              occCount += illumDecay;
              illumDecay *= 0.87;
            }
            crepuscular /= max(occCount, 1.0);
            float sunHalo = pow(max(0.0, cosTheta), 9.0);
            // Attenuate on pure open sky so rays pop where terrain/trees partially occlude the sun
            float rayContrast = isSky ? 0.25 : 1.0;
            crepuscular *= sunHalo * uSunVisibleInFront * rayContrast * 0.14;
          }

          vec3 sunScatter = min(
            uSunColor * (sunAccum * phase * 0.72 + crepuscular) * uIntensity,
            vec3(0.14)
          );
          vec3 skyScatter = min(uSkyColor * skyAccum * 0.12 * uIntensity, vec3(0.03));

          float transmittance = exp(-opticalDepth * 0.14 * uIntensity);
          vec3 finalCol = baseColor.rgb * transmittance + sunScatter + skyScatter;

          gl_FragColor = vec4(finalCol, baseColor.a);
        }
      `,
      depthWrite: false,
      depthTest: false,
    });

    this.fsQuad = new FullScreenQuad(this.material);
  }

  public updateSceneParams(
    camera: THREE.PerspectiveCamera,
    sunLight: THREE.DirectionalLight,
    sunDirection: THREE.Vector3,
    skyColor: THREE.Color,
    elapsed: number
  ): void {
    const u = this.material.uniforms;
    u.uInvProjection.value.copy(camera.projectionMatrixInverse);
    u.uCameraMatrixWorld.value.copy(camera.matrixWorld);
    u.uCameraPos.value.copy(camera.position);
    u.uSunDir.value.copy(sunDirection);
    u.uSunColor.value.copy(sunLight.color);
    u.uSkyColor.value.copy(skyColor);
    u.uSteps.value = this.steps;
    u.uIntensity.value = this.intensity;
    u.uTime.value = elapsed;

    // Bind shadow DepthTexture ONLY when compareFunction is null (PCFSoftShadowMap)
    const depthTex = sunLight.shadow.map?.depthTexture ?? null;
    if (sunLight.castShadow && depthTex && depthTex.compareFunction === null) {
      u.tShadowMap.value = depthTex;
      u.uHasShadowMap.value = 1.0;
      u.uShadowMatrix.value.copy(sunLight.shadow.matrix);
    } else {
      u.uHasShadowMap.value = 0.0;
    }

    camera.getWorldDirection(this.camForward);
    const sunDot = this.camForward.dot(sunDirection);
    if (sunDot > 0.04) {
      this.sunScreenPos
        .copy(camera.position)
        .addScaledVector(sunDirection, 1000)
        .project(camera);
      u.uSunScreenPos.value.set(
        this.sunScreenPos.x * 0.5 + 0.5,
        this.sunScreenPos.y * 0.5 + 0.5
      );
      u.uSunVisibleInFront.value = THREE.MathUtils.smoothstep(sunDot, 0.04, 0.34);
    } else {
      u.uSunVisibleInFront.value = 0.0;
    }
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
      this.fsQuad.render(renderer);
    }
  }

  public override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
