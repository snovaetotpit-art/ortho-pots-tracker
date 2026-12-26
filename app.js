import {
  PHASES,
  POSTURES,
  SYMPTOMS_LIST,
  CONTEXT_LIST,
  TRIGGERS_24H_LIST,
  CLASSIFICATION_LABELS,
} from './config.js';
import { initTelegramUi, hapticImpact, hapticNotify, closeMiniApp } from './telegram.js';
import { authenticate, apiCall } from './api.js';
import { parseQuickLine, validateNumbers } from './parser.js';
import { PhaseTimer, formatMmSs } from './timer.js';
import { renderDeltaChartSvg } from './charts.js';

const state = {
  sessionType: 'full_ortho',
  sessionId: '',
  phase: 'supine_5m',
  posture: 'sitting',
  completedPhases: [],
  baseline: null, // { sbp, dbp, hr } текущей сессии
  symptoms: ['нет'],
  severity: '',
  context: [],
  triggers24h: [],
  history: null,
  analytics: null,
  settings: null,
};

const timer = new PhaseTimer(
  (remSec) => {
    document.getElementById('timer-display').textContent = formatMmSs(remSec);
  },
  () => {
    hapticNotify('warning');
    showToast('⏱ Время фазы вышло — снимите замер!');
    document.getElementById('btn-timer-toggle').textContent = 'Старт';
  }
);

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => el.classList.add('hidden'), 2800);
}

function getTodayPlus07() {
  const shifted = new Date(Date.now() + 7 * 3600 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function computeCourseDayClient(dateStr, startStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !/^\d{4}-\d{2}-\d{2}$/.test(startStr || '')) {
    return null;
  }
  const d1 = new Date(startStr + 'T00:00:00Z');
  const d2 = new Date(dateStr + 'T00:00:00Z');
  return Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
}

function updateCourseBadge(settings) {
  const badge = document.getElementById('course-badge');
  if (!badge) return;
  if (!settings || !settings.course_start_date) {
    badge.textContent = '+07:00';
    return;
  }
  const days = Number(settings.course_days) || 14;
  const dayNum = computeCourseDayClient(getTodayPlus07(), settings.course_start_date);
  if (dayNum !== null && dayNum >= 1 && dayNum <= days) {
    badge.textContent = `День ${dayNum}/${days}`;
  } else {
    badge.textContent = '+07:00';
  }
}

function renderCourseStartPreview() {
  const el = document.getElementById('course-start-preview');
  if (!el) return;
  const startStr = document.getElementById('set-start-date').value;
  const days = Number(document.getElementById('set-course-days').value) || 14;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr)) {
    el.textContent = 'Укажите дату старта курса (можно задним числом).';
    return;
  }
  const dayNum = computeCourseDayClient(getTodayPlus07(), startStr);
  const endDate = new Date(new Date(startStr + 'T00:00:00Z').getTime() + (days - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
  if (dayNum < 1) {
    el.textContent = `Курс стартует ${startStr} (через ${1 - dayNum} дн.), до ${endDate}.`;
  } else if (dayNum <= days) {
    el.textContent = `Сегодня: День ${dayNum} из ${days} (курс ${startStr} — ${endDate}). Существующие пробы будут пересчитаны.`;
  } else {
    el.textContent = `Курс ${startStr} — ${endDate} завершён (прошло ${dayNum - 1} дн.).`;
  }
}

function showAuthError(err) {
  const banner = document.getElementById('auth-banner');
  const code = err && err.code;
  const msg = String((err && err.message) || err || '');
  const isStale = code === 'STALE_INIT_DATA' || msg.includes('STALE_INIT_DATA');

  if (isStale) {
    banner.innerHTML =
      '<div>Сессия Telegram устарела (окно было открыто или свёрнуто слишком долго). Закройте Mini App и откройте его заново из бота.</div>' +
      '<button id="btn-close-miniapp" class="btn btn-secondary mt-8" type="button">🔄 Закрыть Mini App</button>';
    const closeBtn = document.getElementById('btn-close-miniapp');
    if (closeBtn) closeBtn.addEventListener('click', closeMiniApp);
  } else {
    banner.textContent = msg;
  }
  banner.classList.remove('hidden');
}

function clearAuthError() {
  const banner = document.getElementById('auth-banner');
  if (banner) {
    banner.innerHTML = '';
    banner.classList.add('hidden');
  }
}

function renderPhasePills() {
  const wrap = document.getElementById('phase-pills');
  wrap.innerHTML = PHASES.map((p) => {
    const isDone = state.completedPhases.includes(p.id);
    const isActive = state.phase === p.id;
    return `<button type="button" class="phase-pill ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" data-phase="${p.id}">${isDone ? '✓ ' : ''}${p.label}</button>`;
  }).join('');

  wrap.querySelectorAll('.phase-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      hapticImpact('light');
      selectPhase(btn.dataset.phase);
    });
  });

  const cur = PHASES.find((p) => p.id === state.phase) || PHASES[0];
  document.getElementById('timer-hint').textContent = cur.hint;
  if (!timer.running) {
    document.getElementById('timer-display').textContent = formatMmSs(cur.timerSec);
  }
}

function selectPhase(phaseId) {
  state.phase = phaseId;
  timer.stop();
  document.getElementById('btn-timer-toggle').textContent = 'Старт';
  renderPhasePills();
}

function renderChipGroup(containerId, items, selectedArr, onToggle) {
  const wrap = document.getElementById(containerId);
  wrap.innerHTML = items
    .map((tag) => {
      const active = selectedArr.includes(tag);
      return `<button type="button" class="chip ${active ? 'active' : ''}" data-tag="${tag}">${tag}</button>`;
    })
    .join('');

  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      hapticImpact('light');
      onToggle(btn.dataset.tag);
    });
  });
}

function renderSeverity() {
  const wrap = document.getElementById('severity-pills');
  wrap.innerHTML = Array.from({ length: 11 }, (_, i) => {
    const active = state.severity !== '' && Number(state.severity) === i;
    return `<button type="button" class="sev-btn ${active ? 'active' : ''}" data-sev="${i}">${i}</button>`;
  }).join('');
  wrap.querySelectorAll('.sev-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      hapticImpact('light');
      state.severity = Number(btn.dataset.sev);
      renderSeverity();
    });
  });
}

function renderPosturePills() {
  const wrap = document.getElementById('posture-pills');
  wrap.innerHTML = POSTURES.map((p) => {
    const active = state.posture === p.id;
    return `<button type="button" class="chip ${active ? 'active' : ''}" data-posture="${p.id}">${p.label}</button>`;
  }).join('');
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.posture = btn.dataset.posture;
      renderPosturePills();
    });
  });
}

function updateLiveDeltaPreview() {
  const box = document.getElementById('live-delta-box');
  if (state.sessionType !== 'full_ortho' || !state.baseline || state.phase === 'supine_5m') {
    box.classList.add('hidden');
    return;
  }
  const sbp = Number(document.getElementById('inp-sbp').value);
  const dbp = Number(document.getElementById('inp-dbp').value);
  const hr = Number(document.getElementById('inp-hr').value);
  if (!sbp || !dbp || !hr) {
    box.classList.add('hidden');
    return;
  }

  const dSbp = sbp - state.baseline.sbp;
  const dDbp = dbp - state.baseline.dbp;
  const dHr = hr - state.baseline.hr;
  const fmt = (n) => (n >= 0 ? '+' + n : String(n));
  const flags = [];
  if (dHr >= 30) flags.push('ΔЧСС ≥ +30');
  if (dSbp >= 10) flags.push('ΔСАД ≥ +10');

  box.innerHTML = `От базы лёжа: ΔСАД <b>${fmt(dSbp)}</b> | ΔДАД <b>${fmt(dDbp)}</b> | ΔЧСС <b>${fmt(dHr)}</b>` +
    (flags.length ? ` <span class="badge badge-warn">${flags.join(' • ')}</span>` : '');
  box.classList.remove('hidden');
}

function setMode(mode) {
  state.sessionType = mode;
  document.getElementById('mode-ortho').classList.toggle('active', mode === 'full_ortho');
  document.getElementById('mode-adhoc').classList.toggle('active', mode === 'ad_hoc');
  document.getElementById('ortho-session-bar').classList.toggle('hidden', mode !== 'full_ortho');
  document.getElementById('phase-block').classList.toggle('hidden', mode !== 'full_ortho');
  document.getElementById('adhoc-posture-block').classList.toggle('hidden', mode !== 'ad_hoc');
  updateLiveDeltaPreview();
}

async function startNewOrthoSession() {
  try {
    const res = await apiCall('session_start', { session_type: 'full_ortho' });
    state.sessionId = res.session_id;
    state.completedPhases = [];
    state.baseline = null;
    document.getElementById('active-session-id').textContent = state.sessionId;
    selectPhase('supine_5m');
    showToast('Начата новая ортопроба');
  } catch (err) {
    showToast('Ошибка: ' + err.message);
  }
}

async function handleSaveRecord() {
  const sbp = document.getElementById('inp-sbp').value;
  const dbp = document.getElementById('inp-dbp').value;
  const hr = document.getElementById('inp-hr').value;
  const spo2 = document.getElementById('inp-spo2').value;

  const valErr = validateNumbers({ sbp, dbp, hr, spo2 });
  if (valErr) {
    hapticNotify('error');
    showToast(valErr);
    return;
  }

  const btn = document.getElementById('btn-save-record');
  btn.disabled = true;
  btn.textContent = 'Сохранение...';

  try {
    const payload = {
      session_type: state.sessionType,
      session_id: state.sessionType === 'full_ortho' ? state.sessionId : undefined,
      phase: state.sessionType === 'full_ortho' ? state.phase : 'ad_hoc',
      posture: state.sessionType === 'ad_hoc' ? state.posture : undefined,
      sbp: Number(sbp),
      dbp: Number(dbp),
      hr: Number(hr),
      spo2: spo2 ? Number(spo2) : '',
      hrv_rmssd: document.getElementById('inp-rmssd').value,
      hrv_sdnn: document.getElementById('inp-sdnn').value,
      symptoms: state.symptoms,
      symptom_severity: state.severity,
      context: state.context,
      sleep_hours: document.getElementById('inp-sleep').value,
      hydration_note: document.getElementById('inp-hydration').value,
      triggers_24h: state.triggers24h,
      meds_recent: document.getElementById('inp-meds').value,
      notes: document.getElementById('inp-notes').value,
    };

    const res = await apiCall('log_measurement', payload);
    clearAuthError();
    hapticNotify('success');
    showToast('✅ Замер сохранён');

    // Очищаем числовые поля для следующей фазы
    document.getElementById('quick-line').value = '';
    document.getElementById('inp-sbp').value = '';
    document.getElementById('inp-dbp').value = '';
    document.getElementById('inp-hr').value = '';
    updateLiveDeltaPreview();

    if (state.sessionType === 'full_ortho') {
      state.sessionId = res.record.session_id;
      document.getElementById('active-session-id').textContent = state.sessionId;
      if (!state.completedPhases.includes(res.record.phase)) {
        state.completedPhases.push(res.record.phase);
      }
      if (res.record.phase === 'supine_5m') {
        state.baseline = { sbp: res.record.sbp, dbp: res.record.dbp, hr: res.record.hr };
      }
      const order = PHASES.map((p) => p.id);
      const next = order.find((id) => !state.completedPhases.includes(id));
      if (next) selectPhase(next);
      else renderPhasePills();
    }
  } catch (err) {
    hapticNotify('error');
    if (err.code === 'STALE_INIT_DATA' || String(err.message).includes('STALE_INIT_DATA')) {
      showAuthError(err);
    }
    showToast('Ошибка: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Сохранить замер';
  }
}

async function loadHistory() {
  const wrap = document.getElementById('history-list');
  wrap.textContent = 'Загрузка...';
  try {
    const data = await apiCall('get_history', { limit: 25 });
    state.history = data;

    const blocks = [];
    if (data.sessions && data.sessions.length) {
      data.sessions.forEach((s) => {
        const clsLabel = CLASSIFICATION_LABELS[s.classification] || s.classification;
        const badgeCls =
          s.classification === 'hyperadrenergic_pots_pattern' || s.classification === 'orthostatic_hypotension'
            ? 'badge-danger'
            : s.classification === 'pots_pattern_classic' || s.classification === 'orthostatic_hypertension_only'
              ? 'badge-warn'
              : 'badge-ok';

        const phasesHtml = (s.phases || [])
          .map((p) => {
            const dHr = p.delta_hr !== '' ? ` (ΔЧСС ${p.delta_hr >= 0 ? '+' : ''}${p.delta_hr})` : '';
            return `<span class="phase-mini">${p.phase}: ${p.sbp}/${p.dbp} • ${p.hr}${dHr}</span>`;
          })
          .join('');

        blocks.push(`
          <div class="history-item">
            <div class="header-row">
              <strong>${s.date_local} ${s.start_time_local}${s.course_day ? ` <span class="badge badge-muted">День ${s.course_day}</span>` : ''}</strong>
              <span class="badge ${badgeCls}">${clsLabel}</span>
            </div>
            <div class="muted mt-8">База: ${s.base_sbp || '—'}/${s.base_dbp || '—'} ЧСС ${s.base_hr || '—'} → Макс стоя: ${s.max_stand_sbp || '—'}/${s.max_stand_dbp || '—'} ЧСС ${s.max_stand_hr || '—'}</div>
            <div class="phase-mini-list">${phasesHtml}</div>
            ${s.symptoms_union && s.symptoms_union !== 'нет' ? `<div class="muted mt-8">Симптомы: ${s.symptoms_union}</div>` : ''}
          </div>
        `);
      });
    }

    if (data.adHoc && data.adHoc.length) {
      blocks.push('<h3 class="card-title mt-12">Разовые эпизоды (ad_hoc)</h3>');
      data.adHoc.forEach((a) => {
        blocks.push(`
          <div class="history-item">
            <div class="header-row">
              <strong>⚡ ${String(a.timestamp_iso).slice(0, 16).replace('T', ' ')}</strong>
              <span>${a.sbp}/${a.dbp} • ЧСС ${a.hr}</span>
            </div>
            <div class="muted">${a.posture} | Симптомы: ${a.symptoms} (${a.symptom_severity}/10)</div>
          </div>
        `);
      });
    }

    wrap.innerHTML = blocks.length ? blocks.join('') : '<div class="muted">Пока нет сохранённых замеров.</div>';
  } catch (err) {
    wrap.textContent = 'Ошибка загрузки: ' + err.message;
  }
}

async function loadAnalytics() {
  const wrap = document.getElementById('analytics-content');
  wrap.textContent = 'Загрузка аналитики...';
  try {
    const daysReq = (state.settings && Number(state.settings.course_days)) || 14;
    const a = await apiCall('get_analytics', { days: daysReq });
    state.analytics = a;
    const progressDays = (a.currentCourseDay !== null && a.currentCourseDay >= 1)
      ? Math.min(a.currentCourseDay, a.courseDaysTarget)
      : a.daysTracked;
    const progressPct = Math.min(100, Math.round((progressDays / a.courseDaysTarget) * 100));

    const hrChart = renderDeltaChartSvg(
      a.series,
      'delta_hr',
      [{ value: 30, color: '#d93025', label: 'POTS +30', dir: 'up' }],
      'ΔЧСС'
    );
    const sbpChart = renderDeltaChartSvg(
      a.series,
      'delta_sbp',
      [
        { value: 10, color: '#e37400', label: 'Гиперадрен. +10', dir: 'up' },
        { value: -20, color: '#2481cc', label: 'OH -20', dir: 'down' },
      ],
      'ΔСАД'
    );

    const topSymHtml = a.topSymptoms.length
      ? a.topSymptoms.map((s) => `<span class="phase-mini">${s.tag} (${s.count})</span>`).join('')
      : '<span class="muted">Симптомы не отмечались</span>';

    const courseMetaLine = a.courseStartDate
      ? `Старт: ${a.courseStartDate} — ${a.courseEndDate} • ${a.currentCourseDay >= 1 ? `День ${a.currentCourseDay} из ${a.courseDaysTarget}` : 'Ожидание старта'}`
      : `${a.daysTracked} / ${a.courseDaysTarget} дн.`;

    wrap.innerHTML = `
      <div class="card">
        <div class="header-row">
          <strong>Прогресс ${a.courseDaysTarget}-дневного курса</strong>
          <span>${a.daysTracked} дн. с замерами</span>
        </div>
        <div class="muted mt-8" style="font-size:12px;">${courseMetaLine}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%"></div></div>
        <div class="muted">Ортопроб: ${a.totalSessions} (оценено ${a.evaluatedSessions}, план ${a.plannedSessions}) • Кризов ad_hoc: ${a.adHocCount}</div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-val">${a.counts.hyperPotsPct}%</div>
          <div class="kpi-label">Hyperadrenergic POTS (${a.counts.hyperPotsCount}/${a.evaluatedSessions})</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${a.counts.potsHrPct}%</div>
          <div class="kpi-label">ΔЧСС ≥ +30 без OH (${a.counts.potsHrCount}/${a.evaluatedSessions})</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${a.counts.hyperBpPct}%</div>
          <div class="kpi-label">Подъём САД ≥ +10 / ≥140 (${a.counts.hyperBpCount}/${a.evaluatedSessions})</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${a.peaks.maxDeltaHr !== null ? '+' + a.peaks.maxDeltaHr : '—'} / ${a.peaks.maxDeltaSbp !== null ? (a.peaks.maxDeltaSbp >= 0 ? '+' : '') + a.peaks.maxDeltaSbp : '—'}</div>
          <div class="kpi-label">Пик ΔЧСС / ΔСАД</div>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title">Динамика ΔЧСС стоя (порог +30)</h3>
        ${hrChart}
      </div>

      <div class="card">
        <h3 class="card-title">Динамика ΔСАД стоя (порог +10 / -20)</h3>
        ${sbpChart}
      </div>

      <div class="card">
        <h3 class="card-title">Частые симптомы</h3>
        <div class="phase-mini-list">${topSymHtml}</div>
        <button id="btn-copy-summary" class="btn btn-secondary btn-block mt-12" type="button">📋 Скопировать сводку для врача</button>
        <div class="muted mt-8" style="font-size:11px;">Автоматический скрининг паттернов не заменяет очный диагноз врача.</div>
      </div>
    `;

    document.getElementById('btn-copy-summary').addEventListener('click', () => {
      const courseStr = a.courseStartDate ? `старт ${a.courseStartDate}, день ${a.currentCourseDay}/${a.courseDaysTarget}` : `${a.daysTracked}/${a.courseDaysTarget} дн.`;
      const summaryText =
        `Сводка ортостатических проб (${courseStr}, оценено ${a.evaluatedSessions} проб, ad_hoc ${a.adHocCount}):\n` +
        `• ΔЧСС ≥ +30 уд/мин (без OH): ${a.counts.potsHrCount}/${a.evaluatedSessions} (${a.counts.potsHrPct}%)\n` +
        `• Гиперадренерг. подъём САД (ΔСАД ≥ +10 или САД ≥ 140): ${a.counts.hyperBpCount}/${a.evaluatedSessions} (${a.counts.hyperBpPct}%)\n` +
        `• Комбо-паттерн Hyperadrenergic POTS: ${a.counts.hyperPotsCount}/${a.evaluatedSessions} (${a.counts.hyperPotsPct}%)\n` +
        `• Ортостатическая гипотензия (OH): ${a.counts.ohCount}/${a.evaluatedSessions} (${a.counts.ohPct}%)\n` +
        `• Пики стоя: ЧСС ${a.peaks.maxStandHr ?? '—'} (Δ ${a.peaks.maxDeltaHr ?? '—'}), САД ${a.peaks.maxStandSbp ?? '—'} (Δ ${a.peaks.maxDeltaSbp ?? '—'})`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(summaryText).then(() => showToast('Сводка скопирована'));
      }
    });
  } catch (err) {
    wrap.textContent = 'Ошибка загрузки аналитики: ' + err.message;
  }
}

async function loadSettings() {
  try {
    const s = await apiCall('get_settings');
    clearAuthError();
    state.settings = s;
    updateCourseBadge(s);
    document.getElementById('set-enabled').checked = String(s.reminders_enabled).toLowerCase() === 'true';
    document.getElementById('set-start-date').value = /^\d{4}-\d{2}-\d{2}$/.test(s.course_start_date || '') ? s.course_start_date : '';
    document.getElementById('set-course-days').value = s.course_days || 14;
    document.getElementById('set-morning').value = /^\d{2}:\d{2}$/.test(s.reminder_morning || '') ? s.reminder_morning : '11:30';
    document.getElementById('set-midday').value = /^\d{2}:\d{2}$/.test(s.reminder_midday || '') ? s.reminder_midday : '16:00';
    document.getElementById('set-evening').value = /^\d{2}:\d{2}$/.test(s.reminder_evening || '') ? s.reminder_evening : '23:30';
    renderCourseStartPreview();
  } catch (err) {
    if (err.code === 'STALE_INIT_DATA' || String(err.message).includes('STALE_INIT_DATA')) {
      showAuthError(err);
    }
    showToast('Ошибка настроек: ' + err.message);
  }
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + target));
      if (target === 'history') loadHistory();
      if (target === 'analytics') loadAnalytics();
      if (target === 'settings') loadSettings();
    });
  });

  document.getElementById('mode-ortho').addEventListener('click', () => setMode('full_ortho'));
  document.getElementById('mode-adhoc').addEventListener('click', () => setMode('ad_hoc'));
  document.getElementById('btn-new-session').addEventListener('click', startNewOrthoSession);

  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    hapticImpact('medium');
    if (timer.running) {
      timer.stop();
      const cur = PHASES.find((p) => p.id === state.phase) || PHASES[0];
      document.getElementById('timer-display').textContent = formatMmSs(cur.timerSec);
      document.getElementById('btn-timer-toggle').textContent = 'Старт';
    } else {
      const cur = PHASES.find((p) => p.id === state.phase) || PHASES[0];
      timer.start(cur.timerSec);
      document.getElementById('btn-timer-toggle').textContent = 'Стоп';
    }
  });

  document.getElementById('quick-line').addEventListener('input', (e) => {
    const parsed = parseQuickLine(e.target.value);
    if (parsed) {
      document.getElementById('inp-sbp').value = parsed.sbp;
      document.getElementById('inp-dbp').value = parsed.dbp;
      document.getElementById('inp-hr').value = parsed.hr;
      if (parsed.spo2) document.getElementById('inp-spo2').value = parsed.spo2;
      updateLiveDeltaPreview();
    }
  });

  ['inp-sbp', 'inp-dbp', 'inp-hr'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateLiveDeltaPreview);
  });

  document.getElementById('btn-toggle-optional').addEventListener('click', () => {
    document.getElementById('optional-fields').classList.toggle('hidden');
  });

  document.getElementById('btn-save-record').addEventListener('click', handleSaveRecord);
  document.getElementById('btn-refresh-history').addEventListener('click', loadHistory);

  document.getElementById('set-start-date').addEventListener('input', renderCourseStartPreview);
  document.getElementById('set-course-days').addEventListener('input', renderCourseStartPreview);

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    try {
      const updated = await apiCall('update_settings', {
        reminders_enabled: document.getElementById('set-enabled').checked ? 'true' : 'false',
        course_start_date: document.getElementById('set-start-date').value,
        course_days: document.getElementById('set-course-days').value,
        reminder_morning: document.getElementById('set-morning').value,
        reminder_midday: document.getElementById('set-midday').value,
        reminder_evening: document.getElementById('set-evening').value,
      });
      clearAuthError();
      state.settings = updated;
      updateCourseBadge(updated);
      renderCourseStartPreview();
      hapticNotify('success');
      showToast('✅ Настройки сохранены, дни курса пересчитаны');
    } catch (err) {
      if (err.code === 'STALE_INIT_DATA' || String(err.message).includes('STALE_INIT_DATA')) {
        showAuthError(err);
      }
      showToast('Ошибка: ' + err.message);
    }
  });

  document.getElementById('btn-test-reminder').addEventListener('click', async () => {
    try {
      await apiCall('test_reminder');
      showToast('📩 Тестовое напоминание отправлено в чат');
    } catch (err) {
      showToast('Ошибка: ' + err.message);
    }
  });
}

function renderAllFormControls() {
  renderPhasePills();
  renderPosturePills();
  renderSeverity();
  renderChipGroup('symptoms-chips', SYMPTOMS_LIST, state.symptoms, (tag) => {
    if (tag === 'нет') {
      state.symptoms = ['нет'];
    } else {
      state.symptoms = state.symptoms.filter((x) => x !== 'нет');
      const idx = state.symptoms.indexOf(tag);
      if (idx === -1) state.symptoms.push(tag);
      else state.symptoms.splice(idx, 1);
      if (state.symptoms.length === 0) state.symptoms = ['нет'];
    }
    renderAllFormControls();
  });
  renderChipGroup('context-chips', CONTEXT_LIST, state.context, (tag) => {
    const idx = state.context.indexOf(tag);
    if (idx === -1) state.context.push(tag);
    else state.context.splice(idx, 1);
    renderAllFormControls();
  });
  renderChipGroup('triggers-chips', TRIGGERS_24H_LIST, state.triggers24h, (tag) => {
    if (tag === 'нет') {
      state.triggers24h = ['нет'];
    } else {
      state.triggers24h = state.triggers24h.filter((x) => x !== 'нет');
      const idx = state.triggers24h.indexOf(tag);
      if (idx === -1) state.triggers24h.push(tag);
      else state.triggers24h.splice(idx, 1);
    }
    renderAllFormControls();
  });
}

async function bootstrap() {
  initTelegramUi();
  bindEvents();
  renderAllFormControls();

  try {
    const auth = await authenticate();
    clearAuthError();
    if (auth.settings) {
      state.settings = auth.settings;
      updateCourseBadge(auth.settings);
    }
    document.getElementById('header-subtitle').textContent =
      auth.user && auth.user.first_name ? `Профиль: ${auth.user.first_name}` : 'Авторизован';

    if (auth.activeSession) {
      state.sessionId = auth.activeSession.session_id;
      state.completedPhases = String(auth.activeSession.phases_completed || '').split(',').filter(Boolean);
      if (auth.activeSession.base_sbp) {
        state.baseline = {
          sbp: Number(auth.activeSession.base_sbp),
          dbp: Number(auth.activeSession.base_dbp),
          hr: Number(auth.activeSession.base_hr),
        };
      }
      const next = PHASES.map((p) => p.id).find((id) => !state.completedPhases.includes(id));
      if (next) state.phase = next;
    } else {
      const started = await apiCall('session_start', { session_type: 'full_ortho' });
      state.sessionId = started.session_id;
    }
    document.getElementById('active-session-id').textContent = state.sessionId;
    renderPhasePills();
  } catch (err) {
    showAuthError(err);
    document.getElementById('header-subtitle').textContent = 'Требуется подключение';
  }
}

bootstrap();
