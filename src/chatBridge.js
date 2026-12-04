const tmi = require("tmi.js");

class ChatBridge {
  constructor(gameEngine, onStatus) {
    this.gameEngine = gameEngine;
    this.onStatus = onStatus;

    this.twitchClient = null;
    this.ytTimer = null;
    this.ytLiveChatId = null;
    this.ytSeenIds = new Set();
    this.customTimer = null;
    this.customSeenIds = new Set();

    this.status = {
      twitch: { connected: false, message: "Deaktiviert", activeName: "" },
      youtube: { connected: false, message: "Deaktiviert", activeTarget: "" },
      custom: { connected: false, message: "Deaktiviert", activeUrl: "" }
    };
  }

  publishStatus() {
    if (this.onStatus) {
      this.onStatus(this.status);
    }
  }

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

    const channelName = String(twitchCfg.channel).replace(/^#/, "").trim();
    const cleanUser = String(twitchCfg.username || "").trim();
    const cleanToken = String(twitchCfg.oauthToken || "").trim();
    const hasAuth = Boolean(cleanUser && cleanToken);

    const options = {
      connection: { reconnect: true, secure: true },
      channels: [channelName]
    };

    if (hasAuth) {
      options.identity = {
        username: cleanUser,
        password: cleanToken.startsWith("oauth:") ? cleanToken : `oauth:${cleanToken}`
      };
    }

    this.twitchClient = new tmi.Client(options);
    this.status.twitch = {
      connected: false,
      message: `Verbinde mit #${channelName}...`,
      activeName: hasAuth ? `${cleanUser} -> #${channelName}` : `Anon-Leser -> #${channelName}`
    };

    this.twitchClient.on("connected", () => {
      this.status.twitch = {
        connected: true,
        message: `Aktiv: #${channelName}`,
        activeName: hasAuth ? `${cleanUser} (#${channelName})` : `Anon-Chat (#${channelName})`
      };
      this.publishStatus();
    });

    this.twitchClient.on("disconnected", (reason) => {
      this.status.twitch = {
        connected: false,
        message: `Getrennt (${reason || "Verbindung unterbrochen"})`,
        activeName: ""
      };
      this.publishStatus();
    });

    this.twitchClient.on("message", (_channel, tags, message, self) => {
      if (self) return;
      const username = tags["display-name"] || tags.username || "Viewer";
      this.gameEngine.processChatMessage(username, message);
    });

    try {
      await this.twitchClient.connect();
    } catch (err) {
      this.status.twitch = {
        connected: false,
        message: `Fehler: ${err.message}`,
        activeName: ""
      };
    }
  }

  connectYouTube(ytCfg) {
    if (!ytCfg || !ytCfg.enabled) {
      this.status.youtube = { connected: false, message: "YouTube deaktiviert", activeTarget: "" };
      return;
    }

    const apiKey = String(ytCfg.apiKey || "").trim();
    const rawVideo = String(ytCfg.videoId || "").trim();
    const liveChatId = String(ytCfg.liveChatId || "").trim();

    if (!apiKey || (!rawVideo && !liveChatId)) {
      this.status.youtube = {
        connected: false,
        message: "API-Key & Video-ID oder LiveChat-ID fehlen",
        activeTarget: ""
      };
      return;
    }

    const videoIdMatch = rawVideo.match(/(?:v=|youtu\.be\/|live\/)([A-Za-z0-9_-]{6,})/);
    const cleanVideoId = videoIdMatch ? videoIdMatch[1] : rawVideo;
    const intervalMs = Math.max(1500, Number(ytCfg.pollIntervalMs) || 3500);
    this.ytLiveChatId = liveChatId || null;
    this.ytSeenIds.clear();

    const pollYt = async () => {
      try {
        if (!this.ytLiveChatId) {
          const vRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${encodeURIComponent(cleanVideoId)}&key=${encodeURIComponent(apiKey)}`
          );
          if (!vRes.ok) throw new Error(`YouTube Videos HTTP ${vRes.status}`);
          const vData = await vRes.json();
          const chatId = vData.items?.[0]?.liveStreamingDetails?.activeLiveChatId;
          if (!chatId) {
            this.status.youtube = {
              connected: false,
              message: "Kein aktiver LiveChat für Video gefunden",
              activeTarget: cleanVideoId
            };
            this.publishStatus();
            return;
          }
          this.ytLiveChatId = chatId;
        }

        const cRes = await fetch(
          `https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=${encodeURIComponent(this.ytLiveChatId)}&part=snippet,authorDetails&key=${encodeURIComponent(apiKey)}`
        );
        if (!cRes.ok) throw new Error(`YouTube Chat HTTP ${cRes.status}`);
        const cData = await cRes.json();

        this.status.youtube = {
          connected: true,
          message: "Aktiv: YouTube LiveChat",
          activeTarget: cleanVideoId || this.ytLiveChatId
        };
        this.publishStatus();

        for (const item of cData.items || []) {
          if (!item.id || this.ytSeenIds.has(item.id)) continue;
          this.ytSeenIds.add(item.id);
          const author = item.authorDetails?.displayName || "YT-Viewer";
          const text = item.snippet?.displayMessage || "";
          this.gameEngine.processChatMessage(author, text);
        }
      } catch (err) {
        this.status.youtube = {
          connected: false,
          message: `YouTube Fehler: ${err.message}`,
          activeTarget: cleanVideoId || this.ytLiveChatId || ""
        };
        this.publishStatus();
      }
    };

    this.status.youtube = {
      connected: true,
      message: "Verbunden (Polling aktiv)",
      activeTarget: cleanVideoId || liveChatId
    };
    pollYt();
    this.ytTimer = setInterval(pollYt, intervalMs);
  }

  connectCustom(customCfg) {
    if (!customCfg || !customCfg.enabled || !String(customCfg.pollUrl || "").trim()) {
      this.status.custom = { connected: false, message: "Custom deaktiviert", activeUrl: "" };
      return;
    }

    const pollUrl = String(customCfg.pollUrl).trim();
    const intervalMs = Math.max(1000, Number(customCfg.pollIntervalMs) || 2500);
    let extraHeaders = {};
    if (customCfg.headersJson && String(customCfg.headersJson).trim()) {
      try {
        extraHeaders = JSON.parse(customCfg.headersJson);
      } catch {}
    }

    this.customSeenIds.clear();

    const pollCustom = async () => {
      try {
        const res = await fetch(pollUrl, { headers: extraHeaders });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const messages = Array.isArray(payload) ? payload : payload.messages || [];

        this.status.custom = {
          connected: true,
          message: "Aktiv: Custom Chat-Bridge",
          activeUrl: pollUrl
        };
        this.publishStatus();

        messages.forEach((msg, idx) => {
          const user = msg.username || msg.user || msg.author || "Viewer";
          const text = msg.message || msg.text || "";
          const msgId = String(msg.id || `${user}:${text}:${idx}`);
          if (this.customSeenIds.has(msgId)) return;
          this.customSeenIds.add(msgId);
          this.gameEngine.processChatMessage(user, text);
        });
      } catch (err) {
        this.status.custom = {
          connected: false,
          message: `Custom Fehler: ${err.message}`,
          activeUrl: pollUrl
        };
        this.publishStatus();
      }
    };

    pollCustom();
    this.customTimer = setInterval(pollCustom, intervalMs);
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
