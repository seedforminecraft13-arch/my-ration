(function (root) {
  const R =
    root.Ration || (typeof require === "function" && require("./model.js"));
  const channels = {
    retail: "Розничная точка",
    delivery: "Доставка",
    pickup: "Самовывоз",
    city: "Общегородской каталог",
    receipt: "Цена из чека",
  };
  const regions = {
    district: ["Внуково", "Московский", "Солнцево", "Ново-Переделкино"],
    county: [
      "ЗелАО",
      "САО",
      "СВАО",
      "ВАО",
      "ЮВАО",
      "ЮАО",
      "ЮЗАО",
      "ЗАО",
      "СЗАО",
      "ЦАО",
      "НАО",
      "ТАО",
    ],
    metro: ["Рассказовка", "Новопеределкино", "Боровское шоссе", "Пыхтино"],
  };
  const station = { name: "Рассказовка", lat: 55.6326, lon: 37.3341 };
  const pointKey = (row) =>
    [row.shop, row.channel || "city", row.storeId || ""].join("|");
  const pointLabel = (row) =>
    [
      row.shop,
      row.channel === "delivery"
        ? channels.delivery
        : row.address || row.storeId || channels[row.channel || "city"],
    ].join(" · ");
  const dayAge = (day, today) =>
    (Date.parse(today) - Date.parse(day)) / 86400000;

  function distance(lat, lon, center = station) {
    const rad = Math.PI / 180;
    const a =
      Math.sin(((lat - center.lat) * rad) / 2) ** 2 +
      Math.cos(lat * rad) *
        Math.cos(center.lat * rad) *
        Math.sin(((lon - center.lon) * rad) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
  }

  function deliveryVerified(row, state, today) {
    const check = state.deliveryChecks?.[row.shop];
    return !!(
      state.deliveryAddress &&
      row.deliveryZone &&
      check?.available === true &&
      check.address === state.deliveryAddress &&
      check.zone === row.deliveryZone &&
      dayAge(check.date, today) >= 0 &&
      dayAge(check.date, today) <= 7
    );
  }

  function scoped(row, state, today = R.date()) {
    if (R.normalize(row.region) !== R.normalize(state.region)) return false;
    if (
      row.channel === "delivery" &&
      (state.autonomous || Object.hasOwn(R.express, row.shop))
    )
      return deliveryVerified(row, state, today);
    if (state.autonomous && ["retail", "pickup"].includes(row.channel)) {
      if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return false;
      const center = state.physicalStores?.center || station;
      return (
        distance(row.lat, row.lon, center) * 1000 <=
        (state.physicalStores?.radius || 2000)
      );
    }
    const locality = state.locality || "";
    const localChannel = ["retail", "delivery", "pickup"].includes(row.channel);
    if (locality && localChannel) {
      const field = { metro: "metro", county: "county", district: "district" }[
        state.areaType
      ];
      const nearStation =
        field === "metro" &&
        R.normalize(locality) === R.normalize(station.name);
      const hasCoordinates =
        Number.isFinite(row.lat) && Number.isFinite(row.lon);
      if (nearStation && hasCoordinates) {
        if (distance(row.lat, row.lon) > state.radius) return false;
      } else {
        if (nearStation && ["retail", "pickup"].includes(row.channel))
          return false;
        if (!field || R.normalize(row[field] || "") !== R.normalize(locality))
          return false;
      }
    }
    return !state.storeKeys?.length || state.storeKeys.includes(pointKey(row));
  }

  function receiptOffers(diary, state) {
    const records = new Map(state.receipts.map((entry) => [entry.id, entry]));
    return diary.prices.flatMap((row) => {
      const receipt = records.get(row.receiptId);
      if (
        !receipt ||
        !R.shops.includes(row.shop) ||
        !receipt.region ||
        !row.productId ||
        !Number.isFinite(row.unitPrice) ||
        !(row.stockAmount > 0) ||
        !(row.quantity > 0)
      )
        return [];
      return [
        {
          productId: row.productId,
          shop: row.shop,
          region: receipt.region,
          price: row.value / row.quantity,
          packQuantity: row.stockAmount / row.quantity,
          date: row.date,
          receivedAt: receipt.createdAt,
          channel: "receipt",
          origin: "receipt",
          name: row.name,
          conditions: "Условия покупки по чеку",
        },
      ];
    });
  }

  function eligibleOffers(prices, state, today, historical = false) {
    return prices.filter((row) => {
      const age = dayAge(row.date, today);
      const expired = row.validUntil && row.validUntil < today;
      if (!scoped(row, state, today) || !Number.isFinite(age) || age < 0)
        return false;
      if (historical)
        return (
          age > 7 || expired || row.historical || row.channel === "receipt"
        );
      const ordinary = row.conditions === "Без условий";
      const expressPrice = Object.hasOwn(R.express, row.shop);
      const publicOffer = !expressPrice || row.offerAudience === "all";
      const firstOrder =
        /перв(?:ый|ого|ом) заказ|нов(?:ый|ых|ым) пользовател/i.test(
          row.conditions,
        );
      return (
        !expired &&
        !["personal", "new"].includes(row.offerAudience) &&
        !firstOrder &&
        !row.historical &&
        row.available !== false &&
        age <= 7 &&
        row.channel !== "receipt" &&
        (ordinary ||
          (publicOffer &&
            state.promotions &&
            (!row.loyalty || state.loyalty?.[row.shop])))
      );
    });
  }

  function confirmedOffers(prices, state, today) {
    return eligibleOffers(prices, state, today).filter(
      (row) =>
        row.origin === "catalog" &&
        row.available === true &&
        ((row.channel === "delivery" && deliveryVerified(row, state, today)) ||
          (["retail", "pickup"].includes(row.channel) &&
            Boolean(row.storeId && row.address))),
    );
  }

  function lineOffer(item, row, state) {
    const substitute = row.productId !== item.id;
    const prefs = state.productPreferences?.[item.id] || {};
    if (
      substitute &&
      (prefs.exactProduct === true || row.substitutes?.[item.id] == null)
    )
      return null;
    const brand = R.normalize(row.brand || "");
    const variant = R.normalize(row.variant || "");
    const allowed = prefs.allowedVariants || [];
    const excludedAllergens = prefs.excludedAllergens || [];
    if (
      (prefs.requiredBrand && brand !== prefs.requiredBrand) ||
      (prefs.excludedBrands || []).includes(brand) ||
      (allowed.length && !allowed.includes(variant)) ||
      (prefs.excludedVariants || []).includes(variant) ||
      (excludedAllergens.length &&
        (!Array.isArray(row.allergens) ||
          row.allergens.some((name) =>
            excludedAllergens.includes(R.normalize(name)),
          )))
    )
      return null;
    const perPack = substitute ? row.substitutes[item.id] : row.packQuantity;
    const packs = Math.max(1, Math.ceil(item.quantity / perPack - 1e-9));
    const cents = Math.round(row.price * 100) * packs;
    return {
      ...item,
      price: row,
      packs,
      cents,
      substitute,
      preferredBrand: !!brand && brand === prefs.preferredBrand,
    };
  }

  function serviceCosts(rows, state) {
    const groups = new Map();
    for (const row of rows) {
      if (!row.price) continue;
      const key = pointKey(row.price);
      const group = groups.get(key) || {
        channel: row.price.channel,
        cents: 0,
        terms: [],
      };
      group.cents += row.cents;
      group.terms.push(row.price.service);
      group.point = row.price;
      groups.set(key, group);
    }
    let fee = 0,
      discount = 0;
    const orders = [];
    for (const [key, group] of groups) {
      const order = {
        key,
        point: group.point,
        merchandise: group.cents / 100,
        fee: 0,
        discount: 0,
      };
      orders.push(order);
      if (!["delivery", "pickup"].includes(group.channel)) continue;
      const terms = group.terms[0];
      if (
        !terms ||
        group.terms.some(
          (part) => JSON.stringify(part) !== JSON.stringify(terms),
        )
      )
        return { problem: "Не подтверждены все сборы или условия заказа." };
      if (group.cents < Math.round(terms.minimum * 100))
        return { problem: "Не достигнута минимальная сумма заказа." };
      order.fee = Math.round(
        (terms.assembly +
          (terms.freeFrom != null && group.cents >= terms.freeFrom * 100
            ? 0
            : terms.fee)) *
          100,
      );
      fee += order.fee;
      order.fee /= 100;
      const promo = terms.promo;
      if (
        promo &&
        promo.audience !== "new" &&
        state.enabledPromos?.[key] === promo.code &&
        promo.validUntil >= R.date() &&
        group.cents >= promo.minimum * 100
      ) {
        const cents = Math.min(group.cents, Math.round(promo.discount * 100));
        discount += cents;
        order.discount = cents / 100;
      }
    }
    return { fee: fee / 100, discount: discount / 100, orders };
  }

  function compareQuotes(a, b, state) {
    const preference = () =>
      b.rows.filter((row) => row.preferredBrand).length -
      a.rows.filter((row) => row.preferredBrand).length;
    if (state.marketMode === "single")
      return a.stores - b.stores || a.total - b.total || preference();
    if (state.marketMode === "balance") {
      const penalty = state.stopPenalty ?? 50;
      const tripWeight = (plan) =>
        (plan.orders || []).reduce((weight, { point }) => {
          if (point.channel === "delivery") return weight;
          const center = state.physicalStores?.center || station;
          return (
            weight +
            (root.RationStoreLocator?.coordinates(point)
              ? (root.RationStoreLocator.distance(center, point) / 1000) * 10
              : 0)
          );
        }, 0);
      return (
        Number(a.total > state.maxBudget) - Number(b.total > state.maxBudget) ||
        a.total +
          a.stores * penalty +
          tripWeight(a) -
          b.total -
          b.stores * penalty -
          tripWeight(b) ||
        a.total - b.total ||
        preference()
      );
    }
    return a.total - b.total || a.stores - b.stores || preference();
  }

  function exactQuote(basket, prices, state = {}, limit = 18000) {
    const options = basket.map((item) => [
      ...new Map(
        prices
          .filter(
            (row) =>
              row.available !== false &&
              (!item.barcode || row.barcode === item.barcode),
          )
          .map((row) => lineOffer(item, row, state))
          .filter((line) => line && (state.alternatives || !line.substitute))
          .sort((a, b) => Number(a.preferredBrand) - Number(b.preferredBrand))
          .map((line) => [
            JSON.stringify([
              pointKey(line.price),
              line.cents,
              line.packs,
              line.substitute,
              line.price.service,
            ]),
            line,
          ]),
      ).values(),
    ]);
    const combinations = options.reduce(
      (total, row) => Math.min(limit + 1, total * row.length),
      1,
    );
    if (!options.length || !combinations || combinations > limit) {
      return { exact: combinations <= limit, recommendation: null };
    }
    let best = null;
    const selected = [];
    function visit(index, cents) {
      if (index === options.length) {
        const fees = serviceCosts(selected, state);
        if (fees.problem) return;
        const stores = new Set(selected.map((line) => pointKey(line.price)))
          .size;
        const quote = {
          rows: [...selected],
          merchandise: cents / 100,
          total:
            Math.round((cents / 100 + fees.fee - fees.discount) * 100) / 100,
          ...fees,
          stores,
          coverage: 100,
          covered: selected.length,
          exact: true,
        };
        if (!best || compareQuotes(quote, best, state) < 0) best = quote;
        return;
      }
      for (const line of options[index]) {
        selected.push(line);
        visit(index + 1, cents + line.cents);
        selected.pop();
      }
    }
    visit(0, 0);
    return { exact: true, recommendation: best };
  }

  function quote(basket, prices, alternatives = false, state = {}) {
    const rows = basket.map((item) => {
      const options = prices
        .filter((row) => !item.barcode || row.barcode === item.barcode)
        .map((row) => lineOffer(item, row, state))
        .filter((line) => line && (alternatives || !line.substitute))
        .sort(
          (a, b) =>
            a.cents - b.cents ||
            Number(a.substitute) - Number(b.substitute) ||
            Number(b.preferredBrand) - Number(a.preferredBrand) ||
            b.price.date.localeCompare(a.price.date) ||
            Number(!!state.preferredStores?.[b.price.shop]) -
              Number(!!state.preferredStores?.[a.price.shop]),
        );
      return options[0] || item;
    });
    const covered = rows.filter((row) => row.price).length;
    const services = serviceCosts(rows, state);
    const merchandise =
      rows.filter((row) => row.price).reduce((sum, row) => sum + row.cents, 0) /
      100;
    return {
      rows,
      covered,
      coverage: basket.length
        ? Math.round((100 * covered) / basket.length)
        : 100,
      total:
        covered === basket.length && !services.problem
          ? Math.round((merchandise + services.fee - services.discount) * 100) /
            100
          : null,
      merchandise,
      ...services,
      stores: [
        ...new Set(
          rows.filter((row) => row.price).map((row) => pointKey(row.price)),
        ),
      ].length,
    };
  }

  function purchaseChannels(mode) {
    const local = ["retail", "delivery", "pickup"];
    if (local.includes(mode)) return [mode];
    return mode === "self" ? ["retail", "pickup", "city"] : [...local, "city"];
  }

  function purchaseCoverage(basket, prices, state) {
    if (state.autonomous && state.purchaseMode === "auto")
      return quote(basket, prices, state.alternatives).coverage;
    return Math.max(
      ...purchaseChannels(state.purchaseMode).map(
        (channel) =>
          quote(
            basket,
            prices.filter((row) => (row.channel || "city") === channel),
            state.alternatives,
          ).coverage,
      ),
    );
  }

  function optimize(basket, prices, state) {
    const allowed = purchaseChannels(state.purchaseMode);
    prices = prices.filter(
      (row) =>
        row.available !== false && allowed.includes(row.channel || "city"),
    );
    const groups = new Map();
    for (const row of prices) {
      const key = pointKey(row);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const lists = [...groups.values()];
    const alternatives = !!state.alternatives;
    const stores = lists.map((rows) => ({
      ...quote(basket, rows, alternatives, state),
      label: pointLabel(rows[0]),
      key: pointKey(rows[0]),
    }));
    const byCost = (a, b) =>
      (a.total ?? Infinity) - (b.total ?? Infinity) || a.stores - b.stores;
    const single = stores
      .filter(
        (row) =>
          row.total !== null &&
          ["retail", "delivery", "pickup"].some((channel) =>
            row.key.includes("|" + channel + "|"),
          ),
      )
      .sort(byCost)[0];
    const completeChannels = ["retail", "delivery", "pickup", "city"]
      .map((channel) =>
        quote(
          basket,
          prices.filter((row) => (row.channel || "city") === channel),
          alternatives,
          state,
        ),
      )
      .filter((entry) => entry.total !== null)
      .sort(
        (a, b) =>
          Number(a.rows[0]?.price?.channel === "city") -
            Number(b.rows[0]?.price?.channel === "city") || byCost(a, b),
      );
    const savings = [
      ...completeChannels,
      ...stores.filter((row) => row.total !== null),
    ].sort(
      (a, b) =>
        Number(a.rows[0]?.price?.channel === "city") -
          Number(b.rows[0]?.price?.channel === "city") || byCost(a, b),
    )[0];
    const exactResults = allowed
      .filter((channel) => channel !== "city")
      .map((channel) =>
        exactQuote(
          basket,
          prices.filter((row) => row.channel === channel),
          state,
        ),
      );
    if (state.autonomous && state.purchaseMode === "auto")
      exactResults.push(
        exactQuote(
          basket,
          prices.filter((row) => row.channel !== "city"),
          state,
        ),
      );
    const result = {
      exact: exactResults.every((entry) => entry.exact),
      recommendation: exactResults
        .map((entry) => entry.recommendation)
        .filter(Boolean)
        .sort((a, b) => compareQuotes(a, b, state))[0],
    };
    if (!result.exact && state.autonomous && state.purchaseMode === "auto") {
      const pool = [
        result.recommendation,
        ...completeChannels,
        ...stores,
      ].filter(
        (entry) =>
          entry?.total != null &&
          entry.rows.every(({ price }) => price.channel !== "city"),
      );
      // Bound the approximate stage as well. Each candidate keeps its own order terms.
      const quoteGroups = lists
        .filter((rows) => rows[0].channel !== "city")
        .slice(0, 40);
      for (let i = 0; i < quoteGroups.length; i++) {
        for (let j = i + 1; j < quoteGroups.length; j++) {
          const left = quoteGroups[i],
            right = quoteGroups[j];
          const pair = quote(basket, [...left, ...right], alternatives, state);
          if (pair.total !== null) pool.push(pair);
        }
      }
      result.recommendation = pool.sort((a, b) =>
        compareQuotes(a, b, state),
      )[0];
    }
    if (result.recommendation)
      return {
        stores,
        recommendation: result.recommendation,
        exact: result.exact,
      };
    if (
      result.exact &&
      completeChannels.every(
        (entry) => entry.rows[0]?.price?.channel !== "city",
      )
    ) {
      return { stores, recommendation: null, exact: true };
    }
    if (state.marketMode === "single")
      return { stores, recommendation: single, exact: false };
    if (state.marketMode !== "balance")
      return { stores, recommendation: savings || null, exact: false };
    const pool = single ? [single] : [];
    for (let i = 0; i < lists.length; i++) {
      for (let j = i + 1; j < lists.length; j++) {
        if ((lists[i][0].channel || "city") !== (lists[j][0].channel || "city"))
          continue;
        const pair = quote(
          basket,
          [...lists[i], ...lists[j]],
          alternatives,
          state,
        );
        if (pair.total !== null) pool.push(pair);
      }
    }
    if (savings) pool.push(savings);
    const penalty = state.stopPenalty ?? 50;
    pool.sort(
      (a, b) =>
        (a.total <= state.maxBudget ? 0 : 1) -
          (b.total <= state.maxBudget ? 0 : 1) ||
        a.total +
          Math.max(0, a.stores - 1) * penalty -
          (b.total + Math.max(0, b.stores - 1) * penalty) ||
        byCost(a, b),
    );
    return { stores, recommendation: pool[0], exact: false };
  }

  function unitPrice(row) {
    if (!(row.size > 0) || !row.unit) return null;
    const multiplier = { г: 1000, мл: 1000 }[row.unit] || 1;
    return {
      value: (row.price / row.size) * multiplier,
      unit: { г: "кг", мл: "л" }[row.unit] || row.unit,
    };
  }

  function statistics(rows, id, today, days, barcode) {
    const period = rows.filter(
      (row) =>
        row.productId === id &&
        (!barcode || row.barcode === barcode) &&
        dayAge(row.date, today) >= 0 &&
        dayAge(row.date, today) <= days,
    );
    const groups = new Map();
    for (const row of period) {
      const comparable = unitPrice(row) || {
        value: row.price / row.packQuantity,
        unit: "ед. склада",
      };
      const label = [
        row.shop,
        row.channel || "city",
        row.storeId || "",
        comparable.unit,
        row.barcode || row.sku || row.name || row.productId,
      ].join("|");
      const observations = groups.get(label) || [];
      observations.push({ ...comparable, row });
      groups.set(label, observations);
    }
    return [...groups.values()].map((observations) => {
      observations.sort(
        (a, b) =>
          b.row.date.localeCompare(a.row.date) ||
          (b.row.receivedAt || "").localeCompare(a.row.receivedAt || ""),
      );
      const previous = observations
        .slice(1)
        .filter((entry) => entry.row.date < observations[0].row.date);
      const mean = (entries) =>
        entries.reduce((sum, item) => sum + item.value, 0) / entries.length;
      return {
        latest: observations[0],
        min: Math.min(...observations.map((item) => item.value)),
        max: Math.max(...observations.map((item) => item.value)),
        mean: mean(observations),
        previousMean: previous.length ? mean(previous) : null,
        count: observations.length,
      };
    });
  }

  root.RationMarket = {
    channels,
    regions,
    station,
    pointKey,
    pointLabel,
    dayAge,
    distance,
    scoped,
    deliveryVerified,
    receiptOffers,
    eligibleOffers,
    confirmedOffers,
    quote,
    optimize,
    purchaseCoverage,
    exactQuote,
    unitPrice,
    statistics,
  };
  if (typeof module !== "undefined") module.exports = root.RationMarket;
})(globalThis);
