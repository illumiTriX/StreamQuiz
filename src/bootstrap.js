const fs = require("fs");
const path = require("path");

function getDataDir() {
  const exeDir = process.pkg ? path.dirname(process.execPath) : process.cwd();
  const dataDir = path.join(exeDir, "quiz-data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return dataDir;
}

const DEFAULT_CONFIG = {
  port: 1337,
  openStudioWindow: true,
  twitch: {
    enabled: false,
    channel: "",
    username: "",
    oauthToken: ""
  },
  ai: {
    mode: "free-cloud",
    freeModelId: "gemini-2.5-flash-free",
    apiKey: "",
    localUrl: "http://localhost:11434/v1/chat/completions",
    localModel: "llama3.2"
  },
  audio: {
    sfxVolume: 0.7,
    musicVolume: 0.25,
    sfxMuted: false,
    musicMuted: false
  },
  game: {
    questionCount: 10,
    timerSeconds: 30,
    allowRiskMode: true,
    riskMultiplier: 1.75,
    streakBonusPerStep: 0.15,
    maxStreakMultiplier: 2.5,
    basePointsByDifficulty: {
      1: 100,
      2: 200,
      3: 350,
      4: 500,
      5: 750
    },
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

const SPIELREGELN_TEXT = `====================================================================
                  WER WIRD MILLIONÄR? (PUNKTE-EDITION)
                     OFFIZIELLE SPIELREGELN
====================================================================

1. SPIELPRINZIP
- Gespielt wird in Runden (standardmäßig 10 Fragen pro Runde) direkt
  über den Twitch-Chat.
- Jede Frage hat 4 Antwortmöglichkeiten (A, B, C, D). Genau eine
  Antwort ist richtig.
- Alle Zuschauer spielen gleichzeitig. Falsche Antworten führen
  nicht zum Ausscheiden, kosten aber Punkte bzw. unterbrechen die
  Serie (Streak).

2. CHAT-BEFEHLE
- !a / !b / !c / !d   -> Normale Antwort abgeben.
- !risk a / !risk b ... -> Risiko-Antwort: Bei richtiger Antwort gibt
  es erhöhte Punkte, bei falscher Antwort gehen Punkte verloren und
  die Streak wird auf 0 gesetzt.
- !pool <Betrag>        -> Eigene Punkte in den gemeinsamen
  Joker-Pool einzahlen (z. B. !pool 200).
- Pro Frage zählt immer die letzte gültige Antwort vor Ablauf des
  Timers.

3. PUNKTE, STREAKS & RISIKO
- Höhere Fragenstufen bringen mehr Grundpunkte.
- Jede richtige Antwort in Folge erhöht deinen Streak-Multiplikator
  (bis zum Maximal-Multiplikator). Eine falsche Antwort setzt den
  Streak zurück.

4. GEMEINSAMER JOKER-POOL & RISIKO-BONUS
- Statt Einzel-Jokern füllen alle Zuschauer gemeinsam einen
  öffentlichen Joker-Pool (z. B. für 50:50 – zwei falsche Antworten
  fallen für alle sichtbar weg – oder für Zeit-Verlängerung).
- Pro Frage und Spieler gilt ein Maximalbeitrag (standardmäßig max.
  25 % des Zielwerts), damit viele gemeinsam anpacken.
- Wird der Pool rechtzeitig voll, wird der Joker sofort im Overlay
  aktiviert. Wird er bis Timer-Ende nicht voll, werden alle
  eingezahlten Punkte automatisch zurückerstattet.
- RISIKO-BONUS FÜR EINZAHLER: Wird der Joker ausgelöst UND du
  liegst bei der Frage richtig, erhältst du deinen eingezahlten
  Einsatz zurück PLUS einen Bonus-Aufschlag (standardmäßig +40 %
  auf deinen Einsatz) zusätzlich zu den normalen Fragenpunkten! Bei falscher
  Antwort ist dein eingezahlter Einsatz verloren.

5. WERTUNG, TIE-BREAKER & PLATZ 1–10 PODIUM
- Am Ende einer Runde werden die Plätze 1 bis 10 im Overlay
  präsentiert.
- Bei Punktgleichheit entscheiden nacheinander:
  1. Höchste erreichte Streak innerhalb der Runde
  2. Schnellere durchschnittliche Antwortzeit bei richtigen Tipps
  3. Alphabetischer Spielername als letzter Fallback
- Zusätzlich werden Punkte und Siege in leaderboard.json gespeichert.
====================================================================
`;

function makeQ(catPrefix, idx, difficulty, question, A, B, C, D, correct, explanation) {
  return {
    id: `${catPrefix}_${String(idx).padStart(2, "0")}`,
    difficulty,
    question,
    answers: { A, B, C, D },
    correct,
    explanation
  };
}

function buildStarterQuestions() {
  const allg = [
    makeQ("allg", 1, 1, "Welcher Planet steht der Sonne am nächsten?", "Venus", "Merkur", "Mars", "Erde", "B", "Merkur umläuft die Sonne auf der innersten Bahn."),
    makeQ("allg", 2, 1, "Wie viele Bundesländer hat Deutschland?", "14", "15", "16", "17", "C", "Deutschland besteht aus 16 Ländern."),
    makeQ("allg", 3, 1, "Was ist das chemische Symbol für Wasser?", "O2", "CO2", "H2O", "NaCl", "C", "Ein Wassermolekül besteht aus zwei Wasserstoff- und einem Sauerstoffatom."),
    makeQ("allg", 4, 1, "Welche Farbe entsteht aus Blau und Gelb?", "Violett", "Grün", "Orange", "Braun", "B", "Blau und Gelb ergeben gemischt Grün."),
    makeQ("allg", 5, 1, "Wie viele Tage hat ein Schaltjahr?", "364", "365", "366", "367", "C", "Im Schaltjahr kommt der 29. Februar hinzu (366 Tage)."),
    makeQ("allg", 6, 1, "Welches Tier ist das schnellste Landtier der Welt?", "Gepard", "Löwe", "Windhund", "Antilope", "A", "Geparden erreichen kurzzeitig über 100 km/h."),
    makeQ("allg", 7, 2, "Wie heißt die Hauptstadt von Kanada?", "Toronto", "Vancouver", "Ottawa", "Montreal", "C", "Ottawa ist die Bundeshauptstadt Kanadas."),
    makeQ("allg", 8, 2, "In welchem Jahr fiel die Berliner Mauer?", "1987", "1989", "1990", "1991", "B", "Der Mauerfall ereignete sich am 9. November 1989."),
    makeQ("allg", 9, 2, "Welcher Ozean ist der größte der Erde?", "Atlantik", "Indischer Ozean", "Pazifik", "Arktischer Ozean", "C", "Der Pazifische Ozean bedeckt rund ein Drittel der Erdoberfläche."),
    makeQ("allg", 10, 2, "Wie viele Saiten hat eine klassische Gitarre?", "4", "5", "6", "8", "C", "Eine Standard-Konzertgitarre hat sechs Saiten."),
    makeQ("allg", 11, 2, "Welches Metall ist bei Raumtemperatur flüssig?", "Zink", "Quecksilber", "Aluminium", "Kupfer", "B", "Quecksilber schmilzt bereits bei rund -38,8 °C."),
    makeQ("allg", 12, 2, "Aus wie vielen Spielern besteht eine Fußballmannschaft auf dem Feld?", "9", "10", "11", "12", "C", "Jedes Team stellt elf Spieler inklusive Torwart."),
    makeQ("allg", 13, 3, "Welcher Fluss fließt durch Budapest?", "Elbe", "Rhein", "Donau", "Moldau", "C", "Die Donau trennt Buda und Pest."),
    makeQ("allg", 14, 3, "Wer malte die 'Mona Lisa'?", "Michelangelo", "Leonardo da Vinci", "Raphael", "Donatello", "B", "Leonardo da Vinci schuf das Gemälde im frühen 16. Jahrhundert."),
    makeQ("allg", 15, 3, "Wie viele Zähne hat ein erwachsener Mensch normalerweise?", "28", "30", "32", "34", "C", "Mit Weisheitszähnen sind es 32 Zähne."),
    makeQ("allg", 16, 3, "Welches Land hat die meisten Einwohner?", "USA", "Indien", "Indonesien", "Brasilien", "B", "Indien hat China bei der Bevölkerungszahl überholt."),
    makeQ("allg", 17, 3, "Was misst man mit einer Richter-Skala?", "Windstärke", "Erdbebenstärke", "Luftdruck", "Lautstärke", "B", "Sie dient zur Angabe der Stärke von Erdbeben."),
    makeQ("allg", 18, 3, "In welcher Einheit wird der elektrische Widerstand angegeben?", "Volt", "Ampere", "Ohm", "Watt", "C", "Der elektrische Widerstand wird in Ohm gemessen."),
    makeQ("allg", 19, 4, "Welches ist das kleinste Land der Welt nach Fläche?", "Monaco", "Vatikanstadt", "San Marino", "Liechtenstein", "B", "Vatikanstadt umfasst nur rund 0,49 Quadratkilometer."),
    makeQ("allg", 20, 4, "Wie heißt der höchste Berg Afrikas?", "Mount Kenya", "Kilimandscharo", "Atlasgebirge", "Drakensberge", "B", "Der Kilimandscharo in Tansania ist rund 5.895 m hoch."),
    makeQ("allg", 21, 4, "Welches Gas macht den größten Teil der Erdatmosphäre aus?", "Sauerstoff", "Stickstoff", "Argon", "Kohlenstoffdioxid", "B", "Rund 78 % der Luft bestehen aus Stickstoff."),
    makeQ("allg", 22, 4, "Wer schrieb 'Faust'?", "Friedrich Schiller", "Johann Wolfgang von Goethe", "Heinrich Heine", "Thomas Mann", "B", "Goethe arbeitete jahrzehntelang an seinem Drama 'Faust'."),
    makeQ("allg", 23, 4, "Wie viele Planeten hat unser Sonnensystem offiziell?", "7", "8", "9", "10", "B", "Seit 2006 gelten acht Planeten als offiziell."),
    makeQ("allg", 24, 4, "Welche Währung gilt in Japan?", "Won", "Yuan", "Yen", "Ringgit", "C", "Die japanische Währung heißt Yen."),
    makeQ("allg", 25, 5, "Welches Element hat das chemische Symbol 'Au'?", "Silber", "Gold", "Argon", "Aluminium", "B", "'Au' steht für das lateinische Wort 'Aurum' (Gold)."),
    makeQ("allg", 26, 5, "In welchem Jahr landete der erste Mensch auf dem Mond?", "1965", "1969", "1971", "1973", "B", "Apollo 11 landete am 20. Juli 1969 auf dem Mond."),
    makeQ("allg", 27, 5, "Welche Meerenge trennt Europa von Afrika an der engsten Stelle?", "Bosporus", "Straße von Gibraltar", "Straße von Hormus", "Beringstraße", "B", "Die Straße von Gibraltar ist an der engsten Stelle etwa 14 km breit."),
    makeQ("allg", 28, 5, "Wie viele Knochen hat der erwachsene menschliche Körper ungefähr?", "106", "156", "206", "256", "C", "Ein erwachsener Mensch besitzt rund 206 Knochen."),
    makeQ("allg", 29, 5, "Welches ist die längste Eisenbahnstrecke der Welt ohne Umsteigen?", "Transsibirische Eisenbahn", "Orient-Express", "Glacier Express", "Shinkansen-Linie", "A", "Die Transsibirische Eisenbahn führt von Moskau bis Wladiwostok."),
    makeQ("allg", 30, 5, "Welcher Komponist schrieb die 'Mondscheinsonate'?", "Wolfgang Amadeus Mozart", "Ludwig van Beethoven", "Johann Sebastian Bach", "Frédéric Chopin", "B", "Beethoven komponierte die Klaviersonate Nr. 14 um 1801.")
  ];

  const gaming = [
    makeQ("gaming", 1, 1, "Wie heißt der Protagonist der 'The Legend of Zelda'-Reihe meist?", "Zelda", "Link", "Ganon", "Navi", "B", "Link ist der Held, Prinzessin Zelda gibt der Reihe den Namen."),
    makeQ("gaming", 2, 1, "Welches Spiel brachte den Battle-Royale-Hype mit Bau-Mechanik groß raus?", "PUBG", "Fortnite", "Apex Legends", "Valorant", "B", "Fortnite Battle Royale machte das Bauen im Kampf berühmt."),
    makeQ("gaming", 3, 1, "In welchem Spiel baut man Welten aus Blöcken und überlebt nachts gegen Creeper?", "Terraria", "Minecraft", "Roblox", "Valheim", "B", "Creeper sind ein ikonisches Monster aus Minecraft."),
    makeQ("gaming", 4, 1, "Welche Firma entwickelte die PlayStation?", "Sega", "Microsoft", "Sony", "Nintendo", "C", "Sony veröffentlichte die erste PlayStation 1994."),
    makeQ("gaming", 5, 1, "Wie heißt der blaue Igel von Sega?", "Knuckles", "Tails", "Sonic", "Shadow", "C", "Sonic the Hedgehog ist das Maskottchen von Sega."),
    makeQ("gaming", 6, 1, "Welche Farbe hat das Geist-Maskottchen in 'Pac-Man' oft?", "Blau", "Rot", "Gelb", "Grün", "B", "Blinky, der rote Geist, verfolgt Pac-Man oft direkt."),
    makeQ("gaming", 7, 2, "Wie heißt das fiktive Königreich in 'The Witcher 3' unter anderem?", "Hyrule", "Temerien", "Tamriel", "Lordaeron", "B", "Temerien gehört zu den Nördlichen Königreichen im Witcher-Universum."),
    makeQ("gaming", 8, 2, "Welches Spiel stammt von Valve und ist berühmt für den 'Cake is a lie'-Spruch?", "Half-Life 2", "Portal", "Team Fortress 2", "Left 4 Dead", "B", "Der Spruch stammt aus dem Puzzle-Spiel Portal (2007)."),
    makeQ("gaming", 9, 2, "Wie heißt die Stadt in 'Cyberpunk 2077'?", "Liberty City", "Night City", "Vice City", "Los Santos", "B", "Cyberpunk 2077 spielt in Night City."),
    makeQ("gaming", 10, 2, "Welches Pokémon hat die Nummer 001 im nationalen Pokédex?", "Glumanda", "Bisasam", "Schiggy", "Pikachu", "B", "Bisasam ist die Nummer 001."),
    makeQ("gaming", 11, 2, "In welchem Spiel kämpfen Teams aus 5 Spielern mit Agenten und Fähigkeiten?", "Overwatch", "Valorant", "Counter-Strike", "Rocket League", "B", "Valorant ist ein 5v5-Taktik-Shooter von Riot Games."),
    makeQ("gaming", 12, 2, "Wie heißt das Pferd von Geralt in 'The Witcher'?", "Agro", "Plötze", "Epona", "Torrent", "B", "Im Deutschen heißt Geralts Pferd Plötze (im Englischen Roach)."),
    makeQ("gaming", 13, 3, "Welches Studio entwickelte 'Elden Ring'?", "CD Projekt Red", "FromSoftware", "Bethesda", "Square Enix", "B", "FromSoftware entwickelte Elden Ring."),
    makeQ("gaming", 14, 3, "Wie heißt der Hauptcharakter in 'God of War' (2018)?", "Atreus", "Kratos", "Baldur", "Mimir", "B", "Kratos ist der Spartaner und Vater von Atreus."),
    makeQ("gaming", 15, 3, "In welchem Jahr erschien 'Counter-Strike: Global Offensive'?", "2010", "2012", "2014", "2016", "B", "CS:GO erschien im August 2012."),
    makeQ("gaming", 16, 3, "Wie heißt die Welt in 'World of Warcraft'?", "Azeroth", "Eorzea", "Tyria", "Faerûn", "A", "World of Warcraft spielt überwiegend auf dem Planeten Azeroth."),
    makeQ("gaming", 17, 3, "Welches Item lässt Mario in 'Super Mario Kart' kurz unbesiegbar werden?", "Grüner Panzer", "Superstern", "Bananenschale", "Pilz", "B", "Der Superstern macht kurzzeitig unbesiegbar und erhöht das Tempo."),
    makeQ("gaming", 18, 3, "Wie heißt die Hauptfigur in 'Hollow Knight'?", "Hornet", "Der Ritter", "Quirrel", "Zote", "B", "Man steuert den namenlosen Ritter ('The Knight')."),
    makeQ("gaming", 19, 4, "Welches Spiel war das erste, in dem 'Lara Croft' auftauchte?", "Tomb Raider (1996)", "Uncharted", "Syphon Filter", "Resident Evil", "A", "Lara Croft debütierte 1996 in Tomb Raider."),
    makeQ("gaming", 20, 4, "Wie heißt das Reittier aus 'Elden Ring'?", "Torrent", "Shadowfax", "Caliburn", "Argo", "A", "Torrent ist das Geisterross in Elden Ring."),
    makeQ("gaming", 21, 4, "Welche Konsole nutzte erstmals Bewegungssteuerung mit der 'Wiimote'?", "GameCube", "Nintendo Wii", "Wii U", "Switch", "B", "Die Nintendo Wii erschien 2006 mit der Wii-Fernbedienung."),
    makeQ("gaming", 22, 4, "Wie heißt der Antagonist in 'Portal'?", "Wheatley", "GLaDOS", "Atlas", "P-Body", "B", "GLaDOS leitet die Testkammern in Portal."),
    makeQ("gaming", 23, 4, "Welches Genre beschreibt 'Stardew Valley' am besten?", "Rennspiel", "Farming- & Lebenssimulation", "Rundenstrategie", "Fighting Game", "B", "Stardew Valley ist eine beliebte Farm- und Lebenssimulation."),
    makeQ("gaming", 24, 4, "Wie heißt die Hauptstadt von 'Skyrim'?", "Rifton", "Einsiedlerstadt", "Weißlauf", "Markarth", "B", "Einsiedlerstadt (Solitude) ist die Hauptstadt von Himmelsrand."),
    makeQ("gaming", 25, 5, "Welches Spiel erschien 1998 für N64 und gilt als Meilenstein für 3D-Adventures?", "Ocarina of Time", "Banjo-Kazooie", "GoldenEye 007", "Super Smash Bros.", "A", "The Legend of Zelda: Ocarina of Time erschien 1998."),
    makeQ("gaming", 26, 5, "Wie heißt der Entwickler hinter 'Hades'?", "Supergiant Games", "Team Cherry", "Devolver Digital", "Playdead", "A", "Supergiant Games entwickelte Hades."),
    makeQ("gaming", 27, 5, "In welchem Spiel gibt es den 'Konami Code' (Hoch, Hoch, Runter, Runter...)?", "Contra", "Tetris", "Pong", "Doom", "A", "Berühmt wurde er vor allem durch die NES-Version von Contra."),
    makeQ("gaming", 28, 5, "Wie heißt das Raumschiff-Universum in 'Mass Effect' mit der 'Normandy'?", "Allianz-Systeme", "Zitadelle-Rat", "System-Allianz", "Kriegsherren-Bund", "C", "Die Normandy gehört zur System-Allianz."),
    makeQ("gaming", 29, 5, "Welches Spiel führte den Begriff 'Metroidvania' mitgeprägt hat?", "Castlevania: Symphony of the Night", "Mega Man X", "Chrono Trigger", "Diablo II", "A", "Symphony of the Night (1997) prägte das Genre stark mit."),
    makeQ("gaming", 30, 5, "Wie heißt die Spiel-Engine von Epic Games, die in vielen modernen Titeln steckt?", "Unity", "Unreal Engine", "Godot", "Frostbite", "B", "Epic Games entwickelt die Unreal Engine.")
  ];

  const filme = [
    makeQ("filme", 1, 1, "Wie heißt der Zauberschüler mit der Narbe auf der Stirn?", "Ron Weasley", "Harry Potter", "Draco Malfoy", "Neville Longbottom", "B", "Harry Potter ist die Hauptfigur der Buch- und Filmreihe."),
    makeQ("filme", 2, 1, "Welcher Film handelt von einem Clownfisch namens Marlin, der seinen Sohn sucht?", "Große Haie – Kleine Fische", "Findet Nemo", "Die Unglaublichen", "Ratatouille", "B", "In 'Findet Nemo' sucht Marlin nach Nemo."),
    makeQ("filme", 3, 1, "Wie heißt das Spielzeug-Cowboy-Duo in 'Toy Story'?", "Woody und Buzz", "Rex und Hamm", "Slinky und Bo", "Andy und Sid", "A", "Sheriff Woody und Buzz Lightyear sind das berühmte Duo."),
    makeQ("filme", 4, 1, "In welcher Stadt spielt die Serie 'Stranger Things'?", "Hawkins", "Riverdale", "Derry", "Sunnydale", "A", "Stranger Things spielt in der fiktiven Kleinstadt Hawkins."),
    makeQ("filme", 5, 1, "Welcher Superheld trägt einen roten Umhang und ein Schild mit Stern?", "Iron Man", "Captain America", "Thor", "Doctor Strange", "B", "Captain America trägt das ikonische Schild mit Stern."),
    makeQ("filme", 6, 1, "Wie heißt der gelbe Charakter aus 'Die Simpsons' mit blauen Haaren?", "Bart", "Marge", "Lisa", "Maggie", "B", "Marge Simpson hat ihre charakteristischen blauen Haare."),
    makeQ("filme", 7, 2, "Wer führte Regie bei 'Inception' und 'Interstellar'?", "Steven Spielberg", "Christopher Nolan", "Denis Villeneuve", "Quentin Tarantino", "B", "Christopher Nolan inszenierte beide Filme."),
    makeQ("filme", 8, 2, "Wie heißt der Ring in 'Der Herr der Ringe' meist?", "Der Machtring", "Der Eine Ring", "Der Schattenring", "Der Ring des Schicksals", "B", "Er wird meist 'Der Eine Ring' genannt."),
    makeQ("filme", 9, 2, "In welchem Film nimmt Neo eine rote und eine blaue Pille?", "Minority Report", "The Matrix", "Blade Runner", "Equilibrium", "B", "Die berühmte Szene stammt aus 'The Matrix' (1999)."),
    makeQ("filme", 10, 2, "Wie heißt die Ratte in 'Ratatouille'?", "Remy", "Linguini", "Emile", "Anton", "A", "Die kochbegeisterte Ratte heißt Remy."),
    makeQ("filme", 11, 2, "Welche Serie spielt in Westeros und dreht sich um den Eisernen Thron?", "The Witcher", "Game of Thrones", "Vikings", "Shōgun", "B", "Game of Thrones spielt in Westeros."),
    makeQ("filme", 12, 2, "Wie heißt der grüne Oger aus dem gleichnamigen Animationsfilm?", "Fiona", "Shrek", "Esel", "Lord Farquaad", "B", "Der Oger heißt Shrek."),
    makeQ("filme", 13, 3, "Welcher Film gewann den Oscar als Bester Film 2020?", "1917", "Parasite", "Joker", "Once Upon a Time in Hollywood", "B", "'Parasite' von Bong Joon-ho schrieb Oscar-Geschichte."),
    makeQ("filme", 14, 3, "Wie heißt das Raumschiff von Han Solo in 'Star Wars'?", "X-Wing", "Millennium Falke", "Sternzerstörer", "TIE-Jäger", "B", "Han Solo fliegt den Millennium Falken."),
    makeQ("filme", 15, 3, "In welcher Serie geht es um einen Chemielehrer, der zu 'Heisenberg' wird?", "Better Call Saul", "Breaking Bad", "Ozark", "Narcos", "B", "Walter White nimmt in 'Breaking Bad' den Namen Heisenberg an."),
    makeQ("filme", 16, 3, "Welches Studio produzierte 'Chihiros Reise ins Zauberland'?", "Pixar", "Studio Ghibli", "DreamWorks", "Laika", "B", "Studio Ghibli und Hayao Miyazaki schufen den Film."),
    makeQ("filme", 17, 3, "Wie heißt der Kopfsteinpflaster-Markt für Zauberer in Harry Potter?", "Winkelgasse", "Hogsmeade", "Godric's Hollow", "Ligusterweg", "A", "Die Winkelgasse (Diagon Alley) ist das Einkaufsviertel."),
    makeQ("filme", 18, 3, "Welcher Schauspieler spielt in 'Pirates of the Caribbean' Captain Jack Sparrow?", "Orlando Bloom", "Johnny Depp", "Geoffrey Rush", "Brad Pitt", "B", "Johnny Depp verkörpert Captain Jack Sparrow."),
    makeQ("filme", 19, 4, "In welchem Jahr kam der erste 'Jurassic Park'-Film ins Kino?", "1991", "1993", "1995", "1997", "B", "Steven Spielbergs 'Jurassic Park' startete 1993."),
    makeQ("filme", 20, 4, "Wie heißt der fiktive afrikanische Staat in 'Black Panther'?", "Zamunda", "Wakanda", "Genosha", "Sokovia", "B", "Black Panther stammt aus Wakanda."),
    makeQ("filme", 21, 4, "Welcher Film zeigt eine Zeitschleife am Murmeltiertag?", "Edge of Tomorrow", "Und täglich grüßt das Murmeltier", "Palm Springs", "Source Code", "B", "'Und täglich grüßt das Murmeltier' (1993) ist der Klassiker."),
    makeQ("filme", 22, 4, "Wie heißt der Roboter-Protagonist in 'WALL·E'?", "EVE", "WALL·E", "R2-D2", "Baymax", "B", "Der Müll-Roboter heißt WALL·E."),
    makeQ("filme", 23, 4, "In welcher Serie reisen Charaktere über eine Zeitmaschine aus einem gelben Schulbus / Telefonzelle?", "Doctor Who", "Dark", "Sliders", "Westworld", "A", "Der Doctor reist mit der TARDIS durch Raum und Zeit."),
    makeQ("filme", 24, 4, "Welcher Film handelt von einer Gruppe Dieben in einem Traum-Architektur-Setup?", "Tenet", "Inception", "Prestige", "Memento", "B", "In 'Inception' dringen Extraktoren in Träume ein."),
    makeQ("filme", 25, 5, "Wer komponierte die Musik zu 'Der weiße Hai' und 'Star Wars'?", "Hans Zimmer", "John Williams", "Howard Shore", "Ennio Morricone", "B", "John Williams schuf beide legendären Soundtracks."),
    makeQ("filme", 26, 5, "Wie heißt der fiktive Ort in 'Der Pate' (1972), in dem Michael Corleone untertaucht?", "Sizilien", "Neapel", "Florenz", "Venedig", "A", "Michael Corleone geht nach Sizilien."),
    makeQ("filme", 27, 5, "Welcher Regisseur drehte 'Pulp Fiction'?", "Martin Scorsese", "Quentin Tarantino", "David Fincher", "Coen-Brüder", "B", "Quentin Tarantino schrieb und inszenierte 'Pulp Fiction'."),
    makeQ("filme", 28, 5, "Wie heißt das Hotel in Stanley Kubricks Horrorfilm 'Shining'?", "Overlook Hotel", "Bates Motel", "Grand Budapest Hotel", "Continental", "A", "Die Familie Torrance überwintert im Overlook Hotel."),
    makeQ("filme", 29, 5, "In welchem Film taucht der Begriff 'Rosebud' als letztes Wort auf?", "Citizen Kane", "Casablanca", "Vertigo", "Psycho", "A", "'Rosebud' ist berühmt aus Orson Welles' 'Citizen Kane' (1941)."),
    makeQ("filme", 30, 5, "Welcher Film gewann als erster Animationsfilm einen Oscar als Bester Animationsfilm?", "Toy Story", "Beauty and the Beast", "Chihiros Reise ins Zauberland", "Shrek", "D", "'Shrek' gewann 2002 den ersten Oscar in dieser Kategorie.")
  ];

  const wissen = [
    makeQ("wissen", 1, 1, "Welches Himmelskörper-Paar verursacht vor allem Ebbe und Flut auf der Erde?", "Mars und Erde", "Mond und Sonne", "Jupiter und Mond", "Venus und Sonne", "B", "Vor allem die Gravitation von Mond und Sonne erzeugt die Gezeiten."),
    makeQ("wissen", 2, 1, "Was ist die Einheit der elektrischen Spannung?", "Ampere", "Volt", "Ohm", "Tesla", "B", "Elektrische Spannung wird in Volt (V) gemessen."),
    makeQ("wissen", 3, 1, "Welches Organ pumpt Blut durch den menschlichen Körper?", "Lunge", "Leber", "Herz", "Niere", "C", "Das Herz pumpt das Blut durch den Kreislauf."),
    makeQ("wissen", 4, 1, "Wie nennt man Wasser in festem Zustand?", "Dampf", "Eis", "Kondensat", "Plasma", "B", "Unter 0 °C (bei Normaldruck) gefriert Wasser zu Eis."),
    makeQ("wissen", 5, 1, "Welcher Himmelskörper ist unser natürlicher Trabant?", "Phobos", "Der Mond", "Europa", "Titan", "B", "Der Mond ist der einzige natürliche Satellit der Erde."),
    makeQ("wissen", 6, 1, "Was braucht eine Pflanze neben Wasser und Mineralien für die Fotosynthese?", "Licht", "Salz", "Stickstoffgas", "Helium", "A", "Lichtenergie wird für die Fotosynthese genutzt."),
    makeQ("wissen", 7, 2, "Wie viele Planeten unseres Sonnensystems besitzen Ringe?", "Nur Saturn", "Alle Gas-/Eisriesen", "Keiner außer Uranus", "Nur Jupiter", "B", "Jupiter, Saturn, Uranus und Neptun besitzen Ringsysteme."),
    makeQ("wissen", 8, 2, "Was bedeutet 'HTTP' im Web?", "HyperText Transfer Protocol", "High Transfer Text Program", "Host Transfer Tool Protocol", "Hyperlink Terminal Protocol", "A", "HTTP steht für HyperText Transfer Protocol."),
    makeQ("wissen", 9, 2, "Welches Vitamin bildet die Haut mithilfe von Sonnenlicht?", "Vitamin A", "Vitamin B12", "Vitamin D", "Vitamin K", "C", "UV-B-Strahlung regt die Bildung von Vitamin D an."),
    makeQ("wissen", 10, 2, "Welche Zahl entspricht dem binären Wert '1010'?", "8", "10", "12", "14", "B", "8 + 0 + 2 + 0 = 10 im Dezimalsystem."),
    makeQ("wissen", 11, 2, "Welches ist das leichteste chemische Element?", "Helium", "Wasserstoff", "Lithium", "Kohlenstoff", "B", "Wasserstoff (H) hat die Ordnungszahl 1."),
    makeQ("wissen", 12, 2, "Wie nennt man Tiere, die sowohl Pflanzen als auch Fleisch fressen?", "Herbivoren", "Karnivoren", "Omnivoren", "Detritivoren", "C", "Omnivoren sind Allesfresser."),
    makeQ("wissen", 13, 3, "Wie schnell bewegt sich Licht im Vakuum ungefähr?", "300.000 km/s", "30.000 km/s", "1.080 km/h", "150.000 km/s", "A", "Die Lichtgeschwindigkeit im Vakuum beträgt rund 300.000 km/s."),
    makeQ("wissen", 14, 3, "Welches Teilchen besitzt eine negative elektrische Ladung?", "Proton", "Neutron", "Elektron", "Positron", "C", "Elektronen tragen eine negative Elementarladung."),
    makeQ("wissen", 15, 3, "Was untersucht die Seismologie?", "Vulkanausbrüche und Erdbeben", "Meeresströmungen", "Wolkenbildung", "Sternentstehung", "A", "Die Seismologie erforscht Erdbeben und seismische Wellen."),
    makeQ("wissen", 16, 3, "Welches Metall ist Hauptbestandteil von Bronze?", "Eisen und Kohlenstoff", "Kupfer und Zinn", "Aluminium und Magnesium", "Zink und Nickel", "B", "Bronze ist eine Legierung aus Kupfer und Zinn."),
    makeQ("wissen", 17, 3, "Wie nennt man den Übergang von fest direkt zu gasförmig?", "Kondensation", "Sublimation", "Erstarrung", "Verdunstung", "B", "Sublimation bezeichnet den direkten Übergang von fest zu gasförmig."),
    makeQ("wissen", 18, 3, "Welche Einheit misst die Frequenz?", "Joule", "Hertz", "Pascal", "Newton", "B", "Frequenzen werden in Hertz (Hz) angegeben."),
    makeQ("wissen", 19, 4, "Welcher Astronom formulierte die drei Gesetze der Planetenbewegung?", "Galileo Galilei", "Johannes Kepler", "Tycho Brahe", "Nikolaus Kopernikus", "B", "Johannes Kepler veröffentlichte die keplerschen Gesetze."),
    makeQ("wissen", 20, 4, "Welche Blutgruppe gilt im Notfall oft als universeller Erythrozyten-Spender?", "AB+", "0-", "A+", "B-", "B", "Erythrozyten der Blutgruppe 0 negativ werden breit vertragen."),
    makeQ("wissen", 21, 4, "Was ist die Hauptenergiequelle der Sonne?", "Kernspaltung", "Kernfusion", "Verbrennung von Kohle", "Gezeitenkraft", "B", "In der Sonne verschmilzt Wasserstoff durch Kernfusion zu Helium."),
    makeQ("wissen", 22, 4, "Welches Organ produziert Insulin?", "Leber", "Bauchspeicheldrüse", "Milz", "Magen", "B", "Insulin wird in den Betazellen der Bauchspeicheldrüse gebildet."),
    makeQ("wissen", 23, 4, "Wie heißt das Maß für den Säure- oder Basengrad einer Lösung?", "pH-Wert", "Mohs-Härte", "Lux-Wert", "Kelvin-Wert", "A", "Der pH-Wert gibt an, wie sauer oder basisch eine Lösung ist."),
    makeQ("wissen", 24, 4, "Welches Edelgas wird oft in Leuchtreklamen genutzt?", "Neon", "Chlor", "Fluor", "Iod", "A", "Neon leuchtet in Entladungsröhren charakteristisch rot-orange."),
    makeQ("wissen", 25, 5, "Wer entdeckte das Penicillin im Jahr 1928?", "Louis Pasteur", "Alexander Fleming", "Robert Koch", "Edward Jenner", "B", "Alexander Fleming entdeckte 1928 die antibakterielle Wirkung von Penicillin."),
    makeQ("wissen", 26, 5, "Wie heißt die Grenze um ein Schwarzes Loch, hinter der nichts mehr entkommen kann?", "Photonensphäre", "Ereignishorizont", "Singulärpunkt", "Akkretionsscheibe", "B", "Der Ereignishorizont markiert die Grenze ohne Rückkehr."),
    makeQ("wissen", 27, 5, "Welches Phänomen beschreibt die Frequenzverschiebung bei bewegten Wellenquellen?", "Comptoneffekt", "Dopplereffekt", "Photoeffekt", "Tunneleffekt", "B", "Der Dopplereffekt tritt bei Relativbewegung von Quelle und Beobachter auf."),
    makeQ("wissen", 28, 5, "Aus welcher Säure besteht Magensäure hauptsächlich?", "Schwefelsäure", "Salzsäure", "Salpetersäure", "Essigsäure", "B", "Magensäure besteht im Wesentlichen aus Salzsäure (HCl)."),
    makeQ("wissen", 29, 5, "Welches ist das häufigste Element im beobachtbaren Universum?", "Helium", "Wasserstoff", "Sauerstoff", "Eisen", "B", "Wasserstoff macht rund drei Viertel der sichtbaren baryonischen Masse aus."),
    makeQ("wissen", 30, 5, "Welche Maßeinheit beschreibt die magnetische Flussdichte?", "Henry", "Tesla", "Weber", "Siemens", "B", "Die magnetische Flussdichte wird in Tesla (T) gemessen.")
  ];

  return {
    categories: [
      { id: "allgemeinwissen", name: "Allgemeinwissen", questions: allg },
      { id: "gaming", name: "Gaming", questions: gaming },
      { id: "filme-serien", name: "Filme & Serien", questions: filme },
      { id: "wissenschaft-technik", name: "Wissenschaft & Technik", questions: wissen }
    ]
  };
}

function ensureFiles(dataDir) {
  const configPath = path.join(dataDir, "config.json");
  const questionsPath = path.join(dataDir, "questions.json");
  const leaderboardPath = path.join(dataDir, "leaderboard.json");
  const rulesPath = path.join(dataDir, "SPIELREGELN.txt");

  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
  }
  if (!fs.existsSync(questionsPath)) {
    fs.writeFileSync(questionsPath, JSON.stringify(buildStarterQuestions(), null, 2), "utf8");
  }
  if (!fs.existsSync(leaderboardPath)) {
    fs.writeFileSync(leaderboardPath, JSON.stringify({ players: {} }, null, 2), "utf8");
  }
  if (!fs.existsSync(rulesPath)) {
    fs.writeFileSync(rulesPath, SPIELREGELN_TEXT, "utf8");
  }

  return {
    dataDir,
    configPath,
    questionsPath,
    leaderboardPath,
    rulesPath
  };
}

function loadJsonSafe(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function listQuestionFiles(dataDir) {
  const files = fs.readdirSync(dataDir).filter(
    (f) => f.endsWith(".json") && f !== "config.json" && f !== "leaderboard.json"
  );
  if (!files.includes("questions.json")) {
    files.unshift("questions.json");
  }
  return files;
}

module.exports = {
  getDataDir,
  ensureFiles,
  loadJsonSafe,
  listQuestionFiles,
  DEFAULT_CONFIG,
  buildStarterQuestions
};
