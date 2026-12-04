# Quiz-Show Millionär – Stream-Edition

## Starten (Entwicklung / lokal)
```bash
npm install
npm start
```
Studio: `http://localhost:1337/studio`  
OBS Overlay: `http://127.0.0.1:1337/overlay`

## Enthalten
- **Einzeln einstellbare Ablauf-Timer**: Voting-Dauer, %-Anzeige nach Voting, Delay vor Auflösung, Auto-Auflösung und Auto-Next Delay.
- **Standard-Fragenpaket**: 8 Kategorien mit je 30 Fragen (240 Fragen insgesamt). Falls bereits eine alte `quiz-data/questions.json` existiert, diese vor dem Start sichern/löschen, damit sie neu erstellt wird.
- **Ziel-Kategorie**: Bestehende Kategorie auswählen oder neue Kategorie direkt eintippen und speichern.
- **OBS-Hintergrund / Chroma Key**: Umschaltbar zwischen `Transparent`, `Chroma Key Grün (#00FF00)`, `Chroma Key Blau (#0000FF)` und `Dunkel`.
- **GitHub Actions EXE-Build**: `.github/workflows/build-exe.yml` erzeugt ein Multi-Size-Icon aus `assets/quiz-icon.png` und bettet es mit `rcedit` ein.
