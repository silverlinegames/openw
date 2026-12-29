import * as THREE from "three";

export interface GameTextures {
  meadowGrass: THREE.Texture;
  meadowGrassNormal: THREE.Texture;
  cliffRock: THREE.Texture;
  cliffRockNormal: THREE.Texture;
  forestSoil: THREE.Texture;
  forestSoilNormal: THREE.Texture;
  treeBark: THREE.Texture;
  treeBarkNormal: THREE.Texture;
  leafCluster: THREE.Texture;
  pineBranch: THREE.Texture;
  waterNormal: THREE.Texture;
  woodPlanks: THREE.Texture;
  woodPlanksNormal: THREE.Texture;
  woodDark: THREE.Texture;
  stoneBrick: THREE.Texture;
  concreteLight: THREE.Texture;
  metalPanel: THREE.Texture;
}

function loadTex(
  loader: THREE.TextureLoader,
  path: string,
  options: {
    srgb?: boolean;
    repeat?: number;
    anisotropy?: number;
    clamp?: boolean;
  } = {}
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      path,
      (tex) => {
        tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (options.clamp) {
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
        } else {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
        }
        if (options.repeat) {
          tex.repeat.set(options.repeat, options.repeat);
        }
        tex.anisotropy = options.anisotropy ?? 8;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

export async function loadAllGameTextures(
  renderer: THREE.WebGLRenderer
): Promise<GameTextures> {
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const [
    meadowGrass,
    meadowGrassNormal,
    cliffRock,
    cliffRockNormal,
    forestSoil,
    forestSoilNormal,
    treeBark,
    treeBarkNormal,
    leafCluster,
    pineBranch,
    waterNormal,
    woodPlanks,
    woodPlanksNormal,
    woodDark,
    stoneBrick,
    concreteLight,
    metalPanel,
  ] = await Promise.all([
    loadTex(loader, "./textures/meadow_grass.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/meadow_grass_normal.png", { srgb: false, anisotropy: maxAniso }),
    loadTex(loader, "./textures/cliff_rock.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/cliff_rock_normal.png", { srgb: false, anisotropy: maxAniso }),
    loadTex(loader, "./textures/forest_soil.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/forest_soil_normal.png", { srgb: false, anisotropy: maxAniso }),
    loadTex(loader, "./textures/tree_bark.jpg", { srgb: true, repeat: 2, anisotropy: maxAniso }),
    loadTex(loader, "./textures/tree_bark_normal.png", { srgb: false, repeat: 2, anisotropy: maxAniso }),
    loadTex(loader, "./textures/leaf_cluster.png", { srgb: true, clamp: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/pine_branch.png", { srgb: true, clamp: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/water_normal.png", { srgb: false, anisotropy: maxAniso }),
    loadTex(loader, "./textures/wood_planks.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/wood_planks_normal.png", { srgb: false, anisotropy: maxAniso }),
    loadTex(loader, "./textures/wood_dark.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/stone_brick.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/concrete_light.jpg", { srgb: true, anisotropy: maxAniso }),
    loadTex(loader, "./textures/metal_panel.jpg", { srgb: true, anisotropy: maxAniso }),
  ]);

  return {
    meadowGrass,
    meadowGrassNormal,
    cliffRock,
    cliffRockNormal,
    forestSoil,
    forestSoilNormal,
    treeBark,
    treeBarkNormal,
    leafCluster,
    pineBranch,
    waterNormal,
    woodPlanks,
    woodPlanksNormal,
    woodDark,
    stoneBrick,
    concreteLight,
    metalPanel,
  };
}
