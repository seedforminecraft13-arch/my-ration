const fs = require("node:fs/promises");
const { validatePrices, date } = require("../model.js");
const {
  approvedSource,
  parseProductIds,
  prepareRows,
  updateHistory,
  readJson,
  detectMassChange,
} = require("./market-feed.cjs");

async function main() {
  const productIds = parseProductIds(
    process.env.PRICE_PRODUCT_IDS || "",
    process.env.PRICE_MANUAL === "true",
  );
  const { sources } = JSON.parse(
    await fs.readFile("price-sources.json", "utf8"),
  );
  if (!Array.isArray(sources)) throw Error("sources must be an array");
  if (!sources.length) {
    console.log("No approved price sources configured");
    return;
  }
  const selected = sources.filter(
    (source) => !productIds || source.targeted === true,
  );
  if (!selected.length) {
    console.log("No approved targeted price sources configured");
    return;
  }
  const observed = new Date();
  const today = date(observed);
  const targets = selected.map((config) => ({
    config,
    ...approvedSource(config),
  }));
  if (new Set(targets.map(({ url }) => url.href)).size !== targets.length) {
    throw Error("Дубли URL в конфигурации источников");
  }
  const existing = validatePrices(
    JSON.parse(await fs.readFile("prices.json", "utf8")),
  );
  const results = [];
  for (const { config, url } of targets) {
    try {
      const requestUrl = new URL(url);
      if (productIds)
        requestUrl.searchParams.set("product_ids", [...productIds].join(","));
      const response = await fetch(requestUrl, {
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      const payload = await readJson(response);
      const rows = prepareRows(payload, config, observed.toISOString(), today);
      if (productIds && rows.some((row) => !productIds.has(row.productId)))
        throw Error("Источник вернул товары вне запроса. Каталог сохранён.");
      detectMassChange(
        existing.filter((row) => row.feed === url.href),
        rows,
      );
      results.push({ url: url.href, rows });
      console.log(url.hostname, rows.length, "verified-format observations");
    } catch (error) {
      console.error("Price source error", url.hostname, error.message);
      results.push({ url: url.href });
    }
  }
  if (!results.some(({ rows }) => rows))
    throw Error("Ни одна лента не обновилась. Каталог сохранён.");
  const prices = updateHistory(existing, results, today, productIds);
  const temporary = "prices.json.pending";
  await fs.writeFile(
    temporary,
    JSON.stringify({ version: 1, prices }, null, 2) + "\n",
  );
  await fs.rename(temporary, "prices.json");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
