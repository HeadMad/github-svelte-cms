<script>
  import { formatDate } from '../utils.js';

  let {
    items = [],
    schema,
    loading = false,
    oncreate = () => {},
    onedit = () => {},
    ondelete = () => {},
    canWrite = false
  } = $props();

  const titleField = $derived(schema?.indexFields?.[0] ?? 'title');
  const dateField = $derived((schema?.indexFields ?? []).includes('date') ? 'date' : null);
</script>

<div class="gc-list">
  <header class="gc-list-head">
    <p class="gc-count">{items.length} {items.length === 1 ? 'запись' : 'записей'}</p>
    {#if canWrite}
      <button class="gc-primary" type="button" onclick={oncreate}>+ Добавить</button>
    {/if}
  </header>

  {#if loading}
    <p class="gc-muted">Загружаем…</p>
  {:else if items.length === 0}
    <div class="gc-empty">
      <p>Здесь пока пусто.</p>
      {#if canWrite}<button class="gc-primary" type="button" onclick={oncreate}>Создать первую запись</button>{/if}
    </div>
  {:else}
    <ul class="gc-items">
      {#each items as item (item.slug)}
        <li class="gc-item">
          <button class="gc-item-main" type="button" onclick={() => onedit(item)}>
            <span class="gc-item-title">{item[titleField] ?? item.slug}</span>
            <span class="gc-item-meta">
              {#if dateField && item[dateField]}<span>{formatDate(item[dateField])}</span>{/if}
              {#if item.excerpt}<span class="gc-excerpt">{item.excerpt}</span>{/if}
            </span>
          </button>
          <div class="gc-item-actions">
            <button class="gc-ghost" type="button" onclick={() => onedit(item)}>Изменить</button>
            {#if canWrite}
              <button class="gc-danger" type="button" onclick={() => ondelete(item)}>Удалить</button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .gc-list { display: flex; flex-direction: column; gap: 0.75rem; }
  .gc-list-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .gc-count { margin: 0; color: #6b7280; font-size: 0.85rem; }
  .gc-primary {
    padding: 0.5rem 0.9rem;
    border: 0;
    border-radius: 9px;
    background: #111827;
    color: #fff;
    font: inherit;
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;
  }
  .gc-muted { color: #6b7280; margin: 0; }
  .gc-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    padding: 3rem 1rem;
    border: 1.5px dashed #d1d5db;
    border-radius: 12px;
    color: #6b7280;
  }
  .gc-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
  .gc-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    border: 1px solid #e5e7eb;
    border-radius: 11px;
    padding: 0.6rem 0.75rem;
    background: #fff;
  }
  .gc-item:hover { border-color: #c7d2fe; }
  .gc-item-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    border: 0;
    background: none;
    text-align: left;
    font: inherit;
    cursor: pointer;
    padding: 0;
    color: inherit;
  }
  .gc-item-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gc-item-meta { display: flex; gap: 0.6rem; font-size: 0.8rem; color: #6b7280; min-width: 0; }
  .gc-excerpt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gc-item-actions { display: flex; gap: 0.4rem; flex-shrink: 0; }
  .gc-ghost {
    padding: 0.35rem 0.7rem;
    border: 1px solid #d1d5db;
    background: #fff;
    border-radius: 8px;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .gc-danger {
    padding: 0.35rem 0.7rem;
    border: 1px solid #fecaca;
    background: #fff;
    color: #b91c1c;
    border-radius: 8px;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .gc-danger:hover { background: #fef2f2; }
</style>
