# Git CMS для SvelteKit

Встраиваемая CMS для сайтов на **SvelteKit (Svelte 5, runes)** и **GitHub Pages**.
Контент — JSON-файлы в репозитории. Редактирование — через `/admin` прямо в браузере,
запись — коммитами через GitHub REST API. Ни базы данных, ни сервера, ни внешних
npm-зависимостей в ядре.

📘 **Подключение к своему проекту: [docs/INTEGRATION.md](docs/INTEGRATION.md)**

## Демо

- Сайт: `https://headmad.github.io/github-svelte-cms/`
- Админка: `https://headmad.github.io/github-svelte-cms/admin` (нужен токен GitHub)
- Статья без пересборки: `…/article?slug=kak-eto-rabotaet`

## Как это выглядит

```
static/data/
├── settings.json              ← single-коллекция «Настройки сайта»
└── blog/
    ├── kak-eto-rabotaet.json  ← одна статья
    └── index.json             ← список для быстрых страниц (только indexFields)
```

Сохранение в админке = **один коммит**: обложка → `static/media/`, запись → `static/data/blog/<slug>.json`,
индекс → `static/data/blog/index.json`. Push в `main` запускает сборку и деплой.

## Что умеет

| Возможность | Детали |
|---|---|
| Схема вместо кода | Коллекции и поля описываются в `cms.config.js`, админка строится сама |
| 9 типов полей | text, textarea, markdown, number, date, boolean, select, tags, image |
| Markdown из коробки | Поле `markdown` = редактор + вкладка «Предпросмотр»; на сайте — `cms.html()`, HTML чистится DOMPurify |
| Атомарная запись | Git Data API: все файлы в одном коммите, полузаписанных состояний не бывает |
| Роли по правам токена | admin, editor, author (черновик + PR), viewer |
| Без пересборки | Загрузчик читает JSON в браузере с cache-busting: правка видна сразу |
| Кириллица | Тексты, слаги (транслитерация) и имена файлов — UTF-8 |
| GitHub Pages | `base` определяется автоматически, включая подпапку `/repo/` |
| Изоляция стилей | Всё внутри `.git-cms-root`, переменные `--gc-*` |

## Структура

```
cms.config.js                     Схема: репозиторий + коллекции + поля
src/lib/git-cms/
├── github.js                     Клиент GitHub API: права, коммиты, PR
├── actions.js                    Сохранение/удаление: сборка файлов и коммита
├── loader.js                     Чтение данных: node:fs при сборке, fetch в браузере
├── state.svelte.js               Токен в localStorage, роли
├── markdown.js                   Рендер markdown + санитайзер (marked, DOMPurify)
├── utils.js                      Слаги, валидация, нормализация записи
└── components/
    ├── GitCmsAdmin.svelte        Оболочка админки
    ├── CollectionList.svelte     Список записей
    ├── FormBuilder.svelte        Форма по схеме (markdown: панель + предпросмотр)
    ├── MediaUploader.svelte      Загрузка картинок (drag&drop, 5 МБ)
    └── LoginScreen.svelte        Вход по токену
src/routes/
├── +page.svelte                  Главная (настройки + последние статьи)
├── blog/+page.svelte             Список статей (prerender)
├── blog/[slug]/+page.svelte      Статья (prerender, отдельный HTML)
├── article/+page.svelte          Статья без пересборки (ssr: false)
└── admin/+page.svelte            Админка
static/data/                      Контент
.github/workflows/deploy.yml      Сборка и публикация
```

## Локальный запуск

```bash
npm install
npm run dev      # http://localhost:5173, админка на /admin
npm run build    # статика в build/
npm test         # проверки чистых функций (base64, слаги, валидация)
```

## Деплой на GitHub Pages

1. Settings → Pages → **Source: GitHub Actions**.
2. Push в `main` — workflow `deploy.yml` соберёт и опубликует сайт.
3. Для подпапки `/<repo>/` ничего настраивать не нужно: `base` берётся из
   `GITHUB_REPOSITORY` в `svelte.config.js`.

## Права токена

Fine-grained token на один репозиторий:

- **Contents** — Read and write (обязательно)
- **Pull requests** — Read and write (черновики и слияние)
- **Actions** — Read and write (кнопка «Опубликовать сейчас»)
- **Metadata** — Read-only (автоматически)

Токен вводится в `/admin` и хранится в `localStorage` этого браузера.

## Ограничения

- Публичный репозиторий = публичный контент. Секреты в CMS хранить нельзя.
- Картинки — до 5 МБ, они попадают в git (история растёт).
- Путь к данным должен существовать в репозитории: первый коммит делает админка,
  но `static/data/blog/index.json` лучше создать заранее.
- Sanitizer режет только опасное: `<script>`, `on*`-атрибуты, `javascript:`/`data:text/html` в ссылках.
  Разрешённая разметка (заголовки, списки, таблицы, код, ссылки, картинки) проходит без изменений.

## Лицензия

MIT
