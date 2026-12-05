const fs = require("fs");
const path = require("path");
const http = require("http");
const { exec } = require("child_process");
const express = require("express");
const { Server } = require("socket.io");

const { resolvePort } = require("./portManager");
const { getDataDir, getSoundsDir, listMp3Files, ensureFiles, loadJsonSafe, listQuestionFiles, DEFAULT_CONFIG } = require("./bootstrap");
const { FREE_ONLINE_MODELS, generateQuestions } = require("./aiGenerator");
const GameEngine = require("./gameEngine");
const ChatBridge = require("./chatBridge");

function openStudioWindow(url) {
  if (process.platform === "win32") {
    exec(`start "" msedge --app="${url}" --window-size=1420,940 || start "" chrome --app="${url}" --window-size=1420,940 || start "" "${url}"`, { windowsHide: true }, () => {});
  } else {
    exec(`xdg-open "${url}" 2>/dev/null || open "${url}" 2>/dev/null`, () => {});
  }
}

function mergeConfig(base, incoming) {
  const inc = incoming || {};
  const incChat = inc.chat || {};
  const mergedTwitch = { ...base.chat.twitch, ...(incChat.twitch || {}), ...(inc.twitch || {}) };
  let streamerName = inc.streamerName !== undefined ? inc.streamerName : base.streamerName;
  const autoTwitch = inc.autoUseTwitchChannelAsStreamer !== undefined ? Boolean(inc.autoUseTwitchChannelAsStreamer) : Boolean(base.autoUseTwitchChannelAsStreamer);
  const cleanChannel = String(mergedTwitch.channel || "").replace(/^#/, "").trim();
  if (autoTwitch && cleanChannel) streamerName = cleanChannel;

  return {
    ...base,
    ...inc,
    streamerName: String(streamerName || "Streamer").trim() || "Streamer",
    autoUseTwitchChannelAsStreamer: autoTwitch,
    overlay: {
      ...(base.overlay || {}),
      ...(inc.overlay || {})
    },
    chat: {
      twitch: mergedTwitch,
      youtube: { ...base.chat.youtube, ...(incChat.youtube || {}) },
      custom: { ...base.chat.custom, ...(incChat.custom || {}) }
    },
    ai: {
      ...base.ai,
      ...(inc.ai || {}),
      apiKeys: {
        ...(base.ai?.apiKeys || {}),
        ...((inc.ai && inc.ai.apiKeys) || {})
      }
    },
    audio: {
      ...base.audio,
      ...(inc.audio || {}),
      customFiles: { ...(base.audio?.customFiles || {}), ...((inc.audio && inc.audio.customFiles) || {}) }
    },
    game: {
      ...base.game,
      ...(inc.game || {}),
      pool: { ...base.game.pool, ...((inc.game && inc.game.pool) || {}) }
    }
  };
}

function resolveSoundFilePath(dataDir, fileName) {
  const safe = path.basename(String(fileName || ""));
  if (!safe || !safe.toLowerCase().endsWith(".mp3")) return null;
  const userSound = path.join(getSoundsDir(dataDir), safe);
  if (fs.existsSync(userSound)) return userSound;
  const pkgSound = path.join(__dirname, "..", "assets", "sounds", safe);
  if (fs.existsSync(pkgSound)) return pkgSound;
  return null;
}

async function main() {
  try {
    const files = ensureFiles(getDataDir());
    let config = mergeConfig(DEFAULT_CONFIG, loadJsonSafe(files.configPath, {}));
    let activeFileName = "questions.json";
    let questionsData = loadJsonSafe(path.join(files.dataDir, activeFileName), { categories: [] });
    let leaderboardData = loadJsonSafe(files.leaderboardPath, { players: {} });

    const port = await resolvePort(config.port || 1337);
    config.port = port;
    fs.writeFileSync(files.configPath, JSON.stringify(config, null, 2), "utf8");

    const app = express();
    const server = http.createServer(app);
    const io = new Server(server);
    app.use(express.json({ limit: "5mb" }));

    const publicDir = path.join(__dirname, "..", "public");
    const assetsDir = path.join(__dirname, "..", "assets");
    app.use(express.static(publicDir));
    app.use("/assets", express.static(assetsDir));
    app.use("/sounds", express.static(files.soundsDir));

    app.get("/api/sounds/file/:name", (req, res) => {
      const filePath = resolveSoundFilePath(files.dataDir, req.params.name);
      if (!filePath) return res.status(404).json({ ok: false });
      res.setHeader("Content-Type", "audio/mpeg");
      res.sendFile(filePath);
    });

    app.get("/studio", (_req, res) => res.sendFile(path.join(publicDir, "studio.html")));
    app.get("/overlay", (_req, res) => res.sendFile(path.join(publicDir, "overlay.html")));

    let bridgeStatus = {
      twitch: { connected: false, message: "Deaktiviert", activeName: "" },
      youtube: { connected: false, message: "Deaktiviert", activeTarget: "" },
      custom: { connected: false, message: "Deaktiviert", activeUrl: "" }
    };

    const engine = new GameEngine(config, questionsData, leaderboardData, files.leaderboardPath, ({ publicState, studioState }) => {
      io.emit("state:public", publicState);
      io.emit("state:studio", studioState);
    });

    const bridge = new ChatBridge(engine, (status) => {
      bridgeStatus = status;
      io.emit("bridge:status", bridgeStatus);
    });

    async function shutdownServer() {
      engine.clearTimer();
      await bridge.disconnectAll();
      io.close();
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500).unref();
    }

    process.on("SIGINT", shutdownServer);
    process.on("SIGTERM", shutdownServer);
    app.post("/api/shutdown", async (_req, res) => { res.json({ ok: true }); setTimeout(shutdownServer, 100); });
    app.post("/api/chat/ingest", (req, res) => res.json({ ok: true, result: engine.processChatMessage(req.body?.username, req.body?.message) }));

    app.get("/api/bootstrap", (_req, res) => {
      const availableFiles = listQuestionFiles(files.dataDir);
      if (!availableFiles.includes(activeFileName)) {
        activeFileName = availableFiles[0] || "questions.json";
      }
      questionsData = loadJsonSafe(path.join(files.dataDir, activeFileName), { categories: [] });
      engine.updateQuestionsData(questionsData);

      res.json({
        config,
        soundsDir: files.soundsDir,
        availableMp3Files: listMp3Files(files.dataDir),
        activeFileName,
        questionFiles: availableFiles,
        questionsData,
        freeModels: FREE_ONLINE_MODELS,
        bridgeStatus,
        studioState: engine.getStudioState(),
        publicState: engine.getPublicState()
      });
    });

    app.post("/api/config", async (req, res) => {
      config = mergeConfig(config, req.body);
      fs.writeFileSync(files.configPath, JSON.stringify(config, null, 2), "utf8");
      engine.updateConfig(config);
      engine.emitState();
      await bridge.connectAll(config.chat);
      res.json({ ok: true, config, availableMp3Files: listMp3Files(files.dataDir), bridgeStatus, studioState: engine.getStudioState() });
    });

    app.post("/api/questions/select-file", (req, res) => {
      const safeName = path.basename(String(req.body.fileName || "questions.json"));
      const targetPath = path.join(files.dataDir, safeName);
      if (!fs.existsSync(targetPath)) return res.status(404).json({ ok: false });
      activeFileName = safeName;
      questionsData = loadJsonSafe(targetPath, { categories: [] });
      engine.updateQuestionsData(questionsData);
      res.json({ ok: true, activeFileName, questionsData, questionFiles: listQuestionFiles(files.dataDir) });
    });

    app.post("/api/questions/save", (req, res) => {
      const { fileName, data, mergeIntoCurrent, setActive } = req.body;
      const rawName = String(fileName || activeFileName || "questions.json").trim();
      const safeName = path.basename(rawName.toLowerCase().endsWith(".json") ? rawName : `${rawName}.json`);
      const targetPath = path.join(files.dataDir, safeName);
      let finalPayload = data;
      if (mergeIntoCurrent && fs.existsSync(targetPath)) {
        const existing = loadJsonSafe(targetPath, { categories: [] });
        const catMap = new Map((existing.categories || []).map((c) => [c.id, { ...c, questions: [...(c.questions || [])] }]));
        for (const incomingCat of data.categories || []) {
          if (catMap.has(incomingCat.id)) catMap.get(incomingCat.id).questions.push(...(incomingCat.questions || []));
          else catMap.set(incomingCat.id, { ...incomingCat, questions: [...(incomingCat.questions || [])] });
        }
        finalPayload = { categories: Array.from(catMap.values()) };
      }
      fs.writeFileSync(targetPath, JSON.stringify(finalPayload, null, 2), "utf8");
      if (setActive !== false) {
        activeFileName = safeName;
        questionsData = finalPayload;
        engine.updateQuestionsData(questionsData);
      }
      res.json({ ok: true, savedFileName: safeName, activeFileName, questionsData, questionFiles: listQuestionFiles(files.dataDir) });
    });

    app.post("/api/ai/generate", async (req, res) => {
      try {
        const questions = await generateQuestions(config.ai, req.body);
        res.json({ ok: true, questions });
      } catch (err) {
        res.status(400).json({ ok: false, error: err.message });
      }
    });

    io.on("connection", (socket) => {
      socket.emit("state:public", engine.getPublicState());
      socket.emit("state:studio", engine.getStudioState());
      socket.emit("bridge:status", bridgeStatus);
      socket.on("round:start", (p) => engine.startRound(p || {}));
      socket.on("question:select", (i) => engine.selectQuestion(i));
      socket.on("question:next", () => engine.nextQuestion());
      socket.on("voting:start", () => engine.startVoting());
      socket.on("voting:close", () => engine.closeVoting(true));
      socket.on("answer:reveal", () => engine.revealAnswer());
      socket.on("podium:show", () => engine.showPodium());
      socket.on("podium:hide", () => engine.hidePodium());
      socket.on("streamer:vote", ({ username, choice, isRisk }) => engine.handleVote(username || config.streamerName, choice, isRisk));
      socket.on("streamer:pool", ({ username, amount }) => engine.handlePoolContribution(username || config.streamerName, amount));
      socket.on("test:vote", ({ username, choice, isRisk }) => engine.handleVote(username, choice, isRisk));
      socket.on("test:pool", ({ username, amount }) => engine.handlePoolContribution(username, amount));
    });

    server.listen(port, "0.0.0.0", async () => {
      console.log(`\nQuiz-Show Millionär läuft auf http://localhost:${port}/studio (Overlay: http://localhost:${port}/overlay)`);
      await bridge.connectAll(config.chat);
      if (config.openStudioWindow !== false) openStudioWindow(`http://localhost:${port}/studio`);
    });
  } catch (err) {
    console.error("\n❌ Startfehler:", err && err.stack ? err.stack : err);
  }
}

main();
