import { cms } from '$lib/git-cms/index.js';

export const prerender = true;

export async function load({ fetch }) {
  const posts = await cms.getCollection('blog', { fetch });

  const items = (posts ?? [])
    .slice()
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));

  return { posts: items };
}
