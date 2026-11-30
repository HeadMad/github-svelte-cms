<script>
  import { base } from '$app/paths';
  import { withBase } from '$lib/git-cms/index.js';
  import { formatDate } from '$lib/git-cms/utils.js';

  let { data } = $props();

  const post = $derived(data.post);
  const cover = $derived(post?.cover ? withBase(post.cover) : '');
</script>

<svelte:head>
  <title>{post.title}</title>
  {#if post.excerpt}<meta name="description" content={post.excerpt} />{/if}
</svelte:head>

<article class="wrap">
  <p><a href="{base}/blog">← Блог</a></p>

  <h1>{post.title}</h1>
  <p class="meta">
    {#if post.author}<span>{post.author}</span>{/if}
    {#if post.date}<time>{formatDate(post.date)}</time>{/if}
  </p>

  {#if cover}<img src={cover} alt={post.title} />{/if}

  <div class="body">{post.content}</div>

  {#if post.tags?.length}
    <p class="tags">
      {#each post.tags as tag (tag)}<span>{tag}</span>{/each}
    </p>
  {/if}
</article>

<style>
  .wrap { max-width: 720px; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { margin: 0.5rem 0; font-size: 2rem; line-height: 1.2; letter-spacing: -0.02em; }
  .meta { display: flex; gap: 0.75rem; color: #6b7280; font-size: 0.9rem; margin: 0 0 1.5rem; }
  img { width: 100%; border-radius: 12px; margin-bottom: 1.5rem; }
  .body { white-space: pre-wrap; line-height: 1.75; font-size: 1.05rem; }
  .tags { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 2rem 0 0; padding-top: 1.5rem; border-top: 1px solid #e5e7eb; }
  .tags span { background: #f3f4f6; color: #4b5563; font-size: 0.75rem; padding: 0.15rem 0.5rem; border-radius: 999px; }
</style>
