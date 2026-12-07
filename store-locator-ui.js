(() => {
  "use strict";

  const S = RationStoreLocator;
  const R = Ration;
  const { $, element, picker, button } = RationUI;
  const pane = $("stores91");
  const readSettings = () => R.features().physicalStores || {};
  const saveSettings = (change) => {
    const features = R.features();
    R.saveFeatures({
      ...features,
      physicalStores: { ...features.physicalStores, ...change },
    });
  };
  const initial = readSettings();
  let center = S.coordinates(initial.center) ? initial.center : S.home;
  let points = [];
  let active;
  let map;
  let layers;
  let basemap;
  let onlineTiles;
  let roads;
  let backgroundVersion = 0;
  let useOnline;
  let foundAt;
  let picking = false;
  let waitUntil = 0;
  const cooldown = new Map();
  const addressCacheKey = "ration-map-addresses";
  const addressCache = new Map(
    Object.entries(readCache("sessionStorage", addressCacheKey)),
  );
  const memory = new Map();
  let snapshot;

  function throttle(service, until) {
    const key = "ration-map-" + service;
    if (until) cooldown.set(service, until);
    try {
      if (until) localStorage.setItem(key, String(until));
      return Math.max(
        cooldown.get(service) || 0,
        Number(localStorage.getItem(key)) || 0,
      );
    } catch {
      return cooldown.get(service) || 0;
    }
  }
  const markers = new Map();
  const region = element("p", null, { className: "experience-kicker" });
  const status = element("p", "Выберите радиус и нажмите «Найти магазины».", {
    role: "status",
  });
  const placeStatus = element("p", null, { role: "status" });
  const mapStatus = element("p", null, { className: "muted", role: "status" });
  const list = element("div", null, { className: "locator-list" });
  const saved = element("div", null, { className: "locator-list" });
  const resultTime = element("p", null, { className: "muted" });
  const background = button("Онлайн-подложка OSM", () => {
    useOnline = !(useOnline ?? defaultOnline());
    updateBasemap();
  });
  const mapBox = element("div", null, { className: "locator-map" });
  mapBox.setAttribute("role", "region");
  mapBox.setAttribute("aria-label", "Карта магазинов");
  const radius = picker(
    S.radii.map((r) => [String(r), r < 1000 ? "500 м" : r / 1000 + " км"]),
    String(S.radii.includes(initial.radius) ? initial.radius : 2000),
    "Радиус поиска",
  );
  const value = () => Number(radius.value);
  const search = button("Найти магазины", find);
  const locate = button("Моё местоположение", locateUser);
  const home = button("Рассказовка", () => selectCenter(S.home));
  const place = element("input", null, {
    type: "search",
    required: true,
    minLength: 3,
    maxLength: 140,
    placeholder: "Например, район Внуково, Москва",
  });
  const placeForm = element("form", null, {
    className: "locator-controls locator-address",
  });
  const placeButton = element("button", "Найти адрес", { type: "submit" });
  const candidates = element("div", null, { className: "locator-candidates" });
  function label(title, field) {
    const node = element("label", title);
    node.append(field);
    return node;
  }
  placeForm.append(label("Район или адрес", place), placeButton);

  const manual = element("details");
  const manualForm = element("form", null, { className: "locator-controls" });
  const brand = picker(
    S.networks.map((chain) => [chain, chain]),
    S.networks[0],
    "Торговая сеть",
  );
  const address = element("input", null, { required: true, maxLength: 250 });
  const hours = element("input", null, {
    maxLength: 90,
    placeholder: "Например, 09:00–22:00",
  });
  const coord = (bound) =>
    element("input", null, {
      type: "number",
      inputMode: "decimal",
      required: true,
      min: -bound,
      max: bound,
      step: "any",
    });
  const lat = coord(90);
  const lon = coord(180);
  const pin = button("Указать на карте", () => {
    picking = true;
    manualStatus.textContent = "Коснитесь карты в месте магазина.";
    mapBox.scrollIntoView({ block: "nearest" });
  });
  const manualStatus = element("p", null, { role: "status" });
  manualForm.append(
    label("Сеть", brand),
    label("Адрес магазина", address),
    label("Часы работы · необязательно", hours),
    label("Широта", lat),
    label("Долгота", lon),
    pin,
    element("button", "Добавить и сохранить", { type: "submit" }),
  );
  manual.append(
    element("summary", "Добавить магазин вручную"),
    manualForm,
    manualStatus,
  );

  const panel = element("section", null, { className: "locator-panel" });
  const options = element("div", null, { className: "locator-controls" });
  options.append(label("Радиус", radius), search, locate, home);
  const attribution = element("p", null, { className: "muted" });
  const privacy = element("details", null, { className: "locator-privacy" });
  privacy.append(
    element("summary", "Как используется геопозиция"),
    element(
      "small",
      "Координаты передаются Overpass, текст адреса — сервису поиска адресов. Указывайте общедоступное место без личных данных. Онлайн-подложка загружается с серверов OSM. Геопозиция устройства не сохраняется.",
    ),
  );
  const savedHeading = element("h2", "Сохранённые магазины");
  const shortcuts = element("div", null, { className: "locator-actions" });
  const mapDialog = element("dialog", null, {
    className: "locator-map-dialog",
  });
  mapDialog.setAttribute("aria-label", "Полноэкранная карта магазинов");
  const mapAnchor = document.createComment("Место карты в списке");
  const closeMap = button("Закрыть карту", () => mapDialog.close());
  const openMap = button("Развернуть карту", () => {
    mapBox.before(mapAnchor);
    mapDialog.append(mapBox);
    mapDialog.showModal();
    requestAnimationFrame(() => map?.invalidateSize());
  });
  mapDialog.append(closeMap);
  document.body.append(mapDialog);
  mapDialog.addEventListener("close", () => {
    mapAnchor.replaceWith(mapBox);
    requestAnimationFrame(() => {
      map?.invalidateSize();
      if (location.hash === "#stores") openMap.focus();
    });
  });
  addEventListener("hashchange", () => {
    if (location.hash !== "#stores" && mapDialog.open) mapDialog.close();
  });
  shortcuts.append(
    openMap,
    background,
    button("Сохранённые", () =>
      savedHeading.scrollIntoView({ block: "start" }),
    ),
    button("Добавить точку", () => {
      manual.open = true;
      manual.scrollIntoView({ block: "start" });
    }),
  );
  panel.append(
    region,
    options,
    placeForm,
    candidates,
    placeStatus,
    status,
    privacy,
    mapBox,
    shortcuts,
    mapStatus,
    attribution,
    resultTime,
    list,
    manual,
    savedHeading,
    saved,
  );
  attribution.append(
    element("a", "© Участники OpenStreetMap", {
      href: "https://www.openstreetmap.org/copyright",
      target: "_blank",
      rel: "noopener",
    }),
    " · Расстояние по прямой. Часы и услуги из OSM могут меняться.",
  );
  pane.append(panel);

  function mapReady() {
    if (location.hash !== "#stores" || map || !window.L) return;
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    map = L.map(mapBox, {
      center: [center.lat, center.lon],
      zoom: 14,
      scrollWheelZoom: false,
      maxZoom: 19,
      minZoom: 3,
      zoomAnimation: motion,
      fadeAnimation: motion,
    });
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution(
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
    );
    basemap = L.layerGroup().addTo(map);
    onlineTiles = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        keepBuffer: 1,
      },
    )
      .on("loading", () => {
        mapStatus.textContent = "";
      })
      .on("tileerror", () => {
        mapStatus.textContent =
          "Онлайн-подложка недоступна. Точки и список остаются доступны.";
      });
    layers = L.layerGroup().addTo(map);
    map.on("click", ({ latlng }) => {
      if (!picking) return;
      lat.value = latlng.lat.toFixed(6);
      lon.value = latlng.lng.toFixed(6);
      picking = false;
      manualStatus.textContent = "Координаты перенесены в форму.";
      address.focus({ preventScroll: true });
      manual.scrollIntoView({ block: "nearest" });
    });
    draw(true);
    updateBasemap();
  }

  const nearHome = () => S.distance(center, S.home) < 5000;
  function defaultOnline() {
    return !nearHome() && center.persist !== false;
  }
  async function updateBasemap() {
    if (!map || location.hash !== "#stores") return;
    const version = ++backgroundVersion;
    const online = useOnline ?? defaultOnline();
    mapStatus.textContent = "";
    basemap.clearLayers();
    onlineTiles.remove();
    background.textContent = online
      ? "Скрыть онлайн-подложку"
      : "Онлайн-подложка OSM";
    background.setAttribute("aria-pressed", String(online));
    if (online) {
      onlineTiles.addTo(map);
      return;
    }
    if (!nearHome()) {
      mapStatus.textContent = "Чтобы увидеть улицы, включите онлайн-подложку.";
      return;
    }
    roads ||= fetch("./stores-rasskazovka-roads.json")
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
    const geometry = await roads;
    if (version !== backgroundVersion || location.hash !== "#stores") return;
    if (!geometry) {
      mapStatus.textContent =
        "Снимок улиц недоступен. Можно включить онлайн-подложку.";
      return;
    }
    const styles = {
      water: ["#344955", 2],
      minor: ["#30343a", 1],
      streets: ["#454b53", 1.5],
      rail: ["#596267", 1],
      main: ["#6e7885", 2.3],
    };
    for (const [type, [color, weight]] of Object.entries(styles)) {
      const lines = geometry[type].map((line) =>
        line.map(([lon, lat]) => [lat, lon]),
      );
      L.polyline(lines, {
        color,
        weight,
        interactive: false,
        pane: "tilePane",
      }).addTo(basemap);
    }
    mapStatus.textContent =
      "Офлайн-подложка · улицы Рассказовки и окрестностей.";
  }

  function showPoint(point) {
    active = point.id;
    draw();
    map?.setView([point.lat, point.lon], Math.max(map.getZoom(), 15), {
      animate: false,
    });
    markers.get(point.id)?.openTooltip();
  }

  function displayHours(hours) {
    const days = {
      Mo: "пн",
      Tu: "вт",
      We: "ср",
      Th: "чт",
      Fr: "пт",
      Sa: "сб",
      Su: "вс",
    };
    return hours.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (code) => days[code]);
  }

  function card(point, selections, parent) {
    const selected = selections.some(({ id }) => id === point.id);
    const offers = S.matchedPrices(point, RationUI.marketRows(), R.date());
    const modes = new Set([
      ...point.modes,
      ...offers.map(({ channel }) => channel),
    ]);
    const distance = Math.round(S.distance(center, point));
    const distanceLabel =
      distance < 1000
        ? distance + " м"
        : (distance / 1000).toLocaleString("ru-RU", {
            maximumFractionDigits: 1,
          }) + " км";
    const item = element("article", null, { className: "locator-card" });
    item.dataset.active = String(point.id === active);
    const description = element("div");
    description.append(
      element("h3", point.chain),
      element("p", point.address || "Адрес в OpenStreetMap не указан"),
      element(
        "p",
        [
          distanceLabel,
          point.hours ? displayHours(point.hours) : "Часы не указаны",
        ].join(" · "),
      ),
      element(
        "p",
        [...modes].map((mode) => S.modes[mode]).join(" · ") +
          (point.id.startsWith("manual:") ? " · добавлено вручную" : ""),
      ),
      element(
        "p",
        offers.length
          ? "Актуальные цены: " +
              Object.keys(S.modes)
                .filter((mode) => offers.some((row) => row.channel === mode))
                .map((mode) => S.modes[mode].toLowerCase())
                .join(", ")
          : "Актуальные цены для точки не подтверждены",
        { className: "muted" },
      ),
    );
    const controls = element("div", null, { className: "locator-actions" });
    const toggle = button(
      selected ? "Убрать из выбранных" : "Выбрать магазин",
      () => {
        const current = readSettings().selected || [];
        saveSettings({
          selected: selected
            ? current.filter(({ id }) => id !== point.id)
            : [...current, point],
        });
        draw();
        // Keep focus on the same action after its label and containing list change.
        const cards = [
          ...parent.querySelectorAll(".locator-card"),
          ...list.querySelectorAll(".locator-card"),
        ];
        (
          cards
            .find((row) => row.dataset.id === point.id)
            ?.querySelector("button") || search
        ).focus({ preventScroll: true });
      },
    );
    toggle.setAttribute("aria-pressed", String(selected));
    controls.append(
      toggle,
      button("На карте", () => {
        showPoint(point);
        mapBox.scrollIntoView({ block: "center" });
        mapBox.focus({ preventScroll: true });
      }),
    );
    if (point.id.startsWith("osm:"))
      controls.append(
        element("a", "OSM", {
          href: "https://www.openstreetmap.org/" + point.id.slice(4),
          target: "_blank",
          rel: "noopener noreferrer",
        }),
      );
    item.dataset.id = point.id;
    item.append(
      RationRetail.badge(point.chain, selected ? "selected" : "idle"),
      description,
      controls,
    );
    return item;
  }

  const planSheet = element("dialog", null, { className: "market-map-sheet" });
  pane.append(planSheet);

  function showOrder(order) {
    const list = element("ul");
    for (const item of order.items || []) list.append(element("li", item));
    planSheet.replaceChildren(
      element("h2", order.point.shop),
      element("p", order.point.address),
      list,
      button("Закрыть", () => planSheet.close()),
    );
    if (!planSheet.open) planSheet.showModal();
  }

  const walking = element("a", "Пешеходный маршрут по магазинам", {
    className: "control-link",
    target: "_blank",
    rel: "noopener noreferrer",
    hidden: true,
  });
  mapBox.after(walking);

  function updateWalking(orders) {
    const points = [
      ...new Set(
        orders
          .filter(({ point }) => S.coordinates(point))
          .map(({ point }) => point.lat + "," + point.lon),
      ),
    ];
    walking.hidden = points.length < 2 || points.length > 5;
    if (walking.hidden) return;
    const origin = points.shift();
    const destination = points.pop();
    const params = new URLSearchParams({
      api: "1",
      origin,
      destination,
      travelmode: "walking",
    });
    if (points.length) params.set("waypoints", points.join("|"));
    walking.href = "https://www.google.com/maps/dir/?" + params;
  }

  function draw(fit = false) {
    const selected = readSettings().selected || [];
    const sorted = [...points].sort(
      (a, b) => S.distance(center, a) - S.distance(center, b),
    );
    region.textContent = center.label;
    resultTime.textContent = foundAt
      ? `OpenStreetMap · ${sorted.length} · данные от ${new Date(foundAt).toLocaleString("ru-RU")}`
      : "";
    list.replaceChildren(...sorted.map((point) => card(point, selected, list)));
    saved.replaceChildren(
      ...selected.map((point) => card(point, selected, saved)),
    );
    if (!selected.length)
      saved.append(
        element(
          "p",
          "Здесь появятся выбранные и добавленные вручную магазины.",
        ),
      );
    if (!map || location.hash !== "#stores") return;
    layers.clearLayers();
    markers.clear();
    const around = L.circle([center.lat, center.lon], {
      radius: value(),
      color: "#b9cbda",
      fillOpacity: 0.06,
      interactive: false,
    }).addTo(layers);
    L.circleMarker([center.lat, center.lon], {
      radius: 5,
      color: "#fff",
      fillColor: "#4b8cb3",
      fillOpacity: 1,
      interactive: false,
    }).addTo(layers);
    const orders = window.rationShoppingPlan || [];
    const recommended = new Map(
      orders
        .filter(({ point }) =>
          /^osm:(node|way|relation)\/\d+$/.test(point.storeId),
        )
        .map((order) => [order.point.storeId, order]),
    );
    updateWalking(orders);
    const byId = new Map(
      [...selected, ...sorted].map((point) => [point.id, point]),
    );
    for (const point of byId.values()) {
      if (S.distance(center, point) > value() && point.id !== active) continue;
      const order = recommended.get(point.id);
      const mark = RationRetail.badge(point.chain, order ? "selected" : "idle");
      const marker = L.marker([point.lat, point.lon], {
        title: point.chain,
        zIndexOffset: order ? 500 : 0,
        icon: L.divIcon({
          html: mark,
          iconSize: [27, 27],
          className:
            "locator-brand-marker" + (order ? " recommended-marker" : ""),
        }),
      }).addTo(layers);
      marker.bindTooltip(
        element(
          "span",
          point.chain + (point.address ? " · " + point.address : ""),
        ),
      );
      marker.on("click", () => {
        if (picking) {
          map.fire("click", { latlng: marker.getLatLng() });
          return;
        }
        if (order) {
          showOrder(order);
          return;
        }
        showPoint(point);
        [...document.querySelectorAll(".locator-card")]
          .find((item) => item.dataset.id === point.id)
          ?.scrollIntoView({ block: "nearest" });
      });
      markers.set(point.id, marker);
    }
    if (fit) {
      map.invalidateSize();
      map.fitBounds(around.getBounds(), { padding: [12, 12], animate: false });
    }
  }

  const cacheKey = () =>
    [center.lat.toFixed(5), center.lon.toFixed(5), value()].join(",");
  function readCache(storage = "localStorage", key = "ration-osm-search") {
    try {
      const entries = JSON.parse(window[storage].getItem(key) || "{}");
      return entries && typeof entries === "object" ? entries : {};
    } catch {
      return {};
    }
  }
  function cached() {
    return memory.get(cacheKey()) || readCache()[cacheKey()];
  }
  function show(record, message) {
    points = record?.points || [];
    foundAt = record?.time;
    status.textContent = message;
    draw(true);
  }
  function historicSnapshot() {
    if (
      location.hash !== "#stores" ||
      center.lat !== S.home.lat ||
      center.lon !== S.home.lon
    )
      return Promise.resolve(null);
    snapshot ||= fetch("./stores-rasskazovka.json")
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
    const origin = center;
    const searchRadius = value();
    return snapshot.then(
      (data) =>
        data && {
          time: Date.parse(data.date),
          points: data.points.filter(
            (point) => S.distance(origin, point) <= searchRadius,
          ),
        },
    );
  }
  async function restore() {
    const key = cacheKey();
    const record = cached();
    if (record) {
      show(record, "Результат из кеша. Через 24 часа можно обновить поиск.");
      return;
    }
    show(null, "Выберите радиус и нажмите «Найти магазины».");
    const fallback = await historicSnapshot();
    if (fallback && key === cacheKey() && !search.disabled && !cached())
      show(
        fallback,
        "Офлайн-снимок Рассказовки. Нажмите «Найти магазины», чтобы запросить свежие данные.",
      );
  }
  function publishArea() {
    window.rationShoppingArea = { center, radius: value() };
    dispatchEvent(new Event("ration-shopping-area"));
  }
  function selectCenter(next, persist = true) {
    center = next;
    active = undefined;
    if (persist) saveSettings({ center });
    publishArea();
    useOnline = undefined;
    restore();
    updateBasemap();
  }

  async function find() {
    const key = cacheKey();
    const origin = center;
    const record = cached();
    if (record && Date.now() - record.time < S.ttl) {
      show(
        record,
        record.points.length
          ? "Показаны данные из кеша за последние 24 часа."
          : "В сохранённом результате OSM нет магазинов в этом радиусе.",
      );
      return;
    }
    if (Date.now() < Math.max(waitUntil, throttle("overpass"))) {
      status.textContent = "Поиск временно ограничен. Повторите чуть позже.";
      return;
    }
    waitUntil = Date.now() + 12000;
    throttle("overpass", waitUntil);
    search.disabled = true;
    status.textContent = "Ищем магазины в OpenStreetMap…";
    try {
      const found = await S.search(origin, value());
      const result = { time: Date.now(), points: found };
      if (memory.size >= 10) memory.delete(memory.keys().next().value);
      memory.set(key, result);
      if (origin.persist !== false) {
        const previous = readCache();
        delete previous[key];
        try {
          localStorage.setItem(
            "ration-osm-search",
            JSON.stringify(
              Object.fromEntries([
                ...Object.entries(previous).slice(-9),
                [key, result],
              ]),
            ),
          );
        } catch {
          /* The in-memory result remains available. */
        }
      }
      if (key === cacheKey())
        show(
          result,
          found.length
            ? "Поиск завершён."
            : "В OpenStreetMap нет подходящих магазинов в этом радиусе.",
        );
    } catch (error) {
      waitUntil = Math.max(waitUntil, Date.now() + (error.wait || 0));
      throttle("overpass", waitUntil);
      const fallback = record || (await historicSnapshot());
      if (key === cacheKey())
        show(
          fallback,
          error.message +
            (fallback
              ? " Показан предыдущий снимок."
              : " Можно открыть сохранённые точки или добавить магазин вручную."),
        );
    } finally {
      search.disabled = false;
    }
  }

  async function locateUser() {
    if (!navigator.geolocation) {
      placeStatus.textContent =
        "Геолокация недоступна. Выберите район или адрес.";
      return;
    }
    locate.disabled = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        selectCenter(
          {
            label: "Моё местоположение",
            lat: coords.latitude,
            lon: coords.longitude,
            persist: false,
          },
          false,
        );
        placeStatus.textContent =
          "Местоположение получено. Нажмите «Найти магазины».";
        locate.disabled = false;
      },
      (error) => {
        placeStatus.textContent =
          (error.code === 1
            ? "Доступ к геолокации закрыт. "
            : "Не удалось определить местоположение. ") +
          "Выберите район или адрес.";
        locate.disabled = false;
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  placeForm.onsubmit = async (event) => {
    event.preventDefault();
    const input = place.value.trim();
    if (input.length < 3 || placeButton.disabled) return;
    const key = S.normalize(input);
    let matches = addressCache.get(key);
    if (!matches && Date.now() < throttle("nominatim")) {
      placeStatus.textContent =
        "Подождите немного перед следующим поиском адреса.";
      return;
    }
    placeButton.disabled = true;
    candidates.replaceChildren();
    placeStatus.textContent = "Ищем адрес…";
    try {
      if (!matches) {
        throttle("nominatim", Date.now() + 5000);
        matches = await S.geocode(input);
        if (addressCache.size >= 20)
          addressCache.delete(addressCache.keys().next().value);
        addressCache.set(key, matches);
        try {
          sessionStorage.setItem(
            addressCacheKey,
            JSON.stringify(Object.fromEntries(addressCache)),
          );
        } catch {
          /* Continue with the in-memory address cache. */
        }
      }
      candidates.replaceChildren(
        ...matches.map((point) =>
          button(point.label, () => {
            selectCenter(point);
            candidates.replaceChildren();
            placeStatus.textContent = "Адрес выбран. Нажмите «Найти магазины».";
          }),
        ),
      );
      placeStatus.textContent = matches.length
        ? "Выберите результат."
        : "Адрес не найден. Уточните город и улицу.";
    } catch (error) {
      if (error.wait) throttle("nominatim", Date.now() + error.wait);
      placeStatus.textContent =
        error.message + " Можно вернуться к Рассказовке.";
    } finally {
      placeButton.disabled = false;
    }
  };

  manualForm.onsubmit = (event) => {
    event.preventDefault();
    const point = {
      id: "manual:" + crypto.randomUUID(),
      chain: brand.value,
      address: address.value.trim(),
      hours: hours.value.trim(),
      lat: lat.valueAsNumber,
      lon: lon.valueAsNumber,
      modes: ["retail"],
    };
    if (!point.address || !S.coordinates(point)) {
      manualStatus.textContent = "Введите адрес и корректные координаты.";
      return;
    }
    const selected = readSettings().selected || [];
    if (
      selected.some(
        (other) =>
          other.chain === point.chain &&
          S.distance(point, other) < 20 &&
          S.normalize(other.address) === S.normalize(point.address),
      )
    ) {
      manualStatus.textContent = "Эта точка уже сохранена.";
      return;
    }
    saveSettings({ selected: [...selected, point] });
    manualForm.reset();
    brand.value = S.networks[0];
    manualStatus.textContent = "Магазин сохранён на устройстве.";
    picking = false;
    draw();
  };

  radius.onchange = () => {
    saveSettings({ radius: value() });
    publishArea();
    active = undefined;
    restore();
  };
  addEventListener("hashchange", () => {
    if (location.hash !== "#stores") {
      backgroundVersion++;
      onlineTiles?.remove();
      return;
    }
    mapReady();
    updateBasemap();
    requestAnimationFrame(() => {
      map?.invalidateSize();
      draw(true);
    });
    if (!foundAt) restore();
  });
  addEventListener("ration-catalog", () => draw());
  addEventListener("ration-shopping-plan", () => {
    if (location.hash === "#stores") draw();
  });

  function searchCustomArea() {
    if (
      location.hash === "#shopping" &&
      (center.lat !== S.home.lat || center.lon !== S.home.lon) &&
      !search.disabled &&
      Date.now() >= Math.max(waitUntil, throttle("overpass"))
    )
      find();
  }
  addEventListener("hashchange", searchCustomArea);
  searchCustomArea();
  publishArea();
  mapReady();
  restore();
})();
