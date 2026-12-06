import { sound } from './audio.js';
import { TMA } from './telegram-sdk.js';
import {
  generateLevel,
  getLevelMeta,
  getPlateRects,
  SCREW_COLORS,
  TOTAL_LEVELS,
} from './levels.js';

const STORAGE_KEY = 'screw_jam_unbolt_master_v1';
const INVITE_COOLDOWN_MS = 60000;

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        unlocked: Math.max(1, Number(p.unlocked) || 1),
        stars: p.stars && typeof p.stars === 'object' ? p.stars : {},
        muted: Boolean(p.muted),
        freeMagnetCharges: Math.max(0, Number(p.freeMagnetCharges) || 0),
        inviteCooldownUntil: Math.max(0, Number(p.inviteCooldownUntil) || 0),
      };
    }
  } catch { }
  return { unlocked: 1, stars: {}, muted: false, freeMagnetCharges: 0, inviteCooldownUntil: 0 };
}

function writeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch { }
}

const state = {
  save: loadSave(),
  screen: 'home',
  levelNum: 1,
  level: null,
  score: 0,
  moves: 0,
  bufferMax: 4,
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
  hasMadeFirstMove: false,
  collapsing: false,
  collapseTimer: 0,
  timeoutModalTimerId: null,
  timedOut: false,
  chainsCut: false,
  timeLeft: 45,
  lastWholeSec: 45,
  preCollapseSnapshot: null,
  windStreaks: Array.from({ length: 16 }, (_, i) => ({
    x: (i * 73) % 420,
    y: 40 + ((i * 59) % 380),
    len: 30 + (i % 4) * 16,
    spd: 68 + (i % 5) * 20,
    alpha: 0.18 + (i % 3) * 0.07,
  })),
  snowflakes: Array.from({ length: 24 }, (_, i) => ({
    x: (i * 47) % 420,
    y: (i * 61) % 460,
    r: 1.6 + (i % 3) * 1.1,
    vy: 22 + (i % 5) * 9,
    vx: 6 + (i % 3) * 5,
    alpha: 0.45 + (i % 4) * 0.12,
  })),
  ripples: [],
  particles: [],
  dustPuffs: [],
  popups: [],
  combo: 0,
  comboTimer: 0,
  shake: 0,
  flyingScrews: [],
  hoverScrewId: null,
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
  btnHomeArcade: document.getElementById('btn-home-arcade'),
  homeCanvas: document.getElementById('homeCanvas'),
  btnLevelsBack: document.getElementById('btn-levels-back'),
  lblCleared: document.getElementById('lbl-cleared'),
  levelsGrid: document.getElementById('levels-grid'),
  btnHudLevels: document.getElementById('btn-hud-levels'),
  btnHudInvite: document.getElementById('btn-hud-invite'),
  btnHudMute: document.getElementById('btn-hud-mute'),
  btnHudPause: document.getElementById('btn-hud-pause'),
  pauseOverlay: document.getElementById('pause-overlay'),
  btnPauseResume: document.getElementById('btn-pause-resume'),
  btnPauseRestart: document.getElementById('btn-pause-restart'),
  btnPauseLevels: document.getElementById('btn-pause-levels'),
  btnPauseLobby: document.getElementById('btn-pause-lobby'),
  btnPauseMute: document.getElementById('btn-pause-mute'),
  hudLevel: document.getElementById('hud-level'),
  timerPill: document.getElementById('timer-pill'),
  hudTimer: document.getElementById('hud-timer'),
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
  modalTimeout: document.getElementById('modal-timeout'),
  btnTimeoutExtra: document.getElementById('btn-timeout-extra'),
  btnTimeoutRetry: document.getElementById('btn-timeout-retry'),
  btnTimeoutLevels: document.getElementById('btn-timeout-levels'),
  modalAd: document.getElementById('modal-ad'),
  adCountdown: document.getElementById('ad-countdown'),
  adRewardLabel: document.getElementById('ad-reward-label'),
  adProgressFill: document.getElementById('ad-progress-fill'),
  tmaToast: document.getElementById('tma-toast'),
};

let toastTimerId = null;
function showToast(msg, durationMs = 2800) {
  if (!el.tmaToast) return;
  el.tmaToast.textContent = msg;
  el.tmaToast.classList.remove('hidden');
  if (toastTimerId) clearTimeout(toastTimerId);
  toastTimerId = setTimeout(() => {
    el.tmaToast?.classList.add('hidden');
    toastTimerId = null;
  }, durationMs);
}

function updateInviteButtonUI() {
  if (!el.btnHudInvite) return;
  const remMs = state.save.inviteCooldownUntil - Date.now();
  if (remMs > 0) {
    const remSec = Math.ceil(remMs / 1000);
    el.btnHudInvite.disabled = true;
    el.btnHudInvite.textContent = `INVITE ${remSec}s`;
  } else {
    el.btnHudInvite.disabled = false;
    el.btnHudInvite.textContent = 'INVITE +1';
  }
}

function handleInviteClick() {
  if (state.save.inviteCooldownUntil > Date.now()) {
    updateInviteButtonUI();
    return;
  }
  safePlayClick();
  TMA.shareGame();
  state.save.freeMagnetCharges = (state.save.freeMagnetCharges || 0) + 1;
  state.save.inviteCooldownUntil = Date.now() + INVITE_COOLDOWN_MS;
  writeSave(state.save);
  updateInviteButtonUI();
  updateBoostButtonsUI();
  try { sound.playBoxSeal(); } catch { }
  TMA.haptic('success');
  showToast('Invite shared! +1 Free Magnet charge!');
}

function updateMuteUI() {
  const on = !state.save.muted;
  if (el.lblHomeSound) el.lblHomeSound.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
  if (el.btnHomeMute) {
    el.btnHomeMute.setAttribute('aria-pressed', on ? 'true' : 'false');
    const ico = el.btnHomeMute.querySelector('.sound-ico');
    if (ico) ico.textContent = on ? '🔊' : '🔇';
  }
  if (el.btnHudMute) el.btnHudMute.textContent = on ? '🔊' : '🔇';
  if (el.btnPauseMute) el.btnPauseMute.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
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
  if (state.timeoutModalTimerId) {
    clearTimeout(state.timeoutModalTimerId);
    state.timeoutModalTimerId = null;
  }
  el.modalWin.classList.add('hidden');
  el.modalJam.classList.add('hidden');
  const timeoutModal = el.modalTimeout || document.getElementById('modal-timeout');
  if (timeoutModal) {
    timeoutModal.classList.add('hidden');
    timeoutModal.classList.remove('active');
    timeoutModal.style.cssText = '';
  }
  if (el.pauseOverlay) {
    el.pauseOverlay.classList.add('hidden');
    el.pauseOverlay.style.cssText = '';
  }
}

function renderLevelSelect() {
  const cleared = Object.keys(state.save.stars).length;
  el.lblCleared.textContent = String(cleared);
  el.levelsGrid.innerHTML = '';

  const totalGridLevels = Math.max(TOTAL_LEVELS, Math.ceil((state.save.unlocked + 5) / 5) * 5);
  for (let i = 1; i <= totalGridLevels; i++) {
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
      if (window.TapZonePrize) {
        window.TapZonePrize.openModeModal({ allow1v1: false, onStart: () => startLevel(i) });
      } else {
        startLevel(i);
      }
    });
    el.levelsGrid.appendChild(btn);
  }
}

function pickNextBoxColor(preferBuried = false) {
  if (!state.level) return null;
  const counts = {};
  for (const s of state.level.screws) {
    if (!s.removed) counts[s.color] = (counts[s.color] || 0) + 1;
  }
  for (const b of state.buffer) {
    counts[b] = (counts[b] || 0) + 1;
  }
  const activeBoxColors = new Set();
  for (const box of state.boxes) {
    if (box.unlocked && box.color) {
      counts[box.color] = (counts[box.color] || 0) - (3 - box.count);
      activeBoxColors.add(box.color);
    }
  }

  const candidates = Object.entries(counts).filter(([, c]) => c >= 3).map(([col]) => col);
  if (candidates.length > 0) {
    const scored = candidates.map((col) => {
      let score = 0;
      let accessibleCount = 0;
      let buriedCount = 0;
      for (const b of state.buffer) {
        if (b === col) accessibleCount += 2;
      }
      for (const s of state.level.screws) {
        if (!s.removed && s.color === col) {
          if (isScrewBlocked(s)) buriedCount += 1;
          else accessibleCount += 1;
        }
      }
      if (preferBuried && buriedCount > 0) {
        // Layer-peeling box: target a color buried beneath top plates
        score += buriedCount * 8;
      } else {
        score += accessibleCount * 6;
      }
      if (!activeBoxColors.has(col)) score += 25;
      return { col, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].col;
  }

  const anyLeft = Object.entries(counts).find(([, c]) => c > 0);
  return anyLeft ? anyLeft[0] : null;
}

function assignEmptyBoxes() {
  state.boxes.forEach((box, idx) => {
    if (box.unlocked && !box.color) {
      box.color = pickNextBoxColor(idx >= 1);
      box.count = 0;
    }
  });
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

function getLevelTimeLimit(levelNumber) {
  return Math.round(40 + ((Math.max(1, levelNumber) - 1) / 24) * 55);
}

function startLevel(levelNumber) {
  hideModals();
  state.levelNum = levelNumber;
  state.level = generateLevel(levelNumber);
  state.score = 0;
  state.moves = 0;
  state.bufferMax = 4;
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
  state.hasMadeFirstMove = false;
  state.collapsing = false;
  state.collapseTimer = 0;
  state.timedOut = false;
  state.chainsCut = false;
  state.timeLeft = getLevelTimeLimit(levelNumber);
  state.lastWholeSec = Math.ceil(state.timeLeft);
  for (const p of state.level.plates) {
    p.fallOffsetY = 0;
    p.fallVy = 0;
  }
  state.preCollapseSnapshot = null;
  state.particles = [];
  state.dustPuffs = [];
  state.popups = [];
  state.combo = 0;
  state.comboTimer = 0;
  state.shake = 0;
  state.flyingScrews = [];
  state.freeBoostUsedThisLevel = { box: false, hole: false, match: false, smash: false };

  assignEmptyBoxes();
  showScreen('game');
  resizeBoardCanvas();
  renderToolboxes();
  renderBuffer();
  updateHud();
  updateBoostButtonsUI();
  updateInviteButtonUI();
}

function updateHud() {
  if (!state.level) return;
  const fallenCount = state.level.plates.filter(p => p.fallen || p.falling).length;
  el.hudLevel.textContent = `LV ${String(state.levelNum).padStart(2, '0')}`;
  el.hudScore.textContent = String(state.score);
  el.hudPlates.textContent = `${fallenCount}/${state.level.totalPlates}`;

  const sec = Math.max(0, Math.ceil(state.timeLeft));
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  if (el.hudTimer) el.hudTimer.textContent = `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  if (el.timerPill) {
    el.timerPill.classList.toggle('low-time', sec <= 10 && sec > 0 && !state.won && !state.timedOut);
  }
}

function updateBoostButtonsUI() {
  document.body.classList.remove('ads-disabled');
  const freeMagnets = state.save.freeMagnetCharges || 0;

  if (el.lblBoostHole) el.lblBoostHole.textContent = '+1 HOLE (AD)';
  if (el.lblBoostMatch) {
    el.lblBoostMatch.textContent = freeMagnets > 0 ? `MAGNET (FREE ×${freeMagnets})` : 'MAGNET (AD)';
  }
  if (el.btnBoostMatch) {
    const adTag = el.btnBoostMatch.querySelector('.ad-tag');
    if (adTag) adTag.style.display = freeMagnets > 0 ? 'none' : '';
  }
  if (el.lblBoostSmash) el.lblBoostSmash.textContent = 'HAMMER (AD)';
  if (el.lblJamHole) el.lblJamHole.textContent = '+1 Hole (Ad)';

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

  state.boxes.forEach((box) => {
    const div = document.createElement('div');
    if (!box.unlocked) {
      div.className = 'toolbox toolbox-locked';
      div.innerHTML = `<span class="ad-tag">AD</span><span class="padlock-3d">🔒</span><span class="unlock-label">UNLOCK BOX (AD)</span>`;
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
  const oneMoveLeft = state.buffer.length === state.bufferMax - 1;
  for (let i = 0; i < state.bufferMax; i++) {
    const hole = document.createElement('div');
    hole.className = 'buffer-hole';
    const col = state.buffer[i];
    if (col && SCREW_COLORS[col]) {
      const screw = document.createElement('div');
      screw.className = 'buffer-screw';
      screw.style.background = `radial-gradient(circle at 35% 30%, ${SCREW_COLORS[col].light}, ${SCREW_COLORS[col].hex} 65%, ${SCREW_COLORS[col].dark})`;
      hole.appendChild(screw);
    } else if (oneMoveLeft && i === state.buffer.length) {
      hole.classList.add('warning-glow');
    }
    el.bufferRow.appendChild(hole);
  }
}

function isScrewBlocked(screw) {
  if (!state.level || screw.removed) return true;
  if (screw.locked || (screw.iceLeft && screw.iceLeft > 0)) return true;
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

function spawnDustPuffs(cx, cy, count = 8) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const spd = 25 + Math.random() * 55;
    state.dustPuffs.push({
      x: cx + (Math.random() - 0.5) * 20,
      y: cy + (Math.random() - 0.5) * 14,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 12,
      r: 7 + Math.random() * 9,
      life: 0.45 + Math.random() * 0.25,
      maxLife: 0.7,
    });
  }
}

function spawnScorePopup(x, y, text, color = '#fde047') {
  state.popups.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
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
      state.shake = Math.max(state.shake, 5);
      sound.playPlateDrop();
      if (p.centerScreen) {
        spawnCyanSparks(p.centerScreen.x, p.centerScreen.y, '#22d3ee', 20);
        spawnDustPuffs(p.centerScreen.x, p.centerScreen.y, 10);
        spawnScorePopup(p.centerScreen.x, p.centerScreen.y - 12, '+100', '#34d399');
      }
    }
  }
}

function checkWinOrJam() {
  if (!state.level || state.won || state.jammed) return;
  const allRemoved = state.level.screws.every(s => s.removed);
  if (allRemoved && state.buffer.length === 0) {
    state.won = true;
    TMA.haptic('success');
    sound.playWin();

    const stars = state.moves <= state.level.screws.length + 2 ? 3 : 2;
    const prev = state.save.stars[state.levelNum] || 0;
    state.save.stars[state.levelNum] = Math.max(prev, stars);
    if (state.levelNum >= state.save.unlocked) {
      state.save.unlocked = state.levelNum + 1;
    }
    writeSave(state.save);

    setTimeout(() => {
      if (!state.won) return;
      el.winStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      el.winScore.textContent = String(state.score);
      el.winPlates.textContent = `${state.level.totalPlates}/${state.level.totalPlates}`;
      el.btnWinNext.textContent = 'NEXT LEVEL →';
      el.modalWin.classList.remove('hidden');
      window.TapZonePrize?.recordMatchEnd({ won: true });
    }, 650);
    return;
  }

  if (state.buffer.length >= state.bufferMax) {
    const exposed = state.level.screws.filter(s => !s.removed && !isScrewBlocked(s));
    const canMatch = exposed.some(s => state.boxes.some(b => b.unlocked && b.color === s.color && b.count < 3));
    if (!canMatch) {
      state.jammed = true;
      state.paused = true;
      TMA.haptic('error');
      sound.playJam();
      updateBoostButtonsUI();
      el.modalJam.classList.remove('hidden');
      window.TapZonePrize?.recordMatchEnd({ won: false });
    }
  }
}

function collectScrew(screw) {
  screw.removed = true;
  state.moves++;
  TMA.haptic('light');
  if (typeof screw.screenX === 'number') {
    spawnCyanSparks(screw.screenX, screw.screenY, SCREW_COLORS[screw.color].light, 10);
  }

  // Unlock padlocked screws if this was a Key screw
  if (screw.special === 'key' && state.level) {
    let unlockedAny = false;
    for (const s of state.level.screws) {
      if (s.locked && s.lockedByKey === screw.keyId) {
        s.locked = false;
        unlockedAny = true;
        if (typeof s.screenX === 'number') spawnCyanSparks(s.screenX, s.screenY, '#fbbf24', 14);
      }
    }
    if (unlockedAny) {
      sound.playBoxSeal();
      showToast('Padlock Unlocked!');
    }
  }

  // Crack frozen/ice screws on each unbolt
  if (state.level) {
    for (const s of state.level.screws) {
      if (!s.removed && s.iceLeft && s.iceLeft > 0) {
        s.iceLeft -= 1;
        if (s.iceLeft === 0 && typeof s.screenX === 'number') {
          spawnCyanSparks(s.screenX, s.screenY, '#38bdf8', 12);
        }
      }
    }
  }

  const boxIdx = state.boxes.findIndex(b => b.unlocked && b.color === screw.color && b.count < 3);
  const rect = el.boardCanvas.getBoundingClientRect();
  const w = rect.width > 0 ? rect.width : el.boardCanvas.width;
  const h = rect.height > 0 ? rect.height : el.boardCanvas.height;
  const startX = typeof screw.screenX === 'number' ? screw.screenX : w * 0.5;
  const startY = typeof screw.screenY === 'number' ? screw.screenY : h * 0.5;
  const targetX = boxIdx >= 0 ? ((boxIdx + 0.5) / 4) * w : w * 0.5;

  const ctrlX = (startX + targetX) * 0.5 + (startX < w * 0.5 ? -40 : 40);
  const ctrlY = Math.min(startY, 20) - 65;

  state.flyingScrews.push({
    sx: startX,
    sy: startY,
    cx: ctrlX,
    cy: ctrlY,
    tx: targetX,
    ty: -16,
    color: screw.color,
    t: 0,
    dur: 0.34,
    angle: 0,
  });

  state.combo = state.comboTimer > 0 ? Math.min(8, state.combo + 1) : 1;
  state.comboTimer = 2.8;

  const box = boxIdx >= 0 ? state.boxes[boxIdx] : null;
  let completedBoxIdx = -1;
  if (box) {
    sound.playUnscrew(state.combo);
    sound.playWhoosh();
    box.count++;
    const pts = 50 * (state.combo >= 2 ? 2 : 1);
    state.score += pts;
    const popLabel = state.combo >= 2 ? `${state.combo}x COMBO! +${pts}` : `+${pts}`;
    spawnScorePopup(startX, startY - 18, popLabel, state.combo >= 2 ? '#f472b6' : '#fde047');

    if (box.count >= 3) {
      completedBoxIdx = boxIdx;
      TMA.haptic('medium');
      sound.playBoxSeal(state.combo);
      state.score += 150;
      state.shake = Math.max(state.shake, 6);
      const burstX = ((boxIdx + 0.5) / 4) * w;
      spawnCyanSparks(burstX, 18, SCREW_COLORS[screw.color].light, 24);
      spawnCyanSparks(burstX, 18, '#fbbf24', 16);
      spawnScorePopup(burstX, 42, 'BOX CLEAR +150!', '#fbbf24');
      box.color = null;
      box.count = 0;
      assignEmptyBoxes();
      flushBufferToBoxes();
    }
  } else if (state.buffer.length < state.bufferMax) {
    sound.playUnscrew(1);
    sound.playBufferDrop();
    state.buffer.push(screw.color);
  }

  checkPlatesDrop();
  renderToolboxes();
  if (completedBoxIdx >= 0) {
    const completedCard = el.toolboxRow.children[completedBoxIdx];
    if (completedCard) completedCard.classList.add('box-pop');
  }
  renderBuffer();
  updateHud();
  drawBoard(0, performance.now() / 1000);
  checkWinOrJam();
}

function findScrewAtPointer(clientX, clientY) {
  if (state.paused || state.won || state.jammed || state.collapsing || state.timedOut || !state.level) return null;
  const rect = el.boardCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const LOGICAL_WIDTH = rect.width;
  const LOGICAL_HEIGHT = rect.height;
  const x = ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
  const y = ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;

  let best = null;
  let bestDist = Infinity;
  const sorted = [...state.level.screws].sort((a, b) => b.layer - a.layer);
  for (const s of sorted) {
    if (s.removed || typeof s.screenX !== 'number' || isScrewBlocked(s)) continue;
    const hitRadius = Math.max(32, (s.screenRadius || 20) * 1.5);
    const d = Math.hypot(s.screenX - x, s.screenY - y);
    if (d <= hitRadius && d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

function handleBoardTap(clientX, clientY) {
  sound.ensureCtx();
  const rect = el.boardCanvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const rx = ((clientX - rect.left) / rect.width) * rect.width;
    const ry = ((clientY - rect.top) / rect.height) * rect.height;
    state.ripples.push({ x: rx, y: ry, r: 6, life: 0.3, maxLife: 0.3 });
  }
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
    if (!state.hasMadeFirstMove) state.hasMadeFirstMove = true;
    collectScrew(best);
    return;
  }

  // Check if player tapped a blocked screw -> subtle lock shake & buzz
  if (state.paused || state.won || state.jammed || state.collapsing || state.timedOut || !state.level) return;
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = ((clientX - rect.left) / rect.width) * rect.width;
  const y = ((clientY - rect.top) / rect.height) * rect.height;
  for (const s of state.level.screws) {
    if (s.removed || typeof s.screenX !== 'number') continue;
    const hitRadius = Math.max(32, (s.screenRadius || 20) * 1.5);
    if (Math.hypot(s.screenX - x, s.screenY - y) <= hitRadius && isScrewBlocked(s)) {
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
    }
  }, 50);
}

// Telegram Mini App Rewarded Ad (AdsGram / Monetag with local desktop fallback)
async function runRewardedBoost(kind, onGrant) {
  if (state.adInFlight) return;
  state.adInFlight = true;

  const prevMuted = state.save.muted;
  state.paused = true;
  sound.setMuted(true);

  await TMA.showRewardedAd(
    () => {
      state.adInFlight = false;
      if (el.modalAd) el.modalAd.classList.add('hidden');
      sound.setMuted(prevMuted);
      state.paused = false;
      onGrant();
      updateBoostButtonsUI();
    },
    {
      onFallback: () => {
        state.adInFlight = false;
        sound.setMuted(prevMuted);
        runSimulatedRewardedAd(kind, onGrant);
      },
      onError: () => {
        state.adInFlight = false;
        if (el.modalAd) el.modalAd.classList.add('hidden');
        sound.setMuted(prevMuted);
        state.paused = false;
        showToast('Ad unavailable right now. Please try again.');
      },
    }
  );
}

function showLevelTransitionAd(onComplete) {
  if (state.adInFlight) return;
  const prevMuted = state.save.muted;
  state.paused = true;
  state.adInFlight = true;
  sound.setMuted(true);

  let finished = false;
  let fallbackTimer = null;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    sound.setMuted(prevMuted);
    state.adInFlight = false;
    state.paused = false;
    onComplete();
  };

  fallbackTimer = setTimeout(finishOnce, 5000);
  const adController = window.Adsgram ? window.Adsgram.init({ blockId: "63871" }) : null;
  if (adController) {
    try {
      adController.show()
        .then(finishOnce)
        .catch(finishOnce);
      return;
    } catch {
      finishOnce();
      return;
    }
  }
  finishOnce();
}

function showTimeoutModal() {
  if (state.timedOut || state.won) return;
  if (state.timeoutModalTimerId) {
    clearTimeout(state.timeoutModalTimerId);
    state.timeoutModalTimerId = null;
  }
  state.collapsing = false;
  state.timedOut = true;
  try { sound.playJam(); } catch {}
  window.TapZonePrize?.recordMatchEnd({ won: false });

  let modal = el.modalTimeout || document.getElementById('modal-timeout');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'timeout-overlay';
    modal.innerHTML = `
      <div class="modal-card modal-jam">
        <div class="modal-eyebrow danger">CHAINS SNAPPED</div>
        <h2 class="modal-heading">TIME'S UP!</h2>
        <p class="modal-desc">The clock ran out! Watch an ad for +30s or retry.</p>
        <div class="modal-actions">
          <button id="fb-timeout-extra" class="btn btn-gold-pill btn-lg" type="button">+30s EXTRA TIME (AD)</button>
          <button id="fb-timeout-retry" class="btn btn-blue-pill" type="button">RETRY</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    document.getElementById('fb-timeout-extra')?.addEventListener('click', () => {
      modal.remove();
      runRewardedBoost('extraTime', grantExtraTimeFromTimeout);
    });
    document.getElementById('fb-timeout-retry')?.addEventListener('click', () => {
      modal.remove();
      startLevel(state.levelNum);
    });
  }
  modal.classList.remove('hidden');
  modal.classList.add('active');
  modal.style.cssText = 'position: fixed !important; inset: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; background: rgba(6,12,28,0.86) !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; z-index: 99999 !important;';
}

function triggerTimeUpCollapse() {
  if (!state.level || state.collapsing || state.timedOut || state.won) return;
  state.preCollapseSnapshot = {
    plates: state.level.plates.map((p) => ({ ...p })),
    screws: state.level.screws.map((s) => ({ ...s })),
  };
  state.collapsing = true;
  state.collapseTimer = 0;
  state.chainsCut = true;
  TMA.haptic('error');
  sound.playSnap();

  for (const s of state.level.screws) {
    if (!s.removed) {
      if (typeof s.screenX === 'number') {
        spawnCyanSparks(s.screenX, s.screenY, '#fbbf24', 12);
      }
      s.removed = true;
    }
  }
  for (const p of state.level.plates) {
    if (!p.fallen) {
      if (p.centerScreen) {
        spawnCyanSparks(p.centerScreen.x, p.centerScreen.y - 18, '#ef4444', 10);
      }
      p.falling = true;
      p.fallOffsetY = 0;
      p.fallVy = 120 + Math.random() * 180;
      p.vRot = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.6);
    }
  }

  if (state.timeoutModalTimerId) clearTimeout(state.timeoutModalTimerId);
  state.timeoutModalTimerId = setTimeout(showTimeoutModal, 1500);
}

function grantExtraTimeFromTimeout() {
  if (state.preCollapseSnapshot && state.level) {
    state.level.plates = state.preCollapseSnapshot.plates.map((p) => ({ ...p, fallOffsetY: 0, fallVy: 0 }));
    state.level.screws = state.preCollapseSnapshot.screws.map((s) => ({ ...s }));
    state.preCollapseSnapshot = null;
  }
  state.timeLeft = 30;
  state.lastWholeSec = 30;
  state.collapsing = false;
  state.collapseTimer = 0;
  state.timedOut = false;
  state.chainsCut = false;
  if (el.modalTimeout) {
    el.modalTimeout.classList.add('hidden');
    el.modalTimeout.classList.remove('active');
    el.modalTimeout.style.cssText = '';
  }
  updateHud();
}

function grantExtraHole() {
  if (state.bufferMax < 7) state.bufferMax++;
  state.jammed = false;
  state.paused = false;
  el.modalJam.classList.add('hidden');
  sound.playBoxSeal();
  renderBuffer();
  updateBoostButtonsUI();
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
  ctx.strokeStyle = '#fbbf24';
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
  const links = Math.max(3, Math.floor(dist / 12));
  const ang = Math.atan2(dy, dx);

  ctx.save();
  // 3D Brass Anchor Ring on top bar
  const ringGrad = ctx.createRadialGradient(x1 - 2, y1 - 2, 1, x1, y1, 7.5);
  ringGrad.addColorStop(0, '#fef08a');
  ringGrad.addColorStop(0.55, '#d97706');
  ringGrad.addColorStop(1, '#451a03');
  ctx.fillStyle = ringGrad;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x1, y1, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Interlocking 3D metallic chain links (alternating front ovals & side connector pins)
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    const lx = x1 + dx * t;
    const ly = y1 + dy * t;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);

    if (i % 2 === 0) {
      // Front-facing 3D oval link: dark rim + brushed steel/gold gradient + white specular streak
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2, 4.0, 0, 0, Math.PI * 2);
      ctx.stroke();

      const linkGrad = ctx.createLinearGradient(-7, -4, 7, 4);
      linkGrad.addColorStop(0, '#fde68a');
      linkGrad.addColorStop(0.5, '#cbd5e1');
      linkGrad.addColorStop(1, '#64748b');
      ctx.strokeStyle = linkGrad;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2, 4.0, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Specular highlight streak
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -1, 5.0, 2.2, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      // Side-profile vertical connector pin
      const pinGrad = ctx.createLinearGradient(-3, -2, 3, 2);
      pinGrad.addColorStop(0, '#475569');
      pinGrad.addColorStop(0.45, '#f8fafc');
      pinGrad.addColorStop(1, '#334155');
      ctx.fillStyle = pinGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-5.2, -2.4, 10.4, 4.8, 2.4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3D Metal bracket clip on plate top edge
  const brGrad = ctx.createLinearGradient(x2 - 8, y2 - 6, x2 + 8, y2 + 4);
  brGrad.addColorStop(0, '#fef08a');
  brGrad.addColorStop(0.5, '#d97706');
  brGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = brGrad;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x2 - 8, y2 - 6, 16, 10, 3);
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
  const depth = 11;
  const rectsPx = plateObj && plateObj.shape === 'L'
    ? getPlateRects(plateObj).map(r => ({
      x: padX + (r.x + (plateObj.offsetX || 0)) * areaW,
      y: padTop + (r.y + (plateObj.offsetY || 0)) * areaH,
      w: r.w * areaW,
      h: r.h * areaH,
    }))
    : [{ x: px, y: py, w: pw, h: ph }];

  ctx.save();
  // Deep multi-layer cast shadow onto underlying plates
  ctx.save();
  ctx.shadowColor = 'rgba(2, 6, 18, 0.72)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 10;
  drawPlateRects(ctx, rectsPx, rad, 0, depth, col.dark);
  ctx.restore();

  // 10px 3D bottom/side extrusion lip
  drawPlateRects(ctx, rectsPx, rad, 0, depth, col.dark);

  // Glossy semi-transparent acrylic / metallic surface gradient
  const faceGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  faceGrad.addColorStop(0, col.light);
  faceGrad.addColorStop(0.45, col.hex);
  faceGrad.addColorStop(1, col.dark);
  ctx.globalAlpha *= 0.84;
  drawPlateRects(ctx, rectsPx, rad, 0, 0, faceGrad);
  ctx.globalAlpha /= 0.84;

  // Glossy top specular sheen strip
  const sheenGrad = ctx.createLinearGradient(px, py, px, py + ph * 0.48);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  drawPlateRects(ctx, rectsPx, rad, 0, 0, sheenGrad);

  // Crisp inner top bevel highlight + outer edge
  drawPlateRects(ctx, rectsPx, rad, 0, 0, 'rgba(0,0,0,0)', 'rgba(255, 255, 255, 0.68)', 2.4);
  drawPlateRects(ctx, rectsPx, rad, 0, 0, 'rgba(0,0,0,0)', col.light, 1.2);

  // Subtle 3D metallic corner rivets
  const mainR = rectsPx[0];
  if (mainR && mainR.w > 28 && mainR.h > 28) {
    const rivets = [
      [mainR.x + 10, mainR.y + 10],
      [mainR.x + mainR.w - 10, mainR.y + 10],
      [mainR.x + 10, mainR.y + mainR.h - 10],
      [mainR.x + mainR.w - 10, mainR.y + mainR.h - 10],
    ];
    for (const [rx, ry] of rivets) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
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

  // Dark recessed Phillips (+) cross slot + subtle inner rim bevel
  ctx.save();
  ctx.translate(capX, capY);
  ctx.rotate(spinAngle);
  const sl = r * 0.45;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = Math.max(3.0, r * 0.3);
  ctx.beginPath();
  ctx.moveTo(-sl, 0.8);
  ctx.lineTo(sl, 0.8);
  ctx.moveTo(0.8, -sl);
  ctx.lineTo(0.8, sl);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(18, 9, 3, 0.9)';
  ctx.lineWidth = Math.max(2.4, r * 0.24);
  ctx.beginPath();
  ctx.moveTo(-sl, 0);
  ctx.lineTo(sl, 0);
  ctx.moveTo(0, -sl);
  ctx.lineTo(0, sl);
  ctx.stroke();
  ctx.restore();

  // Specular highlight glint on screw dome
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(capX - r * 0.34, capY - r * 0.34, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();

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
  if (rect.width <= 0 || rect.height <= 0) return;
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (el.boardCanvas.width !== targetW || el.boardCanvas.height !== targetH) {
    el.boardCanvas.width = targetW;
    el.boardCanvas.height = targetH;
  }
  const ctx = el.boardCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);

  if (state.comboTimer > 0) {
    state.comboTimer = Math.max(0, state.comboTimer - dt);
    if (state.comboTimer === 0) state.combo = 0;
  }

  ctx.save();
  if (state.shake > 0.1) {
    state.shake = Math.max(0, state.shake - dt * 28);
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  const beamY = 12;
  const padX = w * 0.05;
  const padTop = 54;
  const areaW = w - padX * 2;
  const areaH = h - padTop - 16;
  const screwR = Math.max(16, Math.min(w, h) * 0.048);

  drawTopMountingBeam(ctx, w, beamY);

  const sortedPlates = [...state.level.plates].sort((a, b) => a.layer - b.layer);

  // Pass 1: Draw metallic chains connecting top horizontal bar to hanging plates
  if (!state.chainsCut) {
    for (const p of sortedPlates) {
      if (p.fallen || p.falling) continue;
      const attachedCount = state.level.screws.filter(s => s.plateId === p.id && !s.removed).length;
      if (attachedCount === 0) continue;
      const px = padX + (p.x + p.offsetX) * areaW;
      const py = padTop + (p.y + p.offsetY) * areaH;
      const pw = p.w * areaW;
      if (attachedCount === 1) {
        const cx = px + pw * 0.5;
        drawMetalChain(ctx, cx, beamY + 10, cx, py + 4);
      } else {
        drawMetalChain(ctx, px + pw * 0.22, beamY + 10, px + pw * 0.22, py + 3);
        drawMetalChain(ctx, px + pw * 0.78, beamY + 10, px + pw * 0.78, py + 3);
      }
    }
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
      if (!state.collapsing) {
        p.falling = true;
        p.vy += 3.8 * dt;
        p.offsetX += p.vx * dt;
        p.offsetY += p.vy * dt;
        p.angle += p.vRot * dt;
        if (p.offsetY > 1.35) {
          p.fallen = true;
          updateHud();
          continue;
        }
      }
    } else if (attached.length === 1) {
      // Single-Screw Pendulum Gravity Physics around the remaining screw
      const pivScrew = attached[0];
      p.pivotNorm = { x: pivScrew.x, y: pivScrew.y };
      pivotX = padX + pivScrew.x * areaW;
      pivotY = padTop + pivScrew.y * areaH;

      const comX = px + pw * 0.5;
      const comY = py + ph * 0.5;
      const dx = comX - pivotX;
      const dy = comY - pivotY;
      const targetAngle = Math.hypot(dx, dy) > 2 ? Math.atan2(dx, dy) : 0;
      const angAcc = 22 * Math.sin(targetAngle - p.angle) - 5.5 * p.angularVelocity;
      p.angularVelocity += angAcc * dt;
      p.angle += p.angularVelocity * dt;
    } else {
      // 2+ screws attached: locked at 0 rotation
      p.angle = 0;
      p.angularVelocity = 0;
      p.pivotNorm = null;
    }

    p.centerScreen = { x: px + pw * 0.5, y: py + ph * 0.5 };

    ctx.save();
    ctx.translate(0, p.fallOffsetY || 0);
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

      // Recessed 3D metallic screw socket
      ctx.save();
      const sockGrad = ctx.createRadialGradient(lx - 2, ly - 2, 1, lx, ly, screwR * 0.86);
      sockGrad.addColorStop(0, '#090d16');
      sockGrad.addColorStop(0.68, '#1e293b');
      sockGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = sockGrad;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lx, ly, screwR * 0.82, 0, Math.PI * 2);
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

        // Special screw overlays: Key, Padlock, Frozen Ice
        if (s.special === 'key') {
          ctx.save();
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(lx + shakeX + screwR * 0.68, ly - screwR * 0.68, screwR * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#451a03';
          ctx.font = `900 ${Math.round(screwR * 0.55)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('K', lx + shakeX + screwR * 0.68, ly - screwR * 0.66);
          ctx.restore();
        } else if (s.locked) {
          ctx.save();
          ctx.fillStyle = '#ef4444';
          ctx.strokeStyle = '#fef2f2';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(lx + shakeX + screwR * 0.68, ly - screwR * 0.68, screwR * 0.44, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = `900 ${Math.round(screwR * 0.5)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('L', lx + shakeX + screwR * 0.68, ly - screwR * 0.66);
          ctx.restore();
        }
        if (s.iceLeft && s.iceLeft > 0) {
          ctx.save();
          ctx.strokeStyle = '#67e8f9';
          ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(lx + shakeX, ly, screwR * 1.12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ecfeff';
          ctx.font = `900 ${Math.round(screwR * 0.62)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(s.iceLeft), lx + shakeX + screwR * 0.7, ly - screwR * 0.7);
          ctx.restore();
        }
      }
    }

    ctx.restore();
  }

  // Curved Bezier flying unscrew animations with trailing sparks
  for (let i = state.flyingScrews.length - 1; i >= 0; i--) {
    const fs = state.flyingScrews[i];
    fs.t += dt;
    const p = Math.min(1, fs.t / fs.dur);
    const inv = 1 - p;
    const cxPos = inv * inv * fs.sx + 2 * inv * p * fs.cx + p * p * fs.tx;
    const cyPos = inv * inv * fs.sy + 2 * inv * p * fs.cy + p * p * fs.ty;
    fs.angle += dt * 26;
    if (Math.random() < 0.65) {
      state.particles.push({
        x: cxPos,
        y: cyPos,
        vx: (Math.random() - 0.5) * 40,
        vy: 20 + Math.random() * 40,
        life: 0.22,
        maxLife: 0.22,
        color: SCREW_COLORS[fs.color].light,
        r: 2.2,
      });
    }
    drawScrewTopCap(ctx, cxPos, cyPos, screwR * (1 - 0.25 * p), fs.color, false, fs.angle, true, false);
    if (p >= 1) state.flyingScrews.splice(i, 1);
  }

  // Dust puffs when plates detach
  for (let i = state.dustPuffs.length - 1; i >= 0; i--) {
    const dp = state.dustPuffs[i];
    dp.x += dp.vx * dt;
    dp.y += dp.vy * dt;
    dp.r += 14 * dt;
    dp.life -= dt;
    if (dp.life <= 0) {
      state.dustPuffs.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, (dp.life / dp.maxLife) * 0.45);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(dp.x, dp.y, dp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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

  // Click ripple rings
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const rp = state.ripples[i];
    rp.life -= dt;
    if (rp.life <= 0) {
      state.ripples.splice(i, 1);
      continue;
    }
    const p = 1 - rp.life / rp.maxLife;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, rp.r + p * 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Floating score & combo popups
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.life -= dt;
    pop.y -= 38 * dt;
    if (pop.life <= 0) {
      state.popups.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
    ctx.font = '900 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#050814';
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  // Animated pulsing tutorial hand pointer on Level 1 before first tap
  if (state.levelNum === 1 && state.moves === 0 && !state.paused && !state.won && !state.timedOut) {
    const firstScrew = state.level.screws.find((s) => !s.removed && typeof s.screenX === 'number' && !isScrewBlocked(s));
    if (firstScrew) {
      const pulse = 1 + Math.sin(nowSec * 5) * 0.14;
      const bob = Math.sin(nowSec * 5) * 5;
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(firstScrew.screenX, firstScrew.screenY, screwR * 1.35 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.translate(firstScrew.screenX + 12, firstScrew.screenY + 20 + bob);
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👆', 0, 0);
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawHomeShowcase(nowSec) {
  if (state.screen !== 'home') return;
  const ctx = el.homeCanvas.getContext('2d');
  const w = el.homeCanvas.width;
  const h = el.homeCanvas.height;
  ctx.clearRect(0, 0, w, h);

  const sway = Math.sin(nowSec * 1.8) * 0.025;
  drawTopMountingBeam(ctx, w, 8);
  drawMetalChain(ctx, 84, 18, 84 + sway * 90, 48);
  drawMetalChain(ctx, 172, 18, 172 + sway * 90, 62);
  drawMetalChain(ctx, 256, 18, 256 + sway * 90, 48);

  ctx.save();
  ctx.translate(w / 2, 44);
  ctx.rotate(sway);
  ctx.translate(-w / 2, -44);
  drawSuspendedPlate(ctx, 32, 46, 118, 86, SCREW_COLORS.amber);
  drawSuspendedPlate(ctx, 190, 46, 118, 86, SCREW_COLORS.purple);
  drawSuspendedPlate(ctx, 76, 86, 128, 92, SCREW_COLORS.blue);
  drawSuspendedPlate(ctx, 146, 102, 128, 92, SCREW_COLORS.red);
  drawScrewTopCap(ctx, 64, 76, 13, 'amber', false, 0.2, true, false);
  drawScrewTopCap(ctx, 138, 122, 13, 'blue', false, nowSec * 0.5, true, false);
  drawScrewTopCap(ctx, 212, 144, 13, 'red', false, -0.3, true, false);
  drawScrewTopCap(ctx, 266, 80, 13, 'green', false, 0.1, true, false);
  ctx.restore();
}

function tick(now) {
  try {
    const dt = Math.min(0.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    const nowSec = now / 1000;

    if (
      state.screen === 'game' &&
      state.hasMadeFirstMove &&
      !state.paused &&
      !state.won &&
      !state.jammed &&
      !state.collapsing &&
      !state.timedOut &&
      !state.adInFlight &&
      el.modalWin?.classList.contains('hidden') &&
      el.modalJam?.classList.contains('hidden') &&
      el.modalTimeout?.classList.contains('hidden') &&
      el.pauseOverlay?.classList.contains('hidden')
    ) {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      const wholeSec = Math.ceil(state.timeLeft);
      if (wholeSec !== state.lastWholeSec) {
        state.lastWholeSec = wholeSec;
        if (wholeSec <= 10 && wholeSec > 0) {
          try { sound.playTick(); } catch {}
        }
        updateHud();
      }
      if (state.timeLeft <= 0) {
        triggerTimeUpCollapse();
      }
    }

    if (state.collapsing) {
      state.collapseTimer += dt;
      if (state.level) {
        for (const p of state.level.plates) {
          if (p.fallen) continue;
          p.fallVy = (p.fallVy || 120) + 1800 * dt;
          p.fallOffsetY = (p.fallOffsetY || 0) + p.fallVy * dt;
          p.angle = (p.angle || 0) + (p.vRot || 1.5) * dt;
        }
      }
      if (state.collapseTimer >= 1.4) {
        showTimeoutModal();
      }
    }

    drawHomeShowcase(nowSec);
    drawBoard(dt, nowSec);
  } catch (e) {
    console.error('Tick loop error:', e);
  }
  requestAnimationFrame(tick);
}

function safePlayClick() {
  try { sound.playClick(); } catch {}
}

function init() {
  // Attach Menu & Play button navigation first so audio/canvas issues never block starting
  el.btnHomePlay?.addEventListener('click', () => {
    safePlayClick();
    if (window.TapZonePrize) {
      window.TapZonePrize.openModeModal({ allow1v1: false, onStart: () => startLevel(state.save.unlocked) });
    } else {
      startLevel(state.save.unlocked);
    }
  });
  el.btnHomeLevels?.addEventListener('click', () => { safePlayClick(); showScreen('levels'); });
  el.btnHomeMute?.addEventListener('click', toggleMute);
  el.btnHomeArcade?.addEventListener('click', () => {
    safePlayClick();
    const arcadeUrl = 'https://t.me/TapZoneArcadeBot/arcade';
    try {
      if (window.Telegram?.WebApp?.openTelegramLink) {
        window.Telegram.WebApp.openTelegramLink(arcadeUrl);
        return;
      }
    } catch (_) {}
    window.open(arcadeUrl, '_blank', 'noopener,noreferrer');
  });
  el.btnHudMute?.addEventListener('click', toggleMute);
  el.btnHudPause?.addEventListener('click', () => {
    if (state.screen !== 'game' || state.won || state.jammed || state.collapsing || state.timedOut) return;
    safePlayClick();
    state.paused = true;
    sound.setAdMuted(true);
    el.boardCanvas?.classList.add('is-board-blurred');
    if (el.pauseOverlay) {
      el.pauseOverlay.classList.remove('hidden');
      el.pauseOverlay.style.cssText = 'position: fixed !important; inset: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; z-index: 99999 !important; pointer-events: auto !important;';
    }
  });
  el.btnPauseResume?.addEventListener('click', () => {
    safePlayClick();
    state.paused = false;
    sound.setAdMuted(false);
    el.boardCanvas?.classList.remove('is-board-blurred');
    if (el.pauseOverlay) {
      el.pauseOverlay.classList.add('hidden');
      el.pauseOverlay.style.cssText = '';
    }
  });
  el.btnPauseRestart?.addEventListener('click', () => {
    safePlayClick();
    sound.setAdMuted(false);
    el.boardCanvas?.classList.remove('is-board-blurred');
    startLevel(state.levelNum);
  });
  el.btnPauseLobby?.addEventListener('click', () => {
    safePlayClick();
    const lobbyUrl = 'https://tapzone-arcade-lobby.vercel.app';
    try {
      if (window.Telegram?.WebApp?.openLink) {
        window.Telegram.WebApp.openLink(lobbyUrl);
        return;
      }
    } catch (_) {}
    window.location.href = lobbyUrl;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.screen === 'game') {
      if (state.paused) el.btnPauseResume?.click();
      else el.btnHudPause?.click();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === 'game' && !state.paused && !state.won && !state.jammed && !state.timedOut && !state.adInFlight) {
      el.btnHudPause?.click();
    }
  });
  el.btnPauseLevels?.addEventListener('click', () => {
    safePlayClick();
    sound.setAdMuted(false);
    hideModals();
    showScreen('levels');
  });
  el.btnPauseMute?.addEventListener('click', toggleMute);
  el.btnLevelsBack?.addEventListener('click', () => { safePlayClick(); showScreen('home'); });
  el.btnHudLevels?.addEventListener('click', () => { safePlayClick(); state.paused = true; showScreen('levels'); });
  el.btnHudInvite?.addEventListener('click', handleInviteClick);

  el.btnBoostHole?.addEventListener('click', () => { safePlayClick(); runRewardedBoost('hole', grantExtraHole); });
  el.btnBoostMatch?.addEventListener('click', () => {
    safePlayClick();
    if ((state.save.freeMagnetCharges || 0) > 0) {
      state.save.freeMagnetCharges--;
      writeSave(state.save);
      updateBoostButtonsUI();
      grantAutoMatch();
      return;
    }
    runRewardedBoost('match', grantAutoMatch);
  });
  el.btnBoostSmash?.addEventListener('click', () => { safePlayClick(); runRewardedBoost('smash', grantSmashPlate); });
  el.btnJamHole?.addEventListener('click', () => { safePlayClick(); runRewardedBoost('hole', grantExtraHole); });

  el.btnWinNext?.addEventListener('click', () => {
    safePlayClick();
    const next = state.levelNum + 1;
    showLevelTransitionAd(() => startLevel(next));
  });
  el.btnWinReplay?.addEventListener('click', () => { safePlayClick(); startLevel(state.levelNum); });
  el.btnWinLevels?.addEventListener('click', () => { safePlayClick(); hideModals(); showScreen('levels'); });
  el.btnJamRetry?.addEventListener('click', () => { safePlayClick(); startLevel(state.levelNum); });
  el.btnJamLevels?.addEventListener('click', () => { safePlayClick(); hideModals(); showScreen('levels'); });
  el.btnTimeoutExtra?.addEventListener('click', () => { safePlayClick(); runRewardedBoost('extraTime', grantExtraTimeFromTimeout); });
  el.btnTimeoutRetry?.addEventListener('click', () => { safePlayClick(); startLevel(state.levelNum); });
  el.btnTimeoutLevels?.addEventListener('click', () => { safePlayClick(); hideModals(); showScreen('levels'); });

  el.boardCanvas?.addEventListener('pointermove', (e) => {
    const hit = findScrewAtPointer(e.clientX, e.clientY);
    state.hoverScrewId = hit ? hit.id : null;
    el.boardCanvas.style.cursor = hit ? 'pointer' : 'default';
  });

  el.boardCanvas?.addEventListener('pointerleave', () => {
    state.hoverScrewId = null;
    el.boardCanvas.style.cursor = 'default';
  });

  let lastPointerTapMs = 0;
  el.boardCanvas?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    lastPointerTapMs = performance.now();
    handleBoardTap(e.clientX, e.clientY);
  });

  el.boardCanvas?.addEventListener('click', (e) => {
    if (performance.now() - lastPointerTapMs < 250) return;
    handleBoardTap(e.clientX, e.clientY);
  });

  window.addEventListener('resize', resizeBoardCanvas);

  TMA.init();
  updateMuteUI();
  updateInviteButtonUI();
  setInterval(updateInviteButtonUI, 1000);
  showScreen('home');
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
