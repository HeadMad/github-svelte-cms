<script>
  import { renderMarkdown } from '../markdown.js';
  import GalleryUploader from './GalleryUploader.svelte';
  import MediaUploader from './MediaUploader.svelte';
  import VideoField from './VideoField.svelte';

  let {
    schema,
    values = $bindable({}),
    errors = {},
    media = {},
    onmedia = () => {},
    onslots = () => {},
    disabled = false
  } = $props();

  const fields = $derived(schema?.fields ?? []);

  // Черновики для поля tags: текст, который ещё не превращён в тег
  let tagDraft = $state({});

  // Вкладка markdown-поля: 'write' | 'preview'
  let mdView = $state({});
  // Ссылки на textarea — нужны, чтобы вставить разметку в позицию курсора
  let mdEl = {};

  function addTag(name, raw) {
    const tag = String(raw ?? '').trim().replace(/,$/, '');
    if (!tag) return;
    const list = Array.isArray(values[name]) ? values[name] : [];
    if (!list.includes(tag)) values[name] = [...list, tag];
    tagDraft[name] = '';
  }

  function removeTag(name, tag) {
    values[name] = (values[name] ?? []).filter((t) => t !== tag);
  }

  function onTagKey(event, name) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTag(name, event.currentTarget.value);
    } else if (event.key === 'Backspace' && !event.currentTarget.value) {
      const list = values[name] ?? [];
      if (list.length) removeTag(name, list[list.length - 1]);
    }
  }

  /** Обернуть выделение в маркдаун-разметку или вставить шаблон в курсор. */
  function wrap(name, before, after = before, placeholder = 'текст') {
    const el = mdEl[name];
    if (!el || disabled) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const current = String(values[name] ?? '');
    const selected = current.slice(start, end) || placeholder;
    values[name] = `${current.slice(0, start)}${before}${selected}${after}${current.slice(end)}`;
    mdView[name] = 'write';
    // возвращаем курсор/выделение после обновления значения
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  /** Заголовок ставится с начала строки. */
  function heading(name, level) {
    const el = mdEl[name];
    if (!el || disabled) return;
    const current = String(values[name] ?? '');
    const start = el.selectionStart ?? 0;
    const lineStart = current.lastIndexOf('\n', Math.max(start - 1, 0)) + 1;
    const hashes = '#'.repeat(level) + ' ';
    values[name] = `${current.slice(0, lineStart)}${hashes}${current.slice(lineStart)}`;
    mdView[name] = 'write';
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + hashes.length, start + hashes.length);
    });
  }

  const TOOLBAR = [
    { title: 'Жирный', label: 'B', run: (n) => wrap(n, '**', '**') },
    { title: 'Курсив', label: 'I', run: (n) => wrap(n, '_', '_') },
    { title: 'Заголовок 2', label: 'H2', run: (n) => heading(n, 2) },
    { title: 'Заголовок 3', label: 'H3', run: (n) => heading(n, 3) },
    { title: 'Список', label: '••', run: (n) => wrap(n, '\n- ', '', 'пункт') },
    { title: 'Ссылка', label: '🔗', run: (n) => wrap(n, '[', '](https://)') },
    { title: 'Картинка', label: '🖼', run: (n) => wrap(n, '![', '](/media/file.png)') },
    { title: 'Код', label: '</>', run: (n) => wrap(n, '`', '`', 'code') },
    { title: 'Цитата', label: '»', run: (n) => wrap(n, '\n> ', '', 'цитата') }
  ];
</script>

<div class="gc-fields">
  {#each fields as field (field.name)}
    {@const id = `gc-f-${field.name}`}
    {@const invalid = Boolean(errors[field.name])}

    <div
      class="gc-field"
      class:gc-wide={['textarea', 'markdown', 'image', 'gallery', 'video'].includes(field.type)}
    >
      {#if field.type === 'boolean'}
        <label class="gc-check" for={id}>
          <input id={id} type="checkbox" bind:checked={values[field.name]} {disabled} />
          <span>{field.label}</span>
        </label>
      {:else if field.type === 'image'}
        <MediaUploader
          field={field.name}
          label={field.label}
          value={values[field.name] ?? ''}
          file={media[field.name] ?? null}
          onchange={(name, file) => {
            onmedia(name, file);
            if (!file) values[name] = '';
          }}
        />
      {:else if field.type === 'gallery'}
        <GalleryUploader
          field={field.name}
          label={field.label}
          bind:value={values[field.name]}
          onfiles={onslots}
          max={field.max ?? 24}
          hint={field.hint ?? ''}
          {disabled}
        />
        {#if invalid}<p class="gc-invalid">{errors[field.name]}</p>{/if}
      {:else if field.type === 'video'}
        <VideoField
          field={field.name}
          label={field.label}
          bind:value={values[field.name]}
          onfiles={onslots}
          hint={field.hint ?? ''}
          {disabled}
        />
        {#if invalid}<p class="gc-invalid">{errors[field.name]}</p>{/if}
      {:else}
        <label class="gc-label" for={id}>
          {field.label}
          {#if field.required}<span class="gc-req" aria-hidden="true">*</span>{/if}
        </label>

        {#if field.type === 'markdown'}
          <div class="gc-md">
            <div class="gc-md-bar">
              <div class="gc-md-tools">
                {#each TOOLBAR as btn (btn.title)}
                  <button
                    type="button"
                    class="gc-md-btn"
                    title={btn.title}
                    aria-label={btn.title}
                    onclick={() => btn.run(field.name)}
                    {disabled}
                  >
                    {btn.label}
                  </button>
                {/each}
              </div>
              <div class="gc-md-tabs" role="tablist" aria-label="Режим редактора">
                <button
                  type="button"
                  role="tab"
                  class:active={(mdView[field.name] ?? 'write') === 'write'}
                  aria-selected={(mdView[field.name] ?? 'write') === 'write'}
                  onclick={() => (mdView[field.name] = 'write')}
                >
                  Редактор
                </button>
                <button
                  type="button"
                  role="tab"
                  class:active={mdView[field.name] === 'preview'}
                  aria-selected={mdView[field.name] === 'preview'}
                  onclick={() => (mdView[field.name] = 'preview')}
                >
                  Предпросмотр
                </button>
              </div>
            </div>

            {#if (mdView[field.name] ?? 'write') === 'write'}
              <textarea
                id={id}
                class="gc-input gc-textarea mono"
                rows={16}
                bind:this={mdEl[field.name]}
                bind:value={values[field.name]}
                placeholder={field.placeholder ?? ''}
                {disabled}
              ></textarea>
            {:else}
              <div class="gc-md-preview">
                {#if String(values[field.name] ?? '').trim()}
                  <!-- renderMarkdown чистит HTML через DOMPurify, поэтому {@html} здесь безопасен -->
                  {@html renderMarkdown(values[field.name] ?? '')}
                {:else}
                  <p class="gc-hint">Пока пусто — напишите что-нибудь в редакторе.</p>
                {/if}
              </div>
            {/if}
          </div>
        {:else if field.type === 'textarea'}
          <textarea
            id={id}
            class="gc-input gc-textarea"
            rows={3}
            bind:value={values[field.name]}
            placeholder={field.placeholder ?? ''}
            {disabled}
          ></textarea>
        {:else if field.type === 'number'}
          <input
            id={id}
            class="gc-input"
            type="number"
            min={field.min}
            max={field.max}
            bind:value={values[field.name]}
            {disabled}
          />
        {:else if field.type === 'date'}
          <input id={id} class="gc-input" type="date" bind:value={values[field.name]} {disabled} />
        {:else if field.type === 'select'}
          <select id={id} class="gc-input" bind:value={values[field.name]} {disabled}>
            <option value="">—</option>
            {#each field.options ?? [] as option}
              <option value={option}>{option}</option>
            {/each}
          </select>
        {:else if field.type === 'tags'}
          <div class="gc-tags">
            {#each values[field.name] ?? [] as tag}
              <span class="gc-chip">
                {tag}
                <button type="button" onclick={() => removeTag(field.name, tag)} disabled={disabled} aria-label="Удалить тег">×</button>
              </span>
            {/each}
            <input
              id={id}
              class="gc-tag-input"
              value={tagDraft[field.name] ?? ''}
              placeholder={(values[field.name] ?? []).length ? 'Ещё тег…' : 'Введите тег и Enter'}
              oninput={(e) => (tagDraft[field.name] = e.currentTarget.value)}
              onkeydown={(e) => onTagKey(e, field.name)}
              onblur={(e) => addTag(field.name, e.currentTarget.value)}
              {disabled}
            />
          </div>
        {:else}
          <input
            id={id}
            class="gc-input"
            type="text"
            bind:value={values[field.name]}
            placeholder={field.placeholder ?? ''}
            {disabled}
          />
        {/if}

        {#if field.hint}<p class="gc-hint">{field.hint}</p>{/if}
        {#if invalid}<p class="gc-invalid">{errors[field.name]}</p>{/if}
      {/if}
    </div>
  {/each}
</div>

<style>
  .gc-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 1rem 1.25rem;
  }
  .gc-field { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
  .gc-wide { grid-column: 1 / -1; }
  .gc-label { font-weight: 600; font-size: 0.85rem; }
  .gc-req { color: #dc2626; margin-left: 0.15rem; }
  .gc-input {
    width: 100%;
    box-sizing: border-box;
    padding: 0.55rem 0.7rem;
    border: 1px solid #d1d5db;
    border-radius: 9px;
    font: inherit;
    background: #fff;
    color: inherit;
  }
  .gc-input:focus { outline: 2px solid #2563eb26; border-color: #2563eb; }
  .gc-textarea { resize: vertical; line-height: 1.6; }
  .gc-textarea.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85rem; }
  .gc-check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.9rem; padding-top: 1.5rem; }
  .gc-check input { width: 1.05rem; height: 1.05rem; accent-color: #2563eb; }
  .gc-hint { margin: 0; font-size: 0.78rem; color: #6b7280; }
  .gc-invalid { margin: 0; font-size: 0.8rem; color: #b91c1c; }
  .gc-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    padding: 0.35rem;
    border: 1px solid #d1d5db;
    border-radius: 9px;
    background: #fff;
    min-height: 2.6rem;
  }
  .gc-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: #eef2ff;
    color: #3730a3;
    border-radius: 999px;
    padding: 0.15rem 0.6rem;
    font-size: 0.8rem;
  }
  .gc-chip button { border: 0; background: none; cursor: pointer; color: inherit; font-size: 0.95rem; line-height: 1; padding: 0; }
  .gc-tag-input { border: 0; outline: none; font: inherit; font-size: 0.85rem; flex: 1; min-width: 8rem; padding: 0.2rem; background: transparent; }

  /* markdown: панель, вкладки, предпросмотр */
  .gc-md { display: flex; flex-direction: column; gap: 0.4rem; }
  .gc-md-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .gc-md-tools { display: flex; gap: 0.2rem; flex-wrap: wrap; }
  .gc-md-btn {
    min-width: 1.9rem;
    height: 1.9rem;
    padding: 0 0.4rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #374151;
    border-radius: 7px;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }
  .gc-md-btn:hover:not(:disabled) { background: #eef2ff; border-color: #c7d2fe; }
  .gc-md-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .gc-md-tabs { display: flex; gap: 0.15rem; background: #f3f4f6; padding: 0.15rem; border-radius: 8px; }
  .gc-md-tabs button {
    border: 0;
    background: none;
    font: inherit;
    font-size: 0.8rem;
    color: #4b5563;
    padding: 0.3rem 0.65rem;
    border-radius: 6px;
    cursor: pointer;
  }
  .gc-md-tabs button.active { background: #fff; color: #111827; font-weight: 600; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08); }
  .gc-md-preview {
    min-height: 16rem;
    padding: 0.75rem 0.9rem;
    border: 1px dashed #d1d5db;
    border-radius: 9px;
    background: #fcfcfd;
    font-size: 0.92rem;
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .gc-md-preview :global(h1),
  .gc-md-preview :global(h2),
  .gc-md-preview :global(h3) { margin: 0.8rem 0 0.4rem; line-height: 1.25; }
  .gc-md-preview :global(h1) { font-size: 1.25rem; }
  .gc-md-preview :global(h2) { font-size: 1.1rem; }
  .gc-md-preview :global(h3) { font-size: 1rem; }
  .gc-md-preview :global(p) { margin: 0 0 0.6rem; }
  .gc-md-preview :global(ul),
  .gc-md-preview :global(ol) { margin: 0 0 0.6rem; padding-left: 1.3rem; }
  .gc-md-preview :global(a) { color: #2563eb; }
  .gc-md-preview :global(img) { max-width: 100%; height: auto; border-radius: 8px; }
  .gc-md-preview :global(code) { background: #f3f4f6; padding: 0.1rem 0.3rem; border-radius: 4px; font-size: 0.9em; }
  .gc-md-preview :global(pre) { background: #0f172a; color: #e2e8f0; padding: 0.75rem; border-radius: 8px; overflow-x: auto; }
  .gc-md-preview :global(pre code) { background: none; padding: 0; color: inherit; }
  .gc-md-preview :global(blockquote) { margin: 0 0 0.6rem; padding-left: 0.8rem; border-left: 3px solid #d1d5db; color: #4b5563; }
</style>
