import { getSeasonInfo, getWeatherInfo } from '../sim/climate.js';
import { SPECIES_CONFIG } from '../sim/entity.js';
import { POWERS } from '../sim/powers.js';
import { MINERAL_BY_ID } from '../world/minerals.js';
import { getTerrainInfo, TERRAIN } from '../world/terrain.js';

const POWER_SVGS = {
  rain: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M6 13h11a4 4 0 0 0 0-8 5 5 0 0 0-9.6-1.2A3.5 3.5 0 0 0 6 13z" fill="#90c2f0" stroke="#1b1d24" stroke-width="1.3"/><path d="M8 16l-1.5 4M12 16l-1.5 4M16 16l-1.5 4" stroke="#5ca8e6" stroke-width="2" stroke-linecap="round"/></svg>',
  bless: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" fill="#ffd166" stroke="#1b1d24" stroke-width="1.3"/><circle cx="12" cy="11" r="2.2" fill="#fff8d6"/></svg>',
  drought: '<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="11" r="5.5" fill="#f5a642" stroke="#1b1d24" stroke-width="1.3"/><path d="M12 2v2M12 18v2M3 11h2M19 11h2M5.6 4.6l1.4 1.4M17 16l1.4 1.4M18.4 4.6L17 6M7 16l-1.4 1.4" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"/></svg>',
  inspire: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="#7ee0b8" stroke="#1b1d24" stroke-width="1.3"/></svg>',
  meteor: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M20 4L10 14" stroke="#ff9e44" stroke-width="5" stroke-linecap="round"/><path d="M19 5l-7 7" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round"/><circle cx="9" cy="15" r="5.5" fill="#e65a4f" stroke="#1b1d24" stroke-width="1.3"/><circle cx="7.5" cy="13.5" r="1.5" fill="#ffb085"/></svg>',
  harmony: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 20s-7-4.5-8.5-9A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 4c-1.5 4.5-8.5 9-8.5 9z" fill="#c792ea" stroke="#1b1d24" stroke-width="1.3"/><circle cx="9.2" cy="9.5" r="1.2" fill="#f5e6ff"/></svg>',
};

const SHORT_POWER_LABELS = {
  rain: 'Mưa',
  bless: 'Ban phước',
  drought: 'Hạn hán',
  inspire: 'Cảm hứng',
  meteor: 'Thiên thạch',
  harmony: 'Hòa hợp',
};

export function getSpawnBatchSpec(brushSize) {
  if (brushSize >= 5) return { count: 8, radius: 2.8 };
  if (brushSize >= 3) return { count: 4, radius: 1.6 };
  return { count: 1, radius: 0 };
}

/**
 * Wires mouse, keyboard, and HUD controls to simulation, map, camera, renderer, and selection.
 */
export class Controls {
  constructor({ canvas, worldMap, sim, camera, renderer, selection, inspector, familyModal = null, civPanel = null, ecoPanel = null, historyPanel = null, progressPanel = null, saveModal = null, newWorldModal = null, onResetWorld }) {
    this.canvas = canvas;
    this.worldMap = worldMap;
    this.sim = sim;
    this.camera = camera;
    this.renderer = renderer;
    this.selection = selection;
    this.inspector = inspector;
    this.familyModal = familyModal;
    this.civPanel = civPanel;
    this.ecoPanel = ecoPanel;
    this.historyPanel = historyPanel;
    this.progressPanel = progressPanel;
    this.saveModal = saveModal;
    this.newWorldModal = newWorldModal;
    this.onResetWorld = onResetWorld;

    this.activeTool = 'pan';
    this.activeCategory = 'terrain';
    this.brushSize = 3;
    this.isPanning = false;
    this.isPainting = false;
    this.pointerDownOnCanvas = false;
    this.didDrag = false;
    this.downX = 0;
    this.downY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this._lastPaintTx = null;
    this._lastPaintTy = null;
    this._lastFps = 60;
    this.keysDown = new Set();

    this.els = {
      time: document.getElementById('stat-time'),
      human: document.getElementById('stat-human'),
      animals: document.getElementById('stat-animals'),
      civs: document.getElementById('stat-civs'),
      progress: document.getElementById('stat-progress'),
      perf: document.getElementById('stat-perf'),
      tooltip: document.getElementById('tile-tooltip'),
      toast: document.getElementById('toast-banner'),
      speedButtons: document.querySelectorAll('#speed-controls [data-speed]'),
      toolButtons: document.querySelectorAll('#tool-buttons [data-tool]'),
      catButtons: document.querySelectorAll('#tool-buttons [data-cat]'),
      toolGroups: document.querySelectorAll('#tool-buttons [data-tool-group]'),
      powerButtons: document.querySelectorAll('#tool-buttons [data-power]'),
      overlayButtons: document.querySelectorAll('#overlay-bar [data-overlay]'),
      overlayLegend: document.getElementById('overlay-legend'),
      brushControls: document.getElementById('brush-controls'),
      brushButtons: document.querySelectorAll('#brush-controls [data-brush]'),
      dockTray: document.querySelector('.dock-tray'),
    };

    this._bindEvents();
    this._populateToolIcons();
    this.setTool('pan');
  }

  _populateToolIcons() {
    const slots = document.querySelectorAll('#tool-buttons [data-icon-kind]');
    slots.forEach((slot) => {
      const kind = slot.dataset.iconKind;
      const key = slot.dataset.iconKey;
      slot.innerHTML = '';

      if (kind === 'power') {
        slot.innerHTML = POWER_SVGS[key] || '';
        return;
      }

      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      c.className = 'tile-sprite';
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;

      if (kind === 'spawn') {
        const bank = this.renderer.sprites[key];
        const src = key === 'human' ? bank?.[0]?.[0] : bank?.[0];
        if (src) ctx.drawImage(src, 0, 0, 16, 16);
      } else if (kind === 'terrain') {
        const tId = Number(key);
        const info = getTerrainInfo(tId);
        ctx.fillStyle = info.baseColors[0];
        ctx.fillRect(1, 1, 14, 14);
        ctx.strokeStyle = '#1b1d24';
        ctx.lineWidth = 1;
        ctx.strokeRect(1.5, 1.5, 13, 13);
        if (tId === TERRAIN.DEEP_WATER || tId === TERRAIN.SHALLOW_WATER) {
          ctx.fillStyle = 'rgba(218, 244, 255, 0.55)';
          ctx.fillRect(3, 5, 5, 1);
          ctx.fillRect(8, 10, 5, 1);
        } else if (tId === TERRAIN.FOREST) {
          ctx.fillStyle = '#5a3d28'; ctx.fillRect(7, 10, 2, 4);
          ctx.fillStyle = '#215429'; ctx.fillRect(4, 4, 8, 7);
          ctx.fillStyle = '#43964a'; ctx.fillRect(5, 3, 6, 4);
        } else if (tId === TERRAIN.MOUNTAIN) {
          ctx.fillStyle = '#5a636e';
          ctx.beginPath(); ctx.moveTo(2, 14); ctx.lineTo(8, 3); ctx.lineTo(14, 14); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#edf3fa';
          ctx.beginPath(); ctx.moveTo(6, 7); ctx.lineTo(8, 3); ctx.lineTo(10, 7); ctx.closePath(); ctx.fill();
        } else if (tId === TERRAIN.GRASS) {
          ctx.fillStyle = '#f0cf5d'; ctx.fillRect(4, 6, 2, 2);
          ctx.fillStyle = '#e89d4a'; ctx.fillRect(10, 10, 2, 2);
        } else if (tId === TERRAIN.SAND) {
          ctx.fillStyle = '#b5995d'; ctx.fillRect(4, 6, 2, 1); ctx.fillRect(10, 11, 2, 1);
        }
      } else if (kind === 'mineral') {
        const mId = Number(key);
        if (mId === 0) {
          ctx.strokeStyle = '#f26b6b';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(3, 3); ctx.lineTo(13, 13); ctx.moveTo(13, 3); ctx.lineTo(3, 13); ctx.stroke();
        } else {
          const info = MINERAL_BY_ID[mId];
          ctx.fillStyle = '#2c333c';
          ctx.fillRect(3, 6, 10, 7);
          ctx.fillStyle = info?.color || '#b8c4d0';
          ctx.fillRect(4, 4, 8, 8);
          ctx.fillStyle = info?.sparkColor || '#ffffff';
          ctx.fillRect(5, 5, 3, 2);
          ctx.fillRect(9, 8, 2, 2);
        }
      }

      slot.appendChild(c);
    });
  }

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    c.addEventListener('mousedown', (e) => {
      this.pointerDownOnCanvas = true;
      this.didDrag = false;
      this.downX = e.clientX;
      this.downY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (e.button === 2 || e.button === 1 || (e.button === 0 && this.activeTool === 'pan')) {
        this.isPanning = true;
        c.classList.add('dragging');
        return;
      }
      if (e.button === 0) {
        this.isPainting = true;
        this._lastPaintTx = null;
        this._lastPaintTy = null;
        this._applyToolAtScreen(e.clientX, e.clientY);
      }
    });

    window.addEventListener('mousemove', (e) => {
      const rect = c.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = this.camera.screenToWorldTile(sx, sy, rect.width, rect.height);
      this.renderer.hoverTile = hit;

      if (this.isPanning) {
        if (!this.didDrag && Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > 4) {
          this.didDrag = true;
          this.selection.stopFollow();
        }
        if (this.didDrag) {
          this.camera.pan(e.clientX - this.lastX, e.clientY - this.lastY);
        }
      } else if (this.isPainting && (this.activeTool.startsWith('terrain:') || this.activeTool.startsWith('mineral:'))) {
        if (hit.tx !== this._lastPaintTx || hit.ty !== this._lastPaintTy) {
          this._applyToolAtScreen(e.clientX, e.clientY);
        }
      }

      if (!this.isPanning && this.activeTool === 'pan' && e.target === c) {
        this.selection.hoveredEntityId = this.selection.findHoverAtWorld(hit.fx, hit.fy, this.camera.zoom, this.sim);
      } else {
        this.selection.hoveredEntityId = null;
      }

      this._updateTooltip(hit);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener('mouseup', (e) => {
      if (this.pointerDownOnCanvas && e.button === 0 && this.activeTool === 'pan' && !this.didDrag) {
        const rect = c.getBoundingClientRect();
        const hit = this.camera.screenToWorldTile(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
        if (this.worldMap.inBounds(hit.tx, hit.ty)) {
          this.selection.pickAtWorld(hit.fx, hit.fy, this.camera.zoom, this.sim);
          this.inspector.render();
        }
      }
      this.pointerDownOnCanvas = false;
      this.isPanning = false;
      this.isPainting = false;
      this._lastPaintTx = null;
      this._lastPaintTy = null;
      c.classList.remove('dragging');
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.isPanning = false;
      this.isPainting = false;
      this._lastPaintTx = null;
      this._lastPaintTy = null;
    });

    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      this.camera.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (this._isModalOpen()) {
        if (e.code === 'Escape') {
          if (this.saveModal && this.saveModal.isOpen()) this.saveModal.close();
          else if (this.familyModal && this.familyModal.isOpen()) this.familyModal.close();
        }
        return;
      }
      this.keysDown.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        this.setSpeed(this.sim.speed === 0 ? 1 : 0);
      } else if (e.code === 'Digit1') {
        this.setSpeed(1);
      } else if (e.code === 'Digit2') {
        this.setSpeed(2);
      } else if (e.code === 'Digit3') {
        this.setSpeed(5);
      } else if (e.code === 'Escape') {
        if (this.newWorldModal && this.newWorldModal.isOpen()) {
          this.newWorldModal.close();
          return;
        }
        if (this.saveModal && this.saveModal.isOpen()) {
          this.saveModal.close();
          return;
        }
        if (this.familyModal && this.familyModal.isOpen()) {
          this.familyModal.close();
          return;
        }
        if (this.selection.selectedId != null || this.selection.groupSelection || this.selection.lastDeadSummary) {
          this.selection.clear();
          this.inspector.render();
          return;
        }
        if (this.civPanel && this.civPanel.isOpen()) {
          this.civPanel.close();
          return;
        }
        if (this.ecoPanel && this.ecoPanel.isOpen()) {
          this.ecoPanel.close();
          return;
        }
        if (this.historyPanel && this.historyPanel.isOpen()) {
          this.historyPanel.close();
          return;
        }
        if (this.progressPanel && this.progressPanel.isOpen()) {
          this.progressPanel.close();
        }
      } else if (e.code === 'KeyF') {
        this.selection.toggleFollow(this.sim);
        this.inspector.render();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    this.els.speedButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setSpeed(Number(btn.dataset.speed));
      });
    });

    this.els.toolButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setTool(btn.dataset.tool);
      });
    });

    this.els.catButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setToolCategory(btn.dataset.cat);
      });
    });

    this.els.brushButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setBrushSize(Number(btn.dataset.brush));
      });
    });

    this.els.overlayButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setOverlay(btn.dataset.overlay);
      });
    });

    document.getElementById('btn-zoom-in').addEventListener('click', () => {
      this.camera.zoomAt(1.25, this.renderer.viewW * 0.5, this.renderer.viewH * 0.5, this.renderer.viewW, this.renderer.viewH);
    });
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
      this.camera.zoomAt(1 / 1.25, this.renderer.viewW * 0.5, this.renderer.viewH * 0.5, this.renderer.viewW, this.renderer.viewH);
    });
    document.getElementById('btn-fit-world').addEventListener('click', () => {
      this.selection.stopFollow();
      this.camera.fitWorld(this.renderer.viewW, this.renderer.viewH);
      this.inspector.render();
    });
    document.getElementById('btn-new-world').addEventListener('click', () => {
      if (this.newWorldModal) this.newWorldModal.open();
      else this.onResetWorld();
    });
    document.getElementById('btn-civs').addEventListener('click', () => {
      if (this.ecoPanel) this.ecoPanel.close();
      if (this.historyPanel) this.historyPanel.close();
      if (this.progressPanel) this.progressPanel.close();
      if (this.civPanel) this.civPanel.toggle();
    });
    document.getElementById('btn-eco').addEventListener('click', () => {
      if (this.civPanel) this.civPanel.close();
      if (this.historyPanel) this.historyPanel.close();
      if (this.progressPanel) this.progressPanel.close();
      if (this.ecoPanel) this.ecoPanel.toggle();
    });
    document.getElementById('btn-history').addEventListener('click', () => {
      if (this.civPanel) this.civPanel.close();
      if (this.ecoPanel) this.ecoPanel.close();
      if (this.progressPanel) this.progressPanel.close();
      if (this.historyPanel) this.historyPanel.toggle();
    });
    document.getElementById('btn-progress').addEventListener('click', () => {
      if (this.civPanel) this.civPanel.close();
      if (this.ecoPanel) this.ecoPanel.close();
      if (this.historyPanel) this.historyPanel.close();
      if (this.progressPanel) this.progressPanel.toggle();
    });
    document.getElementById('btn-save-modal').addEventListener('click', () => {
      if (this.saveModal) this.saveModal.open();
    });
  }

  setSpeed(speed) {
    this.sim.speed = speed;
    this.els.speedButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    });
  }

  setToolCategory(cat) {
    this.activeCategory = cat;
    if (this.els.dockTray) this.els.dockTray.hidden = false;
    this.els.catButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === cat);
    });
    this.els.toolGroups.forEach((grp) => {
      grp.hidden = grp.dataset.toolGroup !== cat;
    });
    if (this.els.brushControls) {
      const showBrush = cat === 'terrain' || cat === 'mineral' || cat === 'spawn';
      this.els.brushControls.hidden = !showBrush;
      this.els.brushControls.title = cat === 'spawn'
        ? 'Số lượng thả mỗi click (1 / 4 / 8)'
        : 'Cỡ cọ vẽ';
    }
  }

  setTool(tool) {
    if (tool === 'pan') {
      if (this.els.dockTray) this.els.dockTray.hidden = true;
      if (this.els.brushControls) this.els.brushControls.hidden = true;
      this.els.catButtons.forEach((btn) => btn.classList.remove('active'));
    } else if (tool.startsWith('terrain:')) this.setToolCategory('terrain');
    else if (tool.startsWith('mineral:')) this.setToolCategory('mineral');
    else if (tool.startsWith('spawn:')) this.setToolCategory('spawn');
    else if (tool.startsWith('power:')) this.setToolCategory('power');

    this.activeTool = tool;
    this.renderer.activeTool = tool;
    this.canvas.classList.toggle('painting', tool !== 'pan');
    if (tool !== 'pan') {
      this.selection.hoveredEntityId = null;
    }
    this.els.toolButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }

  setBrushSize(size) {
    this.brushSize = size;
    this.renderer.brushSize = size;
    this.els.brushButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.brush) === size);
    });
  }

  setOverlay(mode) {
    this.renderer.setOverlayMode(mode);
    const active = this.renderer.overlayMode;
    this.els.overlayButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.overlay === active);
    });
    if (this.els.overlayLegend) {
      const legends = {
        none: '',
        territory: 'Xanh: Liên minh · Vàng: Căng thẳng · Đỏ: Chiến tranh',
        food: 'Đỏ: Cạn · Vàng: Trung bình · Xanh: Dồi dào',
        mineral: 'Màu quặng (Sáng hơn: Khoáng sản hiếm)',
        danger: 'Đỏ: Mặt trận / Thú dữ · Xanh lá: Dịch bệnh',
      };
      const text = legends[active] || '';
      this.els.overlayLegend.textContent = text;
      this.els.overlayLegend.hidden = !text;
    }
  }

  _isModalOpen() {
    return Boolean(
      (this.saveModal && this.saveModal.isOpen())
      || (this.familyModal && this.familyModal.isOpen())
      || (this.newWorldModal && this.newWorldModal.isOpen()),
    );
  }

  _applyToolAtScreen(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const hit = this.camera.screenToWorldTile(clientX - rect.left, clientY - rect.top, rect.width, rect.height);
    if (!this.worldMap.inBounds(hit.tx, hit.ty)) return;
    this._lastPaintTx = hit.tx;
    this._lastPaintTy = hit.ty;

    if (this.activeTool.startsWith('terrain:')) {
      const terrainId = Number(this.activeTool.split(':')[1]);
      this.worldMap.paintBrush(hit.tx, hit.ty, this.brushSize, terrainId);
      this._updateTooltip(hit);
    } else if (this.activeTool.startsWith('mineral:')) {
      const mineralId = Number(this.activeTool.split(':')[1]);
      this.worldMap.paintMineralBrush(hit.tx, hit.ty, this.brushSize, mineralId);
      this._updateTooltip(hit);
    } else if (this.activeTool.startsWith('spawn:')) {
      const species = this.activeTool.split(':')[1];
      const { count, radius } = getSpawnBatchSpec(this.brushSize);
      for (let i = 0; i < count; i++) {
        const ang = count === 1 ? 0 : (Math.PI * 2 * i) / count + this.sim.rng() * 0.45;
        const dist = count === 1 ? 0 : (0.35 + this.sim.rng() * 0.65) * radius;
        const sx = hit.fx + Math.cos(ang) * dist;
        const sy = hit.fy + Math.sin(ang) * dist;
        this.sim.spawnEntityAt(species, sx, sy);
      }
    } else if (this.activeTool.startsWith('power:')) {
      const powerId = this.activeTool.split(':')[1];
      this.sim.powerSystem.castPower(powerId, hit.fx, hit.fy, this.sim);
      this.updateHud();
    }
  }

  _updateTooltip(hit) {
    if (!this.worldMap.inBounds(hit.tx, hit.ty)) {
      this.els.tooltip.textContent = 'Ngoài bản đồ';
      return;
    }
    const t = this.worldMap.getTile(hit.tx, hit.ty);
    const info = getTerrainInfo(t);
    const food = Math.round(this.worldMap.getFood(hit.tx, hit.ty));
    const min = this.worldMap.getMineral(hit.tx, hit.ty);
    const minSuffix = min ? ` · Mỏ ${min.info.label}: ${min.amount}` : '';
    const bridgeSuffix = this.worldMap.hasBridge(hit.tx, hit.ty) ? ' · Cầu gỗ' : '';
    let suffix = '';
    if (this.selection.hoveredEntityId != null) {
      const hovered = this.sim.entityById.get(this.selection.hoveredEntityId);
      if (hovered) {
        suffix = ` · ${hovered.name} (${SPECIES_CONFIG[hovered.species].label})`;
      }
    }
    this.els.tooltip.textContent = `Ô (${hit.tx}, ${hit.ty}) · ${info.name}${bridgeSuffix} · Thức ăn: ${food}${minSuffix}${suffix}`;
  }

  updateKeyboardPan(dt) {
    if (this._isModalOpen()) return;
    const panSpeed = 360 * dt;
    let dx = 0;
    let dy = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) dx += panSpeed;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) dx -= panSpeed;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) dy += panSpeed;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) dy -= panSpeed;
    if (dx !== 0 || dy !== 0) {
      this.selection.stopFollow();
      this.camera.pan(dx, dy);
    }
  }

  updateHud(fps = this._lastFps) {
    if (Number.isFinite(fps)) this._lastFps = fps;
    const sInfo = getSeasonInfo(this.sim.season);
    const wInfo = getWeatherInfo(this.sim.weather);
    this.els.time.textContent = `Năm ${this.sim.year} · Ngày ${this.sim.day} · ${sInfo.icon} ${sInfo.label} · ${wInfo.icon} ${wInfo.label}`;
    this.els.human.textContent = String(this.sim.counts.human || 0);
    if (this.els.animals) {
      this.els.animals.textContent = String(this.sim.totalAnimals || 0);
    }
    if (this.els.civs && this.sim.civManager) {
      this.els.civs.textContent = String(this.sim.civManager.getActiveCivs().length);
    }
    if (this.sim.powerSystem) {
      const ps = this.sim.powerSystem;
      if (this.els.progress) {
        this.els.progress.textContent = `${ps.unlockedMilestones.size}/6`;
      }
      this.els.powerButtons.forEach((btn) => {
        const id = btn.dataset.power;
        const unlocked = ps.isPowerUnlocked(id);
        const cd = ps.getCooldown(id);
        const def = POWERS[id];
        btn.classList.toggle('locked', !unlocked);
        const lbl = btn.querySelector('.tile-label');
        const badge = btn.querySelector('.tile-badge');
        if (lbl) lbl.textContent = SHORT_POWER_LABELS[id] || def.name;
        if (badge) {
          if (!unlocked) {
            badge.hidden = false;
            badge.textContent = '🔒';
          } else if (cd > 0.1) {
            badge.hidden = false;
            badge.textContent = `${cd.toFixed(0)}s`;
          } else {
            badge.hidden = true;
            badge.textContent = '';
          }
        }
        btn.title = `${def.name}: ${def.desc}`;
      });
      if (this.els.toast) {
        if (ps.toastMessage && ps.toastTimer > 0) {
          this.els.toast.hidden = false;
          this.els.toast.textContent = ps.toastMessage;
        } else {
          this.els.toast.hidden = true;
        }
      }
    }
    this.els.perf.textContent = `${Math.round(fps)} FPS · ${this.sim.lastTickMs.toFixed(2)} ms`;
  }
}
