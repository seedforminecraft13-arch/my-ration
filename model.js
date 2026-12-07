(function (root) {
  const keys = [
    "ration-v5-units",
    "ration5-extra",
    "ration7-data",
    "ration-start",
    "ration8-features",
  ];
  const storageKey = "ration8-local";
  const express = {
    Самокат: "https://samokat.ru/",
    "Яндекс Лавка": "https://lavka.yandex.ru/",
  };
  const shops = [
    "Дикси",
    "Пятёрочка",
    "Перекрёсток",
    "Магнит",
    ...Object.keys(express),
  ];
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
    commit(changes, replace = false, explicitInventory = false) {
      const current = this.all();
      let next = replace ? changes : { ...current, ...changes };
      if (
        !explicitInventory &&
        root.RationInventory &&
        (replace || "ration-v5-units" in changes || "ration7-data" in changes)
      ) {
        next = root.RationInventory.reconcile(replace ? next : current, next);
      }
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
        if (
          key === "ration-v5-units" &&
          Object.entries(value).some(
            ([field, amount]) =>
              /^s\d+$/.test(field) &&
              amount !== "" &&
              (!["number", "string"].includes(typeof amount) ||
                !Number.isFinite(Number(amount)) ||
                Number(amount) < 0),
          )
        ) {
          throw Error("Неверные остатки в копии");
        }
        if (key === "ration8-features") {
          if (value.manualPrices != null)
            validatePrices({ version: 1, prices: value.manualPrices });
          if (
            value.storeKeys != null &&
            (!Array.isArray(value.storeKeys) ||
              value.storeKeys.some((item) => typeof item !== "string"))
          )
            throw Error("Неверные торговые точки");
          if (value.physicalStores != null) {
            const { center, radius, selected } = value.physicalStores;
            const validPoint = (point) =>
              point &&
              Number.isFinite(point.lat) &&
              Number.isFinite(point.lon) &&
              Math.abs(point.lat) <= 90 &&
              Math.abs(point.lon) <= 180;
            if (
              typeof value.physicalStores !== "object" ||
              Array.isArray(value.physicalStores) ||
              (center != null &&
                (!validPoint(center) || typeof center.label !== "string")) ||
              (radius != null &&
                ![500, 1000, 2000, 3000, 5000].includes(radius)) ||
              (selected != null &&
                (!Array.isArray(selected) ||
                  selected.some(
                    (point) =>
                      !validPoint(point) ||
                      !shops.includes(point.chain) ||
                      typeof point.id !== "string" ||
                      typeof point.address !== "string" ||
                      typeof point.hours !== "string" ||
                      !Array.isArray(point.modes) ||
                      point.modes.some(
                        (mode) =>
                          !["retail", "pickup", "delivery"].includes(mode),
                      ),
                  )))
            ) {
              throw Error("Неверные данные сохранённых магазинов");
            }
          }
          if (value.region != null && typeof value.region !== "string")
            throw Error("Неверный регион");
          for (const [field, min, max] of [
            ["portions", 1, 10],
            ["radius", 0.1, 30],
            ["budget", 1, 100000],
            ["maxBudget", 1, 100000],
          ]) {
            if (
              value[field] != null &&
              (!Number.isFinite(value[field]) ||
                value[field] < min ||
                value[field] > max)
            )
              throw Error("Неверные настройки закупок");
          }
        }
        if (key === "ration8-features" && value.inventory != null) {
          const inventory = value.inventory;
          const arrayFields = ["batches", "places", "journal", "lists"];
          if (
            !inventory ||
            typeof inventory !== "object" ||
            Array.isArray(inventory) ||
            arrayFields.some((field) => !Array.isArray(inventory[field])) ||
            inventory.places.some(
              (name) => typeof name !== "string" || !name.trim(),
            ) ||
            inventory.batches.some(
              (batch) =>
                !batch ||
                typeof batch.id !== "string" ||
                typeof batch.productId !== "string" ||
                !Number.isFinite(batch.quantity) ||
                batch.quantity < 0 ||
                !inventory.places.includes(batch.place) ||
                typeof batch.addedAt !== "string" ||
                (batch.expiry && !validDate(batch.expiry)),
            ) ||
            inventory.lists.some(
              (list) =>
                !list ||
                typeof list.name !== "string" ||
                !Array.isArray(list.items),
            ) ||
            inventory.journal.some(
              (entry) => !entry || !Number.isFinite(Date.parse(entry.date)),
            ) ||
            ["products", "minimums", "manuals"].some(
              (field) =>
                !inventory[field] ||
                typeof inventory[field] !== "object" ||
                Array.isArray(inventory[field]),
            )
          ) {
            throw Error("Неверная структура партий и истории");
          }
        }
        if (key === "ration8-features")
          for (const field of [
            "preferences",
            "targetPrices",
            "enabledPromos",
            "favoriteProducts",
            "preferredStores",
            "customRecipes",
            "loyalty",
          ]) {
            if (
              value[field] != null &&
              (typeof value[field] !== "object" || Array.isArray(value[field]))
            ) {
              throw Error("Неверная структура настроек");
            }
          }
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

  const moscowDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  function date(day = new Date()) {
    return moscowDate.format(day);
  }

  function validDate(value) {
    return (
      typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value
    );
  }

  function addDays(value, count) {
    const day = new Date(value + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + count);
    return day.toISOString().slice(0, 10);
  }

  function stockView(day = date()) {
    const expiry = read("ration7-data", {}).expiry || {};
    const inventory = root.RationInventory?.inventory();
    const available = new Map();
    const tracked = new Set();
    for (const batch of inventory?.batches || []) {
      tracked.add(batch.productId);
      if (root.RationInventory.usable(batch, day))
        available.set(
          batch.productId,
          (available.get(batch.productId) || 0) + batch.quantity,
        );
    }
    return (id, quantity) => {
      const field = root.document?.getElementById("s" + id);
      if (!field || field.value === "") return false;
      if (tracked.has(String(id)))
        return (available.get(String(id)) || 0) + 0.00001 >= quantity;
      return (
        Number(field.value) + 0.00001 >= quantity &&
        (!expiry[id] || expiry[id] >= day)
      );
    };
  }
  function stockAvailable(id, quantity, day = date()) {
    return stockView(day)(id, quantity);
  }

  function features() {
    return {
      plan: {},
      favorites: {},
      equipment: {},
      region: "",
      budget: 1500,
      maxBudget: 1700,
      areaType: "metro",
      locality: "",
      radius: 3,
      storeKeys: [],
      loyalty: {},
      promotions: false,
      marketMode: "savings",
      purchaseMode: "auto",
      physicalStores: {},
      deliveryAddress: "",
      deliveryChecks: {},
      portions: 1,
      alternatives: false,
      productPreferences: {},
      receiptIdentities: {},
      stopPenalty: 50,
      targetPrices: {},
      enabledPromos: {},
      favoriteProducts: {},
      preferredStores: {},
      preferences: {},
      planMode: "balanced",
      planSerial: 0,
      planLocks: {},
      profile91: {},
      loggedMeals: {},
      customRecipes: {},
      theme: "dark",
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

  function receiptIdentityKey(shop, originalName) {
    // Preserve punctuation that can distinguish decimal values and package formats.
    return JSON.stringify([
      normalize(shop),
      originalName
        .normalize("NFC")
        .toLocaleLowerCase("ru")
        .trim()
        .replace(/\s+/g, " "),
    ]);
  }

  function receiptProductName(source) {
    return source
      .normalize("NFC")
      .replace(/^[\s:;·|.]+|[\s:;·|]+$/g, "")
      .replace(/\s+/g, " ")
      .replace(/^крупа\s+манная(?=\s|$)/i, "Манная крупа")
      .replace(/^(?:БЗМЖ\s+)?сыр\s+пл\.(?=\s|$)/i, "Сыр плавленый")
      .replace(/^мак\.\s*изд\.(?=\s|$)/i, "Макаронные изделия")
      .replace(/^масл\.\s*слив\.(?=\s|$)/i, "Масло сливочное")
      .replace(/^мол\.(?=\s+\d+(?:[.,]\d+)?\s*%)/i, "Молоко")
      .replace(
        /(\d(?:[.,]\d+)?)\s*(кг|мл|г|л)(?=$|\s|[),;])/gi,
        (_, amount, unit) => amount + " " + unit.toLowerCase(),
      );
  }

  const receiptAliases = {
    гречка: ["крупа гречневая", "гречневая крупа"],
    пшено: ["крупа пшенная", "пшенная крупа"],
    манка: ["манная крупа"],
    "сливочное масло": ["масло сливочное"],
    "плавленый сыр": ["сыр плавленый"],
    макароны: ["макаронные изделия"],
  };

  function receiptProductMatch(source, products) {
    const phrase = " " + normalize(receiptProductName(source)) + " ";
    const matches = Object.entries(products).filter(([, product]) => {
      const name = normalize(product.name);
      return (
        name &&
        [name, ...(receiptAliases[name] || [])].some((alias) =>
          phrase.includes(" " + alias + " "),
        )
      );
    });
    // Prefer a specific name over a broad one only when an explicit alias matched.
    const specific = matches.filter(([, product]) =>
      (receiptAliases[normalize(product.name)] || []).some((alias) =>
        phrase.includes(" " + alias + " "),
      ),
    );
    if (specific.length === 1 && matches.length > 1) {
      const [[id, product]] = specific;
      const aliases = receiptAliases[normalize(product.name)];
      if (
        matches.every(
          ([other, candidate]) =>
            other === id ||
            aliases.some((alias) =>
              (" " + alias + " ").includes(
                " " + normalize(candidate.name) + " ",
              ),
            ),
        )
      )
        return id;
    }
    return matches.length === 1 ? matches[0][0] : "";
  }

  function receiptPackQuantity(name, unit, packages, receiptUnit = "") {
    if (
      !Number.isInteger(packages) ||
      packages < 1 ||
      (receiptUnit && !/^шт\.?$/i.test(receiptUnit.trim()))
    )
      return null;
    const matches = [
      ...name.matchAll(
        /(?:^|\s)(\d+(?:[.,]\d+)?)\s*(кг|мл|г|л)(?=$|\s|[),;])/gi,
      ),
    ];
    if (matches.length !== 1) return null;
    const [, value, label] = matches[0];
    const scales = {
      г: ["mass", 1],
      кг: ["mass", 1000],
      мл: ["volume", 1],
      л: ["volume", 1000],
      "стак.": ["volume", 250],
    };
    const source = scales[label.toLowerCase()];
    const target = scales[unit];
    const amount = Number(value.replace(",", "."));
    return target && source[0] === target[0] && amount > 0
      ? round(((amount * source[1]) / target[1]) * packages)
      : null;
  }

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
    const total = text.match(
      /^(?:итого?|к оплате)\s*[:=]?\s*(\d+(?:[.,]\d{2}))/im,
    );
    const discount = text.match(
      /(?:скидка|выгода)(?:\s+по\s+карте)?\s*[:=]?\s*(-?\d+[.,]\d{2})/i,
    );
    const loyalty =
      /(?:карт[аеуы] (?:лояльности|покупателя)|по карте|бонус)/i.test(text);
    const items = [];
    let itemName = "";
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      const measure = line.match(
        /(\d+(?:[.,]\d+)?)\s*(кг|литр|л|шт\.?)\s*[xх×*]/i,
      );
      const comparable = measure
        ? line.replace(
            /(\d+(?:[.,]\d+)?)\s*(?:кг|литр|л|шт\.?)\s*(?=[xх×*])/i,
            "$1 ",
          )
        : line;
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
      const qtyLine = comparable.match(
        /^(\d+(?:[.,]\d+)?)\s*(?:[xх×*])\s*(\d+[.,]\d{2})\s*(?:[=~]?\s*(\d+[.,]\d{2}))?\s*(?:₽|р\.?)?$/i,
      );
      const inline = comparable.match(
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
          listedUnitPrice: num(unitPrice),
          ...(measure
            ? {
                measure: measure[2]
                  .toLowerCase()
                  .replace(/^литр$/, "л")
                  .replace(/^шт\.?$/, "шт."),
              }
            : {}),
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
      ...(discount
        ? { discount: Math.abs(Number(discount[1].replace(",", "."))) }
        : {}),
      ...(loyalty ? { loyalty } : {}),
      ...(total ? { declaredTotal: Number(total[1].replace(",", ".")) } : {}),
    };
  }

  function scoreReceiptReading(reading) {
    const found = parseReceipt(reading.text);
    const total = found.items.reduce((sum, item) => sum + item.total, 0);
    const hasTotal = Number.isFinite(found.declaredTotal);
    const balanced =
      hasTotal &&
      found.items.length > 0 &&
      (Math.abs(total - found.declaredTotal) < 0.02 ||
        (found.discount > 0 &&
          Math.abs(total - found.discount - found.declaredTotal) < 0.02));
    const confidence = Number.isFinite(reading.confidence)
      ? reading.confidence
      : 0;
    return {
      retry: !found.items.length || confidence < 70 || (hasTotal && !balanced),
      score:
        (balanced ? 200 : 0) +
        Math.min(found.items.length, 20) * 5 +
        (found.fiscal ? 8 : 0) +
        confidence / 10,
    };
  }

  function fiscalQR(value) {
    const params = new URLSearchParams(value.trim());
    const t = params.get("t"),
      s = params.get("s"),
      fn = params.get("fn"),
      document = params.get("i"),
      fp = params.get("fp"),
      type = params.get("n");
    if (
      !/^\d{8}T\d{4}(?:\d{2})?$/.test(t || "") ||
      !/^\d{1,9}\.\d{2}$/.test(s || "") ||
      !/^\d{16}$/.test(fn || "") ||
      !/^\d{1,12}$/.test(document || "") ||
      !/^\d{1,12}$/.test(fp || "") ||
      type !== "1"
    )
      throw Error("QR-код не похож на чек покупки.");
    const day = t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6, 8);
    if (!validDate(day)) throw Error("Некорректная дата в QR-коде.");
    return { day, total: Number(s), fiscal: [fn, document, fp].join(":") };
  }

  function structuredReceipt(input) {
    const row =
      input?.document?.receipt ||
      input?.receipt ||
      input?.ticket?.document?.receipt ||
      input;
    if (
      !row ||
      (row.operationType != null && Number(row.operationType) !== 1) ||
      !Array.isArray(row.items) ||
      !row.items.length ||
      row.items.length > 300
    )
      throw Error("Ожидается JSON электронного чека продажи");
    const amount = (value) =>
      Number.isSafeInteger(value) && value >= 0 ? value / 100 : null;
    const items = row.items.map((item) => {
      if (
        !item ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        item.name.length > 200 ||
        !(Number(item.quantity) > 0) ||
        !Number.isFinite(Number(item.quantity)) ||
        amount(item.sum) === null
      )
        throw Error("Неверная позиция электронного чека");
      return {
        name: item.name,
        quantity: Number(item.quantity),
        total: amount(item.sum),
        measure: typeof item.unit === "string" ? item.unit.slice(0, 20) : "",
        listedUnitPrice: amount(item.price),
      };
    });
    const parsedDate =
      typeof row.dateTime === "string" ? row.dateTime.slice(0, 10) : "";
    const fiscal = [
      row.fiscalDriveNumber,
      row.fiscalDocumentNumber,
      row.fiscalSign,
    ];
    const merchant =
      [row.user, row.shop].find((item) => typeof item === "string") || "";
    const chain = shops.find((name) =>
      normalize(merchant).includes(normalize(name)),
    );
    return {
      shop: chain || merchant.slice(0, 100),
      day: validDate(parsedDate) ? parsedDate : "",
      fiscal: fiscal.every((value) => /^\d+$/.test(String(value)))
        ? fiscal.join(":")
        : "",
      items,
      declaredTotal: amount(row.totalSum),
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
      const channel = row.channel || "city";
      if (
        !["city", "delivery", "pickup", "retail"].includes(channel) ||
        (Object.hasOwn(express, row.shop) &&
          !["delivery", "city"].includes(channel)) ||
        (row.deliveryZone != null &&
          (channel !== "delivery" ||
            typeof row.deliveryZone !== "string" ||
            !/^[a-z0-9_-]{1,80}$/i.test(row.deliveryZone))) ||
        (row.offerAudience != null &&
          !["all", "personal", "new"].includes(row.offerAudience)) ||
        (["retail", "pickup"].includes(channel) &&
          (!row.storeId || !row.address)) ||
        (row.receivedAt &&
          (!/^\d{4}-\d{2}-\d{2}T/.test(row.receivedAt) ||
            !Number.isFinite(Date.parse(row.receivedAt)))) ||
        (row.size != null &&
          (!(row.size > 0) ||
            !Number.isFinite(row.size) ||
            !["г", "кг", "мл", "л", "шт.", "уп."].includes(row.unit))) ||
        (row.lat != null &&
          (!Number.isFinite(row.lat) || Math.abs(row.lat) > 90)) ||
        (row.lon != null &&
          (!Number.isFinite(row.lon) || Math.abs(row.lon) > 180)) ||
        (row.substitutes != null &&
          (Array.isArray(row.substitutes) ||
            typeof row.substitutes !== "object" ||
            Object.entries(row.substitutes).some(
              ([id, amount]) =>
                !/^\d+$/.test(id) || !Number.isFinite(amount) || amount <= 0,
            )))
      ) {
        throw Error("Проверь данные торговой точки, фасовки и замен");
      }
      for (const key of [
        "storeId",
        "address",
        "metro",
        "district",
        "county",
        "name",
        "sku",
        "brand",
        "variant",
      ]) {
        if (
          row[key] != null &&
          (typeof row[key] !== "string" || row[key].length > 250)
        )
          throw Error("Неверное поле: " + key);
      }
      if (
        row.allergens != null &&
        (!Array.isArray(row.allergens) ||
          row.allergens.length > 40 ||
          row.allergens.some(
            (name) =>
              typeof name !== "string" || !name.trim() || name.length > 80,
          ))
      )
        throw Error("Неверные данные об аллергенах");
      if (row.barcode != null && !/^\d{8,14}$/.test(row.barcode))
        throw Error("Неверный штрихкод");
      if (row.service != null) {
        const { fee, assembly, minimum, freeFrom, promo } = row.service;
        if (
          ![fee, assembly, minimum].every(
            (part) => Number.isFinite(part) && part >= 0,
          ) ||
          (freeFrom != null && (!Number.isFinite(freeFrom) || freeFrom < 0)) ||
          (promo != null &&
            (!promo ||
              typeof promo.code !== "string" ||
              !promo.code.trim() ||
              !Number.isFinite(promo.discount) ||
              promo.discount < 0 ||
              !Number.isFinite(promo.minimum) ||
              promo.minimum < 0 ||
              !validDate(promo.validUntil) ||
              (promo.audience != null &&
                !["all", "personal", "new"].includes(promo.audience))))
        )
          throw Error("Неверные условия доставки или самовывоза");
      }
      const source = new URL(row.source);
      if (source.protocol !== "https:" || source.username || source.password)
        throw Error("Укажи HTTPS-источник цены");
      return {
        ...row,
        channel,
        region: row.region.trim(),
        productId: String(row.productId),
        source: source.href,
      };
    });
  }

  function missingBasket(plan, recipes, available, reserve) {
    const need = {};
    for (const [day, names] of plan) {
      for (const meal of names) {
        const { name, portions } =
          typeof meal === "string" ? { name: meal, portions: 1 } : meal;
        for (const [id, perPortion] of Object.entries(recipes[name] || {})) {
          const quantity = perPortion * portions;
          const used = reserve
            ? reserve(id, quantity, day)
            : Math.min(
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

  function undoReceipt(id) {
    const state = features();
    const record = state.receipts.find((item) => item.id === id);
    if (!record?.stockChanges)
      throw Error("Для этого чека нет данных о движении остатков");
    const stock = read("ration-v5-units", {});
    const diary = read("ration7-data", { prices: [] });
    for (const [key, movement] of Object.entries(record.stockChanges)) {
      const custom = key.startsWith("custom:");
      if (
        (!custom && !/^s\d+$/.test(key)) ||
        !Number.isFinite(movement.quantity) ||
        movement.quantity <= 0
      ) {
        throw Error("Неверные данные движения");
      }
      const product = custom && state.customStock[key.slice(7)];
      const current = custom ? product?.quantity : stock[key];
      if (
        current == null ||
        current === "" ||
        !Number.isFinite(Number(current)) ||
        Number(current) + 1e-8 < movement.quantity
      ) {
        throw Error(
          "Часть продуктов уже использована. Сначала сверьте остатки в холодильнике.",
        );
      }
      const next = round(Number(current) - movement.quantity);
      if (custom) product.quantity = next;
      else stock[key] = movement.unknown && !next ? "" : String(next);
    }
    state.receipts = state.receipts.filter((item) => item.id !== id);
    diary.prices = diary.prices.filter((entry) => entry.receiptId !== id);
    store.commit({
      "ration-v5-units": JSON.stringify(stock),
      "ration7-data": JSON.stringify(diary),
      "ration8-features": JSON.stringify(state),
    });
  }

  function eat(name) {
    const extra = read("ration5-extra", { ready: {} });
    if (!(extra.ready[name] > 0)) return;
    const tracked =
      extra.history?.filter(
        (item) =>
          item.n === name && item.operationId && (item.eaten || 0) < item.q,
      ) || [];
    const portions = tracked.reduce(
      (sum, item) => sum + item.q - (item.eaten || 0),
      0,
    );
    if (tracked.length && extra.ready[name] <= portions)
      tracked[0].eaten = (tracked[0].eaten || 0) + 1;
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
    stockView,
    features,
    saveFeatures,
    normalize,
    parseReceipt,
    receiptProductName,
    receiptProductMatch,
    receiptIdentityKey,
    scoreReceiptReading,
    receiptPackQuantity,
    structuredReceipt,
    fiscalQR,
    shops,
    express,
    validatePrices,
    missingBasket,
    compareBasket,
    eat,
    undoReceipt,
  };
  if (typeof module !== "undefined") module.exports = root.Ration;
})(globalThis);
