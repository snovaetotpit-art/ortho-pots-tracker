/**
 * timer.js — Wall-clock таймер фаз (Date.now()-based, не дрейфует при сворачивании)
 * со звуковым сигналом через Web Audio API.
 */

export class PhaseTimer {
  constructor(onTick, onDone) {
    this.onTick = onTick;
    this.onDone = onDone;
    this.endAtMs = 0;
    this.durationSec = 0;
    this.intervalId = null;
    this.running = false;
  }

  start(durationSec) {
    this.stop();
    this.durationSec = durationSec;
    this.endAtMs = Date.now() + durationSec * 1000;
    this.running = true;
    this.tick();
    this.intervalId = setInterval(() => this.tick(), 250);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.running = false;
  }

  tick() {
    if (!this.running) return;
    const remMs = Math.max(0, this.endAtMs - Date.now());
    const remSec = Math.ceil(remMs / 1000);
    this.onTick(remSec, this.durationSec);
    if (remMs <= 0) {
      this.stop();
      playGentleBeep();
      this.onDone();
    }
  }
}

export function formatMmSs(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
}

export function playGentleBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.19);
    });
  } catch (e) {}
}
