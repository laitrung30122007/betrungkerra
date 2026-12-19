import { hasCompletedWonder } from './culture.js';

export const TOOL_TIERS = [
  {
    tier: 4,
    id: 'crystal',
    label: 'Công cụ Pha lê',
    mult: 1.55,
    cost: { wood: 2, crystal: 2, iron: 1 },
  },
  {
    tier: 3,
    id: 'iron',
    label: 'Công cụ Sắt',
    mult: 1.38,
    cost: { wood: 3, iron: 3 },
  },
  {
    tier: 2,
    id: 'copper',
    label: 'Công cụ Đồng',
    mult: 1.24,
    cost: { wood: 3, copper: 3 },
  },
  {
    tier: 1,
    id: 'stone',
    label: 'Công cụ Đá',
    mult: 1.12,
    cost: { wood: 3, stone: 3 },
  },
];

function canAffordCost(resources, cost) {
  if (!resources) return false;
  for (const [k, amt] of Object.entries(cost)) {
    if ((resources[k] || 0) < amt) return false;
  }
  return true;
}

function pushToToolStock(civ, tool) {
  if (!tool) return;
  if (!civ.toolStock) civ.toolStock = [];
  civ.toolStock.push(tool);
  civ.toolStock.sort((a, b) => b.power - a.power);
  if (civ.toolStock.length > 20) civ.toolStock.length = 20;
}

export function getToolMultiplier(entity) {
  return entity?.tool?.power || 1;
}

export function canAffordAnyTool(civ) {
  return Boolean(civ && TOOL_TIERS.some((t) => canAffordCost(civ.resources, t.cost)));
}

/**
 * Crafts the highest-tier tool a settlement can afford, scaled by crafting skill, coal, and workshop.
 */
export function craftBestTool(crafter, civ, hasWorkshop = false) {
  if (!crafter || !civ?.resources) return null;
  const tierDef = TOOL_TIERS.find((t) => canAffordCost(civ.resources, t.cost));
  if (!tierDef) return null;

  for (const [k, amt] of Object.entries(tierDef.cost)) {
    civ.resources[k] = Math.max(0, (civ.resources[k] || 0) - amt);
  }

  let coalBonus = 0;
  if (tierDef.tier >= 2 && (civ.resources.coal || 0) >= 1) {
    civ.resources.coal -= 1;
    coalBonus = 0.06;
  }

  const skill = crafter.skills?.crafting || 0;
  const guildBonus = civ?.traditions?.some((t) => t.id === 'guild_mastery') ? 0.08 : 0;
  const wonderBonus = (hasCompletedWonder(civ) && civ?.culture === 'crystal_cult') ? 0.08 : 0;
  const quality = 1 + Math.min(0.35, skill * 0.055) + coalBonus + (hasWorkshop ? 0.05 : 0) + guildBonus + wonderBonus;
  const qualityLabel = quality >= 1.25 ? 'Tinh xảo' : quality >= 1.12 ? 'Tốt' : 'Thô';
  const power = Number((tierDef.mult * quality).toFixed(2));

  const tool = {
    tier: tierDef.tier,
    id: tierDef.id,
    label: tierDef.label,
    quality: Number(quality.toFixed(2)),
    qualityLabel,
    power,
    makerName: crafter.name,
  };

  pushToToolStock(civ, tool);
  if (!civ.stats) civ.stats = {};
  civ.stats.toolsCrafted = (civ.stats.toolsCrafted || 0) + 1;
  return tool;
}

/**
 * Equips the strongest available tool from civilization stock onto a resident.
 */
export function equipBestToolFromStock(entity, civ) {
  if (!entity || !civ?.toolStock?.length) return false;
  civ.toolStock.sort((a, b) => b.power - a.power);
  const best = civ.toolStock[0];
  if (!best || best.power <= (entity.tool?.power || 0)) return false;

  civ.toolStock.shift();
  if (entity.tool) {
    pushToToolStock(civ, entity.tool);
  }
  entity.tool = best;
  return true;
}
