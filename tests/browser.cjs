const assert = require("node:assert/strict");
const { chromium, webkit, devices } = require("playwright");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname } = require("node:path");
const R = require("../model.js");
const root = resolve(__dirname, "..");
const mime = {
  ".js": "text/javascript",
  ".html": "text/html",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".webp": "image/webp",
};
let revision = "8.0.0";
const server = createServer(async (req, res) => {
  const relative = new URL(req.url, "http://localhost").pathname.replace(
    /^\/my-ration\//,
    "",
  );
  const file = resolve(root, relative || "index.html");
  if (!file.startsWith(root + "/")) return res.writeHead(404).end();
  try {
    let bytes = await readFile(file);
    if (relative === "sw.js")
      bytes = bytes.toString().replace("8.0.0", revision);
    res
      .writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
      })
      .end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});

async function migrate(page) {
  await page.addInitScript(() => {
    if (
      localStorage.getItem("ration8-local") ||
      localStorage.getItem("ration-start")
    )
      return;
    const date = new Date();
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    localStorage.setItem("ration-start", day);
    localStorage.setItem(
      "ration-v5-units",
      JSON.stringify({
        __units: 5,
        s7: "25",
        s3: "5",
        s19: "2",
        "c0-0": false,
      }),
    );
    localStorage.setItem(
      "ration5-extra",
      JSON.stringify({
        history: [],
        ready: { "Овсяная каша": 1 },
        weights: [{ d: "01.12.2026", w: 74 }],
      }),
    );
    localStorage.setItem(
      "ration7-data",
      JSON.stringify({
        expiry: {},
        food: [],
        prices: [],
        ratings: {},
        swaps: { 0: "Гречка с котлетами" },
      }),
    );
  });
}
async function testBrowser(name, url) {
  revision = "8.0.0";
  const engine = name === "webkit" ? webkit : chromium;
  const browser = await engine.launch(
    name === "chromium" && process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] }
      : {},
  );
  const { defaultBrowserType, ...mobile } = devices["iPhone 13"];
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  try {
    await migrate(page);
    await page.goto(url);
    await page.locator("#todayplan a").last().click();
    const cook = page
      .locator(".cook")
      .filter({
        has: page.getByText("На одну порцию: Гречка — 8 ст. л.", {
          exact: false,
        }),
      })
      .first();
    await cook.getByRole("button", { name: "Приготовлено" }).click();
    assert.equal(await page.locator("#s7").inputValue(), "17");
    await cook.getByRole("button", { name: "☆ В избранное" }).click();
    assert.equal(
      await cook.locator(".favorite").getAttribute("aria-pressed"),
      "true",
    );
    await cook.locator("select").selectOption("5");
    await cook
      .locator("..")
      .getByRole("button", { name: /Таймер 18/ })
      .click();
    await page.locator("#timerstop").click();
    await page.locator('.bottom a[href="#stockpage"]').click();
    await page.locator("#undo").click();
    assert.equal(await page.locator("#s7").inputValue(), "25");
    assert.match(await page.locator("#ready").textContent(), /Овсяная каша/);
    await page.locator("#ready button").click();
    assert.equal(
      await page.evaluate(() => Ration.read("ration7-data", {}).food.length),
      1,
    );

    await page.locator('.bottom a[href="#menu"]').click();
    assert.equal(await page.locator(".plan-day").count(), 7);
    await page.getByRole("button", { name: "Месяц", exact: true }).click();
    assert.ok((await page.locator(".plan-day").count()) >= 28);
    await page.getByRole("button", { name: "Неделя", exact: true }).click();
    await page
      .locator(".plan-day select")
      .nth(2)
      .selectOption("Рис с индейкой");
    await page.locator('.bottom a[href="#home"]').click();
    assert.match(
      await page.locator("#todayplan").textContent(),
      /Рис с индейкой/,
    );

    await page.locator('.bottom a[href="#shopping"]').click();
    await page.getByLabel("Регион закупок").fill("Москва");
    await page.getByLabel("Бюджет на неделю, ₽").fill("1701");
    assert.equal(
      await page
        .getByLabel("Бюджет на неделю, ₽")
        .evaluate((input) => input.checkValidity()),
      false,
    );
    await page.getByLabel("Бюджет на неделю, ₽").fill("1500");
    await page.getByRole("button", { name: "Сохранить настройки" }).click();
    assert.match(
      await page.locator("#storeResults").textContent(),
      /Неполная корзина/,
    );
    const date = await page.evaluate(() => Ration.date());
    const productIds = await page.evaluate(() =>
      Object.keys(RationUI.products),
    );
    const prices = productIds.map((productId) => ({
      shop: "Дикси",
      productId,
      region: "Москва",
      price: 50,
      packQuantity: 50,
      date,
      conditions: "Без условий",
      source: "https://example.com/example",
    }));
    await page.getByLabel("Импорт цен из JSON").setInputFiles({
      name: "prices.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, prices })),
    });
    await page.getByText("Импортировано цен: 43", { exact: true }).waitFor();
    assert.match(
      await page.locator("#storeResults section").first().textContent(),
      /₽.*бюджете/,
    );

    await page.locator('.bottom a[href="#diary"]').click();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.ok(
      await page.evaluate(() =>
        caches.match("/my-ration/ocr/rus.traineddata.gz").then(Boolean),
      ),
    );
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 400;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 1080, 400);
      ctx.fillStyle = "#000";
      ctx.font = "44px Arial";
      ["Дикси", "Молоко 2 х 45,90 = 91,80", "ИТОГ 91,80"].forEach((line, i) =>
        ctx.fillText(line, 40, 90 + i * 90),
      );
      return canvas.toDataURL("image/png").split(",")[1];
    });
    const file = {
      name: "receipt-test.png",
      mimeType: "image/png",
      buffer: Buffer.from(photo, "base64"),
    };
    await context.setOffline(true);
    await page.reload();
    await page.locator("#receiptPhoto").setInputFiles(file);
    await page.getByRole("button", { name: "Распознать фото" }).click();
    await page.getByText(/Найдено строк: 1/).waitFor({ timeout: 45000 });
    assert.match(
      await page.getByLabel("Название", { exact: true }).inputValue(),
      /Молоко/i,
    );
    assert.equal(
      Number(await page.getByLabel("Количество в чеке").inputValue()),
      2,
    );
    assert.equal(
      Number(await page.getByLabel("Сумма строки, ₽").inputValue()),
      91.8,
    );
    await page.getByLabel("Магазин", { exact: true }).fill("Дикси");
    await page.getByLabel("Продукт холодильника").selectOption("6");
    await page.getByLabel("Прибавить к остатку").fill("8");
    await page.getByRole("button", { name: "Подтвердить чек" }).click();
    await page.getByText(/91,80/).first().waitFor({ state: "attached" });
    assert.equal(
      await page.evaluate(() => Ration.features().receipts.length),
      1,
    );
    assert.equal(await page.locator("#s6").inputValue(), "8");
    assert.match(await page.locator("#expenseTotal").textContent(), /91.8 ₽/);
    await page.locator("#receiptPhoto").setInputFiles(file);
    await page.getByText("Этот файл уже был учтён.").waitFor();
    await page.getByLabel("Магазин", { exact: true }).fill("Дикси");
    await page.getByLabel("Название", { exact: true }).fill("Молоко");
    await page.getByLabel("Сумма строки, ₽").fill("91.80");
    await page.getByRole("button", { name: "Подтвердить чек" }).click();
    await page.getByText(/Повторное сохранение остановлено/).waitFor();

    await context.setOffline(false);
    await page.evaluate(() => {
      location.hash = "profile";
    });
    await page.getByRole("heading", { name: "Мой профиль" }).waitFor();
    assert.match(await page.locator("#weightchart").textContent(), /74 кг/);
    const saved = await page.evaluate(() => ({
      version: 8,
      data: Ration.store.all(),
    }));
    await Promise.all([
      page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame(),
      }),
      page.locator("#fullImport").setInputFiles({
        name: "backup.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(saved)),
      }),
    ]);
    await page.waitForLoadState();
    await page.waitForFunction(() => Ration.features().receipts.length === 1);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );

    revision = "8.0.1";
    await page.evaluate(() =>
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg.update())
        .then(() => true),
    );
    await page
      .getByRole("button", { name: "Обновить", exact: true })
      .click({ timeout: 20000 });
    await page.waitForFunction(() =>
      caches
        .keys()
        .then(
          (keys) =>
            keys.includes("my-ration-titanium-8.0.1") &&
            !keys.includes("my-ration-titanium-8.0.0"),
        ),
    );
    assert.deepEqual(errors, []);
    console.log(
      name +
        " · iPhone 13 layout, migration, recipes, calendar, prices, offline OCR, deduplication, restore, cache update",
    );
  } finally {
    await browser.close();
  }
}

server.listen(0, "127.0.0.1", async () => {
  try {
    const url = "http://127.0.0.1:" + server.address().port + "/my-ration/";
    for (const browser of (
      process.env.RATION_BROWSERS || "chromium,webkit"
    ).split(","))
      await testBrowser(browser, url);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
