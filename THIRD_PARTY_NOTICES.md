# Сторонние компоненты

- **Tesseract.js 6.0.1** и **Tesseract.js Core 6.x**. Apache License 2.0. Поставляем браузерный модуль, worker и WebAssembly. Исходные лицензии и уведомления сохранены в [ocr/](ocr/). [Tesseract.js](https://github.com/naptha/tesseract.js) · [Tesseract.js Core](https://github.com/naptha/tesseract.js-core).
- **Модель русского языка Tesseract**. Данные из набора Tesseract `tessdata_best` в целочисленной сборке `@tesseract.js-data/rus`. Apache License 2.0. [Данные Tesseract](https://github.com/tesseract-ocr/tessdata_best) · [пакет модели](https://www.npmjs.com/package/@tesseract.js-data/rus).
- **ZXing TypeScript 0.21.3**. Apache License 2.0. Поставляем браузерную сборку UMD, [текст лицензии](vendor/ZXING-LICENSE). Исходный компонент декодирует штрихкоды с камеры и изображений локально. [ZXing TypeScript](https://github.com/zxing-js/library).
- **Open Food Facts**. Внешний поиск по одному штрихкоду запускается вручную. Названия из базы доступны по ODbL 1.0, содержимое записей по Database Contents License. В репозитории нет выгрузки базы и фотографий Open Food Facts. Интерфейс показывает источник рядом с поиском. [Условия использования](https://world.openfoodfacts.org/terms-of-use) · [документация API](https://openfoodfacts.github.io/openfoodfacts-server/api/).
- **Playwright 1.65.2**. Apache License 2.0. Используется для разработки и тестов. [Playwright](https://github.com/microsoft/playwright).
- **Иллюстрации блюд**. Созданы специально для приложения. Типовые значения для оценки КБЖУ ориентированы на общедоступные справочные данные. [USDA FoodData Central](https://fdc.nal.usda.gov/).

Код, базы рецептов, фотографии, графические материалы и способы доступа к закрытым API исследованных приложений в релиз не включены. Сравнение подходов приведено в [отчёте о выпуске](RELEASE-9.md).
