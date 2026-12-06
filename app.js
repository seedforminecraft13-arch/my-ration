(() => {
  const R = Ration;
  const $ = (id) => document.getElementById(id);
  const names = Object.keys(window.rationRecipes);
  const products = Object.fromEntries(
    [...document.querySelectorAll("#stock input")]
      .filter(({ id }) => /^s\d+$/.test(id))
      .map((input) => {
        const [name, unit] = input.parentElement
          .querySelector("span")
          .textContent.split(" · ");
        return [input.id.slice(1), { input, name, unit }];
      }),
  );
  const money = (amount) =>
    amount.toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
  const dateLabel = (day) =>
    new Date(day + "T12:00:00").toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      weekday: "short",
    });
  const presets = [...document.querySelectorAll("#menu .day")].map((row) =>
    names.find((name) => row.textContent.includes(name)),
  );
  const breakfast = ["Овсяная каша", "Пшённая каша", "Манная каша"];
  const equipment = [
    "Аэрогриль",
    "Контактный гриль",
    "Плита",
    "Духовка",
    "Микроволновка",
  ];
  const methods = [
    /Xiaomi|аэрогриль/i,
    /Kitfort|контактный гриль/i,
    /плита|сковорода/i,
    /духовка/i,
    /микроволновка|свч/i,
  ];
  const requiredEquipment = Object.fromEntries(
    names.map((name) => {
      const card = findRecipe(name);
      const headings = [
        ...card.closest("details").querySelectorAll(".step > b"),
      ]
        .map((heading) => heading.textContent)
        .join(" ");
      return [
        name,
        equipment.filter((_, index) => methods[index].test(headings)),
      ];
    }),
  );
  const needDevices = (name) => requiredEquipment[name] || [];
  const canCook = (name, state) =>
    needDevices(name).every((device) => state.equipment[device] !== false);
  let livePrices = [];
  let priceStatus = "Загрузка каталога…";
  let period = "week";

  function element(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text !== null && text !== undefined) node.textContent = text;
    Object.assign(node, attrs);
    return node;
  }

  function picker(options, value, label) {
    const select = element("select");
    select.setAttribute("aria-label", label);
    for (const [key, title] of options)
      select.append(element("option", title, { value: key }));
    select.value = value;
    return select;
  }

  function button(text, action) {
    const node = element("button", text, { type: "button" });
    node.onclick = action;
    return node;
  }

  function section(title, ...children) {
    const node = element("section");
    node.append(element("h2", title), ...children);
    return node;
  }

  window.RationUI = { $, products, element, picker, button, money };

  function findRecipe(name) {
    return [...document.querySelectorAll(".cook")].find(
      (item) => item.dataset.recipe === name,
    );
  }

  function recipeLink(name) {
    const link = element("a", name, { href: "#recipes" });
    link.onclick = () => {
      const card = findRecipe(name);
      document.querySelectorAll("#recipesFilter input").forEach((input) => {
        if (input.checked) {
          input.checked = false;
          input.dispatchEvent(new Event("change"));
        }
      });
      for (let node = card; node; node = node.parentElement) {
        if (node.tagName === "DETAILS") node.open = true;
        if (node.hidden) node.hidden = false;
      }
      requestAnimationFrame(() => card?.closest("details").scrollIntoView());
    };
    return link;
  }

  function datePlan(day, state) {
    const start = R.store.getItem("ration-start") || R.date();
    const offset = Math.round((Date.parse(day) - Date.parse(start)) / 86400000);
    const weekday = (new Date(day + "T12:00:00").getDay() + 6) % 7;
    const fallback =
      window.rationDiary.swaps[offset] ||
      presets[offset] ||
      presets[weekday] ||
      names[0];
    return {
      breakfast: breakfast[weekday % breakfast.length],
      lunch: "",
      dinner: fallback,
      ...state.plan[day],
    };
  }

  function displayPlan() {
    const state = R.features();
    const today = R.date();
    const base = $("planDate").value || today;
    const grid = $("planGrid");
    grid.replaceChildren();
    const count =
      period === "week"
        ? 7
        : new Date(
            Number(base.slice(0, 4)),
            Number(base.slice(5, 7)),
            0,
          ).getDate();
    const start = period === "week" ? base : base.slice(0, 7) + "-01";
    const options = [["", "Без блюда"], ...names.map((name) => [name, name])];
    for (let i = 0; i < count; i++) {
      const day = R.addDays(start, i);
      const card = element("div", null, { className: "plan-day" });
      card.append(element("h3", dateLabel(day)));
      for (const [slot, label] of [
        ["breakfast", "Завтрак"],
        ["lunch", "Обед"],
        ["dinner", "Ужин"],
      ]) {
        const select = picker(
          options,
          datePlan(day, state)[slot],
          label + " " + dateLabel(day),
        );
        select.onchange = () => {
          const next = R.features();
          next.plan[day] = { ...next.plan[day], [slot]: select.value };
          R.saveFeatures(next);
          renderHome();
          renderBasket();
        };
        const field = element("label", label);
        field.append(select);
        card.append(field);
      }
      grid.append(card);
    }
  }

  function renderHome() {
    const state = R.features();
    const today = R.date();
    const plan = datePlan(today, state);
    const target = $("todayplan");
    target.replaceChildren();
    for (const [slot, label] of [
      ["breakfast", "Завтрак"],
      ["lunch", "Обед"],
      ["dinner", "Ужин"],
    ]) {
      if (!plan[slot]) continue;
      const row = element("span", label + " · ", { className: "meal" });
      row.append(recipeLink(plan[slot]));
      target.append(row);
    }
    if (!target.childNodes.length)
      target.textContent = "Добавьте блюдо в план на сегодня.";
    $("homeDate").textContent = dateLabel(today);
    $("homeBudget").textContent = money(state.budget);
    $("budgetAmount").textContent = money(state.budget);
    const photo = names.indexOf(plan.dinner || plan.lunch || plan.breakfast);
    $("todayCard").style.setProperty(
      "--dish-position",
      photo < 0 ? "0 0" : `${(photo % 5) * 25}% ${Math.floor(photo / 5) * 50}%`,
    );
    const ready = Object.entries(
      R.read("ration5-extra", {}).ready || {},
    ).filter(([, count]) => count > 0);
    $("homeReady").textContent = ready.length
      ? "Готовые порции · " +
        ready.map(([name, count]) => name + " × " + count).join(", ")
      : "";
    const suggestions = names
      .filter(
        (name) =>
          canCook(name, state) &&
          Object.entries(window.rationRecipes[name]).every(([id, quantity]) =>
            R.stockAvailable(id, quantity),
          ),
      )
      .sort(
        (a, b) =>
          Number(!!state.favorites[b]) - Number(!!state.favorites[a]) ||
          (window.rationDiary.ratings[b] || 0) -
            (window.rationDiary.ratings[a] || 0),
      );
    const box = $("homeSuggestions");
    box.replaceChildren(element("h2", "Можно приготовить"));
    if (!suggestions.length)
      box.append(
        element(
          "p",
          "Заполните остатки, чтобы подобрать блюда из имеющихся продуктов.",
        ),
      );
    for (const name of suggestions.slice(0, 3)) {
      const row = element("p");
      row.append(recipeLink(name));
      box.append(row);
    }
    for (const recipe of document.querySelectorAll(".cook")) {
      const warning = recipe.querySelector(".equipment-warning");
      const name = recipe.dataset.recipe;
      warning.textContent = canCook(name, state)
        ? ""
        : "Для этого варианта нужна техника: " + needDevices(name).join(", ");
    }
  }

  // Typical grams per kitchen unit and kcal/protein/fat/carbs per 100 g.
  const typical = {
    0: [20, 265, 14, 16, 16],
    1: [60, 280, 13, 25, 2],
    3: [75, 206, 16, 12, 8],
    5: [12, 387, 0, 0, 100],
    6: [250, 52, 3, 2.5, 4.7],
    7: [15, 343, 13, 3.4, 71.5],
    8: [15, 365, 7.1, 0.7, 80],
    9: [5, 680, 1, 75, 1],
    10: [15, 717, 0.9, 81, 0.1],
    13: [15, 378, 11, 4.2, 73],
    14: [12, 360, 12.7, 1, 73],
    15: [10, 379, 13, 6.5, 68],
    19: [100, 15, 0.7, 0.1, 3.6],
    20: [14, 884, 0, 100, 0],
    21: [450, 371, 13, 1.5, 75],
    22: [120, 18, 0.9, 0.2, 3.9],
    23: [28, 265, 9, 3.2, 49],
    28: [110, 165, 31, 3.6, 0],
    29: [130, 77, 2, 0.1, 17.5],
    30: [65, 41, 0.9, 0.2, 9.6],
    31: [95, 40, 1.1, 0.1, 9.3],
    32: [1000, 25, 1.3, 0.1, 5.8],
    33: [50, 143, 12.6, 9.5, 0.7],
    34: [13, 352, 24.6, 1.1, 63.4],
    35: [400, 215, 19, 15, 0],
    36: [13, 333, 23, 0.8, 60],
    37: [400, 114, 24, 1.5, 0],
    40: [20, 145, 21, 5.5, 1.5],
    41: [20, 403, 25, 33, 1.3],
  };
  window.rationNutrition = (name) =>
    Object.entries(window.rationRecipes[name] || {})
      .reduce(
        (sum, [id, quantity]) => {
          const [grams, ...nutrients] = typical[id];
          return sum.map(
            (value, index) =>
              value + (nutrients[index] * grams * quantity) / 100,
          );
        },
        [0, 0, 0, 0],
      )
      .map(Math.round);

  function recipeFacts(card, state) {
    const name = card.dataset.recipe;
    const quantity = Number(card.querySelector(".qty").value) || 1;
    const [kcal, protein, fat, carbs] = window
      .rationNutrition(name)
      .map((value) => value * quantity);
    const receiptPrices = window.rationDiary.prices.filter(
      (row) =>
        row.productId != null &&
        Number.isFinite(row.unitPrice) &&
        row.unitPrice >= 0,
    );
    const rates = Object.entries(window.rationRecipes[name]).map(
      ([id, amount]) => {
        const purchase = receiptPrices
          .filter((row) => row.productId === id)
          .sort((a, b) => b.date.localeCompare(a.date))
          .at(0);
        if (purchase) return amount * purchase.unitPrice;
        const price = [...state.manualPrices, ...livePrices]
          .filter(
            (row) =>
              row.productId === id &&
              state.region &&
              R.normalize(row.region) === R.normalize(state.region) &&
              row.conditions === "Без условий" &&
              row.date <= R.date() &&
              R.addDays(row.date, 7) >= R.date() &&
              (!row.validUntil || row.validUntil >= R.date()),
          )
          .sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              a.price / a.packQuantity - b.price / b.packQuantity,
          )[0];
        return price ? (amount * price.price) / price.packQuantity : null;
      },
    );
    const text = `Оценка на ${quantity} порц. · ${kcal} ккал · Б ${protein} г · Ж ${fat} г · У ${carbs} г`;
    const cost = rates.includes(null)
      ? "Себестоимость появится, когда известны цены всех ингредиентов."
      : "Себестоимость ингредиентов · " +
        money(rates.reduce((a, b) => a + b, 0) * quantity);
    card.querySelector(".recipe-facts").textContent = text + ". " + cost;
  }

  function setupRecipes() {
    const filters = $("recipesFilter");
    const onlyFavorites = element("input", null, { type: "checkbox" });
    const onlyEquipment = element("input", null, { type: "checkbox" });
    function update() {
      const state = R.features();
      for (const card of document.querySelectorAll(".cook")) {
        const name = card.dataset.recipe;
        card.closest("details").hidden =
          (onlyFavorites.checked && !state.favorites[name]) ||
          (onlyEquipment.checked && !canCook(name, state));
      }
    }
    for (const [input, text] of [
      [onlyFavorites, "Избранное"],
      [onlyEquipment, "По моей технике"],
    ]) {
      const label = element("label");
      label.append(input, document.createTextNode(text));
      filters.append(label);
      input.onchange = update;
    }
    for (const card of document.querySelectorAll(".cook")) {
      const name = card.dataset.recipe;
      const photo = element("div", null, { className: "dish-photo" });
      photo.setAttribute("role", "img");
      photo.setAttribute("aria-label", "Иллюстрация · " + name);
      const position = names.indexOf(name);
      photo.style.backgroundPosition = `${(position % 5) * 25}% ${Math.floor(position / 5) * 50}%`;
      card.closest("details").querySelector("summary").after(photo);
      const facts = element("p", null, { className: "recipe-facts" });
      const warning = element("p", null, { className: "equipment-warning" });
      const favorite = button("", () => {
        const state = R.features();
        state.favorites[name] = !state.favorites[name];
        R.saveFeatures(state);
        for (const duplicate of document.querySelectorAll(".favorite")) {
          if (duplicate.closest(".cook").dataset.recipe === name)
            paintFavorite(duplicate, state.favorites[name]);
        }
        update();
        renderHome();
      });
      favorite.className = "favorite";
      paintFavorite(favorite, !!R.features().favorites[name]);
      card.prepend(facts, warning, favorite);
      card
        .querySelector(".qty")
        .addEventListener("input", () => recipeFacts(card, R.features()));
    }
  }

  function paintFavorite(button, active) {
    button.textContent = active ? "★ В избранном" : "☆ В избранное";
    button.setAttribute("aria-pressed", String(active));
  }

  function renderBasket() {
    const state = R.features();
    const ready = { ...R.read("ration5-extra", {}).ready };
    const today = R.date();
    const days = Array.from({ length: 7 }, (_, index) => {
      const day = R.addDays(today, index);
      const meals = Object.values(datePlan(day, state));
      return [
        day,
        day !== today
          ? meals
          : meals.filter((name) => {
              if (!(ready[name] > 0)) return true;
              ready[name]--;
              return false;
            }),
      ];
    });
    const basket = R.missingBasket(days, window.rationRecipes, (id, day) =>
      R.stockAvailable(id, 0, day) ? Number(products[id].input.value) : 0,
    );
    $("basketDates").textContent =
      dateLabel(today) +
      " — " +
      dateLabel(days.at(-1)[0]) +
      " · по 1 порции на приём, готовые порции учтены на сегодня";
    const list = $("basketItems");
    list.replaceChildren(
      ...basket.map(({ id, quantity }) =>
        element(
          "li",
          products[id].name +
            " · " +
            quantity.toLocaleString("ru-RU") +
            " " +
            products[id].unit,
        ),
      ),
    );
    if (!basket.length)
      list.append(
        element("li", "По выбранному меню докупать ничего не нужно."),
      );
    const view = $("storeResults");
    view.replaceChildren();
    $("catalogStatus").textContent = priceStatus;
    if (!basket.length || !state.region) {
      if (!state.region)
        view.append(
          element("p", "Укажите регион, чтобы сравнить одинаковую корзину."),
        );
      return;
    }
    const rows = R.compareBasket(
      basket,
      [...state.manualPrices, ...livePrices],
      state.region,
      today,
      $("usePromotions").checked,
    );
    const complete = rows.filter((entry) => entry.total !== null);
    const best = Math.min(...complete.map((entry) => entry.total));
    for (const { shop, total, rows: items } of rows) {
      const card = section(shop);
      if (total === null)
        card.append(
          element(
            "p",
            "Неполная корзина · без цены " +
              items.filter((item) => !item.price).length +
              " из " +
              items.length,
          ),
        );
      else
        card.append(
          element(
            "p",
            money(total) +
              (total === best && complete.length > 1
                ? " · минимальная полная стоимость"
                : "") +
              (total > 1700
                ? " · выше лимита"
                : total > state.budget
                  ? " · выше бюджета"
                  : " · в бюджете"),
            { className: "big" },
          ),
        );
      const details = element("details");
      details.append(element("summary", "Позиции и источники"));
      for (const { id, price, packs } of items) {
        const line = element("p", products[id].name + " · ");
        if (!price) line.append("нет актуальной цены");
        else
          line.append(
            `${packs} уп. × ${money(price.price)} · ${price.date} · ${price.conditions}${price.validUntil ? " до " + price.validUntil : ""} · ${price.origin === "catalog" ? "публичный каталог" : "ручной импорт, без автоматической проверки"} · `,
            element("a", "Источник", {
              href: price.source,
              target: "_blank",
              rel: "noopener noreferrer",
            }),
          );
        details.append(line);
      }
      card.append(details);
      view.append(card);
    }
  }

  function installShopping() {
    const state = R.features();
    const form = element("form");
    const region = element("input", null, {
      required: true,
      maxLength: 100,
      value: state.region,
      placeholder: "Например, Москва",
    });
    const budget = element("input", null, {
      required: true,
      type: "number",
      min: 1,
      max: 1700,
      step: 1,
      value: state.budget,
    });
    for (const [label, input] of [
      ["Регион закупок", region],
      ["Бюджет на неделю, ₽", budget],
    ]) {
      const field = element("label", label);
      field.append(input);
      form.append(field);
    }
    form.append(element("button", "Сохранить настройки", { type: "submit" }));
    form.onsubmit = (event) => {
      event.preventDefault();
      R.saveFeatures({
        ...R.features(),
        region: region.value.trim(),
        budget: Number(budget.value),
      });
      renderBasket();
      renderHome();
      $("priceImportStatus").textContent = "Настройки сохранены.";
    };
    const promo = element("input", null, {
      type: "checkbox",
      id: "usePromotions",
    });
    const promoLabel = element("label");
    promoLabel.append(promo, " Учитывать цены с условиями акций");
    promo.onchange = renderBasket;
    const importer = element("input", null, {
      type: "file",
      accept: ".json,application/json",
    });
    const importLabel = element("label", "Импорт цен из JSON");
    importLabel.append(importer);
    importer.onchange = async () => {
      try {
        const file = importer.files[0];
        if (!file) return;
        const prices = R.validatePrices(JSON.parse(await file.text())).map(
          (row) => ({ ...row, origin: "manual" }),
        );
        if (prices.some(({ productId }) => !products[productId]))
          throw Error("В файле есть неизвестный код продукта");
        const next = R.features();
        const key = (row) =>
          JSON.stringify([
            row.shop,
            row.region,
            row.productId,
            row.date,
            row.packQuantity,
            row.conditions,
          ]);
        next.manualPrices = [
          ...new Map(
            [...next.manualPrices, ...prices].map((row) => [key(row), row]),
          ).values(),
        ];
        R.saveFeatures(next);
        $("priceImportStatus").textContent =
          "Импортировано цен: " + prices.length;
        refresh();
      } catch (error) {
        $("priceImportStatus").textContent = error.message;
      } finally {
        importer.value = "";
      }
    };
    const exportSchema = button(
      "Скачать коды продуктов и формат импорта",
      () => {
        download("ration-price-template.json", {
          version: 1,
          fields: [
            "shop",
            "region",
            "productId",
            "packQuantity",
            "price",
            "date",
            "validUntil",
            "conditions",
            "source",
          ],
          products: Object.fromEntries(
            Object.entries(products).map(([id, { name, unit }]) => [
              id,
              { name, unit },
            ]),
          ),
          prices: [],
        });
      },
    );
    $("shopping8").append(
      section(
        "Корзина на неделю",
        element("p", null, { id: "basketDates" }),
        element("ul", null, { id: "basketItems" }),
        form,
        element("p", null, { id: "priceImportStatus", role: "status" }),
      ),
      section(
        "Сравнить магазины",
        element("p", null, { id: "catalogStatus" }),
        promoLabel,
        element("div", null, { id: "storeResults" }),
        importLabel,
        exportSchema,
      ),
    );
  }

  function download(name, data) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    element("a", null, { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setupBackup() {
    $("fullExport").onclick = () =>
      download("ration-8-backup.json", { version: 8, data: R.store.all() });
    $("fullImport").onchange = async (event) => {
      try {
        const file = event.target.files[0];
        if (!file) return;
        const next = R.importBackup(JSON.parse(await file.text()));
        if (confirm("Заменить текущие данные резервной копией?")) {
          R.store.commit(next, true);
          location.reload();
        }
      } catch (error) {
        alert("Не удалось восстановить данные. " + error.message);
      } finally {
        event.target.value = "";
      }
    };
  }

  function refresh() {
    renderHome();
    renderBasket();
    const state = R.features();
    for (const card of document.querySelectorAll(".cook"))
      recipeFacts(card, state);
  }

  if (!R.store.getItem("ration-start"))
    R.store.setItem("ration-start", R.date());
  const home = $("home");
  const todayCard = $("todayplan").closest("section");
  todayCard.prepend(
    element("p", null, { id: "homeDate", className: "eyebrow" }),
  );
  todayCard.id = "todayCard";
  home.querySelector("h1").after(todayCard);
  home.querySelector(".hero strong").id = "homeBudget";
  todayCard.append(element("p", null, { id: "homeReady" }));
  home
    .querySelector(".tiles")
    .before(element("section", null, { id: "homeSuggestions" }));
  const planDate = element("input", null, {
    type: "date",
    value: R.date(),
    id: "planDate",
  });
  planDate.onchange = displayPlan;
  const dateField = element("label", "Начало недели или месяц");
  dateField.append(planDate);
  const week = button("Неделя", () => selectPeriod("week"));
  const month = button("Месяц", () => selectPeriod("month"));
  function selectPeriod(value) {
    period = value;
    week.setAttribute("aria-pressed", String(value === "week"));
    month.setAttribute("aria-pressed", String(value === "month"));
    displayPlan();
  }
  $("menu8").append(
    section(
      "Календарь",
      week,
      month,
      dateField,
      element("div", null, { id: "planGrid" }),
    ),
  );
  selectPeriod("week");

  const filters = element("div", null, { id: "recipesFilter" });
  $("recipes").querySelector("h1").after(filters);
  setupRecipes();
  const preferences = section("Доступная техника");
  const state = R.features();
  for (const name of equipment) {
    const input = element("input", null, {
      type: "checkbox",
      checked: state.equipment[name] !== false,
    });
    const label = element("label", null, { className: "item" });
    label.append(input, element("span", name));
    preferences.append(label);
    input.onchange = () => {
      const data = R.features();
      data.equipment[name] = input.checked;
      R.saveFeatures(data);
      refresh();
    };
  }
  $("kitchen").querySelector("h1").after(preferences);
  $("stock").before(
    section(
      "Сроки и готовые порции",
      element("a", "Записать срок годности", { href: "#smart" }),
      element("p", null, { id: "customStock" }),
    ),
  );
  function updateCustomStock() {
    const view = $("customStock");
    view.replaceChildren();
    for (const [key, { name, quantity, unit }] of Object.entries(
      R.features().customStock,
    )) {
      const amount = element("input", null, {
        type: "number",
        min: 0,
        step: "any",
        value: quantity,
      });
      amount.setAttribute("aria-label", "Остаток: " + name);
      amount.onchange = () => {
        if (!amount.checkValidity() || amount.value === "") return;
        const data = R.features();
        data.customStock[key].quantity = Number(amount.value);
        R.saveFeatures(data);
      };
      const label = element("label", name + " · " + unit);
      label.append(amount);
      view.append(label);
    }
  }
  updateCustomStock();
  installShopping();
  setupBackup();

  const paintNav = () => {
    for (const link of document.querySelectorAll(".bottom a")) {
      if (link.hash === (location.hash || "#home"))
        link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };
  addEventListener("hashchange", paintNav);
  paintNav();
  document.addEventListener("change", refresh);
  addEventListener("ration-legacy-plan", displayPlan);
  let pending = false;
  addEventListener("ration-store", () => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      refresh();
    });
  });
  refresh();
  fetch("./prices.json")
    .then((response) => {
      if (!response.ok) throw Error();
      return response.json();
    })
    .then((payload) => {
      livePrices = R.validatePrices(payload).map((row) => ({
        ...row,
        origin: "catalog",
      }));
      priceStatus = livePrices.length
        ? "Цены из публичного каталога. Актуальность проверяется по каждой позиции."
        : "Для автоматического каталога пока нет разрешённых источников. Доступен импорт цен.";
    })
    .catch(() => {
      priceStatus = "Каталог недоступен. Можно использовать локальный импорт.";
    })
    .finally(refresh);
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => {
        const notice = element("div", null, {
          className: "update-notice",
          hidden: true,
        });
        notice.append(
          "Доступна новая версия. ",
          button("Обновить", () => {
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              () => location.reload(),
              { once: true },
            );
            registration.waiting?.postMessage("activate-update");
          }),
        );
        document.body.append(notice);
        const show = () => {
          notice.hidden =
            !registration.waiting || !navigator.serviceWorker.controller;
        };
        show();
        registration.addEventListener("updatefound", () =>
          registration.installing?.addEventListener("statechange", show),
        );
      })
      .catch(() => {});
  }
})();
