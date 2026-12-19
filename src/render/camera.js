/**
 * 2D camera storing center coordinates in world pixel space.
 */
export class Camera {
  constructor(worldWidth, worldHeight, tileSize = 16) {
    this.worldPixelW = worldWidth * tileSize;
    this.worldPixelH = worldHeight * tileSize;
    this.tileSize = tileSize;
    this.x = this.worldPixelW * 0.5;
    this.y = this.worldPixelH * 0.5;
    this.zoom = 0.5;
    this.minZoom = 0.18;
    this.maxZoom = 6.0;
  }

  fitWorld(viewW, viewH) {
    const zx = (viewW * 0.92) / this.worldPixelW;
    const zy = (viewH * 0.92) / this.worldPixelH;
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, Math.min(zx, zy)));
    this.x = this.worldPixelW * 0.5;
    this.y = this.worldPixelH * 0.5;
  }

  clampPosition() {
    this.x = Math.max(0, Math.min(this.worldPixelW, this.x));
    this.y = Math.max(0, Math.min(this.worldPixelH, this.y));
  }

  pan(dxScreen, dyScreen) {
    this.x -= dxScreen / this.zoom;
    this.y -= dyScreen / this.zoom;
    this.clampPosition();
  }

  focusOnTile(tx, ty, minZoom = null) {
    if (minZoom != null && this.zoom < minZoom) {
      this.zoom = Math.min(this.maxZoom, minZoom);
    }
    this.x = tx * this.tileSize;
    this.y = ty * this.tileSize;
    this.clampPosition();
  }

  followTarget(tx, ty, dt) {
    const targetX = tx * this.tileSize;
    const targetY = ty * this.tileSize;
    const alpha = 1 - Math.exp(-10 * dt);
    this.x += (targetX - this.x) * alpha;
    this.y += (targetY - this.y) * alpha;
    this.clampPosition();
  }

  zoomAt(factor, sx, sy, viewW, viewH) {
    const beforeWx = (sx - viewW * 0.5) / this.zoom + this.x;
    const beforeWy = (sy - viewH * 0.5) / this.zoom + this.y;
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    if (nextZoom === this.zoom) return;
    this.zoom = nextZoom;
    this.x = beforeWx - (sx - viewW * 0.5) / this.zoom;
    this.y = beforeWy - (sy - viewH * 0.5) / this.zoom;
    this.clampPosition();
  }

  screenToWorldPixel(sx, sy, viewW, viewH) {
    return {
      wx: (sx - viewW * 0.5) / this.zoom + this.x,
      wy: (sy - viewH * 0.5) / this.zoom + this.y,
    };
  }

  screenToWorldTile(sx, sy, viewW, viewH) {
    const { wx, wy } = this.screenToWorldPixel(sx, sy, viewW, viewH);
    return {
      tx: Math.floor(wx / this.tileSize),
      ty: Math.floor(wy / this.tileSize),
      fx: wx / this.tileSize,
      fy: wy / this.tileSize,
    };
  }

  worldToScreen(wx, wy, viewW, viewH) {
    return {
      sx: (wx - this.x) * this.zoom + viewW * 0.5,
      sy: (wy - this.y) * this.zoom + viewH * 0.5,
    };
  }
}
