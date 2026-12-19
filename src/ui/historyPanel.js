import { EVENT_SCOPES } from '../sim/eventHistory.js';
import { applyPanelHtml, bindPointerGuard, escapeHtml } from './htmlUtils.js';

const FILTER_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'world', label: 'Thế giới' },
  { key: 'civilization', label: 'Văn minh' },
  { key: 'community', label: 'Cộng đồng' },
  { key: 'family', label: 'Gia đình' },
  { key: 'personal', label: 'Cá nhân' },
];

/**
 * Side panel showing world event chronicle and notable historical legends.
 */
export class HistoryPanel {
  constructor({ container, sim, camera, selection, inspector }) {
    this.container = container;
    this.sim = sim;
    this.camera = camera;
    this.selection = selection;
    this.inspector = inspector;
    this.scopeFilter = 'all';

    bindPointerGuard(this);
    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-hist-action="close"]');
      if (closeBtn) {
        this.close();
        return;
      }

      const filterBtn = e.target.closest('[data-hist-scope]');
      if (filterBtn) {
        this.scopeFilter = filterBtn.dataset.histScope;
        this.render();
        return;
      }

      const entityBtn = e.target.closest('[data-hist-entity]');
      if (entityBtn) {
        const id = Number(entityBtn.dataset.histEntity);
        if (this.selection.selectById(id, this.sim, { zoomTo: true, camera: this.camera })) {
          this.inspector.render();
        }
        return;
      }

      const civBtn = e.target.closest('[data-hist-civ]');
      if (civBtn) {
        const civId = Number(civBtn.dataset.histCiv);
        const civ = this.sim.civManager.getCiv(civId);
        if (civ) {
          this.selection.stopFollow();
          this.camera.focusOnTile(civ.centerX, civ.centerY, 1.25);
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
    const eh = this.sim.eventHistory;
    const events = eh.query({ scope: this.scopeFilter, limit: 40 });
    const legends = eh.legends.slice(-8).reverse();

    const tabsHtml = FILTER_TABS.map((tab) => (
      `<button type="button" class="btn hist-tab${this.scopeFilter === tab.key ? ' active' : ''}" data-hist-scope="${tab.key}">${tab.label}</button>`
    )).join('');

    const traditions = [];
    if (this.sim.civManager) {
      for (const civ of this.sim.civManager.getActiveCivs()) {
        for (const t of (civ.traditions || [])) {
          traditions.push({ civId: civ.id, civName: civ.name, ...t });
        }
      }
    }
    const tradHtml = traditions.length > 0
      ? `
        <div class="hist-legends">
          <div class="insp-list-title">Truyền thống đang định hình thế giới (${traditions.length})</div>
          <div class="hist-legend-list">
            ${traditions.slice(0, 6).map((t) => `
              <button type="button" class="btn hist-legend-btn" data-hist-civ="${t.civId}" title="${escapeHtml(t.effectText)}">
                <span>⚑ ${escapeHtml(t.name)}</span>
                <span class="hist-legend-meta">${escapeHtml(t.civName)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const legendsHtml = legends.length > 0
      ? `
        <div class="hist-legends">
          <div class="insp-list-title">Nhân vật lịch sử (${eh.legends.length})</div>
          <div class="hist-legend-list">
            ${legends.map((l) => `
              <button type="button" class="btn hist-legend-btn" data-hist-entity="${l.entityId}">
                <span>★ ${escapeHtml(l.name)}</span>
                <span class="hist-legend-meta">${escapeHtml(l.title)}${l.civName ? ` · ${escapeHtml(l.civName)}` : ''}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const eventsHtml = events.length === 0
      ? '<div class="civ-empty">Chưa có sự kiện nào trong mục này.</div>'
      : events.map((ev) => {
        const jumpAttr = ev.entityId != null
          ? `data-hist-entity="${ev.entityId}"`
          : ev.civId != null
            ? `data-hist-civ="${ev.civId}"`
            : '';
        const clickable = jumpAttr ? ' clickable' : '';
        return `
          <div class="hist-item${clickable}" ${jumpAttr}>
            <div class="hist-item-head">
              <span class="mono hist-date">Năm ${ev.year} · Ngày ${ev.day}</span>
              <span class="hist-scope scope-${escapeHtml(ev.scope)}">${escapeHtml(EVENT_SCOPES[ev.scope] || ev.scope)}</span>
            </div>
            <div class="hist-text">${escapeHtml(ev.text)}</div>
          </div>
        `;
      }).join('');

    const html = `
      <div class="insp-header">
        <div>
          <div class="insp-title">Biên niên sử (${eh.events.length})</div>
          <div class="insp-sub">Ký ức thế giới & truyền thuyết</div>
        </div>
        <button type="button" class="btn insp-close" data-hist-action="close" title="Đóng (Esc)">×</button>
      </div>
      <div class="hist-tabs">${tabsHtml}</div>
      ${tradHtml}
      ${legendsHtml}
      <div class="hist-list">${eventsHtml}</div>
    `;
    applyPanelHtml(this, html, ['.hist-list', '.hist-legend-list']);
  }
}
