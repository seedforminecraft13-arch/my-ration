const assert = require("node:assert/strict");
const { test } = require("node:test");
const R = require("../model.js");
const Library = require("../recipe-library.js");
const Planner = require("../menu-planner.js");
const M = require("../market.js");

test("library has 100 distinct recipe titles in the requested categories", () => {
  const counts = Object.values(Library.records).reduce(
    (out, row) => (out[row.category]++, out),
    [0, 0, 0, 0],
  );
  assert.deepEqual(counts, [25, 45, 15, 15]);
  assert.equal(
    new Set(Object.values(Library.records).map(({ name }) => name)).size,
    100,
  );
  assert.equal(Object.values(Library.recipes).length, 85);
  assert.ok(
    Object.values(Library.recipes).every((recipe) =>
      Object.values(recipe).every(
        (value) => Number.isFinite(value) && value > 0,
      ),
    ),
  );
});

function recipes() {
  return Object.values(Library.records).map((row) => ({
    ...row,
    batchDays: row.category === 1 && !/рис/i.test(row.name) ? 2 : 1,
    stock: 0.25,
    cost: null,
  }));
}

test("all modes diversify breakfasts; regeneration honors locks, exclusions and batch reheating", () => {
  const start = "2026-12-06";
  const build = (overrides) =>
    Planner.build({ start, recipes: recipes(), cookDays: 4, ...overrides });
  const options = ["economy", "balanced", "variety"].map((mode) =>
    build({ mode }),
  );
  const breakfasts = (week) =>
    Object.values(week.plan).map((day) => day.breakfast);
  for (const plan of options) assert.ok(new Set(breakfasts(plan)).size >= 6);
  assert.notDeepEqual(breakfasts(options[0]), breakfasts(options[2]));
  const first = options[1];
  const retry = build({
    existing: first.plan,
    serial: 1,
    locks: { [start]: { breakfast: true } },
    excluded: [first.plan[start].dinner],
  });
  assert.equal(retry.plan[start].breakfast, first.plan[start].breakfast);
  assert.notEqual(retry.plan[start].dinner, first.plan[start].dinner);
  assert.ok(
    breakfasts(retry).filter((name, index) => name !== breakfasts(first)[index])
      .length >= 4,
  );
  assert.ok(Object.values(first.plan).some((day) => day.reheat.dinner));
  assert.equal(first.costCoverage, 0);
  assert.ok(
    build({ recipes: [] }).issues.some(
      (issue) => issue.reason === "unavailable",
    ),
  );
});

test("bounded optimizer accounts for free delivery thresholds and compares self pickup", () => {
  const base = {
    shop: "Магнит",
    channel: "delivery",
    storeId: "D",
    region: "Москва",
    date: "2026-12-06",
    packQuantity: 1,
    service: { fee: 70, assembly: 0, minimum: 0, freeFrom: 100 },
    price: 52,
  };
  const basket = [
    { id: "1", quantity: 1 },
    { id: "2", quantity: 1 },
  ];
  const pickup = {
    ...base,
    shop: "Дикси",
    channel: "pickup",
    storeId: "P",
    price: 49,
    service: { fee: 0, assembly: 8, minimum: 0 },
  };
  const offers = [
    { ...base, productId: "1" },
    { ...base, productId: "2" },
    { ...pickup, productId: "1" },
    { ...pickup, productId: "2" },
  ];
  const result = M.optimize(basket, offers, {
    purchaseMode: "auto",
    marketMode: "savings",
  });
  assert.equal(result.exact, true);
  assert.equal(result.recommendation.total, 104);
  assert.equal(result.recommendation.rows[0].price.channel, "delivery");
  assert.equal(
    M.optimize(basket, offers, { purchaseMode: "self", marketMode: "savings" })
      .recommendation.total,
    106,
  );
  assert.equal(M.exactQuote(basket, offers, {}, 1).exact, false);
});

test("receipt QR only supplies fiscal metadata and rejects return QR", () => {
  const qr =
    "t=20261206T0830&s=91.80&fn=1234567890123456&i=25&fp=1234567890&n=1";
  assert.deepEqual(R.fiscalQR(qr), {
    day: "2026-12-06",
    total: 91.8,
    fiscal: "1234567890123456:25:1234567890",
  });
  assert.throws(() => R.fiscalQR(qr.replace("&n=1", "&n=2")));
  assert.throws(() => R.fiscalQR("https://example.test/"));
});
