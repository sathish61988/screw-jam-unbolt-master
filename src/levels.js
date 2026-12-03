// Unlimited Progressive Screw Jam Levels (Level 1 -> Infinity)
export const TOTAL_LEVELS = 25;

export const SCREW_COLORS = {
  red: { name: 'Red', hex: '#ef4444', light: '#fca5a5', dark: '#991b1b', plate: 'rgba(239, 68, 68, 0.36)' },
  blue: { name: 'Blue', hex: '#3b82f6', light: '#93c5fd', dark: '#1e40af', plate: 'rgba(59, 130, 246, 0.36)' },
  green: { name: 'Green', hex: '#10b981', light: '#6ee7b7', dark: '#065f46', plate: 'rgba(16, 185, 129, 0.36)' },
  amber: { name: 'Yellow', hex: '#eab308', light: '#fef08a', dark: '#854d0e', plate: 'rgba(234, 179, 8, 0.36)' },
  purple: { name: 'Purple', hex: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', plate: 'rgba(168, 85, 247, 0.36)' },
  orange: { name: 'Orange', hex: '#f97316', light: '#fdba74', dark: '#9a3412', plate: 'rgba(249, 115, 22, 0.36)' },
};

const COLOR_KEYS = Object.keys(SCREW_COLORS);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getLevelMeta(levelNumber) {
  const lvl = Math.max(1, Math.floor(Number(levelNumber) || 1));
  if (lvl <= 3) {
    // Levels 1-3 (Warmup): 3-4 plates, 2-3 colors, 9-12 screws
    const colorCount = lvl <= 2 ? 2 : 3;
    const totalScrews = lvl === 1 ? 9 : lvl === 2 ? 9 : 12;
    return { lvl, layers: 2 + (lvl === 3 ? 1 : 0), colorCount, plateCount: lvl === 1 ? 3 : 4, totalScrews };
  }
  if (lvl <= 8) {
    // Levels 4-8 (Tactical): 6-8 overlapping plates, 4 colors, 18-24 screws
    const plateCount = 6 + Math.floor(((lvl - 4) / 4) * 2);
    const totalScrews = 18 + Math.floor((lvl - 4) / 2) * 3;
    return { lvl, layers: 3 + (lvl >= 7 ? 1 : 0), colorCount: 4, plateCount, totalScrews };
  }
  if (lvl <= 16) {
    // Levels 9-16 (Challenging): 8-11 densely layered plates, 5 colors, 24-30 screws
    const plateCount = 8 + Math.floor(((lvl - 9) / 7) * 3);
    const totalScrews = 24 + Math.floor((lvl - 9) / 3) * 3;
    return { lvl, layers: 4 + (lvl >= 13 ? 1 : 0), colorCount: 5, plateCount, totalScrews };
  }
  // Levels 17+ (Master -> Infinity): 11-18 interlocking plates, 6 colors, 30-45 screws
  const extraTier = Math.max(0, lvl - 17);
  const plateCount = Math.min(18, 11 + Math.floor(extraTier / 3));
  const totalScrews = Math.min(45, 30 + Math.floor(extraTier / 3) * 3);
  const layers = Math.min(7, 5 + Math.floor(extraTier / 6));
  return { lvl, layers, colorCount: 6, plateCount, totalScrews };
}

// Varied plate blueprints: horizontal beams, vertical strips, blocks, and L-shaped plates
const PLATE_SHAPES = [
  { shape: 'rect', x: 0.08, y: 0.10, w: 0.78, h: 0.24, slots: [[0.14, 0.5], [0.5, 0.5], [0.86, 0.5]] }, // Wide top beam
  { shape: 'rect', x: 0.14, y: 0.64, w: 0.78, h: 0.24, slots: [[0.14, 0.5], [0.5, 0.5], [0.86, 0.5]] }, // Wide bottom beam
  { shape: 'rect', x: 0.10, y: 0.14, w: 0.25, h: 0.68, slots: [[0.5, 0.16], [0.5, 0.5], [0.5, 0.84]] }, // Left vertical strip
  { shape: 'rect', x: 0.65, y: 0.14, w: 0.25, h: 0.68, slots: [[0.5, 0.16], [0.5, 0.5], [0.5, 0.84]] }, // Right vertical strip
  { shape: 'L', x: 0.12, y: 0.14, w: 0.58, h: 0.56, armW: 0.24, armH: 0.24, corner: 'TL', slots: [[0.2, 0.22], [0.76, 0.22], [0.2, 0.78]] }, // L-plate TL
  { shape: 'L', x: 0.30, y: 0.26, w: 0.58, h: 0.56, armW: 0.24, armH: 0.24, corner: 'BR', slots: [[0.8, 0.78], [0.24, 0.78], [0.8, 0.22]] }, // L-plate BR
  { shape: 'rect', x: 0.20, y: 0.28, w: 0.60, h: 0.40, slots: [[0.24, 0.28], [0.76, 0.28], [0.24, 0.72], [0.76, 0.72]] }, // Center 4-bolt block
  { shape: 'rect', x: 0.12, y: 0.38, w: 0.76, h: 0.24, slots: [[0.16, 0.5], [0.5, 0.5], [0.84, 0.5]] }, // Mid horizontal beam
  { shape: 'rect', x: 0.38, y: 0.12, w: 0.26, h: 0.72, slots: [[0.5, 0.18], [0.5, 0.5], [0.5, 0.82]] }, // Mid vertical strip
  { shape: 'rect', x: 0.08, y: 0.12, w: 0.46, h: 0.42, slots: [[0.26, 0.3], [0.74, 0.3], [0.5, 0.72]] }, // Upper-left slab
  { shape: 'rect', x: 0.46, y: 0.42, w: 0.46, h: 0.42, slots: [[0.26, 0.3], [0.74, 0.3], [0.5, 0.72]] }, // Lower-right slab
  { shape: 'L', x: 0.28, y: 0.12, w: 0.58, h: 0.54, armW: 0.24, armH: 0.24, corner: 'TR', slots: [[0.8, 0.22], [0.24, 0.22], [0.8, 0.78]] }, // L-plate TR
  { shape: 'rect', x: 0.14, y: 0.46, w: 0.48, h: 0.40, slots: [[0.28, 0.32], [0.72, 0.32], [0.5, 0.74]] }, // Lower-left slab
];

export function getPlateRects(p) {
  if (p.shape !== 'L') {
    return [{ x: p.x, y: p.y, w: p.w, h: p.h }];
  }
  const aw = p.armW || p.w * 0.42;
  const ah = p.armH || p.h * 0.42;
  if (p.corner === 'TL') {
    return [
      { x: p.x, y: p.y, w: p.w, h: ah },
      { x: p.x, y: p.y, w: aw, h: p.h },
    ];
  }
  if (p.corner === 'TR') {
    return [
      { x: p.x, y: p.y, w: p.w, h: ah },
      { x: p.x + p.w - aw, y: p.y, w: aw, h: p.h },
    ];
  }
  // BR
  return [
    { x: p.x, y: p.y + p.h - ah, w: p.w, h: ah },
    { x: p.x + p.w - aw, y: p.y, w: aw, h: p.h },
  ];
}

export function generateLevel(levelNumber) {
  const meta = getLevelMeta(levelNumber);
  const rng = mulberry32(0x51a7b3c9 ^ (meta.lvl * 1597334677));

  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const palette = shuffle([...COLOR_KEYS]);
  const activeColors = palette.slice(0, meta.colorCount);

  // Build exact multiples-of-3 color pool (3, 6, or 9 per color)
  const colorCounts = {};
  activeColors.forEach(c => { colorCounts[c] = 3; });
  let remaining = meta.totalScrews - activeColors.length * 3;
  let ci = 0;
  while (remaining >= 3) {
    colorCounts[activeColors[ci % activeColors.length]] += 3;
    remaining -= 3;
    ci++;
  }

  // Build exact box queue matching screwCount / 3 per color
  const boxQueue = [];
  for (const [col, cnt] of Object.entries(colorCounts)) {
    const boxesNeeded = Math.floor(cnt / 3);
    for (let b = 0; b < boxesNeeded; b++) boxQueue.push(col);
  }

  // Separate into buried & upper pools while preserving exact multiples of 3
  const primaryColors = activeColors.slice(0, 2);
  const buriedPool = [];
  const upperPool = [];
  for (const [col, cnt] of Object.entries(colorCounts)) {
    for (let k = 0; k < cnt; k++) {
      if (primaryColors.includes(col) && k < Math.ceil(cnt * 0.5)) buriedPool.push(col);
      else upperPool.push(col);
    }
  }
  shuffle(buriedPool);
  shuffle(upperPool);

  // Generate overlapping plates across layers
  const plates = [];
  const shapeIndices = Array.from({ length: PLATE_SHAPES.length }, (_, i) => i);
  shuffle(shapeIndices);

  for (let i = 0; i < meta.plateCount; i++) {
    const tpl = PLATE_SHAPES[shapeIndices[i % shapeIndices.length]];
    const jx = (rng() - 0.5) * 0.04;
    const jy = (rng() - 0.5) * 0.04;
    const layer = Math.floor((i / meta.plateCount) * meta.layers);
    const colorKey = activeColors[i % activeColors.length];
    plates.push({
      id: `plate_${i}`,
      layer,
      colorKey,
      shape: tpl.shape,
      corner: tpl.corner || 'TL',
      armW: tpl.armW || 0,
      armH: tpl.armH || 0,
      slots: tpl.slots,
      x: Math.max(0.04, Math.min(0.96 - tpl.w, tpl.x + jx)),
      y: Math.max(0.04, Math.min(0.96 - tpl.h, tpl.y + jy)),
      w: tpl.w,
      h: tpl.h,
      angle: 0,
      angularVelocity: 0,
      pivotNorm: null,
      falling: false,
      fallen: false,
      vx: 0,
      vy: 0,
      offsetX: 0,
      offsetY: 0,
      vRot: 0,
      alpha: 1,
    });
  }

  // Distribute screws across plates (2-4 per plate, buriedPool on lower layers, upperPool on top layers)
  const totalPoolSize = buriedPool.length + upperPool.length;
  const screws = [];
  const basePerPlate = Math.floor(totalPoolSize / plates.length);
  const extra = totalPoolSize % plates.length;
  let sId = 0;

  for (let pIdx = 0; pIdx < plates.length; pIdx++) {
    const p = plates[pIdx];
    const count = Math.min(p.slots.length, basePerPlate + (pIdx < extra ? 1 : 0));
    const isLower = p.layer < Math.ceil(meta.layers / 2);

    for (let s = 0; s < count; s++) {
      if (buriedPool.length === 0 && upperPool.length === 0) break;
      let col;
      if (isLower && buriedPool.length > 0) col = buriedPool.pop();
      else if (upperPool.length > 0) col = upperPool.pop();
      else col = buriedPool.pop();

      const [sxNorm, syNorm] = p.slots[s % p.slots.length];
      screws.push({
        id: `screw_${sId++}`,
        plateId: p.id,
        layer: p.layer,
        color: col,
        x: p.x + sxNorm * p.w,
        y: p.y + syNorm * p.h,
        removed: false,
        shakeTimer: 0,
      });
    }
  }

  // Ensure any leftover screws from rounding are placed on plates with spare slots
  const leftover = [...buriedPool, ...upperPool];
  for (const col of leftover) {
    const targetPlate = plates.find(p => screws.filter(s => s.plateId === p.id).length < p.slots.length) || plates[0];
    const used = screws.filter(s => s.plateId === targetPlate.id).length;
    const [sxNorm, syNorm] = targetPlate.slots[used % targetPlate.slots.length];
    screws.push({
      id: `screw_${sId++}`,
      plateId: targetPlate.id,
      layer: targetPlate.layer,
      color: col,
      x: targetPlate.x + sxNorm * targetPlate.w,
      y: targetPlate.y + syNorm * targetPlate.h,
      removed: false,
      shakeTimer: 0,
    });
  }

  // Special Challenge Screws: Key & Padlock (Level 4+), Frozen/Ice (Level 8+)
  if (meta.lvl >= 4 && screws.length >= 6) {
    const topScrew = [...screws].sort((a, b) => b.layer - a.layer)[0];
    const lockTarget = screws.find((s) => s.id !== topScrew.id && s.layer <= topScrew.layer) || screws[screws.length - 1];
    if (topScrew && lockTarget && topScrew.id !== lockTarget.id) {
      topScrew.special = 'key';
      topScrew.keyId = 1;
      lockTarget.special = 'lock';
      lockTarget.lockedByKey = 1;
      lockTarget.locked = true;
    }
  }

  if (meta.lvl >= 8 && screws.length >= 9) {
    const iceCount = meta.lvl >= 15 ? 2 : 1;
    let placed = 0;
    for (const s of screws) {
      if (!s.special && s.layer >= Math.floor(meta.layers / 2)) {
        s.iceLeft = 2;
        placed++;
        if (placed >= iceCount) break;
      }
    }
  }

  return {
    levelNumber: meta.lvl,
    layers: meta.layers,
    plates,
    screws,
    boxQueue,
    totalPlates: plates.length,
  };
}

export function validateAllLevels() {
  for (let lvl = 1; lvl <= TOTAL_LEVELS; lvl++) {
    const data = generateLevel(lvl);
    const screwCounts = {};
    for (const s of data.screws) {
      screwCounts[s.color] = (screwCounts[s.color] || 0) + 1;
    }
    const boxCounts = {};
    for (const c of data.boxQueue) {
      boxCounts[c] = (boxCounts[c] || 0) + 1;
    }
    for (const [col, cnt] of Object.entries(screwCounts)) {
      if (cnt % 3 !== 0) {
        throw new Error(`Level ${lvl} color ${col} count ${cnt} is not a multiple of 3`);
      }
      if ((boxCounts[col] || 0) !== cnt / 3) {
        throw new Error(`Level ${lvl} box parity mismatch for ${col}`);
      }
    }
  }
  return true;
}
