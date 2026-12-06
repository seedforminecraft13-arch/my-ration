(() => {
  const { $, element, button } = RationUI;
  const marks = {
    Перекрёсток: "0% 0%",
    Пятёрочка: "100% 0%",
    Дикси: "0% 100%",
    Магнит: "100% 100%",
  };
  const delivery = { Самокат: "samokat", "Яндекс Лавка": "lavka" };
  function badge(name, current = "idle") {
    const position = marks[name];
    const face = element("span", null, { className: "retail-mark" });
    face.dataset.state = current;
    if (position) {
      const symbol = element("span", null, { className: "retail-emblem" });
      symbol.setAttribute("role", "img");
      symbol.setAttribute("aria-label", name);
      symbol.style.backgroundPosition = position;
      face.append(symbol);
    } else if (delivery[name]) {
      face.append(
        element("img", null, {
          src: "./icons/retail/" + delivery[name] + ".webp",
          alt: name,
          className: "express-emblem",
        }),
      );
    } else face.append(element("span", name, { className: "retail-label" }));
    return face;
  }
  window.RationRetail = { badge };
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
    for (const name of [...Object.keys(marks), ...Object.keys(delivery)]) {
      const card = element("section");
      if (delivery[name]) card.classList.add("express-card");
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
      "Металлические иллюстрации по предоставленному изображению. Приложение не представляет торговые сети.",
    ),
    cardList,
  );
  render("idle");
})();
