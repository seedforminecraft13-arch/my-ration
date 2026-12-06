(() => {
  const { $, products, element, picker, button, money, displayPlan } = RationUI;
  const R = Ration,
    I = RationInventory,
    M = RationMarket;
  const recipes = Object.keys(window.rationRecipes);
  const knownProducts = Object.entries(products).map(([id, row]) => [
    id,
    row.name,
  ]);
  const equipment = [
    "Аэрогриль",
    "Контактный гриль",
    "Плита",
    "Духовка",
    "Микроволновка",
  ];
  const titleOf = (id) => products[id]?.name || id;
  const label = (title, input) => {
    const node = element("label", title);
    node.append(input);
    return node;
  };
  const submit = (text) => element("button", text, { type: "submit" });
  const section = (title, ...nodes) => {
    const root = element("section");
    root.append(element("h2", title), ...nodes);
    return root;
  };
  const numeric = (value, min, max, step = 1) =>
    element("input", null, {
      type: "number",
      value,
      min,
      max,
      step,
      required: true,
    });
  const checks = (items, selected) =>
    Object.fromEntries(
      items.map(([id, text]) => [
        id,
        {
          text,
          input: element("input", null, {
            type: "checkbox",
            checked: selected.includes(id),
          }),
        },
      ]),
    );
  function fieldset(title, entries) {
    const set = element("fieldset");
    set.append(element("legend", title));
    for (const { text, input } of Object.values(entries)) {
      const row = label(text, input);
      row.className = "inline-check";
      set.append(row);
    }
    return set;
  }
  const checked = (entries) =>
    Object.entries(entries)
      .filter(([, row]) => row.input.checked)
      .map(([id]) => id);
  const nav = $("home").querySelector(".tiles");
  for (const [hash, name, mark] of [
    ["#personal", "Настройки питания", "◎"],
    ["#studio", "Kitchen Studio", "◴"],
    ["#waste", "Zero Waste", "↺"],
  ]) {
    const link = element("a", null, { href: hash });
    const icon = element("span", mark, { className: "symbol" });
    icon.setAttribute("aria-hidden", "true");
    link.append(icon, element("b", name));
    nav.append(link);
  }

  const initial = R.features();
  const profile = $("personal9");
  const prefs = initial.preferences;
  const prefsForm = element("form");
  const note = element("p", null, { role: "status" });
  const meals = numeric(prefs.meals || 3, 1, 3);
  const portions = numeric(initial.portions, 1, 10);
  const cooks = numeric(prefs.cooks || 4, 1, 7);
  const budget = numeric(initial.budget, 1, 100000);
  const maxBudget = numeric(initial.maxBudget, 1, 100000);
  const theme = picker(
    [
      ["dark", "Чёрный титан"],
      ["light", "Светлый титан"],
      ["auto", "Как в системе"],
    ],
    initial.theme,
    "Тема",
  );
  const times = Object.fromEntries(
    [
      ["breakfast", "08:00"],
      ["lunch", "13:00"],
      ["dinner", "19:00"],
    ].map(([key, fallback]) => [
      key,
      element("input", null, {
        type: "time",
        value: prefs.times?.[key] || fallback,
      }),
    ]),
  );
  const likes = checks(knownProducts, prefs.likes || []);
  const excludes = checks(knownProducts, prefs.excludes || []);
  const devices = checks(
    equipment.map((item) => [item, item]),
    equipment.filter((item) => initial.equipment[item] !== false),
  );
  const shops = checks(
    R.shops.map((item) => [item, item]),
    Object.keys(initial.preferredStores).filter(
      (key) => initial.preferredStores[key],
    ),
  );
  const factors = checks(
    [
      ["rating", "Оценки и избранное"],
      ["history", "История готовки"],
      ["waste", "Сроки и отходы"],
      ["cost", "Бюджет и история цен"],
    ],
    ["rating", "history", "waste", "cost"].filter(
      (key) => prefs.factors?.[key] !== false,
    ),
  );
  const quick = checks(
    [
      ["receipts", "Чек"],
      ["stock", "Поступление"],
      ["studio", "Готовка"],
      ["plan", "Меню"],
    ],
    prefs.quick || ["receipts", "stock", "studio"],
  );
  const disclosures = [
    [
      "Предпочтения и ограничения",
      fieldset("Любимые продукты", likes),
      fieldset("Исключить из автоподбора", excludes),
      element(
        "p",
        "Проверяйте состав и маркировку при аллергии. Подбор учитывает только внесённые ингредиенты.",
      ),
    ],
    [
      "Техника и магазины",
      fieldset("Доступная техника", devices),
      fieldset("Предпочтительные магазины", shops),
    ],
    [
      "Персонализация и быстрые действия",
      fieldset("Факторы подбора", factors),
      fieldset("Карточки главного экрана", quick),
    ],
  ];
  for (const [text, input] of [
    ["Приёмов пищи", meals],
    ["Порций на приём", portions],
    ["Дней готовки в неделю", cooks],
    ["Недельный бюджет, ₽", budget],
    ["Максимальный бюджет, ₽", maxBudget],
    ["Тема", theme],
    ["Завтрак", times.breakfast],
    ["Обед", times.lunch],
    ["Ужин", times.dinner],
  ])
    prefsForm.append(label(text, input));
  for (const [title, ...nodes] of disclosures) {
    const details = element("details");
    details.append(element("summary", title), ...nodes);
    prefsForm.append(details);
  }
  const choice = (entries) =>
    Object.fromEntries(
      Object.entries(entries).map(([id, row]) => [id, row.input.checked]),
    );
  prefsForm.onsubmit = (event) => {
    event.preventDefault();
    if (Number(budget.value) > Number(maxBudget.value)) {
      note.textContent = "Максимальный бюджет ниже базового.";
      return;
    }
    const state = R.features();
    R.saveFeatures({
      ...state,
      theme: theme.value,
      portions: Number(portions.value),
      budget: Number(budget.value),
      maxBudget: Number(maxBudget.value),
      equipment: choice(devices),
      preferredStores: choice(shops),
      preferences: {
        setup: true,
        meals: Number(meals.value),
        cooks: Number(cooks.value),
        likes: checked(likes),
        excludes: checked(excludes),
        factors: choice(factors),
        quick: checked(quick),
        times: Object.fromEntries(
          Object.entries(times).map(([key, input]) => [key, input.value]),
        ),
      },
    });
    note.textContent = "Настройки сохранены.";
  };
  const reset = button("Сбросить персонализацию", () => {
    if (!confirm("Сбросить предпочтения, расписание и факторы рекомендаций?"))
      return;
    const state = R.features();
    R.saveFeatures({ ...state, preferences: {}, preferredStores: {} });
    location.reload();
  });
  prefsForm.append(submit("Сохранить профиль"), reset, note);
  profile.append(section("Короткая настройка", prefsForm));

  function excluded(name, state) {
    const ids = Object.keys(window.rationRecipes[name] || {});
    return ids.some((id) => state.preferences.excludes?.includes(id));
  }

  function rank(state = R.features()) {
    const diary = window.rationDiary;
    const inventory = I.inventory(state);
    const history = R.read("ration5-extra", {}).history || [];
    const priceList = RationUI.marketRows();
    const availableEquipment = equipment.filter(
      (name) => state.equipment[name] !== false,
    );
    const use = (key) => state.preferences.factors?.[key] !== false;
    return recipes
      .filter(
        (name) =>
          !excluded(name, state) &&
          RationUI.recipeEquipment(name).every((item) =>
            availableEquipment.includes(item),
          ),
      )
      .map((name) => {
        const ids = Object.keys(window.rationRecipes[name]);
        const values = Object.entries(window.rationRecipes[name]);
        const available = values.filter(([id, qty]) =>
          R.stockAvailable(id, qty * state.portions),
        ).length;
        const expiring = inventory.batches.filter(
          (row) =>
            ids.includes(row.productId) &&
            I.usable(row) &&
            row.expiry &&
            row.expiry <= R.addDays(R.date(), 2),
        ).length;
        const wasted = inventory.journal.filter(
          (entry) =>
            entry.type === "waste" &&
            ids.includes(entry.productId) &&
            !entry.undone,
        ).length;
        const repeats = history
          .slice(-8)
          .filter((entry) => entry.n === name).length;
        const liked = ids.filter((id) =>
          state.preferences.likes?.includes(id),
        ).length;
        const estimated = values.map(([id, qty]) => {
          const matching = priceList.filter(
            (row) =>
              row.productId === id &&
              row.channel !== "city" &&
              M.dayAge(row.date, R.date()) >= 0 &&
              M.dayAge(row.date, R.date()) <= 30,
          );
          if (!matching.length) return null;
          return (
            qty *
            state.portions *
            Math.min(...matching.map((row) => row.price / row.packQuantity))
          );
        });
        const cost = estimated.includes(null)
          ? null
          : estimated.reduce((sum, value) => sum + value, 0);
        const score =
          (available / Math.max(1, ids.length)) * 18 +
          liked * 2 +
          (use("rating")
            ? (diary.ratings[name] || 0) + (state.favorites[name] ? 3 : 0)
            : 0) +
          (use("history") ? -repeats * 1.25 : 0) +
          (use("waste") ? Math.min(7, expiring * 2 + wasted * 0.4) : 0) -
          (use("cost") && cost != null
            ? Math.min(10, cost / (state.budget / 7)) * 3
            : 0);
        return {
          name,
          score,
          available,
          total: ids.length,
          expiring: use("waste") ? expiring : 0,
          cost,
        };
      })
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ru"));
  }
  window.RationPersonal = { rank, excluded };

  const planButtons = element("div", null, { className: "plan-generation" });
  const planMessage = element("p", null, { role: "status" });
  const generate = (special) => {
    const state = R.features();
    const list = rank(state);
    if (!list.length) {
      planMessage.textContent =
        "Для выбранных ограничений пока нет подходящих рецептов.";
      return;
    }
    const day = $("planDate").value || R.date();
    const mealCount = state.preferences.meals || 3;
    const mealSlots =
      mealCount === 1
        ? ["dinner"]
        : mealCount === 2
          ? ["breakfast", "dinner"]
          : ["breakfast", "lunch", "dinner"];
    const cooks = state.preferences.cooks || 7;
    const steps = special ? 1 : 7;
    for (let i = 0; i < steps; i++) {
      const target = R.addDays(day, i);
      if (!special && state.plan[target]) continue;
      const row = { breakfast: "", lunch: "", dinner: "" };
      const cycle = Math.floor((i * cooks) / 7);
      mealSlots.forEach((slot, index) => {
        row[slot] = list[(cycle * mealCount + index) % list.length].name;
      });
      state.plan[target] = row;
    }
    R.saveFeatures(state);
    displayPlan();
    planMessage.textContent = special
      ? "Особое меню сохранено на выбранный день."
      : "Дни без ручного плана заполнены.";
  };
  planButtons.append(
    button("Подобрать неделю", () => generate(false)),
    button("Особое меню на выбранный день", () => {
      if (confirm("Заменить меню выбранного дня?")) generate(true);
    }),
    planMessage,
  );
  $("menu8").prepend(planButtons);

  const editor = element("details");
  editor.append(element("summary", "Добавить свой рецепт"));
  const recipeForm = element("form"),
    recipeStatus = element("p", null, { role: "status" });
  const recipeName = element("input", null, { required: true, maxLength: 80 });
  const recipeSteps = element("textarea", null, {
    required: true,
    rows: 4,
    maxLength: 4000,
    placeholder: "Один шаг на строку",
  });
  const device = picker(
    [["", "Любая техника"], ...equipment.map((value) => [value, value])],
    "",
    "Техника рецепта",
  );
  const ingredients = element("div");
  function ingredient() {
    const row = element("div");
    const id = picker(knownProducts, knownProducts[0]?.[0], "Ингредиент");
    const amount = numeric(1, 0.0001, 100000, "any");
    row.append(
      label("Ингредиент", id),
      label("На одну порцию в единицах склада", amount),
      button("Убрать ингредиент", () => row.remove()),
    );
    ingredients.append(row);
    row.read = () => [id.value, Number(amount.value)];
  }
  ingredient();
  const macros = ["Ккал", "Белок, г", "Жиры, г", "Углеводы, г"].map((text) => [
    text,
    element("input", null, { type: "number", step: "any", min: 0, max: 10000 }),
  ]);
  recipeForm.append(
    label("Название рецепта", recipeName),
    ingredients,
    button("Добавить ингредиент", ingredient),
    label("Шаги приготовления", recipeSteps),
    label("Техника рецепта", device),
    ...macros.map(([text, input]) => label(text, input)),
    submit("Сохранить рецепт"),
    recipeStatus,
  );
  recipeForm.onsubmit = (event) => {
    event.preventDefault();
    const name = recipeName.value.trim();
    const state = R.features();
    if (
      !name ||
      ["__proto__", "constructor", "prototype"].includes(name) ||
      Object.hasOwn(window.rationRecipes, name)
    ) {
      recipeStatus.textContent = "Укажите уникальное название.";
      return;
    }
    const items = Object.create(null);
    for (const row of ingredients.children) {
      const [id, qty] = row.read();
      items[id] = R.round((items[id] || 0) + qty);
    }
    const steps = recipeSteps.value
      .split(/\r?\n/)
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({ text, equipment: device.value }));
    if (!Object.keys(items).length || !steps.length) {
      recipeStatus.textContent = "Добавьте ингредиент и хотя бы один шаг.";
      return;
    }
    const nutrition = macros.every(([, input]) => input.value !== "")
      ? macros.map(([, input]) => Number(input.value))
      : null;
    state.customRecipes = {
      ...state.customRecipes,
      [name]: { ingredients: { ...items }, steps, nutrition },
    };
    R.saveFeatures(state);
    location.reload();
  };
  editor.append(recipeForm);
  $("customRecipes").append(editor);

  const manuals = element("details");
  manuals.append(element("summary", "Мои инструкции к технике"));
  for (const name of equipment) {
    const text = element("textarea", null, {
      rows: 3,
      maxLength: 4000,
      value: I.inventory().manuals[name] || "",
    });
    manuals.append(
      label(name, text),
      button("Сохранить заметку", () => {
        const inventory = I.inventory();
        inventory.manuals[name] = text.value;
        I.commit(inventory, []);
      }),
    );
  }
  $("kitchen").append(manuals);

  const analytics = $("marketAnalytics");
  const item = picker(
    knownProducts,
    knownProducts[0]?.[0],
    "Товар для истории цен",
  );
  const range = picker(
    [
      ["7", "7 дней"],
      ["30", "30 дней"],
      ["90", "90 дней"],
    ],
    "30",
    "Период истории",
  );
  const barcode = element("input", null, {
    inputMode: "numeric",
    pattern: "[0-9]{8,14}",
    placeholder: "Только точные совпадения",
  });
  const unitFilter = picker(
    [
      ["", "Все единицы"],
      ["кг", "кг"],
      ["л", "л"],
      ["шт.", "шт."],
      ["уп.", "уп."],
      ["ед. склада", "Единица склада"],
    ],
    "",
    "Единица сравнения",
  );
  const target = element("input", null, {
    type: "number",
    min: 0,
    max: 1000000,
    step: 0.01,
  });
  const favorite = element("input", null, { type: "checkbox" });
  const offerList = element("div");
  const targetNote = element("p", null, { role: "status" });
  function updateTargets() {
    const state = R.features();
    target.value = state.targetPrices[item.value]?.value ?? "";
    unitFilter.value = state.targetPrices[item.value]?.unit || "";
    favorite.checked = !!state.favoriteProducts[item.value];
    showPrices();
  }
  function showPrices() {
    const state = R.features(),
      all = RationUI.marketRows().filter(
        (row) => !state.region || M.scoped(row, { ...state, storeKeys: [] }),
      );
    const matches = M.statistics(
      all,
      item.value,
      R.date(),
      Number(range.value),
      barcode.value.trim(),
    ).filter(
      ({ latest }) => !unitFilter.value || latest.unit === unitFilter.value,
    );
    const goal = state.targetPrices[item.value];
    const current = M.eligibleOffers(all, state, R.date());
    const reached =
      goal &&
      current.some((row) => {
        const normalized = M.unitPrice(row) || {
          value: row.price / row.packQuantity,
          unit: "ед. склада",
        };
        return (
          row.productId === item.value &&
          normalized.unit === goal.unit &&
          normalized.value <= goal.value
        );
      });
    targetNote.textContent = reached
      ? "Целевая цена достигнута в актуальном предложении."
      : "";
    offerList.replaceChildren();
    if (!matches.length)
      offerList.append(
        element("p", "Для товара пока нет сопоставимой истории."),
      );
    for (const row of matches.slice(0, 30)) {
      const { latest, count, min, max, mean, previousMean } = row;
      const suffix = "/" + latest.unit;
      const base = element(
        "p",
        M.pointLabel(latest.row) +
          " · " +
          (latest.row.name || titleOf(item.value)) +
          " · " +
          latest.row.date +
          " · " +
          money(latest.value) +
          suffix +
          " · наблюдений " +
          count,
      );
      offerList.append(
        base,
        element(
          "p",
          "Мин. " +
            money(min) +
            suffix +
            " · макс. " +
            money(max) +
            suffix +
            " · средняя " +
            money(mean) +
            suffix,
        ),
      );
      if (previousMean != null)
        offerList.append(
          element(
            "p",
            "Предыдущая средняя " +
              money(previousMean) +
              suffix +
              (latest.value < previousMean
                ? " · текущая цена ниже исторической"
                : " · текущая цена не ниже исторической"),
          ),
        );
    }
  }
  item.onchange = updateTargets;
  range.onchange = showPrices;
  unitFilter.onchange = showPrices;
  barcode.oninput = showPrices;
  analytics.append(
    element("h3", "История и целевые цены"),
    label("Товар", item),
    label("Период", range),
    label("Штрихкод товара", barcode),
    label("Единица сравнения", unitFilter),
    label("Целевая цена, ₽", target),
    label("Избранный товар", favorite),
    button("Сохранить цель", () => {
      const state = R.features();
      if (
        target.value !== "" &&
        (!target.checkValidity() || !unitFilter.value)
      ) {
        targetNote.textContent = "Выберите единицу и укажите допустимую цену.";
        return;
      }
      if (target.value === "") delete state.targetPrices[item.value];
      else
        state.targetPrices[item.value] = {
          value: Number(target.value),
          unit: unitFilter.value,
        };
      state.favoriteProducts[item.value] = favorite.checked;
      R.saveFeatures(state);
    }),
    targetNote,
    offerList,
  );
  updateTargets();

  const quickActions = element("div", null, { className: "quick-actions" });
  $("todayCard").after(quickActions);
  function paint() {
    const state = R.features();
    const theme =
      state.theme === "auto"
        ? matchMedia("(prefers-color-scheme:light)").matches
          ? "light"
          : "dark"
        : state.theme;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "light" ? "#ebedf0" : "#101113";
    quickActions.replaceChildren();
    if (!state.preferences.setup)
      quickActions.append(
        element("a", "Настроить питание", { href: "#personal" }),
      );
    const links = {
      receipts: ["К чекам", "#diary"],
      stock: ["Добавить запасы", "#stockpage"],
      studio: ["Начать готовить", "#studio"],
      plan: ["Открыть меню", "#menu"],
    };
    for (const key of state.preferences.quick || [
      "receipts",
      "stock",
      "studio",
    ]) {
      if (links[key])
        quickActions.append(
          element("a", links[key][0], { href: links[key][1] }),
        );
    }
    showPrices();
  }
  addEventListener("ration-store", () => queueMicrotask(paint));
  addEventListener("ration-catalog", paint);
  matchMedia("(prefers-color-scheme:light)").addEventListener?.(
    "change",
    paint,
  );
  paint();
  window.dispatchEvent(new Event("ration-personal-ready"));
})();
