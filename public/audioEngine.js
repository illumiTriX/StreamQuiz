(function () {
  const SOUND_SLOTS = [
    { key: "question", label: "Neue Frage" },
    { key: "vote_start", label: "Voting Start" },
    { key: "vote", label: "Vote-Klick" },
    { key: "pool", label: "Pool-Einzahlung" },
    { key: "joker", label: "Joker ausgelöst" },
    { key: "tick", label: "Countdown-Tick" },
    { key: "vote_close", label: "Voting Ende" },
    { key: "reveal", label: "Auflösung" },
    { key: "podium", label: "Platz 1–10 Podium" }
  ];

  class QuizAudioEngine {
    constructor() {
      this.ctx = null;
      this.sfxVolume = 0.75;
      this.musicVolume = 0.25;
      this.sfxMuted = false;
      this.musicMuted = false;
      this.customFiles = {};
      this.musicTimer = null;
      this.musicStep = 0;
      this.lastEventTs = 0;
      this.bgAudio = null;
      this.activeBgFile = "";
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }

    setSettings(cfg = {}) {
      if (typeof cfg.sfxVolume === "number") this.sfxVolume = cfg.sfxVolume;
      if (typeof cfg.musicVolume === "number") this.musicVolume = cfg.musicVolume;
      if (typeof cfg.sfxMuted === "boolean") this.sfxMuted = cfg.sfxMuted;
      if (typeof cfg.musicMuted === "boolean") this.musicMuted = cfg.musicMuted;
      if (cfg.customFiles) this.customFiles = { ...this.customFiles, ...cfg.customFiles };
      if (this.bgAudio) this.bgAudio.volume = this.musicMuted ? 0 : this.musicVolume;
      if (this.musicMuted || this.musicVolume <= 0.001) this.stopMusic();
    }

    playTone(freq, duration = 0.16, type = "sine", gainScale = 0.22, delay = 0) {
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
      if (this.sfxMuted || this.sfxVolume <= 0.001) return;
      const customFile = this.customFiles && this.customFiles[type];
      if (customFile) {
        try {
          const el = new Audio(`/api/sounds/file/${encodeURIComponent(customFile)}`);
          el.volume = this.sfxVolume;
          el.play().catch(() => {});
          return;
        } catch {}
      }
      if (type === "vote") this.playTone(660, 0.07, "sine", 0.12, 0);
      else if (type === "reveal") this.playTone(523.25, 0.35, "triangle", 0.25, 0);
      else if (type === "podium") this.playTone(659.25, 0.45, "triangle", 0.28, 0);
    }

    handleStateEvent(ev) {
      if (!ev || !ev.ts || ev.ts <= this.lastEventTs) return;
      this.lastEventTs = ev.ts;
      this.playSfx(ev.type);
    }

    startSuspenseMusic() {
      if (this.musicMuted || this.musicVolume <= 0.001) return;
      const customMusic = this.customFiles && this.customFiles.music;
      if (customMusic) {
        if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
        if (!this.bgAudio || this.activeBgFile !== customMusic) {
          this.stopMusic();
          this.activeBgFile = customMusic;
          this.bgAudio = new Audio(`/api/sounds/file/${encodeURIComponent(customMusic)}`);
          this.bgAudio.loop = true;
        }
        this.bgAudio.volume = this.musicVolume;
        this.bgAudio.play().catch(() => {});
        return;
      }
      if (this.musicTimer) return;
      const notes = [65.41, 77.78, 73.42, 98.0];
      this.musicTimer = setInterval(() => {
        if (this.musicMuted || this.musicVolume <= 0.001) return this.stopMusic();
        this.playTone(notes[this.musicStep++ % notes.length], 0.35, "sine", 0.14 * (this.musicVolume / 0.25), 0);
      }, 500);
    }

    stopMusic() {
      if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
      if (this.bgAudio) { try { this.bgAudio.pause(); } catch {} this.bgAudio = null; this.activeBgFile = ""; }
    }
  }

  window.QuizAudioEngine = QuizAudioEngine;
  window.QUIZ_SOUND_SLOTS = SOUND_SLOTS;
})();
