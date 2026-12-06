(() => {
  const { $, element, button } = RationUI;
  const marks = {
    Перекрёсток: {
      file: "perekrestok-white.svg",
      note: "Официальная белая версия на тёмном фоне.",
    },
    Пятёрочка: {
      file: "pyaterochka-white.png",
      note: "Официальный одноцветный блок на чёрной плашке.",
    },
    Магнит: {
      note: "В публичном медиабанке не подтверждён подходящий одноцветный материал для этой композиции.",
    },
    Дикси: {
      note: "Условия применения актуальной монохромной версии не подтверждены.",
    },
  };
  function badge(name, current = "idle") {
    const entry = marks[name];
    const face = element("span", null, { className: "retail-mark" });
    face.dataset.state = current;
    if (entry?.file)
      face.append(
        element("img", null, {
          src: "./icons/retail/" + entry.file,
          alt: name,
        }),
      );
    else face.append(element("span", name, { className: "retail-label" }));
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
    for (const [name, entry] of Object.entries(marks)) {
      const card = element("section");
      card.append(
        badge(name, key),
        element("h2", name),
        element("p", entry.note),
      );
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
      "Демонстрация состояний. Приложение не представляет торговые сети.",
    ),
    cardList,
  );
  render("idle");
})();
