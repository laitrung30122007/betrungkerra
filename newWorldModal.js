const TERRAIN_PRESETS = [
  { id: 'continent', label: 'Lục địa', desc: 'Đất liền rộng lớn ở giữa, biển bao quanh' },
  { id: 'archipelago', label: 'Quần đảo', desc: 'Nhiều đảo rải rác cách nhau bởi kênh biển' },
  { id: 'rivers', label: 'Sông ngòi', desc: 'Mạng lưới sông dày, nhiều rừng và đất màu mỡ' },
];

/**
 * Confirmation & preset picker modal for generating a new world.
 */
export class NewWorldModal {
  constructor({ container, onConfirm }) {
    this.container = container;
    this.onConfirm = onConfirm;
    this.preset = 'continent';
    this.withEcosystem = false;

    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      if (e.target === this.container || e.target.closest('[data-nw-action="close"]')) {
        this.close();
        return;
      }

      const presetBtn = e.target.closest('[data-nw-preset]');
      if (presetBtn) {
        this.preset = presetBtn.dataset.nwPreset;
        this.render();
        return;
      }

      const modeBtn = e.target.closest('[data-nw-mode]');
      if (modeBtn) {
        this.withEcosystem = modeBtn.dataset.nwMode === 'seeded';
        this.render();
        return;
      }

      if (e.target.closest('[data-nw-action="confirm"]')) {
        const opts = { preset: this.preset, withEcosystem: this.withEcosystem };
        this.close();
        if (this.onConfirm) this.onConfirm(opts);
      }
    });
  }

  isOpen() {
    return !this.container.hidden;
  }

  open() {
    this.container.hidden = false;
    this.render();
  }

  close() {
    this.container.hidden = true;
  }

  render() {
    if (!this.isOpen()) return;
    const presetCards = TERRAIN_PRESETS.map((p) => `
      <button type="button" class="btn preset-card ${this.preset === p.id ? 'active' : ''}" data-nw-preset="${p.id}">
        <strong>${p.label}</strong>
        <span>${p.desc}</span>
      </button>
    `).join('');

    this.container.innerHTML = `
      <div class="modal-dialog nw-dialog" role="dialog" aria-modal="true" aria-label="Tạo thế giới mới">
        <div class="insp-header">
          <div>
            <div class="insp-title">Tạo thế giới mới</div>
            <div class="insp-sub">Chọn địa hình & chế độ khởi đầu</div>
          </div>
          <button type="button" class="btn insp-close" data-nw-action="close" title="Đóng (Esc)">×</button>
        </div>

        <div class="save-section">
          <div class="save-meta"><strong>Kiểu địa hình</strong></div>
          <div class="preset-grid">${presetCards}</div>
        </div>

        <div class="save-section">
          <div class="save-meta"><strong>Nội dung khởi đầu</strong></div>
          <div class="preset-grid preset-grid-2">
            <button type="button" class="btn preset-card ${!this.withEcosystem ? 'active' : ''}" data-nw-mode="empty">
              <strong>Thế giới trống</strong>
              <span>0 người, 0 động vật, 0 khoáng sản — tự tay kiến tạo</span>
            </button>
            <button type="button" class="btn preset-card ${this.withEcosystem ? 'active' : ''}" data-nw-mode="seeded">
              <strong>Gieo sẵn sự sống</strong>
              <span>Có sẵn bộ lạc, 11 loài động vật và mỏ khoáng sản</span>
            </button>
          </div>
        </div>

        <div class="save-status err">Lưu ý: Thế giới hiện tại sẽ bị thay thế (các bản đã lưu trong Lưu/Tải vẫn giữ nguyên).</div>

        <div class="save-btn-row" style="justify-content:flex-end;">
          <button type="button" class="btn" data-nw-action="close">Hủy</button>
          <button type="button" class="btn btn-accent" data-nw-action="confirm">Tạo thế giới</button>
        </div>
      </div>
    `;
  }
}
