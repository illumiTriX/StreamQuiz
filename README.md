# Twitch Millionär Quiz (Punkte-Edition)

Interaktives „Wer wird Millionär?“-Quizspiel für Twitch-Streams (optimiert für 20–30 aktive Chat-Teilnehmer).

## Schnellstart (Lokal mit Node.js)
1. `npm install`
2. `npm start`
3. Beim ersten Start wird automatisch der Ordner `quiz-data/` angelegt (`questions.json` mit 4 Kategorien à 30 Fragen, `config.json`, `leaderboard.json` und `SPIELREGELN.txt`).
4. Das Studio öffnet sich automatisch in einem eigenen App-Fenster (`http://localhost:1337/studio`).
5. In OBS eine Browser-Source (`1920x1080`) mit `http://localhost:1337/overlay` einbinden.

## Windows `.exe` über GitHub Actions bauen
1. Projekt in ein GitHub-Repository hochladen.
2. Unter **Actions -> Build Windows EXE -> Run workflow** klicken (oder einen Tag wie `v1.0.0` pushen).
3. Die fertige `MillionaireQuiz.exe` aus den Artifacts bzw. Releases herunterladen.
