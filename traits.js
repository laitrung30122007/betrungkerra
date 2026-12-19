import { getSpeciesConfig, SPECIES } from './species.js';

export const TRAIT_KEYS = ['strength', 'speed', 'intellect', 'adaptability', 'potential'];

export const TRAIT_LABELS = {
  strength: 'Sức mạnh',
  speed: 'Tốc độ',
  intellect: 'Trí tuệ',
  adaptability: 'Thích nghi',
  potential: 'Tiềm năng',
};

export const SKILL_KEYS = [
  'survival',
  'hunting',
  'gathering',
  'farming',
  'crafting',
  'mining',
  'building',
  'trading',
  'combat',
];

export const SKILL_LABELS = {
  survival: 'Sinh tồn',
  hunting: 'Săn bắt',
  gathering: 'Thu thập',
  farming: 'Nông nghiệp',
  crafting: 'Chế tạo',
  mining: 'Khai khoáng',
  building: 'Xây dựng',
  trading: 'Thương mại',
  combat: 'Chiến đấu',
};

function clampInt(val, min, max) {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function rollCentered(rng, bias = 0) {
  // Averaging two rolls yields a bell-like 1..10 distribution around ~5.5
  const raw = ((rng() + rng()) * 0.5) * 9 + 1 + bias;
  return clampInt(raw, 1, 10);
}

export function rollInitialTraits(species, rng) {
  const cfg = getSpeciesConfig(species);
  const strBias = cfg.role === 'predator' || cfg.role === 'omnivore' ? 1.3 : (cfg.role === 'herbivore' ? -0.6 : 0);
  const spdBias = cfg.role === 'predator' || cfg.role === 'herbivore' || cfg.role === 'aerial' ? 1.0 : 0;
  return {
    strength: rollCentered(rng, strBias),
    speed: rollCentered(rng, spdBias),
    intellect: rollCentered(rng, cfg.id === SPECIES.HUMAN ? 0.5 : -1.0),
    adaptability: rollCentered(rng, 0),
    potential: rollCentered(rng, 0),
  };
}

export function inheritTraits(traitsA, traitsB, rng) {
  const out = {};
  for (const key of TRAIT_KEYS) {
    const avg = (traitsA[key] + traitsB[key]) * 0.5;
    const r = rng();
    let delta = 0;
    if (r < 0.06) delta = -2;
    else if (r < 0.28) delta = -1;
    else if (r > 0.94) delta = 2;
    else if (r > 0.72) delta = 1;
    out[key] = clampInt(avg + delta, 1, 10);
  }
  return out;
}

export function createInitialSkills(species) {
  if (species !== SPECIES.HUMAN) return null;
  const skills = {};
  for (const key of SKILL_KEYS) {
    skills[key] = 0;
  }
  return skills;
}

export function pickFamilyAptitude(parentA, parentB) {
  let bestSkill = null;
  let bestLevel = 1.999;
  for (const parent of [parentA, parentB]) {
    if (!parent || !parent.skills) continue;
    for (const key of SKILL_KEYS) {
      const lv = parent.skills[key] || 0;
      if (lv > bestLevel) {
        bestLevel = lv;
        bestSkill = key;
      }
    }
  }
  return bestSkill;
}

export function isSkillMilestone(newLevel) {
  return newLevel === 3 || newLevel === 5 || newLevel === 8 || (newLevel >= 10 && newLevel % 5 === 0);
}

export function gainSkillXp(entity, skillKey, baseAmount, bonusMult = 1) {
  if (!entity.skills || !(skillKey in entity.skills) || baseAmount <= 0) return null;
  const cur = entity.skills[skillKey];
  const prevLv = Math.floor(cur);
  const potFactor = 0.65 + entity.traits.potential * 0.075;
  const intFactor = 0.85 + entity.traits.intellect * 0.03;
  const aptitudeMult = entity.aptitudeSkill === skillKey ? 1.35 : 1;
  // Uncapped steep multi-generational diminishing curve
  const levelDamp = 1 + prevLv * 0.9 + prevLv * prevLv * 0.45;
  const gain = (baseAmount * potFactor * intFactor * aptitudeMult * bonusMult) / levelDamp;
  const next = cur + gain;
  entity.skills[skillKey] = next;
  const newLevel = Math.floor(next);
  return { leveledUp: newLevel > prevLv, newLevel };
}

export function getEffectiveMaxHp(baseMaxHp, traits) {
  return Math.round(baseMaxHp * (0.8 + traits.strength * 0.04));
}

export function getEffectiveSpeed(entity, baseSpeed, terrainSpeedMult, isChild = false) {
  const traitMult = 0.82 + entity.traits.speed * 0.036;
  const survivalLv = entity.skills ? entity.skills.survival : 0;
  let effectiveTerrain = terrainSpeedMult;
  if (terrainSpeedMult < 1) {
    const penalty = 1 - terrainSpeedMult;
    const mitigation = Math.min(0.65, entity.traits.adaptability * 0.04 + survivalLv * 0.025);
    effectiveTerrain = 1 - penalty * (1 - mitigation);
  }
  const childMult = isChild ? 0.82 : 1;
  return baseSpeed * traitMult * effectiveTerrain * childMult;
}

export function getEffectiveDamage(entity, baseDamage, isHunt = false, allyBonus = 1) {
  const strMult = 0.78 + entity.traits.strength * 0.045;
  const combatLv = entity.skills ? entity.skills.combat : 0;
  const huntLv = isHunt && entity.skills ? entity.skills.hunting : 0;
  const toolBonus = entity.tool ? 1 + Math.max(0, entity.tool.power - 1) * 0.55 : 1;
  return baseDamage * strMult * (1 + combatLv * 0.09 + huntLv * 0.08) * toolBonus * allyBonus;
}

export function getEffectiveBuildWork(entity, civ = null) {
  const buildLv = entity.skills ? entity.skills.building : 0;
  const strMult = 0.85 + entity.traits.strength * 0.03;
  const toolMult = entity.tool ? entity.tool.power : 1;
  const tradMult = civ?.traditions?.some((t) => t.id === 'fortify_rebuild') ? 1.2 : 1;
  return (12 + buildLv * 3.5) * strMult * toolMult * tradMult;
}

export function getEffectiveTradeMultiplier(entity) {
  const tradeLv = entity?.skills ? entity.skills.trading : 0;
  const intBonus = ((entity?.traits?.intellect || 5) - 5) * 0.02;
  return Math.max(0.95, 1 + tradeLv * 0.08 + intBonus);
}

export function getEffectiveGatherRate(entity, baseRate) {
  const gatherLv = entity.skills ? entity.skills.gathering : 0;
  return baseRate * (1 + gatherLv * 0.14);
}

export function getEffectiveHungerRate(entity, baseRate) {
  const survivalLv = entity.skills ? entity.skills.survival : 0;
  const mult = Math.max(0.65, 1.08 - entity.traits.adaptability * 0.022 - survivalLv * 0.018);
  return baseRate * mult;
}

export function getEffectiveEnergyRecover(entity, baseRecover) {
  const survivalLv = entity.skills ? entity.skills.survival : 0;
  return baseRecover * (1 + survivalLv * 0.06);
}

export function getEffectiveVision(entity, baseVision) {
  return baseVision * (0.9 + entity.traits.intellect * 0.025);
}
