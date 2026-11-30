import { error } from '@sveltejs/kit';
import { cms, getCollectionSlugs } from '$lib/git-cms/index.js';
import config from '../../../../cms.config.js';

cms.initLoader(config);

export const prerender = true;

/** Собираем по странице на каждую запись из index.json. */
export async function entries() {
  const slugs = await getCollectionSlugs('blog');
  return slugs.map((slug) => ({ slug }));
}

export async function load({ params }) {
  const post = await cms.getItem('blog', params.slug);

  if (!post) {
    throw error(404, 'Статья не найдена');
  }

  return { post };
}
