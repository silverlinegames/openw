export type GraphicsQuality = "low" | "medium" | "high";

export interface GraphicsPresetConfig {
  id: GraphicsQuality;
  label: string;
  shortDesc: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  bloomEnabled: boolean;
  volumetricLight: "off" | "medium" | "high";
  grassDensity: number;
  grassReceiveShadow: boolean;
  waterReflection: "off" | "throttled" | "full";
  cloudsVisible: boolean;
  dustVisible: boolean;
  cameraFar: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetConfig> = {
  low: {
    id: "low",
    label: "Bajo",
    shortDesc: "Máximo FPS · Sin sombras ni reflejo espejo",
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    softShadows: false,
    bloomEnabled: false,
    volumetricLight: "off",
    grassDensity: 0.22,
    grassReceiveShadow: false,
    waterReflection: "off",
    cloudsVisible: false,
    dustVisible: false,
    cameraFar: 1600,
  },
  medium: {
    id: "medium",
    label: "Medio",
    shortDesc: "Equilibrado · Sombras suaves, reflejos y rayos solares medios",
    pixelRatioCap: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    softShadows: true,
    bloomEnabled: true,
    volumetricLight: "medium",
    grassDensity: 0.5,
    grassReceiveShadow: false,
    waterReflection: "throttled",
    cloudsVisible: true,
    dustVisible: false,
    cameraFar: 2400,
  },
  high: {
    id: "high",
    label: "Alto",
    shortDesc: "Realista · Sol cinemático, planar reflections HD, god rays y bloom sutil",
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    softShadows: true,
    bloomEnabled: true,
    volumetricLight: "high",
    grassDensity: 1.0,
    grassReceiveShadow: true,
    waterReflection: "full",
    cloudsVisible: true,
    dustVisible: true,
    cameraFar: 3200,
  },
};

export const QUALITY_ORDER: GraphicsQuality[] = ["low", "medium", "high"];
export const GRAPHICS_STORAGE_KEY = "terra_viva_graphics_quality_v1";
