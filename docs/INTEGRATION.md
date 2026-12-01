# Подключение Git CMS к своему проекту

Инструкция для сайта на SvelteKit 2 + Svelte 5, который собирается
`@sveltejs/adapter-static` и публикуется на GitHub Pages.

Содержание:
1. [Подготовка](#1-подготовка)
2. [Шаг 1. Скопировать ядро](#шаг-1-скопировать-ядро)
3. [Шаг 2. Описать схему](#шаг-2-описать-схему)
4. [Шаг 3. Подключить адаптер и base](#шаг-3-подключить-адаптер-и-base)
5. [Шаг 4. Добавить /admin](#шаг-4-добавить-admin)
6. [Шаг 5. Читать контент на сайте](#шаг-5-читать-контент-на-сайте)
7. [Шаг 6. Workflow деплоя](#шаг-6-workflow-деплоя)
8. [Как работает сохранение](#как-работает-сохранение)
9. [Роли и права](#роли-и-права)
10. [Безопасность](#безопасность)
11. [Частые проблемы](#частые-проблемы)

---

## 1. Подготовка

### Токен

GitHub → Settings → Developer settings → **Personal access tokens → Fine-grained tokens** →
Generate new token.

- **Repository access:** Only select repositories → ваш репозиторий.
- **Permissions:**
  - `Contents` — **Read and write**;
  - `Pull requests` — **Read and write**;
  - `Actions` — **Read and write** (для кнопки деплоя);
  - `Metadata` — Read-only (выставляется сам).
- **Expiration:** поставьте срок и не храните токен в коде.

### GitHub Pages

Settings → Pages → **Build and deployment → Source: GitHub Actions**.

### Что нужно в проекте

```
svelte ^5, @sveltejs/kit ^2, @sveltejs/adapter-static ^3, vite ^6, node 20+
```

---

## Шаг 1. Скопировать ядро

Скопируйте папку `src/lib/git-cms/` целиком:

```
src/lib/git-cms/
├── index.js
├── github.js
├── actions.js
├── loader.js
├── state.svelte.js
├── utils.js
└── components/
    ├── GitCmsAdmin.svelte
    ├── CollectionList.svelte
    ├── FormBuilder.svelte
    ├── MediaUploader.svelte
    └── LoginScreen.svelte
```

Внешних зависимостей нет — только SvelteKit. Стили изолированы классом `.git-cms-root`
и переменными `--gc-*`, поэтому не конфликтуют с существующим дизайном.

Дополнительно создайте реэкспорт конфига, чтобы не считать `../` в каждом маршруте:

```js
// src/lib/cms-config.js
export { default } from '../../cms.config.js';
```

---

## Шаг 2. Описать схему

`cms.config.js` в корне проекта:

```js
export default {
  github: {
    owner: 'your-login',
    repo: 'your-repo',
    branch: 'main',
    dataDir: 'static/data',        // JSON в репозитории
    mediaDir: 'static/media',      // картинки в репозитории
    publicMediaUrl: '/media',      // как путь пишется в JSON
    deployWorkflow: 'deploy.yml'   // необязательно: кнопка «Опубликовать сейчас»
  },

  collections: {
    blog: {
      label: 'Статьи',
      icon: '📝',
      type: 'folder',                                  // много записей
      indexFields: ['title', 'date', 'excerpt', 'author', 'cover', 'tags'],
      fields: [
        { name: 'title',  label: 'Заголовок', type: 'text', required: true },
        { name: 'slug',   label: 'Slug',      type: 'text' },
        { name: 'date',   label: 'Дата',      type: 'date', required: true },
        { name: 'author', label: 'Автор',     type: 'text', required: true },
        { name: 'tags',   label: 'Теги',      type: 'tags' },
        { name: 'cover',  label: 'Обложка',   type: 'image' },
        { name: 'content', label: 'Текст',    type: 'markdown', required: true }
      ]
    },

    settings: {
      label: 'Настройки',
      icon: '⚙️',
      type: 'single',                                  // один файл
      fields: [
        { name: 'siteName', label: 'Название', type: 'text', required: true },
        { name: 'siteDescription', label: 'Описание', type: 'textarea' },
        { name: 'postsPerPage', label: 'На страницу', type: 'number', min: 1, max: 50 }
      ]
    }
  }
};
```

### Типы коллекций

| `type` | Файлы | Для чего |
|---|---|---|
| `folder` | `blog/<slug>.json` + `blog/index.json` | статьи, проекты, товары |
| `single` | `settings.json` | настройки, «О нас», контакты |

### Типы полей

| `type` | В JSON | В форме |
|---|---|---|
| `text` | строка | однострочное поле |
| `textarea` | строка | 3 строки |
| `markdown` | строка | 16 строк, моноширинный |
| `number` | число | числовое поле (`min`/`max`) |
| `date` | `YYYY-MM-DD` | выбор даты |
| `boolean` | `true` / `false` | флажок |
| `select` | строка из `options` | выпадающий список |
| `image` | `/media/<file>` | drag&drop с превью |
| `tags` | массив строк | чипы, ввод по Enter |

`indexFields` попадают в `index.json` — список статей читается одним файлом,
без загрузки каждой записи.

> **Slug = имя файла.** Задайте его вручную или оставьте пустым: он будет
> построен из заголовка с транслитерацией («Привет, мир!» → `privet-mir`).
> У существующей записи slug не меняется.

---

## Шаг 3. Подключить адаптер и base

`svelte.config.js`:

```js
import adapter from '@sveltejs/adapter-static';

// В GitHub Actions для <user>.github.io/<repo>/ base = '/<repo>'
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? '';
const isUserSite = repoName.endsWith('.github.io');
const base = process.env.GITHUB_ACTIONS && !isUserSite && repoName ? `/${repoName}` : '';

export default {
  kit: {
    paths: { base, relative: false },   // абсолютные ссылки с учётом base
    adapter: adapter({ pages: 'build', assets: 'build', strict: true })
  }
};
```

Сайт в корне домена (`user.github.io`) — `base` останется пустым, ничего менять не нужно.

---

## Шаг 4. Добавить /admin

**`src/routes/admin/+page.js`**

```js
export const prerender = true;
export const ssr = false;   // работает с localStorage, только в браузере
```

**`src/routes/admin/+page.svelte`**

```svelte
<script>
  import { GitCmsAdmin } from '$lib/git-cms/index.js';
  import config from '$lib/cms-config.js';
</script>

<svelte:head>
  <title>Админка</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<GitCmsAdmin {config} />
```

Откройте `/admin`, вставьте токен — увидите коллекции из схемы.

---

## Шаг 5. Читать контент на сайте

Загрузчик изоморфный: при сборке читает файлы с диска, в браузере — `fetch`.

### Статические страницы (собираются при деплое)

**`src/routes/blog/+page.js`**

```js
import { cms } from '$lib/git-cms/index.js';
import config from '$lib/cms-config.js';

export async function load() {
  cms.initLoader(config);
  return { articles: await cms.getCollection('blog') };
}
```

**`src/routes/blog/+page.svelte`**

```svelte
<script>
  import { base } from '$app/paths';
  let { data } = $props();
</script>

<ul>
  {#each data.articles as post (post.slug)}
    <li><a href="{base}/blog/{post.slug}">{post.title}</a></li>
  {/each}
</ul>
```

### Отдельная статья (`/blog/<slug>`)

```js
// src/routes/blog/[slug]/+page.js
import { error } from '@sveltejs/kit';
import { cms } from '$lib/git-cms/index.js';
import config from '$lib/cms-config.js';

export async function entries() {
  cms.initLoader(config);
  return (await cms.getCollectionSlugs('blog')).map((slug) => ({ slug }));
}

export async function load({ params }) {
  cms.initLoader(config);
  const article = await cms.getItem('blog', params.slug);
  if (!article) throw error(404, 'Не найдено');
  return { article };
}
```

### Статья без пересборки

Если правка должна быть видна **сразу** после сохранения, сделайте страницу-шаблон,
которая читает данные в браузере:

```js
// src/routes/article/+page.js
export const prerender = true;
export const ssr = false;
```

```svelte
<script>
  import { page } from '$app/state';
  import { cms, withBase } from '$lib/git-cms/index.js';
  import config from '$lib/cms-config.js';

  cms.initLoader(config);

  let article = $state(null);

  $effect(() => {
    const slug = page.url.searchParams.get('slug');
    article = null;
    if (!slug) return;
    cms.getItem('blog', slug, { fresh: true }).then((item) => (article = item));
  });
</script>

{#if article}
  <h1>{article.title}</h1>
  {#if article.cover}<img src={withBase(article.cover)} alt={article.title} />{/if}
  <div>{article.content}</div>
{/if}
```

Ссылки: `href="{base}/article?slug={post.slug}"`.

**Что когда обновляется:**

| Страница | Задержка |
|---|---|
| `/article?slug=…` и любые клиентские страницы | сразу (cache-busting `?t=`) |
| prerender-страницы (`/blog/<slug>`) | после деплоя, 1–2 минуты |

Картинки из JSON — всегда через `withBase(article.cover)`: путь в файле (`/media/…`)
не знает про подпапку сайта.

### Рендер Markdown

Ничего доустанавливать не нужно: `marked` и санитайзер уже в зависимостях пакета, всё лежит в
`src/lib/git-cms/markdown.js`.

В Svelte-компоненте:

```svelte
<script>
  import { html, markdownToText } from '$lib/git-cms/index.js';
</script>

<svelte:head>
  <title>{markdownToText(article.title, 60)}</title>
</svelte:head>

<div class="body">{@html html(article.content)}</div>
```

Вне компонента (например, в `+page.js` для мета-тегов):

```js
import { renderMarkdown } from '$lib/git-cms/index.js';
const cleaned = renderMarkdown(article.content);
```

#### Почему `html()`, а не `{@html marked.parse(...)}`

`marked` пропускает сырой HTML из markdown-файла. Один автор с ролью `author` может случайно
(или намеренно) вставить `<img src=x onerror=...>` — и это выполнится у всех читателей.
`html()` вызывает `marked` и сразу прогоняет результат через DOMPurify, а на сервере
(prerender/SSR) — через `isomorphic-dompurify`, так что очистка одинаковая в браузере и в сборке.

Результат тестов на типовых payload'ах (`test/unit.test.js`):

| Payload | На выходе |
|---|---|
| `<script>alert(1)</script>` | тег вырезан |
| `<img src=x onerror="alert(1)">` | `<img src="x">` |
| `<p onclick="...">` | атрибут удалён |
| `[x](javascript:alert(1))` | ссылка вырезана |
| `[x](data:text/html;base64,...)` | ссылка вырезана |
| `<iframe>`, `<style>`, `<svg onload>` | теги вырезаны |

Разрешено: заголовки, абзацы, списки, таблицы, `code`/`pre`, `blockquote`, `strong`/`em`,
ссылки `http(s)`/`mailto`/относительные, картинки `http(s)`/относительные.

#### Свой allowlist

```js
import { renderMarkdown } from '$lib/git-cms/index.js';

// разрешить встраивание видео с одного домена
const cleaned = renderMarkdown(article.content, {
  allowedTags: ['iframe'],
  allowedAttributes: { iframe: ['src', 'allowfullscreen', 'width', 'height'] },
  allowedIframeHostnames: ['www.youtube-nocookie.com']
});
```

Полный набор опций — стандартный конфиг DOMPurify (`ADD_TAGS`, `FORBID_TAGS`, `ALLOWED_ATTR` и т. д.).

#### Плоский текст

`markdownToText(md, limit)` убирает разметку и обрезает по границе слова с многоточием —
для `<title>`, `meta description`, превью в списках:

```js
markdownToText('## Заголовок\n**текст** [ссылка](https://a.b)'); // 'Заголовок текст ссылка'
markdownToText('один два три четыре пять', 9);                    // 'один два…'
```

#### Поле в админке

Поле типа `markdown` — это textarea с панелью (жирный, курсив, заголовок, список, ссылка, код)
и двумя вкладками: **Редактор** / **Предпросмотр**. Предпросмотр рендерится тем же `renderMarkdown`,
поэтому показывает ровно то, что увидит читатель, — включая работу санитайзера.

### Свежесть данных: `fresh` и фолбэк

`readJson` сначала пробует артефакт из сборки, а при 404 (деплой ещё не доехал) идёт в
`raw.githubusercontent.com`. Для страниц, которые должны показывать правку сразу, есть `fresh: true` —
тогда сайт даже не запрашивается, данные берутся только из репозитория.

```js
const post = await cms.getItem('blog', slug, { fresh: true });
```

Демо-страница `/article/?slug=...` работает именно так. Отладочный переключатель
`?fresh=0` возвращает обычный режим (сначала артефакт сайта, потом репозиторий) — удобно
проверить, что фолбэк на 404 действительно срабатывает.

---

## Шаг 6. Workflow деплоя

`.github/workflows/deploy.yml`:

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:        # кнопка «Опубликовать сейчас» в админке

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with: { path: build }

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

---

## Как работает сохранение

1. Валидация по схеме (обязательные поля, числа, `select`).
2. Сборка файлов:
   - картинка → `static/media/<base36>-<имя>.<ext>`;
   - запись → `static/data/<коллекция>/<slug>.json`;
   - `index.json` перечитывается **из репозитория** и пересобирается из `indexFields`
     (чужие правки не затираются).
3. Один коммит через Git Data API:
   `ref → commit → blobs → tree → commit → ref`, с `force: false`.
   Если любой шаг падает, ветка остаётся прежней.
4. Push в `main` → workflow → деплой.

Удаление — тот же путь: `sha: null` для файла записи плюс обновлённый `index.json`.

---

## Роли и права

Роль вычисляется по правам токена и защите ветки:

| Роль | Условие | Что может |
|---|---|---|
| **admin** | `permissions.admin` | всё: прямая запись, слияние PR, запуск workflow |
| **editor** | `push`, ветка не защищена | прямая публикация |
| **author** | `push`, ветка защищена | только черновик в ветке `cms-draft/…` + PR |
| **viewer** | только `pull` | просмотр |

Чтобы включить ревью: Settings → Branches → правило для `main` →
**Require a pull request before merging**. После этого все push-токены станут «авторами»,
а слияние делает редактор или admin.

---

## Безопасность

- Токен лежит в `localStorage` — доступен любому JS на домене. Не подключайте на `/admin`
  сторонние скрипты и следите за XSS на сайте.
- Выдавайте токен на **один** репозиторий и с ограниченным сроком.
- Публичный репозиторий = публичный контент. Закрытых данных здесь быть не может.
- Лимит API — 5000 запросов в час на токен; одно сохранение ≈ 6–8 запросов.
- Картинка до 5 МБ; они остаются в истории git навсегда.

---

## Частые проблемы

| Симптом | Причина и решение |
|---|---|
| `Не найдено (404)` при входе | Неверные `owner`/`repo` или токен выдан на другой репозиторий |
| `GitHub отклонил запрос (403)` | У токена нет `Contents` / `Pull requests` в режиме Read and write |
| `Ветка «main» не найдена` | Репозиторий пустой: сделайте первый коммит |
| `422 Update is not a fast forward` | Кто-то сохранил раньше. Обновите страницу и повторите (force-push не делается) |
| Картинка не открывается | Используйте `withBase(...)`, проверьте `base` в `svelte.config.js` |
| 404 на `/data/...` в подпапке | `base` не задан: см. шаг 3 |
| «Опубликовать сейчас» не работает | В workflow нет `workflow_dispatch` или у токена нет права `Actions` |
| Правка не видна на сайте | Страница prerender-ится — подождите деплой или используйте клиентскую страницу |
