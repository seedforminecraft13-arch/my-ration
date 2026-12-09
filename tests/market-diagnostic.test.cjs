"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { diagnostics, probeApproved } = require("../agent/diagnostic.cjs");
const { weeklySlot, dueWeek } = require("../agent/weekly-slot.cjs");
const { quoteApprovedCatalog } = require("../agent/catalog-to-basket.cjs");

const now = new Date("2026-12-13T08:00:00Z");
const shop = "Яндекс Лавка";
const source = {
  url: "https://example.test/authorized-feed",
  permission: "Synthetic fixture",
  scope: { shops: [shop], regions: ["Москва"], channels: ["city", "delivery"] },
};
const basket = Array.from({ length: 3 }, (_, i) => ({ id: String(i + 1), quantity: 3 }));
const state = {
  region: "Москва", marketMode: "savings", purchaseMode: "auto", autonomous: true,
  deliveryAddress: "Тестовый адрес",
  deliveryChecks: { [shop]: { address: "Тестовый адрес", available: true, zone: "fixture-zone", date: "2026-12-13" } },
};
function payload() {
  return {
    version: 1,
    prices: basket.map(({ id }) => ({
      shop, region: "Москва", productId: id, date: "2026-12-13",
      channel: "delivery", storeId: "fixture", deliveryZone: "fixture-zone",
      conditions: "Без условий", offerAudience: "all", available: true,
      source: source.url, packQuantity: 2, price: 100.5,
      service: { fee: 100, assembly: 30, minimum: 500, freeFrom: 1000 },
    })),
  };
}

test("unapproved destinations never initiate a probe", async () => {
  let requests = 0;
  await assert.rejects(probeApproved("https://example.test/", () => { requests++; }), /списке/);
  const outcome = await diagnostics({ network: true });
  assert.equal(requests, 0);
  assert.equal(outcome.approvedSources, 0);
  assert.deepEqual(outcome.reachability, []);
  assert.equal(outcome.liveEnabled, false);
});

test("live CLI is locked and arbitrary arguments cannot turn on networking", () => {
  const cli = path.resolve(__dirname, "../agent/diagnostic.cjs");
  const live = spawnSync(process.execPath, [cli, "live-pricing"], { encoding: "utf8" });
  assert.equal(live.status, 2);
  assert.match(live.stderr, /подтверждения источника/);
  const remote = spawnSync(process.execPath, [cli, "local-diagnostics", "https://example.test/"], { encoding: "utf8" });
  assert.equal(remote.status, 1);
});

test("Sunday 09:00 Moscow and catchup use one absolute weekly slot", () => {
  assert.equal(weeklySlot(new Date("2026-12-13T05:59:59Z")), "2026-12-06T06:00:00.000Z");
  assert.equal(weeklySlot(new Date("2026-12-13T06:00:00Z")), "2026-12-13T06:00:00.000Z");
  const monday = new Date("2026-12-14T20:00:00Z");
  const previous = "2026-12-12T10:00:00Z";
  assert.equal(dueWeek(monday, previous), "2026-12-13T06:00:00.000Z");
  assert.equal(dueWeek(monday, "2026-12-14T08:00:00Z"), null);
  assert.equal(dueWeek(monday, previous, { lockdown: true }), null);
});

test("synthetic delivery enters the same optimizer with two packs each and confirmed fees", () => {
  const result = quoteApprovedCatalog({ basket, state, payload: payload(), source, now });
  assert.equal(result.exactOffers, 3);
  assert.equal(result.plan.recommendation.total, 733);
  assert.deepEqual(result.plan.recommendation.rows.map((row) => row.packs), [2, 2, 2]);
  assert.equal(result.plan.recommendation.fee, 130);
});

test("scope, expiration, unknown fees and personal discounts cannot be used as confirmed prices", () => {
  for (const edit of [
    (rows) => { rows[0].receivedAt = "2026-12-11T08:00:00Z"; },
    (rows) => { rows[0].available = false; },
    (rows) => { rows[0].offerAudience = "personal"; },
    (rows) => { for (const row of rows) delete row.service; },
  ]) {
    const data = payload();
    edit(data.prices);
    const result = quoteApprovedCatalog({ basket, state, payload: data, source, now });
    assert.equal(result.plan.recommendation, null);
  }
  const result = quoteApprovedCatalog({
    basket, state: { ...state, deliveryAddress: "Другой адрес" }, payload: payload(), source, now,
  });
  assert.equal(result.exactOffers, 0);
  assert.equal(result.plan.recommendation, null);
  assert.throws(() => quoteApprovedCatalog({
    basket, state, payload: payload(), source: { ...source, scope: { ...source.scope, channels: ["city"] } }, now,
  }), /область источника/);
});

test("city-wide data cannot be presented as a verified address price", () => {
  const data = payload();
  for (const row of data.prices) {
    row.channel = "city";
    delete row.deliveryZone;
    delete row.service;
  }
  const result = quoteApprovedCatalog({ basket, state, payload: data, source, now });
  assert.equal(result.exactOffers, 0);
  assert.equal(result.plan.recommendation, null);
  assert.equal(result.cityEstimates.recommendation.total, 603);
});
