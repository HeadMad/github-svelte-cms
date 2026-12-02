<script>
  import { page } from '$app/state';
  import { base } from '$app/paths';
  import { cms, formatDate, renderMarkdown, withBase } from 'github-svelte-cms';

  let article = $state(null);
  let notFound = $state(false);
  let failed = $state('');

  // fresh: true — читаем JSON напрямую из репозитория (raw.githubusercontent.com),
  // а не из артефакта GitHub Pages: правка видна через 2–5 секунд, не через 2 минуты.
  $effect(() => {
    const slug = page.url.searchParams.get('slug');
    // ?fresh=0 — читать сначала артефакт сайта (обычный режим загрузчика,
    // с фолбэком на репозиторий). Отладочный переключатель.
    const fresh = page.url.searchParams.get('fresh') !== '0';
    article = null;
    notFound = false;
    failed = '';

    if (!slug) {
      notFound = true;
      return;
    }

    let cancelled = false;
    cms
      .getItem('blog', slug, { fresh })
      .then((item) => {
        if (cancelled) return;
        if (item) article = item;
        else notFound = true;
      })
      .catch((e) => {
        if (!cancelled) failed = e?.message ?? 'Не удалось загрузить статью';
      });

    return () => {
      cancelled = true;
    };
  });

  const cover = $derived(article?.cover ? withBase(article.cover) : '');
  const body = $derived(renderMarkdown(article?.content ?? ''));
  const gallery = $derived(Array.isArray(article?.gallery) ? article.gallery.filter((i) => i?.src) : []);
  const video = $derived(article?.video?.src ? article.video : null);
</script>

<svelte:head>
  <title>{article?.title ?? 'Статья'}</title>
  {#if article?.excerpt}<meta name="description" content={article.excerpt} />{/if}
</svelte:head>

<article class="wrap">
  <p><a href="{base}/blog/">← Блог</a></p>

  {#if failed}
    <p class="muted">{failed}</p>
  {:else if notFound}
    <h1>Статья не найдена</h1>
    <p class="muted">
      Возможно, ссылка устарела. Откройте <a href="{base}/blog/">список статей</a>.
    </p>
  {:else if !article}
    <p class="muted">Загружаем…</p>
  {:else}
    <h1>{article.title}</h1>
    <p class="meta">
      {#if article.author}<span>{article.author}</span>{/if}
      {#if article.date}<time>{formatDate(article.date)}</time>{/if}
    </p>
    {#if cover}<img class="cover" src={cover} alt={article.title} />{/if}
    <div class="body">{@html body}</div>

    {#if gallery.length}
      <section class="media">
        <h2>Фотографии</h2>
        <MediaGallery items={gallery} columns={3} />
      </section>
    {/if}

    {#if video}
      <section class="media">
        <h2>Видео</h2>
        <VideoPlayer {video} caption={video.caption ?? ''} />
      </section>
    {/if}
  {/if}
</article>

<style>
  .wrap { max-width: 720px; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { margin: 0.5rem 0; font-size: 2rem; line-height: 1.2; letter-spacing: -0.02em; }
  .meta { display: flex; gap: 0.75rem; color: #6b7280; font-size: 0.9rem; margin: 0 0 1.5rem; }
  .cover { width: 100%; border-radius: 12px; margin-bottom: 1.5rem; }
  .muted { color: #6b7280; }

  .media { margin-top: 2.5rem; }
  .media h2 { margin: 0 0 0.75rem; font-size: 1.15rem; letter-spacing: -0.01em; }

  .body { line-height: 1.75; font-size: 1.05rem; }
  .body :global(h2) { margin: 2rem 0 0.5rem; font-size: 1.35rem; }
  .body :global(h3) { margin: 1.5rem 0 0.4rem; font-size: 1.1rem; }
  .body :global(p) { margin: 0 0 1rem; }
  .body :global(ul),
  .body :global(ol) { margin: 0 0 1rem; padding-left: 1.4rem; }
  .body :global(a) { color: #2563eb; }
  .body :global(img) { max-width: 100%; height: auto; border-radius: 10px; }
  .body :global(code) {
    background: #f3f4f6;
    padding: 0.1rem 0.3rem;
    border-radius: 5px;
    font-size: 0.9em;
  }
  .body :global(pre) {
    background: #0f172a;
    color: #e2e8f0;
    padding: 1rem;
    border-radius: 10px;
    overflow-x: auto;
  }
  .body :global(pre code) { background: none; padding: 0; color: inherit; }
  .body :global(blockquote) {
    margin: 0 0 1rem;
    padding: 0.25rem 0 0.25rem 1rem;
    border-left: 3px solid #d1d5db;
    color: #4b5563;
  }
</style>
