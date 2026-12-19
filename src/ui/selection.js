import { SPECIES } from '../sim/entity.js';

export const ZOOM_INDIVIDUAL_THRESHOLD = 0.9;
export const GROUP_RADIUS_TILES = 9;

/**
 * Manages entity picking (individual, overlapping, zoom-based group) and camera follow state.
 */
export class SelectionSystem {
  constructor() {
    this.selectedId = null;
    this.followEntityId = null;
    this.hoveredEntityId = null;
    this.nearbyIds = [];
    this.groupSelection = null;
    this.lastDeadSummary = null;
    this._lastAliveSnapshot = null;
  }

  getPickRadius(zoom, tileSize = 16) {
    return Math.max(0.95, 18 / (zoom * tileSize));
  }

  _scoreCandidate(entity, fx, fy) {
    const dist = Math.hypot(entity.x - fx, entity.y - fy);
    return dist - (entity.species === SPECIES.HUMAN ? 0.18 : 0);
  }

  pickAtWorld(fx, fy, zoom, sim) {
    if (zoom >= ZOOM_INDIVIDUAL_THRESHOLD) {
      const radius = this.getPickRadius(zoom);
      const candidates = sim.spatialGrid.queryRadius(fx, fy, radius, (e) => e.alive);
      if (candidates.length === 0) {
        this.clear();
        return;
      }

      candidates.sort((a, b) => this._scoreCandidate(a, fx, fy) - this._scoreCandidate(b, fx, fy));
      const picked = candidates[0];
      if (this.followEntityId !== picked.id) {
        this.followEntityId = null;
      }
      this.selectedId = picked.id;
      this.nearbyIds = candidates.length > 1 ? candidates.slice(0, 8).map((e) => e.id) : [];
      this.groupSelection = null;
      this.lastDeadSummary = null;
      this._captureSnapshot(picked);
      return;
    }

    const candidates = sim.spatialGrid.queryRadius(fx, fy, GROUP_RADIUS_TILES, (e) => e.alive);
    if (candidates.length === 0) {
      this.clear();
      return;
    }

    if (candidates.length === 1 && Math.hypot(candidates[0].x - fx, candidates[0].y - fy) <= 2.5) {
      this.selectById(candidates[0].id, sim);
      return;
    }

    candidates.sort((a, b) => {
      if (a.species !== b.species) {
        if (a.species === SPECIES.HUMAN) return -1;
        if (b.species === SPECIES.HUMAN) return 1;
      }
      return Math.hypot(a.x - fx, a.y - fy) - Math.hypot(b.x - fx, b.y - fy);
    });

    this.selectedId = null;
    this.followEntityId = null;
    this.nearbyIds = [];
    this.lastDeadSummary = null;
    this._lastAliveSnapshot = null;
    this.groupSelection = {
      x: fx,
      y: fy,
      radius: GROUP_RADIUS_TILES,
      entityIds: candidates.slice(0, 24).map((e) => e.id),
    };
  }

  findHoverAtWorld(fx, fy, zoom, sim) {
    if (zoom < ZOOM_INDIVIDUAL_THRESHOLD) return null;
    const radius = this.getPickRadius(zoom);
    const candidates = sim.spatialGrid.queryRadius(fx, fy, radius, (e) => e.alive);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => this._scoreCandidate(a, fx, fy) - this._scoreCandidate(b, fx, fy));
    return candidates[0].id;
  }

  selectById(id, sim, { zoomTo = false, camera = null } = {}) {
    const rec = sim.getEntityRecord(id);
    if (!rec) return false;
    const isAlive = !rec.isDead && rec.alive;

    if (!isAlive || this.followEntityId !== id) {
      this.followEntityId = null;
    }
    this.selectedId = id;
    this.groupSelection = null;
    this.lastDeadSummary = isAlive ? null : {
      id: rec.id,
      name: rec.name,
      species: rec.species,
      age: rec.age,
    };
    if (!this.nearbyIds.includes(id)) {
      this.nearbyIds = [];
    }
    if (isAlive) {
      this._captureSnapshot(rec);
      if (zoomTo && camera) {
        camera.focusOnTile(rec.x, rec.y, 1.7);
      }
    } else {
      this._lastAliveSnapshot = null;
    }
    return true;
  }

  toggleFollow(sim) {
    if (this.selectedId == null) return false;
    const entity = sim.entityById.get(this.selectedId);
    if (!entity || !entity.alive) {
      this.followEntityId = null;
      return false;
    }
    this.followEntityId = this.followEntityId === this.selectedId ? null : this.selectedId;
    return this.followEntityId != null;
  }

  stopFollow() {
    this.followEntityId = null;
  }

  clear() {
    this.selectedId = null;
    this.followEntityId = null;
    this.nearbyIds = [];
    this.groupSelection = null;
    this.lastDeadSummary = null;
    this._lastAliveSnapshot = null;
  }

  _captureSnapshot(entity) {
    this._lastAliveSnapshot = {
      id: entity.id,
      name: entity.name,
      species: entity.species,
      age: entity.age,
    };
  }

  syncWithSim(sim) {
    if (this.selectedId != null) {
      const rec = sim.getEntityRecord(this.selectedId);
      if (!rec) {
        if (this._lastAliveSnapshot && this._lastAliveSnapshot.id === this.selectedId) {
          this.lastDeadSummary = { ...this._lastAliveSnapshot };
        }
        this.selectedId = null;
        this.followEntityId = null;
        this._lastAliveSnapshot = null;
      } else if (rec.isDead || !rec.alive) {
        if (!this.lastDeadSummary || this.lastDeadSummary.id !== rec.id) {
          this.lastDeadSummary = {
            id: rec.id,
            name: rec.name,
            species: rec.species,
            age: rec.age,
          };
        }
        this.followEntityId = null;
        this._lastAliveSnapshot = null;
      } else {
        this._captureSnapshot(rec);
      }
    }

    if (this.followEntityId != null) {
      const followed = sim.entityById.get(this.followEntityId);
      if (!followed || !followed.alive) {
        this.followEntityId = null;
      }
    }

    if (this.nearbyIds.length > 0) {
      this.nearbyIds = this.nearbyIds.filter((id) => {
        const e = sim.entityById.get(id);
        return e && e.alive;
      });
    }

    if (this.groupSelection) {
      this.groupSelection.entityIds = this.groupSelection.entityIds.filter((id) => {
        const e = sim.entityById.get(id);
        return e && e.alive;
      });
      if (this.groupSelection.entityIds.length === 0) {
        this.groupSelection = null;
      }
    }
  }
}
