(function (root) {
  const R = root.Ration || require("./model.js");
  const stockKey = "ration-v5-units";
  const featureKey = "ration8-features";
  const DEFAULT_PLACES = ["Холодильник", "Морозилка", "Шкаф"];
  const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    Date.now().toString(36) + Math.random().toString(36).slice(2);
  const parse = (container, key, fallback) =>
    container[key] == null ? fallback : JSON.parse(container[key]);

  function empty() {
    return {
      batches: [],
      products: {},
      places: [...DEFAULT_PLACES],
      minimums: {},
      journal: [],
      lists: [],
      manuals: {},
    };
  }

  function inventory(state = R.features()) {
    return { ...empty(), ...state.inventory };
  }

  function usable(batch, day = R.date()) {
    return batch.quantity > 0 && (!batch.expiry || batch.expiry >= day);
  }

  function available(data, id, day = R.date()) {
    return R.round(
      data.batches
        .filter((row) => row.productId === id && usable(row, day))
        .reduce((sum, row) => sum + row.quantity, 0),
    );
  }

  function fefo(a, b) {
    return (
      (a.expiry || "9999-12-31").localeCompare(b.expiry || "9999-12-31") ||
      Number(!!b.openedAt) - Number(!!a.openedAt) ||
      a.addedAt.localeCompare(b.addedAt)
    );
  }

  function batch(productId, quantity, options = {}) {
    return {
      id: uid(),
      productId,
      quantity: R.round(quantity),
      place: "Шкаф",
      expiry: "",
      addedAt: new Date().toISOString(),
      openedAt: "",
      frozenAt: "",
      thawedAt: "",
      unitCost: null,
      ...options,
    };
  }

  function journal(data, type, before, after, quantity, note = "") {
    const record = {
      id: uid(),
      type,
      productId: (after || before).productId,
      batchId: (after || before).id,
      date: new Date().toISOString(),
      before: before && { ...before },
      after: after && { ...after },
      quantity,
      note,
      unitCost: (before || after).unitCost,
    };
    data.journal.push(record);
    return record;
  }

  function remove(data, id, amount, type, predicate = () => true) {
    const matching = data.batches
      .filter(
        (row) => row.productId === id && row.quantity > 0 && predicate(row),
      )
      .sort(fefo);
    let remaining = amount;
    for (const row of matching) {
      if (remaining <= 0) break;
      const used = Math.min(row.quantity, remaining);
      const before = { ...row };
      row.quantity = R.round(row.quantity - used);
      remaining = R.round(remaining - used);
      journal(data, type, before, row, used);
    }
    return remaining;
  }

  function reconcile(previous, next) {
    const stock = parse(next, stockKey, {});
    const original = parse(previous, stockKey, {});
    const state = parse(next, featureKey, {});
    const data = inventory(state);
    const policy = parse(next, "ration7-data", {});
    const oldDiary = parse(previous, "ration7-data", {});
    const oldHistory = parse(previous, "ration5-extra", {}).history || [];
    const currentHistory = parse(next, "ration5-extra", {}).history || [];
    const type =
      currentHistory.length > oldHistory.length
        ? "cook"
        : currentHistory.length < oldHistory.length
          ? "cook-undo"
          : "adjust";
    const receipt = state.receipts?.at(-1);
    const isReceipt =
      receipt?.stockChanges &&
      !parse(previous, featureKey, {}).receipts?.some(
        ({ id }) => id === receipt.id,
      );
    for (const [field, raw] of Object.entries(stock)) {
      if (!/^s\d+$/.test(field)) continue;
      const id = field.slice(1);
      const amount = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(amount) || amount < 0) continue;
      const tracked = data.batches.filter((row) => row.productId === id);
      for (const row of tracked) {
        if (row.legacy && row.expiry === (oldDiary.expiry?.[id] || ""))
          row.expiry = policy.expiry?.[id] || "";
      }
      const baseline = tracked.reduce((sum, row) => sum + row.quantity, 0);
      if (
        !tracked.length &&
        amount > 0 &&
        (!Object.hasOwn(original, field) || original[field] === raw)
      ) {
        data.batches.push(
          batch(id, amount, {
            legacy: true,
            expiry: policy.expiry?.[id] || "",
          }),
        );
        continue;
      }
      const delta = R.round(amount - baseline);
      if (delta > 0) {
        const receiptLines =
          isReceipt && receipt.stockChanges[field]
            ? policy.prices.filter(
                (line) =>
                  line.receiptId === receipt.id && line.productId === id,
              )
            : [];
        const cooking =
          type === "cook-undo" ? oldHistory.at(-1)?.operationId : null;
        const consumed = cooking
          ? data.journal.filter(
              (entry) =>
                entry.operationId === cooking &&
                entry.productId === id &&
                entry.type === "cook",
            )
          : [];
        if (
          consumed.length &&
          R.round(consumed.reduce((sum, row) => sum + row.quantity, 0)) ===
            delta
        ) {
          for (const movement of consumed) {
            const row = data.batches.find(
              (item) => item.id === movement.batchId,
            );
            if (!row) continue;
            const before = { ...row };
            row.quantity = R.round(row.quantity + movement.quantity);
            movement.reversed = true;
            journal(data, "cook-undo", before, row, movement.quantity);
          }
        } else if (
          receiptLines.length &&
          R.round(
            receiptLines.reduce((sum, line) => sum + line.stockAmount, 0),
          ) === delta
        ) {
          for (const line of receiptLines) {
            const row = batch(id, line.stockAmount, {
              unitCost: line.unitPrice,
              receiptId: receipt.id,
            });
            data.batches.push(row);
            journal(data, "receive", null, row, row.quantity);
          }
        } else {
          const row = batch(id, delta, {
            legacy: true,
            expiry: policy.expiry?.[id] || "",
          });
          data.batches.push(row);
          journal(
            data,
            type === "cook-undo" ? type : "receive",
            null,
            row,
            delta,
          );
        }
      } else if (delta < 0) {
        const removedReceipt = parse(previous, featureKey, {}).receipts?.find(
          (old) =>
            old.stockChanges &&
            !state.receipts?.some(({ id }) => id === old.id),
        );
        const count = data.journal.length;
        const left = remove(
          data,
          id,
          -delta,
          type === "cook" ? "cook" : removedReceipt ? "receipt-undo" : "adjust",
          (row) =>
            type === "cook"
              ? usable(row)
              : removedReceipt
                ? row.receiptId === removedReceipt.id
                : true,
        );
        if (left > 1e-8)
          throw Error(
            removedReceipt
              ? "Эта партия чека уже частично использована."
              : "Недостаточно доступных запасов.",
          );
        if (type === "cook" && currentHistory.at(-1)?.operationId) {
          for (const movement of data.journal.slice(count))
            movement.operationId = currentHistory.at(-1).operationId;
        }
      }
    }
    for (const [key, product] of Object.entries(state.customStock || {})) {
      if (
        !product ||
        !Number.isFinite(product.quantity) ||
        product.quantity < 0
      )
        continue;
      const id = "receipt-local:" + key;
      data.products[id] = {
        name: product.name,
        unit: product.unit,
        section: "Из чеков",
        purchaseQuantity: 1,
      };
      const current = data.batches
        .filter((row) => row.productId === id)
        .reduce((sum, row) => sum + row.quantity, 0);
      const delta = R.round(product.quantity - current);
      if (delta > 0) {
        const receiptLines = isReceipt
          ? policy.prices.filter(
              (line) =>
                line.receiptId === receipt.id &&
                !line.productId &&
                !line.expenseOnly &&
                R.normalize(line.name) === key,
            )
          : [];
        const byReceipt =
          receiptLines.length > 0 &&
          R.round(
            receiptLines.reduce((sum, line) => sum + line.stockAmount, 0),
          ) === delta;
        const added = byReceipt
          ? receiptLines.map((line) =>
              batch(id, line.stockAmount, {
                unitCost: line.unitPrice,
                receiptId: receipt.id,
              }),
            )
          : [batch(id, delta, { legacy: true })];
        for (const row of added) {
          data.batches.push(row);
          journal(data, "receive", null, row, row.quantity);
        }
      } else if (delta < 0) {
        const removed = parse(previous, featureKey, {}).receipts?.find(
          (old) =>
            old.stockChanges &&
            !state.receipts?.some(({ id }) => id === old.id),
        );
        const left = remove(
          data,
          id,
          -delta,
          removed ? "receipt-undo" : "adjust",
          (row) => !removed || row.receiptId === removed.id,
        );
        if (left > 1e-8)
          throw Error("Эта партия чека уже частично использована.");
      }
    }
    state.inventory = data;
    next[featureKey] = JSON.stringify(state);
    return next;
  }

  function commit(data, ids) {
    const state = R.features();
    const stock = R.read(stockKey, { __units: 5 });
    for (const id of ids) {
      if (id.startsWith("receipt-local:")) {
        const custom = state.customStock[id.slice("receipt-local:".length)];
        if (custom)
          custom.quantity = R.round(
            data.batches
              .filter((row) => row.productId === id)
              .reduce((sum, row) => sum + row.quantity, 0),
          );
      }
      if (!/^\d+$/.test(id)) continue;
      stock["s" + id] = String(
        R.round(
          data.batches
            .filter((row) => row.productId === id)
            .reduce((sum, row) => sum + row.quantity, 0),
        ),
      );
    }
    R.store.commit(
      {
        [stockKey]: JSON.stringify(stock),
        [featureKey]: JSON.stringify({ ...state, inventory: data }),
      },
      false,
      true,
    );
    for (const id of ids) {
      const field = root.document?.getElementById("s" + id);
      if (field) field.value = stock["s" + id];
    }
  }

  function receive(entries) {
    const data = inventory();
    const touched = new Set();
    for (const entry of entries) {
      if (
        !Number.isFinite(entry.quantity) ||
        entry.quantity <= 0 ||
        !data.places.includes(entry.place) ||
        (entry.expiry && !R.validDate(entry.expiry))
      )
        throw Error("Проверьте количество, место и срок годности.");
      if (entry.name) {
        data.products[entry.productId] = {
          name: entry.name,
          unit: entry.unit,
          barcode: entry.barcode,
          attribution: entry.attribution,
          section: entry.section,
          purchaseQuantity: entry.purchaseQuantity || 1,
        };
      }
      const row = batch(entry.productId, entry.quantity, {
        place: entry.place,
        expiry: entry.expiry,
        frozenAt: entry.place === "Морозилка" ? R.date() : "",
        unitCost: entry.unitCost ?? null,
      });
      data.batches.push(row);
      journal(data, "receive", null, row, row.quantity);
      touched.add(entry.productId);
    }
    commit(data, touched);
  }

  function change(id, action, details = {}) {
    const data = inventory();
    const row = data.batches.find((item) => item.id === id);
    if (!row || (row.quantity <= 0 && action !== "count"))
      throw Error("Партия недоступна.");
    const before = { ...row };
    let movement = 0;
    if (["use", "waste", "count"].includes(action)) {
      if (
        !Number.isFinite(details.quantity) ||
        details.quantity < 0 ||
        (action !== "count" &&
          (details.quantity <= 0 || details.quantity > row.quantity))
      )
        throw Error("Проверьте количество.");
      const next =
        action === "count" ? details.quantity : row.quantity - details.quantity;
      movement = R.round(Math.abs(row.quantity - next));
      row.quantity = R.round(next);
    } else if (action === "open") row.openedAt = R.date();
    else if (action === "freeze") {
      row.place = "Морозилка";
      row.frozenAt = R.date();
      row.thawedAt = "";
    } else if (action === "thaw") {
      row.place = "Холодильник";
      row.thawedAt = R.date();
    } else if (action === "move") {
      if (!data.places.includes(details.place))
        throw Error("Неизвестное место.");
      row.place = details.place;
    } else if (action === "expiry") {
      if (details.expiry && !R.validDate(details.expiry))
        throw Error("Неверная дата.");
      row.expiry = details.expiry;
      row.legacy = false;
    } else throw Error("Неизвестное действие.");
    journal(data, action, before, row, movement);
    commit(data, [row.productId]);
  }

  function undo(id) {
    const data = inventory();
    const record = data.journal.find((item) => item.id === id);
    if (
      !record ||
      record.undone ||
      ["cook", "cook-undo", "receipt-undo"].includes(record.type)
    )
      throw Error("Эта операция отменяется из её исходного раздела.");
    const index = data.batches.findIndex((row) => row.id === record.batchId);
    if (
      index === -1 ||
      JSON.stringify(data.batches[index]) !== JSON.stringify(record.after) ||
      (record.type === "receive" && record.after?.receiptId)
    )
      throw Error("Партия уже изменилась. Используйте инвентаризацию.");
    if (record.before) data.batches[index] = record.before;
    else data.batches.splice(index, 1);
    record.undone = true;
    commit(data, [record.productId]);
  }

  function simulate(data) {
    const rows = data.batches.map((row) => ({ ...row })).sort(fefo);
    return {
      reserve(id, needed, day) {
        let used = 0;
        for (const row of rows) {
          if (used >= needed) break;
          if (row.productId !== id || !usable(row, day)) continue;
          const part = R.round(Math.min(row.quantity, needed - used));
          used = R.round(used + part);
          row.quantity = R.round(row.quantity - part);
        }
        return used;
      },
      available(id, day) {
        return available({ batches: rows }, id, day);
      },
    };
  }

  function reorder(data) {
    return Object.entries(data.minimums)
      .map(([id, min]) => ({
        id,
        quantity: R.round(Math.max(0, min - available(data, id))),
      }))
      .filter(({ quantity }) => quantity > 0);
  }

  function wasteStats(data) {
    const days = new Map();
    for (const row of data.journal) {
      if (row.undone || !["waste", "use", "cook"].includes(row.type)) continue;
      if (row.reversed) continue;
      const key = R.date(new Date(row.date));
      const day = days.get(key) || {
        date: key,
        used: 0,
        wasted: 0,
        cost: 0,
        priced: 0,
      };
      if (row.type === "waste") {
        day.wasted++;
        if (Number.isFinite(row.unitCost)) {
          day.cost += row.unitCost * row.quantity;
          day.priced++;
        }
      } else day.used++;
      days.set(key, day);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  const conversions = {
    г: ["масса", 1],
    кг: ["масса", 1000],
    мл: ["объём", 1],
    л: ["объём", 1000],
    стак: ["объём", 250],
    "ст. л.": ["объём", 15],
    "ч. л.": ["объём", 5],
    "шт.": ["штуки", 1],
  };
  function convert(quantity, from, to) {
    if (from === to) return quantity;
    const a = conversions[from],
      b = conversions[to];
    return a && b && a[0] === b[0] ? R.round((quantity * a[1]) / b[1]) : null;
  }

  root.RationInventory = {
    inventory,
    reconcile,
    available,
    usable,
    fefo,
    receive,
    change,
    undo,
    reorder,
    simulate,
    wasteStats,
    convert,
    uid,
    commit,
  };
  if (typeof module !== "undefined") module.exports = root.RationInventory;
})(globalThis);
