/**
 * media.js — всё, что превращает выбранные пользователем файлы в контент CMS.
 *
 * Три задачи:
 *   1. «Слоты» (pending:<id>) — форма знает, что файл ещё не загружен, а запись
 *      уже содержит место под него. saveItem подменяет слот на публичный URL.
 *   2. Планирование чанков для видео: один большой файл режем на куски,
 *      чтобы не упираться в лимиты GitHub и показывать прогресс.
 *   3. Браузерная подготовка картинок: размеры (против скачков вёрстки)
 *      и миниатюры для сетки галереи.
 *
 * Чистые функции (planChunks, resolvePending, videoKind, …) не трогают DOM
 * и покрыты тестами в test/media.test.js.
 */

/* ------------------------------------------------------------------ */
/* Слоты                                                              */
/* ------------------------------------------------------------------ */

export const PENDING_PREFIX = 'pending:';

/** Значение-заглушка, которое лежит в JSON до загрузки файла. */
export function pendingSlot(id) {
  return PENDING_PREFIX + String(id);
}

export function isPending(value) {
  return typeof value === 'string' && value.startsWith(PENDING_PREFIX);
}

export function pendingId(value) {
  return isPending(value) ? value.slice(PENDING_PREFIX.length) : '';
}

/**
 * Рекурсивно заменить все `pending:<id>` в записи на реальные URL.
 *
 * Так один и тот же механизм обслуживает и поле `image`, и массив `gallery`,
 * и `video.poster` — не нужно знать структуру поля наперёд.
 *
 * @param {unknown} node — значение любого типа (строка, массив, объект)
 * @param {Map<string, string> | Record<string, string>} urls — id → публичный URL
 * @returns {unknown} копия с подставленными URL
 */
export function resolvePending(node, urls) {
  const get = (id) =>
    urls instanceof Map ? urls.get(id) : urls && typeof urls === 'object' ? urls[id] : undefined;

  if (typeof node === 'string') {
    if (!isPending(node)) return node;
    const url = get(pendingId(node));
    return url ?? node; // неразрешённый слот остаётся как есть — вызывающий заметит
  }
  if (Array.isArray(node)) return node.map((item) => resolvePending(item, urls));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(node)) out[key] = resolvePending(value, urls);
    return out;
  }
  return node;
}

/** Остались ли в записи незаполненные слоты (значит, файл не загрузился). */
export function findUnresolvedPending(node, found = []) {
  if (typeof node === 'string') {
    if (isPending(node)) found.push(node);
  } else if (Array.isArray(node)) {
    for (const item of node) findUnresolvedPending(item, found);
  } else if (node && typeof node === 'object') {
    for (const value of Object.values(node)) findUnresolvedPending(value, found);
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* Чанки                                                              */
/* ------------------------------------------------------------------ */

/** Размер куска при загрузке видео (GitHub принимает blob до 100 МБ, но один запрос на 100 МБ — плохая идея). */
export const VIDEO_CHUNK_BYTES = 8 * 1024 * 1024;

/** До этого размера видео грузим одним файлом: резать смысла нет, только больше запросов. */
export const VIDEO_SINGLE_LIMIT = 24 * 1024 * 1024;

/**
 * Нарезать размер на куски.
 *
 * @param {number} size — полный размер файла в байтах
 * @param {number} [chunkSize]
 * @returns {Array<{index: number, offset: number, end: number, size: number}>}
 */
export function planChunks(size, chunkSize = VIDEO_CHUNK_BYTES) {
  const total = Math.max(0, Math.floor(Number(size) || 0));
  const step = Math.max(1, Math.floor(Number(chunkSize) || 1));
  const chunks = [];
  for (let offset = 0, index = 0; offset < total; offset += step, index++) {
    const end = Math.min(offset + step, total);
    chunks.push({ index, offset, end, size: end - offset });
  }
  return chunks;
}

/** Имя файла куска: part-000.bin — так сортировка в дереве git совпадает с порядком видео. */
export function chunkName(index, ext = 'bin') {
  return `part-${String(index).padStart(3, '0')}.${ext}`;
}

/**
 * Имя сегмента HLS: стандартные пять цифр, как ждёт большинство упаковщиков.
 */
export function segmentName(index, ext = 'm4s') {
  return `seg${String(index).padStart(5, '0')}.${ext}`;
}

/* ------------------------------------------------------------------ */
/* Видео: тип источника                                               */
/* ------------------------------------------------------------------ */

const EXTENSIONS = {
  mp4: 'mp4',
  m4v: 'mp4',
  webm: 'webm',
  mov: 'mp4',
  m3u8: 'hls',
  m4s: 'hls'
};

/**
 * Определить способ воспроизведения по адресу.
 *
 * - `hls` — плейлист .m3u8: плеер тянет только нужные сегменты (так и работает «подгрузка частями»).
 * - `mp4` — обычный файл: нативный <video> берёт его Range-запросами, скачивая по мере просмотра.
 * - `external` — чужой домен (R2, Bunny, Mux, YouTube-подобные CDN): отдаём как есть.
 */
export function videoKind(src) {
  const value = String(src ?? '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return 'external';
  const clean = value.split(/[?#]/)[0];
  const ext = clean.slice(clean.lastIndexOf('.') + 1).toLowerCase();
  return EXTENSIONS[ext] ?? 'mp4';
}

/* ------------------------------------------------------------------ */
/* HLS                                                                */
/* ------------------------------------------------------------------ */

/**
 * Разобрать содержимое .m3u8 и вернуть список сегментов.
 *
 * Нужно для проверки перед загрузкой: плеер молча сломается, если в репозиторий
 * уехали не все сегменты или имена не совпали. Строки, начинающиеся с #EXT-X-…,
 * и пустые строки пропускаем — значение имеет только URI.
 *
 * @param {string} text — содержимое плейлиста
 * @returns {{ segments: string[], isMaster: boolean }}
 */
export function parsePlaylist(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const segments = [];
  let isMaster = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXT-X-STREAM-INF')) {
      isMaster = true;
      continue;
    }
    if (line.startsWith('#')) {
      if (/^#EXT-X-(ENDLIST|TARGETDURATION|MEDIA-SEQUENCE|VERSION)/.test(line)) continue;
      continue;
    }
    // Ключи (EXT-X-KEY) могут нести URI, но это отдельная строка-атрибут, её не трогаем.
    if (/^https?:\/\//i.test(line)) {
      segments.push(line);
      continue;
    }
    segments.push(line);
  }

  return { segments, isMaster };
}

/* ------------------------------------------------------------------ */
/* Размеры и миниатюры (только браузер)                               */
/* ------------------------------------------------------------------ */

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} Б`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} КБ`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} МБ`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} ГБ`;
}

const THUMB_MAX = 720;

/**
 * Прочитать ширину/высоту картинки и заодно сделать миниатюру для сетки.
 *
 * Ширина и высота нужны, чтобы <img> резервировал место до загрузки —
 * без этого галерея «прыгает» при появлении каждой картинки (CLS).
 *
 * @param {File|Blob} file
 * @returns {Promise<{width: number, height: number, bytes: Uint8Array|null, type: string}|null>}
 */
export async function prepareImage(file) {
  if (typeof document === 'undefined' || !file) return null;
  const type = String(file.type ?? '');
  // SVG и GIF не пережимаем: первый векторный, второй анимированный.
  if (!type.startsWith('image/') || type === 'image/svg+xml' || type === 'image/gif') {
    return null;
  }

  const bitmap = await loadBitmap(file);
  if (!bitmap) return null;

  const { width, height } = bitmap;
  let bytes = null;

  try {
    const scale = Math.min(1, THUMB_MAX / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, w, h);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
      if (blob) bytes = new Uint8Array(await blob.arrayBuffer());
    }
  } catch {
    bytes = null; // canvas «испорчен» (CORS/приватный режим) — живём без миниатюры
  } finally {
    bitmap.close?.();
  }

  return { width, height, bytes, type };
}

/** Длительность видео, если браузер может её узнать без полной загрузки. */
export async function readVideoMeta(file) {
  if (typeof document === 'undefined' || !file) return null;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const el = document.createElement('video');
      el.preload = 'metadata';
      el.muted = true;
      const done = (value) => {
        el.removeAttribute('src');
        el.load?.();
        resolve(value);
      };
      el.onloadedmetadata = () =>
        done({ duration: el.duration, width: el.videoWidth, height: el.videoHeight });
      el.onerror = () => done(null);
      setTimeout(() => done(null), 8000);
      el.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadBitmap(file) {
  try {
    if (typeof createImageBitmap === 'function') return await createImageBitmap(file);
  } catch {
    /* ниже пробуем через <img> */
  }
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}
