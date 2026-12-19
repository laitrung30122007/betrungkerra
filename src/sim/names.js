import { normalizeSpecies, SPECIES, SPECIES_REGISTRY } from './species.js';

const SURNAMES = [
  'An', 'Bình', 'Dương', 'Hà', 'Hoàng', 'Lâm', 'Lê', 'Minh',
  'Nguyễn', 'Phạm', 'Phan', 'Trần', 'Vũ', 'Đặng', 'Đỗ', 'Cao',
];

const MALE_NAMES = [
  'Bảo', 'Dũng', 'Hải', 'Hùng', 'Khang', 'Khôi', 'Long', 'Nam',
  'Phong', 'Phúc', 'Quân', 'Sơn', 'Thành', 'Thịnh', 'Trung', 'Tuấn',
];

const FEMALE_NAMES = [
  'An', 'Chi', 'Diễm', 'Giang', 'Hạnh', 'Hoa', 'Hương', 'Lan',
  'Linh', 'Mai', 'My', 'Ngọc', 'Nhi', 'Phương', 'Thảo', 'Vy',
];

export function extractSurname(fullName) {
  if (!fullName) return null;
  const idx = fullName.indexOf(' ');
  return idx > 0 ? fullName.slice(0, idx) : fullName;
}

export function generateEntityName(species, gender, id, rng, forcedSurname = null) {
  const sp = normalizeSpecies(species);
  if (sp === SPECIES.HUMAN) {
    const sur = forcedSurname || SURNAMES[Math.floor(rng() * SURNAMES.length)];
    const pool = gender === 'M' ? MALE_NAMES : FEMALE_NAMES;
    const given = pool[Math.floor(rng() * pool.length)];
    return `${sur} ${given}`;
  }
  const label = SPECIES_REGISTRY[sp]?.label || 'Sinh vật';
  return `${label} #${id}`;
}
