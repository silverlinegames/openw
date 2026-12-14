import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { PhysicsWorld } from "../physics/PhysicsWorld";
import { clamp } from "../terrain/noise";
import { getTerrainHeight, WATER_LEVEL } from "../terrain/worldData";

interface WheelSpec {
  localPos: THREE.Vector3;
  isFront: boolean;
  mountGroup: THREE.Group;
  spinGroup: THREE.Group;
  prevCompression: number;
  spinAngle: number;
}

interface TireDust {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
}

export class VehicleSystem {
  public group = new THREE.Group();
  public body!: RAPIER.RigidBody;
  public collider!: RAPIER.Collider;

  public isOccupied = false;
  public headlightsOn = false;
  public speedKmh = 0;
  public onWaterSplash?: (x: number, z: number, strength: number) => void;
  private wasInWater = false;
  private waterSplashTimer = 0;

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private chassisVisual = new THREE.Group();
  private steeringWheel = new THREE.Group();
  private brakeLightsMat!: THREE.MeshStandardMaterial;
  private headlightMat!: THREE.MeshStandardMaterial;
  private headSpotLeft!: THREE.SpotLight;
  private headSpotRight!: THREE.SpotLight;

  private wheels: WheelSpec[] = [];
  private steerAngle = 0;
  private dustParticles: TireDust[] = [];
  private dustGeo = new THREE.DodecahedronGeometry(0.18, 0);
  private dustMat = new THREE.MeshStandardMaterial({
    color: 0xa69880,
    transparent: true,
    opacity: 0.48,
    roughness: 0.95,
    depthWrite: false,
  });
  private dustTimer = 0;

  private readonly wheelRadius = 0.42;
  private readonly restLength = 0.54;
  private readonly spawnPos = new THREE.Vector3(-9, 6, 44);

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;
    scene.add(this.group);
    this.group.add(this.chassisVisual);
    this.buildCarModel();
    this.initPhysics();
  }

  private buildCarModel(): void {
    // High-craft metallic Sunset Terracotta & Matte Obsidian 4x4 Cruiser
    const bodyPaintMat = new THREE.MeshPhysicalMaterial({
      color: 0xc84b26,
      metalness: 0.42,
      roughness: 0.24,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      roughness: 0.72,
      metalness: 0.15,
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xd4dae2,
      roughness: 0.25,
      metalness: 0.85,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x17191c,
      roughness: 0.9,
      metalness: 0.05,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x8c5a34,
      roughness: 0.72,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9cd2e6,
      transparent: true,
      opacity: 0.46,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
    });
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: 0xffe6a8,
      emissiveIntensity: 0.6,
      roughness: 0.15,
    });
    this.brakeLightsMat = new THREE.MeshStandardMaterial({
      color: 0xd92626,
      emissive: 0x991111,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });

    const addPart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.chassisVisual.add(m);
      return m;
    };

    // 1. Main Sculpted Lower Tub & Cabin Sides (-Z is forward!)
    addPart(new THREE.BoxGeometry(1.78, 0.44, 3.82), bodyPaintMat, 0, 0.18, 0);
    // Front engine hood (sloped slightly downward toward -Z)
    addPart(new THREE.BoxGeometry(1.66, 0.26, 1.32), bodyPaintMat, 0, 0.46, -1.18, 0.07);
    // Hood air intake scoop
    addPart(new THREE.BoxGeometry(0.62, 0.08, 0.46), trimMat, 0, 0.59, -1.06, 0.07);
    // Rear cargo bed walls & tailgate
    addPart(new THREE.BoxGeometry(1.74, 0.34, 1.05), bodyPaintMat, 0, 0.52, 1.32);

    // Matte black chassis underbody & front/rear off-road bumpers
    addPart(new THREE.BoxGeometry(1.56, 0.18, 3.92), trimMat, 0, -0.06, 0);
    addPart(new THREE.BoxGeometry(1.88, 0.22, 0.24), trimMat, 0, 0.08, -1.94);
    addPart(new THREE.BoxGeometry(1.88, 0.22, 0.22), trimMat, 0, 0.08, 1.94);
    // Brushed aluminum front skid plate & bull bar
    addPart(new THREE.BoxGeometry(1.02, 0.24, 0.1), alloyMat, 0, -0.02, -1.98, -0.45);
    addPart(new THREE.CylinderGeometry(0.035, 0.035, 1.12, 10), alloyMat, 0, 0.36, -2.02, 0, 0, Math.PI / 2);

    // Side rock sliders / step bars & flared wheel arches
    for (const side of [-1, 1]) {
      addPart(new THREE.BoxGeometry(0.16, 0.08, 1.68), trimMat, side * 0.94, -0.04, 0.0);
      // Side mirrors
      addPart(new THREE.BoxGeometry(0.18, 0.11, 0.09), trimMat, side * 0.99, 0.72, -0.66);
      // Wheel arch fenders (front & rear)
      for (const wz of [-1.26, 1.26]) {
        addPart(new THREE.BoxGeometry(0.24, 0.14, 0.92), trimMat, side * 0.88, 0.46, wz);
        addPart(new THREE.BoxGeometry(0.22, 0.32, 0.14), trimMat, side * 0.88, 0.30, wz - 0.44, 0.42);
        addPart(new THREE.BoxGeometry(0.22, 0.32, 0.14), trimMat, side * 0.88, 0.30, wz + 0.44, -0.42);
      }
    }

    // 2. Front Grille, Headlights & Rear Taillights
    addPart(new THREE.BoxGeometry(1.16, 0.28, 0.08), trimMat, 0, 0.28, -1.91);
    for (let s = -2; s <= 2; s++) {
      addPart(new THREE.BoxGeometry(0.04, 0.22, 0.1), alloyMat, s * 0.2, 0.28, -1.92);
    }

    for (const side of [-1, 1]) {
      // Round projector headlights
      addPart(
        new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14),
        this.headlightMat,
        side * 0.72,
        0.30,
        -1.91,
        Math.PI / 2
      );
      // Rear vertical taillights
      addPart(
        new THREE.BoxGeometry(0.14, 0.24, 0.08),
        this.brakeLightsMat,
        side * 0.76,
        0.34,
        1.91
      );
    }

    // Dual Spotlight headlight beams
    this.headSpotLeft = new THREE.SpotLight(0xfff1d4, 0, 48, Math.PI * 0.22, 0.45, 1.4);
    this.headSpotLeft.position.set(-0.72, 0.32, -1.96);
    const targetL = new THREE.Object3D();
    targetL.position.set(-0.9, -0.5, -16);
    this.chassisVisual.add(targetL);
    this.headSpotLeft.target = targetL;
    this.chassisVisual.add(this.headSpotLeft);

    this.headSpotRight = new THREE.SpotLight(0xfff1d4, 0, 48, Math.PI * 0.22, 0.45, 1.4);
    this.headSpotRight.position.set(0.72, 0.32, -1.96);
    const targetR = new THREE.Object3D();
    targetR.position.set(0.9, -0.5, -16);
    this.chassisVisual.add(targetR);
    this.headSpotRight.target = targetR;
    this.chassisVisual.add(this.headSpotRight);

    // 3. Windshield Frame, Glass, Roll-Cage & Roof Rack
    addPart(new THREE.BoxGeometry(1.56, 0.56, 0.05), glassMat, 0, 0.80, -0.54, -0.26);
    addPart(new THREE.BoxGeometry(1.66, 0.07, 0.08), trimMat, 0, 1.07, -0.47, -0.26);
    for (const side of [-1, 1]) {
      // A-pillars
      addPart(new THREE.CylinderGeometry(0.036, 0.04, 0.62, 8), trimMat, side * 0.80, 0.80, -0.54, -0.26);
      // Rear B/C roll-cage bars & roof rails
      addPart(new THREE.CylinderGeometry(0.036, 0.036, 0.66, 8), trimMat, side * 0.78, 0.86, 0.88, 0.16);
      addPart(new THREE.CylinderGeometry(0.034, 0.034, 1.42, 8), trimMat, side * 0.78, 1.12, 0.18, Math.PI / 2);
    }
    // Roof crossbar + twin auxiliary off-road LED pods
    addPart(new THREE.CylinderGeometry(0.036, 0.036, 1.56, 8), trimMat, 0, 1.12, -0.35, 0, 0, Math.PI / 2);
    for (const side of [-1, 1]) {
      addPart(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10), trimMat, side * 0.38, 1.19, -0.35, Math.PI / 2);
      addPart(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 10), this.headlightMat, side * 0.38, 1.19, -0.36, Math.PI / 2);
    }

    // 4. Interior Seats, Dashboard & Animated Steering Wheel
    addPart(new THREE.BoxGeometry(1.48, 0.24, 0.34), trimMat, 0, 0.44, -0.46);
    for (const side of [-1, 1]) {
      // Bucket seat base & backrest
      addPart(new THREE.BoxGeometry(0.48, 0.14, 0.50), leatherMat, side * 0.40, 0.28, 0.18);
      addPart(new THREE.BoxGeometry(0.46, 0.56, 0.14), leatherMat, side * 0.40, 0.58, 0.40, -0.15);
      addPart(new THREE.BoxGeometry(0.24, 0.16, 0.12), leatherMat, side * 0.40, 0.89, 0.45);
    }

    // Steering wheel on left driver side (-0.40)
    this.steeringWheel.position.set(-0.40, 0.58, -0.26);
    this.steeringWheel.rotation.x = 0.48;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 8, 18), trimMat);
    const swBar = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.03, 0.02), alloyMat);
    this.steeringWheel.add(swRim, swBar);
    this.chassisVisual.add(this.steeringWheel);

    // 5. Rear-Mounted Spare Off-Road Tire
    const spareGroup = this.createWheelVisual(0.38, 0.22, tireMat, alloyMat);
    spareGroup.position.set(0, 0.52, 1.98);
    spareGroup.rotation.y = Math.PI / 2;
    this.chassisVisual.add(spareGroup);

    // 6. 4 Articulated Off-Road Wheels
    const wheelOffsets: { pos: [number, number, number]; isFront: boolean }[] = [
      { pos: [-0.88, -0.05, -1.26], isFront: true },
      { pos: [0.88, -0.05, -1.26], isFront: true },
      { pos: [-0.88, -0.05, 1.26], isFront: false },
      { pos: [0.88, -0.05, 1.26], isFront: false },
    ];

    for (const w of wheelOffsets) {
      const mountGroup = new THREE.Group();
      mountGroup.position.set(w.pos[0], w.pos[1], w.pos[2]);
      const spinGroup = this.createWheelVisual(
        this.wheelRadius,
        0.28,
        tireMat,
        alloyMat
      );
      mountGroup.add(spinGroup);
      this.chassisVisual.add(mountGroup);
      this.wheels.push({
        localPos: new THREE.Vector3(w.pos[0], w.pos[1], w.pos[2]),
        isFront: w.isFront,
        mountGroup,
        spinGroup,
        prevCompression: 0.4,
        spinAngle: 0,
      });
    }
  }

  private createWheelVisual(
    radius: number,
    width: number,
    tireMat: THREE.Material,
    alloyMat: THREE.Material
  ): THREE.Group {
    const grp = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 20),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    grp.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 14),
      alloyMat
    );
    rim.rotation.z = Math.PI / 2;
    grp.add(rim);

    // 5 alloy spokes across outer face
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.035, radius * 0.92, 0.055),
        alloyMat
      );
      spoke.rotation.x = ang;
      grp.add(spoke);
    }
    return grp;
  }

  private initPhysics(): void {
    const startY = getTerrainHeight(this.spawnPos.x, this.spawnPos.z) + 0.68;
    const initialQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -0.35
    );

    this.body = this.physics.world.createRigidBody(
      this.physics.RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(this.spawnPos.x, startY, this.spawnPos.z)
        .setRotation({
          x: initialQuat.x,
          y: initialQuat.y,
          z: initialQuat.z,
          w: initialQuat.w,
        })
        .setLinearDamping(0.12)
        .setAngularDamping(3.0)
        .setCcdEnabled(true)
    );

    const colDesc = this.physics.RAPIER.ColliderDesc.cuboid(0.90, 0.34, 1.85)
      .setTranslation(0, 0.32, 0)
      .setDensity(1.6)
      .setFriction(0.35)
      .setRestitution(0.0);
    this.collider = this.physics.world.createCollider(colDesc, this.body);
  }

  public toggleHeadlights(): boolean {
    this.headlightsOn = !this.headlightsOn;
    const intensity = this.headlightsOn ? 55 : 0;
    this.headSpotLeft.intensity = intensity;
    this.headSpotRight.intensity = intensity;
    this.headlightMat.emissiveIntensity = this.headlightsOn ? 2.2 : 0.6;
    return this.headlightsOn;
  }

  public getPosition(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  public getQuaternion(): THREE.Quaternion {
    const r = this.body.rotation();
    return new THREE.Quaternion(r.x, r.y, r.z, r.w);
  }

  public getSeatWorldPosition(): THREE.Vector3 {
    const pos = this.getPosition();
    const q = this.getQuaternion();
    return new THREE.Vector3(-0.40, 0.56, 0.16).applyQuaternion(q).add(pos);
  }

  public getExitWorldPosition(): THREE.Vector3 {
    const pos = this.getPosition();
    const q = this.getQuaternion();
    const exitPos = new THREE.Vector3(-2.15, 0.85, 0.1).applyQuaternion(q).add(pos);
    const groundY = getTerrainHeight(exitPos.x, exitPos.z);
    exitPos.y = Math.max(exitPos.y, groundY + 1.0);
    return exitPos;
  }

  public uprightVehicle(): void {
    const pos = this.getPosition();
    const q = this.getQuaternion();
    const euler = new THREE.Euler().setFromQuaternion(q, "YXZ");
    const uprightQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, euler.y, 0, "YXZ")
    );
    this.body.setTranslation({ x: pos.x, y: pos.y + 1.0, z: pos.z }, true);
    this.body.setRotation(
      { x: uprightQ.x, y: uprightQ.y, z: uprightQ.z, w: uprightQ.w },
      true
    );
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /**
   * Steps 4-wheel raycast suspension, torque, steering, lateral grip, and wheel animations.
   */
  public step(
    dt: number,
    throttleInput: number, // +1 forward (W), -1 brake/reverse (S)
    steerInput: number,    // +1 left (A), -1 right (D)
    handbrake: boolean
  ): void {
    const safeDt = Math.min(dt, 0.04);
    const pos = this.getPosition();
    const quat = this.getQuaternion();
    const linvel = this.body.linvel();
    const angvel = this.body.angvel();
    const mass = this.body.mass();

    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat).normalize();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();

    const lv = new THREE.Vector3(linvel.x, linvel.y, linvel.z);
    const av = new THREE.Vector3(angvel.x, angvel.y, angvel.z);
    const forwardSpeed = lv.dot(forward);
    this.speedKmh = Math.round(Math.abs(forwardSpeed) * 3.6);

    // Speed-sensitive Ackermann steering
    const speedFactor = clamp(Math.abs(forwardSpeed) / 22, 0, 1);
    const maxSteer = THREE.MathUtils.lerp(0.52, 0.24, speedFactor);
    const targetSteer = steerInput * maxSteer;
    this.steerAngle = THREE.MathUtils.lerp(
      this.steerAngle,
      targetSteer,
      1 - Math.exp(-10 * safeDt)
    );
    this.steeringWheel.rotation.z = this.steerAngle * 2.2;

    // Visual brake lights glow when braking or handbraking
    const isBraking =
      handbrake ||
      (throttleInput < -0.1 && forwardSpeed > 0.5) ||
      (throttleInput > 0.1 && forwardSpeed < -0.5);
    this.brakeLightsMat.emissiveIntensity = isBraking ? 2.4 : 0.55;

    const rayMax = this.restLength + this.wheelRadius;
    const wheelMass = mass * 0.25;
    const omega = 7.2; // Smooth off-road natural frequency (rad/s)
    const zeta = 0.92; // Near-critically damped to prevent continuous bouncing
    const stiffness = wheelMass * omega * omega;
    const damping = 2.0 * zeta * wheelMass * omega;

    let groundedWheels = 0;

    for (const wheel of this.wheels) {
      const worldMount = wheel.localPos.clone().applyQuaternion(quat).add(pos);
      const rayDir = up.clone().negate();
      const ray = new this.physics.RAPIER.Ray(
        { x: worldMount.x, y: worldMount.y, z: worldMount.z },
        { x: rayDir.x, y: rayDir.y, z: rayDir.z }
      );

      const hit = this.physics.world.castRay(
        ray,
        rayMax,
        true,
        undefined,
        undefined,
        this.collider
      );

      if (hit) {
        groundedWheels++;
        const hitDist = hit.timeOfImpact;
        const compression = clamp(
          1.0 - (hitDist - this.wheelRadius) / this.restLength,
          0,
          1
        );
        wheel.prevCompression = compression;

        // Velocity at wheel contact point (continuous rigid-body velocity = zero terrain jitter)
        const r = worldMount.clone().sub(pos);
        const wheelVel = lv.clone().add(av.clone().cross(r));

        const springTravel = compression * this.restLength;
        const suspVel = wheelVel.dot(up);
        const suspForce = clamp(
          stiffness * springTravel - damping * suspVel,
          0,
          wheelMass * 19.6 * 2.6
        );

        // Wheel coordinate frame (front wheels turn by steerAngle)
        const wSteer = wheel.isFront ? this.steerAngle : 0;
        const wheelForward = forward
          .clone()
          .applyAxisAngle(up, wSteer)
          .normalize();
        const wheelRight = right
          .clone()
          .applyAxisAngle(up, wSteer)
          .normalize();

        // Lateral tire friction (handbrake loosens rear grip for drifting!)
        const latSpeed = wheelVel.dot(wheelRight);
        const grip =
          !wheel.isFront && handbrake
            ? 2.2
            : wheel.isFront
            ? 10.5
            : 9.8;
        const latImpulse = -latSpeed * (mass * 0.25) * grip * safeDt;

        // Longitudinal engine torque / braking
        const longSpeed = wheelVel.dot(wheelForward);
        let driveAccel = 0;
        if (handbrake && !wheel.isFront) {
          driveAccel = -clamp(longSpeed * 9.0, -28, 28);
        } else if (throttleInput !== 0) {
          const maxFwd = 27.5; // ~99 km/h top speed
          const maxRev = 10.5;
          if (throttleInput > 0) {
            const torque = 1.0 - clamp(longSpeed / maxFwd, 0, 1);
            driveAccel = throttleInput * 22.0 * (0.35 + 0.65 * torque);
          } else {
            if (longSpeed > 0.6) {
              driveAccel = -34.0; // Strong braking
            } else {
              const revTorque = 1.0 - clamp(-longSpeed / maxRev, 0, 1);
              driveAccel = throttleInput * 14.0 * revTorque;
            }
          }
        } else {
          // Gentle rolling resistance + parking hold at near-zero speed
          driveAccel = Math.abs(longSpeed) < 0.4 ? -longSpeed * 6.0 : -longSpeed * 0.95;
        }

        const totalImpulse = up
          .clone()
          .multiplyScalar(suspForce * safeDt)
          .addScaledVector(wheelRight, latImpulse)
          .addScaledVector(wheelForward, driveAccel * (mass * 0.25) * safeDt);

        this.body.applyImpulseAtPoint(
          { x: totalImpulse.x, y: totalImpulse.y, z: totalImpulse.z },
          { x: worldMount.x, y: worldMount.y, z: worldMount.z },
          true
        );

        // Update visual wheel suspension height & steering
        wheel.mountGroup.position.y =
          wheel.localPos.y - (hitDist - this.wheelRadius);
        wheel.mountGroup.rotation.y = wSteer;
        wheel.spinAngle -= (longSpeed * safeDt) / this.wheelRadius;
        wheel.spinGroup.rotation.x = wheel.spinAngle;
      } else {
        wheel.prevCompression = 0;
        wheel.mountGroup.position.y = THREE.MathUtils.lerp(
          wheel.mountGroup.position.y,
          wheel.localPos.y - this.restLength * 0.85,
          safeDt * 10
        );
        wheel.mountGroup.rotation.y = wheel.isFront ? this.steerAngle : 0;
      }
    }

    // Gentle upright stabilization when airborne or tilting hard
    if (up.y < 0.72 || groundedWheels === 0) {
      const worldUp = new THREE.Vector3(0, 1, 0);
      const corrAxis = up.clone().cross(worldUp);
      const corrStrength = up.y < 0.35 ? 18.0 : 4.5;
      this.body.applyTorqueImpulse(
        {
          x: corrAxis.x * mass * corrStrength * safeDt,
          y: corrAxis.y * mass * corrStrength * safeDt,
          z: corrAxis.z * mass * corrStrength * safeDt,
        },
        true
      );
    }

    // Water buoyancy & splash wakes if car drives into lagoon/river
    const inWaterNow = pos.z > -74 && pos.y < WATER_LEVEL + 0.55;
    this.waterSplashTimer = Math.max(0, this.waterSplashTimer - safeDt);
    if (inWaterNow) {
      if (!this.wasInWater) {
        const entryStr = clamp(
          Math.abs(lv.y) * 0.2 + Math.abs(forwardSpeed) * 0.09 + 0.75,
          0.9,
          2.1
        );
        this.onWaterSplash?.(pos.x, pos.z, entryStr);
        this.waterSplashTimer = 0.16;
      } else if (Math.abs(forwardSpeed) > 3.0 && this.waterSplashTimer <= 0) {
        this.waterSplashTimer = 0.14;
        this.onWaterSplash?.(
          pos.x,
          pos.z,
          clamp(Math.abs(forwardSpeed) * 0.08, 0.5, 1.35)
        );
      }
      if (pos.y < WATER_LEVEL + 0.3) {
        const sub = clamp((WATER_LEVEL + 0.3 - pos.y) / 1.2, 0, 1);
        if (sub > 0) {
          this.body.applyImpulse(
            {
              x: -lv.x * mass * 2.2 * sub * safeDt,
              y: (mass * 19.6 * 1.15 - lv.y * mass * 3.5) * sub * safeDt,
              z: -lv.z * mass * 2.2 * sub * safeDt,
            },
            true
          );
        }
      }
    }
    this.wasInWater = inWaterNow;

    // Sync 3D chassis transform
    this.group.position.copy(pos);
    this.group.quaternion.copy(quat);

    // Spawn rear wheel dust puffs while driving off-road
    this.dustTimer += safeDt;
    if (
      groundedWheels >= 2 &&
      Math.abs(forwardSpeed) > 5.0 &&
      pos.y > WATER_LEVEL + 0.4 &&
      this.dustTimer > 0.06
    ) {
      this.dustTimer = 0;
      for (const rw of this.wheels.filter((w) => !w.isFront)) {
        const wp = rw.localPos
          .clone()
          .add(new THREE.Vector3(0, -0.35, 0.2))
          .applyQuaternion(quat)
          .add(pos);
        const m = new THREE.Mesh(this.dustGeo, this.dustMat);
        m.position.copy(wp);
        m.scale.setScalar(0.6 + Math.random() * 0.5);
        this.scene.add(m);
        this.dustParticles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 1.8,
            0.9 + Math.random() * 1.2,
            (Math.random() - 0.5) * 1.8
          ),
          age: 0,
        });
      }
    }

    for (let i = this.dustParticles.length - 1; i >= 0; i--) {
      const p = this.dustParticles[i];
      p.age += safeDt;
      if (p.age > 0.75) {
        this.scene.remove(p.mesh);
        this.dustParticles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, safeDt);
      p.mesh.scale.setScalar(0.7 + p.age * 1.8);
    }
  }
}
