<script>
  import { base } from '$app/paths';
  import { MediaGallery, VideoPlayer, formatDate, renderMarkdown, withBase } from 'github-svelte-cms';

  let { data } = $props();

  const post = $derived(data.post);
  const cover = $derived(post?.cover ? withBase(post.cover) : '');
  const gallery = $derived(Array.isArray(post?.gallery) ? post.gallery : []);
  const video = $derived(post?.video?.src ? post.video : null);
  // renderMarkdown чистит HTML через DOMPurify: {@html} без этого — XSS.
  const body = $derived(renderMarkdown(post?.content ?? ''));
</script>

<svelte:head>
  <title>{post.title}</title>
  {#if post.excerpt}<meta name="description" content={post.excerpt} />{/if}
</svelte:head>

<article class="wrap">
  <p><a href="{base}/blog/">← Блог</a></p>

  <h1>{post.title}</h1>
  <p class="meta">
    {#if post.author}<span>{post.author}</span>{/if}
    {#if post.date}<time>{formatDate(post.date)}</time>{/if}
  </p>

  {#if cover}<img class="cover" src={cover} alt={post.title} />{/if}

  {#if video}
    <VideoPlayer video={video} title={post.title} caption={video.caption ?? ''} />
  {/if}

  <div class="body">{@html body}</div>

  {#if gallery.length}
    <h2 class="gallery-title">Фотографии</h2>
    <MediaGallery items={gallery} columns={gallery.length === 1 ? 1 : 3} />
  {/if}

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
  .cover { width: 100%; border-radius: 12px; margin-bottom: 1.5rem; }
  .tags { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 2rem 0 0; padding-top: 1.5rem; border-top: 1px solid #e5e7eb; }
  .tags span { background: #f3f4f6; color: #4b5563; font-size: 0.75rem; padding: 0.15rem 0.5rem; border-radius: 999px; }

  .gallery-title { margin: 2rem 0 0; font-size: 1.35rem; }

  .body { line-height: 1.75; font-size: 1.05rem; }
  .body :global(h2) { margin: 2rem 0 0.5rem; font-size: 1.35rem; }
  .body :global(h3) { margin: 1.5rem 0 0.4rem; font-size: 1.1rem; }
  .body :global(p) { margin: 0 0 1rem; }
  .body :global(ul),
  .body :global(ol) { margin: 0 0 1rem; padding-left: 1.4rem; }
  .body :global(li) { margin: 0.25rem 0; }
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
  .body :global(table) { width: 100%; border-collapse: collapse; margin: 0 0 1rem; font-size: 0.95rem; }
  .body :global(th),
  .body :global(td) { border: 1px solid #e5e7eb; padding: 0.4rem 0.6rem; text-align: left; }
</style>
