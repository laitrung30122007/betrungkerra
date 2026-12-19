import { ensureCivResources } from '../sim/civilization.js';
import { getSeasonForDay } from '../sim/climate.js';
import { computeBaseSurvivalInstinct, normalizeAiState } from '../sim/entity.js';
import { normalizeSpecies, SPECIES, SPECIES_REGISTRY } from '../sim/species.js';
import { SKILL_KEYS } from '../sim/traits.js';

export const SAVE_VERSION = 3;
export const LOCAL_STORAGE_KEY = 'genesis_save_v3';
export const LEGACY_V2_STORAGE_KEY = 'genesis_save_v2';
export const LEGACY_STORAGE_KEY = 'genesis_save_v1';

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 4096;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function cloneJson(val) {
  return JSON.parse(JSON.stringify(val));
}

/**
 * Validates and upgrades v1 snapshots into v2 schema structure.
 */
export function migrateSaveData(rawData) {
  if (!rawData || (rawData.version !== 1 && rawData.version !== 2 && rawData.version !== SAVE_VERSION) || !rawData.world || !rawData.sim) {
    throw new Error('Tệp lưu không hợp lệ hoặc sai phiên bản.');
  }
  const data = cloneJson(rawData);
  if (rawData.version < SAVE_VERSION) {
    data.migratedFrom = rawData.version;
    data.version = SAVE_VERSION;
  }
  if (!Number.isFinite(data.sim.tickCount)) data.sim.tickCount = 0;
  if (!data.sim.season) data.sim.season = getSeasonForDay(data.sim.day || 1);
  if (!data.sim.weather) data.sim.weather = 'clear';
  if (!Number.isFinite(data.sim.weatherTimer)) data.sim.weatherTimer = 14;
  if (!data.civs) data.civs = {};
  if (!Array.isArray(data.civs.extinctLogged)) data.civs.extinctLogged = [];
  return data;
}

/**
 * Serializes full world state into an ID-based v2 JSON snapshot.
 */
export function serializeWorld({ worldMap, sim, camera }, { detach = true } = {}) {
  const foodBytes = new Uint8Array(worldMap.food.length);
  for (let i = 0; i < worldMap.food.length; i++) {
    foodBytes[i] = Math.max(0, Math.min(255, Math.round(worldMap.food[i])));
  }
  const snap = detach ? cloneJson : (v) => v;

  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    world: {
      width: worldMap.width,
      height: worldMap.height,
      seed: worldMap.seed,
      tilesB64: bytesToBase64(worldMap.tiles),
      foodB64: bytesToBase64(foodBytes),
      mineralTypeB64: bytesToBase64(worldMap.mineralType),
      mineralAmountB64: bytesToBase64(worldMap.mineralAmount),
      bridgesB64: bytesToBase64(worldMap.bridges),
      treeTypeB64: bytesToBase64(worldMap.treeType),
      treeWoodB64: bytesToBase64(worldMap.treeWood),
    },
    sim: {
      worldTime: sim.worldTime,
      day: sim.day,
      year: sim.year,
      season: sim.season || getSeasonForDay(sim.day),
      weather: sim.weather || 'clear',
      weatherTimer: Number.isFinite(sim.weatherTimer) ? sim.weatherTimer : 14,
      speed: sim.speed,
      tickCount: sim.tickCount || 0,
      nextEntityId: sim.nextEntityId,
      totalBirths: sim.totalBirths,
      totalDeaths: sim.totalDeaths,
      entities: snap(sim.entities),
      archivedEntities: snap([...sim.archivedEntities.entries()]),
      carcasses: snap(sim.carcasses || []),
      nextCarcassId: sim.nextCarcassId || 1,
    },
    family: {
      nextLineageId: sim.familySystem.nextLineageId,
      lineages: snap([...sim.familySystem.lineages.entries()]),
    },
    civs: {
      nextCivId: sim.civManager.nextCivId,
      nextBuildingId: sim.civManager.nextBuildingId,
      civs: snap([...sim.civManager.civs.entries()]),
      extinctLogged: [...(sim.civManager._extinctLogged || [])],
    },
    history: {
      nextEventId: sim.eventHistory.nextEventId,
      events: snap(sim.eventHistory.events),
      legends: snap(sim.eventHistory.legends),
    },
    powers: {
      unlockedMilestones: [...sim.powerSystem.unlockedMilestones],
      unlockedPowers: [...sim.powerSystem.unlockedPowers],
      castsCount: sim.powerSystem.castsCount,
      cooldowns: snap(sim.powerSystem.cooldowns || {}),
    },
    camera: {
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
    },
  };
}

/**
 * Validates, auto-migrates v1 saves if needed, and restores a snapshot into live systems.
 */
export function deserializeWorld(rawData, { worldMap, sim, camera }) {
  const data = migrateSaveData(rawData);

  const w = data.world.width;
  const h = data.world.height;
  if (w !== worldMap.width || h !== worldMap.height) {
    throw new Error(`Kích thước bản đồ (${w}x${h}) không khớp với thế giới hiện tại.`);
  }

  const tiles = base64ToBytes(data.world.tilesB64);
  const foodBytes = base64ToBytes(data.world.foodB64);
  if (tiles.length !== w * h || foodBytes.length !== w * h) {
    throw new Error('Dữ liệu bản đồ trong tệp lưu bị hỏng.');
  }

  worldMap.seed = data.world.seed >>> 0;
  worldMap.tiles.set(tiles);
  for (let i = 0; i < foodBytes.length; i++) {
    worldMap.food[i] = foodBytes[i];
  }
  if (data.world.mineralTypeB64 && data.world.mineralAmountB64) {
    const mTypes = base64ToBytes(data.world.mineralTypeB64);
    const mAmounts = base64ToBytes(data.world.mineralAmountB64);
    if (mTypes.length === w * h && mAmounts.length === w * h) {
      worldMap.mineralType.set(mTypes);
      worldMap.mineralAmount.set(mAmounts);
    } else {
      worldMap.generateMinerals(worldMap.seed);
    }
  } else {
    worldMap.generateMinerals(worldMap.seed);
  }
  if (data.world.bridgesB64) {
    const bBytes = base64ToBytes(data.world.bridgesB64);
    if (bBytes.length === w * h) {
      worldMap.bridges.set(bBytes);
    } else {
      worldMap.bridges.fill(0);
    }
  } else {
    worldMap.bridges.fill(0);
  }
  if (data.world.treeTypeB64 && data.world.treeWoodB64) {
    const ttBytes = base64ToBytes(data.world.treeTypeB64);
    const twBytes = base64ToBytes(data.world.treeWoodB64);
    if (ttBytes.length === w * h && twBytes.length === w * h) {
      worldMap.treeType.set(ttBytes);
      worldMap.treeWood.set(twBytes);
    } else {
      worldMap.generateTrees(worldMap.seed);
    }
  } else {
    worldMap.generateTrees(worldMap.seed);
  }
  worldMap.invalidateMineralStats();
  worldMap.dirtyTiles.clear();
  worldMap.dirtyAll = true;

  const s = data.sim;
  sim.worldTime = Number(s.worldTime) || 0;
  sim.day = Number(s.day) || 1;
  sim.year = Number(s.year) || 1;
  sim.season = s.season || getSeasonForDay(sim.day);
  sim.weather = s.weather || 'clear';
  sim.weatherTimer = Number.isFinite(s.weatherTimer) ? s.weatherTimer : 14;
  sim.speed = Number.isFinite(s.speed) ? s.speed : 1;
  sim.nextEntityId = Number(s.nextEntityId) || 1;
  sim.totalBirths = Number(s.totalBirths) || 0;
  sim.totalDeaths = Number(s.totalDeaths) || 0;
  sim.tickCount = Number(s.tickCount) || 0;

  sim.entities = cloneJson(s.entities || []);
  sim.entityById.clear();
  const counts = {};
  for (const id of Object.keys(SPECIES_REGISTRY)) {
    counts[id] = 0;
  }
  let totalAnimals = 0;
  for (const e of sim.entities) {
    if (!e.alive) continue;
    e.species = normalizeSpecies(e.species);
    e.state = normalizeAiState(e.state);
    if (!Number.isFinite(e.baseSurvivalInstinct)) {
      e.baseSurvivalInstinct = computeBaseSurvivalInstinct(e.species, e.traits);
    }
    if (!Number.isFinite(e.survivalInstinct)) e.survivalInstinct = e.baseSurvivalInstinct;
    if (!Number.isFinite(e.chaseTimer)) e.chaseTimer = 0;
    if (!Number.isFinite(e.huntCooldown)) e.huntCooldown = 0;
    if (!Number.isFinite(e.fleeTimer)) e.fleeTimer = 0;
    if (!Number.isFinite(e.stuckTimer)) e.stuckTimer = 0;
    if (e.targetCarcassId === undefined) e.targetCarcassId = null;
    if (e.combatMode === undefined) e.combatMode = null;
    if (e.pregnantTimer == null) e.pregnantTimer = 0;
    if (e.pregnantMateId === undefined) e.pregnantMateId = null;
    if (e.domesticatedCivId === undefined) e.domesticatedCivId = null;
    if (e.mineTargetTx === undefined) e.mineTargetTx = null;
    if (e.mineTargetTy === undefined) e.mineTargetTy = null;
    if (e.tool === undefined) e.tool = null;
    if (e.buildTargetId === undefined) e.buildTargetId = null;
    if (e.tradeMission === undefined) e.tradeMission = null;
    if (e.workResource === undefined) e.workResource = null;
    if (e.workJob === undefined) e.workJob = null;
    if (e.inBoat === undefined) e.inBoat = false;
    if (e.infected === undefined) e.infected = false;
    if (!Number.isFinite(e.diseaseTimer)) e.diseaseTimer = 0;
    if (!Number.isFinite(e.immunityTimer)) e.immunityTimer = 0;
    if (e.job === 'woodcutter') e.job = 'forager';
    if (e.species === SPECIES.HUMAN) {
      e.variant = (((Number(e.variant) | 0) % 4) + 4) % 4;
      if (!e.skills) e.skills = {};
      for (const sk of SKILL_KEYS) {
        if (typeof e.skills[sk] !== 'number') e.skills[sk] = 0;
      }
    }
    sim.entityById.set(e.id, e);
    counts[e.species] = (counts[e.species] || 0) + 1;
    if (e.species !== SPECIES.HUMAN) totalAnimals++;
  }
  sim.counts = counts;
  sim.totalAnimals = totalAnimals;

  sim.archivedEntities.clear();
  for (const [id, rec] of (s.archivedEntities || [])) {
    const cloned = cloneJson(rec);
    cloned.species = normalizeSpecies(cloned.species);
    sim.archivedEntities.set(id, cloned);
  }
  sim.carcasses = [];
  sim.carcassById.clear();
  sim.nextCarcassId = Number(s.nextCarcassId) || 1;
  for (const rawC of (s.carcasses || [])) {
    if (!rawC || !Number.isFinite(rawC.meat) || rawC.meat <= 0) continue;
    const c = cloneJson(rawC);
    if (!Number.isFinite(c.id)) c.id = sim.nextCarcassId++;
    if (c.id >= sim.nextCarcassId) sim.nextCarcassId = c.id + 1;
    if (!Number.isFinite(c.ttl)) c.ttl = 30;
    sim.carcasses.push(c);
    sim.carcassById.set(c.id, c);
  }
  sim._rebuildSpatialGrid();

  const fam = data.family || {};
  sim.familySystem.reset();
  sim.familySystem.nextLineageId = Number(fam.nextLineageId) || 1;
  for (const [id, lin] of (fam.lineages || [])) {
    sim.familySystem.lineages.set(id, cloneJson(lin));
  }

  const civsData = data.civs || {};
  sim.civManager.reset();
  sim.civManager.nextCivId = Number(civsData.nextCivId) || 1;
  sim.civManager.nextBuildingId = Number(civsData.nextBuildingId) || 1;
  sim.civManager._extinctLogged = new Set(civsData.extinctLogged || []);
  for (const [id, civ] of (civsData.civs || [])) {
    const restored = cloneJson(civ);
    ensureCivResources(restored);
    sim.civManager.civs.set(id, restored);
  }

  const hist = data.history || {};
  sim.eventHistory.reset();
  sim.eventHistory.nextEventId = Number(hist.nextEventId) || 1;
  sim.eventHistory.events = cloneJson(hist.events || []);
  sim.eventHistory.legends = cloneJson(hist.legends || []);

  const pwr = data.powers || {};
  sim.powerSystem.reset();
  sim.powerSystem.unlockedMilestones = new Set(pwr.unlockedMilestones || ['m_genesis']);
  sim.powerSystem.unlockedPowers = new Set(pwr.unlockedPowers || ['rain']);
  sim.powerSystem.castsCount = Number(pwr.castsCount) || 0;
  if (pwr.cooldowns && typeof pwr.cooldowns === 'object') {
    for (const [pid, cd] of Object.entries(pwr.cooldowns)) {
      const val = Number(cd);
      if (Number.isFinite(val) && val > 0) sim.powerSystem.cooldowns[pid] = val;
    }
  }

  if (data.camera && camera) {
    const cx = Number(data.camera.x);
    const cy = Number(data.camera.y);
    const cz = Number(data.camera.zoom);
    if (Number.isFinite(cx)) camera.x = cx;
    if (Number.isFinite(cy)) camera.y = cy;
    if (Number.isFinite(cz)) {
      camera.zoom = Math.max(camera.minZoom ?? 0.25, Math.min(camera.maxZoom ?? 6, cz));
    }
    camera.clampPosition();
  }
  return { version: rawData.version, migrated: rawData.version < SAVE_VERSION };
}

export function saveToLocalStorage(ctx) {
  try {
    const payload = serializeWorld(ctx, { detach: false });
    const json = JSON.stringify(payload);
    localStorage.setItem(LOCAL_STORAGE_KEY, json);
    return { ok: true, bytes: json.length, savedAt: payload.savedAt, version: SAVE_VERSION };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function readRawLocalSave() {
  const v3 = localStorage.getItem(LOCAL_STORAGE_KEY);
  if (v3) return v3;
  const v2 = localStorage.getItem(LEGACY_V2_STORAGE_KEY);
  if (v2) return v2;
  return localStorage.getItem(LEGACY_STORAGE_KEY);
}

export function loadFromLocalStorage(ctx) {
  try {
    const raw = readRawLocalSave();
    if (!raw) return { ok: false, error: 'Chưa có bản lưu nhanh trong trình duyệt.' };
    const data = JSON.parse(raw);
    const res = deserializeWorld(data, ctx);
    return { ok: true, savedAt: data.savedAt, migrated: res.migrated };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export function getLocalSaveMeta() {
  try {
    const raw = readRawLocalSave();
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || (data.version !== 1 && data.version !== 2 && data.version !== SAVE_VERSION) || !data.sim) return null;
    return {
      version: data.version,
      migrated: data.version < SAVE_VERSION,
      savedAt: data.savedAt,
      year: data.sim.year,
      day: data.sim.day,
      entityCount: Array.isArray(data.sim.entities) ? data.sim.entities.length : 0,
      bytes: raw.length,
    };
  } catch {
    return null;
  }
}

export function exportWorldFile(ctx) {
  const payload = serializeWorld(ctx, { detach: false });
  const json = JSON.stringify(payload);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `genesis-v${SAVE_VERSION}-nam${ctx.sim.year}-ngay${ctx.sim.day}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true, bytes: json.length };
}

export async function importWorldFile(file, ctx) {
  const text = await file.text();
  const data = JSON.parse(text);
  const res = deserializeWorld(data, ctx);
  return { ok: true, savedAt: data.savedAt, migrated: res.migrated };
}
