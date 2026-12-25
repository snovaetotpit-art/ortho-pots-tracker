/**
 * api.js — Клиент к Google Apps Script Web App.
 * Использует Content-Type: text/plain;charset=utf-8 для исключения CORS preflight,
 * обменивает initData на короткоживущий sessionToken и хранит его только в памяти.
 */
import { getGasApiUrl } from './config.js';
import { getRawInitData } from './telegram.js';

let memorySessionToken = '';
let memoryTokenExpiresAt = 0;

async function postJsonTextPlain(bodyObj) {
  const url = getGasApiUrl();
  if (url.includes('REPLACE_WITH_YOUR_DEPLOYMENT_ID')) {
    throw new Error('Не настроен URL Google Apps Script в docs/config.js');
  }

  const resp = await fetch(url, {
    method: 'POST',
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

export async function authenticate() {
  const initData = getRawInitData();
  if (!initData) {
    throw new Error('Откройте приложение внутри Telegram (initData отсутствует)');
  }
  const data = await postJsonTextPlain({
    api: 'miniapp',
    action: 'auth',
    payload: { initData },
  });
  memorySessionToken = data.sessionToken;
  memoryTokenExpiresAt = data.expiresAt || (Date.now() + 3600 * 1000);
  return data;
}

export async function apiCall(action, payload = {}) {
  if (!memorySessionToken || Date.now() > memoryTokenExpiresAt - 60000) {
    await authenticate();
  }

  try {
    return await postJsonTextPlain({
      api: 'miniapp',
      action,
      token: memorySessionToken,
      payload,
    });
  } catch (err) {
    if (err.code === 'INTERNAL_ERROR' && String(err.message).includes('EXPIRED_SESSION_TOKEN')) {
      await authenticate();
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
