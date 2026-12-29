export type BuildCategory =
  | "estructuras"
  | "muebles"
  | "interactivos"
  | "materiales";

export type BuildPieceType =
  // Estructuras
  | "floor"
  | "wall"
  | "doorframe"
  | "window"
  | "ramp"
  | "roof"
  | "pillar"
  | "block"
  | "arch"
  | "fence"
  // Muebles y Props
  | "chair"
  | "table"
  | "bed"
  | "shelf"
  | "lamp"
  | "wall_lantern"
  | "campfire"
  | "ceiling_light"
  | "neon_bar"
  | "crate"
  | "bench"
  | "barrel"
  // Controles e Interactivos
  | "button"
  | "lever"
  | "switch"
  | "door"
  | "lamp_ctrl"
  | "actuator"
  | "rotor";

export type MaterialId =
  | "wood"
  | "darkwood"
  | "stone"
  | "brick"
  | "concrete"
  | "metal"
  | "glass"
  | "tintedglass"
  | "plastic"
  | "gold";
export type FinishType = "matte" | "satin" | "glossy";

export interface MaterialPreset {
  id: MaterialId;
  label: string;
  baseRoughness: number;
  metalness: number;
  opacity: number;
  defaultColor: string;
}

export const MATERIAL_PRESETS: MaterialPreset[] = [
  {
    id: "wood",
    label: "Madera Roble",
    baseRoughness: 0.78,
    metalness: 0.02,
    opacity: 1.0,
    defaultColor: "#ffffff",
  },
  {
    id: "darkwood",
    label: "Nogal / Cedro",
    baseRoughness: 0.74,
    metalness: 0.02,
    opacity: 1.0,
    defaultColor: "#ffffff",
  },
  {
    id: "stone",
    label: "Piedra Roca",
    baseRoughness: 0.88,
    metalness: 0.04,
    opacity: 1.0,
    defaultColor: "#d6d4cf",
  },
  {
    id: "brick",
    label: "Piedra Sillar",
    baseRoughness: 0.84,
    metalness: 0.03,
    opacity: 1.0,
    defaultColor: "#f0e8da",
  },
  {
    id: "concrete",
    label: "Concreto",
    baseRoughness: 0.68,
    metalness: 0.04,
    opacity: 1.0,
    defaultColor: "#f3f2ee",
  },
  {
    id: "metal",
    label: "Acero",
    baseRoughness: 0.34,
    metalness: 0.86,
    opacity: 1.0,
    defaultColor: "#d4dde8",
  },
  {
    id: "glass",
    label: "Cristal Claro",
    baseRoughness: 0.04,
    metalness: 0.05,
    opacity: 0.32,
    defaultColor: "#d8f3ff",
  },
  {
    id: "tintedglass",
    label: "Cristal Ahumado",
    baseRoughness: 0.06,
    metalness: 0.14,
    opacity: 0.56,
    defaultColor: "#334e5e",
  },
  {
    id: "gold",
    label: "Latón / Oro",
    baseRoughness: 0.24,
    metalness: 0.92,
    opacity: 1.0,
    defaultColor: "#e6b85c",
  },
  {
    id: "plastic",
    label: "Plástico",
    baseRoughness: 0.42,
    metalness: 0.02,
    opacity: 1.0,
    defaultColor: "#f3f4f6",
  },
];

export const PAINT_SWATCHES: { name: string; hex: string }[] = [
  { name: "Original", hex: "#ffffff" },
  { name: "Roble", hex: "#c89b6e" },
  { name: "Nogal", hex: "#6e472b" },
  { name: "Terracota", hex: "#c8553d" },
  { name: "Carmesí", hex: "#b82935" },
  { name: "Ámbar", hex: "#eab308" },
  { name: "Esmeralda", hex: "#10b981" },
  { name: "Cobalto", hex: "#2563eb" },
  { name: "Turquesa", hex: "#06b6d4" },
  { name: "Violeta", hex: "#8b5cf6" },
  { name: "Grafito", hex: "#374151" },
  { name: "Carbón", hex: "#18181b" },
];

export const FINISH_OPTIONS: { id: FinishType; label: string; roughnessDelta: number }[] = [
  { id: "matte", label: "Mate", roughnessDelta: 0.18 },
  { id: "satin", label: "Satinado", roughnessDelta: 0.0 },
  { id: "glossy", label: "Brillante", roughnessDelta: -0.28 },
];

export interface PartBoxSpec {
  shape?: "box" | "cylinder";
  w: number;
  h: number;
  d: number;
  offset: [number, number, number];
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  role?: "primary" | "trim" | "accent" | "glow" | "moving";
}

export interface ColliderBoxPart {
  hx: number;
  hy: number;
  hz: number;
  offset: [number, number, number];
  rotX?: number;
  moving?: boolean;
}

export interface BuildPieceDef {
  type: BuildPieceType;
  category: Exclude<BuildCategory, "materiales">;
  label: string;
  description: string;
  cost: number;
  defaultMaterial: MaterialId;
  scalable: boolean;
  footprint: { hx: number; hz: number };
  interactiveKind?: "button" | "lever" | "switch" | "door" | "lamp" | "actuator" | "rotor";
  isControlSource?: boolean;
  isControlTarget?: boolean;
  visuals: PartBoxSpec[];
  colliders: ColliderBoxPart[];
}

const RAMP_ANGLE = Math.atan2(3.0, 4.0);
const RAMP_LEN = 5.0;
const ROOF_PITCH = Math.atan2(2.0, 4.0);
const ROOF_LEN = Math.hypot(4.0, 2.0);

function buildRampVisuals(): PartBoxSpec[] {
  const list: PartBoxSpec[] = [
    { w: 3.8, h: 0.18, d: RAMP_LEN, offset: [0, 1.44, 0], rotX: RAMP_ANGLE },
    { w: 0.18, h: 0.34, d: RAMP_LEN, offset: [-1.85, 1.54, 0], rotX: RAMP_ANGLE, role: "trim" },
    { w: 0.18, h: 0.34, d: RAMP_LEN, offset: [1.85, 1.54, 0], rotX: RAMP_ANGLE, role: "trim" },
  ];
  const steps = 8;
  for (let s = 0; s < steps; s++) {
    const t = (s + 0.5) / steps;
    list.push({
      w: 3.52,
      h: 0.14,
      d: 0.54,
      offset: [0, t * 3.0 - 0.02, (0.5 - t) * 4.0],
      role: "trim",
    });
  }
  return list;
}

export const BUILD_CATALOG: BuildPieceDef[] = [
  // ================= ESTRUCTURAS =================
  {
    type: "floor",
    category: "estructuras",
    label: "Piso / Losa",
    description: "Base o techo plano de 4×4 m encajable",
    cost: 4,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 2.0 },
    visuals: [
      { w: 4.0, h: 0.25, d: 4.0, offset: [0, 0.125, 0] },
      { w: 4.04, h: 0.12, d: 0.18, offset: [0, 0.125, -1.92], role: "trim" },
      { w: 4.04, h: 0.12, d: 0.18, offset: [0, 0.125, 1.92], role: "trim" },
    ],
    colliders: [{ hx: 2.0, hy: 0.125, hz: 2.0, offset: [0, 0.125, 0] }],
  },
  {
    type: "wall",
    category: "estructuras",
    label: "Muro",
    description: "Pared sólida de 4×3 m con postes",
    cost: 4,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 0.25 },
    visuals: [
      { w: 4.0, h: 3.0, d: 0.28, offset: [0, 1.5, 0] },
      { w: 0.22, h: 3.02, d: 0.32, offset: [-1.9, 1.5, 0], role: "trim" },
      { w: 0.22, h: 3.02, d: 0.32, offset: [1.9, 1.5, 0], role: "trim" },
    ],
    colliders: [{ hx: 2.0, hy: 1.5, hz: 0.14, offset: [0, 1.5, 0] }],
  },
  {
    type: "doorframe",
    category: "estructuras",
    label: "Marco Puerta",
    description: "Muro con abertura para cruzar o colocar puerta",
    cost: 4,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 0.25 },
    visuals: [
      { w: 1.25, h: 3.0, d: 0.28, offset: [-1.375, 1.5, 0] },
      { w: 1.25, h: 3.0, d: 0.28, offset: [1.375, 1.5, 0] },
      { w: 1.5, h: 0.78, d: 0.28, offset: [0, 2.61, 0] },
      { w: 0.12, h: 2.25, d: 0.34, offset: [-0.74, 1.125, 0], role: "trim" },
      { w: 0.12, h: 2.25, d: 0.34, offset: [0.74, 1.125, 0], role: "trim" },
      { w: 1.62, h: 0.12, d: 0.34, offset: [0, 2.25, 0], role: "trim" },
    ],
    colliders: [
      { hx: 0.625, hy: 1.5, hz: 0.14, offset: [-1.375, 1.5, 0] },
      { hx: 0.625, hy: 1.5, hz: 0.14, offset: [1.375, 1.5, 0] },
      { hx: 0.75, hy: 0.39, hz: 0.14, offset: [0, 2.61, 0] },
    ],
  },
  {
    type: "window",
    category: "estructuras",
    label: "Ventana",
    description: "Muro con ventana abierta y alféizar",
    cost: 4,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 0.25 },
    visuals: [
      { w: 1.1, h: 3.0, d: 0.28, offset: [-1.45, 1.5, 0] },
      { w: 1.1, h: 3.0, d: 0.28, offset: [1.45, 1.5, 0] },
      { w: 1.8, h: 0.95, d: 0.28, offset: [0, 0.475, 0] },
      { w: 1.8, h: 0.75, d: 0.28, offset: [0, 2.625, 0] },
      { w: 1.86, h: 0.1, d: 0.34, offset: [0, 0.96, 0], role: "trim" },
      { w: 0.08, h: 1.3, d: 0.1, offset: [0, 1.6, 0], role: "trim" },
    ],
    colliders: [
      { hx: 0.55, hy: 1.5, hz: 0.14, offset: [-1.45, 1.5, 0] },
      { hx: 0.55, hy: 1.5, hz: 0.14, offset: [1.45, 1.5, 0] },
      { hx: 0.9, hy: 0.475, hz: 0.14, offset: [0, 0.475, 0] },
      { hx: 0.9, hy: 0.375, hz: 0.14, offset: [0, 2.625, 0] },
    ],
  },
  {
    type: "ramp",
    category: "estructuras",
    label: "Rampa",
    description: "Escalera/rampa inclinada caminable de 3 m de alto",
    cost: 5,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 2.0 },
    visuals: buildRampVisuals(),
    colliders: [
      { hx: 1.9, hy: 0.12, hz: RAMP_LEN * 0.5, offset: [0, 1.48, 0], rotX: RAMP_ANGLE },
    ],
  },
  {
    type: "roof",
    category: "estructuras",
    label: "Techo Inclinado",
    description: "Cubierta de 4×4 m para techos a dos aguas o inclinados",
    cost: 4,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 2.0 },
    visuals: [
      { w: 4.0, h: 0.22, d: ROOF_LEN, offset: [0, 1.0, 0], rotX: ROOF_PITCH },
      { w: 4.06, h: 0.22, d: 0.22, offset: [0, 1.98, -1.94], role: "trim" },
      { w: 4.06, h: 0.16, d: 0.16, offset: [0, 0.04, 1.96], role: "trim" },
    ],
    colliders: [
      { hx: 2.0, hy: 0.12, hz: ROOF_LEN * 0.5, offset: [0, 1.0, 0], rotX: ROOF_PITCH },
    ],
  },
  {
    type: "pillar",
    category: "estructuras",
    label: "Pilar / Viga",
    description: "Soporte vertical o viga inclinable con T",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.28, hz: 0.28 },
    visuals: [
      { w: 0.36, h: 3.0, d: 0.36, offset: [0, 1.5, 0], role: "trim" },
      { w: 0.48, h: 0.18, d: 0.48, offset: [0, 0.09, 0] },
      { w: 0.48, h: 0.18, d: 0.48, offset: [0, 2.91, 0] },
    ],
    colliders: [{ hx: 0.18, hy: 1.5, hz: 0.18, offset: [0, 1.5, 0] }],
  },
  {
    type: "block",
    category: "estructuras",
    label: "Bloque Modular",
    description: "Bloque escalable libre para construir cualquier forma",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 1.0, hz: 1.0 },
    visuals: [{ w: 2.0, h: 1.0, d: 2.0, offset: [0, 0.5, 0] }],
    colliders: [{ hx: 1.0, hy: 0.5, hz: 1.0, offset: [0, 0.5, 0] }],
  },
  {
    type: "arch",
    category: "estructuras",
    label: "Arco / Pórtico",
    description: "Pórtico amplio con dintel superior",
    cost: 4,
    defaultMaterial: "stone",
    scalable: true,
    footprint: { hx: 2.0, hz: 0.25 },
    visuals: [
      { w: 0.55, h: 3.0, d: 0.42, offset: [-1.72, 1.5, 0], role: "trim" },
      { w: 0.55, h: 3.0, d: 0.42, offset: [1.72, 1.5, 0], role: "trim" },
      { w: 4.0, h: 0.58, d: 0.44, offset: [0, 2.71, 0] },
    ],
    colliders: [
      { hx: 0.28, hy: 1.5, hz: 0.21, offset: [-1.72, 1.5, 0] },
      { hx: 0.28, hy: 1.5, hz: 0.21, offset: [1.72, 1.5, 0] },
      { hx: 2.0, hy: 0.29, hz: 0.22, offset: [0, 2.71, 0] },
    ],
  },
  {
    type: "fence",
    category: "estructuras",
    label: "Barandal",
    description: "Valla protectora de 4 m para balcones y terrazas",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 2.0, hz: 0.18 },
    visuals: [
      { w: 0.16, h: 1.1, d: 0.16, offset: [-1.9, 0.55, 0], role: "trim" },
      { w: 0.16, h: 1.1, d: 0.16, offset: [0, 0.55, 0], role: "trim" },
      { w: 0.16, h: 1.1, d: 0.16, offset: [1.9, 0.55, 0], role: "trim" },
      { w: 4.0, h: 0.12, d: 0.14, offset: [0, 1.0, 0] },
      { w: 4.0, h: 0.1, d: 0.12, offset: [0, 0.55, 0] },
    ],
    colliders: [{ hx: 2.0, hy: 0.55, hz: 0.1, offset: [0, 0.55, 0] }],
  },

  // ================= MUEBLES Y PROPS =================
  {
    type: "chair",
    category: "muebles",
    label: "Silla",
    description: "Silla con respaldo para interior o terraza",
    cost: 1,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.34, hz: 0.34 },
    visuals: [
      { w: 0.58, h: 0.08, d: 0.56, offset: [0, 0.48, 0] },
      { w: 0.58, h: 0.56, d: 0.08, offset: [0, 0.78, -0.24], role: "trim" },
      { w: 0.08, h: 0.48, d: 0.08, offset: [-0.24, 0.24, -0.22], role: "trim" },
      { w: 0.08, h: 0.48, d: 0.08, offset: [0.24, 0.24, -0.22], role: "trim" },
      { w: 0.08, h: 0.48, d: 0.08, offset: [-0.24, 0.24, 0.22], role: "trim" },
      { w: 0.08, h: 0.48, d: 0.08, offset: [0.24, 0.24, 0.22], role: "trim" },
    ],
    colliders: [{ hx: 0.3, hy: 0.5, hz: 0.3, offset: [0, 0.5, 0] }],
  },
  {
    type: "table",
    category: "muebles",
    label: "Mesa",
    description: "Mesa robusta de comedor o taller",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.95, hz: 0.58 },
    visuals: [
      { w: 1.85, h: 0.1, d: 1.05, offset: [0, 0.82, 0] },
      { w: 0.12, h: 0.8, d: 0.12, offset: [-0.8, 0.4, -0.42], role: "trim" },
      { w: 0.12, h: 0.8, d: 0.12, offset: [0.8, 0.4, -0.42], role: "trim" },
      { w: 0.12, h: 0.8, d: 0.12, offset: [-0.8, 0.4, 0.42], role: "trim" },
      { w: 0.12, h: 0.8, d: 0.12, offset: [0.8, 0.4, 0.42], role: "trim" },
    ],
    colliders: [{ hx: 0.92, hy: 0.44, hz: 0.52, offset: [0, 0.44, 0] }],
  },
  {
    type: "bed",
    category: "muebles",
    label: "Cama",
    description: "Cama con cabecera, colchón y almohada",
    cost: 3,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.72, hz: 1.1 },
    visuals: [
      { w: 1.38, h: 0.26, d: 2.15, offset: [0, 0.22, 0], role: "trim" },
      { w: 1.42, h: 0.96, d: 0.14, offset: [0, 0.48, -1.02], role: "trim" },
      { w: 1.26, h: 0.22, d: 1.94, offset: [0, 0.44, 0.04] },
      { w: 0.82, h: 0.12, d: 0.36, offset: [0, 0.58, -0.7], role: "accent" },
    ],
    colliders: [{ hx: 0.7, hy: 0.36, hz: 1.08, offset: [0, 0.36, 0] }],
  },
  {
    type: "shelf",
    category: "muebles",
    label: "Estante",
    description: "Librero o estantería de 3 niveles",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.85, hz: 0.28 },
    visuals: [
      { w: 0.1, h: 2.1, d: 0.48, offset: [-0.78, 1.05, 0], role: "trim" },
      { w: 0.1, h: 2.1, d: 0.48, offset: [0.78, 1.05, 0], role: "trim" },
      { w: 1.62, h: 0.08, d: 0.48, offset: [0, 0.22, 0] },
      { w: 1.62, h: 0.08, d: 0.48, offset: [0, 0.88, 0] },
      { w: 1.62, h: 0.08, d: 0.48, offset: [0, 1.48, 0] },
      { w: 1.62, h: 0.08, d: 0.48, offset: [0, 2.06, 0] },
    ],
    colliders: [{ hx: 0.83, hy: 1.05, hz: 0.25, offset: [0, 1.05, 0] }],
  },
  {
    type: "lamp",
    category: "muebles",
    label: "Lámpara",
    description: "Farol decorativo con luz cálida encendible (F)",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 0.28, hz: 0.28 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { shape: "cylinder", w: 0.24, h: 0.1, d: 0.24, offset: [0, 0.05, 0], role: "trim" },
      { shape: "cylinder", w: 0.05, h: 1.75, d: 0.05, offset: [0, 0.92, 0], role: "trim" },
      { w: 0.34, h: 0.34, d: 0.34, offset: [0, 1.88, 0], role: "glow" },
    ],
    colliders: [{ hx: 0.22, hy: 1.0, hz: 0.22, offset: [0, 1.0, 0] }],
  },
  {
    type: "crate",
    category: "muebles",
    label: "Contenedor",
    description: "Caja de almacenamiento reforzada",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.55, hz: 0.55 },
    visuals: [
      { w: 1.05, h: 1.0, d: 1.05, offset: [0, 0.5, 0] },
      { w: 1.1, h: 0.12, d: 1.1, offset: [0, 0.94, 0], role: "trim" },
      { w: 1.1, h: 0.12, d: 1.1, offset: [0, 0.06, 0], role: "trim" },
    ],
    colliders: [{ hx: 0.54, hy: 0.5, hz: 0.54, offset: [0, 0.5, 0] }],
  },
  {
    type: "bench",
    category: "muebles",
    label: "Banco",
    description: "Banca larga para exteriores o talleres",
    cost: 2,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 1.0, hz: 0.34 },
    visuals: [
      { w: 1.95, h: 0.1, d: 0.56, offset: [0, 0.48, 0] },
      { w: 0.14, h: 0.46, d: 0.5, offset: [-0.78, 0.23, 0], role: "trim" },
      { w: 0.14, h: 0.46, d: 0.5, offset: [0.78, 0.23, 0], role: "trim" },
    ],
    colliders: [{ hx: 0.98, hy: 0.26, hz: 0.28, offset: [0, 0.26, 0] }],
  },
  {
    type: "barrel",
    category: "muebles",
    label: "Barril",
    description: "Barril cilíndrico con aros metálicos",
    cost: 1,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.44, hz: 0.44 },
    visuals: [
      { shape: "cylinder", w: 0.42, h: 1.05, d: 0.42, offset: [0, 0.525, 0] },
      { shape: "cylinder", w: 0.44, h: 0.09, d: 0.44, offset: [0, 0.22, 0], role: "trim" },
      { shape: "cylinder", w: 0.44, h: 0.09, d: 0.44, offset: [0, 0.84, 0], role: "trim" },
    ],
    colliders: [{ hx: 0.42, hy: 0.525, hz: 0.42, offset: [0, 0.525, 0] }],
  },

  // ================= CONTROLES E INTERACTIVOS =================
  {
    type: "button",
    category: "interactivos",
    label: "Botón Pulsador",
    description: "Activa durante 2.5 s las piezas vinculadas (F para pulsar, K vincular)",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 0.28, hz: 0.28 },
    interactiveKind: "button",
    isControlSource: true,
    visuals: [
      { w: 0.46, h: 0.72, d: 0.46, offset: [0, 0.36, 0], role: "trim" },
      { shape: "cylinder", w: 0.18, h: 0.16, d: 0.18, offset: [0, 0.78, 0], role: "moving" },
    ],
    colliders: [{ hx: 0.24, hy: 0.4, hz: 0.24, offset: [0, 0.4, 0] }],
  },
  {
    type: "lever",
    category: "interactivos",
    label: "Palanca",
    description: "Control ON/OFF permanente vinculable a puertas, luces o motores",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 0.3, hz: 0.3 },
    interactiveKind: "lever",
    isControlSource: true,
    visuals: [
      { w: 0.52, h: 0.24, d: 0.52, offset: [0, 0.12, 0], role: "trim" },
      { w: 0.1, h: 0.82, d: 0.1, offset: [0, 0.56, 0], role: "moving" },
    ],
    colliders: [{ hx: 0.26, hy: 0.45, hz: 0.26, offset: [0, 0.45, 0] }],
  },
  {
    type: "switch",
    category: "interactivos",
    label: "Interruptor",
    description: "Consola de interruptor con indicador luminoso ON/OFF",
    cost: 2,
    defaultMaterial: "plastic",
    scalable: true,
    footprint: { hx: 0.28, hz: 0.28 },
    interactiveKind: "switch",
    isControlSource: true,
    visuals: [
      { w: 0.42, h: 1.05, d: 0.32, offset: [0, 0.525, 0], role: "trim" },
      { w: 0.24, h: 0.24, d: 0.12, offset: [0, 0.72, 0.16], role: "glow" },
    ],
    colliders: [{ hx: 0.22, hy: 0.52, hz: 0.18, offset: [0, 0.52, 0] }],
  },
  {
    type: "door",
    category: "interactivos",
    label: "Puerta Mecánica",
    description: "Puerta giratoria de 1.5×2.2 m abrible con F o desde un control",
    cost: 3,
    defaultMaterial: "wood",
    scalable: true,
    footprint: { hx: 0.85, hz: 0.22 },
    interactiveKind: "door",
    isControlTarget: true,
    visuals: [
      { w: 0.16, h: 2.25, d: 0.24, offset: [-0.74, 1.125, 0], role: "trim" },
      { w: 1.38, h: 2.18, d: 0.14, offset: [0.02, 1.1, 0], role: "moving" },
    ],
    colliders: [
      { hx: 0.08, hy: 1.125, hz: 0.12, offset: [-0.74, 1.125, 0] },
      { hx: 0.69, hy: 1.09, hz: 0.08, offset: [0.02, 1.1, 0], moving: true },
    ],
  },
  {
    type: "lamp_ctrl",
    category: "interactivos",
    label: "Foco Controlable",
    description: "Reflector potente activable por interruptor, botón o tecla F",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 0.34, hz: 0.34 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { w: 0.34, h: 0.22, d: 0.34, offset: [0, 0.11, 0], role: "trim" },
      { w: 0.46, h: 0.38, d: 0.46, offset: [0, 0.42, 0], role: "glow" },
    ],
    colliders: [{ hx: 0.24, hy: 0.3, hz: 0.24, offset: [0, 0.3, 0] }],
  },
  {
    type: "wall_lantern",
    category: "muebles",
    label: "Farol de Pared",
    description: "Aplique cálido colonial para fachadas y muros",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 0.25, hz: 0.25 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { w: 0.18, h: 0.34, d: 0.08, offset: [0, 0.36, -0.14], role: "trim" },
      { w: 0.1, h: 0.08, d: 0.30, offset: [0, 0.46, 0.0], role: "trim" },
      { w: 0.24, h: 0.32, d: 0.24, offset: [0, 0.26, 0.14], role: "glow" },
      { w: 0.32, h: 0.06, d: 0.32, offset: [0, 0.44, 0.14], role: "trim" },
    ],
    colliders: [{ hx: 0.2, hy: 0.28, hz: 0.22, offset: [0, 0.32, 0.06] }],
  },
  {
    type: "campfire",
    category: "muebles",
    label: "Fogata / Brasero",
    description: "Hoguera rústica con piedras y luz cálida parpadeante",
    cost: 3,
    defaultMaterial: "stone",
    scalable: true,
    footprint: { hx: 0.72, hz: 0.72 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { shape: "cylinder", w: 0.68, h: 0.22, d: 0.68, offset: [0, 0.11, 0], role: "primary" },
      { w: 0.85, h: 0.14, d: 0.16, offset: [0, 0.24, 0], rotY: 0.4, role: "trim" },
      { w: 0.85, h: 0.14, d: 0.16, offset: [0, 0.24, 0], rotY: -0.9, role: "trim" },
      { shape: "cylinder", w: 0.22, h: 0.54, d: 0.22, offset: [0, 0.44, 0], role: "glow" },
    ],
    colliders: [{ hx: 0.62, hy: 0.26, hz: 0.62, offset: [0, 0.26, 0] }],
  },
  {
    type: "ceiling_light",
    category: "muebles",
    label: "Luz de Techo",
    description: "Plafón moderno de luz suave para interiores",
    cost: 2,
    defaultMaterial: "concrete",
    scalable: true,
    footprint: { hx: 0.55, hz: 0.55 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { shape: "cylinder", w: 0.52, h: 0.1, d: 0.52, offset: [0, 0.08, 0], role: "trim" },
      { shape: "cylinder", w: 0.42, h: 0.08, d: 0.42, offset: [0, 0.02, 0], role: "glow" },
    ],
    colliders: [{ hx: 0.48, hy: 0.1, hz: 0.48, offset: [0, 0.06, 0] }],
  },
  {
    type: "neon_bar",
    category: "interactivos",
    label: "Barra LED Neón",
    description: "Luminaria lineal moderna color cian controlable con F",
    cost: 2,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 1.0, hz: 0.18 },
    interactiveKind: "lamp",
    isControlTarget: true,
    visuals: [
      { w: 2.0, h: 0.12, d: 0.18, offset: [0, 0.12, 0], role: "trim" },
      { w: 1.92, h: 0.09, d: 0.14, offset: [0, 0.06, 0], role: "glow" },
    ],
    colliders: [{ hx: 1.0, hy: 0.1, hz: 0.14, offset: [0, 0.1, 0] }],
  },
  {
    type: "actuator",
    category: "interactivos",
    label: "Actuador / Pistón",
    description: "Plataforma elevadora móvil (+2.5 m) controlable como ascensor",
    cost: 4,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 1.1, hz: 1.1 },
    interactiveKind: "actuator",
    isControlTarget: true,
    visuals: [
      { w: 1.8, h: 0.34, d: 1.8, offset: [0, 0.17, 0], role: "trim" },
      { w: 2.0, h: 0.28, d: 2.0, offset: [0, 0.48, 0], role: "moving" },
    ],
    colliders: [
      { hx: 0.9, hy: 0.17, hz: 0.9, offset: [0, 0.17, 0] },
      { hx: 1.0, hy: 0.14, hz: 1.0, offset: [0, 0.48, 0], moving: true },
    ],
  },
  {
    type: "rotor",
    category: "interactivos",
    label: "Motor / Rotor",
    description: "Eje giratorio continuo con aspas activable con F o controles",
    cost: 4,
    defaultMaterial: "metal",
    scalable: true,
    footprint: { hx: 1.2, hz: 0.6 },
    interactiveKind: "rotor",
    isControlTarget: true,
    visuals: [
      { w: 0.65, h: 0.85, d: 0.65, offset: [0, 0.425, 0], role: "trim" },
      { w: 3.6, h: 0.22, d: 0.34, offset: [0, 1.05, 0], role: "moving" },
    ],
    colliders: [
      { hx: 0.32, hy: 0.42, hz: 0.32, offset: [0, 0.42, 0] },
      { hx: 1.8, hy: 0.11, hz: 0.17, offset: [0, 1.05, 0], moving: true },
    ],
  },
];

export const CATALOG_BY_TYPE = new Map<BuildPieceType, BuildPieceDef>(
  BUILD_CATALOG.map((d) => [d.type, d])
);

export const DEFAULT_HOTBAR: BuildPieceType[] = [
  "floor",
  "wall",
  "doorframe",
  "window",
  "ramp",
  "roof",
  "door",
  "actuator",
];
