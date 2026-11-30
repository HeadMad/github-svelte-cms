<script>
  import { withBase } from '../loader.js';

  let { field, value = '', file = null, onchange, label = 'Изображение' } = $props();

  const MAX_BYTES = 5 * 1024 * 1024;

  let previewUrl = $state('');
  let error = $state('');
  let dragging = $state(false);
  let input;

  $effect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      previewUrl = url;
      return () => URL.revokeObjectURL(url);
    }
    previewUrl = value ? withBase(value) : '';
  });

  function accept(candidate) {
    error = '';
    if (!candidate) return;
    if (!candidate.type.startsWith('image/')) {
      error = 'Нужен файл изображения (png, jpg, webp, svg…)';
      return;
    }
    if (candidate.size > MAX_BYTES) {
      error = `Файл ${(candidate.size / 1024 / 1024).toFixed(1)} МБ — больше лимита 5 МБ. Сожмите его.`;
      return;
    }
    onchange?.(field, candidate);
  }

  function onDrop(event) {
    event.preventDefault();
    dragging = false;
    accept(event.dataTransfer?.files?.[0]);
  }
</script>

<div class="gc-media">
  <span class="gc-media-label">{label}</span>

  <div
    class="gc-drop"
    class:dragging
    role="button"
    tabindex="0"
    ondragover={(e) => {
      e.preventDefault();
      dragging = true;
    }}
    ondragleave={() => (dragging = false)}
    ondrop={onDrop}
    onclick={() => input?.click()}
    onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && input?.click()}
  >
    {#if previewUrl}
      <img src={previewUrl} alt="Превью" />
    {:else}
      <span class="gc-placeholder">Перетащите картинку или нажмите</span>
    {/if}
    <input
      bind:this={input}
      type="file"
      accept="image/*"
      hidden
      onchange={(e) => accept(e.currentTarget.files?.[0])}
    />
  </div>

  <div class="gc-media-actions">
    {#if file || value}
      <button type="button" class="gc-link" onclick={() => onchange?.(field, null)}>Убрать</button>
      {#if file}<span class="gc-tag">новый файл: {file.name}</span>{/if}
      {#if value && !file}<span class="gc-tag">{value}</span>{/if}
    {/if}
  </div>

  {#if error}<p class="gc-media-error">{error}</p>{/if}
</div>

<style>
  .gc-media { display: flex; flex-direction: column; gap: 0.4rem; }
  .gc-media-label { font-weight: 600; font-size: 0.85rem; }
  .gc-drop {
    display: grid;
    place-items: center;
    min-height: 120px;
    border: 1.5px dashed #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    cursor: pointer;
    overflow: hidden;
    transition: border-color 0.15s, background 0.15s;
  }
  .gc-drop:hover, .gc-drop.dragging { border-color: #2563eb; background: #eff6ff; }
  .gc-drop img { max-height: 220px; max-width: 100%; display: block; }
  .gc-placeholder { color: #64748b; font-size: 0.85rem; padding: 1rem; text-align: center; }
  .gc-media-actions { display: flex; align-items: center; gap: 0.6rem; min-height: 1.2rem; }
  .gc-link { border: 0; background: none; color: #b91c1c; cursor: pointer; font: inherit; font-size: 0.82rem; padding: 0; }
  .gc-tag { font-size: 0.75rem; color: #64748b; font-family: ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gc-media-error { margin: 0; color: #b91c1c; font-size: 0.82rem; }
</style>
