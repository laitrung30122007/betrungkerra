import { SPECIES, SPECIES_CONFIG } from '../sim/entity.js';
import { escapeHtml } from './htmlUtils.js';

function genderIcon(species, gender) {
  if (species === SPECIES.HUMAN) return gender === 'M' ? '♂' : '♀';
  return gender === 'M' ? 'Đực' : 'Cái';
}

function renderTreeCard(rec, roleLabel = '', isFocus = false) {
  const isDead = rec.isDead || !rec.alive;
  const cfg = SPECIES_CONFIG[rec.species];
  const ageText = isDead ? `✝ ${Math.floor(rec.age)}t` : `${Math.floor(rec.age)}t`;
  const notableHtml = rec.notableTitle
    ? `<div class="tree-notable">★ ${escapeHtml(rec.notableTitle)}</div>`
    : '';
  const roleHtml = roleLabel ? `<span class="tree-role">${roleLabel}</span>` : '';

  return `
    <button type="button" class="tree-card${isFocus ? ' focus' : ''}${isDead ? ' dead' : ''}" data-tree-id="${rec.id}">
      <div class="tree-card-top">
        <span class="tree-name">${escapeHtml(rec.name)}</span>
        ${roleHtml}
      </div>
      <div class="tree-card-sub">${cfg.label} · ${genderIcon(rec.species, rec.gender)} · ${ageText} · Đời ${rec.generation}</div>
      ${notableHtml}
    </button>
  `;
}

function renderRow(title, cardsHtml) {
  if (!cardsHtml) return '';
  return `
    <section class="tree-tier">
      <div class="tree-tier-title">${title}</div>
      <div class="tree-tier-cards">${cardsHtml}</div>
    </section>
  `;
}

/**
 * Modal displaying multi-generation family trees and lineage chronicles.
 */
export class FamilyTreeModal {
  constructor({ container, sim, camera, selection, inspector }) {
    this.container = container;
    this.sim = sim;
    this.camera = camera;
    this.selection = selection;
    this.inspector = inspector;
    this.rootId = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      if (e.target === this.container || e.target.closest('[data-tree-action="close"]')) {
        this.close();
        return;
      }

      const card = e.target.closest('[data-tree-id]');
      if (card) {
        const id = Number(card.dataset.treeId);
        if (id) this.open(id);
        return;
      }

      const profileBtn = e.target.closest('[data-open-profile]');
      if (profileBtn) {
        const id = Number(profileBtn.dataset.openProfile);
        this.close();
        this.selection.selectById(id, this.sim, { zoomTo: true, camera: this.camera });
        this.inspector.render();
      }
    });
  }

  isOpen() {
    return !this.container.hidden;
  }

  open(entityId) {
    if (entityId == null) return;
    this.rootId = entityId;
    this.container.hidden = false;
    this.render();
  }

  close() {
    this.rootId = null;
    this.container.hidden = true;
  }

  render() {
    if (!this.isOpen() || this.rootId == null) return;
    const tree = this.sim.familySystem.buildFamilyTree(this.rootId, this.sim);
    if (!tree) {
      this.close();
      return;
    }

    const { focus, lineage, partner, parents, grandparents, siblings, children, grandchildren } = tree;
    const lineageBar = lineage
      ? `
        <div class="tree-lineage-meta">
          <span>Dòng họ <strong>${escapeHtml(lineage.surname)}</strong> (Năm ${lineage.foundedYear})</span>
          <span>Thành viên: <strong>${lineage.memberIds.length}</strong></span>
          <span>Thế hệ tối đa: <strong>${lineage.maxGeneration}</strong></span>
          <span>Nổi bật: <strong>${lineage.notableIds.length}</strong></span>
        </div>
      `
      : '<div class="tree-lineage-meta"><span>Gia phả sinh vật</span></div>';

    const focusGroupCards = [
      renderTreeCard(focus, 'Đang xem', true),
      partner ? renderTreeCard(partner, 'Bạn đời', false) : '',
      ...siblings.map((s) => renderTreeCard(s, 'Anh/Chị/Em', false)),
    ].join('');

    const events = lineage && lineage.events.length > 0
      ? lineage.events.slice(-8).reverse().map((ev) => (
        `<li><span class="mono">N${ev.year}·Ng${ev.day}</span> ${escapeHtml(ev.text)}</li>`
      )).join('')
      : '';

    const eventsHtml = events
      ? `
        <section class="tree-events">
          <div class="tree-tier-title">Sử ký dòng họ</div>
          <ul>${events}</ul>
        </section>
      `
      : '';

    const focusAlive = !focus.isDead && focus.alive;

    this.container.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Cây gia đình">
        <div class="tree-header">
          <div>
            <div class="tree-title">Cây gia đình · ${escapeHtml(focus.name)}</div>
            ${lineageBar}
          </div>
          <div class="tree-header-actions">
            <button type="button" class="btn btn-accent" data-open-profile="${focus.id}">
              ${focusAlive ? 'Tới hồ sơ & vị trí' : 'Xem hồ sơ'}
            </button>
            <button type="button" class="btn insp-close" data-tree-action="close" title="Đóng (Esc)">×</button>
          </div>
        </div>

        <div class="tree-body">
          ${renderRow('Ông bà (Đời -2)', grandparents.map((g) => renderTreeCard(g)).join(''))}
          ${renderRow('Cha mẹ (Đời -1)', parents.map((p) => renderTreeCard(p)).join(''))}
          ${renderRow('Thế hệ hiện tại', focusGroupCards)}
          ${renderRow('Con cái (Đời +1)', children.map((c) => renderTreeCard(c)).join(''))}
          ${renderRow('Cháu (Đời +2)', grandchildren.map((gc) => renderTreeCard(gc)).join(''))}
          ${eventsHtml}
        </div>
      </div>
    `;
  }
}
