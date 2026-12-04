(function () {
  const SOUND_SLOTS = [
    { key: "music", label: "Hintergrundmusik (Loop)" },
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
      this.activeSfx = new Set();
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setSettings(cfg = {}) {
      if (typeof cfg.sfxVolume === "number") this.sfxVolume = Math.max(0, Math.min(1, cfg.sfxVolume));
      if (typeof cfg.musicVolume === "number") this.musicVolume = Math.max(0, Math.min(1, cfg.musicVolume));
      if (typeof cfg.sfxMuted === "boolean") this.sfxMuted = cfg.sfxMuted;
      if (typeof cfg.musicMuted === "boolean") this.musicMuted = cfg.musicMuted;
      if (cfg.customFiles && typeof cfg.customFiles === "object") {
        const prevMusic = this.customFiles.music || "";
        this.customFiles = { ...this.customFiles, ...cfg.customFiles };
        if (prevMusic !== (this.customFiles.music || "") && this.bgAudio) {
          const wasPlaying = !this.bgAudio.paused;
          this.stopMusic();
          if (wasPlaying) this.startSuspenseMusic();
        }
      }

      if (this.bgAudio) {
        this.bgAudio.volume = this.musicMuted ? 0 : this.musicVolume;
      }

      if (this.musicMuted || this.musicVolume <= 0.001) {
        this.stopMusic();
      }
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

    playSynthFallback(type) {
      if (type === "question") {
        this.playTone(440, 0.14, "triangle", 0.2, 0);
        this.playTone(554.37, 0.18, "triangle", 0.2, 0.12);
      } else if (type === "vote_start") {
        this.playTone(523.25, 0.12, "sine", 0.2, 0);
        this.playTone(659.25, 0.16, "sine", 0.2, 0.1);
      } else if (type === "vote") {
        this.playTone(660, 0.07, "sine", 0.12, 0);
      } else if (type === "pool") {
        this.playTone(587.33, 0.09, "triangle", 0.16, 0);
        this.playTone(880, 0.12, "triangle", 0.16, 0.08);
      } else if (type === "joker") {
        this.playTone(392, 0.14, "sawtooth", 0.16, 0);
        this.playTone(523.25, 0.14, "sawtooth", 0.16, 0.12);
        this.playTone(783.99, 0.25, "sawtooth", 0.18, 0.24);
      } else if (type === "tick") {
        this.playTone(920, 0.05, "square", 0.08, 0);
      } else if (type === "vote_close") {
        this.playTone(440, 0.14, "triangle", 0.18, 0);
        this.playTone(349.23, 0.22, "triangle", 0.18, 0.12);
      } else if (type === "reveal") {
        this.playTone(523.25, 0.35, "triangle", 0.25, 0);
        this.playTone(659.25, 0.4, "triangle", 0.22, 0.14);
      } else if (type === "podium") {
        this.playTone(523.25, 0.18, "triangle", 0.24, 0);
        this.playTone(659.25, 0.18, "triangle", 0.24, 0.16);
        this.playTone(783.99, 0.45, "triangle", 0.28, 0.32);
      }
    }

    playSfx(type) {
      if (!type || this.sfxMuted || this.sfxVolume <= 0.001) return;
      const customFile = this.customFiles && this.customFiles[type];
      if (customFile) {
        try {
          const url = `/api/sounds/file/${encodeURIComponent(customFile)}?v=${encodeURIComponent(customFile)}`;
          const el = new Audio(url);
          el.preload = "auto";
          el.volume = this.sfxVolume;
          this.activeSfx.add(el);
          const cleanup = () => this.activeSfx.delete(el);
          el.addEventListener("ended", cleanup, { once: true });
          el.addEventListener("error", () => {
            cleanup();
            this.playSynthFallback(type);
          }, { once: true });
          const p = el.play();
          if (p && typeof p.catch === "function") {
            p.catch(() => {
              cleanup();
              this.playSynthFallback(type);
            });
          }
          return;
        } catch {
          this.playSynthFallback(type);
          return;
        }
      }
      this.playSynthFallback(type);
    }

    previewSlot(slotKey) {
      this.ensureContext();
      if (slotKey === "music") {
        if (this.bgAudio || this.musicTimer) {
          this.stopMusic();
        } else {
          this.startSuspenseMusic();
          setTimeout(() => this.stopMusic(), 3500);
        }
        return;
      }
      this.playSfx(slotKey);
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
        if (this.musicTimer) {
          clearInterval(this.musicTimer);
          this.musicTimer = null;
        }
        if (!this.bgAudio || this.activeBgFile !== customMusic) {
          this.stopMusic();
          this.activeBgFile = customMusic;
          this.bgAudio = new Audio(`/api/sounds/file/${encodeURIComponent(customMusic)}?v=${encodeURIComponent(customMusic)}`);
          this.bgAudio.preload = "auto";
          this.bgAudio.loop = true;
          this.bgAudio.addEventListener("error", () => {
            this.stopMusic();
            this.startSynthLoop();
          }, { once: true });
        }
        this.bgAudio.volume = this.musicVolume;
        const p = this.bgAudio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {});
        }
        return;
      }
      this.startSynthLoop();
    }

    startSynthLoop() {
      if (this.musicTimer || this.musicMuted || this.musicVolume <= 0.001) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [65.41, 77.78, 73.42, 98.0];
      this.musicTimer = setInterval(() => {
        if (this.musicMuted || this.musicVolume <= 0.001) return this.stopMusic();
        if (!this.ctx) return;
        const startAt = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(notes[this.musicStep++ % notes.length], startAt);
        const peak = Math.max(0.0001, 0.14 * this.musicVolume);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + 0.38);
      }, 500);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      if (this.bgAudio) {
        try {
          this.bgAudio.pause();
          this.bgAudio.currentTime = 0;
        } catch {}
        this.bgAudio = null;
        this.activeBgFile = "";
      }
    }
  }

  window.QuizAudioEngine = QuizAudioEngine;
  window.QUIZ_SOUND_SLOTS = SOUND_SLOTS;
})();
