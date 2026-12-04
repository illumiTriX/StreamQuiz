const tmi = require("tmi.js");

class TwitchBot {
  constructor(gameEngine, onStatus) {
    this.gameEngine = gameEngine;
    this.onStatus = onStatus;
    this.client = null;
  }

  async connect(twitchConfig) {
    await this.disconnect();

    if (!twitchConfig || !twitchConfig.enabled || !twitchConfig.channel) {
      if (this.onStatus) this.onStatus({ connected: false, message: "Twitch deaktiviert" });
      return;
    }

    const channelName = twitchConfig.channel.replace(/^#/, "").trim();
    const hasAuth = Boolean(twitchConfig.username && twitchConfig.oauthToken);

    const options = {
      connection: { reconnect: true, secure: true },
      channels: [channelName]
    };

    if (hasAuth) {
      options.identity = {
        username: twitchConfig.username.trim(),
        password: twitchConfig.oauthToken.trim()
      };
    }

    this.client = new tmi.Client(options);

    this.client.on("connected", () => {
      if (this.onStatus) this.onStatus({ connected: true, message: `Verbunden mit #${channelName}` });
    });

    this.client.on("disconnected", (reason) => {
      if (this.onStatus) this.onStatus({ connected: false, message: `Getrennt: ${reason}` });
    });

    this.client.on("message", (_channel, tags, message, self) => {
      if (self) return;
      const username = tags["display-name"] || tags.username || "Viewer";
      const text = message.trim();

      const riskMatch = text.match(/^!risk\s+([abcd])$/i);
      if (riskMatch) {
        this.gameEngine.handleVote(username, riskMatch[1].toUpperCase(), true);
        return;
      }

      const voteMatch = text.match(/^!([abcd])$/i);
      if (voteMatch) {
        this.gameEngine.handleVote(username, voteMatch[1].toUpperCase(), false);
        return;
      }

      const poolMatch = text.match(/^!pool\s+(\d+)$/i);
      if (poolMatch) {
        this.gameEngine.handlePoolContribution(username, Number(poolMatch[1]));
      }
    });

    try {
      await this.client.connect();
    } catch (err) {
      if (this.onStatus) this.onStatus({ connected: false, message: `Fehler: ${err.message}` });
    }
  }

  async disconnect() {
    if (this.client) {
      try {
        this.client.removeAllListeners();
        await this.client.disconnect();
      } catch {}
      this.client = null;
    }
  }
}

module.exports = TwitchBot;
