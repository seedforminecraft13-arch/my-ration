const assert = require("node:assert/strict");
const { test } = require("node:test");
const R = require("../model.js");

test("restores all 7.1 keys, accepts the old backup and rejects malformed data", () => {
  const values = new Map([
    ["ration-start", "2026-12-01"],
    ["ration-v5-units", '{"__units":5,"s7":"20","c0-1":true}'],
    ["ration5-extra", '{"history":[],"weights":[],"ready":{"Овсяная каша":2}}'],
    [
      "ration7-data",
      '{"food":[],"expiry":{"7":"2026-12-08"},"swaps":{"0":"Гречка с курицей"}}',
    ],
  ]);
  global.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  global.dispatchEvent = () => {};
  const legacy = R.store.all();
  assert.equal(legacy["ration-start"], "2026-12-01");
  assert.deepEqual(R.importBackup(legacy), legacy);
  R.saveFeatures(R.features());
  assert.equal(values.get("ration-v5-units"), legacy["ration-v5-units"]);
  assert.deepEqual(
    R.importBackup({ version: 8, data: R.store.all() }),
    R.store.all(),
  );
  assert.throws(() => R.importBackup({ "ration-start": "2026-02-31" }));
  assert.throws(() => R.importBackup({ "ration7-data": '{"food":{}}' }));
});

test("parses Russian check lines, quantities, totals, merchant, date, and fiscal data", () => {
  const parsed = R.parseReceipt(
    [
      "Пятёрочка",
      "06.12.2026",
      "Молоко 2 х 45,90 = 91,80",
      "Гречка",
      "1 × 51.00",
      "Сыр 69,99",
      "ИТОГ 212,79",
      "ФН: 12345",
      "ФД: 56789",
      "ФПД: 98765",
    ].join("\n"),
  );
  assert.equal(parsed.shop, "Пятёрочка");
  assert.equal(parsed.day, "2026-12-06");
  assert.equal(parsed.fiscal, "12345:56789:98765");
  assert.deepEqual(parsed.items, [
    { name: "Молоко", quantity: 2, total: 91.8, listedUnitPrice: 45.9 },
    { name: "Гречка", quantity: 1, total: 51, listedUnitPrice: 51 },
    { name: "Сыр", quantity: 1, total: 69.99 },
  ]);
});

test("consumes stock once across days and excludes stock that has expired", () => {
  const days = [
    ["2026-12-06", ["Блюдо"]],
    ["2026-12-07", ["Блюдо"]],
    ["2026-12-08", ["Блюдо"]],
  ];
  assert.deepEqual(
    R.missingBasket(days, { Блюдо: { 7: 4, 8: 2 } }, (id, day) =>
      id === "7" && day < "2026-12-08" ? 7 : 0,
    ),
    [
      { id: "7", quantity: 5 },
      { id: "8", quantity: 6 },
    ],
  );
});

test("quotes only complete, current, region-matched baskets and buys whole packages", () => {
  const base = {
    shop: "Дикси",
    productId: 7,
    region: "Москва",
    price: 70,
    packQuantity: 10,
    date: "2026-12-05",
    conditions: "Без условий",
    source: "https://example.com/product",
  };
  const rows = R.validatePrices({
    version: 1,
    prices: [
      base,
      { ...base, shop: "Пятёрочка", region: "Тула" },
      { ...base, shop: "Перекрёсток", price: 50, conditions: "По карте" },
      { ...base, shop: "Пятёрочка", date: "2026-11-05" },
    ],
  });
  const basket = [{ id: "7", quantity: 14 }];
  assert.deepEqual(
    R.compareBasket(basket, rows, "Москва", "2026-12-06").map((r) => r.total),
    [140, null, null, null, null, null],
  );
  assert.deepEqual(
    R.compareBasket(basket, rows, "Москва", "2026-12-06", true).map(
      (r) => r.total,
    ),
    [140, null, 100, null, null, null],
  );
  assert.throws(() =>
    R.validatePrices({
      version: 1,
      prices: [{ ...base, source: "javascript:alert(1)" }],
    }),
  );
});

test("SAVOR receipt review preserves brands and fat, and normalizes known grocery abbreviations", () => {
  assert.equal(
    R.receiptProductName(":: КРУПА МАННАЯ 800Г |"),
    "Манная крупа 800 г",
  );
  assert.equal(
    R.receiptProductName("БЗМЖ СЫР ПЛ. HOCHLAND"),
    "Сыр плавленый HOCHLAND",
  );
  assert.equal(R.receiptProductName("МОЛ. 2,5% 930МЛ"), "Молоко 2,5% 930 мл");
  assert.equal(R.receiptProductName("МОЛ. НЕИЗВ."), "МОЛ. НЕИЗВ.");
  assert.equal(R.receiptPackQuantity("Манная крупа 800 г", "г", 2), 1600);
  assert.equal(R.receiptPackQuantity("Молоко 2,5% 930 мл", "л", 2), 1.86);
  assert.equal(R.receiptPackQuantity("Молоко 930 мл", "г", 1), null);
  assert.equal(R.receiptPackQuantity("Молоко 1 л", "стак.", 2), 8);
  assert.equal(R.receiptPackQuantity("Мука 1 кг", "стак.", 1), null);
  assert.equal(R.receiptPackQuantity("Сыр плавленый HOCHLAND", "г", 1), null);
  assert.equal(R.receiptPackQuantity("Молоко 930 мл", "л", 0.8, "л"), null);
});

test("receipt identity is shop-scoped and preserves variant punctuation", () => {
  assert.equal(
    R.receiptIdentityKey("Дикси", "Молоко  2,5% 930 мл"),
    R.receiptIdentityKey("ДИКСИ", "молоко 2,5% 930 мл"),
  );
  assert.notEqual(
    R.receiptIdentityKey("Дикси", "Молоко 2,5% 930 мл"),
    R.receiptIdentityKey("Дикси", "Молоко 25% 930 мл"),
  );
  assert.notEqual(
    R.receiptIdentityKey("Дикси", "Молоко"),
    R.receiptIdentityKey("Магнит", "Молоко"),
  );
});

test("receipt retry prefers arithmetic and respects explicit discounts", () => {
  const accurate = R.scoreReceiptReading({
    text: "Молоко 100,00\nСкидка 10,00\nИтого 90,00",
    confidence: 83,
  });
  const bad = R.scoreReceiptReading({
    text: "Молоко 102,00\nИтого 90,00",
    confidence: 98,
  });
  assert.equal(accurate.retry, false);
  assert.equal(bad.retry, true);
  assert.ok(accurate.score > bad.score);
  assert.equal(
    R.scoreReceiptReading({ text: "неразборчиво", confidence: 98 }).retry,
    true,
  );
});

test("receipt aliases preserve universal ingredients without guessing mixed products", () => {
  const products = {
    cheese: { name: "Сыр" },
    melted: { name: "Плавленый сыр" },
    butter: { name: "Сливочное масло" },
    rice: { name: "Рис" },
  };
  assert.equal(
    R.receiptProductMatch("Сыр плавленый 150 г", products),
    "melted",
  );
  assert.equal(
    R.receiptProductMatch("Масло сливочное 82,5% 180 г", products),
    "butter",
  );
  assert.equal(R.receiptProductMatch("Рис и сыр", products), "");
  assert.equal(R.receiptProductMatch("Рис и масло сливочное", products), "");
});
