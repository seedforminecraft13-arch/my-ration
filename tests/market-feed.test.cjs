const assert = require("node:assert/strict");
const { test } = require("node:test");
const R = require("../model.js");
const M = require("../market.js");
const F = require("../scripts/market-feed.cjs");

const date = "2026-12-06";
const observed = "2026-12-06T08:00:00Z";
const config = {
  url: "https://example.test/authorized-feed.json",
  permission: "Synthetic fixture",
  scope: { shops: ["Магнит"], regions: ["Москва"], channels: ["pickup"] },
};
const row = {
  shop: "Магнит",
  region: "Москва",
  channel: "pickup",
  storeId: "test",
  address: "Тестовая точка",
  productId: "7",
  price: 99,
  packQuantity: 4,
  date,
  conditions: "Без условий",
  source: "https://example.test/observation",
};

test("verified feed rejects out-of-scope context, anonymous delivery and future dates", () => {
  for (const patch of [
    { region: "Краснодар" },
    { channel: "city" },
    { address: "" },
    { date: "2026-12-07" },
    { available: "unknown" },
  ]) {
    assert.throws(() =>
      F.prepareRows(
        { version: 1, prices: [{ ...row, ...patch }] },
        config,
        observed,
        date,
      ),
    );
  }
  assert.throws(() =>
    F.prepareRows({ version: 1, prices: [] }, config, observed, date),
  );
  assert.throws(() =>
    F.approvedSource({
      ...config,
      url: "https://example.test/price?key=hidden",
    }),
  );
});

test("success updates only its own feed, failed sources retain last observations and unavailable rows never enter the basket", () => {
  const previous = F.prepareRows(
    { version: 1, prices: [row] },
    config,
    observed,
    date,
  )[0];
  const failed = { ...previous, feed: "https://other.example.test/price" };
  const rows = F.prepareRows(
    { version: 1, prices: [{ ...row, available: false }] },
    config,
    observed,
    date,
  );
  const history = F.updateHistory(
    [previous, failed],
    [{ url: previous.feed, rows }, { url: failed.feed }],
    date,
  );
  assert.equal(
    history.find((entry) => entry.feed === failed.feed).historical,
    false,
  );
  const market = history.filter((entry) => entry.feed === previous.feed);
  assert.equal(
    market.find((entry) => entry.available !== false).historical,
    true,
  );
  assert.equal(M.eligibleOffers(market, { region: "Москва" }, date).length, 0);
  assert.equal(R.validatePrices({ version: 1, prices: history }).length, 3);
});

test("successful ingestion rejects HTML block pages and large bodies", async () => {
  await assert.rejects(() =>
    F.readJson(
      new Response("<html>challenge</html>", {
        headers: { "content-type": "text/html" },
      }),
    ),
  );
  await assert.rejects(() =>
    F.readJson(
      new Response('{"x":"12345"}', {
        headers: { "content-type": "application/json" },
      }),
      4,
    ),
  );
  assert.deepEqual(
    await F.readJson(
      new Response('{"version":1}', {
        headers: { "content-type": "application/json; charset=utf-8" },
      }),
    ),
    { version: 1 },
  );
});

test("large unexplained changes do not replace the previous snapshot", () => {
  const prior = Array.from({ length: 12 }, (_, i) => ({
    ...row,
    productId: String(i),
    price: 100,
  }));
  assert.throws(
    () =>
      F.detectMassChange(
        prior,
        prior.map((entry) => ({ ...entry, price: 200 })),
      ),
    /скачок/,
  );
  assert.doesNotThrow(() =>
    F.detectMassChange(
      prior,
      prior.map((entry) => ({ ...entry, price: 90 })),
    ),
  );
});

test("weekly automation requires explicit codes for manual runs and preserves other products", () => {
  const {
    parseProductIds,
    updateHistory,
  } = require("../scripts/market-feed.cjs");
  const selected = parseProductIds("1, 2,1", true);
  assert.deepEqual([...selected], ["1", "2"]);
  assert.throws(() => parseProductIds("", true), /коды/);
  assert.equal(parseProductIds("", false), null);
  const old = {
    feed: "https://example.test/a",
    date: "2026-12-01",
    productId: "9",
    historical: false,
  };
  const fetched = { ...old, productId: "1" };
  const saved = updateHistory(
    [old],
    [{ url: old.feed, rows: [fetched] }],
    "2026-12-06",
    selected,
  );
  assert.equal(saved.find((row) => row.productId === "9").historical, false);
});
