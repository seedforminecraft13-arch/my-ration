const assert = require("node:assert/strict");
const test = require("node:test");
const S = require("../store-locator.js");
const Market = require("../market.js");
const snapshot = require("../stores-rasskazovka.json");

test("recognizes retailer aliases from name, brand and operator", () => {
  assert.equal(S.chainFor({ brand: "Перекрёсток" }), "Перекрёсток");
  assert.equal(S.chainFor({ name: "Магазин «ПЯТЕРОЧКА»" }), "Пятёрочка");
  assert.equal(S.chainFor({ operator: "АО «Тандер»" }), "Магнит");
  assert.equal(S.chainFor({ operator: "ООО «ДИКСИ»" }), "Дикси");
  assert.equal(S.chainFor({ brand: "Магнит", name: "Магнит Косметик" }), null);
  assert.throws(() => S.query({ lat: 200, lon: 14 }, 500), /Неверная зона/);
  assert.throws(() => S.query(S.home, 90000), /Неверная зона/);
  assert.match(S.query(S.home, 500), /around:500,55\.63260,37\.33410/);
});

test("handles marker centers, address fields, missing hours, and incomplete Overpass replies", () => {
  const way = {
    type: "way",
    id: 20,
    center: S.home,
    tags: {
      brand: "Dixy",
      "addr:street": "Тестовая",
      "addr:housenumber": "10",
      delivery: "yes",
      click_and_collect: "yes",
    },
  };
  const duplicate = { ...way, type: "node", id: 30, ...S.home };
  const outside = { ...way, id: 40, center: { lat: 53.32, lon: 37.334 } };
  const stores = S.parse({ elements: [way, duplicate, outside] }, S.home, 500);
  assert.deepEqual(stores, [
    {
      id: "osm:way/20",
      chain: "Дикси",
      lat: S.home.lat,
      lon: S.home.lon,
      address: "Тестовая, 10",
      hours: "",
      modes: ["retail", "pickup", "delivery"],
    },
  ]);
  assert.throws(
    () => S.parse({ elements: [], remark: "timeout" }, S.home, 500),
    /неполный/,
  );
});

test("Rasskazovka extract covers all four chains within 2 km and keeps OSM IDs", () => {
  const points = snapshot.points.filter(
    (point) => S.distance(S.home, point) <= 2000,
  );
  assert.equal(points.length, 20);
  assert.deepEqual(
    new Set(points.map((point) => point.chain)),
    new Set(S.networks),
  );
  assert.equal(
    new Set(snapshot.points.map((point) => point.id)).size,
    snapshot.points.length,
  );
  assert.ok(
    points.some(
      (point) =>
        point.id === "osm:node/4502988954" &&
        point.address === "Лукинская улица, 10",
    ),
  );
});

test("matches current catalog rows only by explicit point ID, chain and channel", () => {
  const point = { id: "osm:node/20", chain: "Магнит" };
  const today = "2026-12-06";
  const correct = {
    shop: point.chain,
    storeId: point.id,
    channel: "pickup",
    origin: "catalog",
    available: true,
    date: today,
  };
  assert.deepEqual(
    S.matchedPrices(
      point,
      [
        correct,
        { ...correct, storeId: "20" },
        { ...correct, shop: "Дикси" },
        { ...correct, channel: "city" },
        { ...correct, origin: "manual" },
        { ...correct, available: null },
        { ...correct, date: "2026-11-25" },
        { ...correct, validUntil: "2026-12-05" },
      ],
      today,
    ),
    [correct],
  );
});

test("each exact shopping mode quotes only its own channel", () => {
  const need = [{ id: "1", quantity: 1 }];
  const offers = Object.keys(S.modes).map((channel, i) => ({
    shop: "Магнит",
    channel,
    storeId: "osm:node/20",
    productId: "1",
    price: 100 + i,
    packQuantity: 1,
    service: { fee: 0, assembly: 0, minimum: 0 },
  }));
  for (const purchaseMode of Object.keys(S.modes)) {
    const result = Market.optimize(need, offers, { purchaseMode });
    assert.equal(result.stores.length, 1);
    assert.equal(result.stores[0].rows[0].price.channel, purchaseMode);
  }
});

test("automatic comparison does not merge prices across channels to complete a basket", () => {
  const basket = [
    { id: "1", quantity: 1 },
    { id: "2", quantity: 1 },
  ];
  const state = { purchaseMode: "auto" };
  const shared = {
    shop: "Магнит",
    storeId: "osm:node/20",
    date: "2026-12-06",
    price: 99,
    packQuantity: 1,
    service: { fee: 0, assembly: 0, minimum: 0 },
  };
  const offers = [
    { ...shared, productId: "1", channel: "retail" },
    { ...shared, productId: "2", channel: "pickup" },
  ];
  assert.equal(Market.optimize(basket, offers, state).recommendation, null);
  assert.equal(Market.purchaseCoverage(basket, offers, state), 50);
});
