/**
 * api.js — Клиент к Google Apps Script Web App.
 * Использует Content-Type: text/plain;charset=utf-8 для исключения CORS preflight,
 * обменивает initData на sessionToken, хранит его в SecureStorage/sessionStorage
 * и продлевает через action: 'refresh' без повторной отправки старого initData.
 */
import { getGasApiUrl } from './config.js';
import {
  getRawInitData,
  saveSessionStore,
  loadSessionStore,
  clearSessionStore,
} from './telegram.js';

let memorySessionToken = '';
let memoryTokenExpiresAt = 0;
let inFlightAuthPromise = null;

async function postJsonTextPlain(bodyObj) {
  const url = getGasApiUrl();
  if (url.includes('REPLACE_WITH_YOUR_DEPLOYMENT_ID')) {
    throw new Error('Не настроен URL Google Apps Script в docs/config.js');
  }

  const resp = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    cache: 'no-store',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(bodyObj),
  });

  if (!resp.ok) {
    throw new Error('HTTP ' + resp.status);
  }
  const json = await resp.json();
  if (!json.ok) {
    const err = new Error((json.error && json.error.message) || 'Ошибка API');
    err.code = json.error && json.error.code;
    throw err;
  }
  return json.data;
}

async function applyAuthData(data) {
  memorySessionToken = data.sessionToken;
  memoryTokenExpiresAt = data.expiresAt || (Date.now() + 3600 * 1000);
  await saveSessionStore({
    token: memorySessionToken,
    expiresAt: memoryTokenExpiresAt,
  });
  return data;
}

export async function refreshSession(tokenToRefresh) {
  const data = await postJsonTextPlain({
    api: 'miniapp',
    action: 'refresh',
    token: tokenToRefresh,
  });
  return applyAuthData(data);
}

export async function authenticate(forceInitData = false) {
  if (inFlightAuthPromise) return inFlightAuthPromise;

  inFlightAuthPromise = (async () => {
    if (!forceInitData) {
      const stored = await loadSessionStore();
      if (stored && stored.token && stored.expiresAt && Date.now() < stored.expiresAt - 30000) {
        try {
          return await refreshSession(stored.token);
        } catch (e) {
          await clearSessionStore();
        }
      }
    }

    const initData = getRawInitData();
    if (!initData) {
      const err = new Error('Откройте приложение внутри Telegram (initData отсутствует)');
      err.code = 'EMPTY_INIT_DATA';
      throw err;
    }

    const data = await postJsonTextPlain({
      api: 'miniapp',
      action: 'auth',
      payload: { initData },
    });
    return applyAuthData(data);
  })();

  try {
    return await inFlightAuthPromise;
  } finally {
    inFlightAuthPromise = null;
  }
}

export async function apiCall(action, payload = {}) {
  if (!memorySessionToken || Date.now() > memoryTokenExpiresAt - 30000) {
    await authenticate();
  } else if (Date.now() > memoryTokenExpiresAt - 7200000) {
    try {
      await refreshSession(memorySessionToken);
    } catch (e) {
      await authenticate();
    }
  }

  try {
    return await postJsonTextPlain({
      api: 'miniapp',
      action,
      token: memorySessionToken,
      payload,
    });
  } catch (err) {
    const msg = String(err.message || '');
    const isTokenErr =
      err.code === 'EXPIRED_SESSION_TOKEN' ||
      err.code === 'INVALID_SESSION_TOKEN' ||
      err.code === 'BAD_SESSION_SIGNATURE' ||
      msg.includes('EXPIRED_SESSION_TOKEN') ||
      msg.includes('INVALID_SESSION_TOKEN');

    if (isTokenErr) {
      memorySessionToken = '';
      memoryTokenExpiresAt = 0;
      await clearSessionStore();
      await authenticate(true);
      return postJsonTextPlain({
        api: 'miniapp',
        action,
        token: memorySessionToken,
        payload,
      });
    }
    throw err;
  }
}
