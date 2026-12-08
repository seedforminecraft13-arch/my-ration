"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");
const { normalizeCard, isAllowed, compare } = require("../agent/lavka-live.cjs");

const now = Date.parse("2026-12-08T10:00:00Z");
function sample() {
  const offers = [500, 600, 700].map((pack) =>
    normalizeCard({ title: "Тестовый товар " + pack + " мл", price: "25,00 ₽", purchase: true }),
  );
  const control = {
    version: 1,
    source: "https://lavka.yandex.ru/",
    observedAt: "2026-12-08T09:30:00Z",
    addressChecked: true,
    signedIn: true,
    rows: offers.map((offer, index) => ({
      id: index + 1,
      unit: offer.unit,
      quantity: 800,
      pack: offer.pack,
      priceKopecks: offer.priceKopecks,
      available: true,
      kind: "regular",
      discountVerified: false,
    })),
    checkout: {
      minimum: 10000, delivery: 1000, service: 200, assembly: 0,
      other: 0, basketDiscount: 500, shownTotal: 15700,
    },
  };
  return {
    control,
    observation: {
      schema: 1, channel: "delivery", address: "owner-attested",
      observedAt: control.observedAt, status: "observed-not-checkout-verified", offers,
    },
  };
}

test("normalizes explicit packaging, decimal prices and known purchase status", () => {
  const card = normalizeCard({ title: "Тестовый товар 0,5 кг", price: "1 042,50 ₽", purchase: true });
  assert.equal(card.unit, "g");
  assert.equal(card.pack, 500);
  assert.equal(card.priceKopecks, 104250);
  assert.equal(card.available, true);
  assert.equal(normalizeCard({ title: "Тестовый товар 1 л", price: "25 ₽" }).available, null);
  assert.equal(normalizeCard({ title: "Тестовый товар", price: "25 ₽" }), null);
  assert.equal(normalizeCard({ title: "Тестовый товар 1 л", price: "от 25 ₽" }), null);
});

test("only fixed HTTPS destinations are allowed", () => {
  assert.equal(isAllowed("https://lavka.yandex.ru/search"), true);
  assert.equal(isAllowed("https://passport.yandex.ru/"), true);
  for (const url of [
    "https://lavka.yandex.ru.example/", "http://lavka.yandex.ru/",
    "https://lavka.yandex.ru:444/", "https://user@lavka.yandex.ru/", "file:///local",
  ]) assert.equal(isAllowed(url), false);
});

test("uses the offline validator for pilot offers and fails closed on uncertain prices or fees", () => {
  const { control, observation } = sample();
  const { offers } = observation;
  assert.equal(compare(control, observation, now).totalKopecks, 15700);
  offers[0].discount = "requires-verification";
  assert.equal(compare(control, observation, now).matchesDisplayedTotal, false);
  assert.equal(compare(control, observation, now).totalKopecks, null);
  control.rows[0].kind = "personal";
  control.rows[0].discountVerified = true;
  assert.equal(compare(control, observation, now).totalKopecks, 15700);
  control.checkout.delivery = null;
  assert.equal(compare(control, observation, now).totalKopecks, null);
  assert.throws(() => compare(control, observation, now + 3 * 3600000), /свежие наблюдения/);
});

test("live path fails before loading Playwright and optional local comparison reads bounded input", () => {
  const runner = path.join(__dirname, "../agent/lavka-live.cjs");
  const live = spawnSync(process.execPath, [runner, "молоко"], { encoding: "utf8" });
  assert.equal(live.status, 1);
  assert.match(live.stderr, /нет подтверждённого разрешения/);
  assert.equal(live.stdout, "");
  const input = sample();
  input.control.observedAt = new Date().toISOString();
  input.observation.observedAt = input.control.observedAt;
  const measured = spawnSync(process.execPath, [runner, "--compare"], {
    encoding: "utf8", input: JSON.stringify(input),
  });
  assert.equal(measured.status, 0, measured.stderr);
  assert.equal(JSON.parse(measured.stdout).totalKopecks, 15700);
  const oversized = spawnSync(process.execPath, [runner, "--compare"], {
    encoding: "utf8", input: " ".repeat(24 * 1024 + 1),
  });
  assert.equal(oversized.status, 1);
  assert.equal(oversized.stdout, "");
});
