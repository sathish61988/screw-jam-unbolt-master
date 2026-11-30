// Mechanical Workshop WebAudio Synthesizer

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  tone({ freq = 440, endFreq = null, type = 'triangle', duration = 0.1, gain = 0.12, delay = 0 }) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.tone({ freq: 620, endFreq: 310, type: 'triangle', duration: 0.055, gain: 0.09 });
  }

  playUnscrew() {
    this.tone({ freq: 880, endFreq: 420, type: 'sawtooth', duration: 0.05, gain: 0.06 });
    this.tone({ freq: 1320, endFreq: 780, type: 'triangle', duration: 0.07, gain: 0.09, delay: 0.025 });
  }

  playBufferDrop() {
    this.tone({ freq: 340, endFreq: 190, type: 'sine', duration: 0.09, gain: 0.1 });
  }

  playPlateDrop() {
    this.tone({ freq: 180, endFreq: 55, type: 'triangle', duration: 0.22, gain: 0.16 });
    this.tone({ freq: 520, endFreq: 240, type: 'sine', duration: 0.12, gain: 0.06, delay: 0.03 });
  }

  playBoxSeal() {
    this.tone({ freq: 523.25, type: 'triangle', duration: 0.12, gain: 0.11 });
    this.tone({ freq: 659.25, type: 'triangle', duration: 0.12, gain: 0.11, delay: 0.06 });
    this.tone({ freq: 783.99, type: 'sine', duration: 0.18, gain: 0.12, delay: 0.12 });
  }

  playSmash() {
    this.tone({ freq: 240, endFreq: 60, type: 'sawtooth', duration: 0.24, gain: 0.14 });
    this.tone({ freq: 1400, endFreq: 480, type: 'triangle', duration: 0.14, gain: 0.08, delay: 0.02 });
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', duration: 0.2, gain: 0.12, delay: i * 0.08 });
    });
  }

  playJam() {
    this.tone({ freq: 240, endFreq: 110, type: 'sawtooth', duration: 0.26, gain: 0.11 });
    this.tone({ freq: 180, endFreq: 85, type: 'sawtooth', duration: 0.3, gain: 0.11, delay: 0.18 });
  }

  playBlocked() {
    this.tone({ freq: 145, endFreq: 110, type: 'square', duration: 0.08, gain: 0.07 });
  }
}

export const sound = new SoundEngine();
