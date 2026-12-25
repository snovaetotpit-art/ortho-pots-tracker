/**
 * telegram.js — Интеграция с window.Telegram.WebApp:
 * тема, viewportStableHeight, safeAreaInset + contentSafeAreaInset, HapticFeedback.
 */

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

export function getTelegramWebApp() {
  return tg;
}

export function getRawInitData() {
  return tg && typeof tg.initData === 'string' ? tg.initData : '';
}

function applyThemeParams() {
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
  try {
    if (tg && tg.HapticFeedback && typeof tg.HapticFeedback.impactOccurred === 'function') {
      tg.HapticFeedback.impactOccurred(style);
    }
  } catch (e) {}
}

export function hapticNotify(type = 'success') {
  try {
    if (tg && tg.HapticFeedback && typeof tg.HapticFeedback.notificationOccurred === 'function') {
      tg.HapticFeedback.notificationOccurred(type);
    }
  } catch (e) {}
}
