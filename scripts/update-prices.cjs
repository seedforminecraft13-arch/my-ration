const fs = require("node:fs/promises");
const { validatePrices } = require("../model.js");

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
    collected.push(...validatePrices(await response.json()));
  }
  collected.sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b), "ru"),
  );
  await fs.writeFile(
    "prices.json",
    JSON.stringify({ version: 1, prices: collected }, null, 2) + "\n",
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
