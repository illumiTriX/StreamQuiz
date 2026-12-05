const tmi = require("tmi.js");

class ChatBridge {
  constructor(gameEngine, onStatus) {
    this.gameEngine = gameEngine;
    this.onStatus = onStatus;
    this.twitchClient = null;
    this.ytTimer = null;
    this.customTimer = null;
    this.ytNextPageToken = "";
    this.ytSeenIds = new Set();
    this.customSeenIds = new Set();
    this.status = {
      twitch: { connected: false, message: "Deaktiviert", activeName: "" },
      youtube: { connected: false, message: "Deaktiviert", activeTarget: "" },
      custom: { connected: false, message: "Deaktiviert", activeUrl: "" }
    };
  }

  publishStatus() {
    if (this.onStatus) this.onStatus(this.status);
  }

  async connectAll(chatConfig) {
    await this.disconnectAll();
    const cfg = chatConfig || {};
    await this.connectTwitch(cfg.twitch);
    await this.connectYouTube(cfg.youtube);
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
    if (user && token) {
      opts.identity = { username: user, password: token.startsWith("oauth:") ? token : `oauth:${token}` };
    }
    this.twitchClient = new tmi.Client(opts);
    this.twitchClient.on("connected", () => {
      this.status.twitch = { connected: true, message: `Aktiv: #${ch}`, activeName: user ? `${user} (#${ch})` : `Anon (#${ch})` };
      this.publishStatus();
    });
    this.twitchClient.on("message", (_c, tags, msg, self) => {
      if (!self) this.gameEngine.processChatMessage(tags["display-name"] || tags.username || "Viewer", msg);
    });
    try {
      await this.twitchClient.connect();
    } catch (e) {
      this.status.twitch = { connected: false, message: `Fehler: ${e.message}`, activeName: "" };
    }
  }

  async connectYouTube(ytCfg) {
    if (!ytCfg || !ytCfg.enabled || !String(ytCfg.apiKey || "").trim()) {
      this.status.youtube = { connected: false, message: "YouTube deaktiviert", activeTarget: "" };
      return;
    }
    const apiKey = String(ytCfg.apiKey).trim();
    const videoId = String(ytCfg.videoId || "").trim();
    let liveChatId = String(ytCfg.liveChatId || "").trim();

    try {
      if (!liveChatId && videoId) {
        const videoRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`
        );
        const videoJson = await videoRes.json();
        if (!videoRes.ok) throw new Error(videoJson.error?.message || `HTTP ${videoRes.status}`);
        liveChatId = videoJson.items?.[0]?.liveStreamingDetails?.activeLiveChatId || "";
      }
      if (!liveChatId) {
        this.status.youtube = { connected: false, message: "Kein aktiver YouTube-LiveChat gefunden", activeTarget: videoId };
        return;
      }

      this.ytNextPageToken = "";
      this.ytSeenIds.clear();
      this.status.youtube = { connected: true, message: `Aktiv: YouTube (${videoId || liveChatId})`, activeTarget: videoId || liveChatId };

      const pollOnce = async () => {
        try {
          const url = new URL("https://www.googleapis.com/youtube/v3/liveChat/messages");
          url.searchParams.set("liveChatId", liveChatId);
          url.searchParams.set("part", "snippet,authorDetails");
          url.searchParams.set("key", apiKey);
          if (this.ytNextPageToken) url.searchParams.set("pageToken", this.ytNextPageToken);

          const res = await fetch(url.toString());
          const data = await res.json();
          if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);

          const firstBatch = !this.ytNextPageToken;
          if (data.nextPageToken) this.ytNextPageToken = data.nextPageToken;

          for (const item of data.items || []) {
            if (!item.id || this.ytSeenIds.has(item.id)) continue;
            this.ytSeenIds.add(item.id);
            if (firstBatch) continue;
            const author = item.authorDetails?.displayName || "YouTubeViewer";
            const msg = item.snippet?.displayMessage || "";
            if (msg) this.gameEngine.processChatMessage(author, msg);
          }
        } catch (err) {
          this.status.youtube = { connected: false, message: `YT-Fehler: ${err.message}`, activeTarget: videoId };
          this.publishStatus();
        }
      };

      await pollOnce();
      const interval = Math.max(2000, Number(ytCfg.pollIntervalMs) || 3500);
      this.ytTimer = setInterval(pollOnce, interval);
    } catch (e) {
      this.status.youtube = { connected: false, message: `YT-Fehler: ${e.message}`, activeTarget: videoId };
    }
  }

  connectCustom(customCfg) {
    if (!customCfg || !customCfg.enabled || !String(customCfg.pollUrl || "").trim()) {
      this.status.custom = { connected: false, message: "Custom deaktiviert", activeUrl: "" };
      return;
    }
    const pollUrl = String(customCfg.pollUrl).trim();
    let headers = {};
    if (customCfg.headersJson) {
      try {
        headers = JSON.parse(customCfg.headersJson);
      } catch {}
    }
    this.customSeenIds.clear();
    this.status.custom = { connected: true, message: "Aktiv: Custom Chat-Bridge", activeUrl: pollUrl };

    const pollCustom = async () => {
      try {
        const res = await fetch(pollUrl, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const messages = Array.isArray(payload) ? payload : (payload.messages || []);
        for (const m of messages) {
          const msgId = m.id || `${m.username || m.user}:${m.message || m.text}:${m.timestamp || ""}`;
          if (this.customSeenIds.has(msgId)) continue;
          this.customSeenIds.add(msgId);
          this.gameEngine.processChatMessage(m.username || m.user || "Viewer", m.message || m.text || "");
        }
      } catch (err) {
        this.status.custom = { connected: false, message: `Custom-Fehler: ${err.message}`, activeUrl: pollUrl };
        this.publishStatus();
      }
    };

    const interval = Math.max(1000, Number(customCfg.pollIntervalMs) || 2500);
    this.customTimer = setInterval(pollCustom, interval);
  }

  async disconnectAll() {
    if (this.ytTimer) {
      clearInterval(this.ytTimer);
      this.ytTimer = null;
    }
    if (this.customTimer) {
      clearInterval(this.customTimer);
      this.customTimer = null;
    }
    if (this.twitchClient) {
      try {
        this.twitchClient.removeAllListeners();
        await this.twitchClient.disconnect();
      } catch {}
      this.twitchClient = null;
    }
  }
}

module.exports = ChatBridge;
