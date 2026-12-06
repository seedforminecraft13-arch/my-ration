(() => {
  const { $, products, element, picker, button, money } = RationUI;
  const R = Ration;
  const tools = $("receiptTools");
  const gallery = $("receiptPhoto");
  const camera = element("input", null, { type: "file", accept: "image/*" });
  camera.setAttribute("capture", "environment");
  const cameraLabel = element("label", "Снять на камеру");
  cameraLabel.append(camera);
  gallery.before(
    element(
      "p",
      "До подтверждения проверьте магазин, дату, количество и сумму каждой строки.",
    ),
  );
  gallery.after(cameraLabel);
  const preview = $("receiptPreview");
  const status = element("p", null, { role: "status" });
  const form = element("form");
  const shop = element("input", null, { required: true, maxLength: 100 });
  shop.setAttribute("list", "receiptShops");
  const shops = element("datalist", null, { id: "receiptShops" });
  for (const name of R.shops)
    shops.append(element("option", null, { value: name }));
  const day = element("input", null, {
    type: "date",
    required: true,
    value: R.date(),
    max: R.date(),
  });
  const fiscal = element("input", null, {
    placeholder: "ФН:ФД:ФП",
    maxLength: 100,
  });
  const rows = element("div");
  let photoUrl = "";
  let photoHash = "";
  let generation = 0;
  let scriptLoad;
  let recognizing = false;
  let hashing = false;

  function label(text, input) {
    const node = element("label", text);
    node.append(input);
    return node;
  }

  function matchProduct(name) {
    const normalized = R.normalize(name);
    if (!normalized) return "";
    const matches = Object.entries(products).filter(([, product]) =>
      (" " + normalized + " ").includes(" " + R.normalize(product.name) + " "),
    );
    return matches.length === 1 ? matches[0][0] : "";
  }

  function addRow(item = {}) {
    const row = element("fieldset", null, { className: "receipt-row" });
    row.append(element("legend", "Позиция"));
    const name = element("input", null, {
      required: true,
      maxLength: 200,
      value: item.name ?? "",
    });
    const quantity = element("input", null, {
      type: "number",
      min: 0.001,
      max: 10000,
      step: "any",
      required: true,
      value: item.quantity ?? 1,
    });
    const total = element("input", null, {
      type: "number",
      min: 0,
      max: 1000000,
      step: 0.01,
      required: true,
      value: item.total ?? "",
    });
    const options = [
      ["", "Отдельный продукт"],
      ...Object.entries(products).map(([id, entry]) => [
        id,
        entry.name + " · " + entry.unit,
      ]),
    ];
    const product = picker(
      options,
      matchProduct(name.value),
      "Продукт холодильника",
    );
    const stockAmount = element("input", null, {
      type: "number",
      min: 0.001,
      max: 1000000,
      step: "any",
    });
    const amountLabel = label("Прибавить к остатку", stockAmount);
    const remove = button("Убрать позицию", () => row.remove());
    const update = () => {
      amountLabel.hidden = !product.value;
      stockAmount.required = !!product.value;
      stockAmount.value = "";
      if (product.value)
        amountLabel.firstChild.textContent =
          "Прибавить к остатку, " + products[product.value].unit;
    };
    product.onchange = update;
    update();
    row.append(
      label("Название", name),
      label("Количество в чеке", quantity),
      label("Сумма строки, ₽", total),
      label("Сопоставить с запасами", product),
      amountLabel,
      remove,
    );
    rows.append(row);
    row.item = () => ({
      name: name.value.trim(),
      quantity: Number(quantity.value),
      total: Number(total.value),
      productId: product.value || null,
      stockAmount: product.value
        ? Number(stockAmount.value)
        : Number(quantity.value),
    });
  }

  async function digest(value) {
    if (!globalThis.crypto?.subtle) return "";
    const hash = await crypto.subtle.digest("SHA-256", value);
    return [...new Uint8Array(hash)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  const raw = element("textarea", null, { rows: 6 });
  const parse = () => {
    const found = R.parseReceipt(raw.value);
    if (found.shop) shop.value = found.shop;
    if (found.day) day.value = found.day;
    if (found.fiscal) fiscal.value = found.fiscal;
    rows.replaceChildren();
    for (const item of found.items) addRow(item);
    if (!found.items.length) addRow();
    status.textContent = found.items.length
      ? "Найдено строк: " + found.items.length + ". Сверьте их с чеком."
      : "Строки не распознаны. Добавьте позиции вручную.";
  };

  function loadEngine() {
    if (window.Tesseract) return Promise.resolve();
    scriptLoad ||= new Promise((resolve, reject) => {
      const script = element("script", null, { src: "./ocr/tesseract.min.js" });
      script.onload = resolve;
      script.onerror = () => {
        scriptLoad = undefined;
        script.remove();
        reject(Error("Модуль распознавания недоступен"));
      };
      document.head.append(script);
    });
    return scriptLoad;
  }

  const run = button("Распознать фото", async () => {
    if (!photoUrl || recognizing) return;
    recognizing = true;
    run.disabled = true;
    const token = generation;
    const source = photoUrl;
    let worker;
    try {
      status.textContent = "Загрузка локального модуля…";
      await loadEngine();
      worker = await Tesseract.createWorker("rus", 1, {
        workerPath: new URL("./ocr/worker.min.js", location.href).href,
        corePath: new URL("./ocr/tesseract-core-lstm.wasm.js", location.href)
          .href,
        langPath: new URL("./ocr/", location.href).href,
        workerBlobURL: false,
        logger(message) {
          if (token === generation && message.status === "recognizing text") {
            status.textContent =
              "Распознавание · " + Math.round(message.progress * 100) + "%";
          }
        },
      });
      const { data } = await worker.recognize(source);
      if (token !== generation) return;
      raw.value = data.text;
      parse();
    } catch {
      if (token === generation)
        status.textContent =
          "Не удалось прочитать фото. Попробуйте JPG/PNG или заполните чек вручную.";
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      recognizing = false;
      run.disabled = !photoUrl;
    }
  });
  run.disabled = true;

  async function pickPhoto(input) {
    const file = input.files[0];
    if (!file) return;
    const token = ++generation;
    hashing = true;
    run.disabled = true;
    raw.value = "";
    shop.value = "";
    fiscal.value = "";
    day.value = R.date();
    rows.replaceChildren();
    addRow();
    photoHash = "";
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(file);
    preview.src = photoUrl;
    preview.hidden = false;
    try {
      const hash = await digest(await file.arrayBuffer());
      if (token !== generation) return;
      photoHash = hash;
      status.textContent = R.features().receipts.some(
        (receipt) => hash && receipt.photo === hash,
      )
        ? "Этот файл уже был учтён."
        : "Фото загружено. Можно запустить распознавание.";
    } catch {
      if (token === generation)
        status.textContent =
          "Фото загружено. Проверьте уникальность чека перед подтверждением.";
    } finally {
      if (token === generation) {
        hashing = false;
        run.disabled = recognizing;
      }
    }
  }

  for (const input of [gallery, camera])
    input.addEventListener("change", () => pickPhoto(input));
  form.append(
    label("Магазин", shop),
    shops,
    label("Дата покупки", day),
    label("Фискальный номер (если указан)", fiscal),
    rows,
    button("Добавить позицию", () => addRow()),
    element("button", "Подтвердить чек", { type: "submit" }),
  );
  const disclosure = element("details");
  disclosure.append(
    element("summary", "Текст распознавания"),
    label("Текст для сверки", raw),
    button("Разобрать текст заново", parse),
  );
  tools.append(run, disclosure, status, form);
  addRow();

  let committing = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (committing || recognizing || hashing) return;
    committing = true;
    try {
      const items = [...rows.children].map((row) => row.item());
      const shopName = shop.value.trim();
      if (
        !shopName ||
        !R.validDate(day.value) ||
        !items.length ||
        items.some((item) => !R.normalize(item.name))
      ) {
        throw Error("Укажите магазин, дату и хотя бы одну позицию.");
      }
      const signatureInput = [
        R.normalize(shopName),
        day.value,
        items
          .map((item) =>
            [
              R.normalize(item.name),
              item.quantity,
              Math.round(item.total * 100),
            ].join(":"),
          )
          .sort(),
      ];
      const signatureText = JSON.stringify(signatureInput);
      const signature =
        (await digest(new TextEncoder().encode(signatureText))) ||
        signatureText;
      const fiscalId = R.normalize(fiscal.value);
      const state = R.features();
      const duplicate = state.receipts.some(
        (record) =>
          (photoHash && record.photo === photoHash) ||
          (fiscalId && record.fiscal === fiscalId) ||
          (record.signature === signature &&
            !(fiscalId && record.fiscal && record.fiscal !== fiscalId)),
      );
      if (duplicate)
        throw Error("Этот чек уже учтён. Повторное сохранение остановлено.");
      const stock = R.read("ration-v5-units", window.rationSnapshot());
      const diary = R.read("ration7-data", { prices: [] });
      const id = globalThis.crypto?.randomUUID?.() || String(Date.now());
      for (const item of items) {
        if (item.productId) {
          const field = "s" + item.productId;
          stock[field] = String(
            R.round((Number(stock[field]) || 0) + item.stockAmount),
          );
        } else {
          const key = R.normalize(item.name);
          const product = (state.customStock[key] ||= {
            name: item.name,
            unit: "ед. по чеку",
            quantity: 0,
          });
          product.quantity = R.round(product.quantity + item.stockAmount);
        }
        diary.prices.push({
          name: item.name,
          quantity: item.quantity,
          value: item.total,
          shop: shopName,
          date: day.value,
          productId: item.productId,
          unitPrice: item.total / item.stockAmount,
          receiptId: id,
        });
      }
      const total =
        items.reduce((sum, item) => sum + Math.round(item.total * 100), 0) /
        100;
      state.receipts.push({
        id,
        shop: shopName,
        date: day.value,
        total,
        photo: photoHash,
        signature,
        fiscal: fiscalId,
      });
      R.store.commit({
        "ration-v5-units": JSON.stringify(stock),
        "ration7-data": JSON.stringify(diary),
        "ration8-features": JSON.stringify(state),
      });
      location.reload();
    } catch (error) {
      status.textContent = error.message || "Не удалось сохранить чек.";
    } finally {
      committing = false;
    }
  };
  const history = element("details");
  history.append(element("summary", "Учтённые чеки"));
  const saved = R.features().receipts;
  if (!saved.length) history.append(element("p", "История пока пуста."));
  for (const record of [...saved].reverse())
    history.append(
      element(
        "p",
        record.date + " · " + record.shop + " · " + money(record.total),
      ),
    );
  tools.append(history);
})();
