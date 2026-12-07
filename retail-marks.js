(() => {
  const { $, element, button } = RationUI;
  const marks = {
    Перекрёсток: "perekrestok",
    Пятёрочка: "pyaterochka",
    Дикси: "dixy",
    Магнит: "magnit",
    Самокат: "samokat",
    "Яндекс Лавка": "yandex-lavka",
  };
  const delivery = new Set(["Самокат", "Яндекс Лавка"]);
  function badge(name, current = "idle") {
    const face = element("span", null, { className: "retail-mark" });
    face.dataset.state = current;
    if (Object.hasOwn(marks, name)) {
      face.append(
        element("img", null, {
          src: "./assets/brands/stores/" + marks[name] + ".webp",
          alt: name,
          className: "retail-emblem",
        }),
      );
    } else face.append(element("span", name, { className: "retail-label" }));
    return face;
  }
  function inline(name) {
    if (!Object.hasOwn(marks, name)) return null;
    const mark = badge(name);
    mark.classList.add("retail-inline");
    mark.setAttribute("aria-hidden", "true");
    return mark;
  }
  window.RationRetail = { badge, inline };
  const page = $("retail91");
  const controls = element("div", null, { className: "segments" });
  const cardList = element("div", null, { className: "retail-collection" });
  const states = [
    ["idle", "Обычное"],
    ["selected", "Выбранное"],
    ["unavailable", "Нет данных"],
  ];
  for (const [key, title] of states) {
    const option = button(title, () => render(key));
    option.dataset.state = key;
    controls.append(option);
  }
  function render(key) {
    for (const node of controls.children)
      node.setAttribute("aria-pressed", String(node.dataset.state === key));
    cardList.replaceChildren();
    for (const name of Object.keys(marks)) {
      const card = element("section");
      if (delivery.has(name)) card.classList.add("express-card");
      card.append(badge(name, key), element("h2", name));
      cardList.append(card);
    }
  }
  const themes = element("div", null, { className: "segments" });
  for (const [key, title] of [
    ["dark", "Тёмная"],
    ["light", "Светлая"],
  ])
    themes.append(
      button(title, () => {
        page.dataset.previewTheme = key;
        for (const node of themes.children)
          node.setAttribute("aria-pressed", String(node.textContent === title));
      }),
    );
  page.append(
    controls,
    themes,
    element(
      "p",
      "Стилизованные иллюстрации торговых сетей. Права на знаки принадлежат их владельцам.",
    ),
    cardList,
  );
  render("idle");
})();
