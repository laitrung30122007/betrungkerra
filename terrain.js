export const TERRAIN = {
  DEEP_WATER: 0,
  SHALLOW_WATER: 1,
  SAND: 2,
  GRASS: 3,
  FOREST: 4,
  MOUNTAIN: 5,
};

/**
 * Data-driven terrain properties. Add new terrain entries here.
 */
export const TERRAIN_DATA = {
  [TERRAIN.DEEP_WATER]: {
    id: TERRAIN.DEEP_WATER,
    key: 'deep_water',
    name: 'Biển sâu',
    walkable: false,
    speedMult: 0.25,
    maxFood: 0,
    foodRegrow: 0,
    baseColors: ['#1b4970', '#1d4e78', '#194469'],
  },
  [TERRAIN.SHALLOW_WATER]: {
    id: TERRAIN.SHALLOW_WATER,
    key: 'shallow_water',
    name: 'Nước nông',
    walkable: true,
    speedMult: 0.48,
    maxFood: 0,
    foodRegrow: 0,
    baseColors: ['#2c78a1', '#2f7ea8', '#3385b0'],
  },
  [TERRAIN.SAND]: {
    id: TERRAIN.SAND,
    key: 'sand',
    name: 'Cát / Đất bằng',
    walkable: true,
    speedMult: 0.9,
    maxFood: 5,
    foodRegrow: 0.08,
    baseColors: ['#d1bb82', '#d7c189', '#ccb47a'],
  },
  [TERRAIN.GRASS]: {
    id: TERRAIN.GRASS,
    key: 'grass',
    name: 'Đồng cỏ',
    walkable: true,
    speedMult: 1.0,
    maxFood: 45,
    foodRegrow: 1.2,
    baseColors: ['#5da14b', '#63a850', '#569945'],
  },
  [TERRAIN.FOREST]: {
    id: TERRAIN.FOREST,
    key: 'forest',
    name: 'Rừng',
    walkable: true,
    speedMult: 0.78,
    maxFood: 75,
    foodRegrow: 1.65,
    baseColors: ['#316e3c', '#2c6536', '#367742'],
  },
  [TERRAIN.MOUNTAIN]: {
    id: TERRAIN.MOUNTAIN,
    key: 'mountain',
    name: 'Núi đá',
    walkable: false,
    speedMult: 0.2,
    maxFood: 0,
    foodRegrow: 0,
    baseColors: ['#747c86', '#7f8791', '#69717b'],
  },
};

export function getTerrainInfo(terrainId) {
  return TERRAIN_DATA[terrainId] || TERRAIN_DATA[TERRAIN.GRASS];
}
