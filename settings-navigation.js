(() => {
  const { $, element } = RationUI;
  const settings = $("personal");
  const main = settings.closest("main");
  const grouped = element("nav", null, { className: "settings-directory" });
  grouped.setAttribute("aria-label", "Разделы настроек");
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
  settings.querySelector("h1").textContent = "Настройки";
  const archive = settings.querySelector('[href="#legacy-archive"]');
  archive.closest("section").remove();
  screen("settings-preferences", "Питание и предпочтения", $("personal9"));
  const about = $("savor-about");
  about.open = true;
  about.querySelector("summary").remove();
  screen("settings-about", "О приложении", about);
  const sources = $("marketSources");
  const shortcut = link("Синхронизация цен", "settings-sync");
  shortcut.className = "control-link";
  settings.closest("main").querySelector(".market-action-row").append(shortcut);
  const sync = screen("settings-sync", "Синхронизация", sources);
  sources.open = true;
  sources.querySelector("summary").remove();
  sync.insertBefore(
    element("p", "Подключённого компьютера пока нет.", { className: "muted" }),
    sources,
  );
  const marketSettings = link("Адрес и настройки закупок", "shopping");
  marketSettings.onclick = () => {
    const controls = $("marketSettings");
    controls.open = true;
    requestAnimationFrame(() => controls.scrollIntoView({ block: "start" }));
  };
  grouped.append(
    link("Профиль и резервные копии", "profile"),
    link("Бюджет, питание и предпочтения", "settings-preferences"),
    link("Кухонная техника", "kitchen"),
    marketSettings,
    link("Синхронизация", "settings-sync"),
    archive,
    link("О приложении", "settings-about"),
  );
  for (const anchor of grouped.children)
    anchor.setAttribute("aria-label", anchor.textContent);
  settings.append(grouped);
  $("legacy-archive").querySelector("a").setAttribute("href", "#personal");
})();
