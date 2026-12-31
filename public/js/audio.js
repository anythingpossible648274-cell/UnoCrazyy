/**
 * UNO Royale — Procedural Web Audio Synthesizer
 * Generates crisp, tactile tabletop sound effects with zero external audio files.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = localStorage.getItem('uno_royale_muted') === '1';
    this.volume = parseFloat(localStorage.getItem('uno_royale_vol') || '0.72');
    if (Number.isNaN(this.volume)) this.volume = 0.72;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem('uno_royale_muted', this.muted ? '1' : '0');
  }

  toggleMute() {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playClick();
    }
    return this.muted;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    localStorage.setItem('uno_royale_vol', String(this.volume));
  }

  canPlay() {
    return !this.muted && this.volume > 0.01 && this.ctx && this.ctx.state === 'running';
  }

  gainNode(level = 0.25) {
    const g = this.ctx.createGain();
    g.gain.value = level * this.volume;
    return g;
  }

  playTone(freq, duration = 0.14, type = 'sine', level = 0.18, delay = 0, endFreq = null) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.gainNode(level);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level * this.volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playNoise(duration = 0.08, freq = 1800, q = 1.2, level = 0.14, delay = 0, filterType = 'bandpass') {
    if (!this.canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const g = this.gainNode(level);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level * this.volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 0.5, duration + 0.02);
  }

  playClick() {
    this.unlock();
    this.playTone(620, 0.055, 'triangle', 0.11, 0, 480);
  }

  playSelect() {
    this.unlock();
    this.playTone(760, 0.05, 'sine', 0.09, 0, 960);
    this.playNoise(0.03, 3000, 1.5, 0.04, 0, 'highpass');
  }

  playHover() {
    if (!this.canPlay()) return;
    this.playNoise(0.032, 3400, 1.8, 0.038, 0, 'highpass');
  }

  playJoin() {
    this.unlock();
    this.playTone(523.25, 0.16, 'sine', 0.13, 0);
    this.playTone(659.25, 0.24, 'sine', 0.14, 0.08);
  }

  playError() {
    this.unlock();
    this.playTone(210, 0.12, 'sawtooth', 0.08, 0, 165);
    this.playTone(170, 0.18, 'sawtooth', 0.08, 0.09, 130);
  }

  playCardDeal(staggerIndex = 0) {
    if (!this.canPlay()) return;
    const delay = staggerIndex * 0.055;
    this.playNoise(0.055, 2400 + (staggerIndex % 4) * 260, 1.5, 0.09, delay, 'bandpass');
    this.playTone(240 + (staggerIndex % 3) * 35, 0.04, 'triangle', 0.045, delay, 160);
  }

  playCardDraw(count = 1) {
    if (!this.canPlay()) return;
    const n = Math.min(count, 6);
    for (let i = 0; i < n; i++) {
      const d = i * 0.075;
      this.playNoise(0.065, 2100 + i * 190, 1.2, 0.13, d, 'bandpass');
      this.playTone(260 + i * 28, 0.05, 'triangle', 0.06, d, 140);
    }
  }

  playCardSnap() {
    if (!this.canPlay()) return;
    this.playNoise(0.07, 1750, 0.9, 0.22, 0, 'bandpass');
    this.playTone(155, 0.085, 'sine', 0.22, 0, 62);
    this.playTone(880, 0.032, 'triangle', 0.07, 0.008, 420);
  }

  playSkip() {
    if (!this.canPlay()) return;
    this.playTone(580, 0.11, 'square', 0.07, 0, 390);
    this.playTone(340, 0.18, 'sawtooth', 0.075, 0.09, 210);
    this.playNoise(0.09, 1200, 1.0, 0.08, 0.03, 'lowpass');
  }

  playSkipAll() {
    if (!this.canPlay()) return;
    this.playTone(660, 0.09, 'triangle', 0.13, 0, 880);
    this.playTone(880, 0.11, 'triangle', 0.14, 0.08, 1175);
    this.playTone(1175, 0.22, 'sine', 0.11, 0.16);
  }

  playReverse() {
    if (!this.canPlay()) return;
    this.playTone(260, 0.24, 'sine', 0.14, 0, 740);
    this.playTone(740, 0.22, 'triangle', 0.1, 0.14, 300);
    this.playNoise(0.28, 1600, 2.2, 0.09, 0, 'bandpass');
  }

  playFlip(toDark = true) {
    if (!this.canPlay()) return;
    // Dramatic full-table card flip swoosh + chime shift
    this.playNoise(0.38, toDark ? 900 : 2200, 1.8, 0.2, 0, 'bandpass');
    if (toDark) {
      this.playTone(440, 0.28, 'sawtooth', 0.09, 0, 145);
      this.playTone(220, 0.34, 'triangle', 0.13, 0.12, 110);
      this.playTone(523.25, 0.25, 'sine', 0.06, 0.18, 261.6);
    } else {
      this.playTone(220, 0.22, 'triangle', 0.11, 0, 587.3);
      this.playTone(523.25, 0.24, 'sine', 0.12, 0.1, 783.99);
      this.playTone(1046.5, 0.28, 'sine', 0.08, 0.18);
    }
  }

  playPenalty(amount = 2) {
    if (!this.canPlay()) return;
    this.playTone(130, 0.2, 'sawtooth', 0.12, 0, 58);
    this.playTone(195, 0.16, 'triangle', 0.11, 0.05, 85);
    this.playCardDraw(Math.min(amount, 8));
  }

  playWild() {
    if (!this.canPlay()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.26, 'triangle', 0.12, i * 0.055);
      this.playTone(n * 2, 0.18, 'sine', 0.045, i * 0.055 + 0.02);
    });
  }

  playColorPick(color) {
    if (!this.canPlay()) return;
    const map = {
      red: 440, yellow: 587.33, green: 523.25, blue: 659.25,
      pink: 493.88, teal: 554.37, purple: 415.3, orange: 622.25
    };
    const f = map[color] || 523.25;
    this.playTone(f, 0.16, 'sine', 0.14, 0);
    this.playTone(f * 1.5, 0.22, 'triangle', 0.09, 0.05);
  }

  playLiarThrow(count = 1) {
    if (!this.canPlay()) return;
    const n = Math.min(count, 4);
    for (let i = 0; i < n; i++) {
      this.playNoise(0.08, 1300 + i * 220, 1.1, 0.16, i * 0.07, 'bandpass');
      this.playTone(180 + i * 25, 0.08, 'triangle', 0.14, i * 0.07, 92);
    }
  }

  playLiarTruth() {
    if (!this.canPlay()) return;
    this.playTone(523.25, 0.18, 'triangle', 0.14, 0);
    this.playTone(659.25, 0.2, 'triangle', 0.14, 0.09);
    this.playTone(783.99, 0.34, 'sine', 0.14, 0.18);
  }

  playLiarCaught() {
    if (!this.canPlay()) return;
    this.playTone(220, 0.18, 'sawtooth', 0.11, 0, 195);
    this.playTone(185, 0.2, 'sawtooth', 0.12, 0.14, 150);
    this.playTone(130, 0.38, 'sawtooth', 0.13, 0.28, 72);
    this.playNoise(0.14, 900, 0.9, 0.14, 0.02, 'lowpass');
  }

  playSweep(count = 4) {
    if (!this.canPlay()) return;
    const n = Math.min(count, 8);
    for (let i = 0; i < n; i++) {
      this.playNoise(0.06, 1600 + i * 160, 1.4, 0.12, i * 0.055, 'bandpass');
    }
  }

  playReshuffle() {
    if (!this.canPlay()) return;
    for (let i = 0; i < 6; i++) {
      this.playNoise(0.05, 1900 + (i % 2) * 500, 1.3, 0.14, i * 0.065, 'bandpass');
      this.playTone(280 + i * 24, 0.035, 'triangle', 0.05, i * 0.065, 190);
    }
  }

  playHandSwap() {
    if (!this.canPlay()) return;
    this.playNoise(0.28, 1700, 1.8, 0.14, 0, 'bandpass');
    this.playTone(392, 0.2, 'triangle', 0.13, 0, 784);
    this.playTone(784, 0.24, 'sine', 0.12, 0.12, 523.25);
    this.playTone(1046.5, 0.22, 'sine', 0.08, 0.2);
  }

  playMultiPlay(count = 2) {
    if (!this.canPlay()) return;
    const n = Math.min(Math.max(count, 2), 6);
    for (let i = 0; i < n; i++) {
      this.playNoise(0.07, 1500 + i * 220, 1.1, 0.15, i * 0.065, 'bandpass');
      this.playTone(240 + i * 48, 0.08, 'triangle', 0.12, i * 0.065, 120);
    }
    this.playTone(587.33, 0.22, 'sine', 0.09, n * 0.065);
  }

  playYourTurn() {
    if (!this.canPlay()) return;
    this.playTone(587.33, 0.12, 'sine', 0.1, 0);
    this.playTone(880, 0.18, 'sine', 0.11, 0.09);
  }

  playTick() {
    if (!this.canPlay()) return;
    this.playTone(980, 0.04, 'triangle', 0.075, 0, 620);
  }

  playUnoCall() {
    this.unlock();
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      this.playTone(freq, 0.34, 'triangle', 0.14, i * 0.035);
    });
    this.playTone(1318.5, 0.42, 'sine', 0.09, 0.14);
  }

  playUnoCatch() {
    if (!this.canPlay()) return;
    const notes = [415.3, 392.0, 349.23, 277.18];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.18, 'sawtooth', 0.09, i * 0.085, freq * 0.94);
    });
  }

  playEmote() {
    if (!this.canPlay()) return;
    this.playTone(720, 0.08, 'sine', 0.07, 0, 960);
  }

  playVictory() {
    if (!this.canPlay()) return;
    const fanfare = [
      { f: 523.25, t: 0, d: 0.18 },
      { f: 659.25, t: 0.11, d: 0.18 },
      { f: 783.99, t: 0.22, d: 0.18 },
      { f: 1046.5, t: 0.35, d: 0.55 },
      { f: 783.99, t: 0.35, d: 0.52 },
      { f: 659.25, t: 0.35, d: 0.52 },
      { f: 1318.5, t: 0.48, d: 0.5 }
    ];
    for (const n of fanfare) {
      this.playTone(n.f, n.d, 'triangle', 0.12, n.t);
      this.playTone(n.f, n.d * 0.8, 'sine', 0.06, n.t + 0.02);
    }
  }
}

window.SoundEngine = SoundEngine;
