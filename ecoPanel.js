import { ANIMAL_SPECIES, ROLE_LABELS, SPECIES_REGISTRY } from '../sim/species.js';
import { MINERAL_LIST } from '../world/minerals.js';
import { applyPanelHtml, bindPointerGuard, escapeHtml, safeColor } from './htmlUtils.js';

/**
 * Side panel displaying ecosystem diversity (animals) and geological mineral reserves.
 */
export class EcoPanel {
  constructor({ container, sim, camera, selection, inspector }) {
    this.container = container;
    this.sim = sim;
    this.camera = camera;
    this.selection = selection;
    this.inspector = inspector;
    this.activeTab = 'animals';

    bindPointerGuard(this);
    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      if (e.target.closest('[data-eco-action="close"]')) {
        this.close();
        return;
      }

      const tabBtn = e.target.closest('[data-eco-tab]');
      if (tabBtn) {
        this.activeTab = tabBtn.dataset.ecoTab;
        this.render();
        return;
      }

      const findBtn = e.target.closest('[data-eco-find]');
      if (findBtn) {
        const sp = findBtn.dataset.ecoFind;
        const found = this.sim.entities.find((ent) => ent.alive && ent.species === sp);
        if (found) {
          this.selection.selectById(found.id, this.sim, { zoomTo: true, camera: this.camera });
          this.inspector.render();
        }
        return;
      }

      const minBtn = e.target.closest('[data-mineral-find]');
      if (minBtn) {
        const mId = Number(minBtn.dataset.mineralFind);
        const entry = this.sim.worldMap.getMineralStats().byId[mId];
        if (entry && entry.sampleTx >= 0) {
          this.selection.stopFollow();
          this.camera.focusOnTile(entry.sampleTx + 0.5, entry.sampleTy + 0.5, 1.7);
        }
      }
    });
  }

  isOpen() {
    return !this.container.hidden;
  }

  toggle() {
    if (this.isOpen()) this.close();
    else this.open();
  }

  open() {
    this.container.hidden = false;
    this.render();
  }

  close() {
    this.container.hidden = true;
    this._lastHtml = null;
  }

  render() {
    if (!this.isOpen()) return;

    const tabsHtml = `
      <div class="eco-tabs">
        <button type="button" class="btn eco-tab ${this.activeTab === 'animals' ? 'active' : ''}" data-eco-tab="animals">Động vật (${this.sim.totalAnimals})</button>
        <button type="button" class="btn eco-tab ${this.activeTab === 'minerals' ? 'active' : ''}" data-eco-tab="minerals">Khoáng sản</button>
      </div>
    `;

    if (this.activeTab === 'minerals') {
      const stats = this.sim.worldMap.getMineralStats();
      let miners = 0;
      for (const e of this.sim.entities) {
        if (e.alive && e.job === 'miner') miners++;
      }

      const rowsHtml = MINERAL_LIST.map((def) => {
        const st = stats.byId[def.id];
        return `
          <div class="eco-row">
            <div class="eco-main">
              <i class="civ-dot" style="background:${safeColor(def.color)}"></i>
              <div>
                <div class="eco-name">${escapeHtml(def.label)} <span class="eco-role">${escapeHtml(def.usage)}</span></div>
                <div class="eco-sub mono">${st.tiles} mỏ · Trữ lượng: ${st.amount}</div>
              </div>
            </div>
            <button type="button" class="btn insp-tree-btn" data-mineral-find="${def.id}" ${st.tiles === 0 ? 'disabled' : ''}>Tìm</button>
          </div>
        `;
      }).join('');

      const html = `
        <div class="insp-header">
          <div>
            <div class="insp-title">Địa chất & Khoáng sản</div>
            <div class="insp-sub">Tổng mỏ: ${stats.totalTiles} · Trữ lượng: ${stats.totalAmount} · Thợ mỏ: ${miners}</div>
          </div>
          <button type="button" class="btn insp-close" data-eco-action="close" title="Đóng (Esc)">×</button>
        </div>
        ${tabsHtml}
        <div class="eco-list">${rowsHtml}</div>
      `;
      applyPanelHtml(this, html, ['.eco-list']);
      return;
    }

    const pregnantBySpecies = {};
    const tameBySpecies = {};
    let plantAnimals = 0;
    let predatorAnimals = 0;
    let specialAnimals = 0;

    for (const e of this.sim.entities) {
      if (!e.alive || e.species === 'human') continue;
      if (e.pregnantTimer > 0) pregnantBySpecies[e.species] = (pregnantBySpecies[e.species] || 0) + 1;
      if (e.domesticatedCivId != null) tameBySpecies[e.species] = (tameBySpecies[e.species] || 0) + 1;

      const role = SPECIES_REGISTRY[e.species]?.role;
      if (role === 'herbivore' || role === 'livestock') plantAnimals++;
      else if (role === 'predator' || role === 'omnivore') predatorAnimals++;
      else specialAnimals++;
    }

    const rowsHtml = ANIMAL_SPECIES.map((sp) => {
      const cfg = SPECIES_REGISTRY[sp];
      const count = this.sim.counts[sp] || 0;
      const preg = pregnantBySpecies[sp] || 0;
      const tame = tameBySpecies[sp] || 0;
      const extras = [];
      if (preg > 0) extras.push(`${cfg.eggLaying ? 'ấp' : 'thai'}: ${preg}`);
      if (tame > 0) extras.push(`thuần: ${tame}`);
      return `
        <div class="eco-row">
          <div class="eco-main">
            <i class="civ-dot" style="background:${safeColor(cfg.color)}"></i>
            <div>
              <div class="eco-name">${escapeHtml(cfg.label)} <span class="eco-role">${escapeHtml(ROLE_LABELS[cfg.role] || cfg.role)}</span></div>
              <div class="eco-sub mono">${count} / ${cfg.softCap}${extras.length ? ` · ${extras.join(' · ')}` : ''}</div>
            </div>
          </div>
          <button type="button" class="btn insp-tree-btn" data-eco-find="${sp}" ${count === 0 ? 'disabled' : ''}>Tìm</button>
        </div>
      `;
    }).join('');

    const html = `
      <div class="insp-header">
        <div>
          <div class="insp-title">Hệ sinh thái (${this.sim.totalAnimals} động vật)</div>
          <div class="insp-sub">Ăn cỏ/Gia súc: ${plantAnimals} · Săn mồi/Ăn tạp: ${predatorAnimals} · Bay/Nước: ${specialAnimals}</div>
        </div>
        <button type="button" class="btn insp-close" data-eco-action="close" title="Đóng (Esc)">×</button>
      </div>
      ${tabsHtml}
      <div class="eco-list">${rowsHtml}</div>
    `;
    applyPanelHtml(this, html, ['.eco-list']);
  }
}
