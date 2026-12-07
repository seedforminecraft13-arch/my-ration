(function (root) {
  "use strict";

  const chains = {
    Перекрёсток:
      /^(?:(?:супермаркет|магазин) )?(?:перекресток|perekrestok|perekryostok)(?: (?:супермаркет|экспресс|express))?$/,
    Пятёрочка:
      /^(?:(?:супермаркет|магазин) )?(?:пятерочка|pyat[ey]rochka|p[yj]aterochka|5ka)$/,
    Дикси: /^(?:(?:супермаркет|магазин) )?(?:дикси|dixy|diksi)$/,
    Магнит:
      /^(?:(?:супермаркет|магазин) )?(?:магнит|magnit)(?: (?:у дома|семейный|экстра|гипермаркет|супермаркет|экспресс|express))?$/,
  };
  const networks = Object.keys(chains);
  const modes = {
    retail: "Розница",
    pickup: "Самовывоз",
    delivery: "Доставка",
  };
  const radii = [500, 1000, 2000, 3000, 5000];
  const home = { label: "Рассказовка, Москва", lat: 55.6326, lon: 37.3341 };
  const ttl = 24 * 60 * 60 * 1000;
  const normalize = (value) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^а-яa-z0-9]+/g, " ")
      .trim();

  const coordinates = (point) =>
    point &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lon) <= 180;

  function distance(a, b) {
    const rad = Math.PI / 180;
    const h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) *
        Math.cos(b.lat * rad) *
        Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
  }

  function chainFor(tags) {
    const fields = [
      "brand",
      "brand:ru",
      "name",
      "name:ru",
      "operator",
      "operator:ru",
    ];
    if (
      fields.some((key) =>
        /(?:косметик|cosmetic|аптека|pharmacy)/.test(normalize(tags[key])),
      )
    )
      return null;
    for (const key of fields) {
      const value = normalize(tags[key]).replace(
        /^(?:(?:ооо|ао|пао|зао|торговый дом) )+/,
        "",
      );
      if (key.startsWith("operator") && /^(?:тандер|tander)$/.test(value))
        return "Магнит";
      const match = networks.find((chain) => chains[chain].test(value));
      if (match) return match;
    }
    return null;
  }

  function query(center, radius) {
    if (!coordinates(center) || !radii.includes(radius))
      throw Error("Неверная зона поиска.");
    const area = `around:${radius},${center.lat.toFixed(5)},${center.lon.toFixed(5)}`;
    const shops = "supermarket|convenience|grocery|yes";
    // Overpass case folding for Cyrillic depends on the server locale.
    const brands =
      "[Пп][Ее][Рр][Ее][Кк][Рр][ЕеЁё][Сс][Тт][Оо][Кк]|[Пп][Яя][Тт][ЕеЁё][Рр][Оо][Чч][Кк][Аа]|[Дд][Ии][Кк][Сс][Ии]|[Мм][Аа][Гг][Нн][Ии][Тт]|perekrestok|perekryostok|pyat[ey]rochka|p[yj]aterochka|dixy|diksi|magnit|5ka|[Тт][Аа][Нн][Дд][Ее][Рр]|tander";
    return `[out:json][timeout:20];nwr(${area})["shop"~"^(${shops})$"][~"^(brand|name|operator)(:ru)?$"~"${brands}",i];out center;`;
  }

  function parse(payload, center, radius) {
    if (!Array.isArray(payload?.elements) || payload.remark)
      throw Error("Overpass вернул неполный ответ.");
    const stores = [];
    for (const item of payload.elements) {
      const tags = item.tags || {};
      const chain = chainFor(tags);
      const position = item.center || item;
      if (
        !chain ||
        !coordinates(position) ||
        distance(center, position) > radius ||
        !/^(node|way|relation)$/.test(item.type) ||
        !Number.isSafeInteger(item.id) ||
        item.id < 1
      )
        continue;
      const street = tags["addr:street"] || tags["addr:place"];
      const number = tags["addr:housenumber"];
      const address =
        tags["addr:full"] || [street, number].filter(Boolean).join(", ");
      stores.push({
        id: `osm:${item.type}/${item.id}`,
        chain,
        lat: position.lat,
        lon: position.lon,
        address: street || tags["addr:full"] ? address : "",
        hours: tags.opening_hours || "",
        modes: [
          "retail",
          ...(tags.pickup === "yes" || tags.click_and_collect === "yes"
            ? ["pickup"]
            : []),
          ...(tags.delivery === "yes" ? ["delivery"] : []),
        ],
      });
    }
    // A node and building may map the same shop. Keep distinct branches even on the same street.
    return stores
      .sort((a, b) => Number(!!b.hours) - Number(!!a.hours))
      .filter(
        (shop, i, all) =>
          !all
            .slice(0, i)
            .some(
              (other) =>
                other.id === shop.id ||
                (other.chain === shop.chain &&
                  shop.address &&
                  normalize(other.address) === normalize(shop.address) &&
                  distance(shop, other) < 20),
            ),
      );
  }

  function matchedPrices(point, offers, today) {
    if (!/^osm:(node|way|relation)\/\d+$/.test(point.id)) return [];
    return offers.filter(
      (row) =>
        row.origin === "catalog" &&
        row.available === true &&
        row.shop === point.chain &&
        row.storeId === point.id &&
        Object.hasOwn(modes, row.channel) &&
        !row.historical &&
        (!row.validUntil || row.validUntil >= today) &&
        Date.parse(row.date) <= Date.parse(today) &&
        Date.parse(row.date) >= Date.parse(today) - 7 * 86400000,
    );
  }

  async function getJson(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        ...options,
      });
      if (response.status === 429 || response.status === 509) {
        const error = Error(
          "Сервис ограничил число запросов. Повторите позже.",
        );
        const retry = response.headers.get("Retry-After");
        error.wait = Math.max(
          60000,
          Number(retry) * 1000 || Date.parse(retry) - Date.now() || 0,
        );
        throw error;
      }
      if (!response.ok)
        throw Error(`Сервис недоступен (HTTP ${response.status}).`);
      if (!response.headers.get("Content-Type")?.includes("json"))
        throw Error("Сервис вернул ответ в другом формате.");
      return await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw Error("Сервис не ответил вовремя.");
      if (error instanceof SyntaxError)
        throw Error("Сервис вернул повреждённый ответ.");
      if (error instanceof TypeError)
        throw Error("Нет связи с картографическим сервисом.");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function endpoint(service) {
    // Read runtime configuration outside the PWA shell cache so a public service can be changed or switched off.
    const services = await getJson("./map-services.json", {
      cache: "no-cache",
    });
    if (!services?.[service]) throw Error("Онлайн-поиск временно отключён.");
    const url = new URL(services[service]);
    if (url.protocol !== "https:" || url.username || url.password)
      throw Error("Недопустимый адрес картографического сервиса.");
    return url;
  }

  async function search(center, radius) {
    const data = query(center, radius);
    const url = await endpoint("overpass");
    url.searchParams.set("data", data);
    return parse(await getJson(url), center, radius);
  }

  async function geocode(place) {
    const params = new URLSearchParams({
      q: place,
      format: "jsonv2",
      limit: "5",
      countrycodes: "ru",
      "accept-language": "ru",
    });
    const url = await endpoint("geocoder");
    for (const [key, value] of params) url.searchParams.set(key, value);
    const data = await getJson(url);
    if (!Array.isArray(data)) throw Error("Сервис не вернул список адресов.");
    return data
      .map((item) => ({
        label: item.display_name,
        lat: Number(item.lat),
        lon: Number(item.lon),
      }))
      .filter((point) => coordinates(point) && point.label);
  }

  root.RationStoreLocator = {
    networks,
    modes,
    home,
    radii,
    ttl,
    distance,
    coordinates,
    normalize,
    chainFor,
    query,
    parse,
    search,
    geocode,
    matchedPrices,
  };
  if (typeof module !== "undefined") module.exports = root.RationStoreLocator;
})(globalThis);
