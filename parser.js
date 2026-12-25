/**
 * parser.js — Парсер быстрого ввода ("128 77 107", "128/77 107 98") и валидация.
 */

export function parseQuickLine(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.trim().replace(/[,;/\\|]+/g, ' ').replace(/\s+/g, ' ');
  const m = cleaned.match(/^(\d{2,3})\s+(\d{2,3})\s+(\d{2,3})(?:\s+(\d{2,3}))?$/);
  if (!m) return null;
  return {
    sbp: parseInt(m[1], 10),
    dbp: parseInt(m[2], 10),
    hr: parseInt(m[3], 10),
    spo2: m[4] ? parseInt(m[4], 10) : '',
  };
}

export function validateNumbers({ sbp, dbp, hr, spo2 }) {
  const s = Number(sbp);
  const d = Number(dbp);
  const h = Number(hr);
  if (!Number.isInteger(s) || s < 50 || s > 260) {
    return 'САД (верхнее) должно быть от 50 до 260';
  }
  if (!Number.isInteger(d) || d < 30 || d > 180) {
    return 'ДАД (нижнее) должно быть от 30 до 180';
  }
  if (s <= d) {
    return 'САД должно быть больше ДАД';
  }
  if (!Number.isInteger(h) || h < 30 || h > 240) {
    return 'Пульс должен быть от 30 до 240';
  }
  if (spo2 !== '' && spo2 !== null && spo2 !== undefined) {
    const sp = Number(spo2);
    if (!Number.isInteger(sp) || sp < 70 || sp > 100) {
      return 'SpO2 должен быть от 70 до 100%';
    }
  }
  return null;
}
