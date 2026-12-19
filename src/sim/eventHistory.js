export const EVENT_SCOPES = {
  world: 'Thế giới',
  civilization: 'Văn minh',
  community: 'Cộng đồng',
  family: 'Gia đình',
  personal: 'Cá nhân',
};

export const MEMORY_DEFS = {
  famine: {
    label: 'Nạn đói',
    traditionId: 'stockpile_food',
    traditionName: 'Tích cốc phòng đói',
    effectText: 'Ưu tiên nông nghiệp, kho lương & dự trữ thức ăn',
  },
  attack: {
    label: 'Bị tấn công',
    traditionId: 'vigilant_defense',
    traditionName: 'Cảnh giác phòng thủ',
    effectText: 'Tăng vệ binh & +12% sát thương phòng thủ',
  },
  prosperity: {
    label: 'Thịnh vượng giao thương',
    traditionId: 'open_trade',
    traditionName: 'Hiếu khách giao thương',
    effectText: 'Dễ kết giao hữu hảo & tăng lượng trao đổi',
  },
  heroic: {
    label: 'Chiến công anh hùng',
    traditionId: 'honor_heroes',
    traditionName: 'Tôn vinh anh hùng',
    effectText: '+10% tốc độ rèn luyện kỹ năng cho cư dân',
  },
  mine_depleted: {
    label: 'Cạn kiệt mỏ',
    traditionId: 'prospect_trade',
    traditionName: 'Tầm khoáng & Giao thương',
    effectText: '+6 ô dò mỏ, +15% khai thác & tăng thương nhân nhập quặng',
  },
  eco_decline: {
    label: 'Suy giảm muông thú',
    traditionId: 'conservation',
    traditionName: 'Bảo tồn sinh thái',
    effectText: 'Hạn chế săn bắt quá mức & bảo vệ đàn thú',
  },
  war_scar: {
    label: 'Tổn thất chiến tranh',
    traditionId: 'fortify_rebuild',
    traditionName: 'Kiên cố & Tái thiết',
    effectText: '+20% tốc độ xây dựng, ưu tiên tháp canh & thận trọng chiến tranh',
  },
  master_craft: {
    label: 'Thời đại chế tác',
    traditionId: 'guild_mastery',
    traditionName: 'Phường hội tinh xảo',
    effectText: '+0.08 phẩm chất công cụ rèn mới & +15% XP chế tác/xây dựng',
  },
  plague: {
    label: 'Dịch bệnh',
    traditionId: 'hygiene_medicine',
    traditionName: 'Vệ sinh & Y học',
    effectText: 'Giảm 40% nguy cơ bùng dịch, tăng tuổi thọ & ưu tiên Trạm y tế/Thầy thuốc',
  },
};

const MAX_EVENTS = 160;
const MAX_LEGENDS = 24;

/**
 * Multi-scale selective historical chronicle and notable legends registry.
 */
export class EventHistory {
  constructor() {
    this.events = [];
    this.legends = [];
    this.nextEventId = 1;
    this._recentKeys = new Map();
  }

  reset() {
    this.events.length = 0;
    this.legends.length = 0;
    this.nextEventId = 1;
    this._recentKeys.clear();
  }

  record({ year, day, scope, category, text, civId = null, entityId = null }) {
    const absDay = year * 365 + day;
    const dedupeBucket = Math.floor(absDay / 3);
    const dedupeKey = `${category}:${civId ?? ''}:${entityId ?? ''}`;
    if (this._recentKeys.get(dedupeKey) === dedupeBucket) {
      return null;
    }
    this._recentKeys.set(dedupeKey, dedupeBucket);
    if (this._recentKeys.size > 300) {
      this._recentKeys.clear();
    }

    const entry = {
      id: this.nextEventId++,
      year,
      day,
      scope: EVENT_SCOPES[scope] ? scope : 'world',
      category,
      text,
      civId,
      entityId,
    };

    this.events.push(entry);
    if (this.events.length > MAX_EVENTS) {
      // Preserve earliest genesis record while evicting oldest middle entry
      this.events.splice(1, 1);
    }
    return entry;
  }

  registerLegend({ entityId, name, title, civId = null, civName = null, year }) {
    const existing = this.legends.find((l) => l.entityId === entityId);
    if (existing) {
      existing.title = title;
      if (civId != null) existing.civId = civId;
      if (civName) existing.civName = civName;
      return existing;
    }

    const rec = { entityId, name, title, civId, civName, year };
    this.legends.push(rec);
    if (this.legends.length > MAX_LEGENDS) {
      this.legends.shift();
    }
    return rec;
  }

  query({ scope = 'all', civId = null, limit = 50 } = {}) {
    const out = [];
    for (let i = this.events.length - 1; i >= 0; i--) {
      const ev = this.events[i];
      if (scope !== 'all' && ev.scope !== scope) continue;
      if (civId != null && ev.civId !== civId) continue;
      out.push(ev);
      if (out.length >= limit) break;
    }
    return out;
  }
}
