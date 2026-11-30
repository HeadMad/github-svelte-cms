<script>
  import MediaUploader from './MediaUploader.svelte';

  let {
    schema,
    values = $bindable({}),
    errors = {},
    media = {},
    onmedia = () => {},
    disabled = false
  } = $props();

  const fields = $derived(schema?.fields ?? []);

  // Черновики для поля tags: текст, который ещё не превращён в тег
  let tagDraft = $state({});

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
</script>

<div class="gc-fields">
  {#each fields as field (field.name)}
    {@const id = `gc-f-${field.name}`}
    {@const invalid = Boolean(errors[field.name])}

    <div class="gc-field" class:gc-wide={field.type === 'textarea' || field.type === 'markdown' || field.type === 'image'}>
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
      {:else}
        <label class="gc-label" for={id}>
          {field.label}
          {#if field.required}<span class="gc-req" aria-hidden="true">*</span>{/if}
        </label>

        {#if field.type === 'textarea' || field.type === 'markdown'}
          <textarea
            id={id}
            class="gc-input gc-textarea"
            class:mono={field.type === 'markdown'}
            rows={field.type === 'markdown' ? 16 : 3}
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
</style>
