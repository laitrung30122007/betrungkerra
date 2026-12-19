export const MINERAL = {
  NONE: 0,
  STONE: 1,
  COAL: 2,
  COPPER: 3,
  IRON: 4,
  GOLD: 5,
  CRYSTAL: 6,
};

/**
 * Data-driven geological mineral definitions.
 */
export const MINERAL_BY_ID = {
  [MINERAL.STONE]: {
    id: MINERAL.STONE,
    key: 'stone',
    label: 'Đá',
    color: '#aeb7c2',
    sparkColor: '#dce3eb',
    minReserve: 24,
    maxReserve: 45,
    hardness: 1.0,
    value: 1,
    rare: false,
    usage: 'Xây dựng công trình',
  },
  [MINERAL.COAL]: {
    id: MINERAL.COAL,
    key: 'coal',
    label: 'Than',
    color: '#3a3f47',
    sparkColor: '#6d7582',
    minReserve: 22,
    maxReserve: 40,
    hardness: 1.1,
    value: 2,
    rare: false,
    usage: 'Nhiên liệu & luyện kim',
  },
  [MINERAL.COPPER]: {
    id: MINERAL.COPPER,
    key: 'copper',
    label: 'Đồng',
    color: '#d97b43',
    sparkColor: '#f5b27a',
    minReserve: 20,
    maxReserve: 36,
    hardness: 1.2,
    value: 3,
    rare: true,
    usage: 'Chế tạo công cụ',
  },
  [MINERAL.IRON]: {
    id: MINERAL.IRON,
    key: 'iron',
    label: 'Sắt',
    color: '#7f98b2',
    sparkColor: '#cfe2f5',
    minReserve: 18,
    maxReserve: 34,
    hardness: 1.35,
    value: 4,
    rare: true,
    usage: 'Công cụ & trang bị',
  },
  [MINERAL.GOLD]: {
    id: MINERAL.GOLD,
    key: 'gold',
    label: 'Vàng',
    color: '#e8b339',
    sparkColor: '#fff29c',
    minReserve: 14,
    maxReserve: 28,
    hardness: 1.45,
    value: 7,
    rare: true,
    usage: 'Thương mại & tài sản',
  },
  [MINERAL.CRYSTAL]: {
    id: MINERAL.CRYSTAL,
    key: 'crystal',
    label: 'Pha lê',
    color: '#4dc9f6',
    sparkColor: '#d8f7ff',
    minReserve: 12,
    maxReserve: 24,
    hardness: 1.65,
    value: 9,
    rare: true,
    usage: 'Công trình đặc biệt',
  },
};

export const MINERAL_LIST = [
  MINERAL_BY_ID[MINERAL.STONE],
  MINERAL_BY_ID[MINERAL.COAL],
  MINERAL_BY_ID[MINERAL.COPPER],
  MINERAL_BY_ID[MINERAL.IRON],
  MINERAL_BY_ID[MINERAL.GOLD],
  MINERAL_BY_ID[MINERAL.CRYSTAL],
];

export const MINERAL_BY_KEY = Object.fromEntries(MINERAL_LIST.map((m) => [m.key, m]));
export const MINERAL_KEYS = MINERAL_LIST.map((m) => m.key);

export function getMineralInfo(id) {
  return MINERAL_BY_ID[id] || null;
}

export function getMineralInfoByKey(key) {
  return MINERAL_BY_KEY[key] || null;
}

export function isRareMineral(id) {
  return Boolean(MINERAL_BY_ID[id]?.rare);
}
