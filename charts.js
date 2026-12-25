/**
 * charts.js — Лёгкие inline SVG-графики для 14-дневной динамики ΔHR и ΔSBP.
 */

export function renderDeltaChartSvg(series, field, thresholdLines, unitLabel) {
  if (!series || series.length === 0) {
    return '<div class="empty-chart">Недостаточно данных для графика</div>';
  }

  const W = 320;
  const H = 135;
  const padL = 32;
  const padR = 10;
  const padT = 14;
  const padB = 22;

  const vals = series.map((d) => Number(d[field]));
  const allThresholds = thresholdLines.map((t) => t.value);
  let minVal = Math.min(...vals, ...allThresholds, 0);
  let maxVal = Math.max(...vals, ...allThresholds, 10);
  if (maxVal === minVal) maxVal = minVal + 10;

  const yRange = maxVal - minVal;
  const xStep = series.length > 1 ? (W - padL - padR) / (series.length - 1) : 0;

  const toX = (i) => (series.length === 1 ? (padL + W - padR) / 2 : padL + i * xStep);
  const toY = (v) => padT + ((maxVal - v) / yRange) * (H - padT - padB);

  const thresholdSvg = thresholdLines
    .map((t) => {
      const y = toY(t.value).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"
              stroke="${t.color}" stroke-width="1" stroke-dasharray="4 3" opacity="0.8"/>
        <text x="${padL + 3}" y="${Number(y) - 3}" fill="${t.color}" font-size="9">${t.label}</text>
      `;
    })
    .join('');

  const points = series.map((d, i) => `${toX(i).toFixed(1)},${toY(Number(d[field])).toFixed(1)}`).join(' ');
  const dots = series
    .map((d, i) => {
      const cx = toX(i).toFixed(1);
      const cy = toY(Number(d[field])).toFixed(1);
      const val = Number(d[field]);
      const isAlert = thresholdLines.some((t) => (t.dir === 'up' ? val >= t.value : val <= t.value));
      return `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${isAlert ? '#e53935' : 'var(--tg-btn, #2481cc)'}"/>`;
    })
    .join('');

  const firstLabel = series[0].label.slice(0, 5);
  const lastLabel = series[series.length - 1].label.slice(0, 5);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="${unitLabel}">
      ${thresholdSvg}
      ${series.length > 1 ? `<polyline fill="none" stroke="var(--tg-btn, #2481cc)" stroke-width="2" points="${points}"/>` : ''}
      ${dots}
      <text x="2" y="${padT + 8}" fill="var(--tg-hint, #888)" font-size="9">${maxVal}</text>
      <text x="2" y="${H - padB}" fill="var(--tg-hint, #888)" font-size="9">${minVal}</text>
      <text x="${padL}" y="${H - 5}" fill="var(--tg-hint, #888)" font-size="9">${firstLabel}</text>
      <text x="${W - padR - 28}" y="${H - 5}" fill="var(--tg-hint, #888)" font-size="9">${lastLabel}</text>
    </svg>
  `;
}
