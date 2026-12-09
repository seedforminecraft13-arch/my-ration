(() => {
  const { $, element } = RationUI;
  const settings = $("personal");
  const main = settings.closest("main");
  const directory = element("nav", null, { className: "settings-directory" });
  directory.setAttribute("aria-label", "Разделы настроек");
  const link = (label, destination) =>
    element("a", label, { href: "#" + destination });

  function screen(id, title, content) {
    const page = element("article", null, {
      id,
      className: "page settings-screen",
    });
    const back = link("‹ Настройки", "personal");
    back.className = "back";
    page.append(back, element("h1", title), content);
    main.append(page);
    return page;
  }

  function group(title, entries) {
    const group = element("section", null, { className: "settings-group" });
    group.append(element("h2", title));
    for (const [label, destination, icon] of entries) {
      const row = link(label, destination);
      row.setAttribute("aria-label", label);
      row.prepend(RationIcons.icon(icon));
      group.append(row);
    }
    directory.append(group);
  }

  settings.querySelector("h1").textContent = "Настройки";
  screen("settings-preferences", "Питание и предпочтения", $("personal9"));
  const about = $("savor-about");
  screen("settings-about", "О приложении", about);

  const sources = $("marketSources");
  const shortcut = link("Синхронизация цен", "settings-sync");
  shortcut.className = "control-link";
  main.querySelector(".market-action-row").append(shortcut);
  const sync = screen("settings-sync", "Синхронизация", sources);
  sync.insertBefore(
    element("p", "Подключённого компьютера пока нет.", { className: "muted" }),
    sources,
  );
  group("Личные", [
    ["Профиль и резервные копии", "profile", "circle-user-round"],
    ["Бюджет, питание и предпочтения", "settings-preferences", "wallet-cards"],
    ["Кухонная техника", "kitchen", "cooking-pot"],
  ]);
  group("Закупки", [
    ["Адрес и настройки закупок", "shopping", "shopping-bag"],
    ["Синхронизация", "settings-sync", "settings"],
  ]);
  group("Приложение", [["О приложении", "settings-about", "layout-grid"]]);
  directory
    .querySelector('[href="#shopping"]')
    .addEventListener("click", () => {
      const controls = $("marketSettings");
      controls.open = true;
      requestAnimationFrame(() => controls.scrollIntoView({ block: "start" }));
    });
  settings.append(directory);

  const archive = $("legacy-archive");
  archive.hidden = true;
  archive.classList.remove("page");
  const redirectArchive = () => {
    if (location.hash === "#legacy-archive") location.replace("#personal");
  };
  redirectArchive();
  addEventListener("hashchange", redirectArchive);
})();
