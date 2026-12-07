"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Axe,
  Box,
  Car,
  Eye,
  Grid,
  Hammer,
  Infinity as InfinityIcon,
  Layers,
  Lightbulb,
  Mountain,
  Play,
  RotateCw,
  Sun,
  Trash2,
  Waves,
} from "lucide-react";
import { BUILD_PIECES } from "@/game/building/BuildingSystem";
import { GameEngine, HudSnapshot } from "@/game/engine/GameEngine";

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
  selectedPieceIndex: 0,
  selectedPieceType: "floor",
  woodCount: 120,
  creativeInfinite: false,
  snapEnabled: true,
  yawDeg: 0,
  tiltDeg: 0,
  scale: 1.0,
  builtCount: 0,
  targetingTree: false,
  targetingBuiltPiece: false,
  actionToast: null,
  inVehicle: false,
  nearVehicle: false,
  vehicleSpeedKmh: 0,
  headlightsOn: false,
};

const SUN_PRESETS = [
  { label: "Amanecer", elevation: 7, azimuth: 92 },
  { label: "Mañana", elevation: 27, azimuth: 95 },
  { label: "Mediodía", elevation: 62, azimuth: 162 },
  { label: "Atardecer", elevation: 10, azimuth: -115 },
];

export default function GameViewport() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [sunElevation, setSunElevation] = useState(27);
  const [sunAzimuth, setSunAzimuth] = useState(95);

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

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b131e]">
      {/* WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />

      {/* Top-Left Telemetry */}
      {!loading && !errorMsg && (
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
              <span>{hud.snapEnabled ? "Snap: Cuadrícula" : "Snap: Libre"}</span>
              <span>Rot {hud.yawDeg}°</span>
              <span>Inc {hud.tiltDeg}°</span>
              <span>Esc {hud.scale.toFixed(1)}x</span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-300/80">
              <Eye className="h-3 w-3" />
              <span>
                Vista: {hud.cameraMode === "third" ? "3ª Persona" : "1ª Persona"} (V)
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Action / Resource Toast */}
      {hud.actionToast && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-emerald-300/40 bg-slate-950/75 px-4 py-1.5 backdrop-blur-md shadow-xl">
            <Box className="h-3.5 w-3.5 text-emerald-300" />
            <span className="text-xs font-medium text-emerald-100">
              {hud.actionToast}
            </span>
          </div>
        </div>
      )}

      {/* Context Prompt under Crosshair (walking only) */}
      {!loading && hud.isPlaying && !hud.inVehicle && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div
            className={`h-2 w-2 rounded-full border border-black/50 ${
              hud.targetingTree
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
          {!hud.nearVehicle && hud.targetingTree && (
            <span className="mt-3 rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] text-amber-200 border border-amber-300/30">
              [F] Talar árbol (+Madera)
            </span>
          )}
          {!hud.nearVehicle && !hud.targetingTree && hud.targetingBuiltPiece && (
            <span className="mt-3 rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] text-cyan-200 border border-cyan-300/30">
              [Click Der / X] Quitar pieza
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

      {/* Bottom Building Hotbar & Transform Pills (walking only) */}
      {!loading && hud.isPlaying && !hud.inVehicle && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[96vw]">
          {/* Quick Transform & Mode Pills */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              onClick={() => engineRef.current?.toggleBuildMode()}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                hud.buildMode
                  ? "border-emerald-400/50 bg-emerald-500/25 text-emerald-100"
                  : "border-white/15 bg-slate-950/60 text-slate-200"
              }`}
            >
              <Hammer className="h-3 w-3" />
              <span>{hud.buildMode ? "Construir (Q)" : "Explorar (Q)"}</span>
            </button>

            <button
              onClick={() => engineRef.current?.toggleSnap()}
              className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 hover:bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-md cursor-pointer"
            >
              <Grid className="h-3 w-3 text-cyan-300" />
              <span>{hud.snapEnabled ? "Cuadrícula (G)" : "Libre (G)"}</span>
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
              <span>Madera ∞ (B)</span>
            </button>

            {!hud.pointerLocked && (
              <button
                onClick={() => engineRef.current?.exitPlayMode()}
                className="flex items-center gap-1 rounded-full border border-amber-300/30 bg-slate-950/70 hover:bg-slate-900/85 px-2.5 py-1 text-[11px] text-amber-200 backdrop-blur-md cursor-pointer"
              >
                <Sun className="h-3 w-3" />
                <span>Menú / Sol (P)</span>
              </button>
            )}
          </div>

          {/* 8-Slot Wooden Shape Hotbar */}
          <div className="flex items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/70 p-1.5 backdrop-blur-xl shadow-2xl overflow-x-auto">
            {BUILD_PIECES.map((piece, idx) => {
              const active = hud.buildMode && hud.selectedPieceIndex === idx;
              return (
                <button
                  key={piece.type}
                  onClick={() => engineRef.current?.selectBuildPiece(idx)}
                  className={`flex flex-col items-center rounded-xl px-2.5 py-1.5 min-w-[68px] transition cursor-pointer ${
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
            Click Izq Colocar · Click Der / X Quitar · [ / ] Escalar · F Talar · H Subir al coche · WASD Mover
          </div>
        </div>
      )}

      {/* Pause / Start & Solar Lighting Panel */}
      {!loading && !errorMsg && !hud.isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-950/85 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Terra Viva
                </h1>
                <p className="text-xs text-slate-300 mt-0.5">
                  Mundo Abierto 840m · Construcción Libre · Físicas Rapier3D
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                {hud.builtCount} piezas
              </span>
            </div>

            <button
              onClick={() => engineRef.current?.enterPlayMode()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] transition px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Entrar a Construir y Explorar</span>
            </button>

            {/* Solar Time-of-Day Controls */}
            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200 mb-2.5">
                <Sun className="h-3.5 w-3.5" />
                <span>Iluminación Solar y Cielo Atmosférico</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {SUN_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => applySun(preset.elevation, preset.azimuth)}
                    className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 px-2 py-1.5 text-[11px] font-medium text-slate-100 transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2 text-[11px] text-slate-300">
                <label className="flex items-center justify-between gap-3">
                  <span>Elevación solar ({sunElevation}°)</span>
                  <input
                    type="range"
                    min={3}
                    max={75}
                    value={sunElevation}
                    onChange={(e) => applySun(Number(e.target.value), sunAzimuth)}
                    className="w-40 accent-amber-400 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span>Azimut solar ({sunAzimuth}°)</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={sunAzimuth}
                    onChange={(e) => applySun(sunElevation, Number(e.target.value))}
                    className="w-40 accent-amber-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Sandbox Actions */}
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => engineRef.current?.toggleCreativeInfinite()}
                className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                  hud.creativeInfinite
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                }`}
              >
                <InfinityIcon className="h-3.5 w-3.5" />
                <span>{hud.creativeInfinite ? "Madera ∞: ON" : "Madera ∞: OFF"}</span>
              </button>

              <button
                onClick={() => engineRef.current?.clearAllBuilds()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 hover:bg-red-500/20 px-3 py-2 text-xs font-medium text-red-200 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpiar mapa</span>
              </button>
            </div>

            {/* Controls Reference */}
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
              <div><span className="font-mono text-white">1 – 8</span> — Elegir pieza</div>
              <div><span className="font-mono text-white">Click Izq</span> — Construir</div>
              <div><span className="font-mono text-white">R / T</span> — Rotar / Inclinar</div>
              <div><span className="font-mono text-white">[ / ]</span> — Escalar tamaño</div>
              <div><span className="font-mono text-white">G</span> — Auto-Snap / Libre</div>
              <div><span className="font-mono text-white">F</span> — Talar árbol (+Madera)</div>
              <div><span className="font-mono text-white">H</span> — Subir / Bajar del coche</div>
              <div><span className="font-mono text-white">V / L</span> — Cámara / Luces 4x4</div>
            </div>
          </div>
        </div>
      )}

      {/* Loading Screen */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b131e] text-white">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-200">
            Generando mundo abierto de 840m, físicas Rapier3D y pasto procedural...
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
