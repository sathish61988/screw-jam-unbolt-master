/**
 * Telegram Mini App (TMA) Unified Wrapper
 * Supports Telegram WebApp SDK, AdsGram / Monetag ad networks,
 * native Telegram share sheet, haptic feedback, and local browser fallback.
 */

const ADSGRAM_BLOCK_ID = 'YOUR_ADSGRAM_BLOCK_ID';
const TELEGRAM_BOT_URL = 'https://t.me/ScrewJamUnboltBot/app';
const SHARE_TEXT = 'Screw Jam: Unbolt Master — Can you unbolt all 25 steampunk levels?';

let adsgramController = null;
let initialized = false;

function getWebApp() {
  return window.Telegram?.WebApp || null;
}

function initAdsGram() {
  if (adsgramController) return adsgramController;
  try {
    if (window.Adsgram && typeof window.Adsgram.init === 'function' && ADSGRAM_BLOCK_ID !== 'YOUR_ADSGRAM_BLOCK_ID') {
      adsgramController = window.Adsgram.init({ blockId: ADSGRAM_BLOCK_ID });
    }
  } catch {
    adsgramController = null;
  }
  return adsgramController;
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

    initAdsGram();
  },

  /**
   * Returns true if running inside an actual Telegram WebApp container.
   */
  isTelegram() {
    const webApp = getWebApp();
    return Boolean(webApp && (webApp.initData || (webApp.platform && webApp.platform !== 'unknown')));
  },

  /**
   * Show a rewarded ad via AdsGram or Monetag, with automatic fallback for local desktop testing.
   * @param {Function} onReward - Called when the user earns the reward.
   * @param {Object} [opts]
   * @param {Function} [opts.onFallback] - Called when no live ad SDK is available (e.g. desktop browser).
   * @param {Function} [opts.onError] - Called if a live ad fails or is closed early.
   */
  async showRewardedAd(onReward, opts = {}) {
    const { onFallback, onError } = opts;
    const controller = initAdsGram();

    if (controller && typeof controller.show === 'function') {
      try {
        const result = await controller.show();
        if (!result || result.done !== false) {
          onReward?.();
        } else {
          onError?.(new Error('Ad not completed'));
        }
      } catch (err) {
        onError?.(err);
      }
      return;
    }

    // Monetag Rewarded Interstitial / Pop hook (if script tag is added in index.html)
    const monetagFn = typeof window.show_monetag === 'function'
      ? window.show_monetag
      : (typeof window.Monetag?.showRewarded === 'function' ? () => window.Monetag.showRewarded() : null);

    if (monetagFn) {
      try {
        await monetagFn();
        onReward?.();
      } catch (err) {
        onError?.(err);
      }
      return;
    }

    // Smooth fallback for regular desktop browser / local testing
    if (typeof onFallback === 'function') {
      onFallback();
    } else {
      onReward?.();
    }
  },

  /**
   * Show an interstitial ad cleanly between levels without breaking gameplay.
   * @param {Function} onDone - Always called once the ad completes or is skipped.
   */
  async showInterstitialAd(onDone) {
    const controller = initAdsGram();
    if (controller && typeof controller.show === 'function') {
      try {
        await controller.show();
      } catch {
        // Never block level progression on interstitial failure
      }
      onDone?.();
      return;
    }

    const monetagInterstitial = typeof window.Monetag?.showInterstitial === 'function'
      ? () => window.Monetag.showInterstitial()
      : null;

    if (monetagInterstitial) {
      try {
        await monetagInterstitial();
      } catch { }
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
