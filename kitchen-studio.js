(() => {
  const { $, products, element, picker, button } = RationUI;
  const R = Ration;
  const studio = $("studio9");
  const recipes = Object.keys(window.rationRecipes);
  const timersKey = "ration-studio-timers";
  const old = Number(sessionStorage.getItem("ration-timer-until"));
  let timers = [];
  try {
    timers = JSON.parse(sessionStorage.getItem(timersKey) || "[]");
  } catch {}
  if (!timers.length && old)
    timers.push({ id: RationInventory.uid(), name: "Таймер", end: old });
  let wakeLock;
  const timerList = element("ul");
  const oldPanel = $("timerpanel"),
    oldText = $("timertext");
  const status = element("p", null, { role: "status" });
  const cookQueue = element("ul");
  const planned = element("div");
  let amounts = {};

  function saveTimers() {
    sessionStorage.setItem(timersKey, JSON.stringify(timers));
    sessionStorage.removeItem("ration-timer-until");
    paintTimers();
  }

  function addTimer(minutes, name) {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 360) return;
    timers.push({
      id: RationInventory.uid(),
      name,
      end: Date.now() + minutes * 60000,
    });
    saveTimers();
  }
  function timeLeft(end) {
    const value = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    return value
      ? Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0")
      : "Время вышло";
  }
  function paintTimers() {
    if (timerList.dataset.ids !== timers.map((item) => item.id).join()) {
      timerList.dataset.ids = timers.map((item) => item.id).join();
      timerList.replaceChildren(
        ...timers.map(({ id, name }) => {
          const row = element("li", name + " ");
          const value = element("strong");
          value.dataset.timerId = id;
          row.append(
            value,
            " ",
            button("Стоп", () => {
              timers = timers.filter((item) => item.id !== id);
              saveTimers();
            }),
          );
          return row;
        }),
      );
      if (!timers.length)
        timerList.append(element("li", "Активных таймеров нет."));
    }
    [...timerList.querySelectorAll("[data-timer-id]")].forEach((node) => {
      const timer = timers.find((item) => item.id === node.dataset.timerId);
      const time = timeLeft(timer.end);
      if (node.textContent !== time) node.textContent = time;
    });
    oldPanel.hidden = !timers.length;
    oldPanel.classList.toggle("studio-suppressed", location.hash === "#studio");
    if (timers.length) oldText.textContent = timeLeft(timers.at(-1).end);
  }
  $("timerstop").onclick = () => {
    timers.pop();
    saveTimers();
  };
  const timerLink = element("a", "Таймеры", { href: "#studio" });
  oldPanel.append(timerLink);
  for (const control of document.querySelectorAll(".starttimer")) {
    control.onclick = () =>
      addTimer(
        Number(control.dataset.min),
        control.closest(".step")?.querySelector("b")?.textContent ||
          "Приготовление",
      );
  }
  const lock = element("input", null, {
    type: "checkbox",
    disabled: !navigator.wakeLock,
  });
  const lockLabel = element("label");
  lockLabel.append(
    lock,
    navigator.wakeLock ? " Не гасить экран" : " Удержание экрана недоступно",
  );
  async function keepAwake() {
    try {
      if (
        lock.checked &&
        !document.hidden &&
        location.hash === "#studio" &&
        (!wakeLock || wakeLock.released)
      ) {
        wakeLock = await navigator.wakeLock.request("screen");
      } else if (
        (!lock.checked || location.hash !== "#studio") &&
        wakeLock &&
        !wakeLock.released
      )
        await wakeLock.release();
    } catch {
      status.textContent = "Не удалось удержать экран активным.";
    }
  }
  lock.onchange = keepAwake;
  document.addEventListener("visibilitychange", () => {
    paintTimers();
    keepAwake();
  });
  addEventListener("hashchange", () => {
    paintTimers();
    keepAwake();
  });
  addEventListener("pageshow", paintTimers);
  setInterval(() => {
    if (timers.length && !document.hidden) paintTimers();
  }, 1000);

  const pickerRecipe = picker(
    recipes.map((name) => [name, name]),
    recipes[0],
    "Рецепт Kitchen Studio",
  );
  const portions = element("input", null, {
    type: "number",
    min: 1,
    max: 10,
    step: 1,
    value: R.features().portions,
  });
  const portionLabel = element("label", "Количество порций");
  portionLabel.append(portions);
  function show() {
    const name = pickerRecipe.value;
    const count = Math.max(1, Math.min(10, Number(portions.value) || 1));
    const requirements = window.rationRecipes[name] || {};
    amounts = {};
    const list = element("fieldset");
    list.append(element("legend", "Фактический расход"));
    for (const [id, quantity] of Object.entries(requirements)) {
      const field = element(
        "label",
        products[id].name + " · " + products[id].unit,
      );
      const input = element("input", null, {
        type: "number",
        min: 0,
        step: "any",
        required: true,
        value: R.round(quantity * count),
      });
      amounts[id] = input;
      field.append(input);
      list.append(field);
    }
    const card = [...document.querySelectorAll(".cook")].find(
      (item) => item.dataset.recipe === name,
    );
    const stepList = element("ol");
    for (const step of card
      ?.closest("details")
      ?.querySelectorAll(".guide .step") || []) {
      const row = element("li");
      row.append(
        element("h3", step.querySelector("b")?.textContent || "Шаг"),
        element("p", step.querySelector("p")?.textContent || ""),
      );
      for (const timer of step.querySelectorAll(".starttimer")) {
        row.append(
          button(timer.textContent, () =>
            addTimer(
              Number(timer.dataset.min),
              name + " · " + (step.querySelector("b")?.textContent || "Шаг"),
            ),
          ),
        );
      }
      stepList.append(row);
    }
    planned.replaceChildren(stepList, list);
  }
  function showQueue() {
    const list = R.features().cookQueue || [];
    cookQueue.replaceChildren(
      ...list.map((name) => {
        const item = element("li", name + " ");
        item.append(
          button("Открыть", () => {
            pickerRecipe.value = name;
            show();
          }),
          button("Убрать", () => {
            const state = R.features();
            state.cookQueue = (state.cookQueue || []).filter(
              (value) => value !== name,
            );
            R.saveFeatures(state);
            showQueue();
          }),
        );
        return item;
      }),
    );
  }
  portions.oninput = show;
  pickerRecipe.onchange = show;
  const done = button("Завершить и списать", () => {
    if (
      !portions.reportValidity() ||
      Object.values(amounts).some((field) => !field.reportValidity())
    )
      return;
    if (!confirm("Подтвердить фактический расход?")) return;
    try {
      const name = pickerRecipe.value;
      window.rationCook(
        name,
        Number(portions.value),
        Object.fromEntries(
          Object.entries(amounts).map(([id, input]) => [
            id,
            Number(input.value),
          ]),
        ),
      );
      status.textContent = "Расход записан. Готовые порции добавлены.";
    } catch (e) {
      status.textContent = e.message;
    }
  });
  const undo = button("Отменить последнее списание", () => {
    if (!confirm("Вернуть ингредиенты?")) return;
    try {
      window.rationUndoCooking();
      status.textContent = "Списание отменено.";
    } catch (e) {
      status.textContent = e.message;
    }
  });
  const queue = button("Добавить в очередь", () => {
    const state = R.features();
    state.cookQueue = [
      ...new Set([...(state.cookQueue || []), pickerRecipe.value]),
    ];
    R.saveFeatures(state);
    showQueue();
  });
  const studioFullscreen = button("Полный экран", async () => {
    if (!document.documentElement.requestFullscreen) {
      document.body.classList.toggle("focus-cooking");
      studioFullscreen.textContent = document.body.classList.contains(
        "focus-cooking",
      )
        ? "Выйти из режима фокуса"
        : "Полный экран";
      return;
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      document.body.classList.toggle("focus-cooking");
    }
  });
  addEventListener("hashchange", () => {
    if (location.hash !== "#studio")
      document.body.classList.remove("focus-cooking");
  });
  studio.append(
    studioFullscreen,
    lockLabel,
    element("h2", "Параллельные таймеры"),
    timerList,
    element("h2", "Очередь готовки"),
    pickerRecipe,
    queue,
    cookQueue,
    portionLabel,
    planned,
    element("div", null, { className: "studio-actions" }),
    status,
  );
  studio.querySelector(".studio-actions").append(done, undo);
  for (const card of document.querySelectorAll(".cook")) {
    const link = element("a", "Готовить в Kitchen Studio", { href: "#studio" });
    link.onclick = () => {
      pickerRecipe.value = card.dataset.recipe;
      portions.value = card.querySelector(".qty").value || 1;
      show();
    };
    card.append(element("br"), link);
  }
  show();
  showQueue();
  paintTimers();
})();
