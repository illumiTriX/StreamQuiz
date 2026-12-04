const net = require("net");
const { execSync } = require("child_process");
const readline = require("readline");

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, "0.0.0.0");
  });
}

function findOccupyingProcess(port) {
  if (process.platform !== "win32") {
    return { pid: null, name: "Unbekannter Prozess" };
  }
  try {
    const out = execSync(`netstat -ano -p TCP`, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
    const lines = out.split(/\r?\n/);
    let pid = null;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("TCP")) continue;
      const parts = trimmed.split(/\s+/);
      const localAddr = parts[1] || "";
      const state = parts[3] || "";
      const candidatePid = parts[4] || "";
      if ((localAddr.endsWith(`:${port}`) || localAddr === `0.0.0.0:${port}` || localAddr === `[::]:${port}`) && state === "LISTENING") {
        pid = candidatePid;
        break;
      }
    }
    if (!pid) return { pid: null, name: "Unbekannter Prozess" };

    const taskOut = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"]
    }).trim();
    const firstLine = taskOut.split(/\r?\n/)[0] || "";
    const match = firstLine.match(/^"([^"]+)"/);
    const name = match ? match[1] : `PID ${pid}`;
    return { pid, name };
  } catch {
    return { pid: null, name: "Unbekannter Prozess" };
  }
}

async function findNextFreePort(startPort) {
  let candidate = Number(startPort) + 1;
  while (candidate < 65535) {
    if (await isPortFree(candidate)) return candidate;
    candidate++;
  }
  return 3000;
}

function askQuestion(rl, query) {
  return new Promise((resolve) => rl.question(query, resolve));
}

async function resolvePort(preferredPort = 1337) {
  let currentPort = Number(preferredPort) || 1337;

  while (true) {
    const free = await isPortFree(currentPort);
    if (free) return currentPort;

    const proc = findOccupyingProcess(currentPort);
    const suggestedPort = await findNextFreePort(currentPort);

    console.log("\n==========================================================");
    console.log(`⚠️  Port ${currentPort} ist bereits belegt!`);
    console.log(`    Anwendung: ${proc.name}${proc.pid ? ` (PID: ${proc.pid})` : ""}`);
    console.log("==========================================================");
    console.log("  [1] Blockierende Anwendung beenden und Port nutzen");
    console.log(`  [2] Unter anderem Port starten (Vorschlag: ${suggestedPort})`);
    console.log("  [3] Programm beenden");

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await askQuestion(rl, "\nAuswahl [1/2/3]: ")).trim();
    rl.close();

    if (answer === "1") {
      if (!proc.pid) {
        console.log("❌ Konnte keine PID ermitteln. Bitte wähle Option [2] oder beende die App manuell.");
        continue;
      }
      try {
        execSync(`taskkill /PID ${proc.pid} /F`, { stdio: "pipe" });
        console.log(`✅ Prozess ${proc.name} (PID ${proc.pid}) wurde beendet.`);
        await new Promise((r) => setTimeout(r, 400));
      } catch (err) {
        console.log(`❌ Konnte Prozess nicht beenden (ggf. als Administrator starten): ${err.message}`);
      }
    } else if (answer === "2") {
      const rl2 = readline.createInterface({ input: process.stdin, output: process.stdout });
      const custom = (await askQuestion(rl2, `Neuer Port [${suggestedPort}]: `)).trim();
      rl2.close();
      const parsed = Number(custom || suggestedPort);
      if (Number.isInteger(parsed) && parsed >= 1024 && parsed <= 65535) {
        currentPort = parsed;
      } else {
        console.log("❌ Ungültiger Port (erlaubt: 1024–65535).");
      }
    } else if (answer === "3") {
      console.log("👋 Programm wird beendet.");
      process.exit(0);
    } else {
      console.log("❌ Ungültige Eingabe.");
    }
  }
}

module.exports = { resolvePort, isPortFree };
