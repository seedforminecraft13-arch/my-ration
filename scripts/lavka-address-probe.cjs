const { webkit } = require("playwright");

// Public storefront test only. Do not send customer addresses or publish prices.
const STREET = "улица Анны Ахматовой";
const HOUSE = "9";
const QUERY = "молоко";
const clean = (text) =>
  text
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();

async function dismiss(page, name, timeout) {
  await page
    .getByRole("button", { name, exact: true })
    .click({ timeout })
    .catch(() => {});
}

async function probe(page) {
  const response = await page.goto("https://lavka.yandex.ru/", {
    waitUntil: "domcontentloaded",
    timeout: 33000,
  });
  const blocked =
    /пройдите проверку|не с ботом|вы не робот|captcha|access denied/i;
  if (!response?.ok() || blocked.test(await page.locator("body").innerText()))
    throw Error("The storefront is unavailable or requires verification.");

  await page
    .getByText("Укажите адрес доставки", { exact: true })
    .first()
    .click({ timeout: 7000 });
  const address = page.getByPlaceholder("Введите адрес...");
  await address.waitFor({ timeout: 8000 });
  await dismiss(page, "Allow essential cookies", 3000);
  await dismiss(page, "Хорошо", 4000);
  await address.fill("Москва, " + STREET + ", " + HOUSE);
  await page
    .getByTestId("suggest-item-address")
    .filter({
      hasText: /Анны Ахматовой, 9$/,
      visible: true,
    })
    .first()
    .click({ timeout: 12000 });
  await page
    .getByRole("button", { name: "Подтвердить адрес", exact: true })
    .click({ timeout: 8000 });
  await page
    .getByText(STREET, { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 8000 });
  await dismiss(page, "Хорошо", 3000);
  await dismiss(page, "Allow essential cookies", 3000);

  const search = page.getByPlaceholder("Найти в Лавке");
  await search.click({ timeout: 4000 });
  await search.pressSequentially(QUERY, { delay: 95 });
  await search.press("Enter");
  await page.waitForURL(
    (url) =>
      url.pathname === "/search" && url.searchParams.get("text") === QUERY,
    { timeout: 9000 },
  );
  const price = page.getByText(/\d+\s*₽/).filter({ visible: true });
  await page.waitForFunction(
    () =>
      /молоко[^\n]{0,100}\b\d+\s*(?:мл|л|г|кг)/i.test(
        document.body.innerText.replace(/\u00ad/g, ""),
      ),
    null,
    { timeout: 12000 },
  );
  await price.first().waitFor({ timeout: 12000 });
  const body = await page.locator("body").innerText();
  if (
    blocked.test(body) ||
    /Это демо-каталог/i.test(body) ||
    !/улица Анны Ахматовой\s*,\s*9(?:\s|$)/i.test(body)
  )
    throw Error("The search lacks confirmed address context.");

  const cards = await price.evaluateAll((nodes) =>
    nodes
      .slice(0, 60)
      .map((node) => {
        let current = node;
        for (
          let depth = 0;
          current && depth < 6;
          depth++, current = current.parentElement
        ) {
          const firstLine = current.innerText
            .split("\n")[0]
            .replace(/\u00ad/g, "");
          if (
            /молоко/i.test(firstLine) &&
            /\d+\s*(?:мл|л|г|кг)\s*$/i.test(firstLine)
          ) {
            const controls = [...current.querySelectorAll("button")].map(
              (el) => ({
                label: el.getAttribute("aria-label") || el.innerText,
                enabled: !el.disabled,
              }),
            );
            return { firstLine, text: current.innerText, controls };
          }
        }
        return null;
      })
      .filter(Boolean),
  );
  const observations = new Map();
  for (const { firstLine, text, controls } of cards) {
    const amounts = [...text.matchAll(/([\d.,]+)\s*₽/g)].map(
      (match) => match[1],
    );
    if (!amounts.length) continue;
    const pack = firstLine.match(/([\d.,]+)\s*(мл|л|г|кг)$/i);
    const name = clean(firstLine);
    const current = {
      name,
      pack: { quantity: Number(pack[1].replace(",", ".")), unit: pack[2] },
      displayedPrice: Number(amounts[0].replace(",", ".")),
      crossedOutPrice:
        /вместо обычной цены/i.test(text) && amounts[1]
          ? Number(amounts[1].replace(",", "."))
          : null,
      purchaseControl: controls.some(
        ({ label, enabled }) => enabled && /добавить|в корзину/i.test(label),
      ),
    };
    if (!observations.has(name) || current.purchaseControl)
      observations.set(name, current);
  }
  if (!observations.size)
    throw Error("No matching observations in the addressed search.");
  const delivery =
    clean(body).match(/\d+\s*[–-]\s*\d+ мин,\s*\d+\s*₽/)?.[0] ?? null;
  return {
    observedAt: new Date().toISOString(),
    publicTestAddress: STREET + ", " + HOUSE,
    query: QUERY,
    deliveryDisplay: delivery,
    observations: [...observations.values()].slice(0, 8),
  };
}

(async () => {
  const browser = await webkit.launch();
  try {
    console.log(
      JSON.stringify(
        await probe(await browser.newPage({ locale: "ru-RU" })),
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message.split("\n")[0]);
  process.exitCode = 1;
});
