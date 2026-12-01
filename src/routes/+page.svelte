<script>
  import { base } from '$app/paths';
  import { withBase } from '$lib/git-cms/index.js';
  import { formatDate } from '$lib/git-cms/utils.js';

  let { data } = $props();

  const settings = $derived(data.settings ?? {});
  const featured = $derived(data.featured ?? []);
</script>

<svelte:head>
  <title>{settings.siteName ?? 'Git CMS'}</title>
  {#if settings.siteDescription}<meta name="description" content={settings.siteDescription} />{/if}
</svelte:head>

<main class="wrap">
  <header class="hero">
    <h1>{settings.siteName ?? 'Git CMS'}</h1>
    <p class="lead">{settings.siteDescription ?? 'Сайт на SvelteKit, контент которого живёт в git.'}</p>
    <p class="actions">
      <a class="btn" href="{base}/blog/">Все статьи ({data.total})</a>
      <a class="btn ghost" href="{base}/admin/">Админка</a>
    </p>
  </header>

  {#if featured.length}
    <h2>На главной</h2>
    <ul class="cards">
      {#each featured as post (post.slug)}
        <li>
          <a href="{base}/blog/{post.slug}/">
            {#if post.cover}<img src={withBase(post.cover)} alt={post.title} />{/if}
            <h3>{post.title}</h3>
            {#if post.date}<time>{formatDate(post.date)}</time>{/if}
            {#if post.excerpt}<p>{post.excerpt}</p>{/if}
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Пока нет статей с отметкой «Показывать на главной».</p>
  {/if}
</main>

<style>
  .wrap { max-width: 860px; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  .hero { margin-bottom: 3rem; }
  h1 { margin: 0 0 0.5rem; font-size: 2.5rem; line-height: 1.1; letter-spacing: -0.03em; }
  .lead { color: #4b5563; font-size: 1.1rem; margin: 0 0 1.5rem; max-width: 46ch; }
  .actions { display: flex; gap: 0.75rem; flex-wrap: wrap; }
  .btn {
    display: inline-block;
    padding: 0.6rem 1.1rem;
    border-radius: 8px;
    background: #2563eb;
    color: #fff;
    text-decoration: none;
    font-weight: 600;
    font-size: 0.95rem;
  }
  .btn.ghost { background: #f3f4f6; color: #111827; }
  h2 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; margin: 0 0 1rem; }
  .cards { list-style: none; padding: 0; margin: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
  .cards a { display: block; height: 100%; padding: 1rem; border: 1px solid #e5e7eb; border-radius: 12px; text-decoration: none; color: inherit; }
  .cards a:hover { border-color: #2563eb; }
  .cards img { width: 100%; border-radius: 8px; margin-bottom: 0.75rem; }
  .cards h3 { margin: 0 0 0.25rem; font-size: 1.05rem; line-height: 1.3; }
  .cards time { color: #6b7280; font-size: 0.8rem; }
  .cards p { color: #4b5563; font-size: 0.9rem; margin: 0.5rem 0 0; }
  .muted { color: #6b7280; }
</style>
