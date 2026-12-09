(() => {
  const { $, products, element, picker, button, money } = RationUI;
  const R = Ration,
    I = RationInventory;
  const root = $("inventory9");
  const waste = $("waste9");
  const number = (value, min = 0) =>
    element("input", null, {
      type: "number",
      min,
      step: "any",
      required: true,
      value,
    });
  const label = (title, input) => {
    const node = element("label", title);
    node.append(input);
    return node;
  };
  const names = (data) => ({ ...data.products, ...products });
  const group = (title, ...children) => {
    const node = element("section");
    node.append(element("h2", title), ...children);
    return node;
  };
  const status = element("p", null, { role: "status" });
  const batchList = element("div");
  const listArea = element("div");
  const history = element("details");
  const inputSearch = element("input", null, {
    type: "search",
    placeholder: "Найти продукт или партию",
  });
  const placeFilter = picker([["", "Все места"]], "", "Фильтр по месту");
  const urgency = element("div", null, { className: "segments stock-urgency" });
  urgency.setAttribute("role", "group");
  urgency.setAttribute("aria-label", "Сроки хранения");
  let urgencyFilter = "all";
  for (const [mode, title] of [
    ["all", "Все"],
    ["soon", "Скоро срок"],
    ["expired", "Просрочено"],
  ]) {
    const control = button(title, () => {
      urgencyFilter = mode;
      render();
    });
    control.dataset.mode = mode;
    urgency.append(control);
  }
  const allItems = () =>
    Object.entries(names(I.inventory())).sort((a, b) =>
      a[1].name.localeCompare(b[1].name, "ru"),
    );
  const catalog = () =>
    allItems().map(([id, { name, unit }]) => [id, name + " · " + unit]);
  const form = element("form");
  const newItem = element("input", null, {
    maxLength: 100,
    placeholder: "Например, кефир",
  });
  const barcode = element("input", null, {
    inputMode: "numeric",
    maxLength: 14,
    placeholder: "8–14 цифр",
  });
  const unit = picker(
    [
      ["шт.", "Штуки"],
      ["г", "Граммы"],
      ["кг", "Килограммы"],
      ["мл", "Миллилитры"],
      ["л", "Литры"],
      ["уп.", "Упаковки"],
    ],
    "шт.",
    "Единица хранения",
  );
  const sectionName = element("input", null, {
    maxLength: 60,
    placeholder: "Например, молочные продукты",
  });
  const purchase = number(1, 0.0001);
  const known = picker([["", "Новый продукт"], ...catalog()], "", "Товар");
  const amount = number(1, 0.0001);
  const cost = element("input", null, { type: "number", min: 0, step: 0.01 });
  const inputUnit = picker(
    [
      ["storage", "Единицы хранения"],
      ["package", "Покупные упаковки"],
      ["г", "г"],
      ["кг", "кг"],
      ["мл", "мл"],
      ["л", "л"],
      ["шт.", "шт."],
    ],
    "storage",
    "Единица ввода",
  );
  const expiry = element("input", null, { type: "date" });
  const place = picker(
    I.inventory().places.map((name) => [name, name]),
    "Холодильник",
    "Место хранения",
  );
  const preview = element("video", null, {
    hidden: true,
    muted: true,
    playsInline: true,
    autoplay: true,
  });
  const buffer = [];
  const queue = element("ul");
  let reader;
  let readerReady;
  let scannerGeneration = 0;
  let lookupName = "";
  let lookupBarcode = "";
  const result = (fn) => {
    try {
      fn();
      status.textContent = "Сохранено.";
      RationUI.animateConfirmation(status);
    } catch (error) {
      status.textContent = error.message;
    }
  };
  function localBarcode() {
    lookupName = "";
    lookupBarcode = "";
    const code = barcode.value.trim();
    const found = allItems().find(([, item]) => item.barcode === code);
    if (found) {
      known.value = found[0];
      known.dispatchEvent(new Event("change"));
      status.textContent = "Найдено в локальном справочнике: " + found[1].name;
    }
    return !!found;
  }
  barcode.addEventListener("change", localBarcode);
  const lookup = button("Найти по штрихкоду", async () => {
    if (localBarcode()) return;
    const code = barcode.value.trim();
    if (!/^\d{8,14}$/.test(code)) {
      status.textContent = "Введите 8–14 цифр штрихкода.";
      return;
    }
    lookup.disabled = true;
    status.textContent = "Поиск в Open Food Facts…";
    try {
      const response = await fetch(
        "https://world.openfoodfacts.org/api/v2/product/" +
          code +
          ".json?fields=product_name,product_name_ru",
        {
          signal: AbortSignal.timeout(9000),
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      if (!response.ok) throw Error();
      const { product } = await response.json();
      const name = product?.product_name_ru || product?.product_name;
      if (typeof name !== "string" || !name.trim()) throw Error();
      if (barcode.value.trim() !== code) return;
      known.value = "";
      newItem.value = name.slice(0, 100);
      lookupName = newItem.value;
      lookupBarcode = code;
      status.textContent =
        "Найдено в Open Food Facts. Проверьте название и заполните фасовку.";
    } catch {
      status.textContent =
        "Сервис недоступен или товар не найден. Можно добавить его вручную.";
    } finally {
      lookup.disabled = false;
    }
  });
  const stop = button("Остановить камеру", stopScanner);
  stop.hidden = true;
  function stopScanner() {
    scannerGeneration++;
    reader?.reset();
    preview.hidden = true;
    stop.hidden = true;
  }
  async function loadScanner() {
    if (!window.ZXing) {
      readerReady ||= new Promise((resolve, reject) => {
        const script = element("script", null, {
          src: "./vendor/zxing.min.js",
        });
        script.onload = resolve;
        script.onerror = () => {
          readerReady = undefined;
          script.remove();
          reject(Error());
        };
        document.head.append(script);
      });
      await readerReady;
    }
  }
  const barcodePhoto = element("input", null, {
    type: "file",
    accept: "image/*",
  });
  barcodePhoto.onchange = async () => {
    const file = barcodePhoto.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      if (file.size > 25000000) throw Error();
      await loadScanner();
      const decoder = new ZXing.BrowserMultiFormatReader();
      try {
        const result = await decoder.decodeFromImageUrl(url);
        barcode.value = result.getText();
        if (!localBarcode())
          status.textContent =
            "Код считан. Найдите товар или добавьте вручную.";
      } finally {
        decoder.reset();
      }
    } catch {
      status.textContent =
        "Код на фото не найден. Попробуйте другое фото или ручной ввод.";
    } finally {
      URL.revokeObjectURL(url);
      barcodePhoto.value = "";
    }
  };
  const scan = button("Сканировать камерой", async () => {
    stopScanner();
    const token = scannerGeneration;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error();
      await loadScanner();
      if (token !== scannerGeneration) return;
      reader = new ZXing.BrowserMultiFormatReader();
      preview.hidden = false;
      stop.hidden = false;
      await reader.decodeFromVideoDevice(undefined, preview, (found) => {
        if (!found || token !== scannerGeneration) return;
        barcode.value = found.getText();
        stopScanner();
        if (!localBarcode())
          status.textContent =
            "Код считан. Найдите товар или добавьте вручную.";
      });
    } catch {
      if (token === scannerGeneration) {
        stopScanner();
        status.textContent = "Камера недоступна. Введите штрихкод вручную.";
      }
    }
  });
  addEventListener("hashchange", () => {
    if (location.hash !== "#stockpage") stopScanner();
  });
  addEventListener("pagehide", stopScanner);

  function entry() {
    const data = I.inventory();
    const code = barcode.value.trim();
    if (code && !/^\d{8,14}$/.test(code)) throw Error("Проверьте штрихкод.");
    const matching = allItems().find(
      ([, record]) => code && record.barcode === code,
    );
    const found = known.value || matching?.[0];
    const info = names(data)[found];
    const newName = newItem.value.trim();
    if (!found && !newName) throw Error("Выберите товар или введите название.");
    const storage = info?.unit || unit.value;
    const count = Number(amount.value);
    const packaging = Number(purchase.value);
    const converted =
      inputUnit.value === "storage"
        ? count
        : inputUnit.value === "package"
          ? count * (info?.purchaseQuantity || packaging)
          : I.convert(count, inputUnit.value, storage);
    if (!(converted > 0) || !Number.isFinite(converted))
      throw Error("Нельзя преобразовать эти единицы.");
    return {
      productId: found || "local-" + I.uid(),
      name: found ? null : newName,
      barcode: code,
      unit: storage,
      section: sectionName.value.trim() || "Прочее",
      purchaseQuantity: packaging,
      attribution:
        lookupBarcode === code && lookupName === newName ? "off" : null,
      expiry: expiry.value,
      place: place.value,
      quantity: converted,
      unitCost: cost.value === "" ? null : Number(cost.value) / converted,
    };
  }

  const queueButton = button("В очередь", () => {
    if (!form.reportValidity()) return;
    result(() => {
      const row = entry();
      buffer.push(row);
      const li = element(
        "li",
        (row.name || names(I.inventory())[row.productId].name) +
          " × " +
          row.quantity,
      );
      li.append(
        " ",
        button("Убрать", () => {
          buffer.splice(buffer.indexOf(row), 1);
          li.remove();
        }),
      );
      queue.append(li);
      newItem.value = "";
      barcode.value = "";
      status.textContent = "Позиция добавлена в очередь.";
    });
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    result(() => {
      I.receive(buffer.length ? buffer : [entry()]);
      buffer.length = 0;
      queue.replaceChildren();
      newItem.value = "";
      barcode.value = "";
      amount.value = 1;
    });
  };
  for (const [name, input] of [
    ["Из справочника", known],
    ["Новый товар", newItem],
    ["Штрихкод", barcode],
    ["Единица хранения", unit],
    ["Отдел магазина", sectionName],
    ["Единиц хранения в покупной упаковке", purchase],
    ["Количество", amount],
    ["Единица ввода", inputUnit],
    ["Стоимость этой партии, ₽", cost],
    ["Место хранения", place],
    ["Срок с маркировки", expiry],
  ])
    form.append(label(name, input));
  form.append(
    scan,
    lookup,
    label("Штрихкод из фото", barcodePhoto),
    stop,
    preview,
    queueButton,
    element("button", "Сохранить партии", { type: "submit" }),
    queue,
    element("p", "Подсказки по названию: ", { className: "muted" }),
  );
  form.lastElementChild.append(
    element("a", "Open Food Facts", {
      href: "https://world.openfoodfacts.org/",
      rel: "noopener noreferrer",
      target: "_blank",
    }),
  );

  const newPlace = element("input", null, {
    maxLength: 40,
    placeholder: "Новое место хранения",
  });
  const minimumProduct = picker(
    catalog(),
    "",
    "Продукт для минимального остатка",
  );
  const minimum = number(0);
  const additional = element("details");
  additional.append(
    element("summary", "Места, минимумы и списки"),
    label("Своё место хранения", newPlace),
    button("Добавить место", () =>
      result(() => {
        const name = newPlace.value.trim(),
          data = I.inventory();
        if (!name || data.places.includes(name))
          throw Error("Укажите новое название.");
        data.places.push(name);
        I.commit(data, []);
        newPlace.value = "";
      }),
    ),
    label("Товар для минимального остатка", minimumProduct),
    label("Минимальный остаток", minimum),
    button("Сохранить минимум", () =>
      result(() => {
        if (
          !minimumProduct.value ||
          !minimum.checkValidity() ||
          minimum.value === ""
        )
          throw Error("Проверьте минимум.");
        const data = I.inventory();
        data.minimums[minimumProduct.value] = Number(minimum.value);
        I.commit(data, []);
      }),
    ),
    listArea,
  );

  function lists(data) {
    listArea.replaceChildren(element("h3", "Списки покупок"));
    const newList = element("input", null, {
      maxLength: 80,
      placeholder: "Название списка",
    });
    listArea.append(
      label("Новый список", newList),
      button("Создать список", () =>
        result(() => {
          const name = newList.value.trim();
          if (!name) throw Error("Введите название.");
          const state = I.inventory();
          state.lists.push({ id: I.uid(), name, items: [] });
          I.commit(state, []);
        }),
      ),
    );
    for (const list of data.lists) {
      const box = element("details");
      box.append(element("summary", list.name));
      const select = picker(catalog(), "", "Товар для списка");
      const qty = number(1, 0.0001);
      const add = (rows) =>
        result(() => {
          const state = I.inventory(),
            target = state.lists.find((item) => item.id === list.id);
          for (const row of rows) {
            if (!row.id || !Number.isFinite(row.quantity) || row.quantity <= 0)
              throw Error("Проверьте товар и количество.");
            const existing = target.items.find(
              (item) => item.id === row.id && !item.done,
            );
            if (existing)
              existing.quantity = Math.max(row.quantity, existing.quantity);
            else target.items.push({ ...row, done: false });
          }
          I.commit(state, []);
        });
      box.append(
        label("Товар", select),
        label("Количество", qty),
        button("Добавить товар", () =>
          add([{ id: select.value, quantity: Number(qty.value) }]),
        ),
        button("Добавить недостающее до минимума", () =>
          add(I.reorder(I.inventory())),
        ),
      );
      for (const [index, row] of list.items
        .map((row, index) => [index, row])
        .sort((a, b) =>
          (names(data)[a[1].id]?.section || "").localeCompare(
            names(data)[b[1].id]?.section || "",
            "ru",
          ),
        )) {
        const product = names(data)[row.id];
        const done = element("input", null, {
          type: "checkbox",
          checked: row.done,
        });
        done.onchange = () => {
          const next = I.inventory();
          next.lists.find((item) => item.id === list.id).items[index].done =
            done.checked;
          I.commit(next, []);
        };
        box.append(
          label(
            (product?.section || "Прочее") +
              " · " +
              (product?.name || row.id) +
              " · " +
              row.quantity,
            done,
          ),
        );
      }
      listArea.append(box);
    }
  }

  function render() {
    const data = I.inventory();
    const entries = names(data);
    const filter = R.normalize(inputSearch.value);
    const savedPlace = placeFilter.value;
    placeFilter.replaceChildren(
      ...[["", "Все места"], ...data.places.map((name) => [name, name])].map(
        ([value, text]) => element("option", text, { value }),
      ),
    );
    placeFilter.value = savedPlace;
    for (const input of [known, minimumProduct, place]) {
      const selected = input.value;
      const options =
        input === place
          ? data.places.map((name) => [name, name])
          : input === known
            ? [["", "Новый продукт"], ...catalog()]
            : catalog();
      input.replaceChildren(
        ...options.map(([value, text]) => element("option", text, { value })),
      );
      if (options.some(([value]) => value === selected)) input.value = selected;
    }
    for (const control of urgency.children)
      control.setAttribute(
        "aria-pressed",
        String(control.dataset.mode === urgencyFilter),
      );
    const today = R.date();
    const deadline = R.addDays(today, 2);
    batchList.replaceChildren();
    for (const row of data.batches
      .filter((row) => row.quantity > 0)
      .sort(I.fefo)) {
      const product = entries[row.productId];
      const expired = Boolean(row.expiry && row.expiry < today);
      const soon = Boolean(row.expiry && !expired && row.expiry <= deadline);
      if (
        (urgencyFilter === "expired" && !expired) ||
        (urgencyFilter === "soon" && !soon) ||
        !product ||
        (filter && !R.normalize(product.name).includes(filter)) ||
        (savedPlace && row.place !== savedPlace)
      )
        continue;
      const box = element("details", null, { className: "stock-lot" });
      if (expired || soon) box.dataset.urgency = expired ? "expired" : "soon";
      box.append(
        element(
          "summary",
          product.name +
            " · " +
            row.quantity +
            " " +
            product.unit +
            " · " +
            row.place +
            (expired ? " · срок истёк" : soon ? " · срок близко" : ""),
        ),
        element(
          "p",
          [
            row.expiry && "Срок " + row.expiry,
            row.openedAt && "открыта " + row.openedAt,
            row.frozenAt && "заморожена " + row.frozenAt,
            row.thawedAt && "разморожена " + row.thawedAt,
          ]
            .filter(Boolean)
            .join(" · ") || "Срок не указан",
        ),
      );
      const qty = number(row.quantity);
      const move = picker(
        data.places.map((name) => [name, name]),
        row.place,
        "Переместить партию",
      );
      const date = element("input", null, { type: "date", value: row.expiry });
      box.append(
        label("Количество", qty),
        ...Object.entries({
          use: "Использовал",
          waste: "Выбросил",
          count: "Инвентаризация",
        }).map(([key, title]) =>
          button(title, () =>
            result(() => {
              if (qty.value === "") throw Error("Укажите количество.");
              I.change(row.id, key, { quantity: Number(qty.value) });
            }),
          ),
        ),
        ...Object.entries({
          open: "Открыл",
          freeze: "Заморозил",
          thaw: "Разморозил",
        }).map(([key, title]) =>
          button(title, () => result(() => I.change(row.id, key))),
        ),
        label("Новое место", move),
        button("Переместить", () =>
          result(() => I.change(row.id, "move", { place: move.value })),
        ),
        label("Срок годности партии", date),
        button("Сохранить срок", () =>
          result(() => I.change(row.id, "expiry", { expiry: date.value })),
        ),
      );
      batchList.append(box);
    }
    if (!batchList.childElementCount)
      batchList.append(element("p", "Партий по выбранному фильтру нет."));
    lists(data);
    history.replaceChildren(element("summary", "История операций"));
    const actionNames = {
      use: "Использовано",
      waste: "Выброшено",
      count: "Инвентаризация",
      receive: "Поступление",
      open: "Открыто",
      freeze: "Заморожено",
      thaw: "Разморожено",
      move: "Перемещено",
      expiry: "Изменён срок",
      "cook-undo": "Отмена готовки",
      "receipt-undo": "Отмена чека",
      cook: "Готовка",
      adjust: "Правка остатка",
    };
    for (const entry of data.journal.slice(-35).reverse()) {
      const line = element(
        "p",
        actionNames[entry.type] +
          " · " +
          (entries[entry.productId]?.name || entry.productId) +
          " · " +
          R.date(new Date(entry.date)) +
          (entry.undone ? " · отменено" : ""),
      );
      if (
        !entry.undone &&
        !entry.after?.receiptId &&
        !["cook", "cook-undo", "receipt-undo"].includes(entry.type)
      )
        line.append(
          " ",
          button("Отменить действие", () => result(() => I.undo(entry.id))),
        );
      history.append(line);
    }
    const stats = I.wasteStats(data).filter(
      (row) => row.date >= R.addDays(R.date(), -29),
    );
    waste.replaceChildren(
      group(
        "Последние 30 дней",
        element(
          "p",
          "Потенциальная экономия по партиям с известной себестоимостью: " +
            money(stats.reduce((sum, row) => sum + row.cost, 0)),
        ),
        element(
          "p",
          "Сроки и условия хранения сверяйте с маркировкой. Заморозка и разморозка не меняют дату автоматически.",
        ),
      ),
    );
    if (!stats.length)
      waste.append(
        element(
          "p",
          "Здесь появится динамика после первых складских действий.",
        ),
      );
    for (const row of stats) {
      const day = group(
        row.date,
        element(
          "p",
          "Использовано партий: " +
            row.used +
            " · выброшено: " +
            row.wasted +
            " · " +
            money(row.cost),
        ),
      );
      const bar = element("progress", null, {
        value: row.wasted,
        max: Math.max(1, row.wasted + row.used),
      });
      bar.setAttribute("aria-label", "Доля выброшенных партий");
      day.append(bar);
      waste.append(day);
    }
    const items = I.reorder(data);
    if (items.length)
      waste.append(
        group(
          "Заканчиваются",
          ...items.map((item) =>
            element(
              "p",
              entries[item.id]?.name + " · докупить " + item.quantity,
            ),
          ),
        ),
      );
  }
  inputSearch.oninput = render;
  placeFilter.onchange = render;
  const intake = element("details", null, { className: "inventory-intake" });
  intake.append(element("summary", "Добавить продукты"), form, status);
  root.append(
    intake,
    group(
      "Партии",
      label("Поиск по запасам", inputSearch),
      urgency,
      label("Место хранения", placeFilter),
      batchList,
    ),
    additional,
    history,
  );
  addEventListener("ration-store", () => queueMicrotask(render));
  render();
})();
