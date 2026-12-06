const assert = require("node:assert/strict");
const { test } = require("node:test");
const R = require("../model.js");
const I = require("../inventory.js");
const M = require("../market.js");
const memory = () => {
  const values = new Map();
  global.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  global.dispatchEvent = () => {};
  return values;
};

test("Moscow date rolls over at 21:00 UTC and handles leap days", () => {
  assert.equal(R.date(new Date("2026-12-06T21:05:00Z")), "2026-12-07");
  assert.equal(R.addDays("2028-02-28", 2), "2028-03-01");
  assert.equal(R.validDate("2026-02-29"), false);
});

test("stock ledger migrates legacy, consumes earliest batches and restores the original batch", () => {
  const values = memory();
  values.set("ration-v5-units", '{"__units":5,"s7":"10"}');
  values.set(
    "ration7-data",
    JSON.stringify({ expiry: { 7: R.addDays(R.date(), 1) } }),
  );
  R.store.setItem("ration-v5-units", values.get("ration-v5-units"));
  I.receive([
    {
      productId: "7",
      quantity: 15,
      place: "Шкаф",
      expiry: R.addDays(R.date(), 20),
      unitCost: 7,
    },
  ]);
  const imported = I.inventory().batches[0];
  const history = { history: [{ n: "Тест", q: 1, operationId: "test" }] };
  R.store.commit({
    "ration-v5-units": '{"__units":5,"s7":"18"}',
    "ration5-extra": JSON.stringify(history),
  });
  assert.equal(
    I.inventory().batches.find((row) => row.id === imported.id).quantity,
    3,
  );
  assert.equal(I.inventory().journal.at(-1).operationId, "test");
  R.store.commit({
    "ration-v5-units": '{"__units":5,"s7":"25"}',
    "ration5-extra": '{"history":[]}',
  });
  assert.equal(
    I.inventory().batches.find((row) => row.id === imported.id).quantity,
    10,
  );
  assert.equal(I.wasteStats(I.inventory()).length, 0);
});

test("expiry changes don't double-subtract consumed batches and mass never converts to volume", () => {
  memory();
  const day = R.date();
  I.receive([
    { productId: "7", quantity: 5, place: "Холодильник", expiry: day },
    { productId: "7", quantity: 5, place: "Шкаф", expiry: R.addDays(day, 4) },
  ]);
  const simulation = I.simulate(I.inventory());
  const plan = [
    [day, [{ name: "Тест", portions: 1 }]],
    [R.addDays(day, 1), [{ name: "Тест", portions: 1 }]],
  ];
  assert.deepEqual(
    R.missingBasket(plan, { Тест: { 7: 5 } }, null, simulation.reserve),
    [],
  );
  assert.equal(I.convert(2, "л", "стак"), 8);
  assert.equal(I.convert(1, "кг", "мл"), null);
});

test("inventory actions record movements, waste cost and can be reverted", () => {
  memory();
  I.receive([
    {
      productId: "local-1",
      name: "Кефир",
      unit: "л",
      quantity: 3,
      place: "Холодильник",
      unitCost: 80,
    },
  ]);
  const id = I.inventory().batches[0].id;
  I.change(id, "open");
  I.change(id, "freeze");
  I.change(id, "thaw");
  assert.equal(I.inventory().batches[0].place, "Холодильник");
  I.change(id, "waste", { quantity: 0.5 });
  const operation = I.inventory().journal.at(-1);
  assert.equal(I.wasteStats(I.inventory())[0].cost, 40);
  assert.throws(() => I.change(id, "use", { quantity: 50 }));
  I.undo(operation.id);
  assert.equal(I.inventory().batches[0].quantity, 3);
  assert.equal(I.wasteStats(I.inventory()).length, 0);
});

test("structured Russian purchase imports kopecks, weight and total and rejects refunds", () => {
  const receipt = {
    operationType: 1,
    user: "Дикси",
    dateTime: "2026-12-06T14:00:00",
    totalSum: 7600,
    items: [
      { name: "Яблоки", quantity: 0.8, unit: "кг", price: 9500, sum: 7600 },
    ],
  };
  const parsed = R.structuredReceipt({ document: { receipt } });
  assert.equal(parsed.declaredTotal, 76);
  assert.deepEqual(parsed.items[0], {
    name: "Яблоки",
    quantity: 0.8,
    total: 76,
    measure: "кг",
    listedUnitPrice: 95,
  });
  assert.throws(() => R.structuredReceipt({ ...receipt, operationType: 2 }));
  assert.equal(
    R.parseReceipt("Дикси\nЯблоки 0,8 кг x 95,00 = 76,00\nИТОГ 76,00").items[0]
      .measure,
    "кг",
  );
});

const base = {
  productId: "7",
  shop: "Магнит",
  region: "Москва",
  price: 80,
  packQuantity: 6,
  date: R.date(),
  conditions: "Без условий",
  source: "https://example.com/product",
};
test("full basket cost includes delivery/pickup fees, order minimum and explicitly applied promo", () => {
  const basket = [{ id: "7", quantity: 12 }];
  const offer = {
    ...base,
    channel: "delivery",
    storeId: "synthetic",
    service: {
      fee: 50,
      assembly: 20,
      minimum: 100,
      freeFrom: 200,
      promo: {
        code: "TEST",
        discount: 30,
        minimum: 150,
        validUntil: R.addDays(R.date(), 1),
      },
    },
  };
  const [delivery] = R.validatePrices({ version: 1, prices: [offer] });
  assert.equal(M.quote(basket, [delivery]).total, 230);
  assert.equal(
    M.quote(basket, [delivery], false, {
      enabledPromos: { [M.pointKey(delivery)]: "TEST" },
    }).total,
    200,
  );
  assert.equal(
    M.quote(basket, [{ ...delivery, service: undefined }]).total,
    null,
  );
  assert.equal(M.quote([{ id: "7", quantity: 1 }], [delivery]).total, null);
  assert.equal(
    M.quote(basket, [
      {
        ...delivery,
        channel: "pickup",
        service: { fee: 0, assembly: 10, minimum: 0 },
      },
    ]).total,
    170,
  );
});

test("radius, locality, store identity and channel maintain geographic integrity", () => {
  const state = {
    region: "Москва",
    locality: "Рассказовка",
    areaType: "metro",
    radius: 2,
    storeKeys: [],
    marketMode: "savings",
  };
  const local = {
    ...base,
    channel: "retail",
    storeId: "test",
    address: "Тестовая точка",
    lat: M.station.lat,
    lon: M.station.lon,
  };
  assert.equal(M.scoped(local, state), true);
  assert.equal(M.scoped({ ...local, lon: local.lon + 0.3 }, state), false);
  assert.equal(
    M.scoped({ ...local, lat: undefined, metro: "Рассказовка" }, state),
    false,
  );
  const city = { ...base, channel: "city", productId: "8" };
  assert.equal(
    M.optimize(
      [
        { id: "7", quantity: 1 },
        { id: "8", quantity: 1 },
      ],
      [local, city],
      state,
    ).recommendation,
    null,
  );
  assert.equal(
    M.quote(
      [
        { id: "7", quantity: 1 },
        { id: "8", quantity: 1 },
      ],
      [local],
      false,
      state,
    ).coverage,
    50,
  );
});

test("historical comparison normalizes same SKU and honors exact barcode", () => {
  const week = R.addDays(R.date(), -7);
  const rows = [
    { ...base, barcode: "4601234567893", size: 500, unit: "г" },
    {
      ...base,
      barcode: "4601234567893",
      size: 500,
      unit: "г",
      price: 95,
      date: week,
    },
    {
      ...base,
      barcode: "4601234567894",
      size: 500,
      unit: "г",
      price: 40,
      date: week,
    },
  ];
  const [history] = M.statistics(rows, "7", R.date(), 30, "4601234567893");
  assert.equal(history.latest.value, 160);
  assert.equal(history.previousMean, 190);
  assert.equal(history.count, 2);
});
