// Procedural Web Audio Synthesizer for Tactical Shooter SFX (zero external audio files needed)

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.lastShotTime = 0;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(1.2);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch {
      // Ignore if audio blocked
    }
  }

  createNoiseBuffer(durationSec) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  gainWithVolume(vol, distAtten = 1) {
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0.0001, vol * distAtten);
    g.connect(this.ctx.destination);
    return g;
  }

  calcAttenuation(x, y, listenerX, listenerY) {
    if (!Number.isFinite(x) || !Number.isFinite(listenerX)) return 1;
    const d = Math.hypot(x - listenerX, y - listenerY);
    if (d < 180) return 1;
    if (d > 1250) return 0;
    return Math.max(0, 1 - (d - 180) / 1070);
  }

  playShot(weaponId, x, y, listenerX, listenerY) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const atten = this.calcAttenuation(x, y, listenerX, listenerY);
    if (atten <= 0.03) return;

    const now = this.ctx.currentTime;
    if (now - this.lastShotTime < 0.022 && atten < 0.85) return;
    this.lastShotTime = now;

    if (weaponId === 'tesla') {
      this.playTeslaZap(atten * 0.28);
      return;
    }
    if (weaponId === 'flamer') {
      this.playNoiseBurst(0.11, 650, 'bandpass', atten * 0.12);
      return;
    }
    if (weaponId === 'tank_he') {
      this.playToneSweep(135, 32, 0.34, 'sawtooth', atten * 0.36);
      this.playNoiseBurst(0.32, 720, 'lowpass', atten * 0.36);
      return;
    }
    if (weaponId === 'rpg7' || weaponId === 'm79') {
      this.playToneSweep(240, 68, 0.22, 'sawtooth', atten * 0.24);
      this.playNoiseBurst(0.24, 900, 'lowpass', atten * 0.22);
      return;
    }
    if (weaponId === 'spas12' || weaponId === 'sawed_off') {
      this.playToneSweep(165, 42, 0.16, 'triangle', atten * 0.34);
      this.playNoiseBurst(0.19, 1400, 'lowpass', atten * 0.34);
      return;
    }
    if (weaponId === 'svd') {
      this.playToneSweep(420, 70, 0.15, 'sawtooth', atten * 0.3);
      this.playNoiseBurst(0.22, 2600, 'lowpass', atten * 0.32);
      return;
    }
    if (weaponId === 'mp7' || weaponId === 'dual_m9') {
      this.playToneSweep(310, 95, 0.065, 'square', atten * 0.16);
      this.playNoiseBurst(0.07, 2200, 'bandpass', atten * 0.18);
      return;
    }

    // Assault rifles / LMG / Deagle
    const baseFreq = weaponId === 'deagle' ? 220 : weaponId === 'm249' ? 190 : 260;
    this.playToneSweep(baseFreq, 65, 0.09, 'sawtooth', atten * 0.2);
    this.playNoiseBurst(0.095, 1950, 'lowpass', atten * 0.24);
  }

  playSlash(atten = 1) {
    if (!this.enabled || !this.ctx) return;
    this.playNoiseBurst(0.1, 2800, 'highpass', atten * 0.18);
    this.playToneSweep(620, 180, 0.09, 'sine', atten * 0.15);
  }

  playZombieLunge(x, y, lx, ly) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const atten = this.calcAttenuation(x, y, lx, ly);
    if (atten <= 0.03) return;
    this.playToneSweep(180, 440, 0.14, 'sawtooth', atten * 0.18);
    this.playNoiseBurst(0.14, 1600, 'bandpass', atten * 0.16);
  }

  playTeslaZap(vol = 0.25) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.16);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playExplosion(kind = 'he', x, y, lx, ly) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const atten = Math.max(0.2, this.calcAttenuation(x, y, lx, ly));
    if (kind === 'emp') {
      this.playToneSweep(880, 90, 0.38, 'sine', atten * 0.32);
      this.playNoiseBurst(0.28, 1800, 'bandpass', atten * 0.25);
      return;
    }
    if (kind === 'he_airburst') {
      this.playNoiseBurst(0.14, 2400, 'bandpass', atten * 0.38);
      this.playToneSweep(135, 28, 0.48, 'sine', atten * 0.44);
      this.playNoiseBurst(0.5, 760, 'lowpass', atten * 0.42);
      return;
    }
    this.playToneSweep(115, 26, 0.48, 'sine', atten * 0.42);
    this.playNoiseBurst(0.52, 680, 'lowpass', atten * 0.42);
  }

  playReload() {
    if (!this.enabled || !this.ctx) return;
    this.playToneSweep(520, 780, 0.05, 'triangle', 0.15);
    setTimeout(() => {
      if (this.enabled && this.ctx) {
        this.playToneSweep(680, 960, 0.055, 'square', 0.12);
      }
    }, 180);
  }

  playPickup(kind) {
    if (!this.enabled || !this.ctx) return;
    const f1 = kind === 'medkit' ? 523 : kind === 'armor' ? 440 : 392;
    this.playToneSweep(f1, f1 * 1.5, 0.14, 'triangle', 0.2);
  }

  playVictory() {
    if (!this.enabled || !this.ctx) return;
    const notes = [440, 554, 659, 880];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        if (this.enabled && this.ctx) {
          this.playToneSweep(freq, freq * 1.01, 0.18, 'triangle', 0.2);
        }
      }, idx * 110);
    });
  }

  playToneSweep(startFreq, endFreq, dur, type, vol) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    g.gain.setValueAtTime(Math.max(0.001, vol), now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  playNoiseBurst(dur, cutoffFreq, filterType, vol) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(cutoffFreq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, vol), now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.01);
  }
}
