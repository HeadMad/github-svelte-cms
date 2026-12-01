/**
 * loader.js — изоморфное чтение контента.
 *
 * На сервере (prerender/SSR) читаем файлы из static/data через node:fs.
 * В браузере — fetch того же JSON.
 *
 * Два источника в браузере:
 *   1. сайт  — `<base>/data/...` (артефакт GitHub Pages);
 *   2. raw   — raw.githubusercontent.com/<owner>/<repo>/<branch>/static/data/...
 *
 * Зачем второй: Pages отдаёт не файлы из main, а собранный артефакт. Пока
 * workflow деплоя не закончился (1–2 минуты), нового JSON на сайте физически
 * нет и запрос вернёт 404. Тогда (и всегда при `fresh: true`) читаем напрямую
 * из репозитория — свежий коммит виден через 2–5 секунд.
 */

import { base } from '$app/paths';

let _config = null;

export function initLoader(config) {
  if (config) _config = config;
  return _config;
}

function cfg() {
  if (!_config) {
    throw new Error(
      'Git CMS: конфиг не инициализирован. Вызовите cms.initLoader(config) в src/routes/+layout.js ' +
        '(модульный код layout выполняется и при сборке, и в браузере) — тогда страницам это не нужно.'
    );
  }
  return _config;
}

const isServer = typeof window === 'undefined';

/**
 * owner/repo из конфига, из GitHub Actions или из адреса страницы.
 *
 * Пустые `owner`/`repo` в cms.config.js — норма: на `<owner>.github.io/<repo>/`
 * они определяются сами, при сборке в Actions — из GITHUB_REPOSITORY.
 * Явные значения в конфиге всегда выигрывают.
 */
export function resolveRepo(config = cfg()) {
  const github = config?.github ?? {};
  let owner = github.owner ?? '';
  let repo = github.repo ?? '';

  if (!owner || !repo) {
    const fromEnv = !isServer ? '' : (process.env.GITHUB_REPOSITORY ?? '');
    if (fromEnv.includes('/')) {
      const [envOwner, envRepo] = fromEnv.split('/');
      owner ||= envOwner;
      repo ||= envRepo;
    }
  }

  if ((!owner || !repo) && !isServer) {
    const host = window.location.hostname;
    // <owner>.github.io — владелец из поддомена, репозиторий из первого сегмента пути
    if (!owner && host.endsWith('.github.io')) owner = host.slice(0, -'.github.io'.length);
    if (!repo) {
      const first = window.location.pathname.split('/').filter(Boolean)[0];
      if (first && !first.includes('.')) repo = first;
    }
  }

  return { owner, repo, branch: github.branch ?? 'main' };
}

function githubCfg() {
  const config = cfg();
  return { ...config.github, ...resolveRepo(config) };
}

/** 'static/data' → 'data' (то, что реально доступно на сайте) */
function publicDataDir() {
  return githubCfg()
    .dataDir.replace(/^static\/?/, '')
    .replace(/\/$/, '');
}

/** Путь в репозитории (static/data/...) — как он лежит в git. */
function repoDataDir() {
  return githubCfg().dataDir.replace(/\/$/, '');
}

/**
 * '/media/1.png' → '<base>/media/1.png'.
 * Внешние ссылки и data: возвращаются как есть.
 */
export function withBase(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.startsWith('/') || url.startsWith('//')) return url;
  return `${base}${url}`;
}

export function publicUrl(relative) {
  const dir = publicDataDir();
  return `${base}/${dir ? dir + '/' : ''}${String(relative).replace(/^\//, '')}`;
}

/**
 * Прямая ссылка на файл в репозитории (в обход артефакта Pages).
 * Для публичного репозитория работает без токена.
 */
export function rawUrl(relative, config) {
  const { owner, repo, branch } = config ? resolveRepo(config) : githubCfg();
  const dir = (config?.github ?? cfg().github).dataDir.replace(/\/$/, '').replace(/^\/+/, '');
  const file = String(relative).replace(/^\//, '');
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${dir}/${file}`;
}

/** fetch из load({ fetch }) с фолбэком на глобальный (в браузере вне load). */
function pickFetch(opts) {
  const f = opts?.fetch;
  if (typeof f === 'function') return f;
  if (typeof globalThis.fetch === 'function') return globalThis.fetch.bind(globalThis);
  throw new Error('Git CMS: fetch недоступен в этом окружении');
}

async function readJsonFromRepo(relative, opts) {
  const url = rawUrl(relative, opts?.config);
  try {
    const res = await pickFetch(opts)(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Прочитать JSON. Возвращает null, если файла нет.
 *
 * @param {string} relative — 'blog/first-post.json'
 * @param {{ fetch?: typeof fetch, fresh?: boolean, config?: object }} [opts]
 *   fetch — обязательно передавайте fetch из load(), иначе SvelteKit ругается
 *   на глобальный fetch при пререндере;
 *   fresh — читать напрямую из репозитория, игнорируя артефакт Pages.
 */
export async function readJson(relative, opts = {}) {
  const { fresh = false } = opts;
  const { dataDir } = cfg().github;
  const full = `${dataDir}/${String(relative).replace(/^\//, '')}`;

  if (isServer) {
    const { readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    try {
      return JSON.parse(await readFile(join(process.cwd(), full), 'utf8'));
    } catch {
      return null;
    }
  }

  // 1. артефакт сайта — быстрый и кэшируемый
  if (!fresh) {
    const url = publicUrl(relative);
    try {
      const res = await pickFetch(opts)(url, { cache: 'no-store' });
      if (res.ok) return await res.json();
      if (res.status !== 404) return null;
    } catch {
      /* сеть отвалилась — пробуем репозиторий */
    }
  }

  // 2. репозиторий — свежие данные, работает во время сборки Pages
  return readJsonFromRepo(relative, opts);
}

/** Одна запись: blog/first-post.json (single → settings.json) */
export async function getItem(collection, slug, opts) {
  const schema = cfg().collections[collection];
  if (!schema) throw new Error(`Коллекция «${collection}» не описана в cms.config.js`);
  if (schema.type === 'single') return readJson(`${collection}.json`, opts);
  return readJson(`${collection}/${slug}.json`, opts);
}

/**
 * Список записей. Для folder берём index.json — он содержит только
 * indexFields и не требует загрузки каждой статьи.
 */
export async function getCollection(collection, opts) {
  const schema = cfg().collections[collection];
  if (!schema) throw new Error(`Коллекция «${collection}» не описана в cms.config.js`);
  if (schema.type === 'single') return readJson(`${collection}.json`, opts);

  const index = await readJson(`${collection}/index.json`, opts);
  if (Array.isArray(index)) return index;

  // index.json нет — собираем из файлов папки (только на сервере)
  if (!isServer) return [];
  const { readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  try {
    const dir = join(process.cwd(), cfg().github.dataDir, collection);
    const names = (await readdir(dir)).filter((n) => n.endsWith('.json') && n !== 'index.json');
    const items = await Promise.all(names.map((n) => readJson(`${collection}/${n}`, opts)));
    return items.filter(Boolean).map((item) => pickIndexFields(item, schema.indexFields));
  } catch {
    return [];
  }
}

/** Слаги всех записей — для prerender entries. */
export async function getCollectionSlugs(collection, opts) {
  const items = await getCollection(collection, opts);
  return items.map((i) => i.slug).filter(Boolean);
}

/** Запись в index.json: только indexFields + slug. */
export function pickIndexFields(item, indexFields = []) {
  const out = { slug: item.slug };
  for (const key of indexFields) {
    if (item[key] !== undefined) out[key] = item[key];
  }
  return out;
}

export { repoDataDir };
