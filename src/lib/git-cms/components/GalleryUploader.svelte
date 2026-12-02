<script>
  /**
   * GalleryUploader — поле `gallery`: несколько фотографий в одной записи.
   *
   * Умеет:
   *   • принимать пачкой (выбор файлов или drag&drop нескольких сразу);
   *   • показывать миниатюру, которую делает браузер ещё до загрузки
   *     (в репозиторий едет отдельный файл ~40 КБ вместо оригинала на 4 МБ);
   *   • читать реальные ширину/высоту — чтобы на сайте не прыгала вёрстка;
   *   • менять порядок и удалять отдельные фото.
   *
   * Пока файл не загружен, в значении лежит заглушка `pending:<id>`.
   * saveItem (actions.js) подменяет её на настоящий URL при коммите.
   */
  import { withBase } from '../loader.js';
  import { pendingId, pendingSlot, prepareImage } from '../media.js';

  let {
    field,
    label = 'Фотографии',
    value = $bindable([]),
    onfiles = () => {},
    disabled = false,
    max = 24,
    hint = ''
  } = $props();

  const MAX_BYTES = 12 * 1024 * 1024;

  let pending = $state([]);
  let error = $state('');
  let dragging = $state(false);
  let busy = $state(false);
  let input;

  const items = $derived(Array.isArray(value) ? value : []);

  function emit() {
    onfiles(field, [...pending]);
  }

  function move(index, delta) {
    const next = [...items];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    value = next;
  }

  function remove(index) {
    const item = items[index];
    // Если фото ещё не загружено, убираем и его файл из очереди отправки.
    pending = pending.filter((entry) => entry.slot !== item?.src?.replace('pending:', '') && entry.slot !== item?.src);
    const next = items.filter((_, i) => i !== index);
    value = next;
    emit();
  }

  async function accept(fileList) {
    error = '';
    const files = [...(fileList ?? [])];
    if (!files.length) return;

    const room = max - items.length;
    if (room <= 0) {
      error = `Достигнут лимит — ${max} фото в записи.`;
      return;
    }

    busy = true;
    const added = [];
    const queued = [];

    for (const file of files.slice(0, room)) {
      if (!file.type.startsWith('image/')) {
        error = 'Часть файлов пропущена: нужны изображения (jpg, png, webp, avif…).';
        continue;
      }
      if (file.size > MAX_BYTES) {
        error = `Файл «${file.name}» больше ${(MAX_BYTES / 1024 / 1024).toFixed(0)} МБ — сожмите его.`;
        continue;
      }

      const id = `${Date.now().toString(36)}${added.length}`;
      const prepared = await prepareImage(file);
      const item = { src: pendingSlot(id), alt: '' };

      if (prepared?.width) {
        item.w = prepared.width;
        item.h = prepared.height;
      }
      if (prepared?.bytes) {
        const thumbId = `${id}t`;
        queued.push({
          slot: thumbId,
          file: new File([prepared.bytes], 'thumb.jpg', { type: 'image/jpeg' })
        });
        item.thumb = pendingSlot(thumbId);
      }

      queued.unshift({ slot: id, file });
      added.push(item);
    }

    if (files.length > room) error = `Добавлены первые ${room} — больше в запись не влезает.`;

    pending = [...pending, ...queued];
    value = [...items, ...added];
    emit();
    busy = false;
  }

  function onDrop(event) {
    event.preventDefault();
    dragging = false;
    if (!disabled) accept(event.dataTransfer?.files);
  }

  function onInput(event) {
    accept(event.currentTarget.files);
    event.currentTarget.value = '';
  }

  function preview(item) {
    const src = item.thumb ?? item.src;
    return src && !String(src).startsWith('pending:') ? withBase(src) : '';
  }
</script>

<div class="gc-gallery" class:gc-wide={true}>
  <div class="gc-gallery-head">
    <span class="gc-gallery-label">{label}</span>
    <span class="gc-gallery-count">{items.length}{max ? ` / ${max}` : ''}</span>
  </div>

  <div class="gc-gallery-grid">
    {#each items as item, index (item.src)}
      <div class="gc-shot">
        <div class="gc-shot-frame">
          {#if preview(item)}
            <img src={preview(item)} alt={item.alt ?? ''} loading="lazy" decoding="async" />
          {:else}
            <span class="gc-shot-pending">{busy || String(item.src).startsWith('pending:') ? 'готовится…' : 'нет файла'}</span>
          {/if}

          <div class="gc-shot-tools">
            <button type="button" title="Левее" aria-label="Переместить левее" onclick={() => move(index, -1)} disabled={disabled || index === 0}>←</button>
            <button type="button" title="Правее" aria-label="Переместить правее" onclick={() => move(index, 1)} disabled={disabled || index === items.length - 1}>→</button>
            <button type="button" title="Удалить" aria-label="Удалить фото" class="danger" onclick={() => remove(index)} {disabled}>×</button>
          </div>

          {#if index === 0}<span class="gc-shot-badge">обложка</span>{/if}
        </div>

        <input
          class="gc-shot-alt"
          type="text"
          placeholder="Подпись (alt)"
          value={item.alt ?? ''}
          oninput={(e) => {
            const next = [...items];
            next[index] = { ...item, alt: e.currentTarget.value };
            value = next;
          }}
          {disabled}
        />
      </div>
    {/each}

    {#if items.length < max}
      <button
        type="button"
        class="gc-add"
        class:dragging
        {disabled}
        ondragover={(e) => {
          e.preventDefault();
          dragging = true;
        }}
        ondragleave={() => (dragging = false)}
        ondrop={onDrop}
        onclick={() => input?.click()}
      >
        <span class="gc-add-plus">＋</span>
        <span class="gc-add-text">Добавить фото</span>
        <span class="gc-add-sub">можно несколько сразу</span>
      </button>
    {/if}
  </div>

  <input bind:this={input} type="file" accept="image/*" multiple hidden onchange={onInput} />

  {#if pending.length}
    <p class="gc-gallery-queue">К загрузке: {pending.length} файл(ов)</p>
  {/if}
  {#if hint}<p class="gc-hint">{hint}</p>{/if}
  {#if error}<p class="gc-gallery-error">{error}</p>{/if}
</div>

<style>
  .gc-gallery { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
  .gc-gallery-head { display: flex; align-items: baseline; justify-content: space-between; }
  .gc-gallery-label { font-weight: 600; font-size: 0.85rem; }
  .gc-gallery-count { font-size: 0.75rem; color: #6b7280; font-variant-numeric: tabular-nums; }

  .gc-gallery-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0.6rem;
  }

  .gc-shot { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
  .gc-shot-frame {
    position: relative;
    aspect-ratio: 4 / 3;
    border-radius: 10px;
    overflow: hidden;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
  }
  .gc-shot-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .gc-shot-pending {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: #94a3b8;
    font-size: 0.75rem;
  }
  .gc-shot-tools {
    position: absolute;
    inset: auto 0 0 0;
    display: flex;
    gap: 0.2rem;
    padding: 0.3rem;
    background: linear-gradient(transparent, rgba(15, 23, 42, 0.65));
    opacity: 0;
    transition: opacity 0.15s;
  }
  .gc-shot-frame:hover .gc-shot-tools,
  .gc-shot-frame:focus-within .gc-shot-tools { opacity: 1; }
  @media (hover: none) { .gc-shot-tools { opacity: 1; } }
  .gc-shot-tools button {
    border: 0;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.9);
    color: #0f172a;
    font: inherit;
    font-size: 0.8rem;
    line-height: 1;
    padding: 0.25rem 0.4rem;
    cursor: pointer;
  }
  .gc-shot-tools button:disabled { opacity: 0.4; cursor: default; }
  .gc-shot-tools button.danger { margin-left: auto; color: #b91c1c; }
  .gc-shot-badge {
    position: absolute;
    top: 0.3rem;
    left: 0.3rem;
    background: rgba(37, 99, 235, 0.92);
    color: #fff;
    font-size: 0.65rem;
    letter-spacing: 0.02em;
    padding: 0.1rem 0.35rem;
    border-radius: 5px;
  }
  .gc-shot-alt {
    width: 100%;
    box-sizing: border-box;
    padding: 0.3rem 0.45rem;
    border: 1px solid #d1d5db;
    border-radius: 7px;
    font: inherit;
    font-size: 0.75rem;
    background: #fff;
    color: inherit;
  }
  .gc-shot-alt:focus { outline: 2px solid #2563eb26; border-color: #2563eb; }

  .gc-add {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.15rem;
    aspect-ratio: 4 / 3;
    border: 1.5px dashed #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    color: #64748b;
    font: inherit;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s, color 0.15s;
  }
  .gc-add:hover:not(:disabled),
  .gc-add.dragging { border-color: #2563eb; background: #eff6ff; color: #1d4ed8; }
  .gc-add:disabled { cursor: default; opacity: 0.6; }
  .gc-add-plus { font-size: 1.4rem; line-height: 1; }
  .gc-add-text { font-size: 0.8rem; font-weight: 600; }
  .gc-add-sub { font-size: 0.68rem; }

  .gc-gallery-queue { margin: 0; font-size: 0.75rem; color: #1d4ed8; }
  .gc-hint { margin: 0; font-size: 0.78rem; color: #6b7280; }
  .gc-gallery-error { margin: 0; font-size: 0.8rem; color: #b91c1c; }
</style>
