const { chromium } = require("playwright");

const sites = {
  perekrestok: "https://www.perekrestok.ru/catalog",
  pyaterochka: "https://5ka.ru/catalog/",
  dixy: "https://dixy.ru/",
  magnit: "https://magnit.ru/",
  samokat: "https://samokat.ru/",
  lavka: "https://lavka.yandex.ru/",
};

async function inspect(browser, shop, url) {
  const page = await browser.newPage({
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
  });
  try {
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 20000,
    });
    const status = response?.status();
    const isRestricted = (body) =>
      status === 403 ||
      status === 429 ||
      /captcha|капча|подтвердите, что вы не робот|пройдите проверку|не с ботом|access denied|доступ ограничен|smartcaptcha/i.test(
        body,
      );
    const readBody = () => page.locator("body").innerText({ timeout: 5000 });
    let body = await readBody();
    let restricted = isRestricted(body);
    const addressLabels =
      /укажите адрес|указать адрес|выберите адрес|выбрать адрес|выберите магазин или адрес|адрес доставки/i;
    const addressControl = page
      .getByText(addressLabels)
      .filter({ visible: true })
      .first();
    if (!restricted) {
      await addressControl.waitFor({ timeout: 8000 }).catch(() => {});
      body = await readBody();
      restricted = isRestricted(body);
    }
    const result = {
      shop,
      status,
      restricted,
      title: (await page.title()).slice(0, 100),
      pageHost: new URL(page.url()).hostname,
      addressUI: !restricted && (await addressControl.isVisible()),
      searchUI: !restricted && (await page.getByRole("searchbox").count()) > 0,
    };
    if (!restricted) {
      result.pageMessage = body.trim().replace(/\s+/g, " ").slice(0, 200);
      result.inputs = await page
        .locator("input:visible")
        .evaluateAll((fields) =>
          fields
            .map(
              (field) =>
                field.placeholder ||
                field.getAttribute("aria-label") ||
                field.type,
            )
            .slice(0, 8),
        );
    }
    if (result.addressUI) {
      try {
        const choose = page
          .getByRole("button", { name: "Выбрать", exact: true })
          .filter({ visible: true })
          .first();
        if (shop === "magnit" && (await choose.isVisible()))
          await choose.click({ timeout: 3500 });
        else await addressControl.click({ timeout: 3500 });
        if (shop === "magnit")
          await page
            .getByPlaceholder(/адрес|улиц|начните вводить/i)
            .filter({ visible: true })
            .first()
            .waitFor({ timeout: 5000 })
            .catch(() => {});
        const after = await readBody();
        if (isRestricted(after)) result.addressStep = "restricted";
        else result.addressStep = "address control clicked";
        result.addressFields = await page
          .locator("input:visible")
          .evaluateAll((fields) =>
            fields
              .map(
                (field) =>
                  field.placeholder ||
                  field.getAttribute("aria-label") ||
                  field.type,
              )
              .slice(0, 8),
          );
        if (shop === "magnit" && !isRestricted(after)) {
          const delivery = page
            .getByText("Доставка", { exact: true })
            .filter({ visible: true })
            .last();
          if (await delivery.isVisible()) {
            await delivery.click({ timeout: 3500 });
            result.addressStep = "delivery tab selected";
          }
          const field = page
            .getByPlaceholder(/адрес|улиц|начните вводить/i)
            .filter({ visible: true })
            .first();
          await field.waitFor({ timeout: 4500 }).catch(() => {});
          if (await field.isVisible()) {
            await field.fill("Москва, улица Анны Ахматовой, 9");
            const suggestion = page
              .getByText(/Анны Ахматовой,? 9$/i)
              .filter({ visible: true })
              .last();
            if (
              await suggestion.waitFor({ timeout: 5000 }).then(
                () => true,
                () => false,
              )
            ) {
              await suggestion.click({ timeout: 3000 });
              result.addressStep = "public address suggestion selected";
            } else result.addressStep = "no matching public address suggestion";
          }
          result.afterAddress = (await readBody())
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 250);
        }
      } catch {
        result.addressStep = "address control not actionable";
      }
    }
    console.log(JSON.stringify(result));
  } catch (error) {
    console.log(JSON.stringify({ shop, error: error.message.split("\n")[0] }));
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    ...(process.env.MARKET_PROXY
      ? { proxy: { server: process.env.MARKET_PROXY } }
      : {}),
  });
  try {
    console.log("Chromium", browser.version());
    for (const [shop, url] of Object.entries(sites))
      await inspect(browser, shop, url);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
