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
  const bank = {
    allgemeinwissen: [
      ["Wie viele Bundesländer hat Deutschland?", "14", "15", "16", "17", "C", "Deutschland besteht aus 16 Bundesländern."],
      ["Welches Metall ist bei Raumtemperatur flüssig?", "Aluminium", "Quecksilber", "Zink", "Kupfer", "B", "Quecksilber ist bei Raumtemperatur flüssig."],
      ["Wie viele Tage hat ein Schaltjahr?", "364", "365", "366", "367", "C", "Ein Schaltjahr hat 366 Tage."],
      ["Welche Farbe entsteht aus Gelb und Blau?", "Violett", "Orange", "Grün", "Braun", "C", "Gelb und Blau ergeben Grün."],
      ["Was misst ein Hygrometer?", "Luftdruck", "Luftfeuchtigkeit", "Windstärke", "Temperatur", "B", "Ein Hygrometer misst die Luftfeuchtigkeit."],
      ["Wie heißt die Hauptstadt von Kanada?", "Toronto", "Vancouver", "Ottawa", "Montreal", "C", "Ottawa ist die Hauptstadt Kanadas."],
      ["Welches Tier ist das größte Säugetier der Erde?", "Afrikanischer Elefant", "Blauwal", "Giraffe", "Flusspferd", "B", "Der Blauwal ist das größte Säugetier der Welt."],
      ["Wie viele Sekunden hat eine Stunde?", "1.800", "2.400", "3.600", "7.200", "C", "60 Minuten × 60 Sekunden = 3.600 Sekunden."],
      ["Aus wie vielen Spielern besteht eine Fußballmannschaft auf dem Feld?", "9", "10", "11", "12", "C", "Eine Fußballmannschaft stellt 11 Spieler (inklusive Torwart)."],
      ["Welcher Planet ist der Sonne am nächsten?", "Venus", "Merkur", "Mars", "Erde", "B", "Merkur ist der sonnennächste Planet."]
    ],
    gaming: [
      ["Wie heißt der berühmte Klempner-Charakter von Nintendo?", "Luigi", "Mario", "Wario", "Toad", "B", "Mario ist das bekannteste Maskottchen von Nintendo."],
      ["In welchem Spiel baut man Welten aus Blöcken?", "Terraria", "Minecraft", "Valheim", "Rust", "B", "Minecraft ist bekannt für seine Blockwelt."],
      ["Wie heißt die Hauptfigur aus 'The Legend of Zelda'?", "Zelda", "Link", "Ganon", "Navi", "B", "Man spielt fast immer Link, nicht Prinzessin Zelda."],
      ["Welche Farbe hat der Geist 'Blinky' aus Pac-Man?", "Rosa", "Blau", "Rot", "Orange", "C", "Blinky ist der rote Geist in Pac-Man."],
      ["Welches Studio entwickelte 'Elden Ring'?", "Bethesda", "FromSoftware", "CD Projekt Red", "Capcom", "B", "Elden Ring stammt von FromSoftware."],
      ["Wie viele Spieler treten in einem klassischen 5v5-Match an?", "6", "8", "10", "12", "C", "5 gegen 5 ergibt insgesamt 10 Spieler."],
      ["Welches Pokémon hat die Nummer 25?", "Bisasam", "Glumanda", "Pikachu", "Evoli", "C", "Pikachu trägt im Pokédex die Nummer 025."],
      ["In welchem Spiel treten 100 Spieler im Battle Royale gegeneinander an?", "Apex Legends", "Fortnite", "Valorant", "Overwatch 2", "B", "Fortnite ist für seine 100-Spieler-Matches bekannt."],
      ["Wie heißt die Währung in 'Die Sims'?", "Gold", "Simoleons", "Caps", "Rubine", "B", "In Die Sims heißt die Währung Simoleons."],
      ["Was bedeutet 'AFK' im Chat?", "Always Fighting King", "Away From Keyboard", "All Friends Known", "Auto Fire Key", "B", "AFK heißt Away From Keyboard."]
    ],
    "filme-serien": [
      ["Wie heißt der Zauberlehrling mit der Blitz-Narbe?", "Ron Weasley", "Harry Potter", "Neville Longbottom", "Draco Malfoy", "B", "Harry Potter trägt die Narbe auf der Stirn."],
      ["In welchem Film reist ein DeLorean durch die Zeit?", "Matrix", "Zurück in die Zukunft", "Blade Runner", "Interstellar", "B", "Der DeLorean ist die Zeitmaschine aus 'Zurück in die Zukunft'."],
      ["Wie heißt der gelbe Schwamm aus Bikini Bottom?", "Patrick", "SpongeBob", "Thaddäus", "Mr. Krabs", "B", "SpongeBob Schwammkopf wohnt in Bikini Bottom."],
      ["Welcher Film gewann elf Oscars und spielt auf einem berühmten Schiff?", "Gladiator", "Titanic", "Avatar", "Braveheart", "B", "Titanic gewann elf Oscars."],
      ["Wie heißt der grüne Oger aus dem gleichnamigen Animationsfilm?", "Esel", "Shrek", "Gestiefelter Kater", "Lord Farquaad", "B", "Shrek ist der grüne Oger."],
      ["In welcher Serie kämpfen Häuser um den Eisernen Thron?", "Vikings", "Game of Thrones", "The Witcher", "Peaky Blinders", "B", "Game of Thrones spielt in Westeros."],
      ["Wie heißt der kleine Müll-Roboter aus dem Pixar-Film?", "EVE", "WALL-E", "Baymax", "Astro Boy", "B", "WALL-E ist der Hauptcharakter des Films."],
      ["Wie heißt die Schule für Zauberei in 'Harry Potter'?", "Beauxbatons", "Hogwarts", "Durmstrang", "Ilvermorny", "B", "Hogwarts ist die Schule für Hexerei und Zauberei."],
      ["In welcher Zeichentrickserie lebt Familie Simpson?", "Quahog", "Springfield", "South Park", "Gravity Falls", "B", "Die Simpsons leben in Springfield."],
      ["Wie heißt das Raumschiff von Captain Kirk in 'Star Trek'?", "Millennium Falcon", "USS Enterprise", "Serenity", "Nostromo", "B", "Die USS Enterprise ist das bekannte Raumschiff."]
    ],
    musik: [
      ["Wie viele Tasten hat ein Standard-Klavier meistens?", "66", "76", "88", "100", "C", "Ein volles Standard-Klavier hat 88 Tasten."],
      ["Welches Instrument spielt man mit einem Bogen?", "Trompete", "Violine (Geige)", "Querflöte", "Pauke", "B", "Eine Violine wird typischerweise mit einem Bogen gestrichen."],
      ["Welches Blechblasinstrument hat einen Zug statt Ventilen?", "Tuba", "Posaune", "Horn", "Flügelhorn", "B", "Die Posaune besitzt einen Zug."],
      ["Was bedeutet 'Piano' (p) in Noten?", "Laut", "Leise", "Schnell", "Betont", "B", "Piano bedeutet leise."],
      ["Wie viele Viertelnoten passen in einen 4/4-Takt?", "2", "3", "4", "8", "C", "Im 4/4-Takt zählen vier Viertelnoten."],
      ["Welche Band veröffentlichte das Album 'Abbey Road'?", "The Rolling Stones", "The Beatles", "Queen", "Pink Floyd", "B", "Abbey Road erschien 1969 von den Beatles."],
      ["Was ist ein 'Chorus' in einem Song meistens?", "Das Gitarrensolo", "Der Refrain", "Das Intro", "Das Outro", "B", "Der Chorus ist der wiederkehrende Refrain."],
      ["Was bedeutet 'Crescendo'?", "Langsamer werden", "Lauter werden", "Leiser werden", "Abrupt stoppen", "B", "Crescendo heißt ansteigend lauter werden."],
      ["Was bedeutet 'BPM' bei Musik?", "Beats Per Minute", "Bass Pitch Mode", "Band Play Monitor", "Balance Pan Mix", "A", "BPM gibt die Schläge pro Minute an."],
      ["Was versteht man unter 'A cappella'?", "Gesang ohne Instrumentenbegleitung", "Schnelles Schlagzeugsolo", "Musik nur auf dem Klavier", "Live-Aufnahme im Freien", "A", "A cappella bedeutet unbegleiteter Gesang."]
    ],
    "wissenschaft-weltraum": [
      ["Wie heißt unsere Galaxie?", "Andromeda", "Milchstraße", "Sombrero-Galaxie", "Triangulum", "B", "Unser Sonnensystem liegt in der Milchstraße."],
      ["Welcher Planet ist für sein Ringsystem bekannt?", "Mars", "Saturn", "Uranus", "Venus", "B", "Saturn besitzt das markanteste Ringsystem."],
      ["Wie schnell bewegt sich Licht im Vakuum ungefähr?", "300.000 km/h", "300.000 km/s", "30.000 km/s", "1.080 km/h", "B", "Die Lichtgeschwindigkeit im Vakuum beträgt rund 300.000 km/s."],
      ["Welches chemische Element hat das Symbol 'O'?", "Gold", "Sauerstoff", "Osmium", "Oganesson", "B", "O steht für Sauerstoff."],
      ["Welcher Planet wird oft als 'Roter Planet' bezeichnet?", "Venus", "Mars", "Merkur", "Neptun", "B", "Eisenoxid verleiht dem Mars seine rötliche Farbe."],
      ["Aus welchen Elementen besteht Wasser chemisch?", "Wasserstoff und Kohlenstoff", "Wasserstoff und Sauerstoff", "Sauerstoff und Stickstoff", "Helium und Sauerstoff", "B", "Wasser hat die Formel H2O."],
      ["Wie viele Planeten hat unser Sonnensystem offiziell?", "7", "8", "9", "10", "B", "Unser Sonnensystem zählt acht Planeten."],
      ["Was ist die Einheit der elektrischen Spannung?", "Ampere", "Volt", "Ohm", "Watt", "B", "Spannung wird in Volt (V) gemessen."],
      ["Wie heißt die internationale Raumstation im Erdorbit?", "ISS", "Hubble", "Voyager", "Apollo", "A", "ISS steht für International Space Station."],
      ["Was ist die Einheit der elektrischen Leistung?", "Volt", "Watt", "Ohm", "Coulomb", "B", "Leistung wird in Watt (W) angegeben."]
    ],
    geschichte: [
      ["In welchem Jahr fiel die Berliner Mauer?", "1987", "1989", "1991", "1993", "B", "Die Berliner Mauer fiel am 9. November 1989."],
      ["Wer war der erste Mensch auf dem Mond (1969)?", "Buzz Aldrin", "Neil Armstrong", "Yuri Gagarin", "Michael Collins", "B", "Neil Armstrong betrat 1969 als Erster den Mond."],
      ["Wie hieß das bekannte antike Bauwerk in Rom?", "Pantheon", "Kolosseum", "Akropolis", "Circus Maximus", "B", "Das Kolosseum ist das bekannte Amphitheater Roms."],
      ["Wer erfand in Europa den Buchdruck mit beweglichen Lettern?", "Leonardo da Vinci", "Johannes Gutenberg", "Nikolaus Kopernikus", "Galileo Galilei", "B", "Johannes Gutenberg entwickelte den Buchdruck mit beweglichen Lettern."],
      ["Wie hieß die altägyptische Bilderschrift?", "Keilschrift", "Hieroglyphen", "Runen", "Braille", "B", "Hieroglyphen sind die Bilderschrift des alten Ägypten."],
      ["Welches Jahr markiert das Ende des Zweiten Weltkriegs in Europa?", "1943", "1945", "1947", "1949", "B", "Der Zweite Weltkrieg in Europa endete 1945."],
      ["Wie hieß die Handelsroute zwischen China und dem Mittelmeer?", "Bernsteinstraße", "Seidenstraße", "Gewürzstraße", "Salzstraße", "B", "Die Seidenstraße verband Ost und West."],
      ["Wer war der erste Bundeskanzler der Bundesrepublik Deutschland?", "Willy Brandt", "Konrad Adenauer", "Helmut Schmidt", "Ludwig Erhard", "B", "Konrad Adenauer war ab 1949 erster Bundeskanzler."],
      ["In welchem Jahr startete Sputnik 1?", "1957", "1961", "1965", "1969", "A", "Sputnik 1 startete im Oktober 1957."],
      ["Wer erreichte 1492 aus europäischer Sicht Amerika?", "Vasco da Gama", "Christoph Kolumbus", "Fernando Magellan", "Amerigo Vespucci", "B", "Christoph Kolumbus erreichte 1492 die Karibik."]
    ],
    sport: [
      ["Wie lange dauert ein reguläres Fußballspiel ohne Verlängerung?", "60 Minuten", "80 Minuten", "90 Minuten", "100 Minuten", "C", "Ein reguläres Fußballspiel dauert 90 Minuten."],
      ["Wie viele Punkte bringt ein Touchdown im American Football?", "3 Punkte", "6 Punkte", "7 Punkte", "2 Punkte", "B", "Ein Touchdown bringt 6 Punkte."],
      ["Wie viele Ringe hat das olympische Symbol?", "4", "5", "6", "7", "B", "Die fünf Ringe stehen für die Kontinente."],
      ["Wie viele Spieler stehen beim Basketball pro Team auf dem Feld?", "5", "6", "7", "11", "A", "Im Basketball spielen 5 gegen 5."],
      ["Wie lang ist eine olympische Marathonstrecke ungefähr?", "21,1 km", "42,195 km", "50 km", "100 km", "B", "Die Marathonstrecke beträgt 42,195 Kilometer."],
      ["In welchem Sport nutzt man Puck und Schläger auf dem Eis?", "Curling", "Eishockey", "Eiskunstlauf", "Shorttrack", "B", "Eishockey wird mit Puck und Schläger gespielt."],
      ["Wie viele Löcher hat eine klassische Runde Golf?", "9", "18", "24", "36", "B", "Eine Standard-Golfrunde umfasst 18 Löcher."],
      ["Wie viele Spieler bilden ein Volleyballteam auf dem Feld?", "4", "6", "8", "9", "B", "Beim Volleyball stehen 6 Spieler pro Seite auf dem Feld."],
      ["Was bedeutet 'KO' beim Boxen?", "Knockout", "Kick Off", "Keep On", "Key Out", "A", "KO steht für Knockout."],
      ["In welchem Sport nutzt man Schläger und Federball?", "Squash", "Badminton", "Hockey", "Polo", "B", "Badminton wird mit Federball gespielt."]
    ],
    geografie: [
      ["Welcher Fluss fließt durch London?", "Themse", "Seine", "Donau", "Rhein", "A", "London liegt an der Themse."],
      ["Welcher ist der längste Fluss in Deutschland?", "Elbe", "Rhein", "Main", "Weser", "B", "Der Rhein ist auf deutschem Gebiet der längste Fluss."],
      ["Auf welchem Kontinent liegt Ägypten größtenteils?", "Asien", "Afrika", "Europa", "Australien", "B", "Ägypten liegt zum größten Teil in Afrika."],
      ["Welcher Staat ist flächenmäßig der größte der Erde?", "Kanada", "Russland", "China", "USA", "B", "Russland ist flächenmäßig der größte Staat."],
      ["Wie heißt die Hauptstadt von Japan?", "Kyoto", "Tokio", "Osaka", "Sapporo", "B", "Tokio ist die Hauptstadt Japans."],
      ["Welcher Berg ist der höchste der Erde?", "K2", "Mount Everest", "Kangchendzönga", "Mont Blanc", "B", "Der Mount Everest ist der höchste Berg der Erde."],
      ["Wie heißt die Hauptstadt von Spanien?", "Barcelona", "Madrid", "Valencia", "Sevilla", "B", "Madrid ist die Hauptstadt Spaniens."],
      ["Welcher Kanal verbindet Rotes Meer und Mittelmeer?", "Panamakanal", "Sueskanal", "Nord-Ostsee-Kanal", "Kieler Kanal", "B", "Der Sueskanal verbindet Mittelmeer und Rotes Meer."],
      ["Wie heißt die Hauptstadt von Australien?", "Sydney", "Canberra", "Melbourne", "Perth", "B", "Canberra ist die Hauptstadt Australiens."],
      ["Wie nennt man die Linie bei 0° Breitengrad?", "Nullmeridian", "Äquator", "Wendekreis", "Polarkreis", "B", "Der Äquator liegt bei 0° Breite."]
    ]
  };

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

  return {
    categories: categories.map((cat) => {
      const items = bank[cat.id] || [];
      const questions = [];
      for (let i = 0; i < 30; i++) {
        const src = items[i % items.length];
        const suffix = i >= items.length ? ` (Runde ${Math.floor(i / items.length) + 1})` : "";
        questions.push(
          makeQ(
            cat.prefix,
            i + 1,
            (i % 5) + 1,
            `${src[0]}${suffix}`,
            src[1],
            src[2],
            src[3],
            src[4],
            src[5],
            src[6]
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
