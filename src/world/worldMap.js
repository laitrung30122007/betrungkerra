import { isRareMineral, MINERAL, MINERAL_BY_ID, MINERAL_LIST } from './minerals.js';
import { createNoise2D, createRng } from './noise.js';
import { TERRAIN, TERRAIN_DATA } from './terrain.js';

/**
 * 2D grid world storing terrain ids, mineral veins, and regrowing tile food.
 */
export class WorldMap {
  constructor(width = 192, height = 192, seed = Date.now(), options = {}) {
    this.width = width;
    this.height = height;
    this.seed = seed >>> 0;
    this.tiles = new Uint8Array(width * height);
    this.food = new Float32Array(width * height);
    this.mineralType = new Uint8Array(width * height);
    this.mineralAmount = new Uint8Array(width * height);
    this.bridges = new Uint8Array(width * height);
    this.treeType = new Uint8Array(width * height);
    this.treeWood = new Uint8Array(width * height);
    this.dirtyTiles = new Set();
    this.dirtyAll = true;
    this._regrowSlice = 0;
    this._mineralStatsCache = null;
    this.generate(this.seed, options);
  }

  invalidateMineralStats() {
    this._mineralStatsCache = null;
  }

  index(tx, ty) {
    return ty * this.width + tx;
  }

  inBounds(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  generate(seed, { withMinerals = false, preset = 'continent' } = {}) {
    this.seed = seed >>> 0;
    this.preset = preset;
    const elevNoise = createNoise2D(this.seed);
    const moistNoise = createNoise2D(this.seed ^ 0x9e3779b9);
    const riverNoise = createNoise2D(this.seed ^ 0x85ebca6b);
    const rng = createRng(this.seed);

    const w = this.width;
    const h = this.height;
    const isLarge = w >= 160;
    const baseScale = isLarge ? 0.032 : 0.042;
    const scale = preset === 'archipelago' ? baseScale * 1.55 : baseScale;
    const moistScale = isLarge ? 0.044 : 0.055;
    const baseRiverScale = isLarge ? 0.028 : 0.035;
    const riverScale = preset === 'rivers' ? baseRiverScale * 1.55 : baseRiverScale;

    for (let ty = 0; ty < h; ty++) {
      const ny = (ty / h) * 2 - 1;
      for (let tx = 0; tx < w; tx++) {
        const nx = (tx / w) * 2 - 1;
        // Edge falloff keeps continents/islands surrounded by sea
        const dist = Math.hypot(nx, ny);
        const falloff = preset === 'archipelago'
          ? Math.max(0, (dist - 0.68) * 1.0)
          : preset === 'rivers'
            ? Math.max(0, (dist - 0.68) * 1.05)
            : Math.max(0, (dist - 0.58) * 1.15);

        const e = elevNoise(tx * scale, ty * scale, 4) - falloff;
        const m = moistNoise(tx * moistScale, ty * moistScale, 3) + (preset === 'rivers' ? 0.06 : 0);
        const r = Math.abs(riverNoise(tx * riverScale, ty * riverScale, 3) - 0.5);
        const r2 = preset === 'rivers'
          ? Math.abs(riverNoise(tx * riverScale * 1.9 + 31, ty * riverScale * 1.9 + 17, 2) - 0.5)
          : 1;

        let terrain = TERRAIN.GRASS;
        if (preset === 'archipelago') {
          if (e < 0.36) terrain = TERRAIN.DEEP_WATER;
          else if (e < 0.43) terrain = TERRAIN.SHALLOW_WATER;
          else if (e < 0.47) terrain = TERRAIN.SAND;
          else if (m > 0.54) terrain = TERRAIN.FOREST;
          else terrain = TERRAIN.GRASS;
        } else if (preset === 'rivers') {
          if (e < 0.27) terrain = TERRAIN.DEEP_WATER;
          else if (e < 0.34 || (e < 0.68 && (r < 0.032 || r2 < 0.024))) terrain = TERRAIN.SHALLOW_WATER;
          else if (e < 0.38) terrain = TERRAIN.SAND;
          else if (m > 0.54) terrain = TERRAIN.FOREST;
          else terrain = TERRAIN.GRASS;
        } else {
          if (e < 0.27) {
            terrain = TERRAIN.DEEP_WATER;
          } else if (e < 0.34 || (e < 0.62 && r < 0.017)) {
            terrain = TERRAIN.SHALLOW_WATER;
          } else if (e < 0.38) {
            terrain = TERRAIN.SAND;
          } else if (m > 0.54) {
            terrain = TERRAIN.FOREST;
          } else {
            terrain = TERRAIN.GRASS;
          }
        }

        const idx = this.index(tx, ty);
        this.tiles[idx] = terrain;
        const info = TERRAIN_DATA[terrain];
        this.food[idx] = info.maxFood > 0 ? info.maxFood * (0.45 + rng() * 0.55) : 0;
      }
    }

    if (withMinerals) {
      this.generateMinerals(this.seed);
    } else {
      this.mineralType.fill(MINERAL.NONE);
      this.mineralAmount.fill(0);
      this.invalidateMineralStats();
    }
    this.generateTrees(this.seed);
    this.bridges.fill(0);
    this.dirtyTiles.clear();
    this.dirtyAll = true;
  }

  _hasAdjTerrain(tx, ty, terrainId) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < 4; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (this.inBounds(nx, ny) && this.tiles[this.index(nx, ny)] === terrainId) return true;
    }
    return false;
  }

  _rollReserve(mineralId, rng) {
    const def = MINERAL_BY_ID[mineralId];
    if (!def) return 0;
    return Math.round(def.minReserve + rng() * (def.maxReserve - def.minReserve));
  }

  generateMinerals(seed = this.seed) {
    this.invalidateMineralStats();
    this.mineralType.fill(MINERAL.NONE);
    this.mineralAmount.fill(0);

    const veinNoise = createNoise2D((seed ^ 0x3c6ef372) >>> 0);
    const rareNoise = createNoise2D((seed ^ 0xa54ff53a) >>> 0);
    const rng = createRng((seed ^ 0x7f4a7c15) >>> 0);
    const w = this.width;
    const h = this.height;
    const counts = new Uint32Array(MINERAL_LIST.length + 1);
    const fallbackMountains = [];
    const fallbackLand = [];

    for (let ty = 0; ty < h; ty++) {
      for (let tx = 0; tx < w; tx++) {
        const idx = this.index(tx, ty);
        const t = this.tiles[idx];
        if (t === TERRAIN.DEEP_WATER || t === TERRAIN.SHALLOW_WATER) continue;

        const v = veinNoise(tx * 0.085, ty * 0.085, 3);
        const r = rareNoise(tx * 0.11, ty * 0.11, 2);
        let mineral = MINERAL.NONE;

        if (t === TERRAIN.MOUNTAIN) {
          fallbackMountains.push({ tx, ty, idx });
          if (r > 0.77) mineral = MINERAL.CRYSTAL;
          else if (r > 0.67) mineral = MINERAL.GOLD;
          else if (v > 0.61) mineral = MINERAL.IRON;
          else if (v > 0.48) mineral = MINERAL.COAL;
          else if (v > 0.35) mineral = MINERAL.COPPER;
          else if (rng() < 0.5) mineral = MINERAL.STONE;
        } else {
          if (fallbackLand.length < 256 && ((tx + ty) & 3) === 0) fallbackLand.push({ tx, ty, idx });
          if (this._hasAdjTerrain(tx, ty, TERRAIN.MOUNTAIN)) {
            if (v > 0.66) mineral = MINERAL.IRON;
            else if (v > 0.54) mineral = MINERAL.COPPER;
            else if (v > 0.44) mineral = MINERAL.COAL;
            else if (rng() < 0.42) mineral = MINERAL.STONE;
          } else if (t === TERRAIN.SAND && this._hasAdjTerrain(tx, ty, TERRAIN.SHALLOW_WATER)) {
            if (r > 0.77) mineral = MINERAL.GOLD;
            else if (v > 0.73) mineral = MINERAL.COPPER;
          } else if (t === TERRAIN.FOREST || t === TERRAIN.GRASS) {
            if (v > 0.76) mineral = MINERAL.STONE;
            else if (t === TERRAIN.FOREST && v > 0.73) mineral = MINERAL.COAL;
          }
        }

        if (mineral !== MINERAL.NONE) {
          this.mineralType[idx] = mineral;
          this.mineralAmount[idx] = this._rollReserve(mineral, rng);
          counts[mineral]++;
        }
      }
    }

    // Guarantee every mineral exists on standard maps (>= 64x64)
    if (w >= 64 && h >= 64) {
      const candidates = fallbackMountains.length > 0 ? fallbackMountains : fallbackLand;
      if (candidates.length > 0) {
        for (const def of MINERAL_LIST) {
          if (counts[def.id] > 0) continue;
          for (let k = 0; k < 2; k++) {
            const empty = candidates.filter((c) => this.mineralType[c.idx] === MINERAL.NONE);
            const pool = empty.length > 0
              ? empty
              : candidates.filter((c) => counts[this.mineralType[c.idx]] > 1);
            if (pool.length === 0) break;
            const pick = pool[Math.floor(rng() * pool.length)];
            const prevId = this.mineralType[pick.idx];
            if (prevId !== MINERAL.NONE && counts[prevId] > 0) counts[prevId]--;
            this.mineralType[pick.idx] = def.id;
            this.mineralAmount[pick.idx] = this._rollReserve(def.id, rng);
            counts[def.id]++;
          }
        }
      }
    }
  }

  getTile(tx, ty) {
    if (!this.inBounds(tx, ty)) return TERRAIN.DEEP_WATER;
    return this.tiles[this.index(tx, ty)];
  }

  getFood(tx, ty) {
    if (!this.inBounds(tx, ty)) return 0;
    return this.food[this.index(tx, ty)];
  }

  generateTrees(seed = this.seed) {
    this.treeType.fill(0);
    this.treeWood.fill(0);
    const rng = createRng((seed ^ 0x5f3759df) >>> 0);
    const w = this.width;
    const h = this.height;
    const hasAdjTree = (tx, ty) => (
      (tx > 0 && this.treeType[this.index(tx - 1, ty)] > 0)
      || (tx < w - 1 && this.treeType[this.index(tx + 1, ty)] > 0)
      || (ty > 0 && this.treeType[this.index(tx, ty - 1)] > 0)
      || (ty < h - 1 && this.treeType[this.index(tx, ty + 1)] > 0)
    );

    for (let ty = 0; ty < h; ty++) {
      for (let tx = 0; tx < w; tx++) {
        const idx = this.index(tx, ty);
        const t = this.tiles[idx];
        if (this.mineralType[idx] !== MINERAL.NONE && this.mineralAmount[idx] > 0) continue;

        if (t === TERRAIN.FOREST) {
          if (rng() >= 0.46) continue;
          const nearMountain = this._hasAdjTerrain(tx, ty, TERRAIN.MOUNTAIN);
          const pick = (nearMountain && rng() < 0.5) ? 4 : (1 + Math.floor(rng() * 5));
          this.treeType[idx] = pick; // 1..5 -> spriteIdx 0..4
          this.treeWood[idx] = 8 + Math.floor(rng() * 7);
        } else if (t === TERRAIN.GRASS) {
          if (rng() >= 0.085 || hasAdjTree(tx, ty)) continue;
          const choices = [1, 2, 5]; // Oak, olive, or sapling on open grassland
          this.treeType[idx] = choices[Math.floor(rng() * choices.length)];
          this.treeWood[idx] = 6 + Math.floor(rng() * 5);
        }
      }
    }
  }

  hasTree(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    return this.treeType[idx] > 0 && this.treeWood[idx] > 0;
  }

  clearTree(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    if (this.treeType[idx] === 0 && this.treeWood[idx] === 0) return false;
    this.treeType[idx] = 0;
    this.treeWood[idx] = 0;
    this.dirtyTiles.add(idx);
    return true;
  }

  chopTree(tx, ty, amount = 4) {
    if (!this.inBounds(tx, ty) || amount <= 0) return null;
    const idx = this.index(tx, ty);
    const cur = this.treeWood[idx];
    if (this.treeType[idx] === 0 || cur <= 0) return null;
    const taken = Math.min(cur, Math.max(1, Math.round(amount)));
    const remaining = cur - taken;
    if (remaining <= 0) {
      this.treeType[idx] = 0;
      this.treeWood[idx] = 0;
      this.dirtyTiles.add(idx);
      return { taken, remaining: 0, felled: true };
    }
    this.treeWood[idx] = remaining;
    return { taken, remaining, felled: false };
  }

  findNearestTree(tx, ty, maxRadius = 14) {
    if (this.hasTree(tx, ty)) return { tx, ty };
    for (let r = 1; r <= maxRadius; r++) {
      let best = null;
      let bestDistSq = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!this.hasTree(x, y)) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            best = { tx: x, ty: y };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  hasBridge(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    return this.bridges[this.index(tx, ty)] === 1;
  }

  setBridge(tx, ty, val = 1) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    const next = val ? 1 : 0;
    if (next === 1) {
      const t = this.tiles[idx];
      if (t !== TERRAIN.SHALLOW_WATER && t !== TERRAIN.DEEP_WATER) return false;
    }
    if (this.bridges[idx] === next) return false;
    this.bridges[idx] = next;
    this.dirtyTiles.add(idx);
    return true;
  }

  isWalkable(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    return TERRAIN_DATA[this.tiles[idx]].walkable || this.bridges[idx] === 1;
  }

  setTile(tx, ty, terrainId) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    if (this.tiles[idx] === terrainId) return false;
    this.tiles[idx] = terrainId;
    const info = TERRAIN_DATA[terrainId];
    this.food[idx] = info.maxFood > 0 ? info.maxFood * 0.5 : 0;
    if (terrainId === TERRAIN.DEEP_WATER || terrainId === TERRAIN.SHALLOW_WATER) {
      if (this.mineralType[idx] !== MINERAL.NONE) this.invalidateMineralStats();
      this.mineralType[idx] = MINERAL.NONE;
      this.mineralAmount[idx] = 0;
      this.treeType[idx] = 0;
      this.treeWood[idx] = 0;
    } else {
      this.bridges[idx] = 0;
      if (terrainId === TERRAIN.SAND || terrainId === TERRAIN.MOUNTAIN) {
        this.treeType[idx] = 0;
        this.treeWood[idx] = 0;
      } else if (terrainId === TERRAIN.FOREST && this.treeType[idx] === 0) {
        const hasAdj = (tx > 0 && this.treeType[this.index(tx - 1, ty)] > 0)
          || (tx < this.width - 1 && this.treeType[this.index(tx + 1, ty)] > 0)
          || (ty > 0 && this.treeType[this.index(tx, ty - 1)] > 0)
          || (ty < this.height - 1 && this.treeType[this.index(tx, ty + 1)] > 0);
        if (!hasAdj) {
          this.treeType[idx] = 1 + ((tx * 7 + ty * 13) % 5);
          this.treeWood[idx] = 10;
        }
      }
    }
    this.dirtyTiles.add(idx);
    return true;
  }

  getMineral(tx, ty) {
    if (!this.inBounds(tx, ty)) return null;
    const idx = this.index(tx, ty);
    const id = this.mineralType[idx];
    const amount = this.mineralAmount[idx];
    if (id === MINERAL.NONE || amount <= 0) return null;
    return { id, amount, info: MINERAL_BY_ID[id] };
  }

  setMineral(tx, ty, mineralId, amount = null) {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.index(tx, ty);
    if (!mineralId || mineralId === MINERAL.NONE) {
      if (this.mineralType[idx] === MINERAL.NONE && this.mineralAmount[idx] === 0) return false;
      this.mineralType[idx] = MINERAL.NONE;
      this.mineralAmount[idx] = 0;
      this.dirtyTiles.add(idx);
      this.invalidateMineralStats();
      return true;
    }
    const t = this.tiles[idx];
    if (t === TERRAIN.DEEP_WATER || t === TERRAIN.SHALLOW_WATER) return false;
    const def = MINERAL_BY_ID[mineralId];
    if (!def) return false;
    const finalAmount = amount == null
      ? Math.round((def.minReserve + def.maxReserve) * 0.5)
      : Math.max(1, Math.min(255, Math.round(amount)));
    this.mineralType[idx] = mineralId;
    this.mineralAmount[idx] = finalAmount;
    this.treeType[idx] = 0;
    this.treeWood[idx] = 0;
    this.dirtyTiles.add(idx);
    this.invalidateMineralStats();
    return true;
  }

  paintMineralBrush(cx, cy, diameter, mineralId) {
    const r = Math.floor(diameter / 2);
    const rSq = (diameter * 0.5) * (diameter * 0.5);
    let changed = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (diameter > 1 && dx * dx + dy * dy > rSq + 0.25) continue;
        if (this.setMineral(cx + dx, cy + dy, mineralId)) {
          changed++;
        }
      }
    }
    return changed;
  }

  mineMineral(tx, ty, amount) {
    if (!this.inBounds(tx, ty)) return null;
    const idx = this.index(tx, ty);
    const id = this.mineralType[idx];
    const avail = this.mineralAmount[idx];
    if (id === MINERAL.NONE || avail <= 0) return null;
    const info = MINERAL_BY_ID[id];
    const taken = Math.min(avail, Math.max(1, Math.round(amount)));
    const remaining = avail - taken;
    this.mineralAmount[idx] = remaining;
    if (remaining === 0) {
      this.mineralType[idx] = MINERAL.NONE;
    }
    if (remaining === 0 || (avail >= 50 && remaining < 50)) {
      this.dirtyTiles.add(idx);
    }
    this.invalidateMineralStats();
    return {
      id,
      key: info.key,
      label: info.label,
      taken,
      remaining,
      depleted: remaining === 0,
    };
  }

  getMineralStats() {
    if (this._mineralStatsCache) return this._mineralStatsCache;
    let totalTiles = 0;
    let totalAmount = 0;
    const byId = {};
    for (const def of MINERAL_LIST) {
      byId[def.id] = {
        id: def.id,
        key: def.key,
        label: def.label,
        color: def.color,
        usage: def.usage,
        tiles: 0,
        amount: 0,
        sampleTx: -1,
        sampleTy: -1,
        _bestAmount: -1,
      };
    }

    const total = this.tiles.length;
    for (let idx = 0; idx < total; idx++) {
      const id = this.mineralType[idx];
      const amt = this.mineralAmount[idx];
      if (id === MINERAL.NONE || amt <= 0) continue;
      const entry = byId[id];
      if (!entry) continue;
      entry.tiles++;
      entry.amount += amt;
      totalTiles++;
      totalAmount += amt;
      if (amt > entry._bestAmount) {
        entry._bestAmount = amt;
        entry.sampleTx = idx % this.width;
        entry.sampleTy = Math.floor(idx / this.width);
      }
    }

    this._mineralStatsCache = { totalTiles, totalAmount, byId };
    return this._mineralStatsCache;
  }

  _findStandSpot(tx, ty) {
    if (this.isWalkable(tx, ty) && this.tiles[this.index(tx, ty)] !== TERRAIN.SHALLOW_WATER) {
      return { standTx: tx, standTy: ty };
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < 4; i++) {
      const sx = tx + dirs[i][0];
      const sy = ty + dirs[i][1];
      if (this.inBounds(sx, sy) && this.isWalkable(sx, sy) && this.tiles[this.index(sx, sy)] !== TERRAIN.SHALLOW_WATER) {
        return { standTx: sx, standTy: sy };
      }
    }
    return null;
  }

  findNearestMineral(tx, ty, maxRadius = 18, preferRare = false) {
    let fallback = null;
    for (let r = 0; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!this.inBounds(x, y)) continue;
          const idx = this.index(x, y);
          const id = this.mineralType[idx];
          const amount = this.mineralAmount[idx];
          if (id === MINERAL.NONE || amount <= 0) continue;
          const stand = this._findStandSpot(x, y);
          if (!stand) continue;
          const hit = {
            standTx: stand.standTx,
            standTy: stand.standTy,
            mineTx: x,
            mineTy: y,
            id,
            amount,
          };
          if (!preferRare || isRareMineral(id)) return hit;
          if (!fallback) fallback = hit;
        }
      }
    }
    return fallback;
  }

  paintBrush(cx, cy, diameter, terrainId) {
    const r = Math.floor(diameter / 2);
    const rSq = (diameter * 0.5) * (diameter * 0.5);
    let changed = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (diameter > 1 && dx * dx + dy * dy > rSq + 0.25) continue;
        if (this.setTile(cx + dx, cy + dy, terrainId)) {
          changed++;
        }
      }
    }
    return changed;
  }

  consumeFood(tx, ty, amount) {
    if (!this.inBounds(tx, ty)) return 0;
    const idx = this.index(tx, ty);
    const avail = this.food[idx];
    if (avail <= 0) return 0;
    const taken = Math.min(avail, amount);
    const hadVisual = avail > TERRAIN_DATA[this.tiles[idx]].maxFood * 0.35;
    this.food[idx] = avail - taken;
    const hasVisual = this.food[idx] > TERRAIN_DATA[this.tiles[idx]].maxFood * 0.35;
    if (hadVisual !== hasVisual) {
      this.dirtyTiles.add(idx);
    }
    return taken;
  }

  addFood(tx, ty, amount) {
    if (!this.inBounds(tx, ty) || amount <= 0) return;
    const idx = this.index(tx, ty);
    const maxFood = TERRAIN_DATA[this.tiles[idx]].maxFood;
    if (maxFood <= 0 || this.food[idx] >= maxFood) return;
    const threshold = maxFood * 0.35;
    const prev = this.food[idx];
    const next = Math.min(maxFood, prev + amount);
    this.food[idx] = next;
    if (prev <= threshold && next > threshold) {
      this.dirtyTiles.add(idx);
    }
  }

  /**
   * Strided regrow updates 1/8 of the map per call to keep per-tick CPU flat.
   */
  regrowFood(dt, regrowMult = 1) {
    const mult = Math.max(0, regrowMult);
    if (mult <= 0) return;
    const total = this.tiles.length;
    const slice = this._regrowSlice;
    this._regrowSlice = (slice + 1) & 7;
    const scaledDt = dt * 8 * mult;

    for (let idx = slice; idx < total; idx += 8) {
      const t = this.tiles[idx];
      const info = TERRAIN_DATA[t];
      if (info.maxFood > 0 && this.food[idx] < info.maxFood) {
        const prev = this.food[idx];
        const next = Math.min(info.maxFood, prev + info.foodRegrow * scaledDt);
        this.food[idx] = next;
        const threshold = info.maxFood * 0.35;
        if (prev <= threshold && next > threshold) {
          this.dirtyTiles.add(idx);
        }
      }
      // Slow natural sapling regrowth on empty forest tiles in favorable seasons
      if (
        t === TERRAIN.FOREST
        && mult > 0.5
        && this.treeType[idx] === 0
        && this.mineralType[idx] === MINERAL.NONE
        && Math.random() < 0.00018 * scaledDt
      ) {
        this.treeType[idx] = 5;
        this.treeWood[idx] = 6;
        this.dirtyTiles.add(idx);
      }
    }
  }

  /**
   * Finds the nearest tile with enough food within maxRadius tiles.
   */
  findNearestFood(tx, ty, maxRadius = 16, minFood = 12) {
    if (this.inBounds(tx, ty) && this.food[this.index(tx, ty)] >= minFood) {
      return { tx, ty };
    }
    for (let r = 1; r <= maxRadius; r++) {
      let best = null;
      let bestDistSq = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!this.inBounds(x, y)) continue;
          const idx = this.index(x, y);
          if (this.food[idx] >= minFood && TERRAIN_DATA[this.tiles[idx]].walkable) {
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              best = { tx: x, ty: y };
            }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Finds the nearest walkable tile (preferring land over shallow water).
   */
  findNearestWalkable(tx, ty, maxRadius = 10, allowWater = true) {
    for (let r = 0; r <= maxRadius; r++) {
      let fallbackWater = null;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!this.inBounds(x, y)) continue;
          const t = this.tiles[this.index(x, y)];
          if (!TERRAIN_DATA[t].walkable) continue;
          if (t !== TERRAIN.SHALLOW_WATER) return { tx: x, ty: y };
          if (allowWater && !fallbackWater) fallbackWater = { tx: x, ty: y };
        }
      }
      if (fallbackWater) return fallbackWater;
    }
    return null;
  }
}
