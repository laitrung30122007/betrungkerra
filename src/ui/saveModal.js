import {
  exportWorldFile,
  getLocalSaveMeta,
  importWorldFile,
  loadFromLocalStorage,
  saveToLocalStorage,
} from '../storage/saveLoad.js';
import { escapeHtml } from './htmlUtils.js';

/**
 * Modal for quick browser save/load, JSON file export/import, and performance benchmarking.
 */
export class SaveModal {
  constructor({ container, worldMap, sim, camera, onAfterLoad, onRunBenchmark, onRunBalanceTest = null }) {
    this.container = container;
    this.worldMap = worldMap;
    this.sim = sim;
    this.camera = camera;
    this.onAfterLoad = onAfterLoad;
    this.onRunBenchmark = onRunBenchmark;
    this.onRunBalanceTest = onRunBalanceTest;

    this.statusMsg = null;
    this.statusOk = true;
    this.benchResults = null;
    this.balanceResults = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      if (e.target === this.container || e.target.closest('[data-save-action="close"]')) {
        this.close();
        return;
      }

      const btn = e.target.closest('[data-save-action]');
      if (!btn) return;
      const action = btn.dataset.saveAction;
      const ctx = { worldMap: this.worldMap, sim: this.sim, camera: this.camera };

      if (action === 'quick-save') {
        const res = saveToLocalStorage(ctx);
        this.statusOk = res.ok;
        this.statusMsg = res.ok
          ? `Đã lưu nhanh thành công (${(res.bytes / 1024).toFixed(1)} KB).`
          : `Lỗi lưu: ${res.error}`;
        this.render();
      } else if (action === 'quick-load') {
        const res = loadFromLocalStorage(ctx);
        this.statusOk = res.ok;
        this.statusMsg = res.ok
          ? (res.migrated ? 'Đã tải bản lưu cũ & tự động nâng cấp lên v3.' : 'Đã tải bản lưu nhanh v3 thành công.')
          : `Lỗi tải: ${res.error}`;
        if (res.ok && this.onAfterLoad) this.onAfterLoad();
        this.render();
      } else if (action === 'export-file') {
        try {
          const res = exportWorldFile(ctx);
          this.statusOk = true;
          this.statusMsg = `Đã xuất tệp sao lưu (${(res.bytes / 1024).toFixed(1)} KB).`;
        } catch (err) {
          this.statusOk = false;
          this.statusMsg = `Lỗi xuất tệp: ${err.message}`;
        }
        this.render();
      } else if (action === 'import-trigger') {
        const input = this.container.querySelector('#save-file-input');
        if (input) input.click();
      } else if (action === 'run-benchmark') {
        if (this.onRunBenchmark) {
          this.benchResults = this.onRunBenchmark();
          this.statusOk = true;
          this.statusMsg = 'Đã hoàn thành đo hiệu năng mô phỏng 1.000 thực thể.';
          this.render();
        }
      } else if (action === 'run-balance') {
        if (this.onRunBalanceTest) {
          this.balanceResults = this.onRunBalanceTest(1200);
          this.statusOk = true;
          this.statusMsg = 'Đã hoàn thành kiểm thử cân bằng dài hạn (1.200 ticks).';
          this.render();
        }
      }
    });

    this.container.addEventListener('change', async (e) => {
      if (e.target.id !== 'save-file-input') return;
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const res = await importWorldFile(file, { worldMap: this.worldMap, sim: this.sim, camera: this.camera });
        this.statusOk = true;
        this.statusMsg = res.migrated
          ? `Đã nạp tệp "${file.name}" (cũ → tự nâng cấp v3).`
          : `Đã nạp tệp "${file.name}" (v3) thành công.`;
        if (this.onAfterLoad) this.onAfterLoad();
      } catch (err) {
        this.statusOk = false;
        this.statusMsg = `Lỗi nhập tệp: ${err.message}`;
      }
      this.render();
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
    const meta = getLocalSaveMeta();
    const verLabel = meta ? (meta.migrated ? `v${meta.version} · tự nâng cấp v3` : `v${meta.version}`) : '';
    const metaText = meta
      ? `Bản lưu (${verLabel}): Năm ${meta.year} · Ngày ${meta.day} · ${meta.entityCount} thực thể (${(meta.bytes / 1024).toFixed(1)} KB)`
      : 'Chưa có bản lưu nhanh nào trong trình duyệt.';

    const statusHtml = this.statusMsg
      ? `<div class="save-status ${this.statusOk ? 'ok' : 'err'}">${escapeHtml(this.statusMsg)}</div>`
      : '';

    const benchHtml = this.benchResults
      ? `
        <table class="bench-table mono">
          <thead>
            <tr><th>Quy mô (Đa loài)</th><th>Trung bình (ms/tick)</th><th>Tối đa (ms/tick)</th></tr>
          </thead>
          <tbody>
            ${this.benchResults.map((r) => (
              `<tr><td>${r.entities}</td><td>${r.avgTickMs} ms</td><td>${r.maxTickMs} ms</td></tr>`
            )).join('')}
          </tbody>
        </table>
      `
      : '';

    const bal = this.balanceResults;
    const balanceHtml = bal
      ? `
        <table class="bench-table mono">
          <thead>
            <tr><th>Chỉ số cân bằng (${bal.ticks} ticks)</th><th>Kết quả</th></tr>
          </thead>
          <tbody>
            <tr><td>Dân số Người</td><td>${bal.humans} (Sinh: ${bal.totalBirths} · Tử: ${bal.totalDeaths})</td></tr>
            <tr><td>Động vật / Loài sống</td><td>${bal.animals} con · ${bal.livingSpecies}/11 loài</td></tr>
            <tr><td>Văn minh / Công trình</td><td>${bal.civs} làng · ${bal.buildingsBuilt} công trình</td></tr>
            <tr><td>Kinh tế / Trữ lượng mỏ</td><td>${bal.toolsCrafted} công cụ · ${bal.trades} giao thương · ${bal.mineralAmountRemaining} quặng</td></tr>
            <tr><td>Tốc độ trung bình</td><td>${bal.avgTickMs} ms/tick (${bal.elapsedMs} ms)</td></tr>
          </tbody>
        </table>
      `
      : '';

    this.container.innerHTML = `
      <div class="modal-card save-card" role="dialog" aria-modal="true" aria-label="Lưu và tải thế giới">
        <div class="tree-header">
          <div>
            <div class="tree-title">Lưu / Tải Thế Giới & Hiệu Năng</div>
            <div class="insp-sub">Sao lưu toàn bộ bản đồ, NPC, gia phả, văn minh & ký ức</div>
          </div>
          <button type="button" class="btn insp-close" data-save-action="close" title="Đóng (Esc)">×</button>
        </div>

        ${statusHtml}

        <section class="save-section">
          <div class="tree-tier-title">Lưu nhanh (Trình duyệt)</div>
          <div class="save-meta" id="save-meta-text">${metaText}</div>
          <div class="save-btn-row">
            <button type="button" class="btn btn-accent" data-save-action="quick-save">Lưu nhanh</button>
            <button type="button" class="btn" data-save-action="quick-load" ${meta ? '' : 'disabled'}>Tải bản lưu</button>
          </div>
        </section>

        <section class="save-section">
          <div class="tree-tier-title">Tệp sao lưu (.json)</div>
          <div class="save-btn-row">
            <button type="button" class="btn" data-save-action="export-file">Xuất file .json</button>
            <button type="button" class="btn" data-save-action="import-trigger">Nhập file .json</button>
            <input type="file" id="save-file-input" accept=".json,application/json" hidden>
          </div>
        </section>

        <section class="save-section">
          <div class="tree-tier-title">Kiểm thử tải & cân bằng dài hạn</div>
          <div class="save-btn-row">
            <button type="button" class="btn" data-save-action="run-benchmark">Đo hiệu năng (200 / 500 / 1.000)</button>
            <button type="button" class="btn" data-save-action="run-balance">Cân bằng dài hạn (1.200 ticks)</button>
          </div>
          ${benchHtml}
          ${balanceHtml}
        </section>
      </div>
    `;
  }
}
