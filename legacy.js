(() => {
  const fields = [
    ...document.querySelectorAll("main input:not([type=file]),main textarea"),
  ];
  let storage = true;
  const key = "ration-v5-units";
  function snapshot() {
    return {
      ...Object.fromEntries(
        fields.map((x) => [x.id, x.type === "checkbox" ? x.checked : x.value]),
      ),
      __units: 5,
    };
  }
  function restore(s) {
    if (s.__units !== 5) throw new Error("Формат запасов");
    fields.forEach((x) => {
      if (Object.prototype.hasOwnProperty.call(s, x.id)) {
        if (x.type === "checkbox") x.checked = !!s[x.id];
        else x.value = s[x.id];
      }
    });
  }
  function totals() {
    for (let w = 0; w < 4; w++) {
      let prices = [...document.querySelectorAll('[id^="p' + w + '-"]')],
        checks = [...document.querySelectorAll('[id^="c' + w + '-"]')],
        n =
          prices.reduce((a, x) => a + Math.max(0, Number(x.value) || 0), 0) +
          Math.max(0, Number(document.getElementById("extra" + w).value) || 0);
      document.getElementById("total" + w).textContent =
        n.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽";
      document.getElementById("count" + w).textContent =
        "Куплено " +
        checks.filter((x) => x.checked).length +
        " из " +
        checks.length +
        (w === 0
          ? " · фактический чек"
          : n > Ration.features().maxBudget
            ? " · выше лимита"
            : n > Ration.features().budget
              ? " · используется резерв"
              : " · в бюджете");
    }
  }
  function save(event) {
    const input = event?.target;
    if (
      input &&
      /^s\d+$/.test(input.id) &&
      input.value !== "" &&
      (!Number.isFinite(Number(input.value)) || Number(input.value) < 0)
    ) {
      input.value = Ration.read(key, {})[input.id] ?? "";
      document.getElementById("status").textContent =
        "Остаток должен быть неотрицательным";
      return;
    }
    totals();
    try {
      const next = input?.id
        ? {
            ...Ration.read(key, snapshot()),
            [input.id]: input.type === "checkbox" ? input.checked : input.value,
          }
        : snapshot();
      Ration.store.setItem(key, JSON.stringify(next));
    } catch (e) {
      storage = false;
    }
    document.getElementById("status").textContent = storage
      ? "Автосохранение включено в этом браузере"
      : "Автосохранение недоступно — используй экспорт";
  }
  try {
    restore(JSON.parse(Ration.store.getItem(key) || '{"__units":5}'));
  } catch (e) {
    storage = false;
  }
  window.rationSnapshot = snapshot;
  fields.forEach((x) => x.addEventListener("change", save));
  document.getElementById("export").onclick = () => {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot())], { type: "application/json" }),
    );
    a.download = "ration-v5-backup.json";
    a.click();
  };
  document.getElementById("import").onchange = async (e) => {
    try {
      const file = e.target.files[0];
      if (!file || file.size > 2000000) throw Error();
      const raw = await file.text();
      Ration.importBackup({ [key]: raw });
      restore(JSON.parse(raw));
      save();
    } catch (err) {
      alert("Не удалось прочитать копию");
    }
  };
  save();
})();

(() => {
  const R = window.rationRecipes,
    $ = (id) => document.getElementById(id),
    field = (i) => $("s" + i),
    name = (i) => field(i).parentElement.querySelector("span").textContent;
  let state = { history: [], ready: {}, weights: [] };
  try {
    Object.assign(state, Ration.read("ration5-extra", {}));
  } catch (e) {}
  function save() {
    try {
      Ration.store.commit({
        "ration5-extra": JSON.stringify(state),
        "ration-v5-units": JSON.stringify(window.rationSnapshot()),
      });
    } catch (e) {
      alert("Хранилище недоступно: данные могут пропасть");
    }
    render();
  }
  function change(i, v) {
    field(i).value = Math.round(v * 10000) / 10000;
  }
  window.rationRecipes = R;
  function render() {
    const stockView = Ration.stockView();
    document.querySelectorAll(".cook").forEach((c) => {
      let q = Number(c.querySelector(".qty").value) || 1;
      let missing = Object.entries(R[c.dataset.recipe])
        .filter(([i, n]) => !stockView(i, n * q))
        .map(([i, n]) => name(i));
      c.querySelector(".availability").textContent = missing.length
        ? "Проверь запас: " + missing.join(", ")
        : "Ингредиентов достаточно";
    });
    $("ready").replaceChildren();
    Object.entries(state.ready).forEach(([n, q]) => {
      if (q <= 0) return;
      let p = document.createElement("p");
      p.textContent = n + " — " + q + " ";
      let b = document.createElement("button");
      b.textContent = "Съедено";
      b.onclick = () => {
        try {
          Ration.eat(n);
          state = Ration.read("ration5-extra", state);
          render();
        } catch {
          alert("Не удалось записать порцию. Проверьте доступность хранилища.");
        }
      };
      p.append(b);
      $("ready").append(p);
    });
    $("history").textContent =
      state.history
        .slice(-5)
        .reverse()
        .map((h) => h.n + " × " + h.q)
        .join(" • ") || "Нет списаний";
    let vals = [0, 1, 2]
      .map((i) => [
        Number($("shop" + i).value),
        ["Пятёрочка", "Дикси", "Перекрёсток"][i],
      ])
      .filter((x) => x[0] > 0)
      .sort((a, b) => a[0] - b[0]);
    $("bestshop").textContent = vals.length
      ? "Минимальная введённая цена: " + vals[0][1] + " — " + vals[0][0] + " ₽"
      : "";
    let a = state.weights;
    $("weightchart").replaceChildren();
    if (a.length) {
      let svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 300 120");
      svg.setAttribute("width", "100%");
      let p = document.createElementNS(svg.namespaceURI, "polyline");
      const weights = a.map(({ w }) => Number(w));
      const min = Math.min(...weights) - 0.5;
      const max = Math.max(...weights) + 0.5;
      p.setAttribute(
        "points",
        a
          .map(
            (v, i) =>
              15 +
              (i * 270) / Math.max(1, a.length - 1) +
              "," +
              (105 - ((v.w - min) * 90) / (max - min)),
          )
          .join(" "),
      );
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", "#c5d3e6");
      p.setAttribute("stroke-width", "3");
      svg.append(p);
      $("weightchart").append(
        svg,
        document.createTextNode(
          a.map((v) => v.d + ": " + v.w + " кг").join(" · "),
        ),
      );
    }
  }
  function cookingCommit(next, amounts, direction) {
    const stock = Ration.read("ration-v5-units", window.rationSnapshot());
    for (const [id, quantity] of Object.entries(amounts)) {
      if (
        !field(id) ||
        !Number.isFinite(quantity) ||
        quantity < 0 ||
        (direction < 0 && quantity > 0 && !Ration.stockAvailable(id, quantity))
      ) {
        throw Error("Проверьте доступные остатки и фактический расход.");
      }
      stock["s" + id] = String(
        Ration.round(
          Math.max(0, (Number(stock["s" + id]) || 0) + direction * quantity),
        ),
      );
    }
    Ration.store.commit({
      "ration5-extra": JSON.stringify(next),
      "ration-v5-units": JSON.stringify(stock),
    });
    state = next;
    for (const id of Object.keys(amounts)) field(id).value = stock["s" + id];
    render();
  }

  let lastCook = null;
  window.rationCook = (name, portions, actual, operationId) => {
    if (
      !Object.hasOwn(R, name) ||
      !Number.isInteger(portions) ||
      portions < 1 ||
      portions > 10
    )
      throw Error("Выберите рецепт и укажите от 1 до 10 порций.");
    const amounts = Object.fromEntries(
      Object.entries(R[name]).map(([id, n]) => [
        id,
        actual ? actual[id] : Ration.round(n * portions),
      ]),
    );
    const next = Ration.read("ration5-extra", state);
    if (
      operationId &&
      next.history.some((entry) => entry.operationId === operationId)
    ) {
      throw Error("Эта партия уже записана.");
    }
    const now = Date.now();
    const signature = JSON.stringify([name, portions, amounts]);
    if (lastCook?.signature === signature && now - lastCook.at < 900)
      throw Error("Эта партия только что записана.");
    next.history.push({
      n: name,
      q: portions,
      date: Ration.date(),
      operationId: operationId || RationInventory.uid(),
      amounts,
      eaten: 0,
    });
    next.ready[name] = (next.ready[name] || 0) + portions;
    cookingCommit(next, amounts, -1);
    lastCook = { signature, at: now };
  };

  document.querySelectorAll(".cookbtn").forEach((button) => {
    button.onclick = () => {
      const card = button.closest(".cook"),
        name = card.dataset.recipe;
      const portions = Number(card.querySelector(".qty").value);
      if (!confirm("Списать ингредиенты: " + name + " × " + portions + "?"))
        return;
      try {
        window.rationCook(name, portions);
      } catch (error) {
        alert(error.message);
      }
    };
  });

  window.rationUndoCooking = () => {
    const next = Ration.read("ration5-extra", state);
    const record = next.history.at(-1);
    if (!record || !Object.hasOwn(R, record.n))
      throw Error("Доступных списаний нет.");
    if (record.eaten || (next.ready[record.n] || 0) < record.q)
      throw Error("Часть порций уже съедена.");
    const amounts =
      record.amounts ||
      Object.fromEntries(
        Object.entries(R[record.n]).map(([id, n]) => [id, n * record.q]),
      );
    next.ready[record.n] -= record.q;
    next.history.pop();
    cookingCommit(next, amounts, 1);
  };
  $("undo").onclick = () => {
    if (!confirm("Вернуть ингредиенты?")) return;
    try {
      window.rationUndoCooking();
    } catch (error) {
      alert(error.message);
    }
  };
  document.querySelectorAll(".receive").forEach(
    (b) =>
      (b.onclick = () => {
        let d = b.closest("details"),
          i = d.querySelector("select").value,
          x = d.querySelector("input"),
          q = Number(x.value);
        if (!Number.isFinite(q) || q <= 0)
          return alert("Введите положительное количество.");
        if (field(i).value === "")
          return alert("Сначала укажи текущий остаток (0, если нет).");
        change(i, Number(field(i).value) + q);
        field(i).dispatchEvent(new Event("change"));
        x.value = "";
        x.dispatchEvent(new Event("change"));
        render();
      }),
  );
  $("logweight").onclick = () => {
    let w = Number($("weight").value);
    if (!Number.isFinite(w) || w < 40 || w > 200)
      return alert("Введите вес от 40 до 200 кг.");
    let d = Ration.date().split("-").reverse().join(".");
    state.weights = state.weights.filter((x) => x.d !== d);
    state.weights.push({ d, w });
    save();
  };
  document.addEventListener("change", render);
  render();
})();

(() => {
  const $ = (id) => document.getElementById(id),
    key = "ration7-data";
  let d = { expiry: {}, food: [], prices: [], ratings: {}, swaps: {} };
  try {
    Object.assign(d, JSON.parse(Ration.store.getItem(key) || "{}"));
  } catch (e) {}
  const date = Ration.date;
  window.rationDiary = d;
  function save() {
    try {
      Ration.store.setItem(key, JSON.stringify(d));
    } catch (e) {
      alert("Не удалось сохранить данные");
    }
    render();
  }
  function showShopMark(row, shop) {
    const mark = window.RationRetail?.inline(shop);
    if (mark) row.prepend(mark);
  }
  document.addEventListener("DOMContentLoaded", () => {
    for (const row of $("priceList").querySelectorAll("[data-shop]"))
      if (!row.querySelector(".retail-inline"))
        showShopMark(row, row.dataset.shop);
  });
  function line(parent, t, fn, shop) {
    let p = document.createElement("p");
    p.textContent = t + " ";
    if (shop) {
      p.dataset.shop = shop;
      showShopMark(p, shop);
    }
    if (fn) {
      let b = document.createElement("button");
      b.textContent = "Удалить";
      b.onclick = fn;
      p.append(b);
    }
    parent.append(p);
  }
  const fields = [
    ...document.querySelectorAll("input[id^=s][type=number]"),
  ].filter((x) => /^s\d+$/.test(x.id));
  const name = (i) =>
    $("s" + i).parentElement.querySelector("span").textContent;
  fields.forEach((x) => {
    let o = document.createElement("option");
    o.value = x.id.slice(1);
    o.textContent = name(o.value);
    $("expiryProduct").append(o);
  });
  $("expiryAdd").onclick = () => {
    if ($("expiryDate").value) {
      d.expiry[$("expiryProduct").value] = $("expiryDate").value;
      save();
    }
  };
  function render() {
    let today = date(),
      soon = [];
    $("expiryList").replaceChildren();
    Object.entries(d.expiry).forEach(([i, v]) => {
      if (v <= Ration.addDays(today, 2) && $("s" + i)) soon.push(name(i));
      line(
        $("expiryList"),
        (fields.some((x) => x.id === "s" + i) ? name(i) : i) + " · " + v,
        () => {
          delete d.expiry[i];
          save();
        },
      );
    });
    $("alerts").textContent = soon.length
      ? "Проверь сроки: " + soon.join(", ")
      : "Сроки: внеси даты с упаковок.";
    $("suggestions").replaceChildren();
    Object.entries(window.rationRecipes || {})
      .map(([n, r]) => ({
        n,
        missing: Object.entries(r)
          .filter(
            ([i, q]) =>
              $("s" + i).value === "" ||
              Number($("s" + i).value) < q ||
              (d.expiry[i] && d.expiry[i] < today),
          )
          .map(([i]) => name(i)),
      }))
      .sort(
        (a, b) =>
          a.missing.length - b.missing.length ||
          (d.ratings[b.n] || 0) - (d.ratings[a.n] || 0),
      )
      .forEach((x) => {
        let p = document.createElement("p"),
          a = document.createElement("a");
        a.href = "#recipes";
        a.textContent = x.n;
        a.onclick = () => {
          let c = [...document.querySelectorAll(".cook")].find(
            (c) => c.dataset.recipe === x.n,
          );
          for (let z = c; z; z = z.parentElement)
            if (z.tagName === "DETAILS") z.open = true;
          setTimeout(() => c?.scrollIntoView(), 100);
        };
        p.append(
          a,
          document.createTextNode(
            x.missing.length
              ? " — не хватает: " + x.missing.join(", ")
              : " — всё есть",
          ),
        );
        $("suggestions").append(p);
      });
    for (let [id, arr] of [
      ["foodList", d.food],
      ["priceList", d.prices],
    ]) {
      $(id).replaceChildren();
      arr.forEach((x, i) =>
        line(
          $(id),
          x.date +
            " · " +
            x.name +
            " · " +
            (id === "foodList"
              ? (x.kcal ?? "—") + " ккал / " + (x.protein ?? "—") + " г белка"
              : x.shop + " · " + x.value + " ₽"),
          x.receiptId
            ? undefined
            : () => {
                arr.splice(i, 1);
                save();
              },
          id === "priceList" ? x.shop : undefined,
        ),
      );
    }
    let f = d.food.filter((x) => x.date === today);
    $("foodTotal").textContent =
      "Сегодня записано: " +
      f.reduce((a, x) => a + (Number(x.kcal) || 0), 0) +
      " ккал, " +
      f.reduce((a, x) => a + (Number(x.protein) || 0), 0) +
      " г белка. Неизвестные значения не включены.";
    let sum = (days) =>
      d.prices
        .filter(
          (x) =>
            x.date >= Ration.addDays(today, -(days - 1)) && x.date <= today,
        )
        .reduce((a, x) => a + (Number(x.value) || 0), 0);
    $("expenseTotal").textContent =
      "За 7 дней: " +
      sum(7) +
      " ₽ · за 30 дней: " +
      sum(30) +
      " ₽ · за 365 дней: " +
      sum(365) +
      " ₽ (только внесённые покупки)";
  }
  const num = (id) => ($(id).value === "" ? null : Number($(id).value));
  $("foodAdd").onclick = () => {
    if (!$("foodName").value.trim()) return;
    let kcal = num("foodKcal"),
      protein = num("foodProtein");
    if (kcal < 0 || protein < 0) return;
    d.food.push({ date: date(), name: $("foodName").value, kcal, protein });
    save();
  };
  $("priceAdd").onclick = () => {
    const value = num("priceValue"),
      name = $("priceName").value.trim(),
      shop = $("priceShop").value.trim(),
      day = date();
    if (!name || !Number.isFinite(value) || value < 0) return;
    const match = d.prices.some(
      (row) =>
        row.date === day &&
        Ration.normalize(row.name) === Ration.normalize(name) &&
        Ration.normalize(row.shop || "") === Ration.normalize(shop) &&
        Math.round(Number(row.value) * 100) === Math.round(value * 100),
    );
    if (match) {
      alert(
        "Такая покупка уже записана за сегодня. Проверьте историю расходов.",
      );
      return;
    }
    d.prices.push({ date: day, name, shop, value });
    save();
    $("priceName").value = "";
    $("priceValue").value = "";
  };
  document.querySelectorAll(".cook").forEach((c) => {
    let n = c.dataset.recipe,
      sel = document.createElement("select");
    [0, 1, 2, 3, 4, 5].forEach((i) => {
      let o = document.createElement("option");
      o.value = i;
      o.textContent = i ? i + " / 5" : "Оценить блюдо";
      sel.append(o);
    });
    sel.className = "recipe-rating";
    sel.setAttribute("aria-label", "Оценка: " + n);
    sel.value = d.ratings[n] || 0;
    sel.onchange = () => {
      d.ratings[n] = Number(sel.value);
      document.querySelectorAll(".recipe-rating").forEach((rating) => {
        if (rating.closest(".cook").dataset.recipe === n)
          rating.value = sel.value;
      });
      save();
    };
    c.append(sel);
  });
  document.querySelectorAll("#legacy-archive .day").forEach((el, i) => {
    let sel = document.createElement("select");
    let o = document.createElement("option");
    o.value = "";
    o.textContent = "Заменить ужин";
    sel.append(o);
    Object.keys(window.rationRecipes || {})
      .filter((n) => !/каша|сэндвич|печенье/i.test(n))
      .forEach((n) => {
        let o = document.createElement("option");
        o.value = n;
        o.textContent = n;
        sel.append(o);
      });
    let p = document.createElement("p");
    p.textContent = d.swaps[i] ? "Замена: " + d.swaps[i] : "";
    sel.value = d.swaps[i] || "";
    sel.onchange = () => {
      d.swaps[i] = sel.value;
      p.textContent = sel.value ? "Замена: " + sel.value : "";
      save();
      window.dispatchEvent(new Event("ration-legacy-plan"));
    };
    el.append(p, sel);
  });
  document.addEventListener("change", render);
  render();
})();
