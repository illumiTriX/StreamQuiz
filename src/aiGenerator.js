const FREE_ONLINE_MODELS = [
  {
    id: "gemini-3.5-flash-lite",
    provider: "google",
    label: "Google Gemini 3.5 Flash-Lite (Free Tier)",
    model: "gemini-3.5-flash-lite",
    keyInfoName: "Google AI Studio API Key",
    keyInfoUrl: "https://aistudio.google.com/apikey",
    keyHint: "Kostenlos im Google AI Studio unter 'Get API key' erstellen."
  },
  {
    id: "gemini-2.5-flash-lite",
    provider: "google",
    label: "Google Gemini 2.5 Flash-Lite (Free Tier)",
    model: "gemini-2.5-flash-lite",
    keyInfoName: "Google AI Studio API Key",
    keyInfoUrl: "https://aistudio.google.com/apikey",
    keyHint: "Gleicher kostenloser Google AI Studio Key."
  },
  {
    id: "groq-llama-3.3-70b-free",
    provider: "openai-compat",
    label: "Groq Llama 3.3 70B Versatile (Free Tier)",
    model: "llama-3.3-70b-versatile",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keyInfoName: "Groq Console API Key",
    keyInfoUrl: "https://console.groq.com/keys",
    keyHint: "Kostenlosen Account auf console.groq.com anlegen und API Key generieren."
  },
  {
    id: "groq-llama-3.1-8b-free",
    provider: "openai-compat",
    label: "Groq Llama 3.1 8B Instant (Free Tier)",
    model: "llama-3.1-8b-instant",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keyInfoName: "Groq Console API Key",
    keyInfoUrl: "https://console.groq.com/keys",
    keyHint: "Sehr schnelles Free-Modell auf Groq."
  },
  {
    id: "openrouter-auto-free",
    provider: "openai-compat",
    label: "OpenRouter Free Router (openrouter/free)",
    model: "openrouter/free",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    keyInfoName: "OpenRouter API Key",
    keyInfoUrl: "https://openrouter.ai/keys",
    keyHint: "Wählt automatisch ein verfügbares Free-Modell auf OpenRouter."
  },
  {
    id: "openrouter-llama-3.3-70b-free",
    provider: "openai-compat",
    label: "OpenRouter Llama 3.3 70B Instruct (:free)",
    model: "meta-llama/llama-3.3-70b-instruct:free",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    keyInfoName: "OpenRouter API Key",
    keyInfoUrl: "https://openrouter.ai/keys",
    keyHint: "Auf openrouter.ai registrieren und API Key erstellen."
  }
];

function buildPrompt({ topic, categoryName, difficulty, count }) {
  return `Erstelle genau ${count} Multiple-Choice-Quizfragen im Stil von "Wer wird Millionär?" auf Deutsch.
Kategorie: ${categoryName}
Thema: ${topic}
Schwierigkeitsstufe (1=leicht, 5=schwer): ${difficulty}

WICHTIG:
- Jede Frage MUSS genau 4 plausible, thematisch passende Antwortmöglichkeiten (A, B, C und D) haben: 1 richtige Antwort und GENAU 3 glaubwürdige, eindeutige falsche Antworten.
- "correct" muss exakt einem der Schlüssel "A", "B", "C" oder "D" entsprechen.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Array (ohne Markdown-Codeblöcke):
[
  {
    "difficulty": ${difficulty},
    "question": "Klare Frage?",
    "answers": { "A": "Option A", "B": "Option B", "C": "Option C", "D": "Option D" },
    "correct": "B",
    "explanation": "Kurze Begründung."
  }
]`;
}

function normalizeAnswers(rawAnswers) {
  const letters = ["A", "B", "C", "D"];
  const ans = {};
  for (const l of letters) ans[l] = String(rawAnswers?.[l] ?? rawAnswers?.[l.toLowerCase()] ?? "").trim();
  const fallbackPool = ["Alternative Option 1", "Alternative Option 2", "Alternative Option 3", "Alternative Option 4"];
  let fbIdx = 0;
  for (const l of letters) {
    if (!ans[l]) ans[l] = fallbackPool[fbIdx++] || `Option ${l}`;
  }
  return ans;
}

function extractJsonArray(text) {
  const cleaned = text.replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1) throw new Error("KI-Antwort enthielt kein gültiges JSON-Array.");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  return parsed
    .map((q, i) => {
      const correct = ["A", "B", "C", "D"].includes(String(q.correct || "").toUpperCase()) ? String(q.correct).toUpperCase() : "A";
      return {
        id: `ai_${Date.now()}_${i + 1}`,
        difficulty: Math.min(5, Math.max(1, Number(q.difficulty) || 2)),
        question: String(q.question || "").trim(),
        answers: normalizeAnswers(q.answers),
        correct,
        explanation: String(q.explanation || "").trim()
      };
    })
    .filter((q) => q.question && q.answers.A && q.answers.B && q.answers.C && q.answers.D);
}

async function generateQuestions(aiConfig, params) {
  const prompt = buildPrompt(params);
  if (aiConfig.mode === "local") {
    const res = await fetch(aiConfig.localUrl || "http://localhost:11434/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: aiConfig.localModel || "llama3.2", temperature: 0.7, messages: [{ role: "user", content: prompt }] })
    });
    if (!res.ok) throw new Error(`Lokales LLM Fehler: HTTP ${res.status}`);
    const data = await res.json();
    return extractJsonArray(data.choices?.[0]?.message?.content || "");
  }

  const preset = FREE_ONLINE_MODELS.find((m) => m.id === aiConfig.freeModelId) || FREE_ONLINE_MODELS[0];
  const savedForModel = (aiConfig.apiKeys && typeof aiConfig.apiKeys === "object" && aiConfig.apiKeys[preset.id]) || "";
  const resolvedApiKey = String(savedForModel || aiConfig.apiKey || "").trim();
  if (!resolvedApiKey) {
    throw new Error(`Bitte zuerst den separaten API-Key für "${preset.label}" (${preset.keyInfoName}) im Studio eintragen.`);
  }

  if (preset.provider === "google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${preset.model}:generateContent?key=${encodeURIComponent(resolvedApiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7 } })
    });
    if (!res.ok) throw new Error(`Gemini API Fehler (${res.status}): ${(await res.text()).slice(0, 220)}`);
    const data = await res.json();
    return extractJsonArray(data.candidates?.[0]?.content?.parts?.[0]?.text || "");
  }

  const res = await fetch(preset.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${resolvedApiKey}` },
    body: JSON.stringify({ model: preset.model, temperature: 0.7, messages: [{ role: "user", content: prompt }] })
  });
  if (!res.ok) throw new Error(`${preset.label} Fehler (${res.status}): ${(await res.text()).slice(0, 220)}`);
  const data = await res.json();
  return extractJsonArray(data.choices?.[0]?.message?.content || "");
}

module.exports = { FREE_ONLINE_MODELS, generateQuestions };
