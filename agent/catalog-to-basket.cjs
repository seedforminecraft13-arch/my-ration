"use strict";

const { date } = require("../model.js");
const Market = require("../market.js");
const { prepareRows } = require("../scripts/market-feed.cjs");

// The caller supplies an approved provider's payload and a locally held context.
// An approved city-wide feed can supply estimates, never exact address totals.
function quoteApprovedCatalog({ basket, state, payload, source, now = new Date() }) {
  const today = date(now);
  const preferredIds = new Set(basket.map(({ id }) => id));
  const rows = prepareRows(payload, source, now.toISOString(), today).filter((row) =>
    (preferredIds.has(row.productId) ||
      (state.alternatives && Object.keys(row.substitutes || {}).some((id) => preferredIds.has(id)))) &&
    row.price > 0 && row.available === true &&
    Date.parse(row.receivedAt) <= now.getTime() &&
    Date.parse(row.receivedAt) >= now.getTime() - 24 * 60 * 60 * 1000,
  ).map((row) => ({ ...row, origin: "catalog" }));
  const confirmed = Market.confirmedOffers(rows, state, today);
  return {
    exactOffers: confirmed.length,
    plan: Market.optimize(basket, confirmed, state),
    cityEstimates: Market.optimize(basket, Market.eligibleOffers(
      rows.filter(({ channel }) => channel === "city"), state, today,
    ), state),
  };
}

module.exports = { quoteApprovedCatalog };
