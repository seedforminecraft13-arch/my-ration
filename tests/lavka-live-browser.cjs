"use strict";

const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { collect } = require("../agent/lavka-live.cjs");

async function smoke(engine) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ offline: true });
    const page = await context.newPage();
    await page.setContent(`
      <article><h2>Молоко Тест 1 л</h2><p>45,50 ₽</p><button>Добавить</button></article>
      <article><h2>Молоко Тест 930 мл</h2><del>70 ₽</del><p>42 ₽</p><button>Добавить</button></article>
      <article><h2>Молоко Тест 1,5 л</h2><p>80 ₽</p><p>Нет в наличии</p><button disabled>Добавить</button></article>
      <article><h2>Молоко Тест 0,5 л</h2><p>32 ₽</p><button>Показать</button></article>
      <article><h2>Молоко Тест 2 л</h2><p>100 ₽</p><p>110 ₽</p><button>Добавить</button></article>
      <article hidden><h2>Молоко скрытое 1 л</h2><p>7 ₽</p><button>Добавить</button></article>`);
    const offers = await collect(page, ["молоко"]);
    assert.deepEqual(offers.map(({ pack, priceKopecks, available }) =>
      [pack, priceKopecks, available]), [[1000, 4550, true], [930, 4200, true], [1500, 8000, false], [500, 3200, null]]);
    assert.equal(offers[1].discount, "requires-verification");
    await page.setContent("<h1>Подтвердите, что вы не робот</h1>");
    await assert.rejects(collect(page, ["молоко"]), /Чтение остановлено/);
    console.log("Браузерный тест: 4 локальные карточки, неоднозначная цена пропущена, при ограничении чтение остановлено.");
  } finally {
    await browser.close();
  }
}

smoke(process.argv.includes("--webkit") ? webkit : chromium).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
