"use strict";

const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const { createInterface } = require("node:readline/promises");
const { review, readObservation } = require("./lavka-review.cjs");

const storefront = "https://lavka.yandex.ru/";
const allowed = new Set(["lavka.yandex.ru", "passport.yandex.ru", "id.yandex.ru"]);
const challenge = /captcha|access denied|проверьте, что вы не робот|подтвердите, что вы не робот|не с ботом|демо-каталог/i;

// Set only through a separately reviewed change backed by explicit permission.
// An ordinary login or access to the page is insufficient.
const reviewedGrant = null;

function isAllowed(url) {
  try {
    const target = new URL(url);
    return target.protocol === "https:" && !target.port && !target.username &&
      !target.password && allowed.has(target.hostname);
  } catch {
    return false;
  }
}

function normalizeCard(card) {
  if (typeof card?.title !== "string" || typeof card.price !== "string") return null;
  const title = card.title.replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
  const pack = title.match(/(\d+(?:[.,]\d+)?)\s*(кг|г|мл|л|шт\.?)$/i);
  if (!pack || title.length > 180) return null;
  const price = card.price.replace(/[\u00a0\u202f ]/g, "");
  const amount = /^(\d{1,6})(?:[.,](\d{1,2}))?₽$/.exec(price);
  if (!amount || !Number.isFinite(Number(pack[1].replace(",", ".")))) return null;
  const priceKopecks = Number(amount[1]) * 100 + Number((amount[2] || "").padEnd(2, "0"));
  if (priceKopecks <= 0) return null;
  const count = Number(pack[1].replace(",", "."));
  if (count <= 0) return null;
  const unit = pack[2].toLowerCase().replace(".", "");
  const measure = { г: ["g", 1], кг: ["g", 1000], мл: ["ml", 1], л: ["ml", 1000], шт: ["piece", 1] }[unit];
  const packSize = count * measure[1];
  if (!Number.isSafeInteger(packSize) || packSize > 100000) return null;
  return {
    name: title,
    unit: measure[0],
    pack: packSize,
    priceKopecks,
    available: card.unavailable ? false : card.purchase ? true : null,
    discount: card.otherPrices ? "requires-verification" : "not-observed",
  };
}

async function collect(page, terms) {
  if (await page.getByText(challenge).first().isVisible())
    throw Error("Чтение остановлено: витрина ограничена или показывает демо-данные.");
  const previews = await page.getByText(/^\s*[\d\s.,]+\s*₽\s*$/).evaluateAll(
    (nodes, queries) => {
      const shown = (el) => !!el.getClientRects().length && getComputedStyle(el).visibility === "visible";
      const prices = /^\s*[\d\s.,]+\s*₽\s*$/;
      return nodes.slice(0, 100).flatMap((node) => {
        if (!shown(node) || node.closest("s,del") || getComputedStyle(node).textDecorationLine.includes("line-through"))
          return [];
        for (let card = node.parentElement, depth = 1; card && depth <= 6; card = card.parentElement, depth++) {
          const lines = card.innerText.split("\n").map((line) => line.trim()).filter(Boolean);
          const title = lines[0]?.replace(/\u00ad/g, "") || "";
          const matches = (line) => queries.some((term) => line.toLowerCase().includes(term)) && /\d\s*(кг|г|мл|л|шт\.?)$/i.test(line);
          if (!matches(title)) continue;
          if (lines.slice(1).some(matches) || lines.length > 14) return [];
          const activePrices = Array.from(card.querySelectorAll("*")).filter(
            (el) => el.children.length === 0 && prices.test(el.innerText || "") && shown(el) &&
              !el.closest("s,del") && !getComputedStyle(el).textDecorationLine.includes("line-through"),
          );
          if (activePrices.length !== 1 || activePrices[0] !== node) return [];
          const purchase = Array.from(card.querySelectorAll("button")).some((button) =>
            shown(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true" &&
            /добавить|в корзину/i.test(button.getAttribute("aria-label") || button.innerText),
          );
          return [{
            title, price: node.innerText, purchase,
            unavailable: lines.some((line) => /^нет в наличии$|^недоступно$/i.test(line)),
            otherPrices: lines.filter((line) => prices.test(line)).length > 1,
          }];
        }
        return [];
      });
    }, terms,
  );
  const unique = new Map();
  for (const card of previews.map(normalizeCard).filter(Boolean)) {
    if (!unique.has(card.name)) unique.set(card.name, card);
  }
  return [...unique.values()].slice(0, 5);
}

// Associate manually verified quantities/fees with the exact displayed cards,
// then use the same arithmetic as the controlled manual experiment.
function compare(control, observation, now = Date.now()) {
  const { offers } = observation || {};
  const capturedAt = Date.parse(observation?.observedAt);
  if (observation?.schema !== 1 || observation.channel !== "delivery" ||
      observation.address !== "owner-attested" || observation.status !== "observed-not-checkout-verified" ||
      !Number.isFinite(capturedAt) || capturedAt < now - 2 * 60 * 60 * 1000 ||
      capturedAt > now + 60000 || Math.abs(capturedAt - Date.parse(control?.observedAt)) > 30 * 60 * 1000)
    throw Error("Нужны свежие наблюдения доставки за тот же сеанс.");
  const result = review(control, now, { pilot: true });
  if (!Array.isArray(offers) || control.rows.length !== offers.length)
    throw Error("Нужна контрольная выборка для тех же 3–5 карточек в том же порядке.");
  const matches = offers.every((offer, index) => {
    const row = control.rows[index];
    return offer?.available === true && row.available === true && row.unit === offer.unit &&
      row.pack === offer.pack && row.priceKopecks === offer.priceKopecks &&
      (offer.discount === "not-observed" ||
        (offer.discount === "requires-verification" && row.kind !== "regular" && row.discountVerified));
  });
  return {
    ...result,
    matchesStorefront: matches,
    matchesDisplayedTotal: matches && result.matchesDisplayedTotal,
    totalKopecks: matches ? result.totalKopecks : null,
  };
}

async function launch(terms) {
  if (!reviewedGrant) throw Error("Live-доступ закрыт: нет подтверждённого разрешения поставщика.");
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA || !process.stdin.isTTY)
    throw Error("Нужен локальный запуск владельцем в обычной учётной записи Windows.");
  const root = path.join(process.env.LOCALAPPDATA, "SAVOR-Market", "browser-profile");
  await mkdir(root, { recursive: true });
  const { chromium } = require("playwright");
  const browser = await chromium.launchPersistentContext(root, {
    headless: false, chromiumSandbox: true, serviceWorkers: "block", acceptDownloads: false,
  });
  try {
    await browser.route("**/*", (route) =>
      isAllowed(route.request().url()) ? route.continue() : route.abort(),
    );
    await browser.routeWebSocket("**/*", (socket) => socket.close());
    const page = browser.pages()[0] || (await browser.newPage());
    const response = await page.goto(storefront, { waitUntil: "domcontentloaded", timeout: 20000 });
    if (!response?.ok() || await page.getByText(challenge).first().isVisible())
      throw Error("Витрина недоступна или требует проверку. Эксперимент остановлен.");
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    try {
      const answer = await terminal.question("В браузере проверьте адрес и откройте результаты поиска. Затем введите ДА для чтения видимых карточек: ");
      if (answer.trim() !== "ДА") return;
      const current = new URL(page.url());
      if (current.origin !== new URL(storefront).origin || current.pathname !== "/search")
        throw Error("Откройте страницу результатов Лавки в первоначальной вкладке.");
      const offers = await collect(page, terms);
      console.log(JSON.stringify({
        schema: 1, channel: "delivery", address: "owner-attested", observedAt: new Date().toISOString(),
        status: offers.length >= 3 ? "observed-not-checkout-verified" : "insufficient-observations",
        offers,
      }, null, 2));
    } finally { terminal.close(); }
  } finally { await browser.close(); }
}

module.exports = { collect, normalizeCard, isAllowed, compare };
if (require.main === module) {
  const terms = process.argv.slice(2).map((term) => term.trim().toLowerCase());
  if (terms.length === 1 && terms[0] === "--compare") {
    readObservation(process.stdin).then(({ control, observation }) =>
      console.log(JSON.stringify(compare(control, observation), null, 2)),
    ).catch(() => {
      console.error("Сверка остановлена. Проверьте формат контрольных данных, количество позиций и время наблюдения.");
      process.exitCode = 1;
    });
  } else if (!terms.length || terms.length > 5 || terms.some((term) => !/^[а-яёa-z0-9 -]{2,40}$/iu.test(term))) {
    console.error("Укажите 1–5 поисковых слов.");
    process.exitCode = 1;
  } else launch(terms).catch((error) => {
    // Playwright failures may contain a private URL. Print only our explicit diagnostics.
    console.error(/^(Live-доступ|Нужен локальный|Витрина недоступна|Откройте страницу|Чтение остановлено)/.test(error.message)
      ? error.message : "Локальный эксперимент остановлен. Проверьте раздел диагностики.");
    process.exitCode = 1;
  });
}
