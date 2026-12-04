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
  return {
    categories: [
      {
        id: "allgemeinwissen",
        name: "Allgemeinwissen",
        questions: [
          makeQ("allg", 1, 1, "Welcher Planet steht der Sonne am nächsten?", "Venus", "Merkur", "Mars", "Erde", "B", "Merkur umläuft die Sonne auf der innersten Bahn."),
          makeQ("allg", 2, 1, "Wie viele Bundesländer hat Deutschland?", "14", "15", "16", "17", "C", "Deutschland besteht aus 16 Ländern."),
          makeQ("allg", 3, 2, "In welchem Jahr fiel die Berliner Mauer?", "1987", "1989", "1990", "1991", "B", "Der Mauerfall war am 9. November 1989."),
          makeQ("allg", 4, 3, "Welcher Fluss fließt durch Budapest?", "Elbe", "Rhein", "Donau", "Moldau", "C", "Die Donau fließt durch Budapest.")
        ]
      },
      {
        id: "gaming",
        name: "Gaming",
        questions: [
          makeQ("gaming", 1, 1, "Wie heißt der Protagonist der 'The Legend of Zelda'-Reihe meist?", "Zelda", "Link", "Ganon", "Navi", "B", "Link ist der Held der Reihe."),
          makeQ("gaming", 2, 2, "Wie heißt die Stadt in 'Cyberpunk 2077'?", "Liberty City", "Night City", "Vice City", "Los Santos", "B", "Cyberpunk 2077 spielt in Night City.")
        ]
      }
    ]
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
