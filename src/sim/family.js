import { SPECIES } from './entity.js';
import { extractSurname } from './names.js';
import { SKILL_LABELS } from './traits.js';

export const MAX_ENTITY_HISTORY = 12;
export const MAX_LINEAGE_EVENTS = 20;

const TITLE_PRIORITY = {
  'Trưởng lão trường thọ': 1,
  'Tiền bối đông con': 2,
  'Người sống sót bền bỉ': 3,
  'Bậc thầy thu hái': 4,
  'Thợ mỏ bậc thầy': 4,
  'Nghệ nhân chế tác': 5,
  'Kiến trúc sư đại tài': 5,
  'Thương gia lỗi lạc': 5,
  'Thợ săn cừ khôi': 5,
  'Chiến binh dũng cảm': 6,
};

function pushBounded(list, item, maxLen, keepFirst = false) {
  list.push(item);
  if (list.length > maxLen) {
    list.splice(keepFirst && list.length > 1 ? 1 : 0, 1);
  }
}

/**
 * Tracks multi-generation lineages, personal/family history, notable figures, and family trees.
 */
export class FamilySystem {
  constructor() {
    this.lineages = new Map();
    this.nextLineageId = 1;
  }

  reset() {
    this.lineages.clear();
    this.nextLineageId = 1;
  }

  getLineage(lineageId) {
    if (lineageId == null) return null;
    return this.lineages.get(lineageId) || null;
  }

  _addEntityEvent(entity, year, day, text) {
    if (!entity.history) entity.history = [];
    pushBounded(entity.history, { year, day, text }, MAX_ENTITY_HISTORY, true);
  }

  _addLineageEvent(lineage, year, day, text) {
    if (!lineage) return;
    pushBounded(lineage.events, { year, day, text }, MAX_LINEAGE_EVENTS, true);
  }

  registerFounder(entity, year, day) {
    this._addEntityEvent(entity, year, day, 'Xuất hiện tại vùng đất mới');
    if (entity.species !== SPECIES.HUMAN) return null;

    const surname = extractSurname(entity.name) || 'Vô danh';
    const lineage = {
      id: this.nextLineageId++,
      surname,
      founderId: entity.id,
      founderName: entity.name,
      foundedYear: year,
      memberIds: [entity.id],
      notableIds: [],
      maxGeneration: entity.generation,
      events: [{ year, day, text: `${entity.name} lập nên dòng họ ${surname}` }],
    };
    this.lineages.set(lineage.id, lineage);
    entity.lineageId = lineage.id;
    return lineage;
  }

  registerBirth(child, parentA, parentB, year, day, sim = null) {
    this._addEntityEvent(child, year, day, `Chào đời, con của ${parentA.name} và ${parentB.name}`);
    this._addEntityEvent(parentA, year, day, `Sinh con: ${child.name}`);
    this._addEntityEvent(parentB, year, day, `Sinh con: ${child.name}`);

    if (child.species === SPECIES.HUMAN) {
      const childSurname = extractSurname(child.name);
      let lineageId = null;
      if (parentA.lineageId && extractSurname(parentA.name) === childSurname) {
        lineageId = parentA.lineageId;
      } else if (parentB.lineageId && extractSurname(parentB.name) === childSurname) {
        lineageId = parentB.lineageId;
      } else {
        lineageId = parentA.lineageId || parentB.lineageId;
      }

      if (lineageId != null) {
        child.lineageId = lineageId;
        const lineage = this.lineages.get(lineageId);
        if (lineage) {
          lineage.memberIds.push(child.id);
          if (child.generation > lineage.maxGeneration) {
            lineage.maxGeneration = child.generation;
            const genText = `${child.name} mở ra thế hệ thứ ${child.generation} của dòng họ ${lineage.surname}`;
            this._addLineageEvent(lineage, year, day, genText);
            if (child.generation >= 3 && sim?.eventHistory) {
              sim.eventHistory.record({
                year,
                day,
                scope: 'family',
                category: `gen_${child.generation}`,
                text: genText,
                civId: child.civId ?? null,
                entityId: child.id,
              });
            }
          }
        }
      }
    }

    this.evaluateNotability(parentA, year, day, sim);
    this.evaluateNotability(parentB, year, day, sim);
  }

  recordSkillMilestone(entity, skillKey, level, year, day, sim = null) {
    if (!entity.skillMilestones) entity.skillMilestones = {};
    const key = `${skillKey}:${level}`;
    if (entity.skillMilestones[key]) return;
    entity.skillMilestones[key] = true;

    const label = SKILL_LABELS[skillKey] || skillKey;
    this._addEntityEvent(entity, year, day, `Đạt ${label} Lv.${level}`);
    this.evaluateNotability(entity, year, day, sim);
  }

  recordDeed(entity, year, day, text, lineageText = null) {
    if (!entity) return;
    this._addEntityEvent(entity, year, day, text);
    if (lineageText && entity.lineageId != null) {
      this._addLineageEvent(this.getLineage(entity.lineageId), year, day, lineageText);
    }
  }

  recordKill(entity, prey, year, day, sim = null) {
    entity.kills = (entity.kills || 0) + 1;
    if (prey.species === SPECIES.WOLF || prey.species === SPECIES.BEAR) {
      entity.wolfKills = (entity.wolfKills || 0) + 1;
      if (entity.wolfKills === 1 || entity.wolfKills % 3 === 0) {
        this._addEntityEvent(entity, year, day, `Hạ gục ${prey.name}`);
      }
    } else if (entity.kills === 1 || entity.kills % 5 === 0) {
      this._addEntityEvent(entity, year, day, `Săn được ${prey.name}`);
    }
    this.evaluateNotability(entity, year, day, sim);
  }

  recordDeath(entity, year, day) {
    const cause = entity.deathCause || 'tuổi già';
    this._addEntityEvent(entity, year, day, `Qua đời ở tuổi ${Math.floor(entity.age)} (${cause})`);

    const lineage = this.getLineage(entity.lineageId);
    if (lineage && (entity.notableTitle || lineage.founderId === entity.id)) {
      const role = entity.notableTitle ? `${entity.notableTitle} ${entity.name}` : `Người lập họ ${entity.name}`;
      this._addLineageEvent(lineage, year, day, `${role} qua đời (${cause})`);
    }
  }

  evaluateNotability(entity, year, day, sim = null) {
    if (!entity || entity.species !== SPECIES.HUMAN) return null;

    let candidate = null;
    const skills = entity.skills || {};
    if ((entity.wolfKills || 0) >= 1 || (skills.combat || 0) >= 3) {
      candidate = 'Chiến binh dũng cảm';
    } else if ((skills.crafting || 0) >= 3) {
      candidate = 'Nghệ nhân chế tác';
    } else if ((skills.building || 0) >= 3) {
      candidate = 'Kiến trúc sư đại tài';
    } else if ((skills.trading || 0) >= 3) {
      candidate = 'Thương gia lỗi lạc';
    } else if ((skills.hunting || 0) >= 3 || (entity.kills || 0) >= 3) {
      candidate = 'Thợ săn cừ khôi';
    } else if ((skills.mining || 0) >= 3) {
      candidate = 'Thợ mỏ bậc thầy';
    } else if ((skills.gathering || 0) >= 3 || (skills.farming || 0) >= 3) {
      candidate = 'Bậc thầy thu hái';
    } else if ((skills.survival || 0) >= 3) {
      candidate = 'Người sống sót bền bỉ';
    } else if ((entity.childrenIds ? entity.childrenIds.length : 0) >= 3) {
      candidate = 'Tiền bối đông con';
    } else if (entity.age >= 60) {
      candidate = 'Trưởng lão trường thọ';
    }

    if (!candidate) return entity.notableTitle;
    const curRank = entity.notableTitle ? (TITLE_PRIORITY[entity.notableTitle] || 0) : 0;
    const nextRank = TITLE_PRIORITY[candidate] || 0;
    if (nextRank <= curRank) return entity.notableTitle;

    const wasNotable = Boolean(entity.notableTitle);
    entity.notableTitle = candidate;
    this._addEntityEvent(entity, year, day, `Trở thành ${candidate}`);

    const lineage = this.getLineage(entity.lineageId);
    if (lineage) {
      if (!lineage.notableIds.includes(entity.id)) {
        lineage.notableIds.push(entity.id);
      }
      if (!wasNotable || nextRank >= 5) {
        this._addLineageEvent(lineage, year, day, `${entity.name} được ghi danh: ${candidate}`);
      }
    }

    if (sim?.eventHistory && (!wasNotable || nextRank >= 5)) {
      const civ = entity.civId != null && sim.civManager ? sim.civManager.getCiv(entity.civId) : null;
      sim.eventHistory.registerLegend({
        entityId: entity.id,
        name: entity.name,
        title: candidate,
        civId: civ ? civ.id : null,
        civName: civ ? civ.name : null,
        year,
      });
      sim.eventHistory.record({
        year,
        day,
        scope: 'personal',
        category: 'legend',
        text: `${entity.name} nổi danh: ${candidate}`,
        civId: civ ? civ.id : null,
        entityId: entity.id,
      });
      if (civ) {
        if (!civ.legendIds.includes(entity.id)) civ.legendIds.push(entity.id);
        sim.civManager.addMemory(civ, 'heroic', sim, `${entity.name} lập công cho ${civ.name}`);
      }
    }
    return candidate;
  }

  _resolveUnique(ids, sim, excludeSet = null, limit = 24) {
    const out = [];
    const seen = new Set(excludeSet || []);
    for (const id of ids) {
      if (id == null || seen.has(id)) continue;
      const rec = sim.getEntityRecord(id);
      if (!rec) continue;
      seen.add(id);
      out.push(rec);
      if (out.length >= limit) break;
    }
    return out;
  }

  buildFamilyTree(rootId, sim) {
    const focus = sim.getEntityRecord(rootId);
    if (!focus) return null;

    const parents = this._resolveUnique(focus.parentIds || [], sim);
    const gpIds = [];
    const siblingIds = [];
    for (const p of parents) {
      if (p.parentIds) gpIds.push(...p.parentIds);
      if (p.childrenIds) siblingIds.push(...p.childrenIds);
    }

    const grandparents = this._resolveUnique(gpIds, sim, new Set([focus.id]));
    const siblings = this._resolveUnique(siblingIds, sim, new Set([focus.id]), 8);
    const children = this._resolveUnique(focus.childrenIds || [], sim);

    const gcIds = [];
    for (const c of children) {
      if (c.childrenIds) gcIds.push(...c.childrenIds);
    }
    const grandchildren = this._resolveUnique(gcIds, sim, new Set([focus.id]), 12);
    const partner = focus.partnerId != null ? sim.getEntityRecord(focus.partnerId) : null;
    const lineage = this.getLineage(focus.lineageId);

    return {
      focus,
      lineage,
      partner,
      parents,
      grandparents,
      siblings,
      children,
      grandchildren,
    };
  }
}
