import { sound } from './audio.js';
import {
  generateLevel,
  getLevelMeta,
  getPlateRects,
  SCREW_COLORS,
  TOTAL_LEVELS,
} from './levels.js';

const STORAGE_KEY = 'screw_jam_unbolt_master_v1';

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        unlocked: Math.max(1, Math.min(TOTAL_LEVELS, Number(p.unlocked) || 1)),
        stars: p.stars && typeof p.stars === 'object' ? p.stars : {},
        muted: Boolean(p.muted),
      };
    }
  } catch {}
  return { unlocked: 1, stars: {}, muted: false };
}

function writeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {}
}

const state = {
  save: loadSave(),
  screen: 'home',
  levelNum: 1,
  level: null,
  score: 0,
  moves: 0,
  bufferMax: 5,
  buffer: [],
  boxes: [
    { unlocked: true, color: null, count: 0 },
    { unlocked: true, color: null, count: 0 },
    { unlocked: false, color: null, count: 0 },
    { unlocked: false, color: null, count: 0 },
  ],
  won: false,
  jammed: false,
  paused: false,
  particles: [],
  flyingScrews: [],
  hoverScrewId: null,
  cgEnv: 'disabled',
  cgGameplayActive: false,
  freeBoostUsedThisLevel: { box: false, hole: false, match: false, smash: false },
  boostCooldownUntil: 0,
  lastFrame: performance.now(),
};

sound.setMuted(state.save.muted);

const screens = {
  home: document.getElementById('screen-home'),
  levels: document.getElementById('screen-levels'),
  game: document.getElementById('screen-game'),
};

const el = {
  lblHomeLvl: document.getElementById('lbl-home-lvl'),
  lblHomeSound: document.getElementById('lbl-home-sound'),
  btnHomePlay: document.getElementById('btn-home-play'),
  btnHomeLevels: document.getElementById('btn-home-levels'),
  btnHomeMute: document.getElementById('btn-home-mute'),
  homeCanvas: document.getElementById('homeCanvas'),
  btnLevelsBack: document.getElementById('btn-levels-back'),
  lblCleared: document.getElementById('lbl-cleared'),
  levelsGrid: document.getElementById('levels-grid'),
  btnHudLevels: document.getElementById('btn-hud-levels'),
  btnHudMute: document.getElementById('btn-hud-mute'),
  hudLevel: document.getElementById('hud-level'),
  hudScore: document.getElementById('hud-score'),
  hudPlates: document.getElementById('hud-plates'),
  toolboxRow: document.getElementById('toolbox-row'),
  lblBufferUsed: document.getElementById('lbl-buffer-used'),
  lblBufferMax: document.getElementById('lbl-buffer-max'),
  bufferRow: document.getElementById('buffer-row'),
  boardCanvas: document.getElementById('boardCanvas'),
  btnBoostHole: document.getElementById('btn-boost-hole'),
  btnBoostMatch: document.getElementById('btn-boost-match'),
  btnBoostSmash: document.getElementById('btn-boost-smash'),
  lblBoostHole: document.getElementById('lbl-boost-hole'),
  lblBoostMatch: document.getElementById('lbl-boost-match'),
  lblBoostSmash: document.getElementById('lbl-boost-smash'),
  modalWin: document.getElementById('modal-win'),
  winStars: document.getElementById('win-stars'),
  winScore: document.getElementById('win-score'),
  winPlates: document.getElementById('win-plates'),
  btnWinNext: document.getElementById('btn-win-next'),
  btnWinReplay: document.getElementById('btn-win-replay'),
  btnWinLevels: document.getElementById('btn-win-levels'),
  modalJam: document.getElementById('modal-jam'),
  btnJamHole: document.getElementById('btn-jam-hole'),
  lblJamHole: document.getElementById('lbl-jam-hole'),
  btnJamRetry: document.getElementById('btn-jam-retry'),
  btnJamLevels: document.getElementById('btn-jam-levels'),
  modalAd: document.getElementById('modal-ad'),
  adCountdown: document.getElementById('ad-countdown'),
  adRewardLabel: document.getElementById('ad-reward-label'),
  adProgressFill: document.getElementById('ad-progress-fill'),
  cgToast: document.getElementById('cg-toast'),
};

let toastTimerId = null;
function showToast(msg, durationMs = 2800) {
  if (!el.cgToast) return;
  el.cgToast.textContent = msg;
  el.cgToast.classList.remove('hidden');
  if (toastTimerId) clearTimeout(toastTimerId);
  toastTimerId = setTimeout(() => {
    el.cgToast?.classList.add('hidden');
    toastTimerId = null;
  }, durationMs);
}

function isLocalHost() {
  return ['localhost', '127.0.0.1'].includes(window.location.hostname);
}

// CrazyGames SDK v3 Safe Integration
function cgGameplayStart() {
  if (state.cgGameplayActive) return;
  state.cgGameplayActive = true;
  try { window.CrazyGames?.SDK?.game?.gameplayStart(); } catch {}
}

function cgGameplayStop() {
  if (!state.cgGameplayActive) return;
  state.cgGameplayActive = false;
  try { window.CrazyGames?.SDK?.game?.gameplayStop(); } catch {}
}

async function initCrazyGamesSDK() {
  try {
    const sdk = window.CrazyGames?.SDK;
    if (!sdk || typeof sdk.init !== 'function') {
      state.cgEnv = isLocalHost() ? 'local' : 'disabled';
      updateBoostButtonsUI();
      if (state.boxes.length) renderToolboxes();
      return;
    }
    try { sdk.game?.loadingStart(); } catch {}
    await sdk.init();
    state.cgEnv = sdk.environment || 'disabled';
    try { sdk.game?.loadingStop(); } catch {}
  } catch {
    state.cgEnv = isLocalHost() ? 'local' : 'disabled';
  }
  updateBoostButtonsUI();
  if (state.boxes.length) renderToolboxes();
}

function updateMuteUI() {
  const on = !state.save.muted;
  if (el.lblHomeSound) el.lblHomeSound.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
  if (el.btnHomeMute) el.btnHomeMute.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (el.btnHudMute) el.btnHudMute.textContent = on ? '🔊' : '🔇';
}

function toggleMute() {
  state.save.muted = !state.save.muted;
  sound.setMuted(state.save.muted);
  writeSave(state.save);
  updateMuteUI();
  if (!state.save.muted) sound.playClick();
}

function showScreen(name) {
  state.screen = name;
  Object.entries(screens).forEach(([k, node]) => node.classList.toggle('active', k === name));
  if (name === 'home') {
    el.lblHomeLvl.textContent = String(state.save.unlocked).padStart(2, '0');
  } else if (name === 'levels') {
    renderLevelSelect();
  }
}

function hideModals() {
  el.modalWin.classList.add('hidden');
  el.modalJam.classList.add('hidden');
}

function renderLevelSelect() {
  const cleared = Object.keys(state.save.stars).length;
  el.lblCleared.textContent = String(cleared);
  el.levelsGrid.innerHTML = '';

  for (let i = 1; i <= TOTAL_LEVELS; i++) {
    const meta = getLevelMeta(i);
    const unlocked = i <= state.save.unlocked;
    const stars = state.save.stars[i] || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'level-tile';
    if (unlocked) btn.classList.add('unlocked');
    else btn.classList.add('locked');
    if (stars > 0) btn.classList.add('cleared');
    if (i === state.save.unlocked) btn.classList.add('current');

    const starText = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : unlocked ? 'READY' : '🔒';
    btn.innerHTML = `
      <span class="level-num">${String(i).padStart(2, '0')}</span>
      <span class="level-layers">${meta.layers} LAYERS</span>
      <span class="level-stars">${starText}</span>
    `;
    btn.disabled = !unlocked;
    btn.addEventListener('click', () => {
      sound.playClick();
      startLevel(i);
    });
    el.levelsGrid.appendChild(btn);
  }
}

function pickNextBoxColor() {
  if (!state.level) return null;
  const counts = {};
  for (const s of state.level.screws) {
    if (!s.removed) counts[s.color] = (counts[s.color] || 0) + 1;
  }
  for (const b of state.buffer) {
    counts[b] = (counts[b] || 0) + 1;
  }
  for (const box of state.boxes) {
    if (box.unlocked && box.color) {
      counts[box.color] = (counts[box.color] || 0) - (3 - box.count);
    }
  }
  const candidates = Object.entries(counts).filter(([, c]) => c >= 3);
  if (candidates.length > 0) {
    candidates.sort((a, b) => b[1] - a[1]);
    return candidates[0][0];
  }
  const anyLeft = Object.entries(counts).find(([, c]) => c > 0);
  return anyLeft ? anyLeft[0] : null;
}

function assignEmptyBoxes() {
  for (const box of state.boxes) {
    if (box.unlocked && !box.color) {
      box.color = pickNextBoxColor();
      box.count = 0;
    }
  }
}

function flushBufferToBoxes() {
  let moved = true;
  while (moved) {
    moved = false;
    for (let i = state.buffer.length - 1; i >= 0; i--) {
      const col = state.buffer[i];
      const box = state.boxes.find(b => b.unlocked && b.color === col && b.count < 3);
      if (box) {
        state.buffer.splice(i, 1);
        box.count++;
        state.score += 50;
        moved = true;
        if (box.count >= 3) {
          sound.playBoxSeal();
          state.score += 150;
          box.color = null;
          box.count = 0;
          assignEmptyBoxes();
        }
      }
    }
  }
}

function startLevel(levelNumber) {
  hideModals();
  state.levelNum = levelNumber;
  state.level = generateLevel(levelNumber);
  state.score = 0;
  state.moves = 0;
  state.bufferMax = 5;
  state.buffer = [];
  state.boxes = [
    { unlocked: true, color: null, count: 0 },
    { unlocked: true, color: null, count: 0 },
    { unlocked: false, color: null, count: 0 },
    { unlocked: false, color: null, count: 0 },
  ];
  state.won = false;
  state.jammed = false;
  state.paused = false;
  state.particles = [];
  state.flyingScrews = [];
  state.freeBoostUsedThisLevel = { box: false, hole: false, match: false, smash: false };

  assignEmptyBoxes();
  showScreen('game');
  resizeBoardCanvas();
  renderToolboxes();
  renderBuffer();
  updateHud();
  updateBoostButtonsUI();
  cgGameplayStart();
}

function updateHud() {
  if (!state.level) return;
  const fallenCount = state.level.plates.filter(p => p.fallen || p.falling).length;
  el.hudLevel.textContent = `${String(state.levelNum).padStart(2, '0')}/${TOTAL_LEVELS}`;
  el.hudScore.textContent = String(state.score);
  el.hudPlates.textContent = `${fallenCount}/${state.level.totalPlates}`;
}

function updateBoostButtonsUI() {
  const adsDisabled = state.cgEnv === 'disabled' || window.CrazyGames?.SDK?.environment === 'disabled';
  document.body.classList.toggle('ads-disabled', adsDisabled);

  if (el.lblBoostHole) el.lblBoostHole.textContent = adsDisabled ? '+1 HOLE' : '+1 HOLE (AD)';
  if (el.lblBoostMatch) el.lblBoostMatch.textContent = adsDisabled ? 'AUTO-MATCH' : 'AUTO-MATCH (AD)';
  if (el.lblBoostSmash) el.lblBoostSmash.textContent = adsDisabled ? 'SMOOTH PLATE' : 'SMOOTH PLATE (AD)';
  if (el.lblJamHole) el.lblJamHole.textContent = adsDisabled ? '+1 Hole' : '+1 Hole (Ad)';

  if (el.btnBoostHole) {
    if (state.bufferMax >= 7) {
      el.btnBoostHole.disabled = true;
      el.lblBoostHole.textContent = 'MAX HOLES';
    } else {
      el.btnBoostHole.disabled = false;
    }
  }
  if (el.btnBoostMatch) el.btnBoostMatch.disabled = false;
  if (el.btnBoostSmash) el.btnBoostSmash.disabled = false;
}

function renderToolboxes() {
  el.toolboxRow.innerHTML = '';
  const adsDisabled = state.cgEnv === 'disabled' || window.CrazyGames?.SDK?.environment === 'disabled';

  state.boxes.forEach((box) => {
    const div = document.createElement('div');
    if (!box.unlocked) {
      div.className = 'toolbox toolbox-locked';
      div.innerHTML = adsDisabled
        ? `<span class="padlock-3d">🔒</span><span class="unlock-label">UNLOCK BOX</span>`
        : `<span class="ad-tag">AD</span><span class="padlock-3d">🔒</span><span class="unlock-label">UNLOCK BOX (AD)</span>`;
      div.addEventListener('click', () => {
        sound.playClick();
        runRewardedBoost('box', () => {
          box.unlocked = true;
          box.color = pickNextBoxColor();
          box.count = 0;
          flushBufferToBoxes();
          renderToolboxes();
          renderBuffer();
          updateHud();
          checkWinOrJam();
        });
      });
    } else {
      div.className = 'toolbox';
      const spec = box.color ? SCREW_COLORS[box.color] : null;
      const title = spec ? spec.name.toUpperCase() : 'EMPTY';
      const bgGrad = spec
        ? `linear-gradient(180deg, ${spec.light} 0%, ${spec.hex} 46%, ${spec.dark} 100%)`
        : 'linear-gradient(180deg, #334155 0%, #1e293b 100%)';
      div.style.borderColor = spec ? spec.light : 'rgba(56, 189, 248, 0.55)';
      let socketsHtml = '';
      for (let s = 0; s < 3; s++) {
        const filled = s < box.count;
        socketsHtml += `<span class="socket ${filled ? 'filled' : ''}"></span>`;
      }
      div.innerHTML = `
        <div class="toolbox-graphic" style="background:${bgGrad}">
          <div class="toolbox-handle-bar"></div>
          <div class="toolbox-plus">+</div>
          <div class="toolbox-sockets">${socketsHtml}</div>
        </div>
        <div class="toolbox-name">${title}</div>
      `;
    }
    el.toolboxRow.appendChild(div);
  });
}

function renderBuffer() {
  el.lblBufferUsed.textContent = String(state.buffer.length);
  el.lblBufferMax.textContent = String(state.bufferMax);
  el.bufferRow.innerHTML = '';
  for (let i = 0; i < state.bufferMax; i++) {
    const hole = document.createElement('div');
    hole.className = 'buffer-hole';
    const col = state.buffer[i];
    if (col && SCREW_COLORS[col]) {
      const screw = document.createElement('div');
      screw.className = 'buffer-screw';
      screw.style.background = `radial-gradient(circle at 35% 30%, ${SCREW_COLORS[col].light}, ${SCREW_COLORS[col].hex} 65%, ${SCREW_COLORS[col].dark})`;
      hole.appendChild(screw);
    }
    el.bufferRow.appendChild(hole);
  }
}

function isScrewBlocked(screw) {
  if (!state.level || screw.removed) return true;
  for (const p of state.level.plates) {
    if (p.fallen || p.falling) continue;
    if (p.layer > screw.layer) {
      let sx = screw.x;
      let sy = screw.y;
      if (p.angle && p.pivotNorm) {
        const dx = sx - p.pivotNorm.x;
        const dy = sy - p.pivotNorm.y;
        const c = Math.cos(-p.angle);
        const s = Math.sin(-p.angle);
        sx = p.pivotNorm.x + dx * c - dy * s;
        sy = p.pivotNorm.y + dx * s + dy * c;
      }
      const rects = getPlateRects(p);
      for (const r of rects) {
        if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) {
          return true;
        }
      }
    }
  }
  return false;
}

function spawnCyanSparks(sx, sy, color = '#22d3ee', count = 16) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 70 + Math.random() * 170;
    state.particles.push({
      x: sx,
      y: sy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 30,
      life: 0.42 + Math.random() * 0.3,
      maxLife: 0.72,
      color,
      r: 2 + Math.random() * 2.5,
    });
  }
}

function checkPlatesDrop() {
  if (!state.level) return;
  for (const p of state.level.plates) {
    if (p.fallen || p.falling) continue;
    const anyLeft = state.level.screws.some(s => s.plateId === p.id && !s.removed);
    if (!anyLeft) {
      p.falling = true;
      p.vx = (Math.random() - 0.5) * 0.25;
      p.vy = 0.2;
      p.vRot = p.angularVelocity || (Math.random() - 0.5) * 2.2;
      state.score += 100;
      sound.playPlateDrop();
      if (p.centerScreen) {
        spawnCyanSparks(p.centerScreen.x, p.centerScreen.y, '#22d3ee', 20);
      }
    }
  }
}

function checkWinOrJam() {
  if (!state.level || state.won || state.jammed) return;
  const allRemoved = state.level.screws.every(s => s.removed);
  if (allRemoved && state.buffer.length === 0) {
    state.won = true;
    cgGameplayStop();
    sound.playWin();

    const stars = state.moves <= state.level.screws.length + 2 ? 3 : 2;
    const prev = state.save.stars[state.levelNum] || 0;
    state.save.stars[state.levelNum] = Math.max(prev, stars);
    if (state.levelNum >= state.save.unlocked && state.levelNum < TOTAL_LEVELS) {
      state.save.unlocked = state.levelNum + 1;
    }
    writeSave(state.save);

    setTimeout(() => {
      if (!state.won) return;
      el.winStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      el.winScore.textContent = String(state.score);
      el.winPlates.textContent = `${state.level.totalPlates}/${state.level.totalPlates}`;
      el.btnWinNext.textContent = state.levelNum < TOTAL_LEVELS ? 'NEXT LEVEL →' : 'ALL 25 CLEARED! ★';
      el.modalWin.classList.remove('hidden');
    }, 650);
    return;
  }

  if (state.buffer.length >= state.bufferMax) {
    const exposed = state.level.screws.filter(s => !s.removed && !isScrewBlocked(s));
    const canMatch = exposed.some(s => state.boxes.some(b => b.unlocked && b.color === s.color && b.count < 3));
    if (!canMatch) {
      state.jammed = true;
      state.paused = true;
      cgGameplayStop();
      sound.playJam();
      updateBoostButtonsUI();
      el.modalJam.classList.remove('hidden');
    }
  }
}

function collectScrew(screw) {
  screw.removed = true;
  state.moves++;
  if (typeof screw.screenX === 'number') {
    spawnCyanSparks(screw.screenX, screw.screenY, SCREW_COLORS[screw.color].light, 10);
  }

  const boxIdx = state.boxes.findIndex(b => b.unlocked && b.color === screw.color && b.count < 3);
  const w = el.boardCanvas.width;
  const h = el.boardCanvas.height;
  const startX = typeof screw.screenX === 'number' ? screw.screenX : w * 0.5;
  const startY = typeof screw.screenY === 'number' ? screw.screenY : h * 0.5;
  const targetX = boxIdx >= 0 ? ((boxIdx + 0.5) / 4) * w : w * 0.5;

  state.flyingScrews.push({
    sx: startX,
    sy: startY,
    tx: targetX,
    ty: -16,
    color: screw.color,
    t: 0,
    dur: 0.32,
    angle: 0,
  });

  const box = boxIdx >= 0 ? state.boxes[boxIdx] : null;
  if (box) {
    sound.playUnscrew();
    box.count++;
    state.score += 50;
    if (box.count >= 3) {
      sound.playBoxSeal();
      state.score += 150;
      box.color = null;
      box.count = 0;
      assignEmptyBoxes();
      flushBufferToBoxes();
    }
  } else if (state.buffer.length < state.bufferMax) {
    sound.playBufferDrop();
    state.buffer.push(screw.color);
  }

  checkPlatesDrop();
  renderToolboxes();
  renderBuffer();
  updateHud();
  checkWinOrJam();
}

function findScrewAtPointer(clientX, clientY) {
  if (state.paused || state.won || state.jammed || !state.level) return null;
  const rect = el.boardCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = (clientX - rect.left) * (el.boardCanvas.width / rect.width);
  const y = (clientY - rect.top) * (el.boardCanvas.height / rect.height);

  let best = null;
  let bestDist = Infinity;
  const sorted = [...state.level.screws].sort((a, b) => b.layer - a.layer);
  for (const s of sorted) {
    if (s.removed || typeof s.screenX !== 'number' || isScrewBlocked(s)) continue;
    const d = Math.hypot(s.screenX - x, s.screenY - y);
    if (d <= s.screenRadius * 1.2 && d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

function handleBoardTap(clientX, clientY) {
  const best = findScrewAtPointer(clientX, clientY);
  if (best) {
    if (state.buffer.length >= state.bufferMax) {
      const hasBox = state.boxes.some(b => b.unlocked && b.color === best.color && b.count < 3);
      if (!hasBox) {
        checkWinOrJam();
        return;
      }
    }
    state.hoverScrewId = null;
    el.boardCanvas.style.cursor = 'default';
    collectScrew(best);
    return;
  }

  // Check if player tapped a blocked screw -> subtle lock shake & buzz
  if (state.paused || state.won || state.jammed || !state.level) return;
  const rect = el.boardCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = (clientX - rect.left) * (el.boardCanvas.width / rect.width);
  const y = (clientY - rect.top) * (el.boardCanvas.height / rect.height);
  for (const s of state.level.screws) {
    if (s.removed || typeof s.screenX !== 'number') continue;
    if (Math.hypot(s.screenX - x, s.screenY - y) <= s.screenRadius * 1.2 && isScrewBlocked(s)) {
      s.shakeTimer = 0.28;
      sound.playBlocked();
      break;
    }
  }
}

const REWARD_LABELS = {
  box: 'UNLOCKING EXTRA TOOLBOX',
  hole: 'ADDING +1 BUFFER HOLE',
  match: 'AUTO-MATCHING 3 SCREWS',
  smash: 'CLEARING TOP PLATE',
};

function runSimulatedRewardedAd(kind, onGrant) {
  const prevMuted = state.save.muted;
  state.paused = true;
  cgGameplayStop();
  sound.setMuted(true);

  if (el.adRewardLabel) el.adRewardLabel.textContent = REWARD_LABELS[kind] || 'GRANTING REWARD...';
  if (el.adProgressFill) el.adProgressFill.style.width = '0%';
  if (el.adCountdown) el.adCountdown.textContent = '3s';
  if (el.modalAd) el.modalAd.classList.remove('hidden');

  const durationMs = 3000;
  const started = performance.now();
  const timerId = setInterval(() => {
    const elapsed = performance.now() - started;
    const pct = Math.min(100, (elapsed / durationMs) * 100);
    if (el.adProgressFill) el.adProgressFill.style.width = `${pct}%`;
    const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
    if (el.adCountdown) el.adCountdown.textContent = rem > 0 ? `${rem}s` : 'DONE';

    if (elapsed >= durationMs) {
      clearInterval(timerId);
      if (el.modalAd) el.modalAd.classList.add('hidden');
      sound.setMuted(prevMuted);
      state.paused = false;
      onGrant();
      updateBoostButtonsUI();
      if (!state.won && !state.jammed) cgGameplayStart();
    }
  }, 50);
}

// CrazyGames Rewarded Ad + Localhost/Disabled 3s Test Ad Overlay
function runRewardedBoost(kind, onGrant) {
  if (state.adInFlight) return;
  const isLocal = isLocalHost();
  const sdkAd = window.CrazyGames?.SDK?.ad;
  const adsDisabled = state.cgEnv === 'disabled' || window.CrazyGames?.SDK?.environment === 'disabled';

  if (isLocal && (!sdkAd || typeof sdkAd.requestAd !== 'function' || adsDisabled)) {
    runSimulatedRewardedAd(kind, onGrant);
    return;
  }

  if (adsDisabled || !sdkAd || typeof sdkAd.requestAd !== 'function') {
    onGrant();
    updateBoostButtonsUI();
    return;
  }

  const prevMuted = state.save.muted;
  state.adInFlight = true;
  state.paused = true;
  sound.setMuted(true);
  cgGameplayStop();

  try {
    sdkAd.requestAd('rewarded', {
      adStarted: () => {
        state.paused = true;
        sound.setMuted(true);
        cgGameplayStop();
      },
      adFinished: () => {
        state.adInFlight = false;
        if (el.modalAd) el.modalAd.classList.add('hidden');
        sound.setMuted(prevMuted);
        state.paused = false;
        onGrant();
        updateBoostButtonsUI();
        if (!state.won && !state.jammed) cgGameplayStart();
      },
      adError: () => {
        state.adInFlight = false;
        if (el.modalAd) el.modalAd.classList.add('hidden');
        sound.setMuted(prevMuted);
        state.paused = false;
        if (!state.won && !state.jammed) cgGameplayStart();
        showToast('Ad unavailable right now. Please disable AdBlock or try again.');
      },
    });
  } catch {
    state.adInFlight = false;
    if (el.modalAd) el.modalAd.classList.add('hidden');
    sound.setMuted(prevMuted);
    state.paused = false;
    if (!state.won && !state.jammed) cgGameplayStart();
    showToast('Ad unavailable right now. Please try again.');
  }
}

// CrazyGames Midgame Ad every 3rd completed level
function runMidgameAd(onDone) {
  const isLocal = isLocalHost();
  const sdkAd = window.CrazyGames?.SDK?.ad;
  const adsDisabled = state.cgEnv === 'disabled' || window.CrazyGames?.SDK?.environment === 'disabled';
  if (state.levelNum % 3 !== 0 || isLocal || adsDisabled || !sdkAd || typeof sdkAd.requestAd !== 'function') {
    onDone();
    return;
  }
  const prevMuted = state.save.muted;
  state.paused = true;
  sound.setMuted(true);
  cgGameplayStop();
  try {
    sdkAd.requestAd('midgame', {
      adStarted: () => {
        state.paused = true;
        sound.setMuted(true);
        cgGameplayStop();
      },
      adFinished: () => {
        sound.setMuted(prevMuted);
        state.paused = false;
        onDone();
      },
      adError: () => {
        sound.setMuted(prevMuted);
        state.paused = false;
        onDone();
      },
    });
  } catch {
    sound.setMuted(prevMuted);
    state.paused = false;
    onDone();
  }
}

function grantExtraHole() {
  if (state.bufferMax < 7) state.bufferMax++;
  state.jammed = false;
  state.paused = false;
  el.modalJam.classList.add('hidden');
  sound.playBoxSeal();
  renderBuffer();
  updateBoostButtonsUI();
  cgGameplayStart();
}

function grantAutoMatch() {
  if (!state.level) return;
  const targetBox = state.boxes.find(b => b.unlocked && b.color && b.count < 3);
  if (!targetBox) return;
  const col = targetBox.color;
  flushBufferToBoxes();
  const needed = targetBox.color === col ? 3 - targetBox.count : 0;
  if (needed > 0) {
    const matches = state.level.screws.filter(s => !s.removed && s.color === col);
    for (let i = 0; i < Math.min(needed, matches.length); i++) {
      collectScrew(matches[i]);
    }
  }
}

function grantSmashPlate() {
  if (!state.level) return;
  const activePlates = state.level.plates.filter(p => !p.fallen && !p.falling).sort((a, b) => b.layer - a.layer);
  if (activePlates.length === 0) return;
  const topPlate = activePlates[0];
  sound.playSmash();

  const plateScrews = state.level.screws.filter(s => s.plateId === topPlate.id && !s.removed);
  for (const s of plateScrews) {
    s.removed = true;
    state.score += 50;
    if (typeof s.screenX === 'number') spawnCyanSparks(s.screenX, s.screenY, '#22d3ee', 12);
    const box = state.boxes.find(b => b.unlocked && b.color === s.color && b.count < 3);
    if (box) {
      box.count++;
      if (box.count >= 3) {
        box.color = null;
        box.count = 0;
        assignEmptyBoxes();
      }
    }
  }
  topPlate.falling = true;
  topPlate.vy = 0.45;
  topPlate.vRot = 2.2;
  if (topPlate.centerScreen) spawnCyanSparks(topPlate.centerScreen.x, topPlate.centerScreen.y, '#22d3ee', 24);
  assignEmptyBoxes();
  flushBufferToBoxes();
  renderToolboxes();
  renderBuffer();
  updateHud();
  checkWinOrJam();
}

// =========================================================
// TRUE 2.5D / 3D ISOMETRIC PERSPECTIVE RENDERER
// =========================================================
function resizeBoardCanvas() {
  const stage = el.boardCanvas.parentElement;
  if (!stage) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = stage.getBoundingClientRect();
  el.boardCanvas.width = Math.max(240, Math.floor(rect.width)) * dpr;
  el.boardCanvas.height = Math.max(240, Math.floor(rect.height)) * dpr;
}

function drawTopMountingBeam(ctx, w, beamY) {
  ctx.save();
  // Drop shadow onto wood planks
  ctx.fillStyle = 'rgba(15, 6, 2, 0.5)';
  ctx.fillRect(10, beamY + 4, w - 20, 12);

  // Antique wrought-iron / dark-bronze mounting bar
  const barGrad = ctx.createLinearGradient(0, beamY, 0, beamY + 12);
  barGrad.addColorStop(0, '#78583c');
  barGrad.addColorStop(0.45, '#47301e');
  barGrad.addColorStop(1, '#24160c');
  ctx.fillStyle = barGrad;
  ctx.strokeStyle = '#a67646';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(10, beamY, w - 20, 12, 6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMetalChain(ctx, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const links = Math.max(3, Math.floor(dist / 13));
  const ang = Math.atan2(dy, dx);

  ctx.save();
  // Top wrought-iron hook & brass rivet
  ctx.fillStyle = '#5c402c';
  ctx.strokeStyle = '#24160c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x1, y1, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Interlocking antique dark-bronze chain links
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    const lx = x1 + dx * t;
    const ly = y1 + dy * t;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.strokeStyle = i % 2 === 0 ? '#8c6239' : '#4a321e';
    ctx.lineWidth = i % 2 === 0 ? 3.2 : 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.5, i % 2 === 0 ? 3.5 : 2.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Top-edge bronze bracket eyelet behind the plate
  ctx.fillStyle = '#6e4b2c';
  ctx.strokeStyle = '#24160c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x2 - 7, y2 - 6, 14, 10, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPlateRects(ctx, rectsPx, rad, offsetX, offsetY, fillStyle, strokeStyle = null, lineWidth = 0) {
  ctx.beginPath();
  for (const r of rectsPx) {
    ctx.roundRect(r.x + offsetX, r.y + offsetY, r.w, r.h, rad);
  }
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawSuspendedPlate(ctx, px, py, pw, ph, col, plateObj = null, padX = 0, padTop = 0, areaW = 1, areaH = 1) {
  const rad = 14;
  const depth = 10;
  const rectsPx = plateObj && plateObj.shape === 'L'
    ? getPlateRects(plateObj).map(r => ({
        x: padX + (r.x + (plateObj.offsetX || 0)) * areaW,
        y: padTop + (r.y + (plateObj.offsetY || 0)) * areaH,
        w: r.w * areaW,
        h: r.h * areaH,
      }))
    : [{ x: px, y: py, w: pw, h: ph }];

  ctx.save();
  // Soft drop shadow cast onto lower plates / wood planks
  drawPlateRects(ctx, rectsPx, rad, 6, depth + 8, 'rgba(18, 8, 2, 0.48)');

  // Thick beveled lacquered-wood / dark resin side lip
  drawPlateRects(ctx, rectsPx, rad, 0, depth, col.dark);

  // Rich lacquered-resin translucent face
  const faceGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  faceGrad.addColorStop(0, col.hex);
  faceGrad.addColorStop(1, col.dark);
  ctx.globalAlpha *= 0.84;
  drawPlateRects(ctx, rectsPx, rad, 0, 0, faceGrad);
  ctx.globalAlpha /= 0.84;

  // Beveled outer edge highlight
  drawPlateRects(ctx, rectsPx, rad, 0, 0, 'rgba(0,0,0,0)', col.light, 2.4);
  ctx.restore();
}

function drawScrewTopCap(ctx, capX, capY, r, colorKey, blocked, spinAngle = 0, showShaft = true, hovered = false) {
  const spec = SCREW_COLORS[colorKey];
  ctx.save();
  if (blocked) ctx.globalAlpha = 0.52;

  // Visible 3D brass-threaded shaft extending beneath the screw cap
  if (showShaft) {
    const shaftW = r * 0.72;
    const shaftH = r * 0.92;
    const shaftGrad = ctx.createLinearGradient(capX - shaftW / 2, capY, capX + shaftW / 2, capY);
    shaftGrad.addColorStop(0, '#693c11');
    shaftGrad.addColorStop(0.4, '#f6d38b');
    shaftGrad.addColorStop(1, '#693c11');
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.roundRect(capX - shaftW / 2, capY + r * 0.3, shaftW, shaftH, 4);
    ctx.fill();

    ctx.strokeStyle = 'rgba(28, 12, 3, 0.6)';
    ctx.lineWidth = Math.max(1.2, r * 0.1);
    for (let t = 1; t <= 2; t++) {
      const ty = capY + r * 0.3 + (shaftH * t) / 3;
      ctx.beginPath();
      ctx.moveTo(capX - shaftW * 0.45, ty);
      ctx.lineTo(capX + shaftW * 0.45, ty);
      ctx.stroke();
    }
  }

  // Drop shadow of cap
  ctx.fillStyle = 'rgba(12, 5, 1, 0.5)';
  ctx.beginPath();
  ctx.arc(capX + 1.5, capY + 3, r * 1.06, 0, Math.PI * 2);
  ctx.fill();

  // Outer antique-brass collar rim
  const brassRim = ctx.createLinearGradient(capX - r, capY - r, capX + r, capY + r);
  brassRim.addColorStop(0, '#fef08a');
  brassRim.addColorStop(0.5, '#d8a354');
  brassRim.addColorStop(1, '#693c11');
  ctx.fillStyle = brassRim;
  ctx.beginPath();
  ctx.arc(capX, capY, r * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Enameled colored top cap centered directly at (capX, capY)
  const grad = ctx.createRadialGradient(capX - r * 0.3, capY - r * 0.3, r * 0.08, capX, capY, r * 0.88);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.24, spec.light);
  grad.addColorStop(0.72, spec.hex);
  grad.addColorStop(1, spec.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(capX, capY, r * 0.86, 0, Math.PI * 2);
  ctx.fill();

  // Dark recessed Phillips (+) cross slot
  ctx.save();
  ctx.translate(capX, capY);
  ctx.rotate(spinAngle);
  const sl = r * 0.45;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(18, 9, 3, 0.88)';
  ctx.lineWidth = Math.max(2.4, r * 0.24);
  ctx.beginPath();
  ctx.moveTo(-sl, 0);
  ctx.lineTo(sl, 0);
  ctx.moveTo(0, -sl);
  ctx.lineTo(0, sl);
  ctx.stroke();
  ctx.restore();

  // Warm gold hover feedback target ring centered precisely on the top cross-slot head
  if (hovered && !blocked) {
    ctx.strokeStyle = '#fbbf24';
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(capX, capY, r * 1.22, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBoard(dt, nowSec = 0) {
  if (!state.level || state.screen !== 'game') return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = el.boardCanvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (el.boardCanvas.width !== targetW || el.boardCanvas.height !== targetH) {
      el.boardCanvas.width = targetW;
      el.boardCanvas.height = targetH;
    }
  }
  const ctx = el.boardCanvas.getContext('2d');
  const w = el.boardCanvas.width;
  const h = el.boardCanvas.height;
  ctx.clearRect(0, 0, w, h);

  const beamY = 12;
  const padX = w * 0.05;
  const padTop = 54;
  const areaW = w - padX * 2;
  const areaH = h - padTop - 16;
  const screwR = Math.max(16, Math.min(w, h) * 0.048);

  drawTopMountingBeam(ctx, w, beamY);

  const sortedPlates = [...state.level.plates].sort((a, b) => a.layer - b.layer);

  // Pass 1: Draw ALL behind-plate bronze chains strictly underneath locked plates (>=2 screws)
  for (const p of sortedPlates) {
    if (p.fallen || p.falling) continue;
    const attachedCount = state.level.screws.filter(s => s.plateId === p.id && !s.removed).length;
    if (attachedCount < 2) continue;
    const px = padX + (p.x + p.offsetX) * areaW;
    const py = padTop + (p.y + p.offsetY) * areaH;
    const pw = p.w * areaW;
    const hookL = { x: px + pw * 0.22, y: py + 2 };
    const hookR = { x: px + pw * 0.78, y: py + 2 };
    drawMetalChain(ctx, hookL.x, beamY + 10, hookL.x, hookL.y);
    drawMetalChain(ctx, hookR.x, beamY + 10, hookR.x, hookR.y);
  }

  // Pass 2: 2D Rigid-Body Physics Step + Render Plates & 3D Brass-Rimmed Screws
  for (const p of sortedPlates) {
    if (p.fallen) continue;
    if (typeof p.angle !== 'number') p.angle = 0;
    if (typeof p.angularVelocity !== 'number') p.angularVelocity = 0;

    const px = padX + (p.x + p.offsetX) * areaW;
    const py = padTop + (p.y + p.offsetY) * areaH;
    const pw = p.w * areaW;
    const ph = p.h * areaH;
    const col = SCREW_COLORS[p.colorKey];

    const attached = state.level.screws.filter(s => s.plateId === p.id && !s.removed);
    let pivotX = px + pw * 0.5;
    let pivotY = py + ph * 0.5;

    if (p.falling || attached.length === 0) {
      // State 3: 0 screws remaining -> Free Fall
      p.falling = true;
      p.vy += 2.8 * dt;
      p.offsetX += p.vx * dt;
      p.offsetY += p.vy * dt;
      p.angle += p.vRot * dt;
      if (p.offsetY > 1.35) {
        p.fallen = true;
        updateHud();
        continue;
      }
    } else if (attached.length === 1) {
      // State 2: Exactly 1 screw remaining -> Single-Pivot Gravity Swing
      const pivScrew = attached[0];
      p.pivotNorm = { x: pivScrew.x, y: pivScrew.y };
      pivotX = padX + pivScrew.x * areaW;
      pivotY = padTop + pivScrew.y * areaH;

      const comX0 = px + pw * 0.5;
      const comY0 = py + ph * 0.5;
      const dx0 = comX0 - pivotX;
      const dy0 = comY0 - pivotY;
      const dx = dx0 * Math.cos(p.angle) - dy0 * Math.sin(p.angle);

      const gravity = 1600;
      const torqueScale = 0.00016;
      const angularAcceleration = gravity * dx * torqueScale;
      p.angularVelocity = (p.angularVelocity + angularAcceleration * dt) * Math.pow(0.92, dt * 60);
      p.angle += p.angularVelocity * dt;
    } else {
      // State 1: 2 or more screws attached -> Locked orientation
      p.angle = 0;
      p.angularVelocity = 0;
      p.pivotNorm = null;
    }

    p.centerScreen = { x: px + pw * 0.5, y: py + ph * 0.5 };

    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.translate(pivotX, pivotY);
    ctx.rotate(p.angle);
    ctx.translate(-pivotX, -pivotY);

    drawSuspendedPlate(ctx, px, py, pw, ph, col, p, padX, padTop, areaW, areaH);

    // Recessed holes + 3D Phillips-head screws mapped cleanly to rotated plate coords
    for (const s of state.level.screws) {
      if (s.plateId !== p.id) continue;
      const lx = padX + (s.x + p.offsetX) * areaW;
      const ly = padTop + (s.y + p.offsetY) * areaH;

      // Recessed dark circular hole (rotates with plate)
      ctx.save();
      ctx.fillStyle = 'rgba(10, 5, 2, 0.78)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lx, ly, screwR * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (!s.removed) {
        if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
        const shakeX = s.shakeTimer > 0 ? Math.sin(s.shakeTimer * 65) * 4.5 : 0;

        const dx = lx - pivotX;
        const dy = ly - pivotY;
        const capX = pivotX + dx * Math.cos(p.angle) - dy * Math.sin(p.angle);
        const capY = pivotY + dx * Math.sin(p.angle) + dy * Math.cos(p.angle);
        s.screenX = capX;
        s.screenY = capY;
        s.screenRadius = screwR;

        const blocked = isScrewBlocked(s);
        const hovered = state.hoverScrewId === s.id;
        drawScrewTopCap(ctx, lx + shakeX, ly, screwR, s.color, blocked, 0, true, hovered);
      }
    }

    ctx.restore();
  }

  // Flying unscrew animations
  for (let i = state.flyingScrews.length - 1; i >= 0; i--) {
    const fs = state.flyingScrews[i];
    fs.t += dt;
    const p = Math.min(1, fs.t / fs.dur);
    const ease = 1 - Math.pow(1 - p, 3);
    const cxPos = fs.sx + (fs.tx - fs.sx) * ease;
    const cyPos = fs.sy + (fs.ty - fs.sy) * ease - Math.sin(p * Math.PI) * (h * 0.08);
    fs.angle += dt * 22;
    drawScrewTopCap(ctx, cxPos, cyPos, screwR * (1 - 0.25 * p), fs.color, false, fs.angle, true, false);
    if (p >= 1) state.flyingScrews.splice(i, 1);
  }

  // Cyan energy sparks
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.shadowColor = pt.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawHomeShowcase(nowSec) {
  if (state.screen !== 'home') return;
  const ctx = el.homeCanvas.getContext('2d');
  const w = el.homeCanvas.width;
  const h = el.homeCanvas.height;
  ctx.clearRect(0, 0, w, h);

  const sway = Math.sin(nowSec * 1.8) * 0.025;
  drawTopMountingBeam(ctx, w, 8);
  drawMetalChain(ctx, 100, 18, 100 + sway * 120, 44);
  drawMetalChain(ctx, 240, 18, 240 + sway * 120, 44);

  ctx.save();
  ctx.translate(w / 2, 44);
  ctx.rotate(sway);
  ctx.translate(-w / 2, -44);
  drawSuspendedPlate(ctx, 56, 44, 150, 110, SCREW_COLORS.blue);
  drawSuspendedPlate(ctx, 134, 72, 150, 110, SCREW_COLORS.red);
  drawScrewTopCap(ctx, 92, 80, 14, 'red', false, 0.2, true, false);
  drawScrewTopCap(ctx, 168, 108, 14, 'amber', false, nowSec * 0.5, true, false);
  drawScrewTopCap(ctx, 250, 142, 14, 'green', false, -0.3, true, false);
  ctx.restore();
}

function tick(now) {
  const dt = Math.min(0.05, (now - state.lastFrame) / 1000);
  state.lastFrame = now;
  const nowSec = now / 1000;
  drawHomeShowcase(nowSec);
  drawBoard(dt, nowSec);
  requestAnimationFrame(tick);
}

// Event Listeners
el.btnHomePlay.addEventListener('click', () => { sound.playClick(); startLevel(state.save.unlocked); });
el.btnHomeLevels.addEventListener('click', () => { sound.playClick(); showScreen('levels'); });
el.btnHomeMute.addEventListener('click', toggleMute);
el.btnHudMute.addEventListener('click', toggleMute);
el.btnLevelsBack.addEventListener('click', () => { sound.playClick(); showScreen('home'); });
el.btnHudLevels.addEventListener('click', () => { sound.playClick(); state.paused = true; cgGameplayStop(); showScreen('levels'); });

el.btnBoostHole.addEventListener('click', () => { sound.playClick(); runRewardedBoost('hole', grantExtraHole); });
el.btnBoostMatch.addEventListener('click', () => { sound.playClick(); runRewardedBoost('match', grantAutoMatch); });
el.btnBoostSmash.addEventListener('click', () => { sound.playClick(); runRewardedBoost('smash', grantSmashPlate); });
el.btnJamHole.addEventListener('click', () => { sound.playClick(); runRewardedBoost('hole', grantExtraHole); });

el.btnWinNext.addEventListener('click', () => {
  sound.playClick();
  const next = state.levelNum < TOTAL_LEVELS ? state.levelNum + 1 : 1;
  runMidgameAd(() => startLevel(next));
});
el.btnWinReplay.addEventListener('click', () => { sound.playClick(); startLevel(state.levelNum); });
el.btnWinLevels.addEventListener('click', () => { sound.playClick(); hideModals(); showScreen('levels'); });
el.btnJamRetry.addEventListener('click', () => { sound.playClick(); startLevel(state.levelNum); });
el.btnJamLevels.addEventListener('click', () => { sound.playClick(); hideModals(); showScreen('levels'); });

el.boardCanvas.addEventListener('pointermove', (e) => {
  const hit = findScrewAtPointer(e.clientX, e.clientY);
  state.hoverScrewId = hit ? hit.id : null;
  el.boardCanvas.style.cursor = hit ? 'pointer' : 'default';
});

el.boardCanvas.addEventListener('pointerleave', () => {
  state.hoverScrewId = null;
  el.boardCanvas.style.cursor = 'default';
});

el.boardCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handleBoardTap(e.clientX, e.clientY);
});

window.addEventListener('resize', resizeBoardCanvas);

// Init
updateMuteUI();
showScreen('home');
initCrazyGamesSDK();
requestAnimationFrame(tick);
