/**
 * Telegram Mini App (TMA) Unified Wrapper
 * Supports Telegram WebApp SDK, Monetag Zone 12401858 / AdsGram ad networks,
 * native Telegram share sheet, haptic feedback, and local browser fallback.
 */

const ADSGRAM_BLOCK_ID = 'YOUR_ADSGRAM_BLOCK_ID';
const TELEGRAM_BOT_URL = 'https://t.me/TapZoneArcadeBot/play';
const SHARE_TEXT = 'Screw Jam: Unbolt Master — Can you unbolt all 25 steampunk levels?';

let adsgramController = null;
let initialized = false;
let inAppInitialized = false;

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

function initMonetagInApp() {
  if (inAppInitialized) return;
  if (typeof window.show_12401858 !== 'function') return;
  inAppInitialized = true;
  try {
    Promise.resolve(
      window.show_12401858({
        type: 'inApp',
        inAppSettings: {
          frequency: 2,
          capping: 0.1,
          interval: 30,
          timeout: 5,
          everyPage: false,
        },
      })
    ).catch(() => { });
  } catch { }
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
    initMonetagInApp();
    if (!inAppInitialized && typeof window.addEventListener === 'function') {
      window.addEventListener('load', initMonetagInApp, { once: true });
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
  showRewardedAd(onReward, opts = {}) {
    const { onFallback, onError } = opts;

    // 1. Monetag Zone 12401858 Rewarded Interstitial with 'pop' fallback
    if (typeof window.show_12401858 === 'function') {
      return Promise.resolve(window.show_12401858())
        .then(() => {
          onReward?.();
          return true;
        })
        .catch(() => {
          return Promise.resolve(window.show_12401858('pop'))
            .then(() => {
              onReward?.();
              return true;
            })
            .catch((err) => {
              onError?.(err);
              return false;
            });
        });
    }

    // 2. AdsGram fallback if configured
    const controller = initAdsGram();
    if (controller && typeof controller.show === 'function') {
      return Promise.resolve(controller.show())
        .then((result) => {
          if (!result || result.done !== false) {
            onReward?.();
            return true;
          }
          onError?.(new Error('Ad not completed'));
          return false;
        })
        .catch((err) => {
          onError?.(err);
          return false;
        });
    }

    // 3. Smooth fallback for regular desktop browser / local testing
    if (typeof onFallback === 'function') {
      onFallback();
    } else {
      onReward?.();
    }
    return Promise.resolve(true);
  },

  /**
   * Show an interstitial ad cleanly between levels without breaking gameplay.
   * @param {Function} [onDone] - Always called once the ad completes or is skipped.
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
