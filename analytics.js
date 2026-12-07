(() => {
  const { $, element, picker, button, money } = RationUI;
  const R = Ration;
  const root = $("analytics91");
  const mode = picker(
    [
      ["7", "Неделя"],
      ["30", "Месяц"],
      ["365", "Год"],
      ["all", "Всё время"],
    ],
    "7",
    "Период дневника",
  );
  const panel = element("section", null, { className: "analytics-panel" });
  const tabs = element("div", null, { className: "segments analytics-tabs" });
  const routes = [
    ["summary", "Сводка"],
    ["weight", "Вес"],
    ["nutrition", "Питание"],
    ["finance", "Финансы"],
    ["purchases", "Покупки"],
    ["cooking", "Готовка"],
    ["waste", "Отходы"],
  ];
  let active = "summary";
  for (const [name, title] of routes) {
    const option = button(title, () => {
      active = name;
      render();
    });
    option.dataset.tab = name;
    tabs.append(option);
  }
  mode.onchange = render;
  const period = element("details", null, { className: "diary-period" });
  period.append(element("summary", "Период"), mode);
  root.append(tabs, period, panel);
  const sum = (rows, key) =>
    rows.reduce(
      (total, row) =>
        total + (Number.isFinite(Number(row[key])) ? Number(row[key]) : 0),
      0,
    );
  const dateWeight = (value) => {
    if (R.validDate(value)) return value;
    const match = String(value).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  };
  function group(rows, key, value) {
    const grouped = new Map();
    for (const entry of rows) {
      const label = key(entry);
      if (label)
        grouped.set(
          label,
          (grouped.get(label) || 0) + (Number(value(entry)) || 0),
        );
    }
    return [...grouped].map(([label, total]) => ({ label, total }));
  }
  function chart(title, rows, format, empty) {
    const wrap = element("section", null, { className: "analytics-chart" });
    wrap.append(element("h3", title));
    if (!rows.length) {
      wrap.append(element("p", empty, { className: "empty-state" }));
      return wrap;
    }
    const max = Math.max(...rows.map((row) => row.total), 1);
    const list = element("ol");
    for (const { label, total } of rows) {
      const row = element("li");
      const bar = element("span", null, { className: "analytics-bar" });
      bar.setAttribute("aria-hidden", "true");
      bar.style.setProperty(
        "--metric",
        Math.min(100, (total / max) * 100) + "%",
      );
      row.append(element("span", label), element("strong", format(total)), bar);
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }
  function metrics(...items) {
    const row = element("div", null, { className: "analytics-metrics" });
    for (const [label, value] of items) {
      const metric = element("div");
      metric.append(element("span", label), element("strong", value));
      row.append(metric);
    }
    return row;
  }

  function render() {
    for (const option of tabs.children)
      option.setAttribute(
        "aria-pressed",
        String(option.dataset.tab === active),
      );
    const today = R.date(),
      state = R.features();
    const since =
      mode.value === "all"
        ? "0001-01-01"
        : R.addDays(today, 1 - Number(mode.value));
    const inScope = (day) => R.validDate(day) && day >= since && day <= today;
    const diary = R.read("ration7-data", { food: [], prices: [] });
    const extra = R.read("ration5-extra", { history: [], weights: [] });
    const foods = (diary.food || []).filter((row) => inScope(row.date));
    const prices = (diary.prices || []).filter((row) => inScope(row.date));
    const weights = (extra.weights || [])
      .map((row) => ({ day: dateWeight(row.d), weight: Number(row.w) }))
      .filter((row) => row.weight > 0 && inScope(row.day))
      .sort((a, b) => a.day.localeCompare(b.day));
    const dayOfWeek = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
    const week = R.addDays(today, -dayOfWeek);
    const spent = sum(
      (diary.prices || []).filter(
        (row) => R.validDate(row.date) && row.date >= week && row.date <= today,
      ),
      "value",
    );
    const spentLabel = money(spent);
    if ($("homeSpent").textContent !== spentLabel)
      $("homeSpent").textContent = spentLabel;
    $("homeBalanceLabel").textContent =
      spent > state.budget ? "Превышение" : "Осталось";
    $("homeBalance").textContent = money(Math.abs(state.budget - spent));
    const progress = $("homeBudgetProgress");
    progress.max = Math.max(1, state.budget);
    progress.value = Math.max(0, Math.min(spent, state.budget));
    progress.setAttribute(
      "aria-valuetext",
      spentLabel + " из " + money(state.budget),
    );
    const measured = foods.filter(
      (row) => row.kcal != null && Number.isFinite(Number(row.kcal)),
    );
    const foodDays = group(
      measured,
      (row) => row.date,
      (row) => row.kcal,
    ).sort((a, b) => a.label.localeCompare(b.label));
    const last = weights.at(-1);
    const target = Number(state.profile91.target);
    const distribution = group(
      prices,
      (row) => row.shop || "Без магазина",
      (row) => row.value,
    ).sort((a, b) => b.total - a.total);
    const expenseDays = group(
      prices,
      (row) => row.date,
      (row) => row.value,
    ).sort((a, b) => a.label.localeCompare(b.label));
    panel.replaceChildren();
    function showHistory(title, rows, format) {
      const list = element("ul", null, { className: "analytics-history" });
      for (const row of rows.slice(-75).reverse())
        list.append(element("li", format(row)));
      panel.append(
        element("h3", title),
        rows.length
          ? list
          : element("p", "За этот период записей нет.", {
              className: "empty-state",
            }),
      );
    }
    if (active === "summary") {
      panel.append(
        metrics(
          ["Расходы за период", money(sum(prices, "value"))],
          ["Остаток бюджета недели", money(state.budget - spent)],
          [
            "Среднее по дням с данными",
            foodDays.length
              ? Math.round(sum(measured, "kcal") / foodDays.length) + " ккал"
              : "—",
          ],
          ["Последний вес", last ? last.weight + " кг" : "—"],
        ),
        chart(
          "Динамика расходов",
          expenseDays.slice(-31),
          money,
          "Запишите покупку или отсканируйте чек.",
        ),
      );
    } else if (active === "weight") {
      const delta =
        last && target > 0
          ? Math.round((last.weight - target) * 10) / 10
          : null;
      panel.append(
        metrics(
          ["Последний вес", last ? last.weight + " кг" : "—"],
          [
            "Отклонение от цели",
            delta != null ? (delta > 0 ? "+" : "") + delta + " кг" : "—",
          ],
        ),
        chart(
          "История веса",
          weights
            .slice(-31)
            .map(({ day, weight }) => ({ label: day, total: weight })),
          (n) => n + " кг",
          "Добавьте первое измерение.",
        ),
      );
    } else if (active === "nutrition") {
      panel.append(
        metrics(
          [
            "Калории",
            measured.length ? Math.round(sum(measured, "kcal")) + " ккал" : "—",
          ],
          ...[
            ["Белки", "protein"],
            ["Жиры", "fat"],
            ["Углеводы", "carbs"],
          ].map(([title, key]) => [
            title,
            foods.some((row) => row[key] != null)
              ? Math.round(sum(foods, key)) + " г"
              : "—",
          ]),
        ),
        chart(
          "Калорийность по дням",
          foodDays.slice(-31),
          (n) => Math.round(n) + " ккал",
          "Отметьте фактически съеденное блюдо.",
        ),
      );
      showHistory(
        "Питание",
        foods,
        (row) =>
          row.date + " · " + row.name + " · " + (row.kcal ?? "—") + " ккал",
      );
    } else if (active === "finance") {
      panel.append(
        metrics(
          ["За период", money(sum(prices, "value"))],
          ["Недельный бюджет", money(state.budget)],
          ["Остаток недели", money(state.budget - spent)],
        ),
        chart("По магазинам", distribution, money, "Добавьте покупку."),
        chart("По датам", expenseDays.slice(-31), money, "Расходов пока нет."),
        chart(
          "По отделам",
          group(
            prices,
            (row) =>
              row.expenseOnly
                ? "Непродовольственные"
                : row.productId
                  ? "Продукты"
                  : "Без категории",
            (row) => row.value,
          ),
          money,
          "Категории появятся после импорта.",
        ),
      );
    } else if (active === "purchases") {
      showHistory(
        "История покупок",
        prices,
        (row) =>
          row.date +
          " · " +
          row.name +
          " · " +
          (row.shop || "без магазина") +
          " · " +
          money(Number(row.value) || 0),
      );
    } else if (active === "cooking") {
      showHistory(
        "Приготовление",
        (extra.history || []).filter((row) => inScope(row.date)),
        (row) => row.date + " · " + row.n + " × " + row.q,
      );
    } else {
      const history = RationInventory.wasteStats(
        RationInventory.inventory(),
      ).filter((row) => inScope(row.date));
      panel.append(
        metrics(
          [
            "Потенциальная экономия по известной стоимости",
            money(sum(history, "cost")),
          ],
          ["Операции списания", sum(history, "wasted")],
        ),
        chart(
          "Динамика отходов",
          history.map((row) => ({ label: row.date, total: row.wasted })),
          String,
          "Списаний за период нет.",
        ),
        element("a", "Открыть Zero Waste", {
          href: "#waste",
          className: "control-link",
        }),
      );
    }
  }
  addEventListener("ration-store", () => queueMicrotask(render));
  render();

  const quick = $("diary").querySelector(".diary-shortcuts");
  for (const [id, title, action] of [
    ["foodName", "Добавить приём пищи", "Питание"],
    ["priceName", "Добавить покупку", "Расходы"],
  ]) {
    const input = $(id);
    const group = input.closest("section");
    const editor = element("details", null, { className: "diary-editor" });
    editor.append(element("summary", action));
    group.before(editor);
    editor.append(group);
    quick.append(
      button(title, () => {
        editor.open = true;
        input.focus({ preventScroll: true });
        editor.scrollIntoView({ block: "nearest" });
      }),
    );
  }

  const profile = $("personal9");
  const settings = element("details", null, { className: "profile-tuning" });
  settings.append(element("summary", "Параметры профиля и закупки"));
  const form = element("form");
  const current = R.features();
  const inputs = {};
  for (const [name, title, min, max] of [
    ["age", "Возраст", 18, 120],
    ["height", "Рост, см", 100, 250],
    ["baseline", "Исходный вес, кг", 30, 300],
    ["target", "Цель веса, кг", 30, 300],
    ["repeatGap", "Минимальный интервал повторения, дн.", 1, 7],
  ]) {
    const input = element("input", null, {
      type: "number",
      min,
      max,
      step: ["baseline", "target"].includes(name) ? "0.1" : "1",
      value: current.profile91[name] ?? "",
    });
    const field = element("label", title);
    field.append(input);
    form.append(field);
    inputs[name] = input;
  }
  const activity = picker(
    [
      ["", "Не указана"],
      ["low", "Низкая"],
      ["medium", "Средняя"],
      ["high", "Высокая"],
    ],
    current.profile91.activity || "",
    "Активность",
  );
  const shoppingDay = picker(
    [
      "Воскресенье",
      "Понедельник",
      "Вторник",
      "Среда",
      "Четверг",
      "Пятница",
      "Суббота",
    ].map((name, index) => [String(index), name]),
    String(current.profile91.shoppingDay ?? 0),
    "День закупки",
  );
  const disallow = element("textarea", null, {
    rows: 3,
    maxLength: 1200,
    value: (current.preferences.excludedDishes || []).join("\n"),
  });
  for (const [label, input] of [
    ["Активность", activity],
    ["День закупки", shoppingDay],
    ["Исключённые блюда, по одному на строку", disallow],
  ]) {
    const field = element("label", label);
    field.append(input);
    form.append(field);
  }
  const status = element("p", null, { role: "status" });
  form.append(
    element("button", "Сохранить параметры", { type: "submit" }),
    status,
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    const state = R.features();
    state.profile91 = {
      ...Object.fromEntries(
        Object.entries(inputs)
          .filter(([, input]) => input.value !== "")
          .map(([name, input]) => [name, Number(input.value)]),
      ),
      activity: activity.value,
      shoppingDay: Number(shoppingDay.value),
    };
    state.preferences = {
      ...state.preferences,
      repeatGap: Number(inputs.repeatGap.value) || 3,
      excludedDishes: disallow.value
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    };
    R.saveFeatures(state);
    status.textContent = "Параметры сохранены на устройстве.";
  };
  settings.append(form);
  profile.prepend(settings);
  const next = element("p", null, {
    id: "homeNextShopping",
    className: "experience-kicker",
  });
  $("basketDates").after(next);
  function paintNext() {
    const today = R.date(),
      from = new Date(today + "T12:00:00Z").getUTCDay(),
      to = R.features().profile91.shoppingDay ?? 0;
    const days = (to - from + 7) % 7;
    next.textContent =
      days === 0
        ? "День закупки · сегодня"
        : "Следующая закупка · " +
          new Date(R.addDays(today, days) + "T12:00:00Z").toLocaleDateString(
            "ru-RU",
            {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "Europe/Moscow",
            },
          );
  }
  paintNext();
  addEventListener("ration-store", () => queueMicrotask(paintNext));
})();
