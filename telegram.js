/**
 * telegram.js — Интеграция с window.Telegram.WebApp:
 * тема, viewportStableHeight, safeAreaInset + contentSafeAreaInset,
 * HapticFeedback и безопасное хранение сессионного токена (SecureStorage / sessionStorage).
 */

const SESSION_STORE_KEY = 'ortho_pots_session_v1';

export function getTelegramWebApp() {
  return window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
}

export function getRawInitData() {
  const tg = getTelegramWebApp();
  return tg && typeof tg.initData === 'string' ? tg.initData : '';
}

export function closeMiniApp() {
  const tg = getTelegramWebApp();
  try {
    if (tg && typeof tg.close === 'function') tg.close();
  } catch (e) {}
}

function getSecureStorage() {
  const tg = getTelegramWebApp();
  if (
    tg &&
    tg.SecureStorage &&
    typeof tg.SecureStorage.getItem === 'function' &&
    typeof tg.SecureStorage.setItem === 'function'
  ) {
    return tg.SecureStorage;
  }
  return null;
}

function secureCall(method, ...args) {
  return new Promise((resolve) => {
    const ss = getSecureStorage();
    if (!ss) {
      resolve(null);
      return;
    }
    let done = false;
    const tid = setTimeout(() => {
      if (!done) {
        done = true;
        resolve(null);
      }
    }, 800);
    try {
      ss[method](...args, (err, val) => {
        if (done) return;
        done = true;
        clearTimeout(tid);
        resolve(err ? null : val);
      });
    } catch (e) {
      if (!done) {
        done = true;
        clearTimeout(tid);
        resolve(null);
      }
    }
  });
}

export async function saveSessionStore(data) {
  const raw = JSON.stringify(data);
  try {
    window.sessionStorage.setItem(SESSION_STORE_KEY, raw);
  } catch (e) {}
  await secureCall('setItem', SESSION_STORE_KEY, raw);
}

export async function loadSessionStore() {
  const fromSecure = await secureCall('getItem', SESSION_STORE_KEY);
  const raw = fromSecure || (() => {
    try {
      return window.sessionStorage.getItem(SESSION_STORE_KEY);
    } catch (e) {
      return null;
    }
  })();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

export async function clearSessionStore() {
  try {
    window.sessionStorage.removeItem(SESSION_STORE_KEY);
  } catch (e) {}
  const ss = getSecureStorage();
  if (ss && typeof ss.removeItem === 'function') {
    await secureCall('removeItem', SESSION_STORE_KEY);
  }
}

function applyThemeParams() {
  const tg = getTelegramWebApp();
  const root = document.documentElement.style;
  if (!tg || !tg.themeParams) return;
  const p = tg.themeParams;
  if (p.bg_color) root.setProperty('--tg-bg', p.bg_color);
  if (p.secondary_bg_color) root.setProperty('--tg-secondary-bg', p.secondary_bg_color);
  if (p.text_color) root.setProperty('--tg-text', p.text_color);
  if (p.hint_color) root.setProperty('--tg-hint', p.hint_color);
  if (p.link_color) root.setProperty('--tg-link', p.link_color);
  if (p.button_color) root.setProperty('--tg-btn', p.button_color);
  if (p.button_text_color) root.setProperty('--tg-btn-text', p.button_text_color);
  if (p.section_bg_color) root.setProperty('--tg-card', p.section_bg_color);

  document.documentElement.dataset.colorScheme = tg.colorScheme || 'light';
}

function applyViewportAndSafeArea() {
  const tg = getTelegramWebApp();
  const root = document.documentElement.style;
  if (!tg) {
    root.setProperty('--app-height', window.innerHeight + 'px');
    return;
  }

  const stableH = tg.viewportStableHeight || tg.viewportHeight || window.innerHeight;
  root.setProperty('--app-height', stableH + 'px');

  const sa = tg.safeAreaInset || {};
  const csa = tg.contentSafeAreaInset || {};
  const top = (sa.top || 0) + (csa.top || 0);
  const bottom = (sa.bottom || 0) + (csa.bottom || 0);
  const left = (sa.left || 0) + (csa.left || 0);
  const right = (sa.right || 0) + (csa.right || 0);

  root.setProperty('--safe-top', top + 'px');
  root.setProperty('--safe-bottom', bottom + 'px');
  root.setProperty('--safe-left', left + 'px');
  root.setProperty('--safe-right', right + 'px');
}

export function initTelegramUi() {
  applyThemeParams();
  applyViewportAndSafeArea();

  const tg = getTelegramWebApp();
  if (!tg) return;

  try {
    tg.ready();
    tg.expand();
  } catch (e) {}

  if (typeof tg.onEvent === 'function') {
    tg.onEvent('themeChanged', applyThemeParams);
    tg.onEvent('viewportChanged', (ev) => {
      if (!ev || ev.isStateStable) applyViewportAndSafeArea();
    });
    tg.onEvent('safeAreaChanged', applyViewportAndSafeArea);
    tg.onEvent('contentSafeAreaChanged', applyViewportAndSafeArea);
  }
}

export function hapticImpact(style = 'light') {
  const tg = getTelegramWebApp();
  try {
    if (tg && tg.HapticFeedback && typeof tg.HapticFeedback.impactOccurred === 'function') {
      tg.HapticFeedback.impactOccurred(style);
    }
  } catch (e) {}
}

export function hapticNotify(type = 'success') {
  const tg = getTelegramWebApp();
  try {
    if (tg && tg.HapticFeedback && typeof tg.HapticFeedback.notificationOccurred === 'function') {
      tg.HapticFeedback.notificationOccurred(type);
    }
  } catch (e) {}
}
