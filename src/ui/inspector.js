import { JOBS } from '../sim/civilization.js';
import { isChildEntity, SPECIES, SPECIES_CONFIG } from '../sim/entity.js';
import { SKILL_KEYS, SKILL_LABELS, TRAIT_KEYS, TRAIT_LABELS } from '../sim/traits.js';
import { getTerrainInfo } from '../world/terrain.js';
import { applyPanelHtml, bindPointerGuard, escapeHtml, safeColor } from './htmlUtils.js';

const STATE_LABELS = {
  idle: 'Nghỉ ngơi / Chờ',
  wander: 'Lang thang',
  searching: 'Tìm thức ăn',
  chasing: 'Truy đuổi con mồi',
  fleeing: 'Bỏ chạy',
  attacking: 'Tấn công',
  eating: 'Đang ăn',
  resting: 'Nghỉ ngơi',
  seek_mate: 'Tìm bạn đời',
  migrate: 'Di cư',
  work: 'Đang làm việc',
  build: 'Đang xây dựng',
  craft: 'Đang chế tác',
  trade: 'Đang đi buôn',
  march: 'Đang hành quân',
  heal: 'Đang chữa trị',
  deposit: 'Nộp tài nguyên',
};

function formatGender(species, gender) {
  if (species === SPECIES.HUMAN) return gender === 'M' ? 'Nam' : 'Nữ';
  return gender === 'M' ? 'Đực' : 'Cái';
}

function renderBar(label, value, max, colorClass, suffix = '') {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `
    <div class="insp-bar-row">
      <div class="insp-bar-head">
        <span>${label}</span>
        <span class="mono">${Math.round(value)}${suffix}</span>
      </div>
      <div class="insp-bar-track">
        <div class="insp-bar-fill ${colorClass}" style="width:${pct.toFixed(1)}%"></div>
      </div>
    </div>
  `;
}

/**
 * Renders the NPC profile, overlapping candidate list, and zoom-out group panel.
 */
export class InspectorPanel {
  constructor({ container, sim, worldMap, camera, selection, onOpenFamilyTree = null }) {
    this.container = container;
    this.sim = sim;
    this.worldMap = worldMap;
    this.camera = camera;
    this.selection = selection;
    this.onOpenFamilyTree = onOpenFamilyTree;

    bindPointerGuard(this);
    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        const action = actionBtn.dataset.action;
        if (action === 'close') {
          this.selection.clear();
          this.render();
          return;
        }
        if (action === 'toggle-follow') {
          this.selection.toggleFollow(this.sim);
          this.render();
          return;
        }
        if (action === 'focus') {
          const entity = this.sim.entityById.get(this.selection.selectedId);
          if (entity) {
            this.camera.focusOnTile(entity.x, entity.y, 1.85);
          }
          return;
        }
        if (action === 'open-tree') {
          if (this.onOpenFamilyTree && this.selection.selectedId != null) {
            this.onOpenFamilyTree(this.selection.selectedId);
          }
          return;
        }
        if (action === 'zoom-group') {
          const grp = this.selection.groupSelection;
          if (grp) {
            this.selection.stopFollow();
            this.camera.focusOnTile(grp.x, grp.y, 1.45);
          }
          return;
        }
      }

      const selectBtn = e.target.closest('[data-select-id]');
      if (selectBtn) {
        const id = Number(selectBtn.dataset.selectId);
        const zoomTo = selectBtn.dataset.zoomTo === '1';
        this.selection.selectById(id, this.sim, { zoomTo, camera: this.camera });
        this.render();
      }
    });
  }

  render() {
    const sel = this.selection;
    if (sel.selectedId == null && !sel.lastDeadSummary && !sel.groupSelection) {
      this.container.hidden = true;
      this._lastHtml = null;
      return;
    }

    this.container.hidden = false;

    if (sel.selectedId != null) {
      const record = this.sim.getEntityRecord(sel.selectedId);
      if (record) {
        applyPanelHtml(this, this._renderEntityProfile(record), ['.insp-list']);
        return;
      }
    }

    if (sel.lastDeadSummary) {
      applyPanelHtml(this, this._renderDeadSummary(sel.lastDeadSummary), ['.insp-list']);
      return;
    }

    if (sel.groupSelection) {
      applyPanelHtml(this, this._renderGroupSummary(sel.groupSelection), ['.insp-list']);
    }
  }

  _renderEntityProfile(e) {
    const cfg = SPECIES_CONFIG[e.species];
    const isDead = e.isDead || !e.alive;
    const isFollowing = !isDead && this.selection.followEntityId === e.id;
    const isHuman = e.species === SPECIES.HUMAN;
    const childTag = !isDead && isChildEntity(e) ? (isHuman ? ' · Trẻ em' : ' · Con non') : '';
    const lineage = this.sim.familySystem ? this.sim.familySystem.getLineage(e.lineageId) : null;

    const traitsHtml = TRAIT_KEYS.map((k) => {
      const val = e.traits[k];
      return `
        <div class="insp-trait${val >= 8 ? ' high' : ''}">
          <span>${TRAIT_LABELS[k]}</span>
          <strong class="mono">${val}</strong>
        </div>
      `;
    }).join('');

    const skillsHtml = !isDead && e.skills ? `
      <div class="insp-section">
        <div class="insp-list-title">Kỹ năng học được</div>
        <div class="insp-skills-grid">
          ${SKILL_KEYS.map((k) => {
            const val = e.skills[k];
            const lv = Math.floor(val);
            const xpPct = Math.round((val - lv) * 100);
            return `
              <div class="insp-skill">
                <div class="insp-skill-head">
                  <span>${SKILL_LABELS[k]}</span>
                  <strong class="mono">Lv.${lv}</strong>
                </div>
                <div class="insp-skill-track"><div class="insp-skill-fill" style="width:${xpPct}%"></div></div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';

    const familyHtml = this._renderFamilySection(e, lineage);
    const historyHtml = this._renderHistorySection(e);

    const nearbyHtml = !isDead && this.selection.nearbyIds.length > 1
      ? this._renderCandidateList('Đứng gần nhau', this.selection.nearbyIds, e.id, false)
      : '';

    let statusSectionHtml;
    if (isDead) {
      statusSectionHtml = `
        <div class="insp-dead-banner">
          ✝ Đã qua đời · Năm ${e.deathYear || '?'}, Ngày ${e.deathDay || '?'} (${escapeHtml(e.deathCause || 'tuổi già')})
        </div>
      `;
    } else {
      const tx = Math.floor(e.x);
      const ty = Math.floor(e.y);
      const terrain = getTerrainInfo(this.worldMap.getTile(tx, ty));
      const civ = e.civId != null && this.sim.civManager ? this.sim.civManager.getCiv(e.civId) : null;
      const tameCiv = e.domesticatedCivId != null && this.sim.civManager ? this.sim.civManager.getCiv(e.domesticatedCivId) : null;
      const civLabel = civ
        ? `<span style="color:${safeColor(civ.color)}">${escapeHtml(civ.name)}</span>`
        : tameCiv
          ? `<span style="color:${safeColor(tameCiv.color)}">Thuần hóa (${escapeHtml(tameCiv.name)})</span>`
          : (isHuman ? 'Chưa gia nhập' : 'Hoang dã');
      const jobLabel = civ && e.job
        ? escapeHtml(JOBS[e.job] || e.job)
        : (isHuman ? 'Tự do' : (e.pregnantTimer > 0 ? `${cfg.eggLaying ? 'Ấp trứng' : 'Mang thai'} (${Math.ceil(e.pregnantTimer)}s)` : '—'));
      const tradeCiv = e.tradeMission && this.sim.civManager ? this.sim.civManager.getCiv(e.tradeMission.targetCivId) : null;
      const tradePhaseLabel = e.tradeMission?.phase === 'pickup'
        ? 'Lấy hàng'
        : e.tradeMission?.phase === 'outbound'
          ? 'Giao hàng'
          : 'Trở về';
      const tradeHtml = e.tradeMission
        ? `<div><span>Chuyến hàng</span><strong>${escapeHtml(tradeCiv ? tradeCiv.name : '?')} (${tradePhaseLabel})</strong></div>`
        : '';
      statusSectionHtml = `
        <div class="insp-actions">
          <button type="button" class="btn ${isFollowing ? 'active' : ''}" data-action="toggle-follow" title="Theo dõi camera (F)">
            ${isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
          </button>
          <button type="button" class="btn" data-action="focus" title="Đưa camera tới vị trí">Tới vị trí</button>
        </div>

        <div class="insp-bars">
          ${renderBar('Máu (HP)', e.hp, e.maxHp, 'bar-hp', ` / ${e.maxHp}`)}
          ${renderBar('Độ đói', e.hunger, 100, 'bar-hunger', '%')}
          ${renderBar('Năng lượng', e.energy, 100, 'bar-energy', '%')}
          ${renderBar('Bản năng sinh tồn', e.survivalInstinct ?? 55, 100, 'bar-instinct', '%')}
        </div>

        <div class="insp-meta">
          <div><span>Trạng thái</span><strong>${escapeHtml(STATE_LABELS[e.state] || e.state)}</strong></div>
          <div><span>Vị trí</span><strong class="mono">(${tx}, ${ty}) · ${escapeHtml(terrain.name)}</strong></div>
          <div><span>Nền văn minh</span><strong>${civLabel}</strong></div>
          <div><span>Nghề nghiệp</span><strong>${jobLabel}</strong></div>
          ${tradeHtml}
          ${e.inBoat ? '<div><span>Di chuyển</span><strong>⛵ Trên thuyền</strong></div>' : ''}
          ${isHuman ? `<div><span>Công cụ</span><strong>${e.tool ? `${escapeHtml(e.tool.label)} (${escapeHtml(e.tool.qualityLabel)})` : 'Tay không'}</strong></div>` : ''}
        </div>
      `;
    }

    const notableHtml = e.notableTitle
      ? `<div class="insp-notable">★ ${escapeHtml(e.notableTitle)}</div>`
      : '';
    const blessedHtml = e.blessed
      ? '<div class="insp-blessed">✦ Được ban phước</div>'
      : '';
    const infectedHtml = !isDead && e.infected
      ? `<div class="insp-infected">☣ Nhiễm bệnh (${Math.ceil(e.diseaseTimer || 0)}s)</div>`
      : '';

    return `
      <div class="insp-header">
        <div>
          <div class="insp-title">${escapeHtml(e.name)} <span class="insp-id mono">#${e.id}</span></div>
          <div class="insp-sub">${cfg.label} · ${formatGender(e.species, e.gender)} · ${Math.floor(e.age)}/${Math.round(e.maxAge)} tuổi · Đời ${e.generation}${childTag}</div>
          ${notableHtml}
          ${blessedHtml}
          ${infectedHtml}
        </div>
        <button type="button" class="btn insp-close" data-action="close" title="Đóng (Esc)">×</button>
      </div>

      ${statusSectionHtml}

      <div class="insp-section">
        <div class="insp-list-title">Chỉ số bẩm sinh</div>
        <div class="insp-traits-grid">${traitsHtml}</div>
      </div>

      ${skillsHtml}
      ${familyHtml}
      ${historyHtml}
      ${nearbyHtml}
    `;
  }

  _formatRelativeLink(id) {
    const rec = this.sim.getEntityRecord(id);
    if (!rec) return `<span class="insp-rel-dead">#${id}</span>`;
    const isDead = rec.isDead || !rec.alive;
    const suffix = isDead ? ' (đã mất)' : '';
    return `<button type="button" class="insp-rel-btn${isDead ? ' dead' : ''}" data-select-id="${rec.id}" data-zoom-to="0">${escapeHtml(rec.name)}${suffix}</button>`;
  }

  _renderFamilySection(e, lineage) {
    const parents = e.parentIds.length > 0
      ? e.parentIds.map((id) => this._formatRelativeLink(id)).join(', ')
      : '<span class="insp-rel-none">Thế hệ đầu</span>';
    const partner = e.partnerId != null
      ? this._formatRelativeLink(e.partnerId)
      : '<span class="insp-rel-none">Chưa có</span>';
    const children = e.childrenIds.length > 0
      ? e.childrenIds.slice(0, 6).map((id) => this._formatRelativeLink(id)).join(', ')
        + (e.childrenIds.length > 6 ? ` (+${e.childrenIds.length - 6})` : '')
      : '<span class="insp-rel-none">Chưa có</span>';
    const lineageRow = lineage
      ? `<div><span>Dòng họ</span><strong>${escapeHtml(lineage.surname)}</strong></div>`
      : '';
    const aptitudeRow = e.aptitudeSkill
      ? `<div><span>Thiên hướng</span><strong>${escapeHtml(SKILL_LABELS[e.aptitudeSkill] || e.aptitudeSkill)}</strong></div>`
      : '';

    return `
      <div class="insp-section">
        <div class="insp-section-head">
          <div class="insp-list-title">Gia đình</div>
          <button type="button" class="btn insp-tree-btn" data-action="open-tree">Cây gia đình</button>
        </div>
        <div class="insp-family">
          ${lineageRow}
          ${aptitudeRow}
          <div><span>Cha mẹ</span><div>${parents}</div></div>
          ${e.species === SPECIES.HUMAN ? `<div><span>Bạn đời</span><div>${partner}</div></div>` : ''}
          <div><span>Con cái (${e.childrenIds.length})</span><div>${children}</div></div>
        </div>
      </div>
    `;
  }

  _renderHistorySection(e) {
    const entries = e.history && e.history.length > 0
      ? e.history.slice(-6).reverse()
      : [];
    if (entries.length === 0) return '';
    return `
      <div class="insp-section">
        <div class="insp-list-title">Lịch sử cá nhân</div>
        <ul class="insp-history">
          ${entries.map((ev) => `<li><span class="mono">N${ev.year}·Ng${ev.day}</span> ${escapeHtml(ev.text)}</li>`).join('')}
        </ul>
      </div>
    `;
  }

  _renderDeadSummary(dead) {
    const cfg = SPECIES_CONFIG[dead.species];
    return `
      <div class="insp-header">
        <div>
          <div class="insp-title">${escapeHtml(dead.name)} <span class="insp-id mono">#${dead.id}</span></div>
          <div class="insp-sub">${cfg.label} · Đã qua đời ở tuổi ${Math.floor(dead.age)}</div>
        </div>
        <button type="button" class="btn insp-close" data-action="close" title="Đóng (Esc)">×</button>
      </div>
      <div class="insp-dead-note">Thực thể này không còn tồn tại trong thế giới.</div>
    `;
  }

  _renderGroupSummary(grp) {
    const members = grp.entityIds
      .map((id) => this.sim.entityById.get(id))
      .filter((e) => e && e.alive);

    let humanCount = 0;
    const animalSummary = {};
    for (const m of members) {
      if (m.species === SPECIES.HUMAN) {
        humanCount++;
      } else {
        const lbl = SPECIES_CONFIG[m.species]?.label || m.species;
        animalSummary[lbl] = (animalSummary[lbl] || 0) + 1;
      }
    }
    const animalText = Object.entries(animalSummary)
      .map(([lbl, cnt]) => `${lbl}: ${cnt}`)
      .join(' · ') || 'Không có';

    return `
      <div class="insp-header">
        <div>
          <div class="insp-title">Khu vực đã chọn</div>
          <div class="insp-sub mono">Tâm (${Math.floor(grp.x)}, ${Math.floor(grp.y)}) · ${members.length} thực thể</div>
        </div>
        <button type="button" class="btn insp-close" data-action="close" title="Đóng (Esc)">×</button>
      </div>

      <div class="insp-group-counts">
        <span class="species-human">Người: <strong>${humanCount}</strong></span>
        <span class="insp-sub">Động vật: ${escapeHtml(animalText)}</span>
      </div>

      <div class="insp-actions">
        <button type="button" class="btn btn-accent" data-action="zoom-group">Phóng tới khu vực này</button>
      </div>

      ${this._renderCandidateList('Cá thể trong vùng', members.map((m) => m.id), null, true)}
    `;
  }

  _renderCandidateList(title, ids, activeId, zoomTo) {
    const items = [];
    for (const id of ids) {
      const e = this.sim.entityById.get(id);
      if (!e || !e.alive) continue;
      const cfg = SPECIES_CONFIG[e.species];
      const activeCls = id === activeId ? ' active' : '';
      items.push(`
        <button type="button" class="btn insp-cand-btn${activeCls}" data-select-id="${e.id}" data-zoom-to="${zoomTo ? '1' : '0'}">
          <span>${escapeHtml(e.name)}</span>
          <span class="insp-cand-meta">${escapeHtml(cfg.label)} · ${escapeHtml(STATE_LABELS[e.state] || e.state)}</span>
        </button>
      `);
    }
    if (items.length === 0) return '';
    return `
      <div class="insp-list-block">
        <div class="insp-list-title">${title} (${items.length})</div>
        <div class="insp-list">${items.join('')}</div>
      </div>
    `;
  }
}
