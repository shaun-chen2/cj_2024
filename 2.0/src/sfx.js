// 轻量零依赖 WebAudio 程序化音效引擎（无外部音频资源，首次交互自动唤醒，无头环境安全静默）

const SFX_KEY = 'cj2024.sfx.v1';

class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this._lastStep = 0;
    this._lastSquawk = 0;
    try {
      const saved = localStorage.getItem(SFX_KEY);
      if (saved === '0') this.enabled = false;
    } catch {
      /* ignore */
    }
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    try {
      localStorage.setItem(SFX_KEY, this.enabled ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.enabled) this.uiTick();
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  _ensure() {
    if (!this.enabled) return null;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq0, freq1, dur, { type = 'sine', gain = 0.08, delay = 0 } = {}) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq0), t0);
    if (freq1 && freq1 !== freq0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.015, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  uiTick() {
    this._tone(660, 880, 0.055, { type: 'triangle', gain: 0.045 });
  }

  step(swimming = false, running = false) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const minGap = swimming ? 0.36 : running ? 0.24 : 0.35;
    if (now - this._lastStep < minGap) return;
    this._lastStep = now;
    if (swimming) {
      this._tone(240, 420, 0.09, { type: 'sine', gain: 0.035 });
    } else {
      const pitch = 135 + Math.random() * 32;
      this._tone(pitch, pitch * 0.65, 0.045, { type: 'triangle', gain: running ? 0.04 : 0.026 });
    }
  }

  jump() {
    this._tone(210, 490, 0.13, { type: 'sine', gain: 0.065 });
  }

  land(hard = false) {
    this._tone(hard ? 130 : 160, 58, hard ? 0.11 : 0.07, { type: 'triangle', gain: hard ? 0.075 : 0.045 });
  }

  slash() {
    this._tone(580, 175, 0.14, { type: 'sawtooth', gain: 0.055 });
    this._tone(920, 340, 0.09, { type: 'triangle', gain: 0.04, delay: 0.02 });
  }

  quake() {
    this._tone(135, 38, 0.32, { type: 'sawtooth', gain: 0.09 });
    this._tone(220, 62, 0.24, { type: 'triangle', gain: 0.07, delay: 0.03 });
  }

  hit() {
    this._tone(310, 120, 0.085, { type: 'square', gain: 0.05 });
  }

  buy() {
    this._tone(587.3, 587.3, 0.07, { type: 'triangle', gain: 0.06 });
    this._tone(880, 987.8, 0.13, { type: 'triangle', gain: 0.065, delay: 0.065 });
  }

  zap() {
    this._tone(980, 210, 0.08, { type: 'sawtooth', gain: 0.075 });
    this._tone(1320, 320, 0.11, { type: 'square', gain: 0.055, delay: 0.06 });
  }

  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this._tone(n, n * 1.01, i === 3 ? 0.26 : 0.11, {
        type: 'triangle',
        gain: 0.07,
        delay: i * 0.075,
      });
    });
  }

  squawk() {
    const ctx = this._ensure();
    if (!ctx) return;
    if (ctx.currentTime - this._lastSquawk < 0.32) return;
    this._lastSquawk = ctx.currentTime;
    const base = 460 + Math.random() * 260;
    this._tone(base, base * 1.32, 0.08, { type: 'sawtooth', gain: 0.035 });
    this._tone(base * 1.25, base * 0.78, 0.11, { type: 'sawtooth', gain: 0.032, delay: 0.065 });
  }

  /** 提交 BUG 时的红色警报拉响 + 强制盖章转为 FEATURE 音效 */
  bugAlert() {
    for (let i = 0; i < 3; i++) {
      this._tone(880, 440, 0.16, { type: 'sawtooth', gain: 0.085, delay: i * 0.17 });
      this._tone(660, 330, 0.15, { type: 'square', gain: 0.05, delay: i * 0.17 + 0.02 });
    }
    // 盖章重击 + FEATURE 金光四和弦
    this._tone(160, 42, 0.22, { type: 'triangle', gain: 0.11, delay: 0.54 });
    [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
      this._tone(n, n * 1.01, idx === 3 ? 0.32 : 0.13, {
        type: 'triangle',
        gain: 0.075,
        delay: 0.66 + idx * 0.07,
      });
    });
  }
}

export const sfx = new SoundFX();
