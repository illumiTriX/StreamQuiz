const fs = require("fs");
const path = require("path");
const http = require("http");
const { exec } = require("child_process");
const express = require("express");
const { Server } = require("socket.io");

const { resolvePort } = require("./portManager");
const { getDataDir, ensureFiles, loadJsonSafe, listQuestionFiles } = require("./bootstrap");
const { FREE_ONLINE_MODELS, generateQuestions } = require("./aiGenerator");
const GameEngine = require("./gameEngine");
const TwitchBot = require("./twitchBot");

function openStudioWindow(url) {
  if (process.platform === "win32") {
    const cmd = `start "" msedge --app="${url}" --window-size=1280,860 || start "" chrome --app="${url}" --window-size=1280,860 || start "" "${url}"`;
    exec(cmd, { windowsHide: true }, () => {});
  } else {
    exec(`xdg-open "${url}" 2>/dev/null || open "${url}" 2>/dev/null`, () => {});
  }
}

async function main() {
  const files = ensureFiles(getDataDir());
  let config = loadJsonSafe(files.configPath, {});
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
  app.use(express.static(publicDir));

  app.get("/studio", (_req, res) => {
    res.sendFile(path.join(publicDir, "studio.html"));
  });

  app.get("/overlay", (_req, res) => {
    res.sendFile(path.join(publicDir, "overlay.html"));
  });

  let botStatus = { connected: false, message: "Nicht verbunden" };

  const engine = new GameEngine(config, questionsData, leaderboardData, files.leaderboardPath, ({ publicState, studioState }) => {
    io.emit("state:public", publicState);
    io.emit("state:studio", studioState);
  });

  const bot = new TwitchBot(engine, (status) => {
    botStatus = status;
    io.emit("bot:status", botStatus);
  });

  app.get("/api/bootstrap", (_req, res) => {
    res.json({
      config,
      activeFileName,
      questionFiles: listQuestionFiles(files.dataDir),
      questionsData,
      freeModels: FREE_ONLINE_MODELS,
      botStatus,
      studioState: engine.getStudioState()
    });
  });

  app.post("/api/config", async (req, res) => {
    config = {
      ...config,
      ...req.body,
      twitch: { ...config.twitch, ...(req.body.twitch || {}) },
      ai: { ...config.ai, ...(req.body.ai || {}) },
      game: {
        ...config.game,
        ...(req.body.game || {}),
        pool: { ...config.game.pool, ...((req.body.game && req.body.game.pool) || {}) }
      }
    };
    fs.writeFileSync(files.configPath, JSON.stringify(config, null, 2), "utf8");
    engine.updateConfig(config);
    await bot.connect(config.twitch);
    res.json({ ok: true, config, botStatus });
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
    socket.emit("state:public", engine.getPublicState());
    socket.emit("state:studio", engine.getStudioState());
    socket.emit("bot:status", botStatus);

    socket.on("round:start", (payload) => engine.startRound(payload || {}));
    socket.on("question:select", (idx) => engine.selectQuestion(idx));
    socket.on("question:next", () => engine.nextQuestion());
    socket.on("voting:start", () => engine.startVoting());
    socket.on("voting:close", () => engine.closeVoting(true));
    socket.on("answer:reveal", () => engine.revealAnswer());
    socket.on("podium:show", () => engine.showPodium());

    socket.on("test:vote", ({ username, choice, isRisk }) => engine.handleVote(username, choice, isRisk));
    socket.on("test:pool", ({ username, amount }) => engine.handlePoolContribution(username, amount));
  });

  server.listen(port, "0.0.0.0", async () => {
    const studioUrl = `http://localhost:${port}/studio`;
    const overlayUrl = `http://localhost:${port}/overlay`;
    console.log("\n==========================================================");
    console.log("🎉 Twitch Millionär Quiz läuft!");
    console.log(`   Datenordner: ${files.dataDir}`);
    console.log(`   Studio:      ${studioUrl}`);
    console.log(`   OBS-Overlay: ${overlayUrl}`);
    console.log("==========================================================\n");

    await bot.connect(config.twitch);

    if (config.openStudioWindow !== false) {
      openStudioWindow(studioUrl);
    }
  });
}

main();
