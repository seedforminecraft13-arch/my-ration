(() => {
  const { $, element, button } = RationUI;
  const icons = {
    home: "house",
    menu: "calendar-days",
    shopping: "shopping-bag",
    stockpage: "refrigerator",
    diary: "chart-no-axes-combined",
    receipts: "scan-line",
    studio: "cooking-pot",
    waste: "salad",
    personal: "settings",
    recipes: "layout-grid",
    budget: "wallet-cards",
    profile: "circle-user-round",
    kitchen: "timer",
    smart: "sparkles",
  };
  function icon(name) {
    return element("img", null, {
      src: "./icons/" + name + ".svg",
      alt: "",
      className: "ui-icon",
      draggable: false,
    });
  }
  window.RationIcons = { icon };
  const nav = document.querySelector(".bottom");
  const marker = element("span", null, { className: "nav-marker" });
  marker.setAttribute("aria-hidden", "true");
  nav.prepend(marker);
  for (const anchor of nav.querySelectorAll("a")) {
    const label =
      anchor.querySelector("small")?.textContent || anchor.textContent;
    anchor.replaceChildren(
      icon(icons[anchor.hash.slice(1)] || "layout-grid"),
      element("small", label),
    );
  }
  const route = () => {
    const hash = location.hash || "#home";
    const active =
      nav.querySelector('[aria-current="page"]') ||
      nav.querySelector(
        hash === "#receipts"
          ? '[href="#diary"]'
          : hash === "#studio"
            ? '[href="#menu"]'
            : '[href="#home"]',
      );
    if (!active?.getBoundingClientRect().width) return;
    const rect = active.getBoundingClientRect(),
      box = nav.getBoundingClientRect();
    marker.style.setProperty("--marker-offset", rect.left - box.left + "px");
    marker.style.setProperty("--marker-width", rect.width + "px");
  };
  addEventListener("hashchange", () => requestAnimationFrame(route));
  if ("ResizeObserver" in window) new ResizeObserver(route).observe(nav);
  route();
  for (const anchor of $("home").querySelectorAll(".tiles a")) {
    const symbol = anchor.querySelector(".symbol");
    if (symbol)
      symbol.replaceChildren(
        icon(icons[anchor.hash.slice(1)] || "layout-grid"),
      );
  }
  for (const input of document.querySelectorAll('input[type="file"]')) {
    if (input.closest(".file-control")) continue;
    let label = input.closest("label");
    if (!label) {
      label = element(
        "label",
        input.getAttribute("aria-label") || "Выбрать файл",
      );
      input.before(label);
      label.append(input);
    }
    label.classList.add("file-control");
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  for (const buttonNode of document.querySelectorAll(
    ".carousel-controls button",
  )) {
    buttonNode.replaceChildren(
      icon(
        buttonNode.getAttribute("aria-label")?.startsWith("Предыдущ")
          ? "chevron-left"
          : "chevron-right",
      ),
    );
  }
  const scrolls = new Map();
  let active = location.hash || "#home";
  addEventListener("hashchange", () => {
    if (!scrolls.has(active)) scrolls.set(active, 0);
    active = location.hash || "#home";
    const saved = scrolls.get(active);
    if (saved != null && saved > 0)
      requestAnimationFrame(() => scrollTo(0, saved));
  });
  addEventListener("scroll", () => scrolls.set(active, scrollY), {
    passive: true,
  });
  if (!reduced.matches && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (items) => {
        for (const item of items)
          if (item.isIntersecting) {
            item.target.classList.add("experience-visible");
            observer.unobserve(item.target);
          }
      },
      { threshold: 0.12 },
    );
    for (const node of document.querySelectorAll(
      ".hero,.analytics-panel,.market-hero,.receipt-capture,.studio-hero",
    ))
      observer.observe(node);
  }
  const progress = $("homeReady");
  if (progress) progress.classList.add("experience-status");
})();
