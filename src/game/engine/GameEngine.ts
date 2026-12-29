import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  BuildingSystem,
  BuildToolMode,
} from "../building/BuildingSystem";
import {
  BuildPieceType,
  CATALOG_BY_TYPE,
  DEFAULT_HOTBAR,
  FinishType,
  MaterialId,
} from "../building/catalog";
import { GrassSystem } from "../foliage/GrassSystem";
import { TreeAndPropSystem } from "../foliage/TreeAndPropSystem";
import { PhysicsWorld } from "../physics/PhysicsWorld";
import { PlayerAvatar } from "../player/PlayerAvatar";
import { SkyConfig, SkySystem } from "../sky/SkySystem";
import { VolumetricLightPass } from "../sky/VolumetricLightPass";
import { clamp } from "../terrain/noise";
import { TerrainSystem } from "../terrain/TerrainSystem";
import {
  EAST_LAKE_CENTER,
  getJungleFactor,
  getTerrainHeight,
  WATER_LEVEL,
} from "../terrain/worldData";
import { loadAllGameTextures } from "../textures/loadTextures";
import { VehicleSystem } from "../vehicle/VehicleSystem";
import { WaterSystem } from "../water/WaterSystem";
import {
  GRAPHICS_PRESETS,
  GRAPHICS_STORAGE_KEY,
  GraphicsQuality,
  QUALITY_ORDER,
} from "./graphicsQuality";

export interface HudSnapshot {
  fps: number;
  altitude: number;
  speed: number;
  isSwimming: boolean;
  isWading: boolean;
  cameraMode: "third" | "first";
  biomeName: string;
  pointerLocked: boolean;
  isPlaying: boolean;
  // Construction & harvesting state
  buildMode: boolean;
  toolMode: BuildToolMode;
  selectedPieceType: BuildPieceType;
  hotbarTypes: BuildPieceType[];
  hotbarIndex: number;
  selectedMaterial: MaterialId | null;
  paintMaterial: MaterialId;
  paintColor: string;
  paintFinish: FinishType;
  canUndo: boolean;
  isCarryingMovedPiece: boolean;
  isStretching: boolean;
  stretchCount: number;
  linkSourceActive: boolean;
  catalogOpen: boolean;
  woodCount: number;
  creativeInfinite: boolean;
  snapEnabled: boolean;
  yawDeg: number;
  tiltDeg: number;
  scale: number;
  builtCount: number;
  targetingTree: boolean;
  targetingBuiltPiece: boolean;
  targetingInteractiveLabel: string | null;
  actionToast: string | null;
  // Vehicle driving state
  inVehicle: boolean;
  nearVehicle: boolean;
  vehicleSpeedKmh: number;
  headlightsOn: boolean;
  graphicsQuality: GraphicsQuality;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private volumetricPass: VolumetricLightPass;
  private bloomPass: UnrealBloomPass;

  private skySystem!: SkySystem;
  private terrainSystem!: TerrainSystem;
  private waterSystem!: WaterSystem;
  private treeSystem!: TreeAndPropSystem;
  private grassSystem!: GrassSystem;
  private physics!: PhysicsWorld;
  private building!: BuildingSystem;
  private vehicle!: VehicleSystem;
  private avatar!: PlayerAvatar;

  private dustPoints!: THREE.Points;

  private rafId = 0;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private disposed = false;

  // Input & camera state
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.06;
  private cameraMode: "third" | "first" = "third";
  private pointerLocked = false;
  private isPlaying = false;
  private isDragging = false;
  private dragDist = 0;
  private dragButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // HUD throttling & notifications
  private onHudUpdate: (hud: HudSnapshot) => void;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private hudTimer = 0;
  private actionToast: string | null = null;
  private toastTimer = 0;
  private targetingTree = false;
  private targetingBuiltPiece = false;
  private targetingInteractiveLabel: string | null = null;
  private nearVehicle = false;
  private chaseCamOffsetYaw = 0;
  private catalogOpen = false;
  private wasInWater = false;
  private playerSplashCooldown = 0;
  private graphicsQuality: GraphicsQuality = "high";
  private bloomEnabled = true;
  private didRenderInitialFrame = false;

  constructor(container: HTMLElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    const initPixelRatio = Math.min(window.devicePixelRatio, 1.5);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(initPixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.63;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.15, 4500);

    // HDR HalfFloat render target with DepthTexture for realistic volumetric god rays + subtle optical bloom
    const depthTexture = new THREE.DepthTexture(
      Math.max(1, Math.round(width * initPixelRatio)),
      Math.max(1, Math.round(height * initPixelRatio)),
      THREE.UnsignedIntType
    );
    const composerTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(width * initPixelRatio)),
      Math.max(1, Math.round(height * initPixelRatio)),
      {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        depthTexture,
      }
    );
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.volumetricPass = new VolumetricLightPass();
    this.composer.addPass(this.volumetricPass);

    // Subtle pinpoint HDR-only bloom (high threshold so sky, clouds, terrain & water never wash out)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.032,
      0.18,
      3.5
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  public async start(): Promise<void> {
    const textures = await loadAllGameTextures(this.renderer);
    if (this.disposed) return;

    this.skySystem = new SkySystem(this.scene, this.renderer);
    this.terrainSystem = new TerrainSystem(textures);
    this.scene.add(this.terrainSystem.mesh);

    this.treeSystem = new TreeAndPropSystem(this.scene, textures);
    this.waterSystem = new WaterSystem(
      this.scene,
      textures,
      this.skySystem.sunDirection,
      this.terrainSystem.terrainDataTexture
    );
    this.grassSystem = new GrassSystem(
      this.scene,
      this.terrainSystem.terrainDataTexture
    );

    this.physics = new PhysicsWorld(this.scene, textures);
    this.physics.onWaterSplash = (x, z, strength) => {
      this.waterSystem?.spawnSplash(x, z, strength);
    };
    await this.physics.init(
      this.terrainSystem.heightGrid,
      this.treeSystem.staticColliders
    );
    if (this.disposed) return;

    this.building = new BuildingSystem(this.scene, this.physics, textures);
    this.building.onStructuresChanged = (footprints) => {
      this.grassSystem.syncBuildMask(footprints);
    };
    this.building.loadFromStorage();
    this.vehicle = new VehicleSystem(this.scene, this.physics);
    this.vehicle.onWaterSplash = (x, z, strength) => {
      this.waterSystem?.spawnSplash(x, z, strength);
    };

    this.avatar = new PlayerAvatar(this.scene);
    this.createAmbientPollen();

    // Never waste GPU rendering grass, shrubs, or ambient pollen inside lake water reflections
    const hideInWater: THREE.Object3D[] = [this.grassSystem.group, this.dustPoints];
    if (this.treeSystem.bushMesh) hideInWater.push(this.treeSystem.bushMesh);
    this.waterSystem.setHiddenDuringReflection(hideInWater);

    let initialQuality: GraphicsQuality = "high";
    try {
      const saved = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
      if (saved === "low" || saved === "medium" || saved === "high") {
        initialQuality = saved;
      }
    } catch {
      // Ignore storage failures
    }
    this.applyGraphicsQuality(initialQuality, false);

    this.bindEvents();

    this.clock.start();
    this.loop();
  }

  private createAmbientPollen(): void {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 520;
      const z = (Math.random() - 0.5) * 520;
      const y = getTerrainHeight(x, z) + 0.8 + Math.random() * 6.5;
      positions[i * 3 + 0] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff6d6,
      size: 0.14,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  private showToast(msg: string): void {
    this.actionToast = msg;
    this.toastTimer = 2.6;
  }

  public setSunConfig(config: SkyConfig): void {
    if (!this.skySystem) return;
    this.skySystem.updateSun(this.scene, config);
    this.didRenderInitialFrame = false;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.applyGraphicsQuality(quality, true);
    this.didRenderInitialFrame = false;
    this.showToast(`Gráficos: ${GRAPHICS_PRESETS[quality].label}`);
    this.pushHudSnapshot();
  }

  public cycleGraphicsQuality(): void {
    const idx = QUALITY_ORDER.indexOf(this.graphicsQuality);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    this.setGraphicsQuality(next);
  }

  private applyGraphicsQuality(quality: GraphicsQuality, persist: boolean): void {
    this.graphicsQuality = quality;
    const preset = GRAPHICS_PRESETS[quality];
    this.bloomEnabled = preset.bloomEnabled;
    this.bloomPass.enabled = preset.bloomEnabled;
    this.bloomPass.strength = quality === "high" ? 0.032 : 0.022;
    this.bloomPass.threshold = 3.5;
    this.volumetricPass.enabled = preset.volumetricLight !== "off";
    this.volumetricPass.steps = preset.volumetricLight === "high" ? 22 : 12;
    this.volumetricPass.intensity = preset.volumetricLight === "high" ? 0.42 : 0.28;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = Math.min(window.devicePixelRatio, preset.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);

    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.type = preset.softShadows
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.renderer.shadowMap.needsUpdate = true;

    this.camera.far = preset.cameraFar;
    this.camera.updateProjectionMatrix();

    if (this.dustPoints) this.dustPoints.visible = preset.dustVisible;
    this.skySystem?.setQuality(quality, this.renderer);
    this.grassSystem?.setQuality(quality);
    this.waterSystem?.setQuality(quality);

    if (persist) {
      try {
        window.localStorage.setItem(GRAPHICS_STORAGE_KEY, quality);
      } catch {
        // Ignore storage failures
      }
    }
  }

  public selectBuildPiece(slotIndex: number): void {
    if (!this.building) return;
    this.building.selectHotbarSlot(slotIndex);
    this.pushHudSnapshot();
  }

  public selectCatalogPiece(type: BuildPieceType): void {
    if (!this.building) return;
    this.building.selectCatalogPiece(type);
    this.catalogOpen = false;
    this.tryLockPointer();
    this.showToast(`Seleccionado: ${CATALOG_BY_TYPE.get(type)?.label ?? type}`);
    this.pushHudSnapshot();
  }

  public setToolMode(mode: BuildToolMode): void {
    if (!this.building) return;
    this.building.setToolMode(mode);
    const labels: Record<BuildToolMode, string> = {
      place: "Herramienta: Colocar",
      stretch: "Herramienta: Estirar por cuadrícula (N)",
      paint: "Herramienta: Pintar Material/Color",
      move: "Herramienta: Mover Pieza",
      link: "Herramienta: Vincular Controles",
    };
    this.showToast(labels[mode]);
    this.pushHudSnapshot();
  }

  public setPaintConfig(
    material: MaterialId,
    color: string,
    finish: FinishType,
    applyToNewPlacements: boolean
  ): void {
    if (!this.building) return;
    this.building.paintMaterial = material;
    this.building.paintColor = color;
    this.building.paintFinish = finish;
    this.building.selectedMaterial = applyToNewPlacements ? material : null;
    this.pushHudSnapshot();
  }

  public undo(): void {
    if (!this.building) return;
    const msg = this.building.undoLastAction();
    if (msg) this.showToast(msg);
    this.pushHudSnapshot();
  }

  public duplicateTargeted(): void {
    if (!this.building) return;
    const msg = this.building.duplicateTargetedPiece(this.camera);
    this.showToast(msg ?? "Apunta a una pieza para duplicarla");
    this.pushHudSnapshot();
  }

  private tryLockPointer(): void {
    try {
      const res = this.renderer.domElement.requestPointerLock?.() as unknown;
      if (res && typeof (res as Promise<void>).catch === "function") {
        (res as Promise<void>).catch(() => {
          // Drag-to-look fallback remains active
        });
      }
    } catch {
      // Fallback gracefully
    }
  }

  public toggleCatalog(): void {
    if (!this.isPlaying || this.vehicle?.isOccupied) return;
    this.catalogOpen = !this.catalogOpen;
    if (this.catalogOpen) {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && activeEl !== document.body && typeof activeEl.blur === "function") {
        activeEl.blur();
      }
      this.tryLockPointer();
    }
    this.pushHudSnapshot();
  }

  public closeCatalogAndResume(): void {
    if (!this.catalogOpen) return;
    this.catalogOpen = false;
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && activeEl !== document.body && typeof activeEl.blur === "function") {
      activeEl.blur();
    }
    this.tryLockPointer();
    this.pushHudSnapshot();
  }

  public toggleBuildMode(): void {
    if (!this.building) return;
    this.building.toggleBuildMode();
    this.showToast(
      this.building.buildMode ? "Modo Construcción activado" : "Modo Exploración / Hacha"
    );
    this.pushHudSnapshot();
  }

  public toggleSnap(): void {
    if (!this.building) return;
    this.building.snapEnabled = !this.building.snapEnabled;
    this.showToast(
      this.building.snapEnabled
        ? "Ajuste a cuadrícula activado"
        : "Construcción libre tipo Unity activada"
    );
    this.pushHudSnapshot();
  }

  public toggleCreativeInfinite(): void {
    if (!this.building) return;
    this.building.creativeInfinite = !this.building.creativeInfinite;
    this.showToast(
      this.building.creativeInfinite
        ? "Madera infinita activada"
        : "Modo supervivencia (tala árboles para madera)"
    );
    this.pushHudSnapshot();
  }

  public rotateBuildYaw(deg = 15): void {
    if (!this.building) return;
    this.building.rotateYaw(deg);
    this.pushHudSnapshot();
  }

  public cycleBuildTilt(): void {
    if (!this.building) return;
    this.building.cycleTilt();
    this.pushHudSnapshot();
  }

  public adjustBuildScale(delta: number): void {
    if (!this.building) return;
    this.building.adjustScale(delta);
    this.pushHudSnapshot();
  }

  public clearAllBuilds(): void {
    if (!this.building) return;
    this.building.clearAllBuilds();
    this.showToast("Construcciones eliminadas");
    this.pushHudSnapshot();
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === "third" ? "first" : "third";
  }

  public enterPlayMode(): void {
    this.isPlaying = true;
    this.catalogOpen = false;
    this.pushHudSnapshot();
    this.tryLockPointer();
  }

  public startNewAdventure(): void {
    if (this.building) {
      this.building.clearAllBuilds();
      this.building.woodCount = 150;
    }
    this.isPlaying = true;
    this.catalogOpen = false;
    this.showToast("Nueva aventura iniciada en Valle del Eco");
    this.pushHudSnapshot();
    this.tryLockPointer();
  }

  public openCatalogFromMenu(): void {
    this.isPlaying = true;
    this.catalogOpen = true;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.pushHudSnapshot();
  }

  public captureWorldSnapshot(): string | null {
    try {
      if (this.bloomEnabled || this.volumetricPass.enabled) {
        if (this.volumetricPass.enabled && this.skySystem) {
          this.volumetricPass.updateSceneParams(
            this.camera,
            this.skySystem.sunLight,
            this.skySystem.sunDirection,
            this.skySystem.hemiLight.color,
            this.elapsed
          );
        }
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      return this.renderer.domElement.toDataURL("image/jpeg", 0.72);
    } catch {
      return null;
    }
  }

  public exitPlayMode(): void {
    this.isPlaying = false;
    this.isDragging = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.pushHudSnapshot();
  }

  private chopTargetedTree(): boolean {
    if (!this.physics || !this.treeSystem || !this.building) return false;
    const origin = this.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const hit = this.physics.castRayWithNormal(origin, dir, 9.5);
    if (!hit) return false;

    const treeEntry = this.physics.treeColliders.get(hit.colliderHandle);
    if (!treeEntry) return false;

    const res = this.treeSystem.damageTree(treeEntry.kind, treeEntry.index);
    if (res.woodGained > 0) {
      this.building.woodCount += res.woodGained;
      this.building.spawnWoodChips(hit.point, res.felled ? 16 : 7);
      if (res.felled) {
        this.physics.removeTreeCollider(hit.colliderHandle);
        this.showToast(`+${res.woodGained} Madera — ¡Árbol talado!`);
      } else {
        this.showToast(`+${res.woodGained} Madera (golpea otra vez para talar)`);
      }
      this.pushHudSnapshot();
      return true;
    }
    return false;
  }

  private performPrimaryAction(): void {
    if (!this.isPlaying || !this.building || this.vehicle?.isOccupied || this.catalogOpen) return;
    if (this.building.buildMode) {
      const msg = this.building.performPrimaryToolAction(this.camera);
      if (msg) this.showToast(msg);
      this.pushHudSnapshot();
    } else {
      this.chopTargetedTree();
    }
  }

  private performSecondaryAction(): void {
    if (!this.isPlaying || !this.building || this.vehicle?.isOccupied || this.catalogOpen) return;
    if (this.building.removeTargetedPiece(this.camera)) {
      this.showToast("Pieza retirada (Z para deshacer)");
      this.pushHudSnapshot();
    }
  }

  public toggleVehicle(): void {
    if (!this.vehicle || !this.physics) return;
    if (this.vehicle.isOccupied) {
      this.vehicle.isOccupied = false;
      const exitPos = this.vehicle.getExitWorldPosition();
      this.physics.teleportPlayer(exitPos);
      this.physics.setPlayerColliderEnabled(true);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      this.showToast("Bajaste del todoterreno");
    } else if (this.nearVehicle) {
      this.vehicle.isOccupied = true;
      this.physics.setPlayerColliderEnabled(false);
      if (this.building.buildMode) this.building.toggleBuildMode();
      this.chaseCamOffsetYaw = 0;
      this.showToast("Conduciendo Todoterreno 4x4 (H para bajar)");
    }
    this.pushHudSnapshot();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const activeTag = (e.target as HTMLElement | null)?.tagName;
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
      if (e.code === "Escape" || e.code === "Tab") {
        e.preventDefault();
        this.closeCatalogAndResume();
      }
      return;
    }

    this.keys.add(e.code);

    if (e.code === "Tab" && this.isPlaying) {
      e.preventDefault();
      this.toggleCatalog();
      return;
    }

    if (e.code === "KeyH" && this.isPlaying) {
      this.toggleVehicle();
      return;
    }

    if (this.vehicle?.isOccupied) {
      if (e.code === "KeyV") {
        this.toggleCameraMode();
      } else if (e.code === "KeyL") {
        const on = this.vehicle.toggleHeadlights();
        this.showToast(on ? "Luces encendidas" : "Luces apagadas");
      } else if (e.code === "KeyR") {
        this.vehicle.uprightVehicle();
        this.showToast("Vehículo enderezado");
      } else if (e.code === "KeyP" || e.code === "Escape") {
        if (this.isPlaying && !this.pointerLocked) {
          this.exitPlayMode();
        }
      }
      return;
    }

    if (e.code.startsWith("Digit")) {
      const num = Number(e.code.replace("Digit", ""));
      if (num >= 1 && num <= 8) {
        this.selectBuildPiece(num - 1);
      }
      return;
    }

    if (e.code === "KeyV") {
      this.toggleCameraMode();
    } else if (e.code === "KeyQ") {
      this.toggleBuildMode();
    } else if (e.code === "KeyZ") {
      this.undo();
    } else if (e.code === "KeyN" && this.isPlaying) {
      this.setToolMode(this.building.toolMode === "stretch" ? "place" : "stretch");
    } else if (e.code === "KeyM" && this.isPlaying) {
      if (this.building.isCarryingMovedPiece) {
        this.building.finishMovePiece();
        this.showToast("Pieza movida");
      } else {
        const hovered = this.building.getPieceUnderCrosshair(this.camera);
        if (hovered) {
          this.building.pickUpPieceForMove(hovered.piece);
          this.showToast("Moviendo pieza — click para colocar");
        } else {
          this.setToolMode(this.building.toolMode === "move" ? "place" : "move");
        }
      }
      this.pushHudSnapshot();
    } else if (e.code === "KeyK" && this.isPlaying) {
      const hovered = this.building.getPieceUnderCrosshair(this.camera);
      if (hovered) {
        this.building.setToolMode("link");
        const msg = this.building.handleLinkTarget(hovered.piece);
        this.showToast(msg);
      } else {
        this.setToolMode(this.building.toolMode === "link" ? "place" : "link");
      }
      this.pushHudSnapshot();
    } else if (e.code === "KeyU" && this.isPlaying) {
      this.duplicateTargeted();
    } else if (e.code === "KeyR") {
      this.rotateBuildYaw(e.shiftKey ? 45 : this.building.snapEnabled ? 90 : 15);
    } else if (e.code === "KeyT") {
      this.cycleBuildTilt();
    } else if (e.code === "KeyG") {
      this.toggleSnap();
    } else if (e.code === "KeyB") {
      this.toggleCreativeInfinite();
    } else if (e.code === "BracketLeft" || e.code === "Minus") {
      this.adjustBuildScale(-0.1);
    } else if (e.code === "BracketRight" || e.code === "Equal") {
      this.adjustBuildScale(0.1);
    } else if (e.code === "KeyF" && this.isPlaying) {
      const interactMsg = this.building.interactWithTargetedPiece(this.camera);
      if (interactMsg) {
        this.showToast(interactMsg);
        this.pushHudSnapshot();
      } else if (!this.chopTargetedTree()) {
        this.showToast("Apunta a un mecanismo o tronco de árbol");
      }
    } else if (e.code === "KeyX" && this.isPlaying) {
      this.performSecondaryAction();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (this.catalogOpen) {
        this.closeCatalogAndResume();
      } else if (this.building?.isStretching) {
        this.building.cancelStretch();
        this.showToast("Estirado cancelado");
        this.pushHudSnapshot();
      } else if (this.isPlaying && !this.pointerLocked) {
        this.exitPlayMode();
      }
    } else if (e.code === "KeyE" && this.isPlaying) {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const origin =
        this.cameraMode === "first"
          ? this.camera.position.clone()
          : this.physics.playerPos.clone().add(new THREE.Vector3(0, 0.75, 0));
      this.physics.throwStone(origin, dir);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (!this.isPlaying || this.catalogOpen) return;
    if (this.pointerLocked) {
      if (e.button === 0) this.performPrimaryAction();
      else if (e.button === 2) this.performSecondaryAction();
      return;
    }
    if (e.target === this.renderer.domElement) {
      this.tryLockPointer();
      this.isDragging = true;
      this.dragDist = 0;
      this.dragButton = e.button;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onMouseUp = () => {
    if (this.isDragging && !this.pointerLocked && this.dragDist < 6) {
      if (this.dragButton === 0) this.performPrimaryAction();
      else if (this.dragButton === 2) this.performSecondaryAction();
    }
    this.isDragging = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.isPlaying) e.preventDefault();
  };

  private onMouseMove = (e: MouseEvent) => {
    const sensitivity = 0.0022;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.isPlaying && this.isDragging) {
      dx = (e.clientX - this.lastPointerX) * 1.4;
      dy = (e.clientY - this.lastPointerY) * 1.4;
      this.dragDist += Math.hypot(e.clientX - this.lastPointerX, e.clientY - this.lastPointerY);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    if (this.vehicle?.isOccupied) {
      this.chaseCamOffsetYaw -= dx * sensitivity;
      this.pitch = clamp(this.pitch - dy * sensitivity, -0.75, 0.35);
    } else {
      this.yaw -= dx * sensitivity;
      this.pitch = clamp(this.pitch - dy * sensitivity, -1.28, 1.15);
    }
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked && this.isPlaying && !this.catalogOpen) {
      this.isPlaying = false;
    }
    this.pushHudSnapshot();
  };

  private onResize = () => {
    if (!this.container) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.didRenderInitialFrame = false;
  };

  private bindEvents(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("resize", this.onResize);
    document.addEventListener("pointerlockchange", this.onPointerLockChange);
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.isPlaying && this.didRenderInitialFrame) {
      return;
    }
    this.elapsed += dt;

    const inCar = this.vehicle.isOccupied;

    if (inCar) {
      const throttle =
        (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
        (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
      const steer =
        (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0) -
        (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0);
      const handbrake = this.keys.has("Space");

      this.vehicle.step(dt, throttle, steer, handbrake);
      this.physics.step(dt, new THREE.Vector3(), false, false, false, true);
    } else {
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const moveIntent = new THREE.Vector3();

      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveIntent.add(forward);
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveIntent.sub(forward);
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) moveIntent.add(right);
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) moveIntent.sub(right);
      if (moveIntent.lengthSq() > 0) moveIntent.normalize();

      const sprint = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
      const jump = this.keys.has("Space");
      const crouch = this.keys.has("KeyC") || this.keys.has("ControlLeft");

      this.vehicle.step(dt, 0, 0, false);
      this.physics.step(dt, moveIntent, sprint, jump, crouch, false);
    }

    const carPos = this.vehicle.getPosition();
    const carQuat = this.vehicle.getQuaternion();
    let focusPos: THREE.Vector3;

    if (inCar) {
      this.physics.teleportPlayer(carPos);
      this.nearVehicle = false;
      focusPos = carPos.clone();

      // Auto-center chase camera gently while driving if user isn't dragging mouse
      if (!this.isDragging && Math.abs(this.vehicle.speedKmh) > 6) {
        this.chaseCamOffsetYaw = THREE.MathUtils.lerp(
          this.chaseCamOffsetYaw,
          0,
          1 - Math.exp(-1.6 * dt)
        );
      }

      if (this.cameraMode === "third") {
        const carForward = new THREE.Vector3(0, 0, -1).applyQuaternion(carQuat);
        const flatYaw = Math.atan2(-carForward.x, -carForward.z) + this.chaseCamOffsetYaw;
        const chaseDir = new THREE.Vector3(
          Math.sin(flatYaw) * Math.cos(this.pitch),
          -Math.sin(this.pitch) + 0.24,
          Math.cos(flatYaw) * Math.cos(this.pitch)
        ).normalize();

        const lookAt = carPos.clone().add(new THREE.Vector3(0, 1.05, 0));
        const desiredCam = lookAt.clone().addScaledVector(chaseDir, 6.8);
        const safeCam = this.physics.clampCameraAgainstWorld(lookAt, desiredCam);
        this.camera.position.lerp(safeCam, 1 - Math.exp(-10 * dt));
        this.camera.lookAt(lookAt);

        const targetFov = 62 + Math.min(11, this.vehicle.speedKmh * 0.12);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 5);
        this.camera.updateProjectionMatrix();
      } else {
        // First-person cockpit camera inside driver's seat
        const eyeLocal = new THREE.Vector3(-0.40, 1.05, 0.05).applyQuaternion(carQuat);
        const lookLocal = new THREE.Vector3(-0.40, 1.0, -10.0).applyQuaternion(carQuat);
        this.camera.position.copy(carPos).add(eyeLocal);
        this.camera.lookAt(carPos.clone().add(lookLocal));
      }

      this.avatar.setDrivingPose(
        this.vehicle.getSeatWorldPosition(),
        carQuat,
        this.cameraMode === "third"
      );
      if (this.building) this.building.updateEffects(dt);
      this.targetingTree = false;
      this.targetingBuiltPiece = false;
    } else {
      const pPos = this.physics.playerPos;
      focusPos = pPos;
      this.nearVehicle = pPos.distanceTo(carPos) < 5.2;

      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const shoulderOffset =
        this.cameraMode === "third"
          ? right.clone().multiplyScalar(0.55)
          : new THREE.Vector3();
      const lookTarget = new THREE.Vector3(pPos.x, pPos.y + 0.78, pPos.z).add(
        shoulderOffset
      );
      const camDir = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch)
      ).normalize();

      if (this.cameraMode === "third") {
        const desiredCamPos = lookTarget.clone().addScaledVector(camDir, 4.9);
        const safeCamPos = this.physics.clampCameraAgainstWorld(lookTarget, desiredCamPos);
        this.camera.position.lerp(safeCamPos, 1 - Math.exp(-18 * dt));
        this.camera.lookAt(lookTarget);
      } else {
        this.camera.position.copy(lookTarget);
        const fpLook = lookTarget.clone().sub(camDir);
        this.camera.lookAt(fpLook);
      }

      const hoveredPiece = this.building.updatePreview(this.camera);
      this.building.updateEffects(dt);

      const rayDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const rayHit = this.physics.castRayWithNormal(this.camera.position, rayDir, 14);
      this.targetingTree = rayHit
        ? rayHit.distance <= 9.5 && this.physics.treeColliders.has(rayHit.colliderHandle)
        : false;
      this.targetingBuiltPiece = Boolean(hoveredPiece);
      const hoveredDef = hoveredPiece
        ? CATALOG_BY_TYPE.get(hoveredPiece.data.type)
        : null;
      this.targetingInteractiveLabel = hoveredDef?.interactiveKind
        ? `[F] ${hoveredDef.label}`
        : null;

      this.avatar.update(
        dt,
        pPos,
        this.physics.playerVel,
        this.physics.isGrounded,
        this.physics.isSwimming,
        this.cameraMode === "third"
      );

      // Player water splash entry & wading wake ripples
      const inWaterNow = this.physics.isSwimming || this.physics.isWading;
      this.playerSplashCooldown = Math.max(0, this.playerSplashCooldown - dt);
      const horizSpeed = Math.hypot(this.physics.playerVel.x, this.physics.playerVel.z);
      if (inWaterNow && !this.wasInWater) {
        const dropStrength = Math.min(1.6, 0.7 + Math.abs(this.physics.playerVel.y) * 0.11);
        this.waterSystem.spawnSplash(pPos.x, pPos.z, dropStrength);
        this.playerSplashCooldown = 0.25;
      } else if (inWaterNow && horizSpeed > 1.8 && this.playerSplashCooldown <= 0) {
        this.waterSystem.spawnSplash(pPos.x, pPos.z, Math.min(0.85, 0.3 + horizSpeed * 0.06));
        this.playerSplashCooldown = 0.28;
      }
      this.wasInWater = inWaterNow;
    }

    this.skySystem.update(this.elapsed, focusPos);
    this.treeSystem.update(
      this.elapsed,
      this.skySystem.sunDirection,
      this.skySystem.sunLight.color,
      focusPos
    );
    this.grassSystem.update(
      this.elapsed,
      focusPos,
      this.skySystem.sunDirection,
      this.skySystem.sunLight.color
    );
    this.waterSystem.update(
      dt,
      this.elapsed,
      this.skySystem.sunDirection,
      this.skySystem.sunLight.color,
      this.skySystem.hemiLight.color
    );

    this.dustPoints.position.y = Math.sin(this.elapsed * 0.45) * 0.35;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.actionToast = null;
    }

    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    if (this.bloomEnabled || this.volumetricPass.enabled) {
      if (this.volumetricPass.enabled) {
        this.volumetricPass.updateSceneParams(
          this.camera,
          this.skySystem.sunLight,
          this.skySystem.sunDirection,
          this.skySystem.hemiLight.color,
          this.elapsed
        );
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.didRenderInitialFrame = true;
  };

  private getCurrentBiomeLabel(pos: THREE.Vector3): string {
    if (this.physics.isSwimming) return "Laguna / Río";
    if (pos.z < -62 && pos.y > 20) return "Altiplano de la Cumbre";
    if (getJungleFactor(pos.x, pos.z) > 0.35) return "Selva Tropical";
    if (Math.hypot(pos.x - EAST_LAKE_CENTER.x, pos.z - EAST_LAKE_CENTER.z) < 55) {
      return "Lago del Este";
    }
    if (Math.hypot(pos.x, pos.z + 40) < 35) return "Valle de la Cascada";
    if (pos.x < -45 || pos.x > 52) return "Bosque Profundo";
    if (pos.y > WATER_LEVEL + 12) return "Ladera de Montaña";
    return "Planicies Soleadas";
  }

  private pushHudSnapshot(): void {
    const pPos = this.physics.playerPos;
    const tiltAnglesDeg = [0, 26, 45, 90];
    this.onHudUpdate({
      fps: this.currentFps,
      altitude: Math.round(pPos.y * 10) / 10,
      speed:
        Math.round(
          Math.hypot(this.physics.playerVel.x, this.physics.playerVel.z) * 10
        ) / 10,
      isSwimming: this.physics.isSwimming,
      isWading: this.physics.isWading,
      cameraMode: this.cameraMode,
      biomeName: this.getCurrentBiomeLabel(pPos),
      pointerLocked: this.pointerLocked,
      isPlaying: this.isPlaying,
      buildMode: this.building?.buildMode ?? true,
      toolMode: this.building?.toolMode ?? "place",
      selectedPieceType: this.building?.selectedDef.type ?? "floor",
      hotbarTypes: this.building?.hotbarTypes ?? [...DEFAULT_HOTBAR],
      hotbarIndex: this.building?.hotbarIndex ?? 0,
      selectedMaterial: this.building?.selectedMaterial ?? null,
      paintMaterial: this.building?.paintMaterial ?? "wood",
      paintColor: this.building?.paintColor ?? "#ffffff",
      paintFinish: this.building?.paintFinish ?? "satin",
      canUndo: this.building?.canUndo ?? false,
      isCarryingMovedPiece: this.building?.isCarryingMovedPiece ?? false,
      isStretching: this.building?.isStretching ?? false,
      stretchCount: this.building?.stretchCount ?? 0,
      linkSourceActive: Boolean(this.building?.linkSourceId),
      catalogOpen: this.catalogOpen,
      woodCount: this.building?.woodCount ?? 150,
      creativeInfinite: this.building?.creativeInfinite ?? false,
      snapEnabled: this.building?.snapEnabled ?? true,
      yawDeg: this.building?.yawDeg ?? 0,
      tiltDeg: tiltAnglesDeg[this.building?.tiltIndex ?? 0] ?? 0,
      scale: this.building?.scale ?? 1.0,
      builtCount: this.building?.pieces.length ?? 0,
      targetingTree: this.targetingTree,
      targetingBuiltPiece: this.targetingBuiltPiece,
      targetingInteractiveLabel: this.targetingInteractiveLabel,
      actionToast: this.actionToast,
      inVehicle: this.vehicle?.isOccupied ?? false,
      nearVehicle: this.nearVehicle,
      vehicleSpeedKmh: this.vehicle?.speedKmh ?? 0,
      headlightsOn: this.vehicle?.headlightsOn ?? false,
      graphicsQuality: this.graphicsQuality,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("pointerlockchange", this.onPointerLockChange);
    this.skySystem?.dispose();
    this.volumetricPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
