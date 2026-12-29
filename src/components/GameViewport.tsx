"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Axe,
  BookOpen,
  Box,
  Car,
  Copy,
  Eye,
  Grid,
  Hammer,
  Infinity as InfinityIcon,
  Layers,
  LayoutGrid,
  Lightbulb,
  Link2,
  LogOut,
  Mountain,
  Move,
  MoveHorizontal,
  Paintbrush,
  Pencil,
  PlayCircle,
  RotateCw,
  Settings,
  SlidersHorizontal,
  Sun,
  Trash2,
  Undo2,
  Users,
  Waves,
  Wrench,
  X,
} from "lucide-react";
import { CATALOG_BY_TYPE, DEFAULT_HOTBAR } from "@/game/building/catalog";
import { GameEngine, HudSnapshot } from "@/game/engine/GameEngine";
import {
  GRAPHICS_PRESETS,
  QUALITY_ORDER,
} from "@/game/engine/graphicsQuality";
import BuildCatalogDrawer from "./BuildCatalogDrawer";
import TerraVivaLogo from "./TerraVivaLogo";

const INITIAL_HUD: HudSnapshot = {
  fps: 60,
  altitude: 6,
  speed: 0,
  isSwimming: false,
  isWading: false,
  cameraMode: "third",
  biomeName: "Planicies Soleadas",
  pointerLocked: false,
  isPlaying: false,
  buildMode: true,
  toolMode: "place",
  selectedPieceType: "floor",
  hotbarTypes: [...DEFAULT_HOTBAR],
  hotbarIndex: 0,
  selectedMaterial: null,
  paintMaterial: "wood",
  paintColor: "#ffffff",
  paintFinish: "satin",
  canUndo: false,
  isCarryingMovedPiece: false,
  isStretching: false,
  stretchCount: 0,
  linkSourceActive: false,
  catalogOpen: false,
  woodCount: 150,
  creativeInfinite: false,
  snapEnabled: true,
  yawDeg: 0,
  tiltDeg: 0,
  scale: 1.0,
  builtCount: 0,
  targetingTree: false,
  targetingBuiltPiece: false,
  targetingInteractiveLabel: null,
  actionToast: null,
  inVehicle: false,
  nearVehicle: false,
  vehicleSpeedKmh: 0,
  headlightsOn: false,
  graphicsQuality: "high",
};

const SUN_PRESETS = [
  { label: "Amanecer", elevation: 7, azimuth: 82 },
  { label: "Mañana", elevation: 28, azimuth: 82 },
  { label: "Mediodía", elevation: 60, azimuth: 162 },
  { label: "Atardecer", elevation: 10, azimuth: -115 },
];

type MenuPanelId = null | "confirm_new" | "servers" | "tools" | "options";

const GLASS_PANEL =
  "border border-[#9cc4c9]/28 bg-[#121e25]/76 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.45)]";
const ACTIVE_CYAN =
  "border-[#5eead4]/85 bg-gradient-to-r from-[#285e64]/90 to-[#193b42]/82 text-white shadow-[0_0_20px_rgba(94,234,212,0.32)]";

export default function GameViewport() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const wasPlayingRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [sunElevation, setSunElevation] = useState(28);
  const [sunAzimuth, setSunAzimuth] = useState(82);
  const [menuTab, setMenuTab] = useState<"build" | "logic" | "drive">("build");
  const [activePanel, setActivePanel] = useState<MenuPanelId>(null);
  const [hoveredMenu, setHoveredMenu] = useState<string>("new");
  const [exitNotice, setExitNotice] = useState(false);
  const [previewImg, setPreviewImg] = useState("./textures/world_preview.jpg");
  const [savedLabel, setSavedLabel] = useState("Listo para explorar");

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      if (wasPlayingRef.current && !snapshot.isPlaying) {
        const snap = engineRef.current?.captureWorldSnapshot();
        if (snap) setPreviewImg(snap);
        setSavedLabel("Guardado ahora");
      }
      wasPlayingRef.current = snapshot.isPlaying;
      setHud(snapshot);
    });
    engineRef.current = engine;

    engine
      .start()
      .then(() => {
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to start Terra Viva:", err);
        setErrorMsg(
          err instanceof Error ? err.message : "Error inicializando motor 3D"
        );
        setLoading(false);
      });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard [Enter] launches/continues from menu; [Esc] closes side drawer
  useEffect(() => {
    if (loading || errorMsg || hud.isPlaying) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Enter") {
        e.preventDefault();
        setActivePanel(null);
        engineRef.current?.enterPlayMode();
      } else if (e.code === "Escape" && activePanel) {
        e.preventDefault();
        setActivePanel(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loading, errorMsg, hud.isPlaying, activePanel]);

  const applySun = (elev: number, azim: number) => {
    setSunElevation(elev);
    setSunAzimuth(azim);
    engineRef.current?.setSunConfig({ elevationDeg: elev, azimuthDeg: azim });
  };

  const activeDef = CATALOG_BY_TYPE.get(hud.selectedPieceType);
  const currentSunLabel =
    sunElevation <= 12
      ? sunAzimuth < 0
        ? "Atardecer"
        : "Amanecer"
      : sunElevation >= 48
      ? "Mediodía"
      : "Soleado";

  const handleNewAdventure = () => {
    if (hud.builtCount > 0) {
      setActivePanel("confirm_new");
    } else {
      setActivePanel(null);
      engineRef.current?.startNewAdventure();
    }
  };

  const menuBtnClass = (key: string, highlighted = false) =>
    `group flex w-full items-center gap-3.5 rounded-lg border px-4 py-2.5 text-left text-[13px] font-semibold uppercase tracking-[0.07em] transition-all duration-150 cursor-pointer ${
      hoveredMenu === key || highlighted
        ? ACTIVE_CYAN
        : `${GLASS_PANEL} text-[#edf4f5]/92 hover:border-[#6fd8cf]/65 hover:bg-[#1a2e36]/82`
    }`;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b131e] font-sans">
      {/* WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />

      {/* ======================= IN-GAME HUD (Matches Menu Glass Style) ======================= */}
      {!loading && !errorMsg && hud.isPlaying && (
        <>
          {/* Top-Left Telemetry */}
          {!hud.catalogOpen && (
            <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-2">
              <div className={`rounded-lg px-4 py-2.5 ${GLASS_PANEL}`}>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6ee7dc]">
                  <Mountain className="h-3.5 w-3.5" />
                  <span>{hud.biomeName} · 840m</span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-[#e8f1f2]/92 font-mono">
                  <span>ALT {hud.altitude.toFixed(1)}m</span>
                  <span>VEL {hud.speed.toFixed(1)} m/s</span>
                  <span className="text-[#6ee7dc]">{hud.fps} FPS</span>
                  <span className="text-[#f2d59b]">
                    {GRAPHICS_PRESETS[hud.graphicsQuality].label}
                  </span>
                </div>
                {(hud.isSwimming || hud.isWading) && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#7dd3fc]">
                    <Waves className="h-3.5 w-3.5" />
                    <span>
                      {hud.isSwimming
                        ? "Nadando (Espacio: subir / C: sumergir)"
                        : "Vadeando agua poco profunda"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Top-Right Construction & Transform Status */}
          <div className="pointer-events-none absolute top-4 right-4 flex flex-col items-end gap-2">
            <div className={`rounded-lg px-4 py-2.5 text-right ${GLASS_PANEL}`}>
              <div className="flex items-center justify-end gap-2 text-xs font-semibold text-[#f2d59b]">
                {hud.buildMode ? (
                  <Hammer className="h-3.5 w-3.5 text-[#6ee7dc]" />
                ) : (
                  <Axe className="h-3.5 w-3.5 text-[#f2d59b]" />
                )}
                <span>
                  Madera:{" "}
                  {hud.creativeInfinite ? (
                    <span className="text-[#6ee7dc]">∞ Creativo</span>
                  ) : (
                    <span className="text-white">{hud.woodCount}</span>
                  )}
                </span>
                <span className="text-[#9cc4c9]/50">|</span>
                <span className="text-[#e8f1f2]">{hud.builtCount} piezas</span>
              </div>
              <div className="mt-1 flex items-center justify-end gap-2.5 text-[11px] text-[#dce9eb]/85 font-mono">
                <span>{hud.snapEnabled ? "Snap: Auto" : "Snap: Libre"}</span>
                <span>Rot {hud.yawDeg}°</span>
                <span>Inc {hud.tiltDeg}°</span>
                <span>Esc {hud.scale.toFixed(1)}x</span>
              </div>
              <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-[#c7dcdf]/85">
                <span className="text-[#6ee7dc] font-semibold">
                  {activeDef?.label ?? hud.selectedPieceType}
                </span>
                <span className="text-[#9cc4c9]/45">·</span>
                <span className="flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  {hud.cameraMode === "third" ? "3ª" : "1ª"} (V)
                </span>
              </div>
            </div>
          </div>

          {/* Categorized Build Catalog & Paint Drawer (Tab) */}
          {hud.catalogOpen && !hud.inVehicle && (
            <BuildCatalogDrawer
              selectedPieceType={hud.selectedPieceType}
              selectedMaterial={hud.selectedMaterial}
              paintMaterial={hud.paintMaterial}
              paintColor={hud.paintColor}
              paintFinish={hud.paintFinish}
              creativeInfinite={hud.creativeInfinite}
              onSelectPiece={(type) =>
                engineRef.current?.selectCatalogPiece(type)
              }
              onUpdatePaint={(mat, col, fin, apply) =>
                engineRef.current?.setPaintConfig(mat, col, fin, apply)
              }
              onActivatePaintTool={() => {
                engineRef.current?.setToolMode("paint");
                engineRef.current?.closeCatalogAndResume();
              }}
              onActivateLinkTool={() => {
                engineRef.current?.setToolMode("link");
                engineRef.current?.closeCatalogAndResume();
              }}
              onActivateStretchTool={() => {
                engineRef.current?.setToolMode("stretch");
                engineRef.current?.closeCatalogAndResume();
              }}
              onClose={() => engineRef.current?.closeCatalogAndResume()}
            />
          )}

          {/* Crosshair & Context Prompt (walking only) */}
          {!hud.inVehicle && !hud.catalogOpen && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div
                className={`h-2 w-2 rounded-full border border-black/60 transition-transform ${
                  hud.targetingInteractiveLabel
                    ? "bg-[#5eead4] scale-125"
                    : hud.targetingTree
                    ? "bg-[#f2d59b] scale-125"
                    : hud.targetingBuiltPiece
                    ? "bg-[#7dd3fc] scale-125"
                    : "bg-white/90"
                }`}
              />
              {hud.nearVehicle && (
                <span
                  className={`mt-3 flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium text-[#f9dfb0] ${GLASS_PANEL}`}
                >
                  <Car className="h-3.5 w-3.5 text-[#f2c166]" />
                  <span>[H] Conducir Todoterreno 4×4</span>
                </span>
              )}
              {!hud.nearVehicle && hud.targetingInteractiveLabel && (
                <span
                  className={`mt-3 rounded-lg px-3 py-0.5 text-[11px] text-[#7bf1e2] ${GLASS_PANEL}`}
                >
                  {hud.targetingInteractiveLabel} · [K] Vincular
                </span>
              )}
              {!hud.nearVehicle &&
                !hud.targetingInteractiveLabel &&
                hud.targetingTree && (
                  <span
                    className={`mt-3 rounded-lg px-2.5 py-0.5 text-[11px] text-[#f4d79c] ${GLASS_PANEL}`}
                  >
                    [F] Talar árbol (+Madera)
                  </span>
                )}
              {!hud.nearVehicle &&
                !hud.targetingInteractiveLabel &&
                !hud.targetingTree &&
                hud.buildMode &&
                hud.toolMode === "stretch" && (
                  <span
                    className={`mt-3 rounded-lg px-3 py-0.5 text-[11px] text-[#7bf1e2] border-[#5eead4]/55 ${GLASS_PANEL}`}
                  >
                    {hud.isStretching
                      ? `[Click Izq] Colocar fila (${hud.stretchCount} piezas) · [Esc] Cancelar`
                      : "[Click Izq] Fijar inicio para estirar en bloques completos"}
                  </span>
                )}
              {!hud.nearVehicle &&
                !hud.targetingInteractiveLabel &&
                !hud.targetingTree &&
                hud.toolMode !== "stretch" &&
                hud.targetingBuiltPiece && (
                  <span
                    className={`mt-3 rounded-lg px-2.5 py-0.5 text-[11px] text-[#bae6fd] ${GLASS_PANEL}`}
                  >
                    {hud.toolMode === "paint"
                      ? "[Click Izq] Pintar pieza"
                      : hud.toolMode === "move"
                      ? hud.isCarryingMovedPiece
                        ? "[Click Izq] Soltar aquí"
                        : "[Click Izq] Recoger para mover"
                      : hud.toolMode === "link"
                      ? hud.linkSourceActive
                        ? "[Click Izq / K] Vincular destino"
                        : "[Click Izq / K] Elegir control origen"
                      : "[Click Der / X] Quitar · [M] Mover · [U] Duplicar"}
                  </span>
                )}
            </div>
          )}

          {/* Driving Speedometer & Vehicle HUD */}
          {hud.inVehicle && (
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
              <div
                className={`flex items-center gap-5 rounded-xl px-6 py-3 ${GLASS_PANEL}`}
              >
                <div className="flex items-center gap-2.5">
                  <Car className="h-5 w-5 text-[#f2c166]" />
                  <div className="flex items-baseline gap-1 font-mono">
                    <span className="text-3xl font-bold text-white leading-none">
                      {hud.vehicleSpeedKmh}
                    </span>
                    <span className="text-xs text-[#c7dcdf]">km/h</span>
                  </div>
                </div>

                <div className="h-7 w-px bg-[#9cc4c9]/25" />

                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 border ${
                      hud.headlightsOn
                        ? "border-[#f2c166]/65 bg-[#f2c166]/18 text-[#fae3af]"
                        : "border-[#9cc4c9]/20 bg-white/5 text-[#d7e5e7]"
                    }`}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>Luces (L)</span>
                  </span>
                  <button
                    onClick={() => engineRef.current?.toggleVehicle()}
                    className={`rounded-lg border px-3 py-1 font-semibold uppercase tracking-wide text-[11px] cursor-pointer ${ACTIVE_CYAN}`}
                  >
                    Bajar (H)
                  </button>
                  <button
                    onClick={() => engineRef.current?.exitPlayMode()}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[#e8f1f2] hover:border-[#6ee7dc]/60 cursor-pointer ${GLASS_PANEL}`}
                  >
                    <Settings className="h-3 w-3" />
                    <span>Menú (P)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Building Toolbar & 8-Slot Hotbar */}
          {!hud.inVehicle && (
            <div className="absolute bottom-9 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[97vw]">
              {/* Action / Tool Pills */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                <button
                  onClick={() => engineRef.current?.toggleCatalog()}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide transition cursor-pointer ${
                    hud.catalogOpen
                      ? ACTIVE_CYAN
                      : "border-[#5eead4]/50 bg-[#1a4046]/80 hover:bg-[#23545c]/88 text-[#cffaf5]"
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>Catálogo (Tab)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.setToolMode("place")}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    hud.buildMode && hud.toolMode === "place"
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <Hammer className="h-3 w-3" />
                  <span>Colocar</span>
                </button>

                <button
                  onClick={() => engineRef.current?.setToolMode("stretch")}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    hud.buildMode && hud.toolMode === "stretch"
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <MoveHorizontal className="h-3 w-3" />
                  <span>Estirar (N)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.setToolMode("paint")}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    hud.buildMode && hud.toolMode === "paint"
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <Paintbrush className="h-3 w-3" />
                  <span>Pintar</span>
                </button>

                <button
                  onClick={() => engineRef.current?.setToolMode("move")}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    hud.buildMode && hud.toolMode === "move"
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <Move className="h-3 w-3" />
                  <span>Mover (M)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.setToolMode("link")}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    hud.buildMode && hud.toolMode === "link"
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <Link2 className="h-3 w-3" />
                  <span>Vincular (K)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.undo()}
                  disabled={!hud.canUndo}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                    hud.canUndo
                      ? `${GLASS_PANEL} text-white hover:border-[#6ee7dc]/55 cursor-pointer`
                      : "border-white/5 bg-[#0e171c]/50 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Undo (Z)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.duplicateTargeted()}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#dce9eb] hover:border-[#6ee7dc]/55 cursor-pointer ${GLASS_PANEL}`}
                >
                  <Copy className="h-3 w-3 text-[#6ee7dc]" />
                  <span>Duplicar (U)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.toggleSnap()}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#dce9eb] hover:border-[#6ee7dc]/55 cursor-pointer ${GLASS_PANEL}`}
                >
                  <Grid className="h-3 w-3 text-[#6ee7dc]" />
                  <span>{hud.snapEnabled ? "Snap (G)" : "Libre (G)"}</span>
                </button>

                <button
                  onClick={() => engineRef.current?.rotateBuildYaw(15)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#dce9eb] hover:border-[#6ee7dc]/55 cursor-pointer ${GLASS_PANEL}`}
                >
                  <RotateCw className="h-3 w-3 text-[#f2d59b]" />
                  <span>Rotar (R)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.cycleBuildTilt()}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#dce9eb] hover:border-[#6ee7dc]/55 cursor-pointer ${GLASS_PANEL}`}
                >
                  <Layers className="h-3 w-3 text-[#c4b5fd]" />
                  <span>Inclinar (T)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.toggleCreativeInfinite()}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                    hud.creativeInfinite
                      ? ACTIVE_CYAN
                      : `${GLASS_PANEL} text-[#dce9eb] hover:border-[#6ee7dc]/55`
                  }`}
                >
                  <InfinityIcon className="h-3 w-3" />
                  <span>∞ (B)</span>
                </button>

                <button
                  onClick={() => engineRef.current?.cycleGraphicsQuality()}
                  title={GRAPHICS_PRESETS[hud.graphicsQuality].shortDesc}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#f2d59b] hover:border-[#f2d59b]/60 cursor-pointer ${GLASS_PANEL}`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>
                    Gráficos: {GRAPHICS_PRESETS[hud.graphicsQuality].label}
                  </span>
                </button>

                <button
                  onClick={() => engineRef.current?.exitPlayMode()}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-[#e8f1f2] hover:border-[#6ee7dc]/60 cursor-pointer ${GLASS_PANEL}`}
                >
                  <Settings className="h-3 w-3" />
                  <span>Menú (P)</span>
                </button>
              </div>

              {/* 8-Slot Quick-Access Hotbar */}
              <div
                className={`flex items-center gap-1 rounded-xl p-1.5 overflow-x-auto ${GLASS_PANEL}`}
              >
                {hud.hotbarTypes.map((type, idx) => {
                  const piece = CATALOG_BY_TYPE.get(type);
                  if (!piece) return null;
                  const active =
                    hud.buildMode &&
                    hud.toolMode === "place" &&
                    hud.hotbarIndex === idx;
                  return (
                    <button
                      key={`${type}_${idx}`}
                      onClick={() => engineRef.current?.selectBuildPiece(idx)}
                      className={`flex flex-col items-center rounded-lg border px-2.5 py-1.5 min-w-[74px] transition cursor-pointer ${
                        active
                          ? ACTIVE_CYAN
                          : "border-transparent hover:border-[#9cc4c9]/30 hover:bg-white/8 text-[#dce9eb]"
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-mono opacity-85">
                        <span>{idx + 1}</span>
                        <span>·</span>
                        <span className="text-[#f2d59b]">
                          {hud.creativeInfinite ? "∞" : piece.cost}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold whitespace-nowrap">
                        {piece.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full-width Thin Bottom Status Bar (matches Menu) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end gap-3 bg-[#0b1318]/78 border-t border-[#9cc4c9]/15 px-5 py-1 text-[10.5px] text-[#dce9eb]/88 tracking-wide backdrop-blur-sm">
            {hud.inVehicle ? (
              <span>
                W/S: Acelerar | A/D: Girar | Espacio: Freno de mano | L: Luces | R: Enderezar | H: Bajar | P: Menú
              </span>
            ) : (
              <span>
                Tab: Abrir Catálogo | N: Estirar | Click Izq: Colocar | Click Der/X: Quitar | [/]: Escalar | F: Activar/Talar | H: Coche 4×4 | P: Menú
              </span>
            )}
          </div>
        </>
      )}

      {/* Action / Resource Toast */}
      {hud.actionToast && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-40">
          <div
            className={`flex items-center gap-2 rounded-lg border-[#5eead4]/55 px-4 py-1.5 ${GLASS_PANEL}`}
          >
            <Box className="h-3.5 w-3.5 text-[#5eead4]" />
            <span className="text-xs font-medium text-[#e6fffa]">
              {hud.actionToast}
            </span>
          </div>
        </div>
      )}

      {/* ======================= MAIN MENU / PAUSE (Recreated from Reference) ======================= */}
      {!loading && !errorMsg && !hud.isPlaying && (
        <div className="absolute inset-0 z-30 flex flex-col justify-between overflow-hidden bg-[#0d171c]">
          {/* Fixed real in-game construction screenshot background */}
          <img
            src="./textures/menu_bg.jpg"
            alt="Terra Viva — Cabaña real junto a la laguna y cascada"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none"
          />
          {/* Subtle atmospheric vignette keeping left menu readable and cabin sharp on right */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(10,18,22,0.72) 0%, rgba(10,18,22,0.34) 35%, rgba(10,18,22,0.06) 68%, rgba(10,18,22,0.28) 100%)",
            }}
          />

          {/* Top Bar: Version Pill (Top-Right) */}
          <div className="relative z-10 flex items-start justify-between px-6 sm:px-10 pt-5 sm:pt-7">
            <TerraVivaLogo />

            <div
              className={`hidden sm:flex items-center gap-2 rounded-lg px-4 py-1.5 text-[11px] font-medium text-[#ebf3f4]/95 ${GLASS_PANEL}`}
            >
              <span>Versión 1.2.4 Beta</span>
              <span className="text-[#9cc4c9]/45">|</span>
              <span>{hud.biomeName} - Servidor Local</span>
            </div>
          </div>

          {/* Center Row: Left Menu Rail + Optional Right Context Panel */}
          <div className="relative z-10 flex flex-1 items-center justify-between px-6 sm:px-10 py-3 gap-6">
            {/* Left Vertical Menu Stack */}
            <div className="w-[275px] sm:w-[305px] flex flex-col gap-2">
              <button
                onMouseEnter={() => setHoveredMenu("new")}
                onClick={handleNewAdventure}
                className={menuBtnClass("new", activePanel === "confirm_new")}
              >
                <Pencil className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Nueva Aventura</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("continue")}
                onClick={() => {
                  setActivePanel(null);
                  engineRef.current?.enterPlayMode();
                }}
                className={menuBtnClass("continue")}
              >
                <PlayCircle className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Continuar Mundo</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("servers")}
                onClick={() =>
                  setActivePanel(activePanel === "servers" ? null : "servers")
                }
                className={menuBtnClass("servers", activePanel === "servers")}
              >
                <Users className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Multijugador / Servidores</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("catalog")}
                onClick={() => {
                  setActivePanel(null);
                  engineRef.current?.openCatalogFromMenu();
                }}
                className={menuBtnClass("catalog")}
              >
                <BookOpen className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Catálogo de Planos</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("tools")}
                onClick={() =>
                  setActivePanel(activePanel === "tools" ? null : "tools")
                }
                className={menuBtnClass("tools", activePanel === "tools")}
              >
                <Wrench className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Herramientas y Mods</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("options")}
                onClick={() =>
                  setActivePanel(activePanel === "options" ? null : "options")
                }
                className={menuBtnClass("options", activePanel === "options")}
              >
                <Settings className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Opciones</span>
              </button>

              <button
                onMouseEnter={() => setHoveredMenu("exit")}
                onClick={() => {
                  setExitNotice(true);
                  setTimeout(() => setExitNotice(false), 3500);
                }}
                className={menuBtnClass("exit")}
              >
                <LogOut className="h-4 w-4 shrink-0 text-[#d8eaec]" />
                <span>Salir al Escritorio</span>
              </button>

              <div className="mt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[#e6f0f0]/82 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Presiona [Enter] o selecciona una opción
              </div>
              {exitNotice && (
                <div
                  className={`mt-1 rounded-lg px-3 py-1.5 text-[11px] text-[#f2d59b] ${GLASS_PANEL}`}
                >
                  Tu mundo se guarda automáticamente en el navegador. Puedes cerrar esta pestaña cuando quieras.
                </div>
              )}
            </div>

            {/* Right Contextual Glass Drawer (only opens when user picks a menu section) */}
            <div className="hidden md:flex flex-1 justify-end items-center max-w-[430px]">
              {activePanel === "confirm_new" && (
                <div className={`w-full rounded-xl p-5 ${GLASS_PANEL}`}>
                  <div className="flex items-center justify-between border-b border-[#9cc4c9]/20 pb-3">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                      ¿Empezar Nueva Aventura?
                    </h3>
                    <button
                      onClick={() => setActivePanel(null)}
                      className="text-[#c7dcdf] hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-[#d6e5e7] leading-relaxed">
                    Tienes <strong>{hud.builtCount} piezas</strong> construidas en Valle del Eco. Si inicias una nueva aventura se limpiarán las estructuras actuales y comenzarás con 150 de madera.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      onClick={() => {
                        setActivePanel(null);
                        engineRef.current?.startNewAdventure();
                      }}
                      className={`flex-1 rounded-lg border px-3 py-2 text-xs font-bold uppercase tracking-wide cursor-pointer ${ACTIVE_CYAN}`}
                    >
                      Reiniciar y Jugar
                    </button>
                    <button
                      onClick={() => setActivePanel(null)}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold text-[#d6e5e7] hover:text-white cursor-pointer ${GLASS_PANEL}`}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {activePanel === "servers" && (
                <div className={`w-full rounded-xl p-5 ${GLASS_PANEL}`}>
                  <div className="flex items-center justify-between border-b border-[#9cc4c9]/20 pb-3">
                    <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
                      <Users className="h-4 w-4 text-[#6ee7dc]" />
                      <span>Servidor Local</span>
                    </div>
                    <button
                      onClick={() => setActivePanel(null)}
                      className="text-[#c7dcdf] hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 rounded-lg border border-[#5eead4]/35 bg-[#1c3d43]/55 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        Valle del Eco (Local)
                      </span>
                      <span className="text-[10px] font-mono text-[#6ee7dc]">
                        ACTIVO
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#c7dcdf]">
                      Mapa 840×840m · Físicas Rapier3D · Auto-guardado en dispositivo
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] text-[#c7dcdf]/85 leading-relaxed">
                    El modo cooperativo LAN y servidores dedicados están pensados para futuras actualizaciones. Por ahora puedes construir y guardar localmente sin límites.
                  </p>
                </div>
              )}

              {activePanel === "tools" && (
                <div className={`w-full rounded-xl p-5 ${GLASS_PANEL}`}>
                  <div className="flex items-center justify-between border-b border-[#9cc4c9]/20 pb-3">
                    <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
                      <Wrench className="h-4 w-4 text-[#6ee7dc]" />
                      <span>Herramientas y Controles</span>
                    </div>
                    <button
                      onClick={() => setActivePanel(null)}
                      className="text-[#c7dcdf] hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Quick toggles */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      onClick={() => engineRef.current?.toggleCreativeInfinite()}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                        hud.creativeInfinite
                          ? ACTIVE_CYAN
                          : "border-[#9cc4c9]/20 bg-white/5 text-[#e4eff0] hover:bg-white/10"
                      }`}
                    >
                      <InfinityIcon className="h-3.5 w-3.5" />
                      <span>{hud.creativeInfinite ? "Madera ∞: ON" : "Madera ∞: OFF"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.toggleSnap()}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                        hud.snapEnabled
                          ? ACTIVE_CYAN
                          : "border-[#9cc4c9]/20 bg-white/5 text-[#e4eff0] hover:bg-white/10"
                      }`}
                    >
                      <Grid className="h-3.5 w-3.5" />
                      <span>{hud.snapEnabled ? "Cuadrícula: ON" : "Modo Libre"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.toggleCameraMode()}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-[#9cc4c9]/20 bg-white/5 hover:bg-white/10 px-2.5 py-2 text-xs font-medium text-[#e4eff0] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#6ee7dc]" />
                      <span>Cámara: {hud.cameraMode === "third" ? "3ª" : "1ª"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.clearAllBuilds()}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/12 hover:bg-red-500/22 px-2.5 py-2 text-xs font-medium text-red-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Limpiar mapa</span>
                    </button>
                  </div>

                  {/* Tabbed Controls */}
                  <div className="mt-4 flex gap-1 rounded-lg bg-[#0d161b]/80 p-1 border border-[#9cc4c9]/15">
                    {[
                      { id: "build", label: "Construir" },
                      { id: "logic", label: "Mecanismos" },
                      { id: "drive", label: "4×4 y Mundo" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() =>
                          setMenuTab(t.id as "build" | "logic" | "drive")
                        }
                        className={`flex-1 rounded-md py-1 text-[11px] font-semibold transition cursor-pointer ${
                          menuTab === t.id
                            ? "bg-[#285e64] text-white"
                            : "text-[#bdd2d5] hover:text-white"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2.5 space-y-1.5 text-[11px] text-[#dce9eb]">
                    {menuTab === "build" && (
                      <>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Catálogo y Pintura PBR</span>
                          <kbd className="font-mono text-[#6ee7dc]">Tab</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Estirar filas en bloques completos</span>
                          <kbd className="font-mono text-[#6ee7dc]">N</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Mover / Duplicar / Undo</span>
                          <kbd className="font-mono text-[#f2d59b]">M · U · Z</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Rotar / Inclinar / Escalar</span>
                          <kbd className="font-mono text-[#7dd3fc]">R · T · [ ]</kbd>
                        </div>
                      </>
                    )}
                    {menuTab === "logic" && (
                      <>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Vincular control con actuador</span>
                          <kbd className="font-mono text-[#c4b5fd]">K</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Activar botón, puerta o foco</span>
                          <kbd className="font-mono text-[#6ee7dc]">F</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Pintar material / acabado</span>
                          <kbd className="font-mono text-[#7dd3fc]">Tab → Pintura</kbd>
                        </div>
                      </>
                    )}
                    {menuTab === "drive" && (
                      <>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Subir / bajar del Todoterreno 4×4</span>
                          <kbd className="font-mono text-[#f2d59b]">H</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Conducir / Derrapar</span>
                          <kbd className="font-mono text-white">WASD · Espacio</kbd>
                        </div>
                        <div className="flex justify-between rounded bg-white/5 px-2.5 py-1.5">
                          <span>Talar árbol / Lanzar piedra</span>
                          <kbd className="font-mono text-[#6ee7dc]">F · E</kbd>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {activePanel === "options" && (
                <div className={`w-full rounded-xl p-5 ${GLASS_PANEL}`}>
                  <div className="flex items-center justify-between border-b border-[#9cc4c9]/20 pb-3">
                    <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
                      <SlidersHorizontal className="h-4 w-4 text-[#6ee7dc]" />
                      <span>Opciones y Gráficos</span>
                    </div>
                    <button
                      onClick={() => setActivePanel(null)}
                      className="text-[#c7dcdf] hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Graphics Quality Selector */}
                  <div className="mt-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#e6f1f2] mb-2">
                      <span>Calidad Gráfica</span>
                      <span className="font-mono text-[#6ee7dc]">
                        {hud.fps} FPS
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {QUALITY_ORDER.map((q) => {
                        const preset = GRAPHICS_PRESETS[q];
                        const active = hud.graphicsQuality === q;
                        return (
                          <button
                            key={q}
                            onClick={() =>
                              engineRef.current?.setGraphicsQuality(q)
                            }
                            className={`rounded-lg border px-2.5 py-2.5 text-xs font-bold uppercase tracking-wide transition cursor-pointer ${
                              active
                                ? ACTIVE_CYAN
                                : "border-[#9cc4c9]/20 bg-white/5 hover:bg-white/10 text-[#d3e2e4]"
                            }`}
                          >
                            {q === "high" ? "Alto" : preset.label}
                            {q === "high" && (
                              <span className="block text-[9px] font-normal normal-case tracking-normal opacity-80">
                                (Normal)
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[11px] text-[#bfd4d7]">
                      {GRAPHICS_PRESETS[hud.graphicsQuality].shortDesc}
                    </p>
                  </div>

                  {/* Solar Lighting Controls */}
                  <div className="mt-4 pt-3.5 border-t border-[#9cc4c9]/20">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#f2d59b] mb-2">
                      <span className="flex items-center gap-1.5">
                        <Sun className="h-3.5 w-3.5" />
                        Clima e Iluminación Solar
                      </span>
                      <span className="font-mono text-[10px] text-[#c7dcdf]">
                        {sunElevation}° · {sunAzimuth}°
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 mb-3">
                      {SUN_PRESETS.map((preset) => {
                        const activePreset =
                          sunElevation === preset.elevation &&
                          sunAzimuth === preset.azimuth;
                        return (
                          <button
                            key={preset.label}
                            onClick={() =>
                              applySun(preset.elevation, preset.azimuth)
                            }
                            className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                              activePreset
                                ? "border-[#f2d59b]/70 bg-[#f2d59b]/20 text-[#fff3d6]"
                                : "border-[#9cc4c9]/20 bg-white/5 hover:bg-white/10 text-[#dce9eb]"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2 text-[11px] text-[#d6e5e7]">
                      <label className="flex items-center justify-between gap-3">
                        <span>Elevación ({sunElevation}°)</span>
                        <input
                          type="range"
                          min={4}
                          max={75}
                          value={sunElevation}
                          onChange={(e) =>
                            applySun(Number(e.target.value), sunAzimuth)
                          }
                          className="w-44 accent-[#5eead4] cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-3">
                        <span>Dirección ({sunAzimuth}°)</span>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          value={sunAzimuth}
                          onChange={(e) =>
                            applySun(sunElevation, Number(e.target.value))
                          }
                          className="w-44 accent-[#5eead4] cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Right "MUNDO RECIENTE" Card + Very Bottom Thin Keybind Strip */}
          <div className="relative z-10 flex flex-col">
            <div className="flex justify-end px-6 sm:px-10 pb-3.5">
              <button
                onClick={() => {
                  setActivePanel(null);
                  engineRef.current?.enterPlayMode();
                }}
                className={`group w-[245px] sm:w-[270px] rounded-xl p-2.5 text-left transition hover:border-[#5eead4]/65 cursor-pointer ${GLASS_PANEL}`}
              >
                <div className="px-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#a9ccd1]">
                    Mundo Reciente:
                  </div>
                  <div className="text-xs font-bold text-white truncate">
                    Valle del Eco{" "}
                    <span className="font-normal text-[#bfd4d7]">
                      - {savedLabel}
                    </span>
                  </div>
                </div>

                <div className="mt-2 overflow-hidden rounded-lg border border-[#9cc4c9]/25 bg-[#0b1318]">
                  <img
                    src={previewImg}
                    alt="Vista previa de Valle del Eco"
                    className="h-[104px] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0.5 text-[11px] text-[#e7f1f2]">
                  <span className="font-medium text-[#f2d59b]">
                    {hud.creativeInfinite ? "∞" : hud.woodCount} Madera
                  </span>
                  <span className="font-medium text-[#7bf1e2]">
                    {hud.builtCount} Piezas
                  </span>
                  <span className="flex items-center gap-1 text-[#dce9eb]">
                    <Sun className="h-3 w-3 text-[#f2c166]" />
                    <span>Clima: {currentSunLabel}</span>
                  </span>
                </div>
              </button>
            </div>

            {/* Thin Bottom Status Strip */}
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-x-3 gap-y-1 bg-[#0b1318]/80 border-t border-[#9cc4c9]/15 px-6 sm:px-10 py-1.5 text-[11px] text-[#e3eff0]/90 backdrop-blur-sm">
              <span>Tab: Abrir Catálogo</span>
              <span className="text-[#9cc4c9]/40">|</span>
              <span>[ESC] Salir</span>
              <span className="text-[#9cc4c9]/40">|</span>
              <span>[Enter] Continuar</span>
              <span className="text-[#9cc4c9]/40">|</span>
              <span>Gráficos: {GRAPHICS_PRESETS[hud.graphicsQuality].label}</span>
              <span className="text-[#9cc4c9]/40">|</span>
              <span>[F] Modo Construcción Libre</span>
            </div>
          </div>
        </div>
      )}

      {/* Loading Screen */}
      {loading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0d171c] text-white">
          <TerraVivaLogo compact />
          <div className="mt-5 h-8 w-8 animate-spin rounded-full border-2 border-[#5eead4] border-t-transparent" />
          <p className="mt-3 text-xs tracking-wide text-[#c7dcdf]">
            Generando Valle del Eco, físicas Rapier3D y catálogo modular...
          </p>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b1318] p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/40 bg-red-950/40 p-5">
            <h2 className="text-base font-semibold text-red-200">
              No se pudo iniciar el motor 3D
            </h2>
            <p className="mt-2 text-xs text-red-100/80">{errorMsg}</p>
          </div>
        </div>
      )}
    </div>
  );
}
