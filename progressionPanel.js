import { applyPanelHtml, bindPointerGuard, escapeHtml } from './htmlUtils.js';

/**
 * Side panel showing world progression milestones and unlocked player powers.
 */
export class ProgressionPanel {
  constructor({ container, sim, onUsePower = null }) {
    this.container = container;
    this.sim = sim;
    this.onUsePower = onUsePower;

    bindPointerGuard(this);
    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      if (e.target.closest('[data-prog-action="close"]')) {
        this.close();
        return;
      }

      const useBtn = e.target.closest('[data-use-power]');
      if (useBtn && this.onUsePower) {
        this.onUsePower(useBtn.dataset.usePower);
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
    const ps = this.sim.powerSystem;
    const items = ps.getProgressSummary(this.sim);
    const doneCount = items.filter((m) => m.done).length;

    const listHtml = items.map((m) => `
      <div class="prog-card${m.done ? ' done' : ''}">
        <div class="prog-card-head">
          <strong>${m.done ? '✓' : '○'} ${escapeHtml(m.title)}</strong>
          ${m.done
            ? `<button type="button" class="btn insp-tree-btn" data-use-power="${escapeHtml(m.powerId)}">Dùng: ${escapeHtml(m.powerName)}</button>`
            : `<span class="prog-status mono">${escapeHtml(m.progressText)}</span>`}
        </div>
        <div class="prog-desc">${escapeHtml(m.desc)}</div>
        <div class="prog-reward">Quyền năng: <strong>${escapeHtml(m.powerName)}</strong></div>
      </div>
    `).join('');

    const html = `
      <div class="insp-header">
        <div>
          <div class="insp-title">Tiến trình thế giới (${doneCount}/${items.length})</div>
          <div class="insp-sub">Mục tiêu dài hạn & mở khóa quyền năng</div>
        </div>
        <button type="button" class="btn insp-close" data-prog-action="close" title="Đóng (Esc)">×</button>
      </div>
      <div class="prog-list">${listHtml}</div>
    `;
    applyPanelHtml(this, html, ['.prog-list']);
  }
}
