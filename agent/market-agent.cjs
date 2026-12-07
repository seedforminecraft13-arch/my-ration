"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const Sync = require("../local-sync.js");
const { date, normalize, validatePrices } = require("../model.js");
const { approvedSource } = require("../scripts/market-feed.cjs");

const root = path.join(__dirname, "..");
const VERSION = "10.0.0-preview.1";
const stateDir = () =>
  path.join(process.env.LOCALAPPDATA || os.homedir(), "SAVOR-Market");
const knownExpiry = /^[a-f0-9]{32}$/;

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}

async function boundedRead(file) {
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > Sync.MAX_FILE)
    throw Error("Неверный размер файла обмена");
  const content = await fs.readFile(file, "utf8");
  if (content.length > Sync.MAX_FILE)
    throw Error("Неверный размер файла обмена");
  return content;
}

async function claim(dir, request, now) {
  const locked = path.join(dir, "lockdown");
  if (await exists(locked)) throw Error("Агент заблокирован владельцем");
  const revocation = path.join(dir, "revoked-before");
  if (await exists(revocation)) {
    const cutoff = Number(await fs.readFile(revocation, "utf8"));
    if (!Number.isSafeInteger(cutoff) || request.created <= cutoff)
      throw Error("Запрос отозван");
  }
  const claims = path.join(dir, "requests");
  await fs.mkdir(claims, { recursive: true, mode: 0o700 });
  const names = await fs.readdir(claims);
  let outstanding = 0;
  for (const name of names) {
    if (!knownExpiry.test(name)) continue;
    const file = path.join(claims, name);
    const stat = await fs.stat(file).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!stat) continue;
    if (stat.mtimeMs + 48 * 60 * 60 * 1000 < now)
      await fs.rm(file, { force: true });
    else outstanding++;
  }
  if (outstanding >= 200) throw Error("Локальный лимит запросов");
  try {
    await fs.writeFile(path.join(claims, request.id), "", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if (error.code === "EEXIST") throw Error("Запрос уже обработан");
    throw error;
  }
  if (await exists(locked)) throw Error("Агент заблокирован владельцем");
}

function snapshotResult(request, sourceConfig, catalog, now = Date.now()) {
  const approved = new Map(
    sourceConfig.sources.map((source) => {
      const { url, scope } = approvedSource(source);
      return [url.href, scope];
    }),
  );
  const result = {
    id: request.id,
    created: now,
    status: "no-approved-source",
    offers: [],
  };
  if (!approved.size) return result;
  const ids = new Set(request.items.map((item) => item.id));
  const day = date(new Date(now));
  result.offers = validatePrices(catalog)
    .filter(
      (row) =>
        approved.get(row.feed)?.shops.includes(row.shop) &&
        approved
          .get(row.feed)
          ?.regions.some(
            (region) => normalize(region) === normalize(row.region),
          ) &&
        approved.get(row.feed)?.channels.includes("city") &&
        ids.has(String(row.productId)) &&
        normalize(row.region) === normalize(request.region) &&
        row.channel === "city" &&
        row.available === true &&
        !row.historical &&
        row.conditions === "Без условий" &&
        !row.loyalty &&
        (!row.offerAudience || row.offerAudience === "all") &&
        row.price > 0 &&
        row.date === day &&
        (!row.validUntil || row.validUntil >= day),
    )
    .slice(0, 40)
    .map((row) => ({
      id: String(row.productId),
      shop: row.shop,
      pack: row.packQuantity,
      price: row.price,
      date: row.date,
    }));
  result.status = result.offers.length
    ? "public-estimates"
    : "no-matching-offers";
  return result;
}

async function analyze({ dir, file, destination, secret, now = Date.now() }) {
  const request = await Sync.open(
    "request",
    await boundedRead(file),
    secret,
    now,
  );
  await claim(dir, request, now);
  const config = JSON.parse(
    await fs.readFile(path.join(root, "price-sources.json"), "utf8"),
  );
  const catalog = JSON.parse(
    await fs.readFile(path.join(root, "prices.json"), "utf8"),
  );
  const result = snapshotResult(request, config, catalog, now);
  const encrypted = await Sync.seal("result", result, secret, now);
  if (await exists(path.join(dir, "lockdown")))
    throw Error("Агент заблокирован владельцем");
  await fs.writeFile(destination, encrypted, { flag: "wx", mode: 0o600 });
  return result.status;
}

async function readKey() {
  if (process.stdin.isTTY) {
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    process.stderr.write("Вставьте ключ обмена, затем Enter (ввод скрыт).\n");
    return new Promise((resolve, reject) => {
      let value = "";
      function finish(error) {
        stdin.off("data", data);
        stdin.setRawMode(false);
        stdin.pause();
        if (error) reject(error);
        else resolve(value.trim());
      }
      function data(chunk) {
        for (const character of chunk) {
          if (character === "\u0003") return finish(Error("Отменено"));
          if (character === "\r" || character === "\n") return finish();
          if (character === "\u007f" || character === "\b")
            value = value.slice(0, -1);
          else if (value.length < 80) value += character;
        }
      }
      stdin.on("data", data);
      stdin.resume();
    });
  }
  let key = "";
  for await (const chunk of process.stdin) {
    key += chunk;
    if (key.length > 80) throw Error("Неверный ключ обмена");
  }
  return key.trim();
}

async function main(args) {
  const dir = stateDir();
  const [command, file, destination] = args;
  if (args.length === 1 && command === "version") return console.log(VERSION);
  if (args.length === 1 && command === "status") {
    console.log(
      (await exists(path.join(dir, "lockdown")))
        ? "Lockdown"
        : "Локальный обмен доступен",
    );
    return;
  }
  if (args.length === 1 && command === "lockdown") {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(dir, "lockdown"), "", { mode: 0o600 });
    await fs.writeFile(path.join(dir, "revoked-before"), String(Date.now()), {
      mode: 0o600,
    });
    return;
  }
  if (args.length === 1 && command === "unlock") {
    if (!process.stdin.isTTY)
      throw Error("Разблокируйте агент в локальном терминале");
    if (await exists(path.join(dir, "lockdown"))) {
      await fs.writeFile(path.join(dir, "revoked-before"), String(Date.now()), {
        mode: 0o600,
      });
      await fs.rm(path.join(dir, "lockdown"));
    }
    return;
  }
  if (args.length !== 3 || command !== "analyze")
    throw Error(
      "Команды: version | status | lockdown | unlock | analyze запрос результат",
    );
  const secret = await readKey();
  const status = await analyze({ dir, file, destination, secret });
  console.log("Результат сохранён:", status);
}

module.exports = { analyze, snapshotResult };
if (require.main === module)
  main(process.argv.slice(2)).catch((error) => {
    // OS errors may contain private paths. Do not copy them into diagnostic output.
    console.error(
      error.code
        ? "Ошибка локального файла. Проверьте права и имя файла."
        : error instanceof SyntaxError
          ? "Некорректный JSON"
          : error.message,
    );
    process.exitCode = 1;
  });
