import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { WATER_LEVEL, WATERFALL_POS } from "../terrain/worldData";

export class VolumetricLightPass extends Pass {
  private fsQuad: FullScreenQuad;
  private material: THREE.ShaderMaterial;

  public steps = 28;
  public intensity = 0.85;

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
        uSunColor: { value: new THREE.Color(0xfff6e8) },
        uSkyColor: { value: new THREE.Color(0x6398dc) },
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
        uSteps: { value: 28 },
        uIntensity: { value: 0.85 },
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
        const float UnpackDownscale = 255.0 / 256.0;
        const vec4 PackFactors = vec4(1.0, 256.0, 65536.0, 16777216.0);
        const vec4 UnpackFactors4 = vec4(UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a);

        float unpackDepth(vec4 v) {
          return dot(v, UnpackFactors4);
        }

        // Interleaved Gradient Noise for banding-free raymarching
        float ign(vec2 pixel) {
          return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
        }

        // Henyey-Greenstein phase function for Mie scattering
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
          if (uHasShadowMap < 0.5) return 1.0;
          vec4 shadowCoord = uShadowMatrix * vec4(worldPos, 1.0);
          vec3 proj = shadowCoord.xyz / shadowCoord.w;

          // Outside directional shadow frustum -> smoothly return sunlit air
          if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
            return 0.72;
          }

          // Smooth fade near shadow frustum edges
          float edgeX = min(proj.x, 1.0 - proj.x);
          float edgeY = min(proj.y, 1.0 - proj.y);
          float edgeFade = smoothstep(0.0, 0.08, min(edgeX, edgeY));

          float mapDepth = unpackDepth(texture2D(tShadowMap, proj.xy));
          float lit = (proj.z - 0.00055 <= mapDepth) ? 1.0 : 0.0;
          return mix(0.72, lit, edgeFade);
        }

        void main() {
          vec4 baseColor = texture2D(tDiffuse, vUv);
          float depth = texture2D(tDepth, vUv).r;

          vec3 worldPos = reconstructWorldPos(vUv, depth);
          vec3 rayVec = worldPos - uCameraPos;
          float sceneDist = length(rayVec);
          vec3 rayDir = rayVec / max(sceneDist, 0.0001);

          // March up to 145m (covers 72m shadow frustum + surrounding valley)
          bool isSky = depth >= 0.9999;
          float maxMarchDist = isSky ? 145.0 : min(sceneDist, 145.0);

          float cosTheta = dot(rayDir, normalize(uSunDir));
          float phase = phaseHG(cosTheta, 0.76) * 0.68 + phaseHG(cosTheta, 0.28) * 0.32;

          float dither = ign(gl_FragCoord.xy + fract(uTime * 1.7) * 17.0);
          float stepSize = maxMarchDist / float(uSteps);

          float sunAccum = 0.0;
          float skyAccum = 0.0;
          float opticalDepth = 0.0;

          for (int i = 0; i < 32; i++) {
            if (i >= uSteps) break;
            float t = (float(i) + dither) * stepSize;
            vec3 p = uCameraPos + rayDir * t;

            // Exponential height fog + localized waterfall valley mist
            float heightAboveWater = max(0.0, p.y - uWaterLevel);
            float baseDensity = 0.0036 * exp(-heightAboveWater * 0.034);

            float distToFall = length(p - uWaterfallPos);
            float mistBoost = 0.011 * exp(-distToFall * distToFall / 650.0);
            float density = baseDensity + mistBoost;

            float vis = sampleShadowVisibility(p);
            float stepScatter = density * stepSize;

            sunAccum += vis * stepScatter;
            skyAccum += stepScatter * 0.22;
            opticalDepth += stepScatter;
          }

          // Screen-space crepuscular rays for distant mountain ridges & cliffs beyond shadow frustum
          float crepuscular = 0.0;
          if (uSunVisibleInFront > 0.01) {
            vec2 deltaUv = (vUv - uSunScreenPos) * (0.72 / 12.0);
            vec2 sampleUv = vUv;
            float illumDecay = 1.0;
            for (int j = 0; j < 12; j++) {
              sampleUv -= deltaUv;
              if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
              float d = texture2D(tDepth, sampleUv).r;
              float skyMask = smoothstep(0.994, 0.9999, d);
              crepuscular += skyMask * illumDecay;
              illumDecay *= 0.88;
            }
            crepuscular /= 12.0;
            float sunHalo = pow(max(0.0, cosTheta), 6.0);
            crepuscular *= sunHalo * uSunVisibleInFront * 0.34;
          }

          vec3 sunScatter = uSunColor * (sunAccum * phase * 2.35 + crepuscular) * uIntensity;
          vec3 skyScatter = uSkyColor * skyAccum * 0.45 * uIntensity;

          float transmittance = exp(-opticalDepth * 0.42 * uIntensity);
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

    if (sunLight.shadow.map && sunLight.shadow.map.texture) {
      u.tShadowMap.value = sunLight.shadow.map.texture;
      u.uHasShadowMap.value = 1.0;
      u.uShadowMatrix.value.copy(sunLight.shadow.matrix);
    } else {
      u.uHasShadowMap.value = 0.0;
    }

    // Project distant sun position into screen UV for crepuscular rays
    camera.getWorldDirection(this.camForward);
    const sunDot = this.camForward.dot(sunDirection);
    if (sunDot > 0.05) {
      this.sunScreenPos
        .copy(camera.position)
        .addScaledVector(sunDirection, 1000)
        .project(camera);
      u.uSunScreenPos.value.set(
        this.sunScreenPos.x * 0.5 + 0.5,
        this.sunScreenPos.y * 0.5 + 0.5
      );
      u.uSunVisibleInFront.value = THREE.MathUtils.smoothstep(sunDot, 0.05, 0.35);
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
