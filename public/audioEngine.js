(function () {
  class QuizAudioEngine {
    constructor() {
      this.ctx = null;
      this.sfxVolume = 0.7;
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
      if (typeof audioCfg.sfxVolume === "number") this.sfxVolume = audioCfg.sfxVolume;
      if (typeof audioCfg.musicVolume === "number") this.musicVolume = audioCfg.musicVolume;
      if (typeof audioCfg.sfxMuted === "boolean") this.sfxMuted = audioCfg.sfxMuted;
      if (typeof audioCfg.musicMuted === "boolean") this.musicMuted = audioCfg.musicMuted;
      if (this.musicMuted || this.musicVolume <= 0.001) {
        this.stopMusic();
      }
    }

    playTone(freq, duration = 0.16, type = "sine", gainScale = 0.25, delay = 0) {
      if (this.sfxMuted || this.sfxVolume <= 0.001) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const startAt = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startAt);

      const peak = Math.max(0.0001, gainScale * this.sfxVolume);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + duration + 0.03);
    }

    playSfx(type) {
      switch (type) {
        case "question":
          this.playTone(330, 0.18, "triangle", 0.25, 0);
          this.playTone(440, 0.22, "triangle", 0.25, 0.12);
          break;
        case "vote_start":
          this.playTone(523.25, 0.14, "sine", 0.22, 0);
          this.playTone(659.25, 0.18, "sine", 0.22, 0.1);
          break;
        case "vote":
          this.playTone(740, 0.07, "sine", 0.12, 0);
          break;
        case "pool":
          this.playTone(587.33, 0.09, "triangle", 0.18, 0);
          this.playTone(880, 0.12, "triangle", 0.18, 0.07);
          break;
        case "joker":
          this.playTone(523.25, 0.12, "sawtooth", 0.16, 0);
          this.playTone(659.25, 0.12, "sawtooth", 0.16, 0.09);
          this.playTone(783.99, 0.24, "sawtooth", 0.18, 0.18);
          break;
        case "tick":
          this.playTone(920, 0.06, "square", 0.1, 0);
          break;
        case "vote_close":
          this.playTone(392, 0.16, "triangle", 0.22, 0);
          this.playTone(293.66, 0.24, "triangle", 0.22, 0.12);
          break;
        case "reveal":
          this.playTone(523.25, 0.14, "triangle", 0.24, 0);
          this.playTone(659.25, 0.14, "triangle", 0.24, 0.11);
          this.playTone(783.99, 0.16, "triangle", 0.24, 0.22);
          this.playTone(1046.5, 0.35, "triangle", 0.26, 0.33);
          break;
        case "podium":
          this.playTone(523.25, 0.15, "triangle", 0.24, 0);
          this.playTone(659.25, 0.15, "triangle", 0.24, 0.14);
          this.playTone(783.99, 0.15, "triangle", 0.24, 0.28);
          this.playTone(1046.5, 0.45, "triangle", 0.28, 0.42);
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

      const bassNotes = [110, 110, 123.47, 98];
      const pulseNotes = [220, 277.18, 329.63, 277.18];

      this.musicTimer = setInterval(() => {
        if (this.musicMuted || this.musicVolume <= 0.001) {
          this.stopMusic();
          return;
        }
        const c = this.ensureContext();
        if (!c) return;
        const idx = this.musicStep % 4;
        this.musicStep += 1;

        const now = c.currentTime;
        const bass = c.createOscillator();
        const bassGain = c.createGain();
        bass.type = "sine";
        bass.frequency.setValueAtTime(bassNotes[idx], now);
        const bVol = Math.max(0.0001, 0.14 * this.musicVolume);
        bassGain.gain.setValueAtTime(0.0001, now);
        bassGain.gain.exponentialRampToValueAtTime(bVol, now + 0.08);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
        bass.connect(bassGain);
        bassGain.connect(c.destination);
        bass.start(now);
        bass.stop(now + 0.55);

        const arp = c.createOscillator();
        const arpGain = c.createGain();
        arp.type = "triangle";
        arp.frequency.setValueAtTime(pulseNotes[idx], now);
        const aVol = Math.max(0.0001, 0.07 * this.musicVolume);
        arpGain.gain.setValueAtTime(0.0001, now);
        arpGain.gain.exponentialRampToValueAtTime(aVol, now + 0.04);
        arpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        arp.connect(arpGain);
        arpGain.connect(c.destination);
        arp.start(now);
        arp.stop(now + 0.28);
      }, 560);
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
