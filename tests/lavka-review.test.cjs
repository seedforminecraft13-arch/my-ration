const assert = require("node:assert/strict");
const test = require("node:test");
const { review } = require("../agent/lavka-review.cjs");
const now = Date.parse("2026-12-08T10:00:00Z");
function sample() {
  return {
    version: 1,
    source: "https://lavka.yandex.ru/",
    observedAt: "2026-12-08T09:30:00Z",
    addressChecked: true,
    signedIn: true,
    rows: Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      unit: "g",
      quantity: 600,
      pack: 500,
      priceKopecks: 2500,
      available: true,
      kind: "regular",
      discountVerified: false,
    })),
    checkout: {
      minimum: 30000,
      delivery: 1000,
      service: 200,
      assembly: 0,
      other: 0,
      basketDiscount: 500,
      shownTotal: 50700,
    },
  };
}
test("manual checkout compares whole packs and known fees", () => {
  const result = review(sample(), now);
  assert.equal(result.covered, 10);
  assert.equal(result.matchesDisplayedTotal, true);
  assert.equal(result.totalKopecks, 50700);
});
test("no total for unavailable rows, unknown fees, mismatch or unconfirmed discounts", () => {
  for (const edit of [
    (s) => {
      s.rows[0].available = false;
    },
    (s) => {
      s.checkout.other = null;
    },
    (s) => {
      s.checkout.shownTotal++;
    },
    (s) => {
      s.rows[0].kind = "personal";
    },
    (s) => {
      s.addressChecked = false;
    },
  ]) {
    const s = sample();
    edit(s);
    assert.equal(review(s, now).totalKopecks, null);
  }
});
test("rejects stale input, extra fields, duplicate identifiers and arbitrary sources", () => {
  assert.throws(() => review(sample(), now + 3 * 3600000), /устарела/);
  for (const edit of [
    (s) => {
      s.command = "test";
    },
    (s) => {
      s.address = "private";
    },
    (s) => {
      s.rows[1].id = s.rows[0].id;
    },
    (s) => {
      s.source += "anything";
    },
  ]) {
    const s = sample();
    edit(s);
    assert.throws(() => review(s, now));
  }
});
