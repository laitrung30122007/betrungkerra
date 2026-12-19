import { CIV_FOCUSES, JOBS, RELATION_LABELS } from '../sim/civilization.js';
import { getCultureDef } from '../sim/culture.js';
import { applyPanelHtml, bindPointerGuard, escapeHtml, safeColor } from './htmlUtils.js';

/**
 * Side panel displaying active civilizations, resources, job distribution, and diplomacy.
 */
export class CivPanel {
  constructor({ container, sim, camera, selection }) {
    this.container = container;
    this.sim = sim;
    this.camera = camera;
    this.selection = selection;

    bindPointerGuard(this);
    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-civ-action="close"]');
      if (closeBtn) {
        this.close();
        return;
      }

      const focusBtn = e.target.closest('[data-civ-focus]');
      if (focusBtn) {
        const civId = Number(focusBtn.dataset.civFocus);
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
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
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
    const active = this.sim.civManager.getActiveCivs();

    const bodyHtml = active.length === 0
      ? '<div class="civ-empty">Chưa có cộng đồng nào hình thành. Khi có đủ 4 người tụ họp trên đất liền, họ sẽ lập trại.</div>'
      : active.map((civ) => this._renderCivCard(civ, active)).join('');

    const html = `
      <div class="insp-header">
        <div>
          <div class="insp-title">Nền văn minh (${active.length})</div>
          <div class="insp-sub">Cộng đồng, kho tài nguyên & ngoại giao</div>
        </div>
        <button type="button" class="btn insp-close" data-civ-action="close" title="Đóng (Esc)">×</button>
      </div>
      <div class="civ-list">${bodyHtml}</div>
    `;
    applyPanelHtml(this, html, ['.civ-list']);
  }

  _renderCivCard(civ, allActive) {
    const jobsText = Object.entries(civ.jobCounts)
      .filter(([, count]) => count > 0)
      .map(([job, count]) => `${escapeHtml(JOBS[job] || job)}: ${count}`)
      .join(' · ') || 'Đang phân công';

    const relItems = allActive
      .filter((other) => other.id !== civ.id)
      .map((other) => {
        const rel = this.sim.civManager.getRelation(civ.id, other.id);
        const relStatus = escapeHtml(rel.status);
        const title = `Điểm: ${rel.score} · Giao thương: ${rel.tradesTogether || 0} · Chiến tranh: ${rel.warsFought || 0}`;
        return `<span class="civ-rel-tag rel-${relStatus}" title="${escapeHtml(title)}">${escapeHtml(other.name)}: ${escapeHtml(RELATION_LABELS[rel.status] || rel.status)}</span>`;
      });

    const traditionsHtml = civ.traditions && civ.traditions.length > 0
      ? `<div class="civ-traditions">${civ.traditions.map((t) => (
        `<span class="civ-trad-tag" title="${escapeHtml(t.effectText)}">⚑ ${escapeHtml(t.name)}</span>`
      )).join('')}</div>`
      : '';

    const memoriesList = civ.memories ? Object.values(civ.memories) : [];
    const memoriesHtml = memoriesList.length > 0
      ? `<div class="civ-memories">Ký ức: ${memoriesList.map((m) => `${escapeHtml(m.label)} (×${m.count})`).join(' · ')}</div>`
      : '';

    const builtCount = civ.buildings.filter((b) => b.built !== false).length;
    const siteCount = civ.buildings.length - builtCount;
    const tentsBuilt = civ.buildings.filter((b) => b.type === 'house' && b.built !== false && (b.level || 1) === 1).length;
    const woodBuilt = civ.buildings.filter((b) => b.type === 'house' && b.built !== false && b.level === 2).length;
    const stoneBuilt = civ.buildings.filter((b) => b.type === 'house' && b.built !== false && b.level >= 3).length;
    const stiltBuilt = civ.buildings.filter((b) => b.type === 'stilt_house' && b.built !== false).length;
    const pastureBuilt = civ.buildings.filter((b) => b.type === 'pasture' && b.built !== false).length;
    const housingParts = [];
    if (tentsBuilt > 0) housingParts.push(`Lều: ${tentsBuilt}`);
    if (woodBuilt > 0) housingParts.push(`Nhà gỗ: ${woodBuilt}`);
    if (stoneBuilt > 0) housingParts.push(`Nhà đá: ${stoneBuilt}`);
    if (stiltBuilt > 0) housingParts.push(`Nhà sàn: ${stiltBuilt}`);
    if (pastureBuilt > 0) housingParts.push(`Chuồng trại: ${pastureBuilt}`);
    const housingText = housingParts.length > 0 ? housingParts.join(' · ') : `Nhà: ${builtCount}`;
    const enemyName = civ.campaign ? (this.sim.civManager.getCiv(civ.campaign.enemyId)?.name || '?') : null;
    const campaignBadge = civ.campaign
      ? `<span class="civ-campaign-badge">${civ.campaign.allySupportFor ? '⚔ Chi viện vs ' : civ.campaign.role === 'attack' ? '⚔ Tấn công ' : '🛡 Phòng thủ vs '}${escapeHtml(enemyName)}</span>`
      : '';
    const rebuildBadge = (civ.rebuildingTimer || 0) > 0
      ? '<span class="civ-rebuild-badge">🛠 Đang tái thiết</span>'
      : '';
    const annexedBadge = (civ.annexedZones?.length || 0) > 0
      ? `<span class="civ-culture-badge">🏴 Chiếm đóng: ${civ.annexedZones.length} vùng</span>`
      : '';
    const cultureDef = getCultureDef(civ.culture);
    const cultureBadge = cultureDef
      ? `<span class="civ-culture-badge" title="${escapeHtml(cultureDef.desc)}">${cultureDef.icon} ${escapeHtml(cultureDef.name)}</span>`
      : '';
    const wonderBuilding = civ.buildings.find((b) => b.type === 'wonder');
    const wonderBadge = wonderBuilding
      ? (wonderBuilding.built !== false
        ? `<span class="civ-wonder-badge" title="${escapeHtml(cultureDef?.wonder?.effectText || '')}">★ Kỳ quan: ${escapeHtml(wonderBuilding.wonderName || cultureDef?.wonder?.name || 'Kỳ quan')}</span>`
        : `<span class="civ-wonder-badge">🏗 Kỳ quan: ${Math.round(((wonderBuilding.progress || 0) / Math.max(1, wonderBuilding.workRequired || 160)) * 100)}%</span>`)
      : '';
    let infectedCount = 0;
    for (const id of civ.memberIds) {
      if (this.sim.entityById.get(id)?.infected) infectedCount++;
    }
    const plagueBadge = infectedCount > 0
      ? `<span class="civ-plague-badge">☣ Dịch bệnh: ${infectedCount} ca</span>`
      : '';
    const statusBadgesHtml = (campaignBadge || rebuildBadge || annexedBadge || cultureBadge || wonderBadge || plagueBadge)
      ? `<div class="civ-status-row">${cultureBadge}${wonderBadge}${annexedBadge}${plagueBadge}${campaignBadge}${rebuildBadge}</div>`
      : '';

    const zoneCount = this.sim.civManager.getTerritoryGrid(this.sim.worldMap).counts.get(civ.id) || 0;
    return `
      <div class="civ-card">
        <div class="civ-card-head">
          <div class="civ-name-row">
            <i class="civ-dot" style="background:${safeColor(civ.color)}"></i>
            <strong>${escapeHtml(civ.name)}</strong>
            <span class="civ-tier">${escapeHtml(civ.tier)}</span>
          </div>
          <button type="button" class="btn insp-tree-btn" data-civ-focus="${civ.id}">Tới</button>
        </div>
        ${statusBadgesHtml}
        <div class="civ-sub">Hướng: ${escapeHtml(CIV_FOCUSES[civ.focus] || civ.focus)} · Dân: ${civ.memberIds.length} · Lãnh thổ: ${zoneCount} ô · ${housingText}${siteCount > 0 ? ` (+${siteCount} xây)` : ''} · Công cụ: ${civ.toolStock?.length || 0} (rèn ${civ.stats.toolsCrafted || 0})${(civ.jobCounts.merchant || 0) > 0 ? ` · Đoàn buôn: ${civ.jobCounts.merchant}` : ''}${civ.legendIds?.length ? ` · Danh nhân: ${civ.legendIds.length}` : ''}</div>
        <div class="civ-res mono">
          <span>Lương: <strong>${Math.round(civ.resources.food || 0)}</strong></span>
          <span>Gỗ: <strong>${Math.round(civ.resources.wood || 0)}</strong></span>
          <span>Đá: <strong>${Math.round(civ.resources.stone || 0)}</strong></span>
          <span>Than: <strong>${Math.round(civ.resources.coal || 0)}</strong></span>
          <span>Đồng: <strong>${Math.round(civ.resources.copper || 0)}</strong></span>
          <span>Sắt: <strong>${Math.round(civ.resources.iron || 0)}</strong></span>
          <span>Vàng: <strong>${Math.round(civ.resources.gold || 0)}</strong></span>
          <span>Pha lê: <strong>${Math.round(civ.resources.crystal || 0)}</strong></span>
          <span>Giao thương: <strong>${civ.stats.tradesCompleted}</strong></span>
        </div>
        <div class="civ-jobs">${jobsText}</div>
        ${traditionsHtml}
        ${memoriesHtml}
        ${relItems.length > 0 ? `<div class="civ-rels">${relItems.join('')}</div>` : ''}
      </div>
    `;
  }
}
