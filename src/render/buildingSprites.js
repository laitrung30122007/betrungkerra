// Crisp integer-grid pixel-art building sprites (no diagonal lineTo or vector ellipses).

const spriteCache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function shiftHex(hex, delta) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(parseInt(hex.slice(1, 3), 16) + delta);
  const g = clamp(parseInt(hex.slice(3, 5), 16) + delta);
  const b = clamp(parseInt(hex.slice(5, 7), 16) + delta);
  return `rgb(${r},${g},${b})`;
}

function addOutline(src, color = '#1b1d24') {
  const w = src.width;
  const h = src.height;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  const alphaAt = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? data[(y * w + x) * 4 + 3] : 0);

  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alphaAt(x, y) > 20) continue;
      if (
        alphaAt(x - 1, y) > 20
        || alphaAt(x + 1, y) > 20
        || alphaAt(x, y - 1) > 20
        || alphaAt(x, y + 1) > 20
      ) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.drawImage(src, 0, 0);
  return out;
}

/**
 * Draws a stepped pixel-art gable roof with sunlit left slope, shaded right slope, and shingle rows.
 */
function drawSteppedRoof(ctx, cx, topY, halfW, height, baseColor) {
  const light = shiftHex(baseColor, 34);
  const dark = shiftHex(baseColor, -40);
  const deeper = shiftHex(baseColor, -64);

  for (let row = 0; row < height; row++) {
    const rw = Math.max(1, Math.round((halfW * (row + 1)) / Math.max(1, height)));
    const y = topY + row;
    const isShingle = row > 1 && row < height - 1 && (row % 3 === 0);
    // Left sunlit slope
    ctx.fillStyle = isShingle ? shiftHex(baseColor, -14) : baseColor;
    ctx.fillRect(cx - rw, y, rw, 1);
    // Right shaded slope
    ctx.fillStyle = isShingle ? deeper : dark;
    ctx.fillRect(cx, y, rw, 1);
    // Crisp sunlit ridge/edge pixel
    ctx.fillStyle = light;
    ctx.fillRect(cx - rw, y, 1, 1);
    if (row <= 1) {
      ctx.fillRect(cx - 1, y, 2, 1);
    }
  }
  // Darkened eave trim row
  ctx.fillStyle = deeper;
  ctx.fillRect(cx - halfW, topY + height - 1, halfW * 2, 1);
  ctx.fillStyle = light;
  ctx.fillRect(cx - halfW, topY + height - 2, halfW, 1);
}

function drawStoneBase(ctx, x, y, w, h) {
  ctx.fillStyle = '#6f7987';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#8b95a3';
  for (let px = x + 1; px < x + w - 2; px += 4) {
    ctx.fillRect(px, y + 1, 2, 1);
  }
  ctx.fillStyle = '#535c68';
  for (let px = x + 3; px < x + w - 1; px += 5) {
    ctx.fillRect(px, y + h - 2, 2, 1);
  }
}

function drawWindow(ctx, x, y, w = 3, h = 3, glow = '#ffe082') {
  ctx.fillStyle = '#3b2618';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#fff5bd';
  ctx.fillRect(x, y, 1, 1);
}

function drawDoor(ctx, x, y, w = 5, h = 7) {
  ctx.fillStyle = '#2d1e15';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#5c3f28';
  ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), h - 1);
  ctx.fillStyle = '#8b6239';
  ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillStyle = '#d9b44a';
  ctx.fillRect(x + w - 2, y + Math.floor(h / 2), 1, 1);
}

function drawChimney(ctx, x, topY, h = 11) {
  ctx.fillStyle = '#7e8896';
  ctx.fillRect(x, topY, 4, h);
  ctx.fillStyle = '#5d6673';
  ctx.fillRect(x + 2, topY, 2, h);
  ctx.fillStyle = '#a4aeb8';
  ctx.fillRect(x - 1, topY, 6, 2);
  ctx.fillStyle = '#2c3138';
  ctx.fillRect(x + 1, topY - 1, 2, 1);
}

function drawBanner(ctx, x, topY, poleH, color) {
  ctx.fillStyle = '#eef5fc';
  ctx.fillRect(x, topY, 1, poleH);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, topY, 7, 4);
  ctx.fillStyle = shiftHex(color, 32);
  ctx.fillRect(x + 1, topY, 6, 1);
  ctx.fillStyle = shiftHex(color, -38);
  ctx.fillRect(x + 1, topY + 3, 5, 1);
  ctx.fillStyle = color;
  ctx.fillRect(x + 8, topY + 1, 1, 2);
}

function drawHouseLv1(variant, civColor) {
  const w = 28;
  const h = 24;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 14;
  const baseY = 20;
  const light = shiftHex(civColor, 34);
  const dark = shiftHex(civColor, -42);

  if (variant === 1) {
    // Domed yurt tent
    const rows = [
      [3, 10],
      [6, 11],
      [8, 12],
      [9, 13],
    ];
    for (const [rw, ry] of rows) {
      ctx.fillStyle = civColor;
      ctx.fillRect(cx - rw, ry, rw, 1);
      ctx.fillStyle = dark;
      ctx.fillRect(cx, ry, rw, 1);
    }
    ctx.fillStyle = light;
    ctx.fillRect(cx - 2, 9, 4, 1);
    ctx.fillStyle = '#e6d8be';
    ctx.fillRect(cx - 9, 14, 18, 6);
    ctx.fillStyle = '#cfc0a5';
    ctx.fillRect(cx, 14, 9, 6);
    ctx.fillStyle = '#8b5e36';
    ctx.fillRect(cx - 9, 14, 18, 1);
    ctx.fillStyle = '#2b1f16';
    ctx.fillRect(cx - 2, 16, 4, 4);
    ctx.fillStyle = '#4e3523';
    ctx.fillRect(cx - 2, 15, 4, 1);
  } else if (variant === 2) {
    // Lean-to shelter tent with timber posts & firewood
    ctx.fillStyle = '#5c3d22';
    ctx.fillRect(cx - 8, 12, 2, 8);
    ctx.fillRect(cx + 6, 14, 2, 6);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? civColor : dark;
      ctx.fillRect(cx - 9 + i, 10 + i, 15 - Math.floor(i * 0.4), 1);
    }
    ctx.fillStyle = light;
    ctx.fillRect(cx - 9, 10, 12, 1);
    ctx.fillStyle = '#2b1f16';
    ctx.fillRect(cx - 6, 15, 10, 5);
    ctx.fillStyle = '#9c6e44';
    ctx.fillRect(cx - 5, 18, 6, 2);
    // Tiny firewood logs on side
    ctx.fillStyle = '#6f4b2c';
    ctx.fillRect(cx + 5, 18, 4, 2);
    ctx.fillStyle = '#a47448';
    ctx.fillRect(cx + 6, 17, 2, 1);
  } else {
    // Classic A-frame peaked tent
    for (let row = 0; row < 12; row++) {
      const rw = Math.max(1, Math.round((row * 9) / 11));
      const y = 8 + row;
      ctx.fillStyle = civColor;
      ctx.fillRect(cx - rw, y, rw, 1);
      ctx.fillStyle = dark;
      ctx.fillRect(cx, y, rw, 1);
      ctx.fillStyle = light;
      ctx.fillRect(cx - rw, y, 1, 1);
    }
    ctx.fillStyle = '#5c3d22';
    ctx.fillRect(cx - 1, 7, 2, 2);
    // Dark triangular tent flap
    for (let row = 0; row < 6; row++) {
      const fw = Math.max(1, Math.round((row * 3) / 5));
      ctx.fillStyle = '#241a13';
      ctx.fillRect(cx - fw, 14 + row, fw * 2, 1);
    }
    // Rope stakes
    ctx.fillStyle = '#6c492a';
    ctx.fillRect(cx - 10, baseY - 1, 1, 2);
    ctx.fillRect(cx + 9, baseY - 1, 1, 2);
  }

  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawHouseLv2(variant, civColor) {
  const w = 36;
  const h = 38;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 18;
  const baseY = 34;

  if (variant === 1) {
    // L-porch awning wooden cottage
    drawStoneBase(ctx, cx - 12, baseY - 4, 24, 4);
    ctx.fillStyle = '#c49664';
    ctx.fillRect(cx - 11, baseY - 15, 22, 11);
    ctx.fillStyle = '#a47448';
    ctx.fillRect(cx + 2, baseY - 15, 9, 11);
    // Timber frame posts
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 11, baseY - 15, 2, 11);
    ctx.fillRect(cx + 9, baseY - 15, 2, 11);
    ctx.fillRect(cx + 1, baseY - 15, 1, 11);
    // Porch awning
    ctx.fillStyle = shiftHex(civColor, -24);
    ctx.fillRect(cx - 13, baseY - 10, 8, 2);
    ctx.fillStyle = '#5c3d22';
    ctx.fillRect(cx - 12, baseY - 8, 1, 8);
    ctx.fillRect(cx - 7, baseY - 8, 1, 8);
    drawDoor(ctx, cx - 3, baseY - 8, 5, 8);
    drawWindow(ctx, cx + 4, baseY - 12, 3, 3);
    // Flower box under window
    ctx.fillStyle = '#5a8f3e';
    ctx.fillRect(cx + 4, baseY - 8, 3, 1);
    ctx.fillStyle = '#e86868';
    ctx.fillRect(cx + 5, baseY - 9, 1, 1);
    drawSteppedRoof(ctx, cx, baseY - 29, 14, 15, civColor);
    drawWindow(ctx, cx - 1, baseY - 21, 2, 2);
  } else if (variant === 2) {
    // Taller 2-story timber loft house
    drawStoneBase(ctx, cx - 10, baseY - 4, 20, 4);
    ctx.fillStyle = '#8b5f39';
    ctx.fillRect(cx - 9, baseY - 12, 18, 8);
    ctx.fillStyle = '#d8cbb4';
    ctx.fillRect(cx - 11, baseY - 21, 22, 9);
    // Timber beams
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 11, baseY - 21, 2, 9);
    ctx.fillRect(cx + 9, baseY - 21, 2, 9);
    ctx.fillRect(cx - 11, baseY - 13, 22, 2);
    ctx.fillRect(cx - 1, baseY - 21, 2, 8);
    drawDoor(ctx, cx - 3, baseY - 7, 5, 7);
    drawWindow(ctx, cx - 7, baseY - 18, 3, 3);
    drawWindow(ctx, cx + 4, baseY - 18, 3, 3);
    drawSteppedRoof(ctx, cx, baseY - 33, 13, 13, civColor);
  } else {
    // Classic WorldBox-style cottage with stone chimney
    drawStoneBase(ctx, cx - 11, baseY - 4, 22, 4);
    ctx.fillStyle = '#d8cbb4';
    ctx.fillRect(cx - 10, baseY - 15, 14, 11);
    ctx.fillStyle = '#a47448';
    ctx.fillRect(cx + 4, baseY - 15, 6, 11);
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 10, baseY - 15, 2, 11);
    ctx.fillRect(cx + 3, baseY - 15, 2, 11);
    ctx.fillRect(cx + 8, baseY - 15, 2, 11);
    ctx.fillRect(cx - 10, baseY - 15, 20, 2);
    drawDoor(ctx, cx - 4, baseY - 8, 5, 8);
    drawWindow(ctx, cx + 5, baseY - 11, 3, 3);
    drawWindow(ctx, cx - 8, baseY - 11, 2, 3);
    drawChimney(ctx, cx - 11, baseY - 31, 13);
    drawSteppedRoof(ctx, cx, baseY - 29, 14, 15, civColor);
    drawWindow(ctx, cx - 1, baseY - 21, 2, 2);
  }

  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawHouseLv3(variant, civColor) {
  const w = 42;
  const h = 44;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 21;
  const baseY = 40;

  if (variant % 2 === 1) {
    // Corner-turret stone manor
    drawStoneBase(ctx, cx - 14, baseY - 12, 28, 12);
    ctx.fillStyle = '#e3d8c1';
    ctx.fillRect(cx - 12, baseY - 21, 24, 9);
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 12, baseY - 21, 2, 9);
    ctx.fillRect(cx + 10, baseY - 21, 2, 9);
    ctx.fillRect(cx - 12, baseY - 13, 24, 2);
    drawDoor(ctx, cx - 3, baseY - 9, 6, 9);
    drawWindow(ctx, cx - 9, baseY - 18, 3, 3);
    drawWindow(ctx, cx + 6, baseY - 18, 3, 3);
    drawSteppedRoof(ctx, cx - 2, baseY - 34, 14, 14, civColor);
    // Small stone corner turret on right
    ctx.fillStyle = '#8b95a2';
    ctx.fillRect(cx + 8, baseY - 28, 8, 28);
    ctx.fillStyle = '#626c78';
    ctx.fillRect(cx + 13, baseY - 28, 3, 28);
    drawWindow(ctx, cx + 10, baseY - 22, 2, 3);
    drawSteppedRoof(ctx, cx + 12, baseY - 36, 6, 9, shiftHex(civColor, -14));
  } else {
    // Half-timbered stone townhouse
    drawStoneBase(ctx, cx - 13, baseY - 11, 26, 11);
    ctx.fillStyle = '#e5dac4';
    ctx.fillRect(cx - 13, baseY - 21, 26, 10);
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 13, baseY - 21, 2, 10);
    ctx.fillRect(cx + 11, baseY - 21, 2, 10);
    ctx.fillRect(cx - 1, baseY - 21, 2, 10);
    ctx.fillRect(cx - 13, baseY - 12, 26, 2);
    drawDoor(ctx, cx - 4, baseY - 9, 8, 9);
    drawWindow(ctx, cx - 9, baseY - 18, 4, 3);
    drawWindow(ctx, cx + 5, baseY - 18, 4, 3);
    drawChimney(ctx, cx + 7, baseY - 35, 13);
    drawSteppedRoof(ctx, cx, baseY - 34, 16, 15, civColor);
    drawWindow(ctx, cx - 1, baseY - 26, 2, 3);
  }

  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawHall(level, civColor) {
  if (level <= 1) {
    // Level 1: Stone-ring campfire + totem banner pole (flames animated in renderer)
    const w = 34;
    const h = 34;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    const cx = 17;
    const baseY = 30;
    // Stone ring base
    ctx.fillStyle = '#535c68';
    ctx.fillRect(cx - 10, baseY - 5, 20, 4);
    ctx.fillRect(cx - 8, baseY - 6, 16, 6);
    ctx.fillStyle = '#8b94a0';
    for (const [ox, oy] of [[-9, -3], [-6, -5], [-1, -6], [5, -5], [8, -3], [4, -1], [-5, -1], [0, 0]]) {
      ctx.fillRect(cx + ox - 1, baseY + oy - 1, 3, 2);
    }
    // Crossed logs
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 6, baseY - 5, 12, 2);
    ctx.fillRect(cx - 3, baseY - 7, 6, 4);
    // Totem banner pole on left
    ctx.fillStyle = '#472f1e';
    ctx.fillRect(cx - 12, baseY - 26, 2, 22);
    drawBanner(ctx, cx - 10, baseY - 26, 6, civColor);
    return attachAnchor(addOutline(c), w, h, cx, baseY);
  }

  if (level === 2) {
    // Symmetrical twin-wing timber Great Hall with raised central tower
    const w = 52;
    const h = 52;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    const cx = 26;
    const baseY = 48;

    drawStoneBase(ctx, cx - 21, baseY - 4, 42, 4);
    ctx.fillStyle = '#a47448';
    ctx.fillRect(cx - 20, baseY - 18, 40, 14);
    ctx.fillStyle = '#8b5f39';
    ctx.fillRect(cx + 8, baseY - 18, 12, 14);
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 20, baseY - 18, 2, 14);
    ctx.fillRect(cx + 18, baseY - 18, 2, 14);
    drawSteppedRoof(ctx, cx - 13, baseY - 30, 11, 13, civColor);
    drawSteppedRoof(ctx, cx + 13, baseY - 30, 11, 13, civColor);
    // Central raised timber tower
    ctx.fillStyle = '#8b5f39';
    ctx.fillRect(cx - 8, baseY - 31, 16, 20);
    ctx.fillStyle = '#b48254';
    ctx.fillRect(cx - 10, baseY - 34, 20, 5);
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(cx - 10, baseY - 29, 20, 2);
    // Battlement notches on tower
    for (let px = -9; px <= 6; px += 5) {
      ctx.fillStyle = '#b48254';
      ctx.fillRect(cx + px, baseY - 36, 3, 2);
    }
    drawDoor(ctx, cx - 4, baseY - 11, 8, 11);
    drawWindow(ctx, cx - 16, baseY - 13, 3, 4);
    drawWindow(ctx, cx + 13, baseY - 13, 3, 4);
    drawWindow(ctx, cx - 4, baseY - 24, 3, 3);
    drawWindow(ctx, cx + 1, baseY - 24, 3, 3);
    drawBanner(ctx, cx - 1, baseY - 46, 11, civColor);
    return attachAnchor(addOutline(c), w, h, cx, baseY);
  }

  // Level 3: Stone Keep / Citadel
  const w = 56;
  const h = 60;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 28;
  const baseY = 56;

  drawStoneBase(ctx, cx - 23, baseY - 22, 46, 22);
  ctx.fillStyle = '#626c78';
  ctx.fillRect(cx + 12, baseY - 22, 11, 22);
  drawSteppedRoof(ctx, cx - 15, baseY - 35, 11, 14, civColor);
  drawSteppedRoof(ctx, cx + 15, baseY - 35, 11, 14, civColor);
  ctx.fillStyle = '#9aa5b4';
  ctx.fillRect(cx - 9, baseY - 38, 18, 26);
  ctx.fillStyle = '#737d8c';
  ctx.fillRect(cx + 4, baseY - 38, 5, 26);
  drawSteppedRoof(ctx, cx, baseY - 47, 11, 11, civColor);
  drawDoor(ctx, cx - 5, baseY - 12, 10, 12);
  drawWindow(ctx, cx - 18, baseY - 15, 3, 4);
  drawWindow(ctx, cx + 15, baseY - 15, 3, 4);
  drawWindow(ctx, cx - 3, baseY - 30, 5, 4);
  drawBanner(ctx, cx - 1, baseY - 56, 10, civColor);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawWell(civColor) {
  const w = 26;
  const h = 30;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 13;
  const baseY = 26;

  // Cobblestone well base
  ctx.fillStyle = '#6f7987';
  ctx.fillRect(cx - 7, baseY - 6, 14, 6);
  ctx.fillStyle = '#8d97a6';
  ctx.fillRect(cx - 6, baseY - 7, 12, 2);
  ctx.fillStyle = '#4f5864';
  ctx.fillRect(cx + 2, baseY - 6, 5, 6);
  // Water inside rim
  ctx.fillStyle = '#2d82c4';
  ctx.fillRect(cx - 4, baseY - 7, 8, 2);
  ctx.fillStyle = '#7cc7f7';
  ctx.fillRect(cx - 3, baseY - 7, 3, 1);
  // Timber support posts
  ctx.fillStyle = '#5c3d22';
  ctx.fillRect(cx - 6, baseY - 17, 2, 11);
  ctx.fillRect(cx + 4, baseY - 17, 2, 11);
  // Hanging rope & tiny bucket
  ctx.fillStyle = '#b49464';
  ctx.fillRect(cx, baseY - 15, 1, 6);
  ctx.fillStyle = '#7d5634';
  ctx.fillRect(cx - 1, baseY - 9, 3, 2);
  // Stepped shingled mini-roof
  drawSteppedRoof(ctx, cx, baseY - 22, 9, 7, civColor);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawTavern(civColor) {
  const w = 44;
  const h = 44;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 22;
  const baseY = 40;

  drawStoneBase(ctx, cx - 15, baseY - 5, 30, 5);
  ctx.fillStyle = '#b88652';
  ctx.fillRect(cx - 14, baseY - 19, 28, 14);
  ctx.fillStyle = '#e3d8c1';
  ctx.fillRect(cx - 15, baseY - 20, 30, 7);
  // Timber beams
  ctx.fillStyle = '#4e331f';
  ctx.fillRect(cx - 15, baseY - 20, 2, 15);
  ctx.fillRect(cx + 13, baseY - 20, 2, 15);
  ctx.fillRect(cx - 15, baseY - 13, 30, 2);
  ctx.fillRect(cx - 5, baseY - 20, 2, 7);
  ctx.fillRect(cx + 4, baseY - 20, 2, 7);
  // Cozy glowing windows & wide door
  drawDoor(ctx, cx - 3, baseY - 10, 7, 10);
  drawWindow(ctx, cx - 11, baseY - 10, 4, 4, '#ffce66');
  drawWindow(ctx, cx + 7, baseY - 10, 4, 4, '#ffce66');
  drawWindow(ctx, cx - 11, baseY - 18, 3, 3, '#ffdf8a');
  drawWindow(ctx, cx + 8, baseY - 18, 3, 3, '#ffdf8a');
  // Hanging golden mug signboard
  ctx.fillStyle = '#4e331f';
  ctx.fillRect(cx - 18, baseY - 15, 3, 1);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(cx - 18, baseY - 14, 3, 4);
  // Ale barrel by the door
  ctx.fillStyle = '#6f4828';
  ctx.fillRect(cx + 11, baseY - 5, 4, 5);
  ctx.fillStyle = '#3a2b20';
  ctx.fillRect(cx + 11, baseY - 4, 4, 1);
  ctx.fillRect(cx + 11, baseY - 2, 4, 1);
  drawChimney(ctx, cx + 9, baseY - 36, 13);
  drawSteppedRoof(ctx, cx, baseY - 34, 17, 15, shiftHex(civColor, -12));
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawPasture(civColor) {
  const w = 32;
  const h = 26;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 16;
  const baseY = 22;

  // Packed dirt & grass corral floor
  ctx.fillStyle = '#5c8c42';
  ctx.fillRect(cx - 12, baseY - 12, 24, 12);
  ctx.fillStyle = '#8b7352';
  ctx.fillRect(cx - 9, baseY - 9, 18, 7);
  ctx.fillStyle = '#735c3e';
  ctx.fillRect(cx - 6, baseY - 7, 12, 4);

  // Small shelter shed with civ-colored roof at back left
  ctx.fillStyle = '#5a3e28';
  ctx.fillRect(cx - 11, baseY - 17, 10, 6);
  ctx.fillStyle = '#3b2819';
  ctx.fillRect(cx - 9, baseY - 15, 6, 4);
  drawSteppedRoof(ctx, cx - 6, baseY - 21, 7, 5, civColor);

  // Hay pile & water trough inside corral
  ctx.fillStyle = '#d9b44a';
  ctx.fillRect(cx + 2, baseY - 11, 6, 3);
  ctx.fillStyle = '#f2d974';
  ctx.fillRect(cx + 3, baseY - 12, 4, 2);
  ctx.fillStyle = '#5c3f28';
  ctx.fillRect(cx + 2, baseY - 6, 6, 3);
  ctx.fillStyle = '#4da6d6';
  ctx.fillRect(cx + 3, baseY - 5, 4, 1);

  // Wooden fence rails & posts
  ctx.fillStyle = '#8b6239';
  ctx.fillRect(cx - 12, baseY - 13, 24, 1);
  ctx.fillRect(cx - 12, baseY - 2, 8, 1);
  ctx.fillRect(cx + 4, baseY - 2, 8, 1);
  ctx.fillRect(cx - 12, baseY - 13, 1, 12);
  ctx.fillRect(cx + 11, baseY - 13, 1, 12);
  ctx.fillStyle = '#5c3f28';
  for (const [px, py] of [[-12, -14], [-4, -14], [4, -14], [11, -14], [-12, -4], [-4, -4], [4, -4], [11, -4]]) {
    ctx.fillRect(cx + px, baseY + py, 2, 4);
  }

  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawCampfire() {
  const w = 24;
  const h = 18;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 12;
  const baseY = 14;
  ctx.fillStyle = '#5a636e';
  ctx.fillRect(cx - 7, baseY - 4, 14, 3);
  ctx.fillStyle = '#8d96a2';
  for (const [ox, oy] of [[-6, -3], [-3, -5], [2, -5], [6, -3], [2, -1], [-3, -1]]) {
    ctx.fillRect(cx + ox - 1, baseY + oy, 3, 2);
  }
  ctx.fillStyle = '#4e331f';
  ctx.fillRect(cx - 5, baseY - 4, 10, 2);
  ctx.fillRect(cx - 2, baseY - 5, 4, 3);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawWindmill(civColor) {
  const w = 28;
  const h = 44;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 14;
  const baseY = 40;
  // Tapered pixel tower
  for (let row = 0; row < 28; row++) {
    const half = 6 + Math.round((row * 3) / 27);
    const y = baseY - 28 + row;
    ctx.fillStyle = row > 20 ? '#7f8996' : '#d8cbb4';
    ctx.fillRect(cx - half, y, half * 2, 1);
    ctx.fillStyle = row > 20 ? '#5d6673' : '#b8ab95';
    ctx.fillRect(cx + 2, y, half - 2, 1);
  }
  drawDoor(ctx, cx - 3, baseY - 8, 5, 8);
  drawWindow(ctx, cx - 1, baseY - 19, 3, 3);
  drawSteppedRoof(ctx, cx, baseY - 37, 9, 10, civColor);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawStiltHouse(civColor) {
  const w = 34;
  const h = 38;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 17;
  const baseY = 34;
  // Wooden pilings
  ctx.fillStyle = '#4a311e';
  for (const ox of [-9, -3, 2, 7]) {
    ctx.fillRect(cx + ox, baseY - 10, 2, 10);
  }
  // Elevated deck
  ctx.fillStyle = '#9c6e44';
  ctx.fillRect(cx - 12, baseY - 12, 24, 3);
  ctx.fillStyle = '#6f4b2c';
  ctx.fillRect(cx - 12, baseY - 10, 24, 1);
  // Plank cabin walls
  ctx.fillStyle = '#c49b6c';
  ctx.fillRect(cx - 10, baseY - 22, 20, 10);
  ctx.fillStyle = '#a47448';
  ctx.fillRect(cx + 3, baseY - 22, 7, 10);
  drawDoor(ctx, cx - 3, baseY - 19, 5, 7);
  drawWindow(ctx, cx + 4, baseY - 19, 3, 3);
  drawSteppedRoof(ctx, cx, baseY - 34, 13, 13, civColor);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawFarm() {
  const w = 32;
  const h = 24;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 16;
  const baseY = 21;
  ctx.fillStyle = '#5f4529';
  ctx.fillRect(cx - 14, baseY - 18, 28, 18);
  ctx.fillStyle = '#8b6a47';
  ctx.fillRect(cx - 14, baseY - 18, 28, 2);
  ctx.fillRect(cx - 14, baseY - 2, 28, 2);
  ctx.fillRect(cx - 14, baseY - 18, 2, 18);
  ctx.fillRect(cx + 12, baseY - 18, 2, 18);
  for (let row = 0; row < 4; row++) {
    const ry = baseY - 15 + row * 4;
    ctx.fillStyle = '#72a346';
    ctx.fillRect(cx - 11, ry, 22, 1);
    ctx.fillStyle = '#d4b24f';
    ctx.fillRect(cx - 11, ry + 1, 22, 2);
    ctx.fillStyle = '#ebd178';
    for (let px = -10; px < 10; px += 4) {
      ctx.fillRect(cx + px, ry + 1, 2, 1);
    }
  }
  return attachAnchor(c, w, h, cx, baseY);
}

function drawWorkshop() {
  const w = 36;
  const h = 26;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 18;
  const baseY = 22;
  // Stepped rounded stone dome foundry
  const rows = [
    [6, 15], [10, 13], [12, 11], [13, 9], [14, 7],
  ];
  for (const [rw, hOff] of rows) {
    ctx.fillStyle = '#5a5f6b';
    ctx.fillRect(cx - rw, baseY - hOff, rw * 2, 2);
  }
  ctx.fillStyle = '#4e535e';
  ctx.fillRect(cx - 14, baseY - 6, 28, 6);
  // Cobblestone highlights
  ctx.fillStyle = '#7e8494';
  ctx.fillRect(cx - 8, baseY - 12, 4, 3);
  ctx.fillRect(cx - 2, baseY - 14, 5, 3);
  ctx.fillRect(cx + 4, baseY - 11, 4, 3);
  ctx.fillRect(cx - 10, baseY - 6, 4, 3);
  ctx.fillRect(cx + 6, baseY - 6, 4, 3);
  // Glowing hearth mouth
  ctx.fillStyle = '#2d1c15';
  ctx.fillRect(cx - 5, baseY - 9, 10, 9);
  ctx.fillStyle = '#ff6b2b';
  ctx.fillRect(cx - 3, baseY - 7, 6, 6);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(cx - 2, baseY - 5, 4, 4);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawMarket() {
  const w = 36;
  const h = 26;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 18;
  const baseY = 22;
  ctx.fillStyle = '#8b6239';
  ctx.fillRect(cx - 14, baseY - 12, 28, 12);
  ctx.fillStyle = '#684727';
  ctx.fillRect(cx - 14, baseY - 6, 28, 2);
  // Striped pixel awning
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = (i & 1) ? '#f0e2bf' : '#d8644a';
    ctx.fillRect(cx - 15 + i * 5, baseY - 18, 5, 6);
    ctx.fillStyle = (i & 1) ? '#d6c6a0' : '#b24833';
    ctx.fillRect(cx - 15 + i * 5, baseY - 13, 5, 1);
  }
  // Display crates
  ctx.fillStyle = '#e8b339';
  ctx.fillRect(cx - 11, baseY - 5, 5, 4);
  ctx.fillStyle = '#7ee081';
  ctx.fillRect(cx - 3, baseY - 5, 5, 4);
  ctx.fillStyle = '#5ca8e6';
  ctx.fillRect(cx + 5, baseY - 5, 5, 4);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawTower(civColor) {
  const w = 28;
  const h = 50;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 14;
  const baseY = 46;
  drawStoneBase(ctx, cx - 7, baseY - 28, 14, 28);
  ctx.fillStyle = '#535c68';
  ctx.fillRect(cx + 3, baseY - 28, 4, 28);
  // Battlement parapet & merlons
  ctx.fillStyle = '#8e99a8';
  ctx.fillRect(cx - 10, baseY - 33, 20, 6);
  ctx.fillStyle = '#c9d4e0';
  ctx.fillRect(cx - 10, baseY - 36, 4, 3);
  ctx.fillRect(cx - 2, baseY - 36, 4, 3);
  ctx.fillRect(cx + 6, baseY - 36, 4, 3);
  ctx.fillStyle = '#2d3540';
  ctx.fillRect(cx - 1, baseY - 21, 3, 5);
  drawBanner(ctx, cx - 1, baseY - 45, 9, civColor);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawGranary() {
  const w = 28;
  const h = 32;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 14;
  const baseY = 28;
  ctx.fillStyle = '#8c6a46';
  ctx.fillRect(cx - 10, baseY - 16, 20, 16);
  ctx.fillStyle = '#684c31';
  ctx.fillRect(cx + 4, baseY - 16, 6, 16);
  // Stepped golden thatch dome roof
  const rows = [[4, 24], [7, 22], [9, 20], [11, 18], [11, 16]];
  for (const [rw, hOff] of rows) {
    ctx.fillStyle = '#d9b54f';
    ctx.fillRect(cx - rw, baseY - hOff, rw, 2);
    ctx.fillStyle = '#b49032';
    ctx.fillRect(cx, baseY - hOff, rw, 2);
  }
  ctx.fillStyle = '#f2d980';
  ctx.fillRect(cx - 8, baseY - 11, 16, 1);
  drawDoor(ctx, cx - 3, baseY - 8, 6, 8);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawDock(civColor) {
  const w = 38;
  const h = 46;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 19;
  const baseY = 40;
  // Timber plank pier
  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(cx - 16, baseY - 8, 32, 11);
  for (let x = -14; x < 14; x += 4) {
    ctx.fillStyle = '#9c6e44';
    ctx.fillRect(cx + x, baseY - 7, 3, 9);
  }
  // Stone lighthouse watchtower on left
  ctx.fillStyle = '#8b95a2';
  ctx.fillRect(cx - 13, baseY - 32, 10, 24);
  ctx.fillStyle = '#626c78';
  ctx.fillRect(cx - 6, baseY - 32, 3, 24);
  drawWindow(ctx, cx - 10, baseY - 29, 4, 4, '#ffe082');
  drawSteppedRoof(ctx, cx - 8, baseY - 39, 7, 8, '#5c6673');
  // Civ-roofed boathouse on right
  ctx.fillStyle = '#a47448';
  ctx.fillRect(cx + 2, baseY - 18, 11, 10);
  drawSteppedRoof(ctx, cx + 7, baseY - 26, 8, 9, civColor);
  drawDoor(ctx, cx + 5, baseY - 12, 5, 4);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawClinic() {
  const w = 34;
  const h = 34;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 17;
  const baseY = 30;
  ctx.fillStyle = '#e8eff5';
  ctx.fillRect(cx - 11, baseY - 15, 22, 15);
  ctx.fillStyle = '#cbd6e2';
  ctx.fillRect(cx + 5, baseY - 15, 6, 15);
  drawSteppedRoof(ctx, cx, baseY - 27, 14, 13, '#48b891');
  // Clear red cross emblem
  ctx.fillStyle = '#e65050';
  ctx.fillRect(cx - 2, baseY - 12, 4, 9);
  ctx.fillRect(cx - 5, baseY - 9, 10, 3);
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function drawWonder() {
  const w = 44;
  const h = 56;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 22;
  const baseY = 52;
  // Golden stepped ziggurat base
  ctx.fillStyle = '#d4af4c';
  ctx.fillRect(cx - 18, baseY - 9, 36, 9);
  ctx.fillStyle = '#a6822d';
  ctx.fillRect(cx + 6, baseY - 9, 12, 9);
  ctx.fillStyle = '#f5e4b0';
  ctx.fillRect(cx - 14, baseY - 20, 28, 11);
  ctx.fillStyle = '#d9c487';
  ctx.fillRect(cx + 4, baseY - 20, 10, 11);
  // Twin decorative pillars
  ctx.fillStyle = '#d4af4c';
  ctx.fillRect(cx - 12, baseY - 20, 2, 11);
  ctx.fillRect(cx + 10, baseY - 20, 2, 11);
  // Stepped crystal spire
  for (let row = 0; row < 28; row++) {
    const rw = Math.max(1, Math.round((row * 7) / 27));
    const y = baseY - 48 + row;
    ctx.fillStyle = row < 14 ? '#7be0ff' : '#4dc9f6';
    ctx.fillRect(cx - rw, y, rw, 1);
    ctx.fillStyle = '#2597c7';
    ctx.fillRect(cx, y, rw, 1);
    if (row > 2 && row < 22) {
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(cx - Math.max(1, rw - 1), y, 1, 1);
    }
  }
  return attachAnchor(addOutline(c), w, h, cx, baseY);
}

function attachAnchor(canvas, w, h, anchorX, anchorY) {
  canvas.anchorX = anchorX;
  canvas.anchorY = anchorY;
  return canvas;
}

/**
 * Returns a cached crisp pixel-art building canvas with anchorX/anchorY properties.
 */
export function getBuildingSprite(type, level = 1, variant = 0, civColor = '#5ca8e6') {
  const v = ((variant | 0) % 3 + 3) % 3;
  const lv = level || 1;
  const key = `${type}:${lv}:${v}:${civColor}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  let sp;
  switch (type) {
    case 'house':
      sp = lv <= 1 ? drawHouseLv1(v, civColor) : (lv === 2 ? drawHouseLv2(v, civColor) : drawHouseLv3(v, civColor));
      break;
    case 'hall':
      sp = drawHall(lv, civColor);
      break;
    case 'well':
      sp = drawWell(civColor);
      break;
    case 'tavern':
      sp = drawTavern(civColor);
      break;
    case 'campfire':
      sp = drawCampfire();
      break;
    case 'windmill':
      sp = drawWindmill(civColor);
      break;
    case 'stilt_house':
      sp = drawStiltHouse(civColor);
      break;
    case 'farm':
      sp = drawFarm();
      break;
    case 'pasture':
      sp = drawPasture(civColor);
      break;
    case 'workshop':
      sp = drawWorkshop();
      break;
    case 'market':
      sp = drawMarket();
      break;
    case 'tower':
      sp = drawTower(civColor);
      break;
    case 'granary':
      sp = drawGranary();
      break;
    case 'dock':
      sp = drawDock(civColor);
      break;
    case 'clinic':
      sp = drawClinic();
      break;
    case 'wonder':
      sp = drawWonder();
      break;
    default:
      sp = drawHouseLv1(0, civColor);
      break;
  }

  spriteCache.set(key, sp);
  return sp;
}
