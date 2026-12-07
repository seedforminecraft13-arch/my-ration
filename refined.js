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
  const tiles = document.querySelector(".tiles");
  tiles.setAttribute("aria-label", "Разделы приложения");
  tiles.tabIndex = 0;
  tiles.setAttribute("role", "region");
  const track = element("div", null, { className: "carousel-controls" });
  const back = button("‹", () =>
    tiles.scrollBy({
      left: -tiles.clientWidth * 0.8,
      behavior: reduced.matches ? "auto" : "smooth",
    }),
  );
  const next = button("›", () =>
    tiles.scrollBy({
      left: tiles.clientWidth * 0.8,
      behavior: reduced.matches ? "auto" : "smooth",
    }),
  );
  back.setAttribute("aria-label", "Предыдущие разделы");
  next.setAttribute("aria-label", "Следующие разделы");
  const carouselState = () => {
    back.disabled = tiles.scrollLeft < 2;
    next.disabled =
      tiles.scrollLeft + tiles.clientWidth >= tiles.scrollWidth - 2;
  };
  track.append(element("h2", "Разделы"), back, next);
  tiles.before(track);
  tiles.addEventListener("scroll", carouselState, { passive: true });
  if ("ResizeObserver" in window)
    new ResizeObserver(carouselState).observe(tiles);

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

  const hero = document.querySelector(".titanium-budget");
  let queued = false;
  addEventListener(
    "scroll",
    () => {
      if (
        queued ||
        reduced.matches ||
        (location.hash && location.hash !== "#home")
      )
        return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const frame = hero.getBoundingClientRect();
        if (frame.bottom >= 0 && frame.top < innerHeight) {
          hero.style.setProperty(
            "--budget-light-y",
            Math.min(20, Math.max(-20, -frame.top * 0.075)) + "px",
          );
        }
      });
    },
    { passive: true },
  );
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
