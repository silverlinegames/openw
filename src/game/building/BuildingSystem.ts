import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { BuildFootprint } from "../foliage/GrassSystem";
import { PhysicsWorld } from "../physics/PhysicsWorld";
import { getTerrainHeight } from "../terrain/worldData";
import { GameTextures } from "../textures/loadTextures";
import {
  BUILD_CATALOG,
  BuildPieceDef,
  BuildPieceType,
  CATALOG_BY_TYPE,
  DEFAULT_HOTBAR,
  FINISH_OPTIONS,
  FinishType,
  MATERIAL_PRESETS,
  MaterialId,
  PartBoxSpec,
} from "./catalog";

export type BuildToolMode = "place" | "paint" | "move" | "link" | "stretch";

export interface SerializedPiece {
  id: string;
  type: BuildPieceType;
  pos: [number, number, number];
  rotY: number;
  rotX: number;
  scale: number;
  material: MaterialId;
  color: string;
  finish: FinishType;
  active: boolean;
  links: string[];
}

interface ColliderPartBinding {
  collider: RAPIER.Collider;
  localOffset: [number, number, number];
  localRotX: number;
  hx: number;
  hy: number;
  hz: number;
  moving: boolean;
}

interface PlacedPiece {
  id: string;
  data: SerializedPiece;
  group: THREE.Group;
  colliders: ColliderPartBinding[];
  movingMeshes: { mesh: THREE.Mesh; basePos: THREE.Vector3; baseRot: THREE.Euler }[];
  glowMeshes: THREE.Mesh[];
  pointLight?: THREE.PointLight;
  animProgress: number; // 0..1 smooth state for doors, levers, actuators
  rotorAngle: number;
  buttonTimer: number;
  paintableMeshes: { mesh: THREE.Mesh; role: PartBoxSpec["role"] }[];
  dropParts: { mesh: THREE.Mesh; basePos: THREE.Vector3; delay: number }[];
  dropElapsed: number;
  dropActive: boolean;
}

type UndoAction =
  | { kind: "place"; pieceId: string }
  | { kind: "batchPlace"; pieceIds: string[] }
  | { kind: "delete"; snapshot: SerializedPiece }
  | {
      kind: "paint";
      pieceId: string;
      prevMaterial: MaterialId;
      prevColor: string;
      prevFinish: FinishType;
    }
  | {
      kind: "move";
      pieceId: string;
      prevPos: [number, number, number];
      prevRotY: number;
      prevRotX: number;
      prevScale: number;
    }
  | { kind: "link"; sourceId: string; targetId: string; added: boolean };

interface WoodChip {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
}

const STORAGE_KEY = "terra-viva-builds-v3";

export class BuildingSystem {
  public group = new THREE.Group();
  public pieces: PlacedPiece[] = [];
  public pieceById = new Map<string, PlacedPiece>();
  public colliderToPiece = new Map<number, PlacedPiece>();
  public onStructuresChanged?: (footprints: BuildFootprint[]) => void;

  // Player construction state
  public buildMode = true;
  public toolMode: BuildToolMode = "place";
  public selectedType: BuildPieceType = "floor";
  public hotbarTypes: BuildPieceType[] = [...DEFAULT_HOTBAR];
  public hotbarIndex = 0;

  public snapEnabled = true;
  public creativeInfinite = false;
  public woodCount = 150;

  public yawDeg = 0;
  public tiltIndex = 0;
  public scale = 1.0;

  // Paint & Material selection
  public selectedMaterial: MaterialId | null = null; // null = use piece default
  public paintMaterial: MaterialId = "wood";
  public paintColor = "#ffffff";
  public paintFinish: FinishType = "satin";

  // Move / Link / Stretch / Highlight state
  private movingPieceSnapshot: SerializedPiece | null = null;
  public linkSourceId: string | null = null;
  private highlightedPiece: PlacedPiece | null = null;
  private linkLinesGroup = new THREE.Group();
  private undoStack: UndoAction[] = [];

  private stretchAnchor: {
    pos: THREE.Vector3;
    rotY: number;
    rotX: number;
    scale: number;
    type: BuildPieceType;
  } | null = null;
  private stretchGhostGroup = new THREE.Group();
  private stretchPendingTransforms: {
    pos: THREE.Vector3;
    rotY: number;
    rotX: number;
    scale: number;
  }[] = [];

  private readonly tiltAngles = [0, (26 * Math.PI) / 180, Math.PI / 4, Math.PI / 2];

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private textures: GameTextures;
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
    this.textures = textures;
    scene.add(this.group);
    scene.add(this.linkLinesGroup);
    scene.add(this.stretchGhostGroup);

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
    return CATALOG_BY_TYPE.get(this.selectedType) ?? BUILD_CATALOG[0];
  }

  public get isCarryingMovedPiece(): boolean {
    return this.movingPieceSnapshot !== null;
  }

  public get isStretching(): boolean {
    return this.stretchAnchor !== null;
  }

  public get stretchCount(): number {
    return this.stretchPendingTransforms.length;
  }

  public get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public selectHotbarSlot(slotIdx: number): void {
    if (slotIdx < 0 || slotIdx >= this.hotbarTypes.length) return;
    this.hotbarIndex = slotIdx;
    this.selectCatalogPiece(this.hotbarTypes[slotIdx]);
  }

  public selectCatalogPiece(type: BuildPieceType): void {
    const def = CATALOG_BY_TYPE.get(type);
    if (!def) return;
    this.cancelMoveIfActive();
    this.selectedType = type;
    this.toolMode = "place";
    this.buildMode = true;
    const existingSlot = this.hotbarTypes.indexOf(type);
    if (existingSlot !== -1) {
      this.hotbarIndex = existingSlot;
    } else {
      this.hotbarTypes[this.hotbarIndex] = type;
    }
    this.rebuildGhost();
  }

  public setToolMode(mode: BuildToolMode): void {
    if (mode !== "move") this.cancelMoveIfActive();
    if (mode !== "link") this.linkSourceId = null;
    if (mode !== "stretch") this.cancelStretch();
    this.toolMode = mode;
    this.buildMode = true;
    if (mode === "place" || mode === "stretch") {
      this.rebuildGhost();
    } else if (this.ghostGroup) {
      this.ghostGroup.visible = false;
    }
    this.refreshLinkLines();
  }

  public cancelStretch(): void {
    this.stretchAnchor = null;
    this.stretchPendingTransforms = [];
    this.clearStretchGhosts();
  }

  private clearStretchGhosts(): void {
    while (this.stretchGhostGroup.children.length > 0) {
      const child = this.stretchGhostGroup.children[0];
      this.stretchGhostGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    }
  }

  public rotateYaw(deltaDeg: number): void {
    const step = this.snapEnabled ? 90 : deltaDeg;
    const raw = (this.yawDeg + step + 360) % 360;
    this.yawDeg = this.snapEnabled ? (Math.round(raw / 90) * 90) % 360 : raw;
  }

  public cycleTilt(): void {
    this.tiltIndex = (this.tiltIndex + 1) % this.tiltAngles.length;
  }

  public adjustScale(delta: number): void {
    if (!this.selectedDef.scalable) return;
    this.scale = THREE.MathUtils.clamp(
      Math.round((this.scale + delta) * 10) / 10,
      0.5,
      2.5
    );
  }

  public toggleBuildMode(): void {
    this.buildMode = !this.buildMode;
    if (!this.buildMode) {
      this.cancelMoveIfActive();
      this.cancelStretch();
      this.linkSourceId = null;
      this.setHighlight(null);
    }
    if (this.ghostGroup) {
      this.ghostGroup.visible =
        this.buildMode && (this.toolMode === "place" || this.toolMode === "stretch");
    }
    this.refreshLinkLines();
  }

  private cancelMoveIfActive(): void {
    if (!this.movingPieceSnapshot) return;
    this.spawnPiece(this.movingPieceSnapshot);
    this.movingPieceSnapshot = null;
    this.onStructuresChanged?.(this.getBuildFootprints());
  }

  private createMaterialForPiece(
    materialId: MaterialId,
    colorHex: string,
    finish: FinishType,
    role: PartBoxSpec["role"],
    pieceType?: BuildPieceType
  ): THREE.MeshStandardMaterial {
    const preset =
      MATERIAL_PRESETS.find((m) => m.id === materialId) ?? MATERIAL_PRESETS[0];
    const finishOpt =
      FINISH_OPTIONS.find((f) => f.id === finish) ?? FINISH_OPTIONS[1];
    const roughness = THREE.MathUtils.clamp(
      preset.baseRoughness + finishOpt.roughnessDelta,
      0.03,
      0.98
    );

    const tint = new THREE.Color(colorHex || preset.defaultColor || "#ffffff");
    if (role === "trim") {
      tint.multiplyScalar(0.76);
    } else if (role === "accent") {
      tint.lerp(new THREE.Color(0xffffff), 0.35);
    } else if (role === "glow") {
      const isNeon = pieceType === "neon_bar";
      const isFire = pieceType === "campfire";
      return new THREE.MeshStandardMaterial({
        color: isNeon ? 0xa5f3fc : isFire ? 0xffb347 : 0xffe8b6,
        emissive: isNeon ? 0x06b6d4 : isFire ? 0xff6b00 : 0xffbe55,
        emissiveIntensity: isNeon ? 1.8 : 0.85,
        roughness: 0.18,
      });
    }

    // Real crystal / tinted architectural glass with crisp Fresnel reflections
    if (materialId === "glass" || materialId === "tintedglass") {
      const isClear = materialId === "glass";
      return new THREE.MeshPhysicalMaterial({
        color: colorHex && colorHex !== "#ffffff" ? tint : new THREE.Color(preset.defaultColor),
        roughness: isClear ? 0.04 : 0.07,
        metalness: isClear ? 0.04 : 0.12,
        transparent: true,
        opacity: isClear ? 0.30 : 0.56,
        reflectivity: 0.95,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.52,
        depthWrite: false,
      });
    }

    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      roughness,
      metalness: preset.metalness,
      transparent: preset.opacity < 1.0,
      opacity: preset.opacity,
    });

    if (materialId === "wood") {
      mat.map = role === "trim" ? this.textures.treeBark : this.textures.woodPlanks;
      mat.normalMap =
        role === "trim"
          ? this.textures.treeBarkNormal
          : this.textures.woodPlanksNormal;
      mat.normalScale = new THREE.Vector2(0.85, 0.85);
    } else if (materialId === "darkwood") {
      mat.map = this.textures.woodDark;
      mat.normalMap = this.textures.woodPlanksNormal;
      mat.normalScale = new THREE.Vector2(0.85, 0.85);
    } else if (materialId === "stone") {
      mat.map = this.textures.cliffRock;
      mat.normalMap = this.textures.cliffRockNormal;
      mat.normalScale = new THREE.Vector2(1.0, 1.0);
    } else if (materialId === "brick") {
      mat.map = this.textures.stoneBrick;
      mat.normalMap = this.textures.cliffRockNormal;
      mat.normalScale = new THREE.Vector2(0.75, 0.75);
    } else if (materialId === "concrete") {
      mat.map = this.textures.concreteLight;
    } else if (materialId === "metal") {
      mat.map = this.textures.metalPanel;
    }

    return mat;
  }

  private buildVisualGroup(
    def: BuildPieceDef,
    isGhost: boolean,
    materialId: MaterialId,
    colorHex: string,
    finish: FinishType
  ): {
    group: THREE.Group;
    movingMeshes: { mesh: THREE.Mesh; basePos: THREE.Vector3; baseRot: THREE.Euler }[];
    glowMeshes: THREE.Mesh[];
    paintableMeshes: { mesh: THREE.Mesh; role: PartBoxSpec["role"] }[];
  } {
    const grp = new THREE.Group();
    const movingMeshes: { mesh: THREE.Mesh; basePos: THREE.Vector3; baseRot: THREE.Euler }[] = [];
    const glowMeshes: THREE.Mesh[] = [];
    const paintableMeshes: { mesh: THREE.Mesh; role: PartBoxSpec["role"] }[] = [];

    for (const part of def.visuals) {
      const geo =
        part.shape === "cylinder"
          ? new THREE.CylinderGeometry(part.w, part.w, part.h, 14)
          : new THREE.BoxGeometry(part.w, part.h, part.d);
      const mat = isGhost
        ? this.ghostValidMat
        : this.createMaterialForPiece(materialId, colorHex, finish, part.role, def.type);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(part.offset[0], part.offset[1], part.offset[2]);
      mesh.rotation.set(part.rotX ?? 0, part.rotY ?? 0, part.rotZ ?? 0);
      if (!isGhost) {
        mesh.castShadow =
          materialId !== "glass" && materialId !== "tintedglass" && part.role !== "glow";
        mesh.receiveShadow = true;
      }
      grp.add(mesh);

      if (!isGhost) {
        paintableMeshes.push({ mesh, role: part.role });
        if (part.role === "moving") {
          movingMeshes.push({
            mesh,
            basePos: mesh.position.clone(),
            baseRot: mesh.rotation.clone(),
          });
        }
        if (part.role === "glow") {
          glowMeshes.push(mesh);
        }
      }
    }

    return { group: grp, movingMeshes, glowMeshes, paintableMeshes };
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
    const def = this.selectedDef;
    const matId = this.movingPieceSnapshot?.material ?? this.selectedMaterial ?? def.defaultMaterial;
    const col = this.movingPieceSnapshot?.color ?? this.paintColor;
    const fin = this.movingPieceSnapshot?.finish ?? this.paintFinish;

    this.ghostGroup = this.buildVisualGroup(def, true, matId, col, fin).group;
    this.ghostType = def.type;
    this.scene.add(this.ghostGroup);
  }

  public getPieceUnderCrosshair(camera: THREE.Camera): {
    piece: PlacedPiece;
    hitPoint: THREE.Vector3;
  } | null {
    const origin = camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const hit = this.physics.castRayWithNormal(origin, dir, 18);
    if (!hit) return null;
    const piece = this.colliderToPiece.get(hit.colliderHandle);
    if (!piece) return null;
    return { piece, hitPoint: hit.point };
  }

  private setHighlight(piece: PlacedPiece | null): void {
    if (this.highlightedPiece === piece) return;
    if (this.highlightedPiece) {
      for (const pm of this.highlightedPiece.paintableMeshes) {
        if (pm.role === "glow") continue;
        const m = pm.mesh.material as THREE.MeshStandardMaterial;
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }
    this.highlightedPiece = piece;
    if (piece && this.buildMode && this.toolMode !== "place") {
      const tint =
        this.toolMode === "paint"
          ? 0x38bdf8
          : this.toolMode === "move"
          ? 0xfbbf24
          : 0xa855f7;
      for (const pm of piece.paintableMeshes) {
        if (pm.role === "glow") continue;
        const m = pm.mesh.material as THREE.MeshStandardMaterial;
        m.emissive.setHex(tint);
        m.emissiveIntensity = 0.25;
      }
    }
  }

  public updatePreview(camera: THREE.Camera): PlacedPiece | null {
    const hovered = this.getPieceUnderCrosshair(camera);
    this.setHighlight(hovered?.piece ?? null);

    if (!this.buildMode || (this.toolMode !== "place" && this.toolMode !== "move" && this.toolMode !== "stretch")) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.clearStretchGhosts();
      this.currentGhostTransform = null;
      return hovered?.piece ?? null;
    }

    if (this.toolMode === "move" && !this.movingPieceSnapshot) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.clearStretchGhosts();
      this.currentGhostTransform = null;
      return hovered?.piece ?? null;
    }

    const def = this.selectedDef;
    if (!this.ghostGroup || this.ghostType !== def.type) {
      this.rebuildGhost();
    }
    if (!this.ghostGroup) return hovered?.piece ?? null;

    const origin = camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const hit = this.physics.castRayWithNormal(origin, dir, 28);

    const rawPoint = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, 11);
    const hitPiece = hit ? this.colliderToPiece.get(hit.colliderHandle) ?? null : null;

    // Handle active Stretch Mode (integer full-piece grid stretching!)
    if (this.toolMode === "stretch" && this.stretchAnchor) {
      this.ghostGroup.visible = false;
      this.updateStretchGhosts(rawPoint);
      return hovered?.piece ?? null;
    }
    this.clearStretchGhosts();
    this.ghostGroup.visible = true;

    let targetPos = rawPoint.clone();
    let rotY = this.snapEnabled
      ? Math.round(this.yawDeg / 90) * (Math.PI / 2)
      : THREE.MathUtils.degToRad(this.yawDeg);
    const isStructuralPiece = def.category === "estructuras";
    const rotX =
      this.snapEnabled && isStructuralPiece ? 0 : this.tiltAngles[this.tiltIndex];
    let snappedToStructure = false;

    if (this.snapEnabled && this.pieces.length > 0 && rotX === 0) {
      const snapResult = this.findBestStructureSnap(def.type, rawPoint, hitPiece);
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
          def.type === "floor" || def.type === "roof" ? 2.0 * this.scale : 0.25 * this.scale
        );
      }
      if (this.snapEnabled) {
        // Strict orthogonal 4.0m world grid for floors/roofs/ramps so structures NEVER go crooked!
        const isCell4 =
          def.type === "floor" || def.type === "roof" || def.type === "ramp";
        const isWallLike =
          def.type === "wall" ||
          def.type === "doorframe" ||
          def.type === "window" ||
          def.type === "arch" ||
          def.type === "fence";
        const gridXZ = isCell4
          ? 4.0
          : isWallLike
          ? 2.0
          : def.category === "muebles" || def.category === "interactivos"
          ? 0.5
          : 1.0;

        if (isCell4) {
          targetPos.x = Math.round(targetPos.x / 4.0) * 4.0;
          targetPos.z = Math.round(targetPos.z / 4.0) * 4.0;
        } else if (isWallLike) {
          // Lock wall centerline along cell edge (parallel to X or Z)
          const rotStep = Math.round(rotY / (Math.PI / 2)) % 2;
          if (rotStep === 0) {
            targetPos.x = Math.round(targetPos.x / 4.0) * 4.0;
            targetPos.z = Math.round((targetPos.z - 2.0) / 4.0) * 4.0 + 2.0;
          } else {
            targetPos.x = Math.round((targetPos.x - 2.0) / 4.0) * 4.0 + 2.0;
            targetPos.z = Math.round(targetPos.z / 4.0) * 4.0;
          }
        } else {
          targetPos.x = Math.round(targetPos.x / gridXZ) * gridXZ;
          targetPos.z = Math.round(targetPos.z / gridXZ) * gridXZ;
        }
      }

      if (!hitPiece) {
        const minSurfaceY = this.getMaxTerrainUnderFootprint(
          targetPos.x,
          targetPos.z,
          rotY,
          def.type,
          this.scale
        );
        const elevatedY = minSurfaceY + 0.06;
        if (this.snapEnabled) {
          targetPos.y = Math.max(targetPos.y, Math.ceil(elevatedY * 2) / 2);
        } else {
          targetPos.y = Math.max(targetPos.y, elevatedY);
        }
      } else if (this.snapEnabled) {
        targetPos.y = Math.round(targetPos.y * 4) / 4;
      }
    }

    const canAfford =
      this.movingPieceSnapshot !== null ||
      this.creativeInfinite ||
      this.woodCount >= def.cost;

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
    return hovered?.piece ?? null;
  }

  public performPrimaryToolAction(camera: THREE.Camera): string | null {
    if (!this.buildMode) return null;

    if (this.toolMode === "paint") {
      const hovered = this.getPieceUnderCrosshair(camera);
      if (!hovered) return "Apunta a una pieza para pintarla";
      this.paintExistingPiece(hovered.piece);
      return `Pintado (${this.paintMaterial})`;
    }

    if (this.toolMode === "move") {
      if (!this.movingPieceSnapshot) {
        const hovered = this.getPieceUnderCrosshair(camera);
        if (!hovered) return "Apunta a una pieza para moverla";
        this.pickUpPieceForMove(hovered.piece);
        return "Pieza recogida — haz clic para reubicar";
      }
      return this.finishMovePiece() ? "Pieza movida" : null;
    }

    if (this.toolMode === "link") {
      const hovered = this.getPieceUnderCrosshair(camera);
      if (!hovered) {
        this.linkSourceId = null;
        return "Vinculación cancelada";
      }
      return this.handleLinkTarget(hovered.piece);
    }

    if (this.toolMode === "stretch") {
      if (!this.stretchAnchor) {
        if (!this.currentGhostTransform) return null;
        this.stretchAnchor = {
          pos: this.currentGhostTransform.pos.clone(),
          rotY: this.currentGhostTransform.rotY,
          rotX: this.currentGhostTransform.rotX,
          scale: this.currentGhostTransform.scale,
          type: this.selectedDef.type,
        };
        return `Ancla fijada — apunta y haz clic para colocar filas completas de ${this.selectedDef.label}`;
      }
      return this.commitStretchPlacement();
    }

    // Place mode
    if (this.placeCurrentPiece()) {
      return null;
    }
    return "Madera insuficiente — tala árboles (F) o activa ∞ (B)";
  }

  private updateStretchGhosts(aimPoint: THREE.Vector3): void {
    const anchor = this.stretchAnchor;
    if (!anchor) return;
    const def = CATALOG_BY_TYPE.get(anchor.type) ?? this.selectedDef;
    const s = anchor.scale;

    // Transform delta into anchor's local yaw frame so stretching aligns strictly with the piece grid
    const delta = aimPoint.clone().sub(anchor.pos);
    const cosA = Math.cos(-anchor.rotY);
    const sinA = Math.sin(-anchor.rotY);
    const localX = delta.x * cosA + delta.z * sinA;
    const localZ = -delta.x * sinA + delta.z * cosA;
    const localY = delta.y;

    const transforms: { pos: THREE.Vector3; rotY: number; rotX: number; scale: number }[] = [];
    const rotVec = (lx: number, ly: number, lz: number) => {
      const wx = lx * Math.cos(anchor.rotY) + lz * Math.sin(anchor.rotY);
      const wz = -lx * Math.sin(anchor.rotY) + lz * Math.cos(anchor.rotY);
      return anchor.pos.clone().add(new THREE.Vector3(wx, ly, wz));
    };

    if (anchor.type === "floor" || anchor.type === "roof") {
      const step = 4.0 * s;
      const nx = THREE.MathUtils.clamp(Math.round(localX / step), -6, 6);
      const nz = THREE.MathUtils.clamp(Math.round(localZ / step), -6, 6);
      const sx = nx >= 0 ? 1 : -1;
      const sz = nz >= 0 ? 1 : -1;
      for (let ix = 0; ix !== nx + sx; ix += sx) {
        for (let iz = 0; iz !== nz + sz; iz += sz) {
          if (transforms.length >= 49) break;
          transforms.push({
            pos: rotVec(ix * step, 0, iz * step),
            rotY: anchor.rotY,
            rotX: anchor.rotX,
            scale: s,
          });
        }
      }
    } else if (
      anchor.type === "wall" ||
      anchor.type === "doorframe" ||
      anchor.type === "window" ||
      anchor.type === "arch" ||
      anchor.type === "fence"
    ) {
      const stepX = 4.0 * s;
      const stepY = 3.0 * s;
      const nx = THREE.MathUtils.clamp(Math.round(localX / stepX), -9, 9);
      const ny =
        anchor.type === "fence"
          ? 0
          : THREE.MathUtils.clamp(Math.round(localY / stepY), 0, 4);
      const sx = nx >= 0 ? 1 : -1;
      for (let iy = 0; iy <= ny; iy++) {
        for (let ix = 0; ix !== nx + sx; ix += sx) {
          if (transforms.length >= 45) break;
          transforms.push({
            pos: rotVec(ix * stepX, iy * stepY, 0),
            rotY: anchor.rotY,
            rotX: anchor.rotX,
            scale: s,
          });
        }
      }
    } else {
      const stepX = Math.max(1.0, (def.footprint.hx * 2 || 2.0) * s);
      const nx = THREE.MathUtils.clamp(Math.round(localX / stepX), -8, 8);
      const sx = nx >= 0 ? 1 : -1;
      for (let ix = 0; ix !== nx + sx; ix += sx) {
        transforms.push({
          pos: rotVec(ix * stepX, 0, 0),
          rotY: anchor.rotY,
          rotX: anchor.rotX,
          scale: s,
        });
      }
    }

    this.stretchPendingTransforms = transforms;
    const totalCost = transforms.length * def.cost;
    const canAfford = this.creativeInfinite || this.woodCount >= totalCost;
    const mat = canAfford ? this.ghostValidMat : this.ghostInvalidMat;

    // Rebuild lightweight ghost clones matching transforms.length
    this.clearStretchGhosts();
    for (const tr of transforms) {
      const g = this.buildVisualGroup(
        def,
        true,
        this.selectedMaterial ?? def.defaultMaterial,
        this.paintColor,
        this.paintFinish
      ).group;
      g.position.copy(tr.pos);
      g.rotation.set(tr.rotX, tr.rotY, 0, "YXZ");
      g.scale.setScalar(tr.scale);
      g.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).material = mat;
        }
      });
      this.stretchGhostGroup.add(g);
    }
  }

  private commitStretchPlacement(): string {
    const anchor = this.stretchAnchor;
    const list = this.stretchPendingTransforms;
    if (!anchor || list.length === 0) {
      this.cancelStretch();
      return "Estiramiento cancelado";
    }

    const def = CATALOG_BY_TYPE.get(anchor.type) ?? this.selectedDef;
    const totalCost = list.length * def.cost;
    if (!this.creativeInfinite && this.woodCount < totalCost) {
      return `Necesitas ${totalCost} de madera para ${list.length} piezas (tienes ${this.woodCount})`;
    }

    if (!this.creativeInfinite) {
      this.woodCount -= totalCost;
    }

    const createdIds: string[] = [];
    list.forEach((tr, idx) => {
      const id = `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      createdIds.push(id);
      this.spawnPiece(
        {
          id,
          type: anchor.type,
          pos: [tr.pos.x, tr.pos.y, tr.pos.z],
          rotY: tr.rotY,
          rotX: tr.rotX,
          scale: tr.scale,
          material: this.selectedMaterial ?? def.defaultMaterial,
          color: this.paintColor,
          finish: this.paintFinish,
          active: false,
          links: [],
        },
        true,
        idx * 0.032
      );
    });

    this.undoStack.push({ kind: "batchPlace", pieceIds: createdIds });
    this.spawnWoodChips(anchor.pos, 10);
    this.cancelStretch();
    this.saveToStorage();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return `Construidas ${createdIds.length} piezas (${def.label})`;
  }

  public placeCurrentPiece(): boolean {
    if (!this.currentGhostTransform || !this.currentGhostTransform.canAfford) {
      return false;
    }

    const def = this.selectedDef;
    if (!this.creativeInfinite) {
      this.woodCount -= def.cost;
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const data: SerializedPiece = {
      id,
      type: def.type,
      pos: [
        this.currentGhostTransform.pos.x,
        this.currentGhostTransform.pos.y,
        this.currentGhostTransform.pos.z,
      ],
      rotY: this.currentGhostTransform.rotY,
      rotX: this.currentGhostTransform.rotX,
      scale: this.currentGhostTransform.scale,
      material: this.selectedMaterial ?? def.defaultMaterial,
      color: this.paintColor,
      finish: this.paintFinish,
      active: false,
      links: [],
    };

    this.spawnPiece(data);
    this.undoStack.push({ kind: "place", pieceId: id });
    this.spawnWoodChips(this.currentGhostTransform.pos, 7);
    this.saveToStorage();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return true;
  }

  public pickUpPieceForMove(piece: PlacedPiece): void {
    this.movingPieceSnapshot = {
      ...piece.data,
      pos: [...piece.data.pos],
      links: [...piece.data.links],
    };
    this.selectedType = piece.data.type;
    this.yawDeg = Math.round(THREE.MathUtils.radToDeg(piece.data.rotY));
    this.scale = piece.data.scale;
    this.toolMode = "move";
    this.buildMode = true;

    this.destroyPieceInstance(piece, false);
    this.rebuildGhost();
    this.onStructuresChanged?.(this.getBuildFootprints());
  }

  public finishMovePiece(): boolean {
    if (!this.movingPieceSnapshot || !this.currentGhostTransform) return false;
    const snap = this.movingPieceSnapshot;
    const movedData: SerializedPiece = {
      ...snap,
      pos: [
        this.currentGhostTransform.pos.x,
        this.currentGhostTransform.pos.y,
        this.currentGhostTransform.pos.z,
      ],
      rotY: this.currentGhostTransform.rotY,
      rotX: this.currentGhostTransform.rotX,
      scale: this.currentGhostTransform.scale,
    };

    this.spawnPiece(movedData);
    this.undoStack.push({
      kind: "move",
      pieceId: snap.id,
      prevPos: snap.pos,
      prevRotY: snap.rotY,
      prevRotX: snap.rotX,
      prevScale: snap.scale,
    });

    this.movingPieceSnapshot = null;
    this.toolMode = "place";
    this.saveToStorage();
    this.refreshLinkLines();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return true;
  }

  public duplicateTargetedPiece(camera: THREE.Camera): string | null {
    const hovered = this.getPieceUnderCrosshair(camera);
    if (!hovered) return null;
    const d = hovered.piece.data;
    this.cancelMoveIfActive();
    this.selectedType = d.type;
    this.selectedMaterial = d.material;
    this.paintMaterial = d.material;
    this.paintColor = d.color;
    this.paintFinish = d.finish;
    this.scale = d.scale;
    this.yawDeg = Math.round(THREE.MathUtils.radToDeg(d.rotY));
    this.toolMode = "place";
    this.buildMode = true;
    this.rebuildGhost();
    return `Duplicando: ${CATALOG_BY_TYPE.get(d.type)?.label ?? d.type}`;
  }

  public paintExistingPiece(piece: PlacedPiece): void {
    const prevMat = piece.data.material;
    const prevCol = piece.data.color;
    const prevFin = piece.data.finish;

    piece.data.material = this.paintMaterial;
    piece.data.color = this.paintColor;
    piece.data.finish = this.paintFinish;
    this.applyPaintToPiece(piece);

    this.undoStack.push({
      kind: "paint",
      pieceId: piece.id,
      prevMaterial: prevMat,
      prevColor: prevCol,
      prevFinish: prevFin,
    });
    this.saveToStorage();
  }

  private applyPaintToPiece(piece: PlacedPiece): void {
    for (const pm of piece.paintableMeshes) {
      if (pm.role === "glow") continue;
      const oldMat = pm.mesh.material as THREE.Material;
      pm.mesh.material = this.createMaterialForPiece(
        piece.data.material,
        piece.data.color,
        piece.data.finish,
        pm.role,
        piece.data.type
      );
      pm.mesh.castShadow =
        piece.data.material !== "glass" && piece.data.material !== "tintedglass";
      oldMat.dispose();
    }
    this.highlightedPiece = null;
  }

  public handleLinkTarget(piece: PlacedPiece): string {
    const def = CATALOG_BY_TYPE.get(piece.data.type);
    if (!def) return "Pieza no compatible";

    if (!this.linkSourceId) {
      if (!def.isControlSource) {
        return "Primero apunta a un Control (Botón, Palanca o Interruptor)";
      }
      this.linkSourceId = piece.id;
      return `Fuente: ${def.label} — ahora apunta a Puerta, Foco, Actuador o Rotor`;
    }

    if (piece.id === this.linkSourceId) {
      this.linkSourceId = null;
      return "Vinculación cancelada";
    }

    if (!def.isControlTarget) {
      return "El destino debe ser Puerta, Lámpara, Foco, Actuador o Rotor";
    }

    const src = this.pieceById.get(this.linkSourceId);
    if (!src) {
      this.linkSourceId = null;
      return "Control origen no encontrado";
    }

    const idx = src.data.links.indexOf(piece.id);
    const added = idx === -1;
    if (added) {
      src.data.links.push(piece.id);
    } else {
      src.data.links.splice(idx, 1);
    }

    this.undoStack.push({
      kind: "link",
      sourceId: src.id,
      targetId: piece.id,
      added,
    });
    this.linkSourceId = null;
    this.saveToStorage();
    this.refreshLinkLines();
    return added ? "¡Mecanismo vinculado!" : "Vínculo eliminado";
  }

  public interactWithTargetedPiece(camera: THREE.Camera): string | null {
    const hovered = this.getPieceUnderCrosshair(camera);
    if (!hovered) return null;
    const piece = hovered.piece;
    const def = CATALOG_BY_TYPE.get(piece.data.type);
    if (!def?.interactiveKind) return null;

    if (def.interactiveKind === "button") {
      piece.data.active = true;
      piece.buttonTimer = 2.5;
      this.setTargetsState(piece, true);
      this.saveToStorage();
      return "Botón pulsado (2.5 s)";
    }

    piece.data.active = !piece.data.active;
    if (def.isControlSource) {
      this.setTargetsState(piece, piece.data.active);
    }
    this.saveToStorage();
    return `${def.label}: ${piece.data.active ? "Activado" : "Desactivado"}`;
  }

  private setTargetsState(source: PlacedPiece, state: boolean): void {
    for (const targetId of source.data.links) {
      const target = this.pieceById.get(targetId);
      if (target) {
        target.data.active = state;
      }
    }
  }

  public undoLastAction(): string | null {
    const action = this.undoStack.pop();
    if (!action) return "No hay acciones para deshacer";

    if (action.kind === "place") {
      const p = this.pieceById.get(action.pieceId);
      if (p) this.destroyPieceInstance(p, false);
      this.saveToStorage();
      this.refreshLinkLines();
      this.onStructuresChanged?.(this.getBuildFootprints());
      return "Deshecho: pieza eliminada";
    }

    if (action.kind === "batchPlace") {
      for (const id of action.pieceIds) {
        const p = this.pieceById.get(id);
        if (p) this.destroyPieceInstance(p, false);
      }
      this.saveToStorage();
      this.refreshLinkLines();
      this.onStructuresChanged?.(this.getBuildFootprints());
      return `Deshecho: ${action.pieceIds.length} piezas eliminadas`;
    }

    if (action.kind === "delete") {
      this.spawnPiece(action.snapshot);
      this.saveToStorage();
      this.refreshLinkLines();
      this.onStructuresChanged?.(this.getBuildFootprints());
      return "Deshecho: pieza restaurada";
    }

    if (action.kind === "paint") {
      const p = this.pieceById.get(action.pieceId);
      if (p) {
        p.data.material = action.prevMaterial;
        p.data.color = action.prevColor;
        p.data.finish = action.prevFinish;
        this.applyPaintToPiece(p);
        this.saveToStorage();
      }
      return "Deshecho: pintura revertida";
    }

    if (action.kind === "move") {
      const p = this.pieceById.get(action.pieceId);
      if (p) {
        const restored: SerializedPiece = {
          ...p.data,
          pos: action.prevPos,
          rotY: action.prevRotY,
          rotX: action.prevRotX,
          scale: action.prevScale,
        };
        this.destroyPieceInstance(p, false);
        this.spawnPiece(restored);
        this.saveToStorage();
        this.refreshLinkLines();
        this.onStructuresChanged?.(this.getBuildFootprints());
      }
      return "Deshecho: movimiento revertido";
    }

    if (action.kind === "link") {
      const src = this.pieceById.get(action.sourceId);
      if (src) {
        if (action.added) {
          src.data.links = src.data.links.filter((id) => id !== action.targetId);
        } else if (!src.data.links.includes(action.targetId)) {
          src.data.links.push(action.targetId);
        }
        this.saveToStorage();
        this.refreshLinkLines();
      }
      return "Deshecho: vínculo revertido";
    }

    return null;
  }

  public removeTargetedPiece(camera: THREE.Camera): boolean {
    const hovered = this.getPieceUnderCrosshair(camera);
    if (!hovered) return false;
    const target = hovered.piece;
    const snapshot: SerializedPiece = {
      ...target.data,
      pos: [...target.data.pos],
      links: [...target.data.links],
    };

    const def = CATALOG_BY_TYPE.get(target.data.type);
    if (def && !this.creativeInfinite) {
      this.woodCount += def.cost;
    }

    this.destroyPieceInstance(target, true);
    this.undoStack.push({ kind: "delete", snapshot });
    this.saveToStorage();
    this.refreshLinkLines();
    this.onStructuresChanged?.(this.getBuildFootprints());
    return true;
  }

  private destroyPieceInstance(target: PlacedPiece, withChips: boolean): void {
    if (this.highlightedPiece === target) this.highlightedPiece = null;
    for (const c of target.colliders) {
      this.colliderToPiece.delete(c.collider.handle);
      this.physics.world.removeCollider(c.collider, true);
    }
    this.group.remove(target.group);
    target.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });

    this.pieceById.delete(target.id);
    const idx = this.pieces.indexOf(target);
    if (idx !== -1) this.pieces.splice(idx, 1);

    if (withChips) {
      this.spawnWoodChips(
        new THREE.Vector3(target.data.pos[0], target.data.pos[1], target.data.pos[2]),
        9
      );
    }
  }

  private spawnPiece(
    data: SerializedPiece,
    animateDrop = true,
    staggerDelay = 0
  ): PlacedPiece {
    const def = CATALOG_BY_TYPE.get(data.type) ?? BUILD_CATALOG[0];
    const built = this.buildVisualGroup(
      def,
      false,
      data.material,
      data.color,
      data.finish
    );

    const grp = built.group;
    grp.position.set(data.pos[0], data.pos[1], data.pos[2]);
    grp.rotation.set(data.rotX, data.rotY, 0, "YXZ");
    grp.scale.setScalar(data.scale);
    this.group.add(grp);

    const dropParts = built.paintableMeshes.map((pm, idx) => ({
      mesh: pm.mesh,
      basePos: pm.mesh.position.clone(),
      delay: staggerDelay + idx * 0.032,
    }));
    if (animateDrop) {
      for (const dp of dropParts) {
        dp.mesh.position.y = dp.basePos.y + 1.45;
        dp.mesh.scale.setScalar(0.55);
      }
    }

    let pointLight: THREE.PointLight | undefined;
    if (def.interactiveKind === "lamp") {
      const isBig = data.type === "lamp_ctrl";
      const isNeon = data.type === "neon_bar";
      const isFire = data.type === "campfire";
      const isCeiling = data.type === "ceiling_light";
      const color = isNeon ? 0x22d3ee : isFire ? 0xff8c2b : isCeiling ? 0xfff5dc : 0xffdfb0;
      const range = isBig ? 24 : isNeon ? 18 : isFire ? 17 : 15;
      const intensity = isBig ? 28 : isNeon ? 18 : isFire ? 20 : 14;
      pointLight = new THREE.PointLight(color, data.active ? intensity : 0, range, 1.55);
      pointLight.position.set(
        0,
        isBig ? 0.65 : isFire ? 0.85 : isCeiling ? -0.35 : isNeon ? -0.15 : 1.75,
        data.type === "wall_lantern" ? 0.25 : 0
      );
      grp.add(pointLight);
    }

    const parentEuler = new THREE.Euler(data.rotX, data.rotY, 0, "YXZ");
    const parentQuat = new THREE.Quaternion().setFromEuler(parentEuler);
    const parentPos = new THREE.Vector3(data.pos[0], data.pos[1], data.pos[2]);

    const colliderBindings: ColliderPartBinding[] = [];
    const placed: PlacedPiece = {
      id: data.id,
      data,
      group: grp,
      colliders: colliderBindings,
      movingMeshes: built.movingMeshes,
      glowMeshes: built.glowMeshes,
      pointLight,
      animProgress: data.active ? 1 : 0,
      rotorAngle: 0,
      buttonTimer: 0,
      paintableMeshes: built.paintableMeshes,
      dropParts,
      dropElapsed: 0,
      dropActive: animateDrop,
    };

    for (const part of def.colliders) {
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
      colliderBindings.push({
        collider: col,
        localOffset: part.offset,
        localRotX: part.rotX ?? 0,
        hx: part.hx,
        hy: part.hy,
        hz: part.hz,
        moving: Boolean(part.moving),
      });
      this.colliderToPiece.set(col.handle, placed);
    }

    this.pieces.push(placed);
    this.pieceById.set(placed.id, placed);
    return placed;
  }

  public updateMechanisms(dt: number): void {
    for (const p of this.pieces) {
      const def = CATALOG_BY_TYPE.get(p.data.type);
      if (!def?.interactiveKind) continue;

      if (def.interactiveKind === "button" && p.data.active) {
        p.buttonTimer -= dt;
        if (p.buttonTimer <= 0) {
          p.data.active = false;
          this.setTargetsState(p, false);
        }
      }

      const targetProg = p.data.active ? 1 : 0;
      p.animProgress = THREE.MathUtils.lerp(
        p.animProgress,
        targetProg,
        1 - Math.exp(-9 * dt)
      );

      // Update visual & collider animations
      if (def.interactiveKind === "button") {
        for (const m of p.movingMeshes) {
          m.mesh.position.y = m.basePos.y - p.animProgress * 0.08;
          const mat = m.mesh.material as THREE.MeshStandardMaterial;
          mat.emissive.setHex(p.data.active ? 0x22c55e : 0x991b1b);
          mat.emissiveIntensity = p.data.active ? 1.2 : 0.4;
        }
      } else if (def.interactiveKind === "lever") {
        for (const m of p.movingMeshes) {
          m.mesh.rotation.x = THREE.MathUtils.lerp(-0.5, 0.5, p.animProgress);
        }
      } else if (def.interactiveKind === "switch") {
        for (const gm of p.glowMeshes) {
          const mat = gm.material as THREE.MeshStandardMaterial;
          mat.color.setHex(p.data.active ? 0x4ade80 : 0xf87171);
          mat.emissive.setHex(p.data.active ? 0x22c55e : 0xdc2626);
          mat.emissiveIntensity = p.data.active ? 1.6 : 0.65;
        }
      } else if (def.interactiveKind === "lamp") {
        const isBig = p.data.type === "lamp_ctrl";
        const isNeon = p.data.type === "neon_bar";
        const isFire = p.data.type === "campfire";
        const flicker = isFire
          ? 0.86 + Math.sin(performance.now() * 0.011 + p.data.pos[0]) * 0.14
          : 1.0;
        const baseInt = isBig ? 28 : isNeon ? 18 : isFire ? 20 : 14;
        if (p.pointLight) {
          p.pointLight.intensity = p.animProgress * baseInt * flicker;
        }
        for (const gm of p.glowMeshes) {
          const mat = gm.material as THREE.MeshStandardMaterial;
          mat.emissive.setHex(isNeon ? 0x06b6d4 : isFire ? 0xff6b00 : 0xffc978);
          mat.emissiveIntensity = (0.25 + p.animProgress * (isBig ? 2.4 : 1.8)) * flicker;
        }
      } else if (def.interactiveKind === "door") {
        const swingAngle = p.animProgress * (Math.PI * 0.52);
        const hingeX = -0.68;
        for (const m of p.movingMeshes) {
          const dx = m.basePos.x - hingeX;
          const dz = m.basePos.z;
          m.mesh.position.x = hingeX + dx * Math.cos(swingAngle) + dz * Math.sin(swingAngle);
          m.mesh.position.z = -dx * Math.sin(swingAngle) + dz * Math.cos(swingAngle);
          m.mesh.rotation.y = -swingAngle;
        }
        this.syncMovingColliderTransform(p, (bind, parentQuat, parentPos) => {
          const dx = bind.localOffset[0] - hingeX;
          const dz = bind.localOffset[2];
          const lx = (hingeX + dx * Math.cos(swingAngle) + dz * Math.sin(swingAngle)) * p.data.scale;
          const ly = bind.localOffset[1] * p.data.scale;
          const lz = (-dx * Math.sin(swingAngle) + dz * Math.cos(swingAngle)) * p.data.scale;
          const wp = new THREE.Vector3(lx, ly, lz).applyQuaternion(parentQuat).add(parentPos);
          const rq = parentQuat.clone().multiply(
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -swingAngle)
          );
          return { pos: wp, quat: rq };
        });
      } else if (def.interactiveKind === "actuator") {
        const lift = p.animProgress * 2.5;
        for (const m of p.movingMeshes) {
          m.mesh.position.y = m.basePos.y + lift;
        }
        this.syncMovingColliderTransform(p, (bind, parentQuat, parentPos) => {
          const wp = new THREE.Vector3(
            bind.localOffset[0] * p.data.scale,
            (bind.localOffset[1] + lift) * p.data.scale,
            bind.localOffset[2] * p.data.scale
          )
            .applyQuaternion(parentQuat)
            .add(parentPos);
          return { pos: wp, quat: parentQuat };
        });
      } else if (def.interactiveKind === "rotor") {
        if (p.data.active) {
          p.rotorAngle = (p.rotorAngle + dt * 1.8) % (Math.PI * 2);
        }
        for (const m of p.movingMeshes) {
          m.mesh.rotation.y = p.rotorAngle;
        }
        this.syncMovingColliderTransform(p, (bind, parentQuat, parentPos) => {
          const wp = new THREE.Vector3(
            bind.localOffset[0] * p.data.scale,
            bind.localOffset[1] * p.data.scale,
            bind.localOffset[2] * p.data.scale
          )
            .applyQuaternion(parentQuat)
            .add(parentPos);
          const rq = parentQuat.clone().multiply(
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotorAngle)
          );
          return { pos: wp, quat: rq };
        });
      }
    }
  }

  private syncMovingColliderTransform(
    piece: PlacedPiece,
    compute: (
      bind: ColliderPartBinding,
      parentQuat: THREE.Quaternion,
      parentPos: THREE.Vector3
    ) => { pos: THREE.Vector3; quat: THREE.Quaternion }
  ): void {
    const parentQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(piece.data.rotX, piece.data.rotY, 0, "YXZ")
    );
    const parentPos = new THREE.Vector3(
      piece.data.pos[0],
      piece.data.pos[1],
      piece.data.pos[2]
    );
    for (const bind of piece.colliders) {
      if (!bind.moving) continue;
      const { pos, quat } = compute(bind, parentQuat, parentPos);
      bind.collider.setTranslation({ x: pos.x, y: pos.y, z: pos.z });
      bind.collider.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    }
  }

  public refreshLinkLines(): void {
    while (this.linkLinesGroup.children.length > 0) {
      const ch = this.linkLinesGroup.children[0] as THREE.Line;
      ch.geometry.dispose();
      this.linkLinesGroup.remove(ch);
    }
    if (!this.buildMode) return;

    const lineMat = new THREE.LineBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.85,
    });

    for (const p of this.pieces) {
      for (const targetId of p.data.links) {
        const target = this.pieceById.get(targetId);
        if (!target) continue;
        const p1 = new THREE.Vector3(p.data.pos[0], p.data.pos[1] + 0.7, p.data.pos[2]);
        const p2 = new THREE.Vector3(target.data.pos[0], target.data.pos[1] + 0.7, target.data.pos[2]);
        const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        this.linkLinesGroup.add(new THREE.Line(geo, lineMat));
      }
    }
  }

  private findBestStructureSnap(
    type: BuildPieceType,
    aimPoint: THREE.Vector3,
    directHitPiece: PlacedPiece | null
  ): { pos: THREE.Vector3; rotY: number } | null {
    const candidates: PlacedPiece[] = [];
    if (directHitPiece) candidates.push(directHitPiece);
    for (const p of this.pieces) {
      if (p === directHitPiece) continue;
      const pPos = new THREE.Vector3(p.data.pos[0], p.data.pos[1], p.data.pos[2]);
      if (pPos.distanceTo(aimPoint) < 6.5) candidates.push(p);
    }
    if (candidates.length === 0) return null;

    const userYawSnap = Math.round(this.yawDeg / 90) * (Math.PI / 2);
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

        const isWallLike = (t: BuildPieceType) =>
          t === "wall" || t === "doorframe" || t === "window" || t === "arch" || t === "fence";
        const occupied = this.pieces.some((other) => {
          if (other === anchor) return false;
          const sameKind =
            other.data.type === type || (isWallLike(other.data.type) && isWallLike(type));
          if (!sameKind) return false;
          const op = new THREE.Vector3(other.data.pos[0], other.data.pos[1], other.data.pos[2]);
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
      t === "wall" || t === "doorframe" || t === "window" || t === "arch" || t === "fence";

    if (anchorType === "floor") {
      if (placingType === "floor") {
        out.push(
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 },
          { x: 0, y: 0, z: 4 * s, rotY: 0 },
          { x: 0, y: 0, z: -4 * s, rotY: 0 }
        );
      } else if (isWall(placingType)) {
        // Exact ±2.0m edge sockets (eliminates the old ±1.86m grid drift!)
        out.push(
          { x: 0, y: 0.25 * s, z: -2.0 * s, rotY: 0 },
          { x: 0, y: 0.25 * s, z: 2.0 * s, rotY: Math.PI },
          { x: -2.0 * s, y: 0.25 * s, z: 0, rotY: Math.PI / 2 },
          { x: 2.0 * s, y: 0.25 * s, z: 0, rotY: -Math.PI / 2 }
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
          { x: -1.9 * s, y: 0.25 * s, z: -1.9 * s, rotY: 0 },
          { x: 1.9 * s, y: 0.25 * s, z: -1.9 * s, rotY: 0 },
          { x: -1.9 * s, y: 0.25 * s, z: 1.9 * s, rotY: 0 },
          { x: 1.9 * s, y: 0.25 * s, z: 1.9 * s, rotY: 0 }
        );
      } else if (placingType === "roof") {
        out.push(
          { x: 0, y: 0.25 * s, z: 0, rotY: 0, allowUserFlip: true },
          { x: 0, y: 0.25 * s, z: -4 * s, rotY: 0, allowUserFlip: true },
          { x: 0, y: 0.25 * s, z: 4 * s, rotY: Math.PI, allowUserFlip: true }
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
        // Exact ±2.0m back to 4×4m floor grid center (zero drift!)
        out.push(
          { x: 0, y: 2.75 * s, z: -2.0 * s, rotY: 0 },
          { x: 0, y: 2.75 * s, z: 2.0 * s, rotY: 0 }
        );
      } else if (placingType === "roof") {
        out.push(
          { x: 0, y: 3.0 * s, z: -2.0 * s, rotY: 0, allowUserFlip: true },
          { x: 0, y: 3.0 * s, z: 2.0 * s, rotY: Math.PI, allowUserFlip: true }
        );
      } else if (placingType === "door" && anchorType === "doorframe") {
        out.push({ x: 0, y: 0, z: 0, rotY: 0 });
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
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 },
          { x: 0, y: 0, z: -4 * s, rotY: Math.PI },
          { x: 0, y: 0, z: 4 * s, rotY: Math.PI },
          { x: 0, y: 2.0 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: -2.0 * s, z: 4 * s, rotY: 0 }
        );
      } else if (placingType === "floor") {
        out.push(
          { x: 0, y: 1.75 * s, z: -4 * s, rotY: 0 },
          { x: 0, y: -0.25 * s, z: 4 * s, rotY: 0 },
          { x: 4 * s, y: 0, z: 0, rotY: 0 },
          { x: -4 * s, y: 0, z: 0, rotY: 0 }
        );
      }
    } else if (anchorType === "pillar") {
      if (placingType === "pillar" || placingType === "floor") {
        out.push({ x: 0, y: 3.0 * s, z: 0, rotY: 0 });
      }
    }

    return out;
  }

  private getMaxTerrainUnderFootprint(
    cx: number,
    cz: number,
    rotY: number,
    type: BuildPieceType,
    scale: number
  ): number {
    const def = CATALOG_BY_TYPE.get(type);
    const hx = (def?.footprint.hx ?? 1.0) * scale;
    const hz = (def?.footprint.hz ?? 1.0) * scale;
    const cosA = Math.cos(rotY);
    const sinA = Math.sin(rotY);

    let maxH = getTerrainHeight(cx, cz);
    for (const [lx, lz] of [
      [-hx, -hz],
      [hx, -hz],
      [-hx, hz],
      [hx, hz],
    ]) {
      const wx = cx + lx * cosA + lz * sinA;
      const wz = cz - lx * sinA + lz * cosA;
      const h = getTerrainHeight(wx, wz);
      if (h > maxH) maxH = h;
    }
    return maxH;
  }

  public getBuildFootprints(): BuildFootprint[] {
    return this.pieces.map((p) => {
      const def = CATALOG_BY_TYPE.get(p.data.type);
      return {
        x: p.data.pos[0],
        z: p.data.pos[2],
        rotY: p.data.rotY,
        hx: (def?.footprint.hx ?? 1.0) * p.data.scale,
        hz: (def?.footprint.hz ?? 1.0) * p.data.scale,
      };
    });
  }

  public spawnWoodChips(pos: THREE.Vector3, count: number): void {
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      roughness: 0.85,
    });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.chipGeo, mat);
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
    // Fortnite-style staggered part drop-in animation
    const dropDur = 0.28;
    for (const p of this.pieces) {
      if (!p.dropActive) continue;
      p.dropElapsed += dt;
      let allDone = true;
      for (const dp of p.dropParts) {
        const localT = (p.dropElapsed - dp.delay) / dropDur;
        if (localT < 0) {
          allDone = false;
          dp.mesh.position.y = dp.basePos.y + 1.45;
          dp.mesh.scale.setScalar(0.55);
        } else if (localT < 1) {
          allDone = false;
          // Crisp easeOutBack settle
          const inv = 1 - localT;
          const ease = 1 - inv * inv * inv;
          const c1 = 1.70158;
          const c3 = c1 + 1;
          const pop = 1 + c3 * Math.pow(localT - 1, 3) + c1 * Math.pow(localT - 1, 2);
          dp.mesh.position.y = dp.basePos.y + (1 - ease) * 1.45;
          dp.mesh.scale.setScalar(0.55 + pop * 0.45);
        } else {
          dp.mesh.position.y = dp.basePos.y;
          dp.mesh.scale.setScalar(1.0);
        }
      }
      if (allDone) {
        p.dropActive = false;
      }
    }

    this.updateMechanisms(dt);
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
    this.movingPieceSnapshot = null;
    this.linkSourceId = null;
    this.undoStack = [];
    for (const piece of [...this.pieces]) {
      this.destroyPieceInstance(piece, false);
    }
    this.refreshLinkLines();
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
      // ignore quota errors
    }
  }

  public loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.seedStarterCabin();
        return;
      }
      const list = JSON.parse(raw) as SerializedPiece[];
      if (!Array.isArray(list)) {
        this.seedStarterCabin();
        return;
      }
      if (list.length === 0) {
        this.onStructuresChanged?.([]);
        return;
      }
      for (const item of list) {
        if (item && item.type && Array.isArray(item.pos) && CATALOG_BY_TYPE.has(item.type)) {
          this.spawnPiece(
            {
              id: item.id || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              type: item.type,
              pos: item.pos,
              rotY: item.rotY ?? 0,
              rotX: item.rotX ?? 0,
              scale: item.scale ?? 1,
              material: item.material ?? "wood",
              color: item.color ?? "#ffffff",
              finish: item.finish ?? "satin",
              active: Boolean(item.active),
              links: Array.isArray(item.links) ? item.links : [],
            },
            false
          );
        }
      }
      this.refreshLinkLines();
      this.onStructuresChanged?.(this.getBuildFootprints());
    } catch {
      // ignore corrupt storage
    }
  }

  /**
   * Builds a small scenic lakeside cabin on first load so players immediately see
   * real multi-material architecture overlooking the lagoon and waterfall.
   */
  private seedStarterCabin(): void {
    // Snap starter cabin exactly to the global 4.0m build grid so player expansions align flush!
    const cx = 12;
    const cz = 56;
    let maxH = -999;
    for (let dx = -4; dx <= 4; dx += 4) {
      for (let dz = -4; dz <= 8; dz += 4) {
        maxH = Math.max(maxH, getTerrainHeight(cx + dx, cz + dz));
      }
    }
    const y0 = Math.max(maxH + 0.12, 3.5);
    const yWall = y0 + 0.25;
    const yRoof = yWall + 3.0;
    let idx = 0;

    const add = (
      type: BuildPieceType,
      x: number,
      y: number,
      z: number,
      rotY = 0,
      material: MaterialId = "wood",
      color = "#ffffff",
      active = false
    ) => {
      idx++;
      this.spawnPiece(
        {
          id: `starter_${idx}`,
          type,
          pos: [x, y, z],
          rotY,
          rotX: 0,
          scale: 1,
          material,
          color,
          finish: "satin",
          active,
          links: [],
        },
        false
      );
    };

    // Wooden floor & porch (8m x 12m)
    for (const fx of [cx - 2, cx + 2]) {
      for (const fz of [cz - 2, cz + 2, cz + 6]) {
        add("floor", fx, y0, fz, 0, "wood", fz === cz + 6 ? "#c89b6e" : "#ffffff");
      }
    }

    // Corner support pillars grounding the cabin cleanly
    for (const px of [cx - 3.8, cx + 3.8]) {
      for (const pz of [cz - 3.8, cz + 3.8, cz + 7.8]) {
        add("pillar", px, y0 - 2.6, pz, 0, "stone", "#d6d2c9");
      }
    }

    // Front wall facing player/porch (doorframe + window)
    add("doorframe", cx - 2, yWall, cz + 4, 0, "wood", "#ffffff");
    add("window", cx + 2, yWall, cz + 4, 0, "wood", "#ffffff");

    // Back wall facing waterfall (window + ashlar stone brick wall)
    add("window", cx - 2, yWall, cz - 4, 0, "wood", "#ffffff");
    add("wall", cx + 2, yWall, cz - 4, 0, "brick", "#f0e8da");

    // Side walls
    add("window", cx - 4, yWall, cz - 2, Math.PI / 2, "wood", "#ffffff");
    add("wall", cx - 4, yWall, cz + 2, Math.PI / 2, "brick", "#f0e8da");
    add("wall", cx + 4, yWall, cz - 2, Math.PI / 2, "brick", "#f0e8da");
    add("window", cx + 4, yWall, cz + 2, Math.PI / 2, "wood", "#ffffff");

    // Pitched dark-walnut gable roof
    add("roof", cx - 2, yRoof, cz + 2, 0, "darkwood", "#ffffff");
    add("roof", cx + 2, yRoof, cz + 2, 0, "darkwood", "#ffffff");
    add("roof", cx - 2, yRoof, cz - 2, Math.PI, "darkwood", "#ffffff");
    add("roof", cx + 2, yRoof, cz - 2, Math.PI, "darkwood", "#ffffff");

    // Porch railings, glowing lamp, cozy campfire & furniture
    add("fence", cx + 4, yWall, cz + 6, Math.PI / 2, "wood", "#c89b6e");
    add("fence", cx - 4, yWall, cz + 6, Math.PI / 2, "wood", "#c89b6e");
    add("lamp", cx - 0.1, yWall, cz + 5.2, 0, "metal", "#cfd8e3", true);
    add("campfire", cx - 6.8, getTerrainHeight(cx - 6.8, cz + 6.5), cz + 6.5, 0, "stone", "#d6d4cf", true);
    add("table", cx + 2.2, yWall, cz + 6.0, 0, "darkwood", "#ffffff");
    add("chair", cx + 2.2, yWall, cz + 7.1, Math.PI, "darkwood", "#ffffff");
    add("crate", cx - 3.0, yWall, cz + 6.8, 0.2, "wood", "#c89b6e");

    this.onStructuresChanged?.(this.getBuildFootprints());
  }
}
