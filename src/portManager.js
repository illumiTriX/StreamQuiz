const net = require("net");
const { execSync } = require("child_process");
const readline = require("readline");

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => tester.close(() => resolve(true)));
    tester.listen(port, "0.0.0.0");
  });
}

function findOccupyingProcess(port) {
  if (process.platform !== "win32") return { pid: null, name: "Unbekannter Prozess" };
  try {
    const out = execSync("netstat -ano -p TCP", { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("TCP")) continue;
      const parts = trimmed.split(/\s+/);
      const localAddr = parts[1] || "";
      const state = parts[3] || "";
      const pid = parts[4] || "";
      if ((localAddr.endsWith(`:${port}`) || localAddr === `0.0.0.0:${port}`) && state === "LISTENING") {
        const taskOut = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim();
        const match = (taskOut.split(/\r?\n/)[0] || "").match(/^"([^"]+)"/);
        return { pid, name: match ? match[1] : `PID ${pid}` };
      }
    }
  } catch {}
  return { pid: null, name: "Unbekannter Prozess" };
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
    if (await isPortFree(currentPort)) return currentPort;
    const proc = findOccupyingProcess(currentPort);
    const suggestedPort = await findNextFreePort(currentPort);
    console.log(`\n⚠️ Port ${currentPort} belegt durch ${proc.name}${proc.pid ? ` (PID: ${proc.pid})` : ""}`);
    console.log("  [1] Prozess beenden\n  [2] Anderen Port nutzen\n  [3] Beenden");
    if (!process.stdin.isTTY) {
      return suggestedPort;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await askQuestion(rl, "Auswahl [1/2/3]: ")).trim();
    rl.close();
    if (answer === "1" && proc.pid) {
      execSync(`taskkill /PID ${proc.pid} /F`, { stdio: "pipe" });
      await new Promise((r) => setTimeout(r, 300));
    } else if (answer === "2") {
      const rl2 = readline.createInterface({ input: process.stdin, output: process.stdout });
      const custom = (await askQuestion(rl2, `Neuer Port [${suggestedPort}]: `)).trim();
      rl2.close();
      const parsed = Number(custom || suggestedPort);
      if (Number.isInteger(parsed) && parsed >= 1024 && parsed <= 65535) currentPort = parsed;
    } else if (answer === "3") {
      process.exit(0);
    }
  }
}

module.exports = { resolvePort, isPortFree };
