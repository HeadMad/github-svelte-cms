<script>
  /**
   * Живой пример третьего режима рендеринга — «динамика через 404-фолбэк».
   *
   * Адрес /blog/live/<slug>/ физически отсутствует в артефакте GitHub Pages:
   * Pages отдаёт 404.html, роутер SvelteKit видит маршрут и рисует страницу,
   * а JSON читается из репозитория уже в браузере. Пересборка не нужна —
   * новая статья открывается сразу после коммита из админки.
   *
   * Цена: HTTP-статус 404, нет SSR и превью в соцсетях. Подробнее —
   * docs/RENDERING.md, раздел 3.
   */
  import { page } from '$app/state';
  import { base } from '$app/paths';
  import { cms, formatDate, renderMarkdown, withBase } from 'github-svelte-cms';

  const slug = $derived(page.params.slug ?? '');

  let post = $state(null);
  let missing = $state(false);
  let failed = $state('');

  $effect(() => {
    const current = slug;
    post = null;
    missing = false;
    failed = '';
    if (!current) {
      missing = true;
      return;
    }

    let cancelled = false;
    // fresh: true — сразу из raw.githubusercontent.com, чтобы только что
    // сохранённая статья открывалась без ожидания деплоя.
    cms
      .getItem('blog', current, { fresh: true })
      .then((item) => {
        if (cancelled) return;
        if (item) post = item;
        else missing = true;
      })
      .catch((e) => {
        if (!cancelled) failed = e?.message ?? 'Не удалось загрузить статью';
      });

    return () => {
      cancelled = true;
    };
  });

  const body = $derived(post ? renderMarkdown(post.content ?? '') : '');
</script>

<svelte:head>
  <!-- Страница отдаётся со статусом 404 — закрываем её от индексации. -->
  <meta name="robots" content="noindex" />
  <title>{post?.title ?? 'Живая статья'} — пример 404-фолбэка</title>
</svelte:head>

<main class="wrap">
  <p class="note">
    Это пример режима «динамика через 404-фолбэк». Адрес собран на клиенте: файла
    <code>blog/live/{slug}/index.html</code> в артефакте нет — GitHub Pages отдал
    <code>404.html</code>, и страницу дорисовал роутер. Сетевой статус ответа при этом 404,
    поэтому страница закрыта от индексации.
  </p>

  <p><a href="{base}/blog/">← Блог</a></p>

  {#if missing}
    <h1>Такой статьи нет</h1>
    <p class="muted">Проверьте slug или откройте <a href="{base}/blog/">список статей</a>.</p>
  {:else if failed}
    <h1>Не удалось загрузить</h1>
    <p class="muted">{failed}</p>
  {:else if !post}
    <h1>Загружаем…</h1>
    <div class="skeleton"></div>
  {:else}
    <h1>{post.title}</h1>
    <p class="meta">
      {#if post.author}<span>{post.author}</span>{/if}
      {#if post.date}<time>{formatDate(post.date)}</time>{/if}
    </p>
    {#if post.cover}<img class="cover" src={withBase(post.cover)} alt={post.title} />{/if}
    <div class="body">{@html body}</div>
  {/if}

  <p class="switch">
    Та же статья в полностью статическом режиме:
    <a href="{base}/blog/kak-eto-rabotaet/">/blog/kak-eto-rabotaet/</a>.
    Сравнение режимов — в <code>docs/RENDERING.md</code>.
  </p>
</main>

<style>
  .wrap { max-width: 720px; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  .note {
    margin: 0 0 1.5rem;
    padding: 0.7rem 0.9rem;
    font-size: 0.82rem;
    line-height: 1.55;
    color: #854d0e;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: 10px;
  }
  .note code { background: #fef3c7; padding: 0.05rem 0.25rem; border-radius: 4px; }
  h1 { margin: 0.5rem 0; font-size: 2rem; line-height: 1.2; letter-spacing: -0.02em; }
  .meta { display: flex; gap: 0.75rem; color: #6b7280; font-size: 0.9rem; margin: 0 0 1.5rem; }
  .cover { width: 100%; border-radius: 12px; margin-bottom: 1.5rem; }
  .muted { color: #6b7280; }
  .skeleton { height: 12rem; border-radius: 12px; background: linear-gradient(90deg, #f3f4f6, #e5e7eb, #f3f4f6); }
  .body { line-height: 1.75; font-size: 1.05rem; }
  .body :global(h2) { margin: 2rem 0 0.5rem; font-size: 1.35rem; }
  .body :global(p) { margin: 0 0 1rem; }
  .body :global(img) { max-width: 100%; height: auto; border-radius: 10px; }
  .body :global(a) { color: #2563eb; }
  .switch {
    margin-top: 2.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid #e5e7eb;
    font-size: 0.85rem;
    color: #6b7280;
  }
</style>
