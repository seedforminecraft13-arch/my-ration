(() => {
  if (!globalThis.HTMLDialogElement?.prototype.showModal) return;
  const { element, button } = RationUI;
  const dialog = element("dialog", null, { className: "savor-sheet" });
  const panel = element("div", null, { className: "savor-sheet-panel" });
  const grip = element("div", null, { className: "savor-sheet-grip" });
  grip.setAttribute("aria-hidden", "true");
  const heading = element("h2", null, { id: "savor-sheet-title" });
  dialog.setAttribute("aria-labelledby", heading.id);
  const close = button("Закрыть", () => dialog.close());
  const header = element("div", null, { className: "savor-sheet-header" });
  header.append(heading, close);
  const search = element("input", null, {
    type: "search",
    placeholder: "Найти вариант",
  });
  search.setAttribute("aria-label", "Поиск вариантов");
  const results = element("ul", null, { className: "savor-sheet-options" });
  panel.append(grip, header, search, results);
  dialog.append(panel);
  document.body.append(dialog);

  const controls = new WeakMap();
  let active;
  let trigger;
  let origin;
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
    for (const option of active.options) {
      if (option.hidden || option.parentElement.hidden) continue;
      const group = option.closest("optgroup");
      const searchable = [option.label, group?.label, option.dataset.search]
        .filter(Boolean)
        .join(" ");
      if (
        !query
          .split(/\s+/)
          .every((part) => normalize(searchable).includes(part))
      )
        continue;
      const choose = button(option.label, () => {
        const select = active;
        dialog.close();
        if (select.selectedIndex === option.index) return;
        select.selectedIndex = option.index;
        update(select);
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      choose.disabled = option.disabled || Boolean(group?.disabled);
      choose.dataset.optionValue = option.value;
      choose.setAttribute("aria-pressed", String(option.selected));
      const row = element("li");
      row.append(choose);
      fragment.append(row);
    }
    if (!fragment.childNodes.length)
      fragment.append(element("li", "Подходящих вариантов нет"));
    results.replaceChildren(fragment);
  }

  function sizeSheet() {
    if (dialog.open && window.visualViewport)
      dialog.style.setProperty(
        "--sheet-height",
        window.visualViewport.height + "px",
      );
  }
  window.visualViewport?.addEventListener("resize", sizeSheet);

  function open(select, control, label) {
    active = select;
    trigger = control;
    heading.textContent = label;
    const searchable = select.options.length >= 12;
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
      dialog.close();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  panel.addEventListener("pointerdown", (event) => {
    if (event.target === grip) {
      origin = event.clientY;
      grip.setPointerCapture(event.pointerId);
    }
  });
  panel.addEventListener("pointerup", (event) => {
    if (origin != null && event.clientY - origin > 44) dialog.close();
    origin = undefined;
  });
  panel.addEventListener("pointercancel", () => {
    origin = undefined;
  });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("savor-sheet-open");
    trigger?.setAttribute("aria-expanded", "false");
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    active = trigger = undefined;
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
