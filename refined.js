(() => {
  const { element, button } = RationUI;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const photos = document.querySelectorAll(
    "#recipes .dish-photo:not(.recipe-gallery .dish-photo)",
  );
  const dialog = element("dialog", null, { className: "photo-dialog" });
  dialog.setAttribute("aria-label", "Фотография блюда");
  const title = element("h2");
  const enlarged = element("div", null, { className: "dish-photo" });
  const close = button("Закрыть", () => dialog.close());
  dialog.append(title, enlarged, close);
  document.body.append(dialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  for (const photo of photos) {
    const name = photo.closest("details").querySelector("summary").textContent;
    photo.setAttribute("role", "button");
    photo.setAttribute("aria-label", "Открыть фотографию: " + name);
    photo.tabIndex = 0;
    const show = () => {
      title.textContent = name;
      enlarged.style.backgroundPosition = photo.style.backgroundPosition;
      enlarged.classList.toggle(
        "category-photo",
        photo.classList.contains("category-photo"),
      );
      dialog.showModal();
    };
    photo.onclick = show;
    photo.onkeydown = (event) => {
      if ([" ", "Enter"].includes(event.key)) {
        event.preventDefault();
        show();
      }
    };
  }
  let observer;
  const appear = (node) => {
    node.classList.add("refined-appear");
    node.addEventListener(
      "animationend",
      () => node.classList.remove("refined-appear"),
      { once: true },
    );
  };
  const page = () => {
    observer?.disconnect();
    root.classList.toggle("refined-motion", !reduced.matches);
    if (reduced.matches) return;
    const active =
      document.getElementById(location.hash.slice(1)) ||
      document.getElementById("home");
    if (!active.classList.contains("page")) return;
    appear(active);
    if (!("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting, boundingClientRect } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          if (boundingClientRect.top > 70) appear(target);
        }
      },
      { threshold: 0.1 },
    );
    for (const section of active.querySelectorAll(
      ":scope > section, :scope > div > section",
    ))
      observer.observe(section);
  };
  addEventListener("hashchange", page);
  reduced.addEventListener?.("change", page);
  page();

  const amount = document.getElementById("homeSpent");
  new MutationObserver(() => {
    if (!reduced.matches && amount.getClientRects().length) {
      amount.getAnimations().forEach((animation) => animation.cancel());
      amount.animate(
        [
          { opacity: 0.55, transform: "translateY(4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
      );
    }
  }).observe(amount, { childList: true });
})();
