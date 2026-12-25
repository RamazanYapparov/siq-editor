# Пакер — веб-редактор паков SIQ

[Открыть редактор](https://ramazanyapparov.github.io/siq-editor/) · [Лицензия MIT](LICENSE)

«Пакер» позволяет создавать и редактировать паки вопросов для SIGame и SICK прямо в браузере. Это самостоятельное приложение: для работы не нужны SICK, учётная запись или сервер для хранения файлов.

## Быстрый запуск

Понадобятся Node.js 24 LTS, npm и современный браузер. Выполните в корне репозитория:

```sh
npm ci
npm run dev
```

Откройте адрес из терминала (обычно [http://localhost:5173/](http://localhost:5173/)). Чтобы попробовать редактор без своего файла, нажмите **«Открыть пример „Вокруг света“»**.

## Как собрать пак

1. Нажмите **«Создать пак»** и выберите классический шаблон, свой формат или пустой пак. Чтобы отредактировать существующий пак, перетащите файл `.siq` на стартовую страницу.
2. Выберите раунд, впишите название темы и нажмите на ячейку с ценой. В карточке введите вопрос и правильный ответ. Изображение, аудио или видео можно перетащить прямо в **«Вопрос»** или **«Правильный ответ»**. Для обычного ответа достаточно одного файла без текста.
3. При необходимости измените розыгрыш или тип ответа. Например, для ответа точкой добавьте картинку, выберите **«Точка»** и отметьте нужное место на изображении.
4. Нажмите **«Просмотр»**, чтобы увидеть вопрос и раскрыть ответ. Кнопка **«Проверить»** проверяет весь пак. Нажмите на замечание, чтобы перейти к его исправлению.
5. Нажмите **«Скачать .siq»**. Редактор сохранит копию в формате SIQ 5, не перезаписывая исходный файл.

Чтобы собрать раунд из нескольких паков, нажмите **«Импорт тем»** под таблицей, откройте другой `.siq` и отметьте нужные темы. Вложения скопируются вместе с вопросами.

### Горячие клавиши

На macOS вместо `Ctrl` используйте `⌘`.

| Сочетание | Действие |
| --- | --- |
| `Ctrl + Enter` | Следующий вопрос в раунде |
| `Ctrl + Shift + Enter` | Предыдущий вопрос |
| `Ctrl + Z` / `Ctrl + Shift + Z` | Отменить / повторить изменение |
| `Ctrl + S` | Открыть проверку перед скачиванием |
| `Esc` | Закрыть диалог или карточку вопроса |

## Черновики и совместимость

**Черновики хранятся только в текущем браузере** и привязаны к адресу сайта, включая порт. Очистка данных сайта удалит их. Для резервной копии или переноса на другое устройство скачайте `.siq`.

- При открытии старых паков редактор преобразует сценарии в SIQ 5. Перед скачиванием просмотрите замечания об импорте и проверьте показ ответов.
- SICK поддерживает не все механики SIGame. Например, SICK пропускает вопросы «Секрет» и «Без риска». Такие предупреждения не мешают скачать пак для SIGame.
- Ответ без текста проверяйте вручную: автоматическая проверка SIGame может засчитать любой ответ. SICK 2.2.0 и некоторые более ранние версии пропускают такие вопросы. Если указать и текст, и картинку, SICK покажет игрокам оба.
- Редактор не запускает встроенный HTML и не загружает внешние медиа для предпросмотра. Для игры без интернета прикрепляйте файлы с устройства.
- Ограничения архива: до 512 МиБ и 8192 записей. Размер каждого обрабатываемого XML-файла — до 16 МиБ.

## Проверка и сборка

```sh
npm test
npm run build
npm run preview
```

`npm test` запускает тесты импорта, экспорта, переноса тем и проверки паков. `npm run build` проверяет типы и собирает сайт в `dist/`. `npm run preview` позволяет открыть эту сборку локально по адресу из терминала.

## Публикация

При отправке изменений в `main` [GitHub Actions](.github/workflows/pages.yml) запускает тесты и сборку. После успешной проверки на GitHub Pages публикуется только содержимое `dist/`. Черновики с `localhost` на опубликованный сайт автоматически не переносятся: скачайте `.siq` и откройте его по новому адресу.

### Другой статический хостинг

1. На статическом хостинге выберите Node.js 24. Команда установки — `npm ci`, команда сборки — `npm run build`, каталог публикации — `dist`.
2. При ручной публикации скопируйте **содержимое** `dist/` на хостинг, сохранив структуру каталогов. Сайт можно разместить как в корне домена, так и в подкаталоге.
3. Откройте сайт по HTTPS. После первой успешной загрузки редактор сможет работать без сети. Для локальной проверки используйте `npm run preview` на `localhost`, а не открывайте `index.html` как файл. В режиме разработки офлайн-кеш отключён.

## Оригинальный проект и формат SIQ

«Пакер» — независимый редактор. Ориентиром при разработке служил [SIQuester](https://github.com/VladimirKhil/SI/tree/master/src/SIQuester), а для совместимости использованы [описание формата SIQ](https://github.com/VladimirKhil/SI/tree/master/src/Common/SIPackages) и [схема SIQ 5](https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd).

Ниже приведены уведомления [SI](https://github.com/VladimirKhil/SI/blob/master/LICENSE) и [SIPackages](https://github.com/VladimirKhil/SI/blob/master/src/Common/SIPackages/LICENSE). Они относятся к этим проектам, а не к собственному коду «Пакера».

```text
MIT License

Copyright (c) 2002 - 2020 VladimirKhil
Copyright (c) 2002 - 2022 VladimirKhil

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
