export const CULTURE_DEFS = {
  crystal_cult: {
    id: 'crystal_cult',
    name: 'Tôn sùng Pha lê',
    icon: '✦',
    desc: '+15% khai thác quặng hiếm & +12% XP kỹ năng',
    wonder: {
      id: 'crystal_spire',
      name: 'Đài Pha Lê Thiên Hà',
      effectText: '+20% XP kỹ năng & nâng bậc rèn công cụ',
    },
  },
  martial_order: {
    id: 'martial_order',
    name: 'Hiếu chiến Vinh quang',
    icon: '⚔',
    desc: '+12% sát thương chiến đấu & tinh thần chiến dịch',
    wonder: {
      id: 'war_monument',
      name: 'Khải Hoàn Môn Chiến Thần',
      effectText: '+18% sát thương & mở rộng lãnh thổ',
    },
  },
  merchant_league: {
    id: 'merchant_league',
    name: 'Thương bang Hải cảng',
    icon: '⚓',
    desc: '+15% lợi nhuận giao thương & thiện cảm ngoại giao',
    wonder: {
      id: 'grand_lighthouse',
      name: 'Hải Đăng Đại Thương Cảng',
      effectText: '+25% lợi nhuận giao thương & gắn kết đối tác',
    },
  },
  verdant_hearth: {
    id: 'verdant_hearth',
    name: 'Nông nghiệp & Sinh thái',
    icon: '🌿',
    desc: '+15% sản lượng nông trại & bền bỉ mùa đông',
    wonder: {
      id: 'hanging_gardens',
      name: 'Vườn Treo Mùa Vàng',
      effectText: 'Sinh thêm lương thực đều đặn & giảm đói mùa đông',
    },
  },
  sanctuary_order: {
    id: 'sanctuary_order',
    name: 'Y Dược & Trường Thọ',
    icon: '✚',
    desc: '+10% tuổi thọ & giảm nguy cơ dịch bệnh',
    wonder: {
      id: 'grand_sanctuary',
      name: 'Thánh Đường Trường Sinh',
      effectText: '+18% tuổi thọ, giảm mạnh dịch bệnh & hồi phục cư dân',
    },
  },
};

export const WONDER_COST = {
  gold: 14,
  crystal: 10,
  stone: 20,
  wood: 20,
};

export function getCultureDef(cultureId) {
  return CULTURE_DEFS[cultureId] || null;
}

export function hasCompletedWonder(civ) {
  return Boolean(civ && Array.isArray(civ.buildings) && civ.buildings.some((b) => b.type === 'wonder' && b.built !== false));
}

export function evaluateCultureForCiv(civ) {
  if (!civ) return null;
  const trads = new Set((civ.traditions || []).map((t) => t.id));
  const eligible = trads.size >= 1 || (civ.tier && civ.tier !== 'Trại') || (civ.meteorWitnessed || 0) > 0;
  if (!eligible) return null;

  const hasBuilt = (type) => Boolean(civ.buildings?.some((b) => b.type === type && b.built !== false));
  const scores = {
    crystal_cult: 0,
    martial_order: 0,
    merchant_league: 0,
    verdant_hearth: 0,
    sanctuary_order: 0,
  };

  if (civ.focus === 'research') scores.crystal_cult += 3;
  if (civ.focus === 'industry') scores.crystal_cult += 2;
  if (civ.focus === 'military') scores.martial_order += 3;
  if (civ.focus === 'trade') scores.merchant_league += 3;
  if (civ.focus === 'agriculture') scores.verdant_hearth += 3;

  if (trads.has('prospect_trade')) scores.crystal_cult += 2;
  if (trads.has('guild_mastery')) scores.crystal_cult += 2;
  if (trads.has('vigilant_defense')) scores.martial_order += 2;
  if (trads.has('fortify_rebuild')) scores.martial_order += 2;
  if (trads.has('honor_heroes')) scores.martial_order += 2;
  if (trads.has('open_trade')) scores.merchant_league += 3;
  if (trads.has('stockpile_food')) scores.verdant_hearth += 2;
  if (trads.has('conservation')) scores.verdant_hearth += 3;
  if (trads.has('hygiene_medicine')) scores.sanctuary_order += 4;

  scores.crystal_cult += (civ.meteorWitnessed || 0) * 3;
  if ((civ.resources?.crystal || 0) >= 5) scores.crystal_cult += 2;
  if (hasBuilt('dock')) scores.merchant_league += 2;
  if (hasBuilt('market')) scores.merchant_league += 2;
  if (hasBuilt('clinic')) scores.sanctuary_order += 3;
  if ((civ.memories?.plague?.count || 0) > 0) scores.sanctuary_order += 2;

  let bestId = null;
  let bestScore = 0;
  for (const [id, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestScore > 0 ? bestId : 'verdant_hearth';
}
