# Подключение Git CMS к своему проекту

Пакет `github-svelte-cms` — готовая CMS для сайта на **SvelteKit 2 + Svelte 5**,
который собирается `@sveltejs/adapter-static` и публикуется на GitHub Pages.
Контент лежит JSON-файлами в репозитории, редактируется из браузера,
записывается коммитами через GitHub REST API. Базы данных и сервера нет.

Содержание:

1. [Установка](#1-установка)
2. [Схема контента](#2-схема-контента-cmsconfigjs)
3. [Инициализация загрузчика](#3-инициализация-загрузчика)
4. [Чтение контента на страницах](#4-чтение-контента-на-страницах)
5. [Админка](#5-админка)
6. [Токены и права](#6-токены-и-права)
7. [Деплой на GitHub Pages](#7-деплой-на-github-pages)
8. [Задержка публикации: prerender и fresh](#8-задержка-публикации-prerender-и-fresh)
9. [Формат данных в репозитории](#9-формат-данных-в-репозитории)
10. [Медиатека](#10-медиатека)
11. [API пакета](#11-api-пакета)
12. [Безопасность](#12-безопасность)
13. [Частые проблемы](#13-частые-проблемы)
14. [Разработка самого пакета](#14-разработка-самого-пакета)
15. [Виды рендеринга](#15-виды-рендеринга)

---

## 1. Установка

### Из GitHub

```bash
npm install github:HeadMad/github-svelte-cms
```

npm склонирует репозиторий, выполнит в нём `prepare` (`svelte-package`) и
положит в `node_modules` только собранную папку `dist/`. Отдельно собирать
ничего не нужно — но нужен доступ к сети и `git`.

### Из npm-реестра (если пакет опубликован)

```bash
npm install github-svelte-cms
```

### Требования

| Пакет | Версия | Почему |
|---|---|---|
| `svelte` | `^5.0.0` | peer-зависимость: руны, `$props`, `$state` |
| `@sveltejs/kit` | `^2.0.0` | peer-зависимость: `$app/paths`, `load({ fetch })` |
| `@sveltejs/adapter-static` | `^3.0.0` | сайт статический |
| Node | 18.13+ | нужен при сборке |

`marked` и `isomorphic-dompurify` приезжают как обычные `dependencies` —
ставить их руками не надо. Стили живут внутри `.svelte`-компонентов (scoped),
поэтому отдельный CSS-импорт не нужен.

### Проверка установки

```js
import { GitCmsAdmin, cms, withBase } from 'github-svelte-cms';
```

Пакет обязан использоваться внутри SvelteKit-проекта: внутри есть импорт
`$app/paths` (учёт `base` при деплое в подпапку).

---

## 2. Схема контента (`cms.config.js`)

Один файл в корне проекта описывает репозиторий и коллекции. Админка строится
по нему автоматически — новых компонентов писать не нужно.

```js
// cms.config.js
export default {
  github: {
    // owner и repo можно не указывать: на <owner>.github.io/<repo>/ они
    // определяются из адреса страницы, при сборке в Actions — из GITHUB_REPOSITORY
    owner: 'ваш-логин',
    repo: 'ваш-репозиторий',
    branch: 'main',
    dataDir: 'static/data',     // где лежат JSON (путь в git)
    mediaDir: 'static/media',   // где лежат картинки
    publicMediaUrl: '/media',   // что записывается в JSON
    deployWorkflow: 'deploy.yml' // кнопка «Опубликовать сейчас» (необязательно)
  },

  collections: {
    blog: {
      label: 'Статьи',
      icon: '📝',
      type: 'folder',                                  // много записей
      indexFields: ['title', 'date', 'excerpt', 'cover'],
      fields: [
        { name: 'title', label: 'Заголовок', type: 'text', required: true },
        { name: 'slug', label: 'Slug', type: 'text' },
        { name: 'date', label: 'Дата', type: 'date', required: true },
        { name: 'cover', label: 'Обложка', type: 'image' },
        { name: 'tags', label: 'Теги', type: 'tags' },
        { name: 'featured', label: 'На главной', type: 'boolean' },
        { name: 'content', label: 'Текст', type: 'markdown', required: true }
      ]
    },

    settings: {
      label: 'Настройки сайта',
      icon: '⚙️',
      type: 'single',                                  // один файл
      fields: [
        { name: 'siteName', label: 'Название', type: 'text', required: true },
        { name: 'postsPerPage', label: 'Статей на страницу', type: 'number', min: 1, max: 50 }
      ]
    }
  }
};
```

Типы полей: `text`, `textarea`, `markdown`, `number`, `date`, `boolean`,
`select`, `tags`, `image`.

Чтобы конфиг был доступен как `$lib/cms-config.js`, добавьте реэкспорт:

```js
// src/lib/cms-config.js
export { default } from '../../cms.config.js';
```

---

## 3. Инициализация загрузчика

`cms.initLoader(config)` вызывается **один раз** — в корневом `+layout.js`.
Модульный код layout выполняется и при сборке (prerender), и в браузере,
поэтому отдельным страницам инициализация уже не нужна.

```js
// src/routes/+layout.js
import config from '$lib/cms-config.js';
import { cms } from 'github-svelte-cms';

export const prerender = true;
// 'always' — adapter-static пишет blog/index.html, а не blog.html:
// GitHub Pages отдаёт 404 на адреса со слэшем, если файла index.html нет
export const trailingSlash = 'always';

cms.initLoader(config);
```

Если конфиг не инициализирован, первая же попытка чтения бросит ошибку с
подсказкой, куда его добавить.

---

## 4. Чтение контента на страницах

Все функции чтения первым параметром принимают коллекцию, а последним —
объект опций:

```js
cms.getItem(collection, slug, { fetch, fresh, signal })
cms.getCollection(collection, { fetch, fresh, signal })
cms.getCollectionSlugs(collection, { fetch, fresh, signal })
```

- **`fetch`** — передавайте `fetch` из `load()`. При пререндере SvelteKit
  ругается, если код ходит в сеть глобальным `fetch`; переданный `fetch`
  заодно кэширует ответы внутри одного запроса.
- **`fresh`** — читать сразу из репозитория, минуя артефакт Pages
  (см. [раздел 8](#8-задержка-публикации-prerender-и-fresh)).
- **`signal`** — `AbortSignal` для отмены.

### Список и отдельная запись

```js
// src/routes/blog/+page.js
import { cms } from 'github-svelte-cms';

export const prerender = true;

export async function load({ fetch }) {
  const posts = await cms.getCollection('blog', { fetch });
  return { posts: posts ?? [] };
}
```

```js
// src/routes/blog/[slug]/+page.js
import { error } from '@sveltejs/kit';
import { cms } from 'github-svelte-cms';

export const prerender = true;

// по странице на каждую запись из index.json
export async function entries() {
  const slugs = await cms.getCollectionSlugs('blog', {});
  return slugs.map((slug) => ({ slug }));
}

export async function load({ params, fetch }) {
  const post = await cms.getItem('blog', params.slug, { fetch });
  if (!post) throw error(404, 'Статья не найдена');
  return { post };
}
```

Single-коллекцию читают без слага:

```js
const settings = await cms.getItem('settings', { fetch });
```

### Вывод markdown

```svelte
<script>
  import { renderMarkdown, withBase, formatDate } from 'github-svelte-cms';

  let { data } = $props();
  const body = $derived(renderMarkdown(data.post.content));
</script>

<article>
  <h1>{data.post.title}</h1>
  <time>{formatDate(data.post.date)}</time>
  {#if data.post.cover}
    <img src={withBase(data.post.cover)} alt="" />
  {/if}
  {@html body}
</article>
```

`renderMarkdown()` (он же `html()`) пропускает HTML через **DOMPurify**:
`<script>`, `onerror`, `javascript:`-ссылки, `<iframe>`, `<style>`, `svg onload`
и прочие векторы вырезаются, безопасные теги остаются. `markdownToText()` даёт
плоский текст для `<title>` и `meta description`.

`withBase(url)` добавляет `base` к локальным адресам (`/media/1.png` →
`/repo/media/1.png`), внешние ссылки и `data:` возвращает как есть.

### Статья без пересборки

Клиентская страница читает свежий JSON сразу после сохранения:

```js
// src/routes/article/+page.js
export const prerender = true;
export const ssr = false;   // работает только в браузере
```

```js
import { cms } from 'github-svelte-cms';
const slug = new URL(location.href).searchParams.get('slug');
const post = await cms.getItem('blog', slug, { fresh: true });
```

---

## 5. Админка

```svelte
<!-- src/routes/admin/+page.svelte -->
<script>
  import { GitCmsAdmin } from 'github-svelte-cms';
  import config from '$lib/cms-config.js';
</script>

<svelte:head>
  <title>Админка</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<GitCmsAdmin {config} />
```

```js
// src/routes/admin/+page.js
export const prerender = true;
export const ssr = false;  // токен живёт в localStorage
```

Что внутри: вход по токену, список записей, форма по схеме (markdown-редактор
с вкладкой «Предпросмотр»), загрузка картинок drag&drop, кнопка публикации
и очистка медиатеки. Всё в одном коммите на сохранение.

---

## 6. Токены и права

Нужен **Fine-grained token**: GitHub → Settings → Developer settings →
Personal access tokens → Fine-grained tokens → Generate new token.
Repository access: **Only select repositories** → ваш репозиторий.

Права делятся на два профиля.

### Администратор / редактор

| Permission | Уровень | Зачем |
|---|---|---|
| `Contents` | Read and write | читать JSON, писать коммиты |
| `Pull requests` | Read and write | черновики авторов, слияние PR |
| `Actions` | Read and write | кнопка «Опубликовать сейчас» |
| `Metadata` | Read-only | выдаётся автоматически |

Роль определяется автоматически: `admin` (есть `admin`), `editor`
(`push` без защиты ветки), `author` (`push` + защищённая ветка), `viewer`
(только чтение).

### Автор

| Permission | Уровень | Зачем |
|---|---|---|
| `Contents` | Read and write | создать ветку и коммит с правкой |
| `Pull requests` | Read and write | открыть PR со своей правкой |
| ~~`Actions`~~ | — | не нужен: публикует редактор |

Плюс в настройках репозитория включите защиту ветки `main`
(Settings → Branches → Add branch protection rule): запрет прямого push.
Тогда токен автора физически не сможет писать в `main`, а CMS увидит это
(`GET /branches/main/protection`) и сама отправит правку в ветку
`cms-draft/…` + PR. Редактор потом сливает PR кнопкой — или это делает
GitHub после ревью.

**Срок жизни** ставьте конечным и не храните токен в коде: CMS держит его
только в `localStorage` браузера.

---

## 7. Деплой на GitHub Pages

### adapter-static

```js
// svelte.config.js
import adapter from '@sveltejs/adapter-static';

const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? '';
const isUserSite = repoName.endsWith('.github.io');
const base = process.env.GITHUB_ACTIONS && !isUserSite && repoName ? `/${repoName}` : '';

export default {
  kit: {
    paths: { base, relative: false },
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      fallback: '404.html',   // SPA-оболочка для адресов без слэша и опечаток
      precompress: false,
      strict: true
    })
  }
};
```

`base` вычисляется сам: на `<user>.github.io/<repo>/` это `/repo`, на
пользовательском сайте и локально — пустая строка.

`fallback: '404.html'` даёт GitHub Pages оболочку SvelteKit: адрес `/admin`
без завершающего слэша или опечатка в URL не показывают голую страницу 404,
а поднимают приложение. Своя страница ошибки — `src/routes/+error.svelte`,
она рендерится клиентским роутером.

### Workflow

```yaml
# .github/workflows/deploy.yml
name: Deploy
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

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
    environment: github-pages
    steps:
      - uses: actions/deploy-pages@v4
```

Settings → Pages → **Source: GitHub Actions**.

---

## 8. Задержка публикации: prerender и fresh

Важно понимать, что происходит после «Сохранить».

### Prerender-страницы (`/blog/`, `/blog/<slug>/`)

Они собраны заранее в HTML. Новый контент попадает на сайт только после того,
как GitHub Action пересоберёт проект: **1–2 минуты**. До этого страница
физически старая — это не баг, а следствие статической генерации.

### Клиентские страницы (`{ fresh: true }`)

Страница, которая читает JSON в браузере, получает свежие данные за
**2–5 секунд** после коммита:

1. Запрос идёт на `${base}/data/…` — это артефакт Pages;
2. пока сборка не закончилась, файла там нет и приходит `404`;
3. загрузчик автоматически повторяет запрос к
   `https://raw.githubusercontent.com/<owner>/<repo>/<branch>/static/data/…`
   с параметром `?t=<timestamp>`.

Тот же путь включается принудительно — `{ fresh: true }`. Отключить (для
отладки) можно строкой `?fresh=0` на странице статьи.

Итог: «сохранил → открыл статью → вижу правку» работает сразу; «сохранил →
обновил список статей» — после деплоя.

### Лимиты GitHub API

Одно сохранение — **6–8 REST-запросов**, они укладываются в лимит
**5000 запросов/час** на токен с большим запасом:

| Шаг | Запросов |
|---|---|
| чтение head-коммита и его дерева | 2 |
| blob на каждый файл (JSON записи + index.json + картинки) | 2–4 |
| новое дерево | 1 |
| коммит | 1 |
| обновление ref (`force: false`) | 1 |

Все файлы уходят **одним атомарным коммитом**: если ломается любой шаг,
ветка не меняется — полузаписанных состояний не бывает. При конфликте ref
(ветку успел обновить кто-то другой) коммит автоматически повторяется один
раз с перечитыванием головы ветки.

GraphQL-мутация `createCommitOnBranch` отправила бы всё одним HTTP-запросом,
но требует другого набора прав и хуже диагностируется при ошибках: ради
экономии 5–7 запросов из 5000 мы оставили REST. Это осознанный выбор,
а не недоделка.

---

## 9. Формат данных в репозитории

```
static/
├── data/
│   ├── settings.json                   ← single-коллекция
│   └── blog/
│       ├── index.json                  ← список (только indexFields)
│       └── kak-eto-rabotaet.json       ← запись целиком
└── media/
    └── m3f8a1-cover.png
```

### `static/data/blog/index.json`

```json
[
  {
    "slug": "kak-eto-rabotaet",
    "title": "Как это работает",
    "date": "2026-01-15",
    "excerpt": "Короткий анонс для списка статей.",
    "cover": "/media/m3f8a1-cover.png"
  }
]
```

Поля — ровно те, что перечислены в `indexFields`. Сортировка: сначала новые
по `date`, записи без даты — в конце.

### `static/data/blog/kak-eto-rabotaet.json`

```json
{
  "title": "Как это работает",
  "slug": "kak-eto-rabotaet",
  "date": "2026-01-15",
  "author": "Иван Петров",
  "excerpt": "Короткий анонс для списка статей.",
  "cover": "/media/m3f8a1-cover.png",
  "tags": ["svelte", "cms"],
  "featured": true,
  "content": "## Подзаголовок\n\nТекст статьи в **markdown**.\n\n![картинка](/media/m3f8a1-cover.png)"
}
```

Имя файла = `slug`. Неизвестные ключи, которых нет в схеме, сохраняются при
редактировании — данные не теряются.

### `static/data/settings.json`

```json
{
  "siteName": "Мой сайт",
  "siteDescription": "О чём этот сайт",
  "postsPerPage": 10,
  "maintenanceMode": false
}
```

Файлы можно править и руками — админка подхватит изменения.

---

## 10. Медиатека

Картинки складываются в `mediaDir` с именем `<timestamp>-<slug>.имя.png`
(кириллица транслитерируется), а в JSON пишется публичный путь
`publicMediaUrl/имя`.

При удалении статьи её обложка **не** удаляется — файл может использоваться
в другой записи. Для уборки есть отдельный шаг:

```js
import { createClient, scanMedia, cleanupMedia } from 'github-svelte-cms';

const client = createClient(config, token);

// только посмотреть
const { files, orphans, used } = await scanMedia({ client, config });
console.log(`всего ${files.length}, используется ${used}, мусор ${orphans.length}`);

// удалить найденное одним коммитом
const result = await cleanupMedia({ client, config, orphans, role: 'editor' });
```

В админке это кнопка **«Очистить медиа»**: она показывает список файлов,
на которые нет ни одной ссылки в JSON, и после подтверждения удаляет их
одним коммитом (автор на защищённой ветке получит черновик-PR).

---

## 11. API пакета

```js
import {
  // компоненты
  GitCmsAdmin, CollectionList, FormBuilder, LoginScreen, MediaUploader,
  // чтение и объект-фасад
  cms, initLoader, getItem, getCollection, getCollectionSlugs,
  withBase, publicUrl, rawUrl, readJson, resolveRepo, getConfig,
  // markdown
  renderMarkdown, html, markdownToText, escapeHtml,
  // запись
  saveItem, saveSingle, deleteItem, publishDraft, scanMedia, cleanupMedia,
  // сессия и GitHub
  createClient, readStoredToken, storeToken, canEdit, canPublish,
  GitHubClient, GitHubError, resolveRole, ROLE_LABELS,
  // утилиты
  slugify, validate, normalizeRecord, sortByDateDesc, safeFileName,
  formatDate, emptyValues, findOrphanedMedia
} from 'github-svelte-cms';
```

| Экспорт | Назначение |
|---|---|
| `GitCmsAdmin` | готовая админка: `config` в props |
| `cms.initLoader(config)` | инициализация, один раз в `+layout.js` |
| `cms.getCollection(name, opts)` | список записей из `index.json` |
| `cms.getItem(name, slug, opts)` | одна запись (slug не нужен для `single`) |
| `cms.getCollectionSlugs(name, opts)` | слаги для `entries()` |
| `cms.saveItem / saveSingle / deleteItem` | запись в репозиторий |
| `cms.scanMedia / cleanupMedia` | поиск и удаление неиспользуемых медиа |
| `renderMarkdown(md)` / `html(md)` | markdown → безопасный HTML |
| `markdownToText(md, limit)` | markdown → плоский текст |
| `withBase(url)` | добавить `base` к локальному адресу |
| `createClient(config, token)` | `GitHubClient` с owner/repo из конфига |

---

## 12. Безопасность

- Токен живёт только в `localStorage` браузера конкретного автора; в
  репозиторий и в сборку он не попадает.
- Markdown рендерится через DOMPurify: XSS из тела статьи не проходит
  (`<script>`, обработчики событий, `javascript:`-ссылки, `<iframe>`,
  `<style>`, `svg onload` вырезаются).
- Админка помечена `noindex, nofollow` и недоступна без токена.
- Права ограничиваются на стороне GitHub: токен автора не пишет в `main`,
  CMS это видит и открывает PR.
- Предпочитайте Fine-grained-токен с доступом к одному репозиторию и
  конечным сроком; при утечке отзывайте его сразу.

---

## 13. Частые проблемы

| Симптом | Причина и решение |
|---|---|
| 404 на `/admin/` | не выставлен `trailingSlash = 'always'` в `+layout.js` |
| Ссылки ведут в корень домена | используйте `withBase()` для локальных путей |
| «конфиг не инициализирован» | нет `cms.initLoader(config)` в корневом `+layout.js` |
| Предупреждение про `fetch` при сборке | в `load()` не передан `{ fetch }` в `getItem`/`getCollection` |
| Правки видны через 1–2 минуты | это prerender-страница; для мгновенного показа нужен `{ fresh: true }` |
| `403` при сохранении | у токена нет `Contents: R/W` на этот репозиторий |
| Сохранение уходит в PR вместо `main` | включена защита ветки — так и задумано для роли `author` |
| Картинки не видны после публикации | проверьте `publicMediaUrl` и что `static/media/` попадает в сборку |

---

## 14. Разработка самого пакета

Репозиторий — одновременно и библиотека, и демо-сайт.

```
src/lib/git-cms/     исходники пакета → собираются в dist/
src/routes/          демо-сайт (эталон интеграции)
static/data/         контент демо-сайта
cms.config.js        схема демо-сайта
```

Демо импортирует пакет по настоящему имени — `from 'github-svelte-cms'` —
через алиас в `vite.config.js`, поэтому примеры в документации и код
демо-сайта совпадают.

```bash
npm install          # заодно соберёт dist (prepare)
npm run dev          # демо-сайт на http://localhost:5173
npm run package      # dist/ из src/lib/git-cms
npm run check        # svelte-check (сначала пересобирает dist)
npm test             # unit-тесты чистых функций
npm run build        # статика демо-сайта в build/
npm run lint:package # publint: валидность package.json и exports
npm run verify       # всё вышеперечисленное по порядку
```

Состав пакета:

| Файл | Что делает |
|---|---|
| `github.js` | клиент GitHub REST: права, коммиты, PR, работа с файлами |
| `actions.js` | сохранение/удаление записи, очистка медиатеки |
| `loader.js` | чтение контента: `node:fs` при сборке, `fetch` в браузере |
| `markdown.js` | `marked` + DOMPurify |
| `state.svelte.js` | токен, роли, `createClient` |
| `utils.js` | слаги, валидация, нормализация, поиск сиротских медиа |
| `components/*.svelte` | админка и её части |

Правила для правок внутри `src/lib/git-cms/`:

- только относительные импорты (`./utils.js`), никаких `$lib/...` —
  иначе `svelte-package` соберёт битые пути;
- `$app/paths` разрешён: его предоставляет SvelteKit потребителя;
- `svelte` и `@sveltejs/kit` — только peer-зависимости;
- после правки — `npm run package`, иначе демо и `svelte-check` увидят
  устаревший `dist/`.

---

## 15. Виды рендеринга

Сайт статический, поэтому у контента три способа попасть на экран. Подробный разбор с кодом,
таблицами сравнения и ограничениями — в отдельном документе:
**[docs/RENDERING.md](RENDERING.md)**.

Кратко:

| Режим | Адрес | Как включить | Когда |
|---|---|---|---|
| Полностью статический (**по умолчанию**) | `/blog/<slug>/` | `prerender = true` + `entries()` | весь публичный контент |
| Query-параметры | `/article/?slug=<slug>` | `prerender = true`, `ssr = false`, читать `searchParams` | предпросмотр, фильтры |
| 404-фолбэк | `/blog/live/<slug>/` | `prerender = false`, `ssr = false` | длинный хвост, ссылки без пересборки |

Приоритет — первый: только он даёт настоящий `200`, полный HTML, OG-превью и работу без JS.
Два других уместны как дополнение, а не как основа. Если сомневаетесь — делайте статику:
её всегда можно дополнить, не меняя существующих ссылок.
