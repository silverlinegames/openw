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
    grassDensity: 0.14,
    grassReceiveShadow: false,
    waterReflection: "off",
    cloudsVisible: false,
    dustVisible: false,
    cameraFar: 1800,
  },
  medium: {
    id: "medium",
    label: "Medio",
    shortDesc: "Equilibrado · Sombras 2K y pasto medio",
    pixelRatioCap: 1.35,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    softShadows: false,
    bloomEnabled: false,
    grassDensity: 0.44,
    grassReceiveShadow: true,
    waterReflection: "throttled",
    cloudsVisible: true,
    dustVisible: true,
    cameraFar: 2800,
  },
  high: {
    id: "high",
    label: "Alto",
    shortDesc: "Calidad normal · Sombras 4K, bloom y reflejos HD",
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    softShadows: true,
    bloomEnabled: true,
    grassDensity: 1.0,
    grassReceiveShadow: true,
    waterReflection: "full",
    cloudsVisible: true,
    dustVisible: true,
    cameraFar: 4500,
  },
};

export const QUALITY_ORDER: GraphicsQuality[] = ["low", "medium", "high"];
export const GRAPHICS_STORAGE_KEY = "terra_viva_graphics_quality_v1";
