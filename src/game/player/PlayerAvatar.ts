import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Rigged 3D Explorer character avatar.
 * Converts the static Meshy GLB explorer (`./models/player.glb`) into a smooth
 * 11-bone `THREE.SkinnedMesh` at load time so the character relaxes naturally out
 * of its A-pose and plays expressive idle, walk, sprint, jump, swim, and driving
 * animations (with backpack rigidly attached to the spine!).
 *
 * Local y = 0.0 sits flush at the bottom of the boot soles (matching physics feetY).
 */
export class PlayerAvatar {
  public group = new THREE.Group();
  private bodyRoot = new THREE.Group();
  private glbRoot = new THREE.Group();
  private glbLoaded = false;

  // Rigged GLB bones
  private gHips?: THREE.Bone;
  private gSpine?: THREE.Bone;
  private gHead?: THREE.Bone;
  private gLeftShoulder?: THREE.Bone;
  private gLeftElbow?: THREE.Bone;
  private gRightShoulder?: THREE.Bone;
  private gRightElbow?: THREE.Bone;
  private gLeftHip?: THREE.Bone;
  private gLeftKnee?: THREE.Bone;
  private gRightHip?: THREE.Bone;
  private gRightKnee?: THREE.Bone;

  // Procedural fallback rig joints
  private upperTorso = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftShoulder = new THREE.Group();
  private leftElbow = new THREE.Group();
  private rightShoulder = new THREE.Group();
  private rightElbow = new THREE.Group();
  private leftHip = new THREE.Group();
  private leftKnee = new THREE.Group();
  private rightHip = new THREE.Group();
  private rightKnee = new THREE.Group();

  private walkPhase = 0;
  private idlePhase = 0;
  private swimBlend = 0;
  private airBlend = 0;
  private moveBlend = 0;

  // Base resting angles that smoothly drop the GLB's wide A-pose arms to the sides
  // GLB faces +Z: +X is character's LEFT, -X is character's RIGHT.
  // Negative Z rotation lowers +X arm; Positive Z rotation lowers -X arm.
  private readonly leftArmRestZ = -0.68;
  private readonly rightArmRestZ = 0.68;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.rotation.y = Math.PI; // Face North (-Z) on spawn
    this.group.add(this.bodyRoot);
    this.glbRoot.visible = false;
    this.group.add(this.glbRoot);

    this.buildFallbackAvatar();
    this.loadAndRigGlbModel();
  }

  /**
   * Loads `player.glb`, normalizes it to 1.82m with feet at y = 0, builds an 11-bone
   * anatomical skeleton matched to the explorer's silhouette, and computes smooth
   * blended vertex skin weights (keeping the backpack locked rigidly to the spine).
   */
  private loadAndRigGlbModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      "./models/player.glb",
      (gltf) => {
        let sourceMesh: THREE.Mesh | null = null;
        gltf.scene.traverse((obj) => {
          if (!sourceMesh && (obj as THREE.Mesh).isMesh) {
            sourceMesh = obj as THREE.Mesh;
          }
        });

        if (!sourceMesh) {
          console.warn("player.glb contains no mesh");
          return;
        }

        const mesh = sourceMesh as THREE.Mesh;
        const geo = mesh.geometry.clone();

        // Bake any node transform directly into vertex space before skinning
        mesh.updateWorldMatrix(true, false);
        geo.applyMatrix4(mesh.matrixWorld);
        geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        bb.getSize(size);
        bb.getCenter(center);

        // Normalize to 1.82m tall with feet exactly on y = 0, centered on X
        const targetHeight = 1.82;
        const scale = size.y > 0.01 ? targetHeight / size.y : 1.0;
        const shiftX = -center.x;
        const shiftY = -bb.min.y;
        const shiftZ = -0.095; // Place torso centerline near local z = 0

        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          pos.setXYZ(
            i,
            (pos.getX(i) + shiftX) * scale,
            (pos.getY(i) + shiftY) * scale,
            (pos.getZ(i) + shiftZ) * scale
          );
        }
        pos.needsUpdate = true;
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        // ---- Build 11-bone hierarchy in normalized 1.82m space ----
        // Raw GLB scale factor is ~0.958 (1.82 / 1.90)
        const s = (v: number) => v * scale;

        const hips = new THREE.Bone();
        hips.name = "hips";
        hips.position.set(0, s(0.87), s(0.105 + shiftZ));

        const spine = new THREE.Bone();
        spine.name = "spine";
        spine.position.set(0, s(0.13), s(-0.025));
        hips.add(spine);

        const head = new THREE.Bone();
        head.name = "head";
        head.position.set(0, s(0.59), s(-0.01));
        spine.add(head);

        // Arms cleanly separated from torso & backpack
        const leftShoulder = new THREE.Bone();
        leftShoulder.name = "leftShoulder";
        leftShoulder.position.set(s(0.225), s(0.39), s(-0.01));
        spine.add(leftShoulder);

        const leftElbow = new THREE.Bone();
        leftElbow.name = "leftElbow";
        leftElbow.position.set(s(0.215), s(-0.20), s(-0.005));
        leftShoulder.add(leftElbow);

        const rightShoulder = new THREE.Bone();
        rightShoulder.name = "rightShoulder";
        rightShoulder.position.set(s(-0.225), s(0.39), s(-0.01));
        spine.add(rightShoulder);

        const rightElbow = new THREE.Bone();
        rightElbow.name = "rightElbow";
        rightElbow.position.set(s(-0.215), s(-0.20), s(-0.005));
        rightShoulder.add(rightElbow);

        // Legs cleanly separated from pelvis
        const leftHip = new THREE.Bone();
        leftHip.name = "leftHip";
        leftHip.position.set(s(0.13), s(-0.04), s(0.015));
        hips.add(leftHip);

        const leftKnee = new THREE.Bone();
        leftKnee.name = "leftKnee";
        leftKnee.position.set(s(-0.005), s(-0.37), s(-0.005));
        leftHip.add(leftKnee);

        const rightHip = new THREE.Bone();
        rightHip.name = "rightHip";
        rightHip.position.set(s(-0.13), s(-0.04), s(0.015));
        hips.add(rightHip);

        const rightKnee = new THREE.Bone();
        rightKnee.name = "rightKnee";
        rightKnee.position.set(s(0.005), s(-0.37), s(-0.005));
        rightHip.add(rightKnee);

        const bones = [
          hips,          // 0
          spine,         // 1
          head,          // 2
          leftShoulder,  // 3
          leftElbow,     // 4
          rightShoulder, // 5
          rightElbow,    // 6
          leftHip,       // 7
          leftKnee,      // 8
          rightHip,      // 9
          rightKnee,     // 10
        ];

        // Compute normalized thresholds in scaled space
        const yPelvis = s(0.87);
        const ySpineBlend = s(1.01);
        const yKnee = s(0.49);
        const yNeckLow = s(1.56);
        const yNeckHigh = s(1.66);
        const xArmIn = s(0.205);
        const xArmFull = s(0.275);
        const xElbowLow = s(0.415);
        const xElbowHigh = s(0.495);
        const zBackpackCutoff = s(-0.095 + shiftZ);

        const smooth = (a: number, b: number, x: number) => {
          const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
          return t * t * (3 - 2 * t);
        };

        const skinIndices = new Uint16Array(pos.count * 4);
        const skinWeights = new Float32Array(pos.count * 4);

        const assign = (
          idx: number,
          b0: number,
          w0: number,
          b1 = 0,
          w1 = 0,
          b2 = 0,
          w2 = 0
        ) => {
          const sum = w0 + w1 + w2 || 1;
          const o = idx * 4;
          skinIndices[o] = b0;
          skinIndices[o + 1] = b1;
          skinIndices[o + 2] = b2;
          skinIndices[o + 3] = 0;
          skinWeights[o] = w0 / sum;
          skinWeights[o + 1] = w1 / sum;
          skinWeights[o + 2] = w2 / sum;
          skinWeights[o + 3] = 0;
        };

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const ax = Math.abs(x);

          // 1. Lower body (legs & boots)
          if (y < yPelvis) {
            const isLeft = x >= 0;
            const bHip = isLeft ? 7 : 9;
            const bKnee = isLeft ? 8 : 10;

            // Blend knee smoothly around yKnee
            const wKnee = 1.0 - smooth(yKnee - s(0.065), yKnee + s(0.065), y);
            // Blend hip smoothly into pelvis near crotch/belt
            const wHips = smooth(yPelvis - s(0.11), yPelvis, y);
            // Also blend across centerline near crotch so pants stretch smoothly
            const wCenter = 1.0 - smooth(0.0, s(0.055), ax);
            const pelvisAmt = Math.max(wHips, wCenter * smooth(yPelvis - s(0.16), yPelvis - s(0.03), y));

            const legAmt = Math.max(0, 1.0 - pelvisAmt);
            assign(i, bHip, legAmt * (1.0 - wKnee), bKnee, legAmt * wKnee, 0, pelvisAmt);
            continue;
          }

          // 2. Head & cap (never touch backpack)
          if (y >= yNeckLow && z > zBackpackCutoff) {
            const wHead = smooth(yNeckLow, yNeckHigh, y);
            assign(i, 2, wHead, 1, 1.0 - wHead);
            continue;
          }

          // 3. Arms (strictly exclude backpack at back z < zBackpackCutoff)
          if (ax > xArmIn && y < s(1.52) && z > zBackpackCutoff) {
            const isLeft = x >= 0;
            const bSh = isLeft ? 3 : 5;
            const bEl = isLeft ? 4 : 6;
            const wArm = smooth(xArmIn, xArmFull, ax);
            const wEl = smooth(xElbowLow, xElbowHigh, ax);
            assign(i, bSh, wArm * (1.0 - wEl), bEl, wArm * wEl, 1, 1.0 - wArm);
            continue;
          }

          // 4. Torso, vest & backpack (rigidly tied to spine with smooth waist blend)
          const wSpine = smooth(yPelvis - s(0.02), ySpineBlend, y);
          assign(i, 1, wSpine, 0, 1.0 - wSpine);
        }

        geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
        geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));

        // Clone material cleanly and ensure skinning & soft natural shading
        const origMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
        const skinnedMat = origMat.clone();
        skinnedMat.envMapIntensity = 0.62;
        skinnedMat.roughness = Math.max(0.55, skinnedMat.roughness ?? 0.72);
        skinnedMat.needsUpdate = true;

        const skinned = new THREE.SkinnedMesh(geo, skinnedMat);
        skinned.castShadow = true;
        skinned.receiveShadow = true;
        skinned.frustumCulled = false; // Prevent popping during poses

        skinned.add(hips);
        const skeleton = new THREE.Skeleton(bones);
        skinned.bind(skeleton);

        // Save bone refs
        this.gHips = hips;
        this.gSpine = spine;
        this.gHead = head;
        this.gLeftShoulder = leftShoulder;
        this.gLeftElbow = leftElbow;
        this.gRightShoulder = rightShoulder;
        this.gRightElbow = rightElbow;
        this.gLeftHip = leftHip;
        this.gLeftKnee = leftKnee;
        this.gRightHip = rightHip;
        this.gRightKnee = rightKnee;

        // Apply relaxed resting pose immediately so character never flashes in A-pose
        leftShoulder.rotation.set(0.06, 0, this.leftArmRestZ);
        rightShoulder.rotation.set(0.06, 0, this.rightArmRestZ);
        leftElbow.rotation.set(-0.26, 0, 0);
        rightElbow.rotation.set(-0.26, 0, 0);

        this.glbRoot.add(skinned);
        this.glbRoot.visible = true;
        this.bodyRoot.visible = false;
        this.glbLoaded = true;
      },
      undefined,
      (err) => {
        console.warn("Could not load/rig player.glb, keeping fallback avatar:", err);
      }
    );
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    velocity: THREE.Vector3,
    isGrounded: boolean,
    isSwimming: boolean,
    visible: boolean
  ): void {
    this.group.visible = visible;
    this.group.rotation.x = 0;
    this.group.rotation.z = 0;
    this.group.position.set(playerPos.x, playerPos.y - 0.88, playerPos.z);

    const horizSpeed = Math.hypot(velocity.x, velocity.z);
    if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(velocity.x, velocity.z);
      let diff = targetYaw - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(1, dt * 13);
    }

    const damp = Math.min(1, dt * 11);

    if (this.glbLoaded && this.gHips && this.gSpine && this.gHead &&
        this.gLeftShoulder && this.gLeftElbow && this.gRightShoulder && this.gRightElbow &&
        this.gLeftHip && this.gLeftKnee && this.gRightHip && this.gRightKnee) {
      this.glbRoot.scale.setScalar(1.0);
      this.glbRoot.position.set(0, 0, 0);
      this.glbRoot.rotation.set(0, 0, 0);

      // Smooth state blending prevents jerky snapping between idle, walk, jump & swim
      const targetMove = isGrounded && !isSwimming ? Math.min(1, horizSpeed / 5.5) : 0;
      const targetSprint = isGrounded && !isSwimming ? Math.max(0, Math.min(1, (horizSpeed - 6.0) / 4.2)) : 0;
      this.moveBlend = THREE.MathUtils.lerp(this.moveBlend, targetMove, damp);
      this.swimBlend = THREE.MathUtils.lerp(this.swimBlend, isSwimming ? 1 : 0, Math.min(1, dt * 7));
      this.airBlend = THREE.MathUtils.lerp(this.airBlend, !isGrounded && !isSwimming ? 1 : 0, Math.min(1, dt * 9));

      this.idlePhase += dt * 1.9;
      if (horizSpeed > 0.25 || isSwimming) {
        const freq = isSwimming ? 4.8 + horizSpeed * 0.65 : 5.4 + horizSpeed * 0.88;
        this.walkPhase += dt * freq;
      }

      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);
      const strideAmp = 0.56 + targetSprint * 0.30;
      const armAmp = 0.52 + targetSprint * 0.38;

      if (this.swimBlend > 0.35) {
        // Freestyle swimming stroke
        this.gHips.position.y = THREE.MathUtils.lerp(this.gHips.position.y, 1.24 + s * 0.04, damp);
        this.gHips.rotation.set(1.22, s * 0.14, 0);
        this.gSpine.rotation.set(0.06, -s * 0.22, 0);
        this.gHead.rotation.set(-0.78, s * 0.10, 0);

        this.gLeftShoulder.rotation.set(-2.1 + s * 1.0, 0, -0.35);
        this.gRightShoulder.rotation.set(-2.1 - s * 1.0, 0, 0.35);
        this.gLeftElbow.rotation.set(-0.35, 0, 0);
        this.gRightElbow.rotation.set(-0.35, 0, 0);

        this.gLeftHip.rotation.set(-s * 0.42, 0, 0);
        this.gRightHip.rotation.set(s * 0.42, 0, 0);
        this.gLeftKnee.rotation.set(0.28 + Math.max(0, s) * 0.22, 0, 0);
        this.gRightKnee.rotation.set(0.28 + Math.max(0, -s) * 0.22, 0, 0);
      } else if (this.airBlend > 0.45) {
        // Athletic mid-air jump/fall pose
        this.gHips.position.y = THREE.MathUtils.lerp(this.gHips.position.y, 0.85, damp);
        this.gHips.rotation.set(0.10, 0, 0);
        this.gSpine.rotation.set(0.08, 0, 0);
        this.gHead.rotation.set(-0.08, 0, 0);

        this.gLeftShoulder.rotation.set(-0.55, 0, this.leftArmRestZ + 0.18);
        this.gRightShoulder.rotation.set(0.32, 0, this.rightArmRestZ - 0.18);
        this.gLeftElbow.rotation.set(-0.55, 0, 0);
        this.gRightElbow.rotation.set(-0.42, 0, 0);

        this.gLeftHip.rotation.set(-0.52, 0, 0);
        this.gLeftKnee.rotation.set(0.86, 0, 0);
        this.gRightHip.rotation.set(0.26, 0, 0);
        this.gRightKnee.rotation.set(0.38, 0, 0);
      } else {
        // Blended Idle <-> Walk <-> Sprint grounded locomotion
        const mb = this.moveBlend;
        const breathe = Math.sin(this.idlePhase);
        const look = Math.sin(this.idlePhase * 0.42) * 0.08;

        // Hips vertical bob (subtle breathing at idle, crisp double-bounce per stride when walking)
        const walkBob = Math.abs(c) * (0.042 + targetSprint * 0.035);
        const idleBob = breathe * 0.012;
        this.gHips.position.y = THREE.MathUtils.lerp(
          this.gHips.position.y,
          0.835 + idleBob * (1 - mb) + walkBob * mb,
          Math.min(1, dt * 16)
        );
        this.gHips.rotation.set(
          (0.04 + targetSprint * 0.11) * mb,
          s * 0.09 * mb,
          c * 0.028 * mb
        );

        // Counter-twist torso + gentle breathing chest lift
        this.gSpine.rotation.set(
          (0.02 + targetSprint * 0.10) * mb + breathe * 0.018 * (1 - mb),
          -s * (0.11 + targetSprint * 0.06) * mb,
          -c * 0.024 * mb
        );

        // Stabilized head looking forward with natural idle glance
        this.gHead.rotation.set(
          -0.04 * mb - breathe * 0.014 * (1 - mb),
          s * 0.05 * mb + look * (1 - mb),
          0
        );

        // Arms naturally dropped at sides (relaxed A-pose fix!) + crisp swing opposite legs
        const armSwingL = -s * armAmp * mb;
        const armSwingR = s * armAmp * mb;
        const idleArmSway = breathe * 0.028 * (1 - mb);

        this.gLeftShoulder.rotation.set(
          0.05 + armSwingL + idleArmSway,
          0,
          this.leftArmRestZ - 0.04 * mb
        );
        this.gRightShoulder.rotation.set(
          0.05 + armSwingR - idleArmSway,
          0,
          this.rightArmRestZ + 0.04 * mb
        );
        this.gLeftElbow.rotation.set(
          -0.24 - targetSprint * 0.65 * mb + Math.min(0, armSwingL) * 0.35,
          0,
          0
        );
        this.gRightElbow.rotation.set(
          -0.24 - targetSprint * 0.65 * mb + Math.min(0, armSwingR) * 0.35,
          0,
          0
        );

        // Legs: natural stride with heel lift & knee bend
        const legL = s * strideAmp * mb;
        const legR = -s * strideAmp * mb;
        this.gLeftHip.rotation.set(legL, 0, -0.02 * (1 - mb));
        this.gRightHip.rotation.set(legR, 0, 0.02 * (1 - mb));

        const kneeL = Math.max(0.03, (-c * 0.56 + 0.30) * mb + 0.04 * (1 - mb));
        const kneeR = Math.max(0.03, (c * 0.56 + 0.30) * mb + 0.04 * (1 - mb));
        this.gLeftKnee.rotation.set(kneeL, 0, 0);
        this.gRightKnee.rotation.set(kneeR, 0, 0);
      }
      return;
    }

    // ---- Fallback procedural avatar update ----
    if (isSwimming) {
      this.walkPhase += dt * (4.6 + horizSpeed * 0.7);
      this.bodyRoot.position.y = THREE.MathUtils.lerp(this.bodyRoot.position.y, 0.35, damp);
      this.bodyRoot.rotation.x = THREE.MathUtils.lerp(this.bodyRoot.rotation.x, 1.05, dt * 6);
      this.upperTorso.rotation.y = Math.sin(this.walkPhase) * 0.22;
      const stroke = Math.sin(this.walkPhase) * 1.1;
      this.leftShoulder.rotation.x = -1.65 + stroke;
      this.rightShoulder.rotation.x = -1.65 - stroke;
      this.leftElbow.rotation.x = -0.35;
      this.rightElbow.rotation.x = -0.35;
      this.leftHip.rotation.x = -stroke * 0.45;
      this.rightHip.rotation.x = stroke * 0.45;
      this.leftKnee.rotation.x = 0.28;
      this.rightKnee.rotation.x = 0.28;
    } else if (!isGrounded) {
      this.bodyRoot.position.y = THREE.MathUtils.lerp(this.bodyRoot.position.y, 0.0, damp);
      this.bodyRoot.rotation.x = THREE.MathUtils.lerp(this.bodyRoot.rotation.x, 0.08, damp);
      this.upperTorso.rotation.y = THREE.MathUtils.lerp(this.upperTorso.rotation.y, 0, damp);
      this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, -0.55, damp);
      this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, 0.45, damp);
      this.leftElbow.rotation.x = -0.45;
      this.rightElbow.rotation.x = -0.45;
      this.leftHip.rotation.x = THREE.MathUtils.lerp(this.leftHip.rotation.x, -0.45, damp);
      this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, 0.75, damp);
      this.rightHip.rotation.x = THREE.MathUtils.lerp(this.rightHip.rotation.x, 0.28, damp);
      this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, 0.3, damp);
    } else if (horizSpeed > 0.25) {
      const sprintFactor = Math.min(1, horizSpeed / 9.5);
      this.walkPhase += dt * (4.2 + horizSpeed * 1.15);
      const s = Math.sin(this.walkPhase);
      const stride = 0.55 + sprintFactor * 0.35;
      this.bodyRoot.position.y = Math.abs(Math.cos(this.walkPhase)) * (0.03 + sprintFactor * 0.035);
      this.bodyRoot.rotation.x = THREE.MathUtils.lerp(this.bodyRoot.rotation.x, 0.04 + sprintFactor * 0.14, damp);
      this.upperTorso.rotation.y = -s * (0.08 + sprintFactor * 0.08);
      this.headGroup.rotation.y = s * 0.06;
      this.leftHip.rotation.x = s * stride;
      this.rightHip.rotation.x = -s * stride;
      this.leftKnee.rotation.x = Math.max(0.05, -Math.cos(this.walkPhase) * 0.65 + 0.25);
      this.rightKnee.rotation.x = Math.max(0.05, Math.cos(this.walkPhase) * 0.65 + 0.25);
      this.leftShoulder.rotation.x = -s * stride * 0.85;
      this.rightShoulder.rotation.x = s * stride * 0.85;
      this.leftElbow.rotation.x = -0.35 - sprintFactor * 0.45 + Math.max(0, s) * 0.2;
      this.rightElbow.rotation.x = -0.35 - sprintFactor * 0.45 + Math.max(0, -s) * 0.2;
    } else {
      this.idlePhase += dt * 1.8;
      this.bodyRoot.position.y = Math.sin(this.idlePhase) * 0.012;
      this.bodyRoot.rotation.x = THREE.MathUtils.lerp(this.bodyRoot.rotation.x, 0, damp);
      this.upperTorso.rotation.y = THREE.MathUtils.lerp(this.upperTorso.rotation.y, 0, damp);
      this.headGroup.rotation.y = Math.sin(this.idlePhase * 0.45) * 0.06;
      this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, 0.04, damp);
      this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, -0.04, damp);
      this.leftElbow.rotation.x = THREE.MathUtils.lerp(this.leftElbow.rotation.x, -0.22, damp);
      this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, -0.22, damp);
      this.leftHip.rotation.x = THREE.MathUtils.lerp(this.leftHip.rotation.x, 0, damp);
      this.rightHip.rotation.x = THREE.MathUtils.lerp(this.rightHip.rotation.x, 0, damp);
      this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, 0.04, damp);
      this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, 0.04, damp);
    }
  }

  /**
   * Positions the character cleanly inside the driver's seat gripping the steering wheel.
   */
  public setDrivingPose(
    seatPos: THREE.Vector3,
    carQuat: THREE.Quaternion,
    visible: boolean
  ): void {
    this.group.visible = visible;
    if (!visible) return;

    this.group.position.copy(seatPos);
    this.group.quaternion.copy(carQuat);
    this.group.rotateY(Math.PI);

    if (
      this.glbLoaded &&
      this.gHips &&
      this.gSpine &&
      this.gHead &&
      this.gLeftShoulder &&
      this.gRightShoulder &&
      this.gLeftElbow &&
      this.gRightElbow &&
      this.gLeftHip &&
      this.gRightHip &&
      this.gLeftKnee &&
      this.gRightKnee
    ) {
      this.glbRoot.scale.setScalar(0.84);
      this.glbRoot.position.set(0, -0.58, 0.04);
      this.glbRoot.rotation.set(0, 0, 0);
      this.gHips.position.y = 0.84;
      this.gHips.rotation.set(-0.1, 0, 0);
      this.gSpine.rotation.set(-0.08, 0, 0);
      this.gHead.rotation.set(0.12, 0, 0);
      this.gLeftHip.rotation.set(-1.32, 0, 0);
      this.gRightHip.rotation.set(-1.32, 0, 0);
      this.gLeftKnee.rotation.set(1.22, 0, 0);
      this.gRightKnee.rotation.set(1.22, 0, 0);
      this.gLeftShoulder.rotation.set(-1.05, 0, this.leftArmRestZ + 0.14);
      this.gRightShoulder.rotation.set(-1.05, 0, this.rightArmRestZ - 0.14);
      this.gLeftElbow.rotation.set(-0.42, 0, 0);
      this.gRightElbow.rotation.set(-0.42, 0, 0);
      return;
    }

    this.bodyRoot.position.y = -0.82;
    this.bodyRoot.rotation.x = -0.12;
    this.upperTorso.rotation.y = 0;
    this.headGroup.rotation.y = 0;
    this.leftHip.rotation.x = -1.32;
    this.rightHip.rotation.x = -1.32;
    this.leftKnee.rotation.x = 1.25;
    this.rightKnee.rotation.x = 1.25;
    this.leftShoulder.rotation.set(-0.92, 0, -0.08);
    this.rightShoulder.rotation.set(-0.92, 0, 0.08);
    this.leftElbow.rotation.x = -0.35;
    this.rightElbow.rotation.x = -0.35;
  }

  /** Lightweight procedural explorer retained only until player.glb finishes decoding */
  private buildFallbackAvatar(): void {
    const coatMat = new THREE.MeshStandardMaterial({ color: 0x265440, roughness: 0.78 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.86 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.84 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdca780, roughness: 0.66 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1e4434, roughness: 0.8 });

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), pantsMat);
    pelvis.position.y = 0.84;
    pelvis.castShadow = true;
    this.bodyRoot.add(pelvis);

    this.upperTorso.position.y = 0.92;
    this.bodyRoot.add(this.upperTorso);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.24), coatMat);
    torso.position.y = 0.25;
    torso.castShadow = true;
    this.upperTorso.add(torso);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.18), packMat);
    pack.position.set(0, 0.26, -0.2);
    pack.castShadow = true;
    this.upperTorso.add(pack);

    this.headGroup.position.set(0, 0.54, 0);
    this.upperTorso.add(this.headGroup);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
    head.position.y = 0.14;
    head.castShadow = true;
    this.headGroup.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
    cap.position.y = 0.15;
    this.headGroup.add(cap);

    const makeArm = (sh: THREE.Group, el: THREE.Group, sx: number) => {
      sh.position.set(sx * 0.24, 0.45, 0);
      this.upperTorso.add(sh);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.28, 10), coatMat);
      upper.position.y = -0.14;
      sh.add(upper);
      el.position.y = -0.28;
      sh.add(el);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.25, 10), coatMat);
      fore.position.y = -0.125;
      el.add(fore);
    };
    makeArm(this.leftShoulder, this.leftElbow, 1);
    makeArm(this.rightShoulder, this.rightElbow, -1);

    const makeLeg = (hip: THREE.Group, knee: THREE.Group, sx: number) => {
      hip.position.set(sx * 0.1, 0.78, 0);
      this.bodyRoot.add(hip);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.068, 0.4, 10), pantsMat);
      thigh.position.y = -0.2;
      hip.add(thigh);
      knee.position.y = -0.4;
      hip.add(knee);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.38, 10), pantsMat);
      shin.position.y = -0.19;
      knee.add(shin);
    };
    makeLeg(this.leftHip, this.leftKnee, 1);
    makeLeg(this.rightHip, this.rightKnee, -1);
  }
}
