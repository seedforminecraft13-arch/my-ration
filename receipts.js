(() => {
  const { $, products, element, picker, button, money } = RationUI;
  const R = Ration;
  const tools = $("receiptTools");
  const gallery = $("receiptPhoto");
  gallery.multiple = true;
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
  try {
    if (sessionStorage.getItem("savor-receipt-saved") === "1") {
      sessionStorage.removeItem("savor-receipt-saved");
      status.textContent = "Чек добавлен";
      requestAnimationFrame(() => RationUI.animateConfirmation(status));
    }
  } catch {
    // Session feedback is optional.
  }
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
  const discount = element("input", null, {
    type: "number",
    min: 0,
    step: 0.01,
  });
  const loyalty = element("input", null, { type: "checkbox" });
  const receiptRegion = element("input", null, {
    value: R.features().region,
    maxLength: 100,
    placeholder: "Например, Москва",
  });
  const abbreviations = {
    мол: "молоко",
    молок: "молоко",
    греч: "гречка",
    мак: "макароны",
    морк: "морковь",
    яйц: "яйца",
    кур: "курица",
    карт: "картофель",
    том: "томаты",
    сахарпесок: "сахар",
  };
  let photoUrl = "";
  let photoUrls = [];
  let photoFiles = [];
  let rotations = [];
  let photoIndex = 0;
  let ocrConfidence = null;
  let declaredTotal = null;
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
    const expanded = R.normalize(name)
      .split(" ")
      .map((word) => abbreviations[word] || word)
      .join(" ");
    return (
      R.receiptProductMatch(name, products) ||
      R.receiptProductMatch(expanded, products)
    );
  }

  const reviewFilter = element("input", null, { type: "checkbox" });
  function filterReview() {
    for (const row of rows.children)
      row.hidden = reviewFilter.checked && !row.needsReview();
  }
  reviewFilter.addEventListener("change", filterReview);

  function addRow(item = {}, fromOCR = false, sourceShop = shop.value) {
    const row = element("fieldset", null, { className: "receipt-row" });
    const disclosure = element("details", null, { className: "receipt-line" });
    const heading = element("summary");
    disclosure.append(heading);
    row.append(disclosure);
    const originalName = fromOCR ? item.name : "";
    const identityKey =
      originalName && sourceShop
        ? R.receiptIdentityKey(sourceShop, originalName)
        : "";
    const saved = identityKey && R.features().receiptIdentities?.[identityKey];
    const cleanName = originalName
      ? saved?.name || R.receiptProductName(originalName)
      : item.name;
    const name = element("input", null, {
      required: true,
      maxLength: 200,
      value: cleanName ?? "",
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
    const measure = element("input", null, {
      maxLength: 20,
      value: item.measure ?? "",
      placeholder: "кг, л, шт.",
    });
    const price = element("input", null, {
      type: "number",
      min: 0,
      step: 0.01,
      value:
        item.listedUnitPrice ??
        (item.total != null && item.quantity
          ? Math.round((item.total / item.quantity) * 100) / 100
          : ""),
    });
    const options = [
      ["", "Отдельный продукт"],
      ["expense", "Только расходы"],
      ...Object.entries(products).map(([id, entry]) => [
        id,
        entry.name + " · " + entry.unit,
      ]),
    ];
    const product = picker(
      options,
      saved?.productId && products[saved.productId]
        ? saved.productId
        : /(?:пакет|батаре|салфет|бытов|моющ|зажигал|доставк)/i.test(name.value)
          ? "expense"
          : matchProduct(name.value),
      "Продукт холодильника",
    );
    const stockAmount = element("input", null, {
      type: "number",
      min: 0.001,
      max: 1000000,
      step: "any",
    });
    const lineCheck = element("small", null, {
      className: "muted",
      role: "status",
    });
    let independentPrice = item.listedUnitPrice != null;
    const checkLine = () => {
      if (!independentPrice) {
        lineCheck.textContent =
          item.total != null
            ? "Цена за единицу рассчитана из суммы строки."
            : "";
        return;
      }
      const values = [
        price.valueAsNumber,
        quantity.valueAsNumber,
        total.valueAsNumber,
      ];
      if (!values.every(Number.isFinite)) {
        lineCheck.textContent =
          "Для сверки заполните цену, количество и сумму.";
        return;
      }
      const difference =
        Math.round(values[0] * values[1] * 100) - Math.round(values[2] * 100);
      lineCheck.textContent =
        Math.abs(difference) <= 1
          ? "Цена, количество и сумма строки сходятся."
          : "Разница " +
            money(Math.abs(difference) / 100) +
            " · проверьте скидку или распознавание.";
    };
    price.addEventListener("input", () => {
      independentPrice = price.value !== "";
      checkLine();
    });
    quantity.addEventListener("input", checkLine);
    total.addEventListener("input", checkLine);
    checkLine();
    const amountLabel = label("Прибавить к остатку", stockAmount);
    const remove = button("Убрать позицию", () => row.remove());
    const remember = element("input", null, { type: "checkbox" });
    if (identityKey) {
      const field = element(
        "label",
        "Запомнить сопоставление для этого магазина",
      );
      field.append(remember);
      disclosure.append(field);
    }
    const classified = element("p", null, {
      className: "muted receipt-classified",
    });
    const update = () => {
      const matched = products[product.value];
      classified.hidden = !matched;
      classified.textContent = matched
        ? RationUI.productCategory(product.value)
        : "";
      amountLabel.hidden = !matched;
      stockAmount.required = !!products[product.value];
      const pack =
        originalName && products[product.value]
          ? R.receiptPackQuantity(
              originalName,
              products[product.value].unit,
              Number(quantity.value),
              measure.value,
            )
          : null;
      stockAmount.value = pack ?? "";
      if (products[product.value])
        amountLabel.firstChild.textContent =
          "Прибавить к остатку, " + products[product.value].unit;
    };
    product.onchange = update;
    update();
    disclosure.append(
      label("Название", name),
      label("Количество в чеке", quantity),
      label("Единица из чека", measure),
      label("Цена за единицу, ₽", price),
      label("Сумма строки, ₽", total),
      lineCheck,
      label("Сопоставить с запасами", product),
      classified,
      amountLabel,
      remove,
    );
    if (originalName && originalName !== cleanName) {
      const original = element("details");
      original.append(
        element("summary", "Как распознано"),
        element("p", originalName),
      );
      disclosure.append(original);
    }
    row.needsReview = () =>
      !name.value.trim() ||
      !product.value ||
      [...row.querySelectorAll("input, select")].some(
        (field) => !field.validity.valid,
      ) ||
      (independentPrice &&
        Math.abs(
          Math.round(price.valueAsNumber * quantity.valueAsNumber * 100) -
            Math.round(total.valueAsNumber * 100),
        ) > 1);
    function summarize() {
      const match =
        products[product.value]?.name ||
        (product.value === "expense"
          ? "Только расходы"
          : "Проверьте сопоставление");
      heading.textContent = [
        name.value.trim() || "Новая позиция",
        [quantity.value, measure.value].filter(Boolean).join(" "),
        total.value === "" ? "" : money(Number(total.value)),
        match,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    row.addEventListener("input", summarize);
    row.addEventListener("change", summarize);
    row.addEventListener(
      "invalid",
      () => {
        reviewFilter.checked = false;
        filterReview();
        disclosure.open = true;
      },
      true,
    );
    summarize();
    disclosure.open = !fromOCR || row.needsReview();
    rows.append(row);
    filterReview();
    row.item = () => ({
      name: name.value.trim(),
      quantity: Number(quantity.value),
      total: Number(total.value),
      measure: measure.value.trim(),
      listedUnitPrice:
        independentPrice && price.value !== "" ? Number(price.value) : null,
      expenseOnly: product.value === "expense",
      productId: products[product.value] ? product.value : null,
      originalName,
      remember: !!identityKey && remember.checked,
      stockAmount: products[product.value]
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
  const apply = (found, fromOCR = false) => {
    declaredTotal = found.declaredTotal ?? null;
    discount.value = found.discount ?? "";
    loyalty.checked = !!found.loyalty;
    if (found.shop) shop.value = found.shop;
    if (found.day) day.value = found.day;
    if (found.fiscal) fiscal.value = found.fiscal;
    reviewFilter.checked = false;
    rows.replaceChildren();
    for (const item of found.items) addRow(item, fromOCR);
    const review = document.getElementById("receiptReview");
    if (review) {
      review.hidden = false;
      review.querySelector("h2").textContent =
        ocrConfidence != null && ocrConfidence < 70
          ? "Проверка · требуется внимательная сверка"
          : "Проверка чека";
      if (location.hash === "#receipts")
        review.scrollIntoView({ block: "start" });
    }
    if (!found.items.length) addRow();
    status.textContent = found.items.length
      ? "Найдено строк: " + found.items.length + ". Сверьте их с чеком."
      : "Строки не распознаны. Добавьте позиции вручную.";
    if (declaredTotal !== null)
      status.textContent += " Итог по чеку: " + money(declaredTotal) + ".";
  };

  const parse = () => apply(R.parseReceipt(raw.value), true);
  const electronic = element("input", null, {
    type: "file",
    accept: ".json,.txt,application/json,text/plain",
  });
  electronic.onchange = async () => {
    try {
      const file = electronic.files[0];
      if (!file) return;
      if (file.size > 2000000) throw Error("Файл чека слишком большой");
      const text = await file.text();
      const found =
        /\.json$/i.test(file.name) || /^\s*[\[{]/.test(text)
          ? R.structuredReceipt(JSON.parse(text))
          : R.parseReceipt(text);
      generation++;
      photoHash = "";
      hashing = false;
      ocrConfidence = null;
      photoUrls.forEach((url) => URL.revokeObjectURL(url));
      photoUrls = [];
      photoUrl = "";
      if (typeof displayPhoto === "function") {
        photoFiles = [];
        rotations = [];
        displayPhoto();
      }
      preview.hidden = true;
      run.disabled = true;
      raw.value = /\.json$/i.test(file.name) ? "" : text;
      shop.value = "";
      day.value = R.date();
      fiscal.value = "";
      apply(found);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      electronic.value = "";
    }
  };

  const photoCrops = [];
  const cropSides = [
    ["top", "Сверху"],
    ["right", "Справа"],
    ["bottom", "Снизу"],
    ["left", "Слева"],
  ];
  const cropPanel = element("details", null, { className: "receipt-crop" });
  cropPanel.append(element("summary", "Обрезать края фото"));
  const cropInputs = cropSides.map(([side, title]) => {
    const field = element("input", null, {
      type: "range",
      min: 0,
      max: 40,
      value: 0,
    });
    field.oninput = () => {
      if (!photoUrls.length || recognizing) return;
      photoCrops[photoIndex] = {
        ...photoCrops[photoIndex],
        [side]: Number(field.value),
      };
      paintCrop();
    };
    cropPanel.append(label(title, field));
    return field;
  });
  function paintCrop() {
    const crop = photoCrops[photoIndex] || {};
    const values = cropSides.map(([side], index) => {
      const value = crop[side] || 0;
      cropInputs[index].value = value;
      return value + "%";
    });
    preview.style.clipPath = "inset(" + values.join(" ") + ")";
  }

  async function preparePhoto(source, angle = 0, crop = {}) {
    const image = new Image();
    image.src = source;
    await image.decode();
    const x = Math.floor((image.naturalWidth * (crop.left || 0)) / 100);
    const y = Math.floor((image.naturalHeight * (crop.top || 0)) / 100);
    const width = Math.max(
      1,
      image.naturalWidth -
        x -
        Math.floor((image.naturalWidth * (crop.right || 0)) / 100),
    );
    const height = Math.max(
      1,
      image.naturalHeight -
        y -
        Math.floor((image.naturalHeight * (crop.bottom || 0)) / 100),
    );
    const scale = Math.min(2, 2300 / Math.max(width, height));
    const canvas = element("canvas", null, {
      width: Math.max(1, Math.floor((angle % 180 ? height : width) * scale)),
      height: Math.max(1, Math.floor((angle % 180 ? width : height) * scale)),
    });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    const swap = angle % 180 !== 0;
    const w = swap ? canvas.height : canvas.width,
      h = swap ? canvas.width : canvas.height;
    ctx.drawImage(image, x, y, width, height, -w / 2, -h / 2, w, h);
    ctx.restore();
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const histogram = new Uint32Array(256);
    for (let i = 0; i < frame.data.length; i += 4) {
      const gray = Math.round(
        0.299 * frame.data[i] +
          0.587 * frame.data[i + 1] +
          0.114 * frame.data[i + 2],
      );
      frame.data[i] = gray;
      histogram[gray]++;
    }
    const percentile = (fraction) => {
      const target = Math.ceil(canvas.width * canvas.height * fraction);
      let seen = 0;
      for (let tone = 0; tone < histogram.length; tone++) {
        seen += histogram[tone];
        if (seen >= target) return tone;
      }
      return 255;
    };
    const dark = percentile(0.01);
    const light = percentile(0.99);
    const slope = Math.min(1.7, 255 / Math.max(1, light - dark));
    const offset = (255 - slope * (dark + light)) / 2;
    for (let i = 0; i < frame.data.length; i += 4) {
      const gray = frame.data[i] * slope + offset;
      frame.data[i] = frame.data[i + 1] = frame.data[i + 2] = gray;
    }
    ctx.putImageData(frame, 0, 0);
    return canvas;
  }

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

  async function trySparseReading(worker, canvas) {
    try {
      await worker.setParameters({ tessedit_pageseg_mode: "11" });
      return (await worker.recognize(canvas)).data;
    } catch {
      return null;
    }
  }

  let pendingPhoto;
  async function recognizePhoto() {
    if (!photoUrl || recognizing || hashing) return;
    pendingPhoto = undefined;
    recognizing = true;
    capture.classList.add("is-scanning");
    ocrConfidence = null;
    run.disabled = true;
    const token = generation;
    const sources = photoUrls.map((source, index) => [
      source,
      rotations[index],
      photoCrops[index],
    ]);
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
      const texts = [];
      const confidences = [];
      for (const [source, angle, crop] of sources) {
        const canvas = await preparePhoto(source, angle, crop);
        await worker.setParameters({ tessedit_pageseg_mode: "6" });
        let { data } = await worker.recognize(canvas);
        if (token !== generation) return;
        const initial = R.scoreReceiptReading(data);
        if (initial.retry) {
          status.textContent = "Повторная попытка распознавания…";
          const alternative = await trySparseReading(worker, canvas);
          if (
            alternative &&
            R.scoreReceiptReading(alternative).score > initial.score
          )
            data = alternative;
        }
        if (token !== generation) return;
        if (Number.isFinite(data.confidence)) confidences.push(data.confidence);
        texts.push(data.text);
      }
      ocrConfidence = confidences.length ? Math.min(...confidences) : null;
      raw.value = texts.join("\n");
      parse();
    } catch {
      if (token === generation)
        status.textContent =
          "Не удалось прочитать фото. Попробуйте JPG/PNG или заполните чек вручную.";
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      recognizing = false;
      capture.classList.remove("is-scanning");
      run.disabled = !photoUrl || hashing;
      resumePhoto();
    }
  }
  function resumePhoto() {
    if (pendingPhoto === generation && !hashing && !recognizing)
      recognizePhoto();
  }
  const run = button("Повторить распознавание", recognizePhoto);
  run.disabled = true;

  async function pickPhoto(input) {
    const files = [...input.files];
    if (!files.length) return;
    if (files.length > 5 || files.some((file) => file.size > 25000000)) {
      status.textContent = "Выберите до пяти фото, каждое до 25 МБ.";
      return;
    }
    const token = ++generation;
    hashing = true;
    run.disabled = true;
    raw.value = "";
    declaredTotal = null;
    shop.value = "";
    fiscal.value = "";
    day.value = R.date();
    rows.replaceChildren();
    addRow();
    photoHash = "";
    photoUrls.forEach((url) => URL.revokeObjectURL(url));
    photoFiles = files;
    photoUrls = files.map((file) => URL.createObjectURL(file));
    rotations = files.map(() => 0);
    photoCrops.length = 0;
    photoCrops.length = files.length;
    photoIndex = 0;
    photoUrl = photoUrls[0];
    displayPhoto();
    const review = document.getElementById("receiptReview");
    if (review) review.hidden = true;
    try {
      const hashes = await Promise.all(
        files.map(async (file) => digest(await file.arrayBuffer())),
      );
      const hash =
        hashes.length === 1
          ? hashes[0]
          : await digest(new TextEncoder().encode(hashes.sort().join(":")));
      if (token !== generation) return;
      photoHash = hash;
      const duplicate = R.features().receipts.some(
        (receipt) => hash && receipt.photo === hash,
      );
      status.textContent = duplicate
        ? "Этот файл уже был учтён."
        : "Фото загружено.";
      if (!duplicate) pendingPhoto = token;
    } catch {
      if (token === generation)
        status.textContent =
          "Фото загружено. Проверьте уникальность чека перед подтверждением.";
    } finally {
      if (token === generation) {
        hashing = false;
        run.disabled = recognizing;
        resumePhoto();
      }
    }
  }

  for (const input of [gallery, camera])
    input.addEventListener("change", () => pickPhoto(input));
  form.append(
    label("Магазин", shop),
    shops,
    label("Дата покупки", day),
    label("Регион покупки", receiptRegion),
    label("Скидка по чеку, ₽", discount),
    label("Использована карта лояльности", loyalty),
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
  const filesLabel = (input, title) => {
    const control = label(title, input);
    control.className = "file-control";
    return control;
  };
  const capture = element("section", null, { className: "receipt-capture" });
  const counter = element("p", null, { className: "muted" });
  const controls = element("div", null, { className: "segments" });
  const photoFrame = element("div", null, { className: "scan-frame" });
  const add = element("p", "Фото остаются на устройстве", {
    className: "muted",
  });
  photoFrame.append(preview, add);
  function displayPhoto() {
    preview.hidden = !photoUrls.length;
    controls.hidden = !photoUrls.length;
    add.hidden = !!photoUrls.length;
    if (photoUrls.length) preview.src = photoUrls[photoIndex];
    else preview.removeAttribute("src");
    preview.style.rotate = (rotations[photoIndex] || 0) + "deg";
    cropPanel.hidden = !photoUrls.length;
    paintCrop();
    counter.textContent = photoUrls.length
      ? `Фото ${photoIndex + 1} из ${photoUrls.length}`
      : "";
  }
  controls.append(
    button("Следующее фото", () => {
      if (photoUrls.length) {
        photoIndex = (photoIndex + 1) % photoUrls.length;
        displayPhoto();
      }
    }),
    button("Повернуть", () => {
      rotations[photoIndex] = ((rotations[photoIndex] || 0) + 90) % 360;
      displayPhoto();
    }),
    button("Удалить фото", async () => {
      if (recognizing || !photoUrls.length) return;
      const token = ++generation;
      URL.revokeObjectURL(photoUrls[photoIndex]);
      photoUrls.splice(photoIndex, 1);
      photoFiles.splice(photoIndex, 1);
      rotations.splice(photoIndex, 1);
      photoCrops.splice(photoIndex, 1);
      photoIndex = Math.max(0, Math.min(photoIndex, photoUrls.length - 1));
      photoUrl = photoUrls[0] || "";
      photoHash = "";
      displayPhoto();
      hashing = true;
      run.disabled = true;
      try {
        const hashes = await Promise.all(
          photoFiles.map(async (file) => digest(await file.arrayBuffer())),
        );
        if (token === generation)
          photoHash =
            hashes.length === 1
              ? hashes[0]
              : hashes.length
                ? await digest(
                    new TextEncoder().encode(hashes.sort().join(":")),
                  )
                : "";
      } finally {
        if (token === generation) {
          hashing = false;
          run.disabled = !photoUrls.length;
        }
      }
    }),
  );
  const qr = button("Прочитать QR на фото", async () => {
    if (!photoUrl || recognizing) {
      status.textContent = "Выберите фото с видимым QR-кодом.";
      return;
    }
    qr.disabled = true;
    try {
      if (!window.ZXing) {
        await new Promise((resolve, reject) => {
          const script = element("script", null, {
            src: "./vendor/zxing.min.js",
          });
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      }
      const scanner = new ZXing.BrowserQRCodeReader();
      let found;
      try {
        found = await scanner.decodeFromImageUrl(photoUrls[photoIndex]);
      } finally {
        scanner.reset();
      }
      const parsed = R.fiscalQR(found.getText());
      day.value = parsed.day;
      fiscal.value = parsed.fiscal;
      declaredTotal = parsed.total;
      review.hidden = false;
      status.textContent =
        "Из QR получены дата, сумма и реквизиты. Состав чека внесите вручную или распознайте фото.";
    } catch (error) {
      status.textContent =
        error instanceof Error && error.message.startsWith("QR")
          ? error.message
          : "QR-код не удалось прочитать на выбранном фото.";
    } finally {
      qr.disabled = false;
    }
  });
  const imports = element("div", null, { className: "segments" });
  imports.append(
    filesLabel(camera, "Снять на камеру"),
    filesLabel(gallery, "Выбрать фотографии"),
  );
  cameraLabel.remove();
  const alternatives = element("details", null, {
    className: "receipt-alternatives",
  });
  alternatives.append(
    element("summary", "Другие способы"),
    filesLabel(electronic, "Электронный чек JSON или TXT"),
    cropPanel,
    run,
    qr,
  );
  capture.append(photoFrame, counter, controls, imports, status, alternatives);
  const review = element("section", null, {
    id: "receiptReview",
    hidden: true,
    className: "receipt-review",
  });
  const remembered = element("details");
  remembered.append(element("summary", "Запомненные сопоставления"));
  remembered.append(
    button("Сбросить сопоставления", () => {
      if (!confirm("Удалить сохранённые сопоставления товаров?")) return;
      R.saveFeatures({ ...R.features(), receiptIdentities: {} });
      status.textContent = "Сопоставления сброшены.";
    }),
  );
  const filterLabel = element("label", null, {
    className: "receipt-review-filter",
  });
  filterLabel.append(
    reviewFilter,
    document.createTextNode(" Требуют проверки"),
  );
  review.append(
    element("h2", "Проверка чека"),
    disclosure,
    filterLabel,
    form,
    remembered,
  );
  tools.append(
    capture,
    button("Ввести чек вручную", () => {
      review.hidden = false;
      review.scrollIntoView({ block: "start" });
    }),
    review,
  );
  displayPhoto();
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
      const total =
        items.reduce((sum, item) => sum + Math.round(item.total * 100), 0) /
        100;
      if (
        declaredTotal !== null &&
        Math.abs(total - declaredTotal) > 0.01 &&
        !confirm(
          "Итог строк " +
            money(total) +
            " отличается от итога чека " +
            money(declaredTotal) +
            ". Сохранить после сверки?",
        )
      )
        return;
      const signatureInput = (original) =>
        JSON.stringify([
          R.normalize(shopName),
          day.value,
          items
            .map((item) =>
              [
                R.normalize((original && item.originalName) || item.name),
                item.quantity,
                Math.round(item.total * 100),
              ].join(":"),
            )
            .sort(),
        ]);
      const signatureText = signatureInput(false);
      const originalText = signatureInput(true);
      const hashSignature = async (value) =>
        (await digest(new TextEncoder().encode(value))) || value;
      const signature = await hashSignature(signatureText);
      const originalSignature =
        originalText !== signatureText
          ? await hashSignature(originalText)
          : signature;
      const signatures = new Set([signature, originalSignature]);
      const fiscalId = R.normalize(fiscal.value);
      const state = R.features();
      const duplicate = state.receipts.some(
        (record) =>
          (photoHash && record.photo === photoHash) ||
          (fiscalId && record.fiscal === fiscalId) ||
          ((signatures.has(record.signature) ||
            signatures.has(record.originalSignature)) &&
            !(fiscalId && record.fiscal && record.fiscal !== fiscalId)),
      );
      if (duplicate)
        throw Error("Этот чек уже учтён. Повторное сохранение остановлено.");
      if (
        items.some(
          (item) =>
            !Number.isFinite(item.stockAmount) ||
            item.stockAmount <= 0 ||
            !Number.isFinite(item.total) ||
            item.total < 0 ||
            !Number.isFinite(item.quantity) ||
            item.quantity <= 0,
        )
      )
        throw Error("Проверьте количество и сумму");
      const stock = R.read("ration-v5-units", window.rationSnapshot());
      const stockChanges = new Map();
      const diary = R.read("ration7-data", { prices: [] });
      const id = globalThis.crypto?.randomUUID?.() || String(Date.now());
      for (const item of items) {
        if (item.productId) {
          const field = "s" + item.productId;
          const movement = stockChanges.get(field) || {
            quantity: 0,
            unknown: stock[field] == null || stock[field] === "",
          };
          movement.quantity = R.round(movement.quantity + item.stockAmount);
          stockChanges.set(field, movement);
          stock[field] = String(
            R.round((Number(stock[field]) || 0) + item.stockAmount),
          );
        } else if (!item.expenseOnly) {
          const key = R.normalize(item.name);
          if (!Object.hasOwn(state.customStock, key))
            state.customStock[key] = {
              name: item.name,
              unit: "ед. по чеку",
              quantity: 0,
            };
          const product = state.customStock[key];
          const movement = stockChanges.get("custom:" + key) || { quantity: 0 };
          movement.quantity = R.round(movement.quantity + item.stockAmount);
          stockChanges.set("custom:" + key, movement);
          product.quantity = R.round(product.quantity + item.stockAmount);
        }
        if (item.remember && item.productId && shopName) {
          const key = R.receiptIdentityKey(shopName, item.originalName);
          state.receiptIdentities = {
            ...state.receiptIdentities,
            [key]: { name: item.name, productId: item.productId },
          };
        }
        diary.prices.push({
          ...(item.originalName ? { originalName: item.originalName } : {}),
          name: item.name,
          quantity: item.quantity,
          value: item.total,
          shop: shopName,
          date: day.value,
          productId: item.productId,
          unitPrice: item.total / item.stockAmount,
          stockAmount: item.stockAmount,
          measure: item.measure,
          listedUnitPrice: item.listedUnitPrice,
          expenseOnly: item.expenseOnly,
          receiptId: id,
        });
      }
      state.receipts.push({
        id,
        shop: shopName,
        date: day.value,
        total,
        photo: photoHash,
        signature,
        ...(originalSignature !== signature ? { originalSignature } : {}),
        fiscal: fiscalId,
        region: receiptRegion.value.trim(),
        createdAt: new Date().toISOString(),
        discount: discount.value === "" ? null : Number(discount.value),
        loyalty: loyalty.checked,
        stockChanges: Object.fromEntries(stockChanges),
      });
      R.store.commit({
        "ration-v5-units": JSON.stringify(stock),
        "ration7-data": JSON.stringify(diary),
        "ration8-features": JSON.stringify(state),
      });
      try {
        sessionStorage.setItem("savor-receipt-saved", "1");
      } catch {
        /* Optional feedback */
      }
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
  for (const record of [...saved].reverse()) {
    const row = element(
      "p",
      record.date +
        " · " +
        record.shop +
        " · " +
        money(record.total) +
        (record.discount ? " · скидка " + money(record.discount) : "") +
        (record.loyalty ? " · карта лояльности" : ""),
    );
    if (record.stockChanges)
      row.append(
        " ",
        button("Отменить импорт", () => {
          if (
            !confirm(
              "Отменить импорт чека и убрать добавленные им остатки и расходы?",
            )
          )
            return;
          try {
            R.undoReceipt(record.id);
            location.reload();
          } catch (error) {
            status.textContent = error.message;
          }
        }),
      );
    history.append(row);
  }
  tools.append(history);
})();
