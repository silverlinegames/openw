"use client";

import React, { useMemo, useState } from "react";
import {
  Armchair,
  Blocks,
  Cpu,
  Link2,
  Paintbrush,
  Search,
  Sparkles,
  StretchHorizontal,
  X,
} from "lucide-react";
import {
  BUILD_CATALOG,
  BuildCategory,
  BuildPieceType,
  FINISH_OPTIONS,
  FinishType,
  MATERIAL_PRESETS,
  MaterialId,
  PAINT_SWATCHES,
} from "@/game/building/catalog";

interface BuildCatalogDrawerProps {
  selectedPieceType: BuildPieceType;
  selectedMaterial: MaterialId | null;
  paintMaterial: MaterialId;
  paintColor: string;
  paintFinish: FinishType;
  creativeInfinite: boolean;
  onSelectPiece: (type: BuildPieceType) => void;
  onUpdatePaint: (
    mat: MaterialId,
    color: string,
    finish: FinishType,
    applyToNew: boolean
  ) => void;
  onActivatePaintTool: () => void;
  onActivateLinkTool: () => void;
  onActivateStretchTool: () => void;
  onClose: () => void;
}

const CATEGORIES: {
  id: BuildCategory;
  label: string;
  count?: number;
  icon: React.ReactNode;
}[] = [
  { id: "estructuras", label: "Estructuras", count: 10, icon: <Blocks className="h-3.5 w-3.5" /> },
  { id: "muebles", label: "Muebles", count: 11, icon: <Armchair className="h-3.5 w-3.5" /> },
  { id: "interactivos", label: "Controles", count: 8, icon: <Cpu className="h-3.5 w-3.5" /> },
  { id: "materiales", label: "Pintura", icon: <Paintbrush className="h-3.5 w-3.5" /> },
];

const STRETCHABLE_TYPES = new Set<BuildPieceType>([
  "floor",
  "wall",
  "doorframe",
  "window",
  "roof",
  "fence",
  "arch",
]);

/** Crisp SVG architectural silhouette for each catalog piece */
function PieceBlueprintIcon({ type }: { type: BuildPieceType }) {
  const stroke = "currentColor";
  switch (type) {
    case "floor":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <polygon points="18,8 32,16 18,24 4,16" fill="currentColor" fillOpacity="0.16" />
          <polyline points="4,16 4,21 18,29 32,21 32,16" />
          <line x1="18" y1="24" x2="18" y2="29" />
        </svg>
      );
    case "wall":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="6" y="7" width="24" height="22" rx="1.5" fill="currentColor" fillOpacity="0.16" />
          <line x1="6" y1="14" x2="30" y2="14" strokeOpacity="0.5" />
          <line x1="6" y1="22" x2="30" y2="22" strokeOpacity="0.5" />
          <line x1="18" y1="7" x2="18" y2="14" strokeOpacity="0.5" />
        </svg>
      );
    case "doorframe":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <path d="M6 29V7h24v22h-7V15H13v14z" fill="currentColor" fillOpacity="0.16" />
        </svg>
      );
    case "window":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="6" y="7" width="24" height="22" fill="currentColor" fillOpacity="0.12" />
          <rect x="11" y="12" width="14" height="10" fill="#0b131e" />
          <line x1="18" y1="12" x2="18" y2="22" />
        </svg>
      );
    case "ramp":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <polygon points="5,27 30,27 30,10" fill="currentColor" fillOpacity="0.18" />
          <polyline points="8,24 14,24 14,19 20,19 20,15 26,15 26,10" />
        </svg>
      );
    case "roof":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <polygon points="4,24 18,10 32,24 27,26 18,16 9,26" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case "pillar":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="14" y="6" width="8" height="24" fill="currentColor" fillOpacity="0.2" />
          <rect x="11" y="6" width="14" height="4" />
          <rect x="11" y="26" width="14" height="4" />
        </svg>
      );
    case "block":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <polygon points="18,6 30,13 30,25 18,31 6,25 6,13" fill="currentColor" fillOpacity="0.16" />
          <polyline points="6,13 18,19 30,13" />
          <line x1="18" y1="19" x2="18" y2="31" />
        </svg>
      );
    case "arch":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <path d="M6 29V7h24v22h-6V16a6 6 0 0 0-12 0v13z" fill="currentColor" fillOpacity="0.16" />
        </svg>
      );
    case "fence":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-emerald-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <line x1="8" y1="11" x2="8" y2="28" />
          <line x1="18" y1="11" x2="18" y2="28" />
          <line x1="28" y1="11" x2="28" y2="28" />
          <line x1="5" y1="15" x2="31" y2="15" />
          <line x1="5" y1="22" x2="31" y2="22" />
        </svg>
      );
    case "chair":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <polyline points="11,8 11,20 25,20" />
          <line x1="11" y1="20" x2="11" y2="29" />
          <line x1="25" y1="20" x2="25" y2="29" />
        </svg>
      );
    case "table":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="5" y="13" width="26" height="4" rx="1" fill="currentColor" fillOpacity="0.2" />
          <line x1="9" y1="17" x2="9" y2="28" />
          <line x1="27" y1="17" x2="27" y2="28" />
        </svg>
      );
    case "bed":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <path d="M5 26V12h4v6h22v8M5 22h26" />
          <rect x="10" y="15" width="6" height="3" fill="currentColor" fillOpacity="0.3" />
        </svg>
      );
    case "shelf":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="8" y="6" width="20" height="24" />
          <line x1="8" y1="14" x2="28" y2="14" />
          <line x1="8" y1="22" x2="28" y2="22" />
        </svg>
      );
    case "lamp":
    case "lamp_ctrl":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-yellow-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <circle cx="18" cy="14" r="6" fill="currentColor" fillOpacity="0.25" />
          <line x1="18" y1="20" x2="18" y2="29" />
          <line x1="12" y1="29" x2="24" y2="29" />
        </svg>
      );
    case "crate":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="8" y="8" width="20" height="20" fill="currentColor" fillOpacity="0.16" />
          <line x1="8" y1="8" x2="28" y2="28" />
          <line x1="28" y1="8" x2="8" y2="28" />
        </svg>
      );
    case "bench":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="5" y="17" width="26" height="4" fill="currentColor" fillOpacity="0.2" />
          <line x1="9" y1="21" x2="9" y2="27" />
          <line x1="27" y1="21" x2="27" y2="27" />
        </svg>
      );
    case "barrel":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <ellipse cx="18" cy="9" rx="7" ry="2.5" />
          <path d="M11 9v18c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V9" />
          <line x1="11" y1="15" x2="25" y2="15" />
          <line x1="11" y1="22" x2="25" y2="22" />
        </svg>
      );
    case "button":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-purple-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="11" y="16" width="14" height="14" rx="1.5" fill="currentColor" fillOpacity="0.16" />
          <circle cx="18" cy="12" r="4" fill="#22c55e" fillOpacity="0.45" />
        </svg>
      );
    case "lever":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-purple-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="10" y="23" width="16" height="6" rx="1" fill="currentColor" fillOpacity="0.2" />
          <line x1="18" y1="23" x2="27" y2="9" strokeWidth="2.4" />
          <circle cx="27" cy="9" r="2.5" fill="currentColor" />
        </svg>
      );
    case "switch":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-purple-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="11" y="7" width="14" height="22" rx="2" fill="currentColor" fillOpacity="0.16" />
          <rect x="14" y="11" width="8" height="6" fill="#4ade80" fillOpacity="0.5" />
        </svg>
      );
    case "door":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-cyan-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="10" y="6" width="16" height="24" fill="currentColor" fillOpacity="0.2" />
          <circle cx="22" cy="18" r="1.6" fill="currentColor" />
        </svg>
      );
    case "actuator":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-cyan-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="7" y="24" width="22" height="5" />
          <rect x="6" y="9" width="24" height="5" fill="currentColor" fillOpacity="0.25" />
          <line x1="18" y1="14" x2="18" y2="24" strokeDasharray="2 2" />
        </svg>
      );
    case "rotor":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-cyan-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <circle cx="18" cy="18" r="4" fill="currentColor" fillOpacity="0.3" />
          <line x1="5" y1="18" x2="31" y2="18" strokeWidth="2.4" />
          <path d="M12 10a9 9 0 0 1 12 0" strokeDasharray="2 2" />
        </svg>
      );
    case "wall_lantern":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <line x1="9" y1="8" x2="9" y2="26" strokeWidth="2.4" />
          <line x1="9" y1="12" x2="21" y2="12" />
          <rect x="16" y="13" width="10" height="12" rx="1.5" fill="#fde68a" fillOpacity="0.45" />
        </svg>
      );
    case "campfire":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-orange-400" fill="none" stroke={stroke} strokeWidth="1.8">
          <path d="M18 6c4 6 7 9 7 14a7 7 0 0 1-14 0c0-5 3-8 7-14z" fill="#fb923c" fillOpacity="0.45" />
          <line x1="8" y1="28" x2="28" y2="24" stroke="#a16207" strokeWidth="2.6" />
          <line x1="8" y1="24" x2="28" y2="28" stroke="#a16207" strokeWidth="2.6" />
        </svg>
      );
    case "ceiling_light":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-amber-200" fill="none" stroke={stroke} strokeWidth="1.8">
          <ellipse cx="18" cy="12" rx="11" ry="4" fill="#fef08a" fillOpacity="0.38" />
          <line x1="11" y1="19" x2="9" y2="26" strokeDasharray="2 2" />
          <line x1="18" y1="20" x2="18" y2="28" strokeDasharray="2 2" />
          <line x1="25" y1="19" x2="27" y2="26" strokeDasharray="2 2" />
        </svg>
      );
    case "neon_bar":
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7 text-cyan-300" fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="4" y="14" width="28" height="8" rx="4" fill="#22d3ee" fillOpacity="0.48" />
        </svg>
      );
  }
}

export default function BuildCatalogDrawer({
  selectedPieceType,
  selectedMaterial,
  paintMaterial,
  paintColor,
  paintFinish,
  creativeInfinite,
  onSelectPiece,
  onUpdatePaint,
  onActivatePaintTool,
  onActivateLinkTool,
  onActivateStretchTool,
  onClose,
}: BuildCatalogDrawerProps) {
  const [activeCategory, setActiveCategory] = useState<BuildCategory>("estructuras");
  const [query, setQuery] = useState("");
  const [applyToNew, setApplyToNew] = useState(selectedMaterial !== null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return BUILD_CATALOG.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      );
    }
    return BUILD_CATALOG.filter((item) => item.category === activeCategory);
  }, [activeCategory, query]);

  return (
    <div
      className="absolute top-3 left-3 z-30 w-[340px] max-w-[90vw] max-h-[calc(100vh-148px)] flex flex-col rounded-xl border border-[#9cc4c9]/32 bg-[#111c23]/86 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.62)] overflow-hidden"
      style={{
        backgroundImage:
          "radial-gradient(circle at 0% 0%, rgba(94,234,212,0.12), transparent 58%)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#9cc4c9]/20 bg-[#162730]/55">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-[#23545c]/75 border border-[#5eead4]/45 flex items-center justify-center text-[#6ee7dc]">
            <Blocks className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#f2e8d5] uppercase tracking-[0.1em]">
              Catálogo de Planos
            </h2>
            <p className="text-[10px] text-[#bfd4d7]">
              29 piezas · 10 materiales PBR · Luces
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg border border-[#9cc4c9]/25 bg-white/6 hover:bg-white/14 px-2 py-1 text-[11px] font-medium text-[#e8f1f2] flex items-center gap-1 cursor-pointer"
          title="Cerrar y bloquear ratón (Tab)"
        >
          <span>Listo</span>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Search Bar */}
      <div className="px-3 pt-2.5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#6ee7dc]/80" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar muro, cama, puerta, pistón, luz..."
            className="w-full rounded-lg border border-[#9cc4c9]/25 bg-[#0c161b]/88 pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-[#9cb8bc]/70 focus:outline-none focus:border-[#5eead4]/75"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#a9ccd1] hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-4 gap-1 px-3 py-2 border-b border-[#9cc4c9]/20">
        {CATEGORIES.map((cat) => {
          const active = !query && activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => {
                setQuery("");
                setActiveCategory(cat.id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide transition cursor-pointer ${
                active
                  ? "bg-gradient-to-b from-[#285e64]/90 to-[#193b42]/85 border border-[#5eead4]/75 text-white shadow-[0_0_12px_rgba(94,234,212,0.25)]"
                  : "border border-transparent bg-white/[0.04] hover:bg-white/10 text-[#c9dde0]"
              }`}
            >
              {cat.icon}
              <span>{cat.label}</span>
              {cat.count && (
                <span className="text-[9px] font-mono text-slate-400">
                  {cat.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {!query && activeCategory === "materiales" ? (
          <div className="space-y-3.5 px-1">
            {/* Live Material Preview Card */}
            <div className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-900/80 p-2.5">
              <div className="flex items-center gap-2.5">
                <div
                  className="h-9 w-9 rounded-lg border border-white/25 shadow-inner"
                  style={{ backgroundColor: paintColor }}
                />
                <div>
                  <div className="text-xs font-semibold text-white">
                    {MATERIAL_PRESETS.find((m) => m.id === paintMaterial)?.label} ·{" "}
                    {FINISH_OPTIONS.find((f) => f.id === paintFinish)?.label}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {PAINT_SWATCHES.find((s) => s.hex.toLowerCase() === paintColor.toLowerCase())?.name ?? paintColor}
                  </div>
                </div>
              </div>
              <button
                onClick={onActivatePaintTool}
                className="flex items-center gap-1 rounded-lg border border-[#5eead4]/75 bg-gradient-to-r from-[#285e64] to-[#1a3f46] hover:from-[#32737a] hover:to-[#224f57] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                <Paintbrush className="h-3.5 w-3.5 text-[#6ee7dc]" />
                <span>Pintar</span>
              </button>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Material Base
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {MATERIAL_PRESETS.map((mat) => {
                  const active = paintMaterial === mat.id;
                  return (
                    <button
                      key={mat.id}
                      onClick={() =>
                        onUpdatePaint(mat.id, paintColor, paintFinish, applyToNew)
                      }
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? "border-sky-400/70 bg-sky-500/25 text-white"
                          : "border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
                      }`}
                    >
                      {mat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Paleta de Color
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {PAINT_SWATCHES.map((sw) => {
                  const active = paintColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      onClick={() =>
                        onUpdatePaint(paintMaterial, sw.hex, paintFinish, applyToNew)
                      }
                      title={sw.name}
                      className={`h-7 rounded-lg border transition cursor-pointer ${
                        active
                          ? "border-white ring-2 ring-sky-400 scale-105"
                          : "border-white/20 hover:scale-105"
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Acabado PBR
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {FINISH_OPTIONS.map((fin) => {
                  const active = paintFinish === fin.id;
                  return (
                    <button
                      key={fin.id}
                      onClick={() =>
                        onUpdatePaint(paintMaterial, paintColor, fin.id, applyToNew)
                      }
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? "border-sky-400/70 bg-sky-500/25 text-white"
                          : "border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
                      }`}
                    >
                      {fin.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyToNew}
                onChange={(e) => {
                  const next = e.target.checked;
                  setApplyToNew(next);
                  onUpdatePaint(paintMaterial, paintColor, paintFinish, next);
                }}
                className="accent-emerald-400"
              />
              <span>Aplicar automáticamente al construir</span>
            </label>
          </div>
        ) : (
          <>
            {!query && activeCategory === "estructuras" && (
              <div className="mb-2 rounded-lg border border-[#5eead4]/32 bg-[#1a3d43]/55 px-2.5 py-2 text-[10px] text-[#daf8f5] flex items-center justify-between gap-2">
                <span>
                  Usa <b>Estirar (N)</b> para arrastrar filas completas de pisos o muros en la cuadrícula.
                </span>
                <button
                  onClick={onActivateStretchTool}
                  className="shrink-0 flex items-center gap-1 rounded-md border border-[#5eead4]/70 bg-[#285e64] hover:bg-[#32737a] px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <StretchHorizontal className="h-3 w-3 text-[#6ee7dc]" />
                  <span>Estirar</span>
                </button>
              </div>
            )}

            {!query && activeCategory === "interactivos" && (
              <div className="mb-2 rounded-xl border border-purple-400/30 bg-purple-500/10 px-2.5 py-2 text-[10px] text-purple-100 flex items-center justify-between gap-2">
                <span>
                  Enlaza controles con Puertas, Focos, Actuadores o Rotores.
                </span>
                <button
                  onClick={onActivateLinkTool}
                  className="shrink-0 flex items-center gap-1 rounded-lg bg-purple-500 hover:bg-purple-400 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Link2 className="h-3 w-3" />
                  <span>Vincular</span>
                </button>
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No se encontraron piezas para &ldquo;{query}&rdquo;
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {filteredItems.map((item) => {
                  const active = selectedPieceType === item.type;
                  const stretchable = STRETCHABLE_TYPES.has(item.type);
                  return (
                    <button
                      key={item.type}
                      onClick={() => onSelectPiece(item.type)}
                      title={item.description}
                      className={`group flex flex-col justify-between rounded-lg border p-2 text-left transition cursor-pointer ${
                        active
                          ? "border-[#5eead4]/85 bg-gradient-to-br from-[#285e64]/80 to-[#18383f]/75 shadow-[0_0_15px_rgba(94,234,212,0.26)]"
                          : "border-[#9cc4c9]/18 bg-white/[0.04] hover:bg-white/[0.09] hover:border-[#6ee7dc]/45"
                      }`}
                    >
                      <div className="flex items-start justify-between w-full">
                        <div className="rounded-md bg-[#0c161c]/82 border border-[#9cc4c9]/20 p-1.5 group-hover:scale-105 transition">
                          <PieceBlueprintIcon type={item.type} />
                        </div>
                        <span className="rounded bg-[#0c161c]/88 border border-[#9cc4c9]/20 px-1.5 py-0.5 text-[10px] font-mono text-[#f2d59b]">
                          {creativeInfinite ? "∞" : item.cost}
                        </span>
                      </div>
                      <div className="mt-2">
                        <div className="text-[11px] font-semibold text-white truncate">
                          {item.label}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          {stretchable && (
                            <span className="text-[9px] text-emerald-300/90 font-medium">
                              Estirable
                            </span>
                          )}
                          {item.isControlSource && (
                            <span className="text-[9px] text-purple-300 font-medium">
                              Control
                            </span>
                          )}
                          {item.isControlTarget && (
                            <span className="text-[9px] text-cyan-300 font-medium">
                              Mecanismo
                            </span>
                          )}
                          {!stretchable && !item.isControlSource && !item.isControlTarget && (
                            <span className="text-[9px] text-slate-400">
                              Decoración
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Hint */}
      <div className="px-3.5 py-2 border-t border-white/10 bg-slate-900/70 flex items-center justify-between text-[10px] text-slate-400">
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-emerald-400" />
          Clic para equipar y volver
        </span>
        <span className="font-mono text-slate-300">Tab</span>
      </div>
    </div>
  );
}
