const fs = require("node:fs/promises");
const { validatePrices, addDays, date } = require("../model.js");

const key = (row) =>
  JSON.stringify([
    row.feed,
    row.shop,
    row.region,
    row.channel,
    row.storeId,
    row.sku,
    row.productId,
    row.packQuantity,
    row.conditions,
    row.price,
    row.date,
    row.validUntil,
  ]);

async function main() {
  const { sources } = JSON.parse(
    await fs.readFile("price-sources.json", "utf8"),
  );
  if (!Array.isArray(sources)) throw Error("sources must be an array");
  if (!sources.length) {
    console.log("No approved sources configured");
    return;
  }
  const collected = [];
  const observed = new Date().toISOString();
  for (const { url, permission } of sources) {
    const source = new URL(url);
    if (
      source.protocol !== "https:" ||
      source.username ||
      source.password ||
      !permission?.trim()
    ) {
      throw Error("An HTTPS endpoint and a documented permission are required");
    }
    const response = await fetch(source, {
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (!response.ok)
      throw Error(source.hostname + ": HTTP " + response.status);
    collected.push(
      ...validatePrices(await response.json()).map((row) => ({
        ...row,
        receivedAt: row.receivedAt || observed,
        feed: source.href,
        historical: false,
      })),
    );
  }
  const existing = validatePrices(
    JSON.parse(await fs.readFile("prices.json", "utf8")),
  );
  const recent = addDays(date(), -90);
  const versions = new Map(
    existing
      .filter((row) => row.date >= recent)
      .map((row) => [key(row), { ...row, historical: true }]),
  );
  for (const row of collected) {
    const previous = versions.get(key(row));
    versions.set(key(row), {
      ...row,
      receivedAt: previous?.receivedAt || row.receivedAt,
    });
  }
  const prices = [...versions.values()].sort((a, b) =>
    key(a).localeCompare(key(b), "ru"),
  );
  await fs.writeFile(
    "prices.json",
    JSON.stringify({ version: 1, prices }, null, 2) + "\n",
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
