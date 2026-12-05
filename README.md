# Quiz-Show Millionär – Stream-Edition

## Starten (Entwicklung / lokal)
```bash
npm install
npm start
```
Studio: `http://localhost:1337/studio`  
OBS Overlay: `http://127.0.0.1:1337/overlay`

## Enthalten
- **Twitch-Zugang im Studio**: Kanal, optionaler Username und OAuth-Token (`oauth:...`) direkt konfigurierbar.
- **Automatisches Voting**: `autoStartVoting` startet den Voting-Countdown automatisch bei Runden- und Fragenstart (zusätzlich zu allen Einzel-Timern).
- **OBS-Diagnose & Polling-Fallback**: `public/overlay.html` zeigt bei Verbindungsproblemen eine klare Statusmeldung und gleicht den Spielstand über `/api/bootstrap` ab.
- **GitHub Actions EXE-Build**: `.github/workflows/build-exe.yml` nutzt `[System.BitConverter]` und `MemoryStream` ohne `[System.BinaryWriter]`.
