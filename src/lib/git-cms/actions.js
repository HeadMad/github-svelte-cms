/**
 * actions.js — запись контента в репозиторий.
 *
 * Одно сохранение = один коммит: картинки + JSON записи + index.json.
 * Роль «author» (защищённая ветка) уходит в черновик-ветку и PR.
 */

import { pickIndexFields } from './loader.js';
import { findOrphanedMedia, normalizeRecord, safeFileName, slugify, sortByDateDesc, validate } from './utils.js';

function schemaOf(config, collection) {
  const schema = config.collections[collection];
  if (!schema) throw new Error(`Коллекция «${collection}» не описана в cms.config.js`);
  return schema;
}

function json(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

/** Текущий index.json из репозитория (не из кэша браузера). */
async function readIndex(client, config, collection) {
  const path = `${config.github.dataDir}/${collection}/index.json`;
  const file = await client.getTextFile(path).catch(() => null);
  if (!file?.text) return [];
  try {
    const parsed = JSON.parse(file.text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Отправить файлы: напрямую в ветку или черновиком.
 * @returns {Promise<{draft: boolean, prUrl?: string, message: string}>}
 */
async function write(client, { files, message, title, role }) {
  // files — массив или builder () => массив (см. GitHubClient.commitFiles: builder вызывается заново при повторе)
  if (role === 'author') {
    const resolved = typeof files === 'function' ? await files() : files;
    const res = await client.createDraft({ files: resolved, message, title });
    return {
      draft: true,
      prUrl: res.prUrl,
      prNumber: res.prNumber,
      message: `Черновик создан (ветка ${res.branch}). Публикация — после одобрения PR.`
    };
  }
  await client.commitFiles(files, message);
  return { draft: false, message: 'Сохранено. Сайт обновится после деплоя.' };
}

/**
 * Создать или обновить запись коллекции.
 * media: [{ field, name, bytes: Uint8Array }]
 */
export async function saveItem({
  client,
  config,
  collection,
  values,
  original = {},
  media = [],
  role = 'editor'
}) {
  const schema = schemaOf(config, collection);
  if (schema.type !== 'folder') throw new Error('saveItem используется только для коллекций типа folder');

  const { ok } = validate(schema, values);
  if (!ok) throw new Error('Проверьте обязательные поля');

  const slug = original.slug || slugify(values.slug || '') || slugify(values.title || '');
  if (!slug) throw new Error('Не удалось построить slug: заполните заголовок');

  const record = normalizeRecord(schema, values, original);
  record.slug = slug;

  const files = [];

  for (const item of media) {
    const name = `${Date.now().toString(36)}-${safeFileName(item.name)}`;
    files.push({ path: `${config.github.mediaDir}/${name}`, content: item.bytes });
    record[item.field] = `${config.github.publicMediaUrl}/${name}`;
  }

  files.push({
    path: `${config.github.dataDir}/${collection}/${slug}.json`,
    content: json(record)
  });

  // index.json перечитывается ИЗ ВЕТКИ при каждой попытке коммита (builder), а не один раз до записи:
  // так при конфликте повтор не затирает чужие правки.
  const indexFile = async () => {
    const index = await readIndex(client, config, collection);
    const entry = pickIndexFields(record, schema.indexFields ?? []);
    const nextIndex = sortByDateDesc([...index.filter((e) => e.slug !== slug), entry]);
    return { path: `${config.github.dataDir}/${collection}/index.json`, content: json(nextIndex) };
  };

  const existed = Boolean(original.slug);
  return write(client, {
    files: async () => [...files, await indexFile()],
    role,
    message: existed ? `cms: обновлена запись «${record.title ?? slug}»` : `cms: добавлена запись «${record.title ?? slug}»`,
    title: existed ? `Обновление: ${record.title ?? slug}` : `Новая запись: ${record.title ?? slug}`
  });
}

/** Удалить запись: сам файл + строку в index.json (одним коммитом). */
export async function deleteItem({ client, config, collection, item, role = 'editor' }) {
  const schema = schemaOf(config, collection);
  if (schema.type !== 'folder') throw new Error('deleteItem используется только для folder');

  const slug = item.slug;
  if (!slug) throw new Error('У записи нет slug');

  // index.json читается заново на каждой попытке коммита (см. GitHubClient.commitFiles)
  const files = async () => {
    const index = await readIndex(client, config, collection);
    const nextIndex = index.filter((e) => e.slug !== slug);
    return [
      { path: `${config.github.dataDir}/${collection}/${slug}.json`, content: null },
      { path: `${config.github.dataDir}/${collection}/index.json`, content: json(nextIndex) }
    ];
  };

  return write(client, {
    files,
    role,
    message: `cms: удалена запись «${item.title ?? slug}»`,
    title: `Удаление: ${item.title ?? slug}`
  });
}

/** Сохранить single-коллекцию (настройки, страница «О нас»). */
export async function saveSingle({ client, config, collection, values, original = {}, media = [], role = 'editor' }) {
  const schema = schemaOf(config, collection);
  const { ok } = validate(schema, values);
  if (!ok) throw new Error('Проверьте обязательные поля');

  const record = normalizeRecord(schema, values, original);
  const files = [];

  for (const item of media) {
    const name = `${Date.now().toString(36)}-${safeFileName(item.name)}`;
    files.push({ path: `${config.github.mediaDir}/${name}`, content: item.bytes });
    record[item.field] = `${config.github.publicMediaUrl}/${name}`;
  }

  files.push({ path: `${config.github.dataDir}/${collection}.json`, content: json(record) });

  return write(client, {
    files,
    role,
    message: `cms: обновлены «${schema.label}»`,
    title: `Обновление: ${schema.label}`
  });
}

/** Слить черновик (admin/editor). */
export async function publishDraft({ client, number }) {
  await client.mergePullRequest(number);
  return 'Черновик слит в ветку публикации.';
}

/* ------------------------------------------------------------------ */
/* Медиатека: поиск и удаление неиспользуемых файлов                   */
/* ------------------------------------------------------------------ */

/** Все JSON-файлы контента как текст — для поиска ссылок на медиа. */
async function readAllContent(client, config) {
  const { dataDir } = config.github;
  const texts = [];

  for (const [name, schema] of Object.entries(config.collections ?? {})) {
    if (schema.type === 'single') {
      const file = await client.getTextFile(`${dataDir}/${name}.json`).catch(() => null);
      if (file?.text) texts.push(file.text);
      continue;
    }
    const entries = await client.listDir(`${dataDir}/${name}`).catch(() => []);
    for (const entry of entries) {
      if (entry.type !== 'file' || !entry.name.endsWith('.json')) continue;
      const file = await client.getTextFile(entry.path).catch(() => null);
      if (file?.text) texts.push(file.text);
    }
  }

  return texts;
}

/**
 * Просканировать медиатеку: какие файлы используются, какие — нет.
 * Ничего не меняет в репозитории.
 */
export async function scanMedia({ client, config }) {
  const { mediaDir, publicMediaUrl } = config.github;
  if (!mediaDir) return { files: [], orphans: [], used: 0 };

  const files = (await client.listDir(mediaDir).catch(() => [])).filter((e) => e.type === 'file');
  const texts = await readAllContent(client, config);
  const orphans = findOrphanedMedia(files, texts, { publicMediaUrl });

  return { files, orphans, used: files.length - orphans.length };
}

/**
 * Удалить неиспользуемые медиафайлы ОДНИМ коммитом.
 * Автор (защищённая ветка) получает черновик-PR, как и при обычном сохранении.
 */
export async function cleanupMedia({ client, config, orphans, role = 'editor' }) {
  const list = orphans ?? (await scanMedia({ client, config })).orphans;
  if (!list.length) return { deleted: [], draft: false, message: 'Неиспользуемых файлов нет.' };

  const files = list.map((file) => ({ path: file.path, content: null }));
  const result = await write(client, {
    files,
    role,
    message: `cms: очистка медиатеки (−${files.length})`,
    title: `Очистка медиатеки: ${files.length} файл(ов)`
  });

  return {
    ...result,
    deleted: list.map((f) => f.name),
    message: `${result.message} Удалено файлов: ${files.length}.`
  };
}
