"use strict";

// Offline validator for values the owner explicitly records in the store UI.
const SHOP = "https://lavka.yandex.ru/";
const MAX_BYTES = 24 * 1024;
const MAX_AGE = 2 * 60 * 60 * 1000;
const fields = (value, names) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === names.length &&
  names.every((key) => Object.hasOwn(value, key));
const integer = (value, min, max) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
const requiredFields = [
  "id",
  "unit",
  "quantity",
  "pack",
  "priceKopecks",
  "available",
  "kind",
  "discountVerified",
];
const moneyFields = [
  "minimum",
  "delivery",
  "service",
  "assembly",
  "other",
  "basketDiscount",
  "shownTotal",
];

function review(observation, now = Date.now(), { pilot = false } = {}) {
  if (
    !fields(observation, [
      "version",
      "source",
      "observedAt",
      "addressChecked",
      "signedIn",
      "rows",
      "checkout",
    ]) ||
    observation.version !== 1 ||
    observation.source !== SHOP ||
    typeof observation.addressChecked !== "boolean" ||
    typeof observation.signedIn !== "boolean" ||
    typeof observation.observedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(
      observation.observedAt,
    ) ||
    !Array.isArray(observation.rows) ||
    !integer(observation.rows.length, pilot ? 3 : 10, pilot ? 5 : 20) ||
    !fields(observation.checkout, moneyFields) ||
    moneyFields.some(
      (key) =>
        observation.checkout[key] !== null &&
        !integer(observation.checkout[key], 0, 10000000),
    )
  )
    throw Error("Неверная схема наблюдения");
  const elapsed = now - Date.parse(observation.observedAt);
  if (!Number.isFinite(elapsed) || elapsed < -60000 || elapsed > MAX_AGE)
    throw Error("Отметка наблюдения устарела или указана неверно");
  const ids = new Set();
  let covered = 0;
  let subtotal = 0;
  for (const row of observation.rows) {
    if (
      !fields(row, requiredFields) ||
      !integer(row.id, 1, 100000) ||
      ids.has(row.id) ||
      !["g", "ml", "piece"].includes(row.unit) ||
      !integer(row.quantity, 1, 100000) ||
      !integer(row.pack, 1, 100000) ||
      !integer(row.priceKopecks, 1, 10000000) ||
      typeof row.available !== "boolean" ||
      !["regular", "personal", "promotion"].includes(row.kind) ||
      typeof row.discountVerified !== "boolean"
    )
      throw Error("Некорректная или повторная позиция");
    ids.add(row.id);
    if (
      !row.available ||
      (row.kind !== "regular" && !row.discountVerified) ||
      (row.kind === "personal" && !observation.signedIn)
    )
      continue;
    covered++;
    subtotal += Math.ceil(row.quantity / row.pack) * row.priceKopecks;
  }
  const checkout = observation.checkout;
  const complete = moneyFields.every((key) => checkout[key] !== null);
  const fees = complete
    ? checkout.delivery + checkout.service + checkout.assembly + checkout.other
    : null;
  const total = complete ? subtotal + fees - checkout.basketDiscount : null;
  const comparable =
    complete &&
    observation.addressChecked &&
    covered === observation.rows.length &&
    subtotal >= checkout.minimum &&
    checkout.basketDiscount <= subtotal;
  return {
    version: 1,
    shop: "Яндекс Лавка",
    recordedBy: "owner-manual",
    lines: observation.rows.length,
    covered,
    addressChecked: observation.addressChecked,
    checkoutComplete: complete,
    matchesDisplayedTotal: comparable && total === checkout.shownTotal,
    totalKopecks: comparable && total === checkout.shownTotal ? total : null,
  };
}

async function readObservation(input) {
  const buffers = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    if (size > MAX_BYTES) throw Error("Слишком большой файл наблюдений");
    buffers.push(chunk);
  }
  try {
    return JSON.parse(
      Buffer.concat(buffers)
        .toString("utf8")
        .replace(/^\uFEFF/, ""),
    );
  } catch {
    throw Error("Неверный формат JSON");
  }
}

module.exports = { review, readObservation };
if (require.main === module)
  readObservation(process.stdin).then((reading) => {
    console.log(JSON.stringify(review(reading), null, 2));
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
