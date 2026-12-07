(function (root) {
  "use strict";
  const VERSION = 1;
  const MAX_FILE = 65536;
  const LIFETIME = 24 * 60 * 60 * 1000;
  const CLOCK_SKEW = 5 * 60 * 1000;
  const hex = (bytes) =>
    Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const isHex = (value, length) =>
    typeof value === "string" &&
    value.length === length &&
    /^[a-f0-9]+$/.test(value);
  function bytes(value) {
    return Uint8Array.from(value.match(/../g), (part) => parseInt(part, 16));
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const strict = (object, keys) =>
    object &&
    typeof object === "object" &&
    !Array.isArray(object) &&
    Object.keys(object).length === keys.length &&
    keys.every((key) => Object.hasOwn(object, key));
  const text = (value, max) =>
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/[\u0000-\u001f]/u.test(value);
  const number = (value, max) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= max;
  const random = (length) =>
    hex(root.crypto.getRandomValues(new Uint8Array(length)));
  const shops = [
    "Перекрёсток",
    "Пятёрочка",
    "Дикси",
    "Магнит",
    "Самокат",
    "Яндекс Лавка",
  ];

  function checkRequest(request, now) {
    if (
      !strict(request, [
        "id",
        "created",
        "expires",
        "region",
        "budget",
        "items",
      ]) ||
      !isHex(request.id, 32) ||
      !Number.isSafeInteger(request.created) ||
      !Number.isSafeInteger(request.expires) ||
      request.created > now + CLOCK_SKEW ||
      request.expires - request.created !== LIFETIME ||
      request.expires <= now ||
      !text(request.region, 80) ||
      !number(request.budget, 1000000) ||
      !Array.isArray(request.items) ||
      request.items.length < 1 ||
      request.items.length > 100 ||
      !request.items.every(
        (item) =>
          strict(item, ["id", "name", "unit", "quantity"]) &&
          typeof item.id === "string" &&
          /^\d{1,8}$/.test(item.id) &&
          text(item.name, 120) &&
          text(item.unit, 30) &&
          number(item.quantity, 100000),
      ) ||
      new Set(request.items.map((item) => item.id)).size !==
        request.items.length
    )
      throw Error("Некорректный или просроченный запрос");
    return request;
  }

  function checkResult(result, now) {
    if (
      !strict(result, ["id", "created", "status", "offers"]) ||
      !isHex(result.id, 32) ||
      !Number.isSafeInteger(result.created) ||
      result.created > now + CLOCK_SKEW ||
      result.created < now - LIFETIME ||
      ![
        "no-approved-source",
        "no-matching-offers",
        "public-estimates",
      ].includes(result.status) ||
      !Array.isArray(result.offers) ||
      result.offers.length > 40 ||
      (result.status === "public-estimates") !==
        Boolean(result.offers.length) ||
      !result.offers.every(
        (row) =>
          strict(row, ["id", "shop", "pack", "price", "date"]) &&
          typeof row.id === "string" &&
          /^\d{1,8}$/.test(row.id) &&
          shops.includes(row.shop) &&
          number(row.pack, 100000) &&
          number(row.price, 1000000) &&
          typeof row.date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
          Number.isFinite(Date.parse(row.date)) &&
          Date.parse(row.date) <= now + CLOCK_SKEW,
      )
    )
      throw Error("Некорректный результат");
    return result;
  }

  function request(input, now = Date.now()) {
    return checkRequest(
      {
        id: random(16),
        created: now,
        expires: now + LIFETIME,
        region: input.region,
        budget: input.budget,
        items: input.items,
      },
      now,
    );
  }

  const check = (kind, message, now) =>
    kind === "request" ? checkRequest(message, now) : checkResult(message, now);

  async function keyFor(secret, kind, usage) {
    if (!isHex(secret, 64)) throw Error("Нужен 64-символьный ключ обмена");
    if (!["request", "result"].includes(kind))
      throw Error("Неизвестный тип обмена");
    const material = await root.crypto.subtle.importKey(
      "raw",
      bytes(secret),
      "HKDF",
      false,
      ["deriveKey"],
    );
    return root.crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: encoder.encode("SAVOR offline exchange v1"),
        info: encoder.encode(kind),
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      [usage],
    );
  }
  const header = (kind) => encoder.encode("SAVOR:" + VERSION + ":" + kind);

  async function seal(kind, message, secret, now = Date.now()) {
    const key = await keyFor(secret, kind, "encrypt");
    const nonce = random(12);
    const plain = encoder.encode(JSON.stringify(check(kind, message, now)));
    const payload = await root.crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: bytes(nonce),
        additionalData: header(kind),
      },
      key,
      plain,
    );
    const file = JSON.stringify({
      version: VERSION,
      kind,
      nonce,
      payload: hex(new Uint8Array(payload)),
    });
    if (file.length > MAX_FILE) throw Error("Файл обмена слишком большой");
    return file;
  }

  async function open(kind, file, secret, now = Date.now()) {
    if (typeof file !== "string" || file.length > MAX_FILE)
      throw Error("Файл обмена слишком большой");
    const envelope = JSON.parse(file);
    if (
      !strict(envelope, ["version", "kind", "nonce", "payload"]) ||
      envelope.version !== VERSION ||
      envelope.kind !== kind ||
      !isHex(envelope.nonce, 24) ||
      typeof envelope.payload !== "string" ||
      envelope.payload.length < 32 ||
      envelope.payload.length % 2 !== 0 ||
      !/^[a-f0-9]+$/.test(envelope.payload)
    ) {
      throw Error("Неподдерживаемый формат обмена");
    }
    const key = await keyFor(secret, kind, "decrypt");
    let plain;
    try {
      plain = await root.crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: bytes(envelope.nonce),
          additionalData: header(kind),
        },
        key,
        bytes(envelope.payload),
      );
    } catch {
      throw Error("Файл изменён или ключ не подходит");
    }
    return check(kind, JSON.parse(decoder.decode(plain)), now);
  }

  const api = { request, secret: () => random(32), seal, open, MAX_FILE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SavorLocalSync = api;
})(globalThis);
