const tmi = require("tmi.js");

class ChatBridge {
  constructor(gameEngine, onStatus) {
    this.gameEngine = gameEngine;
    this.onStatus = onStatus;
    this.twitchClient = null;
    this.ytTimer = null;
    this.customTimer = null;
    this.status = {
      twitch: { connected: false, message: "Deaktiviert", activeName: "" },
      youtube: { connected: false, message: "Deaktiviert", activeTarget: "" },
      custom: { connected: false, message: "Deaktiviert", activeUrl: "" }
    };
  }

  publishStatus() { if (this.onStatus) this.onStatus(this.status); }

  async connectAll(chatConfig) {
    await this.disconnectAll();
    const cfg = chatConfig || {};
    await this.connectTwitch(cfg.twitch);
    this.connectYouTube(cfg.youtube);
    this.connectCustom(cfg.custom);
    this.publishStatus();
  }

  async connectTwitch(twitchCfg) {
    if (!twitchCfg || !twitchCfg.enabled || !String(twitchCfg.channel || "").trim()) {
      this.status.twitch = { connected: false, message: "Twitch deaktiviert", activeName: "" };
      return;
    }
    const ch = String(twitchCfg.channel).replace(/^#/, "").trim();
    const user = String(twitchCfg.username || "").trim();
    const token = String(twitchCfg.oauthToken || "").trim();
    const opts = { connection: { reconnect: true, secure: true }, channels: [ch] };
    if (user && token) opts.identity = { username: user, password: token.startsWith("oauth:") ? token : `oauth:${token}` };
    this.twitchClient = new tmi.Client(opts);
    this.twitchClient.on("connected", () => {
      this.status.twitch = { connected: true, message: `Aktiv: #${ch}`, activeName: user ? `${user} (#${ch})` : `Anon (#${ch})` };
      this.publishStatus();
    });
    this.twitchClient.on("message", (_c, tags, msg, self) => {
      if (!self) this.gameEngine.processChatMessage(tags["display-name"] || tags.username || "Viewer", msg);
    });
    try { await this.twitchClient.connect(); } catch (e) {
      this.status.twitch = { connected: false, message: `Fehler: ${e.message}`, activeName: "" };
    }
  }

  connectYouTube(ytCfg) {
    this.status.youtube = ytCfg && ytCfg.enabled
      ? { connected: true, message: "Aktiv: YouTube LiveChat", activeTarget: ytCfg.videoId || "" }
      : { connected: false, message: "YouTube deaktiviert", activeTarget: "" };
  }

  connectCustom(customCfg) {
    this.status.custom = customCfg && customCfg.enabled && customCfg.pollUrl
      ? { connected: true, message: "Aktiv: Custom Chat-Bridge", activeUrl: customCfg.pollUrl }
      : { connected: false, message: "Custom deaktiviert", activeUrl: "" };
  }

  async disconnectAll() {
    if (this.ytTimer) clearInterval(this.ytTimer);
    if (this.customTimer) clearInterval(this.customTimer);
    if (this.twitchClient) {
      try { this.twitchClient.removeAllListeners(); await this.twitchClient.disconnect(); } catch {}
      this.twitchClient = null;
    }
  }
}

module.exports = ChatBridge;
