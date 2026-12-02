# github-svelte-cms

Встраиваемая CMS для сайтов на **SvelteKit 2 + Svelte 5 (runes)** и **GitHub Pages**.
Контент — JSON-файлы в репозитории. Редактирование — в браузере на `/admin`,
запись — коммитами через GitHub REST API. Ни базы данных, ни сервера, ни бэкенда.

📦 Это npm-пакет: ядро ставится как зависимость, а не копируется папкой.

📘 **Подключение к своему проекту: [docs/INTEGRATION.md](docs/INTEGRATION.md)**
🧭 **Виды рендеринга и как выбрать: [docs/RENDERING.md](docs/RENDERING.md)**

## Установка

```bash
npm install github:HeadMad/github-svelte-cms
# или, если опубликован в реестре:
npm install github-svelte-cms
```

```js
import { GitCmsAdmin, cms, withBase, renderMarkdown } from 'github-svelte-cms';
```

Пакет собирается автоматически (`prepare` → `svelte-package`) при установке —
отдельная сборка не нужна. Peer-зависимости: `svelte ^5`, `@sveltejs/kit ^2`.

## Минимум для запуска

```js
// src/routes/+layout.js
import config from '$lib/cms-config.js';
import { cms } from 'github-svelte-cms';

export const prerender = true;
export const trailingSlash = 'always';
cms.initLoader(config);
```

```js
// src/routes/blog/+page.js
import { cms } from 'github-svelte-cms';

export const prerender = true;
export const load = async ({ fetch }) => ({ posts: await cms.getCollection('blog', { fetch }) });
```

```svelte
<!-- src/routes/admin/+page.svelte -->
<script>
  import { GitCmsAdmin } from 'github-svelte-cms';
  import config from '$lib/cms-config.js';
</script>

<GitCmsAdmin {config} />
```

## Демо

- Сайт: `https://headmad.github.io/github-svelte-cms/`
- Админка: `https://headmad.github.io/github-svelte-cms/admin/` (нужен токен GitHub)
- Статья без пересборки: `…/article/?slug=kak-eto-rabotaet`
- 404: `…/github-svelte-cms/нет-такой-страницы` — рендерится `+error.svelte`

## Как это выглядит

```
static/data/
├── settings.json              ← single-коллекция «Настройки сайта»
└── blog/
    ├── kak-eto-rabotaet.json  ← одна статья
    └── index.json             ← список для быстрых страниц (только indexFields)
```

Сохранение в админке = **один атомарный коммит**: обложка → `static/media/`,
запись → `static/data/blog/<slug>.json`, индекс → `static/data/blog/index.json`.
Push в `main` запускает сборку и деплой.

## Что умеет

| Возможность | Детали |
|---|---|
| Схема вместо кода | Коллекции и поля описываются в `cms.config.js`, админка строится сама |
| 9 типов полей | text, textarea, markdown, number, date, boolean, select, tags, image |
| Markdown из коробки | Поле `markdown` = редактор + вкладка «Предпросмотр»; на сайте `renderMarkdown()` / `html()`, HTML чистится DOMPurify |
| Атомарная запись | Git Data API: все файлы в одном коммите, полузаписанных состояний не бывает |
| Роли по правам токена | admin, editor, author (черновик + PR), viewer |
| Без пересборки | Клиентский загрузчик читает JSON с cache-busting и фолбэком на `raw.githubusercontent.com`: правка видна через 2–5 секунд |
| Медиатека | Загрузка drag&drop + «Очистить медиа»: поиск и удаление файлов без ссылок одним коммитом |
| Кириллица | Тексты, слаги (транслитерация) и имена файлов — UTF-8 |
| GitHub Pages | `base` определяется автоматически, включая подпапку `/repo/`; `fallback: '404.html'` даёт SPA-оболочку |
| Изоляция стилей | Всё внутри компонентов, переменные `--gc-*` |

## Структура репозитория

```
cms.config.js                     Схема демо-сайта: репозиторий + коллекции + поля
src/lib/git-cms/                  ИСХОДНИКИ ПАКЕТА → dist/
├── index.js                      Точка входа: exports + объект cms
├── github.js                     Клиент GitHub API: права, коммиты, PR
├── actions.js                    Сохранение/удаление, очистка медиатеки
├── loader.js                     Чтение: node:fs при сборке, fetch в браузере
├── markdown.js                   marked + DOMPurify
├── state.svelte.js               Токен, роли, createClient
├── utils.js                      Слаги, валидация, поиск сиротских медиа
└── components/                   GitCmsAdmin + CollectionList, FormBuilder, MediaUploader, LoginScreen
src/routes/                       Демо-сайт (эталон интеграции, импортирует пакет по имени)
static/data/                      Контент демо-сайта
docs/INTEGRATION.md               Подключение к своему проекту
.github/workflows/deploy.yml      Сборка и публикация
```

## Разработка

```bash
npm install          # заодно соберёт dist (prepare)
npm run dev          # демо-сайт на http://localhost:5173, админка на /admin/
npm run package      # dist/ из src/lib/git-cms (-i/-o, .js + .svelte + .d.ts)
npm run check        # svelte-check (strict, сначала пересобирает dist)
npm test             # unit-тесты чистых функций
npm run build        # статика демо-сайта в build/
npm run lint:package # publint: валидность package.json / exports / files
npm run verify       # package → check → test → build → publint
```

Демо-сайт импортирует библиотеку как `github-svelte-cms`. Это имя резолвится через self-reference
по `exports` в `package.json` и указывает на `dist/`. Поэтому `npm run dev` и `npm run build` требуют
предварительного `npm run package` (без `dist/` сборка падает с ошибкой resolver).

Правила для `src/lib/git-cms/`: только относительные импорты (никаких `$lib/...`),
`$app/paths` разрешён, `marked`/`isomorphic-dompurify` — в `dependencies`,
`svelte`/`@sveltejs/kit` — только `peerDependencies`.

## Совместимость

| | |
|---|---|
| Svelte | 5.x |
| SvelteKit | 2.x |
| adapter-static | 3.x |
| Node | 18.13+ |
| Права токена | Fine-grained: `Contents: R/W`, `Pull requests: R/W`, `Actions: R/W` (для деплоя) |

## Лицензия

MIT
