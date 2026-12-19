import { createRng } from '../world/noise.js';
import { TERRAIN } from '../world/terrain.js';
import { updateEntityBehavior } from './behavior.js';
import { CivManager } from './civilization.js';
import { DAYS_PER_YEAR, getClimateModifiers, getSeasonForDay, pickWeatherForSeason } from './climate.js';
import { createEntity, SPECIES } from './entity.js';
import { EventHistory } from './eventHistory.js';
import { FamilySystem } from './family.js';
import { PowerProgressionSystem } from './powers.js';
import { SpatialGrid } from './spatialGrid.js';
import {
  ANIMAL_SPECIES,
  canTraverseTile,
  getSpeciesConfig,
  normalizeSpecies,
  SPECIES_REGISTRY,
} from './species.js';

export const MAX_POPULATION = Object.fromEntries(
  Object.values(SPECIES_REGISTRY).map((cfg) => [cfg.id, cfg.softCap]),
);

function createEmptyCounts() {
  const counts = {};
  for (const id of Object.keys(SPECIES_REGISTRY)) {
    counts[id] = 0;
  }
  return counts;
}

/**
 * Coordinates entities, spatial queries, world clock, and fixed-step updates.
 */
export class SimulationEngine {
  constructor(worldMap, seed = 1) {
    this.worldMap = worldMap;
    this.rng = createRng(seed ^ 0x517cc1b7);
    this.spatialGrid = new SpatialGrid(worldMap.width, worldMap.height, 8);
    this.entities = [];
    this.entityById = new Map();
    this.archivedEntities = new Map();
    this.carcasses = [];
    this.carcassById = new Map();
    this.nextCarcassId = 1;
    this.familySystem = new FamilySystem();
    this.civManager = new CivManager();
    this.eventHistory = new EventHistory();
    this.powerSystem = new PowerProgressionSystem();
    this.nextEntityId = 1;
    this.worldTime = 0;
    this.day = 1;
    this.year = 1;
    this.season = getSeasonForDay(1);
    this.weather = 'clear';
    this.weatherTimer = 14;
    this.speed = 1;
    this.lastTickMs = 0;
    this.tickCount = 0;
    this.viewportBounds = null;
    this.counts = createEmptyCounts();
    this.totalAnimals = 0;
    this.totalBirths = 0;
    this.totalDeaths = 0;
  }

  initEmptyWorld() {
    this.eventHistory.record({
      year: this.year,
      day: this.day,
      scope: 'world',
      category: 'genesis',
      text: 'Thế giới GENESIS được khai sinh',
    });
    this._rebuildSpatialGrid();
  }

  reset(seed = Date.now(), { spawnEcosystem = false } = {}) {
    this.rng = createRng(seed ^ 0x517cc1b7);
    this.entities.length = 0;
    this.entityById.clear();
    this.archivedEntities.clear();
    this.carcasses.length = 0;
    this.carcassById.clear();
    this.nextCarcassId = 1;
    this.familySystem.reset();
    this.civManager.reset();
    this.eventHistory.reset();
    this.powerSystem.reset();
    this.nextEntityId = 1;
    this.worldTime = 0;
    this.day = 1;
    this.year = 1;
    this.season = getSeasonForDay(1);
    this.weather = 'clear';
    this.weatherTimer = 14;
    this.counts = createEmptyCounts();
    this.totalAnimals = 0;
    this.tickCount = 0;
    this.totalBirths = 0;
    this.totalDeaths = 0;
    if (spawnEcosystem) {
      this.spawnInitialEcosystem();
    } else {
      this.initEmptyWorld();
    }
  }

  getEntityRecord(id) {
    const live = this.entityById.get(id);
    if (live) return live;
    return this.archivedEntities.get(id) || null;
  }

  spawnCarcass(x, y, species, meat, killerId = null) {
    const amt = Math.max(0, meat || 0);
    if (amt <= 0) return null;
    if (this.carcasses.length >= 80) {
      const oldest = this.carcasses.shift();
      if (oldest) this.carcassById.delete(oldest.id);
    }
    const carcass = {
      id: this.nextCarcassId++,
      x,
      y,
      species,
      meat: amt,
      maxMeat: amt,
      ttl: 45,
      killerId,
    };
    this.carcasses.push(carcass);
    this.carcassById.set(carcass.id, carcass);
    return carcass;
  }

  findNearestCarcass(x, y, radius) {
    if (this.carcasses.length === 0) return null;
    let best = null;
    let bestDistSq = radius * radius;
    for (let i = 0; i < this.carcasses.length; i++) {
      const c = this.carcasses[i];
      if (c.meat <= 0.5) continue;
      const dx = c.x - x;
      const dy = c.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = c;
      }
    }
    return best;
  }

  consumeCarcass(carcassId, amount) {
    const c = this.carcassById.get(carcassId);
    if (!c || c.meat <= 0 || amount <= 0) return 0;
    const taken = Math.min(c.meat, amount);
    c.meat -= taken;
    return taken;
  }

  _findSpawnTile(cfg, tx, ty, maxRadius = 4) {
    for (let r = 0; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!this.worldMap.inBounds(x, y)) continue;
          if (canTraverseTile(cfg, this.worldMap.getTile(x, y))) {
            return { tx: x, ty: y };
          }
        }
      }
    }
    return null;
  }

  spawnEntityAt(speciesInput, x, y, options = {}) {
    const species = normalizeSpecies(speciesInput);
    const cfg = getSpeciesConfig(species);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    let spawnX = Math.max(0.5, Math.min(this.worldMap.width - 0.5, x));
    let spawnY = Math.max(0.5, Math.min(this.worldMap.height - 0.5, y));

    if (!this.worldMap.inBounds(tx, ty) || !canTraverseTile(cfg, this.worldMap.getTile(tx, ty))) {
      const fallback = this._findSpawnTile(cfg, Math.max(0, Math.min(this.worldMap.width - 1, tx)), Math.max(0, Math.min(this.worldMap.height - 1, ty)), 4);
      if (!fallback) return null;
      spawnX = fallback.tx + 0.5;
      spawnY = fallback.ty + 0.5;
    }

    const entity = createEntity(this.nextEntityId++, species, spawnX, spawnY, this.rng, {
      ...options,
      year: this.year,
      day: this.day,
    });
    this.entities.push(entity);
    this.entityById.set(entity.id, entity);
    this.counts[species] = (this.counts[species] || 0) + 1;
    if (species !== SPECIES.HUMAN) this.totalAnimals++;
    if (!options.parents) {
      this.familySystem.registerFounder(entity, this.year, this.day);
    }
    return entity;
  }

  startPregnancy(mother, father) {
    if (!mother || !father || !mother.alive || !father.alive) return false;
    if (mother.species !== father.species || mother.pregnantTimer > 0) return false;
    const cfg = getSpeciesConfig(mother.species);
    if ((this.counts[mother.species] || 0) >= cfg.softCap) return false;

    mother.pregnantTimer = cfg.gestationTime;
    mother.pregnantMateId = father.id;
    mother.reproCooldown = cfg.reproCooldown;
    father.reproCooldown = cfg.reproCooldown;
    mother.energy = Math.max(15, mother.energy - 8);
    father.energy = Math.max(15, father.energy - 8);
    return true;
  }

  deliverOffspring(mother) {
    if (!mother || !mother.alive) return [];
    const cfg = getSpeciesConfig(mother.species);
    const father = mother.pregnantMateId != null ? this.getEntityRecord(mother.pregnantMateId) : null;
    mother.pregnantTimer = 0;
    mother.pregnantMateId = null;

    if (!father) return [];
    const span = Math.max(0, cfg.litterMax - cfg.litterMin);
    const litterCount = cfg.litterMin + Math.floor(this.rng() * (span + 1));
    const babies = [];
    for (let i = 0; i < litterCount; i++) {
      if ((this.counts[mother.species] || 0) >= cfg.softCap) break;
      const ox = (this.rng() - 0.5) * 0.8;
      const oy = (this.rng() - 0.5) * 0.8;
      const child = this.spawnEntityAt(mother.species, mother.x + ox, mother.y + oy, {
        parents: [mother, father],
        startAge: 0,
      });
      if (!child) continue;
      mother.childrenIds.push(child.id);
      if (father.childrenIds) father.childrenIds.push(child.id);
      this.familySystem.registerBirth(child, mother, father, this.year, this.day, this);
      this.totalBirths++;
      babies.push(child);
    }
    mother.hunger = Math.min(90, mother.hunger + 10);
    return babies;
  }

  spawnOffspring(parentA, parentB) {
    if (!parentA || !parentB || !parentA.alive) return null;
    if (parentA.species !== parentB.species) return null;
    const species = parentA.species;
    const cfg = getSpeciesConfig(species);
    if ((this.counts[species] || 0) >= cfg.softCap) return null;

    const mx = (parentA.x + parentB.x) * 0.5;
    const my = (parentA.y + parentB.y) * 0.5;
    const child = this.spawnEntityAt(species, mx, my, {
      parents: [parentA, parentB],
      startAge: 0,
    });
    if (!child) return null;

    parentA.childrenIds.push(child.id);
    if (parentB.childrenIds) parentB.childrenIds.push(child.id);
    if (species === SPECIES.HUMAN) {
      parentA.partnerId = parentB.id;
      parentB.partnerId = parentA.id;
    }

    this.familySystem.registerBirth(child, parentA, parentB, this.year, this.day, this);

    parentA.reproCooldown = cfg.reproCooldown;
    parentB.reproCooldown = cfg.reproCooldown;
    parentA.energy = Math.max(10, parentA.energy - 12);
    parentB.energy = Math.max(10, parentB.energy - 12);
    parentA.hunger = Math.min(90, parentA.hunger + 10);
    parentB.hunger = Math.min(90, parentB.hunger + 10);
    this.totalBirths++;
    return child;
  }

  _findClusterCenters(count, preferForest = false) {
    const centers = [];
    const w = this.worldMap.width;
    const h = this.worldMap.height;
    const isLarge = w >= 160;
    const margin = isLarge ? 12 : 10;
    const minDist = isLarge ? 30 : 22;

    for (let attempt = 0; attempt < 600 && centers.length < count; attempt++) {
      const tx = margin + Math.floor(this.rng() * (w - margin * 2));
      const ty = margin + Math.floor(this.rng() * (h - margin * 2));
      const t = this.worldMap.getTile(tx, ty);
      const ok = preferForest
        ? (t === TERRAIN.FOREST || t === TERRAIN.GRASS)
        : t === TERRAIN.GRASS;
      if (!ok) continue;

      const farEnough = centers.every((c) => Math.hypot(c.tx - tx, c.ty - ty) > minDist);
      if (farEnough) centers.push({ tx, ty });
    }
    return centers;
  }

  spawnInitialEcosystem() {
    this.eventHistory.record({
      year: this.year,
      day: this.day,
      scope: 'world',
      category: 'genesis',
      text: 'Thế giới GENESIS được khai sinh',
    });

    const isLargeMap = this.worldMap.width >= 160;
    // Spread-out small starting tribes on large maps (4x8 = 32); keep 3 clusters on 128x128 tests
    const humanCenters = this._findClusterCenters(isLargeMap ? 4 : 3, false);
    const humanTargets = isLargeMap ? [8, 8, 8, 8] : [13, 13, 12];
    for (let i = 0; i < humanCenters.length; i++) {
      const c = humanCenters[i];
      const need = humanTargets[i] || (isLargeMap ? 8 : 12);
      for (let n = 0; n < need; n++) {
        const ox = (this.rng() - 0.5) * 9;
        const oy = (this.rng() - 0.5) * 9;
        this.spawnEntityAt(SPECIES.HUMAN, c.tx + 0.5 + ox, c.ty + 0.5 + oy);
      }
    }

    // Spawn all 11 animal species in their matching habitats
    const animalScale = isLargeMap ? 1.35 : 1.0;
    for (const sp of ANIMAL_SPECIES) {
      const cfg = SPECIES_REGISTRY[sp];
      const targetCount = Math.round(cfg.initialSpawn * animalScale);
      for (let attempt = 0; attempt < 480 && this.counts[sp] < targetCount; attempt++) {
        const tx = 4 + Math.floor(this.rng() * (this.worldMap.width - 8));
        const ty = 4 + Math.floor(this.rng() * (this.worldMap.height - 8));
        const tile = this.worldMap.getTile(tx, ty);
        if (cfg.habitats.includes(tile)) {
          this.spawnEntityAt(sp, tx + 0.5, ty + 0.5);
        }
      }
    }

    // Fallback in case generated map has few grass/forest clusters
    for (let attempt = 0; attempt < 400 && this.counts.human < 30; attempt++) {
      const tx = Math.floor(this.rng() * this.worldMap.width);
      const ty = Math.floor(this.rng() * this.worldMap.height);
      const t = this.worldMap.getTile(tx, ty);
      if (t === TERRAIN.GRASS || t === TERRAIN.FOREST || t === TERRAIN.SAND) {
        this.spawnEntityAt(SPECIES.HUMAN, tx + 0.5, ty + 0.5);
      }
    }

    this._rebuildSpatialGrid();
  }

  _rebuildSpatialGrid() {
    this.spatialGrid.clear();
    for (let i = 0; i < this.entities.length; i++) {
      if (this.entities[i].alive) {
        this.spatialGrid.insert(this.entities[i]);
      }
    }
  }

  step(dt) {
    const t0 = performance.now();

    const prevDay = this.day;
    this.worldTime += dt;
    // 1 year = 365 days = 180s at 1x (unhurried multi-generational pacing)
    const totalDays = Math.floor((this.worldTime * DAYS_PER_YEAR) / 180);
    this.year = Math.floor(totalDays / DAYS_PER_YEAR) + 1;
    this.day = (totalDays % DAYS_PER_YEAR) + 1;
    const dayChanged = this.day !== prevDay;
    this.season = getSeasonForDay(this.day);
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weather = pickWeatherForSeason(this.season, this.rng);
      this.weatherTimer = 10 + this.rng() * 14;
    }

    this._rebuildSpatialGrid();
    this.tickCount++;

    const activeLen = this.entities.length;
    const vb = activeLen >= 250 ? this.viewportBounds : null;
    for (let i = 0; i < activeLen; i++) {
      const e = this.entities[i];
      let stepDt = dt;
      if (vb) {
        const inView = e.x >= vb.minX && e.x <= vb.maxX && e.y >= vb.minY && e.y <= vb.maxY;
        if (!inView && ((e.id + this.tickCount) & 1) !== 0) {
          if (dayChanged && e.alive && e.species === SPECIES.HUMAN && e.age >= 60) {
            this.familySystem.evaluateNotability(e, this.year, this.day, this);
          }
          continue;
        }
        if (!inView) {
          stepDt = dt * 2;
        }
      }
      updateEntityBehavior(e, this, stepDt);
      if (dayChanged && e.alive && e.species === SPECIES.HUMAN && e.age >= 60) {
        this.familySystem.evaluateNotability(e, this.year, this.day, this);
      }
    }

    // Compact dead entities into immutable genealogy archive
    let writeIdx = 0;
    const counts = createEmptyCounts();
    let totalAnimals = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.alive) {
        this.entities[writeIdx++] = e;
        counts[e.species] = (counts[e.species] || 0) + 1;
        if (e.species !== SPECIES.HUMAN) totalAnimals++;
      } else {
        this.entityById.delete(e.id);
        this.familySystem.recordDeath(e, this.year, this.day);
        if (e.civId != null) {
          const civ = this.civManager.getCiv(e.civId);
          if (civ) {
            if (e.deathCause === 'chết đói') {
              this.civManager.addMemory(civ, 'famine', this, `${civ.name} có cư dân chết đói (${e.name})`);
            } else if (e.deathCause === 'bị tấn công') {
              this.civManager.addMemory(civ, 'attack', this, `${civ.name} có cư dân thiệt mạng vì bị tấn công`);
            } else if (e.deathCause === 'dịch bệnh') {
              this.civManager.addMemory(civ, 'plague', this, `${civ.name} có cư dân qua đời vì dịch bệnh (${e.name})`);
            }
          }
        }
        if (e.species === SPECIES.HUMAN || e.notableTitle) {
          this.archivedEntities.set(e.id, {
            id: e.id,
            name: e.name,
            species: e.species,
            gender: e.gender,
            age: e.age,
            maxAge: e.maxAge,
            generation: e.generation,
            traits: e.traits,
            aptitudeSkill: e.aptitudeSkill,
            civId: e.civId,
            job: e.job,
            lineageId: e.lineageId,
            notableTitle: e.notableTitle,
            kills: e.kills,
            wolfKills: e.wolfKills,
            history: e.history,
            blessed: Boolean(e.blessed),
            birthYear: e.birthYear,
            birthDay: e.birthDay,
            parentIds: e.parentIds,
            childrenIds: e.childrenIds,
            partnerId: e.partnerId,
            deathYear: this.year,
            deathDay: this.day,
            deathCause: e.deathCause || 'tuổi già',
            alive: false,
            isDead: true,
          });
        }
        this.totalDeaths++;
      }
    }
    this.entities.length = writeIdx;
    this.counts = counts;
    this.totalAnimals = totalAnimals;

    if (this.carcasses.length > 0) {
      let cWrite = 0;
      for (let i = 0; i < this.carcasses.length; i++) {
        const c = this.carcasses[i];
        c.ttl -= dt;
        if (c.meat > 0.1 && c.ttl > 0) {
          this.carcasses[cWrite++] = c;
        } else {
          this.carcassById.delete(c.id);
        }
      }
      this.carcasses.length = cWrite;
    }

    this.civManager.update(this, dt);
    this.powerSystem.update(this, dt);
    const climate = getClimateModifiers(this.season, this.weather);
    this.worldMap.regrowFood(dt, climate.regrowMult);
    this.lastTickMs = performance.now() - t0;
  }
}
