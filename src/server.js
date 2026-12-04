const fs = require("fs");
const path = require("path");
const http = require("http");
const { exec } = require("child_process");
const express = require("express");
const { Server } = require("socket.io");

const { resolvePort } = require("./portManager");
const { getDataDir, ensureFiles, loadJsonSafe, listQuestionFiles, DEFAULT_CONFIG } = require("./bootstrap");
const { FREE_ONLINE_MODELS, generateQuestions } = require("./aiGenerator");
const GameEngine = require("./gameEngine");
const ChatBridge = require("./chatBridge");

function openStudioWindow(url) {
  if (process.platform === "win32") {
    const cmd = `start "" msedge --app="${url}" --window-size=1420,940 || start "" chrome --app="${url}" --window-size=1420,940 || start "" "${url}"`;
    exec(cmd, { windowsHide: true }, () => {});
  } else {
    exec(`xdg-open "${url}" 2>/dev/null || open "${url}" 2>/dev/null`, () => {});
  }
}

function mergeConfig(base, incoming) {
  const inc = incoming || {};
  const incChat = inc.chat || {};
  const legacyTwitch = inc.twitch || {};
  return {
    ...base,
    ...inc,
    streamerName: inc.streamerName !== undefined ? inc.streamerName : base.streamerName,
    chat: {
      twitch: {
        ...base.chat.twitch,
        ...(incChat.twitch || {}),
        ...legacyTwitch
      },
      youtube: {
        ...base.chat.youtube,
        ...(incChat.youtube || {})
      },
      custom: {
        ...base.chat.custom,
        ...(incChat.custom || {})
      }
    },
    ai: { ...base.ai, ...(inc.ai || {}) },
    audio: { ...base.audio, ...(inc.audio || {}) },
    game: {
      ...base.game,
      ...(inc.game || {}),
      pool: { ...base.game.pool, ...((inc.game && inc.game.pool) || {}) }
    }
  };
}

async function main() {
  const files = ensureFiles(getDataDir());
  const rawCfg = loadJsonSafe(files.configPath, {});
  let config = mergeConfig(DEFAULT_CONFIG, rawCfg);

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

  app.get("/studio", (_req, res) => {
    res.sendFile(path.join(publicDir, "studio.html"));
  });

  app.get("/overlay", (_req, res) => {
    res.sendFile(path.join(publicDir, "overlay.html"));
  });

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

  let shuttingDown = false;
  let idleExitTimer = null;

  async function shutdownServer(reason = "Beendet") {
    if (shuttingDown) return;
    shuttingDown = true;
    if (idleExitTimer) clearTimeout(idleExitTimer);
    console.log(`\n🛑 Server fährt herunter (${reason})...`);
    engine.clearTimer();
    await bridge.disconnectAll();
    io.close();
    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 600).unref();
  }

  function scheduleIdleExitIfNoClients() {
    if (shuttingDown) return;
    if (idleExitTimer) clearTimeout(idleExitTimer);
    const connectedCount = io.engine ? io.engine.clientsCount : 0;
    if (connectedCount === 0) {
      idleExitTimer = setTimeout(() => {
        const currentCount = io.engine ? io.engine.clientsCount : 0;
        if (currentCount === 0) {
          shutdownServer("Alle Studio-/Overlay-Fenster geschlossen");
        }
      }, 3000);
    }
  }

  process.on("SIGINT", () => shutdownServer("SIGINT"));
  process.on("SIGTERM", () => shutdownServer("SIGTERM"));
  process.on("SIGHUP", () => shutdownServer("SIGHUP"));

  app.post("/api/shutdown", async (_req, res) => {
    res.json({ ok: true });
    setTimeout(() => shutdownServer("Manuell aus Studio beendet"), 100);
  });

  app.post("/api/chat/ingest", (req, res) => {
    const { username, message } = req.body || {};
    const result = engine.processChatMessage(username || "CustomUser", message || "");
    res.json({ ok: true, result });
  });

  app.get("/api/bootstrap", (_req, res) => {
    res.json({
      config,
      activeFileName,
      questionFiles: listQuestionFiles(files.dataDir),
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
    res.json({ ok: true, config, bridgeStatus });
  });

  app.post("/api/questions/select-file", (req, res) => {
    const safeName = path.basename(String(req.body.fileName || "questions.json"));
    const targetPath = path.join(files.dataDir, safeName);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ ok: false, error: "Datei nicht gefunden." });
    }
    activeFileName = safeName;
    questionsData = loadJsonSafe(targetPath, { categories: [] });
    engine.updateQuestionsData(questionsData);
    res.json({ ok: true, activeFileName, questionsData, questionFiles: listQuestionFiles(files.dataDir) });
  });

  app.post("/api/questions/save", (req, res) => {
    const { fileName, data, mergeIntoCurrent } = req.body;
    const rawName = String(fileName || activeFileName || "questions.json").trim();
    const withExt = rawName.toLowerCase().endsWith(".json") ? rawName : `${rawName}.json`;
    const safeName = path.basename(withExt);
    const targetPath = path.join(files.dataDir, safeName);

    let finalPayload = data;
    if (mergeIntoCurrent && fs.existsSync(targetPath)) {
      const existing = loadJsonSafe(targetPath, { categories: [] });
      const catMap = new Map((existing.categories || []).map((c) => [c.id, { ...c, questions: [...(c.questions || [])] }]));
      for (const incomingCat of data.categories || []) {
        if (catMap.has(incomingCat.id)) {
          const targetCat = catMap.get(incomingCat.id);
          targetCat.questions.push(...(incomingCat.questions || []));
        } else {
          catMap.set(incomingCat.id, { ...incomingCat, questions: [...(incomingCat.questions || [])] });
        }
      }
      finalPayload = { categories: Array.from(catMap.values()) };
    }

    fs.writeFileSync(targetPath, JSON.stringify(finalPayload, null, 2), "utf8");
    activeFileName = safeName;
    questionsData = finalPayload;
    engine.updateQuestionsData(questionsData);
    res.json({ ok: true, activeFileName, questionsData, questionFiles: listQuestionFiles(files.dataDir) });
  });

  app.post("/api/ai/generate", async (req, res) => {
    try {
      const generated = await generateQuestions(config.ai, req.body);
      res.json({ ok: true, questions: generated });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  io.on("connection", (socket) => {
    if (idleExitTimer) {
      clearTimeout(idleExitTimer);
      idleExitTimer = null;
    }

    socket.emit("state:public", engine.getPublicState());
    socket.emit("state:studio", engine.getStudioState());
    socket.emit("bridge:status", bridgeStatus);

    socket.on("round:start", (payload) => engine.startRound(payload || {}));
    socket.on("question:select", (idx) => engine.selectQuestion(idx));
    socket.on("question:next", () => engine.nextQuestion());
    socket.on("voting:start", () => engine.startVoting());
    socket.on("voting:close", () => engine.closeVoting(true));
    socket.on("answer:reveal", () => engine.revealAnswer());
    socket.on("podium:show", () => engine.showPodium());

    socket.on("streamer:vote", ({ username, choice, isRisk }) => {
      const name = (String(username || "").trim() || config.streamerName || "Streamer");
      engine.handleVote(name, choice, isRisk);
    });

    socket.on("streamer:pool", ({ username, amount }) => {
      const name = (String(username || "").trim() || config.streamerName || "Streamer");
      engine.handlePoolContribution(name, amount);
    });

    socket.on("test:vote", ({ username, choice, isRisk }) => engine.handleVote(username, choice, isRisk));
    socket.on("test:pool", ({ username, amount }) => engine.handlePoolContribution(username, amount));

    socket.on("disconnect", () => {
      scheduleIdleExitIfNoClients();
    });
  });

  server.listen(port, "0.0.0.0", async () => {
    const studioUrl = `http://localhost:${port}/studio`;
    const overlayUrl = `http://localhost:${port}/overlay`;
    console.log("\n==========================================================");
    console.log("🎉 Quiz-Show Millionär läuft!");
    console.log(`   Datenordner: ${files.dataDir}`);
    console.log(`   Studio:      ${studioUrl}`);
    console.log(`   OBS-Overlay: ${overlayUrl}`);
    console.log("==========================================================\n");

    await bridge.connectAll(config.chat);

    if (config.openStudioWindow !== false) {
      openStudioWindow(studioUrl);
    }

    setTimeout(() => {
      const connectedCount = io.engine ? io.engine.clientsCount : 0;
      if (connectedCount === 0) {
        shutdownServer("Kein aktives Browser-Fenster erkannt");
      }
    }, 25000).unref();
  });
}

main();
