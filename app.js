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
  const basketGroups = [
    ["Молочные продукты", [6, 10, 11, 38, 41]],
    ["Мясо и птица", [0, 1, 3, 4, 12, 28, 35, 37, 40]],
    ["Овощи и фрукты", [19, 22, 29, 30, 31, 32, 39]],
    ["Крупы и макароны", [7, 8, 13, 14, 15, 21, 34, 36]],
    ["Хлеб и выпечка", [23, 26, 27]],
    ["Сладости", [18, 24, 25, 42]],
  ];
  const basketCategory = new Map(
    basketGroups.flatMap(([label, ids]) =>
      ids.map((id) => [String(id), label]),
    ),
  );

  const money = (amount) =>
    amount.toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
  const dateLabel = (day) =>
    new Date(day + "T12:00:00").toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      weekday: "short",
    });
  const presets = [...document.querySelectorAll("#legacy-archive .day")].map(
    (row) => names.find((name) => row.textContent.includes(name)),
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
  let localBasket = [];
  let livePrices = [];
  let priceStatus = "Загрузка каталога…";
  let period = "week";
  let selectedPlanDay;
  const dayRenderers = new WeakMap();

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

  window.RationUI = {
    $,
    products,
    productCategory: (id) => basketCategory.get(String(id)) || "Прочее",
    element,
    picker,
    button,
    money,
    displayPlan,
    selectedPlanDate: () => selectedPlanDay || R.date(),
    recipeEquipment: needDevices,
    datePlan,
    recipeLink,
    marketRows: () => [
      ...R.features().manualPrices,
      ...livePrices,
      ...window.RationMarket.receiptOffers(window.rationDiary, R.features()),
    ],
  };

  function findRecipe(name) {
    return [...document.querySelectorAll(".cook")].find(
      (item) => item.dataset.recipe === name,
    );
  }

  function recipeLink(name, preserveFilters = false) {
    const link = element("a", name, { href: "#recipes" });
    link.onclick = () => {
      const card = findRecipe(name);
      if (!preserveFilters)
        document.querySelectorAll("#recipesFilter input").forEach((input) => {
          if (input.type === "search") {
            input.value = "";
            input.dispatchEvent(new Event("input"));
          }
          if (input.checked) {
            input.checked = false;
            input.dispatchEvent(new Event("change"));
          }
        });
      for (let node = card; node; node = node.parentElement) {
        if (node.tagName === "DETAILS") node.open = true;
        if (node.hidden) node.hidden = false;
      }
      requestAnimationFrame(() => {
        const target = card?.closest("details");
        target?.scrollIntoView({ block: "start" });
        target?.querySelector("summary")?.focus({ preventScroll: true });
      });
    };
    return link;
  }

  function datePlan(day, state) {
    const start = R.store.getItem("ration-start") || R.date();
    const offset = Math.round((Date.parse(day) - Date.parse(start)) / 86400000);
    const weekday = (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7;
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
    const stockView = R.stockView();
    const previousRail = grid.previousElementSibling;
    if (previousRail?.classList.contains("week-rail")) previousRail.remove();
    const rail = element("nav", null, {
      className: "week-rail compact-calendar",
    });
    rail.setAttribute("aria-label", "Дни плана");
    grid.before(rail);
    if (
      !selectedPlanDay ||
      selectedPlanDay < start ||
      selectedPlanDay >= R.addDays(start, count)
    )
      selectedPlanDay = start;
    const weekday = new Intl.DateTimeFormat("ru", {
      weekday: "short",
      timeZone: "UTC",
    });
    for (let i = 0; i < count; i++) {
      const day = R.addDays(start, i);
      const plan = datePlan(day, state);
      const card = element("div", null, { className: "plan-day" });
      card.dataset.day = day;
      const jump = button(null, () => focusDay(day));
      jump.dataset.day = day;
      jump.setAttribute(
        "aria-label",
        dateLabel(day) + (day === today ? ", сегодня" : ""),
      );
      jump.classList.toggle("calendar-today", day === today);
      if (Object.hasOwn(state.plan, day))
        jump.classList.add("calendar-planned");
      jump.append(
        element("span", weekday.format(new Date(day + "T12:00:00Z"))),
        element("strong", String(Number(day.slice(8)))),
      );
      rail.append(jump);
      dayRenderers.set(card, () => renderDay(card, day, plan));
      grid.append(card);
    }
    grid.classList.add("selected-day-grid");
    focusDay(selectedPlanDay);

    function renderDay(card, day, plan) {
      card.append(element("h3", dateLabel(day)));
      let total = 0;
      for (const [slot, label] of RationPlanner.slots) {
        const name = plan[slot] || "";
        const portion = plan.portionOverrides?.[slot] || state.portions;
        const kcal = window.rationNutrition?.(name)?.[0];
        if (name && kcal) total += kcal * portion;
        const options = [
          ["", "Без блюда"],
          ...names
            .filter((value) => {
              const type = RationLibrary.records[value]?.category ?? 1;
              return (
                value === name ||
                type ===
                  (slot === "breakfast"
                    ? 0
                    : slot === "side"
                      ? 2
                      : slot === "snack"
                        ? 3
                        : 1)
              );
            })
            .map((value) => [value, value]),
        ];
        const select = picker(options, name, label + " " + dateLabel(day));
        select.dataset.recipePicker = "";
        select.dataset.portions = portion;
        select.onchange = () => {
          const next = R.features();
          const previous = next.plan[day] || {};
          next.plan[day] = {
            ...previous,
            [slot]: select.value,
            generated: { ...previous.generated, [slot]: false },
            reheat: { ...previous.reheat, [slot]: false },
          };
          R.saveFeatures(next);
          displayPlan();
          focusDay(day);
        };
        const field = element("div", null, { className: "plan-field" });
        const caption = [label, state.preferences.times?.[slot]]
          .filter(Boolean)
          .join(" · ");
        field.append(element("small", caption));
        if (!name) {
          select.dataset.emptyLabel = "Добавить блюдо";
          field.append(select);
        }
        if (name) {
          const record = RationLibrary.records[name];
          const ready = plan.reheat?.[slot];
          const selected = element("div", null, { className: "meal-card" });
          const photo = element("div", null, {
            className: "dish-photo meal-thumbnail",
          });
          paintDish(photo, name);
          selected.append(
            photo,
            recipeLink(name),
            element(
              "small",
              [
                record?.minutes && record.minutes + " мин",
                kcal && Math.round(kcal * portion) + " ккал",
                ready
                  ? "Разогрев"
                  : Object.entries(window.rationRecipes[name] || {}).every(
                        ([id, n]) => stockView(id, n * portion),
                      )
                    ? "Есть в запасах"
                    : "Проверить продукты",
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          );
          field.append(selected);
        }
        const actions = element("details", null, {
          className: "meal-actions",
        });
        if (name) {
          const menu = element("summary", "Изменить");
          menu.setAttribute("aria-label", "Изменить: " + label);
          actions.append(menu);
          select.dataset.emptyLabel = "Заменить блюдо";
          select.dataset.actionLabel = "Заменить · " + label;
          actions.append(select);
          const locked = state.planLocks?.[day]?.[slot];
          const toggle = button(locked ? "Открепить" : "Закрепить", () => {
            const next = R.features();
            next.plan[day] = { ...next.plan[day], [slot]: name };
            next.planLocks[day] = { ...next.planLocks[day], [slot]: !locked };
            R.saveFeatures(next);
            displayPlan();
            focusDay(day);
          });
          toggle.setAttribute("aria-pressed", String(!!locked));
          const fav = button(
            state.favorites[name] ? "Убрать из избранного" : "В избранное",
            () => {
              const next = R.features();
              next.favorites[name] = !next.favorites[name];
              R.saveFeatures(next);
              displayPlan();
              focusDay(day);
            },
          );
          const portions = element("input", null, {
            type: "number",
            min: 1,
            max: 10,
            value: portion,
          });
          portions.setAttribute("aria-label", "Порции · " + label);
          portions.onchange = () => {
            if (!portions.checkValidity() || !portions.value) return;
            const next = R.features(),
              previous = next.plan[day] || {};
            next.plan[day] = {
              ...previous,
              portionOverrides: {
                ...previous.portionOverrides,
                [slot]: Number(portions.value),
              },
            };
            R.saveFeatures(next);
            displayPlan();
            focusDay(day);
          };
          const date = element("input", null, { type: "date", value: day });
          date.setAttribute("aria-label", "Дата переноса · " + label);
          const move = button("Перенести", () => {
            if (!R.validDate(date.value) || date.value === day) return;
            const next = R.features();
            const destination = datePlan(date.value, next)[slot];
            if (destination && !confirm("Заменить блюдо в выбранный день?"))
              return;
            next.plan[date.value] = {
              ...next.plan[date.value],
              [slot]: name,
              generated: {
                ...next.plan[date.value]?.generated,
                [slot]: false,
              },
              portionOverrides: {
                ...next.plan[date.value]?.portionOverrides,
                [slot]: portion,
              },
              reheat: { ...next.plan[date.value]?.reheat, [slot]: false },
            };
            next.plan[day] = { ...next.plan[day], [slot]: "" };
            if (next.planLocks[day]) delete next.planLocks[day][slot];
            R.saveFeatures(next);
            displayPlan();
            focusDay(day);
          });
          const studio = element("a", "Начать приготовление", {
            href: "#studio",
          });
          studio.onclick = () =>
            window.RationStudio?.open(
              name,
              portion * (plan.batch?.[slot] || 1),
            );
          const logged = state.loggedMeals[day]?.[slot];
          const eat = button(
            logged ? "Приём пищи записан" : "Отметить приём пищи",
            () => {
              const previous = R.features();
              if (previous.loggedMeals[day]?.[slot] || day > R.date()) return;
              const diary = R.clone(window.rationDiary);
              const extra = R.read("ration5-extra", {
                history: [],
                ready: {},
                weights: [],
              });
              const nutrients = window.rationNutrition(name) || [];
              const actual =
                day === R.date()
                  ? Math.min(portion, extra.ready[name] || 0)
                  : 0;
              if (actual) {
                const tracks = (extra.history || []).filter(
                  (entry) => entry.n === name && entry.operationId,
                );
                let remaining = Math.max(
                  0,
                  actual -
                    Math.max(
                      0,
                      (extra.ready[name] || 0) -
                        tracks.reduce(
                          (sum, entry) =>
                            sum + Math.max(0, entry.q - (entry.eaten || 0)),
                          0,
                        ),
                    ),
                );
                for (const entry of tracks) {
                  const used = Math.min(
                    remaining,
                    Math.max(0, entry.q - (entry.eaten || 0)),
                  );
                  if (used) {
                    entry.eaten = (entry.eaten || 0) + used;
                    remaining -= used;
                  }
                }
                extra.ready[name] -= actual;
              }
              diary.food.push({
                date: day,
                name,
                kcal: nutrients[0] != null ? nutrients[0] * portion : null,
                protein: nutrients[1] != null ? nutrients[1] * portion : null,
                fat: nutrients[2] != null ? nutrients[2] * portion : null,
                carbs: nutrients[3] != null ? nutrients[3] * portion : null,
                planSlot: slot,
              });
              previous.loggedMeals[day] = {
                ...previous.loggedMeals[day],
                [slot]: true,
              };
              R.store.commit({
                "ration7-data": JSON.stringify(diary),
                "ration5-extra": JSON.stringify(extra),
                "ration8-features": JSON.stringify(previous),
              });
              Object.assign(window.rationDiary, diary);
              displayPlan();
              focusDay(day);
            },
          );
          eat.disabled = !!logged || day > R.date();
          actions.append(toggle, fav, portions, date, move, studio, eat);
        }
        card.append(field);
        if (name) card.append(actions);
      }
      card.prepend(
        element(
          "p",
          total
            ? "План · ≈ " + Math.round(total) + " ккал"
            : "Калорийность зависит от выбранных блюд",
          { className: "day-total" },
        ),
      );
    }
  }

  function focusDay(day) {
    const grid = $("planGrid");
    const target = grid.querySelector('[data-day="' + day + '"]');
    if (!target) return;
    const render = dayRenderers.get(target);
    if (render) {
      render();
      dayRenderers.delete(target);
    }
    selectedPlanDay = day;
    for (const card of grid.children) card.hidden = card.dataset.day !== day;
    for (const item of grid.previousElementSibling.children) {
      if (item.dataset.day === day) item.setAttribute("aria-current", "date");
      else item.removeAttribute("aria-current");
    }
  }

  function paintDish(photo, name) {
    const record = RationLibrary.records[name];
    const legacy = record?.legacy;
    if (legacy != null) {
      photo.style.backgroundPosition = `${(legacy % 5) * 25}% ${Math.floor(legacy / 5) * 50}%`;
      return;
    }
    if (record) {
      photo.classList.add("category-photo");
      photo.style.backgroundPosition = `${(record.category % 2) * 100}% ${Math.floor(record.category / 2) * 100}%`;
      photo.setAttribute(
        "aria-label",
        "Иллюстрация категории · " + RationLibrary.categories[record.category],
      );
    } else photo.classList.add("user-recipe-photo");
  }
  window.RationUI.paintDish = paintDish;

  function renderHome() {
    const state = R.features();
    const today = R.date();
    const plan = datePlan(today, state);
    const target = $("todayplan");
    target.replaceChildren();
    const now = new Date();
    const clock = now.toTimeString().slice(0, 5);
    const upcoming = RationPlanner.slots
      .map(([slot]) => [slot, state.preferences.times?.[slot]])
      .filter(
        ([slot, time]) =>
          plan[slot] && /^\d{2}:\d{2}$/.test(time || "") && time >= clock,
      )
      .sort((a, b) => a[1].localeCompare(b[1]))[0]?.[0];
    for (const [slot, label] of RationPlanner.slots) {
      if (!plan[slot]) continue;
      const name = plan[slot];
      const row = recipeLink(name);
      row.className = "today-meal";
      if (slot === upcoming) row.classList.add("today-next-meal");
      const photo = element("span", null, {
        className: "dish-photo meal-thumbnail",
      });
      paintDish(photo, name);
      photo.setAttribute("aria-hidden", "true");
      const time = state.preferences.times?.[slot];
      const minutes = RationLibrary.records[name]?.minutes;
      const details = element("span", null, { className: "today-meal-copy" });
      details.append(
        element(
          "small",
          [slot === upcoming && "Далее", label, time]
            .filter(Boolean)
            .join(" · "),
        ),
        element("strong", name),
      );
      if (minutes) details.append(element("small", minutes + " мин"));
      row.replaceChildren(photo, details);
      target.append(row);
    }
    if (!target.childNodes.length)
      target.textContent = "Добавьте блюдо в план на сегодня.";
    $("homeDate").textContent = dateLabel(today);
    if ($("homeBudget").textContent !== money(state.budget))
      $("homeBudget").textContent = money(state.budget);
    $("homeMaxBudget").textContent = money(state.maxBudget);
    $("budgetAmount").textContent = money(state.budget);
    const ready = Object.entries(
      R.read("ration5-extra", {}).ready || {},
    ).filter(([, count]) => count > 0);
    $("homeReady").textContent = ready.length
      ? "Готовые порции · " +
        ready.map(([name, count]) => name + " × " + count).join(", ")
      : "";
    const stockView = R.stockView();
    const defaultSuggestions = names
      .filter(
        (name) =>
          canCook(name, state) &&
          Object.entries(window.rationRecipes[name]).every(([id, quantity]) =>
            stockView(id, quantity),
          ),
      )
      .sort(
        (a, b) =>
          Number(!!state.favorites[b]) - Number(!!state.favorites[a]) ||
          (window.rationDiary.ratings[b] || 0) -
            (window.rationDiary.ratings[a] || 0),
      );
    const suggestions = window.RationPersonal
      ? window.RationPersonal.rank(state)
          .filter((entry) => entry.available === entry.total)
          .map((entry) => entry.name)
      : defaultSuggestions;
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
    11: [20, 280, 14, 23, 4],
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
    38: [200, 125, 17, 5, 3],
    39: [165, 52, 0.3, 0.2, 14],
    42: [7, 540, 6, 33, 54],
    40: [20, 145, 21, 5.5, 1.5],
    41: [20, 403, 25, 33, 1.3],
  };
  const typicalNutrition = (name) =>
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

  window.rationNutrition = (name) => {
    const custom = R.features().customRecipes[name];
    if (custom?.nutrition?.length === 4) return custom.nutrition;
    if (
      Object.keys(window.rationRecipes[name] || {}).some((id) => !typical[id])
    )
      return null;
    return typicalNutrition(name);
  };

  function recipeFacts(card, state) {
    const name = card.dataset.recipe;
    const quantity = Number(card.querySelector(".qty").value) || 1;
    const nutrients = window.rationNutrition(name);
    const [kcal, protein, fat, carbs] = (nutrients || []).map((value) =>
      Math.round(value * quantity),
    );
    const inventory = RationInventory.inventory(state);
    const receiptPrices = window.rationDiary.prices.filter(
      (row) =>
        row.productId != null &&
        Number.isFinite(row.unitPrice) &&
        row.unitPrice >= 0,
    );
    const rates = Object.entries(window.rationRecipes[name]).map(
      ([id, amount]) => {
        let remaining = amount * quantity,
          inventoryCost = 0,
          known = true;
        for (const batch of inventory.batches
          .filter((row) => row.productId === id && RationInventory.usable(row))
          .sort(RationInventory.fefo)) {
          if (remaining <= 0) break;
          const part = Math.min(remaining, batch.quantity);
          if (!Number.isFinite(batch.unitCost)) known = false;
          else inventoryCost += part * batch.unitCost;
          remaining = R.round(remaining - part);
        }
        if (known && remaining === 0) return inventoryCost / quantity;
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
    const text = nutrients
      ? `Оценка на ${quantity} порц. · ${kcal} ккал · Б ${protein} г · Ж ${fat} г · У ${carbs} г`
      : "Укажите КБЖУ своего рецепта";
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
    const search = element("input", null, {
      type: "search",
      placeholder: "Найти рецепт",
    });
    search.setAttribute("aria-label", "Поиск рецептов");
    const category = picker(
      [
        ["", "Все категории"],
        ...RationLibrary.categories.map((value, i) => [String(i), value]),
      ],
      "",
      "Категория рецепта",
    );
    const timing = picker(
      [
        ["", "Любое время"],
        ["15", "До 15 минут"],
        ["30", "До 30 минут"],
      ],
      "",
      "Время рецепта",
    );
    const availability = picker(
      [
        ["", "Все рецепты"],
        ["ready", "Есть продукты"],
        ["recent", "Недавно приготовленные"],
      ],
      "",
      "Фильтр по запасам",
    );
    const calorie = picker(
      [
        ["", "Любая калорийность"],
        ["350", "До 350 ккал"],
        ["650", "До 650 ккал"],
      ],
      "",
      "Калорийность рецепта",
    );
    const panel = element("details", null, {
      className: "recipe-filter-panel",
    });
    panel.append(element("summary", "Фильтры"), timing, availability, calorie);
    const count = element("p", null, {
      className: "recipe-results",
      role: "status",
    });
    const categoryRail = element("div", null, {
      className: "recipe-category-rail",
    });
    for (const option of category.options) {
      const chip = button(option.label, () => {
        category.value = option.value;
        update();
      });
      chip.dataset.category = option.value;
      categoryRail.append(chip);
    }
    const catalogCards = new Map();
    for (const card of document.querySelectorAll(".cook")) {
      if (!catalogCards.has(card.dataset.recipe))
        catalogCards.set(card.dataset.recipe, card);
    }
    const featured = element("section", null, { className: "recipe-gallery" });
    featured.setAttribute("aria-label", "Каталог рецептов");
    filters.append(search, categoryRail, panel, count, featured);
    for (const input of [timing, availability, calorie])
      input.onchange = update;
    search.oninput = update;
    function update() {
      const state = R.features();
      const recent = new Set(
        (R.read("ration5-extra", {}).history || [])
          .slice(-20)
          .map((row) => row.n),
      );
      for (const card of document.querySelectorAll(".cook")) {
        const name = card.dataset.recipe;
        const record = RationLibrary.records[name];
        card.closest("details").hidden =
          !R.normalize(name).includes(R.normalize(search.value)) ||
          (category.value !== "" &&
            record?.category !== Number(category.value)) ||
          (timing.value &&
            (!record || record.minutes > Number(timing.value))) ||
          (calorie.value &&
            (window.rationNutrition(name)?.[0] ?? Infinity) >
              Number(calorie.value)) ||
          (availability.value === "recent" && !recent.has(name)) ||
          (availability.value === "ready" &&
            !Object.entries(window.rationRecipes[name]).every(([id, q]) =>
              R.stockAvailable(id, q),
            )) ||
          (onlyFavorites.checked && !state.favorites[name]) ||
          (onlyEquipment.checked && !canCook(name, state));
      }
      for (const chip of categoryRail.children)
        chip.setAttribute(
          "aria-pressed",
          String(chip.dataset.category === category.value),
        );
      let shown = 0;
      const stock = R.stockView();
      for (const entry of featured.querySelectorAll("[data-recipe]")) {
        const name = entry.dataset.recipe;
        const card = catalogCards.get(name);
        entry.hidden = !card || card.closest("details").hidden;
        if (entry.hidden) continue;
        shown++;
        const ready = Object.entries(window.rationRecipes[name]).every(
          ([id, q]) => stock(id, q * state.portions),
        );
        const minutes = RationLibrary.records[name]?.minutes;
        const kcal = window.rationNutrition?.(name)?.[0];
        entry.querySelector("small").textContent = [
          minutes && minutes + " мин",
          kcal && "≈ " + Math.round(kcal) + " ккал",
          ready && "Есть продукты",
        ]
          .filter(Boolean)
          .join(" · ");
      }
      count.textContent = shown ? "Рецептов: " + shown : "Рецепты не найдены";
    }
    for (const [input, text] of [
      [onlyFavorites, "Избранное"],
      [onlyEquipment, "По моей технике"],
    ]) {
      const label = element("label");
      label.append(input, document.createTextNode(text));
      panel.append(label);
      input.onchange = update;
    }
    for (const name of names) {
      if (!catalogCards.has(name)) continue;
      const item = recipeLink(name, true);
      item.dataset.recipe = name;
      const photo = element("span", null, { className: "dish-photo" });
      photo.setAttribute("aria-hidden", "true");
      if (RationLibrary.records[name]?.legacy != null) paintDish(photo, name);
      else {
        photo.classList.add("recipe-photo-missing");
        const icon = element("img", null, {
          src: "icons/cooking-pot.svg",
          alt: "",
          className: "ui-icon",
        });
        photo.append(icon);
      }
      item.replaceChildren(photo, element("strong", name), element("small"));
      featured.append(item);
    }
    const originals = element("details", null, {
      className: "recipe-originals",
    });
    originals.append(element("summary", "Полные рецепты и шаги"));
    while (filters.nextElementSibling)
      originals.append(filters.nextElementSibling);
    filters.after(originals);
    update();
    addEventListener("ration-store", () => queueMicrotask(update));
    for (const card of document.querySelectorAll(".cook")) {
      const name = card.dataset.recipe;
      const photo = element("div", null, { className: "dish-photo" });
      photo.setAttribute("role", "img");
      photo.setAttribute("aria-label", "Иллюстрация · " + name);
      paintDish(photo, name);
      if (RationLibrary.records[name])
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
      card.closest("details").addEventListener("toggle", () => {
        if (card.closest("details").open) recipeFacts(card, R.features());
      });
      card
        .querySelector(".qty")
        .addEventListener("input", () => recipeFacts(card, R.features()));
    }
  }

  function paintFavorite(button, active) {
    button.textContent = active ? "★ В избранном" : "☆ В избранное";
    button.setAttribute("aria-pressed", String(active));
  }

  function renderDelivery(state, all, today) {
    const view = $("marketDelivery");
    const address = state.deliveryAddress || "";
    const zones = [
      ...new Set(
        all
          .filter((row) => row.channel === "delivery")
          .map((row) => row.shop + "|" + (row.deliveryZone || "")),
      ),
    ];
    const signature = JSON.stringify([
      address,
      state.deliveryChecks,
      zones,
      today,
    ]);
    if (view.dataset.signature === signature) return;
    view.dataset.signature = signature;
    const field = element("input", null, {
      type: "text",
      maxLength: 250,
      value: address,
      placeholder: "Москва, улица, дом",
    });
    const label = element("label", "Адрес доставки в этом приложении");
    label.append(field);
    field.onchange = () => {
      const current = R.features();
      if (current.deliveryAddress !== field.value.trim())
        R.saveFeatures({
          ...current,
          deliveryAddress: field.value.trim(),
          deliveryChecks: {},
        });
    };
    view.replaceChildren(
      label,
      element(
        "p",
        "Адрес хранится на устройстве. Пока автоматическая проверка недоступна, проверьте его на сайте сервиса и сохраните результат здесь.",
      ),
    );
    if (
      address &&
      !Object.values(state.deliveryChecks || {}).some(
        (check) =>
          check.address === address &&
          check.available &&
          check.zone &&
          isCurrentCheck(check.date, today),
      )
    ) {
      view.append(
        element("p", "Для этого адреса цены доставки ещё не привязаны."),
      );
    }
    for (const shop of R.shops) {
      const candidates = zones
        .map((zone) => zone.split("|"))
        .filter(([name, zone]) => name === shop && zone)
        .map(([, zone]) => zone);
      if (!Object.hasOwn(R.express, shop) && !candidates.length) continue;
      const check = state.deliveryChecks?.[shop];
      const card = element("div", null, { className: "express-card" });
      const mark = window.RationRetail?.inline(shop);
      if (mark) card.append(mark);
      card.append(element("h3", shop));
      if (R.express[shop])
        card.append(
          element("a", "Проверить адрес на сайте", {
            href: R.express[shop],
            target: "_blank",
            rel: "noopener noreferrer",
          }),
        );
      const currentCheck =
        check?.address === address && isCurrentCheck(check.date, today)
          ? check
          : null;
      const status = !address
        ? "Укажите адрес"
        : currentCheck?.available === true
          ? "По вашей проверке доставка доступна"
          : currentCheck?.available === false
            ? "Вы отметили, что сервис не доставляет"
            : "Доставка по адресу ещё не проверена";
      card.append(element("p", status, { role: "status" }));
      card.append(
        element(
          "p",
          candidates.length
            ? "Для расчёта корзины нужна подтверждённая зона каталога."
            : "Актуальные цены и условия доставки для расчёта корзины пока недоступны.",
        ),
      );
      if (address) {
        const saveCheck = (available, zone = "") => {
          const current = R.features();
          if (current.deliveryAddress !== address) return;
          R.saveFeatures({
            ...current,
            deliveryChecks: {
              ...current.deliveryChecks,
              [shop]: { address, zone, available, date: today },
            },
          });
        };
        const delivers = button("Доставляет", () =>
          saveCheck(
            true,
            candidates.includes(currentCheck?.zone) ? currentCheck.zone : "",
          ),
        );
        const unavailable = button("Не доставляет", () => saveCheck(false));
        delivers.setAttribute(
          "aria-pressed",
          String(currentCheck?.available === true),
        );
        unavailable.setAttribute(
          "aria-pressed",
          String(currentCheck?.available === false),
        );
        card.append(delivers, unavailable);
        if (currentCheck?.available === true && candidates.length) {
          const zone = picker(
            [
              ["", "Выберите подтверждённую зону"],
              ...candidates.map((id) => [id, id]),
            ],
            candidates.includes(currentCheck.zone) ? currentCheck.zone : "",
            "Зона · " + shop,
          );
          zone.onchange = () => saveCheck(true, zone.value);
          card.append(zone);
        }
      }
      view.append(card);
    }
  }

  function isCurrentCheck(date, today) {
    const age = window.RationMarket.dayAge(date, today);
    return age >= 0 && age <= 7;
  }

  function productPreferenceSettings() {
    const details = element("details");
    const form = element("form");
    const entries = Object.entries(products).map(([id, product]) => [
      id,
      product.name,
    ]);
    const product = picker(
      entries,
      entries[0][0],
      "Продукт для правил закупки",
    );
    const fields = [
      ["preferredBrand", "Предпочтительный бренд", false],
      ["requiredBrand", "Только бренд", false],
      ["excludedBrands", "Исключённые бренды через запятую", true],
      ["allowedVariants", "Допустимые разновидности через запятую", true],
      ["excludedVariants", "Исключённые разновидности через запятую", true],
      ["excludedAllergens", "Исключённые аллергены через запятую", true],
    ].map(([key, title, list]) => {
      const field = element("input", null, { maxLength: 250 });
      const label = element("label", title);
      label.append(field);
      return { key, list, field, label };
    });
    const exactProduct = element("input", null, { type: "checkbox" });
    const exactLabel = element("label", "Запретить замену на другой продукт");
    exactLabel.prepend(exactProduct);
    const read = () => {
      const prefs = R.features().productPreferences?.[product.value] || {};
      exactProduct.checked = prefs.exactProduct === true;
      for (const { key, list, field } of fields)
        field.value = list ? (prefs[key] || []).join(", ") : prefs[key] || "";
    };
    product.onchange = read;
    form.append(
      product,
      exactLabel,
      ...fields.map(({ label }) => label),
      element("button", "Сохранить правила продукта", { type: "submit" }),
    );
    form.onsubmit = (event) => {
      event.preventDefault();
      const state = R.features();
      const preferences = { ...state.productPreferences };
      const rule = Object.fromEntries(
        fields.flatMap(({ key, list, field }) => {
          const value = list
            ? field.value.split(",").map(R.normalize).filter(Boolean)
            : R.normalize(field.value);
          return value.length ? [[key, value]] : [];
        }),
      );
      if (exactProduct.checked) rule.exactProduct = true;
      if (Object.keys(rule).length) preferences[product.value] = rule;
      else delete preferences[product.value];
      R.saveFeatures({ ...state, productPreferences: preferences });
    };
    read();
    details.append(element("summary", "Предпочтения по продуктам"), form);
    return details;
  }

  function marketAccounts() {
    const accounts = element("div", null, { className: "market-accounts" });
    const logos = element("div", null, { className: "market-account-logos" });
    function paintLogos() {
      for (const shop of R.shops) {
        const mark = window.RationRetail?.badge(shop);
        if (mark) logos.append(mark);
      }
    }
    if (window.RationRetail) paintLogos();
    else
      document.addEventListener("DOMContentLoaded", paintLogos, { once: true });
    const details = element("details");
    const statuses = element("ul");
    for (const shop of R.shops)
      statuses.append(element("li", shop + " · Подключение недоступно"));
    details.append(
      element("summary", "Управление подключениями"),
      element(
        "p",
        "Для персональных цен нужна разрешённая авторизация магазина. Пароли и SMS-коды в SAVOR не вводятся.",
      ),
      statuses,
    );
    accounts.append(
      element("h3", "Магазины"),
      element("p", "Подключено 0 из " + R.shops.length),
      logos,
      details,
    );
    return accounts;
  }

  function renderShoppingPlan(view, recommendation, today) {
    const orders = recommendation?.orders || [];
    window.rationShoppingPlan = orders.filter(
      ({ point }) => point.channel !== "delivery",
    );
    const state = R.features();
    for (const order of orders) {
      const point = order.point;
      const lines = recommendation.rows.filter(
        ({ price }) => window.RationMarket.pointKey(price) === order.key,
      );
      order.items = lines.map(
        (row) => products[row.id].name + " · " + row.packs + " уп.",
      );
      const card = section(
        point.shop + " · " + window.RationMarket.channels[point.channel],
      );
      card.classList.add("market-order");
      if (point.channel === "delivery") card.classList.add("express-card");
      if (window.RationRetail)
        card.prepend(window.RationRetail.badge(point.shop, "selected"));
      if (point.channel !== "delivery" && point.address) {
        const locator = window.RationStoreLocator;
        const origin =
          window.rationShoppingArea?.center ||
          state.physicalStores?.center ||
          locator?.home;
        const distance =
          locator?.coordinates(point) && origin
            ? " · " +
              Math.round(locator.distance(origin, point)).toLocaleString(
                "ru-RU",
              ) +
              " м по прямой"
            : "";
        card.append(element("p", point.address + distance));
      }
      card.append(
        element(
          "p",
          "Товары " +
            money(order.merchandise) +
            " · сборы " +
            money(order.fee) +
            " · итого " +
            money(order.merchandise + order.fee - order.discount),
        ),
      );
      for (const row of lines) {
        const key = [today, order.key, row.id, row.packs].join("|");
        const done = element("input", null, {
          type: "checkbox",
          checked: !!state.marketBought?.[key],
        });
        done.setAttribute("aria-label", "Куплено: " + products[row.id].name);
        done.onchange = () => {
          const next = R.features();
          const bought = Object.fromEntries(
            Object.entries(next.marketBought || {}).filter(([id]) =>
              id.startsWith(today + "|"),
            ),
          );
          if (done.checked) bought[key] = true;
          else delete bought[key];
          R.saveFeatures({ ...next, marketBought: bought });
        };
        const label = element("label");
        label.append(done, products[row.id].name + " · " + row.packs + " уп.");
        card.append(label, quoteLine(row, today, []));
      }
      view.append(card);
    }
    if (window.rationShoppingPlan.length)
      view.append(
        element("a", "Показать план на карте", {
          href: "#stores",
          className: "control-link",
        }),
      );
    dispatchEvent(new Event("ration-shopping-plan"));
  }

  function renderBasket() {
    const saved = R.features();
    const state = {
      ...saved,
      region: saved.region || "Москва",
      storeKeys: [],
      autonomous: true,
      physicalStores: window.rationShoppingArea || saved.physicalStores,
    };
    const M = window.RationMarket;
    const ready = { ...R.read("ration5-extra", {}).ready };
    const today = R.date();
    const days = Array.from({ length: 7 }, (_, index) => {
      const day = R.addDays(today, index);
      const planned = datePlan(day, state);
      const meals = RationPlanner.slots.map(([slot]) => {
        const name = planned[slot];
        const quantity = planned.portionOverrides?.[slot] || state.portions;
        const used =
          day === today ? Math.min(quantity, Number(ready[name]) || 0) : 0;
        if (used) ready[name] -= used;
        return { name, portions: quantity - used };
      });
      return [day, meals];
    });
    const inventory = RationInventory.inventory(state);
    const simulation = RationInventory.simulate(inventory);
    const basket = R.missingBasket(
      days,
      window.rationRecipes,
      null,
      simulation.reserve,
    );
    for (const [id, min] of Object.entries(inventory.minimums)) {
      if (!products[id]) continue;
      const deficit = R.round(
        Math.max(0, min - simulation.available(id, days.at(-1)[0])),
      );
      if (!deficit) continue;
      const item = basket.find((row) => row.id === id);
      if (item) item.quantity = R.round(item.quantity + deficit);
      else basket.push({ id, quantity: deficit });
    }
    localBasket = basket
      .filter(({ id }) => products[id])
      .map(({ id, quantity }) => ({
        id: String(id),
        name: id === "23" ? "Хлеб для сэндвичей" : products[id].name,
        unit: products[id].unit,
        quantity,
      }));
    $("basketDates").textContent =
      dateLabel(today) +
      " — " +
      dateLabel(days.at(-1)[0]) +
      " · порций на приём: " +
      state.portions +
      " · готовые порции учтены на сегодня";
    const list = $("basketItems");
    list.replaceChildren();
    const groups = new Map();
    const basketOfferDetails = new Map();
    for (const { id, quantity } of basket) {
      const group = basketCategory.get(id) || "Прочее";
      if (!groups.has(group)) groups.set(group, []);
      const name = id === "23" ? "Хлеб для сэндвичей" : products[id].name;
      const row = element("li", null, { className: "basket-product" });
      const detail = element("small");
      row.append(
        element("strong", name),
        element(
          "span",
          quantity.toLocaleString("ru-RU") + " " + products[id].unit,
        ),
        detail,
      );
      basketOfferDetails.set(id, detail);
      groups.get(group).push(row);
    }
    for (const group of [...basketGroups.map(([name]) => name), "Прочее"]) {
      if (!groups.has(group)) continue;
      const entry = element("li", null, { className: "basket-category" });
      const rows = element("ul");
      rows.append(...groups.get(group));
      entry.append(element("h3", group), rows);
      list.append(entry);
    }
    $("homeMarketStatus").textContent = basket.length
      ? "Закупки · " + basket.length + " поз. в списке"
      : "Закупки · список пуст";
    if (!basket.length)
      list.append(
        element("li", "По выбранному меню докупать ничего не нужно."),
      );

    const view = $("storeResults");
    view.replaceChildren();
    $("catalogStatus").textContent = priceStatus;
    $("catalogStatus").classList.toggle(
      "catalog-pending",
      priceStatus.startsWith("Загрузка"),
    );
    $("marketRecommendation").replaceChildren();
    window.rationShoppingPlan = [];
    $("marketArea").textContent =
      (state.physicalStores?.center?.label || "Рассказовка, Москва") +
      " · " +
      ((state.physicalStores?.radius || 2000) / 1000).toLocaleString("ru-RU") +
      " км";
    $("marketUpdated").textContent = "Подтверждённый снимок ещё не опубликован";
    $("marketCoverage").textContent = "0%";
    $("marketTotal").textContent = "Нет оценки";
    const all = [
      ...state.manualPrices,
      ...livePrices,
      ...M.receiptOffers(window.rationDiary, state),
    ].filter(({ productId }) => products[productId]);
    renderDelivery(state, all, today);
    const history = $("marketHistory");
    history.replaceChildren(element("summary", "История цен в выбранной зоне"));
    const historic = all
      .filter((row) => M.scoped(row, state))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (!historic.length)
      history.append(
        element("p", "В выбранной зоне ещё нет подтверждённых цен."),
      );
    for (const row of historic.slice(0, 100))
      history.append(priceLine(row, today));

    if (!basket.length || !state.region) {
      if (!state.region)
        view.append(
          element("p", "Укажите регион, чтобы сравнить одинаковую корзину."),
        );
      return;
    }
    const promoBox = $("marketPromos");
    const verified = all.filter(
      (row) =>
        row.service?.promo &&
        row.service.promo.audience !== "new" &&
        row.service.promo.validUntil >= today &&
        M.scoped(row, state),
    );
    const listed = new Map(verified.map((row) => [M.pointKey(row), row]));
    const promoKeys = JSON.stringify(
      [...listed].map(([key, row]) => [key, row.service.promo.code]),
    );
    if (promoBox.dataset.keys !== promoKeys) {
      promoBox.dataset.keys = promoKeys;
      promoBox.replaceChildren(element("legend", "Подтверждённые промокоды"));
      promoBox.hidden = !listed.size;
      for (const [key, row] of listed) {
        const { promo } = row.service;
        const input = element("input", null, {
          type: "checkbox",
          checked: state.enabledPromos[key] === promo.code,
        });
        const label = element(
          "label",
          M.pointLabel(row) +
            " · " +
            promo.code +
            " · " +
            money(promo.discount) +
            " до " +
            promo.validUntil,
        );
        label.className = "market-check";
        label.append(input);
        input.onchange = () => {
          const next = R.features();
          if (input.checked) next.enabledPromos[key] = promo.code;
          else delete next.enabledPromos[key];
          R.saveFeatures(next);
        };
        promoBox.append(label);
      }
    }
    const actual = M.eligibleOffers(all, state, today);
    const stale = M.eligibleOffers(all, state, today, true);
    const { stores } = M.optimize(basket, actual, state);
    const confirmed = M.confirmedOffers(all, state, today);
    const result = M.optimize(basket, confirmed, state);
    const recommendation = result.recommendation;
    if (recommendation)
      $("homeMarketStatus").textContent =
        "План закупки · " + money(recommendation.total);

    const linesByProduct = new Map();
    for (const row of recommendation?.rows || []) {
      if (!linesByProduct.has(row.id)) linesByProduct.set(row.id, []);
      const orderKey = M.pointKey(row.price);
      const done =
        state.marketBought?.[[today, orderKey, row.id, row.packs].join("|")];
      const unit = row.price.unit || products[row.price.productId]?.unit;
      const quantity = row.price.size ?? row.price.packQuantity;
      const format = unit
        ? " × " + quantity.toLocaleString("ru-RU") + " " + unit
        : " уп.";
      linesByProduct
        .get(row.id)
        .push(
          row.packs +
            format +
            " · " +
            money(row.price.price * row.packs) +
            " · " +
            row.price.shop +
            (done ? " · куплено" : ""),
        );
    }
    for (const [id, lines] of linesByProduct) {
      if (basketOfferDetails.has(id))
        basketOfferDetails.get(id).textContent = lines.join(" / ");
    }

    const strategies = [
      ["savings", "Максимальная экономия"],
      ["balance", "Баланс"],
      ["single", "Максимальное удобство"],
    ];
    const strategyView = element("div", null, { className: "segments" });
    for (const [mode, title] of strategies) {
      const plan =
        mode === state.marketMode
          ? result
          : M.optimize(basket, confirmed, { ...state, marketMode: mode });
      const action = button(
        title +
          (plan.recommendation
            ? " · " + money(plan.recommendation.total)
            : " · нет расчёта"),
        () => R.saveFeatures({ ...R.features(), marketMode: mode }),
      );
      action.setAttribute("aria-pressed", String(mode === state.marketMode));
      strategyView.append(action);
    }
    const estimate = M.optimize(
      basket,
      actual.filter(
        (row) =>
          row.origin === "manual" ||
          row.channel === "city" ||
          row.available == null,
      ),
      state,
    ).recommendation;
    const historicalEstimate = basket.reduce(
      (summary, item) => {
        const row = stale
          .filter(
            (candidate) =>
              candidate.productId === item.id && candidate.origin === "receipt",
          )
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (row) {
          summary.total +=
            Math.ceil(item.quantity / row.packQuantity) * row.price;
          summary.covered++;
        }
        return summary;
      },
      { total: 0, covered: 0 },
    );
    $("marketCoverage").textContent =
      M.purchaseCoverage(basket, confirmed, state) + "%";
    $("marketTotal").textContent = recommendation
      ? money(recommendation.total)
      : "Нет оценки";
    $("marketArea").textContent =
      (state.physicalStores?.center?.label || "Рассказовка, Москва") +
      " · " +
      ((state.physicalStores?.radius || 2000) / 1000).toLocaleString("ru-RU") +
      " км";
    const timestamp = livePrices
      .map((row) => row.receivedAt)
      .filter(Boolean)
      .sort()
      .at(-1);
    $("marketUpdated").textContent = timestamp
      ? "Последний снимок · " +
        new Date(timestamp).toLocaleString("ru-RU", {
          timeZone: "Europe/Moscow",
        }) +
        " МСК"
      : "Подтверждённый снимок ещё не опубликован";
    const coverage = M.purchaseCoverage(basket, actual, state);
    const recommendationView = $("marketRecommendation");
    recommendationView.replaceChildren(
      element("h3", "Рекомендация"),
      strategyView,
    );
    recommendationView.append(
      element("p", "Покрытие актуальными ценами: " + coverage + "%."),
    );
    if (estimate)
      recommendationView.append(
        element(
          "p",
          "Ориентир по городским или вручную внесённым ценам · " +
            money(estimate.total),
        ),
      );
    else if (historicalEstimate.covered === basket.length && basket.length)
      recommendationView.append(
        element(
          "p",
          "Ориентир по вашим чекам · " +
            money(historicalEstimate.total) +
            " · без текущих сборов",
        ),
      );
    if (
      historicalEstimate.covered > 0 &&
      historicalEstimate.covered < basket.length
    )
      recommendationView.append(
        element(
          "p",
          "По вашим чекам известна часть: " +
            historicalEstimate.covered +
            " из " +
            basket.length +
            " · ≈ " +
            money(historicalEstimate.total),
        ),
      );
    if (recommendation) {
      recommendationView.append(
        element(
          "p",
          result.exact
            ? "Точный перебор доступных предложений."
            : "Приближённое сравнение. Возможны более дешёвые сочетания.",
        ),
      );
      recommendationView.append(
        element(
          "p",
          money(recommendation.total) +
            " · точек или каналов: " +
            recommendation.stores,
          { className: "big" },
        ),
      );
      if (recommendation.rows.some(({ price }) => price?.channel === "city"))
        recommendationView.append(
          element(
            "p",
            "Оценка по общегородскому каталогу. Цена конкретной точки не подтверждена.",
          ),
        );
      if (
        recommendation.rows.some(({ price }) =>
          ["delivery", "pickup"].includes(price?.channel),
        )
      )
        recommendationView.append(
          element(
            "p",
            "Сборы: " +
              money(recommendation.fee) +
              " · промокоды: −" +
              money(recommendation.discount),
          ),
        );
      if (state.marketMode === "balance")
        recommendationView.append(
          element(
            "p",
            "При сравнении каждая дополнительная точка получает вес " +
              money(state.stopPenalty) +
              ".",
          ),
        );
      if (recommendation.total > state.budget) {
        recommendationView.append(
          element(
            "p",
            recommendation.total > state.maxBudget
              ? "Корзина превышает максимальный бюджет по имеющимся предложениям. Выберите более доступные блюда или уменьшите число порций."
              : "Корзина выше базового бюджета, но укладывается в максимальный.",
          ),
        );
        recommendationView.append(
          element("a", "Скорректировать меню", { href: "#menu" }),
        );
      }
      const details = element("details");
      details.append(element("summary", "Почему выбраны эти позиции"));
      details.append(
        element(
          "p",
          "Предварительный итог. Сумма к оплате проверяется на стороне магазина.",
        ),
      );
      for (const entry of recommendation.rows)
        details.append(quoteLine(entry, today, []));
      recommendationView.append(details);
    } else {
      recommendationView.append(
        element(
          "p",
          state.marketMode === "single"
            ? "Нет отдельной розничной точки или доставки с полной корзиной."
            : "Цен для полной рекомендации пока недостаточно. Исторические цены показаны отдельно.",
        ),
      );
    }
    if (recommendation) {
      recommendationView.append(
        element(
          "p",
          "Остаток недельного бюджета: " +
            money(state.budget - recommendation.total),
        ),
      );
      const alternative = result.stores
        .filter((store) => store.total > recommendation.total)
        .sort((a, b) => a.total - b.total)[0];
      if (alternative)
        recommendationView.append(
          element(
            "p",
            "Экономия " +
              money(alternative.total - recommendation.total) +
              " относительно полной корзины: " +
              alternative.label,
          ),
        );
    }
    renderShoppingPlan(recommendationView, recommendation, today);
    $("catalogStatus").after(recommendationView);
    for (const shop of R.shops) {
      const groups = stores.filter((store) => store.key.startsWith(shop + "|"));
      if (!groups.length)
        groups.push({ ...M.quote(basket, []), label: shop, key: "" });
      for (const { label, total, coverage, rows, problem } of groups) {
        const estimated = rows.some(
          ({ price }) =>
            price &&
            (price.origin !== "catalog" ||
              price.available !== true ||
              price.channel === "city"),
        );
        const card = section(label);
        if (window.RationRetail)
          card.prepend(
            window.RationRetail.badge(
              shop,
              total === null ? "unavailable" : "idle",
            ),
          );
        if (Object.hasOwn(R.express, shop)) {
          card.classList.add("express-card");
          card.append(
            element("p", "Экспресс-доставка · условия зависят от адреса"),
          );
        }
        card.append(
          element(
            "p",
            total === null
              ? "Неполная корзина · " + coverage + "% покрытия"
              : (estimated ? "Оценка · " : "") +
                  money(total) +
                  " · 100% покрытия" +
                  (total <= state.budget ? " · в бюджете" : ""),
            { className: total === null ? "" : "big" },
          ),
        );
        if (problem) card.append(element("p", problem));
        if (estimated)
          card.append(
            element(
              "small",
              "Включены цены без подтверждения текущей покупки.",
            ),
          );
        const details = element("details");
        details.append(element("summary", "Позиции и источники"));
        for (const entry of rows)
          details.append(
            quoteLine(
              entry,
              today,
              stale.filter((row) => row.shop === shop),
            ),
          );
        card.append(details);
        view.append(card);
      }
    }
  }

  function priceLine(row, today) {
    const M = window.RationMarket;
    const unit = M.unitPrice(row);
    const observed =
      row.receivedAt && Number.isFinite(Date.parse(row.receivedAt))
        ? new Intl.DateTimeFormat("ru-RU", {
            dateStyle: "short",
            timeStyle: "short",
            timeZone: "Europe/Moscow",
          }).format(new Date(row.receivedAt)) + " МСК"
        : row.date + " (время не указано)";
    const line = element(
      "p",
      [
        row.name || products[row.productId]?.name,
        row.shop,
        M.channels[row.channel || "city"],
        row.address,
        money(row.price),
        unit && money(unit.value) + "/" + unit.unit,
        observed,
        M.dayAge(row.date, today) + " дн.",
        row.conditions,
        row.validUntil && "до " + row.validUntil,
        row.origin === "receipt"
          ? "подтверждённый локальный чек"
          : row.origin === "catalog"
            ? "публичный каталог"
            : "ручной импорт",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    const mark = window.RationRetail?.inline(row.shop);
    if (mark) line.prepend(mark);
    if (row.source) {
      try {
        const link = new URL(row.source);
        if (link.protocol === "https:" && !link.username && !link.password) {
          line.append(
            " · ",
            element("a", "Источник", {
              href: link.href,
              target: "_blank",
              rel: "noopener noreferrer",
            }),
          );
        }
      } catch {
        /* Invalid imported links are omitted. */
      }
    }
    return line;
  }

  function quoteLine({ id, quantity, price, packs, substitute }, today, old) {
    const box = element("div", null, { className: "quote-line" });
    box.append(
      element(
        "strong",
        products[id].name +
          (price ? " · " + packs + " уп." : " · нет актуальной цены"),
      ),
    );
    if (price) {
      if (substitute)
        box.append(
          element(
            "p",
            "Замена: " + (price.name || products[price.productId].name),
          ),
        );
      const perPack = substitute ? price.substitutes[id] : price.packQuantity;
      const surplus = R.round(packs * perPack - quantity);
      if (surplus > 0)
        box.append(
          element(
            "p",
            "Остаток после покупки: " +
              surplus.toLocaleString("ru-RU") +
              " " +
              products[id].unit,
          ),
        );
      box.append(priceLine(price, today));
    } else {
      const previous = old
        .filter((row) => row.productId === id)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (previous)
        box.append(
          element("p", "Последняя подтверждённая цена:"),
          priceLine(previous, today),
        );
    }
    return box;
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
    const numeric = (value, min, max, step = 1) =>
      element("input", null, {
        required: true,
        type: "number",
        value,
        min,
        max,
        step,
      });
    const budget = numeric(state.budget, 1, 100000);
    const maxBudget = numeric(state.maxBudget, 1, 100000);
    const areaType = picker(
      [
        ["metro", "Станция метро"],
        ["district", "Район"],
        ["county", "Административный округ"],
      ],
      state.areaType,
      "Тип территории",
    );
    const locality = element("input", null, {
      value: state.locality,
      maxLength: 100,
      placeholder: "Например, Рассказовка",
    });
    locality.setAttribute("list", "areaOptions");
    const suggestions = element("datalist", null, { id: "areaOptions" });
    areaType.onchange = () =>
      suggestions.replaceChildren(
        ...window.RationMarket.regions[areaType.value].map((value) =>
          element("option", null, { value }),
        ),
      );
    areaType.onchange();
    const radius = numeric(state.radius, 0.1, 30, 0.1);
    const portions = numeric(state.portions, 1, 10);
    const stopPenalty = numeric(state.stopPenalty, 0, 1000);
    const mode = picker(
      [
        ["savings", "Максимальная экономия"],
        ["single", "Один магазин"],
        ["balance", "Баланс"],
      ],
      state.marketMode,
      "Стратегия закупки",
    );
    const promo = element("input", null, {
      type: "checkbox",
      id: "usePromotions",
      checked: state.promotions,
    });
    const alternatives = element("input", null, {
      type: "checkbox",
      checked: state.alternatives,
    });
    const loyalty = Object.fromEntries(
      R.shops.map((shop) => [
        shop,
        element("input", null, {
          type: "checkbox",
          checked: !!state.loyalty[shop],
        }),
      ]),
    );
    for (const [text, input] of [
      ["Регион закупок", region],
      ["Тип территории", areaType],
      ["Район, округ или станция", locality],
      ["Радиус около Рассказовки, км", radius],
      ["Бюджет на неделю, ₽", budget],
      ["Максимальный бюджет, ₽", maxBudget],
      ["Порций на приём пищи", portions],
      ["Стратегия закупки", mode],
      ["Вес дополнительной точки, ₽", stopPenalty],
      ["Учитывать акции", promo],
      ["Учитывать указанные в каталоге замены", alternatives],
      ...Object.entries(loyalty).map(([shop, input]) => [
        "Есть карта " + shop,
        input,
      ]),
    ]) {
      const field = element("label", text);
      if (input.type === "checkbox") field.className = "market-check";
      field.append(input);
      form.append(field);
    }
    const near = button("Рядом с метро Рассказовка", () => {
      region.value = "Москва";
      areaType.value = "metro";
      areaType.onchange();
      locality.value = "Рассказовка";
      form.requestSubmit();
    });
    form.prepend(near, suggestions);
    form.append(element("button", "Сохранить настройки", { type: "submit" }));
    form.onsubmit = (event) => {
      event.preventDefault();
      if (Number(budget.value) > Number(maxBudget.value)) {
        $("priceImportStatus").textContent =
          "Максимальный бюджет должен быть не ниже базового.";
        return;
      }
      const current = R.features();
      const sameArea =
        current.region === region.value.trim() &&
        current.locality === locality.value.trim() &&
        current.areaType === areaType.value &&
        current.radius === Number(radius.value);
      R.saveFeatures({
        ...current,
        region: region.value.trim(),
        locality: locality.value.trim(),
        areaType: areaType.value,
        radius: Number(radius.value),
        budget: Number(budget.value),
        maxBudget: Number(maxBudget.value),
        portions: Number(portions.value),
        stopPenalty: Number(stopPenalty.value),
        promotions: promo.checked,
        alternatives: alternatives.checked,
        marketMode: mode.value,
        storeKeys: sameArea ? current.storeKeys : [],
        loyalty: Object.fromEntries(
          Object.entries(loyalty).map(([shop, input]) => [shop, input.checked]),
        ),
      });
      $("priceImportStatus").textContent = "Настройки сохранены.";
    };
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
        if (file.size > 4000000) throw Error("Файл цен слишком большой");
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
            row.storeId,
            row.channel,
            row.sku,
            row.receivedAt,
            row.price,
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
            "barcode",
            "service",
            "receivedAt",
            "channel",
            "storeId",
            "deliveryZone",
            "offerAudience",
            "address",
            "lat",
            "lon",
            "metro",
            "district",
            "county",
            "name",
            "sku",
            "brand",
            "variant",
            "allergens",
            "size",
            "unit",
            "loyalty",
            "substitutes",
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
    const zone = element("p", null, {
      id: "marketArea",
      className: "experience-kicker",
    });
    const buyMode = element("div", null, { className: "segments" });
    const modes = [
      ["auto", "Лучший вариант"],
      ["delivery", "Доставка"],
      ["retail", "Розница"],
      ["pickup", "Самовывоз"],
      ...(state.purchaseMode === "self"
        ? [["self", "Розница и самовывоз"]]
        : []),
    ];
    for (const [key, title] of modes) {
      const option = button(title, () => {
        R.saveFeatures({ ...R.features(), purchaseMode: key });
        for (const node of buyMode.children)
          node.setAttribute("aria-pressed", String(node.dataset.mode === key));
      });
      option.dataset.mode = key;
      option.setAttribute("aria-pressed", String(state.purchaseMode === key));
      buyMode.append(option);
    }
    const settings = element("details", null, { id: "marketSettings" });
    const github = "https://github.com/seedforminecraft13-arch/my-ration";
    const day = picker(
      [
        ["0", "Воскресенье"],
        ["1", "Понедельник"],
        ["2", "Вторник"],
        ["3", "Среда"],
        ["4", "Четверг"],
        ["5", "Пятница"],
        ["6", "Суббота"],
      ],
      "0",
      "День запуска",
    );
    const time = element("input", null, { type: "time", value: "09:00" });
    time.setAttribute("aria-label", "Время запуска по Москве");
    const cron = element("code", "0 6 * * 0");
    const showCron = () => {
      const match = /^(\d\d):(\d\d)$/.exec(time.value);
      if (!match) {
        cron.textContent = "Укажите время";
        return;
      }
      const hour = Number(match[1]) - 3;
      cron.textContent = [
        Number(match[2]),
        (hour + 24) % 24,
        "*",
        "*",
        (Number(day.value) + (hour < 0 ? 6 : 0)) % 7,
      ].join(" ");
    };
    day.onchange = showCron;
    time.onchange = showCron;
    const schedule = element("details", null, { className: "market-schedule" });
    schedule.append(
      element("summary", "Расписание обновления"),
      element(
        "p",
        "Запланировано на воскресенье, 09:00 МСК. В опубликованной версии расписание пока не действует.",
      ),
    );
    const scheduleHelp = element("details");
    scheduleHelp.append(
      element("summary", "Настройки автоматизации"),
      element(
        "p",
        "Изменение графика требует прав на изменение workflow. Эти поля показывают соответствующее выражение.",
      ),
      day,
      time,
      cron,
      element("a", "Файл расписания", {
        href: github + "/blob/black-titanium-8/.github/workflows/prices.yml",
      }),
    );
    schedule.append(scheduleHelp);
    settings.append(
      element("summary", "Район, доставка и бюджет"),
      form,
      element("section", null, { id: "marketDelivery" }),
      productPreferenceSettings(),
      marketAccounts(),
      schedule,
    );
    const sources = element("details", null, { id: "marketSources" });
    sources.append(
      element("summary", "Источники и обновление цен"),
      element("p", null, { id: "marketUpdated", className: "muted" }),
      element("p", "Адресный сбор цен пока недоступен."),
      element("button", "Обновить цены", {
        type: "button",
        disabled: true,
        title: "Нужен подключённый сервис адресного сбора цен",
      }),
      button("Загрузить опубликованный снимок", () => loadCatalog()),
      element("a", "Знаки магазинов", {
        href: "#retail",
        className: "control-link",
      }),
    );
    const display = section(
      "Анализ закупки",
      zone,
      element("p", "Расчёт по подтверждённым предложениям", {
        className: "muted",
      }),
      element("p", "Нет оценки", {
        id: "marketTotal",
        className: "experience-number",
      }),
      element("p", "0%", {
        id: "marketCoverage",
        className: "market-coverage",
      }),
      buyMode,
      button("Настройки закупок", () => {
        settings.open = !settings.open;
        if (settings.open) settings.scrollIntoView({ block: "start" });
      }),
      element("a", "Магазины рядом", {
        href: "#stores",
        className: "control-link",
      }),
      sources,
    );
    display.className = "market-hero";
    const priceFiles = element("details", null, {
      className: "market-price-files",
    });
    priceFiles.append(
      element("summary", "Файлы цен"),
      importLabel,
      exportSchema,
    );
    $("shopping8").append(display);
    $("shopping8").append(
      section(
        "Корзина на неделю",
        element("p", null, { id: "basketDates" }),
        element("ul", null, { id: "basketItems" }),
        settings,
        element("p", null, { id: "priceImportStatus", role: "status" }),
      ),
      section(
        "Сравнить магазины",
        element("p", null, { id: "catalogStatus" }),

        element("fieldset", null, { id: "marketPromos", hidden: true }),
        element("div", null, { id: "marketRecommendation", role: "status" }),
        element("div", null, { id: "storeResults" }),
        priceFiles,
        element("details", null, { id: "marketHistory" }),
        element("section", null, { id: "marketAnalytics" }),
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
        if (file.size > 5000000) throw Error("Резервная копия слишком большая");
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

  function setupLocalSync() {
    const sync = window.SavorLocalSync;
    const available = Boolean(sync && globalThis.crypto?.subtle);
    let transfer;
    const key = element("input", null, {
      type: "password",
      readOnly: true,
      autocomplete: "off",
    });
    key.setAttribute("aria-label", "Ключ обмена");
    const status = element("p", null, { role: "status" });
    const output = element("ul");
    const file = element("input", null, {
      type: "file",
      accept: ".savor,application/json",
      disabled: true,
    });
    const pickerLabel = element("label", "Открыть файл результата");
    pickerLabel.append(file);
    const copy = button("Показать ключ", () => {
      const shown = key.type === "text";
      key.type = shown ? "password" : "text";
      copy.textContent = shown ? "Показать ключ" : "Скрыть ключ";
    });
    const clear = button("Отменить обмен", () => {
      transfer = undefined;
      output.replaceChildren();
      key.value = "";
      key.type = "password";
      copy.textContent = "Показать ключ";
      copy.disabled = clear.disabled = file.disabled = true;
      status.textContent = "Ключ удалён из этой вкладки.";
    });
    copy.disabled = clear.disabled = true;
    const create = button("Скачать запрос для ПК", async () => {
      const state = R.features();
      try {
        create.disabled = true;
        const request = sync.request({
          region: state.region || "Москва",
          budget: state.budget,
          items: localBasket,
        });
        const secret = sync.secret();
        const encrypted = await sync.seal("request", request, secret);
        transfer = { request, secret };
        output.replaceChildren();
        key.value = secret;
        key.type = "password";
        copy.textContent = "Показать ключ";
        copy.disabled = clear.disabled = file.disabled = false;
        download("savor-request.savor", JSON.parse(encrypted));
        status.textContent =
          "Запрос зашифрован. Передайте файл и ключ на ПК отдельно.";
      } catch {
        status.textContent =
          "Не удалось создать запрос. Проверьте, есть ли продукты в списке закупок.";
      } finally {
        create.disabled = false;
      }
    });
    create.disabled = !available;
    file.onchange = async () => {
      const current = transfer;
      const selected = file.files[0];
      if (!current || !selected) return;
      try {
        if (
          selected.size > sync.MAX_FILE ||
          Date.now() >= current.request.expires
        )
          throw Error("Файл слишком большой или срок запроса истёк.");
        const result = await sync.open(
          "result",
          await selected.text(),
          current.secret,
        );
        if (current !== transfer) return;
        const items = new Map(
          current.request.items.map((row) => [row.id, row]),
        );
        if (
          result.id !== current.request.id ||
          result.created < current.request.created ||
          result.offers.some((row) => !items.has(row.id))
        )
          throw Error("Результат не соответствует текущему запросу.");
        const liveState = R.features();
        const changed =
          JSON.stringify(localBasket) !==
            JSON.stringify(current.request.items) ||
          (liveState.region || "Москва") !== current.request.region ||
          liveState.budget !== current.request.budget;
        output.replaceChildren();
        if (changed) {
          status.textContent =
            "Список закупки изменился. Создайте новый запрос.";
        } else {
          status.textContent = {
            "no-approved-source": "На ПК пока нет разрешённых источников цен.",
            "no-matching-offers":
              "В опубликованном снимке нет сегодняшних предложений для запроса.",
            "public-estimates":
              "Городские ориентиры из снимка. Точка продажи и итог заказа не подтверждены.",
          }[result.status];
          for (const row of result.offers)
            output.append(
              element(
                "li",
                items.get(row.id).name +
                  " · " +
                  row.shop +
                  " · " +
                  money(row.price) +
                  " за " +
                  row.pack +
                  " " +
                  items.get(row.id).unit +
                  " · " +
                  row.date,
              ),
            );
        }
        transfer = undefined;
        key.value = "";
        key.type = "password";
        copy.textContent = "Показать ключ";
        copy.disabled = clear.disabled = file.disabled = true;
      } catch (error) {
        if (current === transfer)
          status.textContent = "Ошибка импорта. " + error.message;
      } finally {
        file.value = "";
      }
    };
    const panel = element("details", null, { className: "local-sync" });
    panel.append(
      element("summary", "Синхронизация через файл"),
      element(
        "p",
        available
          ? "Обмен с ПК без серверного подключения. Ключ доступен до закрытия или обновления вкладки."
          : "Шифрованный обмен доступен только при открытии SAVOR в защищённом контексте.",
      ),
      create,
      key,
      copy,
      pickerLabel,
      clear,
      status,
      output,
    );
    const security = element("details", null, { className: "local-security" });
    security.append(
      element("summary", "Безопасность"),
      element(
        "p",
        "Обмен содержит только список закупки, бюджет и регион. Отмена удаляет ключ из вкладки. Для остановки обработки на ПК используйте локальную команду lockdown.",
      ),
    );
    $("personal").append(panel, security);
  }

  function refresh() {
    renderHome();
    renderBasket();
    const state = R.features();
    for (const card of document.querySelectorAll(".cook"))
      if (
        card.closest("details").open &&
        card.closest("details").getClientRects().length
      )
        recipeFacts(card, state);
  }

  if (!R.store.getItem("ration-start"))
    R.store.setItem("ration-start", R.date());
  const home = $("home");
  const todayCard = $("todayplan").closest("section");
  const dayHeading = element("div", null, { className: "day-heading" });
  dayHeading.append(
    element("p", null, { id: "homeDate" }),
    element("h2", "Сегодня"),
  );
  home.querySelector(".savor-heading").after(dayHeading);
  todayCard.id = "todayCard";
  todayCard.querySelector("h2").textContent = "Рацион дня";
  home.querySelector(".titanium-budget").after(todayCard);
  todayCard.after(
    element("a", "Закупки", {
      id: "homeMarketStatus",
      href: "#shopping",
      className: "control-link",
    }),
  );
  todayCard.append(element("p", null, { id: "homeReady" }));
  home
    .querySelector(".tiles")
    .before(element("section", null, { id: "homeSuggestions" }));
  const kitchenLinks = element("div", null, { className: "kitchen-links" });
  for (const [label, href] of [
    ["Рецепты", "#recipes"],
    ["Режим готовки", "#studio"],
    ["Моя техника", "#kitchen"],
  ])
    kitchenLinks.append(
      element("a", label, { href, className: "control-link" }),
    );
  $("menu").querySelector("h1").after(kitchenLinks);
  const planDate = element("input", null, {
    type: "date",
    value: R.date(),
    id: "planDate",
  });
  planDate.onchange = () => {
    selectedPlanDay = planDate.value;
    displayPlan();
  };
  const dateField = element("label", "Перейти к дате");
  dateField.append(planDate);
  const dateOptions = element("details", null, {
    className: "plan-date-options",
  });
  dateOptions.append(element("summary", "Выбрать дату"), dateField);
  const week = button("Неделя", () => selectPeriod("week"));
  const month = button("Месяц", () => selectPeriod("month"));
  function selectPeriod(value) {
    period = value;
    week.setAttribute("aria-pressed", String(value === "week"));
    month.setAttribute("aria-pressed", String(value === "month"));
    displayPlan();
  }
  function shiftPeriod(direction) {
    const base = planDate.value || R.date();
    if (period === "week") planDate.value = R.addDays(base, direction * 7);
    else {
      const date = new Date(base.slice(0, 7) + "-01T12:00:00Z");
      date.setUTCMonth(date.getUTCMonth() + direction);
      planDate.value = date.toISOString().slice(0, 10);
    }
    planDate.onchange();
  }
  const calendarControls = element("div", null, {
    className: "calendar-controls",
  });
  const previous = button("‹", () => shiftPeriod(-1));
  const next = button("›", () => shiftPeriod(1));
  previous.setAttribute("aria-label", "Предыдущий период");
  next.setAttribute("aria-label", "Следующий период");
  const periods = element("div", null, { className: "segments" });
  periods.append(week, month);
  calendarControls.append(previous, periods, next);
  const calendar = section(
    "Календарь",
    calendarControls,
    dateOptions,
    element("div", null, { id: "planGrid" }),
  );
  let gesture;
  calendar.addEventListener(
    "touchstart",
    ({ target, changedTouches: [touch] }) => {
      gesture = target.closest(".compact-calendar") ? touch : undefined;
    },
    { passive: true },
  );
  calendar.addEventListener(
    "touchend",
    ({ changedTouches: [touch] }) => {
      if (!gesture) return;
      const dx = touch.clientX - gesture.clientX;
      const dy = touch.clientY - gesture.clientY;
      gesture = undefined;
      if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5)
        shiftPeriod(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
  calendar.addEventListener(
    "touchcancel",
    () => {
      gesture = undefined;
    },
    { passive: true },
  );
  $("menu8").append(calendar);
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
    ),
  );
  installShopping();
  setupBackup();
  setupLocalSync();
  $("personal").append(
    section(
      "Данные",
      element("a", "Архив версии 7.1", {
        href: "#legacy-archive",
        className: "control-link",
      }),
    ),
  );

  const paintNav = () => {
    for (const link of document.querySelectorAll(".bottom a")) {
      const current =
        {
          "#stores": "#shopping",
          "#budget": "#shopping",
          "#studio": "#menu",
          "#recipes": "#menu",
          "#kitchen": "#menu",
          "#smart": "#stockpage",
          "#waste": "#stockpage",
          "#receipts": "#diary",
        }[location.hash] ||
        location.hash ||
        "#home";
      if (link.hash === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };
  addEventListener("hashchange", paintNav);
  paintNav();
  document.addEventListener("change", refresh);
  addEventListener("ration-personal-ready", refresh);
  addEventListener("ration-shopping-area", refresh);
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
  let catalogLoading = false;
  async function loadCatalog() {
    if (catalogLoading) return;
    catalogLoading = true;
    priceStatus = "Загрузка последнего опубликованного снимка…";
    refresh();
    try {
      const response = await fetch("./prices.json", { cache: "no-cache" });
      if (!response.ok) throw Error();
      const payload = await response.json();
      const received = R.validatePrices(payload).map((row) => ({
        ...row,
        origin: "catalog",
      }));
      if (received.length || !livePrices.length) livePrices = received;
      priceStatus = livePrices.length
        ? "Опубликованный снимок загружен. Актуальность проверяется по каждой позиции."
        : "Для автоматического каталога пока нет разрешённых источников. Доступен импорт цен.";
    } catch {
      priceStatus = livePrices.length
        ? "Обновление недоступно. Показан предыдущий снимок со своими датами."
        : "Каталог недоступен. Можно использовать локальный импорт.";
    } finally {
      catalogLoading = false;
      refresh();
      dispatchEvent(new Event("ration-catalog"));
    }
  }
  loadCatalog();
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
