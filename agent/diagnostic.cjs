"use strict";

const { existsSync } = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { approvedSource } = require("../scripts/market-feed.cjs");
const sourceConfig = require("../price-sources.json");
const { weeklySlot } = require("./weekly-slot.cjs");

const build = "10.0.0-diagnostic.2";
const allowlist = Object.freeze(sourceConfig.sources.map(approvedSource).map(({ url }) => url.href));

function offlineSelfTest() {
  const tests = spawnSync(process.execPath, [
    "--test",
    path.resolve(__dirname, "../tests/lavka-live.test.cjs"),
    path.resolve(__dirname, "../tests/local-sync.test.cjs"),
    path.resolve(__dirname, "../tests/market-diagnostic.test.cjs"),
  ], {
    windowsHide: true,
    stdio: "inherit",
    timeout: 30000,
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  return { mode: "offline-self-test", passed: tests.status === 0, build };
}

function browserReady() {
  try {
    const { chromium } = require("playwright");
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

async function probeApproved(url, request = fetch) {
  if (!allowlist.includes(url)) throw Error("Адрес отсутствует в проверенном списке.");
  const answer = await request(url, {
    method: "HEAD",
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(6000),
  });
  return { status: answer.status, reachable: answer.ok };
}

async function diagnostics({ network = false } = {}) {
  const result = {
    mode: "local-diagnostics",
    build,
    system: process.platform,
    node: process.versions.node,
    nodeMeetsMinimum: Number(process.versions.node.split(".")[0]) >= 22,
    chromiumInstalled: browserReady(),
    localAppDataAvailable: process.platform === "win32" && !!process.env.LOCALAPPDATA,
    lockdown: !!process.env.LOCALAPPDATA && existsSync(path.join(process.env.LOCALAPPDATA, "SAVOR-Market", "lockdown")),
    approvedSources: allowlist.length,
    liveEnabled: false,
    currentWeeklySlotUtc: weeklySlot(new Date()),
  };
  if (network) {
    result.reachability = [];
    for (const url of new Set(allowlist)) {
      try {
        result.reachability.push(await probeApproved(url));
      } catch {
        result.reachability.push({ status: null, reachable: false });
      }
    }
  }
  return result;
}

async function main(args) {
  const [mode] = args;
  if (args.length === 1 && mode === "offline-self-test") {
    const result = offlineSelfTest();
    console.log(JSON.stringify(result, null, 2));
    return result.passed ? 0 : 1;
  }
  if (mode === "local-diagnostics" && (args.length === 1 || (args.length === 2 && args[1] === "--network"))) {
    console.log(JSON.stringify(await diagnostics({ network: args.length === 2 }), null, 2));
    return 0;
  }
  if (mode === "live-pricing" && args.length === 1) {
    console.error("Получение цен закрыто до подтверждения источника и проверки живого режима на Windows.");
    return 2;
  }
  console.error("Режимы: offline-self-test | local-diagnostics [--network] | live-pricing");
  return 1;
}

module.exports = { diagnostics, probeApproved };
if (require.main === module)
  main(process.argv.slice(2)).then((status) => { process.exitCode = status; }).catch(() => {
    console.error("Диагностика прервана.");
    process.exitCode = 1;
  });
