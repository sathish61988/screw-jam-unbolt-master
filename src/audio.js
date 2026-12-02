// Reliable Web Audio API Synthesizer + 280ms Looping Marimba BGM

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.adMuted = false;
    this.bgmInterval = null;
    this.bgmStep = 0;
  }

  get effectivelyMuted() {
    return this.muted || this.adMuted;
  }

  ensureCtx() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  setAdMuted(muted) {
    this.adMuted = Boolean(muted);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  startBGM() {
    if (this.bgmInterval) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    // Festive Winter Holiday Chime Melody (Jingle-inspired major chime progression)
    const melody = [
      659.25, 659.25, 659.25, 0,
      659.25, 659.25, 659.25, 0,
      659.25, 783.99, 523.25, 587.33,
      659.25, 0, 0, 0,
      698.46, 698.46, 698.46, 698.46,
      698.46, 659.25, 659.25, 659.25,
      659.25, 587.33, 587.33, 659.25,
      587.33, 0, 783.99, 0,
    ];
    const bass = [
      130.81, 0, 196.00, 0,
      130.81, 0, 196.00, 0,
      130.81, 0, 196.00, 0,
      130.81, 0, 196.00, 0,
      174.61, 0, 130.81, 0,
      130.81, 0, 196.00, 0,
      146.83, 0, 196.00, 0,
      196.00, 0, 146.83, 0,
    ];

    const playStep = () => {
      try {
        if (this.effectivelyMuted || !this.ctx) return;
        const idx = this.bgmStep % melody.length;
        const mFreq = melody[idx];
        const bFreq = bass[idx];

        if (mFreq > 0) this.playRawTone(mFreq, 'triangle', 0.22, 0.22);
        if (bFreq > 0) this.playRawTone(bFreq, 'sine', 0.25, 0.14);
        this.bgmStep++;
      } catch {}
    };

    playStep();
    this.bgmInterval = setInterval(playStep, 280);
  }

  stopBGM() {
    if (this.bgmInterval) {
      clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
  }

  playRawTone(freq, type, duration, gainVal, delay = 0, endFreq = null) {
    try {
      if (!this.ctx || this.effectivelyMuted) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {}
  }

  tone({ freq = 440, endFreq = null, type = 'triangle', duration = 0.1, gain = 0.14, delay = 0 }) {
    const ctx = this.ensureCtx();
    if (!ctx || this.effectivelyMuted) return;
    if (!this.bgmInterval) this.startBGM();
    this.playRawTone(freq, type, duration, gain, delay, endFreq);
  }

  playClick() {
    this.tone({ freq: 640, endFreq: 320, type: 'triangle', duration: 0.055, gain: 0.14 });
    if (!this.bgmInterval && !this.effectivelyMuted) this.startBGM();
  }

  playUnscrew(combo = 1) {
    const pitch = Math.pow(1.06, Math.min(combo - 1, 8));
    this.tone({ freq: 880 * pitch, endFreq: 420 * pitch, type: 'sawtooth', duration: 0.055, gain: 0.1 });
    this.tone({ freq: 1320 * pitch, endFreq: 780 * pitch, type: 'triangle', duration: 0.08, gain: 0.14, delay: 0.025 });
    if (!this.bgmInterval && !this.effectivelyMuted) this.startBGM();
  }

  playWhoosh() {
    this.tone({ freq: 280, endFreq: 760, type: 'sine', duration: 0.14, gain: 0.08 });
  }

  playBufferDrop() {
    this.tone({ freq: 340, endFreq: 190, type: 'sine', duration: 0.09, gain: 0.14 });
  }

  playPlateDrop() {
    this.tone({ freq: 165, endFreq: 48, type: 'triangle', duration: 0.24, gain: 0.2 });
    this.tone({ freq: 520, endFreq: 180, type: 'square', duration: 0.09, gain: 0.06, delay: 0.02 });
  }

  playBoxSeal(combo = 1) {
    const p = Math.pow(1.06, Math.min(combo - 1, 6));
    this.tone({ freq: 523.25 * p, type: 'triangle', duration: 0.12, gain: 0.15 });
    this.tone({ freq: 659.25 * p, type: 'triangle', duration: 0.12, gain: 0.15, delay: 0.06 });
    this.tone({ freq: 783.99 * p, type: 'sine', duration: 0.18, gain: 0.16, delay: 0.12 });
  }

  playMatch() { this.playBoxSeal(); }

  playSmash() {
    this.tone({ freq: 240, endFreq: 60, type: 'sawtooth', duration: 0.24, gain: 0.16 });
  }

  playWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', duration: 0.2, gain: 0.16, delay: i * 0.08 });
    });
  }

  playJam() {
    this.tone({ freq: 240, endFreq: 110, type: 'sawtooth', duration: 0.26, gain: 0.14 });
    this.tone({ freq: 180, endFreq: 85, type: 'sawtooth', duration: 0.3, gain: 0.14, delay: 0.18 });
  }

  playLose() { this.playJam(); }

  playSnap() {
    this.tone({ freq: 1200, endFreq: 190, type: 'sawtooth', duration: 0.16, gain: 0.18 });
    this.tone({ freq: 420, endFreq: 95, type: 'square', duration: 0.22, gain: 0.12, delay: 0.03 });
  }

  playTick() {
    this.tone({ freq: 980, endFreq: 640, type: 'sine', duration: 0.045, gain: 0.1 });
  }

  playBlocked() {
    this.tone({ freq: 145, endFreq: 110, type: 'square', duration: 0.08, gain: 0.1 });
  }
}

export const sound = new SoundEngine();

if (typeof window !== 'undefined') {
  const unlock = () => {
    sound.ensureCtx();
    if (!sound.bgmInterval && !sound.effectivelyMuted) {
      sound.startBGM();
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}
