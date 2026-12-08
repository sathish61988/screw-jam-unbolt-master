(function (global) {
  "use strict";

  const FIREBASE_DB_URL = "https://tapzone-arcade-default-rtdb.asia-southeast1.firebasedatabase.app";
  const FIREBASE_APP_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js";
  const FIREBASE_DB_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js";
  const APP_NAME = "tapzone-prize";
  const MAX_SOLO_WINS_PER_DAY = 5;
  const MAX_FRIEND_MATCHES_PER_DAY = 2;

  const tg = global.Telegram && global.Telegram.WebApp;

  function resolveUid() {
    try {
      const tgId = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id;
      if (tgId) return String(tgId);
    } catch (_) {}
    try {
      const urlUid = new URLSearchParams(global.location.search).get("uid");
      if (urlUid && urlUid.trim() && urlUid.trim() !== "guest_browser") {
        try { localStorage.setItem("tz_uid", urlUid.trim()); } catch (_) {}
        return urlUid.trim();
      }
    } catch (_) {}
    try {
      const verified = (localStorage.getItem("tz_verified_uid") || "").trim();
      if (verified && verified !== "guest_browser") return verified;
      const stored = (localStorage.getItem("tz_uid") || "").trim();
      if (stored && stored !== "guest_browser") return stored;
      const generated = "web_" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem("tz_uid", generated);
      return generated;
    } catch (_) {}
    return "web_" + Math.random().toString(36).slice(2, 10);
  }

  const uid = resolveUid();

  let dbInstance = null;
  let userRef = null;
  let currentUserData = {
    coins: 100,
    wallet: 0,
    referredBy: null,
    matchesPlayed: 0,
    referralRewarded: false,
    soloPrizeDate: "",
    soloPrizeWins: 0,
    friendPrizeLog: {}
  };

  let activeMatch = {
    mode: "free", // "free" | "solo" | "1v1"
    friendId: "",
    settled: false
  };

  function getTodayStr() {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function sanitizeKey(str) {
    return String(str || "friend").replace(/[.#$\[\]/\s]+/g, "_").slice(0, 48) || "friend";
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Load failed")), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => {
        s.dataset.loaded = "1";
        resolve();
      };
      s.onerror = () => reject(new Error("Load failed"));
      document.head.appendChild(s);
    });
  }

  async function getDb() {
    if (dbInstance) return dbInstance;
    if (!global.firebase || !global.firebase.initializeApp) {
      await loadScript(FIREBASE_APP_CDN);
    }
    if (!global.firebase || !global.firebase.database) {
      await loadScript(FIREBASE_DB_CDN);
    }
    const fb = global.firebase;
    const existing = fb.apps && fb.apps.find((a) => a.name === APP_NAME);
    const app = existing || fb.initializeApp({ databaseURL: FIREBASE_DB_URL }, APP_NAME);
    dbInstance = fb.database(app);
    return dbInstance;
  }

  function injectStylesAndHud() {
    if (document.getElementById("tz-prize-styles")) return;
    const style = document.createElement("style");
    style.id = "tz-prize-styles";
    style.textContent = `
      .tz-prize-hud {
        position: fixed;
        top: max(6px, env(safe-area-inset-top, 6px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 950;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 26px;
        padding: 0 11px;
        border-radius: 999px;
        background: rgba(8, 12, 28, 0.86);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 209, 102, 0.55);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        font-weight: 800;
        color: #f8fafc;
        pointer-events: none;
        white-space: nowrap;
      }
      .tz-hud-coins { color: #ffd166; }
      .tz-hud-sep { opacity: 0.35; }
      .tz-hud-wallet { color: #2ee59d; }
      .tz-prize-backdrop {
        position: fixed;
        inset: 0;
        z-index: 990;
        background: rgba(4, 7, 17, 0.78);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .tz-prize-backdrop.hidden { display: none !important; }
      .tz-prize-card {
        position: relative;
        width: 100%;
        max-width: 380px;
        border-radius: 20px;
        padding: 18px 16px 16px;
        background: linear-gradient(165deg, rgba(19, 29, 61, 0.96), rgba(10, 16, 36, 0.98));
        border: 1.5px solid rgba(255, 209, 102, 0.55);
        box-shadow: 0 20px 44px rgba(0, 0, 0, 0.7);
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .tz-prize-close {
        position: absolute;
        top: 12px;
        right: 12px;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 1px solid rgba(255,255,255,0.25);
        background: rgba(15,23,42,0.8);
        color: #fff;
        font-weight: 900;
        cursor: pointer;
      }
      .tz-prize-title { margin: 0; font-size: 17px; font-weight: 900; color: #ffd166; }
      .tz-prize-sub { margin: 0; font-size: 12px; color: #94a3b8; }
      .tz-mode-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 11px 12px;
        border-radius: 14px;
        border: 1px solid rgba(255,255,255,0.16);
        background: rgba(15, 23, 42, 0.85);
        color: #fff;
        cursor: pointer;
        text-align: left;
        font-family: inherit;
      }
      .tz-mode-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .tz-mode-btn--solo { border-color: rgba(255, 209, 102, 0.55); background: linear-gradient(135deg, rgba(251,191,36,0.16), rgba(15,23,42,0.9)); }
      .tz-mode-btn--1v1 { border-color: rgba(255, 46, 151, 0.55); background: linear-gradient(135deg, rgba(255,46,151,0.18), rgba(15,23,42,0.9)); }
      .tz-mode-name { font-size: 13.5px; font-weight: 800; display: block; }
      .tz-mode-desc { font-size: 11px; color: #cbd5e1; display: block; margin-top: 2px; }
      .tz-mode-pill { font-size: 11px; font-weight: 900; padding: 4px 8px; border-radius: 999px; background: rgba(255,255,255,0.12); white-space: nowrap; }
      .tz-friend-input {
        width: 100%;
        height: 34px;
        padding: 0 10px;
        border-radius: 10px;
        border: 1px solid rgba(255,255,255,0.2);
        background: rgba(6, 9, 19, 0.8);
        color: #fff;
        font-size: 12px;
        box-sizing: border-box;
      }
      .tz-prize-toast {
        position: fixed;
        bottom: max(20px, env(safe-area-inset-bottom, 20px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 995;
        padding: 9px 16px;
        border-radius: 999px;
        background: rgba(10, 16, 36, 0.94);
        border: 1px solid rgba(46, 229, 157, 0.6);
        color: #fff;
        font-size: 12.5px;
        font-weight: 800;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      }
      .tz-prize-toast.hidden { display: none !important; }
    `;
    document.head.appendChild(style);

    const hud = document.createElement("div");
    hud.id = "tz-prize-hud";
    hud.className = "tz-prize-hud";
    hud.innerHTML =
      '<span class="tz-hud-coins">🪙 <span id="tzHudCoins">100</span></span>' +
      '<span class="tz-hud-sep">|</span>' +
      '<span class="tz-hud-wallet">💳 <span id="tzHudWallet">₹0.00</span></span>';
    document.body.appendChild(hud);

    const modal = document.createElement("div");
    modal.id = "tz-prize-modal";
    modal.className = "tz-prize-backdrop hidden";
    modal.innerHTML = `
      <div class="tz-prize-card" role="dialog" aria-modal="true" aria-labelledby="tzPrizeModalTitle">
        <button id="tzPrizeClose" class="tz-prize-close" type="button" aria-label="Close">✕</button>
        <h3 id="tzPrizeModalTitle" class="tz-prize-title">🏆 Select Match Mode</h3>
        <p class="tz-prize-sub">Balance: <strong id="tzModalBalText">🪙 100 • ₹0.00</strong></p>

        <button id="tzModeFree" class="tz-mode-btn" type="button">
          <span>
            <span class="tz-mode-name">🆓 Free Play</span>
            <span class="tz-mode-desc">Play for fun — no entry fee</span>
          </span>
          <span class="tz-mode-pill">FREE</span>
        </button>

        <button id="tzModeSolo" class="tz-mode-btn tz-mode-btn--solo" type="button">
          <span>
            <span class="tz-mode-name">🏆 Solo Prize Match</span>
            <span id="tzSoloDesc" class="tz-mode-desc">Win +₹0.25 Wallet • Max 5 wins/day</span>
          </span>
          <span class="tz-mode-pill">-100 🪙</span>
        </button>

        <div id="tz1v1Wrap">
          <input id="tzFriendIdInput" class="tz-friend-input" type="text" maxlength="40" placeholder="Friend ID or Room Code (for 1v1 limit)" />
          <button id="tzMode1v1" class="tz-mode-btn tz-mode-btn--1v1" type="button" style="margin-top:6px;">
            <span>
              <span class="tz-mode-name">⚔️ 1v1 Friend Challenge</span>
              <span class="tz-mode-desc">Win +₹0.40 Wallet • Max 2/day per friend</span>
            </span>
            <span class="tz-mode-pill">-200 🪙</span>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const toast = document.createElement("div");
    toast.id = "tz-prize-toast";
    toast.className = "tz-prize-toast hidden";
    document.body.appendChild(toast);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("tz-prize-toast");
    if (!el) return;
    if (toastTimer) clearTimeout(toastTimer);
    el.textContent = msg;
    el.classList.remove("hidden");
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function renderHud() {
    const coinsEl = document.getElementById("tzHudCoins");
    const walletEl = document.getElementById("tzHudWallet");
    const balText = document.getElementById("tzModalBalText");
    const c = Math.max(0, Math.floor(Number(currentUserData.coins || 0)));
    const w = Math.max(0, Number(currentUserData.wallet || 0)).toFixed(2);
    if (coinsEl) coinsEl.textContent = c.toLocaleString("en-IN");
    if (walletEl) walletEl.textContent = "₹" + w;
    if (balText) balText.textContent = "🪙 " + c.toLocaleString("en-IN") + " • ₹" + w;
  }

  let isFirebaseCoinsLoaded = false;
  let serverCoins = 0;

  function writeLastCoinSource(targetUid, delta, before, after) {
    try {
      if (!targetUid) return;
      fetch(FIREBASE_DB_URL + "/users/" + encodeURIComponent(targetUid) + "/lastCoinSource.json", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: "screw-jam-unbolt-master-repo", delta, before, after, ts: Date.now() }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  async function initFirebase() {
    injectStylesAndHud();
    renderHud();
    try {
      const db = await getDb();
      userRef = db.ref("users/" + uid);
      userRef.on("value", (snap) => {
        const val = snap.val();
        if (!val) {
          const initial = {
            coins: 100,
            wallet: 0,
            referredBy: null,
            matchesPlayed: 0,
            referralRewarded: false
          };
          serverCoins = initial.coins;
          isFirebaseCoinsLoaded = true;
          userRef.set(initial).catch(() => {});
          currentUserData = Object.assign({}, currentUserData, initial);
        } else {
          serverCoins = typeof val.coins === "number" ? Math.max(0, Math.floor(val.coins)) : 0;
          currentUserData.coins = serverCoins;
          isFirebaseCoinsLoaded = true;
          currentUserData.wallet = typeof val.wallet === "number" ? val.wallet : 0;
          currentUserData.referredBy = val.referredBy || null;
          currentUserData.matchesPlayed = typeof val.matchesPlayed === "number" ? val.matchesPlayed : 0;
          currentUserData.referralRewarded = Boolean(val.referralRewarded);
          currentUserData.soloPrizeDate = val.soloPrizeDate || "";
          currentUserData.soloPrizeWins = typeof val.soloPrizeWins === "number" ? val.soloPrizeWins : 0;
          currentUserData.friendPrizeLog = val.friendPrizeLog || {};
        }
        renderHud();
      });
    } catch (_) {}
  }

  async function deductCoinsTx(cost) {
    if (!isFirebaseCoinsLoaded) return false;
    const db = await getDb();
    const ref = db.ref("users/" + uid + "/coins");
    let beforeVal = serverCoins;
    const res = await ref.transaction((curr) => {
      const val = typeof curr === "number" ? curr : serverCoins;
      beforeVal = val;
      if (val < cost) return; // abort
      return val - cost;
    });
    if (res.committed) {
      const afterVal = Math.max(0, Math.floor(Number(res.snapshot.val() || 0)));
      serverCoins = afterVal;
      writeLastCoinSource(uid, -cost, beforeVal, afterVal);
    }
    return res.committed;
  }

  function openModeModal(opts) {
    injectStylesAndHud();
    renderHud();
    const allow1v1 = Boolean(opts && opts.allow1v1);
    const defaultFriendId = (opts && opts.defaultFriendId) || "";
    const onStart = (opts && opts.onStart) || function () {};

    const modal = document.getElementById("tz-prize-modal");
    const wrap1v1 = document.getElementById("tz1v1Wrap");
    const friendInput = document.getElementById("tzFriendIdInput");
    const btnClose = document.getElementById("tzPrizeClose");
    const btnFree = document.getElementById("tzModeFree");
    const btnSolo = document.getElementById("tzModeSolo");
    const btn1v1 = document.getElementById("tzMode1v1");
    const soloDesc = document.getElementById("tzSoloDesc");

    const today = getTodayStr();
    const soloWinsToday = currentUserData.soloPrizeDate === today ? currentUserData.soloPrizeWins : 0;
    if (soloDesc) {
      soloDesc.textContent = "Win +₹0.25 Wallet • Today: " + soloWinsToday + "/" + MAX_SOLO_WINS_PER_DAY + " wins";
    }
    if (wrap1v1) wrap1v1.style.display = allow1v1 ? "block" : "none";
    if (friendInput) friendInput.value = defaultFriendId;

    function close() {
      modal.classList.add("hidden");
    }

    btnClose.onclick = close;
    modal.onclick = (e) => {
      if (e.target === modal) close();
    };

    btnFree.onclick = () => {
      activeMatch = { mode: "free", friendId: "", settled: false };
      close();
      onStart("free");
    };

    btnSolo.onclick = async () => {
      if (soloWinsToday >= MAX_SOLO_WINS_PER_DAY) {
        showToast("⏳ Daily Solo Prize limit (5/5 wins) reached!");
        return;
      }
      if (currentUserData.coins < 100) {
        showToast("⚠️ Need 100 Coins for Solo Prize Match!");
        return;
      }
      btnSolo.disabled = true;
      try {
        const ok = await deductCoinsTx(100);
        if (!ok) {
          showToast("⚠️ Insufficient Coins (need 100)!");
          return;
        }
        activeMatch = { mode: "solo", friendId: "", settled: false };
        close();
        showToast("🏆 -100 Coins • Solo Prize Match Started!");
        onStart("solo");
      } catch (_) {
        showToast("⚠️ Network error. Try again.");
      } finally {
        btnSolo.disabled = false;
      }
    };

    if (btn1v1) {
      btn1v1.onclick = async () => {
        const fKey = sanitizeKey((friendInput && friendInput.value) || defaultFriendId || "friend");
        const logKey = today + "_" + fKey;
        const usedWithFriend = Number((currentUserData.friendPrizeLog && currentUserData.friendPrizeLog[logKey]) || 0);
        if (usedWithFriend >= MAX_FRIEND_MATCHES_PER_DAY) {
          showToast("⏳ Max 2 prize matches/day with this friend!");
          return;
        }
        if (currentUserData.coins < 200) {
          showToast("⚠️ Need 200 Coins for 1v1 Challenge!");
          return;
        }
        btn1v1.disabled = true;
        try {
          const ok = await deductCoinsTx(200);
          if (!ok) {
            showToast("⚠️ Insufficient Coins (need 200)!");
            return;
          }
          const db = await getDb();
          await db.ref("users/" + uid + "/friendPrizeLog/" + logKey).transaction((c) => (typeof c === "number" ? c : 0) + 1);
          activeMatch = { mode: "1v1", friendId: fKey, settled: false };
          close();
          showToast("⚔️ -200 Coins • 1v1 Challenge Started!");
          onStart("1v1");
        } catch (_) {
          showToast("⚠️ Network error. Try again.");
        } finally {
          btn1v1.disabled = false;
        }
      };
    }

    modal.classList.remove("hidden");
  }

  const WINNERS_RTDB_URL = FIREBASE_DB_URL + "/winners.json";
  const _reportedWinKeys = new Set();
  function getPlayerDisplayName() {
    try {
      const q = new URLSearchParams(global.location.search).get("uname");
      if (q && q.trim()) {
        const clean = q.trim().slice(0, 24);
        try { localStorage.setItem("tz_verified_name", clean); } catch (_) {}
        return clean;
      }
    } catch (_) {}
    try {
      const tgFirst = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name;
      if (tgFirst && String(tgFirst).trim()) return String(tgFirst).trim().slice(0, 24);
    } catch (_) {}
    try {
      const lsName = localStorage.getItem("tz_verified_name");
      if (lsName && lsName.trim() && lsName.trim() !== "Explorer") return lsName.trim().slice(0, 24);
    } catch (_) {}
    return "Player";
  }
  function reportLiveWinner(gameTitle, rewardText, eventKey) {
    try {
      if (!rewardText) return;
      if (eventKey) {
        if (_reportedWinKeys.has(eventKey)) return;
        _reportedWinKeys.add(eventKey);
      }
      fetch(WINNERS_RTDB_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: getPlayerDisplayName(),
          game: gameTitle,
          reward: String(rewardText).trim(),
          uid: uid,
          ts: Date.now(),
        }),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  }

  async function recordMatchEnd(opts) {
    if (activeMatch.settled) return;
    activeMatch.settled = true;
    const won = Boolean(opts && opts.won);
    const today = getTodayStr();

    try {
      const db = await getDb();

      // 1. Prize Payout
      if (won && activeMatch.mode === "solo") {
        const winsToday = currentUserData.soloPrizeDate === today ? currentUserData.soloPrizeWins : 0;
        if (winsToday < MAX_SOLO_WINS_PER_DAY) {
          await db.ref("users/" + uid).update({
            soloPrizeDate: today,
            soloPrizeWins: winsToday + 1
          });
          await db.ref("users/" + uid + "/wallet").transaction((w) => {
            const curr = typeof w === "number" ? w : 0;
            return Math.round((curr + 0.25) * 100) / 100;
          });
          showToast("🏆 You won +₹0.25 Wallet!");
          reportLiveWinner("Screw Jam", "₹0.25", "sj_solo_" + today + "_" + (winsToday + 1));
        }
      } else if (won && activeMatch.mode === "1v1") {
        await db.ref("users/" + uid + "/wallet").transaction((w) => {
          const curr = typeof w === "number" ? w : 0;
          return Math.round((curr + 0.40) * 100) / 100;
        });
        showToast("⚔️ 1v1 Victory! +₹0.40 Wallet!");
        reportLiveWinner("Screw Jam", "₹0.40", "sj_1v1_" + Date.now());
      } else if (won) {
        reportLiveWinner("Screw Jam", "Level Clear", "sj_free_" + Date.now());
      }

      // 2. Referral Reward Trigger (any match: Free or Prize)
      const mpTx = await db.ref("users/" + uid + "/matchesPlayed").transaction((m) => (typeof m === "number" ? m : 0) + 1);
      const newMatches = mpTx.snapshot.val() || 0;

      const userSnap = await db.ref("users/" + uid).once("value");
      const u = userSnap.val() || {};
      if (u.referredBy && u.referredBy !== uid && u.referralRewarded !== true && newMatches >= 2) {
        const refTx = await db.ref("users/" + uid + "/referralRewarded").transaction((flag) => {
          if (flag === true) return;
          return true;
        });
        if (refTx.committed) {
          const refCoinTx = await db.ref("users/" + u.referredBy + "/coins").transaction((c) => (typeof c === "number" ? c : 0) + 250);
          if (refCoinTx && refCoinTx.committed) {
            const afterRef = Math.max(0, Math.floor(Number(refCoinTx.snapshot.val() || 0)));
            writeLastCoinSource(u.referredBy, 250, Math.max(0, afterRef - 250), afterRef);
          }
        }
      }
    } catch (_) {}
  }

  initFirebase();

  global.TapZonePrize = {
    uid: uid,
    openModeModal: openModeModal,
    recordMatchEnd: recordMatchEnd
  };
})(window);
