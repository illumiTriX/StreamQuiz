(function () {
  class QuizAudioEngine {
    constructor() {
      this.ctx = null;
      this.sfxVolume = 0.75;
      this.musicVolume = 0.25;
      this.sfxMuted = false;
      this.musicMuted = false;
      this.musicTimer = null;
      this.musicStep = 0;
      this.lastEventTs = 0;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setSettings(audioCfg = {}) {
      if (typeof audioCfg.sfxVolume === "number") this.sfxVolume = Math.max(0, Math.min(1, audioCfg.sfxVolume));
      if (typeof audioCfg.musicVolume === "number") this.musicVolume = Math.max(0, Math.min(1, audioCfg.musicVolume));
      if (typeof audioCfg.sfxMuted === "boolean") this.sfxMuted = audioCfg.sfxMuted;
      if (typeof audioCfg.musicMuted === "boolean") this.musicMuted = audioCfg.musicMuted;
      if (this.musicMuted || this.musicVolume <= 0.001) {
        this.stopMusic();
      }
    }

    playTone(freq, duration = 0.18, type = "sine", gainScale = 0.25, delay = 0, slideToFreq = null) {
      if (this.sfxMuted || this.sfxVolume <= 0.001) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const startAt = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startAt);
      if (slideToFreq) {
        osc.frequency.exponentialRampToValueAtTime(slideToFreq, startAt + duration);
      }

      const peak = Math.max(0.0001, gainScale * this.sfxVolume);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + duration + 0.04);
    }

    playSfx(type) {
      switch (type) {
        case "question":
          this.playTone(130.81, 0.35, "triangle", 0.28, 0);
          this.playTone(196.0, 0.35, "sine", 0.24, 0.08);
          this.playTone(261.63, 0.45, "triangle", 0.26, 0.18);
          break;
        case "vote_start":
          this.playTone(220, 0.16, "sawtooth", 0.16, 0, 330);
          this.playTone(440, 0.25, "triangle", 0.24, 0.14);
          break;
        case "vote":
          this.playTone(660, 0.07, "sine", 0.11, 0);
          break;
        case "pool":
          this.playTone(523.25, 0.09, "triangle", 0.18, 0);
          this.playTone(783.99, 0.14, "triangle", 0.18, 0.07);
          break;
        case "joker":
          this.playTone(440, 0.12, "triangle", 0.22, 0);
          this.playTone(554.37, 0.12, "triangle", 0.22, 0.09);
          this.playTone(659.25, 0.14, "triangle", 0.24, 0.18);
          this.playTone(880, 0.32, "sine", 0.26, 0.27);
          break;
        case "tick":
          this.playTone(880, 0.06, "triangle", 0.14, 0);
          break;
        case "vote_close":
          this.playTone(293.66, 0.18, "sawtooth", 0.16, 0);
          this.playTone(196.0, 0.28, "triangle", 0.24, 0.14);
          break;
        case "reveal":
          this.playTone(261.63, 0.22, "triangle", 0.25, 0);
          this.playTone(329.63, 0.22, "triangle", 0.25, 0.09);
          this.playTone(392.0, 0.22, "triangle", 0.25, 0.18);
          this.playTone(523.25, 0.55, "triangle", 0.3, 0.27);
          break;
        case "podium":
          this.playTone(261.63, 0.18, "triangle", 0.26, 0);
          this.playTone(329.63, 0.18, "triangle", 0.26, 0.15);
          this.playTone(392.0, 0.18, "triangle", 0.26, 0.30);
          this.playTone(523.25, 0.22, "triangle", 0.28, 0.45);
          this.playTone(659.25, 0.65, "sine", 0.3, 0.62);
          break;
        default:
          break;
      }
    }

    handleStateEvent(lastSoundEvent) {
      if (!lastSoundEvent || !lastSoundEvent.ts) return;
      if (lastSoundEvent.ts <= this.lastEventTs) return;
      this.lastEventTs = lastSoundEvent.ts;
      this.playSfx(lastSoundEvent.type);
    }

    startSuspenseMusic() {
      if (this.musicMuted || this.musicVolume <= 0.001) return;
      if (this.musicTimer) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const bassPattern = [65.41, 65.41, 77.78, 73.42, 65.41, 65.41, 98.0, 87.31];
      const arpPattern = [261.63, 311.13, 392.0, 311.13, 293.66, 349.23, 440.0, 349.23];

      this.musicTimer = setInterval(() => {
        if (this.musicMuted || this.musicVolume <= 0.001) {
          this.stopMusic();
          return;
        }
        const c = this.ensureContext();
        if (!c) return;
        const idx = this.musicStep % bassPattern.length;
        this.musicStep += 1;

        const now = c.currentTime;
        const bass = c.createOscillator();
        const bassGain = c.createGain();
        bass.type = "sine";
        bass.frequency.setValueAtTime(bassPattern[idx], now);
        const bVol = Math.max(0.0001, 0.18 * this.musicVolume);
        bassGain.gain.setValueAtTime(0.0001, now);
        bassGain.gain.exponentialRampToValueAtTime(bVol, now + 0.06);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
        bass.connect(bassGain);
        bassGain.connect(c.destination);
        bass.start(now);
        bass.stop(now + 0.5);

        const arp = c.createOscillator();
        const arpGain = c.createGain();
        arp.type = "triangle";
        arp.frequency.setValueAtTime(arpPattern[idx], now);
        const aVol = Math.max(0.0001, 0.08 * this.musicVolume);
        arpGain.gain.setValueAtTime(0.0001, now);
        arpGain.gain.exponentialRampToValueAtTime(aVol, now + 0.03);
        arpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        arp.connect(arpGain);
        arpGain.connect(c.destination);
        arp.start(now);
        arp.stop(now + 0.26);
      }, 500);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }
  }

  window.QuizAudioEngine = QuizAudioEngine;
})();
