const assert = require("node:assert/strict");
const test = require("node:test");
const R = require("../model.js");
const M = require("../market.js");
require("../store-locator.js");

const today = R.date();
const address = "Москва, тестовый адрес";
const basket = [
  { id: "1", quantity: 1 },
  { id: "2", quantity: 1 },
];
const shops = [
  "Дикси",
  "Пятёрочка",
  "Перекрёсток",
  "Магнит",
  "Самокат",
  "Яндекс Лавка",
];
const state = {
  region: "Москва",
  autonomous: true,
  purchaseMode: "auto",
  marketMode: "savings",
  deliveryAddress: address,
  budget: 1500,
  maxBudget: 1700,
  deliveryChecks: Object.fromEntries(
    shops
      .slice(4)
      .map((shop) => [
        shop,
        { address, zone: "zone-test", date: today, available: true },
      ]),
  ),
};
function offer(shop, productId, price, terms = {}) {
  const delivery = Object.hasOwn(R.express, shop);
  return {
    shop,
    productId,
    price,
    storeId: shop,
    channel: delivery ? "delivery" : "retail",
    address: "Тестовая точка",
    region: "Москва",
    date: today,
    available: true,
    origin: "catalog",
    conditions: "Без условий",
    packQuantity: 1,
    deliveryZone: delivery ? "zone-test" : undefined,
    lat: delivery ? 57 : 55.6326,
    lon: 37.3341,
    service: delivery
      ? { fee: 0, assembly: 0, minimum: 0, ...terms }
      : undefined,
  };
}
const full = (shop, value, terms) =>
  basket.map(({ id }) => offer(shop, id, value, terms));
const plan = (offers, options = state) =>
  M.optimize(basket, M.eligibleOffers(offers, options, today), options)
    .recommendation;

test("six providers: Samokat and Lavka can each win a full remote basket", () => {
  const retail = shops.slice(0, 4).flatMap((shop) => full(shop, 150));
  assert.equal(
    plan([...retail, ...full("Самокат", 100), ...full("Яндекс Лавка", 120)])
      .orders[0].point.shop,
    "Самокат",
  );
  assert.equal(
    plan([...retail, ...full("Самокат", 120), ...full("Яндекс Лавка", 100)])
      .orders[0].point.shop,
    "Яндекс Лавка",
  );
});

test("mandatory fees, order minimum and free-delivery threshold are applied per order", () => {
  const retail = full("Дикси", 110);
  assert.equal(
    plan([...retail, ...full("Самокат", 90, { assembly: 50 })]).total,
    220,
  );
  assert.equal(
    plan([...retail, ...full("Самокат", 80, { minimum: 200 })]).total,
    220,
  );
  const remote = plan(full("Самокат", 100, { fee: 50, freeFrom: 250 }));
  assert.equal(remote.total, 250);
  assert.equal(remote.rows.length, 2);
});

test("optimum may mix independently priced delivery and visits, balance can prefer a single stop", () => {
  const prices = [...full("Магнит", 100), offer("Яндекс Лавка", "1", 80)];
  const mixed = plan(prices);
  assert.equal(mixed.total, 180);
  assert.deepEqual(
    mixed.orders.map(({ point }) => point.channel),
    ["delivery", "retail"],
  );
  assert.equal(
    plan(prices, { ...state, marketMode: "balance", stopPenalty: 50 }).total,
    200,
  );
  assert.equal(plan(prices, { ...state, purchaseMode: "delivery" }), null);
});

test("different address, denied zone, missing stock, stale and incomplete offers cannot win", () => {
  const prices = full("Самокат", 100);
  assert.equal(
    plan(prices, { ...state, deliveryAddress: "Другой адрес" }),
    null,
  );
  assert.equal(
    plan(prices, {
      ...state,
      deliveryChecks: {
        Самокат: { ...state.deliveryChecks["Самокат"], available: false },
      },
    }),
    null,
  );
  assert.equal(
    plan(prices.map((row) => ({ ...row, date: R.addDays(today, -8) }))),
    null,
  );
  assert.equal(plan([prices[0], { ...prices[1], available: false }]), null);
  assert.equal(plan([prices[0]]), null);
  assert.equal(plan([]), null);
});

test("new-user promo is excluded; confirmed personal code is explicitly enabled and expires", () => {
  const promo = {
    code: "TEST",
    discount: 60,
    minimum: 0,
    validUntil: today,
    audience: "new",
  };
  const enabled = {
    ...state,
    enabledPromos: { "Самокат|delivery|Самокат": "TEST" },
  };
  assert.equal(plan(full("Самокат", 100, { promo }), enabled).total, 200);
  const personal = full("Самокат", 100, {
    promo: { ...promo, audience: "personal" },
  });
  assert.equal(plan(personal, enabled).total, 140);
  assert.equal(plan(personal).total, 200);
});

test("delivery feed represents a zone without a warehouse address", () => {
  const { prepareRows } = require("../scripts/market-feed.cjs");
  const source = "https://example.test/approved-zone.json";
  const config = {
    url: source,
    permission: "synthetic fixture",
    scope: { shops: ["Самокат"], regions: ["Москва"], channels: ["delivery"] },
  };
  const addressed = {
    ...offer("Самокат", "1", 100),
    source,
    address: undefined,
  };
  assert.equal(
    prepareRows({ version: 1, prices: [addressed] }, config, today, today)[0]
      .deliveryZone,
    "zone-test",
  );
  assert.throws(
    () =>
      prepareRows(
        { version: 1, prices: [{ ...addressed, deliveryZone: undefined }] },
        config,
        today,
        today,
      ),
    /не привязано/,
  );
});

test("conditional express item discounts require public eligibility and exclude first-order prices", () => {
  const options = { ...state, promotions: true };
  const active = full("Самокат", 100).map((row) => ({
    ...row,
    conditions: "Акция недели",
  }));
  assert.equal(plan(active, options), null);
  assert.equal(
    plan(
      active.map((row) => ({ ...row, offerAudience: "all" })),
      options,
    ).total,
    200,
  );
  assert.equal(
    plan(
      active.map((row) => ({
        ...row,
        conditions: "На первый заказ",
        offerAudience: "all",
      })),
      options,
    ),
    null,
  );
});

test("product rules apply before cheapest-pack selection and enforce declared allergens", () => {
  const prefs = {
    1: {
      requiredBrand: "бренд а",
      allowedVariants: ["длиннозерный"],
      excludedAllergens: ["арахис"],
    },
  };
  const expected = {
    ...offer("Дикси", "1", 55),
    brand: "Бренд А",
    variant: "длиннозёрный",
    allergens: [],
  };
  const candidates = [
    { ...expected, brand: "Бренд Б", price: 1 },
    { ...expected, variant: "круглозёрный", price: 2 },
    { ...expected, allergens: undefined, price: 3 },
    { ...expected, allergens: ["Арахис"], price: 4 },
    expected,
  ];
  const options = { ...state, productPreferences: prefs };
  const exact = M.exactQuote([{ id: "1", quantity: 1 }], candidates, options);
  assert.equal(exact.recommendation.total, 55);
  assert.equal(
    M.quote([{ id: "1", quantity: 1 }], candidates, true, options).total,
    55,
  );
});

test("brand preference breaks a tie but never overrides lower cost", () => {
  const item = [{ id: "1", quantity: 1 }];
  const cheaper = { ...offer("Дикси", "1", 44), brand: "Б" };
  const preferred = { ...cheaper, brand: "А", price: 45 };
  const options = {
    ...state,
    productPreferences: { 1: { preferredBrand: "а" } },
  };
  assert.equal(
    M.exactQuote(item, [preferred, cheaper], options).recommendation.rows[0]
      .price.brand,
    "Б",
  );
  assert.equal(
    M.exactQuote(item, [cheaper, { ...preferred, price: 44 }], options)
      .recommendation.rows[0].price.brand,
    "А",
  );
});

test("physical price radius follows the selected center in the pure engine", () => {
  const localContext = {
    ...state,
    physicalStores: { center: { lat: 55.8, lon: 37.6 }, radius: 500 },
  };
  const offer = {
    channel: "retail",
    region: localContext.region,
    lat: 55.8,
    lon: 37.6,
  };
  assert.equal(M.scoped(offer, localContext), true);
  assert.equal(M.scoped({ ...offer, lat: 55.81 }, localContext), false);
});

test("confirmed prices exclude unverified delivery and city catalogs", () => {
  const context = { ...state, autonomous: false, locality: "", storeKeys: [] };
  const row = {
    shop: "Магнит",
    region: context.region,
    origin: "catalog",
    date: "2026-12-06",
    conditions: "Без условий",
    available: true,
  };
  assert.deepEqual(
    M.confirmedOffers(
      [
        { ...row, channel: "city" },
        { ...row, channel: "delivery", deliveryZone: "west" },
        {
          ...row,
          channel: "retail",
          storeId: "test",
          address: "Тестовая точка",
        },
      ],
      context,
      "2026-12-07",
    ).map(({ channel }) => channel),
    ["retail"],
  );
});

test("keeping the exact ingredient rejects cross-product offers but permits other brands", () => {
  const request = [{ id: "1", quantity: 1 }];
  const alternative = { ...offer("Дикси", "2", 7), substitutes: { 1: 1 } };
  const same = { ...offer("Дикси", "1", 42), brand: "Другой бренд" };
  const settings = {
    ...state,
    alternatives: true,
    productPreferences: { 1: { exactProduct: true } },
  };
  assert.equal(M.quote(request, [alternative, same], true, settings).total, 42);
  assert.equal(
    M.exactQuote(request, [alternative, same], settings).recommendation.total,
    42,
  );
  assert.equal(M.quote(request, [alternative], true, settings).total, null);
});
