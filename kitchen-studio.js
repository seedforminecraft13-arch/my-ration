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
  let stage = 0;
  let operationId = RationInventory.uid();
  let recorded = false;
  const hero = element("div", null, { className: "studio-hero" });
  const stageTitle = element("p", null, { className: "experience-kicker" });
  const timerDial = element("div", null, { className: "timer-dial" });
  timerDial.append(element("strong", "—"));
  let audio;
  function enableSound() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) {
      try {
        audio ||= new Context();
        if (audio.state === "suspended") audio.resume().catch(() => {});
      } catch {}
    }
  }
  function beep() {
    if (!audio || audio.state !== "running") return;
    try {
      const sound = audio.createOscillator(),
        gain = audio.createGain();
      sound.frequency.value = 740;
      gain.gain.setValueAtTime(0.08, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.002, audio.currentTime + 0.4);
      sound.connect(gain);
      gain.connect(audio.destination);
      sound.start();
      sound.stop(audio.currentTime + 0.42);
    } catch {}
  }
  function remaining(timer) {
    return timer.paused ?? Math.max(0, timer.end - Date.now());
  }

  function saveTimers() {
    sessionStorage.setItem(timersKey, JSON.stringify(timers));
    sessionStorage.removeItem("ration-timer-until");
    paintTimers();
  }

  function addTimer(minutes, name) {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 360) return;
    enableSound();
    timers.push({
      id: RationInventory.uid(),
      name,
      duration: minutes * 60000,
      end: Date.now() + minutes * 60000,
    });
    saveTimers();
    const panel = studio.querySelector(".studio-timers");
    if (panel) panel.open = true;
  }
  function timeLeft(end) {
    const value = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    return value
      ? Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0")
      : "Время вышло";
  }
  function paintTimers() {
    if (
      timerList.dataset.ids !==
      timers.map((item) => item.id + ":" + Boolean(item.paused != null)).join()
    ) {
      timerList.dataset.ids = timers
        .map((item) => item.id + ":" + Boolean(item.paused != null))
        .join();
      timerList.replaceChildren(
        ...timers.map((timer) => {
          const { id, name } = timer;
          const row = element("li", name + " ");
          const value = element("strong");
          value.dataset.timerId = id;
          row.append(
            value,
            " ",
            button(timer.paused != null ? "Продолжить" : "Пауза", () => {
              enableSound();
              if (timer.paused != null) {
                timer.end = Date.now() + timer.paused;
                delete timer.paused;
              } else timer.paused = remaining(timer);
              saveTimers();
            }),
            button("Сбросить", () => {
              timer.end = Date.now() + (timer.duration || 60000);
              delete timer.paused;
              delete timer.notified;
              saveTimers();
            }),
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
      const left = remaining(timer);
      if (!left && !timer.notified && timer.paused == null) {
        timer.notified = true;
        beep();
        sessionStorage.setItem(timersKey, JSON.stringify(timers));
      }
      const time = timeLeft(Date.now() + left);
      if (node.textContent !== time) node.textContent = time;
    });
    oldPanel.hidden = !timers.length;
    oldPanel.classList.toggle("studio-suppressed", location.hash === "#studio");
    if (timers.length) {
      const timer = timers.at(-1),
        left = remaining(timer),
        text = timeLeft(Date.now() + left);
      oldText.textContent = text;
      timerDial.firstElementChild.textContent = text;
      timerDial.style.setProperty(
        "--progress",
        Math.round((left / (timer.duration || left || 1)) * 100) + "%",
      );
    } else {
      timerDial.firstElementChild.textContent = "—";
      timerDial.style.setProperty("--progress", "0%");
    }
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
  pickerRecipe.dataset.recipePicker = "";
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
    const record = RationLibrary.records[name];
    const image = element("div", null, { className: "dish-photo" });
    RationUI.paintDish(image, name);
    hero.replaceChildren(
      image,
      element("h2", name),
      element(
        "p",
        [
          record?.minutes && record.minutes + " мин",
          RationUI.recipeEquipment(name).join(" / "),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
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
    const steps = [...stepList.children];
    stage = Math.max(0, Math.min(stage, steps.length - 1));
    stageTitle.textContent = steps.length
      ? `Этап ${stage + 1} из ${steps.length}`
      : "Подготовка";
    steps.forEach((row, index) => (row.hidden = index !== stage));
    const controls = element("div", null, { className: "segments" });
    const back = button("Предыдущий этап", () => changeStage(-1));
    const forward = button("Готово · дальше", () => changeStage(1));
    const updateStage = () => {
      steps.forEach((row, index) => (row.hidden = index !== stage));
      stageTitle.textContent = steps.length
        ? `Этап ${stage + 1} из ${steps.length}`
        : "Подготовка";
      back.disabled = stage === 0;
      forward.disabled = stage >= steps.length - 1;
    };
    function changeStage(delta) {
      stage = Math.max(0, Math.min(stage + delta, steps.length - 1));
      updateStage();
    }
    controls.append(back, forward);
    updateStage();
    planned.replaceChildren(stageTitle, stepList, controls, list);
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
  function resetRun() {
    stage = 0;
    recorded = false;
    operationId = RationInventory.uid();
    if (typeof done !== "undefined") done.disabled = false;
    studio.querySelector(".cook-result")?.replaceChildren();
    show();
  }
  pickerRecipe.onchange = resetRun;
  window.RationStudio = {
    open(name, count) {
      if (!recipes.includes(name)) return;
      pickerRecipe.value = name;
      portions.value = Math.max(1, Math.min(10, Number(count) || 1));
      resetRun();
    },
  };
  const done = button("Завершить и списать", () => {
    if (recorded) return;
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
        operationId,
      );
      recorded = true;
      done.disabled = true;
      status.textContent = "Расход записан. Готовые порции добавлены.";
      const result = studio.querySelector(".cook-result");
      const rating = picker(
        [
          ["", "Оценить блюдо"],
          ...[1, 2, 3, 4, 5].map((n) => [String(n), n + " / 5"]),
        ],
        "",
        "Оценка готового блюда",
      );
      rating.onchange = () => {
        if (!rating.value) return;
        window.rationDiary.ratings[name] = Number(rating.value);
        R.store.setItem("ration7-data", JSON.stringify(window.rationDiary));
      };
      result.replaceChildren(
        element("h3", name + " · " + portions.value + " порц."),
        element(
          "p",
          RationLibrary.records[name]?.storage ||
            "Храните с учётом срока и условий на упаковке.",
        ),
        rating,
        button("В избранное", () => {
          const state = R.features();
          state.favorites[name] = true;
          R.saveFeatures(state);
        }),
        button("Новая партия", resetRun),
      );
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
  const timerPanel = element("details", null, { className: "studio-timers" });
  timerPanel.append(
    element("summary", "Параллельные таймеры"),
    timerDial,
    timerList,
  );
  const queuePanel = element("details", null, { className: "studio-queue" });
  queuePanel.append(element("summary", "Очередь готовки"), queue, cookQueue);
  const studioOptions = element("details", null, {
    className: "studio-options",
  });
  studioOptions.append(
    element("summary", "Настройки готовки"),
    portionLabel,
    studioFullscreen,
    lockLabel,
  );
  studio.append(
    hero,
    pickerRecipe,
    studioOptions,
    planned,
    timerPanel,
    queuePanel,
    element("div", null, { className: "studio-actions" }),
    status,
    element("div", null, { className: "cook-result" }),
  );
  studio.querySelector(".studio-actions").append(done, undo);
  for (const card of document.querySelectorAll(".cook")) {
    const link = element("a", "Готовить в Kitchen Studio", { href: "#studio" });
    link.onclick = () => {
      window.RationStudio.open(
        card.dataset.recipe,
        card.querySelector(".qty").value,
      );
    };
    card.append(element("br"), link);
  }
  show();
  showQueue();
  paintTimers();
})();
