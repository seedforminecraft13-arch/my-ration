(() => {
  if (!globalThis.HTMLDialogElement?.prototype.showModal) return;
  const { element, button } = RationUI;
  const dialog = element("dialog", null, { className: "savor-sheet" });
  const panel = element("div", null, { className: "savor-sheet-panel" });
  const grip = element("div", null, { className: "savor-sheet-grip" });
  grip.setAttribute("aria-hidden", "true");
  const heading = element("h2", null, { id: "savor-sheet-title" });
  dialog.setAttribute("aria-labelledby", heading.id);
  const close = button("×", () => dismiss());
  close.className = "savor-sheet-close";
  close.setAttribute("aria-label", "Закрыть");
  const header = element("div", null, { className: "savor-sheet-header" });
  header.append(heading, close);
  const search = element("input", null, {
    type: "search",
    placeholder: "Найти вариант",
  });
  search.setAttribute("aria-label", "Поиск вариантов");
  const results = element("ul", null, { className: "savor-sheet-options" });
  const footer = element("footer", null, {
    className: "savor-sheet-footer",
    hidden: true,
  });
  const apply = button("Подтвердить выбор", () => commit(pending));
  footer.append(apply);
  panel.append(grip, header, search, results, footer);
  dialog.append(panel);
  document.body.append(dialog);

  const controls = new WeakMap();
  let active;
  let trigger;
  let origin;
  let pending;
  let recipes;
  let closing = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function dismiss(after) {
    if (closing || !dialog.open) return;
    closing = true;
    const finish = () => {
      dialog.close();
      dialog.classList.remove("savor-sheet-exit");
      after?.();
    };
    if (reduced.matches || !dialog.animate) return finish();
    dialog.classList.add("savor-sheet-exit");
    const animation = dialog.animate(
      [{ transform: "translateY(0)" }, { transform: "translateY(105%)" }],
      { duration: 180, easing: "ease-in", fill: "forwards" },
    );
    animation.finished.then(() => {
      animation.cancel();
      finish();
    }, finish);
  }

  function commit(option) {
    if (!option) return;
    const select = active;
    dismiss(() => {
      if (!select.isConnected || select.selectedIndex === option.index) return;
      select.selectedIndex = option.index;
      update(select);
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  function mealOptions(select) {
    const stock = Ration.stockView();
    const state = Ration.features();
    const portions = Number(select.dataset.portions) || state.portions || 1;
    return new Map(
      [...select.options]
        .filter((option) => option.value)
        .map((option) => {
          const ingredients = Object.entries(
            window.rationRecipes?.[option.value] || {},
          );
          return [
            option,
            {
              ready:
                ingredients.length > 0 &&
                ingredients.every(([id, quantity]) =>
                  stock(id, quantity * portions),
                ),
              favorite: Boolean(state.favorites[option.value]),
            },
          ];
        }),
    );
  }

  function mealContent(choose, option, info) {
    const record = RationLibrary.records[option.value];
    const image = element("span", null, {
      className: "dish-photo savor-meal-thumb",
    });
    image.setAttribute("aria-hidden", "true");
    if (record?.legacy != null) RationUI.paintDish(image, option.value);
    else image.classList.add("savor-meal-placeholder");
    const text = element("span", null, { className: "savor-meal-copy" });
    const calories = window.rationNutrition?.(option.value)?.[0];
    text.append(
      element("strong", option.label),
      element(
        "small",
        [
          record?.minutes && record.minutes + " мин",
          Number.isFinite(calories) &&
            "≈ " + Math.round(calories) + " ккал / порция",
          info.ready && "Есть продукты",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    choose.replaceChildren(image, text);
  }
  const normalize = (value) => Ration.normalize(value).replace(/ё/g, "е");

  function update(select) {
    const control = controls.get(select);
    if (!control) return;
    control.disabled = select.matches(":disabled");
    const value = select.selectedOptions[0]?.textContent;
    const label = select.dataset.emptyLabel || value || "Выбрать";
    if (control.textContent !== label) control.textContent = label;
    if (value && !select.dataset.emptyLabel)
      control.setAttribute("aria-description", value);
  }

  function renderOptions() {
    const query = normalize(search.value);
    const fragment = document.createDocumentFragment();
    const options = [...active.options].filter((option) => {
      if (option.hidden || option.parentElement.hidden) return false;
      const group = option.closest("optgroup");
      const searchable = [option.label, group?.label, option.dataset.search]
        .filter(Boolean)
        .join(" ");
      return query
        .split(/\s+/)
        .every((part) => normalize(searchable).includes(part));
    });
    const recommended =
      recipes && !query
        ? options
            .filter(
              (option) =>
                !option.disabled &&
                !option.closest("optgroup")?.disabled &&
                (recipes.get(option)?.ready || recipes.get(option)?.favorite),
            )
            .sort(
              (a, b) =>
                Number(recipes.get(b).ready) - Number(recipes.get(a).ready),
            )
            .slice(0, 3)
        : [];
    function append(option) {
      const choose = button(option.label, () => {
        if (!recipes) return commit(option);
        pending = option;
        apply.disabled = false;
        for (const row of results.querySelectorAll("button"))
          row.setAttribute("aria-pressed", String(row === choose));
      });
      choose.setAttribute("aria-label", option.label);
      choose.disabled =
        option.disabled || Boolean(option.closest("optgroup")?.disabled);
      choose.dataset.optionValue = option.value;
      choose.setAttribute(
        "aria-pressed",
        String(pending ? pending === option : option.selected),
      );
      const row = element("li");
      if (recipes?.has(option)) {
        row.className = "savor-meal-row";
        mealContent(choose, option, recipes.get(option));
      }
      row.append(choose);
      fragment.append(row);
    }
    for (const option of recommended) {
      if (option === recommended[0])
        fragment.append(
          element("li", "Рекомендуем", { className: "savor-option-caption" }),
        );
      append(option);
    }
    if (recommended.length && options.length > recommended.length)
      fragment.append(
        element("li", "Все блюда", { className: "savor-option-caption" }),
      );
    for (const option of options) {
      if (!recommended.includes(option)) append(option);
    }
    if (!fragment.childNodes.length)
      fragment.append(element("li", "Подходящих вариантов нет"));
    results.replaceChildren(fragment);
  }

  function sizeSheet() {
    const viewport = window.visualViewport;
    if (!dialog.open || !viewport) return;
    dialog.style.setProperty("--sheet-height", viewport.height + "px");
    dialog.style.setProperty(
      "--sheet-inset",
      Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) +
        "px",
    );
  }
  window.visualViewport?.addEventListener("resize", sizeSheet);
  window.visualViewport?.addEventListener("scroll", sizeSheet);

  function open(select, control, label) {
    active = select;
    trigger = control;
    heading.textContent = label;
    closing = false;
    pending = undefined;
    recipes = "recipePicker" in select.dataset ? mealOptions(select) : null;
    const searchable = Boolean(recipes) || select.options.length >= 12;
    dialog.classList.toggle("savor-meal-sheet", Boolean(recipes));
    footer.hidden = !recipes;
    apply.disabled = true;
    dialog.classList.toggle("savor-search-sheet", searchable);
    search.hidden = !searchable;
    search.value = "";
    renderOptions();
    trigger.setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("savor-sheet-open");
    dialog.showModal();
    sizeSheet();
    close.focus({ preventScroll: true });
    results
      .querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }

  search.addEventListener("input", renderOptions);
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dismiss();
  });
  panel.addEventListener("pointerdown", (event) => {
    if (event.target === grip) {
      origin = event.clientY;
      grip.setPointerCapture(event.pointerId);
    }
  });
  panel.addEventListener("pointerup", (event) => {
    if (origin != null && event.clientY - origin > 44) dismiss();
    origin = undefined;
  });
  panel.addEventListener("pointercancel", () => {
    origin = undefined;
  });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("savor-sheet-open");
    trigger?.setAttribute("aria-expanded", "false");
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    active = trigger = pending = undefined;
    recipes = null;
    closing = false;
  });
  addEventListener("hashchange", () => {
    if (dialog.open) dialog.close();
  });

  function upgrade(select) {
    if (select.multiple || select.size > 1 || controls.has(select)) return;
    const label =
      select.getAttribute("aria-label") ||
      [...select.labels]
        .map((node) =>
          [...node.childNodes]
            .filter((child) => child !== select)
            .map((child) => child.textContent)
            .join("")
            .trim(),
        )
        .filter(Boolean)
        .join(" ") ||
      "Выбрать вариант";
    const control = button(null, () => open(select, control, label));
    control.className = "savor-select";
    control.setAttribute("aria-label", select.dataset.actionLabel || label);
    control.setAttribute("aria-haspopup", "dialog");
    control.setAttribute("aria-expanded", "false");
    controls.set(select, control);
    select.classList.add("savor-native-select");
    select.setAttribute("aria-hidden", "true");
    select.tabIndex = -1;
    select.before(control);
    select.addEventListener("invalid", () => control.focus());
    update(select);
  }

  function refresh() {
    for (const select of document.querySelectorAll("select")) {
      upgrade(select);
      update(select);
    }
  }
  let frame;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      refresh();
    });
  }
  new MutationObserver((records) => {
    if (
      records.some(
        ({ target, addedNodes }) =>
          target.closest?.("select") ||
          [...addedNodes].some(
            (node) =>
              node.matches?.("select") || node.querySelector?.("select"),
          ),
      )
    )
      schedule();
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled", "selected"],
  });
  document.addEventListener("change", schedule);
  document.addEventListener("reset", schedule);
  for (const event of ["hashchange", "ration-store", "ration-catalog"])
    addEventListener(event, schedule);
  refresh();
})();
