# Визуальная проверка

## Скриншоты

В каждой сравнительной паре слева исходная ветка, справа Black Titanium. Использованы чистые профили браузеров.

| Раздел | Сравнение |
| --- | --- |
| Главная | [До и после](docs/tz8/compare-home.jpg) |
| Кухня и календарь | [До и после](docs/tz8/compare-planner.jpg) |
| Каталог | [До и после](docs/tz8/compare-catalog.jpg) |
| Режим готовки | [До и после](docs/tz8/compare-studio.jpg) |
| Закупки | [До и после](docs/tz8/compare-shopping.jpg) |
| Карта | [До и после](docs/tz8/compare-map.jpg) |
| Запасы | [До и после](docs/tz8/compare-inventory.jpg) |
| Дневник | [До и после](docs/tz8/compare-diary.jpg) |
| Сканер | [До и после](docs/tz8/compare-receipt.jpg) |
| Настройки | [До и после](docs/tz8/compare-settings.jpg) |

[Главная в полном разрешении](docs/tz8/home.jpg) · [Светлая тема](docs/tz8/home-light.jpg) · [Desktop](docs/tz8/home-desktop.jpg) · [Шесть знаков сетей](docs/tz8/retail.jpg) · [Покадровая демонстрация навигации](docs/tz8/navigation.mp4)

## Проверки

- `npm test` · 39 тестов.
- `npm run test:browser` · мобильный профиль iPhone 13 проверяет миграцию записей 7.1, маршруты, рецепты, цены, офлайн-распознавание чека, повторы, восстановление и смену кеша PWA. Сетевые сценарии карты используют контролируемые ответы, включая отказ геолокации и ограничение запросов.
- Дополнительная проверка в Chromium на мобильном и настольном профилях прошла восемь маршрутов без горизонтального переполнения и ошибок JavaScript. Проверены светлая тема и отключение движения.
- Физический iPhone и VoiceOver недоступны. Установка реального ярлыка и системное скругление иконки остаются непроверенными.

## Редакция 1.1

| Экран | Материалы |
| --- | --- |
| Главная | [Снимок](docs/tz8-v11/home.jpg) |
| Кухня | [До](docs/tz8/planner.jpg) · [После](docs/tz8-v11/menu.jpg) · [Поиск блюда](docs/tz8-v11/search.jpg) |
| Рецепты и готовка | [Каталог](docs/tz8-v11/recipes.jpg) · [Готовка](docs/tz8-v11/studio.jpg) |
| Закупки | [До](docs/tz8/shopping.jpg) · [После](docs/tz8-v11/shopping.jpg) |
| Запасы | [До](docs/tz8/inventory.jpg) · [После](docs/tz8-v11/stockpage.jpg) |
| Дневник и чеки | [Дневник](docs/tz8-v11/diary.jpg) · [Сканер](docs/tz8-v11/receipts.jpg) |
| Настройки | [Снимок](docs/tz8-v11/personal.jpg) |

[Покадровая демонстрация панели выбора](docs/tz8-v11/picker.mp4). Девять маршрутов проверены в Chromium на 320 × 568, 402 × 874 и 1440 × 900. Горизонтального переполнения и ошибок JavaScript не обнаружено. При выключенных анимациях проверены мгновенное открытие панели, Escape и восстановление фокуса на кнопке.

## ТЗ №9

| Маршрут | Материалы |
| --- | --- |
| Главная | [До](docs/tz8-v11/home.jpg) · [После](docs/tz9/home.jpg) |
| Кухня | [До](docs/tz8-v11/menu.jpg) · [Календарь](docs/tz9/menu.jpg) · [Выбор блюда](docs/tz9/recipe-picker.jpg) |
| Рецепты | [До](docs/tz8-v11/recipes.jpg) · [Каталог](docs/tz9/recipes.jpg) · [Карточка](docs/tz9/recipe-detail.jpg) · [Фильтры](docs/tz9/recipe-filters.jpg) |
| Закупки | [Закупки](docs/tz9/shopping.jpg) · [Карта](docs/tz9/stores.jpg) |
| Запасы | [Снимок](docs/tz9/stockpage.jpg) |
| Дневник и чеки | [Дневник](docs/tz9/diary.jpg) · [Сканер](docs/tz9/receipts.jpg) · [Синтетический чек](docs/tz9/receipt-review.jpg) |
| Настройки и архив | [Настройки](docs/tz9/personal.jpg) · [Архив](docs/tz9/legacy-archive.jpg) |

[Переход между днями календаря](docs/tz9/calendar.mp4). Фактические варианты покупки остаются без подтверждённых сумм до появления разрешённого источника.
