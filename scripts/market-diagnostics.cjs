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
  const page = await browser.newPage({ locale: "ru-RU", timezoneId: "Europe/Moscow" });
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
    const body = await page.locator("body").innerText({ timeout: 5000 });
    const status = response?.status();
    const restricted = status === 403 || status === 429 ||
      /captcha|капча|подтвердите, что вы не робот|access denied|доступ ограничен|smartcaptcha/i.test(body);
    const result = {
      shop, status, restricted,
      title: (await page.title()).slice(0, 100),
      pageHost: new URL(page.url()).hostname,
      addressUI: !restricted && /адрес|выбрать город/i.test(body),
      searchUI: !restricted && await page.getByRole("searchbox").count() > 0,
    };
    console.log(JSON.stringify(result));
  } catch (error) {
    console.log(JSON.stringify({ shop, error: error.message.split("\n")[0] }));
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    ...(process.env.MARKET_PROXY ? { proxy: { server: process.env.MARKET_PROXY } } : {}),
  });
  try {
    console.log("Chromium", browser.version());
    for (const [shop, url] of Object.entries(sites)) await inspect(browser, shop, url);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
