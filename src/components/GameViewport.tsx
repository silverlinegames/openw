"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Axe,
  Box,
  Car,
  Compass,
  Copy,
  Eye,
  Grid,
  Hammer,
  Infinity as InfinityIcon,
  Layers,
  LayoutGrid,
  Lightbulb,
  Link2,
  Mountain,
  Move,
  MoveHorizontal,
  Paintbrush,
  Play,
  RotateCw,
  Sparkles,
  Sun,
  Trash2,
  Trees,
  Undo2,
  Waves,
  Wrench,
} from "lucide-react";
import { CATALOG_BY_TYPE, DEFAULT_HOTBAR } from "@/game/building/catalog";
import { GameEngine, HudSnapshot } from "@/game/engine/GameEngine";
import BuildCatalogDrawer from "./BuildCatalogDrawer";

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
};

const SUN_PRESETS = [
  { label: "Amanecer", elevation: 7, azimuth: 82 },
  { label: "Mañana", elevation: 28, azimuth: 82 },
  { label: "Mediodía", elevation: 60, azimuth: 162 },
  { label: "Atardecer", elevation: 10, azimuth: -115 },
];

export default function GameViewport() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [sunElevation, setSunElevation] = useState(28);
  const [sunAzimuth, setSunAzimuth] = useState(82);
  const [menuTab, setMenuTab] = useState<"build" | "logic" | "drive">("build");

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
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
        setErrorMsg(err instanceof Error ? err.message : "Error inicializando motor 3D");
        setLoading(false);
      });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const applySun = (elev: number, azim: number) => {
    setSunElevation(elev);
    setSunAzimuth(azim);
    engineRef.current?.setSunConfig({ elevationDeg: elev, azimuthDeg: azim });
  };

  const activeDef = CATALOG_BY_TYPE.get(hud.selectedPieceType);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b131e]">
      {/* WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />

      {/* Top-Left Telemetry (hidden when Catalog Drawer covers left side) */}
      {!loading && !errorMsg && !hud.catalogOpen && (
        <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-2">
          <div className="rounded-xl border border-white/15 bg-slate-950/55 px-4 py-2.5 backdrop-blur-md shadow-lg">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <Mountain className="h-3.5 w-3.5" />
              <span>{hud.biomeName} · 840m</span>
            </div>
            <div className="mt-1 flex items-center gap-4 text-xs text-slate-200/90 font-mono">
              <span>ALT {hud.altitude.toFixed(1)}m</span>
              <span>VEL {hud.speed.toFixed(1)} m/s</span>
              <span className="text-emerald-300/90">{hud.fps} FPS</span>
            </div>
            {(hud.isSwimming || hud.isWading) && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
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
      {!loading && !errorMsg && (
        <div className="pointer-events-none absolute top-4 right-4 flex flex-col items-end gap-2">
          <div className="rounded-xl border border-white/15 bg-slate-950/55 px-4 py-2.5 backdrop-blur-md shadow-lg text-right">
            <div className="flex items-center justify-end gap-2 text-xs font-semibold text-amber-200">
              {hud.buildMode ? (
                <Hammer className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Axe className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>
                Madera:{" "}
                {hud.creativeInfinite ? (
                  <span className="text-emerald-300">∞ Creativo</span>
                ) : (
                  <span className="text-white">{hud.woodCount}</span>
                )}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-200">{hud.builtCount} piezas</span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-2.5 text-[11px] text-slate-200/85 font-mono">
              <span>{hud.snapEnabled ? "Snap: Auto" : "Snap: Libre"}</span>
              <span>Rot {hud.yawDeg}°</span>
              <span>Inc {hud.tiltDeg}°</span>
              <span>Esc {hud.scale.toFixed(1)}x</span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-slate-300/80">
              <span className="text-emerald-300/90 font-medium">
                {activeDef?.label ?? hud.selectedPieceType}
              </span>
              <span>·</span>
              <span className="flex items-center gap-1">
                <Eye className="h-3 w-3" />
                {hud.cameraMode === "third" ? "3ª" : "1ª"} (V)
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Categorized Build Catalog & Paint Drawer (Tab) */}
      {!loading && hud.isPlaying && hud.catalogOpen && !hud.inVehicle && (
        <BuildCatalogDrawer
          selectedPieceType={hud.selectedPieceType}
          selectedMaterial={hud.selectedMaterial}
          paintMaterial={hud.paintMaterial}
          paintColor={hud.paintColor}
          paintFinish={hud.paintFinish}
          creativeInfinite={hud.creativeInfinite}
          onSelectPiece={(type) => engineRef.current?.selectCatalogPiece(type)}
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

      {/* Action / Resource Toast */}
      {hud.actionToast && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-20">
          <div className="flex items-center gap-2 rounded-full border border-emerald-300/40 bg-slate-950/75 px-4 py-1.5 backdrop-blur-md shadow-xl">
            <Box className="h-3.5 w-3.5 text-emerald-300" />
            <span className="text-xs font-medium text-emerald-100">
              {hud.actionToast}
            </span>
          </div>
        </div>
      )}

      {/* Context Prompt under Crosshair (walking only) */}
      {!loading && hud.isPlaying && !hud.inVehicle && !hud.catalogOpen && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div
            className={`h-2 w-2 rounded-full border border-black/50 ${
              hud.targetingInteractiveLabel
                ? "bg-emerald-300 scale-125"
                : hud.targetingTree
                ? "bg-amber-300 scale-125"
                : hud.targetingBuiltPiece
                ? "bg-cyan-300 scale-125"
                : "bg-white/85"
            }`}
          />
          {hud.nearVehicle && (
            <span className="mt-3 flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 text-xs font-medium text-orange-200 border border-orange-400/40 shadow-lg">
              <Car className="h-3.5 w-3.5 text-orange-300" />
              <span>[H] Conducir Todoterreno 4x4</span>
            </span>
          )}
          {!hud.nearVehicle && hud.targetingInteractiveLabel && (
            <span className="mt-3 rounded-full bg-slate-950/75 px-3 py-0.5 text-[11px] text-emerald-200 border border-emerald-400/40">
              {hud.targetingInteractiveLabel} · [K] Vincular
            </span>
          )}
          {!hud.nearVehicle && !hud.targetingInteractiveLabel && hud.targetingTree && (
            <span className="mt-3 rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] text-amber-200 border border-amber-300/30">
              [F] Talar árbol (+Madera)
            </span>
          )}
          {!hud.nearVehicle && !hud.targetingInteractiveLabel && !hud.targetingTree && hud.buildMode && hud.toolMode === "stretch" && (
            <span className="mt-3 rounded-full bg-slate-950/80 px-3 py-0.5 text-[11px] text-teal-200 border border-teal-400/45 shadow-lg">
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
              <span className="mt-3 rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] text-cyan-200 border border-cyan-300/30">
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
      {!loading && hud.isPlaying && hud.inVehicle && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
          <div className="flex items-center gap-5 rounded-2xl border border-orange-400/35 bg-slate-950/75 px-6 py-3 backdrop-blur-xl shadow-2xl">
            <div className="flex items-center gap-2.5">
              <Car className="h-5 w-5 text-orange-400" />
              <div className="flex items-baseline gap-1 font-mono">
                <span className="text-3xl font-bold text-white leading-none">
                  {hud.vehicleSpeedKmh}
                </span>
                <span className="text-xs text-slate-300">km/h</span>
              </div>
            </div>

            <div className="h-7 w-px bg-white/15" />

            <div className="flex items-center gap-2 text-xs">
              <span
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 border ${
                  hud.headlightsOn
                    ? "border-amber-300/60 bg-amber-400/20 text-amber-200"
                    : "border-white/15 bg-white/5 text-slate-300"
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Luces (L)</span>
              </span>
              <button
                onClick={() => engineRef.current?.toggleVehicle()}
                className="rounded-full border border-orange-400/40 bg-orange-500/20 hover:bg-orange-500/30 px-3 py-1 text-orange-100 font-medium cursor-pointer"
              >
                Bajar (H)
              </button>
              {!hud.pointerLocked && (
                <button
                  onClick={() => engineRef.current?.exitPlayMode()}
                  className="flex items-center gap-1 rounded-full border border-amber-300/30 bg-slate-900/70 px-2.5 py-1 text-amber-200 cursor-pointer"
                >
                  <Sun className="h-3 w-3" />
                  <span>Sol (P)</span>
                </button>
              )}
            </div>
          </div>

          <div className="pointer-events-none text-[10px] text-slate-200/80 bg-slate-950/50 rounded-full px-3.5 py-0.5 backdrop-blur-sm whitespace-nowrap">
            W/S Acelerar y Reversa · A/D Girar · Espacio Freno de mano / Derrape · R Enderezar · V Cámara · H Bajar
          </div>
        </div>
      )}

      {/* Bottom Building Hotbar & Tools (walking only) */}
      {!loading && hud.isPlaying && !hud.inVehicle && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[96vw]">
          {/* Tool Mode & Action Pills */}
          <div className="flex flex-wrap items-center justify-center gap-1">
            <button
              onClick={() => engineRef.current?.toggleCatalog()}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
                hud.catalogOpen
                  ? "border-emerald-300 bg-emerald-500 text-slate-950"
                  : "border-emerald-400/50 bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100"
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Catálogo (Tab)</span>
            </button>

            <button
              onClick={() => engineRef.current?.setToolMode("place")}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode && hud.toolMode === "place"
                  ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <Hammer className="h-3 w-3" />
              <span>Colocar</span>
            </button>

            <button
              onClick={() => engineRef.current?.setToolMode("stretch")}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode && hud.toolMode === "stretch"
                  ? "border-teal-400/70 bg-teal-500/25 text-teal-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <MoveHorizontal className="h-3 w-3" />
              <span>Estirar (N)</span>
            </button>

            <button
              onClick={() => engineRef.current?.setToolMode("paint")}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode && hud.toolMode === "paint"
                  ? "border-sky-400/60 bg-sky-500/25 text-sky-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <Paintbrush className="h-3 w-3" />
              <span>Pintar</span>
            </button>

            <button
              onClick={() => engineRef.current?.setToolMode("move")}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode && hud.toolMode === "move"
                  ? "border-amber-400/60 bg-amber-500/25 text-amber-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <Move className="h-3 w-3" />
              <span>Mover (M)</span>
            </button>

            <button
              onClick={() => engineRef.current?.setToolMode("link")}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode && hud.toolMode === "link"
                  ? "border-purple-400/60 bg-purple-500/25 text-purple-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <Link2 className="h-3 w-3" />
              <span>Vincular (K)</span>
            </button>

            <button
              onClick={() => engineRef.current?.undo()}
              disabled={!hud.canUndo}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md cursor-pointer ${
                hud.canUndo
                  ? "border-white/20 bg-slate-950/65 hover:bg-slate-900/85 text-white"
                  : "border-white/5 bg-slate-950/35 text-slate-500 cursor-not-allowed"
              }`}
            >
              <Undo2 className="h-3 w-3" />
              <span>Deshacer (Z)</span>
            </button>

            <button
              onClick={() => engineRef.current?.duplicateTargeted()}
              className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 hover:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-md cursor-pointer"
            >
              <Copy className="h-3 w-3 text-cyan-300" />
              <span>Duplicar (U)</span>
            </button>

            <button
              onClick={() => engineRef.current?.toggleSnap()}
              className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 hover:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-md cursor-pointer"
            >
              <Grid className="h-3 w-3 text-cyan-300" />
              <span>{hud.snapEnabled ? "Snap (G)" : "Libre (G)"}</span>
            </button>

            <button
              onClick={() => engineRef.current?.rotateBuildYaw(15)}
              className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 hover:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-md cursor-pointer"
            >
              <RotateCw className="h-3 w-3 text-amber-300" />
              <span>Rotar (R)</span>
            </button>

            <button
              onClick={() => engineRef.current?.cycleBuildTilt()}
              className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 hover:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-md cursor-pointer"
            >
              <Layers className="h-3 w-3 text-purple-300" />
              <span>Inclinar (T)</span>
            </button>

            <button
              onClick={() => engineRef.current?.toggleCreativeInfinite()}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md cursor-pointer ${
                hud.creativeInfinite
                  ? "border-emerald-400/50 bg-emerald-500/25 text-emerald-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <InfinityIcon className="h-3 w-3" />
              <span>∞ (B)</span>
            </button>

            {!hud.pointerLocked && (
              <button
                onClick={() => engineRef.current?.exitPlayMode()}
                className="flex items-center gap-1 rounded-full border border-amber-300/30 bg-slate-950/70 hover:bg-slate-900/85 px-2.5 py-1 text-[11px] text-amber-200 backdrop-blur-md cursor-pointer"
              >
                <Sun className="h-3 w-3" />
                <span>Sol (P)</span>
              </button>
            )}
          </div>

          {/* 8-Slot Quick-Access Hotbar */}
          <div className="flex items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/70 p-1.5 backdrop-blur-xl shadow-2xl overflow-x-auto">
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
                  className={`flex flex-col items-center rounded-xl px-2.5 py-1.5 min-w-[74px] transition cursor-pointer ${
                    active
                      ? "bg-emerald-500/30 border border-emerald-400/60 text-white shadow-inner"
                      : "border border-transparent hover:bg-white/10 text-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10px] font-mono opacity-80">
                    <span>{idx + 1}</span>
                    <span>·</span>
                    <span className="text-amber-300">
                      {hud.creativeInfinite ? "∞" : piece.cost}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium whitespace-nowrap">
                    {piece.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pointer-events-none text-[10px] text-slate-200/80 bg-slate-950/45 rounded-full px-3 py-0.5 backdrop-blur-sm whitespace-nowrap">
            Tab Catálogo · N Estirar · Click Izq Usar/Colocar · Click Der/X Borrar · [/] Escalar · F Activar/Talar · H Coche · Z Deshacer
          </div>
        </div>
      )}

      {/* Pause / Start & Sandbox Hub */}
      {!loading && !errorMsg && !hud.isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-950/75 via-slate-900/45 to-emerald-950/45 backdrop-blur-[5px] p-4 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-3xl border border-white/15 bg-slate-950/88 shadow-[0_32px_90px_rgba(0,0,0,0.65)] backdrop-blur-2xl overflow-hidden">
            {/* Top Showcase Header */}
            <div className="relative border-b border-white/10 bg-gradient-to-r from-emerald-500/15 via-slate-900/60 to-sky-500/15 px-6 py-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Sandbox de Arquitectura y Físicas 3D</span>
                  </div>
                  <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
                    Terra Viva
                  </h1>
                  <p className="mt-1 text-xs text-slate-300 max-w-xl">
                    Construye estructuras completas por cuadrícula o libremente, diseña mecanismos con botones y palancas, pinta materiales PBR, conduce el 4×4 y explora lagos con físicas de agua.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl border border-white/10 bg-slate-900/75 px-3 py-2 text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Bioma actual
                    </div>
                    <div className="text-xs font-semibold text-emerald-300 flex items-center justify-end gap-1">
                      <Compass className="h-3.5 w-3.5" />
                      <span>{hud.biomeName}</span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-slate-900/75 px-3 py-2 text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      En el mapa
                    </div>
                    <div className="text-xs font-semibold text-white">
                      {hud.builtCount} piezas · {hud.creativeInfinite ? "∞ Mad." : `${hud.woodCount} Mad.`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Feature Chips */}
              <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
                  <Mountain className="h-3 w-3" /> Mundo 840×840m
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/25 bg-teal-500/10 px-2.5 py-1 text-teal-200">
                  <MoveHorizontal className="h-3 w-3" /> Estirado por bloques (N)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 text-sky-200">
                  <Waves className="h-3 w-3" /> Olas, espuma y salpicaduras
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-amber-200">
                  <Trees className="h-3 w-3" /> Bosques densos y pasto 3D
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/25 bg-orange-500/10 px-2.5 py-1 text-orange-200">
                  <Car className="h-3 w-3" /> Todoterreno 4×4
                </span>
              </div>
            </div>

            {/* Body Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-6">
              {/* Left Column: Launch + Modes + Solar */}
              <div className="md:col-span-6 flex flex-col gap-4">
                <button
                  onClick={() => engineRef.current?.enterPlayMode()}
                  className="group flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-[0.99] transition px-5 py-3.5 text-sm font-bold text-slate-950 shadow-[0_12px_30px_rgba(16,185,129,0.35)] cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current transition-transform group-hover:translate-x-0.5" />
                  <span>
                    {hud.builtCount > 0
                      ? "Continuar en Terra Viva"
                      : "Entrar a Construir y Explorar"}
                  </span>
                </button>

                {/* Quick Mode Switches */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
                    <Wrench className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Preferencias rápidas</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => engineRef.current?.toggleCreativeInfinite()}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                        hud.creativeInfinite
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                          : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      <InfinityIcon className="h-3.5 w-3.5" />
                      <span>{hud.creativeInfinite ? "Madera ∞: ON" : "Madera ∞: OFF"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.toggleSnap()}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                        hud.snapEnabled
                          ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                          : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      <Grid className="h-3.5 w-3.5" />
                      <span>{hud.snapEnabled ? "Cuadrícula: ON" : "Modo Libre"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.toggleCameraMode()}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5 text-sky-300" />
                      <span>Cámara: {hud.cameraMode === "third" ? "3ª Persona" : "1ª Persona"}</span>
                    </button>

                    <button
                      onClick={() => engineRef.current?.clearAllBuilds()}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 hover:bg-red-500/20 px-3 py-2 text-xs font-medium text-red-200 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Limpiar mapa</span>
                    </button>
                  </div>
                </div>

                {/* Solar Controls */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-200 mb-2.5">
                    <span className="flex items-center gap-2">
                      <Sun className="h-3.5 w-3.5" />
                      Iluminación Solar y Atmósfera
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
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
                          onClick={() => applySun(preset.elevation, preset.azimuth)}
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                            activePreset
                              ? "border-amber-300/60 bg-amber-400/20 text-amber-100"
                              : "border-white/10 bg-white/5 hover:bg-white/15 text-slate-200"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2 text-[11px] text-slate-300">
                    <label className="flex items-center justify-between gap-3">
                      <span>Elevación ({sunElevation}°)</span>
                      <input
                        type="range"
                        min={4}
                        max={75}
                        value={sunElevation}
                        onChange={(e) => applySun(Number(e.target.value), sunAzimuth)}
                        className="w-44 accent-amber-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3">
                      <span>Dirección ({sunAzimuth}°)</span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={sunAzimuth}
                        onChange={(e) => applySun(sunElevation, Number(e.target.value))}
                        className="w-44 accent-amber-400 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column: Tabbed Controls & Workshop Guide */}
              <div className="md:col-span-6 flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Guía de Controles
                  </span>
                  <div className="flex items-center gap-1 rounded-xl bg-slate-900/90 p-1 border border-white/10">
                    {[
                      { id: "build", label: "Construir" },
                      { id: "logic", label: "Mecanismos" },
                      { id: "drive", label: "4×4 y Mundo" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setMenuTab(t.id as "build" | "logic" | "drive")}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                          menuTab === t.id
                            ? "bg-emerald-500 text-slate-950 font-semibold"
                            : "text-slate-300 hover:text-white"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {menuTab === "build" && (
                  <div className="mt-3 space-y-2 text-xs text-slate-300 flex-1">
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Catálogo arquitectónico y pintura</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-emerald-300 border border-white/10">Tab</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Estirar pisos o paredes en bloques exactos</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-teal-300 border border-white/10">N</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Colocar / Quitar pieza</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-white border border-white/10">Click Izq / Der</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Mover / Duplicar / Deshacer</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-200 border border-white/10">M · U · Z</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Rotar / Inclinar / Escalar</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-200 border border-white/10">R · T · [ ]</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Barra rápida / Cuadrícula</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-white border border-white/10">1–8 · G</kbd>
                    </div>
                  </div>
                )}

                {menuTab === "logic" && (
                  <div className="mt-3 space-y-2.5 text-xs text-slate-300 flex-1">
                    <div className="rounded-xl border border-purple-400/20 bg-purple-500/10 p-3 text-[11px] text-purple-100 leading-relaxed">
                      Coloca <strong>Botones, Palancas o Interruptores</strong> y conéctalos a <strong>Puertas, Lámparas, Pistones o Rotores</strong> usando la herramienta de vinculación.
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Vincular control con actuador</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-purple-300 border border-white/10">K</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Activar botón, puerta o interruptor</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-emerald-300 border border-white/10">F</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Pintar material, color y acabado PBR</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300 border border-white/10">Tab → Pintura</kbd>
                    </div>
                  </div>
                )}

                {menuTab === "drive" && (
                  <div className="mt-3 space-y-2 text-xs text-slate-300 flex-1">
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Subir o bajar del Todoterreno 4×4</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-orange-300 border border-white/10">H</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Acelerar / Reversa / Derrapar</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-white border border-white/10">WASD · Espacio</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Faros / Enderezar coche</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-200 border border-white/10">L · R</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Talar árbol / Lanzar piedra al lago</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-emerald-200 border border-white/10">F · E</kbd>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 border border-white/5">
                      <span>Cambiar cámara 1ª / 3ª persona</span>
                      <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-white border border-white/10">V</kbd>
                    </div>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Auto-guardado local activo</span>
                  <span>Presiona P para abrir este panel</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loading Screen */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b131e] text-white">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-200">
            Generando mundo abierto de 840m, físicas Rapier3D y catálogo modular...
          </p>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950 p-6 text-center">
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
