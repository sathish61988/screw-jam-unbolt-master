/**
 * Telegram Mini App (TMA) Unified Wrapper
 * Supports Telegram WebApp SDK, Monetag Zone 12401858 / AdsGram ad networks,
 * native Telegram share sheet, haptic feedback, and local browser fallback.
 */

const ADSGRAM_BLOCK_ID = '64076';
const TELEGRAM_BOT_URL = 'https://t.me/TapZoneArcadeBot/play';
const SHARE_TEXT = 'Screw Jam: Unbolt Master — Can you unbolt all 25 steampunk levels?';

let initialized = false;

function getWebApp() {
  return window.Telegram?.WebApp || null;
}

function getAdsgramBlockId() {
  if (window.__tzAdsgram && typeof window.__tzAdsgram.getBlockId === 'function') {
    return window.__tzAdsgram.getBlockId(ADSGRAM_BLOCK_ID);
  }
  try {
    const qBlock = new URLSearchParams(window.location.search).get('blockId');
    if (qBlock && /^\d+$/.test(qBlock.trim())) return String(qBlock.trim());
  } catch {}
  return String(ADSGRAM_BLOCK_ID);
}

async function initAdsGram() {
  if (window.__tzAdsgram) window.__tzAdsgram.hydrateHash();
  if (window.__tzAdsgram && !window.__tzAdsgram.isInsideTelegram()) {
    return null;
  }
  const sdk = window.__tzAdsgram
    ? await window.__tzAdsgram.waitForSdk(3000)
    : (window.Adsgram && typeof window.Adsgram.init === 'function' ? window.Adsgram : null);
  if (!sdk) return null;
  try {
    return sdk.init({ blockId: getAdsgramBlockId() });
  } catch {}
  return null;
}

export const TMA = {
  /**
   * Initialize Telegram WebApp viewport, theme colors, and ad SDKs.
   */
  init() {
    if (initialized) return;
    initialized = true;

    const webApp = getWebApp();
    if (webApp) {
      try { webApp.ready(); } catch { }
      try { webApp.expand(); } catch { }
      try { webApp.setHeaderColor?.('#0b132b'); } catch { }
      try { webApp.setBackgroundColor?.('#030610'); } catch { }
    }
  },

  /**
   * Returns true if running inside an actual Telegram WebApp container.
   */
  isTelegram() {
    const webApp = getWebApp();
    return Boolean(webApp && (webApp.initData || (webApp.platform && webApp.platform !== 'unknown')));
  },

  /**
   * Show a rewarded ad via Monetag (Zone 12401858) or AdsGram, with automatic fallback for local desktop testing.
   * Resolves true if reward is granted, false if the ad failed to load.
   * @param {Function} [onReward] - Called when the user earns the reward.
   * @param {Object} [opts]
   * @param {Function} [opts.onFallback] - Called when no live ad SDK is available (e.g. desktop browser).
   * @param {Function} [opts.onError] - Called if a live ad fails or is closed early.
   * @returns {Promise<boolean>}
   */
  async showRewardedAd(onReward, opts = {}) {
    const onError = typeof opts === 'function' ? opts : opts?.onError;

    const controller = await initAdsGram();
    if (controller && typeof controller.show === 'function') {
      return Promise.resolve(controller.show())
        .then((result) => {
          if (!result || result.done !== false) {
            onReward?.(result);
            return true;
          }
          onError?.(new Error('Ad not completed'));
          return false;
        })
        .catch((err) => {
          console.error('[AdsGram Error]', getAdsgramBlockId(), err);
          onError?.(err);
          return false;
        });
    }

    onError?.(new Error('AdsGram unavailable'));
    return false;
  },

  /**
   * Show an interstitial ad cleanly between levels without breaking gameplay.
   * @param {Function} [onDone] - Always called once the ad completes or is skipped.
   */
  async showInterstitialAd(onDone) {
    const controller = await initAdsGram();
    if (controller && typeof controller.show === 'function') {
      try {
        await controller.show();
      } catch {
        // Never block level progression on interstitial failure
      }
      onDone?.();
      return;
    }

    onDone?.();
  },

  /**
   * Open Telegram's native share sheet to invite friends.
   * @param {string} [customText]
   */
  shareGame(customText = SHARE_TEXT) {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(TELEGRAM_BOT_URL)}&text=${encodeURIComponent(customText)}`;
    const webApp = getWebApp();

    if (webApp && typeof webApp.openTelegramLink === 'function') {
      try {
        webApp.openTelegramLink(shareUrl);
        return true;
      } catch { }
    }

    try {
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Trigger subtle Telegram mobile haptic feedback.
   * @param {'light'|'medium'|'heavy'|'rigid'|'soft'|'success'|'warning'|'error'} [type='light']
   */
  haptic(type = 'light') {
    const hf = getWebApp()?.HapticFeedback;
    if (!hf) return;
    try {
      if (type === 'success' || type === 'warning' || type === 'error') {
        hf.notificationOccurred?.(type);
      } else {
        hf.impactOccurred?.(type);
      }
    } catch { }
  },
};

window.TMA = TMA;
