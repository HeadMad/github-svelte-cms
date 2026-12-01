<script>
  import { base } from '$app/paths';
  import { formatDate } from '$lib/git-cms/utils.js';

  let { data } = $props();

  const posts = $derived(data.posts ?? []);
</script>

<svelte:head>
  <title>Блог</title>
</svelte:head>

<main class="wrap">
  <p><a href="{base}/">← На главную</a></p>
  <h1>Блог</h1>

  {#if !posts.length}
    <p class="muted">Здесь пока пусто. Добавьте первую статью в <a href="{base}/admin/">админке</a>.</p>
  {:else}
    <ul class="list">
      {#each posts as post (post.slug)}
        <li>
          <a href="{base}/blog/{post.slug}/">
            <h2>{post.title}</h2>
            <p class="meta">
              {#if post.date}<time>{formatDate(post.date)}</time>{/if}
              {#if post.author}<span>· {post.author}</span>{/if}
            </p>
            {#if post.excerpt}<p class="excerpt">{post.excerpt}</p>{/if}
            {#if post.tags?.length}
              <p class="tags">
                {#each post.tags as tag (tag)}<span>{tag}</span>{/each}
              </p>
            {/if}
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</main>

<style>
  .wrap { max-width: 760px; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { margin: 0.5rem 0 2rem; font-size: 2rem; letter-spacing: -0.02em; }
  .list { list-style: none; padding: 0; margin: 0; display: grid; gap: 1.5rem; }
  .list a { display: block; padding-bottom: 1.5rem; border-bottom: 1px solid #e5e7eb; text-decoration: none; color: inherit; }
  .list a:hover h2 { color: #2563eb; }
  .list h2 { margin: 0 0 0.35rem; font-size: 1.25rem; line-height: 1.3; }
  .meta { display: flex; gap: 0.4rem; color: #6b7280; font-size: 0.85rem; margin: 0; }
  .excerpt { color: #4b5563; margin: 0.5rem 0 0; font-size: 0.95rem; }
  .tags { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 0.75rem 0 0; }
  .tags span { background: #f3f4f6; color: #4b5563; font-size: 0.75rem; padding: 0.15rem 0.5rem; border-radius: 999px; }
  .muted { color: #6b7280; }
</style>
