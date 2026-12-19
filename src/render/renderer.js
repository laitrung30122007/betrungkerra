import { RELATION_LABELS } from '../sim/civilization.js';
import { getSeasonInfo } from '../sim/climate.js';
import { isChildEntity, SPECIES } from '../sim/entity.js';
import { POWERS } from '../sim/powers.js';
import { getSpeciesConfig } from '../sim/species.js';
import { isRareMineral, MINERAL, MINERAL_BY_ID, MINERAL_BY_KEY } from '../world/minerals.js';
import { TERRAIN, TERRAIN_DATA } from '../world/terrain.js';
import { getBuildingSprite } from './buildingSprites.js';
import { createSpriteBank, createTreeSprites, drawForestTree, drawTileGround, getHumanSprite, getTreeAtTile, TILE_SIZE } from './sprites.js';

const ENTITY_SIZES = {
  human: 15,
  bear: 17,
  cow: 17,
  deer: 15,
  boar: 15,
  wolf: 14,
  pig: 14,
  fox: 13,
  rabbit: 11,
  chicken: 11,
  bird: 12,
  fish: 12,
};

/**
 * Renders high-detail terrain, oversized trees, Y-sorted buildings/entities, overlays, and weather.
 */
export class WorldRenderer {
  constructor(canvas, worldMap, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldMap = worldMap;
    this.camera = camera;
    this.sprites = createSpriteBank();
    this.treeSprites = createTreeSprites();

    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = worldMap.width * TILE_SIZE;
    this.mapCanvas.height = worldMap.height * TILE_SIZE;
    this.mapCtx = this.mapCanvas.getContext('2d');

    this.treeCanvas = document.createElement('canvas');
    this.treeCanvas.width = worldMap.width * TILE_SIZE;
    this.treeCanvas.height = worldMap.height * TILE_SIZE;
    this.treeCtx = this.treeCanvas.getContext('2d');

    this.heatmapCanvas = document.createElement('canvas');
    this.heatmapCanvas.width = worldMap.width;
    this.heatmapCanvas.height = worldMap.height;
    this.heatmapCtx = this.heatmapCanvas.getContext('2d');
    this._heatmapImage = this.heatmapCtx.createImageData(worldMap.width, worldMap.height);
    this._heatmapMode = 'none';
    this._heatmapTime = -999;

    this.overlayMode = 'none';
    this.hoverTile = null;
    this.activeTool = 'pan';
    this.brushSize = 3;
    this.viewW = 1;
    this.viewH = 1;
    this.dpr = 1;
    this._visibleBuf = [];
    this._drawListBuf = [];
  }

  resize(cssW, cssH, dpr) {
    this.viewW = Math.max(1, cssW);
    this.viewH = Math.max(1, cssH);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
  }

  _syncMapCache() {
    const map = this.worldMap;
    if (map.dirtyAll) {
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          drawTileGround(this.mapCtx, map, tx, ty);
        }
      }
      this.treeCtx.clearRect(0, 0, this.treeCanvas.width, this.treeCanvas.height);
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          drawForestTree(this.treeCtx, map, tx, ty, this.treeSprites);
        }
      }
      map.dirtyAll = false;
      map.dirtyTiles.clear();
      return;
    }

    if (map.dirtyTiles.size === 0) return;
    let minTx = map.width;
    let maxTx = -1;
    let minTy = map.height;
    let maxTy = -1;
    const groundRedraw = new Set();

    for (const idx of map.dirtyTiles) {
      const tx = idx % map.width;
      const ty = Math.floor(idx / map.width);
      if (tx < minTx) minTx = tx;
      if (tx > maxTx) maxTx = tx;
      if (ty < minTy) minTy = ty;
      if (ty > maxTy) maxTy = ty;
      groundRedraw.add(idx);
      if (tx > 0) groundRedraw.add(idx - 1);
      if (tx < map.width - 1) groundRedraw.add(idx + 1);
      if (ty > 0) groundRedraw.add(idx - map.width);
      if (ty < map.height - 1) groundRedraw.add(idx + map.width);
    }

    for (const idx of groundRedraw) {
      const tx = idx % map.width;
      const ty = Math.floor(idx / map.width);
      drawTileGround(this.mapCtx, map, tx, ty);
    }

    // Repaint tree canopies in a padded rect so oversized trees remain unclipped
    const padMinX = Math.max(0, minTx - 2);
    const padMaxX = Math.min(map.width - 1, maxTx + 2);
    const padMinY = Math.max(0, minTy - 2);
    const padMaxY = Math.min(map.height - 1, maxTy + 2);
    this.treeCtx.clearRect(
      padMinX * TILE_SIZE,
      padMinY * TILE_SIZE,
      (padMaxX - padMinX + 1) * TILE_SIZE,
      (padMaxY - padMinY + 1) * TILE_SIZE,
    );
    const drawStartX = Math.max(0, padMinX - 1);
    const drawEndX = Math.min(map.width - 1, padMaxX + 1);
    const drawStartY = Math.max(0, padMinY - 1);
    const drawEndY = Math.min(map.height - 1, padMaxY + 2);
    this.treeCtx.save();
    this.treeCtx.beginPath();
    this.treeCtx.rect(
      padMinX * TILE_SIZE,
      padMinY * TILE_SIZE,
      (padMaxX - padMinX + 1) * TILE_SIZE,
      (padMaxY - padMinY + 1) * TILE_SIZE,
    );
    this.treeCtx.clip();
    for (let ty = drawStartY; ty <= drawEndY; ty++) {
      for (let tx = drawStartX; tx <= drawEndX; tx++) {
        drawForestTree(this.treeCtx, map, tx, ty, this.treeSprites);
      }
    }
    this.treeCtx.restore();
    map.dirtyTiles.clear();
  }

  render(sim, selection = null) {
    this._syncMapCache();

    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const cam = this.camera;
    const smoothZoom = cam.zoom < 1.35;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = smoothZoom;

    ctx.fillStyle = '#0b1420';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // 1. Ground, shorelines, minerals & bridges
    ctx.drawImage(this.mapCanvas, 0, 0);

    // 2. Heatmap overlays (food/mineral)
    if (this.overlayMode === 'food' || this.overlayMode === 'mineral') {
      this._drawHeatmapOverlay(ctx, sim);
    }

    // Frustum bounds in tile units
    const halfViewW = (w * 0.5) / cam.zoom / TILE_SIZE + 3;
    const halfViewH = (h * 0.5) / cam.zoom / TILE_SIZE + 3;
    const camTx = cam.x / TILE_SIZE;
    const camTy = cam.y / TILE_SIZE;
    const minX = camTx - halfViewW;
    const maxX = camTx + halfViewW;
    const minY = camTy - halfViewH;
    const maxY = camTy + halfViewH;

    const visible = this._visibleBuf;
    visible.length = 0;
    for (let i = 0; i < sim.entities.length; i++) {
      const e = sim.entities[i];
      if (e.x >= minX && e.x <= maxX && e.y >= minY && e.y <= maxY) {
        visible.push(e);
      }
    }

    // 3. Territory borders, village footpaths, diplomacy lines, trade routes & war campaigns
    if (sim.civManager) {
      this._drawCivBorders(ctx, sim, cam.zoom);
      this._drawVillagePaths(ctx, sim);
      this._drawTradeRoutes(ctx, sim, cam.zoom, selection);
      this._drawCampaigns(ctx, sim, cam.zoom);
      if (this.overlayMode === 'territory') {
        this._drawDiplomacyOverlay(ctx, sim, cam.zoom);
      }
    }

    if (selection?.groupSelection) {
      this._drawGroupSelection(ctx, selection.groupSelection, cam.zoom);
    }

    // 4. Tree layer: cached overview at zoom < 0.65, true Y-sorted occlusion at zoom >= 0.65
    const useSortedTrees = cam.zoom >= 0.65;
    if (!useSortedTrees) {
      ctx.drawImage(this.treeCanvas, 0, 0);
    }

    // 4.5. Carcasses (fresh meat sources for predators and hunters)
    if (cam.zoom >= 0.5 && sim.carcasses && sim.carcasses.length > 0) {
      this._drawCarcasses(ctx, sim, minX, maxX, minY, maxY);
    }

    // 5. Combined Y-sorted buildings, trees, and entities for true depth occlusion
    const drawList = this._drawListBuf;
    drawList.length = 0;
    const occupiedTiles = useSortedTrees ? new Set() : null;
    if (sim.civManager) {
      const activeCivs = sim.civManager.getActiveCivs();
      for (let i = 0; i < activeCivs.length; i++) {
        const civ = activeCivs[i];
        const blds = civ.buildings;
        for (let j = 0; j < blds.length; j++) {
          const b = blds[j];
          if (occupiedTiles && b.type !== 'bridge') {
            occupiedTiles.add(b.ty * this.worldMap.width + b.tx);
          }
          if (b.tx + 0.5 >= minX - 1 && b.tx + 0.5 <= maxX + 1 && b.ty + 0.5 >= minY - 1 && b.ty + 0.5 <= maxY + 1) {
            drawList.push({ kind: 0, y: b.ty + 0.85, b, civ });
          }
        }
      }
    }
    if (useSortedTrees) {
      const tMinX = Math.max(0, Math.floor(minX) - 2);
      const tMaxX = Math.min(this.worldMap.width - 1, Math.ceil(maxX) + 2);
      const tMinY = Math.max(0, Math.floor(minY) - 2);
      const tMaxY = Math.min(this.worldMap.height - 1, Math.ceil(maxY) + 3);
      for (let ty = tMinY; ty <= tMaxY; ty++) {
        for (let tx = tMinX; tx <= tMaxX; tx++) {
          const idx = ty * this.worldMap.width + tx;
          if (!this.worldMap.treeType[idx] || occupiedTiles.has(idx)) continue;
          const tree = getTreeAtTile(this.worldMap, tx, ty);
          if (tree) {
            drawList.push({ kind: 2, y: tree.baseYTile, tree });
          }
        }
      }
    }
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      drawList.push({ kind: 1, y: e.y + 0.15, e });
    }
    drawList.sort((a, b) => a.y - b.y);

    for (let i = 0; i < drawList.length; i++) {
      const item = drawList[i];
      if (item.kind === 0) {
        this._drawBuilding(ctx, item.b, item.civ.color);
      } else if (item.kind === 2) {
        this._drawTree(ctx, item.tree);
      } else {
        this._drawEntity(ctx, item.e, cam.zoom, selection, sim);
      }
    }

    // 6. Civilization labels on top of roofs
    if (sim.civManager) {
      this._drawCivLabels(ctx, sim, cam.zoom);
    }

    // 7. Danger overlay, power effects & hover cursor
    if (this.overlayMode === 'danger') {
      this._drawDangerOverlay(ctx, sim, visible, cam.zoom);
    }
    if (sim.powerSystem && sim.powerSystem.activeEffects.length > 0) {
      this._drawPowerEffects(ctx, sim);
    }

    this._drawHoverCursor(ctx);
    ctx.restore();

    // 8. Full-screen seasonal & weather layer
    this._drawClimateOverlay(ctx, sim);
  }

  setOverlayMode(mode) {
    const valid = ['none', 'territory', 'food', 'mineral', 'danger'];
    this.overlayMode = valid.includes(mode) ? mode : 'none';
    this._heatmapTime = -999;
  }

  _refreshHeatmap(mode) {
    const now = performance.now();
    if (this._heatmapMode === mode && now - this._heatmapTime < 350) return;
    this._heatmapMode = mode;
    this._heatmapTime = now;

    const map = this.worldMap;
    const data = this._heatmapImage.data;
    const total = map.width * map.height;

    for (let i = 0; i < total; i++) {
      const p = i * 4;
      if (mode === 'food') {
        const info = TERRAIN_DATA[map.tiles[i]];
        if (!info || info.maxFood <= 0) {
          data[p] = 10; data[p + 1] = 16; data[p + 2] = 24; data[p + 3] = 110;
        } else {
          const ratio = Math.max(0, Math.min(1, map.food[i] / info.maxFood));
          if (ratio < 0.35) {
            data[p] = 190; data[p + 1] = Math.round(60 + ratio * 280); data[p + 2] = 52; data[p + 3] = 148;
          } else if (ratio < 0.7) {
            data[p] = Math.round(230 - (ratio - 0.35) * 320); data[p + 1] = 196; data[p + 2] = 74; data[p + 3] = 138;
          } else {
            data[p] = 68; data[p + 1] = 212; data[p + 2] = 128; data[p + 3] = 138;
          }
        }
      } else {
        const mId = map.mineralType[i];
        const amt = map.mineralAmount[i];
        if (mId === MINERAL.NONE || amt <= 0) {
          data[p] = 8; data[p + 1] = 12; data[p + 2] = 20; data[p + 3] = 145;
        } else {
          const hex = MINERAL_BY_ID[mId]?.color || '#ffffff';
          const r = parseInt(hex.slice(1, 3), 16);
          const g = parseInt(hex.slice(3, 5), 16);
          const b = parseInt(hex.slice(5, 7), 16);
          data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = isRareMineral(mId) ? 245 : 210;
        }
      }
    }
    this.heatmapCtx.putImageData(this._heatmapImage, 0, 0);
  }

  _drawHeatmapOverlay(ctx) {
    this._refreshHeatmap(this.overlayMode);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.heatmapCanvas, 0, 0, this.worldMap.width * TILE_SIZE, this.worldMap.height * TILE_SIZE);
    ctx.restore();
  }

  _drawDiplomacyOverlay(ctx, sim, zoom) {
    const active = sim.civManager.getActiveCivs();
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const rel = sim.civManager.getRelation(a.id, b.id);
        if (rel.status === 'peace' || rel.status === 'neutral') continue;
        let color = 'rgba(180, 198, 218, 0.55)';
        let dash = [6 / zoom, 6 / zoom];
        let lw = 1.6 / zoom;
        if (rel.status === 'allied' || rel.status === 'trade' || rel.status === 'friendly') {
          color = rel.status === 'allied' ? 'rgba(126, 224, 184, 0.9)' : 'rgba(92, 196, 230, 0.78)';
          dash = [];
        } else if (rel.status === 'tense' || rel.status === 'rivalry') {
          color = 'rgba(242, 193, 78, 0.85)';
        } else if (rel.status === 'war' || rel.status === 'hostile') {
          color = 'rgba(242, 107, 107, 0.95)';
          dash = [];
          lw = 2.6 / zoom;
        }
        const ax = a.centerX * TILE_SIZE;
        const ay = a.centerY * TILE_SIZE;
        const bx = b.centerX * TILE_SIZE;
        const by = b.centerY * TILE_SIZE;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.2, lw);
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Compact relation label pill at midpoint so colored lines are self-explanatory
        ctx.setLineDash([]);
        const label = RELATION_LABELS[rel.status] || rel.status;
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        ctx.font = 'bold 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(10, 17, 26, 0.86)';
        ctx.fillRect(mx - tw * 0.5 - 5, my - 8, tw + 10, 14);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - tw * 0.5 - 5, my - 8, tw + 10, 14);
        ctx.fillStyle = '#f2f7fc';
        ctx.fillText(label, mx, my + 2.5);
        ctx.restore();
      }
    }
  }

  _drawDangerOverlay(ctx, sim, visible, zoom) {
    const lw = Math.max(1.1, 1.8 / zoom);
    ctx.save();
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      if (e.infected) {
        ctx.strokeStyle = 'rgba(124, 242, 92, 0.92)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(e.x * TILE_SIZE, e.y * TILE_SIZE, 2.2 * TILE_SIZE, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.species === SPECIES.WOLF || e.species === SPECIES.BEAR || e.species === SPECIES.BOAR) {
        ctx.strokeStyle = e.species === SPECIES.BOAR ? 'rgba(242, 193, 78, 0.55)' : 'rgba(242, 107, 107, 0.65)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(e.x * TILE_SIZE, e.y * TILE_SIZE, 2.6 * TILE_SIZE, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const active = sim.civManager.getActiveCivs();
    for (const civ of active) {
      if (!civ.campaign) continue;
      ctx.fillStyle = 'rgba(242, 107, 107, 0.16)';
      ctx.beginPath();
      ctx.arc(civ.campaign.targetX * TILE_SIZE, civ.campaign.targetY * TILE_SIZE, 5 * TILE_SIZE, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawClimateOverlay(ctx, sim) {
    const season = getSeasonInfo(sim.season);
    const w = this.viewW;
    const h = this.viewH;
    ctx.save();
    ctx.fillStyle = season.tint;
    ctx.fillRect(0, 0, w, h);

    const weather = sim.weather;
    const t = performance.now() * 0.001;
    if (weather === 'fog') {
      ctx.fillStyle = 'rgba(205, 220, 236, 0.13)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'rain' || weather === 'storm') {
      const count = weather === 'storm' ? 95 : 55;
      const speedY = weather === 'storm' ? 420 : 280;
      const slant = weather === 'storm' ? -9 : -4;
      ctx.strokeStyle = weather === 'storm' ? 'rgba(170, 205, 245, 0.42)' : 'rgba(130, 190, 245, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const px = ((i * 197 + t * (weather === 'storm' ? -150 : -55)) % w + w) % w;
        const py = ((i * 131 + t * speedY) % h + h) % h;
        ctx.moveTo(px, py);
        ctx.lineTo(px + slant, py + 12);
      }
      ctx.stroke();
    } else if (weather === 'snow') {
      ctx.fillStyle = 'rgba(235, 246, 255, 0.65)';
      for (let i = 0; i < 64; i++) {
        const drift = Math.sin(t * 0.9 + i) * 18;
        const px = ((i * 173 + drift + t * 14) % w + w) % w;
        const py = ((i * 109 + t * 48) % h + h) % h;
        ctx.fillRect(px, py, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
      }
    }
    ctx.restore();
  }

  _drawPowerEffects(ctx, sim) {
    for (const eff of sim.powerSystem.activeEffects) {
      const progress = Math.min(1, eff.age / eff.duration);
      const alpha = 1 - progress;
      const cx = eff.x * TILE_SIZE;
      const cy = eff.y * TILE_SIZE;
      const maxR = eff.radius * TILE_SIZE;
      const curR = maxR * (0.25 + 0.75 * progress);

      ctx.save();
      ctx.globalAlpha = alpha * 0.25;
      ctx.fillStyle = eff.color;
      ctx.beginPath();
      ctx.arc(cx, cy, curR, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = eff.color;
      ctx.lineWidth = Math.max(1.5, 2.5 / this.camera.zoom);
      ctx.beginPath();
      ctx.arc(cx, cy, curR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = eff.color;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + progress * 2.2;
        const dist = maxR * (0.3 + ((i % 3) * 0.22));
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist - (eff.type === 'rain' ? (1 - progress) * 12 : 0);
        ctx.fillRect(px - 1.5, py - 1.5, 3, eff.type === 'rain' ? 5 : 3);
      }
      ctx.restore();
    }
  }

  _drawCivBorders(ctx, sim, zoom) {
    const grid = sim.civManager.getTerritoryGrid(this.worldMap);
    const { zoneSize, zW, zH, owners } = grid;
    if (zW === 0 || zH === 0) return;

    const colors = new Map();
    const activeCivs = sim.civManager.getActiveCivs();
    for (let i = 0; i < activeCivs.length; i++) {
      colors.set(activeCivs[i].id, activeCivs[i].color);
    }

    const cellPx = zoneSize * TILE_SIZE;
    const isLens = this.overlayMode === 'territory';
    const fillAlpha = isLens ? 0.30 : 0.13;
    const edgeAlpha = isLens ? 0.95 : 0.78;
    const gridAlpha = isLens ? 0.10 : 0.045;
    const bw = Math.max(2, Math.min(6, Math.round((isLens ? 4 : 3) / Math.max(0.45, zoom))));

    ctx.save();
    // Pass 1: Square zone tint fills + subtle WorldBox chunk grid
    for (let zy = 0; zy < zH; zy++) {
      const py = zy * cellPx;
      for (let zx = 0; zx < zW; zx++) {
        const owner = owners[zy * zW + zx];
        if (!owner) continue;
        const color = colors.get(owner);
        if (!color) continue;
        const px = zx * cellPx;
        ctx.globalAlpha = fillAlpha;
        ctx.fillStyle = color;
        ctx.fillRect(px, py, cellPx, cellPx);
        ctx.globalAlpha = gridAlpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.75, 1 / Math.max(0.5, zoom));
        ctx.strokeRect(px + 0.5, py + 0.5, cellPx - 1, cellPx - 1);
      }
    }

    // Pass 2: Stepped outer perimeter edges only (mutually exclusive, zero border overlap)
    const ownerAt = (zx, zy) => (zx >= 0 && zx < zW && zy >= 0 && zy < zH ? owners[zy * zW + zx] : 0);
    for (let zy = 0; zy < zH; zy++) {
      const py = zy * cellPx;
      for (let zx = 0; zx < zW; zx++) {
        const owner = owners[zy * zW + zx];
        if (!owner) continue;
        const color = colors.get(owner);
        if (!color) continue;
        const px = zx * cellPx;

        const diffN = ownerAt(zx, zy - 1) !== owner;
        const diffS = ownerAt(zx, zy + 1) !== owner;
        const diffW = ownerAt(zx - 1, zy) !== owner;
        const diffE = ownerAt(zx + 1, zy) !== owner;
        if (!diffN && !diffS && !diffW && !diffE) continue;

        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#11161d';
        if (diffN) ctx.fillRect(px, py, cellPx, bw + 1);
        if (diffS) ctx.fillRect(px, py + cellPx - bw - 1, cellPx, bw + 1);
        if (diffW) ctx.fillRect(px, py, bw + 1, cellPx);
        if (diffE) ctx.fillRect(px + cellPx - bw - 1, py, bw + 1, cellPx);

        ctx.globalAlpha = edgeAlpha;
        ctx.fillStyle = color;
        if (diffN) ctx.fillRect(px, py + 1, cellPx, bw - 1);
        if (diffS) ctx.fillRect(px, py + cellPx - bw, cellPx, bw - 1);
        if (diffW) ctx.fillRect(px + 1, py, bw - 1, cellPx);
        if (diffE) ctx.fillRect(px + cellPx - bw, py, bw - 1, cellPx);
      }
    }
    ctx.restore();
  }

  _drawVillagePaths(ctx, sim) {
    const activeCivs = sim.civManager.getActiveCivs();
    ctx.save();
    for (let i = 0; i < activeCivs.length; i++) {
      const civ = activeCivs[i];
      const hall = civ.buildings.find((b) => b.type === 'hall');
      if (!hall) continue;
      const hubs = [{ x: hall.tx + 0.5, y: hall.ty + 0.72 }];
      if (Array.isArray(civ.annexedZones)) {
        for (const z of civ.annexedZones) hubs.push({ x: z.x, y: z.y });
      }
      for (let j = 0; j < civ.buildings.length; j++) {
        const b = civ.buildings[j];
        if (b === hall || b.type === 'bridge' || b.type === 'farm' || b.built === false) continue;
        let hub = hubs[0];
        let bestDist = Math.hypot(b.tx + 0.5 - hub.x, b.ty + 0.72 - hub.y);
        for (let k = 1; k < hubs.length; k++) {
          const d = Math.hypot(b.tx + 0.5 - hubs[k].x, b.ty + 0.72 - hubs[k].y);
          if (d < bestDist) {
            bestDist = d;
            hub = hubs[k];
          }
        }
        if (bestDist > 26) continue;
        const hx = hub.x * TILE_SIZE;
        const hy = hub.y * TILE_SIZE;
        const bx = (b.tx + 0.5) * TILE_SIZE;
        const by = (b.ty + 0.72) * TILE_SIZE;
        // Soft warm dirt lane connecting spaced buildings to nearest hub
        ctx.fillStyle = 'rgba(138, 112, 78, 0.55)';
        ctx.fillRect(Math.min(hx, bx) - 2.5, hy - 2.5, Math.abs(bx - hx) + 5, 5);
        ctx.fillRect(bx - 2.5, Math.min(hy, by) - 2.5, 5, Math.abs(by - hy) + 5);
        ctx.fillStyle = '#c4a97d';
        ctx.fillRect(Math.min(hx, bx) - 1.5, hy - 1.5, Math.abs(bx - hx) + 3, 3);
        ctx.fillRect(bx - 1.5, Math.min(hy, by) - 1.5, 3, Math.abs(by - hy) + 3);
      }
    }
    ctx.restore();
  }

  _drawCivLabels(ctx, sim, zoom) {
    if (zoom < 0.3 && this.overlayMode !== 'territory' && this.overlayMode !== 'food') return;
    const activeCivs = sim.civManager.getActiveCivs();
    for (const civ of activeCivs) {
      const cx = civ.centerX * TILE_SIZE;
      const cy = civ.centerY * TILE_SIZE;
      ctx.save();
      const extra = this.overlayMode === 'food' ? ` · 🌾${Math.round(civ.resources?.food || 0)}` : '';
      const label = `${civ.name} (${civ.memberIds.length})${extra}`;
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width;
      const lx = cx;
      const ly = cy - 48;
      ctx.fillStyle = 'rgba(10, 17, 26, 0.82)';
      ctx.fillRect(lx - tw * 0.5 - 5, ly - 10, tw + 10, 14);
      ctx.strokeStyle = civ.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - tw * 0.5 - 5, ly - 10, tw + 10, 14);
      ctx.fillStyle = '#f2f7fc';
      ctx.fillText(label, lx, ly + 0.5);

      if (zoom >= 0.45 && Array.isArray(civ.annexedZones)) {
        ctx.font = 'bold 9.5px "Segoe UI", sans-serif';
        for (const z of civ.annexedZones) {
          const zLabel = `${civ.name} (Chiếm đóng)`;
          const ztw = ctx.measureText(zLabel).width;
          const zx = z.x * TILE_SIZE;
          const zy = z.y * TILE_SIZE - 26;
          ctx.fillStyle = 'rgba(10, 17, 26, 0.78)';
          ctx.fillRect(zx - ztw * 0.5 - 4, zy - 9, ztw + 8, 13);
          ctx.strokeStyle = civ.color;
          ctx.strokeRect(zx - ztw * 0.5 - 4, zy - 9, ztw + 8, 13);
          ctx.fillStyle = '#f2f7fc';
          ctx.fillText(zLabel, zx, zy + 0.5);
        }
      }
      ctx.restore();
    }
  }

  _drawTradeRoutes(ctx, sim, zoom, selection) {
    const showAll = this.overlayMode === 'territory' || zoom >= 0.45;
    const list = showAll
      ? this._visibleBuf
      : (selection?.selectedId != null ? [sim.entityById.get(selection.selectedId)].filter(Boolean) : []);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive || e.state !== 'trade' || !e.tradeMission || e.tradeMission.phase === 'pickup') continue;
      const isSea = Boolean(e.inBoat || e.tradeMission.seaRoute);
      if (!isSea && this.overlayMode !== 'territory' && zoom < 0.65 && selection?.selectedId !== e.id) continue;
      const isSelected = selection?.selectedId === e.id;
      ctx.save();
      ctx.strokeStyle = isSea
        ? (isSelected ? 'rgba(145, 232, 255, 0.95)' : 'rgba(110, 215, 255, 0.72)')
        : (isSelected ? 'rgba(242, 193, 78, 0.85)' : 'rgba(242, 193, 78, 0.35)');
      ctx.lineWidth = Math.max(1.1, (isSelected ? 2.4 : (isSea ? 1.8 : 1.4)) / zoom);
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.beginPath();
      ctx.moveTo(e.x * TILE_SIZE, e.y * TILE_SIZE);
      ctx.lineTo(e.targetX * TILE_SIZE, e.targetY * TILE_SIZE);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawCampaigns(ctx, sim, zoom) {
    const active = sim.civManager.getActiveCivs();
    for (const civ of active) {
      const c = civ.campaign;
      if (!c) continue;
      const sx = civ.centerX * TILE_SIZE;
      const sy = civ.centerY * TILE_SIZE;
      const tx = c.targetX * TILE_SIZE;
      const ty = c.targetY * TILE_SIZE;

      ctx.save();
      ctx.strokeStyle = 'rgba(242, 107, 107, 0.52)';
      ctx.lineWidth = Math.max(1.3, 1.8 / zoom);
      ctx.setLineDash([8 / zoom, 5 / zoom]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(242, 107, 107, 0.78)';
      ctx.beginPath();
      ctx.arc(tx, ty, 3 * TILE_SIZE, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawBuilding(ctx, b, civColor) {
    if (b.type === 'bridge') return; // Completed bridge renders directly on tile cache

    const cx = Math.round((b.tx + 0.5) * TILE_SIZE);
    const baseY = Math.round((b.ty + 0.85) * TILE_SIZE);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Construction site / upgrade scaffolding (pure pixel blocks)
    if (b.built === false) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(cx - 10, baseY - 2, 20, 4);
      ctx.fillRect(cx - 12, baseY - 1, 24, 2);
      ctx.fillStyle = 'rgba(176, 125, 79, 0.35)';
      ctx.fillRect(cx - 10, baseY - 12, 20, 12);
      ctx.fillStyle = '#9e7040';
      ctx.fillRect(cx - 10, baseY - 16, 2, 16);
      ctx.fillRect(cx + 8, baseY - 16, 2, 16);
      ctx.fillRect(cx - 11, baseY - 12, 22, 2);
      ctx.fillStyle = '#d9b44a';
      ctx.fillRect(cx - 7, baseY - 6, 14, 2);
      const pct = Math.max(0, Math.min(1, (b.progress || 0) / Math.max(1, b.workRequired || 80)));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillRect(cx - 12, baseY - 22, 24, 3);
      ctx.fillStyle = '#7ee0b8';
      ctx.fillRect(cx - 12, baseY - 22, Math.round(24 * pct), 3);
      ctx.restore();
      return;
    }

    const lv = b.level || 1;
    const variant = Number.isFinite(b.variant) ? b.variant : ((b.id || 0) % 3);
    const sprite = getBuildingSprite(b.type, lv, variant, civColor);
    const now = performance.now();

    // Animated water ripples behind stilt houses
    if (b.type === 'stilt_house') {
      const wave = Math.floor((now * 0.004 + b.id) % 3);
      ctx.fillStyle = `rgba(218, 244, 255, ${0.42 - wave * 0.1})`;
      ctx.fillRect(cx - 11 - wave, baseY - 1, 22 + wave * 2, 1);
      ctx.fillRect(cx - 9 - wave, baseY + 1, 18 + wave * 2, 1);
    }

    // Soft fire / wonder halos under sprite
    if (b.type === 'campfire' || (b.type === 'hall' && lv <= 1)) {
      ctx.fillStyle = 'rgba(255, 136, 48, 0.18)';
      ctx.fillRect(cx - 13, baseY - 8, 26, 8);
      ctx.fillRect(cx - 10, baseY - 11, 20, 14);
    } else if (b.type === 'wonder') {
      const pulse = 0.2 + Math.sin(now * 0.004) * 0.1;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(cx - 22, baseY - 38, 44, 38);
      ctx.fillRect(cx - 16, baseY - 46, 32, 48);
      ctx.restore();
    }

    // Crisp stepped pixel ground shadow
    if (b.type !== 'farm' && b.type !== 'pasture' && b.type !== 'dock' && b.type !== 'stilt_house') {
      const sw = Math.max(8, Math.round(sprite.width * 0.34));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(cx - sw + 2, baseY - 2, (sw - 2) * 2, 4);
      ctx.fillRect(cx - sw, baseY - 1, sw * 2, 2);
    }

    ctx.drawImage(sprite, cx - sprite.anchorX, baseY - sprite.anchorY);

    // Lightweight animated pixel overlays
    if (b.type === 'campfire' || (b.type === 'hall' && lv <= 1)) {
      const f = Math.round(Math.sin(now * 0.012 + b.id));
      const fy = b.type === 'hall' ? baseY - 5 : baseY - 3;
      ctx.fillStyle = '#e8502c';
      ctx.fillRect(cx - 4, fy - 5, 8, 5);
      ctx.fillRect(cx - 3, fy - 9 - f, 6, 4 + f);
      ctx.fillRect(cx - 1, fy - 13 - f, 2, 4);
      ctx.fillStyle = '#ff9c33';
      ctx.fillRect(cx - 2, fy - 6, 4, 5);
      ctx.fillRect(cx - 1 + (f > 0 ? 1 : 0), fy - 10, 2, 4);
      ctx.fillStyle = '#fff39e';
      ctx.fillRect(cx - 1, fy - 5, 2, 3);
    } else if (b.type === 'windmill') {
      const ang = now * 0.0014 + b.id;
      ctx.save();
      ctx.translate(cx, baseY - 25);
      ctx.rotate(ang);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.fillStyle = '#4e331f';
        ctx.fillRect(-1, -17, 2, 17);
        ctx.fillStyle = '#f4ebd4';
        ctx.fillRect(1, -16, 4, 11);
        ctx.fillStyle = '#9e7c56';
        ctx.fillRect(1, -12, 4, 1);
        ctx.fillRect(1, -8, 4, 1);
      }
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawTree(ctx, tree) {
    const sp = this.treeSprites[tree.spriteIdx] || this.treeSprites[0];
    ctx.fillStyle = 'rgba(14, 24, 16, 0.28)';
    ctx.beginPath();
    ctx.ellipse(tree.px + 1, tree.baseY + 1, 9, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(tree.px, tree.baseY);
    if (tree.flip) ctx.scale(-1, 1);
    ctx.drawImage(sp, -16, -32);
    ctx.restore();

    if (tree.hasBerries) {
      ctx.fillStyle = '#e85a5a';
      ctx.fillRect(tree.px - 4, tree.baseY - 17, 2, 2);
      ctx.fillRect(tree.px + 3, tree.baseY - 15, 2, 2);
    }
  }

  _drawGroupSelection(ctx, grp, zoom) {
    const cx = grp.x * TILE_SIZE;
    const cy = grp.y * TILE_SIZE;
    const r = grp.radius * TILE_SIZE;
    ctx.save();
    ctx.fillStyle = 'rgba(126, 224, 184, 0.08)';
    ctx.strokeStyle = 'rgba(126, 224, 184, 0.85)';
    ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
    ctx.setLineDash([8 / zoom, 5 / zoom]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawJobAccessory(ctx, e, px, py, size, civColor = null) {
    if (e.species !== SPECIES.HUMAN || !e.job) return;
    if (e.job === 'guard') {
      ctx.fillStyle = '#b4c2d1';
      ctx.fillRect(px - 4.5, py - size + 3, 9, 3);
      const sx = px + (e.facing >= 0 ? 3.5 : -7.5);
      ctx.fillStyle = '#7f8fa3';
      ctx.fillRect(sx, py - 8, 4, 5);
      if (civColor) {
        ctx.fillStyle = civColor;
        ctx.fillRect(sx + 1, py - 7, 2, 3);
      }
    } else if (e.job === 'farmer' || e.job === 'fisher') {
      ctx.fillStyle = '#e6c66b';
      ctx.fillRect(px - 6, py - size + 3, 12, 2);
      ctx.fillRect(px - 3.5, py - size + 1, 7, 2);
      if (civColor) {
        ctx.fillStyle = civColor;
        ctx.fillRect(px - 3.5, py - size + 2, 7, 1);
      }
    } else if (e.job === 'miner') {
      ctx.fillStyle = '#d9b44a';
      ctx.fillRect(px - 4, py - size + 2, 8, 2.5);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(px + (e.facing >= 0 ? 1 : -3), py - size + 2.5, 2, 1.5);
    } else if (e.job === 'healer') {
      ctx.fillStyle = '#f2f7fc';
      ctx.fillRect(px - 4.5, py - size + 2, 9, 3);
      ctx.fillStyle = '#e85d5d';
      ctx.fillRect(px - 0.8, py - size + 2.2, 1.6, 2.6);
      ctx.fillRect(px - 1.5, py - size + 2.9, 3, 1.2);
    } else if (e.job === 'merchant') {
      ctx.fillStyle = '#9c6e44';
      ctx.fillRect(px + (e.facing >= 0 ? -7 : 3), py - 9, 4, 5);
    }
  }

  _drawCarcasses(ctx, sim, minX, maxX, minY, maxY) {
    const list = sim.carcasses;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.meat <= 0.1) continue;
      if (c.x < minX - 1 || c.x > maxX + 1 || c.y < minY - 1 || c.y > maxY + 1) continue;
      const px = c.x * TILE_SIZE;
      const py = c.y * TILE_SIZE;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(px - 3.5, py - 1, 7, 3);
      ctx.fillStyle = '#c84b4b';
      ctx.fillRect(px - 2.5, py - 2.5, 5, 3.5);
      ctx.fillStyle = '#f2e8d5';
      ctx.fillRect(px - 3.5, py - 1.5, 1.5, 1.5);
      ctx.fillRect(px + 2, py - 1.5, 1.5, 1.5);
    }
  }

  _drawEntity(ctx, e, zoom, selection, sim) {
    const px = e.x * TILE_SIZE;
    const py = e.y * TILE_SIZE;
    const isSelected = selection?.selectedId === e.id;
    const isFollowed = selection?.followEntityId === e.id;
    const isHovered = selection?.hoveredEntityId === e.id && !isSelected;
    const moving = Math.abs(e.vx) + Math.abs(e.vy) > 0.1;
    const frameIdx = moving && (Math.floor(e.walkPhase) & 1) ? 1 : 0;
    const bob = moving ? Math.abs(Math.sin(e.walkPhase * 1.4)) * 1.2 : 0;

    let sprite;
    const humanCivColor = (e.species === SPECIES.HUMAN && e.civId != null)
      ? (sim.civManager?.getCiv(e.civId)?.color || null)
      : null;
    if (e.species === SPECIES.HUMAN) {
      sprite = getHumanSprite(e.variant, e.job, humanCivColor, frameIdx);
    } else {
      const bank = this.sprites[e.species] || this.sprites.deer;
      sprite = bank[frameIdx];
    }

    if (isSelected || isHovered) {
      ctx.save();
      ctx.lineWidth = Math.max(1.0, 1.8 / zoom);
      ctx.strokeStyle = isSelected ? '#7ee0b8' : 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(px, py + 2.5, 9, 4.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (isFollowed) {
        ctx.strokeStyle = '#ffd166';
        ctx.beginPath();
        ctx.ellipse(px, py + 2.5, 11.5, 5.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    const isChild = isChildEntity(e);
    const baseSize = ENTITY_SIZES[e.species] || 14;
    const size = isChild ? Math.round(baseSize * 0.74) : baseSize;
    const half = size * 0.5;
    const isBird = e.species === SPECIES.BIRD;
    const isFish = e.species === SPECIES.FISH;
    const tx = Math.floor(e.x);
    const ty = Math.floor(e.y);
    const curTile = this.worldMap.getTile(tx, ty);
    const onWater = (curTile === TERRAIN.SHALLOW_WATER || curTile === TERRAIN.DEEP_WATER) && !this.worldMap.hasBridge(tx, ty);
    const isWading = getSpeciesConfig(e.species).locomotion === 'land' && onWater && !e.inBoat;

    // Ground shadow, animated role-based boats/ships, or wading water ripples
    if (e.inBoat) {
      const isMerchantShip = e.job === 'merchant' || e.state === 'trade';
      const isWarShip = e.job === 'guard' && (e.state === 'march' || Boolean(sim.civManager?.getCiv(e.civId)?.campaign));
      if (onWater) {
        const wave = ((performance.now() * 0.0025 + e.id * 1.1) % 1);
        ctx.save();
        ctx.strokeStyle = `rgba(218, 244, 255, ${(1 - wave) * 0.7})`;
        ctx.lineWidth = isMerchantShip ? 1.4 : 1.1;
        const rx = isMerchantShip ? 15 + wave * 9 : 10 + wave * 7;
        const ry = isMerchantShip ? 4.5 + wave * 3 : 3.2 + wave * 2.5;
        ctx.beginPath();
        ctx.ellipse(px, py + 3.5, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const civColor = e.civId != null ? (sim.civManager?.getCiv(e.civId)?.color || '#e6dec8') : '#e6dec8';
      const dir = e.facing >= 0 ? 1 : -1;
      if (isMerchantShip) {
        // Grand Merchant Sea-Trade Ship with cargo crates, tall mast & billowing striped square sail
        ctx.fillStyle = 'rgba(10, 28, 46, 0.38)';
        ctx.beginPath();
        ctx.ellipse(px, py + 4.5, 16, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b1d24';
        ctx.beginPath();
        ctx.moveTo(px - 16, py - 2);
        ctx.lineTo(px + 16, py - 2);
        ctx.lineTo(px + 11, py + 6);
        ctx.lineTo(px - 11, py + 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#754b2c';
        ctx.beginPath();
        ctx.moveTo(px - 14.5, py - 1);
        ctx.lineTo(px + 14.5, py - 1);
        ctx.lineTo(px + 10, py + 4.5);
        ctx.lineTo(px - 10, py + 4.5);
        ctx.closePath();
        ctx.fill();
        // Deck rail & cargo crates/barrels
        ctx.fillStyle = '#b08050';
        ctx.fillRect(px - 12, py - 1.5, 24, 2);
        ctx.fillStyle = '#d9a452';
        ctx.fillRect(px - 9, py - 5, 5, 4);
        ctx.fillStyle = '#9c5a34';
        ctx.fillRect(px + 4, py - 4.5, 4.5, 3.5);
        // Tall mast & billowing striped square sail
        ctx.fillStyle = '#3b2618';
        ctx.fillRect(px - 1, py - 22, 2, 21);
        ctx.fillStyle = '#f5efe0';
        ctx.fillRect(px - 7 * dir, py - 20, 14 * dir, 12);
        ctx.fillStyle = civColor;
        ctx.fillRect(px - 7 * dir, py - 16, 14 * dir, 3.5);
        ctx.strokeStyle = '#1b1d24';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.min(px - 7, px + 7), py - 20, 14, 12);
        // Pennant flag
        ctx.fillStyle = civColor;
        ctx.fillRect(px, py - 25, 7 * dir, 3.5);
        if (zoom >= 0.55) {
          ctx.fillStyle = '#ffd166';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('$', px, py - 28);
        }
      } else {
        // War Longboat or Fishing Skiff
        ctx.fillStyle = 'rgba(10, 28, 46, 0.35)';
        ctx.beginPath();
        ctx.ellipse(px, py + 3.5, 12, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isWarShip ? '#3e291b' : '#5f3c22';
        ctx.beginPath();
        ctx.moveTo(px - 11, py - 1);
        ctx.lineTo(px + 11, py - 1);
        ctx.lineTo(px + 7.5, py + 4);
        ctx.lineTo(px - 7.5, py + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = isWarShip ? '#6e472d' : '#9c6c41';
        ctx.fillRect(px - 9, py - 1, 18, 2);
        if (isWarShip) {
          ctx.fillStyle = '#c8d2de';
          for (let sx = -7; sx <= 5; sx += 4) {
            ctx.beginPath();
            ctx.arc(px + sx + 1, py + 1.5, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.fillStyle = '#472f1d';
        ctx.fillRect(px + (dir > 0 ? 3 : -4), py - 13, 1.5, 12);
        ctx.fillStyle = isWarShip ? civColor : '#f2ede2';
        ctx.beginPath();
        ctx.moveTo(px + (dir > 0 ? 4.5 : -4), py - 13);
        ctx.lineTo(px + (dir > 0 ? 11 : -11), py - 4);
        ctx.lineTo(px + (dir > 0 ? 4.5 : -4), py - 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = civColor;
        ctx.fillRect(px + (dir > 0 ? 4.5 : -8.5), py - 13, 4, 2);
      }
    } else if (isWading) {
      // Subtle submerged body shadow + 2 expanding concentric ripple rings
      ctx.fillStyle = 'rgba(16, 48, 76, 0.38)';
      ctx.beginPath();
      ctx.ellipse(px, py + 1.8, half * 0.78, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      const baseT = performance.now() * (moving ? 0.0038 : 0.0022) + e.id * 1.37;
      ctx.save();
      ctx.lineWidth = 1.1;
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        const phase = (baseT + rIdx * 0.5) % 1;
        ctx.strokeStyle = `rgba(218, 244, 255, ${(1 - phase) * 0.75})`;
        ctx.beginPath();
        ctx.ellipse(px, py + 1.2, 5 + phase * 7.5, 2 + phase * 3.0, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = isFish ? 'rgba(20, 60, 90, 0.25)' : 'rgba(12, 18, 24, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px, py + 2.2, half * 0.72, isChild ? 2.2 : 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(px, py - (isBird ? 6 : e.inBoat ? 2.5 : isWading ? bob * 0.5 : bob));
    if (e.facing < 0) ctx.scale(-1, 1);
    if (isWading) {
      // Clip lower ~38% under waterline so entity visibly wades in water
      const srcH = Math.round(sprite.height * 0.62);
      const drawH = size * 0.62;
      ctx.drawImage(sprite, 0, 0, sprite.width, srcH, -half, -(drawH - 1.2), size, drawH);
    } else {
      ctx.drawImage(sprite, -half, -(size - 3), size, size);
    }
    ctx.restore();

    if (isWading) {
      ctx.fillStyle = 'rgba(202, 240, 255, 0.78)';
      ctx.fillRect(px - half * 0.65, py + 0.5, size * 0.65, 1.4);
    }

    if (zoom >= 0.65 && !e.inBoat && !isChild) {
      this._drawJobAccessory(ctx, e, px, py - (isWading ? bob * 0.5 : bob) + (isWading ? size * 0.38 - 1.8 : 0), size, humanCivColor);
    }

    // Swinging tool animation & impact particles while chopping wood or mining ore
    if (zoom >= 0.7 && e.species === SPECIES.HUMAN && e.state === 'work' && !moving && !e.inBoat) {
      const isChopping = e.workResource === 'wood' && e.job !== 'miner';
      const isMining = e.job === 'miner';
      if (isChopping || isMining) {
        const dir = e.facing >= 0 ? 1 : -1;
        const swing = Math.sin(performance.now() * 0.015 + e.id * 2.1);
        const angle = dir * (0.25 + swing * 0.78);
        ctx.save();
        ctx.translate(px + dir * 3, py - 6);
        ctx.rotate(angle);
        ctx.fillStyle = '#6e4930';
        ctx.fillRect(-1, -9, 2, 10);
        if (isChopping) {
          ctx.fillStyle = '#cfd8e3';
          ctx.fillRect(dir > 0 ? 0.5 : -4.5, -10, 4, 4);
        } else {
          ctx.fillStyle = '#b4c2d1';
          ctx.fillRect(-3.5, -10, 7, 2.5);
        }
        ctx.restore();
        if (swing > 0.65) {
          const sparkX = px + dir * 8;
          const sparkY = py - 5;
          ctx.fillStyle = isChopping ? '#c9965b' : '#ffe082';
          ctx.fillRect(sparkX, sparkY - 2, 2, 2);
          ctx.fillRect(sparkX + dir * 2, sparkY + 1, 1.5, 1.5);
        }
      }
    }

    if (e.infected && zoom >= 0.55) {
      ctx.fillStyle = '#7cf25c';
      ctx.beginPath();
      ctx.arc(px, py - size - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (e.blessed && zoom >= 0.85) {
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(px - 1.5, py - size - 2, 3, 3);
    }

    // Crisp red-gold clash flash during melee war/combat hits
    if (e.state === 'attacking' && e.attackCooldown > 0.35 && zoom >= 0.65) {
      const fx = px + (e.facing >= 0 ? 7 : -7);
      const fy = py - 7;
      ctx.fillStyle = '#ff6b52';
      ctx.fillRect(fx - 3, fy - 1, 6, 2);
      ctx.fillRect(fx - 1, fy - 3, 2, 6);
      ctx.fillStyle = '#fff0a8';
      ctx.fillRect(fx - 1, fy - 1, 2, 2);
    }

    if (isSelected && zoom >= 0.65) {
      ctx.fillStyle = '#e8fff5';
      ctx.font = 'bold 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(e.name, px, py - size - 8);
    }

    if (zoom >= 0.85) {
      if (e.carryAmount > 0) {
        const minColor = MINERAL_BY_KEY[e.carryType]?.color;
        ctx.fillStyle = minColor || (e.carryType === 'food' ? '#ffd166' : '#b07d4f');
        ctx.fillRect(px + (e.facing >= 0 ? 5 : -9), py - 7, 4, 4);
      }
      if (e.pregnantTimer > 0) {
        ctx.fillStyle = '#ff9ebb';
        ctx.fillRect(px - 1.5, py - size - 1, 3, 3);
      }
      if (e.hp < e.maxHp) {
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(px - 8, py - size - 4, 16, 2.5);
        ctx.fillStyle = ratio > 0.45 ? '#7ee081' : '#f26b6b';
        ctx.fillRect(px - 8, py - size - 4, 16 * ratio, 2.5);
      }
      if (e.state === 'trade' || e.state === 'march' || e.state === 'heal') {
        const sym = e.state === 'trade' ? '$' : e.state === 'march' ? '⚔' : '+';
        ctx.fillStyle = e.state === 'trade' ? '#f2c14e' : e.state === 'march' ? '#ff6b6b' : '#7ee0b8';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(sym, px, py - size - 5);
      } else if (zoom >= 1.2 && ['resting', 'fleeing', 'chasing', 'attacking', 'searching', 'eating', 'seek_mate', 'migrate', 'build', 'craft'].includes(e.state)) {
        const symbol = e.state === 'resting'
          ? 'z'
          : e.state === 'attacking'
            ? '×'
            : e.state === 'fleeing'
              ? '»'
              : e.state === 'searching'
                ? '?'
                : e.state === 'eating'
                  ? '♦'
                  : e.state === 'seek_mate'
                    ? '♥'
                    : e.state === 'migrate'
                      ? '→'
                      : (e.state === 'build' || e.state === 'craft')
                        ? '⚒'
                        : '!';
        ctx.fillStyle = e.state === 'resting'
          ? '#9ed4ff'
          : e.state === 'attacking'
            ? '#ff7b54'
            : e.state === 'fleeing'
              ? '#ffe066'
              : e.state === 'searching'
                ? '#c4d7f2'
                : e.state === 'eating'
                  ? '#7ee081'
                  : e.state === 'seek_mate'
                    ? '#ff9ebb'
                    : e.state === 'migrate'
                      ? '#7ee0b8'
                      : (e.state === 'build' || e.state === 'craft')
                        ? '#f5b27a'
                        : '#ffd166';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(symbol, px, py - size - 5);
      }
    }
  }

  _drawHoverCursor(ctx) {
    if (!this.hoverTile || this.activeTool === 'pan') return;
    const { tx, ty } = this.hoverTile;
    if (!this.worldMap.inBounds(tx, ty)) return;

    ctx.lineWidth = 1.5 / this.camera.zoom;
    if (this.activeTool.startsWith('terrain:') || this.activeTool.startsWith('mineral:')) {
      const r = Math.floor(this.brushSize / 2);
      const x = (tx - r) * TILE_SIZE;
      const y = (ty - r) * TILE_SIZE;
      const size = this.brushSize * TILE_SIZE;
      if (this.activeTool.startsWith('mineral:')) {
        const mId = Number(this.activeTool.split(':')[1]);
        ctx.strokeStyle = MINERAL_BY_ID[mId]?.color || '#ffffff';
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      }
      ctx.strokeRect(x, y, size, size);
    } else if (this.activeTool.startsWith('spawn:')) {
      const rTiles = this.brushSize >= 5 ? 2.8 : (this.brushSize >= 3 ? 1.6 : 0.65);
      ctx.strokeStyle = '#7ee0b8';
      ctx.beginPath();
      ctx.arc((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, rTiles * TILE_SIZE, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.activeTool.startsWith('power:')) {
      const powerId = this.activeTool.split(':')[1];
      const def = POWERS[powerId];
      if (def) {
        const cx = this.hoverTile.fx * TILE_SIZE;
        const cy = this.hoverTile.fy * TILE_SIZE;
        ctx.strokeStyle = def.color;
        ctx.beginPath();
        ctx.arc(cx, cy, def.radius * TILE_SIZE, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}
