(function (root) {
  const keys = [
    "ration-v5-units",
    "ration5-extra",
    "ration7-data",
    "ration-start",
    "ration8-features",
  ];
  const storageKey = "ration8-local";
  const shops = ["Дикси", "Пятёрочка", "Перекрёсток"];
  const read = (key, fallback) =>
    JSON.parse(store.getItem(key) ?? JSON.stringify(fallback));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const round = (value) => Math.round(value * 10000) / 10000;

  const store = {
    all() {
      const storage = root.localStorage;
      const current = storage.getItem(storageKey);
      if (current !== null) return JSON.parse(current);
      return Object.fromEntries(
        keys.flatMap((key) => {
          const value = storage.getItem(key);
          return value === null ? [] : [[key, value]];
        }),
      );
    },
    getItem(key) {
      return this.all()[key] ?? null;
    },
    commit(changes, replace = false) {
      const next = replace ? changes : { ...this.all(), ...changes };
      root.localStorage.setItem(storageKey, JSON.stringify(next));
      root.dispatchEvent(new Event("ration-store"));
    },
    setItem(key, value) {
      this.commit({ [key]: value });
    },
  };

  function importBackup(file) {
    const source = file?.version === 8 ? file.data : file;
    if (!source || typeof source !== "object" || Array.isArray(source))
      throw Error("Формат резервной копии");
    const result = {};
    for (const key of keys) {
      const raw = source[key];
      if (raw == null) continue;
      if (typeof raw !== "string") throw Error("Формат резервной копии");
      if (key === "ration-start") {
        if (!validDate(raw)) throw Error("Неверная дата начала плана");
      } else {
        const value = JSON.parse(raw);
        if (!value || Array.isArray(value) || typeof value !== "object")
          throw Error("Неверная структура данных");
        if (key === "ration-v5-units" && value.__units !== 5)
          throw Error("Неверный формат запасов");
        const arrays =
          {
            "ration5-extra": ["history", "weights"],
            "ration7-data": ["food", "prices"],
            "ration8-features": ["receipts", "manualPrices"],
          }[key] || [];
        for (const field of arrays) {
          if (
            field in value &&
            (!Array.isArray(value[field]) ||
              value[field].some((row) => !row || typeof row !== "object"))
          ) {
            throw Error("Неверный формат списка");
          }
        }
        const records =
          {
            "ration5-extra": ["ready"],
            "ration7-data": ["expiry", "ratings", "swaps"],
            "ration8-features": [
              "plan",
              "favorites",
              "customStock",
              "equipment",
            ],
          }[key] || [];
        for (const field of records) {
          if (
            field in value &&
            (!value[field] ||
              Array.isArray(value[field]) ||
              typeof value[field] !== "object")
          ) {
            throw Error("Неверный формат данных");
          }
        }
      }
      result[key] = raw;
    }
    if (!Object.keys(result).length) throw Error("Копия пуста");
    return result;
  }

  function date(day = new Date()) {
    return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
  }

  function validDate(value) {
    return (
      typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      date(new Date(value + "T12:00:00")) === value
    );
  }

  function addDays(value, count) {
    const day = new Date(value + "T12:00:00");
    day.setDate(day.getDate() + count);
    return date(day);
  }

  function stockAvailable(id, quantity, day = date()) {
    const field = root.document.getElementById("s" + id);
    const expiry = read("ration7-data", {}).expiry?.[id];
    return (
      !!field &&
      field.value !== "" &&
      Number(field.value) + 0.00001 >= quantity &&
      (!expiry || expiry >= day)
    );
  }

  function features() {
    return {
      plan: {},
      favorites: {},
      equipment: {},
      region: "",
      budget: 1500,
      manualPrices: [],
      receipts: [],
      customStock: {},
      ...read("ration8-features", {}),
    };
  }

  function saveFeatures(value) {
    store.setItem("ration8-features", JSON.stringify(value));
  }

  const normalize = (value) =>
    value
      .toLocaleLowerCase("ru")
      .replace(/ё/g, "е")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();

  function parseReceipt(text) {
    const flat = normalize(text);
    const shop = shops.find((name) => flat.includes(normalize(name))) || "";
    const fiscal = (label) =>
      text.match(
        new RegExp("(?:^|\\s)" + label + "[.:№\\s]*(\\d{3,})", "im"),
      )?.[1];
    const fn = fiscal("ФН"),
      fd = fiscal("ФД"),
      fp = fiscal("ФП(?:Д)?");
    const discovered = text.match(/\b(\d{2})[./](\d{2})[./](\d{4})\b/);
    const day =
      discovered && `${discovered[3]}-${discovered[2]}-${discovered[1]}`;
    const items = [];
    let itemName = "";
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (
        /^(итог|сумма|налич|безнал|ндс|инн|скид|касс|фн\b|фд\b|фп|оплат|сдача|покупк|приход|спасибо|смена|адрес|чек|дата|место)/i.test(
          line,
        )
      ) {
        itemName = "";
        continue;
      }
      if (shops.some((name) => normalize(line) === normalize(name))) continue;
      const qtyLine = line.match(
        /^(\d+(?:[.,]\d+)?)\s*(?:[xх×*])\s*(\d+[.,]\d{2})\s*(?:[=~]?\s*(\d+[.,]\d{2}))?\s*(?:₽|р\.?)?$/i,
      );
      const inline = line.match(
        /^(.+?\p{L}.*?)\s+(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+[.,]\d{2})(?:\s*=?\s*(\d+[.,]\d{2}))?$/u,
      );
      const single = line.match(
        /^(.+?\p{L}.*?)\s+(\d+[.,]\d{2})\s*(?:₽|р\.?)?$/u,
      );
      const num = (value) => Number(value.replace(",", "."));
      if (inline || (qtyLine && itemName)) {
        const [, quantity, unitPrice, total] = inline
          ? inline.slice(1)
          : qtyLine;
        items.push({
          name: inline?.[1] ?? itemName,
          quantity: num(quantity),
          total: total
            ? num(total)
            : Math.round(num(quantity) * num(unitPrice) * 100) / 100,
        });
        itemName = "";
      } else if (single) {
        items.push({ name: single[1], quantity: 1, total: num(single[2]) });
        itemName = "";
      } else if (/\p{L}/u.test(line)) {
        itemName = line;
      }
    }
    return {
      shop,
      day: validDate(day) ? day : "",
      fiscal: fn && fd && fp ? `${fn}:${fd}:${fp}` : "",
      items,
    };
  }

  function validatePrices(payload) {
    if (payload?.version !== 1 || !Array.isArray(payload.prices))
      throw Error("Ожидается JSON с version: 1 и массивом prices");
    return payload.prices.map((row) => {
      if (
        !row ||
        !shops.includes(row.shop) ||
        typeof row.region !== "string" ||
        !row.region.trim() ||
        !/^\d+$/.test(String(row.productId)) ||
        !Number.isFinite(row.packQuantity) ||
        row.packQuantity <= 0 ||
        !Number.isFinite(row.price) ||
        row.price < 0 ||
        !validDate(row.date) ||
        (row.validUntil &&
          (!validDate(row.validUntil) || row.validUntil < row.date)) ||
        typeof row.conditions !== "string" ||
        !row.conditions.trim() ||
        typeof row.source !== "string"
      ) {
        throw Error("Проверь поля цены, упаковки, региона, даты и условий");
      }
      const source = new URL(row.source);
      if (source.protocol !== "https:" || source.username || source.password)
        throw Error("Укажи HTTPS-источник цены");
      return {
        ...row,
        region: row.region.trim(),
        productId: String(row.productId),
        source: source.href,
      };
    });
  }

  function missingBasket(plan, recipes, available) {
    const need = {};
    for (const [day, names] of plan) {
      for (const name of names) {
        for (const [id, quantity] of Object.entries(recipes[name] || {})) {
          const used = Math.min(
            quantity,
            Math.max(0, available(id, day) - (need[id]?.used || 0)),
          );
          const item = (need[id] ||= { used: 0, quantity: 0 });
          item.used = round(item.used + used);
          item.quantity = round(item.quantity + quantity - used);
        }
      }
    }
    return Object.entries(need)
      .filter(([, item]) => item.quantity > 0)
      .map(([id, item]) => ({ id, quantity: item.quantity }));
  }

  function compareBasket(
    basket,
    prices,
    region,
    today = date(),
    promotion = false,
  ) {
    return shops.map((shop) => {
      const rows = basket.map((item) => {
        const price = prices
          .filter(
            (row) =>
              row.shop === shop &&
              normalize(row.region) === normalize(region) &&
              row.productId === item.id &&
              row.date <= today &&
              addDays(row.date, 7) >= today &&
              (!row.validUntil || row.validUntil >= today) &&
              (promotion || row.conditions === "Без условий"),
          )
          .sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              Math.ceil(item.quantity / a.packQuantity) * a.price -
                Math.ceil(item.quantity / b.packQuantity) * b.price,
          )[0];
        return {
          ...item,
          price,
          packs: price
            ? Math.ceil(item.quantity / price.packQuantity - 1e-9)
            : null,
        };
      });
      return {
        shop,
        rows,
        total: rows.every((row) => row.price)
          ? rows.reduce(
              (sum, row) => sum + Math.round(row.price.price * 100) * row.packs,
              0,
            ) / 100
          : null,
      };
    });
  }

  function eat(name) {
    const extra = read("ration5-extra", { ready: {} });
    if (!(extra.ready[name] > 0)) return;
    extra.ready[name]--;
    const diary = root.rationDiary;
    const nutrients = root.rationNutrition?.(name);
    const food = [
      ...diary.food,
      {
        date: date(),
        name,
        kcal: nutrients?.[0] ?? null,
        protein: nutrients?.[1] ?? null,
      },
    ];
    store.commit({
      "ration5-extra": JSON.stringify(extra),
      "ration7-data": JSON.stringify({ ...diary, food }),
    });
    diary.food = food;
    root.document.dispatchEvent(new Event("change"));
  }

  root.Ration = {
    store,
    keys,
    read,
    clone,
    round,
    importBackup,
    date,
    validDate,
    addDays,
    stockAvailable,
    features,
    saveFeatures,
    normalize,
    parseReceipt,
    shops,
    validatePrices,
    missingBasket,
    compareBasket,
    eat,
  };
  if (typeof module !== "undefined") module.exports = root.Ration;
})(globalThis);
