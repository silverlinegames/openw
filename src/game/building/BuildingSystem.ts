import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { BuildFootprint } from "../foliage/GrassSystem";
import { PhysicsWorld } from "../physics/PhysicsWorld";
import { getTerrainHeight } from "../terrain/worldData";
import { GameTextures } from "../textures/loadTextures";

export type BuildPieceType =
  | "floor"
  | "wall"
  | "doorway"
  | "window"
  | "ramp"
  | "roof"
  | "pillar"
  | "block";

export interface BuildPieceDef {
  type: BuildPieceType;
  label: string;
  cost: number;
  baseHeight: number;
}

export const BUILD_PIECES: BuildPieceDef[] = [
  { type: "floor", label: "Piso / Losa", cost: 4, baseHeight: 0.25 },
  { type: "wall", label: "Pared", cost: 4, baseHeight: 3.0 },
  { type: "doorway", label: "Puerta", cost: 4, baseHeight: 3.0 },
  { type: "window", label: "Ventana", cost: 4, baseHeight: 3.0 },
  { type: "ramp", label: "Rampa", cost: 5, baseHeight: 3.0 },
  { type: "roof", label: "Techo", cost: 4, baseHeight: 2.0 },
  { type: "pillar", label: "Pilar / Viga", cost: 2, baseHeight: 3.0 },
  { type: "block", label: "Bloque Libre", cost: 2, baseHeight: 1.0 },
];

interface ColliderBoxPart {
  hx: number;
  hy: number;
  hz: number;
  offset: [number, number, number];
  rotX?: number;
}

export interface SerializedPiece {
  type: BuildPieceType;
  pos: [number, number, number];
  rotY: number;
  rotX: number;
  scale: number;
}

interface PlacedPiece {
  id: string;
  data: SerializedPiece;
  group: THREE.Group;
  colliders: RAPIER.Collider[];
}

interface WoodChip {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
}

const STORAGE_KEY = "terra-viva-builds-v2";

export class BuildingSystem {
  public group = new THREE.Group();
  public pieces: PlacedPiece[] = [];
  public colliderToPiece = new Map<number, PlacedPiece>();
  public onStructuresChanged?: (footprints: BuildFootprint[]) => void;

  // Player construction state
  public buildMode = true;
  public selectedIndex = 0;
  public snapEnabled = true;
  public creativeInfinite = false;
  public woodCount = 120;

  public yawDeg = 0;
  public tiltIndex = 0; // Cycles 0°, 26°, 45°, 90° (great for beams, roofs, custom ramps!)
  public scale = 1.0;

  private readonly tiltAngles = [0, (26 * Math.PI) / 180, Math.PI / 4, Math.PI / 2];

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private woodMat: THREE.MeshStandardMaterial;
  private trimMat: THREE.MeshStandardMaterial;
  private ghostValidMat: THREE.MeshStandardMaterial;
  private ghostInvalidMat: THREE.MeshStandardMaterial;

  private ghostGroup: THREE.Group | null = null;
  private ghostType: BuildPieceType | null = null;
  private currentGhostTransform: {
    pos: THREE.Vector3;
    rotY: number;
    rotX: number;
    scale: number;
    canAfford: boolean;
  } | null = null;

  private chips: WoodChip[] = [];
  private chipGeo = new THREE.BoxGeometry(0.12, 0.06, 0.18);

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    textures: GameTextures
  ) {
    this.scene = scene;
    this.physics = physics;
    scene.add(this.group);

    this.woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodPlanks,
      normalMap: textures.woodPlanksNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.78,
      metalness: 0.02,
    });

    this.trimMat = new THREE.MeshStandardMaterial({
      map: textures.treeBark,
      normalMap: textures.treeBarkNormal,
      color: 0xb89c7e,
      roughness: 0.88,
      metalness: 0.02,
    });

    this.ghostValidMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.48,
      roughness: 0.4,
      depthWrite: false,
    });

    this.ghostInvalidMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.48,
      roughness: 0.4,
      depthWrite: false,
    });
  }

  public get selectedDef(): BuildPieceDef {
    return BUILD_PIECES[this.selectedIndex];
  }

  public selectPiece(index: number): void {
    if (index < 0 || index >= BUILD_PIECES.length) return;
    this.selectedIndex = index;
    this.buildMode = true;
    this.rebuildGhost();
  }

  public rotateYaw(deltaDeg: number): void {
    this.yawDeg = (this.yawDeg + deltaDeg + 360) % 360;
  }

  public cycleTilt(): void {
    this.tiltIndex = (this.tiltIndex + 1) % this.tiltAngles.length;
  }

  public adjustScale(delta: number): void {
    this.scale = THREE.MathUtils.clamp(
      Math.round((this.scale + delta) * 10) / 10,
      0.5,
      2.5
    );
  }

  public toggleBuildMode(): void {
    this.buildMode = !this.buildMode;
    if (this.ghostGroup) {
      this.ghostGroup.visible = this.buildMode;
    }
  }

  private getPartsForType(type: BuildPieceType): {
    visuals: {
      w: number;
      h: number;
      d: number;
      offset: [number, number, number];
      rotX?: number;
      useTrim?: boolean;
    }[];
    colliders: ColliderBoxPart[];
  } {
    switch (type) {
      case "floor":
        return {
          visuals: [
            { w: 4.0, h: 0.25, d: 4.0, offset: [0, 0.125, 0] },
            { w: 4.04, h: 0.12, d: 0.18, offset: [0, 0.125, -1.92], useTrim: true },
            { w: 4.04, h: 0.12, d: 0.18, offset: [0, 0.125, 1.92], useTrim: true },
          ],
          colliders: [{ hx: 2.0, hy: 0.125, hz: 2.0, offset: [0, 0.125, 0] }],
        };

      case "wall":
        return {
          visuals: [
            { w: 4.0, h: 3.0, d: 0.28, offset: [0, 1.5, 0] },
            { w: 0.22, h: 3.02, d: 0.32, offset: [-1.9, 1.5, 0], useTrim: true },
            { w: 0.22, h: 3.02, d: 0.32, offset: [1.9, 1.5, 0], useTrim: true },
          ],
          colliders: [{ hx: 2.0, hy: 1.5, hz: 0.14, offset: [0, 1.5, 0] }],
        };

      case "doorway":
        return {
          visuals: [
            { w: 1.25, h: 3.0, d: 0.28, offset: [-1.375, 1.5, 0] },
            { w: 1.25, h: 3.0, d: 0.28, offset: [1.375, 1.5, 0] },
            { w: 1.5, h: 0.78, d: 0.28, offset: [0, 2.61, 0] },
            // Door frame trim
            { w: 0.12, h: 2.25, d: 0.34, offset: [-0.74, 1.125, 0], useTrim: true },
            { w: 0.12, h: 2.25, d: 0.34, offset: [0.74, 1.125, 0], useTrim: true },
            { w: 1.62, h: 0.12, d: 0.34, offset: [0, 2.25, 0], useTrim: true },
          ],
          colliders: [
            { hx: 0.625, hy: 1.5, hz: 0.14, offset: [-1.375, 1.5, 0] },
            { hx: 0.625, hy: 1.5, hz: 0.14, offset: [1.375, 1.5, 0] },
            { hx: 0.75, hy: 0.39, hz: 0.14, offset: [0, 2.61, 0] },
          ],
        };

      case "window":
        return {
          visuals: [
            { w: 1.1, h: 3.0, d: 0.28, offset: [-1.45, 1.5, 0] },
            { w: 1.1, h: 3.0, d: 0.28, offset: [1.45, 1.5, 0] },
            { w: 1.8, h: 0.95, d: 0.28, offset: [0, 0.475, 0] },
            { w: 1.8, h: 0.75, d: 0.28, offset: [0, 2.625, 0] },
            // Window sill & crossbars
            { w: 1.86, h: 0.1, d: 0.34, offset: [0, 0.96, 0], useTrim: true },
            { w: 0.08, h: 1.3, d: 0.1, offset: [0, 1.6, 0], useTrim: true },
          ],
          colliders: [
            { hx: 0.55, hy: 1.5, hz: 0.14, offset: [-1.45, 1.5, 0] },
            { hx: 0.55, hy: 1.5, hz: 0.14, offset: [1.45, 1.5, 0] },
            { hx: 0.9, hy: 0.475, hz: 0.14, offset: [0, 0.475, 0] },
            { hx: 0.9, hy: 0.375, hz: 0.14, offset: [0, 2.625, 0] },
          ],
        };

      case "ramp": {
        // Climbs smoothly from +Z (y=0) up to -Z (y=3.0) over 4.0m run (slope len = 5.0m)
        const angle = Math.atan2(3.0, 4.0); // +0.6435 rad around X lifts -Z up
        const slopeLen = 5.0;
        const visuals: {
          w: number;
          h: number;
          d: number;
          offset: [number, number, number];
          rotX?: number;
          useTrim?: boolean;
        }[] = [
          { w: 3.8, h: 0.18, d: slopeLen, offset: [0, 1.44, 0], rotX: angle },
          { w: 0.18, h: 0.34, d: slopeLen, offset: [-1.85, 1.54, 0], rotX: angle, useTrim: true },
          { w: 0.18, h: 0.34, d: slopeLen, offset: [1.85, 1.54, 0], rotX: angle, useTrim: true },
        ];
        // Flush wooden stair treads aligned along the exact same +Z -> -Z incline
        const steps = 8;
        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) / steps;
          const stepY = t * 3.0;
          const stepZ = (0.5 - t) * 4.0;
          visuals.push({
            w: 3.52,
            h: 0.14,
            d: 0.54,
            offset: [0, stepY - 0.02, stepZ],
            useTrim: true,
          });
        }
        return {
          visuals,
          colliders: [
            {
              hx: 1.9,
              hy: 0.12,
              hz: slopeLen * 0.5,
              offset: [0, 1.48, 0],
              rotX: angle,
            },
          ],
        };
      }

      case "roof": {
        // Exact 4.0m x 4.0m horizontal footprint: eaves at +Z (y=0.0) rising to ridge at -Z (y=2.0)
        const pitch = Math.atan2(2.0, 4.0);
        const slopeLen = Math.hypot(4.0, 2.0); // 4.472m
        return {
          visuals: [
            { w: 4.0, h: 0.22, d: slopeLen, offset: [0, 1.0, 0], rotX: pitch },
            { w: 4.06, h: 0.22, d: 0.22, offset: [0, 1.98, -1.94], useTrim: true },
            { w: 4.06, h: 0.16, d: 0.16, offset: [0, 0.04, 1.96], useTrim: true },
          ],
          colliders: [
            { hx: 2.0, hy: 0.12, hz: slopeLen * 0.5, offset: [0, 1.0, 0], rotX: pitch },
          ],
        };
      }

      case "pillar":
        return {
          visuals: [
            { w: 0.36, h: 3.0, d: 0.36, offset: [0, 1.5, 0], useTrim: true },
            { w: 0.48, h: 0.18, d: 0.48, offset: [0, 0.09, 0] },
            { w: 0.48, h: 0.18, d: 0.48, offset: [0, 2.91, 0] },
          ],
          colliders: [{ hx: 0.18, hy: 1.5, hz: 0.18, offset: [0, 1.5, 0] }],
        };

      case "block":
        return {
          visuals: [{ w: 2.0, h: 1.0, d: 2.0, offset: [0, 0.5, 0] }],
          colliders: [{ hx: 1.0, hy: 0.5, hz: 1.0, offset: [0, 0.5, 0] }],
        };
    }
  }

  private buildVisualGroup(type: BuildPieceType, isGhost: boolean): THREE.Group {
    const grp = new THREE.Group();
    const { visuals } = this.getPartsForType(type);

    for (const part of visuals) {
      const geo = new THREE.BoxGeometry(part.w, part.h, part.d);
      const mat = isGhost
        ? this.ghostValidMat
        : part.useTrim
        ? this.trimMat
        : this.woodMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(part.offset[0], part.offset[1], part.offset[2]);
      if (part.rotX) mesh.rotation.x = part.rotX;
      if (!isGhost) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      grp.add(mesh);
    }
    return grp;
  }

  private rebuildGhost(): void {
    if (this.ghostGroup) {
      this.scene.remove(this.ghostGroup);
      this.ghostGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    }
    const type = this.selectedDef.type;
    this.ghostGroup = this.buildVisualGroup(type, true);
    this.ghostType = type;
    this.scene.add(this.ghostGroup);
  }

  public updatePreview(camera: THREE.Camera): void {
    if (!this.buildMode) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.currentGhostTransform = null;
      return;
    }

    const type = this.selectedDef.type;
    if (!this.ghostGroup || this.ghostType !== type) {
      this.rebuildGhost();
    }
    if (!this.ghostGroup) return;
    this.ghostGroup.visible = true;

    const origin = camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const hit = this.physics.castRayWithNormal(origin, dir, 18);

    const rawPoint = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, 9.5);
    const hitPiece = hit ? this.colliderToPiece.get(hit.colliderHandle) ?? null : null;

    let targetPos = rawPoint.clone();
    let rotY = THREE.MathUtils.degToRad(this.yawDeg);
    const rotX = this.tiltAngles[this.tiltIndex];
    let snappedToStructure = false;

    if (this.snapEnabled && this.pieces.length > 0 && rotX === 0) {
      const snapResult = this.findBestStructureSnap(type, rawPoint, hitPiece);
      if (snapResult) {
        targetPos = snapResult.pos;
        rotY = snapResult.rotY;
        snappedToStructure = true;
      }
    }

    if (!snappedToStructure) {
      if (hit && hit.normal.y < 0.35 && hitPiece) {
        targetPos.addScaledVector(
          hit.normal,
          type === "floor" ? 2.0 * this.scale : 0.25 * this.scale
        );
      }
      if (this.snapEnabled) {
        const gridXZ = type === "block" || type === "pillar" ? 0.5 : 1.0;
        targetPos.x = Math.round(targetPos.x / gridXZ) * gridXZ;
        targetPos.z = Math.round(targetPos.z / gridXZ) * gridXZ;
      }

      // Ensure ground-placed pieces sit cleanly ON TOP of terrain/grass without sinking into slopes
      if (!hitPiece) {
        const minSurfaceY = this.getMaxTerrainUnderFootprint(
          targetPos.x,
          targetPos.z,
          rotY,
          type,
          this.scale
        );
        const elevatedY = minSurfaceY + 0.06;
        if (this.snapEnabled) {
          targetPos.y = Math.max(targetPos.y, Math.ceil(elevatedY * 4) / 4);
        } else {
          targetPos.y = Math.max(targetPos.y, elevatedY);
        }
      } else if (this.snapEnabled) {
        targetPos.y = Math.round(targetPos.y * 4) / 4;
      }
    }

    const canAfford =
      this.creativeInfinite || this.woodCount >= this.selectedDef.cost;

    this.ghostGroup.position.copy(targetPos);
    this.ghostGroup.rotation.set(rotX, rotY, 0, "YXZ");
    this.ghostGroup.scale.setScalar(this.scale);

    const mat = canAfford ? this.ghostValidMat : this.ghostInvalidMat;
    this.ghostGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).material = mat;
      }
    });

    this.currentGhostTransform = {
      pos: targetPos,
      rotY,
      rotX,
      scale: this.scale,
      canAfford,
    };
  }

  /**
   * Automatically snaps the ghost piece onto matching edges, corners, tops, or landings
   * of nearby built structures (floors, walls, doorways, windows, ramps, roofs, pillars).
   */
  private findBestStructureSnap(
    type: BuildPieceType,
    aimPoint: THREE.Vector3,
    directHitPiece: PlacedPiece | null
  ): { pos: THREE.Vector3; rotY: number } | null {
    const candidates: PlacedPiece[] = [];
    if (directHitPiece) {
      candidates.push(directHitPiece);
    }
    for (const p of this.pieces) {
      if (p === directHitPiece) continue;
      const pPos = new THREE.Vector3(p.data.pos[0], p.data.pos[1], p.data.pos[2]);
      if (pPos.distanceTo(aimPoint) < 6.5) {
        candidates.push(p);
      }
    }
    if (candidates.length === 0) return null;

    const userYawSnap =
      Math.round(this.yawDeg / 90) * (Math.PI / 2);

    let best: { pos: THREE.Vector3; rotY: number; dist: number } | null = null;
    const maxSnapRadius = directHitPiece ? 4.4 : 3.2;

    for (const anchor of candidates) {
      if (Math.abs(anchor.data.rotX) > 0.05) continue;
      const s = anchor.data.scale;
      const anchorPos = new THREE.Vector3(
        anchor.data.pos[0],
        anchor.data.pos[1],
        anchor.data.pos[2]
      );
      const aYaw = anchor.data.rotY;
      const sockets = this.getSocketsForAnchor(anchor.data.type, type, s);

      for (const sock of sockets) {
        const worldOffset = new THREE.Vector3(sock.x, sock.y, sock.z).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          aYaw
        );
        const worldPos = anchorPos.clone().add(worldOffset);
        const d = worldPos.distanceTo(aimPoint);
        if (d > maxSnapRadius) continue;

        const worldRotY = aYaw + sock.rotY + (sock.allowUserFlip ? userYawSnap : 0);

        // Skip socket if an existing piece of same family already occupies this exact spot
        const isWallLike = (t: BuildPieceType) =>
          t === "wall" || t === "doorway" || t === "window";
        const occupied = this.pieces.some((other) => {
          if (other === anchor) return false;
          const sameKind =
            other.data.type === type || (isWallLike(other.data.type) && isWallLike(type));
          if (!sameKind) return false;
          const op = new THREE.Vector3(
            other.data.pos[0],
            other.data.pos[1],
            other.data.pos[2]
          );
          return op.distanceTo(worldPos) < 0.45;
        });
        if (occupied) continue;

        if (!best || d < best.dist) {
          best = { pos: worldPos, rotY: worldRotY, dist: d };
        }
      }
    }

    return best ? { pos: best.pos, rotY: best.rotY } : null;
  }

  private getSocketsForAnchor(
    anchorType: BuildPieceType,
    placingType: BuildPieceType,
    s: number
  ): { x: number; y: number; z: number; rotY: number; allowUserFlip?: boolean }[] {
    const out: { x: number; y: number; z: number; rotY: number; allowUserFlip?: boolean }[] = [];
    const isWall = (t: BuildPieceType) =>
      t === "wall" || t === "doorway" || t === "window";

    if (anchorType === "floor") {
      if (placingType === "floor") {
        out.push(
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 },
          { x: 0, y: 0, z: 4 * s, rotY: 0 },
          { x: 0, y: 0, z: -4 * s, rotY: 0 }
        );
      } else if (isWall(placingType)) {
        out.push(
          { x: 0, y: 0.25 * s, z: -1.86 * s, rotY: 0 },
          { x: 0, y: 0.25 * s, z: 1.86 * s, rotY: Math.PI },
          { x: -1.86 * s, y: 0.25 * s, z: 0, rotY: Math.PI / 2 },
          { x: 1.86 * s, y: 0.25 * s, z: 0, rotY: -Math.PI / 2 }
        );
      } else if (placingType === "ramp") {
        out.push(
          { x: 0, y: 0.25 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: 0.25 * s, z: 4 * s, rotY: Math.PI },
          { x: -4 * s, y: 0.25 * s, z: 0, rotY: Math.PI / 2 },
          { x: 4 * s, y: 0.25 * s, z: 0, rotY: -Math.PI / 2 }
        );
      } else if (placingType === "pillar") {
        out.push(
          { x: -1.82 * s, y: 0.25 * s, z: -1.82 * s, rotY: 0 },
          { x: 1.82 * s, y: 0.25 * s, z: -1.82 * s, rotY: 0 },
          { x: -1.82 * s, y: 0.25 * s, z: 1.82 * s, rotY: 0 },
          { x: 1.82 * s, y: 0.25 * s, z: 1.82 * s, rotY: 0 }
        );
      } else if (placingType === "roof") {
        out.push(
          { x: 0, y: 0.25 * s, z: 0, rotY: 0, allowUserFlip: true },
          { x: 0, y: 0.25 * s, z: -4 * s, rotY: 0, allowUserFlip: true },
          { x: 0, y: 0.25 * s, z: 4 * s, rotY: Math.PI, allowUserFlip: true },
          { x: -4 * s, y: 0.25 * s, z: 0, rotY: Math.PI / 2, allowUserFlip: true },
          { x: 4 * s, y: 0.25 * s, z: 0, rotY: -Math.PI / 2, allowUserFlip: true }
        );
      }
    } else if (isWall(anchorType)) {
      if (isWall(placingType)) {
        out.push(
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 },
          { x: 0, y: 3.0 * s, z: 0, rotY: 0 }
        );
      } else if (placingType === "floor") {
        out.push(
          { x: 0, y: 3.0 * s, z: -1.86 * s, rotY: 0 },
          { x: 0, y: 3.0 * s, z: 1.86 * s, rotY: 0 },
          { x: 0, y: 2.75 * s, z: -1.86 * s, rotY: 0 },
          { x: 0, y: 2.75 * s, z: 1.86 * s, rotY: 0 }
        );
      } else if (placingType === "roof") {
        out.push(
          { x: 0, y: 3.0 * s, z: -1.86 * s, rotY: 0, allowUserFlip: true },
          { x: 0, y: 3.0 * s, z: 1.86 * s, rotY: Math.PI, allowUserFlip: true },
          { x: 0, y: 3.0 * s, z: -1.86 * s, rotY: Math.PI, allowUserFlip: true },
          { x: 0, y: 3.0 * s, z: 1.86 * s, rotY: 0, allowUserFlip: true }
        );
      }
    } else if (anchorType === "ramp") {
      if (placingType === "floor") {
        out.push(
          { x: 0, y: 3.0 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: 0, z: 4 * s, rotY: 0 }
        );
      } else if (placingType === "ramp") {
        out.push({ x: 0, y: 3.0 * s, z: -4 * s, rotY: 0 });
      }
    } else if (anchorType === "roof") {
      if (placingType === "roof") {
        out.push(
          // Side-by-side continuation along roof span
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 },
          // Gable A-frame ridge meet (opposite slope meeting cleanly at peak z=-2, y=+2)
          { x: 0, y: 0, z: -4 * s, rotY: Math.PI },
          // Eave-to-eave valley meet
          { x: 0, y: 0, z: 4 * s, rotY: Math.PI },
          // Continuous longer roof slope up or down
          { x: 0, y: 2.0 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: -2.0 * s, z: 4 * s, rotY: 0 }
        );
      } else if (placingType === "floor") {
        out.push(
          // Flat ceiling slab ("losa") connecting smoothly at ridge top (y+2.0) or eaves (y+0.0)
          { x: 0, y: 1.75 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: -0.25 * s, z: 4 * s, rotY: 0 },
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 }
        );
      } else if (isWall(placingType)) {
        out.push(
          { x: 0, y: -3.0 * s, z: 1.86 * s, rotY: 0 },
          { x: 0, y: -3.0 * s, z: -1.86 * s, rotY: Math.PI }
        );
      }
    } else if (anchorType === "pillar") {
      if (placingType === "pillar" || placingType === "floor") {
        out.push({ x: 0, y: 3.0 * s, z: 0, rotY: 0 });
      }
    }

    return out;
  }

  public placeCurrentPiece(): boolean {
    if (!this.buildMode || !this.currentGhostTransform) return false;
    if (!this.currentGhostTransform.canAfford) return false;

    const def = this.selectedDef;
    if (!this.creativeInfinite) {
      this.woodCount -= def.cost;
    }

    const data: SerializedPiece = {
      type: def.type,
      pos: [
        this.currentGhostTransform.pos.x,
        this.currentGhostTransform.pos.y,
        this.currentGhostTransform.pos.z,
      ],
      rotY: this.currentGhostTransform.rotY,
      rotX: this.currentGhostTransform.rotX,
      scale: this.currentGhostTransform.scale,
    };

    this.spawnPiece(data);
    this.spawnWoodChips(this.currentGhostTransform.pos, 8);
    this.saveToStorage();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return true;
  }

  private getFootprintHalfExtents(type: BuildPieceType): { hx: number; hz: number } {
    switch (type) {
      case "floor":
      case "roof":
      case "ramp":
        return { hx: 2.0, hz: 2.0 };
      case "wall":
      case "doorway":
      case "window":
        return { hx: 2.0, hz: 0.25 };
      case "pillar":
        return { hx: 0.28, hz: 0.28 };
      case "block":
        return { hx: 1.0, hz: 1.0 };
    }
  }

  private getMaxTerrainUnderFootprint(
    cx: number,
    cz: number,
    rotY: number,
    type: BuildPieceType,
    scale: number
  ): number {
    const { hx, hz } = this.getFootprintHalfExtents(type);
    const shx = hx * scale;
    const shz = hz * scale;
    const cosA = Math.cos(rotY);
    const sinA = Math.sin(rotY);

    let maxH = getTerrainHeight(cx, cz);
    const corners = [
      [-shx, -shz],
      [shx, -shz],
      [-shx, shz],
      [shx, shz],
    ];
    for (const [lx, lz] of corners) {
      const wx = cx + lx * cosA + lz * sinA;
      const wz = cz - lx * sinA + lz * cosA;
      const h = getTerrainHeight(wx, wz);
      if (h > maxH) maxH = h;
    }
    return maxH;
  }

  public getBuildFootprints(): BuildFootprint[] {
    return this.pieces.map((p) => {
      const { hx, hz } = this.getFootprintHalfExtents(p.data.type);
      return {
        x: p.data.pos[0],
        z: p.data.pos[2],
        rotY: p.data.rotY,
        hx: hx * p.data.scale,
        hz: hz * p.data.scale,
      };
    });
  }

  private spawnPiece(data: SerializedPiece): PlacedPiece {
    const grp = this.buildVisualGroup(data.type, false);
    grp.position.set(data.pos[0], data.pos[1], data.pos[2]);
    grp.rotation.set(data.rotX, data.rotY, 0, "YXZ");
    grp.scale.setScalar(data.scale);
    this.group.add(grp);

    const parentEuler = new THREE.Euler(data.rotX, data.rotY, 0, "YXZ");
    const parentQuat = new THREE.Quaternion().setFromEuler(parentEuler);
    const parentPos = new THREE.Vector3(data.pos[0], data.pos[1], data.pos[2]);

    const { colliders: parts } = this.getPartsForType(data.type);
    const createdColliders: RAPIER.Collider[] = [];

    const placed: PlacedPiece = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      data,
      group: grp,
      colliders: createdColliders,
    };

    for (const part of parts) {
      const localOffset = new THREE.Vector3(
        part.offset[0] * data.scale,
        part.offset[1] * data.scale,
        part.offset[2] * data.scale
      ).applyQuaternion(parentQuat);

      const worldPos = parentPos.clone().add(localOffset);
      const partQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(part.rotX ?? 0, 0, 0)
      );
      const finalQuat = parentQuat.clone().multiply(partQuat);

      const desc = this.physics.RAPIER.ColliderDesc.cuboid(
        part.hx * data.scale,
        part.hy * data.scale,
        part.hz * data.scale
      )
        .setTranslation(worldPos.x, worldPos.y, worldPos.z)
        .setRotation({
          x: finalQuat.x,
          y: finalQuat.y,
          z: finalQuat.z,
          w: finalQuat.w,
        })
        .setFriction(0.8);

      const col = this.physics.world.createCollider(desc);
      createdColliders.push(col);
      this.colliderToPiece.set(col.handle, placed);
    }

    this.pieces.push(placed);
    return placed;
  }

  public removeTargetedPiece(camera: THREE.Camera): boolean {
    const origin = camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const hit = this.physics.castRayWithNormal(origin, dir, 18);
    if (!hit) return false;

    const target = this.colliderToPiece.get(hit.colliderHandle);
    if (!target) return false;

    for (const col of target.colliders) {
      this.colliderToPiece.delete(col.handle);
      this.physics.world.removeCollider(col, true);
    }
    this.group.remove(target.group);
    target.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });

    const idx = this.pieces.indexOf(target);
    if (idx !== -1) this.pieces.splice(idx, 1);

    const def = BUILD_PIECES.find((p) => p.type === target.data.type);
    if (def && !this.creativeInfinite) {
      this.woodCount += def.cost;
    }

    this.spawnWoodChips(
      new THREE.Vector3(target.data.pos[0], target.data.pos[1], target.data.pos[2]),
      10
    );
    this.saveToStorage();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return true;
  }

  public spawnWoodChips(pos: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.chipGeo, this.woodMat);
      mesh.position.copy(pos).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.6,
          0.3 + Math.random() * 0.6,
          (Math.random() - 0.5) * 0.6
        )
      );
      mesh.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.chips.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          2.2 + Math.random() * 3.5,
          (Math.random() - 0.5) * 4.5
        ),
        age: 0,
      });
    }
  }

  public updateEffects(dt: number): void {
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.age += dt;
      if (c.age > 1.1) {
        this.scene.remove(c.mesh);
        this.chips.splice(i, 1);
        continue;
      }
      c.vel.y -= 14.5 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += dt * 7;
      c.mesh.rotation.y += dt * 5;
      c.mesh.scale.setScalar(1 - c.age / 1.1);
    }
  }

  public clearAllBuilds(): void {
    for (const piece of [...this.pieces]) {
      for (const col of piece.colliders) {
        this.colliderToPiece.delete(col.handle);
        this.physics.world.removeCollider(col, true);
      }
      this.group.remove(piece.group);
      piece.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    }
    this.pieces = [];
    this.onStructuresChanged?.([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  public saveToStorage(): void {
    try {
      const payload = this.pieces.map((p) => p.data);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  public loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as SerializedPiece[];
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (item && item.type && Array.isArray(item.pos)) {
          this.spawnPiece(item);
        }
      }
      this.onStructuresChanged?.(this.getBuildFootprints());
    } catch {
      // ignore corrupt storage
    }
  }
}
