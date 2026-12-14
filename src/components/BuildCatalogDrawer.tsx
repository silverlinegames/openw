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
  onClose: () => void;
}

const CATEGORIES: {
  id: BuildCategory;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: "estructuras", label: "Estructuras", icon: <Blocks className="h-3.5 w-3.5" /> },
  { id: "muebles", label: "Muebles", icon: <Armchair className="h-3.5 w-3.5" /> },
  { id: "interactivos", label: "Controles", icon: <Cpu className="h-3.5 w-3.5" /> },
  { id: "materiales", label: "Pintura", icon: <Paintbrush className="h-3.5 w-3.5" /> },
];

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
    <div className="absolute top-4 left-4 bottom-4 z-30 w-[375px] max-w-[92vw] flex flex-col rounded-2xl border border-white/15 bg-slate-950/88 backdrop-blur-xl shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-bold text-white tracking-tight">
            Catálogo de Construcción
          </h2>
          <p className="text-[11px] text-slate-400">
            Elige piezas, muebles, mecanismos o pinta materiales
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 p-1.5 text-slate-300 cursor-pointer"
          title="Cerrar (Tab)"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search Bar */}
      <div className="px-3 pt-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar muro, cama, puerta, pistón, luz..."
            className="w-full rounded-xl border border-white/15 bg-slate-900/90 pl-8 pr-8 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400/60"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-4 gap-1 px-3 py-2.5 border-b border-white/10">
        {CATEGORIES.map((cat) => {
          const active = !query && activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => {
                setQuery("");
                setActiveCategory(cat.id);
              }}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 px-1 text-[10px] font-medium transition cursor-pointer ${
                active
                  ? "bg-emerald-500/25 border border-emerald-400/50 text-emerald-100"
                  : "border border-transparent bg-white/5 hover:bg-white/10 text-slate-300"
              }`}
            >
              {cat.icon}
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {!query && activeCategory === "materiales" ? (
          <div className="space-y-4">
            {/* Material Selector */}
            <div>
              <div className="text-[11px] font-semibold text-slate-200 mb-2">
                Material de superficie
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MATERIAL_PRESETS.map((mat) => {
                  const active = paintMaterial === mat.id;
                  return (
                    <button
                      key={mat.id}
                      onClick={() =>
                        onUpdatePaint(mat.id, paintColor, paintFinish, applyToNew)
                      }
                      className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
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

            {/* Color Swatches */}
            <div>
              <div className="text-[11px] font-semibold text-slate-200 mb-2">
                Color / Tinte
              </div>
              <div className="grid grid-cols-6 gap-2">
                {PAINT_SWATCHES.map((sw) => {
                  const active = paintColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      onClick={() =>
                        onUpdatePaint(paintMaterial, sw.hex, paintFinish, applyToNew)
                      }
                      title={sw.name}
                      className={`h-8 rounded-lg border transition cursor-pointer ${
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

            {/* Finish Selector */}
            <div>
              <div className="text-[11px] font-semibold text-slate-200 mb-2">
                Acabado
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
                      className={`rounded-xl border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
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

            {/* Apply to new pieces checkbox */}
            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 cursor-pointer">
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
              <span>Usar este material al colocar piezas nuevas</span>
            </label>

            <button
              onClick={onActivatePaintTool}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-lg cursor-pointer"
            >
              <Paintbrush className="h-4 w-4" />
              <span>Activar Brocha de Pintura (Click en piezas)</span>
            </button>
          </div>
        ) : (
          <>
            {!query && activeCategory === "interactivos" && (
              <div className="mb-2 rounded-xl border border-purple-400/30 bg-purple-500/10 p-2.5 text-[11px] text-purple-100 flex items-center justify-between gap-2">
                <span>
                  Coloca controles (Botón/Palanca) y vincúlalos a Puertas, Focos, Actuadores o Rotores.
                </span>
                <button
                  onClick={onActivateLinkTool}
                  className="shrink-0 flex items-center gap-1 rounded-lg bg-purple-500 hover:bg-purple-400 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                >
                  <Link2 className="h-3 w-3" />
                  <span>Vincular (K)</span>
                </button>
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No se encontraron piezas para &ldquo;{query}&rdquo;
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1.5">
                {filteredItems.map((item) => {
                  const active = selectedPieceType === item.type;
                  return (
                    <button
                      key={item.type}
                      onClick={() => onSelectPiece(item.type)}
                      className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        active
                          ? "border-emerald-400/70 bg-emerald-500/20"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-white">
                            {item.label}
                          </span>
                          {item.isControlSource && (
                            <span className="rounded bg-purple-500/30 px-1.5 py-0.5 text-[9px] font-medium text-purple-200">
                              Control
                            </span>
                          )}
                          {item.isControlTarget && (
                            <span className="rounded bg-cyan-500/30 px-1.5 py-0.5 text-[9px] font-medium text-cyan-200">
                              Mecanismo
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-300/85 line-clamp-2">
                          {item.description}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-slate-900/80 border border-white/10 px-2 py-0.5 text-[10px] font-mono text-amber-300">
                        {creativeInfinite ? "∞" : `${item.cost}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Hint */}
      <div className="px-4 py-2 border-t border-white/10 bg-slate-900/60 flex items-center justify-between text-[10px] text-slate-400">
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-emerald-400" />
          Asigna a tu barra rápida (1–8)
        </span>
        <span className="font-mono text-slate-300">Tab para cerrar</span>
      </div>
    </div>
  );
}
