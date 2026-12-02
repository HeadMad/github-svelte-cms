<script>
  /**
   * MediaGallery — сетка фотографий записи с лайтбоксом.
   *
   * Что важно для скорости у клиента:
   *   • в сетке показывается миниатюра (thumb), полноразмер — только по клику;
   *   • loading="lazy" + decoding="async": браузер не тянет фото ниже экрана;
   *   • width/height из JSON резервируют место заранее — галерея не «прыгает»;
   *   • в лайтбоксе грузится один файл, соседние — по требованию.
   */
  import { withBase } from '../loader.js';

  let {
    items = [],
    columns = 3,
    gap = '0.6rem',
    radius = '12px',
    class: className = ''
  } = $props();

  let openIndex = $state(-1);
  /** @type {HTMLElement | undefined} */
  let overlay = $state();

  const list = $derived((Array.isArray(items) ? items : []).filter((item) => item?.src));
  const active = $derived(openIndex >= 0 ? list[openIndex] : null);

  const gridSrc = (item) => withBase(item.thumb ?? item.src);
  const fullSrc = (item) => withBase(item.src);

  function open(index) {
    openIndex = index;
  }

  function close() {
    openIndex = -1;
  }

  function step(delta) {
    if (openIndex < 0 || !list.length) return;
    openIndex = (openIndex + delta + list.length) % list.length;
  }

  function onKey(event) {
    if (openIndex < 0) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'ArrowLeft') step(-1);
    else return;
    event.preventDefault();
  }

  /** Блокируем прокрутку фона, пока открыт просмотр, и возвращаем фокус обратно. */
  $effect(() => {
    if (typeof document === 'undefined') return;
    if (openIndex < 0) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  });

  $effect(() => {
    if (openIndex >= 0) overlay?.focus?.();
  });
</script>

<svelte:window on:keydown={onKey} />

{#if list.length}
  <div
    class="mg-grid {className}"
    style:--mg-columns={columns}
    style:--mg-gap={gap}
    style:--mg-radius={radius}
  >
    {#each list as item, index (item.src)}
      <button
        type="button"
        class="mg-cell"
        onclick={() => open(index)}
        aria-label={item.alt ? `Открыть фото: ${item.alt}` : `Открыть фото ${index + 1}`}
      >
        <img
          src={gridSrc(item)}
          alt={item.alt ?? ''}
          loading={index < 3 ? 'eager' : 'lazy'}
          decoding="async"
          width={item.w}
          height={item.h}
          style:aspect-ratio={item.w && item.h ? `${item.w} / ${item.h}` : '4 / 3'}
        />
      </button>
    {/each}
  </div>

  {#if active}
    <div
      class="mg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр фотографии"
      bind:this={overlay}
      tabindex="-1"
      onclick={(e) => e.target === e.currentTarget && close()}
      onkeydown={(e) => e.key === 'Escape' && close()}
    >
      <button type="button" class="mg-close" onclick={close} aria-label="Закрыть">×</button>

      {#if list.length > 1}
        <button type="button" class="mg-nav prev" onclick={() => step(-1)} aria-label="Предыдущее фото">‹</button>
        <button type="button" class="mg-nav next" onclick={() => step(1)} aria-label="Следующее фото">›</button>
      {/if}

      <figure class="mg-figure">
        <img src={fullSrc(active)} alt={active.alt ?? ''} decoding="async" />
        <figcaption>
          {#if active.alt}<span>{active.alt}</span>{/if}
          <span class="mg-counter">{openIndex + 1} / {list.length}</span>
        </figcaption>
      </figure>
    </div>
  {/if}
{/if}

<style>
  .mg-grid {
    display: grid;
    grid-template-columns: repeat(var(--mg-columns, 3), minmax(0, 1fr));
    gap: var(--mg-gap, 0.6rem);
    margin: 1.5rem 0;
  }

  .mg-cell {
    padding: 0;
    border: 0;
    background: #f1f5f9;
    border-radius: var(--mg-radius, 12px);
    overflow: hidden;
    cursor: zoom-in;
    aspect-ratio: 4 / 3;
    display: block;
  }
  .mg-cell img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.35s ease, opacity 0.2s;
  }
  .mg-cell:hover img { transform: scale(1.03); }
  .mg-cell:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }

  .mg-overlay {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(8, 12, 22, 0.94);
    display: grid;
    place-items: center;
    padding: 2.5rem 1rem;
    animation: mg-fade 0.18s ease;
  }
  @keyframes mg-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .mg-figure {
    margin: 0;
    max-width: min(1100px, 100%);
    max-height: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .mg-figure img {
    max-width: 100%;
    max-height: calc(100vh - 8rem);
    object-fit: contain;
    border-radius: 8px;
    display: block;
    margin: 0 auto;
  }
  .mg-figure figcaption {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    color: #cbd5e1;
    font-size: 0.85rem;
  }
  .mg-counter { font-variant-numeric: tabular-nums; color: #94a3b8; margin-left: auto; }

  .mg-close,
  .mg-nav {
    position: fixed;
    border: 0;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    border-radius: 999px;
    cursor: pointer;
    display: grid;
    place-items: center;
    backdrop-filter: blur(6px);
    line-height: 1;
  }
  .mg-close { top: 1rem; right: 1rem; width: 2.5rem; height: 2.5rem; font-size: 1.6rem; }
  .mg-nav { top: 50%; transform: translateY(-50%); width: 2.75rem; height: 2.75rem; font-size: 1.8rem; }
  .mg-nav.prev { left: 1rem; }
  .mg-nav.next { right: 1rem; }
  .mg-close:hover,
  .mg-nav:hover { background: rgba(255, 255, 255, 0.22); }
  .mg-close:focus-visible,
  .mg-nav:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

  @media (max-width: 640px) {
    .mg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .mg-nav { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .mg-cell img { transition: none; }
    .mg-overlay { animation: none; }
  }
</style>
