/**
 * loader.js — изоморфное чтение контента.
 *
 * На сервере (prerender/SSR) читаем файлы из static/data через node:fs.
 * В браузере — fetch того же JSON с cache-busting, чтобы правка из админки
 * была видна сразу, без пересборки сайта.
 */

import { base } from '$app/paths';

let _config = null;

export function initLoader(config) {
  if (config) _config = config;
  return _config;
}

function cfg() {
  if (!_config) throw new Error('Git CMS: вызовите cms.initLoader(config) до чтения данных');
  return _config;
}

const isServer = typeof window === 'undefined';

/** 'static/data' → 'data' (то, что реально доступно на сайте) */
function publicDataDir() {
  return cfg().github.dataDir.replace(/^static\/?/, '').replace(/\/$/, '');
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

/** Прочитать JSON. Возвращает null, если файла нет. */
export async function readJson(relative, { fresh = false } = {}) {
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

  const url = publicUrl(relative);
  const res = await fetch(fresh ? `${url}?t=${Date.now()}` : url, { cache: 'no-store' });
  if (!res.ok) return null;
  return res.json();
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
export async function getCollectionSlugs(collection) {
  const items = await getCollection(collection);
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
