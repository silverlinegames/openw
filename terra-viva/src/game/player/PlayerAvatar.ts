import * as THREE from "three";

/**
 * High-craft articulated 3D Explorer character built with organic LatheGeometry profiles,
 * ranger coat, leather bracers, multi-part hiking boots, expedition pack, and natural stance.
 * Local y = 0.0 sits flush at the bottom of the boot soles (matching physics feetY).
 */
export class PlayerAvatar {
  public group = new THREE.Group();
  private bodyRoot = new THREE.Group();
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

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.rotation.y = Math.PI; // Face North (-Z) on spawn
    this.group.add(this.bodyRoot);

    // Rich PBR materials
    const coatMat = new THREE.MeshStandardMaterial({
      color: 0x265440, // Deep ranger pine green
      roughness: 0.78,
    });
    const tunicMat = new THREE.MeshStandardMaterial({
      color: 0xd6cdb8, // Warm linen inner shirt
      roughness: 0.85,
    });
    const scarfMat = new THREE.MeshStandardMaterial({
      color: 0xb84e30, // Terracotta neck scarf & mantle trim
      roughness: 0.86,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x2f3640, // Charcoal field trousers
      roughness: 0.86,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a21, // Dark saddle leather
      roughness: 0.68,
    });
    const packMat = new THREE.MeshStandardMaterial({
      color: 0x8a6a44, // Canvas rucksack
      roughness: 0.84,
    });
    const bedrollMat = new THREE.MeshStandardMaterial({
      color: 0x485c3b,
      roughness: 0.88,
    });
    const bootSoleMat = new THREE.MeshStandardMaterial({
      color: 0x191b1e,
      roughness: 0.92,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9aa4c,
      roughness: 0.3,
      metalness: 0.8,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xdca780,
      roughness: 0.66,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x342117,
      roughness: 0.82,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7cd4e8,
      roughness: 0.15,
      metalness: 0.4,
    });

    const shadowize = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // 1. Pelvis & Sculpted Coat Skirt (y = 0.72 .. 0.92)
    const pelvis = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.18, 14), pantsMat)
    );
    pelvis.scale.set(1.08, 1, 0.82);
    pelvis.position.y = 0.83;
    this.bodyRoot.add(pelvis);

    this.upperTorso.position.y = 0.90;
    this.bodyRoot.add(this.upperTorso);

    // 2. Organic Sculpted Torso Coat using LatheGeometry
    const coatPoints = [
      new THREE.Vector2(0.01, -0.17),
      new THREE.Vector2(0.20, -0.17), // Flared coat hem
      new THREE.Vector2(0.17, -0.02), // Tapered waist
      new THREE.Vector2(0.185, 0.16), // Ribcage
      new THREE.Vector2(0.215, 0.36), // Broad chest/shoulders
      new THREE.Vector2(0.165, 0.49), // Collar base
      new THREE.Vector2(0.08, 0.52),
    ];
    const coatGeo = new THREE.LatheGeometry(coatPoints, 16);
    const coat = shadowize(new THREE.Mesh(coatGeo, coatMat));
    coat.scale.set(1.12, 1.0, 0.76);
    this.upperTorso.add(coat);

    // Inner linen V-placket
    const placket = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.42, 0.04), tunicMat)
    );
    placket.position.set(0, 0.25, 0.145);
    this.upperTorso.add(placket);

    // Shoulder capelet / mantle & folded hood at back of neck
    const mantle = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.14, 14, 1, true), scarfMat)
    );
    mantle.scale.set(1.12, 1, 0.82);
    mantle.position.y = 0.42;
    this.upperTorso.add(mantle);

    const hoodFold = shadowize(
      new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.048, 8, 16), coatMat)
    );
    hoodFold.rotation.x = Math.PI / 2 + 0.22;
    hoodFold.position.set(0, 0.49, -0.02);
    this.upperTorso.add(hoodFold);

    // Flowing scarf knot & tail
    const scarfCollar = shadowize(
      new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.036, 8, 16), scarfMat)
    );
    scarfCollar.rotation.x = Math.PI / 2 + 0.12;
    scarfCollar.position.set(0, 0.51, 0.015);
    this.upperTorso.add(scarfCollar);

    const scarfTail = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.22, 0.028), scarfMat)
    );
    scarfTail.position.set(0.055, 0.39, 0.145);
    scarfTail.rotation.set(-0.22, 0.1, -0.16);
    this.upperTorso.add(scarfTail);

    // Leather utility belt + brass buckle + side pouch
    const belt = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), leatherMat)
    );
    belt.scale.set(1.12, 1, 0.78);
    belt.position.y = 0.02;
    this.upperTorso.add(belt);

    const buckle = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.052, 0.028), brassMat)
    );
    buckle.position.set(0, 0.02, 0.145);
    this.upperTorso.add(buckle);

    const pouch = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.065), leatherMat)
    );
    pouch.position.set(0.195, -0.02, 0.04);
    this.upperTorso.add(pouch);

    // 3. Detailed Contoured Expedition Rucksack (back -Z)
    const packGroup = new THREE.Group();
    packGroup.position.set(0, 0.26, -0.195);
    this.upperTorso.add(packGroup);

    const mainPack = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.37, 0.16), packMat)
    );
    packGroup.add(mainPack);

    const packFlap = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.11, 0.175), leatherMat)
    );
    packFlap.position.set(0, 0.15, 0);
    packGroup.add(packFlap);

    // Brass buckle clasps on flap
    for (const side of [-1, 1]) {
      const clasp = shadowize(
        new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.05, 0.02), brassMat)
      );
      clasp.position.set(side * 0.085, 0.09, -0.09);
      packGroup.add(clasp);

      const strap = shadowize(
        new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.35, 0.21), leatherMat)
      );
      strap.position.set(side * 0.11, 0.03, 0.11);
      packGroup.add(strap);
    }

    const packPocket = shadowize(
      new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.15, 0.055), leatherMat)
    );
    packPocket.position.set(0, -0.07, -0.09);
    packGroup.add(packPocket);

    const bedroll = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.34, 12), bedrollMat)
    );
    bedroll.rotation.z = Math.PI / 2;
    bedroll.position.set(0, 0.235, 0.01);
    packGroup.add(bedroll);

    // Side canteen flask
    const canteen = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.12, 10), brassMat)
    );
    canteen.position.set(-0.17, -0.08, 0.0);
    packGroup.add(canteen);

    // 4. Sculpted Head, Hair, Explorer Cap & Goggles
    this.headGroup.position.set(0, 0.53, 0.01);
    this.upperTorso.add(this.headGroup);

    const neck = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.075, 0.10, 12), skinMat)
    );
    neck.position.y = 0.03;
    this.headGroup.add(neck);

    const head = shadowize(
      new THREE.Mesh(new THREE.SphereGeometry(0.138, 18, 16), skinMat)
    );
    head.scale.set(0.92, 1.07, 0.96);
    head.position.y = 0.165;
    this.headGroup.add(head);

    // Full hair volume wrapping cleanly around back & sides
    const hairBase = shadowize(
      new THREE.Mesh(new THREE.SphereGeometry(0.146, 18, 16), hairMat)
    );
    hairBase.scale.set(0.96, 1.05, 0.98);
    hairBase.position.set(0, 0.185, -0.025);
    this.headGroup.add(hairBase);

    // Explorer peaked cap + brass-rimmed goggles on brow
    const capCrown = shadowize(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.152, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        coatMat
      )
    );
    capCrown.scale.set(0.98, 0.95, 1.04);
    capCrown.rotation.x = -0.12;
    capCrown.position.set(0, 0.21, -0.005);
    this.headGroup.add(capCrown);

    const capBrim = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.02, 16, 1, false, -0.9, 1.8), leatherMat)
    );
    capBrim.position.set(0, 0.225, 0.055);
    capBrim.rotation.x = 0.18;
    this.headGroup.add(capBrim);

    // Goggle strap & lenses resting above brim
    const goggleStrap = shadowize(
      new THREE.Mesh(new THREE.CylinderGeometry(0.154, 0.154, 0.032, 16), leatherMat)
    );
    goggleStrap.position.set(0, 0.255, -0.005);
    this.headGroup.add(goggleStrap);

    for (const side of [-1, 1]) {
      const rim = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12), brassMat)
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(side * 0.048, 0.26, 0.142);
      this.headGroup.add(rim);

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.028, 12),
        glassMat
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(side * 0.048, 0.26, 0.144);
      this.headGroup.add(lens);
    }

    // Nose & Eyes on front face (+Z)
    const nose = shadowize(
      new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.045, 6), skinMat)
    );
    nose.rotation.x = Math.PI * 0.45;
    nose.position.set(0, 0.155, 0.135);
    this.headGroup.add(nose);

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), eyeMat);
      eye.position.set(side * 0.048, 0.18, 0.122);
      this.headGroup.add(eye);
    }

    // 5. Organic Articulated Arms with Shoulder Pads, Bracers & Sculpted Hands
    const buildArm = (
      shoulderGroup: THREE.Group,
      elbowGroup: THREE.Group,
      side: number
    ) => {
      shoulderGroup.position.set(side * 0.25, 0.43, 0);
      shoulderGroup.rotation.z = side * 0.13; // Natural relaxed outward drape
      this.upperTorso.add(shoulderGroup);

      const shoulderCap = shadowize(
        new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), coatMat)
      );
      shoulderGroup.add(shoulderCap);

      const upperArm = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.052, 0.26, 12), coatMat)
      );
      upperArm.position.y = -0.13;
      shoulderGroup.add(upperArm);

      elbowGroup.position.set(0, -0.26, 0);
      elbowGroup.rotation.x = -0.22; // Natural slight elbow bend
      shoulderGroup.add(elbowGroup);

      const forearm = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.14, 12), coatMat)
      );
      forearm.position.y = -0.07;
      elbowGroup.add(forearm);

      const bracer = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.040, 0.12, 12), leatherMat)
      );
      bracer.position.y = -0.18;
      elbowGroup.add(bracer);

      const hand = shadowize(
        new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), skinMat)
      );
      hand.scale.set(0.85, 1.15, 0.72);
      hand.position.y = -0.265;
      elbowGroup.add(hand);
    };

    buildArm(this.leftShoulder, this.leftElbow, -1);
    buildArm(this.rightShoulder, this.rightElbow, 1);

    // 6. Articulated Legs + Detailed Multi-part Hiking Boots (hip y=0.80 -> sole y=0.0)
    const buildLeg = (
      hipGroup: THREE.Group,
      kneeGroup: THREE.Group,
      side: number
    ) => {
      hipGroup.position.set(side * 0.105, 0.80, 0);
      this.bodyRoot.add(hipGroup);

      const thigh = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.38, 12), pantsMat)
      );
      thigh.position.y = -0.19;
      hipGroup.add(thigh);

      kneeGroup.position.set(0, -0.38, 0);
      hipGroup.add(kneeGroup);

      const shin = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.25, 12), pantsMat)
      );
      shin.position.y = -0.125;
      kneeGroup.add(shin);

      const bootCuff = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.064, 0.05, 12), tunicMat)
      );
      bootCuff.position.y = -0.25;
      kneeGroup.add(bootCuff);

      const bootShaft = shadowize(
        new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.11, 12), leatherMat)
      );
      bootShaft.position.y = -0.31;
      kneeGroup.add(bootShaft);

      const bootFoot = shadowize(
        new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.075, 0.20), leatherMat)
      );
      bootFoot.position.set(0, -0.365, 0.035);
      kneeGroup.add(bootFoot);

      const bootToe = shadowize(
        new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), leatherMat)
      );
      bootToe.scale.set(1.0, 0.65, 1.0);
      bootToe.position.set(0, -0.368, 0.125);
      kneeGroup.add(bootToe);

      const bootSole = shadowize(
        new THREE.Mesh(new THREE.BoxGeometry(0.124, 0.03, 0.235), bootSoleMat)
      );
      bootSole.position.set(0, -0.405, 0.045);
      kneeGroup.add(bootSole);
    };

    buildLeg(this.leftHip, this.leftKnee, -1);
    buildLeg(this.rightHip, this.rightKnee, 1);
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
      this.group.rotation.y += diff * Math.min(1, dt * 12);
    }

    const damp = Math.min(1, dt * 10);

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
      this.bodyRoot.rotation.x = THREE.MathUtils.lerp(
        this.bodyRoot.rotation.x,
        0.04 + sprintFactor * 0.14,
        damp
      );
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
      this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, -0.13, damp);
      this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, 0.13, damp);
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
}
