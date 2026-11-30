<script>
  import { page } from '$app/state';
  import { base } from '$app/paths';
  import { cms, withBase } from '$lib/git-cms/index.js';
  import { formatDate } from '$lib/git-cms/utils.js';
  import config from '../../../cms.config.js';

  cms.initLoader(config);

  let article = $state(null);
  let notFound = $state(false);
  let failed = $state('');

  $effect(() => {
    const slug = page.url.searchParams.get('slug');
    article = null;
    notFound = false;
    failed = '';

    if (!slug) {
      notFound = true;
      return;
    }

    let cancelled = false;
    cms
      .getItem('blog', slug, { fresh: true })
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
</script>

<svelte:head>
  <title>{article?.title ?? 'Статья'}</title>
  {#if article?.excerpt}<meta name="description" content={article.excerpt} />{/if}
</svelte:head>

<article class="wrap">
  <p><a href="{base}/blog">← Блог</a></p>

  {#if failed}
    <p class="muted">{failed}</p>
  {:else if notFound}
    <h1>Статья не найдена</h1>
    <p class="muted">Возможно, ссылка устарела. Откройте <a href="{base}/blog">список статей</a>.</p>
  {:else if !article}
    <p class="muted">Загружаем…</p>
  {:else}
    <h1>{article.title}</h1>
    <p class="meta">
      {#if article.author}<span>{article.author}</span>{/if}
      {#if article.date}<time>{formatDate(article.date)}</time>{/if}
    </p>
    {#if cover}<img src={cover} alt={article.title} />{/if}
    <div class="body">{article.content}</div>
  {/if}
</article>

<style>
  .wrap { max-width: 720px; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { margin: 0.5rem 0; font-size: 2rem; line-height: 1.2; letter-spacing: -0.02em; }
  .meta { display: flex; gap: 0.75rem; color: #6b7280; font-size: 0.9rem; margin: 0 0 1.5rem; }
  img { width: 100%; border-radius: 12px; margin-bottom: 1.5rem; }
  .body { white-space: pre-wrap; line-height: 1.75; font-size: 1.05rem; }
  .muted { color: #6b7280; }
</style>
