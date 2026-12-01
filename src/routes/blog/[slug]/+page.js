import { error } from '@sveltejs/kit';
import { cms, getCollectionSlugs } from '$lib/git-cms/index.js';

export const prerender = true;

/** Собираем по странице на каждую запись из index.json. */
export async function entries() {
  const slugs = await getCollectionSlugs('blog');
  return slugs.map((slug) => ({ slug }));
}

export async function load({ params, fetch }) {
  const post = await cms.getItem('blog', params.slug, { fetch });

  if (!post) {
    throw error(404, 'Статья не найдена');
  }

  return { post };
}
