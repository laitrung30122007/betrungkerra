import { isRareMineral, MINERAL, MINERAL_KEYS } from '../world/minerals.js';
import { TERRAIN, TERRAIN_DATA } from '../world/terrain.js';
import { canAffordAnyTool } from './crafting.js';
import { evaluateCultureForCiv, getCultureDef, hasCompletedWonder, WONDER_COST } from './culture.js';
import { MEMORY_DEFS } from './eventHistory.js';
import { ANIMAL_SPECIES, isHuntablePrey, SPECIES, SPECIES_REGISTRY } from './species.js';
import { gainSkillXp, getEffectiveTradeMultiplier, isSkillMilestone } from './traits.js';

export const TERRITORY_ZONE_SIZE = 4;

export const BUILDING_WORK = {
  hall: 0,
  campfire: 90,
  well: 120,
  bridge: 130,
  farm: 150,
  pasture: 180,
  stilt_house: 220,
  house: 240,
  dock: 260,
  clinic: 280,
  workshop: 290,
  tower: 290,
  granary: 300,
  tavern: 320,
  market: 340,
  windmill: 380,
  wonder: 820,
};

export function isBuildingComplete(b) {
  return Boolean(b && b.built !== false);
}

const TRADE_SAFE_FLOORS = {
  food: 26,
  wood: 12,
  stone: 4,
  coal: 2,
  copper: 2,
  iron: 2,
  gold: 2,
  crystal: 2,
};

export const RELATION_LABELS = {
  allied: 'Hợp tác',
  trade: 'Thương mại',
  friendly: 'Thân thiện',
  peace: 'Hòa bình',
  tense: 'Căng thẳng',
  rivalry: 'Đối đầu',
  war: 'Xung đột',
};

export function scoreToRelationStatus(score) {
  if (score >= 60) return 'allied';
  if (score >= 35) return 'trade';
  if (score >= 15) return 'friendly';
  if (score >= -14) return 'peace';
  if (score >= -34) return 'tense';
  if (score >= -54) return 'rivalry';
  return 'war';
}

export function isAtWar(rel) {
  return Boolean(rel && (rel.status === 'war' || rel.status === 'hostile'));
}

export function isHostileRelation(rel) {
  return Boolean(rel && (rel.status === 'war' || rel.status === 'rivalry' || rel.status === 'hostile'));
}

export function isFriendlyRelation(rel) {
  return Boolean(rel && (rel.status === 'friendly' || rel.status === 'trade' || rel.status === 'allied'));
}

export function isAlliedRelation(rel) {
  return Boolean(rel && rel.status === 'allied');
}

export function ensureCivResources(civ) {
  if (!civ) return civ;
  if (!civ.resources) civ.resources = {};
  const defaults = { food: 30, wood: 14, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 };
  for (const [k, def] of Object.entries(defaults)) {
    if (!Number.isFinite(civ.resources[k])) civ.resources[k] = def;
  }
  if (!Array.isArray(civ.toolStock)) civ.toolStock = [];
  if (!civ.memories || typeof civ.memories !== 'object') civ.memories = {};
  if (!civ._lastMemoryDay || typeof civ._lastMemoryDay !== 'object') civ._lastMemoryDay = {};
  if (!Array.isArray(civ.traditions)) civ.traditions = [];
  if (!Array.isArray(civ.legendIds)) civ.legendIds = [];
  if (!civ.stats) civ.stats = { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 };
  if (!Number.isFinite(civ.stats.toolsCrafted)) civ.stats.toolsCrafted = 0;
  if (civ.campaign === undefined) civ.campaign = null;
  if (!Number.isFinite(civ.rebuildingTimer)) civ.rebuildingTimer = 0;
  if (!Number.isFinite(civ.buildCooldown)) civ.buildCooldown = 0;
  if (!Array.isArray(civ.annexedZones)) civ.annexedZones = [];
  if (civ.culture === undefined) civ.culture = null;
  if (!Number.isFinite(civ.plagueCooldown)) civ.plagueCooldown = 0;
  if (!Number.isFinite(civ.meteorWitnessed)) civ.meteorWitnessed = 0;
  if (civ.relations) {
    for (const rel of Object.values(civ.relations)) {
      if (!rel) continue;
      if (!Number.isFinite(rel.score)) rel.score = 0;
      if (rel.status === 'neutral') rel.status = 'peace';
      else if (rel.status === 'hostile') rel.status = 'war';
      else if (!RELATION_LABELS[rel.status]) rel.status = scoreToRelationStatus(rel.score);
      if (!Number.isFinite(rel.warCycles)) rel.warCycles = 0;
      if (!Number.isFinite(rel.truceTimer)) rel.truceTimer = 0;
      if (!Number.isFinite(rel.warsFought)) rel.warsFought = 0;
      if (!Number.isFinite(rel.tradesTogether)) rel.tradesTogether = 0;
    }
  } else {
    civ.relations = {};
  }
  if (Array.isArray(civ.buildings)) {
    const defaultLv = (civ.tier === 'Thị trấn' || civ.tier === 'Thành bang') ? 3 : civ.tier === 'Làng' ? 2 : 1;
    for (const b of civ.buildings) {
      if (b.built === undefined) b.built = true;
      if (!Number.isFinite(b.progress)) b.progress = 0;
      if (!Number.isFinite(b.workRequired)) b.workRequired = BUILDING_WORK[b.type] || 0;
      if ((b.type === 'hall' || b.type === 'house') && !Number.isFinite(b.level)) {
        b.level = defaultLv;
      }
      if (!Number.isFinite(b.variant)) {
        b.variant = (b.id || 0) % 3;
      }
    }
  }
  return civ;
}

export const JOBS = {
  farmer: 'Nông dân',
  hunter: 'Thợ săn',
  forager: 'Người thu thập',
  fisher: 'Ngư dân',
  miner: 'Thợ khai khoáng',
  crafter: 'Thợ chế tác',
  builder: 'Thợ xây dựng',
  merchant: 'Thương nhân',
  healer: 'Thầy thuốc',
  guard: 'Người bảo vệ',
};

export const CIV_FOCUSES = {
  agriculture: 'Nông nghiệp',
  trade: 'Thương mại',
  industry: 'Khai khoáng & Chế tạo',
  military: 'Quân sự & Phòng thủ',
  research: 'Nghiên cứu',
};

export const CIV_COLORS = ['#e67e51', '#5ca8e6', '#d9b44a', '#9b7be6', '#e66c8e', '#52c49b'];

const CIV_NAMES = [
  'Đồi Gió',
  'Thung Lũng Xanh',
  'Bến Sông',
  'Lam Sơn',
  'Rừng Thẳm',
  'Bình Minh',
  'Trường Giang',
  'Thạch Thành',
  'Hòa Bình',
  'Hải Vân',
];

/**
 * Manages human settlements, resource stockpiles, job assignment, expansion, and diplomacy.
 */
export class CivManager {
  constructor() {
    this.civs = new Map();
    this.nextCivId = 1;
    this.nextBuildingId = 1;
    this._updateTimer = 0;
    this._diplomacyTimer = 0;
    this._plagueTimer = 0;
    this._extinctLogged = new Set();
    this._surveyCache = new Map();
    this._territoryCache = null;
    this._territoryDirty = true;
  }

  reset() {
    this.civs.clear();
    this.nextCivId = 1;
    this.nextBuildingId = 1;
    this._updateTimer = 0;
    this._diplomacyTimer = 0;
    this._plagueTimer = 0;
    this._extinctLogged.clear();
    this._surveyCache.clear();
    this._territoryCache = null;
    this._territoryDirty = true;
  }

  invalidateTerritory() {
    this._territoryDirty = true;
  }

  /**
   * Computes a mutually exclusive WorldBox-style square territory grid (one civ per zone).
   */
  getTerritoryGrid(worldMap) {
    if (!worldMap) return { zoneSize: TERRITORY_ZONE_SIZE, zW: 0, zH: 0, owners: new Uint16Array(0), counts: new Map() };
    const zSize = TERRITORY_ZONE_SIZE;
    const zW = Math.ceil(worldMap.width / zSize);
    const zH = Math.ceil(worldMap.height / zSize);
    if (!this._territoryDirty && this._territoryCache && this._territoryCache.zW === zW && this._territoryCache.zH === zH) {
      return this._territoryCache;
    }

    const total = zW * zH;
    const owners = (this._territoryCache && this._territoryCache.owners.length === total)
      ? this._territoryCache.owners
      : new Uint16Array(total);
    owners.fill(0);
    const counts = new Map();

    const active = this.getActiveCivs();
    if (active.length === 0) {
      this._territoryCache = { zoneSize: zSize, zW, zH, owners, counts };
      this._territoryDirty = false;
      return this._territoryCache;
    }

    const bldOwner = new Map();
    const civMeta = [];
    for (let i = 0; i < active.length; i++) {
      const civ = active[i];
      const hubs = [{ x: civ.centerX, y: civ.centerY, r: civ.radius || 9 }];
      if (Array.isArray(civ.annexedZones)) {
        for (let k = 0; k < civ.annexedZones.length; k++) {
          const z = civ.annexedZones[k];
          hubs.push({ x: z.x, y: z.y, r: z.radius || 8 });
        }
      }
      civMeta.push({ id: civ.id, radius: civ.radius || 9, hubs });
      const blds = civ.buildings || [];
      for (let j = 0; j < blds.length; j++) {
        const b = blds[j];
        if (b.type === 'bridge' || b.built === false) continue;
        const bzx = Math.floor(b.tx / zSize);
        const bzy = Math.floor(b.ty / zSize);
        if (bzx >= 0 && bzx < zW && bzy >= 0 && bzy < zH) {
          const zIdx = bzy * zW + bzx;
          if (!bldOwner.has(zIdx)) bldOwner.set(zIdx, civ.id);
        }
      }
    }

    for (let zy = 0; zy < zH; zy++) {
      const y0 = zy * zSize;
      const y1 = Math.min(worldMap.height, y0 + zSize);
      const cy = y0 + zSize * 0.5;
      for (let zx = 0; zx < zW; zx++) {
        const x0 = zx * zSize;
        const x1 = Math.min(worldMap.width, x0 + zSize);
        let hasNonDeep = false;
        for (let ty = y0; ty < y1 && !hasNonDeep; ty++) {
          for (let tx = x0; tx < x1; tx++) {
            if (worldMap.getTile(tx, ty) !== TERRAIN.DEEP_WATER) {
              hasNonDeep = true;
              break;
            }
          }
        }
        if (!hasNonDeep) continue;

        const zIdx = zy * zW + zx;
        const cx = x0 + zSize * 0.5;
        const bOwnerId = bldOwner.get(zIdx) || 0;
        let bestId = 0;
        let bestScore = -Infinity;

        for (let i = 0; i < civMeta.length; i++) {
          const cm = civMeta[i];
          let minD = Infinity;
          let bestHubR = cm.radius;
          for (let k = 0; k < cm.hubs.length; k++) {
            const h = cm.hubs[k];
            const d = Math.hypot(cx - h.x, cy - h.y);
            if (d < minD) {
              minD = d;
              bestHubR = h.r;
            }
          }
          const hasBld = bOwnerId === cm.id;
          if (!hasBld && minD > bestHubR) continue;
          const score = (hasBld ? 100 : 0) + (bestHubR + 2 - minD) + cm.radius * 0.05;
          if (score > bestScore || (score === bestScore && cm.id < bestId)) {
            bestScore = score;
            bestId = cm.id;
          }
        }

        if (bestId > 0) {
          owners[zIdx] = bestId;
          counts.set(bestId, (counts.get(bestId) || 0) + 1);
        }
      }
    }

    this._territoryCache = { zoneSize: zSize, zW, zH, owners, counts };
    this._territoryDirty = false;
    return this._territoryCache;
  }

  getZoneOwnerAtTile(worldMap, tx, ty) {
    if (!worldMap) return 0;
    const grid = this.getTerritoryGrid(worldMap);
    const zx = Math.floor(tx / grid.zoneSize);
    const zy = Math.floor(ty / grid.zoneSize);
    if (zx < 0 || zx >= grid.zW || zy < 0 || zy >= grid.zH) return 0;
    return grid.owners[zy * grid.zW + zx] || 0;
  }

  getCiv(civId) {
    if (civId == null) return null;
    return this.civs.get(civId) || null;
  }

  getActiveCivs() {
    const out = [];
    for (const civ of this.civs.values()) {
      if (civ.active) out.push(civ);
    }
    return out;
  }

  getRelation(civIdA, civIdB) {
    if (civIdA == null || civIdB == null || civIdA === civIdB) {
      return { status: 'peace', score: 0, warCycles: 0, truceTimer: 0 };
    }
    const civA = this.civs.get(civIdA);
    if (!civA || !civA.relations[civIdB]) {
      return { status: 'peace', score: 0, warCycles: 0, truceTimer: 0 };
    }
    return civA.relations[civIdB];
  }

  hasTradition(civ, traditionId) {
    return Boolean(civ && civ.traditions && civ.traditions.some((t) => t.id === traditionId));
  }

  hasBuilding(civ, type) {
    return Boolean(civ && Array.isArray(civ.buildings) && civ.buildings.some((b) => b.type === type && isBuildingComplete(b)));
  }

  evaluateCulture(civ, sim = null) {
    if (!civ || civ.culture) return civ?.culture || null;
    const picked = evaluateCultureForCiv(civ);
    if (!picked) return null;
    civ.culture = picked;
    const def = getCultureDef(picked);
    if (def && sim?.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'civilization',
        category: `culture_${picked}`,
        text: `${civ.name} hình thành bản sắc văn hóa "${def.name}"`,
        civId: civ.id,
      });
    }
    return picked;
  }

  addMemory(civ, type, sim, reasonText = null) {
    if (!civ) return false;
    const def = MEMORY_DEFS[type];
    if (!def) return false;

    const absDay = sim.year * 365 + sim.day;
    const hasExisting = Boolean(civ.memories[type]);
    const lastDay = civ._lastMemoryDay[type] ?? -999;
    if (hasExisting && absDay - lastDay < 24) {
      return false;
    }
    civ._lastMemoryDay[type] = absDay;

    if (!hasExisting) {
      civ.memories[type] = { type, label: def.label, count: 1, strength: 1, lastYear: sim.year };
    } else {
      civ.memories[type].count++;
      civ.memories[type].strength = Math.min(3, civ.memories[type].strength + 1);
      civ.memories[type].lastYear = sim.year;
    }

    if (reasonText && sim.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'community',
        category: `memory_${type}`,
        text: reasonText,
        civId: civ.id,
      });
    }

    if (!this.hasTradition(civ, def.traditionId) && civ.traditions.length < 6) {
      civ.traditions.push({
        id: def.traditionId,
        name: def.traditionName,
        effectText: def.effectText,
        formedYear: sim.year,
      });
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'community',
          category: `tradition_${def.traditionId}`,
          text: `${civ.name} hình thành truyền thống "${def.traditionName}"`,
          civId: civ.id,
        });
      }
      if (!civ.culture) this.evaluateCulture(civ, sim);
    }
    return true;
  }

  update(sim, dt) {
    this._updateTimer += dt;
    if (this._updateTimer < 2.0) return;
    const elapsed = this._updateTimer;
    this._updateTimer = 0;

    this._syncMembers(sim);
    this.tryFoundCivilizations(sim);
    this.invalidateTerritory();

    this._plagueTimer += elapsed;
    const runPlagueCheck = this._plagueTimer >= 6.0;
    if (runPlagueCheck) this._plagueTimer = 0;

    for (const civ of this.civs.values()) {
      if (!civ.active) continue;
      if (civ.rebuildingTimer > 0) {
        civ.rebuildingTimer = Math.max(0, civ.rebuildingTimer - elapsed);
      }
      if (civ.buildCooldown > 0) {
        civ.buildCooldown = Math.max(0, civ.buildCooldown - elapsed);
      }
      if (civ.resources.food <= 6) {
        let starvingCount = 0;
        for (const id of civ.memberIds) {
          const m = sim.entityById.get(id);
          if (m && m.alive && m.hunger >= 70) starvingCount++;
        }
        if (starvingCount >= 2) {
          this.addMemory(civ, 'famine', sim, `${civ.name} trải qua nạn đói thiếu lương thực`);
        }
      }
      this.updatePlagueAndWonders(civ, sim, elapsed, runPlagueCheck);
      if (!civ.culture) this.evaluateCulture(civ, sim);
      this.assignJobs(civ, sim);
      this.tryExpandSettlement(civ, sim);
    }

    this.updateCampaigns(sim);

    // Immediate conquest check if a warring civ has collapsed in battle
    const activeAfter = this.getActiveCivs();
    for (let i = 0; i < activeAfter.length; i++) {
      for (let j = i + 1; j < activeAfter.length; j++) {
        const a = activeAfter[i];
        const b = activeAfter[j];
        if (!a.active || !b.active) continue;
        if (!isAtWar(this.getRelation(a.id, b.id))) continue;
        if (a.memberIds.length <= 2 && b.memberIds.length >= 4) {
          this.conquerCivilization(b, a, sim);
        } else if (b.memberIds.length <= 2 && a.memberIds.length >= 4) {
          this.conquerCivilization(a, b, sim);
        }
      }
    }

    this._diplomacyTimer += elapsed;
    if (this._diplomacyTimer >= 18.0) {
      this._diplomacyTimer = 0;
      this.updateDiplomacy(sim);
    }
  }

  _syncMembers(sim) {
    for (const civ of this.civs.values()) {
      civ.memberIds.length = 0;
      civ.jobCounts = {};
    }

    for (const e of sim.entities) {
      if (!e.alive || e.species !== SPECIES.HUMAN) continue;

      if (e.civId == null) {
        const zOwner = this.getZoneOwnerAtTile(sim.worldMap, Math.floor(e.x), Math.floor(e.y));
        if (zOwner > 0 && this.civs.get(zOwner)?.active) {
          e.civId = zOwner;
        } else {
          for (const civ of this.civs.values()) {
            if (!civ.active) continue;
            const inHome = Math.hypot(e.x - civ.centerX, e.y - civ.centerY) <= civ.radius + 3;
            const inAnnexed = !inHome && Array.isArray(civ.annexedZones)
              && civ.annexedZones.some((z) => Math.hypot(e.x - z.x, e.y - z.y) <= (z.radius || 8) + 2);
            if (inHome || inAnnexed) {
              e.civId = civ.id;
              break;
            }
          }
        }
      }

      if (e.civId != null) {
        const civ = this.civs.get(e.civId);
        if (civ && civ.active) {
          civ.memberIds.push(e.id);
          if (e.job) {
            civ.jobCounts[e.job] = (civ.jobCounts[e.job] || 0) + 1;
          }
        } else {
          e.civId = null;
          e.job = null;
        }
      }
    }

    for (const civ of this.civs.values()) {
      if (civ.active && civ.memberIds.length === 0) {
        let conqueror = null;
        let bestPower = -1;
        for (const other of this.civs.values()) {
          if (!other.active || other.id === civ.id) continue;
          if (isAtWar(this.getRelation(civ.id, other.id))) {
            const p = other.memberIds.length * 2 + (other.jobCounts?.guard || 0) * 3;
            if (p > bestPower) {
              bestPower = p;
              conqueror = other;
            }
          }
        }
        if (conqueror) {
          this.conquerCivilization(conqueror, civ, sim);
          continue;
        }
        civ.active = false;
        this.invalidateTerritory();
        if (sim.eventHistory) {
          sim.eventHistory.record({
            year: sim.year,
            day: sim.day,
            scope: 'world',
            category: 'civ_fall',
            text: `Nền văn minh ${civ.name} đã suy tàn và giải thể`,
            civId: civ.id,
          });
        }
      }
    }
  }

  _surveyArea(worldMap, cx, cy, radius = 10) {
    let grass = 0;
    let forest = 0;
    let mountain = 0;
    let mineralTiles = 0;
    let rareMinerals = 0;
    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(worldMap.width - 1, cx + radius);
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(worldMap.height - 1, cy + radius);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const idx = worldMap.index(tx, ty);
        const t = worldMap.tiles[idx];
        if (t === TERRAIN.GRASS) grass++;
        else if (t === TERRAIN.FOREST) forest++;
        else if (t === TERRAIN.MOUNTAIN) mountain++;
        const mId = worldMap.mineralType ? worldMap.mineralType[idx] : MINERAL.NONE;
        if (mId !== MINERAL.NONE && worldMap.mineralAmount[idx] > 0) {
          mineralTiles++;
          if (isRareMineral(mId)) rareMinerals++;
        }
      }
    }
    return { grass, forest, mountain, mineralTiles, rareMinerals };
  }

  _chooseFocus(worldMap, cx, cy, group, rng) {
    const env = this._surveyArea(worldMap, cx, cy, 12);
    let avgIntellect = 0;
    for (const m of group) avgIntellect += m.traits.intellect;
    avgIntellect /= Math.max(1, group.length);

    if (env.mountain >= 8 || env.mineralTiles >= 10) return 'industry';
    if ((env.rareMinerals >= 4 && avgIntellect >= 5.6) || avgIntellect >= 6.4) return 'research';
    if (env.grass >= 65) return 'agriculture';
    return rng() < 0.5 ? 'trade' : 'military';
  }

  tryFoundCivilizations(sim) {
    const activeCivs = this.getActiveCivs();

    for (const e of sim.entities) {
      if (!e.alive || e.species !== SPECIES.HUMAN || e.civId != null || e.age < 15) continue;

      const nearbyFree = sim.spatialGrid.queryRadius(e.x, e.y, 8, (other) => (
        other.alive && other.species === SPECIES.HUMAN && other.civId == null && other.age >= 15
      ));
      if (nearbyFree.length < 4) continue;

      let sx = 0;
      let sy = 0;
      for (const m of nearbyFree) {
        sx += m.x;
        sy += m.y;
      }
      let cx = Math.floor(sx / nearbyFree.length);
      let cy = Math.floor(sy / nearbyFree.length);

      const t = sim.worldMap.getTile(cx, cy);
      if (!TERRAIN_DATA[t].walkable || t === TERRAIN.SHALLOW_WATER) {
        const safe = sim.worldMap.findNearestWalkable(cx, cy, 4, false);
        if (!safe) continue;
        cx = safe.tx;
        cy = safe.ty;
      }

      const farEnough = activeCivs.every((c) => {
        if (Math.hypot(c.centerX - (cx + 0.5), c.centerY - (cy + 0.5)) < 22) return false;
        if (Array.isArray(c.annexedZones) && c.annexedZones.some((z) => Math.hypot(z.x - (cx + 0.5), z.y - (cy + 0.5)) < 18)) {
          return false;
        }
        return true;
      });
      if (!farEnough) continue;

      const id = this.nextCivId++;
      const name = CIV_NAMES[(id - 1) % CIV_NAMES.length] + (id > CIV_NAMES.length ? ` ${Math.ceil(id / CIV_NAMES.length)}` : '');
      const color = CIV_COLORS[(id - 1) % CIV_COLORS.length];
      const focus = this._chooseFocus(sim.worldMap, cx, cy, nearbyFree, sim.rng);

      const civ = {
        id,
        name,
        color,
        foundedYear: sim.year,
        foundedDay: sim.day,
        centerX: cx + 0.5,
        centerY: cy + 0.5,
        radius: 5,
        focus,
        tier: 'Trại',
        resources: { food: 30, wood: 14, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
        buildings: [{ id: this.nextBuildingId++, type: 'hall', level: 1, tx: cx, ty: cy, built: true, progress: 0, workRequired: 0 }],
        toolStock: [],
        campaign: null,
        rebuildingTimer: 0,
        buildCooldown: 0,
        annexedZones: [],
        culture: null,
        plagueCooldown: 0,
        meteorWitnessed: 0,
        memberIds: [],
        jobCounts: {},
        relations: {},
        stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
        memories: {},
        traditions: [],
        legendIds: [],
        _lastMemoryDay: {},
        active: true,
      };

      for (const other of activeCivs) {
        civ.relations[other.id] = { status: 'peace', score: 0, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 };
        other.relations[civ.id] = { status: 'peace', score: 0, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 };
      }

      const recruits = sim.spatialGrid.queryRadius(civ.centerX, civ.centerY, Math.max(civ.radius, 7), (other) => (
        other.alive && other.species === SPECIES.HUMAN && other.civId == null
      ));
      for (const m of recruits) {
        m.civId = civ.id;
        civ.memberIds.push(m.id);
      }

      this.civs.set(civ.id, civ);
      activeCivs.push(civ);
      this.invalidateTerritory();
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'civilization',
          category: 'civ_founded',
          text: `${civ.name} được thành lập (hướng ${CIV_FOCUSES[civ.focus] || civ.focus})`,
          civId: civ.id,
        });
      }
    }
  }

  _getCachedSurvey(civ, worldMap, simTime = 0) {
    const r = civ.radius + 6;
    const cached = this._surveyCache.get(civ.id);
    if (cached && cached.radius === r && (simTime - cached.time) < 6 && cached.time <= simTime) {
      return cached.env;
    }
    const env = this._surveyArea(worldMap, Math.floor(civ.centerX), Math.floor(civ.centerY), r);
    this._surveyCache.set(civ.id, { radius: r, time: simTime, env });
    return env;
  }

  assignJobs(civ, sim) {
    const workers = [];
    for (const id of civ.memberIds) {
      const e = sim.entityById.get(id);
      if (e && e.alive && e.age >= 14) {
        workers.push(e);
      } else if (e) {
        e.job = null;
      }
    }
    if (workers.length === 0) return;

    const env = this._getCachedSurvey(civ, sim.worldMap, sim.worldTime || 0);
    const activeOthers = this.getActiveCivs().filter((o) => o.id !== civ.id);
    const hasWar = activeOthers.some((o) => isAtWar(this.getRelation(civ.id, o.id))) || Boolean(civ.campaign);
    const hasRivalry = activeOthers.some((o) => this.getRelation(civ.id, o.id).status === 'rivalry');
    const hasTense = activeOthers.some((o) => this.getRelation(civ.id, o.id).status === 'tense');
    const total = workers.length;

    // Target shares by need, focus, diplomatic state, season, and collective memory/tradition
    const stockpileFood = this.hasTradition(civ, 'stockpile_food') || Boolean(civ.memories.famine);
    const vigilantDefense = this.hasTradition(civ, 'vigilant_defense') || Boolean(civ.memories.attack);
    const isColdSeason = sim.season === 'autumn' || sim.season === 'winter';
    const foodSafetyTarget = stockpileFood
      ? total * (isColdSeason ? 10 : 8)
      : total * (isColdSeason ? 6.5 : 4);
    const foodLow = civ.resources.food < foodSafetyTarget;
    let infectedCount = 0;
    for (const id of civ.memberIds) {
      const m = sim.entityById.get(id);
      if (m && m.alive && m.infected) infectedCount++;
    }
    const hasClinic = this.hasBuilding(civ, 'clinic');
    const hasDock = this.hasBuilding(civ, 'dock');
    const hasHygiene = this.hasTradition(civ, 'hygiene_medicine');

    let guardTarget = hasWar
      ? Math.max(2, Math.round(total * 0.34))
      : hasRivalry
        ? Math.max(1, Math.round(total * 0.26))
        : hasTense
          ? Math.max(1, Math.round(total * 0.2))
          : (civ.focus === 'military' ? Math.max(1, Math.round(total * 0.22)) : Math.floor(total / 6));
    if (vigilantDefense) {
      guardTarget = Math.max(guardTarget + 1, Math.round(total * 0.3));
    }
    const openSites = civ.buildings.filter((b) => !isBuildingComplete(b)).length;
    let builderTarget = openSites > 0
      ? Math.min(openSites, Math.max(1, Math.round(total * ((civ.rebuildingTimer || 0) > 0 ? 0.25 : 0.18))))
      : 0;
    let healerTarget = (hasClinic || infectedCount > 0 || hasHygiene)
      ? (infectedCount >= 2 && total >= 7 ? 2 : 1)
      : 0;
    let fisherTarget = hasDock && total >= 4
      ? ((foodLow || isColdSeason) && total >= 7 ? 2 : 1)
      : 0;
    const hasToolsNeed = (civ.toolStock?.length || 0) < Math.min(20, Math.ceil(total * 0.6));
    let crafterTarget = total >= 5 && hasToolsNeed && canAffordAnyTool(civ)
      ? (civ.focus === 'industry' ? Math.max(1, Math.round(total * 0.15)) : 1)
      : 0;
    const hasBuiltMarket = civ.buildings.some((b) => b.type === 'market' && isBuildingComplete(b));
    const hasTradePartner = activeOthers.some((other) => {
      const rel = this.getRelation(civ.id, other.id);
      if (isHostileRelation(rel)) return false;
      return isFriendlyRelation(rel) || hasBuiltMarket || hasDock || civ.focus === 'trade' || rel.score >= 0;
    });
    let merchantTarget = hasTradePartner && total >= 4
      ? (civ.focus === 'trade' ? Math.max(1, Math.round(total * 0.16)) : 1)
      : 0;
    if (this.hasTradition(civ, 'prospect_trade') && hasTradePartner && total >= 5) {
      merchantTarget = Math.min(2, Math.max(1, merchantTarget + 1));
    }
    let minerTarget = (env.mountain > 0 || env.mineralTiles > 0)
      ? (civ.focus === 'industry' ? Math.max(1, Math.round(total * 0.25)) : (env.rareMinerals >= 3 || (civ.resources.stone || 0) < 8 || total >= 6 ? 1 : 0))
      : 0;
    const conservation = this.hasTradition(civ, 'conservation');
    let hunterTarget = 0;
    if (!conservation && total >= 5) {
      if (foodLow && total >= 8) hunterTarget = 2;
      else if (civ.resources.food < foodSafetyTarget * 1.6) hunterTarget = 1;
    }

    if (foodLow) {
      if (!vigilantDefense) {
        guardTarget = Math.min(guardTarget, 1);
      }
      minerTarget = 0;
      const hasFoodSite = civ.buildings.some((b) => !isBuildingComplete(b) && (b.type === 'farm' || b.type === 'granary' || b.type === 'dock'));
      builderTarget = hasFoodSite ? Math.min(1, builderTarget) : 0;
      crafterTarget = 0;
      merchantTarget = 0;
      if (infectedCount === 0) healerTarget = 0;
    }

    const assigned = new Set();
    const pickBest = (count, scoreFn, jobKey) => {
      let n = 0;
      while (n < count) {
        let best = null;
        let bestScore = -Infinity;
        for (const w of workers) {
          if (assigned.has(w.id)) continue;
          const s = scoreFn(w) + (w.job === jobKey ? 1.5 : 0);
          if (s > bestScore) {
            bestScore = s;
            best = w;
          }
        }
        if (!best) break;
        best.job = jobKey;
        assigned.add(best.id);
        n++;
      }
    };

    pickBest(guardTarget, (w) => w.traits.strength + (w.skills ? w.skills.combat * 2 : 0), 'guard');
    pickBest(healerTarget, (w) => w.traits.intellect + w.traits.adaptability + (w.skills ? w.skills.survival * 2 : 0), 'healer');
    pickBest(builderTarget, (w) => w.traits.strength + (w.skills ? w.skills.building * 2 : 0), 'builder');
    pickBest(fisherTarget, (w) => w.traits.adaptability + (w.skills ? w.skills.gathering * 2 + w.skills.survival : 0), 'fisher');
    pickBest(crafterTarget, (w) => w.traits.intellect + (w.skills ? w.skills.crafting * 2 : 0), 'crafter');
    pickBest(merchantTarget, (w) => w.traits.intellect + w.traits.speed * 0.5 + (w.skills ? w.skills.trading * 2 : 0), 'merchant');
    pickBest(minerTarget, (w) => w.traits.strength + (w.skills ? w.skills.mining * 2 : 0), 'miner');
    pickBest(hunterTarget, (w) => w.traits.speed + (w.skills ? w.skills.hunting * 2 : 0), 'hunter');

    const hasFarms = civ.buildings.some((b) => b.type === 'farm') || civ.focus === 'agriculture';
    const remaining = workers.filter((w) => !assigned.has(w.id));
    let woodForagersNeeded = (!foodLow && (civ.resources.wood || 0) < 18 && env.forest > 2)
      ? Math.min(2, remaining.length)
      : 0;
    for (const w of remaining) {
      if (woodForagersNeeded > 0) {
        w.job = 'forager';
        woodForagersNeeded--;
      } else if (hasFarms && ((w.skills && w.skills.farming >= 0.5) || w.id % 2 === 0)) {
        w.job = 'farmer';
      } else {
        w.job = 'forager';
      }
    }

    civ.jobCounts = {};
    for (const w of workers) {
      if (w.job) civ.jobCounts[w.job] = (civ.jobCounts[w.job] || 0) + 1;
    }
  }

  _hasBuildingAt(civ, tx, ty) {
    return civ.buildings.some((b) => b.tx === tx && b.ty === ty);
  }

  _isTooCloseToBuilding(civ, tx, ty, minDist) {
    const minSq = minDist * minDist;
    for (let i = 0; i < civ.buildings.length; i++) {
      const b = civ.buildings[i];
      if (b.type === 'bridge') continue;
      const dx = b.tx - tx;
      const dy = b.ty - ty;
      if (dx * dx + dy * dy < minSq) return true;
    }
    return false;
  }

  _findDockSpot(civ, worldMap) {
    const cx = Math.floor(civ.centerX);
    const cy = Math.floor(civ.centerY);
    const maxR = Math.min(civ.radius + 2, 25);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const minDist of [2.4, 1.5]) {
      for (let r = 1; r <= maxR; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const tx = cx + dx;
            const ty = cy + dy;
            if (!worldMap.inBounds(tx, ty)) continue;
            const t = worldMap.getTile(tx, ty);
            if (t !== TERRAIN.GRASS && t !== TERRAIN.SAND && t !== TERRAIN.FOREST) continue;
            if (this._hasBuildingAt(civ, tx, ty)) continue;
            const zOwner = this.getZoneOwnerAtTile(worldMap, tx, ty);
            if (zOwner !== 0 && zOwner !== civ.id) continue;
            if (this._isTooCloseToBuilding(civ, tx, ty, minDist)) continue;
            const adjWater = dirs.some(([ox, oy]) => {
              const nt = worldMap.getTile(tx + ox, ty + oy);
              return nt === TERRAIN.SHALLOW_WATER || nt === TERRAIN.DEEP_WATER;
            });
            if (adjWater) return { tx, ty };
          }
        }
      }
    }
    return null;
  }

  _findStiltHouseSpot(civ, worldMap) {
    const cx = Math.floor(civ.centerX);
    const cy = Math.floor(civ.centerY);
    const maxR = Math.min(civ.radius + 2, 25);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let r = 2; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!worldMap.inBounds(tx, ty)) continue;
          if (worldMap.getTile(tx, ty) !== TERRAIN.SHALLOW_WATER) continue;
          if (this._hasBuildingAt(civ, tx, ty) || worldMap.hasBridge(tx, ty)) continue;
          const zOwner = this.getZoneOwnerAtTile(worldMap, tx, ty);
          if (zOwner !== 0 && zOwner !== civ.id) continue;
          if (this._isTooCloseToBuilding(civ, tx, ty, 2.4)) continue;
          const adjLand = dirs.some(([ox, oy]) => {
            const nt = worldMap.getTile(tx + ox, ty + oy);
            return nt === TERRAIN.GRASS || nt === TERRAIN.SAND || nt === TERRAIN.FOREST;
          });
          if (adjLand) return { tx, ty };
        }
      }
    }
    return null;
  }

  _findBridgeSpot(civ, worldMap) {
    const cx = Math.floor(civ.centerX);
    const cy = Math.floor(civ.centerY);
    const maxR = Math.min(civ.radius + 2, 25);
    const isSolid = (x, y) => {
      if (!worldMap.inBounds(x, y)) return false;
      const t = worldMap.getTile(x, y);
      return (t !== TERRAIN.DEEP_WATER && t !== TERRAIN.SHALLOW_WATER && t !== TERRAIN.MOUNTAIN)
        || worldMap.hasBridge(x, y);
    };
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!worldMap.inBounds(tx, ty)) continue;
          const t = worldMap.getTile(tx, ty);
          if (t !== TERRAIN.SHALLOW_WATER && t !== TERRAIN.DEEP_WATER) continue;
          if (worldMap.hasBridge(tx, ty) || this._hasBuildingAt(civ, tx, ty)) continue;
          const horiz = (isSolid(tx - 1, ty) && (isSolid(tx + 1, ty) || isSolid(tx + 2, ty)))
            || (isSolid(tx + 1, ty) && isSolid(tx - 2, ty));
          const vert = (isSolid(tx, ty - 1) && (isSolid(tx, ty + 1) || isSolid(tx, ty + 2)))
            || (isSolid(tx, ty + 1) && isSolid(tx, ty - 2));
          if (horiz || vert) return { tx, ty };
        }
      }
    }
    return null;
  }

  updatePlagueAndWonders(civ, sim, elapsed, runPlagueCheck = false) {
    ensureCivResources(civ);
    if (civ.plagueCooldown > 0) {
      civ.plagueCooldown = Math.max(0, civ.plagueCooldown - elapsed);
    }

    // Passive windmill, pasture livestock yield, & wonder effects
    if (this.hasBuilding(civ, 'windmill')) {
      civ.resources.food = (civ.resources.food || 0) + 1.2;
    }
    if (this.hasBuilding(civ, 'pasture')) {
      let cows = 0;
      let pigs = 0;
      let chickens = 0;
      for (const m of sim.entities) {
        if (!m.alive || m.domesticatedCivId !== civ.id) continue;
        if (Math.hypot(m.x - civ.centerX, m.y - civ.centerY) > civ.radius + 8) continue;
        if (m.species === SPECIES.COW) cows++;
        else if (m.species === SPECIES.PIG) pigs++;
        else if (m.species === SPECIES.CHICKEN) chickens++;
        else continue;
        if (m.reproCooldown > 0) m.reproCooldown = Math.max(0, m.reproCooldown - elapsed * 0.5);
      }
      const dairyEggYield = Math.min(4.5, cows * 0.65 + chickens * 0.4 + pigs * 0.3);
      if (dairyEggYield > 0) {
        civ.resources.food = (civ.resources.food || 0) + dairyEggYield;
      }
    }
    if (hasCompletedWonder(civ)) {
      if (civ.culture === 'verdant_hearth') {
        civ.resources.food = (civ.resources.food || 0) + 1.5;
      } else if (civ.culture === 'sanctuary_order') {
        for (const id of civ.memberIds) {
          const m = sim.entityById.get(id);
          if (m && m.alive && m.hp < m.maxHp) {
            m.hp = Math.min(m.maxHp, m.hp + 2.5);
          }
        }
      }
    }

    if (!runPlagueCheck || civ.plagueCooldown > 0) return;
    const pop = civ.memberIds.length;
    if (pop < 8) return;

    const completedHouses = civ.buildings.filter((b) => b.type === 'house' && isBuildingComplete(b)).length;
    const overcrowded = pop > Math.max(4, completedHouses * 4 + 4);
    const lowFood = (civ.resources.food || 0) < pop * 2.5;
    if (!overcrowded && !lowFood) return;

    let chance = 0.06;
    if (overcrowded && lowFood) chance = 0.14;
    if (this.hasBuilding(civ, 'clinic')) chance *= 0.55;
    if (this.hasBuilding(civ, 'well')) chance *= 0.75;
    if (this.hasTradition(civ, 'hygiene_medicine')) chance *= 0.6;
    if (civ.culture === 'sanctuary_order') chance *= 0.65;
    if (hasCompletedWonder(civ) && civ.culture === 'sanctuary_order') chance *= 0.5;

    if (sim.rng() >= chance) return;
    const candidates = [];
    for (const id of civ.memberIds) {
      const m = sim.entityById.get(id);
      if (m && m.alive && !m.infected && (m.immunityTimer || 0) <= 0) {
        candidates.push(m);
      }
    }
    if (candidates.length === 0) return;

    const count = Math.min(candidates.length, pop >= 16 ? 2 : 1);
    for (let i = 0; i < count; i++) {
      const pickIdx = Math.floor(sim.rng() * candidates.length);
      const patient = candidates.splice(pickIdx, 1)[0];
      patient.infected = true;
      patient.diseaseTimer = 34;
    }
    civ.plagueCooldown = 45;
    this.addMemory(civ, 'plague', sim, `Dịch bệnh bùng phát tại ${civ.name} (${count} ca nhiễm)`);
    if (sim.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'world',
        category: 'plague_outbreak',
        text: `Dịch bệnh bùng phát tại ${civ.name} (${count} cư dân mắc bệnh)`,
        civId: civ.id,
      });
    }
  }

  _findBuildSpot(civ, worldMap, grassOnly = false, minDist = 3.0) {
    const cx = Math.floor(civ.centerX);
    const cy = Math.floor(civ.centerY);
    const maxR = Math.min(civ.radius - 1, 24);
    const seedOffset = (civ.id * 53 + civ.buildings.length * 137) >>> 0;

    for (const [startR, distReq] of [[3, minDist], [2, 2.2]]) {
      for (let r = startR; r <= maxR; r++) {
        const candidates = [];
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const tx = cx + dx;
            const ty = cy + dy;
            if (!worldMap.inBounds(tx, ty)) continue;
            const t = worldMap.getTile(tx, ty);
            if (grassOnly ? t !== TERRAIN.GRASS : (t !== TERRAIN.GRASS && t !== TERRAIN.SAND)) continue;
            if (this._hasBuildingAt(civ, tx, ty)) continue;
            const zOwner = this.getZoneOwnerAtTile(worldMap, tx, ty);
            if (zOwner !== 0 && zOwner !== civ.id) continue;
            if (this._isTooCloseToBuilding(civ, tx, ty, distReq)) continue;
            candidates.push({ tx, ty });
          }
        }
        if (candidates.length > 0) {
          return candidates[seedOffset % candidates.length];
        }
      }
    }
    return null;
  }

  tryExpandSettlement(civ, sim) {
    ensureCivResources(civ);
    const pop = civ.memberIds.length;
    const houses = civ.buildings.filter((b) => b.type === 'house' || b.type === 'stilt_house').length;
    const completedHouses = civ.buildings.filter((b) => (b.type === 'house' || b.type === 'stilt_house') && isBuildingComplete(b)).length;
    const farms = civ.buildings.filter((b) => b.type === 'farm').length;
    const hasWorkshop = civ.buildings.some((b) => b.type === 'workshop');
    const hasMarket = civ.buildings.some((b) => b.type === 'market');
    const towers = civ.buildings.filter((b) => b.type === 'tower').length;
    const hasGranary = civ.buildings.some((b) => b.type === 'granary');

    const prevTier = civ.tier;
    const civAgeYears = (sim.year - (civ.foundedYear || 1)) + ((sim.day - (civ.foundedDay || 1)) / 365);
    if (pop >= 36 && completedHouses >= 10 && civAgeYears >= 16) civ.tier = 'Thành bang';
    else if (pop >= 22 && completedHouses >= 6 && civAgeYears >= 9) civ.tier = 'Thị trấn';
    else if (pop >= 12 && completedHouses >= 3 && civAgeYears >= 4) civ.tier = 'Làng';
    else civ.tier = 'Trại';

    // Tight territory scaling driven by population & completed housing (grows and contracts)
    const targetRadius = Math.min(24, Math.max(5, 4 + Math.floor(pop / 5) + Math.floor(completedHouses * 0.45)));
    if (targetRadius !== civ.radius) {
      civ.radius = targetRadius;
      this.invalidateTerritory();
    }

    const isVillageOrUp = civ.tier !== 'Trại';
    const isTownOrUp = civ.tier === 'Thị trấn' || civ.tier === 'Thành bang';

    if (civ.tier !== prevTier && (civ.tier === 'Làng' || civ.tier === 'Thị trấn' || civ.tier === 'Thành bang')) {
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'civilization',
          category: `tier_${civ.tier}`,
          text: `${civ.name} phát triển lên quy mô ${civ.tier}`,
          civId: civ.id,
        });
      }
      if (civ.tier === 'Thị trấn' || civ.tier === 'Thành bang') {
        this.addMemory(civ, 'prosperity', sim, `${civ.name} bước vào thời kỳ thịnh vượng`);
      }
    }

    const stockpileFood = this.hasTradition(civ, 'stockpile_food') || Boolean(civ.memories.famine);
    const maxFarms = Math.min(10, (stockpileFood ? 4 : 2) + Math.floor(pop / 8));
    const maxTowers = Math.min(5, 1 + Math.floor(pop / 12));
    const maxMarkets = pop >= 28 ? 2 : 1;
    const maxWindmills = pop >= 26 ? 2 : 1;
    const maxStiltHouses = Math.min(5, 2 + Math.floor(pop / 14));
    const granaryHouseReq = (stockpileFood || sim.season === 'autumn') ? 2 : 3;
    const costMult = civ.focus === 'industry' ? 0.8 : 1;
    const houseWood = Math.round(12 * costMult);
    const farmWood = Math.round(6 * costMult);
    const workWood = Math.round(10 * costMult);
    const workStone = Math.round(6 * costMult);
    const marketWood = Math.round(12 * costMult);
    const marketStone = Math.round(8 * costMult);
    const towerWood = Math.round(10 * costMult);
    const towerStone = Math.round(10 * costMult);
    const granWood = Math.round(14 * costMult);
    const granStone = Math.round(6 * costMult);
    const dockWood = Math.round(10 * costMult);
    const dockStone = Math.round(4 * costMult);
    const bridgeWood = Math.round(10 * costMult);
    const clinicWood = Math.round(10 * costMult);
    const clinicStone = Math.round(8 * costMult);
    const windmillWood = Math.round(14 * costMult);
    const windmillStone = Math.round(8 * costMult);
    const stiltWood = Math.round(10 * costMult);
    const wellWood = Math.round(6 * costMult);
    const wellStone = Math.round(8 * costMult);
    const tavernWood = Math.round(18 * costMult);
    const tavernStone = Math.round(12 * costMult);

    if ((civ.buildCooldown || 0) > 0) return;

    const maxOpenSites = (civ.tier === 'Thị trấn' || civ.tier === 'Thành bang' || (civ.rebuildingTimer || 0) > 0) ? 2 : 1;
    let openSites = civ.buildings.filter((b) => !isBuildingComplete(b)).length;
    const queueSite = (type, spot, extra = null) => {
      if (sim?.worldMap?.clearTree && type !== 'bridge') {
        sim.worldMap.clearTree(spot.tx, spot.ty);
      }
      civ.buildings.push({
        id: this.nextBuildingId++,
        type,
        tx: spot.tx,
        ty: spot.ty,
        built: false,
        progress: 0,
        workRequired: BUILDING_WORK[type] || 120,
        variant: civ.buildings.length % 3,
        ...(extra || {}),
      });
      civ.buildCooldown = 45;
      openSites++;
      this.invalidateTerritory();
    };

    const hasWonder = civ.buildings.some((b) => b.type === 'wonder');
    const cultureDef = getCultureDef(civ.culture);
    const wGold = Math.round(WONDER_COST.gold * costMult);
    const wCrystal = Math.round(WONDER_COST.crystal * costMult);
    const wStone = Math.round(WONDER_COST.stone * costMult);
    const wWood = Math.round(WONDER_COST.wood * costMult);
    if (
      openSites < maxOpenSites
      && isTownOrUp
      && !hasWonder
      && cultureDef
      && (civ.resources.gold || 0) >= wGold
      && (civ.resources.crystal || 0) >= wCrystal
      && (civ.resources.stone || 0) >= wStone
      && (civ.resources.wood || 0) >= wWood
    ) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.gold -= wGold;
        civ.resources.crystal -= wCrystal;
        civ.resources.stone -= wStone;
        civ.resources.wood -= wWood;
        queueSite('wonder', spot, { wonderId: cultureDef.wonder.id, wonderName: cultureDef.wonder.name });
      }
    }

    const tentWood = Math.round(7 * costMult);
    const neededHouses = Math.max(1, Math.ceil(pop / 3.5));
    const hall = civ.buildings.find((b) => b.type === 'hall');
    const hallLevel = hall?.level || 1;
    const hasCompletedWorkshop = civ.buildings.some((b) => b.type === 'workshop' && isBuildingComplete(b));

    // Stage 1 (Trại): ONLY Campfire Hall (lv.1) and Tents (house lv.1)
    if (openSites < maxOpenSites && houses < neededHouses) {
      const startAsWood = isVillageOrUp && (hallLevel >= 2 || hasCompletedWorkshop) && civ.resources.wood >= Math.max(16, houseWood);
      const buildCost = startAsWood ? houseWood : tentWood;
      if (civ.resources.wood >= buildCost) {
        const spot = this._findBuildSpot(civ, sim.worldMap, false);
        if (spot) {
          civ.resources.wood -= buildCost;
          queueSite('house', spot, {
            level: startAsWood ? 2 : 1,
            variant: civ.buildings.length % 3,
            workRequired: startAsWood ? 240 : 135,
          });
        }
      }
    }

    // Emergency clinic only if an active plague breaks out in Trại
    const hasClinic = civ.buildings.some((b) => b.type === 'clinic');
    const anyInfected = civ.memberIds.some((id) => sim.entityById.get(id)?.infected);
    if (!isVillageOrUp) {
      if (openSites < maxOpenSites && !hasClinic && anyInfected && civ.resources.wood >= clinicWood && civ.resources.stone >= clinicStone) {
        const spot = this._findBuildSpot(civ, sim.worldMap, false);
        if (spot) {
          civ.resources.wood -= clinicWood;
          civ.resources.stone -= clinicStone;
          queueSite('clinic', spot);
        }
      }
      return;
    }

    // Stage 2 (Làng): Upgrade Hall lv.1 -> lv.2, upgrade tents -> wooden houses, unlock village buildings
    if (hall && hallLevel === 1 && civ.resources.wood >= 12) {
      civ.resources.wood -= 10;
      hall.level = 2;
      civ.buildCooldown = 45;
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'civilization',
          category: 'hall_upgrade_2',
          text: `${civ.name} dựng Hội quán gỗ thay cho lửa trại sơ khai`,
          civId: civ.id,
        });
      }
    } else if (
      hall && hallLevel === 2
      && isTownOrUp
      && (civ.resources.stone || 0) >= 14
      && civ.resources.wood >= 12
    ) {
      civ.resources.stone -= 14;
      civ.resources.wood -= 12;
      hall.level = 3;
      civ.buildCooldown = 45;
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'civilization',
          category: 'hall_upgrade_3',
          text: `${civ.name} hoàn thiện Tòa thành đá kiên cố`,
          civId: civ.id,
        });
      }
    }

    // Upgrade tents -> wooden houses (Làng+) -> stone/timber houses (Thị trấn+)
    if (openSites < maxOpenSites && civ.resources.wood >= 10) {
      const tent = civ.buildings.find((b) => b.type === 'house' && isBuildingComplete(b) && (b.level || 1) === 1);
      if (tent) {
        civ.resources.wood -= 8;
        tent.targetLevel = 2;
        tent.built = false;
        tent.progress = 0;
        tent.workRequired = 220;
        civ.buildCooldown = 45;
        openSites++;
      }
    }
    if (openSites < maxOpenSites && isTownOrUp && civ.resources.wood >= 10 && (civ.resources.stone || 0) >= 12) {
      const woodHouse = civ.buildings.find((b) => b.type === 'house' && isBuildingComplete(b) && b.level === 2);
      if (woodHouse) {
        civ.resources.wood -= 10;
        civ.resources.stone -= 12;
        woodHouse.targetLevel = 3;
        woodHouse.built = false;
        woodHouse.progress = 0;
        woodHouse.workRequired = 340;
        civ.buildCooldown = 45;
        openSites++;
      }
    }

    if (openSites < maxOpenSites && !hasWorkshop && civ.resources.wood >= workWood && civ.resources.stone >= workStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= workWood;
        civ.resources.stone -= workStone;
        queueSite('workshop', spot);
      }
    }

    const docksCount = civ.buildings.filter((b) => b.type === 'dock').length;
    const maxDocks = civ.culture === 'merchant_league' ? 2 : 1;
    if (openSites < maxOpenSites && docksCount < maxDocks && civ.resources.wood >= dockWood && civ.resources.stone >= dockStone) {
      const spot = this._findDockSpot(civ, sim.worldMap);
      if (spot) {
        civ.resources.wood -= dockWood;
        civ.resources.stone -= dockStone;
        queueSite('dock', spot);
      }
    }

    const activeWarOrRivalry = Object.values(civ.relations || {}).some((r) => isHostileRelation(r));
    const wantsTower = isTownOrUp || activeWarOrRivalry || civ.focus === 'military' || this.hasTradition(civ, 'vigilant_defense') || this.hasTradition(civ, 'fortify_rebuild');
    if (openSites < maxOpenSites && wantsTower && towers < maxTowers && civ.resources.wood >= towerWood && civ.resources.stone >= towerStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= towerWood;
        civ.resources.stone -= towerStone;
        queueSite('tower', spot);
      }
    }

    if (openSites < maxOpenSites && (civ.jobCounts.farmer || 0) > 0 && farms < maxFarms && civ.resources.wood >= farmWood) {
      const spot = this._findBuildSpot(civ, sim.worldMap, true);
      if (spot) {
        civ.resources.wood -= farmWood;
        queueSite('farm', spot);
      }
    }

    const pastures = civ.buildings.filter((b) => b.type === 'pasture').length;
    const maxPastures = pop >= 24 ? 2 : 1;
    const pastureWood = Math.round(10 * costMult);
    if (openSites < maxOpenSites && (isVillageOrUp || completedHouses >= 2) && pastures < maxPastures && civ.resources.wood >= pastureWood) {
      const hasNearbyLivestock = sim.entities.some((ent) => (
        ent.alive
        && (ent.species === SPECIES.COW || ent.species === SPECIES.PIG || ent.species === SPECIES.CHICKEN)
        && (ent.domesticatedCivId === civ.id || Math.hypot(ent.x - civ.centerX, ent.y - civ.centerY) <= civ.radius + 10)
      ));
      if (hasNearbyLivestock) {
        const spot = this._findBuildSpot(civ, sim.worldMap, true);
        if (spot) {
          civ.resources.wood -= pastureWood;
          queueSite('pasture', spot);
        }
      }
    }

    if (openSites < maxOpenSites && completedHouses >= granaryHouseReq && !hasGranary && civ.resources.wood >= granWood && civ.resources.stone >= granStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= granWood;
        civ.resources.stone -= granStone;
        queueSite('granary', spot);
      }
    }

    const stiltCount = civ.buildings.filter((b) => b.type === 'stilt_house').length;
    if (openSites < maxOpenSites && stiltCount < maxStiltHouses && houses < neededHouses + 1 && civ.resources.wood >= stiltWood) {
      const spot = this._findStiltHouseSpot(civ, sim.worldMap);
      if (spot) {
        civ.resources.wood -= stiltWood;
        queueSite('stilt_house', spot);
      }
    }

    const hasCampfire = civ.buildings.some((b) => b.type === 'campfire');
    if (openSites < maxOpenSites && !hasCampfire && (hall?.level || 1) >= 2 && civ.resources.wood >= 4) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false, 2.2);
      if (spot) {
        civ.resources.wood -= 4;
        queueSite('campfire', spot);
      }
    }

    const bridgesCount = civ.buildings.filter((b) => b.type === 'bridge').length;
    if (openSites < maxOpenSites && bridgesCount < 4 && civ.resources.wood >= bridgeWood) {
      const spot = this._findBridgeSpot(civ, sim.worldMap);
      if (spot) {
        civ.resources.wood -= bridgeWood;
        queueSite('bridge', spot);
      }
    }

    const wantsClinic = anyInfected || Boolean(civ.memories?.plague) || completedHouses >= 3;
    if (openSites < maxOpenSites && !hasClinic && wantsClinic && civ.resources.wood >= clinicWood && civ.resources.stone >= clinicStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= clinicWood;
        civ.resources.stone -= clinicStone;
        queueSite('clinic', spot);
      }
    }

    // Stage 3 (Thị trấn / Thành bang): Market, Windmills
    const marketCount = civ.buildings.filter((b) => b.type === 'market').length;
    if (openSites < maxOpenSites && isTownOrUp && marketCount < maxMarkets && civ.resources.wood >= marketWood && civ.resources.stone >= marketStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= marketWood;
        civ.resources.stone -= marketStone;
        queueSite('market', spot);
      }
    }

    const hasWell = civ.buildings.some((b) => b.type === 'well');
    if (openSites < maxOpenSites && !hasWell && civ.resources.wood >= wellWood && (civ.resources.stone || 0) >= wellStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false, 2.5);
      if (spot) {
        civ.resources.wood -= wellWood;
        civ.resources.stone -= wellStone;
        queueSite('well', spot);
      }
    }

    const windmillCount = civ.buildings.filter((b) => b.type === 'windmill').length;
    if (openSites < maxOpenSites && isTownOrUp && windmillCount < maxWindmills && farms >= 1 && civ.resources.wood >= windmillWood && (civ.resources.stone || 0) >= windmillStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, true);
      if (spot) {
        civ.resources.wood -= windmillWood;
        civ.resources.stone -= windmillStone;
        queueSite('windmill', spot);
      }
    }

    const hasTavern = civ.buildings.some((b) => b.type === 'tavern');
    if (openSites < maxOpenSites && isTownOrUp && !hasTavern && civ.resources.wood >= tavernWood && (civ.resources.stone || 0) >= tavernStone) {
      const spot = this._findBuildSpot(civ, sim.worldMap, false);
      if (spot) {
        civ.resources.wood -= tavernWood;
        civ.resources.stone -= tavernStone;
        queueSite('tavern', spot);
      }
    }
  }

  _adjustRelation(civA, civB, delta, sim = null) {
    if (!civA.relations[civB.id]) civA.relations[civB.id] = { status: 'peace', score: 0, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 };
    if (!civB.relations[civA.id]) civB.relations[civA.id] = { status: 'peace', score: 0, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 };

    const relAB = civA.relations[civB.id];
    const relBA = civB.relations[civA.id];
    const prevStatus = relAB.status;
    let nextScore = Math.max(-100, Math.min(100, relAB.score + delta));
    if ((relAB.truceTimer || 0) > 0 || (relBA.truceTimer || 0) > 0) {
      nextScore = Math.max(-30, nextScore);
    }
    const status = scoreToRelationStatus(nextScore);

    relAB.score = nextScore;
    relAB.status = status;
    relBA.score = nextScore;
    relBA.status = status;

    if (prevStatus === 'war' && status !== 'war') {
      this._endWarByTruce(civA, civB, sim);
      return;
    }

    if (sim?.eventHistory && status !== prevStatus) {
      let msg = null;
      if (status === 'allied') msg = `${civA.name} và ${civB.name} ký liên minh hợp tác`;
      else if (status === 'trade' && prevStatus === 'friendly') msg = `${civA.name} và ${civB.name} thiết lập hiệp ước thương mại`;
      else if (status === 'friendly' && (prevStatus === 'peace' || prevStatus === 'tense')) msg = `${civA.name} và ${civB.name} thiết lập quan hệ thân thiện`;
      else if (status === 'rivalry') msg = `${civA.name} và ${civB.name} bước vào thế đối đầu`;
      else if (status === 'war') msg = `${civA.name} và ${civB.name} nổ ra xung đột chiến tranh`;

      if (msg) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: `diplo_${status}`,
          text: msg,
          civId: civA.id,
        });
      }
    }
  }

  _endWarByTruce(civA, civB, sim) {
    const relAB = civA.relations[civB.id];
    const relBA = civB.relations[civA.id];
    const warsFought = Math.max(relAB?.warsFought || 0, relBA?.warsFought || 0) + 1;
    if (relAB) {
      relAB.warCycles = 0;
      relAB.truceTimer = 3;
      relAB.warsFought = warsFought;
    }
    if (relBA) {
      relBA.warCycles = 0;
      relBA.truceTimer = 3;
      relBA.warsFought = warsFought;
    }
    if (civA.campaign?.enemyId === civB.id) civA.campaign = null;
    if (civB.campaign?.enemyId === civA.id) civB.campaign = null;
    if (sim?.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'world',
        category: 'diplo_truce',
        text: `Hòa hợp chấm dứt chiến tranh giữa ${civA.name} và ${civB.name}; hai bên ký hiệp ước đình chiến`,
        civId: civA.id,
      });
    }
  }

  updateCampaigns(sim) {
    const active = this.getActiveCivs();
    for (const civ of active) {
      let enemy = null;
      let worstScore = Infinity;
      for (const other of active) {
        if (other.id === civ.id) continue;
        const rel = this.getRelation(civ.id, other.id);
        if (isAtWar(rel) && rel.score < worstScore) {
          worstScore = rel.score;
          enemy = other;
        }
      }

      if (enemy) {
        const ourPower = civ.memberIds.length + (civ.jobCounts?.guard || 0) * 2;
        const theirPower = enemy.memberIds.length + (enemy.jobCounts?.guard || 0) * 2;
        const attackMode = civ.focus === 'military' || ourPower >= theirPower;
        const t = attackMode ? 0.95 : 0.15;
        const rawTx = Math.floor(civ.centerX + (enemy.centerX - civ.centerX) * t);
        const rawTy = Math.floor(civ.centerY + (enemy.centerY - civ.centerY) * t);
        const hasDock = this.hasBuilding(civ, 'dock');
        const spot = hasDock ? { tx: rawTx, ty: rawTy } : sim.worldMap.findNearestWalkable(rawTx, rawTy, 6, false);
        civ.campaign = {
          enemyId: enemy.id,
          targetX: (spot ? spot.tx : rawTx) + 0.5,
          targetY: (spot ? spot.ty : rawTy) + 0.5,
          role: attackMode ? 'attack' : 'defend',
          allySupportFor: null,
        };
      } else {
        civ.campaign = null;
      }
    }

    // Allied intervention when an ally is at war
    for (const civ of active) {
      if (civ.campaign) continue;
      for (const other of active) {
        if (other.id === civ.id || !other.campaign || other.campaign.allySupportFor != null) continue;
        if (isAlliedRelation(this.getRelation(civ.id, other.id))) {
          const enemy = this.getCiv(other.campaign.enemyId);
          if (enemy && enemy.active && enemy.id !== civ.id) {
            civ.campaign = {
              enemyId: enemy.id,
              targetX: other.campaign.targetX,
              targetY: other.campaign.targetY,
              role: 'attack',
              allySupportFor: other.id,
            };
            break;
          }
        }
      }
    }
  }

  resolveWarPeace(civA, civB, sim) {
    if (!civA || !civB) return null;
    ensureCivResources(civA);
    ensureCivResources(civB);

    const powerA = civA.memberIds.length * 2 + (civA.jobCounts?.guard || 0) * 3 + (civA.stats?.skirmishes || 0);
    const powerB = civB.memberIds.length * 2 + (civB.jobCounts?.guard || 0) * 3 + (civB.stats?.skirmishes || 0);
    const winner = powerA >= powerB ? civA : civB;
    const loser = winner === civA ? civB : civA;

    winner.radius = Math.min(20, winner.radius + 2);
    loser.radius = Math.max(7, loser.radius - 2);
    this.invalidateTerritory();

    // Reparations leaving loser with safe floor
    for (const key of ['gold', 'iron', 'stone']) {
      const loserAmt = loser.resources[key] || 0;
      const rep = Math.min(Math.max(0, Math.floor(loserAmt - 2)), Math.floor(loserAmt * 0.25));
      if (rep > 0) {
        loser.resources[key] -= rep;
        winner.resources[key] = (winner.resources[key] || 0) + rep;
      }
    }

    // Refugee migration if loser has enough members
    if (loser.memberIds.length >= 5) {
      const thirdCiv = this.getActiveCivs().find((c) => (
        c.id !== winner.id && c.id !== loser.id && !isHostileRelation(this.getRelation(loser.id, c.id))
      ));
      for (const id of loser.memberIds) {
        const m = sim.entityById.get(id);
        if (!m || !m.alive || m.age < 15 || m.job === 'guard') continue;
        m.civId = thirdCiv ? thirdCiv.id : null;
        m.job = null;
        m.tradeMission = null;
        if (thirdCiv) {
          const rx = Math.floor(thirdCiv.centerX + (sim.rng() - 0.5) * 3);
          const ry = Math.floor(thirdCiv.centerY + (sim.rng() - 0.5) * 3);
          const spot = sim.worldMap.findNearestWalkable(rx, ry, 5, false);
          m.x = (spot ? spot.tx : Math.floor(thirdCiv.centerX)) + 0.5;
          m.y = (spot ? spot.ty : Math.floor(thirdCiv.centerY)) + 0.5;
        }
        break;
      }
    }

    civA.rebuildingTimer = 25;
    civB.rebuildingTimer = 25;
    civA.campaign = null;
    civB.campaign = null;

    const prevAB = civA.relations[civB.id] || {};
    const prevBA = civB.relations[civA.id] || {};
    const warsFought = Math.max(prevAB.warsFought || 0, prevBA.warsFought || 0) + 1;
    const tradesTogether = Math.max(prevAB.tradesTogether || 0, prevBA.tradesTogether || 0);
    civA.relations[civB.id] = { status: 'tense', score: -20, warCycles: 0, truceTimer: 3, warsFought, tradesTogether };
    civB.relations[civA.id] = { status: 'tense', score: -20, warCycles: 0, truceTimer: 3, warsFought, tradesTogether };

    if (sim?.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'world',
        category: 'diplo_peace_treaty',
        text: `Hòa ước kết thúc xung đột giữa ${winner.name} và ${loser.name}; hai bên bước vào tái thiết`,
        civId: winner.id,
      });
    }
    this.addMemory(loser, 'war_scar', sim, `${loser.name} gánh chịu tổn thất chiến tranh và quyết tâm tái thiết`);
    if ((winner.stats?.skirmishes || 0) >= 3) {
      this.addMemory(winner, 'war_scar', sim, `${winner.name} ghi nhớ bài học chiến tranh và củng cố phòng thủ`);
    }
    return { winnerId: winner.id, loserId: loser.id };
  }

  /**
   * Annexes a defeated civilization: remaining defenders fall, territory & buildings transfer to winner.
   */
  conquerCivilization(winner, loser, sim) {
    if (!winner || !loser || winner.id === loser.id || !loser.active) return null;
    ensureCivResources(winner);
    ensureCivResources(loser);

    for (const id of [...loser.memberIds]) {
      const m = sim?.entityById?.get(id);
      if (m && m.alive) {
        m.deathCause = 'tử trận khi thất thủ';
        m.alive = false;
        m.civId = null;
        m.job = null;
        m.tradeMission = null;
      }
    }
    loser.memberIds.length = 0;

    if (!Array.isArray(winner.annexedZones)) winner.annexedZones = [];
    winner.annexedZones.push({
      x: loser.centerX,
      y: loser.centerY,
      radius: Math.max(8, loser.radius),
      formerName: loser.name,
    });
    if (Array.isArray(loser.annexedZones) && loser.annexedZones.length > 0) {
      for (const z of loser.annexedZones) winner.annexedZones.push({ ...z });
    }
    winner.radius = Math.min(26, winner.radius + 2);

    const transferred = [];
    for (const b of (loser.buildings || [])) {
      if (!isBuildingComplete(b)) continue;
      if (b.type === 'hall') {
        transferred.push({
          ...b,
          id: this.nextBuildingId++,
          type: (b.level || 1) >= 2 ? 'tower' : 'house',
          level: (b.level || 1) >= 2 ? 1 : 2,
          built: true,
        });
      } else {
        transferred.push({ ...b, id: this.nextBuildingId++, built: true });
      }
    }
    for (const nb of transferred) winner.buildings.push(nb);
    loser.buildings = [];

    for (const key of ['food', 'wood', 'stone', 'coal', 'copper', 'iron', 'gold', 'crystal']) {
      const loot = Math.floor((loser.resources[key] || 0) * 0.6);
      if (loot > 0) {
        loser.resources[key] -= loot;
        winner.resources[key] = (winner.resources[key] || 0) + loot;
      }
    }

    loser.active = false;
    loser.campaign = null;
    loser.conqueredBy = winner.id;
    this.invalidateTerritory();
    if (winner.campaign?.enemyId === loser.id) winner.campaign = null;
    for (const other of this.civs.values()) {
      if (other.campaign?.enemyId === loser.id) other.campaign = null;
    }

    const msg = `⚔ ${winner.name} đã đánh bại và xóa sổ ${loser.name}, chiếm trọn lãnh thổ!`;
    if (sim?.eventHistory) {
      sim.eventHistory.record({
        year: sim.year,
        day: sim.day,
        scope: 'world',
        category: 'civ_conquered',
        text: msg,
        civId: winner.id,
      });
    }
    sim?.powerSystem?.showToast(msg, 4.5);
    this.addMemory(winner, 'prosperity', sim, `${winner.name} chinh phục vùng đất ${loser.name}`);
    return { winnerId: winner.id, loserId: loser.id, annexed: true };
  }

  _pickBestTrader(civ, sim) {
    if (!sim || !civ?.memberIds?.length) return null;
    let best = null;
    let bestScore = -Infinity;
    for (const id of civ.memberIds) {
      const m = sim.entityById.get(id);
      if (!m || !m.alive || m.age < 14) continue;
      const sc = (m.skills?.trading || 0) * 2 + m.traits.intellect + (civ.focus === 'trade' ? 1 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        best = m;
      }
    }
    return best;
  }

  _hasMarket(civ) {
    return Boolean(civ && civ.buildings?.some((b) => b.type === 'market' && isBuildingComplete(b)));
  }

  _recordTradeOutcome(civA, civB, sim) {
    civA.stats.tradesCompleted++;
    civB.stats.tradesCompleted++;
    if (civA.relations?.[civB.id]) {
      civA.relations[civB.id].tradesTogether = (civA.relations[civB.id].tradesTogether || 0) + 1;
    }
    if (civB.relations?.[civA.id]) {
      civB.relations[civA.id].tradesTogether = (civB.relations[civA.id].tradesTogether || 0) + 1;
    }
    if (!sim) return;
    if (civA.stats.tradesCompleted === 2 || civA.stats.tradesCompleted % 4 === 0) {
      this.addMemory(civA, 'prosperity', sim, `${civA.name} phát triển mạnh nhờ giao thương`);
    }
    if (civB.stats.tradesCompleted === 2 || civB.stats.tradesCompleted % 4 === 0) {
      this.addMemory(civB, 'prosperity', sim, `${civB.name} phát triển mạnh nhờ giao thương`);
    }
  }

  _pickTradeGoods(fromCiv, toCiv, cap, excludeType = null) {
    const keys = ['food', 'wood', ...MINERAL_KEYS];
    let bestKey = null;
    let bestScore = -Infinity;
    let bestAmount = 0;

    for (const k of keys) {
      if (k === excludeType) continue;
      const floor = TRADE_SAFE_FLOORS[k] ?? 2;
      const surplus = Math.floor((fromCiv.resources[k] || 0) - floor);
      if (surplus < 2) continue;
      const deficit = Math.max(0, 12 - (toCiv.resources[k] || 0));
      const score = surplus * 0.5 + deficit * 1.6;
      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
        bestAmount = Math.min(cap, surplus);
      }
    }
    return bestKey && bestAmount >= 2 ? { type: bestKey, amount: bestAmount } : null;
  }

  _findCoastalWaterNear(worldMap, x, y, maxR = 14) {
    if (!worldMap) return null;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let fallback = null;
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (!worldMap.inBounds(tx, ty)) continue;
          const t = worldMap.getTile(tx, ty);
          if (t !== TERRAIN.SHALLOW_WATER && t !== TERRAIN.DEEP_WATER) continue;
          if (!fallback) fallback = { x: tx + 0.5, y: ty + 0.5 };
          if (r >= 2 && r <= 4) return { x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
    return fallback;
  }

  _lineCrossesWater(worldMap, x0, y0, x1, y1) {
    if (!worldMap) return false;
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const tx = Math.floor(x0 + (x1 - x0) * f);
      const ty = Math.floor(y0 + (y1 - y0) * f);
      if (!worldMap.inBounds(tx, ty)) continue;
      const t = worldMap.getTile(tx, ty);
      if (t === TERRAIN.SHALLOW_WATER || t === TERRAIN.DEEP_WATER) return true;
    }
    return false;
  }

  planTradeMission(homeCiv, merchant, sim) {
    if (!homeCiv?.active || !merchant) return null;
    ensureCivResources(homeCiv);

    const candidates = this.getActiveCivs().filter((other) => (
      other.id !== homeCiv.id && !isHostileRelation(this.getRelation(homeCiv.id, other.id))
    ));
    if (candidates.length === 0) return null;

    let bestPartner = null;
    let bestRank = -Infinity;
    for (const other of candidates) {
      const rel = this.getRelation(homeCiv.id, other.id);
      const dist = Math.hypot(other.centerX - homeCiv.centerX, other.centerY - homeCiv.centerY);
      const rank = (isFriendlyRelation(rel) ? 40 : 0) + rel.score - dist * 0.35;
      if (rank > bestRank) {
        bestRank = rank;
        bestPartner = other;
      }
    }
    if (!bestPartner) return null;
    ensureCivResources(bestPartner);

    const cap = 6 + (this._hasMarket(homeCiv) ? 3 : 0) + Math.floor((merchant.skills?.trading || 0) * 0.8);
    const pick = this._pickTradeGoods(homeCiv, bestPartner, cap);
    if (!pick) return null;

    const homeDock = homeCiv.buildings?.find((b) => b.type === 'dock' && isBuildingComplete(b));
    const partnerDock = bestPartner.buildings?.find((b) => b.type === 'dock' && isBuildingComplete(b));
    let seaRoute = false;
    let seaWaypoint = null;
    if ((homeDock || partnerDock) && sim?.worldMap) {
      const hx = homeDock ? homeDock.tx + 0.5 : homeCiv.centerX;
      const hy = homeDock ? homeDock.ty + 0.5 : homeCiv.centerY;
      const px = partnerDock ? partnerDock.tx + 0.5 : bestPartner.centerX;
      const py = partnerDock ? partnerDock.ty + 0.5 : bestPartner.centerY;
      const crossesWater = this._lineCrossesWater(sim.worldMap, hx, hy, px, py);
      const homeWater = this._findCoastalWaterNear(sim.worldMap, hx, hy, 14);
      const partnerWater = this._findCoastalWaterNear(sim.worldMap, px, py, 14);
      if (crossesWater || (homeWater && partnerWater)) {
        seaRoute = true;
        const midX = (hx + px) * 0.5;
        const midY = (hy + py) * 0.5;
        seaWaypoint = this._findCoastalWaterNear(sim.worldMap, midX, midY, 12) || homeWater || partnerWater;
      }
    }

    return {
      targetCivId: bestPartner.id,
      phase: 'pickup',
      sendType: pick.type,
      sendAmount: pick.amount,
      returnType: null,
      returnAmount: 0,
      seaRoute,
      seaWaypoint,
      passedWaypoint: false,
      timer: seaRoute ? 48 : 24,
    };
  }

  loadOutboundTrade(merchant, homeCiv) {
    const m = merchant?.tradeMission;
    if (!m || !homeCiv?.resources) return false;
    const avail = homeCiv.resources[m.sendType] || 0;
    const amt = Math.min(m.sendAmount, Math.floor(avail));
    if (amt < 2) {
      merchant.tradeMission = null;
      return false;
    }
    homeCiv.resources[m.sendType] -= amt;
    m.sendAmount = amt;
    m.phase = 'outbound';
    m.passedWaypoint = false;
    m.timer = m.seaRoute ? 48 : 26;
    merchant.carryType = m.sendType;
    merchant.carryAmount = amt;
    return true;
  }

  executeMerchantExchange(merchant, homeCiv, targetCiv, sim) {
    const m = merchant?.tradeMission;
    if (!m || !homeCiv || !targetCiv) return false;
    ensureCivResources(homeCiv);
    ensureCivResources(targetCiv);

    const marketMult = (this._hasMarket(homeCiv) || this._hasMarket(targetCiv)) ? 1.1 : 1;
    const cultureMult = (homeCiv.culture === 'merchant_league' || targetCiv.culture === 'merchant_league') ? 1.15 : 1;
    const wonderMult = ((hasCompletedWonder(homeCiv) && homeCiv.culture === 'merchant_league')
      || (hasCompletedWonder(targetCiv) && targetCiv.culture === 'merchant_league')) ? 1.25 : 1;
    const mult = getEffectiveTradeMultiplier(merchant) * marketMult * cultureMult * wonderMult;
    const delivered = m.sendAmount + Math.max(0, Math.round(m.sendAmount * (mult - 1)));
    targetCiv.resources[m.sendType] = (targetCiv.resources[m.sendType] || 0) + delivered;

    const cap = 6 + (this._hasMarket(homeCiv) ? 3 : 0) + Math.floor((merchant.skills?.trading || 0) * 0.8);
    const ret = this._pickTradeGoods(targetCiv, homeCiv, cap, m.sendType);
    if (ret) {
      targetCiv.resources[ret.type] -= ret.amount;
      m.returnType = ret.type;
      m.returnAmount = ret.amount;
      merchant.carryType = ret.type;
      merchant.carryAmount = ret.amount;
    } else {
      m.returnType = null;
      m.returnAmount = 0;
      merchant.carryType = null;
      merchant.carryAmount = 0;
    }

    m.phase = 'inbound';
    m.passedWaypoint = false;
    m.timer = m.seaRoute ? 48 : 26;
    this._recordTradeOutcome(homeCiv, targetCiv, sim);
    this._adjustRelation(homeCiv, targetCiv, 2, sim);

    const lvRes = gainSkillXp(merchant, 'trading', 0.1, homeCiv.focus === 'trade' ? 1.2 : 1);
    if (lvRes && lvRes.leveledUp && isSkillMilestone(lvRes.newLevel) && sim?.familySystem) {
      sim.familySystem.recordSkillMilestone(merchant, 'trading', lvRes.newLevel, sim.year, sim.day, sim);
    }
    return true;
  }

  completeMerchantReturn(merchant, homeCiv, sim) {
    const m = merchant?.tradeMission;
    if (!homeCiv) return;
    ensureCivResources(homeCiv);

    if (m?.returnType && m.returnAmount > 0) {
      const marketBonus = this._hasMarket(homeCiv) ? 1 : 0;
      const skillBonus = Math.floor((merchant.skills?.trading || 0) * 0.25);
      homeCiv.resources[m.returnType] = (homeCiv.resources[m.returnType] || 0) + m.returnAmount + marketBonus + skillBonus;
      const lvRes = gainSkillXp(merchant, 'trading', 0.06, homeCiv.focus === 'trade' ? 1.2 : 1);
      if (lvRes && lvRes.leveledUp && isSkillMilestone(lvRes.newLevel) && sim?.familySystem) {
        sim.familySystem.recordSkillMilestone(merchant, 'trading', lvRes.newLevel, sim.year, sim.day, sim);
      }
    } else if (merchant.carryType && merchant.carryAmount > 0) {
      homeCiv.resources[merchant.carryType] = (homeCiv.resources[merchant.carryType] || 0) + merchant.carryAmount;
    }

    merchant.tradeMission = null;
    merchant.carryType = null;
    merchant.carryAmount = 0;
  }

  _tryTradePair(civA, civB, sim = null) {
    ensureCivResources(civA);
    ensureCivResources(civB);
    const keys = ['food', 'wood', ...MINERAL_KEYS];
    const highThreshold = { food: 42, wood: 24, stone: 12, coal: 10, copper: 10, iron: 10, gold: 6, crystal: 6 };
    const lowThreshold = { food: 24, wood: 14, stone: 6, coal: 3, copper: 3, iron: 3, gold: 2, crystal: 2 };
    const openBonus = (this.hasTradition(civA, 'open_trade') || this.hasTradition(civB, 'open_trade'));
    const getBarterAmount = (kGive, kTake) => (
      (kGive === 'gold' || kGive === 'crystal' || kTake === 'gold' || kTake === 'crystal')
        ? 3
        : (kGive === 'copper' || kGive === 'iron' || kGive === 'coal' || kTake === 'copper' || kTake === 'iron' || kTake === 'coal')
          ? 4
          : (openBonus ? 10 : 6)
    );
    const aidAmount = openBonus ? 12 : 8;
    const traderA = this._pickBestTrader(civA, sim);
    const traderB = this._pickBestTrader(civB, sim);
    const mult = (getEffectiveTradeMultiplier(traderA) + getEffectiveTradeMultiplier(traderB)) * 0.5;

    const onTradeDone = () => {
      this._recordTradeOutcome(civA, civB, sim);
      for (const trader of [traderA, traderB]) {
        if (!trader || !sim) continue;
        const lvRes = gainSkillXp(trader, 'trading', 0.08, trader.civId && this.getCiv(trader.civId)?.focus === 'trade' ? 1.2 : 1);
        if (lvRes && lvRes.leveledUp && isSkillMilestone(lvRes.newLevel) && sim.familySystem) {
          sim.familySystem.recordSkillMilestone(trader, 'trading', lvRes.newLevel, sim.year, sim.day, sim);
        }
      }
    };

    for (const kGive of keys) {
      if (civA.resources[kGive] < highThreshold[kGive]) continue;
      for (const kTake of keys) {
        if (kTake === kGive) continue;
        if (civB.resources[kTake] >= highThreshold[kTake] && civA.resources[kTake] <= lowThreshold[kTake]) {
          const amt = Math.min(getBarterAmount(kGive, kTake), civA.resources[kGive], civB.resources[kTake]);
          if (amt <= 0) continue;
          const profit = Math.max(0, Math.round(amt * (mult - 1)));
          civA.resources[kGive] -= amt;
          civB.resources[kGive] += amt + profit;
          civB.resources[kTake] -= amt;
          civA.resources[kTake] += amt + profit;
          onTradeDone();
          return true;
        }
      }
    }

    // One-way aid / barter when trade partners share surplus food or wood
    if (civA.resources.food >= 45 && civB.resources.food <= 20) {
      const aidGain = aidAmount + Math.max(0, Math.round(aidAmount * (mult - 1)));
      civA.resources.food -= aidAmount;
      civB.resources.food += aidGain;
      onTradeDone();
      return true;
    }
    if (civB.resources.food >= 45 && civA.resources.food <= 20) {
      const aidGain = aidAmount + Math.max(0, Math.round(aidAmount * (mult - 1)));
      civB.resources.food -= aidAmount;
      civA.resources.food += aidGain;
      onTradeDone();
      return true;
    }
    return false;
  }

  _getRareWealth(civ, worldMap, simTime = 0) {
    ensureCivResources(civ);
    const r = civ.resources;
    const stockpiled = (r.copper || 0) + (r.iron || 0) + (r.gold || 0) + (r.crystal || 0);
    const env = this._getCachedSurvey(civ, worldMap, simTime);
    return stockpiled + env.rareMinerals;
  }

  updateDiplomacy(sim) {
    const active = this.getActiveCivs();
    const wealth = new Map();
    for (const c of active) {
      wealth.set(c.id, this._getRareWealth(c, sim.worldMap, sim.worldTime || 0));
    }

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const dist = Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY);
        const curRel = this.getRelation(a.id, b.id);
        if ((curRel.truceTimer || 0) > 0) {
          curRel.truceTimer = Math.max(0, curRel.truceTimer - 1);
          if (b.relations[a.id]) b.relations[a.id].truceTimer = curRel.truceTimer;
        }

        let delta = 0;
        if (a.focus === 'trade' || b.focus === 'trade') delta += 4;
        if (a.focus === 'agriculture' && b.focus === 'agriculture') delta += 3;
        if (this.hasTradition(a, 'open_trade') || this.hasTradition(b, 'open_trade')) delta += 3;
        if (a.culture === 'merchant_league' || b.culture === 'merchant_league') delta += 2;
        if (this.hasBuilding(a, 'tavern') || this.hasBuilding(b, 'tavern')) delta += 2;
        if ((hasCompletedWonder(a) && a.culture === 'merchant_league') || (hasCompletedWonder(b) && b.culture === 'merchant_league')) delta += 2;
        if (isAlliedRelation(curRel)) delta += 2;
        if (a.focus === 'military' || b.focus === 'military') delta -= 4;
        if (a.culture === 'martial_order' || b.culture === 'martial_order') delta -= 2;
        if (dist < a.radius + b.radius + 8) delta -= 5;
        if ((this.hasTradition(a, 'vigilant_defense') || this.hasTradition(b, 'vigilant_defense')) && dist < a.radius + b.radius + 14) {
          delta -= 2;
        }
        const wa = wealth.get(a.id) || 0;
        const wb = wealth.get(b.id) || 0;
        if (dist < a.radius + b.radius + 18 && ((wa >= 10 && wb <= 2) || (wb >= 10 && wa <= 2))) {
          delta -= 4;
        }
        const winterFoodGap = sim.season === 'winter';
        if ((a.resources.food <= 12 && b.resources.food >= 45) || (b.resources.food <= 12 && a.resources.food >= 45)) {
          if (curRel.score < 15) delta -= winterFoodGap ? 6 : 4;
          else if (winterFoodGap) delta += 2;
        }
        if (curRel.score < 0 && (a.memories?.attack || b.memories?.attack)) {
          delta -= 2;
        }
        if ((curRel.tradesTogether || 0) >= 3) {
          delta += 2;
        }
        if ((curRel.warsFought || 0) >= 1 && curRel.score < 10) {
          delta -= 1;
        }
        if (curRel.score < -25 && (this.hasTradition(a, 'fortify_rebuild') || this.hasTradition(b, 'fortify_rebuild'))) {
          delta += 2;
        }
        delta += Math.round((sim.rng() - 0.45) * 6);

        this._adjustRelation(a, b, delta, sim);

        const rel = this.getRelation(a.id, b.id);
        if (isAtWar(rel)) {
          rel.warCycles = (rel.warCycles || 0) + 1;
          if (b.relations[a.id]) b.relations[a.id].warCycles = rel.warCycles;
          const powerA = a.memberIds.length * 2 + (a.jobCounts?.guard || 0) * 3 + (a.stats?.skirmishes || 0);
          const powerB = b.memberIds.length * 2 + (b.jobCounts?.guard || 0) * 3 + (b.stats?.skirmishes || 0);
          const winner = powerA >= powerB ? a : b;
          const loser = winner === a ? b : a;
          const pWin = Math.max(powerA, powerB);
          const pLose = Math.max(1, Math.min(powerA, powerB));

          if (a.memberIds.length <= 3 && b.memberIds.length >= a.memberIds.length + 2) {
            this.conquerCivilization(b, a, sim);
          } else if (b.memberIds.length <= 3 && a.memberIds.length >= b.memberIds.length + 2) {
            this.conquerCivilization(a, b, sim);
          } else if (rel.warCycles >= 4) {
            let peaceChance = 0.45;
            if (this.hasTradition(a, 'fortify_rebuild') || this.hasTradition(b, 'fortify_rebuild')) peaceChance += 0.25;
            if (a.focus === 'military' || b.focus === 'military' || a.culture === 'martial_order' || b.culture === 'martial_order') peaceChance -= 0.25;
            if (rel.score <= -80) peaceChance -= 0.2;
            if (pWin / pLose >= 1.6) peaceChance -= 0.25;

            if (sim.rng() < peaceChance && a.memberIds.length >= 4 && b.memberIds.length >= 4) {
              this.resolveWarPeace(a, b, sim);
            } else if (rel.warCycles >= 6 && (pWin >= pLose * 1.4 || loser.memberIds.length <= 4)) {
              this.conquerCivilization(winner, loser, sim);
            } else if (rel.warCycles === 4 && sim?.eventHistory) {
              sim.eventHistory.record({
                year: sim.year,
                day: sim.day,
                scope: 'world',
                category: 'diplo_peace_failed',
                text: `${a.name} và ${b.name} đàm phán hòa bình bất thành — chiến tranh tiếp tục leo thang!`,
                civId: a.id,
              });
            }
          }
        } else {
          rel.warCycles = 0;
          if (b.relations[a.id]) b.relations[a.id].warCycles = 0;
          if (isFriendlyRelation(rel)) {
            this._tryTradePair(a, b, sim);
          }
        }
      }
    }

    this._checkEcologyMemory(sim, active);
  }

  _checkEcologyMemory(sim, activeCivs = null) {
    if (!sim?.spatialGrid) return;
    const active = activeCivs || this.getActiveCivs();
    for (const civ of active) {
      if ((civ.jobCounts?.hunter || 0) === 0 || this.hasTradition(civ, 'conservation')) continue;
      const nearbyPrey = sim.spatialGrid.queryRadius(
        civ.centerX,
        civ.centerY,
        civ.radius + 10,
        (e) => e.alive && isHuntablePrey(e.species),
      );
      if (nearbyPrey.length <= 2) {
        this.addMemory(civ, 'eco_decline', sim, `Muông thú quanh ${civ.name} suy giảm mạnh`);
      }
    }

    if ((sim.tickCount || 0) > 20 && sim.eventHistory) {
      for (const sp of ANIMAL_SPECIES) {
        const cfg = SPECIES_REGISTRY[sp];
        if (cfg.locomotion !== 'land') continue;
        if ((sim.counts?.[sp] || 0) === 0 && !this._extinctLogged.has(sp)) {
          this._extinctLogged.add(sp);
          sim.eventHistory.record({
            year: sim.year,
            day: sim.day,
            scope: 'world',
            category: `eco_extinct_${sp}`,
            text: `Loài ${cfg.label} đã biến mất khỏi tự nhiên`,
          });
        }
      }
    }
  }
}
