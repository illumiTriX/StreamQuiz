# Quiz-Show Millionär (Direkt ausführbare EXE & GitHub Workflow)

## Direkt ausführbare Windows-EXE aus GitHub Actions
1. Dieses Repository auf GitHub hochladen (`git init`, `git add .`, `git commit`, `git push`).
2. In GitHub unter **Actions** den Workflow **Build Direct Windows EXE** starten (oder ein Tag wie `v1.0.9` pushen).
3. Aus dem Workflow-Artefakt oder GitHub Release `MillionaireQuiz.exe` herunterladen und direkt per Doppelklick starten (kein Node.js oder `npm install` nötig).

## Lokaler Start mit Node.js
```cmd
npm install
npm start
```
