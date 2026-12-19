import { MINERAL_KEYS } from '../world/minerals.js';
import { TERRAIN, TERRAIN_DATA } from '../world/terrain.js';
import { isAtWar, isBuildingComplete, isHostileRelation } from './civilization.js';
import { getSeasonInfo, getWeatherInfo } from './climate.js';
import {
  canAffordAnyTool,
  craftBestTool,
  equipBestToolFromStock,
  getToolMultiplier,
} from './crafting.js';
import { hasCompletedWonder } from './culture.js';
import { AI_STATE, computeBaseSurvivalInstinct, isChildEntity } from './entity.js';
import {
  canTraverseTile,
  getSpeciesConfig,
  isHuntablePrey,
  SPECIES,
} from './species.js';
import {
  gainSkillXp,
  getEffectiveBuildWork,
  getEffectiveDamage,
  getEffectiveEnergyRecover,
  getEffectiveGatherRate,
  getEffectiveHungerRate,
  getEffectiveSpeed,
  getEffectiveVision,
  isSkillMilestone,
} from './traits.js';

/**
 * Computes ore extracted per mining cycle from skill, strength, equipped tool tier, and hardness.
 */
export function getEffectiveMiningAmount(entity, mineralInfo, civ = null) {
  const skill = entity.skills?.mining || 0;
  const strBonus = 1 + ((entity.traits?.strength || 5) - 5) * 0.04;
  const civFallback = civ?.resources?.iron >= 5
    ? 1.35
    : civ?.resources?.copper >= 5
      ? 1.18
      : 1.0;
  const toolBonus = Math.max(getToolMultiplier(entity), civFallback);
  const tradBonus = civ?.traditions?.some((t) => t.id === 'prospect_trade') ? 1.15 : 1;
  const cultureBonus = (civ?.culture === 'crystal_cult' && mineralInfo?.rare) ? 1.15 : 1;
  const raw = (2.2 + skill * 0.85) * strBonus * toolBonus * tradBonus * cultureBonus / (mineralInfo?.hardness || 1);
  return Math.max(1, Math.round(raw));
}

function getAllyCombatBonus(entity, spatialGrid) {
  if (entity.species !== SPECIES.HUMAN && entity.species !== SPECIES.WOLF) return 1;
  const ally = spatialGrid.findNearest(entity.x, entity.y, 3.5, (o) => (
    o.alive && o.id !== entity.id && o.species === entity.species
    && (entity.species !== SPECIES.HUMAN || entity.civId == null || o.civId === entity.civId)
  ));
  return ally ? 1.15 : 1;
}

export function getCombatPower(entity, cfgInput = null) {
  const cfg = cfgInput || getSpeciesConfig(entity.species);
  if ((cfg.attackDamage || 0) <= 0) {
    return Math.max(1, (entity.hp || 1) * 0.12);
  }
  const maxHp = Math.max(1, entity.maxHp || cfg.maxHp || 1);
  const hpRatio = Math.max(0.05, Math.min(1, (entity.hp || 0) / maxHp));
  const energyRatio = Math.max(0, Math.min(1, (entity.energy ?? 100) / 100));
  const isChild = isChildEntity(entity);
  const isElder = entity.age >= (entity.maxAge || cfg.maxAge || 50) * 0.78;
  const ageFactor = isChild ? 0.35 : (isElder ? 0.8 : 1.0);
  const dmg = getEffectiveDamage(entity, cfg.attackDamage, false, 1);
  return (dmg * 1.6 + (entity.hp || 0) * 0.22) * (0.35 + 0.65 * hpRatio) * (0.65 + 0.35 * energyRatio) * ageFactor;
}

export function getHumanGroupPower(entity, spatialGrid) {
  const cfg = getSpeciesConfig(entity.species);
  let power = getCombatPower(entity, cfg);
  let allies = 0;
  const radius = entity.civId != null ? 6.5 : 5.0;
  spatialGrid.forEachInRadius(entity.x, entity.y, radius, (o) => {
    if (!o.alive || o.id === entity.id || o.species !== SPECIES.HUMAN) return;
    if (isChildEntity(o) || o.hp < o.maxHp * 0.35) return;
    if (entity.civId != null && o.civId !== entity.civId) return;
    power += getCombatPower(o, cfg) * 0.65;
    allies++;
    if (allies >= 4) return false;
  });
  if (entity.job === 'guard') power *= 1.25;
  return power;
}

export function isDangerousAnimalForHuman(entity, animal, groupPower) {
  const animalCfg = getSpeciesConfig(animal.species);
  if ((animalCfg.attackDamage || 0) <= 0) return false;
  const caution = 0.75 + ((entity.survivalInstinct ?? 55) / 100) * 0.65;
  return getCombatPower(animal, animalCfg) * caution > groupPower;
}

function getCivFoodSufficiency(humanCiv, sim) {
  if (!humanCiv) return { sufficientFood: 0, civNeedsFood: false, civFoodScarce: false };
  const pop = Math.max(1, humanCiv.memberIds?.length || 1);
  const isCold = sim.season === 'autumn' || sim.season === 'winter';
  const stockpile = sim.civManager?.hasTradition(humanCiv, 'stockpile_food') || Boolean(humanCiv.memories?.famine);
  const sufficientFood = Math.max(24, pop * (isCold ? 7.5 : 5.0) + (stockpile ? pop * 2 : 0));
  const curFood = humanCiv.resources?.food || 0;
  return {
    sufficientFood,
    civNeedsFood: curFood < sufficientFood,
    civFoodScarce: curFood < sufficientFood * 0.65,
  };
}

export function doesHumanNeedToHunt(entity, humanCiv, sim) {
  if (entity.species !== SPECIES.HUMAN) return false;
  const cfg = getSpeciesConfig(entity.species);
  const isChild = isChildEntity(entity);
  const isElder = entity.age >= (entity.maxAge || cfg.maxAge) * 0.78;
  if (isChild || isElder) return false;
  if (entity.hp < entity.maxHp * 0.45 || entity.energy <= 24) return false;
  if (entity.tradeMission || (entity.carryAmount || 0) > 0) return false;

  if (!humanCiv) {
    return entity.hunger >= 50;
  }

  const curFood = humanCiv.resources?.food || 0;
  if (entity.job === 'guard' || entity.job === 'healer' || entity.job === 'merchant') {
    return entity.hunger >= 75 && curFood < 8;
  }

  const { civNeedsFood, civFoodScarce } = getCivFoodSufficiency(humanCiv, sim);
  const conservation = Boolean(sim.civManager?.hasTradition(humanCiv, 'conservation'));
  if (conservation && !civFoodScarce && entity.hunger < 65) return false;

  if (entity.job === 'hunter') {
    return civNeedsFood || entity.hunger >= 55;
  }
  return civFoodScarce || (entity.hunger >= 60 && curFood < 8);
}

function getTerrainSpeedFor(cfg, tile, hasBridge = false, inBoat = false) {
  if (cfg.locomotion === 'air' || cfg.locomotion === 'water') return 1;
  if (hasBridge) return 1.0;
  if (inBoat && (tile === TERRAIN.DEEP_WATER || tile === TERRAIN.SHALLOW_WATER)) return 1.15;
  if (cfg.id === SPECIES.BEAR && tile === TERRAIN.SHALLOW_WATER) return 0.85;
  return TERRAIN_DATA[tile].speedMult;
}

function canBoardBoat(entity, sim) {
  if (entity.species !== SPECIES.HUMAN) return false;
  if (entity.inBoat) return true;
  if (!entity.civId || !sim?.civManager) return false;
  const civ = sim.civManager.getCiv(entity.civId);
  if (!civ) return false;
  if ((entity.state === 'trade' || entity.job === 'merchant') && entity.tradeMission?.seaRoute) {
    return true;
  }
  if (!sim.civManager.hasBuilding(civ, 'dock')) return false;
  return entity.job === 'fisher'
    || entity.state === 'trade'
    || entity.job === 'merchant'
    || (entity.job === 'guard' && (entity.state === 'march' || Boolean(civ.campaign)));
}

function canEntityTraverse(cfg, worldMap, tx, ty, allowBoat = false) {
  if (!worldMap.inBounds(tx, ty)) return false;
  const t = worldMap.getTile(tx, ty);
  if (cfg.locomotion === 'land' && worldMap.hasBridge(tx, ty)) return true;
  if (allowBoat && (t === TERRAIN.DEEP_WATER || t === TERRAIN.SHALLOW_WATER)) return true;
  return canTraverseTile(cfg, t);
}

function moveTowards(entity, tx, ty, worldMap, baseSpeed, dt, speedScale = 1, cfg = null, allowBoat = false, weatherSpeedMult = 1) {
  const spCfg = cfg || getSpeciesConfig(entity.species);
  const dx = tx - entity.x;
  const dy = ty - entity.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) {
    entity.vx = 0;
    entity.vy = 0;
    return 'arrived';
  }

  const curTx = Math.floor(entity.x);
  const curTy = Math.floor(entity.y);
  const curTile = worldMap.getTile(curTx, curTy);
  const curBridge = worldMap.hasBridge(curTx, curTy);
  const curValid = canEntityTraverse(spCfg, worldMap, curTx, curTy, allowBoat);
  const terrainSpeed = getTerrainSpeedFor(spCfg, curTile, curBridge, entity.inBoat);
  const stepSpeed = getEffectiveSpeed(entity, baseSpeed * speedScale * weatherSpeedMult, terrainSpeed, isChildEntity(entity));
  const step = Math.min(dist, stepSpeed * dt);
  const nx = entity.x + (dx / dist) * step;
  const ny = entity.y + (dy / dist) * step;

  const nextTx = Math.floor(nx);
  const nextTy = Math.floor(ny);

  const canFull = canEntityTraverse(spCfg, worldMap, nextTx, nextTy, allowBoat);
  if (canFull || !curValid) {
    entity.vx = (nx - entity.x) / dt;
    entity.vy = (ny - entity.y) / dt;
    entity.x = Math.max(0.2, Math.min(worldMap.width - 0.2, nx));
    entity.y = Math.max(0.2, Math.min(worldMap.height - 0.2, ny));
  } else if (canEntityTraverse(spCfg, worldMap, nextTx, curTy, allowBoat)) {
    entity.vx = (nx - entity.x) / dt;
    entity.vy = 0;
    entity.x = Math.max(0.2, Math.min(worldMap.width - 0.2, nx));
  } else if (canEntityTraverse(spCfg, worldMap, curTx, nextTy, allowBoat)) {
    entity.vx = 0;
    entity.vy = (ny - entity.y) / dt;
    entity.y = Math.max(0.2, Math.min(worldMap.height - 0.2, ny));
  } else {
    entity.vx = 0;
    entity.vy = 0;
    return 'blocked';
  }

  if (spCfg.locomotion === 'land') {
    const ftx = Math.floor(entity.x);
    const fty = Math.floor(entity.y);
    const ft = worldMap.getTile(ftx, fty);
    entity.inBoat = allowBoat && (ft === TERRAIN.DEEP_WATER || ft === TERRAIN.SHALLOW_WATER) && !worldMap.hasBridge(ftx, fty);
  }

  if (Math.abs(entity.vx) > 0.05) {
    entity.facing = entity.vx >= 0 ? 1 : -1;
  }
  entity.walkPhase += step * 2.4;
  return 'moving';
}

function getHomePasture(civ) {
  if (!civ || !civ.buildings) return null;
  return civ.buildings.find((b) => b.type === 'pasture' && isBuildingComplete(b)) || null;
}

function pickWanderTarget(entity, worldMap, rng, radius, cfg, sim) {
  let anchorX = entity.x;
  let anchorY = entity.y;
  let maxR = radius;
  let minR = 1.5;
  if (entity.domesticatedCivId != null && sim.civManager) {
    const homeCiv = sim.civManager.getCiv(entity.domesticatedCivId);
    if (homeCiv && homeCiv.active) {
      const pasture = getHomePasture(homeCiv);
      if (pasture) {
        anchorX = pasture.tx + 0.5;
        anchorY = pasture.ty + 0.5;
        maxR = 2.6;
        minR = 0.4;
      } else {
        anchorX = homeCiv.centerX;
        anchorY = homeCiv.centerY;
        maxR = Math.max(3, Math.min(7, homeCiv.radius * 0.65));
      }
    } else {
      entity.domesticatedCivId = null;
    }
  }

  for (let i = 0; i < 6; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = minR + rng() * Math.max(0.5, maxR - minR);
    const tx = Math.floor(anchorX + Math.cos(angle) * dist);
    const ty = Math.floor(anchorY + Math.sin(angle) * dist);
    if (!worldMap.inBounds(tx, ty)) continue;
    const t = worldMap.getTile(tx, ty);
    if (!canTraverseTile(cfg, t)) continue;
    if (cfg.habitats.includes(t) || i >= 4) {
      return { x: tx + 0.5, y: ty + 0.5 };
    }
  }
  return null;
}

function pickMigrationTarget(entity, worldMap, rng, cfg, season = 'spring') {
  const seasonalBias = (cfg.id === SPECIES.BIRD || cfg.id === SPECIES.DEER)
    ? ((season === 'autumn' || season === 'winter') ? 1 : (season === 'spring' ? -1 : 0))
    : 0;
  for (let i = 0; i < 12; i++) {
    let angle = rng() * Math.PI * 2;
    if (seasonalBias !== 0 && i < 6) {
      angle = (seasonalBias > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng() - 0.5) * 1.1;
    }
    const dist = 18 + rng() * 20;
    const tx = Math.floor(entity.x + Math.cos(angle) * dist);
    const ty = Math.floor(entity.y + Math.sin(angle) * dist);
    if (!worldMap.inBounds(tx, ty)) continue;
    const t = worldMap.getTile(tx, ty);
    if (!canTraverseTile(cfg, t)) continue;
    if (cfg.habitats.includes(t) && (cfg.diet === 'meat' || worldMap.getFood(tx, ty) >= 15 || seasonalBias !== 0)) {
      return { x: tx + 0.5, y: ty + 0.5 };
    }
  }
  return null;
}

function pickFleePoint(entity, threat, worldMap, cfg) {
  const dx = entity.x - threat.x;
  const dy = entity.y - threat.y;
  const len = Math.hypot(dx, dy) || 1;
  const baseAngle = Math.atan2(dy / len, dx / len);
  const radii = [6, 4, 2.5];
  const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0, Math.PI];

  let fallback = null;
  for (const r of radii) {
    for (const off of offsets) {
      const ang = baseAngle + off;
      const nx = entity.x + Math.cos(ang) * r;
      const ny = entity.y + Math.sin(ang) * r;
      const tx = Math.floor(nx);
      const ty = Math.floor(ny);
      if (!worldMap.inBounds(tx, ty)) continue;
      if (!canTraverseTile(cfg, worldMap.getTile(tx, ty))) continue;
      const nearBorder = tx <= 1 || ty <= 1 || tx >= worldMap.width - 2 || ty >= worldMap.height - 2;
      const pt = { x: tx + 0.5, y: ty + 0.5 };
      if (!nearBorder) return pt;
      if (!fallback) fallback = pt;
    }
  }
  return fallback;
}

function countHuntersTargeting(spatialGrid, entity, preyId, radius = 12) {
  let count = 0;
  spatialGrid.forEachInRadius(entity.x, entity.y, radius, (o) => {
    if (!o.alive || o.id === entity.id) return;
    if (o.targetId === preyId && (o.state === AI_STATE.CHASING || o.state === AI_STATE.ATTACKING)) {
      count++;
      if (count >= 4) return false;
    }
  });
  return count;
}

function areCloseRelatives(a, b) {
  if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
  if (a.parentIds.length > 0 && b.parentIds.length > 0) {
    for (const pid of a.parentIds) {
      if (b.parentIds.includes(pid)) return true;
    }
  }
  return false;
}

export function awardSkill(entity, sim, skillKey, amount) {
  const civ = entity.civId != null && sim.civManager ? sim.civManager.getCiv(entity.civId) : null;
  let bonusMult = civ && civ.focus === 'research' ? 1.2 : 1;
  if (civ && sim.civManager.hasTradition(civ, 'honor_heroes')) {
    bonusMult *= 1.1;
  }
  if (civ && civ.culture === 'crystal_cult') {
    bonusMult *= 1.12;
  }
  if (civ && hasCompletedWonder(civ) && civ.culture === 'crystal_cult') {
    bonusMult *= 1.2;
  }
  if (civ && (skillKey === 'crafting' || skillKey === 'building') && sim.civManager.hasTradition(civ, 'guild_mastery')) {
    bonusMult *= 1.15;
  }
  if (entity.lineageId != null && sim.familySystem) {
    const lin = sim.familySystem.getLineage(entity.lineageId);
    if (lin && lin.notableIds?.length > 0) {
      bonusMult *= 1.2;
    }
  }
  const res = gainSkillXp(entity, skillKey, amount, bonusMult);
  if (res && res.leveledUp && isSkillMilestone(res.newLevel) && sim.familySystem) {
    sim.familySystem.recordSkillMilestone(entity, skillKey, res.newLevel, sim.year, sim.day, sim);
  }
}

function findTileAround(worldMap, cx, cy, maxRadius, predicate) {
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (worldMap.inBounds(tx, ty) && predicate(tx, ty, worldMap.getTile(tx, ty))) {
          return { tx, ty };
        }
      }
    }
  }
  return null;
}

function findThreatenedChild(entity, entityById) {
  if (!entity.childrenIds || entity.childrenIds.length === 0) return null;
  for (let i = 0; i < entity.childrenIds.length; i++) {
    const child = entityById.get(entity.childrenIds[i]);
    if (!child || !child.alive || !isChildEntity(child)) continue;
    if (Math.hypot(child.x - entity.x, child.y - entity.y) > 9) continue;
    if (child.state === AI_STATE.FLEEING && child.targetId != null) {
      const threat = entityById.get(child.targetId);
      if (threat && threat.alive && Math.hypot(threat.x - child.x, threat.y - child.y) <= 10) {
        return { child, threat };
      }
    }
  }
  return null;
}

function canReproduce(entity, sim, cfg) {
  if (!entity.alive || entity.reproCooldown > 0 || entity.pregnantTimer > 0) return false;
  if ((sim.counts[entity.species] || 0) >= cfg.softCap) return false;

  const hungerMax = cfg.diet === 'meat' ? 35 : 45;
  if (entity.hp < entity.maxHp * 0.7 || entity.hunger >= hungerMax || entity.energy <= 45) return false;
  if (entity.age < cfg.reproMinAge || entity.age > entity.maxAge * cfg.reproMaxAgeRatio) return false;

  // Ecological carrying check: plant-eaters need nearby food to breed
  if (entity.species !== SPECIES.HUMAN && cfg.diet === 'plants') {
    const tx = Math.floor(entity.x);
    const ty = Math.floor(entity.y);
    if (sim.worldMap.getFood(tx, ty) < 10 && !sim.worldMap.findNearestFood(tx, ty, 6, 12)) {
      return false;
    }
  }
  return true;
}

/**
 * Updates survival needs, ecological interactions, skill progression, reproduction, and behavior state.
 */
export function updateEntityBehavior(entity, sim, dt) {
  if (!entity.alive) return;

  const { worldMap, spatialGrid, entityById, rng } = sim;
  const cfg = getSpeciesConfig(entity.species);
  const scanDue = ((entity.id + (sim.tickCount || 0)) & 3) === 0;
  const seasonInfo = getSeasonInfo(sim.season);
  const weatherSpeedMult = getWeatherInfo(sim.weather).speedMult;
  const isChild = isChildEntity(entity);
  const isElder = entity.age >= (entity.maxAge || cfg.maxAge) * 0.78;
  const allowBoat = canBoardBoat(entity, sim);
  const moveEnt = (tx, ty, spd, scale = 1, bOverride = allowBoat) => (
    moveTowards(entity, tx, ty, worldMap, spd, dt, isElder ? scale * 0.86 : scale, cfg, bOverride, weatherSpeedMult)
  );
  const humanCivBase = entity.species === SPECIES.HUMAN && entity.civId != null && sim.civManager
    ? sim.civManager.getCiv(entity.civId)
    : null;
  const hasClinicBase = humanCivBase ? sim.civManager.hasBuilding(humanCivBase, 'clinic') : false;
  const hasHygieneBase = humanCivBase ? sim.civManager.hasTradition(humanCivBase, 'hygiene_medicine') : false;

  // Survival vitals & pregnancy progression (1 year = 120s at 1x)
  let ageScale = 1;
  if (humanCivBase) {
    if (hasClinicBase) ageScale *= 0.9;
    if (hasHygieneBase) ageScale *= 0.92;
    if (humanCivBase.culture === 'sanctuary_order') ageScale *= 0.92;
    if (hasCompletedWonder(humanCivBase) && humanCivBase.culture === 'sanctuary_order') ageScale *= 0.88;
  }
  entity.age += (dt / 120) * ageScale;
  let winterHungerMult = seasonInfo.hungerMult;
  if (humanCivBase && sim.season === 'winter') {
    if (humanCivBase.culture === 'verdant_hearth') winterHungerMult *= 0.92;
    if (hasCompletedWonder(humanCivBase) && humanCivBase.culture === 'verdant_hearth') winterHungerMult *= 0.88;
    const hasWarmFire = sim.civManager.hasBuilding(humanCivBase, 'campfire')
      || humanCivBase.buildings.some((b) => b.type === 'hall' && (b.level || 1) === 1);
    if (hasWarmFire) winterHungerMult *= 0.92;
  }
  entity.hunger = Math.min(100, entity.hunger + getEffectiveHungerRate(entity, cfg.hungerRate * winterHungerMult) * dt);
  if (entity.immunityTimer > 0) entity.immunityTimer = Math.max(0, entity.immunityTimer - dt);
  if (entity.infected) {
    entity.diseaseTimer = Math.max(0, (entity.diseaseTimer || 0) - dt);
    const dmgRate = hasClinicBase ? 1.15 : 2.15;
    entity.hp -= dmgRate * dt;
    if (entity.hp <= 0) {
      entity.deathCause = 'dịch bệnh';
    } else if (entity.diseaseTimer === 0) {
      entity.infected = false;
      entity.immunityTimer = 65;
    } else if (scanDue && entity.species === SPECIES.HUMAN) {
      const spreadChance = (hasClinicBase ? 0.04 : 0.08) * (hasHygieneBase ? 0.6 : 1);
      if (rng() < spreadChance) {
        const victim = spatialGrid.findNearest(entity.x, entity.y, 2.2, (o) => (
          o.alive && o.id !== entity.id && o.species === SPECIES.HUMAN && !o.infected && (o.immunityTimer || 0) <= 0
        ));
        if (victim) {
          victim.infected = true;
          victim.diseaseTimer = 32;
        }
      }
    }
  }
  if (entity.attackCooldown > 0) entity.attackCooldown = Math.max(0, entity.attackCooldown - dt);
  if (entity.reproCooldown > 0) entity.reproCooldown = Math.max(0, entity.reproCooldown - dt);
  if (entity.huntCooldown > 0) entity.huntCooldown = Math.max(0, entity.huntCooldown - dt);
  if (entity.fleeTimer > 0) entity.fleeTimer = Math.max(0, entity.fleeTimer - dt);
  if (entity.pregnantTimer > 0) {
    entity.pregnantTimer = Math.max(0, entity.pregnantTimer - dt);
    if (entity.pregnantTimer === 0) {
      sim.deliverOffspring(entity);
    }
  }

  // Dynamic survival instinct reacting to health, age, energy, and hunger
  const baseInstinct = entity.baseSurvivalInstinct != null
    ? entity.baseSurvivalInstinct
    : computeBaseSurvivalInstinct(entity.species, entity.traits);
  const hpRatio = Math.max(0, Math.min(1, entity.hp / Math.max(1, entity.maxHp)));
  const instinctVal = baseInstinct
    + (hpRatio < 0.75 ? (0.75 - hpRatio) * 45 : 0)
    + (isChild ? 15 : isElder ? 10 : 0)
    + (entity.energy < 25 ? (25 - entity.energy) * 0.4 : 0)
    - (entity.hunger > 75 ? (entity.hunger - 75) * 0.45 : 0);
  entity.survivalInstinct = Math.max(10, Math.min(100, instinctVal));

  const isMoving = Math.hypot(entity.vx || 0, entity.vy || 0) > 0.05;
  const ageDrainMult = isElder ? 1.15 : 1.0;
  if (isMoving && entity.state !== AI_STATE.RESTING) {
    const drainScale = entity.state === AI_STATE.CHASING
      ? 1.45
      : entity.state === AI_STATE.FLEEING
        ? 1.35
        : entity.state === AI_STATE.ATTACKING
          ? 1.2
          : entity.state === AI_STATE.TRADE
            ? 0.45
            : entity.state === AI_STATE.MARCH
              ? 0.5
              : 1.0;
    entity.energy = Math.max(0, entity.energy - cfg.energyDrain * drainScale * ageDrainMult * dt);
  } else if (entity.state === AI_STATE.ATTACKING) {
    entity.energy = Math.max(0, entity.energy - cfg.energyDrain * 0.8 * ageDrainMult * dt);
  } else if (entity.state === AI_STATE.IDLE && entity.energy < 100) {
    entity.energy = Math.min(100, entity.energy + cfg.energyRecover * 0.2 * dt);
  }

  if (entity.hunger >= 98) {
    entity.hp -= 4.5 * dt;
  } else if (entity.hunger < 45 && entity.hp < entity.maxHp) {
    entity.hp = Math.min(entity.maxHp, entity.hp + 0.8 * dt);
  }

  const curTx = Math.floor(entity.x);
  const curTy = Math.floor(entity.y);
  const curTile = worldMap.getTile(curTx, curTy);
  const onBridge = cfg.locomotion === 'land' && worldMap.hasBridge(curTx, curTy);

  if (cfg.locomotion === 'land' && curTile === TERRAIN.DEEP_WATER && !onBridge && !entity.inBoat) {
    entity.hp -= 6 * dt;
  } else if (cfg.locomotion === 'water' && !canTraverseTile(cfg, curTile)) {
    entity.hp -= 6 * dt;
  }

  if (entity.hp <= 0 || entity.age >= entity.maxAge) {
    if (!entity.deathCause) {
      if (entity.age >= entity.maxAge) entity.deathCause = 'tuổi già';
      else if (curTile === TERRAIN.DEEP_WATER && cfg.locomotion === 'land' && !onBridge && !entity.inBoat) entity.deathCause = 'đuối nước';
      else if (cfg.locomotion === 'water' && !canTraverseTile(cfg, curTile)) entity.deathCause = 'mắc cạn';
      else if (entity.hunger >= 98) entity.deathCause = 'chết đói';
      else entity.deathCause = 'kiệt sức';
    }
    entity.alive = false;
    return;
  }

  if (isMoving && (curTile === TERRAIN.FOREST || curTile === TERRAIN.SHALLOW_WATER)) {
    awardSkill(entity, sim, 'survival', 0.004 * dt);
  }

  // Passive livestock domestication near active human settlements or pastures
  if (cfg.canDomesticate && entity.domesticatedCivId == null && scanDue && sim.civManager) {
    for (const civ of sim.civManager.getActiveCivs()) {
      const nearCenter = Math.hypot(entity.x - civ.centerX, entity.y - civ.centerY) <= civ.radius + 4;
      const pasture = !nearCenter ? getHomePasture(civ) : null;
      const nearPasture = pasture && Math.hypot(entity.x - (pasture.tx + 0.5), entity.y - (pasture.ty + 0.5)) <= 9;
      if (nearCenter || nearPasture) {
        entity.domesticatedCivId = civ.id;
        break;
      }
    }
  }

  const vision = getEffectiveVision(entity, cfg.vision);
  const atkRange = cfg.attackRange || 0.95;
  const humanCiv = humanCivBase;

  // 1. Escape unsuitable terrain
  if (!canEntityTraverse(cfg, worldMap, curTx, curTy, allowBoat)) {
    const safe = findTileAround(worldMap, curTx, curTy, 10, (x, y) => canEntityTraverse(cfg, worldMap, x, y, allowBoat));
    if (safe) {
      entity.state = AI_STATE.FLEEING;
      moveEnt(safe.tx + 0.5, safe.ty + 0.5, cfg.speed, 1.15);
      return;
    }
  }

  // 2. Danger handling (state-aware prey flee, human strategy vs stronger beasts, village defense & animal retaliation)
  const inDefenseCombat = entity.combatMode === 'defense'
    && (entity.state === AI_STATE.ATTACKING || entity.state === AI_STATE.CHASING);
  if (scanDue || entity.state === AI_STATE.FLEEING || inDefenseCombat || entity.fleeTimer > 0) {
    const civ = humanCiv;
    const isGuard = entity.job === 'guard';
    const hasActiveWar = Boolean(civ && (civ.campaign || Object.values(civ.relations || {}).some((r) => isAtWar(r))));
    const instinctScale = 0.72 + ((entity.survivalInstinct ?? 55) / 100) * 0.58;
    const baseDangerR = Math.min(vision, 7.5 * instinctScale);
    const threatRadius = entity.species === SPECIES.HUMAN
      ? (isGuard ? (hasActiveWar ? 14.0 : 9.5) : (hasActiveWar ? 8.5 : Math.max(6.5, baseDangerR * 1.15)))
      : Math.min(vision * 1.15, baseDangerR * 1.45);

    let threat = null;
    let bestThreatDistSq = Infinity;
    spatialGrid.forEachInRadius(entity.x, entity.y, threatRadius, (other, d2) => {
      if (!other.alive || other.id === entity.id || d2 >= bestThreatDistSq) return;
      const dist = Math.sqrt(d2);
      const fleeHysteresis = entity.state === AI_STATE.FLEEING && entity.targetId === other.id ? 1.35 : 1.0;

      if (entity.species === SPECIES.HUMAN) {
        const isChasingMe = (other.state === AI_STATE.CHASING || other.state === AI_STATE.ATTACKING)
          && other.targetId === entity.id && other.species !== SPECIES.HUMAN;
        const guardPastureThreat = isGuard && civ
          && (other.species === SPECIES.WOLF || other.species === SPECIES.FOX || other.species === SPECIES.BEAR)
          && civ.buildings?.some((b) => b.type === 'pasture' && isBuildingComplete(b)
            && Math.hypot(other.x - (b.tx + 0.5), other.y - (b.ty + 0.5)) <= 6.0);
        if (other.species === SPECIES.WOLF || other.species === SPECIES.BEAR || isChasingMe || guardPastureThreat) {
          const r = guardPastureThreat ? 14.0 : (isGuard ? 9.5 : 7.5 * instinctScale) * fleeHysteresis;
          if (dist <= r) {
            threat = other;
            bestThreatDistSq = d2;
          }
          return;
        }
        if (civ && other.species === SPECIES.HUMAN && other.civId != null && other.civId !== civ.id) {
          const rel = sim.civManager.getRelation(civ.id, other.civId);
          if (isAtWar(rel) || civ.campaign?.enemyId === other.civId) {
            if (dist < (isGuard ? 14.0 : 8.5)) {
              threat = other;
              bestThreatDistSq = d2;
            }
          } else if (rel.status === 'rivalry' && dist < 5.5) {
            threat = other;
            bestThreatDistSq = d2;
          }
        }
        return;
      }

      if (cfg.predators && cfg.predators.includes(other.species)) {
        const otherActive = other.state === AI_STATE.CHASING || other.state === AI_STATE.ATTACKING;
        const otherPassive = other.state === AI_STATE.RESTING || other.state === AI_STATE.EATING;
        const mult = otherActive
          ? (other.targetId === entity.id ? 1.45 : 1.3)
          : (otherPassive ? 0.6 : 1.0);
        if (dist <= baseDangerR * mult * fleeHysteresis) {
          threat = other;
          bestThreatDistSq = d2;
        }
        return;
      }
      if (cfg.fleeHumans && other.species === SPECIES.HUMAN) {
        if (entity.domesticatedCivId != null && other.civId === entity.domesticatedCivId) return;
        const otherActive = other.state === AI_STATE.CHASING || other.state === AI_STATE.ATTACKING;
        const r = (otherActive ? 6.8 : 3.8) * instinctScale * fleeHysteresis;
        if (dist <= r) {
          threat = other;
          bestThreatDistSq = d2;
        }
      }
    });

    // Species-aware offspring protection for adult non-human parents
    let protectingChild = false;
    if (entity.species !== SPECIES.HUMAN && !isChild) {
      const endangered = findThreatenedChild(entity, entityById);
      if (endangered) {
        protectingChild = true;
        if (!threat) {
          threat = endangered.threat;
          bestThreatDistSq = Math.pow(threat.x - entity.x, 2) + Math.pow(threat.y - entity.y, 2);
        }
      }
    }

    if (threat) {
      const dist = Math.sqrt(bestThreatDistSq);
      const isWarEnemy = Boolean(
        civ && threat.species === SPECIES.HUMAN && threat.civId != null && threat.civId !== civ.id
        && (isAtWar(sim.civManager.getRelation(civ.id, threat.civId)) || civ.campaign?.enemyId === threat.civId),
      );
      const distToHome = civ ? Math.hypot(entity.x - civ.centerX, entity.y - civ.centerY) : Infinity;

      let canFight = false;
      if (entity.species === SPECIES.HUMAN) {
        if (isWarEnemy) {
          canFight = isGuard || (entity.age >= 15 && entity.hp > entity.maxHp * 0.25 && (distToHome <= (civ.radius + 4) || dist <= 2.2));
          canFight = canFight && (dist <= 3.8 || isGuard || dist <= 6.5);
        } else if (threat.species === SPECIES.HUMAN) {
          canFight = (isGuard || (entity.age >= 15 && entity.hp > entity.maxHp * 0.45 && (entity.traits.strength >= 6 || (entity.skills && entity.skills.combat >= 2))))
            && (dist <= 3.8 || isGuard);
        } else {
          // Non-war beast threat: evaluate group combat power vs beast danger
          const groupPower = getHumanGroupPower(entity, spatialGrid);
          const tooDangerous = isDangerousAnimalForHuman(entity, threat, groupPower);
          if (isGuard && entity.hp > entity.maxHp * 0.3 && (!tooDangerous || dist <= 4.5)) {
            canFight = true;
          } else if (!isChild && !isElder && entity.hp > entity.maxHp * 0.45 && !tooDangerous
            && (dist <= 3.5 || (entity.skills && entity.skills.combat >= 2) || entity.traits.strength >= 6)) {
            canFight = true;
          }
        }
      } else if (cfg.retaliates && !isChild && protectingChild && entity.hp > entity.maxHp * 0.25 && dist <= 8.0) {
        canFight = true;
      } else if (cfg.retaliates && !isChild && entity.hp > entity.maxHp * 0.38 && entity.survivalInstinct < 75 && dist <= 2.4) {
        const myPower = getCombatPower(entity, cfg);
        const threatPower = getCombatPower(threat);
        canFight = threatPower <= myPower * 1.45;
      }

      if (canFight) {
        entity.combatMode = 'defense';
        entity.targetId = threat.id;
        entity.targetCarcassId = null;
        const stayAttacking = entity.state === AI_STATE.ATTACKING && dist <= atkRange * 1.3;
        if (dist <= atkRange || stayAttacking) {
          entity.state = AI_STATE.ATTACKING;
          entity.vx = 0;
          entity.vy = 0;
          if (entity.attackCooldown <= 0) {
            const milBonus = civ && civ.focus === 'military' ? 1.18 : 1;
            const defBonus = civ && sim.civManager.hasTradition(civ, 'vigilant_defense') ? 1.12 : 1;
            const hasTower = civ?.buildings?.some((b) => (
              b.type === 'tower' && isBuildingComplete(b)
              && Math.hypot(b.tx + 0.5 - entity.x, b.ty + 0.5 - entity.y) <= 5.0
            ));
            const towerBonus = hasTower ? 1.2 : 1;
            const cultureDmg = civ?.culture === 'martial_order' ? 1.12 : 1;
            const wonderDmg = (civ && hasCompletedWonder(civ) && civ.culture === 'martial_order') ? 1.18 : 1;
            const warDmgMult = isWarEnemy ? 1.25 : 1;
            const allyBonus = getAllyCombatBonus(entity, spatialGrid);
            threat.hp -= getEffectiveDamage(entity, cfg.attackDamage, false, allyBonus) * milBonus * defBonus * towerBonus * cultureDmg * wonderDmg * warDmgMult;
            entity.attackCooldown = isWarEnemy ? 0.7 : 0.85;
            awardSkill(entity, sim, 'combat', 0.05);
            if (threat.species === SPECIES.HUMAN && threat.civId != null && sim.civManager) {
              const targetCiv = sim.civManager.getCiv(threat.civId);
              if (targetCiv) {
                const atkName = civ ? civ.name : entity.name;
                sim.civManager.addMemory(targetCiv, 'attack', sim, `${targetCiv.name} bị tấn công bởi ${atkName}`);
              }
            }
            if (threat.hp <= 0) {
              threat.deathCause = isWarEnemy ? 'tử trận trong chiến tranh' : 'bị tấn công';
              threat.alive = false;
              awardSkill(entity, sim, 'combat', 0.09);
              if (civ && threat.species === SPECIES.HUMAN) civ.stats.skirmishes++;
              if (sim.familySystem) sim.familySystem.recordKill(entity, threat, sim.year, sim.day, sim);
              const tCfg = getSpeciesConfig(threat.species);
              if (threat.species !== SPECIES.HUMAN && tCfg.foodYield > 0) {
                sim.spawnCarcass(threat.x, threat.y, threat.species, Math.max(12, Math.round(tCfg.foodYield * 2.0)), entity.id);
              }
              entity.targetId = null;
              entity.combatMode = null;
              entity.state = AI_STATE.IDLE;
              entity.stateTimer = 1.0;
            }
          }
        } else {
          entity.state = AI_STATE.CHASING;
          moveEnt(threat.x, threat.y, cfg.speed, 1.08);
        }
        return;
      }

      entity.state = AI_STATE.FLEEING;
      entity.combatMode = null;
      entity.targetId = threat.id;
      entity.targetCarcassId = null;
      entity.fleeTimer = Math.max(entity.fleeTimer || 0, 1.4);
      // Non-retaliating parent coordinates nearby children to flee together
      if (entity.species !== SPECIES.HUMAN && !isChild && entity.childrenIds?.length > 0) {
        for (let i = 0; i < entity.childrenIds.length; i++) {
          const child = entityById.get(entity.childrenIds[i]);
          if (child && child.alive && isChildEntity(child) && Math.hypot(child.x - entity.x, child.y - entity.y) <= 6) {
            child.fleeTimer = Math.max(child.fleeTimer || 0, 1.8);
            child.targetId = threat.id;
            child.state = AI_STATE.FLEEING;
          }
        }
      }
      awardSkill(entity, sim, 'survival', 0.012 * dt);
      const fleePt = pickFleePoint(entity, threat, worldMap, cfg);
      if (fleePt) {
        moveEnt(fleePt.x, fleePt.y, cfg.speed, entity.energy > 12 ? 1.22 : 0.95);
      }
      return;
    }

    if (entity.state === AI_STATE.FLEEING && entity.fleeTimer > 0 && entity.targetId != null) {
      const prevThreat = entityById.get(entity.targetId);
      if (prevThreat && prevThreat.alive) {
        const fleePt = pickFleePoint(entity, prevThreat, worldMap, cfg);
        if (fleePt) {
          moveEnt(fleePt.x, fleePt.y, cfg.speed, entity.energy > 12 ? 1.18 : 0.95);
          return;
        }
      }
    }
    if (inDefenseCombat || entity.state === AI_STATE.FLEEING) {
      entity.state = AI_STATE.WANDER;
      entity.combatMode = null;
      entity.targetId = null;
      entity.fleeTimer = 0;
    }
  }

  // 3. Eating from carcass (meat recovery for predators & hunters)
  if (entity.state === AI_STATE.EATING && entity.targetCarcassId != null) {
    const carcass = sim.carcassById.get(entity.targetCarcassId);
    if (!carcass || carcass.meat <= 0.1) {
      entity.targetCarcassId = null;
      entity.state = entity.energy < 55 ? AI_STATE.RESTING : AI_STATE.IDLE;
      entity.stateTimer = 0.8;
      return;
    }
    const dist = Math.hypot(carcass.x - entity.x, carcass.y - entity.y);
    if (dist > 1.15) {
      const res = moveEnt(carcass.x, carcass.y, cfg.speed, 1.0);
      entity.stuckTimer = res === 'blocked' ? (entity.stuckTimer || 0) + dt : 0;
      if (entity.stuckTimer >= 1.0) {
        entity.stuckTimer = 0;
        entity.targetCarcassId = null;
        entity.state = AI_STATE.IDLE;
      }
      return;
    }
    entity.vx = 0;
    entity.vy = 0;
    entity.stuckTimer = 0;
    const rate = getEffectiveGatherRate(entity, cfg.eatPerSec);
    const taken = sim.consumeCarcass(carcass.id, rate * dt);
    if (taken > 0) {
      entity.hunger = Math.max(0, entity.hunger - taken * 2.2);
      entity.energy = Math.min(100, entity.energy + getEffectiveEnergyRecover(entity, cfg.energyRecover) * 0.75 * dt);
      if (entity.hp < entity.maxHp) {
        entity.hp = Math.min(entity.maxHp, entity.hp + 1.5 * dt);
      }
      if (entity.species === SPECIES.HUMAN) awardSkill(entity, sim, 'survival', 0.004 * dt);
    }
    if (entity.hunger <= 10 || carcass.meat <= 0.1) {
      if (entity.species === SPECIES.HUMAN && humanCiv && carcass.meat >= 4 && (entity.carryAmount || 0) === 0) {
        const harvest = Math.round(sim.consumeCarcass(carcass.id, Math.min(18, carcass.meat)));
        if (harvest > 0) {
          entity.carryType = 'food';
          entity.carryAmount = harvest;
          entity.targetCarcassId = null;
          entity.state = AI_STATE.DEPOSIT;
          return;
        }
      }
      entity.targetCarcassId = null;
      entity.state = entity.energy < 55 ? AI_STATE.RESTING : AI_STATE.IDLE;
      entity.stateTimer = 1.2;
    }
    return;
  }

  // 4. Hunting (predators/omnivores when hungry, or coordinated human hunting when food needed)
  const isAnimalPredator = entity.species !== SPECIES.HUMAN && cfg.prey && cfg.prey.length > 0;
  const activeHunt = (entity.state === AI_STATE.CHASING || entity.state === AI_STATE.ATTACKING) && entity.combatMode === 'hunt';
  const huntRange = isAnimalPredator
    ? vision
    : Math.min(14, vision + (entity.skills?.hunting || 0) * 0.6);

  if (activeHunt) {
    const prey = entity.targetId != null ? entityById.get(entity.targetId) : null;
    const maxChase = cfg.maxChaseTime || 13;
    const { sufficientFood } = getCivFoodSufficiency(humanCiv, sim);
    const humanHasEnough = entity.species === SPECIES.HUMAN && humanCiv
      && (humanCiv.resources.food || 0) >= sufficientFood * 1.15 && entity.hunger < 45;

    let abortReason = null;
    if (!prey || !prey.alive) abortReason = 'lost';
    else if (entity.chaseTimer >= maxChase) abortReason = 'timeout';
    else if (entity.energy <= 14) abortReason = 'tired';
    else if (entity.hp < entity.maxHp * (entity.species === SPECIES.HUMAN ? 0.35 : 0.22)) abortReason = 'injured';
    else if (humanHasEnough) abortReason = 'satiated';
    else {
      const distCheck = Math.hypot(prey.x - entity.x, prey.y - entity.y);
      if (distCheck > huntRange * 1.45) abortReason = 'far';
      else if (entity.species === SPECIES.HUMAN && isDangerousAnimalForHuman(entity, prey, getHumanGroupPower(entity, spatialGrid))) {
        abortReason = 'danger';
      }
    }

    if (abortReason) {
      entity.targetId = null;
      entity.combatMode = null;
      entity.chaseTimer = 0;
      entity.stuckTimer = 0;
      entity.huntCooldown = abortReason === 'timeout' || abortReason === 'far' || abortReason === 'danger' ? 3.5 : 2.5;
      entity.state = abortReason === 'tired' ? AI_STATE.RESTING : AI_STATE.IDLE;
      entity.stateTimer = 0.8;
    } else {
      entity.chaseTimer = (entity.chaseTimer || 0) + dt;
      const dist = Math.hypot(prey.x - entity.x, prey.y - entity.y);
      const stayAttacking = entity.state === AI_STATE.ATTACKING && dist <= atkRange * 1.3;

      if (dist <= atkRange || stayAttacking) {
        entity.state = AI_STATE.ATTACKING;
        entity.vx = 0;
        entity.vy = 0;
        entity.stuckTimer = 0;
        if (entity.attackCooldown <= 0) {
          const allyBonus = entity.species === SPECIES.HUMAN ? getAllyCombatBonus(entity, spatialGrid) : 1;
          const dmg = getEffectiveDamage(entity, cfg.attackDamage, true, allyBonus);
          prey.hp -= dmg;
          entity.attackCooldown = 0.85;
          if (entity.species === SPECIES.HUMAN) awardSkill(entity, sim, 'hunting', 0.05);
          if (prey.species === SPECIES.HUMAN && prey.civId != null && sim.civManager) {
            const targetCiv = sim.civManager.getCiv(prey.civId);
            if (targetCiv) {
              sim.civManager.addMemory(targetCiv, 'attack', sim, `${targetCiv.name} bị thú dữ tấn công`);
            }
          }
          if (prey.hp > 0) {
            prey.fleeTimer = Math.max(prey.fleeTimer || 0, 2.0);
          } else {
            const pCfg = getSpeciesConfig(prey.species);
            prey.alive = false;
            entity.targetId = null;
            entity.combatMode = null;
            entity.chaseTimer = 0;
            entity.stuckTimer = 0;
            if (entity.species === SPECIES.HUMAN) {
              prey.deathCause = 'bị săn bắt';
              awardSkill(entity, sim, 'hunting', 0.09);
              if (sim.familySystem) sim.familySystem.recordKill(entity, prey, sim.year, sim.day, sim);
              const huntBonus = 1 + (entity.skills?.hunting || 0) * 0.1;
              const meatYield = Math.max(8, Math.round((pCfg.foodYield || 16) * huntBonus));
              if (!humanCiv || entity.hunger >= 45) {
                const carcass = sim.spawnCarcass(prey.x, prey.y, prey.species, Math.round(meatYield * 1.6), entity.id);
                if (carcass) {
                  entity.targetCarcassId = carcass.id;
                  entity.state = AI_STATE.EATING;
                  return;
                }
              }
              if (humanCiv) {
                entity.carryType = 'food';
                entity.carryAmount = meatYield;
                entity.state = AI_STATE.DEPOSIT;
              } else {
                entity.hunger = Math.max(0, entity.hunger - Math.max(45, meatYield * 2.5));
                entity.state = AI_STATE.IDLE;
                entity.stateTimer = 1.5;
              }
            } else {
              prey.deathCause = prey.species === SPECIES.HUMAN ? 'bị tấn công' : 'bị săn mồi';
              const meat = Math.max(12, Math.round((pCfg.foodYield || 16) * 2.4));
              const carcass = sim.spawnCarcass(prey.x, prey.y, prey.species, meat, entity.id);
              if (carcass) {
                entity.targetCarcassId = carcass.id;
                entity.state = AI_STATE.EATING;
              } else {
                entity.hunger = Math.max(0, entity.hunger - Math.max(45, meat));
                entity.state = AI_STATE.IDLE;
                entity.stateTimer = 1.5;
              }
            }
          }
        }
      } else {
        entity.state = AI_STATE.CHASING;
        let destX = prey.x;
        let destY = prey.y;
        // Coordinated pack/group hunting: lead-intercept or flank for humans and wolves
        if ((entity.species === SPECIES.HUMAN || entity.species === SPECIES.WOLF) && dist > 1.8) {
          const allyCount = countHuntersTargeting(spatialGrid, entity, prey.id, 12);
          if (allyCount >= 1) {
            const roleMod = entity.id % 3;
            let candX = destX;
            let candY = destY;
            if (roleMod === 1) {
              candX = prey.x + (prey.vx || 0) * 0.45;
              candY = prey.y + (prey.vy || 0) * 0.45;
            } else if (roleMod === 2) {
              const dx = prey.x - entity.x;
              const dy = prey.y - entity.y;
              const len = Math.hypot(dx, dy) || 1;
              const side = (entity.id & 1) === 0 ? 1 : -1;
              candX = prey.x + (-dy / len) * 1.4 * side;
              candY = prey.y + (dx / len) * 1.4 * side;
            }
            if (canEntityTraverse(cfg, worldMap, Math.floor(candX), Math.floor(candY), allowBoat)) {
              destX = candX;
              destY = candY;
            }
          }
        }
        const moveRes = moveEnt(destX, destY, cfg.speed, 1.15);
        entity.stuckTimer = moveRes === 'blocked' ? (entity.stuckTimer || 0) + dt : 0;
        if (entity.stuckTimer >= 1.2) {
          entity.targetId = null;
          entity.combatMode = null;
          entity.chaseTimer = 0;
          entity.stuckTimer = 0;
          entity.huntCooldown = 3.0;
          entity.state = AI_STATE.IDLE;
          entity.stateTimer = 0.8;
        }
      }
      return;
    }
  }

  // Acquire new prey or actively search for prey
  if (isAnimalPredator && !isChild && (entity.huntCooldown || 0) <= 0
    && entity.hunger >= (cfg.huntHungerThreshold || 42) && entity.energy > 22 && entity.hp >= entity.maxHp * 0.3) {
    if (scanDue) {
      const carcass = sim.findNearestCarcass(entity.x, entity.y, vision * 0.9);
      if (carcass) {
        entity.targetCarcassId = carcass.id;
        entity.state = AI_STATE.EATING;
        entity.targetId = null;
        entity.combatMode = null;
        return;
      }

      let bestPrey = null;
      // Wolf pack hunting: join another nearby wolf's active hunt before picking solo prey
      if (entity.species === SPECIES.WOLF) {
        spatialGrid.forEachInRadius(entity.x, entity.y, 14, (ally) => {
          if (!ally.alive || ally.id === entity.id || ally.species !== SPECIES.WOLF) return;
          if (ally.combatMode !== 'hunt' || ally.targetId == null) return;
          if (ally.state !== AI_STATE.CHASING && ally.state !== AI_STATE.ATTACKING) return;
          const cand = entityById.get(ally.targetId);
          if (!cand || !cand.alive) return;
          if (!cfg.prey.includes(cand.species) && !(entity.hunger >= 78 && cand.species === SPECIES.HUMAN)) return;
          if (!canEntityTraverse(cfg, worldMap, Math.floor(cand.x), Math.floor(cand.y), false)) return;
          if (countHuntersTargeting(spatialGrid, entity, cand.id, 12) >= 3) return;
          bestPrey = cand;
          return false;
        });
      }
      if (!bestPrey) {
        let bestScore = Infinity;
        spatialGrid.forEachInRadius(entity.x, entity.y, huntRange, (other, d2) => {
          if (!other.alive || other.id === entity.id) return;
          const isValid = cfg.prey.includes(other.species)
            || (cfg.role === 'predator' && entity.hunger >= 78 && other.species === SPECIES.HUMAN);
          if (!isValid) return;
          if (!canEntityTraverse(cfg, worldMap, Math.floor(other.x), Math.floor(other.y), false)) return;
          if (countHuntersTargeting(spatialGrid, entity, other.id, 10) >= 3) return;
          if (d2 < bestScore) {
            bestScore = d2;
            bestPrey = other;
          }
        });
      }

      if (bestPrey) {
        entity.state = AI_STATE.CHASING;
        entity.combatMode = 'hunt';
        entity.targetId = bestPrey.id;
        entity.chaseTimer = 0;
        entity.stuckTimer = 0;
        moveEnt(bestPrey.x, bestPrey.y, cfg.speed, 1.15);
        return;
      }
    }

    if (cfg.diet === 'meat') {
      if (entity.state !== AI_STATE.SEARCHING || entity.stateTimer <= 0) {
        const pt = entity.hunger >= 68
          ? (pickMigrationTarget(entity, worldMap, rng, cfg, sim.season) || pickWanderTarget(entity, worldMap, rng, 12, cfg, sim))
          : pickWanderTarget(entity, worldMap, rng, 10, cfg, sim);
        if (pt) {
          entity.state = AI_STATE.SEARCHING;
          entity.targetX = pt.x;
          entity.targetY = pt.y;
          entity.stateTimer = 4.5 + rng() * 2.5;
        }
      }
      if (entity.state === AI_STATE.SEARCHING) {
        entity.stateTimer -= dt;
        const res = moveEnt(entity.targetX, entity.targetY, cfg.speed, 0.95);
        if (res !== 'moving' || entity.stateTimer <= 0) {
          entity.stateTimer = 0;
        }
        return;
      }
    }
  } else if (entity.species === SPECIES.HUMAN && (entity.huntCooldown || 0) <= 0 && doesHumanNeedToHunt(entity, humanCiv, sim)) {
    if (scanDue) {
      const groupPower = getHumanGroupPower(entity, spatialGrid);
      const conservation = humanCiv && sim.civManager.hasTradition(humanCiv, 'conservation');
      const { civFoodScarce } = getCivFoodSufficiency(humanCiv, sim);
      const isValidHumanPrey = (other) => {
        if (!other || !other.alive || other.id === entity.id) return false;
        if (!isHuntablePrey(other.species)) return false;
        const oCfg = getSpeciesConfig(other.species);
        if (oCfg.locomotion === 'air' || oCfg.locomotion === 'water') return false;
        if (humanCiv && other.domesticatedCivId === humanCiv.id) {
          if (!civFoodScarce) return false;
          let ownedCount = 0;
          for (const ent of sim.entities) {
            if (ent.alive && ent.species === other.species && ent.domesticatedCivId === humanCiv.id) ownedCount++;
          }
          if (ownedCount <= 2) return false;
        }
        if (conservation && oCfg.role !== 'predator' && (sim.counts[other.species] || 0) <= 4) return false;
        if (isDangerousAnimalForHuman(entity, other, groupPower)) return false;
        return true;
      };

      // First join an allied hunter's active chase (coordination)
      let chosenPrey = null;
      spatialGrid.forEachInRadius(entity.x, entity.y, 10, (ally) => {
        if (!ally.alive || ally.id === entity.id || ally.species !== SPECIES.HUMAN) return;
        if (humanCiv && ally.civId !== humanCiv.id) return;
        if (ally.combatMode !== 'hunt' || ally.targetId == null) return;
        if (ally.state !== AI_STATE.CHASING && ally.state !== AI_STATE.ATTACKING) return;
        const cand = entityById.get(ally.targetId);
        if (!isValidHumanPrey(cand)) return;
        if (countHuntersTargeting(spatialGrid, entity, cand.id, 12) >= 3) return;
        chosenPrey = cand;
        return false;
      });

      if (!chosenPrey) {
        let bestScore = -Infinity;
        spatialGrid.forEachInRadius(entity.x, entity.y, huntRange, (other, d2) => {
          if (!isValidHumanPrey(other)) return;
          if (countHuntersTargeting(spatialGrid, entity, other.id, 12) >= 3) return;
          const oCfg = getSpeciesConfig(other.species);
          const dist = Math.sqrt(d2);
          const score = (oCfg.foodYield || 10) - dist * 1.4 - (oCfg.attackDamage > 0 ? 12 : 0);
          if (score > bestScore) {
            bestScore = score;
            chosenPrey = other;
          }
        });
      }

      if (chosenPrey) {
        entity.state = AI_STATE.CHASING;
        entity.combatMode = 'hunt';
        entity.targetId = chosenPrey.id;
        entity.chaseTimer = 0;
        entity.stuckTimer = 0;
        moveEnt(chosenPrey.x, chosenPrey.y, cfg.speed, 1.15);
        return;
      }
    }

    if (entity.job === 'hunter' && humanCiv) {
      if (entity.state !== AI_STATE.SEARCHING || entity.stateTimer <= 0) {
        const ang = rng() * Math.PI * 2;
        const r = Math.max(4, humanCiv.radius + 3 + rng() * 5);
        const ptx = Math.floor(humanCiv.centerX + Math.cos(ang) * r);
        const pty = Math.floor(humanCiv.centerY + Math.sin(ang) * r);
        if (canEntityTraverse(cfg, worldMap, ptx, pty, false)) {
          entity.state = AI_STATE.SEARCHING;
          entity.targetX = ptx + 0.5;
          entity.targetY = pty + 0.5;
          entity.stateTimer = 4.5 + rng() * 2.0;
        }
      }
      if (entity.state === AI_STATE.SEARCHING) {
        entity.stateTimer -= dt;
        const res = moveEnt(entity.targetX, entity.targetY, cfg.speed, 0.95);
        if (res !== 'moving' || entity.stateTimer <= 0) {
          entity.stateTimer = 0;
        }
        return;
      }
    }
  } else if (entity.species === SPECIES.HUMAN && entity.job === 'hunter' && entity.state === AI_STATE.SEARCHING) {
    // Stop patrol searching immediately once food is sufficient or hunter is on cooldown
    entity.state = AI_STATE.IDLE;
    entity.stateTimer = 0.6;
  }

  // 5. Rest when tired
  const restThreshold = Math.min(42, 22 + (isElder ? 10 : 0) + (entity.hp < entity.maxHp * 0.5 ? 10 : 0));
  const starvingInterrupt = entity.hunger >= 85 && entity.energy >= 28;
  if (!starvingInterrupt && (entity.energy <= restThreshold || entity.state === AI_STATE.RESTING)) {
    entity.state = AI_STATE.RESTING;
    entity.vx = 0;
    entity.vy = 0;
    const tavernBonus = humanCiv && sim.civManager?.hasBuilding(humanCiv, 'tavern') ? 1.25 : 1;
    entity.energy = Math.min(100, entity.energy + getEffectiveEnergyRecover(entity, cfg.energyRecover) * tavernBonus * dt);
    if (entity.hunger < 60 && entity.hp < entity.maxHp) {
      entity.hp = Math.min(entity.maxHp, entity.hp + 1.4 * dt);
    }
    awardSkill(entity, sim, 'survival', 0.003 * dt);
    if (entity.energy >= (isElder ? 90 : 85)) {
      entity.state = AI_STATE.IDLE;
      entity.stateTimer = 0.6;
    }
    return;
  }

  // 6. Seek food, eat, or migrate when habitat food is depleted
  if (cfg.diet === 'water') {
    if (canTraverseTile(cfg, curTile)) {
      entity.hunger = Math.max(8, entity.hunger - 4.5 * dt);
    }
  } else if ((cfg.diet === 'plants' || cfg.diet === 'omni') && (!entity.tradeMission || entity.hunger >= 80) && (entity.hunger >= 45 || (entity.state === AI_STATE.SEARCHING && entity.hunger >= 30) || entity.state === AI_STATE.EATING || entity.state === AI_STATE.MIGRATE)) {
    if (humanCiv && humanCiv.resources.food >= 8 && (entity.state !== AI_STATE.EATING || worldMap.getFood(curTx, curTy) < 4)) {
      const distHome = Math.hypot(humanCiv.centerX - entity.x, humanCiv.centerY - entity.y);
      if (distHome <= 1.6) {
        const ration = Math.min(humanCiv.resources.food, 8);
        humanCiv.resources.food -= ration;
        entity.hunger = Math.max(0, entity.hunger - ration * 5.5);
        entity.state = AI_STATE.IDLE;
        entity.stateTimer = 0.8;
        entity.vx = 0;
        entity.vy = 0;
      } else {
        entity.state = AI_STATE.SEARCHING;
        moveEnt(humanCiv.centerX, humanCiv.centerY, cfg.speed, 1);
      }
      return;
    }

    if (entity.state === AI_STATE.MIGRATE) {
      entity.stateTimer -= dt;
      const moveRes = moveEnt(entity.targetX, entity.targetY, cfg.speed, 1.05);
      if (moveRes !== 'moving' || entity.stateTimer <= 0) {
        entity.state = worldMap.getFood(Math.floor(entity.x), Math.floor(entity.y)) >= 8 ? AI_STATE.EATING : AI_STATE.IDLE;
        entity.stateTimer = 0.8;
      }
      return;
    }

    if (entity.state === AI_STATE.EATING) {
      entity.vx = 0;
      entity.vy = 0;
      const rate = getEffectiveGatherRate(entity, cfg.eatPerSec);
      const eaten = worldMap.consumeFood(curTx, curTy, rate * dt);
      if (eaten > 0) {
        entity.hunger = Math.max(0, entity.hunger - eaten * 1.6);
        entity.energy = Math.min(100, entity.energy + getEffectiveEnergyRecover(entity, cfg.energyRecover) * 0.25 * dt);
        awardSkill(entity, sim, 'gathering', 0.004 * dt);
        if (curTile === TERRAIN.GRASS && entity.skills) {
          awardSkill(entity, sim, 'farming', 0.004 * dt);
          if (entity.skills.farming >= 1) {
            worldMap.addFood(curTx, curTy, entity.skills.farming * 0.35 * dt);
          }
        }
      }
      if (entity.hunger <= 12) {
        entity.state = AI_STATE.IDLE;
        entity.stateTimer = 0.8;
      } else if (eaten <= 0.01) {
        entity.state = AI_STATE.SEARCHING;
        entity.targetX = entity.x;
        entity.targetY = entity.y;
      }
      return;
    }

    const needTarget = (entity.state === AI_STATE.SEARCHING && worldMap.getFood(Math.floor(entity.targetX), Math.floor(entity.targetY)) < 6)
      || (entity.state !== AI_STATE.SEARCHING && (scanDue || entity.state === AI_STATE.EATING || entity.state === AI_STATE.IDLE));
    if (needTarget) {
      const searchR = 14 + Math.floor(entity.skills?.gathering || 0);
      const foodTile = worldMap.findNearestFood(curTx, curTy, searchR, 12);
      if (foodTile) {
        entity.state = AI_STATE.SEARCHING;
        entity.targetX = foodTile.tx + 0.5;
        entity.targetY = foodTile.ty + 0.5;
      } else if (entity.species !== SPECIES.HUMAN) {
        const migPt = pickMigrationTarget(entity, worldMap, rng, cfg, sim.season);
        if (migPt) {
          entity.state = AI_STATE.MIGRATE;
          entity.targetX = migPt.x;
          entity.targetY = migPt.y;
          entity.stateTimer = 8.0;
          return;
        }
        entity.state = AI_STATE.WANDER;
      } else {
        entity.state = AI_STATE.WANDER;
      }
    }

    if (entity.state === AI_STATE.SEARCHING) {
      const moveRes = moveEnt(entity.targetX, entity.targetY, cfg.speed, 1);
      if (moveRes === 'arrived') {
        entity.state = AI_STATE.EATING;
      } else if (moveRes === 'blocked') {
        const pt = pickWanderTarget(entity, worldMap, rng, 5, cfg, sim);
        entity.state = AI_STATE.WANDER;
        if (pt) {
          entity.targetX = pt.x;
          entity.targetY = pt.y;
        }
        entity.stateTimer = 1.5;
      }
      return;
    }
  }

  // 6. Reproduction (human instant birth; animals start gestation)
  if (canReproduce(entity, sim, cfg) && (scanDue || entity.state === 'seek_mate')) {
    let mate = null;
    if (entity.partnerId != null) {
      const partner = entityById.get(entity.partnerId);
      if (partner && canReproduce(partner, sim, cfg) && Math.hypot(partner.x - entity.x, partner.y - entity.y) <= 10) {
        mate = partner;
      }
    }
    if (!mate) {
      mate = spatialGrid.findNearest(entity.x, entity.y, 8, (other) => (
        other.id !== entity.id
        && other.species === entity.species
        && other.gender !== entity.gender
        && canReproduce(other, sim, cfg)
        && !areCloseRelatives(entity, other)
      ));
    }

    if (mate) {
      entity.state = 'seek_mate';
      entity.targetId = mate.id;
      const dist = Math.hypot(mate.x - entity.x, mate.y - entity.y);
      if (dist <= 1.35) {
        if (entity.species === SPECIES.HUMAN) {
          sim.spawnOffspring(entity, mate);
        } else {
          const mother = entity.gender === 'F' ? entity : mate;
          const father = mother === entity ? mate : entity;
          sim.startPregnancy(mother, father);
        }
        entity.state = 'idle';
        entity.stateTimer = 1.2;
        entity.vx = 0;
        entity.vy = 0;
      } else {
        moveEnt(mate.x, mate.y, cfg.speed, 0.9);
      }
      return;
    }
  }
  if (entity.state === 'seek_mate') {
    entity.state = 'idle';
    entity.targetId = null;
  }

  // 6.5. Civilization work, merchant caravans & resource deposit
  if (humanCiv && (entity.job || entity.tradeMission) && entity.age >= 14) {
    const getTradeHub = (civ, partnerCiv = null) => {
      const dock = civ.buildings?.find((b) => b.type === 'dock' && isBuildingComplete(b));
      const partnerDock = partnerCiv?.buildings?.find((b) => b.type === 'dock' && isBuildingComplete(b));
      if (dock && (partnerDock || entity.tradeMission?.seaRoute)) {
        return { x: dock.tx + 0.5, y: dock.ty + 0.5 };
      }
      const hub = civ.buildings?.find((b) => b.type === 'market' && isBuildingComplete(b))
        || civ.buildings?.find((b) => b.type === 'hall');
      return hub ? { x: hub.tx + 0.5, y: hub.ty + 0.5 } : { x: civ.centerX, y: civ.centerY };
    };

    if (entity.job === 'merchant' || entity.tradeMission) {
      if (entity.job !== 'merchant' && entity.tradeMission) {
        if (entity.tradeMission.phase === 'pickup') {
          entity.tradeMission = null;
          entity.state = 'idle';
        } else {
          entity.tradeMission.phase = 'inbound';
          entity.tradeMission.timer = Math.min(entity.tradeMission.timer, 26);
        }
      }

      if (entity.job === 'merchant' && !entity.tradeMission && entity.carryAmount === 0) {
        entity.tradeMission = sim.civManager.planTradeMission(humanCiv, entity, sim);
      }

      if (entity.tradeMission) {
        const m = entity.tradeMission;
        entity.state = 'trade';
        m.timer -= dt;
        const targetCiv = sim.civManager.getCiv(m.targetCivId);
        const homeHub = getTradeHub(humanCiv, targetCiv);
        if (m.phase === 'outbound' || m.phase === 'inbound') {
          awardSkill(entity, sim, 'trading', 0.004 * dt);
        }

        if (m.phase === 'pickup') {
          entity.targetX = homeHub.x;
          entity.targetY = homeHub.y;
          const moveRes = moveEnt(homeHub.x, homeHub.y, cfg.speed, 1);
          if (moveRes === 'arrived' || Math.hypot(homeHub.x - entity.x, homeHub.y - entity.y) <= 1.2) {
            if (!sim.civManager.loadOutboundTrade(entity, humanCiv)) {
              entity.state = 'idle';
              entity.stateTimer = 0.6;
            }
          } else if (moveRes === 'blocked') {
            entity.tradeMission = null;
            entity.state = 'idle';
            entity.stateTimer = 0.8;
          }
          return;
        }

        if (m.phase === 'outbound') {
          const invalidTarget = !targetCiv || !targetCiv.active || isHostileRelation(sim.civManager.getRelation(humanCiv.id, targetCiv.id));
          if (invalidTarget || m.timer <= 0) {
            m.phase = 'inbound';
            m.passedWaypoint = false;
            m.timer = m.seaRoute ? 48 : 26;
          } else {
            const targetHub = getTradeHub(targetCiv, humanCiv);
            const sailToWp = m.seaRoute && m.seaWaypoint && !m.passedWaypoint;
            const destX = sailToWp ? m.seaWaypoint.x : targetHub.x;
            const destY = sailToWp ? m.seaWaypoint.y : targetHub.y;
            entity.targetX = destX;
            entity.targetY = destY;
            const moveRes = moveEnt(destX, destY, cfg.speed, entity.inBoat ? 1.12 : 1.05, canBoardBoat(entity, sim));
            const dist = Math.hypot(destX - entity.x, destY - entity.y);
            if (sailToWp && (dist <= 2.0 || moveRes === 'blocked')) {
              m.passedWaypoint = true;
            } else if (!sailToWp && dist <= 1.5) {
              sim.civManager.executeMerchantExchange(entity, humanCiv, targetCiv, sim);
            } else if (moveRes === 'blocked') {
              m.phase = 'inbound';
              m.passedWaypoint = false;
              m.timer = m.seaRoute ? 48 : 26;
            }
            return;
          }
        }

        if (m.phase === 'inbound') {
          const sailToWp = m.seaRoute && m.seaWaypoint && !m.passedWaypoint;
          const destX = sailToWp ? m.seaWaypoint.x : homeHub.x;
          const destY = sailToWp ? m.seaWaypoint.y : homeHub.y;
          entity.targetX = destX;
          entity.targetY = destY;
          const moveRes = moveEnt(destX, destY, cfg.speed, entity.inBoat ? 1.12 : 1.05, canBoardBoat(entity, sim));
          const dist = Math.hypot(destX - entity.x, destY - entity.y);
          if (sailToWp && (dist <= 2.0 || moveRes === 'blocked')) {
            m.passedWaypoint = true;
            return;
          }
          if ((!sailToWp && dist <= 1.5) || m.timer <= 0 || moveRes === 'blocked') {
            sim.civManager.completeMerchantReturn(entity, humanCiv, sim);
            equipBestToolFromStock(entity, humanCiv);
            entity.state = 'idle';
            entity.stateTimer = 0.8;
          }
          return;
        }
      }
    }

    if (entity.carryAmount > 0 && !(entity.state === 'wander' && entity.stateTimer > 0)) {
      entity.state = 'deposit';
      const moveRes = moveEnt(humanCiv.centerX, humanCiv.centerY, cfg.speed * 0.9, 1);
      if (moveRes === 'arrived' || Math.hypot(humanCiv.centerX - entity.x, humanCiv.centerY - entity.y) <= 1.4) {
        let bonus = 1;
        const isMineralCarry = MINERAL_KEYS.includes(entity.carryType);
        if (entity.carryType === 'food' && humanCiv.focus === 'agriculture') bonus = 1.2;
        if ((entity.carryType === 'wood' || isMineralCarry) && humanCiv.focus === 'industry') bonus = 1.25;
        let deposited = Math.round(entity.carryAmount * bonus);
        if ((entity.carryType === 'copper' || entity.carryType === 'iron' || entity.carryType === 'gold') && (humanCiv.resources.coal || 0) >= 1) {
          humanCiv.resources.coal -= 1;
          deposited += 1;
        }
        humanCiv.resources[entity.carryType] = (humanCiv.resources[entity.carryType] || 0) + deposited;
        entity.carryType = null;
        entity.carryAmount = 0;
        equipBestToolFromStock(entity, humanCiv);
        entity.state = 'idle';
        entity.stateTimer = 0.6;
      } else if (moveRes === 'blocked') {
        const pt = pickWanderTarget(entity, worldMap, rng, 5, cfg, sim);
        entity.state = 'wander';
        if (pt) {
          entity.targetX = pt.x;
          entity.targetY = pt.y;
        }
        entity.stateTimer = 1.5;
      }
      return;
    }

    if (Math.hypot(humanCiv.centerX - entity.x, humanCiv.centerY - entity.y) <= 2.2) {
      equipBestToolFromStock(entity, humanCiv);
    }

    if (entity.job === 'healer') {
      const patient = spatialGrid.findNearest(entity.x, entity.y, humanCiv.radius + 8, (o) => (
        o.alive && o.civId === humanCiv.id && o.species === SPECIES.HUMAN
        && (o.infected || o.hp < o.maxHp * 0.75)
      ));
      if (patient) {
        entity.state = 'heal';
        entity.targetId = patient.id;
        entity.targetX = patient.x;
        entity.targetY = patient.y;
        const dist = Math.hypot(patient.x - entity.x, patient.y - entity.y);
        if (dist > 1.4) {
          moveEnt(patient.x, patient.y, cfg.speed * 1.05, 1);
        } else {
          entity.vx = 0;
          entity.vy = 0;
          entity.stateTimer -= dt;
          if (entity.stateTimer <= 0) {
            let healPower = 28 + (entity.skills?.survival || 0) * 3;
            if ((humanCiv.resources.crystal || 0) >= 1 && patient.infected) {
              humanCiv.resources.crystal -= 1;
              healPower += 22;
            } else if ((humanCiv.resources.food || 0) >= 1) {
              humanCiv.resources.food -= 1;
            }
            if (patient.infected) {
              patient.infected = false;
              patient.diseaseTimer = 0;
              patient.immunityTimer = Math.max(patient.immunityTimer || 0, 70);
            }
            patient.hp = Math.min(patient.maxHp, patient.hp + healPower);
            awardSkill(entity, sim, 'survival', 0.09);
            entity.stateTimer = 1.4;
          }
        }
        return;
      }
      if (entity.state === 'heal') {
        entity.state = 'idle';
        entity.targetId = null;
      }
    }

    if (entity.job === 'fisher') {
      const hasDock = sim.civManager.hasBuilding(humanCiv, 'dock');
      if (hasDock) {
        const fish = spatialGrid.findNearest(entity.x, entity.y, humanCiv.radius + 14, (o) => (
          o.alive && o.species === SPECIES.FISH
        ));
        const waterSpot = fish
          ? { tx: Math.floor(fish.x), ty: Math.floor(fish.y) }
          : findTileAround(worldMap, Math.floor(humanCiv.centerX), Math.floor(humanCiv.centerY), humanCiv.radius + 10, (x, y, t) => (
            t === TERRAIN.SHALLOW_WATER || t === TERRAIN.DEEP_WATER
          ));
        if (waterSpot) {
          entity.state = 'work';
          entity.workJob = 'fisher';
          entity.targetX = fish ? fish.x : waterSpot.tx + 0.5;
          entity.targetY = fish ? fish.y : waterSpot.ty + 0.5;
          const dist = Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y);
          if (dist > 1.2) {
            moveEnt(entity.targetX, entity.targetY, cfg.speed, 1, true);
          } else {
            entity.vx = 0;
            entity.vy = 0;
            entity.stateTimer -= dt;
            if (entity.stateTimer <= 0) {
              let yieldAmt = 7 + Math.floor((entity.skills?.gathering || 0) * 0.8);
              if (fish && fish.alive && (sim.counts[SPECIES.FISH] || 0) > 4) {
                fish.deathCause = 'bị đánh bắt';
                fish.alive = false;
                yieldAmt = Math.max(yieldAmt, getSpeciesConfig(SPECIES.FISH).foodYield);
              }
              awardSkill(entity, sim, 'gathering', 0.05);
              awardSkill(entity, sim, 'survival', 0.025);
              entity.carryType = 'food';
              entity.carryAmount = yieldAmt;
              entity.stateTimer = 3.4;
            }
          }
          return;
        }
      }
    }

    if (entity.job === 'builder') {
      const site = humanCiv.buildings.find((b) => b.id === entity.buildTargetId && !isBuildingComplete(b))
        || humanCiv.buildings.find((b) => !isBuildingComplete(b));
      if (site) {
        entity.buildTargetId = site.id;
        entity.state = 'build';
        entity.targetX = site.tx + 0.5;
        entity.targetY = site.ty + 0.5;
        const dist = Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y);
        const reach = (site.type === 'bridge' || site.type === 'dock' || site.type === 'stilt_house') ? 1.45 : 0.45;
        if (dist > reach) {
          moveEnt(entity.targetX, entity.targetY, cfg.speed * 0.9, 1);
        } else {
          entity.vx = 0;
          entity.vy = 0;
          entity.stateTimer -= dt;
          awardSkill(entity, sim, 'building', 0.004 * dt);
          if (entity.stateTimer <= 0) {
            site.progress = (site.progress || 0) + getEffectiveBuildWork(entity, humanCiv);
            awardSkill(entity, sim, 'building', 0.055);
            entity.stateTimer = 2.2;
            const req = site.workRequired || 40;
            if (site.progress >= req) {
              const wasUpgrade = Boolean(site.targetLevel);
              site.progress = req;
              site.built = true;
              if (site.targetLevel) {
                site.level = site.targetLevel;
                delete site.targetLevel;
              }
              awardSkill(entity, sim, 'building', 0.09);
              if (site.type === 'house' || site.type === 'stilt_house') {
                const doneHouses = humanCiv.buildings.filter((b) => (b.type === 'house' || b.type === 'stilt_house') && isBuildingComplete(b)).length;
                humanCiv.radius = Math.min(24, Math.max(5, 4 + Math.floor(humanCiv.memberIds.length / 5) + Math.floor(doneHouses * 0.45)));
                if (wasUpgrade && sim.familySystem) {
                  const hName = site.level >= 3 ? 'Nhà đá gỗ' : 'Nhà gỗ';
                  sim.familySystem.recordDeed(entity, sim.year, sim.day, `Nâng cấp ${hName} cho ${humanCiv.name}`);
                } else if (site.type === 'stilt_house' && sim.familySystem) {
                  sim.familySystem.recordDeed(entity, sim.year, sim.day, `Dựng xong Nhà sàn cho ${humanCiv.name}`);
                }
              } else if (site.type === 'bridge') {
                worldMap.setBridge(site.tx, site.ty, 1);
                if (sim.familySystem) {
                  sim.familySystem.recordDeed(entity, sim.year, sim.day, `Dựng xong Cầu gỗ cho ${humanCiv.name}`);
                }
              } else if (site.type === 'wonder') {
                humanCiv.radius = Math.min(22, humanCiv.radius + 2);
                const wName = site.wonderName || 'Kỳ quan';
                if (sim.eventHistory) {
                  sim.eventHistory.record({
                    year: sim.year,
                    day: sim.day,
                    scope: 'world',
                    category: 'wonder_built',
                    text: `${humanCiv.name} hoàn thành Kỳ quan "${wName}"!`,
                    civId: humanCiv.id,
                  });
                }
                if (sim.familySystem) {
                  sim.familySystem.recordDeed(entity, sim.year, sim.day, `Hoàn thành Kỳ quan ${wName} cho ${humanCiv.name}`);
                }
                sim.powerSystem?.showToast(`★ ${humanCiv.name} đã hoàn thành Kỳ quan: ${wName}!`, 4.5);
              } else if (site.type !== 'farm' && sim.familySystem) {
                const bNames = { workshop: 'Xưởng chế tác', market: 'Chợ giao thương', tower: 'Tháp canh', granary: 'Kho lương', dock: 'Bến cảng', clinic: 'Trạm y tế', campfire: 'Lửa trại', windmill: 'Cối xay gió', well: 'Giếng nước làng', tavern: 'Quán trọ', pasture: 'Chuồng trại' };
                sim.familySystem.recordDeed(entity, sim.year, sim.day, `Dựng xong ${bNames[site.type] || site.type} cho ${humanCiv.name}`);
              }
              entity.buildTargetId = null;
              entity.state = 'idle';
              entity.stateTimer = 0.5;
            }
          }
        }
        return;
      }
      entity.buildTargetId = null;
      if (entity.state === 'build') entity.state = 'idle';
    }

    if (entity.job === 'crafter' && canAffordAnyTool(humanCiv)) {
      const workshop = humanCiv.buildings.find((b) => b.type === 'workshop' && isBuildingComplete(b));
      const forge = workshop || humanCiv.buildings.find((b) => b.type === 'hall');
      if (forge) {
        entity.state = 'craft';
        entity.targetX = forge.tx + 0.5;
        entity.targetY = forge.ty + 0.5;
        const dist = Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y);
        if (dist > 0.55) {
          moveEnt(entity.targetX, entity.targetY, cfg.speed * 0.9, 1);
        } else {
          entity.vx = 0;
          entity.vy = 0;
          entity.stateTimer -= dt;
          awardSkill(entity, sim, 'crafting', 0.005 * dt);
          if (entity.stateTimer <= 0) {
            const crafted = craftBestTool(entity, humanCiv, Boolean(workshop));
            if (crafted) {
              awardSkill(entity, sim, 'crafting', 0.075 + crafted.tier * 0.02);
              equipBestToolFromStock(entity, humanCiv);
              if (crafted.tier >= 3 || (humanCiv.stats?.toolsCrafted || 0) >= 6) {
                sim.civManager.addMemory(humanCiv, 'master_craft', sim, `${humanCiv.name} đạt thành tựu chế tác ${crafted.label}`);
              }
              if (crafted.tier >= 3 && crafted.qualityLabel === 'Tinh xảo' && sim.familySystem) {
                sim.familySystem.recordDeed(
                  entity,
                  sim.year,
                  sim.day,
                  `Rèn thành công ${crafted.label} Tinh xảo`,
                  `${entity.name} chế tác tuyệt phẩm ${crafted.label}`,
                );
              }
              entity.stateTimer = 2.0;
            } else {
              entity.state = 'idle';
              entity.stateTimer = 0.5;
            }
          }
        }
        return;
      }
    } else if (entity.state === 'craft') {
      entity.state = 'idle';
    }

    if (entity.job === 'guard') {
      const camp = humanCiv.campaign;
      if (camp) {
        const wasMarching = entity.state === 'march';
        entity.state = 'march';
        entity.stateTimer -= dt;
        const enemyCiv = sim.civManager.getCiv(camp.enemyId);
        if (camp.role === 'attack' && entity.attackCooldown <= 0 && enemyCiv?.active) {
          const targetBld = enemyCiv.buildings.find((b) => (
            b.type !== 'hall' && isBuildingComplete(b)
            && Math.hypot(b.tx + 0.5 - entity.x, b.ty + 0.5 - entity.y) <= 2.2
          ));
          if (targetBld) {
            targetBld.built = false;
            targetBld.progress = Math.floor((targetBld.workRequired || 40) * 0.35);
            for (const key of ['food', 'wood', 'stone']) {
              const avail = Math.floor(enemyCiv.resources?.[key] || 0);
              const loot = Math.min(3, Math.max(0, avail - 4));
              if (loot > 0) {
                enemyCiv.resources[key] -= loot;
                humanCiv.resources[key] = (humanCiv.resources[key] || 0) + loot;
              }
            }
            entity.attackCooldown = 3.5;
            humanCiv.stats.skirmishes++;
            awardSkill(entity, sim, 'combat', 0.35);
            sim.civManager.addMemory(enemyCiv, 'attack', sim, `${enemyCiv.name} bị ${humanCiv.name} tập kích công trình`);
            return;
          }
        }

        const curDist = Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y);
        const targetDistFromCamp = Math.hypot(entity.targetX - camp.targetX, entity.targetY - camp.targetY);
        if (!wasMarching || curDist <= 0.6 || targetDistFromCamp > 4.5 || entity.stateTimer <= 0) {
          const ang = rng() * Math.PI * 2;
          const pr = 1.5 + rng() * 1.5;
          const ptx = Math.floor(camp.targetX + Math.cos(ang) * pr);
          const pty = Math.floor(camp.targetY + Math.sin(ang) * pr);
          if (worldMap.isWalkable(ptx, pty)) {
            entity.targetX = ptx + 0.5;
            entity.targetY = pty + 0.5;
          } else {
            entity.targetX = camp.targetX;
            entity.targetY = camp.targetY;
          }
          entity.stateTimer = 2.0 + rng() * 1.5;
        }
        moveEnt(entity.targetX, entity.targetY, cfg.speed * 0.98, 1, canBoardBoat(entity, sim));
        awardSkill(entity, sim, 'combat', 0.003 * dt);
        return;
      }

      entity.state = 'work';
      entity.workJob = 'guard';
      entity.stateTimer -= dt;
      awardSkill(entity, sim, 'combat', 0.002 * dt);
      const moveRes = moveEnt(entity.targetX, entity.targetY, cfg.speed * 0.85, 1);
      if (moveRes !== 'moving' || entity.stateTimer <= 0) {
        const towers = humanCiv.buildings.filter((b) => b.type === 'tower' && isBuildingComplete(b));
        if (towers.length > 0 && rng() < 0.65) {
          const tw = towers[Math.floor(rng() * towers.length)];
          entity.targetX = tw.tx + 0.5 + (rng() - 0.5) * 1.4;
          entity.targetY = tw.ty + 0.5 + (rng() - 0.5) * 1.4;
        } else {
          const ang = rng() * Math.PI * 2;
          const r = Math.max(2, humanCiv.radius * 0.72);
          const ptx = Math.floor(humanCiv.centerX + Math.cos(ang) * r);
          const pty = Math.floor(humanCiv.centerY + Math.sin(ang) * r);
          if (worldMap.isWalkable(ptx, pty)) {
            entity.targetX = ptx + 0.5;
            entity.targetY = pty + 0.5;
          }
        }
        entity.stateTimer = 2.4 + rng() * 1.6;
      }
      return;
    }

    if (entity.state === 'work' && entity.workJob !== entity.job) {
      entity.state = 'idle';
      entity.workJob = null;
      entity.mineTargetTx = null;
      entity.mineTargetTy = null;
    }

    if (entity._taskCooldown > 0) entity._taskCooldown = Math.max(0, entity._taskCooldown - dt);
    if (entity.state !== 'work' && !(entity._taskCooldown > 0) && entity.job !== 'hunter') {
      const cx = Math.floor(humanCiv.centerX);
      const cy = Math.floor(humanCiv.centerY);
      let taskSpot = null;
      if (entity.job === 'farmer') {
        const farms = humanCiv.buildings.filter((b) => b.type === 'farm' && isBuildingComplete(b));
        if (farms.length > 0) {
          const b = farms[Math.floor(rng() * farms.length)];
          taskSpot = { tx: b.tx, ty: b.ty };
        } else {
          taskSpot = findTileAround(worldMap, cx, cy, humanCiv.radius, (tx, ty, t) => t === TERRAIN.GRASS);
        }
      } else if (entity.job === 'forager') {
        const wantsWood = ((humanCiv.resources.wood || 0) < 18 && humanCiv.resources.food >= 20)
          || ((humanCiv.resources.wood || 0) < 28 && humanCiv.resources.food >= 32 && (entity.id % 3 === 0));
        if (wantsWood) {
          taskSpot = worldMap.findNearestTree(cx, cy, humanCiv.radius + 8);
          if (taskSpot) entity.workResource = 'wood';
        }
        if (!taskSpot) {
          entity.workResource = 'food';
          taskSpot = worldMap.findNearestFood(cx, cy, humanCiv.radius + 4, 10);
        }
      } else if (entity.job === 'builder' || entity.job === 'crafter' || entity.job === 'merchant' || entity.job === 'healer' || entity.job === 'fisher') {
        entity.workResource = 'wood';
        taskSpot = worldMap.findNearestTree(cx, cy, humanCiv.radius + 8);
        if (!taskSpot) {
          entity.workResource = 'food';
          taskSpot = worldMap.findNearestFood(cx, cy, humanCiv.radius + 4, 10);
        }
      } else if (entity.job === 'miner') {
        const preferRare = (humanCiv.resources.stone || 0) >= 10 || humanCiv.focus === 'industry' || humanCiv.focus === 'research';
        const mineRange = humanCiv.radius + (sim.civManager.hasTradition(humanCiv, 'prospect_trade') ? 18 : 12);
        const mSpot = worldMap.findNearestMineral(cx, cy, mineRange, preferRare);
        if (mSpot) {
          taskSpot = { tx: mSpot.standTx, ty: mSpot.standTy };
          entity.mineTargetTx = mSpot.mineTx;
          entity.mineTargetTy = mSpot.mineTy;
        } else {
          entity.mineTargetTx = null;
          entity.mineTargetTy = null;
        }
      }

      if (taskSpot) {
        entity.state = 'work';
        entity.workJob = entity.job;
        entity.targetX = taskSpot.tx + 0.5;
        entity.targetY = taskSpot.ty + 0.5;
        entity.stateTimer = 3.4;
      } else {
        entity._taskCooldown = 1.5;
      }
    }

    if (entity.state === 'work') {
      const dist = Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y);
      if (dist > 0.35) {
        moveEnt(entity.targetX, entity.targetY, cfg.speed * 0.88, 1);
      } else {
        entity.vx = 0;
        entity.vy = 0;
        entity.stateTimer -= dt;
        if (entity.job === 'farmer') awardSkill(entity, sim, 'farming', 0.004 * dt);
        else if (entity.job === 'miner') awardSkill(entity, sim, 'mining', 0.005 * dt);
        else if (entity.workResource === 'wood') awardSkill(entity, sim, 'gathering', 0.004 * dt);
        else awardSkill(entity, sim, 'gathering', 0.004 * dt);
        if (entity.stateTimer <= 0) {
          const wtx = Math.floor(entity.targetX);
          const wty = Math.floor(entity.targetY);
          const toolMult = getToolMultiplier(entity);
          if (entity.job === 'farmer') {
            worldMap.addFood(wtx, wty, 6);
            awardSkill(entity, sim, 'farming', 0.055);
            entity.carryType = 'food';
            const cultureFarm = humanCiv?.culture === 'verdant_hearth' ? 1.15 : 1;
            const windmillBonus = sim.civManager.hasBuilding(humanCiv, 'windmill') ? 1.25 : 1;
            entity.carryAmount = Math.round((6 + Math.floor((entity.skills?.farming || 0) * 1.2)) * toolMult * cultureFarm * windmillBonus);
          } else if (entity.job === 'forager') {
            if (entity.workResource === 'wood') {
              const chopped = worldMap.chopTree(wtx, wty, 4 + Math.floor((entity.skills?.gathering || 0) * 0.4));
              if (chopped) {
                awardSkill(entity, sim, 'gathering', 0.05);
                entity.carryType = 'wood';
                entity.carryAmount = Math.max(1, Math.round(chopped.taken * toolMult));
              } else {
                entity.state = 'idle';
                entity.workJob = null;
                entity.stateTimer = 0.4;
              }
            } else {
              const got = worldMap.consumeFood(wtx, wty, 10);
              if (got > 0) {
                awardSkill(entity, sim, 'gathering', 0.05);
                entity.carryType = 'food';
                entity.carryAmount = Math.max(1, Math.round(got * 0.7 * toolMult));
              } else {
                entity.state = 'idle';
                entity.workJob = null;
                entity.stateTimer = 0.6;
              }
            }
          } else if (entity.job === 'builder' || entity.job === 'crafter' || entity.job === 'merchant' || entity.job === 'healer' || entity.job === 'fisher') {
            if (entity.workResource === 'food') {
              const got = worldMap.consumeFood(wtx, wty, 10);
              if (got > 0) {
                awardSkill(entity, sim, 'gathering', 0.04);
                entity.carryType = 'food';
                entity.carryAmount = Math.max(1, Math.round(got * 0.7 * toolMult));
              } else {
                entity.state = 'idle';
                entity.workJob = null;
                entity.stateTimer = 0.6;
              }
            } else {
              const chopped = worldMap.chopTree(wtx, wty, 4);
              if (chopped) {
                awardSkill(entity, sim, 'crafting', 0.05);
                entity.carryType = 'wood';
                entity.carryAmount = Math.max(1, Math.round(chopped.taken * toolMult));
              } else {
                entity.state = 'idle';
                entity.workJob = null;
                entity.stateTimer = 0.4;
              }
            }
          } else if (entity.job === 'miner') {
            const hadTarget = entity.mineTargetTx != null && entity.mineTargetTy != null;
            const min = hadTarget ? worldMap.getMineral(entity.mineTargetTx, entity.mineTargetTy) : null;
            if (min) {
              const mined = worldMap.mineMineral(
                entity.mineTargetTx,
                entity.mineTargetTy,
                getEffectiveMiningAmount(entity, min.info, humanCiv),
              );
              entity.mineTargetTx = null;
              entity.mineTargetTy = null;
              if (mined) {
                awardSkill(entity, sim, 'mining', 0.06 + (min.info.rare ? 0.025 : 0));
                entity.carryType = mined.key;
                entity.carryAmount = mined.taken;
                if (mined.depleted && min.info.rare && sim.civManager) {
                  sim.civManager.addMemory(humanCiv, 'mine_depleted', sim, `Mỏ ${min.info.label} gần ${humanCiv.name} đã cạn kiệt`);
                }
              }
            } else if (hadTarget) {
              entity.mineTargetTx = null;
              entity.mineTargetTy = null;
              entity.state = 'idle';
              entity.stateTimer = 0.4;
            } else {
              awardSkill(entity, sim, 'mining', 0.2);
              entity.carryType = 'stone';
              entity.carryAmount = 1;
            }
          }
        }
      }
      return;
    }
  }

  // 7. Idle & Wander
  entity.stateTimer -= dt;
  if (entity.state === 'wander') {
    const moveRes = moveEnt(entity.targetX, entity.targetY, cfg.speed, 0.72);
    if (moveRes !== 'moving' || entity.stateTimer <= 0) {
      entity.state = 'idle';
      entity.vx = 0;
      entity.vy = 0;
      entity.stateTimer = 0.8 + rng() * 2.2;
    }
    return;
  }

  entity.vx = 0;
  entity.vy = 0;
  if (entity.stateTimer <= 0) {
    const pt = pickWanderTarget(entity, worldMap, rng, 7, cfg, sim);
    if (pt) {
      entity.state = 'wander';
      entity.targetX = pt.x;
      entity.targetY = pt.y;
      entity.stateTimer = 3.0 + rng() * 3.0;
    } else {
      entity.stateTimer = 1.0;
    }
  }
}
