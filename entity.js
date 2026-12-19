import { extractSurname, generateEntityName } from './names.js';
import { getSpeciesConfig, normalizeSpecies, SPECIES, SPECIES_REGISTRY } from './species.js';
import {
  createInitialSkills,
  getEffectiveMaxHp,
  inheritTraits,
  pickFamilyAptitude,
  rollInitialTraits,
} from './traits.js';

export { SPECIES, SPECIES_REGISTRY };
export const SPECIES_CONFIG = SPECIES_REGISTRY;

export const AI_STATE = {
  IDLE: 'idle',
  SEARCHING: 'searching',
  CHASING: 'chasing',
  FLEEING: 'fleeing',
  ATTACKING: 'attacking',
  EATING: 'eating',
  RESTING: 'resting',
  WANDER: 'wander',
  MIGRATE: 'migrate',
  SEEK_MATE: 'seek_mate',
  WORK: 'work',
  BUILD: 'build',
  CRAFT: 'craft',
  TRADE: 'trade',
  MARCH: 'march',
  HEAL: 'heal',
  DEPOSIT: 'deposit',
};

const LEGACY_STATE_MAP = {
  seek_food: AI_STATE.SEARCHING,
  eat: AI_STATE.EATING,
  rest: AI_STATE.RESTING,
  flee: AI_STATE.FLEEING,
  hunt: AI_STATE.CHASING,
  fight: AI_STATE.ATTACKING,
};

export function normalizeAiState(state) {
  return LEGACY_STATE_MAP[state] || state || AI_STATE.IDLE;
}

export function computeBaseSurvivalInstinct(species, traits, rng = null) {
  const cfg = getSpeciesConfig(species);
  const base = cfg.baseSurvivalInstinct ?? 60;
  const traitMod = ((traits?.adaptability ?? 5) - 5) * 1.6
    + ((traits?.intellect ?? 5) - 5) * 1.0
    - ((traits?.strength ?? 5) - 5) * 1.8;
  const jitter = rng ? (rng() - 0.5) * 10 : 0;
  return Math.max(15, Math.min(95, Math.round(base + traitMod + jitter)));
}

export function isChildEntity(entity) {
  const cfg = getSpeciesConfig(entity.species);
  return entity.age < cfg.adultAge;
}

/**
 * Creates a standalone simulation entity with an integer ID and clean data fields.
 */
export function createEntity(id, speciesInput, x, y, rng, options = {}) {
  const species = normalizeSpecies(speciesInput);
  const { parents = null, startAge = null, year = 1, day = 1 } = options;
  const cfg = getSpeciesConfig(species);
  const gender = rng() < 0.5 ? 'M' : 'F';
  const defaultAge = species === SPECIES.HUMAN
    ? 16 + rng() * 14
    : cfg.adultAge + rng() * (cfg.maxAge * 0.2);
  const age = startAge != null ? startAge : defaultAge;

  const traits = parents
    ? inheritTraits(parents[0].traits, parents[1].traits, rng)
    : rollInitialTraits(species, rng);
  const maxHp = getEffectiveMaxHp(cfg.maxHp, traits);
  const baseSurvivalInstinct = computeBaseSurvivalInstinct(species, traits, rng);

  let forcedSurname = null;
  let variant = Math.floor(rng() * 4);
  if (parents && species === SPECIES.HUMAN) {
    const chosenParent = rng() < 0.65 ? parents[0] : parents[1];
    forcedSurname = extractSurname(chosenParent.name);
    if (rng() < 0.7) {
      variant = rng() < 0.5 ? parents[0].variant : parents[1].variant;
    }
  }

  const generation = parents
    ? Math.max(parents[0].generation, parents[1].generation) + 1
    : 1;
  const aptitudeSkill = parents && species === SPECIES.HUMAN
    ? pickFamilyAptitude(parents[0], parents[1])
    : null;
  const civId = parents && species === SPECIES.HUMAN
    ? (parents[0].civId ?? parents[1].civId ?? null)
    : null;

  return {
    id,
    name: generateEntityName(species, gender, id, rng, forcedSurname),
    species,
    gender,
    age,
    maxAge: cfg.maxAge * (0.85 + rng() * 0.3),
    hp: maxHp,
    maxHp,
    hunger: parents ? 12 : 10 + rng() * 20,
    energy: parents ? 90 : 75 + rng() * 25,
    baseSurvivalInstinct,
    survivalInstinct: baseSurvivalInstinct,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: rng() < 0.5 ? -1 : 1,
    walkPhase: rng() * Math.PI * 2,
    state: AI_STATE.IDLE,
    stateTimer: 0.4 + rng() * 1.4,
    attackCooldown: 0,
    chaseTimer: 0,
    huntCooldown: 0,
    fleeTimer: 0,
    stuckTimer: 0,
    targetCarcassId: null,
    combatMode: null,
    reproCooldown: parents ? 45 : 15 + rng() * 30,
    targetId: null,
    targetX: x,
    targetY: y,
    variant,
    traits,
    skills: createInitialSkills(species),
    aptitudeSkill,
    civId,
    job: null,
    carryType: null,
    carryAmount: 0,
    mineTargetTx: null,
    mineTargetTy: null,
    tool: null,
    buildTargetId: null,
    tradeMission: null,
    workResource: null,
    lineageId: null,
    birthYear: year,
    birthDay: day,
    deathCause: null,
    kills: 0,
    wolfKills: 0,
    notableTitle: null,
    history: [],
    skillMilestones: {},
    blessed: false,
    inBoat: false,
    infected: false,
    diseaseTimer: 0,
    immunityTimer: 0,
    pregnantTimer: 0,
    pregnantMateId: null,
    domesticatedCivId: null,
    parentIds: parents ? [parents[0].id, parents[1].id] : [],
    childrenIds: [],
    partnerId: null,
    generation,
    alive: true,
  };
}
