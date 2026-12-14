import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { StaticColliderSpec } from "../foliage/TreeAndPropSystem";
import { clamp } from "../terrain/noise";
import {
  BRIDGE_POS,
  getTerrainHeight,
  HALF_WORLD,
  LAGOON_CENTER,
  TERRAIN_SEGMENTS,
  WATER_LEVEL,
  WORLD_SIZE,
} from "../terrain/worldData";
import { GameTextures } from "../textures/loadTextures";

export interface DynamicBodyItem {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  radius: number; // effective submerged radius for buoyancy
  buoyancyScale: number; // >1 floats, <1 sinks
  wasInWater?: boolean;
}

export class PhysicsWorld {
  public RAPIER!: typeof RAPIER;
  public world!: RAPIER.World;
  public characterController!: RAPIER.KinematicCharacterController;
  public playerBody!: RAPIER.RigidBody;
  public playerCollider!: RAPIER.Collider;
  public onWaterSplash?: (x: number, z: number, strength: number) => void;
  private waterWavePhase = 0;

  public dynamicItems: DynamicBodyItem[] = [];
  public treeColliders = new Map<
    number,
    { kind: "oak" | "pine"; index: number; collider: RAPIER.Collider }
  >();
  private thrownStones: DynamicBodyItem[] = [];
  private scene: THREE.Scene;
  private textures: GameTextures;

  // Player kinematic motion state
  public playerPos = new THREE.Vector3(0, 7, 74);
  public playerVel = new THREE.Vector3();
  public isGrounded = false;
  public isSwimming = false;
  public isWading = false;

  private readonly capsuleHalfHeight = 0.52;
  private readonly capsuleRadius = 0.36;

  constructor(scene: THREE.Scene, textures: GameTextures) {
    this.scene = scene;
    this.textures = textures;
  }

  public async init(
    heightGrid: Float32Array,
    staticColliders: StaticColliderSpec[]
  ): Promise<void> {
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });

    // 1. Exact Terrain Heightfield Collider
    const hfDesc = RAPIER.ColliderDesc.heightfield(
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS,
      heightGrid,
      { x: WORLD_SIZE, y: 1.0, z: WORLD_SIZE }
    );
    hfDesc.setFriction(0.85);
    hfDesc.setRestitution(0.05);
    this.world.createCollider(hfDesc);

    // 2. Invisible perimeter walls at world bounds
    const wallThick = 2;
    const wallHeight = 80;
    const wallSpecs = [
      [0, wallHeight / 2, -HALF_WORLD, HALF_WORLD, wallHeight / 2, wallThick],
      [0, wallHeight / 2, HALF_WORLD, HALF_WORLD, wallHeight / 2, wallThick],
      [-HALF_WORLD, wallHeight / 2, 0, wallThick, wallHeight / 2, HALF_WORLD],
      [HALF_WORLD, wallHeight / 2, 0, wallThick, wallHeight / 2, HALF_WORLD],
    ];
    for (const [x, y, z, hx, hy, hz] of wallSpecs) {
      const c = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z);
      this.world.createCollider(c);
    }

    // 3. Static world colliders (trees, boulders, bridge)
    for (const spec of staticColliders) {
      let desc: RAPIER.ColliderDesc;
      if (spec.type === "box") {
        desc = RAPIER.ColliderDesc.cuboid(spec.hx, spec.hy, spec.hz);
      } else if (spec.type === "cylinder") {
        desc = RAPIER.ColliderDesc.cylinder(spec.halfHeight, spec.radius);
      } else {
        desc = RAPIER.ColliderDesc.ball(spec.radius);
      }
      desc.setTranslation(spec.position.x, spec.position.y, spec.position.z);
      if (spec.type === "box" && spec.rotationY) {
        const q = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          spec.rotationY
        );
        desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
      desc.setFriction(0.75);
      const col = this.world.createCollider(desc);
      if (spec.type === "cylinder" && spec.treeRef) {
        this.treeColliders.set(col.handle, {
          kind: spec.treeRef.kind,
          index: spec.treeRef.index,
          collider: col,
        });
      }
    }

    // 4. Player Kinematic Body + Character Controller
    const startX = 0;
    const startZ = 48;
    const startY = getTerrainHeight(startX, startZ) + 1.4;
    this.playerPos.set(startX, startY, startZ);

    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      startX,
      startY,
      startZ
    );
    this.playerBody = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(
      this.capsuleHalfHeight,
      this.capsuleRadius
    );
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);

    this.characterController = this.world.createCharacterController(0.08);
    this.characterController.enableAutostep(0.55, 0.28, true);
    this.characterController.enableSnapToGround(0.35);
    this.characterController.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.characterController.setMinSlopeSlideAngle((58 * Math.PI) / 180);
    this.characterController.setApplyImpulsesToDynamicBodies(true);
    this.characterController.setCharacterMass(72);

    // 5. Interactive Dynamic Physics Objects (crates, floating lagoon logs, hillside boulders)
    this.spawnInteractiveObjects();
  }

  private spawnInteractiveObjects(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      normalMap: this.textures.woodPlanksNormal,
      roughness: 0.8,
      metalness: 0.02,
    });

    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.cliffRock,
      normalMap: this.textures.cliffRockNormal,
      roughness: 0.85,
      metalness: 0.04,
    });

    const barkMat = new THREE.MeshStandardMaterial({
      map: this.textures.treeBark,
      normalMap: this.textures.treeBarkNormal,
      roughness: 0.9,
    });

    // Pushable wooden crates near spawn meadow & bridge approach
    const crateCoords = [
      [4.5, 68],
      [5.7, 68.4],
      [5.1, 69.5],
      [BRIDGE_POS.x - 10, BRIDGE_POS.z + 10],
      [BRIDGE_POS.x - 11.4, BRIDGE_POS.z + 10.6],
    ];
    const crateGeo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    for (const [cx, cz] of crateCoords) {
      const cy = getTerrainHeight(cx, cz) + 0.8;
      const mesh = new THREE.Mesh(crateGeo, woodMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(cx, cy, cz);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(cx, cy, cz)
          .setLinearDamping(0.25)
          .setAngularDamping(0.35)
      );
      const col = this.RAPIER.ColliderDesc.cuboid(0.475, 0.475, 0.475)
        .setDensity(0.55) // Lighter than water -> floats if pushed into river!
        .setFriction(0.65)
        .setRestitution(0.15);
      this.world.createCollider(col, body);
      this.dynamicItems.push({ body, mesh, radius: 0.55, buoyancyScale: 1.55 });
    }

    // Floating wooden logs drifting gently in the crystal lagoon
    const logGeo = new THREE.CylinderGeometry(0.28, 0.3, 2.8, 12);
    logGeo.rotateZ(Math.PI / 2);
    const logCoords = [
      [LAGOON_CENTER.x - 9, LAGOON_CENTER.z + 4],
      [LAGOON_CENTER.x + 8, LAGOON_CENTER.z - 2],
      [LAGOON_CENTER.x + 3, LAGOON_CENTER.z + 10],
      [LAGOON_CENTER.x - 5, LAGOON_CENTER.z - 12],
    ];
    for (const [lx, lz] of logCoords) {
      const ly = WATER_LEVEL + 0.15;
      const mesh = new THREE.Mesh(logGeo, barkMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(lx, ly, lz);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(lx, ly, lz)
          .setRotation({ x: 0, y: Math.sin(lx) * 0.6, z: 0, w: Math.cos(lx) * 0.6 })
          .setLinearDamping(0.35)
          .setAngularDamping(0.6)
      );
      const col = this.RAPIER.ColliderDesc.cylinder(1.4, 0.29)
        .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
        .setDensity(0.5)
        .setFriction(0.6);
      this.world.createCollider(col, body);
      this.dynamicItems.push({ body, mesh, radius: 0.42, buoyancyScale: 1.7 });
    }

    // Heavy rolling physics boulders on a slope overlooking the meadow
    const boulderGeo = new THREE.DodecahedronGeometry(0.68, 1);
    const boulderCoords = [
      [-16, 46],
      [-18, 43],
      [15, 22],
      [-28, -14],
    ];
    for (const [bx, bz] of boulderCoords) {
      const by = getTerrainHeight(bx, bz) + 0.9;
      const mesh = new THREE.Mesh(boulderGeo, rockMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(bx, by, bz);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(bx, by, bz)
          .setLinearDamping(0.12)
          .setAngularDamping(0.18)
      );
      const col = this.RAPIER.ColliderDesc.ball(0.65)
        .setDensity(2.4) // Sinks in water
        .setFriction(0.7)
        .setRestitution(0.28);
      this.world.createCollider(col, body);
      this.dynamicItems.push({ body, mesh, radius: 0.65, buoyancyScale: 0.42 });
    }
  }

  /**
   * Throws a physical stone from the camera/player direction (E key).
   */
  public throwStone(origin: THREE.Vector3, dir: THREE.Vector3): void {
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.cliffRock,
      normalMap: this.textures.cliffRockNormal,
      roughness: 0.82,
    });
    const geo = new THREE.DodecahedronGeometry(0.22, 1);
    const mesh = new THREE.Mesh(geo, rockMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const spawnPos = origin.clone().addScaledVector(dir, 1.35);
    const body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
        .setLinvel(dir.x * 22, dir.y * 22 + 3.5, dir.z * 22)
        .setLinearDamping(0.06)
        .setAngularDamping(0.15)
        .setCcdEnabled(true)
    );
    const col = this.RAPIER.ColliderDesc.ball(0.22)
      .setDensity(2.5)
      .setRestitution(0.38)
      .setFriction(0.6);
    this.world.createCollider(col, body);

    const item: DynamicBodyItem = {
      body,
      mesh,
      radius: 0.22,
      buoyancyScale: 0.4,
    };
    this.dynamicItems.push(item);
    this.thrownStones.push(item);

    // Keep at most 20 thrown stones in the world
    if (this.thrownStones.length > 20) {
      const old = this.thrownStones.shift()!;
      this.scene.remove(old.mesh);
      old.mesh.geometry.dispose();
      this.world.removeRigidBody(old.body);
      const idx = this.dynamicItems.indexOf(old);
      if (idx !== -1) this.dynamicItems.splice(idx, 1);
    }
  }

  public setPlayerColliderEnabled(enabled: boolean): void {
    this.playerCollider.setEnabled(enabled);
  }

  public teleportPlayer(pos: THREE.Vector3): void {
    this.playerPos.copy(pos);
    this.playerVel.set(0, 0, 0);
    this.playerBody.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: pos.x, y: pos.y, z: pos.z });
  }

  /**
   * Steps Rapier physics, applies water buoyancy & river currents to dynamic bodies,
   * and integrates the player character controller (walking, slopes, jumping, swimming).
   */
  public step(
    dt: number,
    moveInput: THREE.Vector3, // normalized horizontal intent in world space
    sprint: boolean,
    jumpPressed: boolean,
    crouchPressed: boolean,
    skipPlayerController = false
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.waterWavePhase += safeDt * 1.9;

    // 1. Apply Archimedes Buoyancy, Wave Bobbing & Fluid Drag to all dynamic bodies in water
    for (const item of this.dynamicItems) {
      const pos = item.body.translation();
      // Only check water below plateau elevation (or near lagoon/river)
      const inWaterNow = pos.z > -72 && pos.y < WATER_LEVEL + item.radius;
      if (inWaterNow) {
        const vel = item.body.linvel();
        if (!item.wasInWater) {
          const impact = Math.abs(vel.y) + Math.hypot(vel.x, vel.z) * 0.4;
          if (impact > 1.1) {
            this.onWaterSplash?.(
              pos.x,
              pos.z,
              clamp(impact * 0.14 + item.radius * 0.65, 0.4, 1.85)
            );
          }
        }
        const waveSurfaceY =
          WATER_LEVEL + Math.sin(pos.x * 0.36 + this.waterWavePhase) * 0.09;
        const submergence = clamp(
          (waveSurfaceY - (pos.y - item.radius)) / (item.radius * 2),
          0,
          1
        );
        if (submergence > 0) {
          const mass = item.body.mass();
          const gravityMag = 19.6;
          // Upward buoyant force counteracting gravity
          const buoyantForceY = mass * gravityMag * item.buoyancyScale * submergence;
          // Quadratic-like viscous water damping
          const dragX = -vel.x * mass * 2.8 * submergence;
          const dragY = -vel.y * mass * 3.8 * submergence;
          const dragZ = -vel.z * mass * 2.8 * submergence;

          // Gentle southward river current near outflow
          const flowZ = pos.z > -15 ? 1.4 * submergence * mass : 0;

          item.body.applyImpulse(
            {
              x: dragX * safeDt,
              y: (buoyantForceY + dragY) * safeDt,
              z: (dragZ + flowZ) * safeDt,
            },
            true
          );

          // Gentle rotational water damping
          const ang = item.body.angvel();
          item.body.setAngvel(
            {
              x: ang.x * (1 - 2.2 * safeDt * submergence),
              y: ang.y * (1 - 1.5 * safeDt * submergence),
              z: ang.z * (1 - 2.2 * safeDt * submergence),
            },
            true
          );
        }
      }
      item.wasInWater = inWaterNow;
    }

    // 2. Player Movement, Gravity, and Swimming Physics (skipped while seated in vehicle)
    if (!skipPlayerController) {
      const feetY = this.playerPos.y - (this.capsuleHalfHeight + this.capsuleRadius);
      const inMainWaterZone = this.playerPos.z > -74;
      const waterDepth = inMainWaterZone ? WATER_LEVEL - feetY : 0;

      this.isWading = waterDepth > 0.12 && waterDepth <= 1.05;
      this.isSwimming = waterDepth > 1.05;

      const targetSpeed = this.isSwimming
        ? sprint
          ? 6.4
          : 4.5
        : this.isWading
        ? 5.0
        : sprint
        ? 10.6
        : 6.4;

      const accel = this.isGrounded || this.isSwimming ? 16 : 6.5;
      this.playerVel.x = THREE.MathUtils.lerp(
        this.playerVel.x,
        moveInput.x * targetSpeed,
        1 - Math.exp(-accel * safeDt)
      );
      this.playerVel.z = THREE.MathUtils.lerp(
        this.playerVel.z,
        moveInput.z * targetSpeed,
        1 - Math.exp(-accel * safeDt)
      );

      if (this.isSwimming) {
        const targetSwimCenterY = WATER_LEVEL - 0.15;
        const depthError = targetSwimCenterY - this.playerPos.y;
        let verticalAccel = depthError * 14.0 - this.playerVel.y * 5.2;
        if (jumpPressed) verticalAccel += 24.0;
        if (crouchPressed) verticalAccel -= 22.0;
        this.playerVel.y += verticalAccel * safeDt;
        this.playerVel.y = clamp(this.playerVel.y, -7.5, 7.5);
      } else {
        if (this.isGrounded) {
          if (this.playerVel.y < 0) this.playerVel.y = -2.2;
          if (jumpPressed) {
            this.playerVel.y = 8.4;
            this.isGrounded = false;
          }
        } else {
          this.playerVel.y -= 21.5 * safeDt;
          this.playerVel.y = Math.max(this.playerVel.y, -36);
        }
      }

      const desiredDisplacement = {
        x: this.playerVel.x * safeDt,
        y: this.playerVel.y * safeDt,
        z: this.playerVel.z * safeDt,
      };

      if (this.isSwimming || this.playerVel.y > 0.5) {
        this.characterController.disableSnapToGround();
      } else {
        this.characterController.enableSnapToGround(0.35);
      }

      this.characterController.computeColliderMovement(
        this.playerCollider,
        desiredDisplacement
      );

      const corrected = this.characterController.computedMovement();
      this.isGrounded = !this.isSwimming && this.characterController.computedGrounded();

      const curT = this.playerBody.translation();
      const nextX = curT.x + corrected.x;
      const nextY = curT.y + corrected.y;
      const nextZ = curT.z + corrected.z;

      this.playerBody.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });
      this.playerPos.set(nextX, nextY, nextZ);
    }

    // Step Rapier simulation
    this.world.timestep = safeDt;
    this.world.step();

    // Sync Three.js dynamic meshes with Rapier transforms
    for (const item of this.dynamicItems) {
      const t = item.body.translation();
      const r = item.body.rotation();
      item.mesh.position.set(t.x, t.y, t.z);
      item.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  /**
   * Removes a felled tree's collider so the player can walk and build on cleared land.
   */
  public removeTreeCollider(handle: number): void {
    const entry = this.treeColliders.get(handle);
    if (!entry) return;
    this.world.removeCollider(entry.collider, true);
    this.treeColliders.delete(handle);
  }

  /**
   * Raycasts against world terrain, trees, props, and built structures (ignoring player capsule).
   */
  public castRayWithNormal(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    distance: number;
    colliderHandle: number;
  } | null {
    const ray = new this.RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      this.playerCollider
    );
    if (!hit) return null;
    const d = hit.timeOfImpact;
    const point = origin.clone().addScaledVector(dir, d);
    const normal = new THREE.Vector3(
      hit.normal.x,
      hit.normal.y,
      hit.normal.z
    ).normalize();
    return {
      point,
      normal,
      distance: d,
      colliderHandle: hit.collider.handle,
    };
  }

  /**
   * Raycasts from look target toward camera so third-person camera never clips into terrain/rocks.
   */
  public clampCameraAgainstWorld(
    target: THREE.Vector3,
    desiredCamPos: THREE.Vector3
  ): THREE.Vector3 {
    const dir = desiredCamPos.clone().sub(target);
    const maxDist = dir.length();
    if (maxDist < 0.01) return desiredCamPos;
    dir.normalize();

    const ray = new this.RAPIER.Ray(
      { x: target.x, y: target.y, z: target.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      this.playerCollider
    );

    if (hit && hit.timeOfImpact < maxDist) {
      const safeDist = Math.max(0.75, hit.timeOfImpact - 0.35);
      return target.clone().addScaledVector(dir, safeDist);
    }
    return desiredCamPos;
  }
}
