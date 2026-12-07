const { validatePrices, addDays, validDate } = require("../model.js");

const identity = (row) =>
  JSON.stringify([
    row.feed,
    row.shop,
    row.region,
    row.channel,
    row.storeId,
    row.deliveryZone,
    row.offerAudience,
    row.sku,
    row.productId,
    row.brand,
    row.variant,
    row.allergens,
    row.packQuantity,
    row.conditions,
    row.price,
    row.date,
    row.validUntil,
    row.available,
    row.service,
  ]);

function approvedSource(config) {
  const url = new URL(config.url);
  const scope = config.scope;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    typeof config.permission !== "string" ||
    !config.permission.trim() ||
    !scope ||
    !Array.isArray(scope.shops) ||
    !scope.shops.length ||
    !Array.isArray(scope.regions) ||
    !scope.regions.length ||
    !Array.isArray(scope.channels) ||
    !scope.channels.length ||
    scope.channels.some(
      (channel) => !["city", "retail", "pickup", "delivery"].includes(channel),
    )
  ) {
    throw Error(
      "Требуются HTTPS-лента без ключей в URL, основание использования и область источника",
    );
  }
  return { url, scope };
}

function prepareRows(payload, config, observed, today) {
  const { url, scope } = approvedSource(config);
  if (!validDate(today)) throw Error("Неверная дата обновления");
  const rows = validatePrices(payload);
  if (!rows.length) throw Error("Пустой ответ. Прежние наблюдения сохранены");
  return rows.map((row) => {
    if (
      !scope.shops.includes(row.shop) ||
      !scope.regions.includes(row.region) ||
      !scope.channels.includes(row.channel) ||
      row.date > today ||
      (["retail", "pickup"].includes(row.channel) &&
        (!row.storeId || !row.address)) ||
      (row.channel === "delivery" && (!row.storeId || !row.deliveryZone))
    ) {
      throw Error(
        "Наблюдение выходит за область источника или не привязано к точке",
      );
    }
    if (row.available != null && typeof row.available !== "boolean") {
      throw Error("У статуса наличия должен быть явный логический тип");
    }
    return {
      ...row,
      receivedAt: row.receivedAt || observed,
      feed: url.href,
      historical: false,
    };
  });
}

function detectMassChange(prior, next) {
  const match = (row) =>
    JSON.stringify([
      row.shop,
      row.region,
      row.channel,
      row.storeId,
      row.sku,
      row.productId,
      row.packQuantity,
      row.conditions,
    ]);
  const previous = new Map(
    prior
      .filter((row) => !row.historical && row.price > 0)
      .map((row) => [match(row), row.price]),
  );
  const compared = next.filter((row) => previous.has(match(row)));
  if (compared.length < 10) return;
  const changed = compared.filter((row) => {
    const ratio = row.price / previous.get(match(row));
    return ratio < 0.4 || ratio > 1.6;
  });
  if (changed.length > compared.length * 0.5)
    throw Error("Массовый скачок цен. Снимок требует проверки.");
}

function parseProductIds(value, required) {
  if (!required) return null;
  if (!/^\d+(?:\s*,\s*\d+)*$/.test(value.trim()) || value.length > 2000)
    throw Error("Укажите коды нужных продуктов через запятую.");
  return new Set(value.trim().split(/\s*,\s*/));
}

function updateHistory(existing, results, today, productIds = null) {
  const recent = addDays(today, -90);
  const succeeded = new Set(
    results.filter(({ rows }) => rows).map(({ url }) => url),
  );
  const history = new Map(
    existing
      .filter(
        (row) =>
          row.date >= recent ||
          (!row.historical &&
            (!succeeded.has(row.feed) ||
              (productIds && !productIds.has(row.productId)))),
      )
      .map((row) => [
        identity(row),
        succeeded.has(row.feed) &&
        (!productIds || productIds.has(row.productId))
          ? { ...row, historical: true }
          : row,
      ]),
  );
  for (const { rows } of results) {
    for (const row of rows || []) {
      const key = identity(row);
      const previous = history.get(key);
      history.set(key, {
        ...row,
        receivedAt: previous?.receivedAt || row.receivedAt,
      });
    }
  }
  return [...history.values()].sort((a, b) =>
    identity(a).localeCompare(identity(b), "ru"),
  );
}

async function readJson(response, maxBytes = 4_000_000) {
  if (!response.ok) throw Error("HTTP " + response.status);
  if (
    !/^application\/(?:[\w.+-]+\+)?json\b/i.test(
      response.headers.get("content-type") || "",
    )
  ) {
    throw Error("Ответ не является JSON");
  }
  if (
    Number(response.headers.get("content-length")) > maxBytes ||
    !response.body
  ) {
    throw Error("Превышен размер ленты или отсутствует тело ответа");
  }
  const chunks = [];
  let length = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw Error("Превышен размер ленты");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    await reader.cancel();
  }
}

module.exports = {
  approvedSource,
  parseProductIds,
  prepareRows,
  updateHistory,
  readJson,
  detectMassChange,
};
