/**
 * Uniform spatial hash grid for fast radius queries in tile coordinates.
 */
export class SpatialGrid {
  constructor(worldWidth, worldHeight, cellSize = 8) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(worldWidth / cellSize);
    this.rows = Math.ceil(worldHeight / cellSize);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  clear() {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i].length = 0;
    }
  }

  insert(entity) {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(entity.x / this.cellSize)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(entity.y / this.cellSize)));
    this.cells[cy * this.cols + cx].push(entity);
  }

  queryRadius(x, y, radius, filterFn = null) {
    const minCx = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));
    const rSq = radius * radius;
    const out = [];

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const dx = e.x - x;
          const dy = e.y - y;
          if (dx * dx + dy * dy <= rSq) {
            if (!filterFn || filterFn(e)) out.push(e);
          }
        }
      }
    }
    return out;
  }

  forEachInRadius(x, y, radius, callback) {
    const minCx = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));
    const rSq = radius * radius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const dx = e.x - x;
          const dy = e.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= rSq) {
            if (callback(e, d2) === false) return;
          }
        }
      }
    }
  }

  findNearest(x, y, radius, filterFn) {
    const minCx = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));
    let best = null;
    let bestDistSq = radius * radius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          if (filterFn && !filterFn(e)) continue;
          const dx = e.x - x;
          const dy = e.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= bestDistSq) {
            bestDistSq = d2;
            best = e;
          }
        }
      }
    }
    return best;
  }
}
