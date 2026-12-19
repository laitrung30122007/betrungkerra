import { getBuildingSprite } from './render/buildingSprites.js';
import { Camera } from './render/camera.js';
import { WorldRenderer } from './render/renderer.js';
import { createTreeSprites, getHumanSprite, getTreeAtTile, TILE_SIZE } from './render/sprites.js';
import { awardSkill, doesHumanNeedToHunt, getEffectiveMiningAmount, getHumanGroupPower, isDangerousAnimalForHuman } from './sim/behavior.js';
import { ensureCivResources, isAtWar, JOBS, RELATION_LABELS, scoreToRelationStatus } from './sim/civilization.js';
import { DAYS_PER_YEAR, getClimateModifiers, getSeasonForDay, SEASONS } from './sim/climate.js';
import { craftBestTool, equipBestToolFromStock } from './sim/crafting.js';
import { CULTURE_DEFS, evaluateCultureForCiv, hasCompletedWonder, WONDER_COST } from './sim/culture.js';
import { MEMORY_DEFS } from './sim/eventHistory.js';
import { ANIMAL_SPECIES, SPECIES, SPECIES_REGISTRY } from './sim/species.js';
import { PowerProgressionSystem } from './sim/powers.js';
import { SimulationEngine } from './sim/simulation.js';
import {
  gainSkillXp,
  getEffectiveBuildWork,
  getEffectiveDamage,
  getEffectiveGatherRate,
  getEffectiveSpeed,
  getEffectiveTradeMultiplier,
  SKILL_KEYS,
  TRAIT_KEYS,
} from './sim/traits.js';
import { deserializeWorld, migrateSaveData, SAVE_VERSION, serializeWorld } from './storage/saveLoad.js';
import { CivPanel } from './ui/civPanel.js';
import { Controls, getSpawnBatchSpec } from './ui/controls.js';
import { NewWorldModal } from './ui/newWorldModal.js';
import { EcoPanel } from './ui/ecoPanel.js';
import { escapeHtml, safeColor } from './ui/htmlUtils.js';
import { FamilyTreeModal } from './ui/familyTreeModal.js';
import { HistoryPanel } from './ui/historyPanel.js';
import { InspectorPanel } from './ui/inspector.js';
import { ProgressionPanel } from './ui/progressionPanel.js';
import { SaveModal } from './ui/saveModal.js';
import { SelectionSystem } from './ui/selection.js';
import { getMineralInfo, MINERAL, MINERAL_LIST } from './world/minerals.js';
import { TERRAIN } from './world/terrain.js';
import { WorldMap } from './world/worldMap.js';

const WORLD_W = 192;
const WORLD_H = 192;
const SIM_DT = 1 / 20;

const canvas = document.getElementById('world-canvas');
const worldMap = new WorldMap(WORLD_W, WORLD_H, 20261218);
const sim = new SimulationEngine(worldMap, 20261218);
sim.initEmptyWorld();

const camera = new Camera(WORLD_W, WORLD_H, TILE_SIZE);
const renderer = new WorldRenderer(canvas, worldMap, camera);
const selection = new SelectionSystem();
let familyModal = null;
let controls = null;
const inspector = new InspectorPanel({
  container: document.getElementById('inspector-panel'),
  sim,
  worldMap,
  camera,
  selection,
  onOpenFamilyTree: (id) => familyModal?.open(id),
});
familyModal = new FamilyTreeModal({
  container: document.getElementById('family-modal'),
  sim,
  camera,
  selection,
  inspector,
});
const civPanel = new CivPanel({
  container: document.getElementById('civ-panel'),
  sim,
  camera,
  selection,
});
const ecoPanel = new EcoPanel({
  container: document.getElementById('eco-panel'),
  sim,
  camera,
  selection,
  inspector,
});
const historyPanel = new HistoryPanel({
  container: document.getElementById('history-panel'),
  sim,
  camera,
  selection,
  inspector,
});
const progressPanel = new ProgressionPanel({
  container: document.getElementById('progress-panel'),
  sim,
  onUsePower: (powerId) => {
    controls?.setTool(`power:${powerId}`);
    progressPanel.close();
  },
});

function runGenesisBenchmark() {
  const bMap = new WorldMap(128, 128, 9001);
  const bSim = new SimulationEngine(bMap, 9001);
  bSim.spawnInitialEcosystem();
  bSim.viewportBounds = { minX: 32, maxX: 96, minY: 32, maxY: 96 };

  const landAnimals = ANIMAL_SPECIES.filter((sp) => sp !== SPECIES.FISH);
  const results = [];
  for (const target of [200, 500, 1000]) {
    let guard = 0;
    while (bSim.entities.length < target && guard < 8000) {
      guard++;
      const tx = 8 + Math.floor(bSim.rng() * 112);
      const ty = 8 + Math.floor(bSim.rng() * 112);
      const t = bMap.getTile(tx, ty);
      if (t === TERRAIN.DEEP_WATER || t === TERRAIN.SHALLOW_WATER) {
        if (bSim.rng() < 0.15) bSim.spawnEntityAt(SPECIES.FISH, tx + 0.5, ty + 0.5);
      } else if (bMap.isWalkable(tx, ty)) {
        const sp = bSim.rng() < 0.58
          ? SPECIES.HUMAN
          : landAnimals[Math.floor(bSim.rng() * landAnimals.length)];
        bSim.spawnEntityAt(sp, tx + 0.5, ty + 0.5);
      }
    }

    const startCount = bSim.entities.length;
    let totalMs = 0;
    let maxMs = 0;
    for (let t = 0; t < 20; t++) {
      const t0 = performance.now();
      bSim.step(SIM_DT);
      const elapsed = performance.now() - t0;
      totalMs += elapsed;
      if (elapsed > maxMs) maxMs = elapsed;
    }

    for (const e of bSim.entities) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) {
        throw new Error('Benchmark detected NaN entity coordinates');
      }
    }

    results.push({
      entities: startCount,
      avgTickMs: Number((totalMs / 20).toFixed(3)),
      maxTickMs: Number(maxMs.toFixed(3)),
    });
  }
  return results;
}
window.runGenesisBenchmark = runGenesisBenchmark;

function runLongRunBalanceTest(ticks = 1200) {
  const bMap = new WorldMap(128, 128, 202607, { withMinerals: true });
  const bSim = new SimulationEngine(bMap, 202607);
  bSim.spawnInitialEcosystem();
  bSim.viewportBounds = { minX: 16, maxX: 112, minY: 16, maxY: 112 };

  const t0 = performance.now();
  for (let i = 0; i < ticks; i++) {
    bSim.step(SIM_DT);
    if ((i & 15) === 0) {
      for (const e of bSim.entities) {
        if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || e.x < 0 || e.y < 0 || e.x > 128 || e.y > 128) {
          throw new Error(`Long-run invariant failed at tick ${i}: entity #${e.id} out of bounds`);
        }
      }
      for (const civ of bSim.civManager.getActiveCivs()) {
        for (const [k, v] of Object.entries(civ.resources)) {
          if (!Number.isFinite(v) || v < 0) {
            throw new Error(`Long-run negative resource ${k}=${v} in ${civ.name}`);
          }
        }
      }
    }
  }
  const elapsedMs = performance.now() - t0;

  let livingSpecies = 0;
  for (const sp of ANIMAL_SPECIES) {
    if ((bSim.counts[sp] || 0) > 0) livingSpecies++;
  }
  const activeCivs = bSim.civManager.getActiveCivs();
  let buildingsBuilt = 0;
  let toolsCrafted = 0;
  let trades = 0;
  for (const c of activeCivs) {
    buildingsBuilt += c.buildings.filter((b) => b.built !== false).length;
    toolsCrafted += c.stats.toolsCrafted || 0;
    trades += c.stats.tradesCompleted || 0;
  }

  return {
    ok: true,
    ticks,
    elapsedMs: Number(elapsedMs.toFixed(1)),
    avgTickMs: Number((elapsedMs / ticks).toFixed(3)),
    humans: bSim.counts.human || 0,
    animals: bSim.totalAnimals || 0,
    livingSpecies,
    civs: activeCivs.length,
    buildingsBuilt,
    toolsCrafted,
    trades,
    totalBirths: bSim.totalBirths,
    totalDeaths: bSim.totalDeaths,
    mineralAmountRemaining: bMap.getMineralStats().totalAmount,
  };
}
window.runLongRunBalanceTest = runLongRunBalanceTest;

const saveModal = new SaveModal({
  container: document.getElementById('save-modal'),
  worldMap,
  sim,
  camera,
  onRunBenchmark: runGenesisBenchmark,
  onRunBalanceTest: runLongRunBalanceTest,
  onAfterLoad: () => {
    selection.clear();
    familyModal.close();
    controls?.setSpeed(sim.speed);
    controls?.updateHud(fps);
    inspector.render();
    civPanel.render();
    ecoPanel.render();
    historyPanel.render();
    progressPanel.render();
  },
});

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.resize(window.innerWidth, window.innerHeight, dpr);
}

resizeCanvas();
camera.fitWorld(renderer.viewW, renderer.viewH);
window.addEventListener('resize', resizeCanvas);

function resetWorld(opts = {}) {
  const preset = opts.preset || 'continent';
  const withEcosystem = Boolean(opts.withEcosystem);
  const newSeed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  worldMap.generate(newSeed, { preset, withMinerals: withEcosystem });
  sim.reset(newSeed, { spawnEcosystem: withEcosystem });
  selection.clear();
  familyModal.close();
  civPanel.close();
  ecoPanel.close();
  historyPanel.close();
  progressPanel.close();
  saveModal.close();
  camera.fitWorld(renderer.viewW, renderer.viewH);
  controls.updateHud(fps);
  inspector.render();
  civPanel.render();
  ecoPanel.render();
  historyPanel.render();
  progressPanel.render();
}

const newWorldModal = new NewWorldModal({
  container: document.getElementById('new-world-modal'),
  onConfirm: (opts) => resetWorld(opts),
});

controls = new Controls({
  canvas,
  worldMap,
  sim,
  camera,
  renderer,
  selection,
  inspector,
  familyModal,
  civPanel,
  ecoPanel,
  historyPanel,
  progressPanel,
  saveModal,
  newWorldModal,
  onResetWorld: resetWorld,
});

let lastFrameTime = performance.now();
let accumulator = 0;
let hudTimer = 0;
let fps = 60;
let frameCount = 0;
let fpsTimer = 0;

function frame(now) {
  const rawDt = Math.min(0.25, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  controls.updateKeyboardPan(rawDt);

  const halfW = (renderer.viewW * 0.5) / camera.zoom / TILE_SIZE + 6;
  const halfH = (renderer.viewH * 0.5) / camera.zoom / TILE_SIZE + 6;
  const camTx = camera.x / TILE_SIZE;
  const camTy = camera.y / TILE_SIZE;
  sim.viewportBounds = {
    minX: camTx - halfW,
    maxX: camTx + halfW,
    minY: camTy - halfH,
    maxY: camTy + halfH,
  };

  if (sim.speed > 0) {
    accumulator += rawDt * sim.speed;
    let steps = 0;
    while (accumulator >= SIM_DT && steps < 10) {
      sim.step(SIM_DT);
      accumulator -= SIM_DT;
      steps++;
    }
    if (steps === 10) accumulator = 0;
  }

  selection.syncWithSim(sim);
  sim.powerSystem.tickVisuals(rawDt);
  if (selection.followEntityId != null) {
    const followed = sim.entityById.get(selection.followEntityId);
    if (followed) {
      camera.followTarget(followed.x, followed.y, rawDt);
    }
  }

  renderer.render(sim, selection);

  frameCount++;
  fpsTimer += rawDt;
  if (fpsTimer >= 0.5) {
    fps = frameCount / fpsTimer;
    frameCount = 0;
    fpsTimer = 0;
  }

  hudTimer += rawDt;
  if (hudTimer >= 0.25) {
    controls.updateHud(fps);
    inspector.render();
    civPanel.render();
    ecoPanel.render();
    historyPanel.render();
    progressPanel.render();
    hudTimer = 0;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

/**
 * Automated self-test verifying map generation, brush edits, SpatialGrid, and 300 sim ticks.
 */
window.runGenesisSelfTest = function runGenesisSelfTest() {
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`SelfTest Failed: ${msg}`);
  };

  const testMap = new WorldMap(128, 128, 1337);
  const terrainSeen = new Set();
  for (let i = 0; i < testMap.tiles.length; i++) {
    terrainSeen.add(testMap.tiles[i]);
  }
  assert(terrainSeen.has(TERRAIN.DEEP_WATER), 'Missing deep water');
  assert(terrainSeen.has(TERRAIN.GRASS), 'Missing grass');
  assert(terrainSeen.has(TERRAIN.FOREST), 'Missing forest');
  assert(!terrainSeen.has(TERRAIN.MOUNTAIN), 'New world should not generate mountains');
  assert(testMap.getMineralStats().totalTiles === 0, 'New world should not generate minerals by default');

  const emptySim = new SimulationEngine(testMap, 1337);
  emptySim.reset(1337);
  assert(emptySim.entities.length === 0 && emptySim.counts.human === 0 && emptySim.totalAnimals === 0, 'Reset world should start with zero humans and animals');

  testMap.dirtyTiles.clear();
  const targetTerrain = testMap.getTile(64, 64) === TERRAIN.SAND ? TERRAIN.FOREST : TERRAIN.SAND;
  testMap.paintBrush(64, 64, 3, targetTerrain);
  assert(testMap.getTile(64, 64) === targetTerrain, 'Brush did not paint target terrain');
  assert(testMap.dirtyTiles.size >= 1, 'Dirty tiles not tracked on brush edit');

  const testSim = new SimulationEngine(new WorldMap(128, 128, 4242, { withMinerals: true }), 4242);
  testSim.spawnInitialEcosystem();
  const initialCount = testSim.entities.length;
  assert(initialCount >= 80 && initialCount <= 145, `Unexpected initial entity count: ${initialCount}`);

  // Verify SpatialGrid against brute-force radius search
  const qx = testSim.entities[0].x;
  const qy = testSim.entities[0].y;
  const gridHits = testSim.spatialGrid.queryRadius(qx, qy, 10).map((e) => e.id).sort((a, b) => a - b);
  const bruteHits = testSim.entities
    .filter((e) => Math.hypot(e.x - qx, e.y - qy) <= 10)
    .map((e) => e.id)
    .sort((a, b) => a - b);
  assert(JSON.stringify(gridHits) === JSON.stringify(bruteHits), 'SpatialGrid mismatch with brute force');

  const statesSeen = new Set();
  const tStart = performance.now();
  for (let tick = 0; tick < 300; tick++) {
    testSim.step(SIM_DT);
    for (const e of testSim.entities) {
      assert(Number.isFinite(e.x) && Number.isFinite(e.y), 'Entity position became NaN');
      assert(e.x >= 0 && e.x <= 128 && e.y >= 0 && e.y <= 128, 'Entity out of bounds');
      statesSeen.add(e.state);
    }
  }
  const elapsedMs = performance.now() - tStart;

  assert(testSim.entities.length > 0, 'All entities died during 300-tick test');
  assert(statesSeen.size >= 2, `Expected multiple AI states, saw: ${[...statesSeen].join(',')}`);

  // Stage 3 checks: individual pick, overlap handling, zoom-out group pick, follow & death cleanup
  const testSel = new SelectionSystem();
  const sample = testSim.entities[0];
  testSel.pickAtWorld(sample.x, sample.y, 3.0, testSim);
  assert(testSel.selectedId === sample.id, 'Individual zoom pick failed');

  // Spawn an overlapping neighbor at the exact same location
  const overlap = testSim.spawnEntityAt(SPECIES.HUMAN, sample.x, sample.y);
  assert(overlap !== null, 'Failed to spawn overlapping entity for test');
  testSim._rebuildSpatialGrid();
  testSel.pickAtWorld(sample.x, sample.y, 3.0, testSim);
  assert(testSel.selectedId != null && testSel.nearbyIds.length >= 2, 'Overlap candidate list missing');

  // Zoom-out group pick
  testSel.pickAtWorld(sample.x, sample.y, 0.8, testSim);
  assert(testSel.groupSelection !== null && testSel.groupSelection.entityIds.length >= 2, 'Zoom-out group pick failed');

  // Camera follow & death transition
  testSel.selectById(overlap.id, testSim);
  assert(testSel.toggleFollow(testSim) === true, 'Toggle follow failed');
  const testCam = new Camera(128, 128, TILE_SIZE);
  testCam.x = 0;
  testCam.y = 0;
  testCam.followTarget(overlap.x, overlap.y, 0.2);
  assert(testCam.x > 0 && testCam.y > 0, 'Camera followTarget did not move toward entity');

  overlap.alive = false;
  testSim.step(SIM_DT);
  testSel.syncWithSim(testSim);
  assert(testSel.followEntityId === null && testSel.selectedId === overlap.id, 'Follow should stop while keeping archived profile');
  assert(testSel.lastDeadSummary !== null && testSel.lastDeadSummary.id === overlap.id, 'Dead summary missing');

  // Stage 4 checks: traits, skills impact, reproduction, and archive preservation
  for (const e of testSim.entities) {
    for (const k of TRAIT_KEYS) {
      assert(e.traits[k] >= 1 && e.traits[k] <= 10, `Trait ${k} out of range`);
    }
    if (e.species === SPECIES.HUMAN) {
      for (const sk of SKILL_KEYS) {
        assert(typeof e.skills[sk] === 'number', `Missing skill ${sk} on human`);
      }
    } else {
      assert(e.skills === null, 'Non-human should not have human skills');
    }
  }

  const pA = testSim.spawnEntityAt(SPECIES.HUMAN, sample.x, sample.y);
  const pB = testSim.spawnEntityAt(SPECIES.HUMAN, sample.x, sample.y);
  pA.skills.gathering = 5;
  pB.skills.gathering = 0;
  assert(getEffectiveGatherRate(pA, 18) > getEffectiveGatherRate(pB, 18), 'Gathering skill must increase eat rate');
  pA.traits.speed = 10;
  pB.traits.speed = 1;
  assert(getEffectiveSpeed(pA, 2.8, 1) > getEffectiveSpeed(pB, 2.8, 1), 'Speed trait must increase move speed');
  pA.traits.potential = 10;
  pB.traits.potential = 1;
  pA.skills.survival = 0;
  pB.skills.survival = 0;
  gainSkillXp(pA, 'survival', 0.5);
  gainSkillXp(pB, 'survival', 0.5);
  assert(pA.skills.survival > pB.skills.survival, 'Potential trait must accelerate skill XP');

  const child = testSim.spawnOffspring(pA, pB);
  assert(child !== null && child.age === 0 && child.generation === 2, 'Offspring creation failed');
  assert(child.parentIds.includes(pA.id) && child.parentIds.includes(pB.id), 'Child parentIds missing');
  assert(pA.childrenIds.includes(child.id) && pB.childrenIds.includes(child.id), 'Parent childrenIds missing');
  assert(pA.partnerId === pB.id && pB.partnerId === pA.id, 'Partner link missing');
  assert(child.skills.gathering === 0, 'Learned skills must not transfer directly to child');

  pA.deathCause = 'tuổi già';
  pA.alive = false;
  testSim.step(SIM_DT);
  const deadRec = testSim.getEntityRecord(pA.id);
  assert(deadRec !== null && deadRec.isDead === true && deadRec.name === pA.name, 'Archived parent record missing');

  // Stage 5 checks: 3-gen family tree, aptitude inheritance, milestones, notability, dead ancestor selection
  assert(child.aptitudeSkill === 'gathering', `Expected inherited aptitude gathering, got ${child.aptitudeSkill}`);
  const spouse = testSim.spawnEntityAt(SPECIES.HUMAN, sample.x, sample.y);
  const grandchild = testSim.spawnOffspring(child, spouse);
  assert(grandchild !== null && grandchild.generation === 3, 'Grandchild generation 3 failed');

  pB.deathCause = 'tuổi già';
  pB.alive = false;
  testSim.step(SIM_DT);

  const tree = testSim.familySystem.buildFamilyTree(grandchild.id, testSim);
  assert(tree !== null && tree.parents.length === 2, 'Family tree missing parents');
  assert(tree.grandparents.length === 2 && tree.grandparents.every((g) => g.isDead === true), 'Family tree missing archived grandparents');

  // Skill Lv.3 milestone & wolf kill notability
  child.skills.combat = 2.95;
  const lvRes = gainSkillXp(child, 'combat', 0.5);
  assert(lvRes && lvRes.leveledUp && lvRes.newLevel === 3, 'Skill milestone Lv.3 did not trigger');
  testSim.familySystem.recordSkillMilestone(child, 'combat', 3, testSim.year, testSim.day);
  testSim.familySystem.recordKill(child, { species: SPECIES.PREDATOR, name: 'Sói #99' }, testSim.year, testSim.day);
  assert(child.notableTitle === 'Chiến binh dũng cảm', `Expected notable title, got ${child.notableTitle}`);
  assert(child.history.length >= 2, 'Personal history events missing');
  const childLineage = testSim.familySystem.getLineage(child.lineageId);
  assert(childLineage && childLineage.events.length >= 2, 'Lineage events missing');

  assert(testSel.selectById(pA.id, testSim) === true && testSel.selectedId === pA.id, 'Cannot select archived ancestor');

  // Stage 6 checks: civilization founding, jobs, expansion, diplomacy & trade
  const activeCivs = testSim.civManager.getActiveCivs();
  assert(activeCivs.length >= 2, `Expected >= 2 civilizations, got ${activeCivs.length}`);
  const civ0 = activeCivs[0];
  const civ1 = activeCivs[1];
  assert(civ0.buildings.length >= 1 && civ0.buildings[0].type === 'hall', 'Missing hall building');
  const member0 = testSim.entityById.get(civ0.memberIds[0]);
  assert(member0 && member0.civId === civ0.id && member0.job != null, 'Member missing civId or job');

  const expCiv = activeCivs.find((c) => c.buildings.filter((b) => b.built === false).length === 0) || civ0;
  for (const openBld of expCiv.buildings.filter((b) => b.built === false)) {
    openBld.built = true;
    openBld.progress = openBld.workRequired || 85;
  }
  const prevBuildings = expCiv.buildings.length;
  expCiv.resources.wood = 40;
  expCiv.resources.stone = 20;
  expCiv.buildCooldown = 0;
  testSim.civManager.tryExpandSettlement(expCiv, testSim);
  assert(expCiv.buildings.length > prevBuildings, 'Settlement did not expand when resources available');

  testSim.civManager._adjustRelation(civ0, civ1, 40);
  civ0.resources.food = 60;
  civ1.resources.food = 10;
  testSim.civManager.updateDiplomacy(testSim);
  assert(civ0.stats.tradesCompleted >= 1 && civ1.stats.tradesCompleted >= 1, 'Friendly trade did not execute');

  // Stage 7 checks: EventHistory, collective memories, traditions affecting behavior, and legends
  assert(testSim.eventHistory.events.length >= 3, 'Expected world & civ events in EventHistory');

  // Famine memory -> stockpile_food tradition -> shifts labor to food production
  testSim.civManager.addMemory(civ0, 'famine', testSim, 'Thử nghiệm nạn đói');
  assert(testSim.civManager.hasTradition(civ0, 'stockpile_food'), 'Missing stockpile_food tradition');
  civ0.resources.food = 15;
  testSim.civManager.assignJobs(civ0, testSim);
  const foodWorkers = (civ0.jobCounts.farmer || 0) + (civ0.jobCounts.forager || 0);
  assert(foodWorkers > (civ0.jobCounts.miner || 0), 'stockpile_food should prioritize food production when low');

  // Attack memory -> vigilant_defense tradition -> raises peacetime guards
  testSim.civManager.addMemory(civ1, 'attack', testSim, 'Thử nghiệm bị tấn công');
  assert(testSim.civManager.hasTradition(civ1, 'vigilant_defense'), 'Missing vigilant_defense tradition');
  testSim.civManager.assignJobs(civ1, testSim);
  assert((civ1.jobCounts.guard || 0) >= 2, 'vigilant_defense should bolster guards');

  // Notable resident -> legend registry & honor_heroes tradition
  const civ0Hero = testSim.entityById.get(civ0.memberIds[0]);
  civ0Hero.wolfKills = Math.max(1, civ0Hero.wolfKills || 0);
  civ0Hero.notableTitle = null;
  testSim.familySystem.evaluateNotability(civ0Hero, testSim.year, testSim.day, testSim);
  assert(testSim.eventHistory.legends.some((l) => l.entityId === civ0Hero.id), 'Legend not registered');
  assert(civ0.legendIds.includes(civ0Hero.id), 'Civ legendIds missing hero');
  assert(testSim.civManager.hasTradition(civ0, 'honor_heroes'), 'Missing honor_heroes tradition');

  // Stage 8 checks: player powers, progression unlocks, effects, and world interactions
  const freshPowers = new PowerProgressionSystem();
  assert(freshPowers.isPowerUnlocked('rain') === true, 'Rain should start unlocked');
  assert(freshPowers.isPowerUnlocked('meteor') === false, 'Meteor should start locked');

  testSim.powerSystem.checkMilestones(testSim);
  assert(testSim.powerSystem.isPowerUnlocked('bless'), 'Bless should unlock after civ founding');
  assert(testSim.powerSystem.isPowerUnlocked('inspire'), 'Inspire should unlock after tradition/legend');

  const grassTx = Math.floor(civ0.centerX);
  const grassTy = Math.floor(civ0.centerY);
  testSim.worldMap.setTile(grassTx, grassTy, TERRAIN.GRASS);
  testSim.worldMap.consumeFood(grassTx, grassTy, 999);
  const rainRes = testSim.powerSystem.castPower('rain', grassTx + 0.5, grassTy + 0.5, testSim);
  assert(rainRes.ok && testSim.worldMap.getFood(grassTx, grassTy) > 10, 'Rain did not restore food');
  assert(testSim.powerSystem.activeEffects.length >= 1, 'Power visual effect missing');

  civ0Hero.hp = 30;
  const blessRes = testSim.powerSystem.castPower('bless', civ0Hero.x, civ0Hero.y, testSim);
  assert(blessRes.ok && civ0Hero.blessed === true && civ0Hero.hp === civ0Hero.maxHp, 'Bless failed');

  testSim.powerSystem.unlockedPowers.add('drought');
  testSim.powerSystem.unlockedPowers.add('meteor');
  const droughtRes = testSim.powerSystem.castPower('drought', grassTx + 0.5, grassTy + 0.5, testSim);
  assert(droughtRes.ok && testSim.worldMap.getFood(grassTx, grassTy) === 0, 'Drought did not dry food');

  const meteorRes = testSim.powerSystem.castPower('meteor', 64.5, 64.5, testSim);
  assert(meteorRes.ok && testSim.worldMap.getTile(64, 64) === TERRAIN.SAND, 'Meteor did not scorch crater to sand');

  // Stage 9 checks: Save/Load round-trip, validation, and 200/500/1000 NPC benchmark
  const saveCam = new Camera(128, 128, TILE_SIZE);
  saveCam.x = 412;
  saveCam.y = 518;
  saveCam.zoom = 2.4;
  const snapshot = serializeWorld({ worldMap: testSim.worldMap, sim: testSim, camera: saveCam });

  const loadMap = new WorldMap(128, 128, 1);
  const loadSim = new SimulationEngine(loadMap, 1);
  const loadCam = new Camera(128, 128, TILE_SIZE);
  deserializeWorld(snapshot, { worldMap: loadMap, sim: loadSim, camera: loadCam });

  assert(loadSim.year === testSim.year && loadSim.day === testSim.day, 'Loaded clock mismatch');
  assert(loadSim.entities.length === testSim.entities.length, 'Loaded entities count mismatch');
  assert(loadSim.archivedEntities.size === testSim.archivedEntities.size, 'Loaded archive mismatch');
  assert(loadSim.civManager.getActiveCivs().length === testSim.civManager.getActiveCivs().length, 'Loaded civ count mismatch');
  assert(loadSim.familySystem.lineages.size === testSim.familySystem.lineages.size, 'Loaded lineages mismatch');
  assert(loadSim.eventHistory.events.length === testSim.eventHistory.events.length, 'Loaded events mismatch');
  assert(loadSim.powerSystem.unlockedPowers.size === testSim.powerSystem.unlockedPowers.size, 'Loaded powers mismatch');
  assert(loadMap.getTile(64, 64) === TERRAIN.SAND, 'Loaded terrain mismatch');
  assert(Math.abs(loadCam.zoom - 2.4) < 0.001, 'Loaded camera zoom mismatch');

  let rejectedBadSave = false;
  try {
    deserializeWorld({ version: 999 }, { worldMap: loadMap, sim: loadSim, camera: loadCam });
  } catch {
    rejectedBadSave = true;
  }
  assert(rejectedBadSave, 'Invalid save payload should throw');

  const benchmark = runGenesisBenchmark();
  assert(benchmark.length === 3 && benchmark[2].entities >= 1000, 'Benchmark did not reach 1000 NPC');
  assert(benchmark[2].avgTickMs < 20, `1000 NPC tick too slow: ${benchmark[2].avgTickMs} ms`);

  // Eco checks: 12-species registry, pregnancy/litter, domestication, migration
  assert(Object.keys(SPECIES_REGISTRY).length === 12, 'Expected 12 species in registry');
  assert((testSim.counts[SPECIES.FISH] || 0) >= 1 && (testSim.counts[SPECIES.BIRD] || 0) >= 1, 'Missing aquatic/aerial species');

  const pregMap = new WorldMap(24, 24, 4242);
  pregMap.tiles.fill(TERRAIN.GRASS);
  pregMap.food.fill(40);
  const pregSim = new SimulationEngine(pregMap, 4242);
  const rabF = pregSim.spawnEntityAt(SPECIES.RABBIT, 12.5, 12.5);
  const rabM = pregSim.spawnEntityAt(SPECIES.RABBIT, 12.5, 12.5);
  rabF.gender = 'F';
  rabM.gender = 'M';
  assert(pregSim.startPregnancy(rabF, rabM) === true, 'Animal pregnancy failed');
  const pregTicks = Math.ceil(SPECIES_REGISTRY[SPECIES.RABBIT].gestationTime / SIM_DT) + 2;
  for (let t = 0; t < pregTicks; t++) pregSim.step(SIM_DT);
  assert(rabF.childrenIds.length >= 2, `Expected rabbit litter >= 2, got ${rabF.childrenIds.length}`);

  const cow = testSim.spawnEntityAt(SPECIES.COW, civ0.centerX, civ0.centerY);
  for (let t = 0; t < 6; t++) testSim.step(SIM_DT);
  assert(cow.domesticatedCivId === civ0.id, 'Livestock domestication failed');

  // Migration check on food-depleted area
  const migMap = new WorldMap(64, 64, 777);
  for (let i = 0; i < migMap.tiles.length; i++) {
    migMap.tiles[i] = TERRAIN.GRASS;
    migMap.food[i] = i > 32 * 64 ? 40 : 0;
  }
  const migSim = new SimulationEngine(migMap, 777);
  const migDeer = migSim.spawnEntityAt(SPECIES.DEER, 12.5, 12.5);
  migDeer.hunger = 65;
  migDeer.state = 'idle';
  migSim.step(SIM_DT);
  assert(migDeer.state === 'migrate', `Expected deer to migrate when local food empty, got ${migDeer.state}`);

  // Mineral checks: all 6 ores generated, brush, finite mining, skill scaling, live miner deposit, meteor, save/load
  const mStats = testSim.worldMap.getMineralStats();
  for (const def of MINERAL_LIST) {
    assert(mStats.byId[def.id].tiles > 0 && mStats.byId[def.id].amount > 0, `Missing mineral ${def.key}`);
  }
  assert(testSim.worldMap.getMineral(64, 64) !== null, 'Meteor crater did not create rare mineral');
  assert(loadMap.getMineral(64, 64)?.id === testSim.worldMap.getMineral(64, 64)?.id, 'Loaded mineral mismatch');

  testMap.setTile(10, 10, TERRAIN.GRASS);
  testMap.dirtyTiles.clear();
  testMap.paintMineralBrush(10, 10, 1, MINERAL.GOLD);
  assert(testMap.getMineral(10, 10)?.id === MINERAL.GOLD && testMap.dirtyTiles.size >= 1, 'Mineral brush paint failed');
  const goldBefore = testMap.getMineral(10, 10).amount;
  const partMine = testMap.mineMineral(10, 10, 5);
  assert(partMine && partMine.taken === 5 && partMine.remaining === goldBefore - 5 && !partMine.depleted, 'Partial mining failed');
  const fullMine = testMap.mineMineral(10, 10, 999);
  assert(fullMine && fullMine.depleted && testMap.getMineral(10, 10) === null, 'Depleted mineral should clear tile');

  const mLow = testSim.spawnEntityAt(SPECIES.HUMAN, grassTx + 0.5, grassTy + 0.5);
  const mHigh = testSim.spawnEntityAt(SPECIES.HUMAN, grassTx + 0.5, grassTy + 0.5);
  mLow.skills.mining = 0;
  mHigh.skills.mining = 5;
  assert(getEffectiveMiningAmount(mHigh, getMineralInfo(MINERAL.IRON)) > getEffectiveMiningAmount(mLow, getMineralInfo(MINERAL.IRON)), 'Mining skill must boost yield');

  const mineMap = new WorldMap(32, 32, 888);
  for (let i = 0; i < mineMap.tiles.length; i++) {
    mineMap.tiles[i] = TERRAIN.GRASS;
    mineMap.food[i] = 40;
    mineMap.mineralType[i] = MINERAL.NONE;
    mineMap.mineralAmount[i] = 0;
  }
  mineMap.setMineral(17, 16, MINERAL.IRON, 60);
  const mineSim = new SimulationEngine(mineMap, 888);
  const mCiv = {
    id: 1,
    name: 'Test Mỏ',
    color: '#e67e51',
    foundedYear: 1,
    foundedDay: 1,
    centerX: 16.5,
    centerY: 16.5,
    radius: 9,
    focus: 'industry',
    tier: 'Trại',
    resources: { food: 40, wood: 20, stone: 12, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', tx: 16, ty: 16 }],
    memberIds: [],
    jobCounts: {},
    relations: {},
    stats: { tradesCompleted: 0, skirmishes: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  mineSim.civManager.civs.set(1, mCiv);
  const minerNpc = mineSim.spawnEntityAt(SPECIES.HUMAN, 16.5, 16.5);
  minerNpc.age = 20;
  minerNpc.hunger = 5;
  minerNpc.energy = 95;
  minerNpc.civId = 1;
  minerNpc.job = 'miner';
  for (let t = 0; t < 180; t++) {
    mineSim.step(SIM_DT);
    if ((mineMap.getMineral(17, 16)?.amount || 0) < 60 && mCiv.resources.iron > 0) break;
  }
  assert((mineMap.getMineral(17, 16)?.amount || 0) < 60 && mCiv.resources.iron > 0, 'Live miner did not extract and deposit iron');

  // Skill & Craft checks: 9 skills, quality crafting, tool equip impact, live construction site, trade XP, save/load
  assert(SKILL_KEYS.length === 9, `Expected 9 skills, got ${SKILL_KEYS.length}`);
  const cCiv = {
    resources: { wood: 20, stone: 10, coal: 5, copper: 0, iron: 20, gold: 0, crystal: 0 },
    toolStock: [],
    stats: { toolsCrafted: 0 },
  };
  const crafterLow = { name: 'Thợ A', skills: { crafting: 0 } };
  const crafterHigh = { name: 'Thợ B', skills: { crafting: 6 } };
  const toolLow = craftBestTool(crafterLow, cCiv, false);
  const toolHigh = craftBestTool(crafterHigh, cCiv, true);
  assert(toolLow && toolHigh && toolHigh.power > toolLow.power, 'Crafting skill/workshop must raise tool quality/power');
  assert(cCiv.stats.toolsCrafted === 2, 'toolsCrafted counter mismatch');

  const mineBeforeTool = getEffectiveMiningAmount(mHigh, getMineralInfo(MINERAL.IRON));
  const dmgBeforeTool = getEffectiveDamage(mHigh, 10, false, 1);
  assert(equipBestToolFromStock(mHigh, cCiv) === true && mHigh.tool?.power === toolHigh.power, 'equipBestToolFromStock failed');
  assert(getEffectiveMiningAmount(mHigh, getMineralInfo(MINERAL.IRON)) > mineBeforeTool, 'Equipped tool must boost mining yield');
  assert(getEffectiveDamage(mHigh, 10, false, 1) > dmgBeforeTool, 'Equipped tool must boost combat damage');
  assert(getEffectiveDamage(mHigh, 10, false, 1.15) > getEffectiveDamage(mHigh, 10, false, 1), 'Ally coordination must boost damage');

  const bLow = { traits: { strength: 5 }, skills: { building: 0 }, tool: null };
  const bHigh = { traits: { strength: 5 }, skills: { building: 5 }, tool: toolHigh };
  assert(getEffectiveBuildWork(bHigh) > getEffectiveBuildWork(bLow), 'Building skill & tool must speed construction');

  const buildMap = new WorldMap(24, 24, 99);
  for (let i = 0; i < buildMap.tiles.length; i++) {
    buildMap.tiles[i] = TERRAIN.GRASS;
    buildMap.food[i] = 40;
  }
  const buildSim = new SimulationEngine(buildMap, 99);
  const site = { id: 2, type: 'workshop', tx: 13, ty: 12, built: false, progress: 0, workRequired: 30 };
  const bCiv = {
    id: 1,
    name: 'Test Xây',
    color: '#5ca8e6',
    foundedYear: 1,
    foundedDay: 1,
    centerX: 12.5,
    centerY: 12.5,
    radius: 9,
    focus: 'industry',
    tier: 'Trại',
    resources: { food: 40, wood: 20, stone: 10, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', tx: 12, ty: 12, built: true, progress: 0, workRequired: 0 }, site],
    toolStock: [toolLow],
    memberIds: [],
    jobCounts: {},
    relations: {},
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 1 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  buildSim.civManager.civs.set(1, bCiv);
  const builderNpc = buildSim.spawnEntityAt(SPECIES.HUMAN, 12.5, 12.5);
  builderNpc.age = 20;
  builderNpc.hunger = 5;
  builderNpc.energy = 95;
  builderNpc.civId = 1;
  builderNpc.job = 'builder';
  builderNpc.buildTargetId = 2;
  for (let t = 0; t < 140; t++) {
    buildSim.step(SIM_DT);
    if (site.built) break;
  }
  assert(site.built === true && builderNpc.skills.building > 0, 'Builder NPC did not complete construction site');

  // Trading skill multiplier + XP + Save/Load round-trip of unfinished site & equipped tool
  const tLow = { skills: { trading: 0 }, traits: { intellect: 5 } };
  const tHigh = { skills: { trading: 5 }, traits: { intellect: 7 } };
  assert(getEffectiveTradeMultiplier(tHigh) > getEffectiveTradeMultiplier(tLow), 'Trading skill must raise trade multiplier');
  const prevTradeSkill = minerNpc.skills.trading;
  const partnerCiv = {
    id: 2,
    name: 'Bạn Buôn',
    color: '#d9b44a',
    centerX: 20.5,
    centerY: 20.5,
    radius: 9,
    focus: 'trade',
    resources: { food: 65, wood: 20, stone: 10, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [],
    memberIds: [],
    jobCounts: {},
    relations: {},
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  mineSim.civManager.civs.set(2, partnerCiv);
  mCiv.resources.food = 10;
  assert(mineSim.civManager._tryTradePair(mCiv, partnerCiv, mineSim) === true, 'Trade pair failed');
  assert(minerNpc.skills.trading > prevTradeSkill, 'Trade did not award trading XP');

  bCiv.buildings.push({ id: 3, type: 'house', tx: 14, ty: 12, built: false, progress: 12, workRequired: 45 });
  const craftCam = new Camera(24, 24, TILE_SIZE);
  const craftSnap = serializeWorld({ worldMap: buildMap, sim: buildSim, camera: craftCam });
  const craftLoadMap = new WorldMap(24, 24, 1);
  const craftLoadSim = new SimulationEngine(craftLoadMap, 1);
  deserializeWorld(craftSnap, { worldMap: craftLoadMap, sim: craftLoadSim, camera: new Camera(24, 24, TILE_SIZE) });
  const loadedBuilder = craftLoadSim.entityById.get(builderNpc.id);
  const loadedBCiv = craftLoadSim.civManager.getCiv(1);
  const loadedSite = loadedBCiv.buildings.find((b) => b.id === 3);
  assert(loadedBuilder?.tool?.power === toolLow.power, 'Loaded entity tool mismatch');
  assert(loadedSite && loadedSite.built === false && loadedSite.progress === 12, 'Loaded unfinished site mismatch');

  // Economy checks: exact 10 jobs, smart forager (wood + food), physical merchant caravan round-trip, hostile abort, save migration
  const expectedJobs = ['farmer', 'hunter', 'forager', 'fisher', 'miner', 'crafter', 'builder', 'merchant', 'healer', 'guard'];
  assert(Object.keys(JOBS).length === 10 && expectedJobs.every((k) => Boolean(JOBS[k])), 'Expected exact 10 jobs');

  const fMap = new WorldMap(24, 24, 333);
  for (let i = 0; i < fMap.tiles.length; i++) {
    fMap.tiles[i] = TERRAIN.GRASS;
    fMap.food[i] = 40;
  }
  fMap.setTile(13, 12, TERRAIN.FOREST);
  const fSim = new SimulationEngine(fMap, 333);
  fSim.civManager._updateTimer = -999;
  fSim.civManager.civs.set(1, {
    id: 1,
    name: 'Test Thu Thập',
    color: '#52c49b',
    centerX: 12.5,
    centerY: 12.5,
    radius: 9,
    focus: 'agriculture',
    resources: { food: 40, wood: 4, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', tx: 12, ty: 12, built: true, progress: 0, workRequired: 0 }],
    toolStock: [],
    memberIds: [],
    jobCounts: {},
    relations: {},
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  });
  const fNpc = fSim.spawnEntityAt(SPECIES.HUMAN, 12.5, 12.5);
  fNpc.age = 20;
  fNpc.hunger = 5;
  fNpc.energy = 95;
  fNpc.civId = 1;
  fNpc.job = 'forager';
  fSim.step(SIM_DT);
  assert(fNpc.workResource === 'wood', `Forager should gather wood when food healthy & wood low, got ${fNpc.workResource}`);
  fNpc.state = 'idle';
  fSim.civManager.getCiv(1).resources.food = 10;
  fSim.step(SIM_DT);
  assert(fNpc.workResource === 'food', `Forager should gather food when food low, got ${fNpc.workResource}`);

  const cMap = new WorldMap(32, 32, 555);
  for (let i = 0; i < cMap.tiles.length; i++) {
    cMap.tiles[i] = TERRAIN.GRASS;
    cMap.food[i] = 40;
  }
  const cSim = new SimulationEngine(cMap, 555);
  cSim.civManager._updateTimer = -999;
  const tCivA = {
    id: 1,
    name: 'Làng Tây',
    color: '#e67e51',
    centerX: 10.5,
    centerY: 16.5,
    radius: 9,
    focus: 'trade',
    resources: { food: 32, wood: 14, stone: 4, coal: 0, copper: 0, iron: 22, gold: 0, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', tx: 10, ty: 16, built: true, progress: 0, workRequired: 0 }],
    toolStock: [],
    memberIds: [],
    jobCounts: {},
    relations: { 2: { status: 'friendly', score: 30 } },
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  const tCivB = {
    id: 2,
    name: 'Làng Đông',
    color: '#5ca8e6',
    centerX: 18.5,
    centerY: 16.5,
    radius: 9,
    focus: 'agriculture',
    resources: { food: 65, wood: 14, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 2, type: 'hall', tx: 18, ty: 16, built: true, progress: 0, workRequired: 0 }],
    toolStock: [],
    memberIds: [],
    jobCounts: {},
    relations: { 1: { status: 'friendly', score: 30 } },
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  cSim.civManager.civs.set(1, tCivA);
  cSim.civManager.civs.set(2, tCivB);
  const trader = cSim.spawnEntityAt(SPECIES.HUMAN, 10.5, 16.5);
  trader.age = 20;
  trader.hunger = 5;
  trader.energy = 95;
  trader.civId = 1;
  trader.job = 'merchant';
  let sawOutbound = false;
  let sawDelivered = false;
  for (let t = 0; t < 240; t++) {
    cSim.step(SIM_DT);
    if (trader.tradeMission?.phase === 'outbound' && trader.state === 'trade') sawOutbound = true;
    if (tCivB.resources.iron > 0 && tCivA.stats.tradesCompleted >= 1) sawDelivered = true;
    if (sawDelivered && trader.tradeMission === null) break;
  }
  assert(sawOutbound && sawDelivered && trader.tradeMission === null, 'Physical merchant round-trip did not complete');
  assert(tCivA.resources.food > 32 && trader.skills.trading > 0, 'Merchant return deposit or trading XP missing');

  trader.x = 14.5;
  trader.y = 16.5;
  trader.tradeMission = { targetCivId: 2, phase: 'outbound', sendType: 'wood', sendAmount: 4, returnType: null, returnAmount: 0, timer: 20 };
  trader.carryType = 'wood';
  trader.carryAmount = 4;
  tCivA.relations[2] = { status: 'hostile', score: -40 };
  tCivB.relations[1] = { status: 'hostile', score: -40 };
  cSim.step(SIM_DT);
  assert(trader.tradeMission?.phase === 'inbound', 'Hostile relation should force merchant to turn back');

  // Verify tradeMission persistence & legacy woodcutter job migration
  const legacyTrader = cSim.spawnEntityAt(SPECIES.HUMAN, 12.5, 16.5);
  legacyTrader.job = 'woodcutter';
  const cSnap = serializeWorld({ worldMap: cMap, sim: cSim, camera: new Camera(32, 32, TILE_SIZE) });
  const cLoadMap = new WorldMap(32, 32, 1);
  const cLoadSim = new SimulationEngine(cLoadMap, 1);
  deserializeWorld(cSnap, { worldMap: cLoadMap, sim: cLoadSim, camera: new Camera(32, 32, TILE_SIZE) });
  assert(cLoadSim.entityById.get(trader.id)?.tradeMission?.phase === 'inbound', 'Loaded tradeMission mismatch');
  assert(cLoadSim.entityById.get(legacyTrader.id)?.job === 'forager', 'Legacy woodcutter job did not migrate to forager');

  // Diplomacy checks: 7 levels, war campaigns & allied intervention, guard march & raid, peace treaty, save migration
  assert(Object.keys(RELATION_LABELS).length === 7, 'Expected 7 relation levels');
  assert(
    scoreToRelationStatus(65) === 'allied'
    && scoreToRelationStatus(40) === 'trade'
    && scoreToRelationStatus(20) === 'friendly'
    && scoreToRelationStatus(0) === 'peace'
    && scoreToRelationStatus(-20) === 'tense'
    && scoreToRelationStatus(-40) === 'rivalry'
    && scoreToRelationStatus(-60) === 'war',
    'scoreToRelationStatus band mismatch',
  );

  const wMap = new WorldMap(32, 32, 666);
  for (let i = 0; i < wMap.tiles.length; i++) {
    wMap.tiles[i] = TERRAIN.GRASS;
    wMap.food[i] = 40;
  }
  const wSim = new SimulationEngine(wMap, 666);
  wSim.civManager._updateTimer = -999;
  const enemyHouse = { id: 3, type: 'house', tx: 22, ty: 17, built: true, progress: 0, workRequired: 45 };
  const wCivA = {
    id: 1,
    name: 'Quốc gia A',
    color: '#e67e51',
    centerX: 8.5,
    centerY: 16.5,
    radius: 9,
    focus: 'military',
    resources: { food: 40, wood: 20, stone: 12, coal: 0, copper: 0, iron: 4, gold: 4, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', tx: 8, ty: 16, built: true, progress: 0, workRequired: 0 }],
    toolStock: [],
    campaign: null,
    rebuildingTimer: 0,
    memberIds: [],
    jobCounts: {},
    relations: { 2: { status: 'war', score: -70, warCycles: 0, truceTimer: 0 }, 3: { status: 'allied', score: 70, warCycles: 0, truceTimer: 0 } },
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  const wCivB = {
    id: 2,
    name: 'Quốc gia B',
    color: '#5ca8e6',
    centerX: 22.5,
    centerY: 16.5,
    radius: 9,
    focus: 'agriculture',
    resources: { food: 40, wood: 20, stone: 12, coal: 0, copper: 0, iron: 8, gold: 8, crystal: 0 },
    buildings: [{ id: 2, type: 'hall', tx: 22, ty: 16, built: true, progress: 0, workRequired: 0 }, enemyHouse],
    toolStock: [],
    campaign: null,
    rebuildingTimer: 0,
    memberIds: [],
    jobCounts: {},
    relations: { 1: { status: 'war', score: -70, warCycles: 0, truceTimer: 0 }, 3: { status: 'peace', score: 0, warCycles: 0, truceTimer: 0 } },
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  const wCivAlly = {
    id: 3,
    name: 'Đồng minh C',
    color: '#52c49b',
    centerX: 8.5,
    centerY: 8.5,
    radius: 9,
    focus: 'trade',
    resources: { food: 40, wood: 20, stone: 12, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 4, type: 'hall', tx: 8, ty: 8, built: true, progress: 0, workRequired: 0 }],
    toolStock: [],
    campaign: null,
    rebuildingTimer: 0,
    memberIds: [],
    jobCounts: {},
    relations: { 1: { status: 'allied', score: 70, warCycles: 0, truceTimer: 0 }, 2: { status: 'peace', score: 0, warCycles: 0, truceTimer: 0 } },
    stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {},
    traditions: [],
    legendIds: [],
    _lastMemoryDay: {},
    active: true,
  };
  wSim.civManager.civs.set(1, wCivA);
  wSim.civManager.civs.set(2, wCivB);
  wSim.civManager.civs.set(3, wCivAlly);
  for (let i = 0; i < 6; i++) {
    const a = wSim.spawnEntityAt(SPECIES.HUMAN, 8.5, 16.5);
    a.age = 20; a.hunger = 5; a.energy = 95; a.civId = 1;
  }
  for (let i = 0; i < 5; i++) {
    const b = wSim.spawnEntityAt(SPECIES.HUMAN, 30.5, 28.5);
    b.age = 20; b.hunger = 5; b.energy = 95; b.civId = 2;
    const c = wSim.spawnEntityAt(SPECIES.HUMAN, 8.5, 8.5);
    c.age = 20; c.hunger = 5; c.energy = 95; c.civId = 3;
  }
  wSim.civManager._syncMembers(wSim);
  wSim.civManager.updateCampaigns(wSim);
  assert(isAtWar(wSim.civManager.getRelation(1, 2)), 'War relation check failed');
  assert(wCivA.campaign?.enemyId === 2 && wCivA.campaign?.role === 'attack', 'War campaign missing on attacker');
  assert(wCivAlly.campaign?.enemyId === 2 && wCivAlly.campaign?.allySupportFor === 1, 'Allied support campaign missing');

  const guardA = wSim.entityById.get(wCivA.memberIds[0]);
  guardA.job = 'guard';
  guardA.x = 10.5;
  guardA.y = 16.5;
  for (let t = 0; t < 3; t++) wSim.step(SIM_DT);
  assert(guardA.state === 'march' && guardA.x > 10.5, `Guard did not march toward war front (state=${guardA.state})`);

  guardA.x = 22.5;
  guardA.y = 17.5;
  guardA.attackCooldown = 0;
  wSim.step(SIM_DT);
  assert(enemyHouse.built === false, 'Attacking guard did not raid enemy structure');

  wSim.civManager.resolveWarPeace(wCivA, wCivB, wSim);
  assert(wCivA.radius === 11 && wCivB.radius === 7, 'Peace treaty did not shift territory radii');
  assert(wCivB.rebuildingTimer > 0 && wCivA.campaign === null, 'Reconstruction timer or campaign reset missing');
  assert(wSim.civManager.getRelation(1, 2).status === 'tense' && wSim.civManager.getRelation(1, 2).truceTimer > 0, 'Peace truce reset failed');

  wCivA.relations[99] = { status: 'neutral', score: 0 };
  wCivA.relations[98] = { status: 'hostile', score: -55 };
  const wSnap = serializeWorld({ worldMap: wMap, sim: wSim, camera: new Camera(32, 32, TILE_SIZE) });
  const wLoadMap = new WorldMap(32, 32, 1);
  const wLoadSim = new SimulationEngine(wLoadMap, 1);
  deserializeWorld(wSnap, { worldMap: wLoadMap, sim: wLoadSim, camera: new Camera(32, 32, TILE_SIZE) });
  const loadedWA = wLoadSim.civManager.getCiv(1);
  assert(loadedWA.relations[99].status === 'peace' && loadedWA.relations[98].status === 'war', 'Legacy relation status migration failed');
  assert(loadedWA.rebuildingTimer > 0 && loadedWA.relations[2].status === 'tense', 'Loaded diplomacy state mismatch');

  // Memory checks: 9 MEMORY_DEFS, prospect_trade, fortify_rebuild, guild_mastery, conservation, hygiene_medicine, lineage XP, save/load
  assert(Object.keys(MEMORY_DEFS).length === 9, `Expected 9 MEMORY_DEFS, got ${Object.keys(MEMORY_DEFS).length}`);
  assert(wSim.civManager.hasTradition(wCivB, 'fortify_rebuild'), 'Peace war loss did not grant fortify_rebuild');
  assert((loadedWA.relations[2].warsFought || 0) >= 1 && wLoadSim.civManager.hasTradition(wLoadSim.civManager.getCiv(2), 'fortify_rebuild'), 'Save/Load did not preserve warsFought or fortify_rebuild');
  assert(getEffectiveBuildWork(bHigh, wCivB) > getEffectiveBuildWork(bHigh, null), 'fortify_rebuild must speed build work');

  const noProspectYield = getEffectiveMiningAmount(mHigh, getMineralInfo(MINERAL.STONE), wCivA);
  wSim.civManager.addMemory(wCivA, 'mine_depleted', wSim, 'Thử nghiệm cạn mỏ');
  assert(wSim.civManager.hasTradition(wCivA, 'prospect_trade'), 'mine_depleted did not grant prospect_trade');
  assert(getEffectiveMiningAmount(mHigh, getMineralInfo(MINERAL.STONE), wCivA) > noProspectYield, 'prospect_trade must boost mining yield');
  wSim.civManager.assignJobs(wCivA, wSim);
  assert((wCivA.jobCounts.merchant || 0) >= 2, `prospect_trade should boost merchantTarget, got ${wCivA.jobCounts.merchant}`);

  const plainCraftCiv = {
    resources: { wood: 20, iron: 20, coal: 0, stone: 0, copper: 0, gold: 0, crystal: 0 },
    toolStock: [],
    traditions: [],
    stats: { toolsCrafted: 0 },
  };
  const guildCraftCiv = {
    resources: { wood: 20, iron: 20, coal: 0, stone: 0, copper: 0, gold: 0, crystal: 0 },
    toolStock: [],
    traditions: [{ id: 'guild_mastery' }],
    stats: { toolsCrafted: 0 },
  };
  const tPlain = craftBestTool({ name: 'Thợ 1', skills: { crafting: 3 } }, plainCraftCiv, true);
  const tGuild = craftBestTool({ name: 'Thợ 2', skills: { crafting: 3 } }, guildCraftCiv, true);
  assert(tGuild && tPlain && tGuild.power > tPlain.power, 'guild_mastery must raise crafted tool power');

  wSim.civManager.addMemory(wCivA, 'eco_decline', wSim, 'Thử nghiệm suy giảm muông thú');
  assert(wSim.civManager.hasTradition(wCivA, 'conservation'), 'eco_decline did not grant conservation');
  wSim.civManager.assignJobs(wCivA, wSim);
  assert((wCivA.jobCounts.hunter || 0) === 0, 'conservation should halt peacetime hunting');

  const noLinNpc = testSim.spawnEntityAt(SPECIES.HUMAN, grassTx + 0.5, grassTy + 0.5);
  const notableLinNpc = testSim.spawnEntityAt(SPECIES.HUMAN, grassTx + 0.5, grassTy + 0.5);
  noLinNpc.lineageId = null;
  noLinNpc.civId = null;
  noLinNpc.traits = { ...grandchild.traits, potential: 5, intellect: 5 };
  notableLinNpc.lineageId = child.lineageId;
  notableLinNpc.civId = null;
  notableLinNpc.traits = { ...grandchild.traits, potential: 5, intellect: 5 };
  noLinNpc.skills.crafting = 0;
  notableLinNpc.skills.crafting = 0;
  assert(notableLinNpc.skills.crafting === 0, 'Starting skills must remain 0');
  awardSkill(noLinNpc, testSim, 'crafting', 0.5);
  awardSkill(notableLinNpc, testSim, 'crafting', 0.5);
  assert(notableLinNpc.skills.crafting > noLinNpc.skills.crafting, 'Notable lineage heritage must accelerate skill XP');

  // v3 Save/Load migration & Long-run balance checks
  assert(SAVE_VERSION === 3 && snapshot.version === 3, 'Expected Save schema v3');
  let rejectedBadMigrate = false;
  try {
    migrateSaveData({ version: 999 });
  } catch {
    rejectedBadMigrate = true;
  }
  assert(rejectedBadMigrate, 'migrateSaveData should reject unsupported version');

  const v1Save = JSON.parse(JSON.stringify(snapshot));
  v1Save.version = 1;
  delete v1Save.world.mineralTypeB64;
  delete v1Save.world.mineralAmountB64;
  const v1Human = v1Save.sim.entities.find((e) => e.alive && e.species === SPECIES.HUMAN);
  const v1Deer = v1Save.sim.entities.find((e) => e.alive && e.species === SPECIES.DEER);
  const v1Wolf = v1Save.sim.entities.find((e) => e.alive && e.species === SPECIES.WOLF);
  assert(v1Human && v1Deer && v1Wolf, 'Missing entities for v1 migration check');
  v1Human.job = 'woodcutter';
  delete v1Human.skills.building;
  delete v1Human.skills.trading;
  v1Deer.species = 'herbivore';
  v1Wolf.species = 'predator';
  v1Save.sim.archivedEntities.push([99999, { id: 99999, species: 'herbivore', name: 'Cũ', isDead: true }]);
  const v1Civ = v1Save.civs.civs[0][1];
  v1Civ.resources = { food: 25, wood: 12, stone: 4 };
  delete v1Civ.buildings[0].built;
  v1Civ.relations[99] = { status: 'neutral', score: 0 };
  v1Civ.relations[98] = { status: 'hostile', score: -60 };

  const v1MigMap = new WorldMap(128, 128, 1);
  const migLoadSim = new SimulationEngine(v1MigMap, 1);
  const migRes = deserializeWorld(v1Save, { worldMap: v1MigMap, sim: migLoadSim, camera: new Camera(128, 128, TILE_SIZE) });
  assert(migRes.version === 1 && migRes.migrated === true, 'v1 migration flag mismatch');
  assert(migLoadSim.entityById.get(v1Human.id)?.job === 'forager', 'v1 woodcutter job not migrated');
  assert(typeof migLoadSim.entityById.get(v1Human.id)?.skills.building === 'number' && typeof migLoadSim.entityById.get(v1Human.id)?.skills.trading === 'number', 'v1 skills not backfilled');
  assert(migLoadSim.entityById.get(v1Deer.id)?.species === SPECIES.DEER && migLoadSim.entityById.get(v1Wolf.id)?.species === SPECIES.WOLF, 'v1 species not migrated');
  assert(migLoadSim.archivedEntities.get(99999)?.species === SPECIES.DEER, 'v1 archived species not migrated');
  const migCiv = migLoadSim.civManager.getCiv(v1Civ.id);
  assert(Number.isFinite(migCiv.resources.crystal) && migCiv.buildings[0].built === true, 'v1 civ fields not backfilled');
  assert(migCiv.relations[99].status === 'peace' && migCiv.relations[98].status === 'war', 'v1 relations not migrated');
  assert(MINERAL_LIST.every((m) => v1MigMap.getMineralStats().byId[m.id].tiles > 0), 'v1 world did not regenerate minerals');

  // v2 -> v3 migration check
  const v2Save = JSON.parse(JSON.stringify(snapshot));
  v2Save.version = 2;
  delete v2Save.world.bridgesB64;
  delete v2Save.sim.season;
  delete v2Save.sim.weather;
  const v2MigMap = new WorldMap(128, 128, 1);
  const v2MigSim = new SimulationEngine(v2MigMap, 1);
  const v2MigRes = deserializeWorld(v2Save, { worldMap: v2MigMap, sim: v2MigSim, camera: new Camera(128, 128, TILE_SIZE) });
  assert(v2MigRes.version === 2 && v2MigRes.migrated === true && Boolean(SEASONS[v2MigSim.season]), 'v2->v3 migration failed');

  // New Pillar Checks: 365-day calendar, Climate, Naval/Bridges, Overlays, Plague/Healer, Culture/Wonders
  assert(DAYS_PER_YEAR === 365, `Expected 365 days/year, got ${DAYS_PER_YEAR}`);
  assert(getSeasonForDay(1) === 'spring' && getSeasonForDay(120) === 'summer' && getSeasonForDay(220) === 'autumn' && getSeasonForDay(320) === 'winter', 'Season day mapping failed');
  const regMap = new WorldMap(16, 16, 10);
  regMap.setTile(8, 8, TERRAIN.GRASS);
  regMap.food[regMap.index(8, 8)] = 10;
  regMap.regrowFood(1.0, getClimateModifiers('spring', 'rain').regrowMult);
  const springFood = regMap.food[regMap.index(8, 8)];
  regMap.food[regMap.index(8, 8)] = 10;
  regMap._regrowSlice = 0;
  regMap.regrowFood(1.0, getClimateModifiers('winter', 'snow').regrowMult);
  const winterFood = regMap.food[regMap.index(8, 8)];
  assert(springFood > winterFood, 'Spring rain must regrow food faster than winter snow');

  // Naval & Bridge checks
  const nMap = new WorldMap(24, 24, 22);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      nMap.tiles[nMap.index(x, y)] = x >= 10 && x <= 13 ? TERRAIN.DEEP_WATER : TERRAIN.GRASS;
      nMap.food[nMap.index(x, y)] = x >= 10 && x <= 13 ? 0 : 40;
    }
  }
  assert(!nMap.isWalkable(10, 10), 'Deep water without bridge must not be walkable');
  assert(nMap.setBridge(10, 10, 1) === true && nMap.isWalkable(10, 10), 'Bridge should make water walkable');
  const nSim = new SimulationEngine(nMap, 22);
  const nCiv = {
    id: 1, name: 'Hải Cảng', color: '#5ca8e6', centerX: 8.5, centerY: 12.5, radius: 9, focus: 'trade',
    resources: { food: 40, wood: 30, stone: 20, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [
      { id: 1, type: 'hall', tx: 8, ty: 12, built: true, progress: 0, workRequired: 0 },
      { id: 2, type: 'dock', tx: 9, ty: 12, built: true, progress: 0, workRequired: 0 },
    ],
    toolStock: [], campaign: null, rebuildingTimer: 0, culture: null, plagueCooldown: 0, meteorWitnessed: 0,
    memberIds: [], jobCounts: {}, relations: {}, stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
  };
  nSim.civManager.civs.set(1, nCiv);
  const fisher = nSim.spawnEntityAt(SPECIES.HUMAN, 9.5, 12.5);
  fisher.age = 20; fisher.hunger = 5; fisher.energy = 95; fisher.civId = 1; fisher.job = 'fisher';
  nSim.spawnEntityAt(SPECIES.FISH, 11.5, 12.5);
  for (let t = 0; t < 60; t++) nSim.step(SIM_DT);
  assert(fisher.inBoat === true || fisher.carryAmount > 0 || nCiv.resources.food > 40, 'Fisher with dock should sail or catch fish');
  assert(nCiv.buildings.some((b) => b.type === 'bridge' || b.type === 'dock'), 'Bridge/dock missing');
  const nSnap = serializeWorld({ worldMap: nMap, sim: nSim, camera: new Camera(24, 24, TILE_SIZE) });
  const nLoadMap = new WorldMap(24, 24, 1);
  const nLoadSim = new SimulationEngine(nLoadMap, 1);
  deserializeWorld(nSnap, { worldMap: nLoadMap, sim: nLoadSim, camera: new Camera(24, 24, TILE_SIZE) });
  assert(nLoadMap.hasBridge(10, 10) === true, 'Bridge state did not survive save/load round-trip');

  // Overlay check
  renderer.setOverlayMode('mineral');
  assert(renderer.overlayMode === 'mineral', 'Overlay switch failed');
  renderer.setOverlayMode('none');
  assert(renderer.overlayMode === 'none', 'Overlay reset failed');

  // Plague & Healer check
  const pMap = new WorldMap(20, 20, 33);
  for (let i = 0; i < pMap.tiles.length; i++) { pMap.tiles[i] = TERRAIN.GRASS; pMap.food[i] = 40; }
  const pSim = new SimulationEngine(pMap, 33);
  const pCiv = {
    id: 1, name: 'Y Đường', color: '#52c49b', centerX: 10.5, centerY: 10.5, radius: 9, focus: 'research',
    resources: { food: 40, wood: 20, stone: 20, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 4 },
    buildings: [
      { id: 1, type: 'hall', tx: 10, ty: 10, built: true, progress: 0, workRequired: 0 },
      { id: 2, type: 'clinic', tx: 11, ty: 10, built: true, progress: 0, workRequired: 0 },
    ],
    toolStock: [], campaign: null, rebuildingTimer: 0, culture: null, plagueCooldown: 0, meteorWitnessed: 0,
    memberIds: [], jobCounts: {}, relations: {}, stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
  };
  pSim.civManager.civs.set(1, pCiv);
  const healer = pSim.spawnEntityAt(SPECIES.HUMAN, 10.5, 10.5);
  healer.age = 22; healer.hunger = 5; healer.energy = 95; healer.civId = 1; healer.job = 'healer';
  const sick = pSim.spawnEntityAt(SPECIES.HUMAN, 11.2, 10.5);
  sick.age = 22; sick.hunger = 5; sick.energy = 95; sick.civId = 1; sick.infected = true; sick.diseaseTimer = 30; sick.hp = 50;
  for (let t = 0; t < 60; t++) {
    pSim.step(SIM_DT);
    if (!sick.infected) break;
  }
  assert(sick.infected === false && sick.immunityTimer > 0, 'Healer did not cure infected resident');
  pSim.civManager.addMemory(pCiv, 'plague', pSim, 'Thử nghiệm dịch bệnh');
  assert(pSim.civManager.hasTradition(pCiv, 'hygiene_medicine'), 'plague memory must grant hygiene_medicine');

  // Culture & Wonder check
  assert(Object.keys(CULTURE_DEFS).length === 5, 'Expected 5 culture identities');
  const culCiv = {
    id: 2, name: 'Pha Lê Bang', color: '#9b7be6', foundedYear: -12, foundedDay: 1, centerX: 10.5, centerY: 10.5, radius: 9, focus: 'research', tier: 'Thị trấn',
    resources: { food: 60, wood: 40, stone: 40, coal: 0, copper: 0, iron: 0, gold: WONDER_COST.gold + 5, crystal: WONDER_COST.crystal + 5 },
    buildings: [
      { id: 1, type: 'hall', level: 2, tx: 10, ty: 10, built: true, progress: 0, workRequired: 0 },
      { id: 2, type: 'house', level: 2, tx: 13, ty: 10, built: true, progress: 240, workRequired: 240 },
      { id: 3, type: 'house', level: 2, tx: 7, ty: 10, built: true, progress: 240, workRequired: 240 },
      { id: 4, type: 'house', level: 2, tx: 10, ty: 13, built: true, progress: 240, workRequired: 240 },
      { id: 5, type: 'house', level: 2, tx: 10, ty: 7, built: true, progress: 240, workRequired: 240 },
      { id: 6, type: 'house', level: 2, tx: 13, ty: 13, built: true, progress: 240, workRequired: 240 },
      { id: 7, type: 'house', level: 2, tx: 7, ty: 13, built: true, progress: 240, workRequired: 240 },
    ],
    toolStock: [], campaign: null, rebuildingTimer: 0, culture: null, plagueCooldown: 0, meteorWitnessed: 1,
    memberIds: Array.from({ length: 22 }, (_, i) => i + 1), jobCounts: {}, relations: {}, stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {}, traditions: [{ id: 'prospect_trade' }], legendIds: [], _lastMemoryDay: {}, active: true,
  };
  assert(evaluateCultureForCiv(culCiv) === 'crystal_cult', 'Meteor + research civ should evaluate to crystal_cult');
  culCiv.culture = 'crystal_cult';
  pSim.civManager.tryExpandSettlement(culCiv, pSim);
  const wSite = culCiv.buildings.find((b) => b.type === 'wonder');
  assert(Boolean(wSite) && !hasCompletedWonder(culCiv), 'Civ with gold+crystal should queue Wonder site');
  wSite.built = true;
  assert(hasCompletedWonder(culCiv), 'Completed wonder detection failed');

  // Visual & architectural progression checks (192x192 live map, TILE_SIZE=16, Tent -> Wooden House -> Stone House)
  assert(worldMap.width === 192 && worldMap.height === 192, `Expected live worldMap 192x192, got ${worldMap.width}x${worldMap.height}`);
  assert(TILE_SIZE === 16, `Expected TILE_SIZE 16, got ${TILE_SIZE}`);
  const archMap = new WorldMap(24, 24, 51);
  for (let i = 0; i < archMap.tiles.length; i++) { archMap.tiles[i] = TERRAIN.GRASS; archMap.food[i] = 40; }
  const archSim = new SimulationEngine(archMap, 51);
  const archCiv = {
    id: 1, name: 'Trại Sơ Khai', color: '#e67e51', foundedYear: 1, foundedDay: 1, centerX: 12.5, centerY: 12.5, radius: 5, focus: 'agriculture', tier: 'Trại',
    resources: { food: 40, wood: 45, stone: 30, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [{ id: 1, type: 'hall', level: 1, tx: 12, ty: 12, built: true, progress: 0, workRequired: 0 }],
    toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, culture: null, plagueCooldown: 0, meteorWitnessed: 0,
    memberIds: [1, 2, 3, 4, 5, 6], jobCounts: {}, relations: {}, stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
  };
  archSim.civManager.civs.set(1, archCiv);
  archSim.civManager.invalidateTerritory();
  const campZones = archSim.civManager.getTerritoryGrid(archMap).counts.get(1) || 0;
  assert(campZones > 0 && campZones <= 10, `Small camp (6 pop) territory must stay compact (<= 10 zones), got ${campZones}`);
  archSim.civManager.tryExpandSettlement(archCiv, archSim);
  // Strict Trại check: even with plenty of wood & stone, ONLY level 1 tents are allowed!
  const campOnlyValid = archCiv.buildings.every((b) => (b.type === 'hall' && b.level === 1) || (b.type === 'house' && b.level === 1));
  assert(campOnlyValid, `Trại must only have campfire hall & level 1 tents, got: ${archCiv.buildings.map((b) => `${b.type}:${b.level}`).join(',')}`);
  assert(archCiv.buildCooldown > 0, 'Queueing a building must trigger buildCooldown');
  const tentSite = archCiv.buildings.find((b) => b.type === 'house');
  assert(tentSite && tentSite.level === 1, 'Early settlement should build level 1 tent first');
  tentSite.built = true;
  tentSite.progress = tentSite.workRequired;
  archCiv.buildings.push({ id: 20, type: 'house', level: 1, tx: 9, ty: 9, built: true, progress: 135, workRequired: 135 });
  archCiv.buildings.push({ id: 21, type: 'house', level: 1, tx: 15, ty: 9, built: true, progress: 135, workRequired: 135 });
  archCiv.buildings.push({ id: 22, type: 'house', level: 1, tx: 6, ty: 15, built: true, progress: 135, workRequired: 135 });
  // Age gate check: pop >= 12 & 4 tents, but civAgeYears < 4 -> MUST stay Trại
  archSim.year = 3;
  archCiv.memberIds = Array.from({ length: 12 }, (_, i) => i + 1);
  archCiv.resources.wood = 45;
  archCiv.buildCooldown = 0;
  archSim.civManager.tryExpandSettlement(archCiv, archSim);
  assert(archCiv.tier === 'Trại', `Civ younger than 4 years must stay Trại, got ${archCiv.tier}`);
  // Advance to Làng (year 6 -> civAgeYears >= 4, pop >= 12, completedHouses >= 3)
  archSim.year = 6;
  archCiv.buildCooldown = 0;
  archSim.civManager.tryExpandSettlement(archCiv, archSim);
  const hallRef = archCiv.buildings.find((b) => b.type === 'hall');
  assert(archCiv.tier === 'Làng' && hallRef.level === 2 && tentSite.targetLevel === 2 && tentSite.built === false, 'Developing Làng should upgrade hall & tent to wooden level 2');
  const radiusAt12 = archCiv.radius;
  assert(radiusAt12 <= 9, `12-person Làng radius should stay modest (<= 9), got ${radiusAt12}`);
  archCiv.memberIds = Array.from({ length: 24 }, (_, i) => i + 1);
  archSim.civManager.tryExpandSettlement(archCiv, archSim);
  assert(archCiv.radius > radiusAt12, `Territory radius should expand with population (${radiusAt12} -> ${archCiv.radius})`);

  // Verify pixel-art building sprites for new types and house variants
  for (const spCheck of [
    ['well', 1, 0],
    ['tavern', 1, 0],
    ['stilt_house', 1, 0],
    ['windmill', 1, 0],
    ['campfire', 1, 0],
    ['house', 1, 0], ['house', 1, 1], ['house', 1, 2],
    ['house', 2, 0], ['house', 2, 1], ['house', 2, 2],
    ['house', 3, 0], ['house', 3, 1], ['house', 3, 2],
    ['hall', 1, 0], ['hall', 2, 0], ['hall', 3, 0],
  ]) {
    const sp = getBuildingSprite(spCheck[0], spCheck[1], spCheck[2], '#5ca8e6');
    assert(sp && sp.width > 0 && sp.height > 0 && Number.isFinite(sp.anchorX) && Number.isFinite(sp.anchorY), `Invalid building sprite for ${spCheck.join(':')}`);
  }
  const bSnap = serializeWorld({ worldMap: archMap, sim: archSim, camera: new Camera(24, 24, TILE_SIZE) });
  const bLoadMap = new WorldMap(24, 24, 1);
  const bLoadSim = new SimulationEngine(bLoadMap, 1);
  deserializeWorld(bSnap, { worldMap: bLoadMap, sim: bLoadSim, camera: new Camera(24, 24, TILE_SIZE) });
  assert(bLoadSim.civManager.getCiv(1).buildings.find((b) => b.type === 'hall')?.level === 2, 'Building level did not survive save/load round-trip');
  const legacyCiv = { id: 9, name: 'Legacy', tier: 'Làng', resources: {}, buildings: [{ id: 1, type: 'hall', tx: 5, ty: 5 }] };
  ensureCivResources(legacyCiv);
  assert(legacyCiv.buildings[0].level === 2, 'Legacy hall level backfill from tier failed');

  // Building spacing check (no touching houses) & organic sparse tree checks
  const spList = archCiv.buildings.filter((b) => b.type !== 'bridge');
  for (let i = 0; i < spList.length; i++) {
    for (let j = i + 1; j < spList.length; j++) {
      const dist = Math.hypot(spList[i].tx - spList[j].tx, spList[i].ty - spList[j].ty);
      assert(dist >= 2.2, `Buildings too close (${dist.toFixed(2)}): ${spList[i].type} & ${spList[j].type}`);
    }
  }
  const treeBank = createTreeSprites();
  assert(treeBank.length >= 5, `Expected >= 5 tree variants, got ${treeBank.length}`);
  const fTestMap = new WorldMap(20, 20, 42);
  fTestMap.tiles.fill(TERRAIN.FOREST);
  fTestMap.generateTrees(42);
  let treeCount = 0;
  const xOffsets = new Set();
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 20; x++) {
      const tr = getTreeAtTile(fTestMap, x, y);
      if (tr) {
        treeCount++;
        xOffsets.add(Math.round(tr.px - x * TILE_SIZE));
      }
    }
  }
  assert(treeCount >= 80 && treeCount <= 260, `Expected sparse organic forest coverage (20-65%), got ${treeCount}/400`);
  assert(xOffsets.size >= 5, 'Expected sub-tile organic jitter on tree X offsets');

  // Sparse grassland trees + chop/fell persistence check
  const gTestMap = new WorldMap(24, 24, 99);
  gTestMap.tiles.fill(TERRAIN.GRASS);
  gTestMap.mineralType.fill(MINERAL.NONE);
  gTestMap.mineralAmount.fill(0);
  gTestMap.generateTrees(99);
  const grassTrees = [];
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      if (gTestMap.hasTree(x, y)) grassTrees.push({ x, y });
    }
  }
  assert(grassTrees.length > 0 && grassTrees.length < 150, `Expected sparse grassland trees, got ${grassTrees.length}`);
  const felledPos = grassTrees[0];
  const chopRes = gTestMap.chopTree(felledPos.x, felledPos.y, 99);
  assert(chopRes && chopRes.felled === true && !gTestMap.hasTree(felledPos.x, felledPos.y), 'Felled tree should disappear');
  const gSnap = serializeWorld({ worldMap: gTestMap, sim: new SimulationEngine(gTestMap, 99), camera: new Camera(24, 24, TILE_SIZE) });
  const gLoadMap = new WorldMap(24, 24, 1);
  deserializeWorld(gSnap, { worldMap: gLoadMap, sim: new SimulationEngine(gLoadMap, 1), camera: new Camera(24, 24, TILE_SIZE) });
  assert(!gLoadMap.hasTree(felledPos.x, felledPos.y), 'Felled tree did not stay felled after save/load');

  // Uncapped slow multi-generational diminishing skill XP check
  const skZero = { skills: { mining: 0 }, traits: { potential: 5, intellect: 5 }, aptitudeSkill: null };
  const skFive = { skills: { mining: 5 }, traits: { potential: 5, intellect: 5 }, aptitudeSkill: null };
  const skLow = { skills: { mining: 1 }, traits: { potential: 5, intellect: 5 }, aptitudeSkill: null };
  const skHigh = { skills: { mining: 10 }, traits: { potential: 5, intellect: 5 }, aptitudeSkill: null };
  gainSkillXp(skZero, 'mining', 0.055);
  gainSkillXp(skFive, 'mining', 0.055);
  gainSkillXp(skLow, 'mining', 1.0);
  gainSkillXp(skHigh, 'mining', 1.0);
  assert(skZero.skills.mining > 0 && skZero.skills.mining < 0.15, 'Single action XP must progress slowly');
  assert((skFive.skills.mining - 5) < skZero.skills.mining * 0.1, 'Lv.5 XP gain must be < 1/10th of Lv.0');
  assert(skHigh.skills.mining > 10, 'Skills must be uncapped past Lv.10');
  assert((skHigh.skills.mining - 10) < (skLow.skills.mining - 1), 'Higher skill levels must increase slower');

  // New building types check (campfire, windmill, stilt_house)
  const nbMap = new WorldMap(24, 24, 77);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      nbMap.tiles[nbMap.index(x, y)] = x >= 15 ? TERRAIN.SHALLOW_WATER : TERRAIN.GRASS;
      nbMap.food[nbMap.index(x, y)] = x >= 15 ? 0 : 40;
    }
  }
  const nbSim = new SimulationEngine(nbMap, 77);
  const nbCiv = {
    id: 1, name: 'Cối Xay', color: '#5ca8e6', foundedYear: -12, foundedDay: 1, centerX: 12.5, centerY: 12.5, radius: 10, focus: 'agriculture', tier: 'Làng',
    resources: { food: 40, wood: 50, stone: 30, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
    buildings: [
      { id: 1, type: 'hall', level: 2, tx: 12, ty: 12, built: true, progress: 0, workRequired: 0 },
      { id: 2, type: 'farm', tx: 9, ty: 12, built: true, progress: 30, workRequired: 30 },
    ],
    toolStock: [], campaign: null, rebuildingTimer: 0, culture: null, plagueCooldown: 0, meteorWitnessed: 0,
    memberIds: Array.from({ length: 22 }, (_, i) => i + 1), jobCounts: {}, relations: {}, stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
    memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
  };
  nbSim.civManager.civs.set(1, nbCiv);
  assert(nbSim.civManager._findStiltHouseSpot(nbCiv, nbMap) !== null, 'Coastal shallow water should yield stilt_house spot');
  nbSim.civManager.tryExpandSettlement(nbCiv, nbSim);
  const foodBeforeWm = nbCiv.resources.food;
  nbCiv.buildings.push({ id: 99, type: 'windmill', tx: 8, ty: 9, built: true, progress: 65, workRequired: 65 });
  nbSim.civManager.updatePlagueAndWonders(nbCiv, nbSim, 2, false);
  assert(nbCiv.resources.food > foodBeforeWm, 'Completed windmill should passively boost food');

  // Verify year clock crosses day > 30 within Year 1
  const clkSim = new SimulationEngine(new WorldMap(16, 16, 12), 12);
  clkSim.worldTime = 20; // ~60 days at 365 days/120s
  clkSim.step(0.05);
  assert(clkSim.year === 1 && clkSim.day > 30, `Expected 365-day year clock > 30 in Year 1, got Y${clkSim.year} D${clkSim.day}`);

  // Maritime sea-trade test (merchant boards Trade Ship across sea channel)
  {
    const sMap = new WorldMap(24, 24, 404);
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const isSea = x >= 10 && x <= 14;
        sMap.tiles[sMap.index(x, y)] = isSea ? TERRAIN.DEEP_WATER : TERRAIN.GRASS;
        sMap.food[sMap.index(x, y)] = isSea ? 0 : 40;
      }
    }
    const sSim = new SimulationEngine(sMap, 404);
    const stCivA = {
      id: 1, name: 'Đảo Tây', color: '#e67e51', foundedYear: 1, foundedDay: 1, centerX: 8.5, centerY: 12.5, radius: 9, focus: 'trade', tier: 'Làng',
      resources: { food: 40, wood: 24, stone: 10, coal: 0, copper: 0, iron: 14, gold: 0, crystal: 0 },
      buildings: [
        { id: 1, type: 'hall', level: 2, tx: 8, ty: 12, built: true, progress: 0, workRequired: 0 },
        { id: 2, type: 'dock', tx: 9, ty: 12, built: true, progress: 0, workRequired: 0 },
      ],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 2: { status: 'friendly', score: 30, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    const stCivB = {
      id: 2, name: 'Đảo Đông', color: '#5ca8e6', foundedYear: 1, foundedDay: 1, centerX: 16.5, centerY: 12.5, radius: 9, focus: 'agriculture', tier: 'Làng',
      resources: { food: 65, wood: 14, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [{ id: 3, type: 'hall', level: 2, tx: 16, ty: 12, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 1: { status: 'friendly', score: 30, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    sSim.civManager.civs.set(1, stCivA);
    sSim.civManager.civs.set(2, stCivB);
    const seaTrader = sSim.spawnEntityAt(SPECIES.HUMAN, 9.5, 12.5);
    seaTrader.age = 22; seaTrader.hunger = 5; seaTrader.energy = 95; seaTrader.civId = 1; seaTrader.job = 'merchant';
    const plan = sSim.civManager.planTradeMission(stCivA, seaTrader, sSim);
    assert(plan && plan.seaRoute === true && Boolean(plan.seaWaypoint), 'Sea trade mission should set seaRoute & seaWaypoint');
    seaTrader.tradeMission = plan;
    let sawBoat = false;
    let sawTradeDone = false;
    for (let t = 0; t < 260; t++) {
      sSim.step(SIM_DT);
      if (seaTrader.inBoat) sawBoat = true;
      if (stCivA.stats.tradesCompleted >= 1 && stCivB.stats.tradesCompleted >= 1) {
        sawTradeDone = true;
        break;
      }
    }
    assert(sawBoat && sawTradeDone, `Sea merchant should sail inBoat & complete trade (sawBoat=${sawBoat}, done=${sawTradeDone})`);
  }

  // Lethal war combat, wipeout conquest & territory annexation checks
  {
    const cwMap = new WorldMap(32, 32, 505);
    for (let i = 0; i < cwMap.tiles.length; i++) { cwMap.tiles[i] = TERRAIN.GRASS; cwMap.food[i] = 40; }
    const cwSim = new SimulationEngine(cwMap, 505);
    const cwA = {
      id: 1, name: 'Chinh Phạt', color: '#e67e51', foundedYear: 1, foundedDay: 1, centerX: 8.5, centerY: 12.5, radius: 9, focus: 'military', tier: 'Làng',
      resources: { food: 40, wood: 20, stone: 10, coal: 0, copper: 0, iron: 5, gold: 0, crystal: 0 },
      buildings: [{ id: 1, type: 'hall', level: 2, tx: 8, ty: 12, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 2: { status: 'war', score: -80, warCycles: 2, truceTimer: 0, warsFought: 0, tradesTogether: 0 }, 3: { status: 'war', score: -80, warCycles: 5, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    const cwB = {
      id: 2, name: 'Thất Thủ B', color: '#5ca8e6', foundedYear: 1, foundedDay: 1, centerX: 20.5, centerY: 12.5, radius: 9, focus: 'agriculture', tier: 'Làng',
      resources: { food: 50, wood: 30, stone: 20, coal: 0, copper: 0, iron: 0, gold: 4, crystal: 0 },
      buildings: [
        { id: 2, type: 'hall', level: 2, tx: 20, ty: 12, built: true, progress: 0, workRequired: 0 },
        { id: 3, type: 'house', level: 2, tx: 23, ty: 12, built: true, progress: 155, workRequired: 155 },
      ],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 1: { status: 'war', score: -80, warCycles: 2, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    const cwC = {
      id: 3, name: 'Thất Thủ C', color: '#9b7be6', foundedYear: 1, foundedDay: 1, centerX: 20.5, centerY: 22.5, radius: 8, focus: 'trade', tier: 'Trại',
      resources: { food: 30, wood: 20, stone: 10, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 2 },
      buildings: [{ id: 4, type: 'hall', level: 1, tx: 20, ty: 22, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 1: { status: 'war', score: -80, warCycles: 5, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    cwSim.civManager.civs.set(1, cwA);
    cwSim.civManager.civs.set(2, cwB);
    cwSim.civManager.civs.set(3, cwC);
    const guardWin = cwSim.spawnEntityAt(SPECIES.HUMAN, 19.8, 12.5);
    guardWin.age = 24; guardWin.hunger = 5; guardWin.energy = 95; guardWin.civId = 1; guardWin.job = 'guard';
    const defLose = cwSim.spawnEntityAt(SPECIES.HUMAN, 20.3, 12.5);
    defLose.age = 24; defLose.hunger = 5; defLose.energy = 95; defLose.civId = 2; defLose.hp = 15;
    const cSurvivor = cwSim.spawnEntityAt(SPECIES.HUMAN, 20.5, 22.5);
    cSurvivor.age = 22; cSurvivor.civId = 3;
    cwSim.civManager._syncMembers(cwSim);
    guardWin.attackCooldown = 0;
    for (let t = 0; t < 10 && defLose.alive; t++) cwSim.step(SIM_DT);
    assert(defLose.alive === false && defLose.deathCause === 'tử trận trong chiến tranh', `War melee should kill enemy with war deathCause (alive=${defLose.alive}, cause=${defLose.deathCause}, hp=${defLose.hp})`);
    // Wipeout path via _syncMembers automatically annexes cwB into cwA
    cwSim.civManager._syncMembers(cwSim);
    assert(cwB.active === false && cwA.annexedZones.length === 1 && cwA.buildings.length >= 3, 'Wipeout in war must annex loser territory & buildings');
    // Direct conquerCivilization path eliminates remaining defenders of cwC
    cwSim.civManager.conquerCivilization(cwA, cwC, cwSim);
    assert(cwC.active === false && cSurvivor.alive === false && cwA.annexedZones.length === 2, 'conquerCivilization must defeat survivors & annex zone');
    const cwSnap = serializeWorld({ worldMap: cwMap, sim: cwSim, camera: new Camera(32, 32, TILE_SIZE) });
    const cwLoadMap = new WorldMap(32, 32, 1);
    const cwLoadSim = new SimulationEngine(cwLoadMap, 1);
    deserializeWorld(cwSnap, { worldMap: cwLoadMap, sim: cwLoadSim, camera: new Camera(32, 32, TILE_SIZE) });
    assert(cwLoadSim.civManager.getCiv(1)?.annexedZones?.length === 2, 'annexedZones did not survive save/load round-trip');
  }

  // Mutually exclusive WorldBox-style square territory checks
  {
    const tzMap = new WorldMap(32, 32, 606);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        tzMap.tiles[tzMap.index(x, y)] = x >= 24 ? TERRAIN.DEEP_WATER : TERRAIN.GRASS;
        tzMap.food[tzMap.index(x, y)] = x >= 24 ? 0 : 40;
      }
    }
    const tzSim = new SimulationEngine(tzMap, 606);
    const tzA = {
      id: 1, name: 'Vùng A', color: '#e67e51', foundedYear: 1, foundedDay: 1, centerX: 8.5, centerY: 14.5, radius: 10, focus: 'agriculture', tier: 'Làng',
      resources: { food: 40, wood: 20, stone: 10, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [{ id: 1, type: 'hall', level: 2, tx: 8, ty: 14, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 2: { status: 'war', score: -80, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    const tzB = {
      id: 2, name: 'Vùng B', color: '#5ca8e6', foundedYear: 1, foundedDay: 1, centerX: 16.5, centerY: 14.5, radius: 10, focus: 'trade', tier: 'Làng',
      resources: { food: 40, wood: 20, stone: 10, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [{ id: 2, type: 'hall', level: 2, tx: 16, ty: 14, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [], culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: { 1: { status: 'war', score: -80, warCycles: 0, truceTimer: 0, warsFought: 0, tradesTogether: 0 } },
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 }, memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    tzSim.civManager.civs.set(1, tzA);
    tzSim.civManager.civs.set(2, tzB);
    tzSim.civManager.invalidateTerritory();
    const g1 = tzSim.civManager.getTerritoryGrid(tzMap);
    const countA1 = g1.counts.get(1) || 0;
    const countB1 = g1.counts.get(2) || 0;
    assert(countA1 > 0 && countB1 > 0, `Both overlapping-radius civs must own distinct square zones (A=${countA1}, B=${countB1})`);
    for (let zy = 0; zy < g1.zH; zy++) {
      for (let zx = 6; zx < g1.zW; zx++) {
        const owner = g1.owners[zy * g1.zW + zx];
        assert(owner === 0 || owner === 1 || owner === 2, `Invalid zone owner ${owner}`);
        if (zx * g1.zoneSize >= 24) {
          assert(owner === 0, `Pure deep-water zone (${zx},${zy}) must remain unclaimed`);
        }
      }
    }
    const spotA = tzSim.civManager._findBuildSpot(tzA, tzMap, false);
    assert(spotA && tzSim.civManager.getZoneOwnerAtTile(tzMap, spotA.tx, spotA.ty) !== 2, 'Build spot for civ A must not intrude into civ B territory');
    tzSim.civManager.conquerCivilization(tzA, tzB, tzSim);
    const g2 = tzSim.civManager.getTerritoryGrid(tzMap);
    assert((g2.counts.get(2) || 0) === 0 && (g2.counts.get(1) || 0) > countA1, 'After conquest, winner must absorb loser square zones');
  }

  // Village-colored distinct job uniform sprite checks
  {
    const jobsToCheck = ['farmer', 'hunter', 'forager', 'fisher', 'guard', 'miner', 'builder', 'crafter', 'merchant', 'healer', null];
    for (const color of ['#e67e51', '#5ca8e6']) {
      for (const job of jobsToCheck) {
        const sp = getHumanSprite(0, job, color, 0);
        assert(sp && sp.width === 16 && sp.height === 16, `Invalid human uniform sprite for ${job}:${color}`);
      }
    }
    const hunterPx = getHumanSprite(0, 'hunter', '#e67e51', 0).getContext('2d').getImageData(0, 0, 16, 16).data;
    const farmerPx = getHumanSprite(0, 'farmer', '#e67e51', 0).getContext('2d').getImageData(0, 0, 16, 16).data;
    let diff = 0;
    for (let i = 0; i < hunterPx.length; i += 4) {
      if (hunterPx[i] !== farmerPx[i] || hunterPx[i + 1] !== farmerPx[i + 1] || hunterPx[i + 2] !== farmerPx[i + 2]) diff++;
    }
    assert(diff >= 6, `Hunter and farmer uniforms must look distinct (${diff} differing px)`);
  }

  const longRun = runLongRunBalanceTest(1200);
  assert(
    longRun.ok && longRun.humans >= 20 && longRun.animals >= 30 && longRun.livingSpecies >= 8 && longRun.civs >= 2 && longRun.buildingsBuilt >= 3,
    `Long-run balance assertion failed: ${JSON.stringify(longRun)}`,
  );
  assert(longRun.avgTickMs < 8, `Long-run avgTickMs too slow: ${longRun.avgTickMs}`);

  // Bugfix regression checks
  {
    const partialCiv = { id: 777, name: 'V1Partial', centerX: 20, centerY: 20, radius: 9, resources: { food: 10 }, buildings: [] };
    ensureCivResources(partialCiv);
    migLoadSim.civManager.addMemory(partialCiv, 'famine', migLoadSim, 'Test v1 memory');
    assert(partialCiv.memories.famine?.count === 1 && Array.isArray(partialCiv.traditions) && Array.isArray(partialCiv.legendIds), 'v1 partial civ memory init failed');

    const bMap = new WorldMap(64, 64, 77);
    const bSim = new SimulationEngine(bMap, 77);
    const s1 = bMap.findNearestWalkable(18, 18, 10, false);
    const s2 = bMap.findNearestWalkable(44, 44, 10, false);
    assert(s1 && s2, 'Missing walkable spots for bugfix checks');
    const c1 = bSim.civManager.civs.get(1) || (() => {
      for (let i = 0; i < 4; i++) bSim.spawnEntityAt(SPECIES.HUMAN, s1.tx + 0.5, s1.ty + 0.5);
      for (let i = 0; i < 4; i++) bSim.spawnEntityAt(SPECIES.HUMAN, s2.tx + 0.5, s2.ty + 0.5);
      bSim.step(SIM_DT);
      bSim.civManager.tryFoundCivilizations(bSim);
      return bSim.civManager.getActiveCivs();
    })();
    const [civA, civB] = Array.isArray(c1) ? c1 : bSim.civManager.getActiveCivs();
    assert(civA && civB, 'Failed to found 2 civs for bugfixChecks');
    const radBefore = civA.radius;
    bSim.civManager._adjustRelation(civA, civB, -60, bSim);
    assert(isAtWar(bSim.civManager.getRelation(civA.id, civB.id)), 'Expected war at -60');
    bSim.powerSystem.unlockedPowers.add('harmony');
    bSim.powerSystem.castPower('harmony', civA.centerX, civA.centerY, bSim);
    const relAfter = bSim.civManager.getRelation(civA.id, civB.id);
    assert(!isAtWar(relAfter) && relAfter.truceTimer >= 3 && (relAfter.warsFought || 0) >= 1 && civA.radius === radBefore, 'Harmony truce transition failed');

    const hall = civA.buildings.find((b) => b.type === 'hall');
    assert(hall, 'Missing hall for meteor check');
    const hallTileBefore = bMap.getTile(hall.tx, hall.ty);
    civA.buildings.push({ id: 9999, type: 'house', tx: hall.tx + 1, ty: hall.ty, built: true, progress: 35, workRequired: 35 });
    bSim.powerSystem.unlockedPowers.add('meteor');
    bSim.powerSystem.castPower('meteor', hall.tx + 0.5, hall.ty + 0.5, bSim);
    assert(bMap.getTile(hall.tx, hall.ty) === hallTileBefore, 'Meteor overwrote hall tile');
    assert(!civA.buildings.some((b) => b.id === 9999), 'Meteor did not clear non-hall building on crater');

    const plainDeer = bSim.spawnEntityAt(SPECIES.DEER, s1.tx + 0.5, s1.ty + 0.5);
    const plainHuman = bSim.spawnEntityAt(SPECIES.HUMAN, s1.tx + 0.5, s1.ty + 0.5);
    plainDeer.alive = false;
    plainHuman.alive = false;
    bSim.step(SIM_DT);
    assert(!bSim.archivedEntities.has(plainDeer.id) && bSim.archivedEntities.has(plainHuman.id), 'Archive policy mismatch for animal vs human');

    const zeroCam = new Camera(64, 64, TILE_SIZE);
    zeroCam.x = 0;
    zeroCam.y = 0;
    zeroCam.zoom = 1.5;
    bSim.powerSystem.cooldowns.rain = 4.2;
    const zSnap = serializeWorld({ worldMap: bMap, sim: bSim, camera: zeroCam });
    const zMap2 = new WorldMap(64, 64, 1);
    const zSim2 = new SimulationEngine(zMap2, 1);
    const zCam2 = new Camera(64, 64, TILE_SIZE);
    zCam2.x = 300;
    zCam2.y = 300;
    deserializeWorld(zSnap, { worldMap: zMap2, sim: zSim2, camera: zCam2 });
    assert(zCam2.x === 0 && zCam2.y === 0 && Math.abs(zSim2.powerSystem.cooldowns.rain - 4.2) < 0.01, 'Camera zero or cooldown round-trip failed');

    assert(escapeHtml('a"b\'c<d>') === 'a&quot;b&#39;c&lt;d&gt;', 'escapeHtml failed on quotes');
    assert(safeColor('#ff00aa') === '#ff00aa' && safeColor('red;background:url(x)') === '#9aa7b8', 'safeColor failed');
  }

  // AI ecosystem & survival strategy checks
  {
    const mkFlatMap = (w = 48, h = 48, food = 40) => {
      const m = new WorldMap(w, h, 31415);
      m.tiles.fill(TERRAIN.GRASS);
      m.food.fill(food);
      m.mineralType.fill(MINERAL.NONE);
      m.mineralAmount.fill(0);
      m.treeType.fill(0);
      m.treeWood.fill(0);
      return m;
    };

    // 1. Dynamic survival instinct
    const iMap = mkFlatMap(32, 32);
    const iSim = new SimulationEngine(iMap, 101);
    const iDeer = iSim.spawnEntityAt(SPECIES.DEER, 16.5, 16.5);
    assert(Number.isFinite(iDeer.survivalInstinct), 'Missing survivalInstinct');
    iSim.step(SIM_DT);
    const instHealthy = iDeer.survivalInstinct;
    iDeer.hp = Math.max(1, iDeer.maxHp * 0.25);
    iSim.step(SIM_DT);
    assert(iDeer.survivalInstinct > instHealthy, `Wounded deer survivalInstinct should rise (${instHealthy} -> ${iDeer.survivalInstinct})`);

    // 2. Predator full loop: searching/chasing -> prey fleeing -> attacking -> kill -> carcass -> eating
    const pMap = mkFlatMap(48, 48);
    const pSim = new SimulationEngine(pMap, 202);
    const wolf = pSim.spawnEntityAt(SPECIES.WOLF, 20.5, 20.5);
    const prey = pSim.spawnEntityAt(SPECIES.DEER, 25.5, 20.5);
    wolf.hunger = 75;
    wolf.energy = 95;
    wolf.hp = wolf.maxHp;
    wolf.traits.speed = 7;
    prey.hunger = 20;
    prey.energy = 90;
    prey.hp = 18; // low hp so chase ends reliably in grass arena
    prey.traits.speed = 4;
    const startDist = Math.hypot(prey.x - wolf.x, prey.y - wolf.y);
    let sawChase = false;
    let sawFlee = false;
    let sawAttack = false;
    let sawCarcass = false;
    let sawEating = false;
    let hungerAtEatStart = null;
    let energyAtEatStart = null;
    for (let t = 0; t < 360; t++) {
      pSim.step(SIM_DT);
      if (wolf.state === 'chasing') sawChase = true;
      if (prey.alive && prey.state === 'fleeing') sawFlee = true;
      if (wolf.state === 'attacking') sawAttack = true;
      if (pSim.carcasses.length > 0) sawCarcass = true;
      if (wolf.state === 'eating' && wolf.targetCarcassId != null) {
        if (!sawEating) {
          hungerAtEatStart = wolf.hunger;
          energyAtEatStart = wolf.energy;
        }
        sawEating = true;
        if (t > 20 && wolf.hunger < hungerAtEatStart - 5) break;
      }
    }
    assert(sawChase, 'Hungry wolf did not enter chasing state');
    assert(sawFlee, 'Deer did not enter fleeing state when chased');
    assert(sawAttack, 'Wolf did not enter attacking state');
    assert(!prey.alive && sawCarcass, 'Killed deer must spawn carcass');
    assert(sawEating && wolf.hunger < hungerAtEatStart && wolf.energy >= energyAtEatStart, `Wolf did not eat carcass to recover (eating=${sawEating}, startH=${hungerAtEatStart}, endH=${wolf.hunger})`);
    assert(startDist > 0, 'sanity');

    // 3. Herbivore state-aware threat detection
    const sMap = mkFlatMap(48, 48);
    const sSim = new SimulationEngine(sMap, 303);
    const d1 = sSim.spawnEntityAt(SPECIES.DEER, 10.5, 10.5);
    const wRest = sSim.spawnEntityAt(SPECIES.WOLF, 19.0, 10.5); // dist = 8.5
    d1.state = 'eating';
    d1.hunger = 60;
    d1.survivalInstinct = 80;
    wRest.state = 'resting';
    wRest.energy = 10;
    wRest.hunger = 10;
    for (let t = 0; t < 5; t++) sSim.step(SIM_DT);
    assert(d1.state !== 'fleeing', `Deer should not flee resting wolf at 8.5 tiles (got ${d1.state})`);

    const d2 = sSim.spawnEntityAt(SPECIES.DEER, 32.5, 32.5);
    const wChase = sSim.spawnEntityAt(SPECIES.WOLF, 41.0, 32.5); // dist = 8.5
    d2.state = 'eating';
    d2.hunger = 60;
    d2.survivalInstinct = 80;
    wChase.state = 'chasing';
    wChase.combatMode = 'hunt';
    wChase.targetId = d2.id;
    wChase.hunger = 75;
    for (let t = 0; t < 5; t++) sSim.step(SIM_DT);
    assert(d2.state === 'fleeing', `Deer should flee chasing wolf at 8.5 tiles (got ${d2.state})`);

    // 4. Human coordinated hunting, meat collection & stopping when food sufficient
    const hMap = mkFlatMap(48, 48);
    const hSim = new SimulationEngine(hMap, 404);
    const hCiv = {
      id: 1, name: 'Làng Săn', color: '#e67e51', foundedYear: 1, foundedDay: 1,
      centerX: 20.5, centerY: 20.5, radius: 8, focus: 'balanced', tier: 'Trại',
      resources: { food: 4, wood: 10, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [{ id: 1, type: 'hall', level: 1, tx: 20, ty: 20, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [],
      culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: {},
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
      memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    hSim.civManager.civs.set(1, hCiv);
    const h1 = hSim.spawnEntityAt(SPECIES.HUMAN, 20.5, 20.5);
    const h2 = hSim.spawnEntityAt(SPECIES.HUMAN, 21.5, 20.5);
    const hDeer = hSim.spawnEntityAt(SPECIES.DEER, 25.5, 20.5);
    for (const h of [h1, h2]) {
      h.age = 24; h.hunger = 25; h.energy = 95; h.hp = h.maxHp;
      h.civId = 1; h.job = 'hunter'; hCiv.memberIds.push(h.id);
    }
    hDeer.hp = 26;
    assert(doesHumanNeedToHunt(h1, hCiv, hSim) === true, 'Hunter should hunt when village food is low');
    let bothTargeted = false;
    for (let t = 0; t < 480; t++) {
      hSim.step(SIM_DT);
      if (h1.targetId === hDeer.id && h2.targetId === hDeer.id) bothTargeted = true;
      if (!hDeer.alive && hCiv.resources.food > 4) break;
    }
    assert(bothTargeted, 'Two hunters should coordinate on the same prey');
    assert(!hDeer.alive && hCiv.resources.food > 4, `Hunters must kill deer and deposit meat (alive=${hDeer.alive}, food=${hCiv.resources.food})`);

    // Stops hunting when village food is abundant
    hCiv.resources.food = 180;
    h1.hunger = 20;
    assert(doesHumanNeedToHunt(h1, hCiv, hSim) === false, 'Hunter must stop hunting when village food is abundant');

    // 5. Human survival strategy: lone human flees bear & refuses to hunt it
    const bMap = mkFlatMap(48, 48);
    const bSim = new SimulationEngine(bMap, 505);
    const lone = bSim.spawnEntityAt(SPECIES.HUMAN, 20.5, 20.5);
    const bear = bSim.spawnEntityAt(SPECIES.BEAR, 25.0, 20.5);
    lone.age = 22; lone.hunger = 65; lone.energy = 90; lone.hp = lone.maxHp;
    lone.traits.strength = 3; lone.tool = null;
    bear.hunger = 20; bear.hp = bear.maxHp;
    bSim._rebuildSpatialGrid();
    assert(isDangerousAnimalForHuman(lone, bear, getHumanGroupPower(lone, bSim.spatialGrid)) === true, 'Bear must be assessed as dangerous for lone weak human');
    for (let t = 0; t < 8; t++) bSim.step(SIM_DT);
    assert(lone.state === 'fleeing', `Lone unarmed human must flee bear (got ${lone.state})`);

    // 6. Chase timeout sets huntCooldown
    const tMap = mkFlatMap(48, 48);
    const tSim = new SimulationEngine(tMap, 606);
    const tWolf = tSim.spawnEntityAt(SPECIES.WOLF, 10.5, 10.5);
    const tDeer = tSim.spawnEntityAt(SPECIES.DEER, 16.5, 10.5);
    tWolf.hunger = 70;
    tWolf.energy = 95;
    tWolf.state = 'chasing';
    tWolf.combatMode = 'hunt';
    tWolf.targetId = tDeer.id;
    tWolf.chaseTimer = SPECIES_REGISTRY[SPECIES.WOLF].maxChaseTime + 0.1;
    tSim.step(SIM_DT);
    assert(tWolf.huntCooldown > 0 && tWolf.targetId === null && tWolf.state !== 'chasing', 'Chase timeout must abort hunt and set cooldown');

    // 7. Legacy AI state migration & carcass Save/Load round-trip
    pSim.spawnCarcass(12.5, 12.5, SPECIES.DEER, 22, wolf.id);
    const aiSnap = serializeWorld({ worldMap: pMap, sim: pSim, camera: new Camera(48, 48, TILE_SIZE) });
    const legacyPairs = [
      ['hunt', 'chasing'], ['seek_food', 'searching'], ['rest', 'resting'],
      ['flee', 'fleeing'], ['eat', 'eating'], ['fight', 'attacking'],
    ];
    for (let i = 0; i < legacyPairs.length && i < aiSnap.sim.entities.length; i++) {
      aiSnap.sim.entities[i].state = legacyPairs[i][0];
    }
    const rMap = new WorldMap(48, 48, 1);
    const rSim = new SimulationEngine(rMap, 1);
    deserializeWorld(aiSnap, { worldMap: rMap, sim: rSim, camera: new Camera(48, 48, TILE_SIZE) });
    for (let i = 0; i < legacyPairs.length && i < rSim.entities.length; i++) {
      assert(rSim.entities[i].state === legacyPairs[i][1], `Legacy state ${legacyPairs[i][0]} did not migrate to ${legacyPairs[i][1]}`);
    }
    assert(rSim.carcasses.length === pSim.carcasses.length && rSim.carcassById.size === pSim.carcasses.length, 'Carcass Save/Load round-trip failed');
    assert(Number.isFinite(rSim.entities[0].survivalInstinct), 'survivalInstinct missing after load');
  }

  // World presets, spawn brush, wolf pack hunt, offspring protection, pasture & hunter-ration bugfix checks
  {
    // 1. Presets generate valid terrain with zero mountains and zero default minerals
    for (const preset of ['continent', 'archipelago', 'rivers']) {
      const pm = new WorldMap(96, 96, 7777, { preset });
      let mnt = 0;
      let water = 0;
      let land = 0;
      for (let i = 0; i < pm.tiles.length; i++) {
        if (pm.tiles[i] === TERRAIN.MOUNTAIN) mnt++;
        else if (pm.tiles[i] === TERRAIN.DEEP_WATER || pm.tiles[i] === TERRAIN.SHALLOW_WATER) water++;
        else land++;
      }
      assert(mnt === 0, `Preset ${preset} generated mountains: ${mnt}`);
      assert(water > 100 && land > 100, `Preset ${preset} unbalanced (water=${water}, land=${land})`);
      assert(pm.getMineralStats().totalTiles === 0, `Preset ${preset} should have zero default minerals`);
    }

    // 2. Spawn batch counts
    assert(getSpawnBatchSpec(1).count === 1 && getSpawnBatchSpec(3).count === 4 && getSpawnBatchSpec(5).count === 8, 'Spawn batch spec mismatch');

    // 3. Bug 1 regression: well-fed hunter leaving searching state must NOT eat village rations
    const rMap = new WorldMap(32, 32, 88);
    rMap.tiles.fill(TERRAIN.GRASS); rMap.food.fill(40);
    const rSim = new SimulationEngine(rMap, 88);
    const rCiv = {
      id: 1, name: 'No Ration Leak', color: '#e67e51', foundedYear: 1, foundedDay: 1,
      centerX: 16.5, centerY: 16.5, radius: 8, focus: 'balanced', tier: 'Làng',
      resources: { food: 120, wood: 20, stone: 4, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [{ id: 1, type: 'hall', level: 2, tx: 16, ty: 16, built: true, progress: 0, workRequired: 0 }],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [],
      culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: {},
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
      memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    rSim.civManager.civs.set(1, rCiv);
    const fullHunter = rSim.spawnEntityAt(SPECIES.HUMAN, 16.5, 16.5);
    fullHunter.age = 24; fullHunter.hunger = 15; fullHunter.energy = 95; fullHunter.civId = 1;
    fullHunter.job = 'hunter'; fullHunter.state = 'searching';
    rCiv.memberIds.push(fullHunter.id);
    rSim.step(SIM_DT);
    assert(rCiv.resources.food === 120 && fullHunter.state === 'idle', `Well-fed hunter consumed village ration (food=${rCiv.resources.food}, state=${fullHunter.state})`);

    // 4. Wolf pack hunting coordination
    const wpMap = new WorldMap(48, 48, 99);
    wpMap.tiles.fill(TERRAIN.GRASS); wpMap.food.fill(40);
    const wpSim = new SimulationEngine(wpMap, 99);
    const w1 = wpSim.spawnEntityAt(SPECIES.WOLF, 18.5, 20.5);
    const w2 = wpSim.spawnEntityAt(SPECIES.WOLF, 20.0, 22.0);
    const wpDeer = wpSim.spawnEntityAt(SPECIES.DEER, 25.5, 20.5);
    w1.hunger = 75; w1.state = 'chasing'; w1.combatMode = 'hunt'; w1.targetId = wpDeer.id;
    w2.hunger = 75; w2.state = 'idle';
    for (let t = 0; t < 8; t++) wpSim.step(SIM_DT);
    assert(w2.targetId === wpDeer.id && w2.state === 'chasing', `Second wolf did not join pack hunt (state=${w2.state}, target=${w2.targetId})`);

    // 5. Species-aware offspring protection: boar retaliates; deer flees with child
    const opMap = new WorldMap(48, 48, 123);
    opMap.tiles.fill(TERRAIN.GRASS); opMap.food.fill(40);
    const opSim = new SimulationEngine(opMap, 123);
    const momBoar = opSim.spawnEntityAt(SPECIES.BOAR, 14.5, 14.5);
    const babyBoar = opSim.spawnEntityAt(SPECIES.BOAR, 17.5, 14.5, { startAge: 0 });
    const wolfThreat = opSim.spawnEntityAt(SPECIES.WOLF, 20.5, 14.5);
    momBoar.childrenIds.push(babyBoar.id);
    momBoar.hp = momBoar.maxHp;
    babyBoar.state = 'fleeing'; babyBoar.targetId = wolfThreat.id; babyBoar.fleeTimer = 2.0;
    wolfThreat.hunger = 70;
    for (let t = 0; t < 6; t++) opSim.step(SIM_DT);
    assert(momBoar.state === 'chasing' || momBoar.state === 'attacking', `Mother boar should defend threatened child (got ${momBoar.state})`);

    const momDeer = opSim.spawnEntityAt(SPECIES.DEER, 32.5, 32.5);
    const babyDeer = opSim.spawnEntityAt(SPECIES.DEER, 34.0, 32.5, { startAge: 0 });
    const wolf2 = opSim.spawnEntityAt(SPECIES.WOLF, 36.5, 32.5);
    momDeer.childrenIds.push(babyDeer.id);
    babyDeer.state = 'idle';
    for (let t = 0; t < 6; t++) opSim.step(SIM_DT);
    assert(momDeer.state === 'fleeing' && babyDeer.state === 'fleeing', `Mother deer and child should flee together (mom=${momDeer.state}, baby=${babyDeer.state})`);
    assert(wolf2.alive, 'sanity');

    // 6. Pasture building queues, produces dairy/egg food, and protects domesticated livestock
    const paMap = new WorldMap(32, 32, 456);
    paMap.tiles.fill(TERRAIN.GRASS); paMap.food.fill(40);
    const paSim = new SimulationEngine(paMap, 456);
    const paCiv = {
      id: 1, name: 'Làng Chăn Nuôi', color: '#5ca8e6', foundedYear: 1, foundedDay: 1,
      centerX: 16.5, centerY: 16.5, radius: 9, focus: 'balanced', tier: 'Làng',
      resources: { food: 40, wood: 40, stone: 20, coal: 0, copper: 0, iron: 0, gold: 0, crystal: 0 },
      buildings: [
        { id: 1, type: 'hall', level: 2, tx: 16, ty: 16, built: true, progress: 0, workRequired: 0 },
        { id: 2, type: 'house', level: 2, tx: 12, ty: 16, built: true, progress: 0, workRequired: 0 },
        { id: 3, type: 'house', level: 2, tx: 20, ty: 16, built: true, progress: 0, workRequired: 0 },
        { id: 4, type: 'pasture', tx: 16, ty: 12, built: true, progress: 180, workRequired: 180 },
      ],
      toolStock: [], campaign: null, rebuildingTimer: 0, buildCooldown: 0, annexedZones: [],
      culture: null, plagueCooldown: 0, meteorWitnessed: 0,
      memberIds: [], jobCounts: {}, relations: {},
      stats: { tradesCompleted: 0, skirmishes: 0, toolsCrafted: 0 },
      memories: {}, traditions: [], legendIds: [], _lastMemoryDay: {}, active: true,
    };
    paSim.civManager.civs.set(1, paCiv);
    const pCow = paSim.spawnEntityAt(SPECIES.COW, 16.5, 12.5);
    pCow.domesticatedCivId = 1;
    const foodBefore = paCiv.resources.food;
    paSim.civManager.updatePlagueAndWonders(paCiv, paSim, 10, false);
    assert(paCiv.resources.food > foodBefore, `Pasture with cow should produce passive dairy food (${foodBefore} -> ${paCiv.resources.food})`);
    assert(getBuildingSprite('pasture', 1, 0, '#5ca8e6').width === 32, 'Pasture sprite invalid');
  }

  const report = {
    status: 'PASS',
    initialEntities: initialCount,
    remainingEntities: testSim.entities.length,
    counts: testSim.counts,
    civCount: activeCivs.length,
    eventCount: testSim.eventHistory.events.length,
    unlockedPowers: testSim.powerSystem.unlockedPowers.size,
    statesSeen: [...statesSeen],
    avgTickMs: Number((elapsedMs / 300).toFixed(3)),
    terrainTypes: terrainSeen.size,
    benchmark,
    longRunSummary: longRun,
    selectionChecks: 'PASS',
    stage4Checks: 'PASS',
    stage5Checks: 'PASS',
    stage6Checks: 'PASS',
    stage7Checks: 'PASS',
    stage8Checks: 'PASS',
    stage9Checks: 'PASS',
    ecoChecks: 'PASS',
    mineralChecks: 'PASS',
    skillCraftChecks: 'PASS',
    economyChecks: 'PASS',
    diplomacyChecks: 'PASS',
    memoryChecks: 'PASS',
    v2BalanceChecks: 'PASS',
    bugfixChecks: 'PASS',
    climateChecks: 'PASS',
    navalChecks: 'PASS',
    overlayChecks: 'PASS',
    plagueChecks: 'PASS',
    cultureWonderChecks: 'PASS',
    visualProgressionChecks: 'PASS',
    aiEcosystemChecks: 'PASS',
    worldPresetsChecks: 'PASS',
  };
  return report;
};

if (new URLSearchParams(window.location.search).get('test') === '1') {
  const out = document.getElementById('selftest-result');
  out.hidden = false;
  try {
    const res = window.runGenesisSelfTest();
    out.textContent = JSON.stringify(res, null, 2);
    console.log('GENESIS SELF-TEST:', res);
  } catch (err) {
    out.textContent = `FAIL: ${err.message}`;
    console.error(err);
  }
}

window.__GENESIS__ = { worldMap, sim, camera, renderer, selection, inspector, familyModal, civPanel, ecoPanel, historyPanel, progressPanel, saveModal, controls };
