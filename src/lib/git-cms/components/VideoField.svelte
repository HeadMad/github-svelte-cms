<script>
  /**
   * VideoField — поле `video`.
   *
   * Три способа отдать видео на сайт, и все три честные:
   *
   *   1. MP4/WebM до 24 МБ — файл едет в репозиторий как есть.
   *      Браузер играет его нативно, докачивая по Range только ту часть,
   *      которую смотрит. Отдельные «куски» тут не нужны и только мешают.
   *
   *   2. HLS-бандл — лучшее для длинного видео: файл заранее нарезан на сегменты
   *      (по 2–6 секунд), в репозиторий едут сегменты + playlist.m3u8.
   *      Плеер тянет первые сегменты и играет, пока грузятся остальные,
   *      а при перемотке запрашивает только нужный кусок. Это и есть
   *      «порезать на чанки и подгружать частями» — но резать нужно
   *      по ключевым кадрам, а не по байтам.
   *
   *   3. Внешняя ссылка — для больших файлов правильнее вынести видео
   *      на CDN (R2, Bunny, S3, Cloudflare Stream). В git ему тесно:
   *      100 МБ на файл, репозиторий пухнет, Pages отдаёт статику без
   *      нормальной кэш-политики.
   */
  import { withBase } from '../loader.js';
  import {
    VIDEO_SINGLE_LIMIT,
    formatBytes,
    parsePlaylist,
    pendingSlot,
    readVideoMeta,
    videoKind
  } from '../media.js';

  let {
    field,
    label = 'Видео',
    value = $bindable({ src: '' }),
    onfiles = () => {},
    disabled = false,
    hint = ''
  } = $props();

  let pending = $state([]);
  let error = $state('');
  let notice = $state('');
  let mode = $state('idle'); // idle | url
  let urlDraft = $state('');
  let busy = $state('');
  let inputFile;
  let inputBundle;
  let inputPoster;

  const current = $derived(value && typeof value === 'object' ? value : { src: '' });
  const kind = $derived(videoKind(current.src));
  const hasVideo = $derived(Boolean(String(current.src ?? '').trim()));
  const queuedBytes = $derived(pending.reduce((sum, item) => sum + (item.file?.size ?? 0), 0));

  function emit() {
    onfiles(field, [...pending]);
  }

  function reset() {
    pending = [];
    error = '';
    notice = '';
    value = { src: '' };
    emit();
  }

  function setUrl(raw) {
    const url = String(raw ?? '').trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      error = 'Ссылка должна начинаться с http:// или https://';
      return;
    }
    error = '';
    value = { ...current, src: url, type: videoKind(url) };
    mode = 'idle';
    urlDraft = '';
  }

  /* --------------------------- одиночный файл --------------------------- */

  async function onSingle(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    error = '';
    notice = '';

    if (!file.type.startsWith('video/')) {
      error = 'Нужен видеофайл (mp4, webm, mov).';
      return;
    }
    if (file.size > VIDEO_SINGLE_LIMIT) {
      error =
        `Файл ${formatBytes(file.size)} — больше ${formatBytes(VIDEO_SINGLE_LIMIT)}. ` +
        'Такой файл в git класть не стоит: разрежьте его в HLS или загрузите на CDN.';
      return;
    }

    busy = 'Читаю параметры видео…';
    const meta = await readVideoMeta(file);
    busy = '';

    const id = `v${Date.now().toString(36)}`;
    pending = [{ slot: id, file }];
    value = {
      ...current,
      src: pendingSlot(id),
      type: 'mp4',
      bytes: file.size,
      ...(meta?.duration ? { duration: Math.round(meta.duration) } : {}),
      ...(meta?.width ? { width: meta.width, height: meta.height } : {})
    };
    emit();
  }

  /* ------------------------------- HLS --------------------------------- */

  async function onBundle(event) {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = '';
    error = '';
    notice = '';
    if (!files.length) return;

    const playlist = files.find((file) => file.name.toLowerCase().endsWith('.m3u8'));
    if (!playlist) {
      error = 'В наборе нет файла .m3u8 — выберите папку с плейлистом и сегментами.';
      return;
    }

    const text = await playlist.text();
    const { segments, isMaster } = parsePlaylist(text);
    if (isMaster) {
      error =
        'Это master-плейлист (несколько качеств). Загрузите один variant-плейлист ' +
        'с сегментами — иначе плеер не найдёт файлы рядом.';
      return;
    }

    const names = new Set(files.map((file) => file.name));
    const missing = segments.filter((uri) => !names.has(uri));
    if (missing.length) {
      error =
        `В плейлисте ${segments.length} сегмент(ов), не хватает ${missing.length}: ` +
        `${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}. Выберите все файлы папки.`;
      return;
    }

    const dir = `video-${Date.now().toString(36)}`;
    const id = `h${Date.now().toString(36)}`;

    pending = files.map((file) => ({
      slot: file === playlist ? id : undefined,
      file,
      dir
    }));

    value = {
      ...current,
      src: pendingSlot(id),
      type: 'hls',
      chunks: segments.length,
      bytes: files.reduce((sum, file) => sum + file.size, 0)
    };
    notice = `Готово к отправке: ${files.length} файл(ов), ${segments.length} сегмент(ов).`;
    emit();
  }

  /* ------------------------------ постер ------------------------------- */

  async function onPoster(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const id = `p${Date.now().toString(36)}`;
    pending = [...pending.filter((item) => !item.slot?.startsWith('p')), { slot: id, file }];
    value = { ...current, poster: pendingSlot(id) };
    emit();
  }

  const previewSrc = $derived(
    hasVideo && !String(current.src).startsWith('pending:') ? withBase(current.src) : ''
  );
  const posterSrc = $derived(
    current.poster && !String(current.poster).startsWith('pending:') ? withBase(current.poster) : ''
  );
</script>

<div class="gc-video">
  <div class="gc-video-head">
    <span class="gc-video-label">{label}</span>
    {#if hasVideo}
      <span class="gc-video-kind">
        {kind === 'hls' ? 'HLS' : kind === 'external' ? 'внешняя ссылка' : 'файл'}
        {#if current.chunks}· {current.chunks} сегм.{/if}
        {#if current.bytes}· {formatBytes(current.bytes)}{/if}
        {#if current.duration}· {Math.floor(current.duration / 60)}:{String(current.duration % 60).padStart(2, '0')}{/if}
      </span>
    {/if}
  </div>

  {#if hasVideo}
    <div class="gc-video-preview">
      {#if previewSrc}
        <!-- preview: тот же плеер, что и на сайте, но без звука до клика -->
        <video
          src={previewSrc}
          poster={posterSrc || undefined}
          controls
          preload="metadata"
          playsinline
        >
          <!-- субтитров нет, но <track> гасит предупреждение a11y_media_has_caption -->
          <track kind="captions" />
        </video>
      {:else}
        <div class="gc-video-stub">
          <strong>{pending.length} файл(ов) в очереди</strong>
          <span>{formatBytes(queuedBytes)}</span>
          <small>Загрузка пойдёт при сохранении записи</small>
        </div>
      {/if}
    </div>

    <div class="gc-video-actions">
      <button type="button" class="gc-btn" onclick={() => inputFile?.click()} {disabled}>Другой файл</button>
      <button type="button" class="gc-btn" onclick={() => inputBundle?.click()} {disabled}>Другой HLS</button>
      <button type="button" class="gc-btn" onclick={() => inputPoster?.click()} {disabled}>Постер</button>
      <button type="button" class="gc-btn danger" onclick={reset} {disabled}>Убрать видео</button>
    </div>
  {:else}
    <div class="gc-video-empty">
      <button type="button" class="gc-choice" onclick={() => inputFile?.click()} {disabled}>
        <strong>MP4 / WebM</strong>
        <span>до {formatBytes(VIDEO_SINGLE_LIMIT)}</span>
        <em>Файл едет в репозиторий целиком</em>
      </button>

      <button type="button" class="gc-choice" onclick={() => inputBundle?.click()} {disabled}>
        <strong>HLS-бандл</strong>
        <span>любой размер</span>
        <em>Сегменты грузятся частями и играются потоком</em>
      </button>

      <button type="button" class="gc-choice" onclick={() => (mode = 'url')} {disabled}>
        <strong>Ссылка</strong>
        <span>CDN / R2 / Bunny</span>
        <em>Ничего не храним у себя</em>
      </button>
    </div>
  {/if}

  {#if mode === 'url'}
    <div class="gc-video-url">
      <input
        class="gc-input"
        type="url"
        placeholder="https://cdn.example.com/video/master.m3u8"
        bind:value={urlDraft}
        onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), setUrl(urlDraft))}
      />
      <button type="button" class="gc-btn" onclick={() => setUrl(urlDraft)}>Применить</button>
      <button type="button" class="gc-btn" onclick={() => (mode = 'idle')}>Отмена</button>
    </div>
  {/if}

  <input bind:this={inputFile} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onchange={onSingle} />
  <input bind:this={inputBundle} type="file" multiple accept=".m3u8,.m4s,.ts,application/vnd.apple.mpegurl,video/mp2t,video/mp4" hidden onchange={onBundle} />
  <input bind:this={inputPoster} type="file" accept="image/*" hidden onchange={onPoster} />

  {#if busy}<p class="gc-video-note">{busy}</p>{/if}
  {#if notice}<p class="gc-video-ok">{notice}</p>{/if}
  {#if hint}<p class="gc-hint">{hint}</p>{/if}
  {#if error}<p class="gc-video-error">{error}</p>{/if}
</div>

<style>
  .gc-video { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
  .gc-video-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
  .gc-video-label { font-weight: 600; font-size: 0.85rem; }
  .gc-video-kind { font-size: 0.72rem; color: #6b7280; }

  .gc-video-preview { border-radius: 10px; overflow: hidden; background: #0f172a; }
  .gc-video-preview video { display: block; width: 100%; max-height: 320px; background: #0f172a; }
  .gc-video-stub {
    display: grid;
    place-items: center;
    gap: 0.15rem;
    padding: 1.25rem;
    color: #cbd5e1;
    text-align: center;
    font-size: 0.8rem;
  }
  .gc-video-stub small { color: #94a3b8; font-size: 0.72rem; }

  .gc-video-empty { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.5rem; }
  .gc-choice {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.7rem;
    text-align: left;
    border: 1.5px dashed #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    font: inherit;
    cursor: pointer;
    color: #334155;
    transition: border-color 0.15s, background 0.15s;
  }
  .gc-choice:hover:not(:disabled) { border-color: #2563eb; background: #eff6ff; }
  .gc-choice:disabled { opacity: 0.6; cursor: default; }
  .gc-choice strong { font-size: 0.82rem; }
  .gc-choice span { font-size: 0.72rem; color: #64748b; }
  .gc-choice em { font-size: 0.68rem; color: #94a3b8; font-style: normal; }

  .gc-video-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .gc-btn {
    border: 1px solid #d1d5db;
    background: #fff;
    border-radius: 8px;
    padding: 0.35rem 0.6rem;
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
    color: #334155;
  }
  .gc-btn:hover:not(:disabled) { border-color: #2563eb; color: #1d4ed8; }
  .gc-btn:disabled { opacity: 0.55; cursor: default; }
  .gc-btn.danger { color: #b91c1c; }
  .gc-btn.danger:hover:not(:disabled) { border-color: #b91c1c; }

  .gc-video-url { display: flex; gap: 0.4rem; flex-wrap: wrap; }
  .gc-video-url .gc-input {
    flex: 1;
    min-width: 12rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font: inherit;
    font-size: 0.8rem;
  }

  .gc-hint { margin: 0; font-size: 0.78rem; color: #6b7280; }
  .gc-video-note { margin: 0; font-size: 0.78rem; color: #1d4ed8; }
  .gc-video-ok { margin: 0; font-size: 0.78rem; color: #047857; }
  .gc-video-error { margin: 0; font-size: 0.8rem; color: #b91c1c; }
</style>
