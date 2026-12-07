(() => {
  const { element, button, $ } = RationUI;
  const service = navigator.serviceWorker;
  const SCHEMA = 8;
  const SESSION = "savor-update-pending";
  const UNKNOWN = "Версия уточняется после подготовки офлайн-ресурсов.";
  const status = element("p", null, { role: "status" });
  const installed = element("p", UNKNOWN);
  const published = element("p");
  const history = element("p");
  const checkButton = button("Проверить обновления", () => check(true));
  const about = element("details", null, { id: "savor-about" });
  about.append(
    element("summary", "О приложении"),
    element("img", null, {
      src: "assets/brand/savor-wordmark.svg",
      alt: "SAVOR",
      className: "about-brand",
    }),
    installed,
    published,
    history,
    status,
    checkButton,
  );
  $("personal").append(about);

  const toast = element("aside", null, {
    className: "update-notice savor-update",
    hidden: true,
  });
  toast.setAttribute("aria-label", "Обновления SAVOR");
  const heading = element("strong", "Доступна новая версия");
  const description = element("p");
  const action = button("Обновить", activate);
  function deferUpdate() {
    deferred = candidate?.build;
    toast.hidden = true;
    status.textContent = "Обновление отложено. Его можно открыть здесь.";
  }
  const later = button("Позже", deferUpdate);
  const dismiss = button("×", () => {
    if (buttons.hidden) toast.hidden = true;
    else deferUpdate();
  });
  dismiss.className = "savor-update-close";
  dismiss.setAttribute("aria-label", "Закрыть уведомление об обновлении");
  const buttons = element("div", null, { className: "segments" });
  buttons.append(action, later);
  toast.append(heading, dismiss, description, buttons);
  document.body.append(toast);
  const dirty = new WeakSet();
  for (const type of ["input", "change"])
    document.addEventListener(type, (event) => {
      if (event.target.matches?.("input:not([type=search]), select, textarea"))
        dirty.add(event.target);
    });

  let registration;
  let active;
  let candidate;
  let candidateWorker;
  let deferred;
  let checking;
  let lastCheck = 0;
  let activating = false;
  let initiatingController;

  function pending(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(SESSION);
      if (value === null) sessionStorage.removeItem(SESSION);
      else sessionStorage.setItem(SESSION, value);
    } catch {
      /* Updates are still available when session storage is denied. */
    }
  }

  function meta(value) {
    return value &&
      typeof value === "object" &&
      typeof value.version === "string" &&
      typeof value.build === "string" &&
      typeof value.changes === "string" &&
      typeof value.builtOn === "string" &&
      ["stable", "preview"].includes(value.channel) &&
      Number.isInteger(value.minDataSchema) &&
      Number.isInteger(value.dataSchema)
      ? value
      : null;
  }

  function workerVersion(worker) {
    if (!worker) return Promise.resolve(null);
    return new Promise((resolve) => {
      const pair = new MessageChannel();
      const close = (value) => {
        clearTimeout(timeout);
        pair.port1.close();
        resolve(value);
      };
      const timeout = setTimeout(() => close(null), 1900);
      pair.port1.onmessage = ({ data }) => close(meta(data));
      try {
        worker.postMessage("savor-version", [pair.port2]);
      } catch {
        close(null);
      }
    });
  }

  async function renderActive() {
    const current = await workerVersion(service.controller);
    if (!current) return;
    active = current;
    installed.textContent =
      "SAVOR " +
      current.version +
      " · сборка " +
      current.build +
      " · " +
      current.builtOn;
    history.textContent = current.changes;
    const target = pending();
    if (!target) return;
    pending(null);
    if (target !== current.build) {
      status.textContent =
        "После перезагрузки активна другая сборка. Проверьте обновления.";
      return;
    }
    status.textContent = "SAVOR обновлён до " + current.version + ".";
    heading.textContent = "SAVOR обновлён";
    description.textContent = current.changes;
    buttons.hidden = true;
    toast.hidden = false;
    setTimeout(() => {
      if (buttons.hidden) toast.hidden = true;
    }, 6500);
  }

  async function showWaiting(manual = false) {
    const worker = registration?.waiting;
    if (!worker || !service.controller || activating) return false;
    const info = await workerVersion(worker);
    if (!info || registration.waiting !== worker) return false;
    if (info.build === active?.build) return false;
    candidate = info;
    candidateWorker = worker;
    if (info.minDataSchema > SCHEMA || info.dataSchema < SCHEMA) {
      status.textContent = "Новая сборка несовместима с текущей схемой данных.";
      return false;
    }
    status.textContent =
      "Сборка " + info.build + " загружена и готова к установке.";
    if (info.build === deferred && !manual) return true;
    heading.textContent = "Доступна новая версия";
    description.textContent = "SAVOR " + info.version + " · " + info.changes;
    buttons.hidden = false;
    toast.hidden = false;
    return true;
  }

  async function check(manual = false) {
    if (!registration || activating) return;
    if (!navigator.onLine) {
      status.textContent =
        "Не удалось проверить обновления. Текущая версия доступна.";
      if (manual) await showWaiting(true);
      return;
    }
    if (checking) {
      if (manual) {
        await checking;
        return check(true);
      }
      return;
    }
    if (!manual && Date.now() - lastCheck < 15 * 60 * 1000) return;
    lastCheck = Date.now();
    status.textContent = "Проверка обновлений…";
    checking = (async () => {
      try {
        const response = await fetch("./version.json?published=1", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error();
        const latest = meta(await response.json());
        if (!latest) throw Error();
        published.textContent =
          latest.channel === "stable"
            ? "Опубликованная версия · " + latest.version
            : "Канал предварительной проверки";
        await registration.update();
        if (await showWaiting(manual)) return;
        status.textContent = registration.installing
          ? "Подготовка обновления…"
          : latest.build === active?.build
            ? "Установлена последняя сборка."
            : "Обновление пока не подготовлено. Проверьте ещё раз позже.";
      } catch {
        status.textContent =
          "Не удалось проверить обновления. Текущая версия доступна.";
        await showWaiting(manual);
      }
    })();
    try {
      await checking;
    } finally {
      checking = null;
    }
  }

  function hasUnfinishedWork() {
    if (document.querySelector("dialog[open], .receipt-capture.is-scanning"))
      return true;
    if (["#studio", "#receipts"].includes(location.hash)) return true;
    const page = document.getElementById(location.hash.slice(1) || "home");
    return Boolean(
      page &&
      [...page.querySelectorAll("input, textarea, select")].some((field) =>
        dirty.has(field),
      ),
    );
  }

  async function activate() {
    if (activating || registration?.waiting !== candidateWorker || !candidate)
      return;
    if (hasUnfinishedWork()) {
      description.textContent =
        "Завершите текущую работу или сохраните правки и вернитесь к обновлению.";
      return;
    }
    activating = true;
    action.disabled = later.disabled = dismiss.disabled = true;
    initiatingController = service.controller;
    description.textContent = "Установка подготовленной версии…";
    const version = await workerVersion(candidateWorker);
    if (
      version?.build !== candidate.build ||
      registration.waiting !== candidateWorker ||
      hasUnfinishedWork()
    ) {
      return failActivation();
    }
    pending(version.build);
    candidateWorker.postMessage("activate-update");
    setTimeout(() => {
      if (activating) failActivation();
    }, 12000);
  }

  function failActivation() {
    activating = false;
    initiatingController = null;
    pending(null);
    action.disabled = later.disabled = dismiss.disabled = false;
    description.textContent =
      "Не удалось обновить приложение. Проверьте обновления и повторите попытку.";
    status.textContent = description.textContent;
  }

  if (!service || !window.isSecureContext) {
    checkButton.disabled = true;
    status.textContent =
      "Обновления PWA доступны через защищённое подключение.";
    return;
  }
  service.addEventListener("controllerchange", () => {
    if (!activating || service.controller === initiatingController) {
      renderActive();
      return;
    }
    activating = false;
    description.textContent = "Проверка версии и локальных данных…";
    location.reload();
  });
  service
    .register("./sw.js")
    .then(async (reg) => {
      registration = reg;
      reg.addEventListener("updatefound", () => {
        const incoming = reg.installing;
        incoming?.addEventListener("statechange", () => {
          if (incoming.state === "installed") showWaiting();
          if (incoming.state === "redundant" && !reg.waiting)
            status.textContent =
              "Не удалось подготовить новую сборку. Текущая версия доступна.";
        });
      });
      await renderActive();
      await showWaiting();
      check();
    })
    .catch(() => {
      status.textContent = "Не удалось запустить обновления PWA.";
    });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) check();
  });
  addEventListener("online", () => {
    lastCheck = 0;
    check();
  });
})();
