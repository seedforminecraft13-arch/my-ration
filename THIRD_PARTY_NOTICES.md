# Сторонние компоненты

- **Tesseract.js 6.0.1** и **Tesseract.js Core 6.x**. Apache License 2.0. Поставляем браузерный модуль, worker и WebAssembly. Исходные лицензии и уведомления сохранены в [ocr/](ocr/). [Tesseract.js](https://github.com/naptha/tesseract.js) · [Tesseract.js Core](https://github.com/naptha/tesseract.js-core).
- **Модель русского языка Tesseract**. Данные из набора Tesseract `tessdata_best` в целочисленной сборке `@tesseract.js-data/rus`. Apache License 2.0. [Данные Tesseract](https://github.com/tesseract-ocr/tessdata_best) · [пакет модели](https://www.npmjs.com/package/@tesseract.js-data/rus).
- **ZXing TypeScript 0.21.3**. Apache License 2.0. Поставляем браузерную сборку UMD, [текст лицензии](vendor/ZXING-LICENSE). Исходный компонент декодирует штрихкоды с камеры и изображений локально. [ZXing TypeScript](https://github.com/zxing-js/library).
- **Open Food Facts**. Внешний поиск по одному штрихкоду запускается вручную. Названия из базы доступны по ODbL 1.0, содержимое записей по Database Contents License. В репозитории нет выгрузки базы и фотографий Open Food Facts. Интерфейс показывает источник рядом с поиском. [Условия использования](https://world.openfoodfacts.org/terms-of-use) · [документация API](https://openfoodfacts.github.io/openfoodfacts-server/api/).
- **Playwright 1.65.2**. Apache License 2.0. Используется для разработки и тестов. [Playwright](https://github.com/microsoft/playwright).
- **Иллюстрации блюд**. Созданы специально для приложения. Типовые значения для оценки КБЖУ ориентированы на общедоступные справочные данные. [USDA FoodData Central](https://fdc.nal.usda.gov/).

Код, базы рецептов, фотографии, графические материалы и способы доступа к закрытым API исследованных приложений в релиз не включены. Сравнение подходов приведено в [отчёте о выпуске](RELEASE-9.md).

## Дополнения 9.1

- **Lucide 0.468.0**. Лицензия ISC, отдельные компоненты семейства Feather — MIT. Локальная подборка исходных SVG, толщина и активные состояния задаются в интерфейсе. [Lucide](https://lucide.dev/) · [лицензия](icons/LUCIDE-LICENSE).
- **Перекрёсток, Пятёрочка, Дикси, Магнит**. Металлические изображения предоставил пользователь для использования в приложении. Фон удалён при адаптации, знаки используются для идентификации сетей в сравнении. Изображения не называются официальными файлами сетей. Права на товарные знаки принадлежат их владельцам. Проект не аффилирован с сетями. [Медиабанк X5](https://mediahub.x5.ru/brandbook) · [Медиабанк Магнита](https://www.magnit.com/ru/media/media-bank/brandbook/) · [Дикси](https://dixy.ru/).
- **Рецепты и изображения**. 85 новых рецептов написаны для проекта. Новая оригинальная генеративная иллюстрация на 4 категории маркируется как иллюстрация категории. Ранее сделанные 15 иллюстраций привязаны к отдельным блюдам. Исходные материалы магазинных каталогов и сторонние книги рецептов не включены.

- **Leaflet 1.9.4**. BSD-2-Clause, локальная браузерная сборка для карты магазинов. [Leaflet](https://leafletjs.com/) · [Лицензия](vendor/LEAFLET-LICENSE).
- **OpenStreetMap**. Географические данные © участники OpenStreetMap, ODbL 1.0. Снимки улиц и точек Рассказовки — производные данные под ODbL 1.0 из [выгрузки BBBike Moscow](https://download.bbbike.org/osm/bbbike/Moscow/). [Атрибуция и лицензия](https://www.openstreetmap.org/copyright) · [Методика](MARKET-STORES.md).

- **Самокат и Яндекс Лавка**. Форма знаков для идентификации сервисов взята из их публичных иконок. Серебристая обработка сделана в приложении. Права на знаки принадлежат правообладателям. Проект не аффилирован с сервисами. [Самокат](https://samokat.ru/favicon.ico) · [Яндекс Лавка](https://yastatic.net/s3/lavka-web/images/favicons/favicon-lavka.png).
