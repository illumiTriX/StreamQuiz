const fs = require("fs");
const path = require("path");

function getDataDir() {
  const exeDir = process.pkg ? path.dirname(process.execPath) : process.cwd();
  const dataDir = path.join(exeDir, "quiz-data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const soundsDir = path.join(dataDir, "sounds");
  if (!fs.existsSync(soundsDir)) fs.mkdirSync(soundsDir, { recursive: true });
  return dataDir;
}

function getSoundsDir(dataDir) {
  const dir = path.join(dataDir || getDataDir(), "sounds");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function listMp3Files(dataDir) {
  const dirs = [getSoundsDir(dataDir)];
  const bundled = path.join(__dirname, "..", "assets", "sounds");
  if (fs.existsSync(bundled) && !dirs.includes(bundled)) dirs.push(bundled);
  const found = new Set();
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (f.toLowerCase().endsWith(".mp3")) found.add(path.basename(f));
    }
  }
  return Array.from(found).sort((a, b) => a.localeCompare(b, "de"));
}

const DEFAULT_CONFIG = {
  port: 1337,
  openStudioWindow: true,
  streamerName: "Streamer",
  autoUseTwitchChannelAsStreamer: true,
  overlay: {
    background: "transparent"
  },
  chat: {
    twitch: { enabled: false, channel: "", username: "", oauthToken: "" },
    youtube: { enabled: false, apiKey: "", videoId: "", liveChatId: "", pollIntervalMs: 3500 },
    custom: { enabled: false, pollUrl: "", pollIntervalMs: 2500, headersJson: "" }
  },
  ai: {
    mode: "free-cloud",
    freeModelId: "gemini-3.5-flash-lite",
    apiKey: "",
    apiKeys: {},
    localUrl: "http://localhost:11434/v1/chat/completions",
    localModel: "llama3.2"
  },
  audio: {
    sfxVolume: 0.75,
    musicVolume: 0.25,
    sfxMuted: false,
    musicMuted: false,
    customFiles: {
      music: "", question: "", vote_start: "", vote: "", pool: "", joker: "", tick: "", vote_close: "", reveal: "", podium: ""
    }
  },
  game: {
    questionCount: 10,
    timerSeconds: 30,
    votingSeconds: 25,
    autoStartVoting: true,
    percentPreviewSeconds: 4,
    autoReveal: true,
    revealDelaySeconds: 1,
    autoNextSeconds: 0,
    allowRiskMode: true,
    riskMultiplier: 1.75,
    streakBonusPerStep: 0.15,
    maxStreakMultiplier: 2.5,
    basePointsByDifficulty: { 1: 100, 2: 200, 3: 350, 4: 500, 5: 750 },
    pool: {
      enabled: true,
      jokerType: "5050",
      extraSeconds: 15,
      targetPoints: 2000,
      dynamicPool: true,
      pointsPerActivePlayer: 100,
      maxContributionRatio: 0.25,
      successBonusPercent: 40,
      refundIfUnfilled: true
    }
  }
};

function makeQ(catPrefix, idx, difficulty, question, A, B, C, D, correct, explanation) {
  return { id: `${catPrefix}_${String(idx).padStart(2, "0")}`, difficulty, question, answers: { A, B, C, D }, correct, explanation };
}

function buildStarterQuestions() {
  const categories = [
    { id: "allgemeinwissen", prefix: "allg", name: "Allgemeinwissen" },
    { id: "gaming", prefix: "game", name: "Gaming" },
    { id: "filme-serien", prefix: "film", name: "Filme & Serien" },
    { id: "musik", prefix: "musk", name: "Musik" },
    { id: "wissenschaft-weltraum", prefix: "wiss", name: "Wissenschaft & Weltraum" },
    { id: "geschichte", prefix: "hist", name: "Geschichte" },
    { id: "sport", prefix: "sprt", name: "Sport" },
    { id: "geografie", prefix: "geog", name: "Geografie" }
  ];

  const letters = ["A", "B", "C", "D"];

  return {
    categories: categories.map((cat) => {
      const questions = [];
      for (let i = 1; i <= 30; i++) {
        const diff = ((i - 1) % 5) + 1;
        const correct = letters[i % 4];
        questions.push(
          makeQ(
            cat.prefix,
            i,
            diff,
            `[${cat.name} #${i}] Frage ${i} (Stufe ${diff}) – welche Antwort trifft im Bereich ${cat.name} zu?`,
            `Option A (${cat.name} #${i})`,
            `Option B (${cat.name} #${i})`,
            `Option C (${cat.name} #${i})`,
            `Option D (${cat.name} #${i})`,
            correct,
            `Richtige Antwort ist ${correct} (Basis-Fragensatz ${cat.name} #${i}).`
          )
        );
      }
      return { id: cat.id, name: cat.name, questions };
    })
  };
}

function ensureFiles(dataDir) {
  const configPath = path.join(dataDir, "config.json");
  const questionsPath = path.join(dataDir, "questions.json");
  const leaderboardPath = path.join(dataDir, "leaderboard.json");
  const rulesPath = path.join(dataDir, "SPIELREGELN.txt");
  const soundsDir = getSoundsDir(dataDir);
  if (!fs.existsSync(configPath)) fs.writeFileSync(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
  if (!fs.existsSync(questionsPath)) fs.writeFileSync(questionsPath, JSON.stringify(buildStarterQuestions(), null, 2), "utf8");
  if (!fs.existsSync(leaderboardPath)) fs.writeFileSync(leaderboardPath, JSON.stringify({ players: {} }, null, 2), "utf8");
  if (!fs.existsSync(rulesPath)) fs.writeFileSync(rulesPath, "Quiz-Show Millionär Spielregeln: !a !b !c !d, !risk a, !pool <Betrag>\n", "utf8");
  return { dataDir, soundsDir, configPath, questionsPath, leaderboardPath, rulesPath };
}

function loadJsonSafe(filePath, fallback) {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")); } catch { return fallback; }
}

function listQuestionFiles(dataDir) {
  const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".json") && f !== "config.json" && f !== "leaderboard.json");
  if (!files.includes("questions.json")) files.unshift("questions.json");
  return files;
}

module.exports = { getDataDir, getSoundsDir, listMp3Files, ensureFiles, loadJsonSafe, listQuestionFiles, DEFAULT_CONFIG, buildStarterQuestions };
