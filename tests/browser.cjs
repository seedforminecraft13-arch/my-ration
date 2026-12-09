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
let revision = "9.1.24";
const server = createServer(async (req, res) => {
  const relative = new URL(req.url, "http://localhost").pathname.replace(
    /^\/my-ration\//,
    "",
  );
  const file = resolve(root, relative || "index.html");
  if (!file.startsWith(root + "/")) return res.writeHead(404).end();
  try {
    let bytes = await readFile(file);
    if (relative === "sw.js" || relative === "version.json")
      bytes = bytes.toString().replace("9.1.24", revision);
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
  revision = "9.1.24";
  const engine = name === "webkit" ? webkit : chromium;
  const browser = await engine.launch(
    name === "chromium" && process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] }
      : {},
  );
  const { defaultBrowserType, ...mobile } = devices["iPhone 13"];
  const context = await browser.newContext({
    ...mobile,
    viewport: { width: 402, height: 874 },
    screen: { width: 402, height: 874 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  page.on("dialog", (dialog) => dialog.accept());
  try {
    await migrate(page);
    await page.goto(url);
    await page.locator("#home .savor-heading h1").waitFor();
    assert.equal(
      await page.locator("#home .savor-heading h1").textContent(),
      "SAVOR",
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Открыть меню", exact: true })
        .count(),
      0,
    );
    assert.equal(await page.locator("#legacy-archive").isVisible(), false);
    await page.evaluate(() => (location.hash = "legacy-archive"));
    await page.waitForURL("**/#personal");
    assert.equal(
      await page.locator("#personal a[href='#legacy-archive']").count(),
      0,
    );
    await page.evaluate(() => (location.hash = "home"));
    assert.equal(
      await page
        .locator("#menu")
        .getByText("Четырёхнедельный план версии 7.1")
        .count(),
      0,
    );
    assert.equal(
      await page
        .locator("#shopping")
        .getByText("Четырёхнедельный план версии 7.1")
        .count(),
      0,
    );
    assert.deepEqual(await page.locator(".bottom small").allTextContents(), [
      "Главная",
      "Кухня",
      "Закупки",
      "Запасы",
      "Дневник",
    ]);
    await page
      .locator("#todayplan a")
      .filter({ hasText: "Гречка с котлетами" })
      .click();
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
    assert.equal(await page.locator(".compact-calendar button").count(), 7);
    assert.equal(await page.locator(".plan-day:visible").count(), 1);
    assert.ok(
      await page
        .locator(".compact-calendar")
        .evaluate((rail) => rail.scrollWidth <= rail.clientWidth),
    );
    const first = await page
      .locator(".compact-calendar button")
      .first()
      .getAttribute("data-day");
    const secondDate = page.locator(".compact-calendar button").nth(1);
    await secondDate.click();
    assert.equal(
      await page.evaluate(() => RationUI.selectedPlanDate()),
      await secondDate.getAttribute("data-day"),
    );
    await page.locator(".compact-calendar button").first().click();
    await page.getByRole("button", { name: "Следующий период" }).click();
    assert.notEqual(
      await page
        .locator(".compact-calendar button")
        .first()
        .getAttribute("data-day"),
      first,
    );
    await page.getByRole("button", { name: "Предыдущий период" }).click();
    await page.getByRole("button", { name: "Месяц", exact: true }).click();
    assert.ok((await page.locator(".compact-calendar button").count()) >= 28);
    await page.getByRole("button", { name: "Неделя", exact: true }).click();
    await page
      .locator(".plan-day:visible")
      .locator('summary[aria-label="Изменить: Ужин"]')
      .click();
    await page
      .locator(".plan-day:visible")
      .getByRole("button", { name: "Заменить · Ужин" })
      .click();
    const sheet = page.locator(".savor-sheet");
    await sheet.getByRole("searchbox").fill("рис с индейкой");
    await sheet
      .getByRole("button", { name: "Рис с индейкой", exact: true })
      .click();
    await sheet.getByRole("button", { name: "Подтвердить выбор" }).click();
    await sheet.waitFor({ state: "hidden" });
    await page.locator('.bottom a[href="#home"]').click();
    assert.match(
      await page.locator("#todayplan").textContent(),
      /Рис с индейкой/,
    );

    await page.locator('.bottom a[href="#shopping"]').click();
    await page.locator("#marketSettings > summary").click();
    await page.getByLabel("Регион закупок").fill("Москва");
    await page.getByLabel("Бюджет на неделю, ₽").fill("1701");
    await page.getByRole("button", { name: "Сохранить настройки" }).click();
    await page
      .getByText("Максимальный бюджет должен быть не ниже базового.")
      .waitFor();
    await page.getByLabel("Бюджет на неделю, ₽").fill("1500");
    await page.getByRole("button", { name: "Сохранить настройки" }).click();
    await page.getByText("Нет подтверждённых цен", { exact: true }).waitFor();
    assert.equal(await page.locator("#storeResults section").count(), 0);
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
    await page
      .getByRole("link", { name: "Проверить обновления цен", exact: true })
      .click();
    assert.equal(await page.locator(".market-status-list > li").count(), 6);
    await page.getByText("Файлы цен", { exact: true }).click();
    await page.getByLabel("Импорт цен из JSON").setInputFiles({
      name: "prices.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, prices })),
    });
    await page.getByText("Импортировано цен: 43", { exact: true }).waitFor();
    await page.locator('.bottom a[href="#shopping"]').click();
    assert.match(
      await page.locator("#storeResults section").first().textContent(),
      /₽.*бюджете/,
    );

    await page.locator('.bottom a[href="#diary"]').click();
    await page
      .getByRole("link", { name: "Сканировать чек", exact: true })
      .click();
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
    await page.getByText(/Найдено строк: 1/).waitFor({ timeout: 45000 });
    await page.locator(".receipt-alternatives > summary").click();
    await page.locator(".receipt-crop > summary").click();
    await page.getByRole("slider", { name: "Справа" }).fill("8");
    assert.equal(
      await page
        .locator("#receiptPreview")
        .evaluate((photo) => photo.style.clipPath),
      "inset(0% 8% 0% 0%)",
    );
    await page.getByRole("button", { name: "Повторить распознавание" }).click();
    await page
      .getByRole("button", { name: "Повторить распознавание" })
      .waitFor();
    await page.waitForFunction(
      () =>
        !document
          .querySelector(".receipt-capture")
          .classList.contains("is-scanning"),
    );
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
    const line = page.locator(".receipt-line").first();
    if ((await line.getAttribute("open")) === null)
      await line.locator(":scope > summary").click();
    await page.getByLabel("Магазин", { exact: true }).fill("Дикси");
    await page
      .locator('select[aria-label="Продукт холодильника"]')
      .selectOption("6");
    await page.getByLabel("Прибавить к остатку").fill("8");
    await Promise.all([
      page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame(),
      }),
      page.getByRole("button", { name: "Подтвердить чек" }).click(),
    ]);
    await page.waitForLoadState();
    assert.equal(
      await page.evaluate(() => Ration.features().receipts.length),
      1,
    );
    assert.equal(await page.locator("#s6").inputValue(), "8");
    assert.match(await page.locator("#expenseTotal").textContent(), /91.8 ₽/);
    assert.ok(
      await page
        .locator("#homeBudgetProgress")
        .evaluate((bar) => bar.value >= 91.8),
    );
    assert.match(await page.locator("#homeSpent").textContent(), /91[.,]8/);
    await page.locator("#receiptPhoto").setInputFiles(file);
    await page.getByText("Этот файл уже был учтён.").waitFor();
    await page
      .getByRole("button", { name: "Ввести чек вручную", exact: true })
      .click();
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

    const testDatabase = (write) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("savor-update-test", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("records");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction(
            "records",
            write ? "readwrite" : "readonly",
          );
          const store = transaction.objectStore("records");
          const request = write
            ? store.put("retained", "sample")
            : store.get("sample");
          transaction.oncomplete = () => {
            db.close();
            resolve(request.result);
          };
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
      });
    await page.evaluate(testDatabase, true);
    revision = "9.1.25";
    await page.evaluate(() =>
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg.update())
        .then(() => true),
    );
    await page
      .getByRole("button", { name: "Позже", exact: true })
      .click({ timeout: 20000 });
    assert.equal(await page.locator(".savor-update").isVisible(), false);
    await page.evaluate(() => (location.hash = "personal"));
    await page.getByRole("link", { name: "О приложении", exact: true }).click();
    await page
      .getByRole("button", { name: "Проверить обновления", exact: true })
      .click();
    await Promise.all([
      page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame(),
      }),
      page
        .getByRole("button", { name: "Обновить", exact: true })
        .click({ timeout: 20000 }),
    ]);
    await page.waitForFunction(() =>
      caches
        .keys()
        .then(
          (keys) =>
            keys.includes("my-ration-titanium-9.1.25") &&
            !keys.includes("my-ration-titanium-9.1.24"),
        ),
    );
    await page.waitForLoadState();
    await page.getByText("SAVOR обновлён", { exact: true }).waitFor();
    assert.equal(await page.evaluate(testDatabase, false), "retained");
    assert.equal(
      await page.evaluate(() => Ration.features().receipts.length),
      1,
    );
    await page.evaluate(() => (location.hash = "stockpage"));
    await page
      .getByRole("heading", { name: "Холодильник", exact: true })
      .waitFor();
    await page.locator("#s15").fill("20");
    await page.locator("#s15").blur();
    await page.evaluate(() => (location.hash = "studio"));
    await page
      .locator('select[aria-label="Рецепт Kitchen Studio"]')
      .selectOption("Овсяная каша");
    await page
      .locator("#studio9")
      .getByRole("button", { name: "Завершить и списать", exact: true })
      .click();
    await page.getByText("Расход записан. Готовые порции добавлены.").waitFor();
    assert.equal(await page.locator("#s6").inputValue(), "7");
    assert.equal(await page.locator("#s15").inputValue(), "11");
    await page.evaluate(() => (location.hash = "shopping"));
    await page.getByText(/готовые порции учтены на сегодня/).waitFor();
    await page.evaluate(() => (location.hash = "studio"));
    await page
      .getByRole("button", { name: "Отменить последнее списание", exact: true })
      .click();
    await page.getByText("Списание отменено.").waitFor();
    assert.equal(await page.locator("#s6").inputValue(), "8");
    await page.evaluate(() => (location.hash = "receipts"));
    await page.getByText("Учтённые чеки", { exact: true }).click();
    await Promise.all([
      page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame(),
      }),
      page
        .getByRole("button", { name: "Отменить импорт", exact: true })
        .click(),
    ]);
    await page.waitForLoadState();
    await page.waitForFunction(() => Ration.features().receipts.length === 0);
    assert.equal(await page.locator("#s6").inputValue(), "");
    await page.evaluate(() => (location.hash = "stockpage"));
    const barcode = await page.evaluate(() => {
      const left = [
        "0001101",
        "0011001",
        "0010011",
        "0111101",
        "0100011",
        "0110001",
        "0101111",
        "0111011",
        "0110111",
        "0001011",
      ];
      const g = left.map((bits) =>
        bits
          .split("")
          .map((c) => (c === "1" ? "0" : "1"))
          .reverse()
          .join(""),
      );
      const r = left.map((bits) =>
        bits
          .split("")
          .map((c) => (c === "1" ? "0" : "1"))
          .join(""),
      );
      const parity = [
        "LLLLLL",
        "LLGLGG",
        "LLGGLG",
        "LLGGGL",
        "LGLLGG",
        "LGGLLG",
        "LGGGLL",
        "LGLGLG",
        "LGLGGL",
        "LGGLGL",
      ];
      const code = "4601234567893";
      const flags = parity[Number(code[0])];
      const bits =
        "000000000000101" +
        [...code.slice(1, 7)]
          .map((digit, i) => (flags[i] === "L" ? left : g)[Number(digit)])
          .join("") +
        "01010" +
        [...code.slice(7)].map((digit) => r[Number(digit)]).join("") +
        "101000000000000";
      const canvas = document.createElement("canvas");
      canvas.width = bits.length * 4;
      canvas.height = 170;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "black";
      [...bits].forEach((value, i) => {
        if (value === "1") ctx.fillRect(i * 4, 20, 4, 125);
      });
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.locator(".inventory-intake > summary").click();
    await page.getByLabel("Штрихкод из фото").setInputFiles({
      name: "ean13.png",
      mimeType: "image/png",
      buffer: Buffer.from(barcode, "base64"),
    });
    await page
      .getByText("Код считан. Найдите товар или добавьте вручную.")
      .waitFor();
    assert.equal(
      await page.getByLabel("Штрихкод", { exact: true }).inputValue(),
      "4601234567893",
    );
    await page
      .getByLabel("Новый товар", { exact: true })
      .fill("Тестовый кефир");
    await page.getByLabel("Количество", { exact: true }).first().fill("2");
    await page
      .getByRole("button", { name: "Сохранить партии", exact: true })
      .click();
    const urgency = page.getByRole("group", { name: "Сроки хранения" });
    await urgency.getByRole("button", { name: "Просрочено" }).click();
    assert.equal(
      await page
        .locator(".stock-lot")
        .getByText(/Тестовый кефир/)
        .count(),
      0,
    );
    await urgency.getByRole("button", { name: "Все", exact: true }).click();
    await page.getByText(/Тестовый кефир · 2 шт/).click();
    for (const action of ["Открыл", "Заморозил", "Разморозил"]) {
      await page.getByRole("button", { name: action, exact: true }).click();
      await page.getByText(/Тестовый кефир · 2 шт/).click();
    }
    await page.getByRole("button", { name: "Выбросил", exact: true }).click();
    await page.evaluate(() => (location.hash = "waste"));
    await page.getByText(/выброшено: 1/).waitFor();
    await page.evaluate(() => (location.hash = "personal"));
    await page
      .getByRole("link", { name: "Бюджет, питание и предпочтения" })
      .click();
    await page.locator('select[aria-label="Тема"]').selectOption("light");
    await page
      .getByRole("button", { name: "Сохранить профиль", exact: true })
      .click();
    await page.waitForFunction(
      () => document.documentElement.dataset.theme === "light",
    );

    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const route of [
      "home",
      "menu",
      "shopping",
      "stockpage",
      "recipes",
      "diary",
      "receipts",
      "retail",
      "studio",
      "personal",
      "waste",
      "profile",
      "smart",
      "budget",
      "kitchen",
      "settings-preferences",
      "settings-sync",
      "settings-about",
    ]) {
      await page.evaluate((route) => (location.hash = route), route);
      await page.locator("#" + route).waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "Overflow in " + route,
      );
      assert.equal(
        await page.locator(".page:visible").count(),
        1,
        "Visible page count in " + route,
      );
    }
    await page.evaluate(() => (location.hash = "retail"));
    await page.locator("#retail .retail-emblem").first().waitFor();
    assert.equal(await page.locator("#retail img.retail-emblem").count(), 6);
    assert.equal(await page.title(), "SAVOR");
    assert.equal(
      await page
        .locator('meta[name="apple-mobile-web-app-title"]')
        .getAttribute("content"),
      "SAVOR",
    );
    const manifest = await page.evaluate(() =>
      fetch("./manifest.webmanifest").then((response) => response.json()),
    );
    assert.deepEqual(
      [
        manifest.name,
        manifest.short_name,
        manifest.id,
        manifest.start_url,
        manifest.scope,
      ],
      ["SAVOR", "SAVOR", "./index.html", "./index.html", "./"],
    );
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#retail img.retail-emblem")].every(
        (img) => img.complete && img.naturalWidth > 0,
      ),
    );

    await page.evaluate(() => (location.hash = "personal"));
    await page
      .getByRole("link", { name: "Синхронизация", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Обновить цены", exact: true })
        .isDisabled(),
      true,
    );
    await page
      .getByRole("button", { name: "Загрузить опубликованный снимок" })
      .waitFor();
    await page.locator('.bottom a[href="#shopping"]').click();
    await page.getByText("Район, доставка и бюджет", { exact: true }).click();
    await page
      .locator("#marketDelivery")
      .getByRole("heading", { name: "Яндекс Лавка" })
      .waitFor();
    await page
      .locator("#marketDelivery")
      .getByRole("heading", { name: "Самокат" })
      .waitFor();
    const addressField = page.getByLabel("Адрес доставки в этом приложении");
    await addressField.fill("Тестовый адрес");
    await addressField.blur();
    const samokat = page.locator("#marketDelivery .express-card").filter({
      has: page.getByRole("heading", { name: "Самокат", exact: true }),
    });
    await samokat
      .getByRole("button", { name: "Не доставляет", exact: true })
      .click();
    await samokat.getByText("Вы отметили, что сервис не доставляет").waitFor();
    await samokat
      .getByRole("button", { name: "Доставляет", exact: true })
      .click();
    await samokat.getByText("По вашей проверке доставка доступна").waitFor();
    await samokat.getByText(/Актуальные цены и условия доставки/).waitFor();
    assert.ok(
      await page.evaluate(() =>
        caches
          .match("/my-ration/assets/brands/stores/perekrestok.webp")
          .then(Boolean),
      ),
    );
    await testStoreLocator(page);
    assert.deepEqual(errors, []);
    console.log(
      name +
        " · 402 × 874 viewport, migration, recipes, calendar, prices, offline OCR, deduplication, restore, cache update, physical stores",
    );
  } finally {
    await browser.close();
  }
}

async function testStoreLocator(page) {
  const requests = () =>
    page.evaluate(() => Number(sessionStorage.locatorRequests || 0));
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(
        input instanceof Request ? input.url : input,
        location.href,
      );
      if (url.hostname === "nominatim.openstreetmap.org")
        return Promise.resolve(
          Response.json([
            {
              lat: "55.623",
              lon: "37.365",
              display_name: "Район Внуково, Москва",
            },
          ]),
        );
      if (url.pathname !== "/api/interpreter") return fetch(input, options);
      sessionStorage.locatorRequests =
        Number(sessionStorage.locatorRequests || 0) + 1;
      if (sessionStorage.locatorFail)
        return Promise.resolve(
          new Response("", { status: 429, headers: { "Retry-After": "60" } }),
        );
      return Promise.resolve(
        Response.json({
          elements: [
            {
              id: 10559961209,
              type: "node",
              lat: 55.63333,
              lon: 37.33071,
              tags: {
                brand: "Перекрёсток",
                "addr:street": "улица Корнея Чуковского",
                "addr:housenumber": "2",
                opening_hours: "Mo-Su 08:00-23:00",
              },
            },
          ],
        }),
      );
    };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (_, reject) => reject({ code: 1 }) },
    });
  });
  await page.evaluate(() => (location.hash = "shopping"));
  await page.reload();
  await page.locator('#shopping a[href="#stores"]').click();
  const view = page.locator("#stores");
  const search = view.getByRole("button", { name: "Найти магазины" });
  const primary = view.locator(".locator-list").first();
  const saved = view.locator(".locator-list").last();
  await primary.getByText("Лукинская улица, 10", { exact: true }).waitFor();
  assert.equal(await primary.locator(".retail-emblem").count(), 20);
  assert.equal(await requests(), 0);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await view.getByRole("button", { name: "Развернуть карту" }).click();
  const mapDialog = page.getByRole("dialog", {
    name: "Полноэкранная карта магазинов",
  });
  await mapDialog.getByRole("region", { name: "Карта магазинов" }).waitFor();
  await mapDialog.getByRole("button", { name: "Закрыть карту" }).click();
  await mapDialog.waitFor({ state: "hidden" });
  await view.getByRole("region", { name: "Карта магазинов" }).waitFor();
  await view.getByRole("button", { name: "Моё местоположение" }).click();
  await view.getByText(/Доступ к геолокации закрыт/).waitFor();
  await search.click();
  await view.getByText("Поиск завершён.", { exact: true }).waitFor();
  assert.equal(await primary.locator(".locator-card").count(), 1);
  await primary.getByRole("button", { name: "На карте" }).click();
  await view
    .locator(".leaflet-tooltip")
    .getByText(/Корнея Чуковского/)
    .waitFor();
  await primary.getByRole("button", { name: "Выбрать магазин" }).click();
  await saved
    .getByText("улица Корнея Чуковского, 2", { exact: true })
    .waitFor();
  await search.click();
  await view.getByText(/Показаны данные из кеша/).waitFor();
  assert.equal(await requests(), 1);

  await view.getByLabel("Район или адрес").fill("Внуково");
  await view.getByRole("button", { name: "Найти адрес" }).click();
  await view.getByRole("button", { name: "Район Внуково, Москва" }).click();
  await view.getByText("Район Внуково, Москва", { exact: true }).waitFor();
  await view.getByRole("button", { name: "Рассказовка", exact: true }).click();
  await view.locator('select[aria-label="Радиус поиска"]').selectOption("1000");
  await page.evaluate(() => {
    sessionStorage.locatorFail = "1";
    localStorage.removeItem("ration-map-overpass");
  });
  // Reload removes the in-memory cooldown without allowing uncached requests automatically.
  await page.reload();
  await search.click();
  await view.getByText(/Сервис ограничил число запросов/).waitFor();
  assert.equal(await primary.locator(".locator-card").count(), 9);
  assert.equal(await requests(), 2);
  await search.click();
  await view.getByText(/Поиск временно ограничен/).waitFor();
  assert.equal(await requests(), 2);

  await view.getByText("Добавить магазин вручную", { exact: true }).click();
  await view
    .locator('select[aria-label="Торговая сеть"]')
    .selectOption("Магнит");
  await view.getByLabel("Адрес магазина").fill("Тестовая точка");
  await view.getByLabel("Широта").fill("55.633");
  await view.getByLabel("Долгота").fill("37.334");
  await view.getByRole("button", { name: "Добавить и сохранить" }).click();
  await saved.getByText("Тестовая точка", { exact: true }).waitFor();
  await page.reload();
  await saved.getByText("Тестовая точка", { exact: true }).waitFor();
  await saved
    .getByText("улица Корнея Чуковского, 2", { exact: true })
    .waitFor();
  assert.ok(
    await page.evaluate(() =>
      caches.match("/my-ration/stores-rasskazovka.json").then(Boolean),
    ),
  );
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
