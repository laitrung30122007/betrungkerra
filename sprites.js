import { MINERAL, MINERAL_BY_ID } from '../world/minerals.js';
import { TERRAIN, TERRAIN_DATA } from '../world/terrain.js';

export const TILE_SIZE = 16;

const HUMAN_VARIANTS = [
  { shirt: '#d86c52', shirtDark: '#a54a36', hair: '#3c291f', skin: '#f1c29b', pants: '#34465c' },
  { shirt: '#4c94d4', shirtDark: '#336b9c', hair: '#2a1f1b', skin: '#ebc09a', pants: '#3c3a37' },
  { shirt: '#e0b34c', shirtDark: '#ab842e', hair: '#6b4226', skin: '#f4c9a3', pants: '#2f4552' },
  { shirt: '#9c6bd6', shirtDark: '#6e479e', hair: '#4a3122', skin: '#e8b891', pants: '#31394a' },
];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawGridSprite(grid, palette) {
  const h = grid.length;
  const w = grid[0].length;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.' || !palette[ch]) continue;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

/**
 * Adds a crisp 1px dark silhouette outline around opaque sprite pixels for figure-ground clarity.
 */
function addOutline(srcCanvas, color = 'rgba(18, 22, 28, 0.72)') {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  const sCtx = srcCanvas.getContext('2d');
  const img = sCtx.getImageData(0, 0, w, h).data;
  const alphaAt = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? img[(y * w + x) * 4 + 3] : 0);

  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alphaAt(x, y) > 20) continue;
      if (alphaAt(x - 1, y) > 20 || alphaAt(x + 1, y) > 20 || alphaAt(x, y - 1) > 20 || alphaAt(x, y + 1) > 20) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.drawImage(srcCanvas, 0, 0);
  return out;
}

function drawHumanFrame(palette, frameIdx) {
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d');
  const legShift = frameIdx === 1 ? 1 : -1;

  // Boots & striding legs
  ctx.fillStyle = '#241b16';
  ctx.fillRect(5 + (legShift > 0 ? 1 : 0), 13, 2, 2);
  ctx.fillRect(9 - (legShift > 0 ? 1 : 0), 13, 2, 2);
  ctx.fillStyle = palette.pants;
  ctx.fillRect(5 + (legShift > 0 ? 1 : 0), 10, 2, 3);
  ctx.fillRect(9 - (legShift > 0 ? 1 : 0), 10, 2, 3);

  // Tunic & shaded side + belt
  ctx.fillStyle = palette.shirt;
  ctx.fillRect(5, 6, 6, 4);
  ctx.fillStyle = palette.shirtDark;
  ctx.fillRect(9, 6, 2, 4);
  ctx.fillStyle = '#47301e';
  ctx.fillRect(5, 9, 6, 1);
  ctx.fillStyle = '#e8c15a';
  ctx.fillRect(7, 9, 2, 1);

  // Arms swinging with walk
  ctx.fillStyle = palette.shirtDark;
  ctx.fillRect(4, 6 + (frameIdx === 1 ? 1 : 0), 1, 3);
  ctx.fillRect(11, 6 + (frameIdx === 0 ? 1 : 0), 1, 3);
  ctx.fillStyle = palette.skin;
  ctx.fillRect(4, 9 + (frameIdx === 1 ? 1 : 0), 1, 1);
  ctx.fillRect(11, 9 + (frameIdx === 0 ? 1 : 0), 1, 1);

  // Neck, face & eyes
  ctx.fillStyle = palette.skin;
  ctx.fillRect(6, 3, 4, 3);
  ctx.fillRect(5, 3, 6, 2);
  ctx.fillStyle = '#241c18';
  ctx.fillRect(7, 4, 1, 1);
  ctx.fillRect(9, 4, 1, 1);

  // Hair cap
  ctx.fillStyle = palette.hair;
  ctx.fillRect(5, 1, 6, 2);
  ctx.fillRect(5, 2, 1, 2);
  ctx.fillRect(10, 2, 1, 1);

  return addOutline(c, 'rgba(18, 22, 28, 0.78)');
}

function drawRoundedAnimal(drawFn) {
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d');
  drawFn(ctx);
  return addOutline(c, 'rgba(20, 24, 28, 0.62)');
}

function createAnimalSprites() {
  const makePair = (fn) => [drawRoundedAnimal((ctx) => fn(ctx, 0)), drawRoundedAnimal((ctx) => fn(ctx, 1))];

  return {
    deer: makePair((ctx, f) => {
      // Antlers
      ctx.fillStyle = '#e5d4b3';
      ctx.fillRect(2, 1, 1, 3); ctx.fillRect(1, 2, 1, 1);
      ctx.fillRect(5, 1, 1, 3); ctx.fillRect(6, 2, 1, 1);
      // Legs
      ctx.fillStyle = '#7c4e2a';
      ctx.fillRect(5 + f, 10, 1, 4); ctx.fillRect(7 - f, 10, 1, 4);
      ctx.fillRect(10 - f, 10, 1, 4); ctx.fillRect(12 + f, 10, 1, 4);
      // Body + belly
      ctx.fillStyle = '#b57b4a';
      ctx.fillRect(4, 6, 9, 4);
      ctx.fillRect(5, 5, 7, 1);
      ctx.fillStyle = '#e6d3b3';
      ctx.fillRect(6, 9, 5, 1);
      ctx.fillRect(13, 6, 1, 2);
      // Neck & head
      ctx.fillStyle = '#c98e59';
      ctx.fillRect(3, 4, 3, 4);
      ctx.fillRect(2, 3, 4, 2);
      ctx.fillStyle = '#241b16';
      ctx.fillRect(3, 4, 1, 1);
    }),
    wolf: makePair((ctx, f) => {
      // Legs
      ctx.fillStyle = '#535b66';
      ctx.fillRect(4 + f, 10, 1, 4); ctx.fillRect(6 - f, 10, 1, 4);
      ctx.fillRect(10 - f, 10, 1, 4); ctx.fillRect(12 + f, 10, 1, 4);
      // Tail
      ctx.fillStyle = '#727b88';
      ctx.fillRect(13, 6, 2, 2);
      ctx.fillRect(14, 5, 1, 2);
      // Body
      ctx.fillStyle = '#8b95a3';
      ctx.fillRect(4, 6, 9, 4);
      ctx.fillStyle = '#c4ccd6';
      ctx.fillRect(5, 9, 7, 1);
      // Head & ears
      ctx.fillStyle = '#6f7785';
      ctx.fillRect(2, 3, 1, 2); ctx.fillRect(5, 3, 1, 2);
      ctx.fillRect(2, 5, 4, 3);
      ctx.fillStyle = '#333840';
      ctx.fillRect(1, 6, 2, 1);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(3, 5, 1, 1);
    }),
    rabbit: makePair((ctx, f) => {
      ctx.fillStyle = '#e5dcd1';
      ctx.fillRect(5, 2, 1, 4); ctx.fillRect(7, 2, 1, 4);
      ctx.fillStyle = '#eba9b4';
      ctx.fillRect(5, 3, 1, 2);
      ctx.fillStyle = '#f2ece4';
      ctx.fillRect(5, 6, 6, 5);
      ctx.fillRect(4, 5, 4, 4);
      ctx.fillStyle = '#d4c9bc';
      ctx.fillRect(6 + f, 11, 2, 2); ctx.fillRect(9 - f, 11, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(11, 8, 2, 2);
      ctx.fillStyle = '#241c1a';
      ctx.fillRect(5, 6, 1, 1);
    }),
    fox: makePair((ctx, f) => {
      // Fluffy tail
      ctx.fillStyle = '#e07a3d';
      ctx.fillRect(11, 7, 3, 3);
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(14, 7, 1, 2);
      // Legs
      ctx.fillStyle = '#362720';
      ctx.fillRect(4 + f, 10, 1, 3); ctx.fillRect(6 - f, 10, 1, 3);
      ctx.fillRect(9 - f, 10, 1, 3); ctx.fillRect(11 + f, 10, 1, 3);
      // Body
      ctx.fillStyle = '#e07a3d';
      ctx.fillRect(4, 7, 8, 3);
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(4, 9, 4, 1);
      // Head & ears
      ctx.fillStyle = '#362720';
      ctx.fillRect(2, 3, 1, 2); ctx.fillRect(5, 3, 1, 2);
      ctx.fillStyle = '#ea8848';
      ctx.fillRect(2, 5, 4, 3);
      ctx.fillStyle = '#241b16';
      ctx.fillRect(1, 6, 1, 1); ctx.fillRect(3, 5, 1, 1);
    }),
    bear: makePair((ctx, f) => {
      // Legs
      ctx.fillStyle = '#3e291d';
      ctx.fillRect(3 + f, 11, 2, 3); ctx.fillRect(6 - f, 11, 2, 3);
      ctx.fillRect(9 - f, 11, 2, 3); ctx.fillRect(12 + f, 11, 2, 3);
      // Bulky body
      ctx.fillStyle = '#5e402e';
      ctx.fillRect(2, 5, 12, 6);
      ctx.fillRect(3, 4, 10, 2);
      ctx.fillStyle = '#7c5840';
      ctx.fillRect(3, 5, 6, 3);
      // Head & ears
      ctx.fillStyle = '#4f3525';
      ctx.fillRect(2, 2, 2, 2); ctx.fillRect(5, 2, 2, 2);
      ctx.fillStyle = '#6b4934';
      ctx.fillRect(1, 4, 4, 4);
      ctx.fillStyle = '#a68262';
      ctx.fillRect(1, 6, 2, 2);
      ctx.fillStyle = '#1f1713';
      ctx.fillRect(2, 5, 1, 1);
    }),
    boar: makePair((ctx, f) => {
      ctx.fillStyle = '#472f22';
      ctx.fillRect(4 + f, 10, 1, 3); ctx.fillRect(6 - f, 10, 1, 3);
      ctx.fillRect(10 - f, 10, 1, 3); ctx.fillRect(12 + f, 10, 1, 3);
      ctx.fillStyle = '#6e4b38';
      ctx.fillRect(3, 6, 10, 5);
      ctx.fillStyle = '#876049';
      ctx.fillRect(4, 5, 8, 2);
      // Tusk
      ctx.fillStyle = '#f2ead8';
      ctx.fillRect(1, 7, 2, 2);
      ctx.fillStyle = '#241a15';
      ctx.fillRect(4, 7, 1, 1);
    }),
    bird: makePair((ctx, f) => {
      ctx.fillStyle = '#70c8ff';
      ctx.fillRect(5, 6, 6, 4);
      ctx.fillStyle = '#3f95d1';
      if (f === 0) {
        ctx.fillRect(4, 3, 5, 3);
        ctx.fillRect(8, 2, 4, 4);
      } else {
        ctx.fillRect(4, 8, 5, 4);
        ctx.fillRect(8, 7, 4, 3);
      }
      ctx.fillStyle = '#eef7ff';
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillStyle = '#f5c451';
      ctx.fillRect(3, 7, 2, 1);
      ctx.fillStyle = '#1d2733';
      ctx.fillRect(5, 6, 1, 1);
    }),
    fish: makePair((ctx, f) => {
      ctx.fillStyle = '#42bfa8';
      ctx.fillRect(4, 6, 7, 4);
      ctx.fillRect(5, 5, 5, 6);
      ctx.fillStyle = '#9ef5e8';
      ctx.fillRect(5, 7, 5, 2);
      // Tail
      ctx.fillStyle = '#2d9e8b';
      ctx.fillRect(11, 6 + (f ? 1 : 0), 2, 3);
      ctx.fillRect(13, 5 + f, 1, 5 - f);
      ctx.fillStyle = '#16383b';
      ctx.fillRect(5, 6, 1, 1);
    }),
    cow: makePair((ctx, f) => {
      ctx.fillStyle = '#3a3532';
      ctx.fillRect(4 + f, 11, 2, 3); ctx.fillRect(7 - f, 11, 2, 3);
      ctx.fillRect(10 - f, 11, 2, 3); ctx.fillRect(12 + f, 11, 1, 3);
      ctx.fillStyle = '#f4f0e8';
      ctx.fillRect(3, 5, 11, 6);
      ctx.fillStyle = '#3a3532';
      ctx.fillRect(5, 5, 3, 3);
      ctx.fillRect(9, 7, 3, 3);
      // Head, snout & horns
      ctx.fillStyle = '#f4f0e8';
      ctx.fillRect(1, 4, 4, 4);
      ctx.fillStyle = '#e8a2a8';
      ctx.fillRect(1, 7, 3, 2);
      ctx.fillStyle = '#d4c19a';
      ctx.fillRect(1, 2, 1, 2); ctx.fillRect(4, 2, 1, 2);
      ctx.fillStyle = '#241e1b';
      ctx.fillRect(2, 5, 1, 1);
    }),
    pig: makePair((ctx, f) => {
      ctx.fillStyle = '#cf747e';
      ctx.fillRect(4 + f, 10, 1, 3); ctx.fillRect(6 - f, 10, 1, 3);
      ctx.fillRect(10 - f, 10, 1, 3); ctx.fillRect(12 + f, 10, 1, 3);
      ctx.fillStyle = '#f4a7ae';
      ctx.fillRect(3, 6, 10, 5);
      ctx.fillStyle = '#f7c1c6';
      ctx.fillRect(4, 5, 8, 2);
      ctx.fillStyle = '#d87782';
      ctx.fillRect(1, 7, 2, 2);
      ctx.fillStyle = '#291c1e';
      ctx.fillRect(4, 7, 1, 1);
    }),
    chicken: makePair((ctx, f) => {
      ctx.fillStyle = '#e89038';
      ctx.fillRect(6 + f, 11, 1, 2); ctx.fillRect(9 - f, 11, 1, 2);
      ctx.fillStyle = '#f7e58d';
      ctx.fillRect(5, 7, 7, 4);
      ctx.fillStyle = '#fff5bf';
      ctx.fillRect(4, 5, 4, 4);
      ctx.fillStyle = '#e04f4f';
      ctx.fillRect(5, 3, 2, 2);
      ctx.fillStyle = '#e89038';
      ctx.fillRect(2, 6, 2, 1);
      ctx.fillStyle = '#241d17';
      ctx.fillRect(5, 5, 1, 1);
    }),
  };
}

function shiftHex(hex, delta) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(parseInt(hex.slice(1, 3), 16) + delta);
  const g = clamp(parseInt(hex.slice(3, 5), 16) + delta);
  const b = clamp(parseInt(hex.slice(5, 7), 16) + delta);
  return `rgb(${r},${g},${b})`;
}

const humanSpriteCache = new Map();

function drawHumanUniformBody(ctx, job, baseColor, lightColor, darkColor, skin, armShiftR, armShiftL) {
  const fillArms = (sleeveCol) => {
    ctx.fillStyle = sleeveCol;
    ctx.fillRect(4, 6 + armShiftL, 1, 3);
    ctx.fillRect(11, 6 + armShiftR, 1, 3);
    ctx.fillStyle = skin;
    ctx.fillRect(4, 9 + armShiftL, 1, 1);
    ctx.fillRect(11, 9 + armShiftR, 1, 1);
  };

  if (job === 'farmer') {
    // Cream linen shirt with village-colored overalls & shoulder straps
    ctx.fillStyle = '#efe5cf';
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 8, 6, 2);
    ctx.fillRect(6, 6, 1, 2);
    ctx.fillRect(9, 6, 1, 2);
    ctx.fillStyle = darkColor;
    ctx.fillRect(9, 8, 2, 2);
    fillArms('#dfd3ba');
  } else if (job === 'hunter') {
    // Dark leather tunic with village-colored shoulder cloak & diagonal strap
    ctx.fillStyle = '#5c402b';
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = '#3f2b1c';
    ctx.fillRect(9, 6, 2, 4);
    ctx.fillStyle = baseColor;
    ctx.fillRect(4, 5, 8, 2);
    ctx.fillRect(4, 7, 2, 3);
    ctx.fillStyle = lightColor;
    ctx.fillRect(5, 5, 5, 1);
    ctx.fillStyle = '#2d1e14';
    ctx.fillRect(6, 7, 1, 1);
    ctx.fillRect(7, 8, 1, 1);
    ctx.fillRect(8, 9, 1, 1);
    fillArms(darkColor);
  } else if (job === 'forager') {
    // Village-colored vest over cream shirt + satchel belt
    ctx.fillStyle = '#efe5cf';
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 2, 4);
    ctx.fillRect(9, 6, 2, 4);
    ctx.fillStyle = '#5a3e28';
    ctx.fillRect(5, 9, 6, 1);
    ctx.fillStyle = '#b48753';
    ctx.fillRect(10, 8, 1, 2);
    fillArms('#dfd3ba');
  } else if (job === 'fisher') {
    // Village-colored striped sailor tunic with white collar & dark cuffs
    ctx.fillStyle = '#f2ede2';
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 7, 6, 1);
    ctx.fillRect(5, 9, 6, 1);
    ctx.fillStyle = darkColor;
    ctx.fillRect(9, 7, 2, 1);
    ctx.fillRect(9, 9, 2, 1);
    fillArms(darkColor);
  } else if (job === 'guard') {
    // Steel chestplate trim with village-colored tabard surcoat & cape
    ctx.fillStyle = '#9aa6b5';
    ctx.fillRect(5, 6, 6, 2);
    ctx.fillStyle = baseColor;
    ctx.fillRect(6, 6, 4, 4);
    ctx.fillStyle = lightColor;
    ctx.fillRect(7, 6, 2, 3);
    ctx.fillStyle = '#2d3540';
    ctx.fillRect(5, 8, 6, 1);
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(7, 8, 2, 1);
    fillArms('#737f8e');
  } else if (job === 'miner') {
    // Dark charcoal overalls over heavy village-colored work shirt & brass buckle
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 2);
    ctx.fillStyle = '#3c424c';
    ctx.fillRect(5, 8, 6, 2);
    ctx.fillRect(6, 6, 1, 2);
    ctx.fillRect(9, 6, 1, 2);
    ctx.fillStyle = '#d9b44a';
    ctx.fillRect(7, 8, 2, 1);
    fillArms(darkColor);
  } else if (job === 'builder') {
    // Village-colored worker tunic with diagonal leather tool belt & waist apron
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = darkColor;
    ctx.fillRect(9, 6, 2, 4);
    ctx.fillStyle = '#9c6e44';
    ctx.fillRect(5, 8, 6, 2);
    ctx.fillStyle = '#47301e';
    ctx.fillRect(5, 6, 1, 1);
    ctx.fillRect(6, 7, 1, 1);
    ctx.fillRect(7, 8, 1, 1);
    fillArms(darkColor);
  } else if (job === 'crafter') {
    // Dark leather smithing apron over village-colored sleeves & scarf
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 1);
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(5, 7, 6, 3);
    ctx.fillStyle = '#3d2817';
    ctx.fillRect(9, 7, 2, 3);
    ctx.fillStyle = '#e8c15a';
    ctx.fillRect(7, 7, 2, 1);
    fillArms(baseColor);
  } else if (job === 'merchant') {
    // Rich village-colored long coat with golden vertical trim & cream collar
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 5);
    ctx.fillStyle = darkColor;
    ctx.fillRect(9, 6, 2, 5);
    ctx.fillStyle = '#f2ede2';
    ctx.fillRect(6, 6, 4, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(7, 7, 2, 4);
    fillArms(darkColor);
  } else if (job === 'healer') {
    // White apothecary robe with village-colored shoulder mantle & waist sash
    ctx.fillStyle = '#f2f7fc';
    ctx.fillRect(5, 6, 6, 5);
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 1);
    ctx.fillRect(5, 9, 6, 1);
    ctx.fillStyle = '#e85d5d';
    ctx.fillRect(7, 7, 2, 1);
    fillArms('#d4e0eb');
  } else {
    // Classic village-colored tunic with leather belt
    ctx.fillStyle = baseColor;
    ctx.fillRect(5, 6, 6, 4);
    ctx.fillStyle = darkColor;
    ctx.fillRect(9, 6, 2, 4);
    ctx.fillStyle = '#47301e';
    ctx.fillRect(5, 9, 6, 1);
    ctx.fillStyle = '#e8c15a';
    ctx.fillRect(7, 9, 2, 1);
    fillArms(darkColor);
  }
}

/**
 * Returns a cached 16x16 human sprite wearing a distinct job uniform tinted with its village color.
 */
export function getHumanSprite(variant, job, civColor, frameIdx) {
  const v = (((variant | 0) % 4) + 4) % 4;
  const f = frameIdx ? 1 : 0;
  const jobKey = job || 'none';
  const colorKey = civColor || 'free';
  const key = `${v}:${jobKey}:${colorKey}:${f}`;
  const cached = humanSpriteCache.get(key);
  if (cached) return cached;

  const palette = HUMAN_VARIANTS[v];
  const baseColor = civColor || '#a68f72';
  const lightColor = civColor ? shiftHex(civColor, 34) : '#c2ab8e';
  const darkColor = civColor ? shiftHex(civColor, -42) : '#7d6a53';

  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d');
  const legShift = f === 1 ? 1 : -1;

  // Boots & striding legs
  ctx.fillStyle = '#241b16';
  ctx.fillRect(5 + (legShift > 0 ? 1 : 0), 13, 2, 2);
  ctx.fillRect(9 - (legShift > 0 ? 1 : 0), 13, 2, 2);
  ctx.fillStyle = jobKey === 'miner' ? '#363c46' : palette.pants;
  ctx.fillRect(5 + (legShift > 0 ? 1 : 0), 10, 2, 3);
  ctx.fillRect(9 - (legShift > 0 ? 1 : 0), 10, 2, 3);

  drawHumanUniformBody(ctx, civColor ? jobKey : 'none', baseColor, lightColor, darkColor, palette.skin, f === 0 ? 1 : 0, f === 1 ? 1 : 0);

  // Neck, face & eyes
  ctx.fillStyle = palette.skin;
  ctx.fillRect(6, 3, 4, 3);
  ctx.fillRect(5, 3, 6, 2);
  ctx.fillStyle = '#241c18';
  ctx.fillRect(7, 4, 1, 1);
  ctx.fillRect(9, 4, 1, 1);

  // Hair cap (hunter wears subtle village hood edge)
  ctx.fillStyle = (civColor && jobKey === 'hunter') ? darkColor : palette.hair;
  ctx.fillRect(5, 1, 6, 2);
  ctx.fillRect(5, 2, 1, 2);
  ctx.fillRect(10, 2, 1, 1);

  const out = addOutline(c, 'rgba(18, 22, 28, 0.78)');
  humanSpriteCache.set(key, out);
  return out;
}

/**
 * Builds high-detail 16x16 procedural sprite sheets once on startup.
 */
export function createSpriteBank() {
  const sprites = {
    human: HUMAN_VARIANTS.map((pal) => [drawHumanFrame(pal, 0), drawHumanFrame(pal, 1)]),
    ...createAnimalSprites(),
  };
  return sprites;
}

function tileHash(tx, ty) {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function isWater(t) {
  return t === TERRAIN.DEEP_WATER || t === TERRAIN.SHALLOW_WATER;
}

function drawMineralOverlay(ctx, px, py, h, mineralId, mineralAmount) {
  const info = MINERAL_BY_ID[mineralId];
  if (!info || mineralAmount <= 0) return;
  const maxRef = info.maxReserve || 40;
  const rich = mineralAmount >= maxRef * 0.55;
  const ox = 2 + (h % 4);
  const oy = 3 + ((h >> 4) % 4);

  if (mineralId === MINERAL.CRYSTAL) {
    ctx.fillStyle = 'rgba(18, 28, 42, 0.35)';
    ctx.fillRect(px + ox - 1, py + oy + 5, 9, 3);
    ctx.fillStyle = info.color;
    ctx.fillRect(px + ox + 2, py + oy - 1, 3, 7);
    ctx.fillRect(px + ox, py + oy + 2, 2, 4);
    if (rich) ctx.fillRect(px + ox + 5, py + oy + 1, 2, 5);
    ctx.fillStyle = info.sparkColor;
    ctx.fillRect(px + ox + 3, py + oy, 1, 3);
    if (rich) ctx.fillRect(px + ox + 6, py + oy + 2, 1, 2);
    return;
  }

  if (mineralId === MINERAL.COAL) {
    ctx.fillStyle = '#20252b';
    ctx.fillRect(px + ox, py + oy + 1, 8, 6);
    ctx.fillStyle = info.color;
    ctx.fillRect(px + ox + 1, py + oy, 6, 5);
    ctx.fillStyle = info.sparkColor;
    ctx.fillRect(px + ox + 2, py + oy + 1, 2, 1);
    return;
  }

  // Stone, Copper, Iron, Gold rocky outcrops
  ctx.fillStyle = 'rgba(15, 20, 26, 0.3)';
  ctx.fillRect(px + ox - 1, py + oy + 5, 9, 2);
  ctx.fillStyle = '#3f4752';
  ctx.fillRect(px + ox, py + oy + 1, 7, 5);
  ctx.fillRect(px + ox + 1, py + oy, 5, 1);
  ctx.fillStyle = '#5c6673';
  ctx.fillRect(px + ox + 1, py + oy + 1, 4, 2);
  ctx.fillStyle = info.color;
  ctx.fillRect(px + ox + 1, py + oy + 2, 3, 2);
  if (rich) ctx.fillRect(px + ox + 4, py + oy + 3, 2, 2);
  ctx.fillStyle = info.sparkColor;
  ctx.fillRect(px + ox + 2, py + oy + 2, 1, 1);
}

function drawBridgeOnTile(ctx, worldMap, tx, ty, px, py) {
  const isSolid = (x, y) => (worldMap.inBounds(x, y)
    ? (!isWater(worldMap.getTile(x, y)) || worldMap.hasBridge(x, y))
    : false);
  const vertical = (isSolid(tx, ty - 1) || isSolid(tx, ty + 1)) && !(isSolid(tx - 1, ty) && isSolid(tx + 1, ty));

  if (vertical) {
    ctx.fillStyle = 'rgba(10, 24, 40, 0.38)';
    ctx.fillRect(px + 4, py, 10, TILE_SIZE);
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(px + 3, py, 10, TILE_SIZE);
    for (let y = 1; y < TILE_SIZE; y += 3) {
      ctx.fillStyle = (y & 1) ? '#9c6e44' : '#8d623b';
      ctx.fillRect(px + 4, py + y, 8, 2);
    }
    ctx.fillStyle = '#6f4829';
    ctx.fillRect(px + 3, py, 2, TILE_SIZE);
    ctx.fillRect(px + 11, py, 2, TILE_SIZE);
    ctx.fillStyle = '#c49668';
    ctx.fillRect(px + 3, py, 1, TILE_SIZE);
    ctx.fillRect(px + 11, py, 1, TILE_SIZE);
    ctx.fillStyle = '#3f2818';
    ctx.fillRect(px + 3, py + 1, 2, 2); ctx.fillRect(px + 11, py + 1, 2, 2);
    ctx.fillRect(px + 3, py + 13, 2, 2); ctx.fillRect(px + 11, py + 13, 2, 2);
  } else {
    ctx.fillStyle = 'rgba(10, 24, 40, 0.38)';
    ctx.fillRect(px, py + 4, TILE_SIZE, 10);
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(px, py + 3, TILE_SIZE, 10);
    for (let x = 1; x < TILE_SIZE; x += 3) {
      ctx.fillStyle = (x & 1) ? '#9c6e44' : '#8d623b';
      ctx.fillRect(px + x, py + 4, 2, 8);
    }
    ctx.fillStyle = '#6f4829';
    ctx.fillRect(px, py + 3, TILE_SIZE, 2);
    ctx.fillRect(px, py + 11, TILE_SIZE, 2);
    ctx.fillStyle = '#c49668';
    ctx.fillRect(px, py + 3, TILE_SIZE, 1);
    ctx.fillRect(px, py + 11, TILE_SIZE, 1);
    ctx.fillStyle = '#3f2818';
    ctx.fillRect(px + 1, py + 3, 2, 2); ctx.fillRect(px + 13, py + 3, 2, 2);
    ctx.fillRect(px + 1, py + 11, 2, 2); ctx.fillRect(px + 13, py + 11, 2, 2);
  }
}

/**
 * Draws a finely textured 16x16 terrain tile with smooth shorelines, mineral veins, and bridges.
 */
export function drawTileGround(ctx, worldMap, tx, ty) {
  const idx = worldMap.index(tx, ty);
  const terrainId = worldMap.tiles[idx];
  const foodRatio = worldMap.food[idx] > 0 ? worldMap.food[idx] / 75 : 0;
  const mineralId = worldMap.mineralType[idx];
  const mineralAmount = worldMap.mineralAmount[idx];
  const hasBridge = worldMap.bridges[idx] === 1;

  const px = tx * TILE_SIZE;
  const py = ty * TILE_SIZE;
  const info = TERRAIN_DATA[terrainId] || TERRAIN_DATA[TERRAIN.GRASS];
  const h = tileHash(tx, ty);

  const nT = worldMap.getTile(tx, ty - 1);
  const sT = worldMap.getTile(tx, ty + 1);
  const eT = worldMap.getTile(tx + 1, ty);
  const wT = worldMap.getTile(tx - 1, ty);

  ctx.fillStyle = info.baseColors[h % info.baseColors.length];
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  // Subtle multi-patch micro-variation to break up grid uniformity
  ctx.fillStyle = info.baseColors[(h + 1) % info.baseColors.length];
  ctx.fillRect(px + ((h >> 3) & 7), py + ((h >> 6) & 7), 7, 6);
  ctx.fillStyle = info.baseColors[(h + 2) % info.baseColors.length];
  ctx.fillRect(px + ((h >> 9) & 7), py + ((h >> 12) & 7), 5, 5);

  if (terrainId === TERRAIN.DEEP_WATER || terrainId === TERRAIN.SHALLOW_WATER) {
    // Organic water ripples
    ctx.fillStyle = terrainId === TERRAIN.DEEP_WATER ? 'rgba(48, 118, 168, 0.36)' : 'rgba(84, 178, 224, 0.32)';
    if ((h & 3) < 2) ctx.fillRect(px + (h % 8) + 1, py + ((h >> 3) % 10) + 2, 5, 1);
    if ((h & 7) < 3) ctx.fillRect(px + ((h >> 5) % 8) + 2, py + ((h >> 8) % 9) + 4, 4, 1);

    // Coastal shallow foam against land neighbors
    if (terrainId === TERRAIN.SHALLOW_WATER) {
      ctx.fillStyle = 'rgba(218, 240, 250, 0.42)';
      if (!isWater(nT)) ctx.fillRect(px, py, TILE_SIZE, 2);
      if (!isWater(sT)) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
      if (!isWater(wT)) ctx.fillRect(px, py, 2, TILE_SIZE);
      if (!isWater(eT)) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);
    } else {
      // Soft transition gradient from deep water into shallow water
      ctx.fillStyle = 'rgba(46, 120, 162, 0.35)';
      if (nT === TERRAIN.SHALLOW_WATER) ctx.fillRect(px, py, TILE_SIZE, 3);
      if (sT === TERRAIN.SHALLOW_WATER) ctx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
      if (wT === TERRAIN.SHALLOW_WATER) ctx.fillRect(px, py, 3, TILE_SIZE);
      if (eT === TERRAIN.SHALLOW_WATER) ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE);
    }

    if (hasBridge) {
      drawBridgeOnTile(ctx, worldMap, tx, ty, px, py);
    }
    return;
  }

  // Organic edge feathering where grass/forest meets sand
  if (terrainId === TERRAIN.GRASS || terrainId === TERRAIN.FOREST) {
    ctx.fillStyle = 'rgba(209, 187, 130, 0.42)';
    if (nT === TERRAIN.SAND) ctx.fillRect(px, py, TILE_SIZE, 2);
    if (sT === TERRAIN.SAND) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
    if (wT === TERRAIN.SAND) ctx.fillRect(px, py, 2, TILE_SIZE);
    if (eT === TERRAIN.SAND) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);
  }

  // Foothill cliff drop shadow & tiny scree pebbles south of mountain cliffs
  if ((terrainId === TERRAIN.GRASS || terrainId === TERRAIN.FOREST || terrainId === TERRAIN.SAND) && nT === TERRAIN.MOUNTAIN) {
    ctx.fillStyle = 'rgba(36, 42, 50, 0.30)';
    ctx.fillRect(px, py, TILE_SIZE, 2);
    ctx.fillStyle = '#5c6572';
    ctx.fillRect(px + ((h >> 2) % 10) + 1, py + 2, 2, 1);
    ctx.fillRect(px + ((h >> 6) % 9) + 4, py + 3, 2, 1);
    ctx.fillStyle = '#8b94a0';
    ctx.fillRect(px + ((h >> 4) % 11) + 2, py + 2, 1, 1);
  }

  if (terrainId === TERRAIN.SAND) {
    ctx.fillStyle = 'rgba(176, 148, 86, 0.45)';
    ctx.fillRect(px + ((h >> 2) % 12) + 1, py + ((h >> 5) % 12) + 1, 2, 1);
    ctx.fillRect(px + ((h >> 7) % 11) + 2, py + ((h >> 10) % 11) + 2, 1, 1);
    ctx.fillStyle = 'rgba(240, 224, 178, 0.45)';
    ctx.fillRect(px + ((h >> 4) % 11) + 1, py + ((h >> 9) % 11) + 1, 2, 1);
    // Wet darker shoreline sand
    ctx.fillStyle = 'rgba(138, 114, 66, 0.32)';
    if (isWater(nT)) ctx.fillRect(px, py, TILE_SIZE, 2);
    if (isWater(sT)) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
    if (isWater(wT)) ctx.fillRect(px, py, 2, TILE_SIZE);
    if (isWater(eT)) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);
  } else if (terrainId === TERRAIN.GRASS) {
    // Soft blades & wildflowers
    ctx.fillStyle = 'rgba(66, 128, 52, 0.5)';
    ctx.fillRect(px + (h % 11) + 2, py + ((h >> 3) % 10) + 3, 1, 3);
    ctx.fillRect(px + ((h >> 6) % 11) + 2, py + ((h >> 9) % 10) + 2, 1, 2);
    ctx.fillStyle = 'rgba(128, 194, 88, 0.4)';
    ctx.fillRect(px + ((h >> 4) % 10) + 3, py + ((h >> 7) % 10) + 3, 1, 2);
    if (foodRatio > 0.35) {
      ctx.fillStyle = (h & 1) ? '#f0cf5d' : '#fff3b8';
      ctx.fillRect(px + ((h >> 6) % 10) + 3, py + ((h >> 11) % 10) + 2, 2, 2);
      if (foodRatio > 0.55) {
        ctx.fillStyle = '#e89d4a';
        ctx.fillRect(px + ((h >> 2) % 9) + 3, py + ((h >> 8) % 9) + 3, 1, 1);
      }
    }
  } else if (terrainId === TERRAIN.FOREST) {
    // Rich dappled mossy forest floor with subtle tiny ferns so sparse trees look lush
    ctx.fillStyle = 'rgba(32, 74, 38, 0.55)';
    ctx.fillRect(px + ((h >> 2) % 8) + 2, py + ((h >> 5) % 8) + 2, 6, 5);
    ctx.fillStyle = 'rgba(72, 126, 62, 0.42)';
    ctx.fillRect(px + ((h >> 8) % 10) + 2, py + ((h >> 10) % 10) + 2, 4, 3);
    if ((h & 3) === 0) {
      ctx.fillStyle = '#285e31';
      ctx.fillRect(px + ((h >> 4) % 9) + 3, py + ((h >> 7) % 9) + 4, 4, 2);
      ctx.fillStyle = '#4e964a';
      ctx.fillRect(px + ((h >> 4) % 9) + 4, py + ((h >> 7) % 9) + 3, 2, 2);
    }
  } else if (terrainId === TERRAIN.MOUNTAIN) {
    // Connected grey rocky mountain massif (neighbor-aware pixel strata & cliffs, zero spiky cones)
    const nM = nT === TERRAIN.MOUNTAIN;
    const sM = sT === TERRAIN.MOUNTAIN;
    const eM = eT === TERRAIN.MOUNTAIN;
    const wM = wT === TERRAIN.MOUNTAIN;
    const nwM = worldMap.getTile(tx - 1, ty - 1) === TERRAIN.MOUNTAIN;
    const neM = worldMap.getTile(tx + 1, ty - 1) === TERRAIN.MOUNTAIN;
    const swM = worldMap.getTile(tx - 1, ty + 1) === TERRAIN.MOUNTAIN;
    const seM = worldMap.getTile(tx + 1, ty + 1) === TERRAIN.MOUNTAIN;
    const cardinalCount = (nM ? 1 : 0) + (sM ? 1 : 0) + (eM ? 1 : 0) + (wM ? 1 : 0);
    const allEight = cardinalCount === 4 && nwM && neM && swM && seM;

    if (allEight) {
      // Deep interior alpine rock peak with organic stepped snow dusting
      ctx.fillStyle = (h & 1) ? '#a4aeb9' : '#9aa4b0';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#cfd8e2';
      ctx.fillRect(px + ((h >> 2) % 6) + 1, py + ((h >> 5) % 5) + 1, 9, 6);
      ctx.fillRect(px + ((h >> 4) % 5) + 4, py + ((h >> 8) % 6) + 6, 7, 5);
      ctx.fillStyle = '#e5edf5';
      ctx.fillRect(px + ((h >> 3) % 5) + 2, py + ((h >> 7) % 4) + 2, 6, 4);
      ctx.fillStyle = '#737d89';
      ctx.fillRect(px + ((h >> 6) % 10) + 1, py + ((h >> 9) % 10) + 3, 3, 1);
    } else if (cardinalCount === 4) {
      // Interior highland ridge
      ctx.fillStyle = (h & 1) ? '#87919e' : '#959fab';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#b0bac5';
      ctx.fillRect(px + ((h >> 2) % 7) + 1, py + ((h >> 5) % 6) + 2, 7, 2);
      ctx.fillRect(px + ((h >> 7) % 6) + 3, py + ((h >> 9) % 6) + 8, 6, 2);
      ctx.fillStyle = '#59626e';
      ctx.fillRect(px + ((h >> 3) % 10) + 2, py + ((h >> 6) % 10) + 4, 4, 1);
      ctx.fillRect(px + ((h >> 8) % 9) + 1, py + ((h >> 10) % 9) + 3, 2, 2);
    } else {
      // Outer slate-grey rocky slope
      ctx.fillStyle = (h & 1) ? '#68717c' : '#737d89';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#525a66';
      ctx.fillRect(px + ((h >> 2) % 8) + 1, py + ((h >> 5) % 8) + 1, 6, 3);
      ctx.fillRect(px + ((h >> 7) % 8) + 2, py + ((h >> 10) % 7) + 6, 5, 3);
      ctx.fillStyle = '#858f9c';
      ctx.fillRect(px + ((h >> 3) % 9) + 1, py + ((h >> 6) % 8) + 2, 5, 2);
      ctx.fillRect(px + ((h >> 9) % 8) + 3, py + ((h >> 11) % 7) + 7, 4, 2);
      ctx.fillStyle = '#454d58';
      ctx.fillRect(px + ((h >> 4) % 11) + 2, py + ((h >> 8) % 10) + 3, 3, 1);
      ctx.fillRect(px + ((h >> 1) % 11) + 1, py + ((h >> 12) % 9) + 5, 1, 3);
    }

    // Neighbor-aware 3D cliff & bevel edges
    if (!nM) {
      ctx.fillStyle = '#a8b2be';
      ctx.fillRect(px, py, TILE_SIZE, 2);
      ctx.fillStyle = '#c0cad4';
      ctx.fillRect(px + (wM ? 0 : 2), py, TILE_SIZE - (wM ? 0 : 2) - (eM ? 0 : 2), 1);
    }
    if (!wM) {
      ctx.fillStyle = '#939da9';
      ctx.fillRect(px, py, 2, TILE_SIZE);
    }
    if (!eM) {
      ctx.fillStyle = '#4b5360';
      ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE);
    }
    if (!sM) {
      // Exposed steep southern rock cliff face
      ctx.fillStyle = '#4b5360';
      ctx.fillRect(px, py + 12, TILE_SIZE, 2);
      ctx.fillStyle = '#3b424d';
      ctx.fillRect(px, py + 14, TILE_SIZE, 1);
      ctx.fillStyle = '#2a3038';
      ctx.fillRect(px, py + 15, TILE_SIZE, 1);
      ctx.fillStyle = '#2f353f';
      for (let cx = 2; cx < TILE_SIZE - 1; cx += 4) {
        ctx.fillRect(px + cx + ((h + cx) & 1), py + 12, 1, 3);
      }
    }
  }

  if (mineralId > 0 && mineralAmount > 0) {
    drawMineralOverlay(ctx, px, py, h, mineralId, mineralAmount);
  }
}

function drawPixelBlob(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function buildBroadleafTree(pal, lobes, trunkH = 12, trunkW = 4) {
  const c = makeCanvas(32, 36);
  const ctx = c.getContext('2d');
  const cx = 16;
  const baseY = 32;

  // Trunk & roots
  ctx.fillStyle = pal.trunkDark;
  ctx.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH, trunkW, trunkH);
  ctx.fillRect(cx - Math.floor(trunkW / 2) - 1, baseY - 2, trunkW + 2, 2);
  ctx.fillStyle = pal.trunkLight;
  ctx.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH, Math.max(1, Math.floor(trunkW / 2)), trunkH - 1);

  // Irregular stepped foliage lobes (dark base -> mid -> sunlit highlight)
  for (const [lx, ly, rx, ry] of lobes) {
    drawPixelBlob(ctx, cx + lx, baseY - trunkH + ly, rx, ry, pal.leafDark);
  }
  for (const [lx, ly, rx, ry] of lobes) {
    drawPixelBlob(ctx, cx + lx - 0.8, baseY - trunkH + ly - 1.2, rx * 0.82, ry * 0.8, pal.leafMid);
  }
  for (const [lx, ly, rx, ry] of lobes) {
    if (ly <= 1) {
      drawPixelBlob(ctx, cx + lx - 1.4, baseY - trunkH + ly - 2.3, rx * 0.48, ry * 0.45, pal.leafLight);
    }
  }
  return addOutline(c, 'rgba(18, 26, 20, 0.82)');
}

/**
 * Generates 5 varied organic 32x36 pixel-art tree sprites for non-grid woodland rendering.
 */
export function createTreeSprites() {
  const oakPal = { trunkDark: '#593b27', trunkLight: '#855c3e', leafDark: '#1f4f28', leafMid: '#377d3f', leafLight: '#68b056' };
  const olivePal = { trunkDark: '#5e4630', trunkLight: '#8a6c4c', leafDark: '#5e6132', leafMid: '#8b8f48', leafLight: '#bfc265' };
  const emeraldPal = { trunkDark: '#4f3524', trunkLight: '#755038', leafDark: '#1a4526', leafMid: '#2d753d', leafLight: '#58ad58' };
  const pinePal = { trunkDark: '#4d3221', trunkLight: '#704b33', leafDark: '#173824', leafMid: '#285c38', leafLight: '#498c53' };

  const oak = buildBroadleafTree(oakPal, [
    [-6, -3, 5.5, 4.5], [5.5, -2, 5.5, 4.2], [-2, -8, 6.5, 5], [3.5, -7, 5, 4.5], [0, -1, 6.5, 4.2],
  ], 11, 4);

  const olive = buildBroadleafTree(olivePal, [
    [-6.5, -5, 5.5, 4.2], [5, -4, 5.8, 4.4], [-1, -10, 6.2, 4.5], [3, -9, 4.5, 4], [0, -3, 6.8, 4],
  ], 13, 4);

  const emerald = buildBroadleafTree(emeraldPal, [
    [-7, -2, 5.2, 4.2], [6.5, -2.5, 5.2, 4], [-3.5, -7.5, 6, 4.8], [4, -7.5, 5.5, 4.5], [0, -11, 5, 3.8], [0, -2, 6, 4],
  ], 12, 4);

  // Organic stepped conifer/pine
  const pine = (() => {
    const c = makeCanvas(32, 36);
    const ctx = c.getContext('2d');
    const cx = 16;
    const baseY = 32;
    ctx.fillStyle = pinePal.trunkDark;
    ctx.fillRect(cx - 2, baseY - 8, 4, 8);
    ctx.fillStyle = pinePal.trunkLight;
    ctx.fillRect(cx - 2, baseY - 8, 2, 7);
    const tiers = [
      [0, -9, 9.5, 3.8],
      [-0.5, -14, 7.8, 3.8],
      [0.5, -19, 6.0, 3.5],
      [0, -23.5, 4.0, 3.2],
      [0, -27, 2.2, 2.5],
    ];
    for (const [tx, ty, rx, ry] of tiers) drawPixelBlob(ctx, cx + tx, baseY + ty, rx, ry, pinePal.leafDark);
    for (const [tx, ty, rx, ry] of tiers) drawPixelBlob(ctx, cx + tx - 0.8, baseY + ty - 1, rx * 0.78, ry * 0.72, pinePal.leafMid);
    for (const [tx, ty, rx, ry] of tiers) drawPixelBlob(ctx, cx + tx - 1.5, baseY + ty - 1.6, rx * 0.42, ry * 0.42, pinePal.leafLight);
    return addOutline(c, 'rgba(16, 24, 18, 0.82)');
  })();

  const sapling = buildBroadleafTree(olivePal, [
    [-4, -2, 4.2, 3.5], [3.8, -1.5, 4, 3.4], [0, -5.5, 5, 4],
  ], 9, 3);

  return [oak, olive, emerald, pine, sapling];
}

let _defaultTreeSprites = null;

/**
 * Returns render data for a living harvestable tree on tile (tx, ty), including sparse grassland trees.
 */
export function getTreeAtTile(worldMap, tx, ty) {
  if (!worldMap.inBounds(tx, ty)) return null;
  const idx = worldMap.index(tx, ty);
  const tType = worldMap.treeType ? worldMap.treeType[idx] : 0;
  if (tType <= 0 || (worldMap.treeWood && worldMap.treeWood[idx] <= 0)) return null;
  const h = tileHash(tx, ty);
  const h2 = tileHash(tx + 31, ty + 17);
  const spriteIdx = Math.max(0, Math.min(4, tType - 1));

  const jx = ((h >> 8) % 13) - 6;
  const jy = ((h >> 14) % 11) - 5;
  const px = tx * TILE_SIZE + 8 + jx;
  const baseY = ty * TILE_SIZE + 12 + jy;
  const foodRatio = worldMap.food[idx] > 0 ? worldMap.food[idx] / 75 : 0;

  return {
    spriteIdx,
    px,
    baseY,
    baseYTile: baseY / TILE_SIZE,
    hasBerries: foodRatio > 0.4 && spriteIdx !== 3 && (h2 % 3) === 0,
    flip: (h2 & 4) !== 0,
  };
}

/**
 * Draws an organic multi-tile tree onto a canvas using the shared tree sprite bank.
 */
export function drawForestTree(ctx, worldMap, tx, ty, treeSprites = null) {
  const tree = getTreeAtTile(worldMap, tx, ty);
  if (!tree) return;
  const bank = treeSprites || (_defaultTreeSprites || (_defaultTreeSprites = createTreeSprites()));
  const sp = bank[tree.spriteIdx] || bank[0];

  ctx.fillStyle = 'rgba(14, 24, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(tree.px + 1, tree.baseY + 1, 9, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(tree.px, tree.baseY);
  if (tree.flip) ctx.scale(-1, 1);
  ctx.drawImage(sp, -16, -32);
  ctx.restore();

  if (tree.hasBerries) {
    ctx.fillStyle = '#e85a5a';
    ctx.fillRect(tree.px - 4, tree.baseY - 17, 2, 2);
    ctx.fillRect(tree.px + 3, tree.baseY - 15, 2, 2);
  }
}

/**
 * Legacy helper kept for external compatibility.
 */
export function drawTilePixels(ctx, tx, ty, terrainId, foodRatio, mineralId = 0, mineralAmount = 0, hasBridge = false) {
  const dummyMap = {
    inBounds: () => false,
    index: () => 0,
    tiles: [terrainId],
    food: [foodRatio * 75],
    mineralType: [mineralId],
    mineralAmount: [mineralAmount],
    bridges: [hasBridge ? 1 : 0],
    getTile: () => terrainId,
    hasBridge: () => hasBridge,
  };
  drawTileGround(ctx, dummyMap, tx, ty);
}
