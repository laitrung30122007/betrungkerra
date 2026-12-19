import { MINERAL } from '../world/minerals.js';
import { TERRAIN, TERRAIN_DATA } from '../world/terrain.js';
import { SPECIES, SPECIES_CONFIG } from './entity.js';
import { gainSkillXp, getEffectiveMaxHp, isSkillMilestone, TRAIT_KEYS } from './traits.js';

export const POWERS = {
  rain: {
    id: 'rain',
    name: 'Mưa màu mỡ',
    color: '#5ca8e6',
    radius: 6,
    cooldown: 2,
    unlockMilestone: 'm_genesis',
    desc: 'Tưới xanh vùng đất, hồi đầy thức ăn & phủ cỏ lên đất khô',
  },
  bless: {
    id: 'bless',
    name: 'Ban phước',
    color: '#ffd166',
    radius: 5,
    cooldown: 3,
    unlockMilestone: 'm_first_civ',
    desc: 'Hồi phục sinh lực & tăng +1 chỉ số bẩm sinh (1 lần/cá thể)',
  },
  drought: {
    id: 'drought',
    name: 'Hạn hán',
    color: '#e69c51',
    radius: 7,
    cooldown: 4,
    unlockMilestone: 'm_village',
    desc: 'Rút cạn thức ăn vùng đất & làm khô cằn đồng cỏ',
  },
  inspire: {
    id: 'inspire',
    name: 'Truyền cảm hứng',
    color: '#7ee0b8',
    radius: 4,
    cooldown: 4,
    unlockMilestone: 'm_tradition',
    desc: 'Tăng mạnh XP kỹ năng theo nghề & hồi năng lượng cho cư dân',
  },
  meteor: {
    id: 'meteor',
    name: 'Thiên thạch',
    color: '#f26b6b',
    radius: 4,
    cooldown: 6,
    unlockMilestone: 'm_generations',
    desc: 'Tạo hố đất cháy kèm quặng hiếm & gây sát thương lớn lên khu vực',
  },
  harmony: {
    id: 'harmony',
    name: 'Hòa hợp',
    color: '#c792ea',
    radius: 8,
    cooldown: 8,
    unlockMilestone: 'm_golden_age',
    desc: 'Cải thiện ngoại giao toàn thế giới & phục hồi hệ sinh thái vùng chọn',
  },
};

export const POWER_ORDER = ['rain', 'bless', 'drought', 'inspire', 'meteor', 'harmony'];

const JOB_SKILL_MAP = {
  farmer: 'farming',
  forager: 'gathering',
  fisher: 'gathering',
  healer: 'survival',
  miner: 'mining',
  builder: 'building',
  crafter: 'crafting',
  merchant: 'trading',
  guard: 'combat',
  hunter: 'hunting',
};

export const MILESTONES = [
  {
    id: 'm_genesis',
    title: 'Khởi nguyên',
    desc: 'Bắt đầu thế giới sống',
    powerId: 'rain',
    check: () => true,
    progress: () => 'Đã đạt',
  },
  {
    id: 'm_first_civ',
    title: 'Ánh lửa cộng đồng',
    desc: 'Hình thành ít nhất 1 nền văn minh',
    powerId: 'bless',
    check: (sim) => sim.civManager.getActiveCivs().length >= 1,
    progress: (sim) => `${sim.civManager.getActiveCivs().length}/1 văn minh`,
  },
  {
    id: 'm_village',
    title: 'Làng mạc hưng thịnh',
    desc: 'Có văn minh đạt cấp Làng hoặc 42 Người',
    powerId: 'drought',
    check: (sim) => (
      sim.counts.human >= 42
      || sim.civManager.getActiveCivs().some((c) => c.tier !== 'Trại')
    ),
    progress: (sim) => `${sim.counts.human}/42 Người`,
  },
  {
    id: 'm_tradition',
    title: 'Thế giới có ký ức',
    desc: 'Có ít nhất 1 truyền thống hoặc 1 danh nhân',
    powerId: 'inspire',
    check: (sim) => (
      sim.eventHistory.legends.length >= 1
      || sim.civManager.getActiveCivs().some((c) => c.traditions.length >= 1)
    ),
    progress: (sim) => {
      const trads = sim.civManager.getActiveCivs().reduce((s, c) => s + c.traditions.length, 0);
      return `${trads} truyền thống · ${sim.eventHistory.legends.length} danh nhân`;
    },
  },
  {
    id: 'm_generations',
    title: 'Kế thừa thế hệ',
    desc: 'Đạt 5 lượt sinh sản hoặc làng có 6 công trình',
    powerId: 'meteor',
    check: (sim) => (
      sim.totalBirths >= 5
      || sim.civManager.getActiveCivs().some((c) => c.buildings.length >= 6)
    ),
    progress: (sim) => `${sim.totalBirths}/5 sinh sản`,
  },
  {
    id: 'm_golden_age',
    title: 'Thời đại Hoàng kim',
    desc: '2 làng Làng+ & 2 truyền thống (hoặc Năm 3)',
    powerId: 'harmony',
    check: (sim) => {
      const active = sim.civManager.getActiveCivs();
      const villages = active.filter((c) => c.tier !== 'Trại').length;
      const trads = active.reduce((s, c) => s + c.traditions.length, 0);
      return sim.year >= 3 || (villages >= 2 && trads >= 2);
    },
    progress: (sim) => `Năm ${sim.year}/3`,
  },
];

/**
 * Manages player divine/environmental powers, cooldowns, and milestone unlocks.
 */
export class PowerProgressionSystem {
  constructor() {
    this.unlockedMilestones = new Set(['m_genesis']);
    this.unlockedPowers = new Set(['rain']);
    this.cooldowns = {};
    this.activeEffects = [];
    this.toastMessage = null;
    this.toastTimer = 0;
    this.castsCount = 0;
    this._checkTimer = 0;
  }

  reset() {
    this.unlockedMilestones = new Set(['m_genesis']);
    this.unlockedPowers = new Set(['rain']);
    this.cooldowns = {};
    this.activeEffects.length = 0;
    this.toastMessage = null;
    this.toastTimer = 0;
    this.castsCount = 0;
    this._checkTimer = 0;
  }

  isPowerUnlocked(powerId) {
    return this.unlockedPowers.has(powerId);
  }

  getCooldown(powerId) {
    return Math.max(0, this.cooldowns[powerId] || 0);
  }

  getProgressSummary(sim) {
    return MILESTONES.map((m) => ({
      id: m.id,
      title: m.title,
      desc: m.desc,
      powerId: m.powerId,
      powerName: POWERS[m.powerId].name,
      done: this.unlockedMilestones.has(m.id),
      progressText: this.unlockedMilestones.has(m.id) ? 'Đã mở khóa' : m.progress(sim),
    }));
  }

  showToast(message, duration = 3.2) {
    this.toastMessage = message;
    this.toastTimer = duration;
  }

  checkMilestones(sim) {
    let newlyUnlocked = 0;
    for (const m of MILESTONES) {
      if (this.unlockedMilestones.has(m.id)) continue;
      if (!m.check(sim)) continue;

      this.unlockedMilestones.add(m.id);
      this.unlockedPowers.add(m.powerId);
      newlyUnlocked++;

      const powerName = POWERS[m.powerId].name;
      this.showToast(`Mở khóa quyền năng: ${powerName} (${m.title})`, 3.8);
      if (sim.eventHistory) {
        sim.eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: `unlock_${m.id}`,
          text: `Đạt cột mốc "${m.title}" — mở khóa quyền năng ${powerName}`,
        });
      }
    }
    return newlyUnlocked;
  }

  update(sim, dt) {
    this._checkTimer += dt;
    if (this._checkTimer >= 1.5) {
      this._checkTimer = 0;
      this.checkMilestones(sim);
    }
  }

  tickVisuals(rawDt) {
    for (const key of Object.keys(this.cooldowns)) {
      if (this.cooldowns[key] > 0) {
        this.cooldowns[key] = Math.max(0, this.cooldowns[key] - rawDt);
      }
    }

    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      const eff = this.activeEffects[i];
      eff.age += rawDt;
      if (eff.age >= eff.duration) {
        this.activeEffects.splice(i, 1);
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - rawDt);
      if (this.toastTimer === 0) {
        this.toastMessage = null;
      }
    }
  }

  _forEachTileInRadius(worldMap, fx, fy, radius, fn) {
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const rCeil = Math.ceil(radius);
    const rSq = radius * radius;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!worldMap.inBounds(tx, ty)) continue;
        fn(tx, ty, Math.hypot(dx, dy));
      }
    }
  }

  castPower(powerId, fx, fy, sim) {
    const def = POWERS[powerId];
    if (!def) return { ok: false, reason: 'invalid' };
    if (!this.isPowerUnlocked(powerId)) {
      const ms = MILESTONES.find((m) => m.id === def.unlockMilestone);
      this.showToast(`Chưa mở khóa ${def.name} (Cần: ${ms ? ms.title : '?'})`, 2.8);
      return { ok: false, reason: 'locked' };
    }
    const cd = this.getCooldown(powerId);
    if (cd > 0.05) {
      this.showToast(`${def.name} đang hồi (${cd.toFixed(1)}s)`, 1.5);
      return { ok: false, reason: 'cooldown' };
    }

    let affected = 0;
    const { worldMap, spatialGrid, civManager, eventHistory } = sim;

    if (powerId === 'rain') {
      this._forEachTileInRadius(worldMap, fx, fy, def.radius, (tx, ty, dist) => {
        const t = worldMap.getTile(tx, ty);
        if (t === TERRAIN.SAND && dist <= 3.5) {
          worldMap.setTile(tx, ty, TERRAIN.GRASS);
          affected++;
        }
        if (TERRAIN_DATA[worldMap.getTile(tx, ty)].maxFood > 0) {
          worldMap.addFood(tx, ty, 999);
          affected++;
        }
      });
      for (const e of spatialGrid.queryRadius(fx, fy, def.radius, (x) => x.alive)) {
        e.hunger = Math.max(0, e.hunger - 12);
      }
    } else if (powerId === 'bless') {
      for (const e of spatialGrid.queryRadius(fx, fy, def.radius, (x) => x.alive)) {
        e.hp = e.maxHp;
        e.energy = 100;
        e.hunger = Math.min(e.hunger, 15);
        e.infected = false;
        e.diseaseTimer = 0;
        e.immunityTimer = Math.max(e.immunityTimer || 0, 45);
        if (!e.blessed) {
          e.blessed = true;
          const candidates = TRAIT_KEYS.filter((k) => e.traits[k] < 10);
          if (candidates.length > 0) {
            const pick = candidates[Math.floor(sim.rng() * candidates.length)];
            e.traits[pick]++;
            if (pick === 'strength') {
              const cfg = SPECIES_CONFIG[e.species];
              e.maxHp = getEffectiveMaxHp(cfg.maxHp, e.traits);
              e.hp = e.maxHp;
            }
          }
          if (e.history) {
            e.history.push({ year: sim.year, day: sim.day, text: 'Được ban phước lành' });
          }
        }
        affected++;
      }
      if (eventHistory && affected > 0) {
        eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: 'power_bless',
          text: `Phép Ban phước giáng xuống (${affected} sinh vật được hồi phục)`,
        });
      }
    } else if (powerId === 'drought') {
      this._forEachTileInRadius(worldMap, fx, fy, def.radius, (tx, ty, dist) => {
        const t = worldMap.getTile(tx, ty);
        if (t === TERRAIN.GRASS && dist <= 3.0) {
          worldMap.setTile(tx, ty, TERRAIN.SAND);
        }
        worldMap.consumeFood(tx, ty, 999);
        affected++;
      });
      for (const civ of civManager.getActiveCivs()) {
        if (Math.hypot(civ.centerX - fx, civ.centerY - fy) <= civ.radius + 4) {
          civ.resources.food = Math.max(0, civ.resources.food - 12);
          civManager.addMemory(civ, 'famine', sim, `${civ.name} chịu hạn hán mất mùa`);
        }
      }
      if (eventHistory) {
        eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: 'power_drought',
          text: `Một trận hạn hán làm khô cằn vùng (${Math.floor(fx)}, ${Math.floor(fy)})`,
        });
      }
    } else if (powerId === 'inspire') {
      for (const e of spatialGrid.queryRadius(fx, fy, def.radius, (x) => x.alive && x.species === SPECIES.HUMAN)) {
        const skillKey = (e.job && JOB_SKILL_MAP[e.job]) || 'survival';
        const res = gainSkillXp(e, skillKey, 0.85, 1.4);
        if (res && res.leveledUp && isSkillMilestone(res.newLevel) && sim.familySystem) {
          sim.familySystem.recordSkillMilestone(e, skillKey, res.newLevel, sim.year, sim.day, sim);
        }
        e.energy = Math.min(100, e.energy + 35);
        affected++;
      }
      if (eventHistory && affected > 0) {
        eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'community',
          category: 'power_inspire',
          text: `Nguồn cảm hứng lan tỏa giúp ${affected} cư dân tinh thông kỹ năng`,
        });
      }
    } else if (powerId === 'meteor') {
      const activeCivs = civManager.getActiveCivs();
      this._forEachTileInRadius(worldMap, fx, fy, 3.0, (tx, ty, dist) => {
        if (dist <= 1.5) {
          const hasHall = activeCivs.some((civ) => civ.buildings.some((b) => b.type === 'hall' && b.tx === tx && b.ty === ty));
          if (hasHall) return;
          worldMap.setTile(tx, ty, TERRAIN.SAND);
          for (const civ of activeCivs) {
            civ.buildings = civ.buildings.filter((b) => b.type === 'hall' || b.tx !== tx || b.ty !== ty);
          }
          if (dist <= 0.8) {
            const roll = sim.rng();
            const oreId = roll < 0.4 ? MINERAL.IRON : roll < 0.75 ? MINERAL.GOLD : MINERAL.CRYSTAL;
            worldMap.setMineral(tx, ty, oreId);
          }
          affected++;
        } else if (worldMap.isWalkable(tx, ty)) {
          worldMap.setTile(tx, ty, TERRAIN.SAND);
          affected++;
        }
      });
      for (const e of spatialGrid.queryRadius(fx, fy, def.radius, (x) => x.alive)) {
        e.hp -= 45;
        if (e.hp <= 0) {
          e.deathCause = 'thiên thạch';
          e.alive = false;
        }
        affected++;
      }
      for (const civ of civManager.getActiveCivs()) {
        if (Math.hypot(civ.centerX - fx, civ.centerY - fy) <= civ.radius + 5) {
          civ.meteorWitnessed = (civ.meteorWitnessed || 0) + 1;
          civManager.addMemory(civ, 'attack', sim, `${civ.name} hứng chịu thiên thạch`);
          civManager.evaluateCulture(civ, sim);
        }
      }
      if (eventHistory) {
        eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: 'power_meteor',
          text: `Thiên thạch rơi xuống tọa độ (${Math.floor(fx)}, ${Math.floor(fy)})`,
        });
      }
    } else if (powerId === 'harmony') {
      const active = civManager.getActiveCivs();
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          civManager._adjustRelation(active[i], active[j], 15, sim);
        }
      }
      this._forEachTileInRadius(worldMap, fx, fy, def.radius, (tx, ty) => {
        if (TERRAIN_DATA[worldMap.getTile(tx, ty)].maxFood > 0) {
          worldMap.addFood(tx, ty, 999);
        }
      });
      for (const e of spatialGrid.queryRadius(fx, fy, def.radius, (x) => x.alive)) {
        e.hp = Math.min(e.maxHp, e.hp + 30);
        affected++;
      }
      if (eventHistory) {
        eventHistory.record({
          year: sim.year,
          day: sim.day,
          scope: 'world',
          category: 'power_harmony',
          text: 'Hào quang Hòa hợp làm dịu xung đột và phục hồi sinh giới',
        });
      }
    }

    this.cooldowns[powerId] = def.cooldown;
    this.castsCount++;
    this.activeEffects.push({
      type: powerId,
      x: fx,
      y: fy,
      radius: def.radius,
      color: def.color,
      age: 0,
      duration: 1.15,
    });
    return { ok: true, affected };
  }
}
