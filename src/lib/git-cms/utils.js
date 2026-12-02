/** utils.js — чистые функции: слаги, валидация, сборка файлов для коммита. */

/** «Привет, мир!» → «privet-mir» с транслитерацией кириллицы. */
export function slugify(text) {
  const map = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya'
  };
  return String(text ?? '')
    .toLowerCase()
    .split('')
    .map((ch) => (map[ch] !== undefined ? map[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Безопасное имя файла: только латиница, цифры, дефис, точка. */
export function safeFileName(name) {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const stem = slugify(dot > 0 ? name.slice(0, dot) : name) || 'file';
  return ext ? `${stem}.${ext}` : stem;
}

/**
 * Привести значение поля `gallery` к массиву объектов.
 *
 * Допускается три вида записи (встречались и в ручных правках JSON):
 *   "/media/a.jpg"                                — строка
 *   { "src": "/media/a.jpg", "alt": "Подпись" }   — объект
 *   [ ... ]                                       — уже массив
 * Всё, что не содержит src, отбрасываем: пустой элемент ломает лайтбокс.
 */
export function normalizeGallery(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const out = [];
  for (const entry of list) {
    if (!entry) continue;
    const item = typeof entry === 'string' ? { src: entry } : { ...entry };
    const src = String(item.src ?? '').trim();
    if (!src) continue;
    const clean = { src };
    if (item.alt) clean.alt = String(item.alt).trim();
    if (item.thumb) clean.thumb = String(item.thumb).trim();
    if (Number(item.w) > 0) clean.w = Number(item.w);
    if (Number(item.h) > 0) clean.h = Number(item.h);
    out.push(clean);
  }
  return out;
}

/** Пустое значение поля `video`: src === '' означает «видео нет». */
export function emptyVideo() {
  return { src: '' };
}

/**
 * Привести значение поля `video` к объекту.
 *
 * Строка трактуется как адрес файла — так видео можно прописать в JSON руками,
 * не заводя структуру.
 */
export function normalizeVideo(value) {
  const raw = typeof value === 'string' ? { src: value } : value ?? {};
  const src = String(raw.src ?? '').trim();
  if (!src) return emptyVideo();
  const out = { src };
  if (raw.type) out.type = String(raw.type);
  if (raw.poster) out.poster = String(raw.poster).trim();
  if (raw.title) out.title = String(raw.title).trim();
  if (raw.caption) out.caption = String(raw.caption).trim();
  if (Number(raw.duration) > 0) out.duration = Number(raw.duration);
  if (Number(raw.width) > 0) out.width = Number(raw.width);
  if (Number(raw.height) > 0) out.height = Number(raw.height);
  if (Number(raw.bytes) > 0) out.bytes = Number(raw.bytes);
  if (Number(raw.chunks) > 0) out.chunks = Number(raw.chunks);
  return out;
}

/** Есть ли в значении поля реальное содержимое (для проверки обязательности). */
export function isMediaEmpty(field, value) {
  if (field.type === 'gallery') return !Array.isArray(value) || value.length === 0;
  if (field.type === 'video') return !value || !String(value.src ?? '').trim();
  return false;
}

export function emptyValues(schema) {
  const out = {};
  for (const field of schema.fields ?? []) {
    if (field.type === 'boolean') out[field.name] = false;
    else if (field.type === 'tags') out[field.name] = [];
    else if (field.type === 'gallery') out[field.name] = [];
    else if (field.type === 'video') out[field.name] = emptyVideo();
    else if (field.type === 'number') out[field.name] = '';
    else out[field.name] = '';
  }
  return out;
}

/** Проверка обязательных полей. Возвращает { ok, errors }. */
export function validate(schema, values) {
  const errors = {};
  for (const field of schema.fields ?? []) {
    const value = values[field.name];
    const empty =
      value === undefined ||
      value === null ||
      value === '' ||
      (Array.isArray(value) && value.length === 0);

    if (field.required && empty) {
      errors[field.name] = 'Обязательное поле';
      continue;
    }
    // gallery/video — это массив и объект, проверка на '' их не ловит
    if ((field.type === 'gallery' || field.type === 'video') && isMediaEmpty(field, value)) {
      if (field.required) errors[field.name] = 'Обязательное поле';
      continue;
    }
    if (field.type === 'number' && !empty && Number.isNaN(Number(value))) {
      errors[field.name] = 'Должно быть числом';
    }
    if (field.type === 'select' && !empty && field.options?.length && !field.options.includes(value)) {
      errors[field.name] = 'Недопустимое значение';
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/** Оставить только поля схемы (+ неизвестные ключи исходной записи, чтобы не терять данные). */
export function normalizeRecord(schema, values, original = {}) {
  const known = new Set((schema.fields ?? []).map((f) => f.name));
  const out = {};

  // сохраняем служебные/незнакомые ключи из исходного файла
  for (const key of Object.keys(original)) {
    if (!known.has(key)) out[key] = original[key];
  }

  for (const field of schema.fields ?? []) {
    let value = values[field.name];
    if (field.type === 'number') {
      value = value === '' || value === null || value === undefined ? null : Number(value);
    } else if (field.type === 'boolean') {
      value = Boolean(value);
    } else if (field.type === 'tags') {
      value = Array.isArray(value) ? value.filter(Boolean) : [];
    } else if (field.type === 'gallery') {
      value = normalizeGallery(value);
    } else if (field.type === 'video') {
      value = normalizeVideo(value);
    } else if (typeof value === 'string') {
      value = value.trim();
    } else {
      // значение не задано — пишем пустую строку, чтобы поле не исчезало из JSON
      value = value ?? '';
    }
    out[field.name] = value;
  }
  return out;
}

/** Сортировка записей: сначала новые (по date), записи без даты — в конце. */
export function sortByDateDesc(items) {
  return [...items].sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return new Date(b.date) - new Date(a.date);
  });
}

export function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Найти неиспользуемые медиафайлы (orphaned media).
 *
 * @param {Array<{name: string, path?: string}>} files — содержимое mediaDir из GitHub API
 * @param {string[]} sources — тексты всех JSON-файлов коллекций (как они лежат в репозитории)
 * @param {{ publicMediaUrl?: string }} [opts]
 * @returns {Array<{name: string, path?: string}>} файлы, на которые нет ни одной ссылки
 *
 * Сравнение идёт по имени файла: в JSON картинка записана как `/media/photo.png`,
 * поэтому достаточно подстроки. Дополнительно проверяем percent-encoding —
 * кириллицу в URL браузер кодирует, и имя в JSON может отличаться от имени в git.
 */
export function findOrphanedMedia(files, sources, { publicMediaUrl = '/media' } = {}) {
  const haystack = (Array.isArray(sources) ? sources : []).join('\n');
  const list = Array.isArray(files) ? files : [];

  return list.filter((file) => {
    const name = typeof file === 'string' ? file : file?.name;
    if (!name) return false;
    const variants = new Set([name, encodeURIComponent(name), `${publicMediaUrl}/${name}`]);
    for (const variant of variants) {
      if (haystack.includes(variant)) return false;
    }
    return true;
  });
}
